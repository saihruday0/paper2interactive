"""Reading levels and prerequisites: cache, fallback, grounding (feature 14)."""

import pytest

from app import db
from app.services import level_service, prereq_service
from app.services.pdf_parser import extract_paper_structure
from app.services.source_verifier import SourceIndex


@pytest.fixture
def parsed(long_pdf):
    return extract_paper_structure(long_pdf)


@pytest.fixture
def pid(client, long_pdf):
    r = client.post("/api/paper/upload", files={"file": ("p.pdf", long_pdf, "application/pdf")})
    return r.json()["paper_id"]


# --- levels ------------------------------------------------------------------- #

def test_student_equals_stored_summaries(client, pid):
    paper = client.get(f"/api/paper/{pid}").json()
    r = client.get(f"/api/paper/{pid}/levels/student").json()
    assert r["summaries"] == [s["summary"] for s in paper["sections"]]
    assert r["source"] == "stored"


def test_beginner_shorter_than_expert_and_deterministic(client, pid):
    b = client.get(f"/api/paper/{pid}/levels/beginner").json()
    e = client.get(f"/api/paper/{pid}/levels/expert").json()
    assert len(b["summaries"]) == len(e["summaries"]) > 0
    assert sum(map(len, b["summaries"])) < sum(map(len, e["summaries"]))
    assert b["source"] == e["source"] == "mock"
    assert client.get(f"/api/paper/{pid}/levels/beginner").json() == b


def test_levels_are_cached(client, pid, monkeypatch):
    client.get(f"/api/paper/{pid}/levels/expert")
    monkeypatch.setattr(level_service, "build_levels",
                        lambda *a: (_ for _ in ()).throw(AssertionError("regenerated")))
    assert client.get(f"/api/paper/{pid}/levels/expert").status_code == 200
    assert db.get_levels(pid, "expert") is not None


def test_unknown_level_and_paper(client, pid):
    assert client.get(f"/api/paper/{pid}/levels/wizard").status_code == 422
    assert client.get("/api/paper/nope/levels/beginner").status_code == 404


def test_llm_levels_fill_gaps_with_mock(parsed, monkeypatch):
    monkeypatch.setenv("OPENAI_API_KEY", "k")
    monkeypatch.setattr(level_service, "_run_level_sync", lambda *a: {0: "Plain words."})
    summaries, source = level_service.build_levels(parsed, "beginner")
    assert source == "llm" and summaries[0] == "Plain words."
    assert all(summaries) and len(summaries) == len(parsed["sections"])


def test_llm_level_failure_falls_back(parsed, monkeypatch):
    monkeypatch.setenv("OPENAI_API_KEY", "k")

    def boom(*a):
        raise RuntimeError("down")

    monkeypatch.setattr(level_service, "_run_level_sync", boom)
    assert level_service.build_levels(parsed, "expert")[1] == "mock"


# --- prerequisites -------------------------------------------------------------- #

def test_mock_prereqs_only_use_terms_the_paper_defines(parsed):
    index = SourceIndex(parsed)
    v = prereq_service.mock_prereqs(parsed, index, "T")
    assert v is not None and v.kind == "concept_map"
    concepts = [n for n in v.nodes if n.id != prereq_service.HUB_ID]
    assert concepts
    for n in concepts:
        assert n.origin == "paper" and n.source.verified
        assert index.locate(n.source.quote).verified
    assert all(n.label.split()[0].lower() != "we" for n in concepts)


def test_sanitizer_labels_general_background_and_drops_bad_edges(parsed):
    index = SourceIndex(parsed)
    real = next(s for sec in parsed["sections"] for s in
                __import__("app.services.llm_service", fromlist=["x"])._sentences(sec["grounded_text"])
                if len(s) > 40)
    raw = {
        "nodes": [
            {"id": "a", "label": "Calculus", "explainer": "Derivatives.", "source_quote": ""},
            {"id": "b", "label": "From paper", "explainer": "Stated.", "source_quote": real},
            {"id": "c", "label": "Fake cite", "explainer": "Not there.",
             "source_quote": "This sentence is nowhere in the paper at all."},
        ],
        "edges": [{"from_id": "a", "to_id": "b"}, {"from_id": "a", "to_id": "zzz"}],
    }
    v = prereq_service.sanitize_prereqs(raw, index, "T")
    by = {n.id: n for n in v.nodes}
    assert by["a"].origin == "general" and by["a"].source is None
    assert by["b"].origin == "paper" and by["b"].source.verified
    assert by["c"].origin == "general" and by["c"].source is None  # unverified cite dropped
    assert [(e.from_id, e.to_id) for e in v.edges if e.to_id != "this-paper"] == [("a", "b")]


def test_sanitizer_needs_two_concepts(parsed):
    index = SourceIndex(parsed)
    raw = {"nodes": [{"id": "a", "label": "Only", "explainer": "One.", "source_quote": ""}]}
    assert prereq_service.sanitize_prereqs(raw, index, "T") is None
    assert prereq_service.sanitize_prereqs("junk", index, "T") is None


def test_prereq_endpoint_and_cache(client, pid, monkeypatch):
    r = client.get(f"/api/paper/{pid}/prerequisites")
    assert r.status_code == 200 and r.json()["visual"]["kind"] == "concept_map"
    monkeypatch.setattr(prereq_service, "build_prerequisites",
                        lambda *a: (_ for _ in ()).throw(AssertionError("regenerated")))
    assert client.get(f"/api/paper/{pid}/prerequisites").json() == r.json()
    assert client.get("/api/paper/nope/prerequisites").status_code == 404


def test_prereq_none_is_cached_as_none(parsed, monkeypatch):
    monkeypatch.setenv("OPENAI_API_KEY", "k")
    monkeypatch.setattr(prereq_service, "_run_prereq_sync", lambda *a: {"nodes": [], "edges": []})
    assert prereq_service.build_prerequisites(parsed, "T") == (None, "llm")
