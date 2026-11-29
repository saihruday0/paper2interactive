"""Similar-paper suggestions via Semantic Scholar, fully mocked (feature 8)."""

import io
import json
import urllib.error
import urllib.request

import pytest

from app import db
from app.routers import similar as similar_router
from app.services import similar_service as svc

TITLE = "Learning Rate Dynamics in Gradient Descent"
MATCH = {"data": [{"paperId": "abc123", "title": TITLE, "year": 2020}]}
RECS = {"recommendedPapers": [
    {"paperId": "r1", "title": "Adaptive Step Sizes", "year": 2021,
     "url": "https://www.semanticscholar.org/paper/r1",
     "authors": [{"name": "Ada"}, {"name": "Bo"}, {"name": "Cy"}, {"name": "Di"}, {"name": "Ed"}]},
    {"paperId": "r2", "title": "No Url No Authors", "year": None, "authors": []},
    {"title": "Missing everything useful"},                          # no url and no id: dropped
    {"paperId": "r4", "title": "Bad link", "url": "javascript:alert(1)"},  # unsafe scheme: dropped
    "garbage",
]}


class Fake:
    """Stands in for svc._get_json; records calls."""

    def __init__(self, match=MATCH, recs=RECS, error=None):
        self.match, self.recs, self.error, self.calls = match, recs, error, []

    def __call__(self, path, params):
        self.calls.append((path, params))
        if self.error:
            raise self.error
        return self.match if path == svc.MATCH_PATH else self.recs


@pytest.fixture
def fake(monkeypatch):
    f = Fake()
    monkeypatch.setattr(svc, "_get_json", f)
    return f


@pytest.fixture
def pid(client, long_pdf):
    r = client.post("/api/paper/upload", files={"file": ("p.pdf", long_pdf, "application/pdf")})
    return r.json()["paper_id"]


# --- service -------------------------------------------------------------------- #

def test_parses_recommendations_and_drops_unusable(fake):
    status, papers = svc.find_similar(TITLE)
    assert status == "ok"
    assert [p.title for p in papers] == ["Adaptive Step Sizes", "No Url No Authors"]
    first, second = papers
    assert first.authors == ["Ada", "Bo", "Cy", "Di"] and first.year == 2021
    assert second.url == "https://www.semanticscholar.org/paper/r2"
    assert second.year is None and second.authors == []
    assert fake.calls[0][1]["query"] == TITLE
    assert fake.calls[1][0].endswith("/abc123") and fake.calls[1][1]["limit"] == svc.MAX_RESULTS


@pytest.mark.parametrize("other,ok", [
    ("learning rate dynamics in gradient descent!", True),
    ("Learning-Rate Dynamics in Gradient Descent", True),
    ("Quantum Error Correction With Surface Codes", False),
    ("Learning Rate Dynamics in Gradient Descent and Beyond Many Other Things", False),
    ("", False),
])
def test_titles_match(other, ok):
    assert svc.titles_match(TITLE, other) is ok


def test_mismatched_title_is_unmatched_and_recommendations_not_fetched(monkeypatch):
    f = Fake(match={"data": [{"paperId": "zzz", "title": "A Completely Different Paper"}]})
    monkeypatch.setattr(svc, "_get_json", f)
    assert svc.find_similar(TITLE) == ("unmatched", [])
    assert len(f.calls) == 1


@pytest.mark.parametrize("match", [None, {}, {"data": []}, {"data": [{"title": TITLE}]}])
def test_no_usable_match_is_unmatched(monkeypatch, match):
    monkeypatch.setattr(svc, "_get_json", Fake(match=match))
    assert svc.find_similar(TITLE)[0] == "unmatched"


def test_recommendations_404_is_unmatched_and_empty_list_is_ok(monkeypatch):
    monkeypatch.setattr(svc, "_get_json", Fake(recs=None))
    assert svc.find_similar(TITLE)[0] == "unmatched"
    monkeypatch.setattr(svc, "_get_json", Fake(recs={"recommendedPapers": []}))
    assert svc.find_similar(TITLE) == ("ok", [])


def test_short_title_makes_no_call(fake):
    assert svc.find_similar("  Hi ") == ("unmatched", [])
    assert fake.calls == []


def test_upstream_errors_become_unavailable(monkeypatch):
    monkeypatch.setattr(svc, "_get_json", Fake(error=svc.Unavailable("HTTP 429")))
    assert svc.find_similar(TITLE) == ("unavailable", [])


class Resp:
    """Minimal urlopen() result: a context manager with .status and .read()."""

    def __init__(self, status=200, body=b"{}"):
        self.status = status
        self._raw = body if isinstance(body, bytes) else json.dumps(body).encode()

    def __enter__(self):
        return self

    def __exit__(self, *exc):
        return False

    def read(self):
        return self._raw


def patch_http(monkeypatch, outcome):
    seen = {}

    def fake_urlopen(request, timeout=None):
        seen.update(url=request.full_url, headers=dict(request.header_items()), timeout=timeout)
        if isinstance(outcome, Exception):
            raise outcome
        return outcome

    monkeypatch.setattr(urllib.request, "urlopen", fake_urlopen)
    return seen


def http_error(code):
    return urllib.error.HTTPError("http://x", code, "err", {}, io.BytesIO(b""))


def test_http_layer_status_handling(monkeypatch):
    for outcome in [
        TimeoutError("slow"),
        urllib.error.URLError("down"),
        http_error(429),
        http_error(500),
        Resp(500),
        Resp(body=b"not json"),
        Resp(body=[1]),
    ]:
        patch_http(monkeypatch, outcome)
        with pytest.raises(svc.Unavailable):
            svc._get_json("/x", {})
    patch_http(monkeypatch, http_error(404))
    assert svc._get_json("/x", {}) is None
    patch_http(monkeypatch, Resp(body={"a": 1}))
    assert svc._get_json("/x", {}) == {"a": 1}


def test_api_key_header_only_when_configured(monkeypatch):
    seen = patch_http(monkeypatch, Resp())
    svc._get_json("/x", {"query": "a b", "limit": 5})
    assert "X-api-key" not in seen["headers"]
    assert seen["url"] == svc.BASE_URL + "/x?query=a+b&limit=5"
    monkeypatch.setenv("SEMANTIC_SCHOLAR_API_KEY", " sekret ")
    svc._get_json("/x", {})
    assert seen["headers"]["X-api-key"] == "sekret"
    monkeypatch.setenv("S2_TIMEOUT_SECONDS", "3")
    svc._get_json("/x", {})
    assert seen["timeout"] == 3.0


def test_real_network_is_blocked_in_tests():
    # The guard raises a BaseException, so `except Exception` in the service cannot hide it.
    with pytest.raises(BaseException) as info:
        svc._get_json("/x", {})
    assert type(info.value).__name__ == "NetworkBlocked"
    assert not isinstance(info.value, Exception)


# --- API and cache ----------------------------------------------------------------- #

def test_endpoint_shape_and_caching(client, pid, fake):
    r = client.get(f"/api/paper/{pid}/similar")
    assert r.status_code == 200
    body = r.json()
    assert body["status"] == "ok" and body["message"] == "" and len(body["papers"]) == 2
    assert set(body["papers"][0]) == {"title", "authors", "year", "url"}
    n = len(fake.calls)
    assert client.get(f"/api/paper/{pid}/similar").json() == body
    assert len(fake.calls) == n  # served from SQLite
    assert db.get_similar(pid)["status"] == "ok"


def test_unavailable_degrades_gracefully_and_retries_soon(client, pid, monkeypatch):
    clock = [1_000_000.0]
    monkeypatch.setattr(similar_router, "_now", lambda: clock[0])
    failing = Fake(error=svc.Unavailable("HTTP 429"))
    monkeypatch.setattr(svc, "_get_json", failing)

    r = client.get(f"/api/paper/{pid}/similar")
    assert r.status_code == 200
    assert r.json()["status"] == "unavailable" and r.json()["message"] and r.json()["papers"] == []
    client.get(f"/api/paper/{pid}/similar")
    assert len(failing.calls) == 1  # the failure is cached briefly

    clock[0] += 11 * 60
    monkeypatch.setattr(svc, "_get_json", Fake())
    assert client.get(f"/api/paper/{pid}/similar").json()["status"] == "ok"


def test_ok_and_unmatched_results_last_a_week(client, pid, monkeypatch):
    clock = [1_000_000.0]
    monkeypatch.setattr(similar_router, "_now", lambda: clock[0])
    f = Fake(match={"data": []})
    monkeypatch.setattr(svc, "_get_json", f)
    first = client.get(f"/api/paper/{pid}/similar").json()
    assert first["status"] == "unmatched" and "could not be matched" in first["message"]
    clock[0] += 6 * 86400
    client.get(f"/api/paper/{pid}/similar")
    assert len(f.calls) == 1
    clock[0] += 2 * 86400
    client.get(f"/api/paper/{pid}/similar")
    assert len(f.calls) == 2


def test_uses_the_finished_paper_title(client, pid, fake):
    client.get(f"/api/paper/{pid}/similar")
    title = client.get(f"/api/paper/{pid}").json()["title"]
    assert fake.calls[0][1]["query"] == title


def test_switched_off_makes_no_call_and_caches_nothing(client, pid, fake, monkeypatch):
    monkeypatch.setenv("S2_ENABLED", "0")
    body = client.get(f"/api/paper/{pid}/similar").json()
    assert body["status"] == "unavailable" and "turned off" in body["message"]
    assert fake.calls == [] and db.get_similar(pid) is None


def test_unknown_and_incomplete_papers_and_cascade(client, pid, fake):
    assert client.get("/api/paper/nope/similar").status_code == 404
    db.create_paper("busy", db.get_parsed(pid))
    assert client.get("/api/paper/busy/similar").status_code == 409
    client.get(f"/api/paper/{pid}/similar")
    assert client.delete(f"/api/paper/{pid}").status_code == 204
    assert db.get_similar(pid) is None
