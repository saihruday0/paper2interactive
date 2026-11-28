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


def build(path: Path, title: str, pages) -> None:
    doc = fitz.open()
    for heading, paras in pages:
        page = doc.new_page()
        page.insert_text((72, 72), heading, fontsize=14)
        y = 100
        for para in paras:
            rect = fitz.Rect(72, y, 523, y + 300)
            page.insert_textbox(rect, para, fontsize=10)
            y += 160
    doc.set_metadata({"title": title, "author": "A. Researcher; B. Scientist"})
    doc.save(path)
    doc.close()


if __name__ == "__main__":
    OUT.mkdir(parents=True, exist_ok=True)
    build(OUT / "long_paper.pdf", "Learning Rate Dynamics in Gradient Descent", LONG_PAGES)
    build(OUT / "short_paper.pdf", "A Short Note on Step Sizes", SHORT_PAGES)
    build(OUT / "five_page_paper.pdf", "Five Page Boundary Paper", FIVE_PAGES)
    build(OUT / "four_page_paper.pdf", "Four Page Paper", FIVE_PAGES[:4])
    (OUT / "not_a_pdf.pdf").write_bytes(b"this is not a pdf")
    for f in sorted(OUT.glob("*.pdf")):
        print(f.name, f.stat().st_size)
