import asyncio

import pytest

from app.schemas import PaperData, SimulationParameter
from app.services import llm_service
from app.services.pdf_parser import extract_paper_structure


@pytest.fixture
def parsed(long_pdf):
    return extract_paper_structure(long_pdf)


def run(coro):
    return asyncio.run(coro)


def test_no_key_uses_mock_and_returns_valid_paper(parsed):
    paper, source = run(llm_service.build_paper_response_with_source(parsed, "abc"))
    assert source == "mock"
    assert isinstance(paper, PaperData)
    assert paper.paper_id == "abc"
    assert paper.title == "Learning Rate Dynamics in Gradient Descent"
    assert len(paper.sections) == len(parsed["sections"])
    assert all(s.summary for s in paper.sections)
    assert paper.interactive_config.parameters


def test_grounded_text_and_pages_come_from_parser(parsed):
    paper, _ = run(llm_service.build_paper_response_with_source(parsed))
    for got, src in zip(paper.sections, parsed["sections"]):
        assert got.grounded_text == src["grounded_text"]
        assert got.page_number == src["page_number"]


def test_mock_finds_equation_and_default_params(parsed):
    paper, _ = run(llm_service.build_paper_response_with_source(parsed))
    assert "w = w - a * g(w)" in paper.methodology.core_equation_or_rule
    names = [p.name for p in paper.interactive_config.parameters]
    assert names == ["learning_rate", "noise_std", "num_iterations"]


def test_provider_failure_falls_back_to_mock(parsed, monkeypatch):
    monkeypatch.setenv("GEMINI_API_KEY", "fake")

    def boom(*_a, **_k):
        raise RuntimeError("network down")

    monkeypatch.setattr(llm_service, "_run_llm_sync", boom)
    paper, source = run(llm_service.build_paper_response_with_source(parsed))
    assert source == "mock"
    assert paper.sections


def test_llm_draft_is_used_and_sanitized(parsed, monkeypatch):
    monkeypatch.setenv("OPENAI_API_KEY", "fake")
    draft = llm_service._Draft(
        title="LLM Title",
        sections=[llm_service._DraftSection(section_index=0, summary="LLM summary")],
        interactive_config=llm_service._DraftConfig(
            parameters=[
                llm_service._DraftParam(
                    name="Learning Rate!", min=1, max=0, default=5, step=-1
                ),
                llm_service._DraftParam(name="bad", min=1, max=1, default=1, step=1),
            ]
        ),
    )
    monkeypatch.setattr(llm_service, "_run_llm_sync", lambda *_: draft)
    paper, source = run(llm_service.build_paper_response_with_source(parsed))
    assert source == "llm"
    assert paper.title == "LLM Title"
    assert paper.sections[0].summary == "LLM summary"
    (p,) = paper.interactive_config.parameters  # degenerate range dropped
    assert p.name == "learning_rate"
    assert p.min < p.max
    assert p.step > 0
    assert p.min <= p.default <= p.max


def test_select_provider(monkeypatch):
    assert llm_service._select_provider() is None
    monkeypatch.setenv("OPENAI_API_KEY", "k")
    assert llm_service._select_provider() == "openai"
    monkeypatch.setenv("GEMINI_API_KEY", "k")
    assert llm_service._select_provider() == "gemini"
    monkeypatch.setenv("LLM_PROVIDER", "openai")
    assert llm_service._select_provider() == "openai"


def test_simulation_parameter_validation():
    with pytest.raises(ValueError):
        SimulationParameter(name="a", label="a", min=1, max=0, default=0.5, step=0.1)
    with pytest.raises(ValueError):
        SimulationParameter(name="a", label="a", min=0, max=1, default=2, step=0.1)
