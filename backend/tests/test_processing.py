"""Chunked processing, SQLite checkpoints, resume and retry (feature 2)."""

import pytest

from app import db
from app.services import llm_service, processor
from app.services.pdf_parser import extract_paper_structure


@pytest.fixture
def parsed(long_pdf):
    return extract_paper_structure(long_pdf)


@pytest.fixture
def paper_id(parsed):
    db.create_paper("p1", parsed)
    return "p1"


class FakeProvider:
    """Pretends a real LLM is configured; can fail on one section."""

    def __init__(self, monkeypatch, fail_on=None):
        self.calls = []
        self.fail_on = fail_on
        monkeypatch.setenv("OPENAI_API_KEY", "fake")
        monkeypatch.setattr(llm_service, "_run_section_sync", self._section)
        # The paper-level step is not under test here; make it fall back to mock.
        monkeypatch.setattr(llm_service, "_run_llm_sync", self._meta)

    def _section(self, provider, parsed, idx):
        self.calls.append(idx)
        if idx == self.fail_on:
            raise RuntimeError("provider down")
        return f"LLM summary {idx}"

    def _meta(self, provider, parsed):
        raise RuntimeError("meta not available in this test")


def statuses(pid):
    return [s["status"] for s in db.get_section_states(pid)]


# --- storage --------------------------------------------------------------- #

def test_create_paper_stores_pending_sections(parsed, paper_id):
    assert statuses(paper_id) == ["pending"] * len(parsed["sections"])
    progress = db.get_progress(paper_id)
    assert progress.status == "processing"
    assert [s.section_name for s in progress.sections] == [
        s["section_name"] for s in parsed["sections"]
    ]


def test_unknown_paper_has_no_progress():
    assert db.get_progress("nope") is None
    assert db.get_result("nope") is None


# --- happy path (no key => mock) ------------------------------------------- #

def test_mock_run_completes_and_stores_result(parsed, paper_id):
    processor.process_paper(paper_id)
    assert statuses(paper_id) == ["done"] * len(parsed["sections"])
    paper, source = db.get_result(paper_id)
    assert source == "mock"
    assert len(paper.sections) == len(parsed["sections"])
    assert all(s.summary for s in paper.sections)
    assert db.get_progress(paper_id).status == "complete"


# --- checkpoints and resume ------------------------------------------------ #

def test_each_section_is_saved_before_the_next_starts(monkeypatch, paper_id):
    fake = FakeProvider(monkeypatch)
    seen = []
    original = fake._section

    def spy(provider, parsed, idx):
        # when section idx starts, every earlier section must already be 'done'
        seen.append(statuses(paper_id)[:idx])
        return original(provider, parsed, idx)

    monkeypatch.setattr(llm_service, "_run_section_sync", spy)
    processor.process_paper(paper_id)
    assert seen and all(all(s == "done" for s in prev) for prev in seen)


def test_failure_stops_at_failed_section_and_keeps_earlier_work(monkeypatch, paper_id):
    fake = FakeProvider(monkeypatch, fail_on=2)
    processor.process_paper(paper_id)

    st = statuses(paper_id)
    assert st[:2] == ["done", "done"]
    assert st[2] == "failed"
    assert set(st[3:]) <= {"pending"}
    progress = db.get_progress(paper_id)
    assert progress.status == "failed"
    assert "provider down" in progress.sections[2].error
    assert db.get_result(paper_id) is None


def test_rerun_resumes_without_recalling_finished_sections(monkeypatch, parsed, paper_id):
    fake = FakeProvider(monkeypatch, fail_on=2)
    processor.process_paper(paper_id)
    assert fake.calls == [0, 1, 2]

    fake.fail_on = None  # provider recovers
    fake.calls.clear()
    assert processor.retry_section(paper_id, 2) is True
    processor.process_paper(paper_id)

    # sections 0 and 1 were NOT sent to the LLM again
    assert fake.calls == list(range(2, len(parsed["sections"])))
    assert statuses(paper_id) == ["done"] * len(parsed["sections"])
    paper, source = db.get_result(paper_id)
    assert paper.sections[0].summary == "LLM summary 0"
    assert paper.sections[2].summary == "LLM summary 2"
    assert source == "mock"  # paper-level step fell back, so not purely "llm"


def test_restart_resumes_interrupted_paper(monkeypatch, parsed, paper_id):
    fake = FakeProvider(monkeypatch)
    # Simulate a crash: sections 0,1 done, section 2 left 'running'.
    db.set_section(paper_id, 0, "done", summary="s0", source="llm")
    db.set_section(paper_id, 1, "done", summary="s1", source="llm")
    db.set_section(paper_id, 2, "running")

    processor.resume_incomplete()

    assert 0 not in fake.calls and 1 not in fake.calls
    assert fake.calls[0] == 2
    assert db.get_progress(paper_id).status == "complete"


def test_retry_only_works_on_failed_sections(monkeypatch, paper_id):
    FakeProvider(monkeypatch, fail_on=0)
    processor.process_paper(paper_id)
    assert processor.retry_section(paper_id, 1) is False  # pending, not failed
    assert processor.retry_section(paper_id, 99) is False  # no such section
    assert processor.retry_section(paper_id, 0) is True
    assert statuses(paper_id)[0] == "pending"
    assert db.get_progress(paper_id).status == "processing"


# --- API ------------------------------------------------------------------- #

def upload(client, data):
    return client.post(
        "/api/paper/upload", files={"file": ("p.pdf", data, "application/pdf")}
    )


def test_papers_survive_a_restart(client, long_pdf):
    from fastapi.testclient import TestClient

    from app.main import app

    pid = upload(client, long_pdf).json()["paper_id"]
    first = client.get(f"/api/paper/{pid}").json()

    # A new client = a new process as far as storage goes: only SQLite is shared.
    with TestClient(app) as fresh:
        assert fresh.get(f"/api/paper/{pid}").json() == first


def test_status_endpoint_and_unknown_ids(client, long_pdf):
    pid = upload(client, long_pdf).json()["paper_id"]
    body = client.get(f"/api/paper/{pid}/status").json()
    assert body["status"] == "complete"
    assert {s["status"] for s in body["sections"]} == {"done"}
    assert client.get("/api/paper/nope/status").status_code == 404
    assert client.get("/api/paper/nope").status_code == 404


def test_get_before_complete_is_409(client, parsed):
    db.create_paper("busy", parsed)  # stored but never processed
    r = client.get("/api/paper/busy")
    assert r.status_code == 409
    assert "processing" in r.json()["detail"]


def test_failed_upload_can_be_retried_over_the_api(client, long_pdf, monkeypatch):
    fake = FakeProvider(monkeypatch, fail_on=1)
    progress = upload(client, long_pdf).json()
    pid = progress["paper_id"]

    status = client.get(f"/api/paper/{pid}/status").json()
    assert status["status"] == "failed"
    assert status["sections"][1]["status"] == "failed"
    assert client.get(f"/api/paper/{pid}").status_code == 409

    assert client.post(f"/api/paper/{pid}/sections/0/retry").status_code == 409

    fake.fail_on = None
    fake.calls.clear()
    r = client.post(f"/api/paper/{pid}/sections/1/retry")
    assert r.status_code == 202
    assert 0 not in fake.calls  # finished section not redone
    assert client.get(f"/api/paper/{pid}/status").json()["status"] == "complete"
    assert client.get(f"/api/paper/{pid}").status_code == 200
    assert client.post("/api/paper/nope/sections/0/retry").status_code == 404
