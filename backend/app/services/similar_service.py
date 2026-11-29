"""
similar_service.py: similar-paper suggestions from the Semantic Scholar APIs (feature 8).

Two server-side calls: match the paper by title, then fetch recommendations for
the matched paper. Only the (public) title is sent. A match is accepted only if
the returned title really is this paper's title, so recommendations are never
shown for a guessed paper. Every upstream problem becomes status "unavailable";
this module never raises for network reasons.

Env: SEMANTIC_SCHOLAR_API_KEY (optional, sent as x-api-key), S2_TIMEOUT_SECONDS
(default 8), S2_ENABLED=0 turns the lookup off.
"""

from __future__ import annotations

import json
import logging
import os
import re
import urllib.error
import urllib.parse
import urllib.request
from typing import Any, Dict, List, Optional, Tuple

from app.schemas import SimilarPaper, SimilarStatus

logger = logging.getLogger(__name__)

BASE_URL = "https://api.semanticscholar.org"
MATCH_PATH = "/graph/v1/paper/search/match"
RECS_PATH = "/recommendations/v1/papers/forpaper/{paper_id}"
MAX_RESULTS = 5
MAX_AUTHORS = 4
TITLE_MATCH_THRESHOLD = 0.8
_MIN_TITLE_CHARS = 8


class Unavailable(Exception):
    """The upstream API could not be used (timeout, rate limit, 5xx, bad body)."""


def enabled() -> bool:
    return os.getenv("S2_ENABLED", "1").strip().lower() not in {"0", "false", "no", "off"}


def _timeout() -> float:
    try:
        return max(1.0, float(os.getenv("S2_TIMEOUT_SECONDS", "8")))
    except ValueError:
        return 8.0


def _headers() -> Dict[str, str]:
    key = os.getenv("SEMANTIC_SCHOLAR_API_KEY", "").strip()
    return {"x-api-key": key} if key else {}


def _get_json(path: str, params: Dict[str, Any]) -> Optional[Dict[str, Any]]:
    """GET and decode JSON. None on 404; raises Unavailable on any other problem."""
    url = f"{BASE_URL}{path}?{urllib.parse.urlencode(params)}"
    request = urllib.request.Request(url, headers=_headers())
    try:
        with urllib.request.urlopen(request, timeout=_timeout()) as resp:
            status, raw = resp.status, resp.read()
    except urllib.error.HTTPError as exc:
        status, raw = exc.code, b""
    except (urllib.error.URLError, OSError) as exc:  # includes timeouts
        raise Unavailable(type(exc).__name__) from exc
    if status == 404:
        return None
    if status != 200:
        raise Unavailable(f"HTTP {status}")
    try:
        body = json.loads(raw)
    except ValueError as exc:
        raise Unavailable("invalid JSON") from exc
    if not isinstance(body, dict):
        raise Unavailable("unexpected response shape")
    return body


_TOKEN = re.compile(r"[a-z0-9]+")


def _tokens(title: str) -> set:
    return set(_TOKEN.findall((title or "").lower()))


def titles_match(a: str, b: str) -> bool:
    """Jaccard overlap of lower-cased word sets, at least TITLE_MATCH_THRESHOLD."""
    ta, tb = _tokens(a), _tokens(b)
    if not ta or not tb:
        return False
    return len(ta & tb) / len(ta | tb) >= TITLE_MATCH_THRESHOLD


def _parse_paper(item: Any) -> Optional[SimilarPaper]:
    if not isinstance(item, dict):
        return None
    title = str(item.get("title") or "").strip()
    url = str(item.get("url") or "").strip()
    if not url and item.get("paperId"):
        url = f"https://www.semanticscholar.org/paper/{item['paperId']}"
    if not title or not re.match(r"https?://", url, re.IGNORECASE):
        return None
    authors = [
        str(a.get("name")).strip()
        for a in (item.get("authors") or [])
        if isinstance(a, dict) and str(a.get("name") or "").strip()
    ][:MAX_AUTHORS]
    year = item.get("year")
    return SimilarPaper(
        title=title, authors=authors, url=url,
        year=year if isinstance(year, int) and not isinstance(year, bool) else None,
    )


def find_similar(title: str) -> Tuple[SimilarStatus, List[SimilarPaper]]:
    """Blocking. (status, suggestions); never raises for upstream problems."""
    title = (title or "").strip()
    if len(title) < _MIN_TITLE_CHARS:
        return "unmatched", []
    try:
        found = _get_json(MATCH_PATH, {"query": title, "fields": "title,year"})
        data = (found or {}).get("data")
        match = data[0] if isinstance(data, list) and data and isinstance(data[0], dict) else None
        if match is None or not match.get("paperId") or not titles_match(
            title, str(match.get("title") or "")
        ):
            return "unmatched", []
        recs = _get_json(
            RECS_PATH.format(paper_id=match["paperId"]),
            {"fields": "title,authors,year,url", "limit": MAX_RESULTS},
        )
    except Unavailable as exc:
        logger.warning("Semantic Scholar unavailable: %s", exc)
        return "unavailable", []
    if recs is None:
        return "unmatched", []
    items = recs.get("recommendedPapers")
    papers = [p for p in map(_parse_paper, items if isinstance(items, list) else []) if p]
    return "ok", papers[:MAX_RESULTS]
