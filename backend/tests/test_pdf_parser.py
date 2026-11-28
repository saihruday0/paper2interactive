import pytest

from app.services.pdf_parser import PDFParseError, count_pages, extract_paper_structure


def test_long_paper_sections_and_pages(long_pdf):
    r = extract_paper_structure(long_pdf)
    assert r["page_count"] == 7
    assert r["used_fallback"] is False
    names = [s["section_name"] for s in r["sections"]]
    assert names[:3] == ["Abstract", "Introduction", "Methodology"]
    assert "Conclusion" in names
    pages = {s["section_name"]: s["page_number"] for s in r["sections"]}
    assert pages["Abstract"] == 1
    assert pages["Introduction"] == 2
    assert pages["Methodology"] == 3


def test_references_are_not_emitted_as_a_section(long_pdf):
    r = extract_paper_structure(long_pdf)
    assert all("reference" not in s["section_name"].lower() for s in r["sections"])
    assert all("Optimization. 2020" not in s["grounded_text"] for s in r["sections"])


def test_metadata_title_and_authors(long_pdf):
    r = extract_paper_structure(long_pdf)
    assert r["title"] == "Learning Rate Dynamics in Gradient Descent"
    assert r["metadata"]["authors"] == ["A. Researcher", "B. Scientist"]


def test_section_page_ranges_are_valid(long_pdf):
    for s in extract_paper_structure(long_pdf)["sections"]:
        assert 1 <= s["page_number"] <= s["page_end"] <= 7
        assert s["grounded_text"].strip()


def test_short_paper_parses(short_pdf):
    r = extract_paper_structure(short_pdf)
    assert r["page_count"] == 2
    assert r["sections"]


def test_falls_back_to_page_chunks_without_headings():
    import fitz

    doc = fitz.open()
    for i in range(2):
        doc.new_page().insert_text(
            (72, 72), f"Plain body text on page {i + 1} with no heading."
        )
    r = extract_paper_structure(doc.tobytes())
    assert r["used_fallback"] is True
    assert [s["section_name"] for s in r["sections"]] == ["Page 1", "Page 2"]
    assert r["warnings"]


def test_blank_pdf_has_no_sections_and_warns():
    import fitz

    doc = fitz.open()
    doc.new_page()
    r = extract_paper_structure(doc.tobytes())
    assert r["sections"] == []
    assert r["warnings"]


@pytest.mark.parametrize("data", [b"", b"not a pdf at all"])
def test_invalid_input_raises(data):
    with pytest.raises(PDFParseError):
        extract_paper_structure(data)


def test_count_pages(long_pdf, short_pdf, five_page_pdf, four_page_pdf):
    assert count_pages(long_pdf) == 7
    assert count_pages(short_pdf) == 2
    assert count_pages(four_page_pdf) == 4
    assert count_pages(five_page_pdf) == 5


@pytest.mark.parametrize("data", [b"", b"not a pdf at all"])
def test_count_pages_invalid_input_raises(data):
    with pytest.raises(PDFParseError):
        count_pages(data)
