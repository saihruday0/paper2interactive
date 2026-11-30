"""
levels.py: reading levels and prerequisites (feature 14), under /api/paper.

GET /{id}/levels/{level}  -> per-section summaries (student = stored summaries).
GET /{id}/prerequisites   -> concept map or null. Both are generated lazily and cached.
"""

from __future__ import annotations

from fastapi import APIRouter, HTTPException
from fastapi.concurrency import run_in_threadpool

from app import db
from app.schemas import LevelOut, PrerequisitesOut, ReadingLevel, VisualExplanation
from app.services import level_service, prereq_service

router = APIRouter()


def _complete(paper_id: str):
    result = db.get_result(paper_id)
    if result is None:
        if not db.paper_exists(paper_id):
            raise HTTPException(status_code=404, detail=f"Paper '{paper_id}' not found.")
        raise HTTPException(status_code=409, detail="Paper is not complete yet.")
    return result[0]


def _levels(paper_id: str, level: str) -> LevelOut:
    paper = _complete(paper_id)
    if level == "student":
        return LevelOut(level="student", summaries=[s.summary for s in paper.sections],
                        source="stored")
    if db.get_levels(paper_id, level) is None:
        summaries, source = level_service.build_levels(db.get_parsed(paper_id) or {}, level)
        db.save_levels(paper_id, level, summaries, source)
    summaries, source = db.get_levels(paper_id, level)  # type: ignore[misc]
    return LevelOut(level=level, summaries=summaries, source=source)  # type: ignore[arg-type]


def _prereqs(paper_id: str) -> PrerequisitesOut:
    paper = _complete(paper_id)
    if db.get_prerequisites(paper_id) is None:
        visual, source = prereq_service.build_prerequisites(
            db.get_parsed(paper_id) or {}, paper.title)
        db.save_prerequisites(paper_id, visual.model_dump() if visual else None, source)
    raw, source = db.get_prerequisites(paper_id)  # type: ignore[misc]
    return PrerequisitesOut(
        visual=VisualExplanation.model_validate(raw) if raw else None,
        source=source,  # type: ignore[arg-type]
    )


@router.get("/{paper_id}/levels/{level}", response_model=LevelOut)
async def get_levels(paper_id: str, level: ReadingLevel) -> LevelOut:
    return await run_in_threadpool(_levels, paper_id, level)


@router.get("/{paper_id}/prerequisites", response_model=PrerequisitesOut)
async def get_prerequisites(paper_id: str) -> PrerequisitesOut:
    return await run_in_threadpool(_prereqs, paper_id)
