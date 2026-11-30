"""Feature 12: figure/table extraction, serving and cleanup."""

import fitz
import pytest

from app import db
from app.services import figure_service
from app.services.pdf_parser import extract_paper_structure
from conftest import FIXTURES

PNG = b"\x89PNG\r\n\x1a\n"


@pytest.fixture
def parsed(figures_pdf):
    return extract_paper_structure(figures_pdf)


def test_extracts_figure_table_and_uncaptioned_image(figures_pdf, parsed):
    meta, blobs = figure_service.extract_figures(figures_pdf, parsed)
    assert [(m["kind"], m["label"], m["page_number"]) for m in meta] == [
        ("figure", "Figure 1", 4),
        ("table", "Table 1", 4),
        ("figure", "", 5),
    ]
    assert meta[0]["caption"] == "Loss versus iteration for three step sizes."
    assert meta[1]["caption"] == "Final loss by step size."
    assert [m["id"] for m in meta] == [0, 1, 2]
    assert len(blobs) == 3 and all(b.startswith(PNG) for b in blobs)
    assert all(len(b) <= figure_service.MAX_IMAGE_BYTES for b in blobs)


def test_figures_are_attached_to_the_section_on_their_page(figures_pdf, parsed):
    meta, _ = figure_service.extract_figures(figures_pdf, parsed)
    names = [parsed["sections"][m["section_index"]]["section_name"] for m in meta]
    assert names == ["Results", "Results", "Conclusion"]


@pytest.mark.parametrize("name", ["long_paper.pdf", "five_page_paper.pdf"])
def test_papers_without_figures_get_none(name):
    pdf = (FIXTURES / name).read_bytes()
    assert figure_service.extract_figures(pdf, extract_paper_structure(pdf)) == ([], [])


def test_caption_with_nothing_beside_it_is_not_a_figure():
    doc = fitz.open()
    page = doc.new_page()
    page.insert_textbox(fitz.Rect(72, 300, 500, 330), "Figure 9. Nothing here.", fontsize=10)
    meta, blobs = figure_service.extract_figures(doc.tobytes(), {"sections": []})
    assert (meta, blobs) == ([], [])


def test_body_text_mentioning_a_figure_is_not_a_caption():
    doc = fitz.open()
    page = doc.new_page()
    page.draw_rect(fitz.Rect(100, 100, 300, 220), color=(0, 0, 0))
    page.insert_textbox(
        fitz.Rect(100, 226, 400, 260), "Figure 2 shows that the loss falls quickly.", fontsize=10
    )
    assert figure_service.extract_figures(doc.tobytes(), {"sections": []}) == ([], [])


def test_garbage_input_never_raises():
    assert figure_service.extract_figures(b"not a pdf", {}) == ([], [])


def test_exceptions_inside_extraction_give_no_figures(figures_pdf, parsed, monkeypatch):
    def boom(*a, **k):
        raise RuntimeError("render failed")

    monkeypatch.setattr(figure_service, "_render", boom)
    assert figure_service.extract_figures(figures_pdf, parsed) == ([], [])


def test_figure_count_is_capped(figures_pdf, parsed, monkeypatch):
    monkeypatch.setattr(figure_service, "MAX_FIGURES", 2)
    meta, blobs = figure_service.extract_figures(figures_pdf, parsed)
    assert len(meta) == len(blobs) == 2


# --- API ------------------------------------------------------------------- #

def _upload(client, pdf):
    r = client.post("/api/paper/upload", files={"file": ("p.pdf", pdf, "application/pdf")})
    assert r.status_code == 202
    return r.json()["paper_id"]


def test_paper_lists_figures_and_serves_each_image(client, figures_pdf):
    pid = _upload(client, figures_pdf)
    body = client.get(f"/api/paper/{pid}").json()
    figs = body["figures"]
    assert [f["label"] for f in figs] == ["Figure 1", "Table 1", ""]
    for f in figs:
        r = client.get(f"/api/paper/{pid}/figures/{f['id']}")
        assert r.status_code == 200
        assert r.headers["content-type"] == "image/png"
        assert r.content.startswith(PNG)


def test_unknown_figure_or_paper_is_404(client, figures_pdf):
    pid = _upload(client, figures_pdf)
    assert client.get(f"/api/paper/{pid}/figures/99").status_code == 404
    assert client.get("/api/paper/nope/figures/0").status_code == 404


def test_paper_without_figures_has_an_empty_list(client, long_pdf):
    pid = _upload(client, long_pdf)
    assert client.get(f"/api/paper/{pid}").json()["figures"] == []


def test_deleting_a_paper_deletes_its_images(client, figures_pdf):
    pid = _upload(client, figures_pdf)
    assert db.get_figure_image(pid, 0) is not None
    assert client.delete(f"/api/paper/{pid}").status_code == 204
    assert db.get_figure_image(pid, 0) is None
    assert client.get(f"/api/paper/{pid}/figures/0").status_code == 404


def test_extraction_failure_does_not_fail_the_upload(client, figures_pdf, monkeypatch):
    def boom(*a, **k):
        raise RuntimeError("renderer exploded")

    monkeypatch.setattr(figure_service, "_page_objects", boom)
    pid = _upload(client, figures_pdf)
    body = client.get(f"/api/paper/{pid}").json()
    assert body["figures"] == [] and body["sections"]
