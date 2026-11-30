"""
db.py: SQLite storage for papers and per-section checkpoints.

The path comes from DATABASE_PATH (default backend/data/paper2interactive.db)
and is read on every call, so tests can point it at a temp file.
"""

from __future__ import annotations

import json
import os
import sqlite3
import time
from contextlib import contextmanager
from pathlib import Path
from typing import Any, Dict, Iterator, List, Optional

from app.schemas import PaperData, PaperProgress, PaperSummary, SectionProgress

_DEFAULT_PATH = Path(__file__).resolve().parents[1] / "data" / "paper2interactive.db"

_SCHEMA = """
CREATE TABLE IF NOT EXISTS papers (
    id          TEXT PRIMARY KEY,
    status      TEXT NOT NULL,
    parsed_json TEXT NOT NULL,
    result_json TEXT,
    source      TEXT NOT NULL DEFAULT 'mock',
    error       TEXT,
    created_at  REAL NOT NULL,
    updated_at  REAL NOT NULL
);
CREATE TABLE IF NOT EXISTS sections (
    paper_id TEXT NOT NULL REFERENCES papers(id) ON DELETE CASCADE,
    idx      INTEGER NOT NULL,
    status   TEXT NOT NULL,
    summary  TEXT,
    source   TEXT,
    error    TEXT,
    PRIMARY KEY (paper_id, idx)
);
CREATE TABLE IF NOT EXISTS figures (
    paper_id TEXT NOT NULL REFERENCES papers(id) ON DELETE CASCADE,
    idx      INTEGER NOT NULL,
    data     BLOB NOT NULL,
    PRIMARY KEY (paper_id, idx)
);
CREATE TABLE IF NOT EXISTS paper_facets (
    paper_id    TEXT PRIMARY KEY REFERENCES papers(id) ON DELETE CASCADE,
    facets_json TEXT NOT NULL,
    source      TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS section_levels (
    paper_id  TEXT NOT NULL REFERENCES papers(id) ON DELETE CASCADE,
    level     TEXT NOT NULL,
    data_json TEXT NOT NULL,
    source    TEXT NOT NULL,
    PRIMARY KEY (paper_id, level)
);
CREATE TABLE IF NOT EXISTS prerequisites (
    paper_id  TEXT PRIMARY KEY REFERENCES papers(id) ON DELETE CASCADE,
    data_json TEXT NOT NULL,
    source    TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS section_levels (
    paper_id  TEXT NOT NULL REFERENCES papers(id) ON DELETE CASCADE,
    level     TEXT NOT NULL,
    data_json TEXT NOT NULL,
    source    TEXT NOT NULL,
    PRIMARY KEY (paper_id, level)
);
CREATE TABLE IF NOT EXISTS prerequisites (
    paper_id  TEXT PRIMARY KEY REFERENCES papers(id) ON DELETE CASCADE,
    data_json TEXT NOT NULL,
    source    TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS similar_papers (
    paper_id   TEXT PRIMARY KEY REFERENCES papers(id) ON DELETE CASCADE,
    status     TEXT NOT NULL,
    items_json TEXT NOT NULL,
    fetched_at REAL NOT NULL
);
CREATE TABLE IF NOT EXISTS quizzes (
    paper_id  TEXT PRIMARY KEY REFERENCES papers(id) ON DELETE CASCADE,
    bank_json TEXT NOT NULL,
    source    TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS quiz_attempts (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    paper_id   TEXT NOT NULL REFERENCES papers(id) ON DELETE CASCADE,
    phase      TEXT NOT NULL,
    score      REAL NOT NULL,
    result_json TEXT NOT NULL,
    created_at REAL NOT NULL
);
CREATE TABLE IF NOT EXISTS explanations (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    paper_id   TEXT NOT NULL REFERENCES papers(id) ON DELETE CASCADE,
    prompt_id  TEXT NOT NULL,
    concept    TEXT NOT NULL,
    answer     TEXT NOT NULL,
    score      REAL NOT NULL,
    grade_json TEXT NOT NULL,
    created_at REAL NOT NULL
);
"""


def db_path() -> Path:
    raw = os.getenv("DATABASE_PATH", "").strip()
    return Path(raw) if raw else _DEFAULT_PATH


@contextmanager
def connect() -> Iterator[sqlite3.Connection]:
    path = db_path()
    path.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(path, timeout=30)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    try:
        conn.executescript(_SCHEMA)
        with conn:  # commit on success, roll back on error
            yield conn
    finally:
        conn.close()


# --- papers ---------------------------------------------------------------- #

def create_paper(
    paper_id: str, parsed: Dict[str, Any], figure_images: Optional[List[bytes]] = None
) -> None:
    now = time.time()
    with connect() as c:
        c.execute(
            "INSERT INTO papers (id, status, parsed_json, created_at, updated_at) "
            "VALUES (?, 'processing', ?, ?, ?)",
            (paper_id, json.dumps(parsed), now, now),
        )
        c.executemany(
            "INSERT INTO sections (paper_id, idx, status) VALUES (?, ?, 'pending')",
            [(paper_id, i) for i in range(len(parsed.get("sections") or []))],
        )
        if figure_images:
            c.executemany(
                "INSERT INTO figures (paper_id, idx, data) VALUES (?, ?, ?)",
                [(paper_id, i, img) for i, img in enumerate(figure_images)],
            )


def get_figure_image(paper_id: str, idx: int) -> Optional[bytes]:
    with connect() as c:
        row = c.execute(
            "SELECT data FROM figures WHERE paper_id = ? AND idx = ?", (paper_id, idx)
        ).fetchone()
    return bytes(row["data"]) if row else None


def get_parsed(paper_id: str) -> Optional[Dict[str, Any]]:
    with connect() as c:
        row = c.execute("SELECT parsed_json FROM papers WHERE id = ?", (paper_id,)).fetchone()
    return json.loads(row["parsed_json"]) if row else None


def set_paper_status(paper_id: str, status: str, error: Optional[str] = None) -> None:
    with connect() as c:
        c.execute(
            "UPDATE papers SET status = ?, error = ?, updated_at = ? WHERE id = ?",
            (status, error, time.time(), paper_id),
        )


def save_result(paper_id: str, paper: PaperData, source: str) -> None:
    with connect() as c:
        c.execute(
            "UPDATE papers SET status = 'complete', result_json = ?, source = ?, "
            "error = NULL, updated_at = ? WHERE id = ?",
            (paper.model_dump_json(), source, time.time(), paper_id),
        )


def get_result(paper_id: str) -> Optional[tuple[PaperData, str]]:
    """The finished paper and its source ("llm" | "mock"), or None if not complete."""
    with connect() as c:
        row = c.execute(
            "SELECT result_json, source FROM papers WHERE id = ? AND status = 'complete'",
            (paper_id,),
        ).fetchone()
    if row is None or not row["result_json"]:
        return None
    return PaperData.model_validate_json(row["result_json"]), row["source"]


def paper_exists(paper_id: str) -> bool:
    with connect() as c:
        row = c.execute("SELECT 1 FROM papers WHERE id = ?", (paper_id,)).fetchone()
    return row is not None


def delete_paper(paper_id: str) -> bool:
    """Delete a paper and (via ON DELETE CASCADE) its sections. False if unknown."""
    with connect() as c:
        cur = c.execute("DELETE FROM papers WHERE id = ?", (paper_id,))
    return cur.rowcount > 0


def list_papers() -> List[PaperSummary]:
    """All stored papers, newest first. Title/authors prefer the finished result."""
    with connect() as c:
        rows = c.execute(
            "SELECT p.id, p.status, p.parsed_json, p.result_json, p.created_at, "
            "(SELECT COUNT(*) FROM sections s WHERE s.paper_id = p.id) AS total, "
            "(SELECT COUNT(*) FROM sections s WHERE s.paper_id = p.id "
            " AND s.status = 'done') AS done "
            "FROM papers p ORDER BY p.created_at DESC, p.rowid DESC"
        ).fetchall()

    out: List[PaperSummary] = []
    for r in rows:
        parsed = json.loads(r["parsed_json"])
        title = (parsed.get("title") or "").strip()
        authors = list((parsed.get("metadata") or {}).get("authors") or [])
        if r["result_json"]:
            result = json.loads(r["result_json"])
            title = (result.get("title") or "").strip() or title
            authors = result.get("authors") or authors
        out.append(
            PaperSummary(
                paper_id=r["id"],
                title=title or "Untitled paper",
                authors=authors,
                page_count=int(parsed.get("page_count") or 0),
                status=r["status"],
                created_at=r["created_at"],
                sections_done=r["done"],
                sections_total=r["total"],
            )
        )
    return out


def paper_ids_with_status(status: str) -> List[str]:
    with connect() as c:
        rows = c.execute(
            "SELECT id FROM papers WHERE status = ? ORDER BY created_at", (status,)
        ).fetchall()
    return [r["id"] for r in rows]


# --- sections (checkpoints) ------------------------------------------------ #

def set_section(
    paper_id: str,
    idx: int,
    status: str,
    summary: Optional[str] = None,
    source: Optional[str] = None,
    error: Optional[str] = None,
) -> None:
    """Write one section's state. A 'done' write is the checkpoint."""
    with connect() as c:
        c.execute(
            "UPDATE sections SET status = ?, summary = COALESCE(?, summary), "
            "source = COALESCE(?, source), error = ? WHERE paper_id = ? AND idx = ?",
            (status, summary, source, error, paper_id, idx),
        )


def get_section_states(paper_id: str) -> List[Dict[str, Any]]:
    with connect() as c:
        rows = c.execute(
            "SELECT idx, status, summary, source, error FROM sections "
            "WHERE paper_id = ? ORDER BY idx",
            (paper_id,),
        ).fetchall()
    return [dict(r) for r in rows]


def reset_interrupted() -> None:
    """After a crash/restart, sections left 'running' go back to 'pending'."""
    with connect() as c:
        c.execute("UPDATE sections SET status = 'pending' WHERE status = 'running'")


def get_progress(paper_id: str) -> Optional[PaperProgress]:
    parsed = get_parsed(paper_id)
    if parsed is None:
        return None
    with connect() as c:
        paper = c.execute(
            "SELECT status, error FROM papers WHERE id = ?", (paper_id,)
        ).fetchone()
    states = get_section_states(paper_id)
    sections = parsed.get("sections") or []
    return PaperProgress(
        paper_id=paper_id,
        status=paper["status"],
        error=paper["error"],
        sections=[
            SectionProgress(
                index=s["idx"],
                section_name=sections[s["idx"]]["section_name"],
                page_number=max(1, int(sections[s["idx"]]["page_number"])),
                status=s["status"],
                error=s["error"],
            )
            for s in states
        ],
    )


# --- understanding analytics (feature 6) ------------------------------------ #

def get_quiz(paper_id: str) -> Optional[tuple[List[Dict[str, Any]], str]]:
    with connect() as c:
        row = c.execute(
            "SELECT bank_json, source FROM quizzes WHERE paper_id = ?", (paper_id,)
        ).fetchone()
    return (json.loads(row["bank_json"]), row["source"]) if row else None


def save_quiz(paper_id: str, bank: List[Dict[str, Any]], source: str) -> None:
    """First writer wins, so concurrent first requests agree on one bank."""
    with connect() as c:
        c.execute(
            "INSERT OR IGNORE INTO quizzes (paper_id, bank_json, source) VALUES (?, ?, ?)",
            (paper_id, json.dumps(bank), source),
        )


def add_attempt(paper_id: str, phase: str, score: float, result: Dict[str, Any]) -> int:
    with connect() as c:
        cur = c.execute(
            "INSERT INTO quiz_attempts (paper_id, phase, score, result_json, created_at) "
            "VALUES (?, ?, ?, ?, ?)",
            (paper_id, phase, score, json.dumps(result), time.time()),
        )
    return int(cur.lastrowid)


def list_attempts(paper_id: str) -> List[Dict[str, Any]]:
    """All quiz attempts, oldest first."""
    with connect() as c:
        rows = c.execute(
            "SELECT id, phase, score, result_json FROM quiz_attempts "
            "WHERE paper_id = ? ORDER BY id",
            (paper_id,),
        ).fetchall()
    return [
        {"id": r["id"], "phase": r["phase"], "score": r["score"],
         "result": json.loads(r["result_json"])}
        for r in rows
    ]


def add_explanation(
    paper_id: str, prompt_id: str, concept: str, answer: str, score: float,
    grade: Dict[str, Any],
) -> int:
    with connect() as c:
        cur = c.execute(
            "INSERT INTO explanations (paper_id, prompt_id, concept, answer, score, "
            "grade_json, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
            (paper_id, prompt_id, concept, answer, score, json.dumps(grade), time.time()),
        )
    return int(cur.lastrowid)


def list_explanations(paper_id: str) -> List[Dict[str, Any]]:
    """All graded explanations, oldest first."""
    with connect() as c:
        rows = c.execute(
            "SELECT id, prompt_id, concept, score FROM explanations "
            "WHERE paper_id = ? ORDER BY id",
            (paper_id,),
        ).fetchall()
    return [dict(r) for r in rows]


# --- compare papers (feature 7) ---------------------------------------------- #

def get_facets(paper_id: str) -> Optional[tuple[Dict[str, Any], str]]:
    with connect() as c:
        row = c.execute(
            "SELECT facets_json, source FROM paper_facets WHERE paper_id = ?", (paper_id,)
        ).fetchone()
    return (json.loads(row["facets_json"]), row["source"]) if row else None


def save_facets(paper_id: str, facets: Dict[str, Any], source: str) -> None:
    """First writer wins, so concurrent comparisons agree on one result."""
    with connect() as c:
        c.execute(
            "INSERT OR IGNORE INTO paper_facets (paper_id, facets_json, source) VALUES (?, ?, ?)",
            (paper_id, json.dumps(facets), source),
        )


# --- similar papers (feature 8) ---------------------------------------------- #

def get_similar(paper_id: str) -> Optional[Dict[str, Any]]:
    """Cached lookup {status, items, fetched_at}, or None."""
    with connect() as c:
        row = c.execute(
            "SELECT status, items_json, fetched_at FROM similar_papers WHERE paper_id = ?",
            (paper_id,),
        ).fetchone()
    if row is None:
        return None
    return {"status": row["status"], "items": json.loads(row["items_json"]),
            "fetched_at": row["fetched_at"]}


def save_similar(paper_id: str, status: str, items: List[Dict[str, Any]], fetched_at: float) -> None:
    """Insert or replace (cache entries expire and are refreshed)."""
    with connect() as c:
        c.execute(
            "INSERT OR REPLACE INTO similar_papers (paper_id, status, items_json, fetched_at) "
            "VALUES (?, ?, ?, ?)",
            (paper_id, status, json.dumps(items), fetched_at),
        )


# --- levels and prerequisites (feature 14): first writer wins ------------------- #

def get_levels(paper_id: str, level: str) -> Optional[tuple[List[str], str]]:
    with connect() as c:
        row = c.execute(
            "SELECT data_json, source FROM section_levels WHERE paper_id = ? AND level = ?",
            (paper_id, level),
        ).fetchone()
    return (json.loads(row["data_json"]), row["source"]) if row else None


def save_levels(paper_id: str, level: str, summaries: List[str], source: str) -> None:
    with connect() as c:
        c.execute(
            "INSERT OR IGNORE INTO section_levels (paper_id, level, data_json, source) "
            "VALUES (?, ?, ?, ?)",
            (paper_id, level, json.dumps(summaries), source),
        )


def get_prerequisites(paper_id: str) -> Optional[tuple[Optional[Dict[str, Any]], str]]:
    with connect() as c:
        row = c.execute(
            "SELECT data_json, source FROM prerequisites WHERE paper_id = ?", (paper_id,)
        ).fetchone()
    return (json.loads(row["data_json"]), row["source"]) if row else None


def save_prerequisites(paper_id: str, visual: Optional[Dict[str, Any]], source: str) -> None:
    with connect() as c:
        c.execute(
            "INSERT OR IGNORE INTO prerequisites (paper_id, data_json, source) VALUES (?, ?, ?)",
            (paper_id, json.dumps(visual), source),
        )


# --- levels and prerequisites (feature 14): first writer wins ------------------- #

def get_levels(paper_id: str, level: str) -> Optional[tuple[List[str], str]]:
    with connect() as c:
        row = c.execute(
            "SELECT data_json, source FROM section_levels WHERE paper_id = ? AND level = ?",
            (paper_id, level),
        ).fetchone()
    return (json.loads(row["data_json"]), row["source"]) if row else None


def save_levels(paper_id: str, level: str, summaries: List[str], source: str) -> None:
    with connect() as c:
        c.execute(
            "INSERT OR IGNORE INTO section_levels (paper_id, level, data_json, source) "
            "VALUES (?, ?, ?, ?)",
            (paper_id, level, json.dumps(summaries), source),
        )


def get_prerequisites(paper_id: str) -> Optional[tuple[Optional[Dict[str, Any]], str]]:
    with connect() as c:
        row = c.execute(
            "SELECT data_json, source FROM prerequisites WHERE paper_id = ?", (paper_id,)
        ).fetchone()
    return (json.loads(row["data_json"]), row["source"]) if row else None


def save_prerequisites(paper_id: str, visual: Optional[Dict[str, Any]], source: str) -> None:
    with connect() as c:
        c.execute(
            "INSERT OR IGNORE INTO prerequisites (paper_id, data_json, source) VALUES (?, ?, ?)",
            (paper_id, json.dumps(visual), source),
        )
