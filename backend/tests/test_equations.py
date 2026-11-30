"""Feature 12: equation LaTeX sanitising and the symbol explorer data."""

import pytest

from app.services import equation_service as eq
from app.services import llm_service
from app.services.llm_service import _DraftSymbol
from app.services.pdf_parser import extract_paper_structure
from app.services.source_verifier import SourceIndex


@pytest.fixture
def parsed(figures_pdf):
    return extract_paper_structure(figures_pdf)


@pytest.fixture
def index(parsed):
    return SourceIndex(parsed)


# --- LaTeX ------------------------------------------------------------------- #

@pytest.mark.parametrize(
    "raw,expected",
    [
        (r"w_{t+1} = w_t - \alpha \nabla L(w_t)", r"w_{t+1} = w_t - \alpha \nabla L(w_t)"),
        (r"$$ x^2 $$", "x^2"),
        (r"\[ a + b \]", "a + b"),
        (r"\href{http://evil}{x}", None),
        (r"\input{secrets}", None),
        (r"\def\x{y} \x", None),
        (r"\includegraphics{a.png}", None),
        ("{a + b", None),
        ("a + b}", None),
        ("x" * 600, None),
        ("", None),
        (None, None),
        (42, None),
    ],
)
def test_sanitize_latex(raw, expected):
    assert eq.sanitize_latex(raw) == expected


# --- symbols from the paper (mock path) --------------------------------------- #

def test_candidate_symbols_are_lone_letters_and_greek():
    assert eq.candidate_symbols("w = w - a * g(w) + e") == ["w", "a", "g", "e"]
    assert eq.candidate_symbols("θ(t+1) = θ(t) − α · ∇L(θ(t))") == ["θ", "t", "α", "L"]
    assert eq.candidate_symbols("loss = x") == ["x"]  # words are not symbols


def test_symbols_defined_in_the_paper_get_meaning_and_verified_source(parsed, index):
    syms = {s.symbol: s for s in eq.extract_symbols("w = w - a * g(w) + e", parsed, index)}
    assert syms["a"].meaning == "learning rate"
    assert syms["w"].meaning == "model weights"
    for k in ("a", "w"):
        assert syms[k].source.verified and "learning rate" in syms["a"].source.quote
        assert syms[k].source.page_number == 3


def test_undefined_symbols_have_no_meaning_and_no_source(parsed, index):
    syms = {s.symbol: s for s in eq.extract_symbols("w = w - a * g(w) + e", parsed, index)}
    for k in ("g", "e"):
        assert syms[k].meaning is None and syms[k].source is None


def test_mock_paper_exposes_symbols_with_the_equation_source(parsed):
    paper, _ = llm_service.finalize_paper(parsed, "pid", {})
    m = paper.methodology
    assert m.equation_source is not None and m.equation_source.verified
    assert {s.symbol for s in m.symbols} >= {"w", "a"}
    assert next(s for s in m.symbols if s.symbol == "a").meaning == "learning rate"


def test_default_equation_that_is_not_from_the_paper_gets_no_symbols():
    # No equation-like sentence anywhere: the stand-in rule must not get an explorer.
    parsed = {
        "title": "t", "page_count": 5, "metadata": {}, "used_fallback": False,
        "pages": [{"page_number": 1, "text": "Plain prose without any formula at all."}],
        "sections": [{"section_name": "Introduction", "grounded_text": "Plain prose without any formula at all.", "page_number": 1, "page_end": 1}],
    }
    paper, _ = llm_service.finalize_paper(parsed, "pid", {})
    assert paper.methodology.equation_source is None
    assert paper.methodology.symbols == []


# --- LLM path sanitising ------------------------------------------------------- #

def test_llm_symbol_needs_a_verified_quote_for_its_meaning(parsed, index):
    good = _DraftSymbol(symbol="a", meaning="step size", quote="Here a is the learning rate and w denotes the model weights.")
    fake = _DraftSymbol(symbol="w", meaning="the weights", quote="This sentence is not in the paper at all.")
    nomeaning = _DraftSymbol(symbol="g", meaning="gradient", quote="")
    out = {s.symbol: s for s in eq.sanitize_symbols([good, fake, nomeaning], "w = w - a * g(w)", None, index)}
    assert out["a"].meaning == "step size" and out["a"].source.verified
    assert out["w"].meaning is None and out["w"].source is None
    assert out["g"].meaning is None and out["g"].source is None


def test_llm_symbols_not_in_the_equation_or_duplicated_are_dropped(index):
    items = [
        _DraftSymbol(symbol="z", meaning="x", quote=""),
        _DraftSymbol(symbol="a", meaning="", quote=""),
        _DraftSymbol(symbol="a", meaning="", quote=""),
        _DraftSymbol(symbol="", meaning="", quote=""),
    ]
    out = eq.sanitize_symbols(items, "w - a", None, index)
    assert [s.symbol for s in out] == ["a"]
    assert eq.sanitize_symbols("junk", "w - a", None, index) == []


def test_llm_symbol_can_match_the_latex_only(index):
    out = eq.sanitize_symbols([_DraftSymbol(symbol=r"\alpha")], "a", r"\alpha x", index)
    assert [s.symbol for s in out] == [r"\alpha"]


def test_symbol_count_is_capped(index):
    items = [_DraftSymbol(symbol=c) for c in "abcdefghijkl"]
    assert len(eq.sanitize_symbols(items, "abcdefghijkl", None, index)) == eq.MAX_SYMBOLS


def test_llm_latex_and_symbols_flow_into_the_paper(parsed, monkeypatch):
    monkeypatch.setenv("GEMINI_API_KEY", "x")
    base = llm_service._mock_draft(parsed)
    base.methodology.equation_latex = r"w_{t+1} = w_t - a\, g(w_t)"
    base.methodology.symbols = [
        _DraftSymbol(symbol="a", meaning="rate", quote="Here a is the learning rate and w denotes the model weights.")
    ]
    monkeypatch.setattr(llm_service, "_run_llm_sync", lambda provider, p: base)
    paper, _ = llm_service.finalize_paper(parsed, "pid", {})
    assert paper.methodology.equation_latex == r"w_{t+1} = w_t - a\, g(w_t)"
    assert [s.symbol for s in paper.methodology.symbols] == ["a"]
    assert paper.methodology.symbols[0].source.verified


def test_unsafe_llm_latex_is_dropped_but_the_equation_text_stays(parsed, monkeypatch):
    monkeypatch.setenv("GEMINI_API_KEY", "x")
    base = llm_service._mock_draft(parsed)
    base.methodology.equation_latex = r"\href{http://x}{y}"
    monkeypatch.setattr(llm_service, "_run_llm_sync", lambda provider, p: base)
    paper, _ = llm_service.finalize_paper(parsed, "pid", {})
    assert paper.methodology.equation_latex is None
    assert paper.methodology.core_equation_or_rule


def test_old_stored_methodology_without_new_fields_still_loads():
    from app.schemas import Methodology

    m = Methodology.model_validate({"problem_formulation": "p", "core_equation_or_rule": "e"})
    assert m.symbols == [] and m.equation_latex is None
