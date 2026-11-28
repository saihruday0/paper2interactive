"""
paper.py: upload + retrieval endpoints for Paper2Interactive.

Mount in main.py, e.g.:
    app.include_router(paper.router, prefix="/api/paper", tags=["paper"])
which exposes POST /api/paper/upload and GET /api/paper/{paper_id}.
"""

from __future__ import annotations

import logging
import os
import uuid

from fastapi import APIRouter, File, HTTPException, Response, UploadFile
from fastapi.concurrency import run_in_threadpool

from app.schemas import PaperData as PaperResponse
from app.services.llm_service import build_paper_response_with_source
from app.services.pdf_parser import PDFParseError, count_pages, extract_paper_structure

logger = logging.getLogger(__name__)

router = APIRouter()

# In-memory cache (process-local; cleared on restart).
PAPERS_DB: dict[str, PaperResponse] = {}

_MAX_UPLOAD_BYTES = int(float(os.getenv("MAX_UPLOAD_MB", "25")) * 1024 * 1024)
_MAX_CACHED_PAPERS = int(os.getenv("MAX_CACHED_PAPERS", "200"))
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


def _remember(paper: PaperResponse) -> None:
    PAPERS_DB[paper.paper_id] = paper
    while len(PAPERS_DB) > _MAX_CACHED_PAPERS:  # evict oldest (dicts keep insertion order)
        PAPERS_DB.pop(next(iter(PAPERS_DB)))


@router.post("/upload", response_model=PaperResponse)
async def upload_paper(
    response: Response, file: UploadFile = File(...)
) -> PaperResponse:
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

    paper_id = uuid.uuid4().hex
    try:
        paper, source = await build_paper_response_with_source(parsed, paper_id)
    except Exception as exc:  # the service already falls back; this is a last resort
        logger.exception("Paper assembly failed")
        raise HTTPException(status_code=500, detail="Failed to build paper.") from exc

    _remember(paper)
    # Lets the frontend tell real LLM output from mock demo data.
    response.headers["X-Paper-Source"] = source
    return paper


@router.get("/{paper_id}", response_model=PaperResponse)
async def get_paper(paper_id: str) -> PaperResponse:
    paper = PAPERS_DB.get(paper_id)
    if paper is None:
        raise HTTPException(status_code=404, detail=f"Paper '{paper_id}' not found.")
    return paper