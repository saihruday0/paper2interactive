"""scripts/evaluate_papers.py: report generation with a mocked pipeline (feature 15)."""

import importlib.util
from pathlib import Path

import pytest

SCRIPT = Path(__file__).resolve().parents[2] / "scripts" / "evaluate_papers.py"
spec = importlib.util.spec_from_file_location("evaluate_papers", SCRIPT)
ev = importlib.util.module_from_spec(spec)
spec.loader.exec_module(ev)


def fake(**over):
    base = {
        "title": "A Paper", "pages": 8, "sections_total": 4, "sections_verified": 3,
        "section_sources": ["llm", "llm", "mock", "failed"], "paper_source": "llm",
        "quiz_source": "mock", "visual_kinds": ["pipeline"], "visual_origins": ["llm"],
        "model_type": "linear_regression", "figures": 2,
        "failures": ["section 3: RuntimeError: boom"],
        "timings": {"parse": 0.5, "sections": 4.0, "finalize": 1.5},
    }
    base.update(over)
    return base


def test_report_lists_sources_diagrams_fallbacks_failures_and_timings():
    results = [{"name": "a.pdf", **fake()}, {"name": "b.pdf", **fake(visual_kinds=[], visual_origins=[], failures=[])}]
    md = ev.build_report(results, "gemini", "2026-11-30")
    assert "| a.pdf | 8 | 3/4 | 2/4 | pipeline | 2 | 1 | 6.0 |" in md
    assert "| b.pdf |" in md and "Diagram: none" in md
    assert "Failure: section 3: RuntimeError: boom" in md
    assert "Failures: none" in md
    assert "parse 0.5s, sections 4.0s, finalize 1.5s" in md
    assert "provider `gemini`" in md


def test_evaluate_isolates_a_crashing_paper(tmp_path):
    good, bad = tmp_path / "good.pdf", tmp_path / "bad.pdf"
    good.write_bytes(b"x")
    bad.write_bytes(b"y")

    def pipeline(data):
        if data == b"y":
            raise ValueError("unreadable")
        return fake()

    results = ev.evaluate([good, bad], pipeline)
    assert results[0]["name"] == "good.pdf" and "error" not in results[0]
    assert results[1]["error"] == "ValueError: unreadable"
    assert "Pipeline crashed: ValueError: unreadable" in ev.build_report(results, "openai", "d")


def test_refuses_to_run_without_a_key(tmp_path, monkeypatch, capsys):
    monkeypatch.setattr("dotenv.load_dotenv", lambda *a, **k: False)
    pdf = tmp_path / "p.pdf"
    pdf.write_bytes(b"x")
    assert ev.main([str(pdf), "-o", str(tmp_path / "out.md")]) == 2
    assert "refusing" in capsys.readouterr().err
    assert not (tmp_path / "out.md").exists()


def test_pipeline_runs_on_a_fixture_with_the_mock(long_pdf):
    # run_pipeline itself works offline (mock path); only main() insists on a key.
    r = ev.run_pipeline(long_pdf)
    assert r["sections_total"] > 0 and r["failures"] == []
    assert set(r["section_sources"]) == {"mock"}
