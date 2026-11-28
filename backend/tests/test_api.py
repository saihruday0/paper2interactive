from app.routers import paper as paper_router


def upload(client, data, name="p.pdf", ctype="application/pdf"):
    return client.post("/api/paper/upload", files={"file": (name, data, ctype)})


def test_health(client):
    r = client.get("/api/health")
    assert r.status_code == 200
    assert r.json()["status"] == "ok"


def test_upload_then_get_round_trip(client, long_pdf):
    r = upload(client, long_pdf)
    assert r.status_code == 200
    assert r.headers["x-paper-source"] == "mock"
    body = r.json()
    assert body["sections"]
    assert body["interactive_config"]["parameters"]

    got = client.get(f"/api/paper/{body['paper_id']}")
    assert got.status_code == 200
    assert got.json() == body


def test_upload_short_paper(client, short_pdf):
    assert upload(client, short_pdf).status_code == 200


def test_get_unknown_paper_404(client):
    assert client.get("/api/paper/nope").status_code == 404


def test_old_unprefixed_routes_are_gone(client, long_pdf):
    r = client.post(
        "/api/upload", files={"file": ("p.pdf", long_pdf, "application/pdf")}
    )
    assert r.status_code in (404, 405)


def test_rejects_non_pdf_extension_and_type(client):
    assert upload(client, b"hello", "notes.txt", "text/plain").status_code == 415


def test_rejects_fake_pdf_content(client, fixtures_dir):
    r = upload(client, (fixtures_dir / "not_a_pdf.pdf").read_bytes())
    assert r.status_code == 400


def test_rejects_empty_file(client):
    assert upload(client, b"").status_code == 400


def test_rejects_oversize(client, long_pdf, monkeypatch):
    monkeypatch.setattr(paper_router, "_MAX_UPLOAD_BYTES", 100)
    assert upload(client, long_pdf).status_code == 413


def test_text_free_pdf_returns_422(client):
    import fitz

    doc = fitz.open()
    doc.new_page()
    assert upload(client, doc.tobytes()).status_code == 422


def test_cache_evicts_oldest(client, long_pdf, monkeypatch):
    monkeypatch.setattr(paper_router, "_MAX_CACHED_PAPERS", 2)
    ids = [upload(client, long_pdf).json()["paper_id"] for _ in range(3)]
    assert ids[0] not in paper_router.PAPERS_DB
    assert ids[1] in paper_router.PAPERS_DB
    assert ids[2] in paper_router.PAPERS_DB


def test_cors_allows_frontend_origin(client):
    r = client.options(
        "/api/health",
        headers={
            "Origin": "http://localhost:3000",
            "Access-Control-Request-Method": "GET",
        },
    )
    assert r.headers["access-control-allow-origin"] == "http://localhost:3000"
