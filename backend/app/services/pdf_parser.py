"""
pdf_parser.py: PDF -> structured, page-tagged sections for Paper2Interactive.

Public API:
    extract_paper_structure(pdf_bytes: bytes) -> dict

Output shape:
{
    "title": str,
    "page_count": int,
    "metadata": {"title": str, "author": str, "authors": [str]},
    "pages": [{"page_number": int, "text": str}, ...],      # 1-indexed
    "sections": [
        {
            "section_name": str,
            "grounded_text": str,
            "page_number": int,      # page where the section starts (1-indexed)
            "page_end": int,         # last page the section touches
        },
        ...
    ],
    "used_fallback": bool,           # True if page-based chunking was used
    "ocr_pages": [int],              # pages re-read with OCR (garbled embedded text)
    "low_quality_pages": [int],      # pages still unreadable after OCR
    "warnings": [str],
}

`section_name`, `grounded_text` and `page_number` line up with schemas.Section
(the LLM layer adds `summary`).
"""

from __future__ import annotations

import logging
import os
import re
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple, Union

import fitz  # PyMuPDF

logger = logging.getLogger(__name__)

PdfInput = Union[bytes, bytearray, str, Path]


class PDFParseError(ValueError):
    """Raised when the PDF cannot be opened or read at all."""


# --------------------------------------------------------------------------- #
# OCR / text-quality settings
# --------------------------------------------------------------------------- #

# Set environment variable PDF_OCR=0 to disable the OCR fallback entirely.
_OCR_ENABLED = os.getenv("PDF_OCR", "1") != "0"
_OCR_DPI = 300
_QUALITY_THRESHOLD = 0.6      # below this, a page's text is treated as garbled
_MIN_TOKENS_TO_JUDGE = 25     # too little text to score (title pages, figures)

_WORD_RE = re.compile(r"^[A-Za-z]+(?:[-'][A-Za-z]+)*$")
_VOWEL_RE = re.compile(r"[aeiouyAEIOUY]")
_NOISE_CHARS = set("~`\\^|<>{}_")


# --------------------------------------------------------------------------- #
# Heading heuristics
# --------------------------------------------------------------------------- #

# canonical name -> keyword alternatives (matched against a whole heading line)
_SECTION_KEYWORDS: Dict[str, List[str]] = {
    "Abstract": [r"abstract", r"summary"],
    "Introduction": [r"introduction", r"background", r"overview"],
    "Methodology": [
        r"methodology",
        r"methods?",
        r"materials\s+and\s+methods",
        r"methods\s+and\s+materials",
        r"proposed\s+(?:method|approach|model|algorithm)",
        r"approach",
        r"problem\s+(?:formulation|setup|statement)",
        r"model(?:\s+and\s+method)?",
    ],
    "Results": [
        r"results?",
        r"experiments?",
        r"experimental\s+(?:results|setup|evaluation)",
        r"results\s+and\s+discussion",
        r"evaluation",
        r"empirical\s+(?:results|evaluation)",
    ],
    "Discussion": [r"discussion", r"analysis"],
    "Conclusion": [
        r"conclusions?",
        r"conclusions?\s+and\s+future\s+work",
        r"concluding\s+remarks",
        r"future\s+work",
    ],
}

# Headings that end the useful body of the paper (not emitted as sections).
_TERMINATOR_KEYWORDS = [
    r"references?",
    r"bibliography",
    r"acknowledg(?:e)?ments?",
    r"appendix(?:\s+[a-z0-9]+)?",
    r"appendices",
    r"supplementary\s+(?:material|information)",
]

_NUM_PREFIX = r"(?:(?:\d+(?:\.\d+)*|[IVXivx]+|[A-Z])[\.\):]?\s+)?"
_TRAILING = r"\s*[:.\-\u2013\u2014]?\s*"

_SECTION_PATTERNS: List[Tuple[str, "re.Pattern[str]"]] = [
    (
        name,
        re.compile(
            rf"^{_NUM_PREFIX}(?:{'|'.join(kws)}){_TRAILING}$", re.IGNORECASE
        ),
    )
    for name, kws in _SECTION_KEYWORDS.items()
]

_TERMINATOR_PATTERN = re.compile(
    rf"^{_NUM_PREFIX}(?:{'|'.join(_TERMINATOR_KEYWORDS)}){_TRAILING}$",
    re.IGNORECASE,
)

# "Abstract: text..." / "Abstract— text..." on the same line.
_INLINE_ABSTRACT = re.compile(
    r"^\s*abstract\s*[:.\-\u2013\u2014]\s*(?P<rest>\S.*)$", re.IGNORECASE
)

_MAX_HEADING_LEN = 70
_MIN_HEADINGS_FOR_SECTIONING = 2
_FALLBACK_PAGES_PER_CHUNK = 1


# --------------------------------------------------------------------------- #
# Low-level helpers
# --------------------------------------------------------------------------- #

def _open_document(source: PdfInput) -> "fitz.Document":
    try:
        if isinstance(source, (bytes, bytearray)):
            if not source:
                raise PDFParseError("Empty PDF bytes.")
            doc = fitz.open(stream=bytes(source), filetype="pdf")
        else:
            path = Path(source)
            if not path.is_file():
                raise PDFParseError(f"PDF file not found: {path}")
            doc = fitz.open(str(path))
    except PDFParseError:
        raise
    except Exception as exc:  # fitz raises several exception types
        raise PDFParseError(f"Unable to open PDF: {exc}") from exc

    if doc.needs_pass and not doc.authenticate(""):
        doc.close()
        raise PDFParseError("PDF is password-protected.")
    return doc


def _normalize_ws(text: str) -> str:
    return re.sub(r"\s+", " ", text).strip()


def _clean_line(line: str) -> str:
    line = line.replace("\x00", "").replace("\u00ad", "")
    return line.strip()


def _join_lines(lines: List[str]) -> str:
    """Join lines into flowing text, repairing end-of-line hyphenation."""
    out = ""
    for raw in lines:
        line = raw.strip()
        if not line:
            continue
        if not out:
            out = line
        elif re.search(r"[A-Za-z]-$", out) and re.match(r"[a-z]", line):
            out = out[:-1] + line
        else:
            out += " " + line
    return _normalize_ws(out)


def _text_quality(text: str) -> float:
    """0..1 score: share of word-like tokens, penalised by symbol noise."""
    tokens = text.split()
    if len(tokens) < _MIN_TOKENS_TO_JUDGE:
        return 1.0
    judged = good = 0
    for tok in tokens:
        core = tok.strip(".,;:!?()[]\"'\u201c\u201d\u2018\u2019")
        if not core or core.isdigit():
            continue
        judged += 1
        if _WORD_RE.match(core) and (len(core) <= 2 or _VOWEL_RE.search(core)):
            good += 1
    if judged == 0:
        return 1.0
    noise = sum(1 for c in text if c in _NOISE_CHARS) / max(1, len(text))
    return (good / judged) * (1.0 - min(1.0, noise * 10))


def _ocr_page_text(page: "fitz.Page") -> str:
    """OCR the rendered page, ignoring any embedded text layer."""
    tp = page.get_textpage_ocr(flags=0, language="eng", dpi=_OCR_DPI, full=True)
    return page.get_text("text", sort=True, textpage=tp) or ""


def _extract_pages(
    doc: "fitz.Document", warnings: List[str]
) -> List[Dict[str, Any]]:
    """Return pages with 'lines', 'text', 'quality' and 'ocr_used'."""
    pages: List[Dict[str, Any]] = []
    ocr_available = _OCR_ENABLED
    ocr_failure_reported = False

    for idx in range(doc.page_count):
        page_number = idx + 1
        page = doc.load_page(idx)
        try:
            raw = page.get_text("text", sort=True) or ""
        except Exception as exc:
            logger.warning("Failed to read page %d: %s", page_number, exc)
            raw = ""

        quality = _text_quality(raw)
        ocr_used = False

        if quality < _QUALITY_THRESHOLD and ocr_available:
            try:
                ocr_raw = _ocr_page_text(page)
                ocr_quality = _text_quality(ocr_raw)
                if ocr_quality > quality:
                    raw, quality, ocr_used = ocr_raw, ocr_quality, True
            except Exception as exc:  # Tesseract missing / TESSDATA_PREFIX unset
                ocr_available = False
                if not ocr_failure_reported:
                    warnings.append(
                        f"OCR unavailable ({exc}); garbled pages were left as extracted."
                    )
                    ocr_failure_reported = True

        lines = [_clean_line(l) for l in raw.splitlines()]
        lines = [l for l in lines if l]
        pages.append(
            {
                "page_number": page_number,
                "lines": lines,
                "text": _join_lines(lines),
                "quality": round(quality, 3),
                "ocr_used": ocr_used,
            }
        )
    return pages


# --------------------------------------------------------------------------- #
# Metadata
# --------------------------------------------------------------------------- #

def _title_from_fonts(doc: "fitz.Document") -> str:
    """Guess title as the largest-font text near the top of page 1."""
    if doc.page_count == 0:
        return ""
    try:
        page = doc.load_page(0)
        height = page.rect.height or 1.0
        data = page.get_text("dict")
    except Exception:
        return ""

    candidates: List[Tuple[float, float, str]] = []  # (size, y0, text)
    for block in data.get("blocks", []):
        if block.get("type") != 0:
            continue
        for line in block.get("lines", []):
            spans = [s for s in line.get("spans", []) if s.get("text", "").strip()]
            if not spans:
                continue
            text = _normalize_ws(" ".join(s["text"] for s in spans))
            size = max(s.get("size", 0.0) for s in spans)
            y0 = line.get("bbox", [0, 0, 0, 0])[1]
            if y0 > height * 0.5 or len(text) < 3:
                continue
            candidates.append((round(size, 1), y0, text))

    if not candidates:
        return ""

    max_size = max(c[0] for c in candidates)
    title_lines = sorted(
        (c for c in candidates if abs(c[0] - max_size) <= 0.6), key=lambda c: c[1]
    )
    title = _normalize_ws(" ".join(c[2] for c in title_lines))
    return title[:300]


def _first_nonempty_line(pages: List[Dict[str, Any]]) -> str:
    for page in pages[:1]:
        for line in page["lines"]:
            if len(line) >= 5:
                return line[:300]
    return ""


def _extract_metadata(
    doc: "fitz.Document", pages: List[Dict[str, Any]]
) -> Dict[str, Any]:
    meta = doc.metadata or {}
    meta_title = _normalize_ws(meta.get("title") or "")
    meta_author = _normalize_ws(meta.get("author") or "")

    # Embedded titles are often junk (filenames, "Microsoft Word - ...").
    junk = re.compile(r"(\.(pdf|docx?|tex)$|^microsoft word|^untitled)", re.I)
    title = meta_title if meta_title and not junk.search(meta_title) else ""
    if not title:
        # Font sizes come from the embedded text layer, which is unreliable
        # for scanned / OCR'd first pages, so skip the font guess there.
        p1 = pages[0] if pages else {}
        scanned = p1.get("ocr_used") or p1.get("quality", 1.0) < _QUALITY_THRESHOLD
        title = ("" if scanned else _title_from_fonts(doc)) or _first_nonempty_line(
            pages
        )
    if not title:
        title = "Untitled Paper"

    authors = [
        a.strip()
        for a in re.split(r"\s*(?:;|,|\band\b|&)\s*", meta_author)
        if a.strip()
    ]
    return {"title": title, "author": meta_author, "authors": authors}


# --------------------------------------------------------------------------- #
# Section segmentation
# --------------------------------------------------------------------------- #

def _match_heading(line: str) -> Optional[Tuple[str, str]]:
    """
    Classify a line.
    Returns (kind, payload):
        ("section", canonical_name)
        ("section_inline", "Abstract")  -> caller handles the remainder
        ("terminator", "")
    or None if the line is not a heading.
    """
    stripped = line.strip()
    if not stripped:
        return None

    inline = _INLINE_ABSTRACT.match(stripped)
    if inline:
        return ("section_inline", "Abstract")

    if len(stripped) > _MAX_HEADING_LEN:
        return None
    # Headings rarely end with sentence punctuation like a comma or semicolon.
    if stripped.endswith((",", ";")):
        return None

    if _TERMINATOR_PATTERN.match(stripped):
        return ("terminator", "")
    for name, pattern in _SECTION_PATTERNS:
        if pattern.match(stripped):
            return ("section", name)
    return None


def _segment_by_headings(pages: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    """Walk lines in order, splitting at detected headings. May return []."""
    segments: List[Dict[str, Any]] = []
    current: Optional[Dict[str, Any]] = None

    def close_current() -> None:
        nonlocal current
        if current is not None:
            text = _join_lines(current["lines"])
            if text:
                segments.append(
                    {
                        "section_name": current["name"],
                        "grounded_text": text,
                        "page_number": current["start_page"],
                        "page_end": current["end_page"],
                        "_n_headings": 1,
                    }
                )
        current = None

    for page in pages:
        pno = page["page_number"]
        for line in page["lines"]:
            hit = _match_heading(line)

            if hit and hit[0] == "terminator":
                # Ignore a terminator on the very first page (e.g. running header).
                if current is not None or segments:
                    close_current()
                    # Stop collecting; everything after is references/appendix.
                    return _merge_adjacent(segments)
                continue

            if hit and hit[0] in ("section", "section_inline"):
                close_current()
                current = {
                    "name": hit[1],
                    "start_page": pno,
                    "end_page": pno,
                    "lines": [],
                }
                if hit[0] == "section_inline":
                    m = _INLINE_ABSTRACT.match(line.strip())
                    if m:
                        current["lines"].append(m.group("rest"))
                continue

            if current is not None:
                current["lines"].append(line)
                current["end_page"] = pno

    close_current()
    return _merge_adjacent(segments)


def _merge_adjacent(segments: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    """Merge consecutive segments that share a canonical name (e.g. 3, 3.1, 3.2)."""
    merged: List[Dict[str, Any]] = []
    for seg in segments:
        if merged and merged[-1]["section_name"] == seg["section_name"]:
            prev = merged[-1]
            prev["grounded_text"] = f'{prev["grounded_text"]} {seg["grounded_text"]}'
            prev["page_end"] = max(prev["page_end"], seg["page_end"])
            prev["_n_headings"] += seg["_n_headings"]
        else:
            merged.append(dict(seg))
    return merged


def _fallback_page_chunks(pages: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    """Page-based chunking used when no reliable headings are found."""
    chunks: List[Dict[str, Any]] = []
    n = _FALLBACK_PAGES_PER_CHUNK
    for i in range(0, len(pages), n):
        group = pages[i : i + n]
        text = _normalize_ws(" ".join(p["text"] for p in group if p["text"]))
        if not text:
            continue
        start, end = group[0]["page_number"], group[-1]["page_number"]
        name = f"Page {start}" if start == end else f"Pages {start}-{end}"
        chunks.append(
            {
                "section_name": name,
                "grounded_text": text,
                "page_number": start,
                "page_end": end,
            }
        )
    return chunks


# --------------------------------------------------------------------------- #
# Public API
# --------------------------------------------------------------------------- #

def count_pages(pdf_bytes: bytes) -> int:
    """Return the page count without extracting text (no OCR, cheap).

    Raises:
        PDFParseError: if the PDF cannot be opened (corrupt/empty/encrypted).
    """
    doc = _open_document(pdf_bytes)
    try:
        return doc.page_count
    finally:
        doc.close()


def extract_paper_structure(pdf_bytes: bytes) -> dict:
    """
    Parse a scientific PDF into metadata, page-tagged text, and sections.

    Accepts raw PDF bytes (also tolerates a str/Path to a file on disk).
    Falls back to page-based chunking when headings can't be found, so the
    `sections` list is non-empty whenever the PDF contains any extractable text.
    Pages whose embedded text is garbled (e.g. old scans) are re-read with OCR
    when Tesseract is installed.

    Raises:
        PDFParseError: if the PDF cannot be opened (corrupt/empty/encrypted).
    """
    warnings: List[str] = []
    doc = _open_document(pdf_bytes)
    try:
        page_count = doc.page_count
        pages = _extract_pages(doc, warnings)
        metadata = _extract_metadata(doc, pages)
    finally:
        doc.close()

    if not any(p["text"] for p in pages):
        warnings.append(
            "No extractable text found (possibly a scanned PDF); OCR is required."
        )
        return {
            "title": metadata["title"],
            "page_count": page_count,
            "metadata": metadata,
            "pages": [
                {"page_number": p["page_number"], "text": p["text"]} for p in pages
            ],
            "sections": [],
            "used_fallback": True,
            "ocr_pages": [],
            "low_quality_pages": [],
            "warnings": warnings,
        }

    low_quality_pages = [
        p["page_number"] for p in pages if p["quality"] < _QUALITY_THRESHOLD
    ]
    ocr_pages = [p["page_number"] for p in pages if p["ocr_used"]]
    if ocr_pages:
        warnings.append(
            f"Re-read page(s) {ocr_pages} with OCR because the embedded text was garbled."
        )
    if low_quality_pages:
        warnings.append(
            f"Text on page(s) {low_quality_pages} is still low quality (poor scan); "
            "quotes and summaries for them may be unreliable."
        )

    used_fallback = False
    try:
        sections = _segment_by_headings(pages)
    except Exception as exc:  # never let heuristics crash downstream parsing
        logger.exception("Heading segmentation failed: %s", exc)
        warnings.append(f"Heading segmentation failed ({exc}); used page chunks.")
        sections = []

    if len(sections) < _MIN_HEADINGS_FOR_SECTIONING:
        if sections:
            warnings.append("Too few section headings detected; used page chunks.")
        else:
            warnings.append("No section headings detected; used page chunks.")
        sections = _fallback_page_chunks(pages)
        used_fallback = True

    clean_sections = [
        {
            "section_name": s["section_name"],
            "grounded_text": s["grounded_text"],
            "page_number": max(1, int(s["page_number"])),
            "page_end": max(1, int(s["page_end"])),
        }
        for s in sections
    ]

    return {
        "title": metadata["title"],
        "page_count": page_count,
        "metadata": metadata,
        "pages": [{"page_number": p["page_number"], "text": p["text"]} for p in pages],
        "sections": clean_sections,
        "used_fallback": used_fallback,
        "ocr_pages": ocr_pages,
        "low_quality_pages": low_quality_pages,
        "warnings": warnings,
    }