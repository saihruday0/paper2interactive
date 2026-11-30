"""Regenerate the sample PDFs in tests/fixtures (requires PyMuPDF).

    backend/venv/Scripts/python tests/make_fixtures.py
"""
from pathlib import Path

import fitz

OUT = Path(__file__).parent / "fixtures"

LOREM = (
    "Gradient descent iteratively updates the parameters of a model in the direction "
    "of the negative gradient of the loss. The learning rate controls the step size, "
    "and the behaviour of the iterates depends strongly on this choice. "
) * 6

# (heading, [paragraphs]) -- each tuple starts a new page.
LONG_PAGES = [
    ("Abstract", ["We study learning rate dynamics in gradient descent for linear regression."
                  " We show convergence requires a step size below a stability threshold."]),
    ("1 Introduction", [LOREM]),
    ("2 Methodology", ["We assume the loss is convex and quadratic. "
                       "The update rule is w = w - a * g(w) + e with a fixed step size.",
                       LOREM]),
    ("3 Experiments", [LOREM]),
    ("4 Results", [LOREM]),
    ("5 Conclusion", ["Moderate noise slows but does not prevent convergence."]),
    ("References", ["[1] A. Author. Optimization. 2020."]),
]

SHORT_PAGES = [
    ("Abstract", ["A very short note on step sizes."]),
    ("Introduction", [LOREM]),
]


# Exactly 5 pages: the minimum accepted by the upload check.
FIVE_PAGES = [LONG_PAGES[0], LONG_PAGES[1], LONG_PAGES[2], LONG_PAGES[4], LONG_PAGES[5]]


def build(path: Path, title: str, pages, decorate=None) -> None:
    doc = fitz.open()
    for heading, paras in pages:
        page = doc.new_page()
        page.insert_text((72, 72), heading, fontsize=14)
        y = 100
        for para in paras:
            rect = fitz.Rect(72, y, 523, y + 300)
            page.insert_textbox(rect, para, fontsize=10)
            y += 160
    if decorate:
        decorate(doc)
    doc.set_metadata({"title": title, "author": "A. Researcher; B. Scientist"})
    doc.save(path)
    doc.close()


# figures_paper.pdf: like the five-page paper plus a symbol definition (page 3), a vector
# figure with caption and a ruled table with caption (page 4), and an uncaptioned embedded
# image (page 5). Used by the figure-extraction and equation-explorer tests.
FIGURE_PAGES = [FIVE_PAGES[0], FIVE_PAGES[1], FIVE_PAGES[2], FIVE_PAGES[3], FIVE_PAGES[4]]


def _decorate_figures(doc) -> None:
    methods = doc[2]
    methods.insert_textbox(
        fitz.Rect(72, 300, 523, 330),
        "Here a is the learning rate and w denotes the model weights.",
        fontsize=10,
    )

    results = doc[3]
    # Vector figure: axes and a curve, caption underneath.
    box = fitz.Rect(100, 340, 400, 460)
    results.draw_rect(box, color=(0, 0, 0), width=1)
    results.draw_line((110, 450), (390, 450), color=(0, 0, 0), width=1)
    results.draw_line((110, 450), (110, 350), color=(0, 0, 0), width=1)
    results.draw_bezier((115, 360), (200, 440), (300, 445), (385, 445), color=(0.8, 0.1, 0.1), width=2)
    results.insert_textbox(
        fitz.Rect(100, 466, 400, 490),
        "Figure 1. Loss versus iteration for three step sizes.",
        fontsize=9,
    )
    # Ruled table with its caption above.
    results.insert_textbox(
        fitz.Rect(100, 500, 400, 518), "Table 1. Final loss by step size.", fontsize=9
    )
    top, left, rh, cw = 522, 100, 18, 100
    for r in range(4):
        results.draw_line((left, top + r * rh), (left + 3 * cw, top + r * rh), color=(0, 0, 0), width=0.8)
    for c in range(4):
        results.draw_line((left + c * cw, top), (left + c * cw, top + 3 * rh), color=(0, 0, 0), width=0.8)
    rows = [("step", "final loss", "status"), ("0.05", "0.012", "converged"), ("0.60", "inf", "diverged")]
    for r, row in enumerate(rows):
        for c, cell in enumerate(row):
            results.insert_text((left + c * cw + 6, top + r * rh + 13), cell, fontsize=9)

    # Uncaptioned embedded raster image on the conclusion page.
    pix = fitz.Pixmap(fitz.csRGB, fitz.IRect(0, 0, 160, 100), False)
    pix.set_rect(pix.irect, (90, 140, 200))
    doc[4].insert_image(fitz.Rect(100, 300, 280, 400), pixmap=pix)


if __name__ == "__main__":
    OUT.mkdir(parents=True, exist_ok=True)
    build(OUT / "long_paper.pdf", "Learning Rate Dynamics in Gradient Descent", LONG_PAGES)
    build(OUT / "short_paper.pdf", "A Short Note on Step Sizes", SHORT_PAGES)
    build(OUT / "five_page_paper.pdf", "Five Page Boundary Paper", FIVE_PAGES)
    build(OUT / "four_page_paper.pdf", "Four Page Paper", FIVE_PAGES[:4])
    build(OUT / "figures_paper.pdf", "Figures Paper", FIGURE_PAGES, _decorate_figures)
    (OUT / "not_a_pdf.pdf").write_bytes(b"this is not a pdf")
    for f in sorted(OUT.glob("*.pdf")):
        print(f.name, f.stat().st_size)
