"""Compare papers: facets, caching and the /api/compare endpoint (feature 7)."""

import asyncio

import pytest

from app import db
from app.schemas import SourceRef
from app.services import compare_service, llm_service
from app.services.pdf_parser import extract_paper_structure
from app.services.source_verifier import SourceIndex


@pytest.fixture
def parsed(long_pdf):
    return extract_paper_structure(long_pdf)


@pytest.fixture
def paper(parsed):
    return asyncio.run(llm_service.build_paper_response(parsed, "x"))


def upload(client, pdf):
    r = client.post("/api/paper/upload", files={"file": ("p.pdf", pdf, "application/pdf")})
    assert r.status_code == 202
    return r.json()["paper_id"]


@pytest.fixture
def ids(client, long_pdf):
    return [upload(client, long_pdf) for _ in range(3)]


# --- facets ------------------------------------------------------------------ #

def test_mock_facets_are_grounded(parsed, paper):
    facets, source = compare_service.build_facets(parsed, paper)
    assert source == "mock"
    index = SourceIndex(parsed)
    for name in ("problem", "method", "results", "limitations"):
        facet = getattr(facets, name)
        if facet is not None:
            assert facet.statement and facet.source.page_number >= 1
            located = index.locate(facet.source.quote)
            assert located is not None and located.verified
    assert facets.results is not None
    if facets.limitations is not None:
        assert facets.limitations.statement != facets.results.statement


def test_facets_without_cues_or_sources_are_none(paper):
    bare = {
        "pages": [{"page_number": 1, "text": "Plain words about nothing in particular here."}],
        "sections": [{"section_name": "Introduction", "page_number": 1,
                      "grounded_text": "Plain words about nothing in particular here."}],
    }
    paper.methodology.problem_source = None
    paper.methodology.equation_source = None
    facets, _ = compare_service.build_facets(bare, paper)
    assert facets.model_dump() == {"problem": None, "method": None,
                                   "results": None, "limitations": None}


def test_unverified_methodology_source_is_kept_but_missing_one_is_not(parsed, paper):
    paper.methodology.problem_source = SourceRef(page_number=1, quote="q", verified=False)
    paper.methodology.equation_source = None
    facets, _ = compare_service.build_facets(parsed, paper)
    assert facets.problem is not None and facets.problem.source.verified is False
    assert facets.method is None


def test_llm_facets_verified_or_dropped(parsed, paper, monkeypatch):
    monkeypatch.setenv("OPENAI_API_KEY", "fake")
    real = next(s for s in llm_service._sentences(parsed["sections"][3]["grounded_text"])
                if len(s) > 30)
    monkeypatch.setattr(compare_service, "_run_facets_sync", lambda p, d: {
        "results_statement": "It converges.", "results_quote": real,
        "limitations_statement": "Invented limit.",
        "limitations_quote": "This sentence is nowhere in the paper at all.",
    })
    facets, source = compare_service.build_facets(parsed, paper)
    assert source == "llm"
    assert facets.results.statement == "It converges." and facets.results.source.verified
    assert facets.limitations is None


def test_failing_llm_falls_back_to_mock(parsed, paper, monkeypatch):
    monkeypatch.setenv("OPENAI_API_KEY", "fake")

    def boom(provider, data):
        raise RuntimeError("down")

    monkeypatch.setattr(compare_service, "_run_facets_sync", boom)
    assert compare_service.build_facets(parsed, paper)[1] == "mock"


# --- API ------------------------------------------------------------------------ #

def test_compare_two_and_three_papers_in_order(client, ids):
    two = client.get(f"/api/compare?ids={ids[1]},{ids[0]}")
    assert two.status_code == 200
    body = two.json()
    assert [p["paper_id"] for p in body["papers"]] == [ids[1], ids[0]]
    first = body["papers"][0]
    assert first["title"] and set(first["facets"]) == {"problem", "method", "results", "limitations"}
    assert first["source"] == "mock"
    assert first["facets"]["results"]["source"]["quote"]

    three = client.get("/api/compare?ids=" + ",".join(ids)).json()
    assert [p["paper_id"] for p in three["papers"]] == ids


def test_facets_are_cached(client, ids, monkeypatch):
    calls = []
    real = compare_service.build_facets

    def counting(parsed, paper):
        calls.append(paper.paper_id)
        return real(parsed, paper)

    monkeypatch.setattr(compare_service, "build_facets", counting)
    url = f"/api/compare?ids={ids[0]},{ids[1]}"
    first = client.get(url).json()
    assert len(calls) == 2
    assert client.get(url).json() == first
    client.get(f"/api/compare?ids={ids[1]},{ids[2]}")  # only the new paper is built
    assert len(calls) == 3
    assert db.get_facets(ids[0]) is not None


def test_validation_errors(client, ids, long_pdf):
    assert client.get(f"/api/compare?ids={ids[0]}").status_code == 422
    assert client.get(f"/api/compare?ids={ids[0]},{ids[0]}").status_code == 422
    five = ",".join(ids + ids[:1] + ["z"])
    assert client.get(f"/api/compare?ids={five}").status_code == 422
    assert client.get("/api/compare").status_code == 422
    missing = client.get(f"/api/compare?ids={ids[0]},nope")
    assert missing.status_code == 404 and "nope" in missing.json()["detail"]


def test_incomplete_paper_is_409(client, ids, parsed):
    db.create_paper("busy", parsed)  # stays 'processing'
    r = client.get(f"/api/compare?ids={ids[0]},busy")
    assert r.status_code == 409


def test_delete_removes_cached_facets(client, ids):
    client.get(f"/api/compare?ids={ids[0]},{ids[1]}")
    assert client.delete(f"/api/paper/{ids[0]}").status_code == 204
    assert db.get_facets(ids[0]) is None and db.get_facets(ids[1]) is not None
