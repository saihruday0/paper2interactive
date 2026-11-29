"""
source_verifier.py: match candidate quotes against the parser's text.

A candidate (from the LLM or the mock) is only ever a *search string*. When it is
found in the PDF text, the returned `SourceRef` carries the parser's own wording
and the page it was found on. When it is not found the ref is flagged
`verified=False` so the UI can show it as "unverified".

Matching ignores case, whitespace runs, ligatures, curly quotes and
end-of-line hyphenation ("mod-\nel" == "model").
"""

from __future__ import annotations

import re
import unicodedata
from typing import Any, Dict, List, Optional, Tuple

from app.schemas import SourceRef

MIN_QUOTE_CHARS = 8
_MAX_UNVERIFIED_CHARS = 300

_HYPHENS = "-‐‑"
_CHAR_MAP = {
    "‘": "'", "’": "'", "“": '"', "”": '"',
    "–": "-", "—": "-", "−": "-",
}


def _normalize(text: str) -> Tuple[str, List[int]]:
    """Lower-case/whitespace/hyphenation-normalised text plus a map to original offsets."""
    chars: List[str] = []
    idx: List[int] = []
    i, n = 0, len(text)
    while i < n:
        ch = text[i]
        if ch == "­":  # soft hyphen
            i += 1
            continue
        if ch in _HYPHENS and i > 0 and text[i - 1].isalpha():
            j = i + 1
            while j < n and text[j].isspace():
                j += 1
            if j > i + 1 and j < n and text[j].isalpha() and text[j].islower():
                i = j  # drop "- " line-break hyphenation
                continue
        if ch.isspace():
            if chars and chars[-1] != " ":
                chars.append(" ")
                idx.append(i)
            i += 1
            continue
        for c in unicodedata.normalize("NFKC", _CHAR_MAP.get(ch, ch)).casefold():
            chars.append(c)
            idx.append(i)
        i += 1
    return "".join(chars), idx


def _collapse(text: str) -> str:
    return re.sub(r"\s+", " ", text).strip()


class SourceIndex:
    """Normalised view of a parsed paper, built once and queried many times."""

    def __init__(self, parsed: Dict[str, Any]):
        self._pages: List[Tuple[int, str, List[int], str]] = []
        for p in parsed.get("pages") or []:
            text = p.get("text") or ""
            norm, idx = _normalize(text)
            self._pages.append((int(p["page_number"]), norm, idx, text))

        self._sections: List[Tuple[int, int, str]] = []  # (page, page_end, normalised)
        for sec in parsed.get("sections") or []:
            norm, _ = _normalize(sec.get("grounded_text") or "")
            start = int(sec.get("page_number") or 1)
            self._sections.append((start, int(sec.get("page_end") or start), norm))

    def _page_range(self, hint: Optional[int]) -> Optional[Tuple[int, int]]:
        if hint is not None and 0 <= hint < len(self._sections):
            return self._sections[hint][0], self._sections[hint][1]
        return None

    def _find_in_pages(self, needle: str, hint: Optional[int]):
        rng = self._page_range(hint)
        ordered = self._pages
        if rng:  # try the hinted section's pages first
            inside = [p for p in self._pages if rng[0] <= p[0] <= rng[1]]
            ordered = inside + [p for p in self._pages if p not in inside]
        for page, norm, idx, text in ordered:
            pos = norm.find(needle)
            if pos != -1:
                start = idx[pos]
                end = idx[pos + len(needle) - 1] + 1
                return page, _collapse(text[start:end])
        return None

    def _find_section(self, needle: str, page: int, hint: Optional[int]) -> Optional[int]:
        order = list(range(len(self._sections)))
        if hint is not None and hint in order:
            order.remove(hint)
            order.insert(0, hint)
        for i in order:
            if needle in self._sections[i][2]:
                return i
        for i, (start, end, _) in enumerate(self._sections):
            if start <= page <= end:
                return i
        return None

    def locate(self, candidate: str, hint_section: Optional[int] = None) -> Optional[SourceRef]:
        """
        Return a SourceRef for `candidate`, or None if it is too short to be a
        meaningful quote. Unmatched candidates come back with verified=False.
        """
        needle, _ = _normalize(candidate or "")
        needle = needle.strip()
        if len(needle) < MIN_QUOTE_CHARS:
            return None

        found = self._find_in_pages(needle, hint_section)
        if found is not None:
            page, quote = found
            return SourceRef(
                page_number=max(1, page),
                quote=quote,
                section_index=self._find_section(needle, page, hint_section),
                verified=True,
            )

        rng = self._page_range(hint_section)
        page = rng[0] if rng else (self._pages[0][0] if self._pages else 1)
        return SourceRef(
            page_number=max(1, page),
            quote=_collapse(candidate)[:_MAX_UNVERIFIED_CHARS],
            section_index=hint_section if rng else None,
            verified=False,
        )
