"""
analytics.py: quizzes, "explain it back" and the understanding dashboard (feature 6).

Mounted under /api/paper: GET /{id}/quiz?phase=, POST /{id}/quiz/{phase},
GET /{id}/explain-prompts, POST /{id}/explain, GET /{id}/analytics.
All return 404 for an unknown paper and 409 until the paper is complete.
"""

from __future__ import annotations

from typing import Any, Dict, List, Tuple

from fastapi import APIRouter, HTTPException, Query
from fastapi.concurrency import run_in_threadpool

from app import db
from app.schemas import (
    AnalyticsOut,
    ExplainGrade,
    ExplainIn,
    ExplainPrompt,
    QuizAttemptIn,
    QuizAttemptOut,
    QuizOut,
    QuizPhase,
    QuizQuestion,
    QuizQuestionPublic,
)
from app.services import quiz_service

router = APIRouter()


def _complete_parsed(paper_id: str) -> Dict[str, Any]:
    parsed = db.get_parsed(paper_id)
    if parsed is None:
        raise HTTPException(status_code=404, detail=f"Paper '{paper_id}' not found.")
    progress = db.get_progress(paper_id)
    if progress is None or progress.status != "complete":
        status = progress.status if progress else "unknown"
        raise HTTPException(
            status_code=409, detail=f"Paper is {status}; wait until it is complete."
        )
    return parsed


def _bank(paper_id: str) -> Tuple[List[QuizQuestion], str]:
    """The stored question bank, generating it on first use."""
    parsed = _complete_parsed(paper_id)
    stored = db.get_quiz(paper_id)
    if stored is None:
        try:
            questions, source = quiz_service.generate_quiz(parsed)
        except quiz_service.QuizUnavailable as exc:
            raise HTTPException(status_code=422, detail=str(exc)) from exc
        db.save_quiz(paper_id, [q.model_dump() for q in questions], source)
        stored = db.get_quiz(paper_id)  # first writer wins under concurrency
    raw, source = stored  # type: ignore[misc]
    return [QuizQuestion.model_validate(q) for q in raw], source


@router.get("/{paper_id}/quiz", response_model=QuizOut)
async def get_quiz(paper_id: str, phase: QuizPhase = Query("pre")) -> QuizOut:
    bank, source = await run_in_threadpool(_bank, paper_id)
    return QuizOut(
        paper_id=paper_id, phase=phase, source=source,  # type: ignore[arg-type]
        questions=[
            QuizQuestionPublic(
                id=q.id, concept=q.concept, prompt=q.prompt, choices=q.choices,
                source_page=q.source.page_number,
            )
            for q in bank if q.phase == phase
        ],
    )


def _submit(paper_id: str, phase: QuizPhase, body: QuizAttemptIn) -> QuizAttemptOut:
    bank, _ = _bank(paper_id)
    try:
        result = quiz_service.grade_attempt(paper_id, phase, bank, body.answers)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    attempt_id = db.add_attempt(paper_id, phase, result.score, result.model_dump())
    return result.model_copy(update={"attempt_id": attempt_id})


@router.post("/{paper_id}/quiz/{phase}", response_model=QuizAttemptOut)
async def submit_quiz(paper_id: str, phase: QuizPhase, body: QuizAttemptIn) -> QuizAttemptOut:
    return await run_in_threadpool(_submit, paper_id, phase, body)


@router.get("/{paper_id}/explain-prompts", response_model=List[ExplainPrompt])
async def get_explain_prompts(paper_id: str) -> List[ExplainPrompt]:
    parsed = await run_in_threadpool(_complete_parsed, paper_id)
    return await run_in_threadpool(quiz_service.explain_prompts, parsed)


def _explain(paper_id: str, body: ExplainIn) -> ExplainGrade:
    parsed = _complete_parsed(paper_id)
    prompt = next(
        (p for p in quiz_service.explain_prompts(parsed) if p.id == body.prompt_id), None
    )
    if prompt is None:
        raise HTTPException(status_code=404, detail=f"Unknown prompt '{body.prompt_id}'.")
    text = body.text.strip()
    if not text:
        raise HTTPException(status_code=422, detail="Write an explanation first.")
    grade = quiz_service.grade_explanation(parsed, prompt, text)
    attempt_id = db.add_explanation(
        paper_id, prompt.id, prompt.concept, text, grade.score, grade.model_dump()
    )
    return grade.model_copy(update={"attempt_id": attempt_id})


@router.post("/{paper_id}/explain", response_model=ExplainGrade)
async def explain_back(paper_id: str, body: ExplainIn) -> ExplainGrade:
    return await run_in_threadpool(_explain, paper_id, body)


def _analytics(paper_id: str) -> AnalyticsOut:
    bank, _ = _bank(paper_id)
    return quiz_service.compute_analytics(
        paper_id, bank, db.list_attempts(paper_id), db.list_explanations(paper_id)
    )


@router.get("/{paper_id}/analytics", response_model=AnalyticsOut)
async def get_analytics(paper_id: str) -> AnalyticsOut:
    return await run_in_threadpool(_analytics, paper_id)
