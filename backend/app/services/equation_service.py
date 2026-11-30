"""Equation helpers (feature 12): LaTeX sanitising and the symbol explorer data.

A symbol only gets a meaning when the paper defines it: the definition must be a
sentence found verbatim in the PDF text (via `SourceIndex`). Anything else is
returned with no meaning and no source, and the UI shows "not defined in paper".
Nothing is guessed.
"""

from __future__ import annotations

import re
from typing import Any, Dict, Iterable, List, Optional

from ..schemas import EquationSymbol
from .source_verifier import SourceIndex

MAX_SYMBOLS = 8
_MAX_MEANING = 120
_MAX_LATEX = 500

# Commands that read files, run macros or inject HTML. KaTeX blocks most of
# these itself (trust is off in the UI); this is defence in depth.
_BAD_LATEX = re.compile(
    r"\\(?:href|url|include|input|write|read|def|edef|gdef|newcommand|renewcommand|"
    r"html\w*|includegraphics|catcode|csname|expandafter|verb|style|class|id|data)\b",
    re.I,
)


def sanitize_latex(raw: Any) -> Optional[str]:
    """A short, balanced, command-safe LaTeX string, or None."""
    if not isinstance(raw, str):
        return None
    text = raw.strip()
    # Strip $...$ / \[...\] wrappers models like to add.
    text = re.sub(r"^(\$\$?|\\\[|\\\()\s*|\s*(\$\$?|\\\]|\\\))$", "", text).strip()
    if not text or len(text) > _MAX_LATEX or "\n\n" in text:
        return None
    if _BAD_LATEX.search(text) or any(ord(c) < 32 and c not in "\n\t" for c in text):
        return None
    depth = 0
    for ch in text:
        depth += ch == "{"
        depth -= ch == "}"
        if depth < 0:
            return None
    return text if depth == 0 else None


# --- symbol detection (mock path) -------------------------------------------- #

_GREEK = "αβγδεζηθικλμνξοπρστυφχψωΓΔΘΛΞΠΣΦΨΩ"
_LATIN = r"(?<![A-Za-z\\])[A-Za-z](?![A-Za-z])"  # a lone letter, not part of a word or \command
_TOKEN = re.compile("([" + _GREEK + "]|" + _LATIN + ")")
_DEFINES = r"(?:is|are|denotes?|represents?|stands\s+for|refers\s+to)"


def candidate_symbols(equation: str) -> List[str]:
    """Distinct single-letter / Greek symbols appearing in the equation, in order."""
    seen: List[str] = []
    for m in _TOKEN.finditer(equation or ""):
        sym = m.group(1)
        if sym not in seen:
            seen.append(sym)
    return seen[:MAX_SYMBOLS]


def _definition_for(symbol: str, sentences: Iterable[str]) -> Optional[tuple]:
    """(sentence, meaning phrase) for the first sentence that defines `symbol`."""
    sym = re.escape(symbol)
    pat = re.compile(
        rf"(?<![A-Za-z0-9]){sym}(?![A-Za-z0-9])\s*(?:\([^)]{{0,20}}\)\s*)?{_DEFINES}\s+"
        rf"(?:the\s+|a\s+|an\s+)?([^.;,()]{{3,80}})"
    )
    for sent in sentences:
        m = pat.search(sent)
        if m:
            meaning = re.sub(r"\s+", " ", m.group(1)).strip(" ,;:")
            # Cut at a trailing clause so "learning rate and w denotes ..." stays short.
            meaning = re.split(r"\s+(?:and|while|where|which|that)\s+", meaning)[0].strip()
            if len(meaning) >= 3:
                return sent, meaning[:_MAX_MEANING]
    return None


def extract_symbols(
    equation: str, parsed: Dict[str, Any], index: SourceIndex
) -> List[EquationSymbol]:
    """Deterministic symbol list for the no-key path."""
    sentences: List[str] = []
    for sec in parsed.get("sections") or []:
        sentences.extend(re.split(r"(?<=[.!?])\s+", sec.get("grounded_text") or ""))
    out: List[EquationSymbol] = []
    for sym in candidate_symbols(equation):
        hit = _definition_for(sym, sentences)
        src = index.locate(hit[0]) if hit else None
        if hit and src is not None and src.verified:
            out.append(EquationSymbol(symbol=sym, meaning=hit[1], source=src))
        else:
            out.append(EquationSymbol(symbol=sym))
    return out


# --- symbol sanitising (LLM path) -------------------------------------------- #

def sanitize_symbols(
    raw: Any, equation: str, latex: Optional[str], index: SourceIndex
) -> List[EquationSymbol]:
    """Keep symbols that occur in the equation; meaning only with a verified quote."""
    out: List[EquationSymbol] = []
    seen: set = set()
    haystack = f"{equation or ''}\n{latex or ''}"
    for item in raw if isinstance(raw, list) else []:
        sym = str(getattr(item, "symbol", "") or "").strip()
        if not sym or len(sym) > 12 or sym in seen or sym not in haystack:
            continue
        seen.add(sym)
        meaning = re.sub(r"\s+", " ", str(getattr(item, "meaning", "") or "")).strip()[:_MAX_MEANING]
        quote = str(getattr(item, "quote", "") or "").strip()
        src = index.locate(quote) if quote else None
        if meaning and src is not None and src.verified:
            out.append(EquationSymbol(symbol=sym, meaning=meaning, source=src))
        else:
            out.append(EquationSymbol(symbol=sym))  # not defined (verifiably) in the paper
        if len(out) >= MAX_SYMBOLS:
            break
    return out
