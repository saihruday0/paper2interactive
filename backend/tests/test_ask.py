"""Ask the paper: retrieval, verified citations, refusal and bounds (feature 13)."""

import pytest

from app.schemas import NOT_IN_PAPER
from app.services import ask_service, llm_service as llm
from app.services.pdf_parser import extract_paper_structure
from app.services.source_verifier import SourceIndex


@pytest.fixture
def parsed(long_pdf):
    return extract_paper_structure(long_pdf)


@pytest.fixture
def pid(client, long_pdf):
    r = client.post("/api/paper/upload", files={"file": ("p.pdf", long_pdf, "application/pdf")})
    return r.json()["paper_id"]


def _question(parsed):
    sent = next(s for sec in parsed["sections"] for s in llm._sentences(sec["grounded_text"])
                if 40 < len(s) < 300)
    return sent, "Explain: " + sent


def test_mock_answer_is_verified_and_deterministic(parsed):
    _, q = _question(parsed)
    a = ask_service.ask(parsed, q, [])
    assert a.answered and a.source == "mock" and a.citations
    index = SourceIndex(parsed)
    for c in a.citations:
        assert c.verified and index.locate(c.quote).verified
    assert a == ask_service.ask(parsed, q, [])


def test_not_in_paper(parsed):
    a = ask_service.ask(parsed, "zebra xylophone quasar", [])
    assert a.answer == NOT_IN_PAPER and not a.answered and not a.citations


def test_llm_unverifiable_citation_is_refused(parsed, monkeypatch):
    monkeypatch.setenv("OPENAI_API_KEY", "k")
    monkeypatch.setattr(ask_service, "_run_ask_sync", lambda *a: {
        "answer": "Made up.", "quotes": ["This sentence is not in the paper at all."]})
    _, q = _question(parsed)
    a = ask_service.ask(parsed, q, [])
    assert a.answer == NOT_IN_PAPER and not a.citations


def test_llm_verified_citation_is_kept(parsed, monkeypatch):
    monkeypatch.setenv("OPENAI_API_KEY", "k")
    sent, q = _question(parsed)
    monkeypatch.setattr(ask_service, "_run_ask_sync",
                        lambda *a: {"answer": "Yes.", "quotes": [sent, "bogus bogus bogus"]})
    a = ask_service.ask(parsed, q, [])
    assert a.source == "llm" and a.answer == "Yes." and len(a.citations) == 1


def test_llm_failure_falls_back_to_mock(parsed, monkeypatch):
    monkeypatch.setenv("OPENAI_API_KEY", "k")

    def boom(*a):
        raise RuntimeError("down")

    monkeypatch.setattr(ask_service, "_run_ask_sync", boom)
    _, q = _question(parsed)
    assert ask_service.ask(parsed, q, []).source == "mock"


def test_endpoint_answers(client, pid, parsed):
    _, q = _question(parsed)
    r = client.post(f"/api/paper/{pid}/ask", json={"question": q})
    assert r.status_code == 200 and r.json()["citations"]


def test_endpoint_bounds_and_missing(client, pid):
    assert client.post(f"/api/paper/{pid}/ask", json={"question": "x" * 501}).status_code == 422
    assert client.post(f"/api/paper/{pid}/ask", json={"question": "hi"}).status_code == 422
    hist = [{"question": "q", "answer": "a"}] * 7
    assert client.post(f"/api/paper/{pid}/ask",
                       json={"question": "what is it?", "history": hist}).status_code == 422
    assert client.post("/api/paper/nope/ask", json={"question": "what is it?"}).status_code == 404
