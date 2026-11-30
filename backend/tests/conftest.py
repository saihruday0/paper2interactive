from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app.main import app
from app.routers import paper as paper_router

FIXTURES = Path(__file__).resolve().parents[2] / "tests" / "fixtures"


@pytest.fixture(autouse=True)
def mock_llm_env(monkeypatch, tmp_path):
    """No provider keys => offline mock path. Each test gets its own SQLite file."""
    for var in ("GEMINI_API_KEY", "OPENAI_API_KEY", "LLM_PROVIDER"):
        monkeypatch.delenv(var, raising=False)
    monkeypatch.setenv("DATABASE_PATH", str(tmp_path / "test.db"))


class NetworkBlocked(BaseException):
    """Not an Exception subclass, so no `except Exception` can swallow it."""


@pytest.fixture(autouse=True)
def no_network(monkeypatch):
    """Tests must never reach the network; a test that needs HTTP patches it itself."""
    import urllib.request

    def blocked(*args, **kwargs):
        raise NetworkBlocked(f"network access attempted in a test: {args[:1]}")

    monkeypatch.setattr(urllib.request, "urlopen", blocked)
    monkeypatch.delenv("SEMANTIC_SCHOLAR_API_KEY", raising=False)
    monkeypatch.delenv("S2_ENABLED", raising=False)


@pytest.fixture
def client():
    return TestClient(app)


@pytest.fixture
def long_pdf() -> bytes:
    return (FIXTURES / "long_paper.pdf").read_bytes()


@pytest.fixture
def short_pdf() -> bytes:
    return (FIXTURES / "short_paper.pdf").read_bytes()


@pytest.fixture
def five_page_pdf() -> bytes:
    return (FIXTURES / "five_page_paper.pdf").read_bytes()


@pytest.fixture
def four_page_pdf() -> bytes:
    return (FIXTURES / "four_page_paper.pdf").read_bytes()


@pytest.fixture
def fixtures_dir() -> Path:
    return FIXTURES


@pytest.fixture
def figures_pdf() -> bytes:
    return (FIXTURES / "figures_paper.pdf").read_bytes()
