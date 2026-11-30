"""
evaluate_papers.py: run the full pipeline on real papers and write EVALUATION.md.

Needs a real provider key (GEMINI_API_KEY or OPENAI_API_KEY) and refuses to run
without one: with no key every step silently falls back to the mock, which would
make the report meaningless. Not run in CI; the PDFs are supplied locally.

    python scripts/evaluate_papers.py paper1.pdf paper2.pdf paper3.pdf [-o EVALUATION.md]

The report logic (`build_report`) is pure so it can be tested without a network.
"""

from __future__ import annotations

import argparse
import os
import sys
import time
from pathlib import Path
from typing import Any, Callable, Dict, List

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "backend"))

PipelineFn = Callable[[bytes], Dict[str, Any]]


def run_pipeline(pdf: bytes) -> Dict[str, Any]:
    """Parse, summarise section by section, finalise. Returns raw facts for the report."""
    from app.services import llm_service, quiz_service
    from app.services.pdf_parser import extract_paper_structure

    t0 = time.perf_counter()
    parsed = extract_paper_structure(pdf)
    parse_s = time.perf_counter() - t0

    summaries, section_sources, failures = {}, [], []
    t1 = time.perf_counter()
    for i in range(len(parsed["sections"])):
        try:
            summaries[i], src = llm_service.summarize_section(parsed, i)
            section_sources.append(src)
        except Exception as exc:  # a failed section is a finding, not a crash
            failures.append(f"section {i}: {type(exc).__name__}: {exc}")
            section_sources.append("failed")
    sections_s = time.perf_counter() - t1

    t2 = time.perf_counter()
    paper, paper_source = llm_service.finalize_paper(parsed, "eval", summaries)
    final_s = time.perf_counter() - t2

    quiz_source = "n/a"
    try:
        quiz_source = quiz_service.generate_quiz(parsed)[1]
    except Exception as exc:
        failures.append(f"quiz: {type(exc).__name__}: {exc}")

    return {
        "title": paper.title,
        "pages": len(parsed.get("pages") or []),
        "sections_total": len(paper.sections),
        "sections_verified": sum(1 for s in paper.sections if s.source and s.source.verified),
        "section_sources": section_sources,
        "paper_source": paper_source,
        "quiz_source": quiz_source,
        "visual_kinds": [v.kind for v in paper.visuals],
        "visual_origins": [v.origin for v in paper.visuals],
        "model_type": getattr(paper.interactive_config.model_spec, "model_type", None)
        if paper.interactive_config.model_spec else None,
        "figures": len(paper.figures),
        "failures": failures,
        "timings": {"parse": parse_s, "sections": sections_s, "finalize": final_s},
    }


def build_report(results: List[Dict[str, Any]], provider: str, generated: str) -> str:
    """Markdown report from per-paper result dicts (pure; see run_pipeline for the keys)."""
    lines = [
        "# EVALUATION.md",
        "",
        f"Generated {generated} with provider `{provider}`. Not produced in CI.",
        "",
        "| Paper | Pages | Sections with verified source | Sections via LLM | Diagram | Mock fallbacks | Failures | Time (s) |",
        "|---|---|---|---|---|---|---|---|",
    ]
    for r in results:
        if r.get("error"):
            lines.append(f"| {r['name']} | - | - | - | - | - | 1 | - |")
            continue
        srcs = r["section_sources"]
        llm_n = sum(1 for s in srcs if s == "llm")
        fallbacks = sum(1 for s in srcs if s == "mock") + (r["paper_source"] == "mock") + (
            r["quiz_source"] == "mock")
        diagram = ", ".join(r["visual_kinds"]) if r["visual_kinds"] else "none"
        total = sum(r["timings"].values())
        lines.append(
            f"| {r['name']} | {r['pages']} | {r['sections_verified']}/{r['sections_total']} | "
            f"{llm_n}/{len(srcs)} | {diagram} | {fallbacks} | {len(r['failures'])} | {total:.1f} |"
        )
    for r in results:
        lines += ["", f"## {r['name']}", ""]
        if r.get("error"):
            lines += [f"- Pipeline crashed: {r['error']}"]
            continue
        lines += [
            f"- Title found: {r['title']}",
            f"- Paper-level step: {r['paper_source']}; quiz: {r['quiz_source']}",
            f"- Interactive model: {r['model_type'] or 'generic stand-in'}",
            f"- Figures and tables extracted: {r['figures']}",
        ]
        if r["visual_kinds"]:
            lines.append("- Diagram: " + ", ".join(
                f"{k} ({o})" for k, o in zip(r["visual_kinds"], r["visual_origins"])))
        else:
            lines.append("- Diagram: none (no supported kind fit the paper, or the provider "
                         "output failed validation)")
        t = r["timings"]
        lines.append(f"- Timings: parse {t['parse']:.1f}s, sections {t['sections']:.1f}s, "
                     f"finalize {t['finalize']:.1f}s")
        lines += [f"- Failure: {f}" for f in r["failures"]] or ["- Failures: none"]
    return "\n".join(lines) + "\n"


def evaluate(paths: List[Path], pipeline: PipelineFn = run_pipeline) -> List[Dict[str, Any]]:
    results = []
    for path in paths:
        try:
            results.append({"name": path.name, **pipeline(path.read_bytes())})
        except Exception as exc:  # keep going so one bad PDF does not hide the others
            results.append({"name": path.name, "error": f"{type(exc).__name__}: {exc}"})
    return results


def main(argv: List[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[1])
    ap.add_argument("pdfs", nargs="+", type=Path)
    ap.add_argument("-o", "--output", type=Path, default=ROOT / "EVALUATION.md")
    args = ap.parse_args(argv)

    from dotenv import load_dotenv

    load_dotenv(ROOT / "backend" / ".env")
    from app.services import llm_service

    provider = llm_service._select_provider()
    if provider is None:
        print("No GEMINI_API_KEY or OPENAI_API_KEY set: refusing to evaluate against the mock.",
              file=sys.stderr)
        return 2
    missing = [p for p in args.pdfs if not p.is_file()]
    if missing:
        print(f"Missing PDF(s): {', '.join(map(str, missing))}", file=sys.stderr)
        return 2

    results = evaluate(args.pdfs)
    args.output.write_text(
        build_report(results, provider, time.strftime("%Y-%m-%d")), encoding="utf-8")
    print(f"Wrote {args.output}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
