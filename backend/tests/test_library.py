"""Paper library: listing, deletion, partial failure (feature 3)."""

import pytest
from fastapi.testclient import TestClient

from app import db
from app.main import app
from app.services import llm_service, processor
from app.services.pdf_parser import extract_paper_structure


def upload(client, data, name="p.pdf"):
    return client.post("/api/paper/upload", files={"file": (name, data, "application/pdf")})


def test_empty_library(client):
    r = client.get("/api/papers")
    assert r.status_code == 200
    assert r.json() == []


def test_lists_uploaded_papers_newest_first(client, long_pdf, five_page_pdf):
    first = upload(client, long_pdf).json()["paper_id"]
    second = upload(client, five_page_pdf).json()["paper_id"]

    items = client.get("/api/papers").json()
    assert [i["paper_id"] for i in items] == [second, first]
    for item in items:
        assert item["status"] == "complete"
        assert item["title"]
        assert isinstance(item["authors"], list)
        assert item["created_at"] > 0
        assert item["sections_total"] > 0
        assert item["sections_done"] == item["sections_total"]
    by_id = {i["paper_id"]: i for i in items}
    assert by_id[first]["page_count"] == 7
    assert by_id[second]["page_count"] == 5


def test_processing_paper_is_listed_with_progress(client, long_pdf):
    parsed = extract_paper_structure(long_pdf)
    db.create_paper("busy", parsed)
    db.set_section("busy", 0, "done", summary="s", source="mock")

    [item] = client.get("/api/papers").json()
    assert item["paper_id"] == "busy"
    assert item["status"] == "processing"
    assert item["sections_done"] == 1
    assert item["sections_total"] == len(parsed["sections"])
    assert item["title"]  # falls back to the parsed title


def test_listing_survives_a_restart(client, long_pdf):
    pid = upload(client, long_pdf).json()["paper_id"]
    with TestClient(app) as fresh:
        assert [i["paper_id"] for i in fresh.get("/api/papers").json()] == [pid]


def test_delete_removes_paper_and_sections(client, long_pdf):
    pid = upload(client, long_pdf).json()["paper_id"]
    assert client.delete(f"/api/paper/{pid}").status_code == 204

    assert client.get(f"/api/paper/{pid}").status_code == 404
    assert client.get(f"/api/paper/{pid}/status").status_code == 404
    assert client.get("/api/papers").json() == []
    assert db.get_section_states(pid) == []


def test_delete_leaves_other_papers_alone(client, long_pdf, five_page_pdf):
    keep = upload(client, long_pdf).json()["paper_id"]
    gone = upload(client, five_page_pdf).json()["paper_id"]
    assert client.delete(f"/api/paper/{gone}").status_code == 204

    assert [i["paper_id"] for i in client.get("/api/papers").json()] == [keep]
    assert client.get(f"/api/paper/{keep}").status_code == 200
    assert db.get_section_states(keep)


def test_delete_unknown_paper_is_404(client):
    assert client.delete("/api/paper/nope").status_code == 404


def test_delete_twice_second_is_404(client, long_pdf):
    pid = upload(client, long_pdf).json()["paper_id"]
    assert client.delete(f"/api/paper/{pid}").status_code == 204
    assert client.delete(f"/api/paper/{pid}").status_code == 404


def test_deleting_mid_processing_does_not_resurrect_the_paper(monkeypatch, long_pdf):
    parsed = extract_paper_structure(long_pdf)
    db.create_paper("p1", parsed)
    calls = []

    def fake_section(provider, parsed_, idx):
        calls.append(idx)
        if idx == 1:
            db.delete_paper("p1")  # user deletes while section 1 is running
        return f"s{idx}"

    monkeypatch.setenv("OPENAI_API_KEY", "fake")
    monkeypatch.setattr(llm_service, "_run_section_sync", fake_section)

    processor.process_paper("p1")  # must not raise

    assert calls == [0, 1]  # stopped right after the deletion
    assert not db.paper_exists("p1")
    assert db.get_result("p1") is None
    assert db.list_papers() == []


def test_one_bad_upload_does_not_block_the_others(client, long_pdf, short_pdf, five_page_pdf):
    responses = [
        upload(client, long_pdf, "a.pdf"),
        upload(client, short_pdf, "b.pdf"),
        upload(client, five_page_pdf, "c.pdf"),
    ]
    assert [r.status_code for r in responses] == [202, 422, 202]
    assert "at least" in responses[1].json()["detail"]
    assert len(client.get("/api/papers").json()) == 2


def test_library_route_does_not_shadow_paper_routes(client):
    assert client.get("/api/health").status_code == 200
    assert client.get("/api/paper/nope").status_code == 404


# --- bulk delete --------------------------------------------------------------- #

def test_bulk_delete_removes_papers_and_cascades(client, long_pdf, five_page_pdf):
    a = upload(client, long_pdf).json()["paper_id"]
    b = upload(client, five_page_pdf).json()["paper_id"]
    keep = upload(client, long_pdf).json()["paper_id"]
    client.get(f"/api/paper/{a}/prerequisites")  # creates a cascaded cache row
    r = client.post("/api/papers/delete", json={"ids": [a, b]})
    assert r.status_code == 200
    assert r.json() == {"deleted": [a, b], "not_found": []}
    assert [i["paper_id"] for i in client.get("/api/papers").json()] == [keep]
    assert db.get_section_states(a) == [] and db.get_prerequisites(a) is None
    assert client.get(f"/api/paper/{keep}").status_code == 200
    assert db.get_section_states(keep)


def test_bulk_delete_reports_unknown_and_ignores_duplicates(client, long_pdf):
    pid = upload(client, long_pdf).json()["paper_id"]
    r = client.post("/api/papers/delete", json={"ids": [pid, "nope", pid]})
    assert r.json() == {"deleted": [pid], "not_found": ["nope"]}
    again = client.post("/api/papers/delete", json={"ids": [pid]})
    assert again.json() == {"deleted": [], "not_found": [pid]}


def test_bulk_delete_bounds(client):
    assert client.post("/api/papers/delete", json={"ids": []}).status_code == 422
    assert client.post("/api/papers/delete", json={}).status_code == 422
    too_many = [f"id{i}" for i in range(101)]
    assert client.post("/api/papers/delete", json={"ids": too_many}).status_code == 422
    ok = [f"id{i}" for i in range(100)]
    assert client.post("/api/papers/delete", json={"ids": ok}).status_code == 200
