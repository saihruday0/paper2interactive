"""
processor.py: checkpointed, section-by-section paper processing.

Each section's result is saved to SQLite the moment it finishes. Re-running
`process_paper` skips sections already 'done', so a failure or restart resumes
instead of starting over. Everything here is blocking; run it in a thread.
"""

from __future__ import annotations

import logging
import threading

from app import db
from app.services import llm_service

logger = logging.getLogger(__name__)

_active: set[str] = set()
_lock = threading.Lock()


def process_paper(paper_id: str) -> None:
    """Process every section that is not 'done', then finalize the paper."""
    with _lock:
        if paper_id in _active:  # already being processed in this process
            return
        _active.add(paper_id)
    try:
        _process(paper_id)
    finally:
        with _lock:
            _active.discard(paper_id)


def _process(paper_id: str) -> None:
    parsed = db.get_parsed(paper_id)
    if parsed is None:
        return
    db.set_paper_status(paper_id, "processing")

    for state in db.get_section_states(paper_id):
        if state["status"] == "done":
            continue  # checkpoint exists: do not call the LLM again
        if not db.paper_exists(paper_id):  # deleted while processing: stop quietly
            return
        idx = state["idx"]
        db.set_section(paper_id, idx, "running")
        try:
            summary, source = llm_service.summarize_section(parsed, idx)
        except Exception as exc:
            logger.warning("Section %s of %s failed: %s", idx, paper_id, exc)
            msg = f"{type(exc).__name__}: {exc}"
            db.set_section(paper_id, idx, "failed", error=msg)
            db.set_paper_status(paper_id, "failed", f"Section {idx + 1} failed.")
            return
        db.set_section(paper_id, idx, "done", summary=summary, source=source)

    states = db.get_section_states(paper_id)
    summaries = {s["idx"]: s["summary"] for s in states}
    try:
        paper, paper_source = llm_service.finalize_paper(parsed, paper_id, summaries)
    except Exception as exc:  # assembly bug; do not leave the paper 'processing'
        logger.exception("Finalizing %s failed", paper_id)
        db.set_paper_status(paper_id, "failed", f"{type(exc).__name__}: {exc}")
        return
    # A paper is "llm" only if every step really came from a provider.
    all_llm = paper_source == "llm" and all(s["source"] == "llm" for s in states)
    db.save_result(paper_id, paper, "llm" if all_llm else "mock")


def retry_section(paper_id: str, idx: int) -> bool:
    """Reset a failed section so process_paper picks it up. False if not failed."""
    states = {s["idx"]: s for s in db.get_section_states(paper_id)}
    if idx not in states or states[idx]["status"] != "failed":
        return False
    db.set_section(paper_id, idx, "pending")
    db.set_paper_status(paper_id, "processing")
    return True


def resume_incomplete() -> None:
    """On startup: pick up papers a crash or restart left half-processed."""
    db.reset_interrupted()
    for paper_id in db.paper_ids_with_status("processing"):
        process_paper(paper_id)
