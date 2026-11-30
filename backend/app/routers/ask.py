"""ask.py: POST /api/paper/{id}/ask - answers grounded in the paper's text (feature 13)."""

from __future__ import annotations

from fastapi import APIRouter, HTTPException
from fastapi.concurrency import run_in_threadpool

from app import db
from app.schemas import AskRequest, AskResponse
from app.services import ask_service

router = APIRouter()


@router.post("/{paper_id}/ask", response_model=AskResponse)
async def ask_paper(paper_id: str, body: AskRequest) -> AskResponse:
    parsed = db.get_parsed(paper_id)
    if parsed is None:
        raise HTTPException(status_code=404, detail=f"Paper '{paper_id}' not found.")
    progress = db.get_progress(paper_id)
    if progress is None or progress.status != "complete":
        raise HTTPException(status_code=409, detail="Paper is not complete yet.")
    history = [t.model_dump() for t in body.history]
    return await run_in_threadpool(ask_service.ask, parsed, body.question.strip(), history)
