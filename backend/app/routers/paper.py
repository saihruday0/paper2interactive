"""
paper.py: upload + retrieval endpoints for Paper2Interactive.

Mount in main.py, e.g.:
    app.include_router(paper.router, prefix="/api/paper", tags=["paper"])
which exposes POST /api/paper/upload (202, processes in the background),
GET /api/paper/{paper_id}/status, POST /api/paper/{paper_id}/sections/{index}/retry
and GET /api/paper/{paper_id} (the finished paper; 409 until complete).
"""

from __future__ import annotations

import logging
import os
import uuid
from typing import List

from fastapi import APIRouter, BackgroundTasks, File, HTTPException, Response, UploadFile
from fastapi.concurrency import run_in_threadpool

from app import db
from app.schemas import PaperData as PaperResponse
from app.schemas import BulkDeleteIn, BulkDeleteOut, PaperProgress, PaperSummary
from app.services import figure_service, processor
from app.services.pdf_parser import PDFParseError, count_pages, extract_paper_structure

logger = logging.getLogger(__name__)

router = APIRouter()
# Mounted at /api/papers (plural) by main.py: the library listing.
library_router = APIRouter()

_MAX_UPLOAD_BYTES = int(float(os.getenv("MAX_UPLOAD_MB", "25")) * 1024 * 1024)
_READ_CHUNK = 1024 * 1024


def _min_pages() -> int:
    """Minimum PDF length (env MIN_PAGES, default 5); read per request."""
    try:
        return max(1, int(os.getenv("MIN_PAGES", "5")))
    except ValueError:
        return 5

_PDF_MIME_TYPES = {
    "application/pdf",
    "application/x-pdf",
    "application/acrobat",
    "applications/vnd.pdf",
    "text/pdf",
    "text/x-pdf",
}


def _looks_like_pdf_upload(file: UploadFile) -> bool:
    name_ok = (file.filename or "").lower().endswith(".pdf")
    mime_ok = (file.content_type or "").split(";")[0].strip().lower() in _PDF_MIME_TYPES
    return name_ok or mime_ok


async def _read_limited(file: UploadFile, limit: int) -> bytes:
    buf = bytearray()
    while True:
        chunk = await file.read(_READ_CHUNK)
        if not chunk:
            break
        buf.extend(chunk)
        if len(buf) > limit:
            raise HTTPException(
                status_code=413,
                detail=f"File too large (limit {limit // (1024 * 1024)} MB).",
            )
    return bytes(buf)


@router.post("/upload", response_model=PaperProgress, status_code=202)
async def upload_paper(
    background_tasks: BackgroundTasks,
    file: UploadFile = File(...),
) -> PaperProgress:
    if not _looks_like_pdf_upload(file):
        raise HTTPException(
            status_code=415, detail="Only PDF uploads are supported (.pdf)."
        )

    pdf_bytes = await _read_limited(file, _MAX_UPLOAD_BYTES)
    if not pdf_bytes:
        raise HTTPException(status_code=400, detail="Uploaded file is empty.")
    if b"%PDF-" not in pdf_bytes[:1024]:
        raise HTTPException(
            status_code=400, detail="File content is not a valid PDF."
        )

    try:
        page_count = await run_in_threadpool(count_pages, pdf_bytes)
    except PDFParseError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    except Exception as exc:
        logger.exception("Unexpected PDF page-count failure")
        raise HTTPException(status_code=500, detail="Failed to read PDF.") from exc

    minimum = _min_pages()
    if page_count < minimum:
        raise HTTPException(
            status_code=422,
            detail=(
                f"This PDF has {page_count} page{'s' if page_count != 1 else ''}; "
                f"at least {minimum} are required."
            ),
        )

    try:
        parsed = await run_in_threadpool(extract_paper_structure, pdf_bytes)
    except PDFParseError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    except Exception as exc:
        logger.exception("Unexpected PDF parsing failure")
        raise HTTPException(status_code=500, detail="Failed to parse PDF.") from exc

    if not parsed.get("sections"):
        detail = " ".join(parsed.get("warnings") or []) or "No extractable text found."
        raise HTTPException(status_code=422, detail=detail)

    # Figures and tables are a bonus: extraction never fails an upload.
    figures, figure_images = await run_in_threadpool(
        figure_service.extract_figures, pdf_bytes, parsed
    )
    parsed["figures"] = figures

    paper_id = uuid.uuid4().hex
    try:
        await run_in_threadpool(db.create_paper, paper_id, parsed, figure_images)
    except Exception as exc:
        logger.exception("Could not store paper")
        raise HTTPException(status_code=500, detail="Failed to store paper.") from exc

    # Sections are processed in the background, each checkpointed as it finishes.
    background_tasks.add_task(processor.process_paper, paper_id)
    return await _progress_or_404(paper_id)


async def _progress_or_404(paper_id: str) -> PaperProgress:
    progress = await run_in_threadpool(db.get_progress, paper_id)
    if progress is None:
        raise HTTPException(status_code=404, detail=f"Paper '{paper_id}' not found.")
    return progress


@router.get("/{paper_id}/status", response_model=PaperProgress)
async def get_paper_status(paper_id: str) -> PaperProgress:
    return await _progress_or_404(paper_id)


@router.post("/{paper_id}/sections/{index}/retry", response_model=PaperProgress, status_code=202)
async def retry_section(
    paper_id: str, index: int, background_tasks: BackgroundTasks
) -> PaperProgress:
    await _progress_or_404(paper_id)
    ok = await run_in_threadpool(processor.retry_section, paper_id, index)
    if not ok:
        raise HTTPException(
            status_code=409, detail=f"Section {index} is not in a failed state."
        )
    background_tasks.add_task(processor.process_paper, paper_id)
    return await _progress_or_404(paper_id)


@router.get("/{paper_id}/figures/{figure_id}")
async def get_figure(paper_id: str, figure_id: int) -> Response:
    """PNG of one extracted figure or table."""
    data = await run_in_threadpool(db.get_figure_image, paper_id, figure_id)
    if data is None:
        raise HTTPException(status_code=404, detail="Figure not found.")
    return Response(
        content=data,
        media_type="image/png",
        headers={"Cache-Control": "private, max-age=3600", "X-Content-Type-Options": "nosniff"},
    )


@router.delete("/{paper_id}", status_code=204)
async def delete_paper(paper_id: str) -> Response:
    if not await run_in_threadpool(db.delete_paper, paper_id):
        raise HTTPException(status_code=404, detail=f"Paper '{paper_id}' not found.")
    return Response(status_code=204)


def _delete_many(ids: List[str]) -> BulkDeleteOut:
    deleted: List[str] = []
    missing: List[str] = []
    for paper_id in dict.fromkeys(ids):  # duplicates ignored, order kept
        (deleted if db.delete_paper(paper_id) else missing).append(paper_id)
    return BulkDeleteOut(deleted=deleted, not_found=missing)


@library_router.post("/delete", response_model=BulkDeleteOut)
async def delete_papers(body: BulkDeleteIn) -> BulkDeleteOut:
    return await run_in_threadpool(_delete_many, body.ids)


@library_router.get("", response_model=List[PaperSummary])
async def list_papers() -> List[PaperSummary]:
    return await run_in_threadpool(db.list_papers)


@router.get("/{paper_id}", response_model=PaperResponse)
async def get_paper(paper_id: str, response: Response) -> PaperResponse:
    result = await run_in_threadpool(db.get_result, paper_id)
    if result is None:
        progress = await _progress_or_404(paper_id)
        raise HTTPException(
            status_code=409,
            detail=f"Paper is {progress.status}; poll /status until it is complete.",
        )
    paper, source = result
    # Lets the frontend tell real LLM output from mock demo data.
    response.headers["X-Paper-Source"] = source
    return paper