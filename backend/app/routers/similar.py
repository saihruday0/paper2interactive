"""
similar.py: GET /api/paper/{id}/similar (feature 8).

Always answers 200 for a known, complete paper: upstream trouble shows up as
status "unavailable"/"unmatched" with a short message, never as a 5xx. Results
are cached in SQLite: ok/unmatched for 7 days, unavailable for 10 minutes.
"""

from __future__ import annotations

import time
from typing import List

from fastapi import APIRouter, HTTPException
from fastapi.concurrency import run_in_threadpool

from app import db
from app.schemas import SimilarPaper, SimilarPapersOut
from app.services import similar_service

router = APIRouter()

TTL_SECONDS = {"ok": 7 * 86400, "unmatched": 7 * 86400, "unavailable": 10 * 60}
MESSAGES = {
    "ok": "",
    "unmatched": "This paper could not be matched to Semantic Scholar, so no similar papers are shown.",
    "unavailable": "Similar papers are unavailable right now. Try again later.",
}
DISABLED_MESSAGE = "Similar-paper lookup is turned off on this server."


def _now() -> float:
    return time.time()


def _out(paper_id: str, status: str, items: List[dict]) -> SimilarPapersOut:
    return SimilarPapersOut(
        paper_id=paper_id, status=status, message=MESSAGES[status],  # type: ignore[arg-type]
        papers=[SimilarPaper.model_validate(i) for i in items],
    )


def _similar(paper_id: str) -> SimilarPapersOut:
    result = db.get_result(paper_id)
    if result is None:
        if not db.paper_exists(paper_id):
            raise HTTPException(status_code=404, detail=f"Paper '{paper_id}' not found.")
        raise HTTPException(status_code=409, detail="Paper is not complete yet.")
    paper, _ = result

    if not similar_service.enabled():  # nothing is sent or cached when switched off
        return SimilarPapersOut(paper_id=paper_id, status="unavailable", message=DISABLED_MESSAGE)

    cached = db.get_similar(paper_id)
    if cached and _now() - cached["fetched_at"] < TTL_SECONDS[cached["status"]]:
        return _out(paper_id, cached["status"], cached["items"])

    status, papers = similar_service.find_similar(paper.title)
    items = [p.model_dump() for p in papers]
    db.save_similar(paper_id, status, items, _now())
    return _out(paper_id, status, items)


@router.get("/{paper_id}/similar", response_model=SimilarPapersOut)
async def get_similar(paper_id: str) -> SimilarPapersOut:
    return await run_in_threadpool(_similar, paper_id)
