"""
compare.py: side-by-side comparison of 2-4 finished papers (feature 7).

GET /api/compare?ids=a,b[,c[,d]] returns each paper's problem/method/results/
limitations facets (None = "not stated in paper") in the requested order.
Facets are generated once per paper and cached in SQLite.
"""

from __future__ import annotations

from typing import List

from fastapi import APIRouter, HTTPException, Query
from fastapi.concurrency import run_in_threadpool

from app import db
from app.schemas import ComparisonOut, ComparisonPaper, PaperFacets
from app.services import compare_service

router = APIRouter()

MIN_PAPERS = 2
MAX_PAPERS = 4


def _facets_for(paper_id: str) -> ComparisonPaper:
    result = db.get_result(paper_id)
    if result is None:
        if not db.paper_exists(paper_id):
            raise HTTPException(status_code=404, detail=f"Paper '{paper_id}' not found.")
        raise HTTPException(
            status_code=409, detail=f"Paper '{paper_id}' is not complete yet."
        )
    paper, _ = result
    cached = db.get_facets(paper_id)
    if cached is None:
        parsed = db.get_parsed(paper_id) or {}
        facets, source = compare_service.build_facets(parsed, paper)
        db.save_facets(paper_id, facets.model_dump(), source)
        cached = db.get_facets(paper_id)  # first writer wins under concurrency
    raw, source = cached  # type: ignore[misc]
    return ComparisonPaper(
        paper_id=paper_id, title=paper.title, authors=paper.authors,
        facets=PaperFacets.model_validate(raw), source=source,  # type: ignore[arg-type]
    )


def _compare(ids: List[str]) -> ComparisonOut:
    return ComparisonOut(papers=[_facets_for(i) for i in ids])


@router.get("", response_model=ComparisonOut)
async def compare_papers(ids: str = Query(..., description="Comma-separated paper ids")) -> ComparisonOut:
    wanted = [i.strip() for i in ids.split(",") if i.strip()]
    if len(set(wanted)) != len(wanted):
        raise HTTPException(status_code=422, detail="Choose different papers to compare.")
    if not MIN_PAPERS <= len(wanted) <= MAX_PAPERS:
        raise HTTPException(
            status_code=422,
            detail=f"Select between {MIN_PAPERS} and {MAX_PAPERS} papers to compare.",
        )
    return await run_in_threadpool(_compare, wanted)
