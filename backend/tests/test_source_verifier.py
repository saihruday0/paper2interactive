"""Tests for source traceability: quote verification and ref generation (roadmap #4)."""

import asyncio
from pathlib import Path

from app.services import llm_service, pdf_parser
from app.services.source_verifier import SourceIndex

FIXTURES = Path(__file__).resolve().parents[2] / "tests" / "fixtures"


def _parsed(pages, sections=None):
    """Minimal parser output: `pages` is a list of page texts."""
    return {
        "pages": [{"page_number": i + 1, "text": t} for i, t in enumerate(pages)],
        "sections": sections
        or [
            {
                "section_name": "Body",
                "grounded_text": " ".join(pages),
                "page_number": 1,
                "page_end": len(pages),
            }
        ],
    }


def test_exact_match_returns_parser_text_and_page():
    idx = SourceIndex(_parsed(["Intro text here.", "The step size must be small. More text."]))
    ref = idx.locate("The step size must be small.")
    assert ref is not None and ref.verified
    assert ref.page_number == 2
    assert ref.quote == "The step size must be small."


def test_match_is_case_and_whitespace_insensitive_and_uses_parser_wording():
    idx = SourceIndex(_parsed(["Noise   slows\nconvergence   but does not stop it."]))
    ref = idx.locate("noise slows convergence BUT does not stop it")
    assert ref.verified
    # The stored quote is the PDF's wording (whitespace collapsed), not the candidate's.
    assert ref.quote == "Noise slows convergence but does not stop it"


def test_hyphenation_and_ligature_differences_still_match():
    idx = SourceIndex(_parsed(["The conver-\ngence of the ﬁrst iterate is fast."]))
    ref = idx.locate("convergence of the first iterate is fast")
    assert ref.verified
    assert ref.page_number == 1


def test_curly_quotes_match_straight_quotes():
    idx = SourceIndex(_parsed(["We call this the “stable regime” of training."]))
    assert idx.locate('this the "stable regime" of training').verified


def test_no_match_is_flagged_unverified_and_not_trusted():
    idx = SourceIndex(_parsed(["Alpha beta gamma.", "Delta epsilon zeta."]))
    ref = idx.locate("A sentence the paper never contains at all")
    assert ref is not None
    assert ref.verified is False
    assert ref.quote == "A sentence the paper never contains at all"


def test_llm_page_number_is_never_used_page_comes_from_parser():
    # Only the candidate text is passed in; there is no way to inject a page.
    idx = SourceIndex(_parsed(["Page one.", "Page two has the target sentence inside it."]))
    assert idx.locate("target sentence inside it").page_number == 2


def test_too_short_candidates_are_ignored():
    idx = SourceIndex(_parsed(["Some text about things."]))
    assert idx.locate("text") is None
    assert idx.locate("") is None


def test_section_index_is_found_and_hint_wins_for_repeated_text():
    sections = [
        {"section_name": "A", "grounded_text": "Repeated sentence appears here.",
         "page_number": 1, "page_end": 1},
        {"section_name": "B", "grounded_text": "Repeated sentence appears here.",
         "page_number": 2, "page_end": 2},
    ]
    idx = SourceIndex(
        _parsed(["Repeated sentence appears here.", "Repeated sentence appears here."], sections)
    )
    assert idx.locate("Repeated sentence appears here").section_index == 0
    ref = idx.locate("Repeated sentence appears here", hint_section=1)
    assert (ref.section_index, ref.page_number) == (1, 2)


# --- generated papers carry refs ------------------------------------------- #


def _build(pdf_name):
    parsed = pdf_parser.extract_paper_structure((FIXTURES / pdf_name).read_bytes())
    paper = asyncio.run(llm_service.build_paper_response(parsed, "p1"))
    return parsed, paper


def _norm(s):
    return " ".join(s.split())


def test_mock_paper_sections_have_verified_refs_from_parser_text():
    parsed, paper = _build("long_paper.pdf")
    page_text = {p["page_number"]: _norm(p["text"]) for p in parsed["pages"]}
    assert paper.sections
    for sec in paper.sections:
        assert sec.source is not None and sec.source.verified
        assert _norm(sec.source.quote) in page_text[sec.source.page_number]
        assert _norm(sec.source.quote) in _norm(sec.grounded_text)


def test_mock_paper_methodology_refs_are_aligned_with_assumptions():
    _, paper = _build("long_paper.pdf")
    m = paper.methodology
    assert len(m.assumption_sources) == len(m.assumptions)
    assert m.problem_source and m.problem_source.verified
    assert m.equation_source and m.equation_source.verified


def test_made_up_default_assumptions_get_no_source():
    # A paper with no assumption sentences falls back to generic assumptions that
    # are not in the PDF; they must not be given a source.
    parsed = _parsed(["Nothing relevant. " * 20] * 5)
    paper = asyncio.run(llm_service.build_paper_response(parsed, "p2"))
    assert paper.methodology.assumptions
    assert all(s is None for s in paper.methodology.assumption_sources)


def test_llm_quote_that_is_not_in_the_paper_is_flagged_unverified(monkeypatch):
    parsed = _parsed(["The real sentence lives on page one of this paper."] * 5)
    draft = llm_service._mock_draft(parsed)
    draft.methodology.problem_formulation = "A claim."
    draft.methodology.problem_quote = "A fabricated quote the model invented."
    paper = llm_service._assemble(parsed, "p3", draft)
    ref = paper.methodology.problem_source
    assert ref is not None and ref.verified is False


def test_llm_param_quote_is_verified_and_attached():
    parsed = _parsed(["Training uses a small learning rate of order one tenth."] * 5)
    draft = llm_service._mock_draft(parsed)
    draft.interactive_config.parameters[0].quote = "uses a small learning rate"
    paper = llm_service._assemble(parsed, "p4", draft)
    src = paper.interactive_config.parameters[0].source
    assert src is not None and src.verified
    assert src.quote == "uses a small learning rate"


def test_refs_survive_the_api_round_trip(client):
    with open(FIXTURES / "long_paper.pdf", "rb") as f:
        r = client.post("/api/paper/upload", files={"file": ("long_paper.pdf", f, "application/pdf")})
    assert r.status_code == 202
    pid = r.json()["paper_id"]
    body = client.get(f"/api/paper/{pid}").json()
    assert body["sections"][0]["source"]["verified"] is True
    assert body["methodology"]["problem_source"]["page_number"] >= 1
