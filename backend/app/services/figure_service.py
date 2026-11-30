"""Figure and table extraction (feature 12).

Candidates come from the PDF itself with PyMuPDF: embedded images, clusters of
vector drawings, and ruled tables. A candidate is kept when a caption block
("Figure 3." / "Table 1:") sits next to it, so page furniture and stray lines
are not mistaken for figures. Captions are parser text, never LLM wording.

Extraction failure of any kind yields no figures; it never fails an upload.
"""

from __future__ import annotations

import logging
import re
from typing import Any, Dict, List, Optional, Tuple

import fitz  # PyMuPDF

from ..schemas import MAX_FIGURES

logger = logging.getLogger(__name__)

MAX_IMAGE_BYTES = 1_500_000
MAX_WIDTH_PX = 1400
_MAX_ZOOM = 2.5
_CAPTION_REACH = 150.0  # pt between an object and its caption
_MIN_FIGURE = (60.0, 40.0)  # smallest drawing/image region worth showing (w, h)
_MIN_UNCAPTIONED = (120.0, 80.0)  # embedded images allowed without a caption

_CAPTION = re.compile(r"^\s*(Figure|Fig\.?|Table)\s+(\d{1,3})\s*[.:]\s*(.*)", re.I | re.S)


def _collapse(text: str) -> str:
    return re.sub(r"\s+", " ", text).strip()


def _captions(page: "fitz.Page") -> List[Dict[str, Any]]:
    out = []
    for x0, y0, x1, y1, text, _no, kind in page.get_text("blocks"):
        if kind != 0:
            continue
        m = _CAPTION.match(text or "")
        if not m:
            continue
        word = "Table" if m.group(1).lower().startswith("t") else "Figure"
        out.append(
            {
                "kind": "table" if word == "Table" else "figure",
                "label": f"{word} {int(m.group(2))}",
                "caption": _collapse(m.group(3))[:400],
                "rect": fitz.Rect(x0, y0, x1, y1),
            }
        )
    return out


def _merge(rects: List["fitz.Rect"]) -> List["fitz.Rect"]:
    """Union rectangles that touch or overlap until none do."""
    rects = [fitz.Rect(r) for r in rects]
    changed = True
    while changed:
        changed = False
        for i in range(len(rects)):
            for j in range(i + 1, len(rects)):
                a, b = rects[i], rects[j]
                if a.intersects(fitz.Rect(b.x0 - 4, b.y0 - 4, b.x1 + 4, b.y1 + 4)):
                    rects[i] = a | b
                    del rects[j]
                    changed = True
                    break
            if changed:
                break
    return rects


def _distance(cap: "fitz.Rect", obj: "fitz.Rect") -> Optional[float]:
    """Vertical gap between an object and its caption (above or below), or None."""
    if min(cap.x1, obj.x1) - max(cap.x0, obj.x0) <= 0:
        return None  # no horizontal overlap
    below = cap.y0 - obj.y1  # caption under the object
    above = obj.y0 - cap.y1  # caption over the object
    gaps = [g for g in (below, above) if -5 <= g <= _CAPTION_REACH]
    return min(gaps) if gaps else None


def _section_for(page_no: int, sections: List[Dict[str, Any]]) -> Optional[int]:
    for i, s in enumerate(sections):
        if int(s.get("page_number") or 1) <= page_no <= int(s.get("page_end") or s.get("page_number") or 1):
            return i
    prior = [i for i, s in enumerate(sections) if int(s.get("page_number") or 1) <= page_no]
    return prior[-1] if prior else None


def _render(page: "fitz.Page", rect: "fitz.Rect") -> Optional[bytes]:
    clip = fitz.Rect(rect.x0 - 3, rect.y0 - 3, rect.x1 + 3, rect.y1 + 3) & page.rect
    if clip.is_empty or clip.width < 8 or clip.height < 8:
        return None
    zoom = min(_MAX_ZOOM, MAX_WIDTH_PX / clip.width)
    for z in (zoom, min(zoom, 1.0), 0.6):
        png = page.get_pixmap(matrix=fitz.Matrix(z, z), clip=clip).tobytes("png")
        if len(png) <= MAX_IMAGE_BYTES:
            return png
    return None


def _page_objects(page: "fitz.Page") -> Tuple[List["fitz.Rect"], List["fitz.Rect"], set]:
    """(table rects, figure rects, indexes of figure rects that are embedded images)."""
    tables: List[fitz.Rect] = []
    try:
        for t in page.find_tables().tables:
            r = fitz.Rect(t.bbox)
            if t.row_count >= 2 and t.col_count >= 2 and r.width >= 40 and r.height >= 20:
                tables.append(r)
    except Exception:  # find_tables can fail on odd pages; tables are optional
        logger.debug("find_tables failed", exc_info=True)

    images: List[fitz.Rect] = []
    for info in page.get_image_info():
        r = fitz.Rect(info["bbox"])
        if r.width >= _MIN_FIGURE[0] and r.height >= _MIN_FIGURE[1]:
            images.append(r)
    drawings: List[fitz.Rect] = []
    try:
        for r in page.cluster_drawings():
            r = fitz.Rect(r)
            inside_table = any(t.contains(r) or (t & r).get_area() > 0.6 * r.get_area() for t in tables)
            full_page = r.get_area() > 0.8 * page.rect.get_area()
            if r.width >= _MIN_FIGURE[0] and r.height >= _MIN_FIGURE[1] and not inside_table and not full_page:
                drawings.append(r)
    except Exception:
        logger.debug("cluster_drawings failed", exc_info=True)

    merged = _merge(images + drawings)
    # A region counts as a plain embedded image when no vector drawing touches it.
    image_idx = {
        i
        for i, m in enumerate(merged)
        if any(m.contains(im) for im in images) and not any(m.intersects(d) for d in drawings)
    }
    return tables, merged, image_idx


def extract_figures(pdf_bytes: bytes, parsed: Dict[str, Any]) -> Tuple[List[Dict[str, Any]], List[bytes]]:
    """Return (metadata dicts matching schemas.PaperFigure, PNG bytes), same order.

    Never raises: any failure gives ([], []).
    """
    meta: List[Dict[str, Any]] = []
    blobs: List[bytes] = []
    try:
        doc = fitz.open(stream=pdf_bytes, filetype="pdf")
    except Exception:
        return [], []
    sections = parsed.get("sections") or []
    try:
        for page in doc:
            if len(meta) >= MAX_FIGURES:
                break
            page_no = page.number + 1
            try:
                caps = _captions(page)
                tables, figs, image_idx = _page_objects(page)
            except Exception:
                logger.debug("figure scan failed on page %s", page_no, exc_info=True)
                continue

            found: List[Tuple[float, Dict[str, Any], "fitz.Rect"]] = []
            used_figs: set = set()
            used_tables: set = set()
            for cap in sorted(caps, key=lambda c: c["rect"].y0):
                pool = tables if cap["kind"] == "table" else figs
                used = used_tables if cap["kind"] == "table" else used_figs
                best: Optional[Tuple[float, int]] = None
                for i, r in enumerate(pool):
                    if i in used:
                        continue
                    d = _distance(cap["rect"], r)
                    if d is not None and (best is None or d < best[0]):
                        best = (d, i)
                if best is None:
                    continue  # a caption with nothing next to it is not a figure
                used.add(best[1])
                found.append((pool[best[1]].y0, cap, pool[best[1]]))
            # Large embedded images with no caption are still worth showing.
            for i, r in enumerate(figs):
                if i in used_figs or i not in image_idx:
                    continue
                if r.width >= _MIN_UNCAPTIONED[0] and r.height >= _MIN_UNCAPTIONED[1]:
                    found.append((r.y0, {"kind": "figure", "label": "", "caption": ""}, r))

            for _, cap, rect in sorted(found, key=lambda f: f[0]):
                if len(meta) >= MAX_FIGURES:
                    break
                png = _render(page, rect)
                if png is None:
                    continue
                meta.append(
                    {
                        "id": len(meta),
                        "kind": cap["kind"],
                        "label": cap["label"],
                        "caption": cap["caption"],
                        "page_number": page_no,
                        "section_index": _section_for(page_no, sections),
                    }
                )
                blobs.append(png)
    except Exception:
        logger.warning("Figure extraction failed; continuing without figures.", exc_info=True)
        return [], []
    finally:
        doc.close()
    return meta, blobs
