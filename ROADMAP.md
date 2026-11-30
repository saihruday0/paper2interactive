# ROADMAP.md

> We don't just visualize papers; we make understanding interactive, traceable, and measurable.

Features are listed in build order; later items may depend on earlier ones. Status is one of `todo`, `in progress`, `done`. Per `CLAUDE.md`, every feature ships with tests and all tests must pass before it is marked `done`.

---

## 1. Minimum 5-page check
**Status:** done

Reject PDFs shorter than 5 pages at upload, with a clear message, before any LLM work happens.

**Acceptance criteria**
- `POST /api/paper/upload` returns 422 for a PDF with fewer than 5 pages; the `detail` states the page count and the minimum (e.g. "This PDF has 2 pages; at least 5 are required.").
- The minimum is configurable (`MIN_PAGES`, default 5) and a PDF with exactly 5 pages is accepted.
- The frontend shows that message on the upload screen and does not navigate away.
- Existing tests and e2e flows that use `tests/fixtures/short_paper.pdf` (2 pages) are updated to expect rejection; `long_paper.pdf` (7 pages) still succeeds.
- A 5-page boundary fixture is added to `tests/fixtures/`.

## 2. Chunked processing + checkpoints (SQLite)
**Status:** done

Process a paper one section at a time and persist each result, so a failure resumes instead of restarting. This replaces the in-memory `PAPERS_DB`.

**Acceptance criteria**
- Papers, sections and per-section results are stored in SQLite (file path configurable; a temp DB is used in tests). `PAPERS_DB` is removed.
- Each section's LLM result is saved as a checkpoint as soon as it completes; the paper is `processing`, `complete` or `failed`.
- If processing fails or the server restarts midway, re-running resumes from the first section without a checkpoint and does not re-call the LLM for finished sections (asserted in a test with a fake provider that fails on section N).
- Papers survive a backend restart (`GET /api/paper/{id}` works afterwards), which also closes the existing sessionStorage/404 gap.
- The API exposes per-section status (`pending | running | done | failed`); the UI shows per-section progress while processing and a retry action for failed sections.
- The mock-LLM path still works with no key, and the upload response shape stays compatible with `PaperData` once complete.

## 3. Multiple paper upload + paper library page
**Status:** done
**Depends on:** 2

Upload several papers at once and browse everything processed so far.

**Acceptance criteria**
- The upload control accepts multiple PDFs; each is validated and processed independently, with its own progress and error state (one failure does not block the others).
- `GET /api/papers` lists stored papers (id, title, authors, page count, status, created time); a `/library` page shows them with links to the reader.
- Papers can be deleted from the library (API + UI) with confirmation.
- Library state persists across restarts (backed by SQLite from item 2).
- Backend, component and e2e tests cover multi-upload, partial failure, listing and delete.

## 4. Source traceability
**Status:** done

Every visual, chart and claim links back to the exact source sentence and page.

**Acceptance criteria**
- Generated claims, summaries and interactive elements carry source references (page number plus the verbatim sentence span) that come from the parser's text, never from the LLM's own wording; references that cannot be matched verbatim are dropped or flagged "unverified".
- Clicking a claim, chart or visual highlights the matching sentence in the reader and scrolls to its page; the page badge and evidence popover stay consistent with it.
- The data contract (`schemas.py`, `types/paper.ts`, `spec.md`) is extended with the reference type and kept in sync.
- Tests cover reference verification (exact match, whitespace/hyphenation differences, no match) and the click-to-highlight behaviour.

## 5. Pictorial + interactive models
**Status:** done

Replace the fixed stand-in quadratic in `InteractiveDemo` with the paper's own method or equation, run live on toy data with sliders, and add pictorial diagrams for key concepts.

**Acceptance criteria**
- The backend/LLM produces a validated model spec for the paper's method (equation or update rule, variables, parameter ranges, toy-data generator); invalid or unsupported specs fall back to the existing stand-in with a visible "generic model" notice.
- The frontend evaluates the spec safely (no `eval` of arbitrary code) and updates the plot live as sliders move; results are deterministic for a given seed.
- At least two model types beyond the quadratic are supported and tested (e.g. linear regression fit, logistic/classification boundary), selected from the spec.
- Key concepts get pictorial diagrams (SVG or canvas) tied to the paper's sections, each with a text alternative.
- The demo still states assumptions and limitations, and ties its elements to source references (item 4).
- Unit tests cover the evaluator and spec validation; an e2e test moves a slider and asserts the visual changes.

## 6. Understanding analytics
**Status:** done

Measure comprehension: a short quiz before and after reading, "explain it back" prompts graded against the paper, and a view of strong vs. weak concepts.

**Acceptance criteria**
- A short pre-reading quiz and a post-reading quiz (about 5 questions each) are generated from the paper's content, each question tied to a concept and a source reference.
- "Explain it back" prompts accept free text and return a grade plus feedback grounded in cited passages of the paper; with no LLM key, a deterministic mock grader is used so tests run offline.
- Results are stored per paper and per attempt in SQLite.
- A dashboard shows pre vs. post score and, per concept, understood vs. weak. Use plain text/tables by default; add a chart only where it clearly helps (e.g. pre vs. post change), and justify it in the PR.
- Tests cover quiz generation validation, grading, persistence and the dashboard's rendering from stored results.

## 7. Compare papers
**Status:** done
**Depends on:** 3

Side-by-side comparison of two or more papers.

**Acceptance criteria**
- The user selects 2 or more papers from the library and opens a comparison page.
- The comparison shows, per paper, problem, method, results and limitations in aligned columns/rows, each statement linked to its source (item 4).
- Missing fields are shown explicitly ("not stated in paper") rather than invented.
- The comparison is generated once and cached; works with the mock provider offline.
- Tests cover the API shape, the cache, and the UI for 2 and 3 papers.

## 8. Similar paper suggestions
**Status:** done

Suggest related papers using the free Semantic Scholar recommendations API.

**Acceptance criteria**
- The reader page shows a "Similar papers" list (title, authors, year, link) for papers that can be matched to Semantic Scholar.
- Matching and fetching happen server-side, with timeouts, caching in SQLite, and graceful degradation: if the API is down, rate-limited or the paper cannot be matched, the section shows a short message and the reader is unaffected.
- No API key is required; an optional key from env is supported if present.
- Tests use recorded/mocked responses only; no test calls the network.

## 9. Test report (`TESTING.md`)
**Status:** done

**Acceptance criteria**
- `TESTING.md` at the repo root summarizes what is tested per layer (backend, frontend, e2e), how to run each suite and a single test, the fixtures used, and the latest results with date and counts.
- Results are copied from an actual run made when the file is written, not estimated.
- `CLAUDE.md` and `COMMANDS.md` link to it and stay consistent with it.

## 10. Universal visual explanations
**Status:** done

The LLM returns validated **data only** (never code, SVG or HTML) describing a diagram that works for any paper. React renders it as SVG.

**Acceptance criteria**
- Supported diagram types: `pipeline` (flowchart), `architecture` (block diagram), `concept_map`, `timeline`, `before_after` (comparison). Each is a strict Pydantic schema with bounded size (e.g. at most 12 nodes, labels capped in length); the frontend mirrors it in `types/paper.ts` and validates it before rendering.
- Every node/edge/event carries an optional `SourceRef`, verified through `SourceIndex` like feature 4; unverified refs render as "Unverified source" and never as a verified chip.
- Edges must reference existing node ids; invalid, oversized or unknown-type diagrams are dropped by the sanitizer.
- If the paper does not fit any supported type, or validation fails, **no diagram is produced** and the UI shows nothing (or a short "No diagram for this paper" note), never a placeholder diagram. The mock path produces a diagram only when it can be derived from parsed headings/text; otherwise none.
- Renderers are pure React/SVG with `alt_text` and a caption, in the light theme, with no `eval`/`Function` and no `dangerouslySetInnerHTML` (a test greps for these).
- Tests: schema/sanitizer unit tests (valid, dangling edge, oversize, unknown type, unverified quote), mock-path test, Vitest render test per diagram type, a "no diagram" test, and a Playwright test that a diagram appears and a node's source chip opens the quote.

## 11. Step-by-step animations
**Status:** done
**Depends on:** 10

**Acceptance criteria**
- Pipeline and architecture diagrams animate data moving through them one step at a time, with play, pause, next, previous and restart controls, and a speed control.
- Each step has a caption tied to a source sentence (a `SourceRef`); a step without a verified source is labelled as such.
- Interactive models (`quadratic_gd`, `linear_regression`, `logistic_classification`) can animate their training process (parameter/loss moving per iteration) with the same controls; the final state matches the non-animated result for the same seed and parameters.
- Animation state is a pure function of the step index (no hidden timers driving data), so stepping is deterministic and testable. `prefers-reduced-motion` disables auto-play and the user can still step manually.
- Tests: Vitest for the step reducer and controls (fake timers), model-training frame equals final result, reduced-motion behaviour, and a Playwright test that stepping advances the caption and highlighted node.

## 12. The paper's own figures, tables and equations
**Status:** done

**Acceptance criteria**
- `pdf_parser` extracts figures (embedded images and vector-drawing regions) and tables with PyMuPDF, with page number, bounding box and caption (found from "Figure N"/"Table N" text); images are stored per paper (size-capped) and served by an endpoint, and are deleted with the paper.
- The reader shows each figure/table in the section where it appears, with its caption and page citation. Pages with nothing extractable show nothing; extraction failure never fails the upload.
- Equations render with KaTeX (no raw HTML injection beyond KaTeX output; invalid LaTeX falls back to plain text, not a crash).
- Equation explorer: hovering or focusing a symbol shows its meaning and where it is defined (`SourceRef`, verified via `SourceIndex`); symbols without a verified definition are shown as "not defined in paper", not guessed. Keyboard accessible.
- Tests: fixture PDF with a known figure, table and caption (extend `make_fixtures.py`), extraction tests, cascade-delete test, KaTeX render and invalid-LaTeX Vitest tests, equation explorer hover/focus tests, and a Playwright test that a figure and its caption appear.

## 13. Ask the paper
**Status:** done

**Acceptance criteria**
- A chat panel on the reader page: `POST /api/paper/{id}/ask` takes a question and returns an answer plus citations (`SourceRef` with page and quote).
- Retrieval uses the parsed text; the LLM may only answer from the retrieved passages, and every citation is verified through `SourceIndex`. Unverified citations are dropped; an answer with no verified citation is replaced by the response "Not in the paper." (no guessing, no outside knowledge).
- Mock path (no key) does deterministic keyword retrieval and returns the best matching sentences as the answer with citations, or "Not in the paper."
- Clicking a citation scrolls to and highlights the source, as in feature 4. Question length and history are bounded; errors show inline.
- Tests: endpoint tests for answered, unverifiable-citation and not-in-paper cases (patch a `_run_ask_sync` seam), input-bound tests, Vitest for the chat panel (loading, answer with citations, refusal, error), and a Playwright flow asking a question about the fixture paper.

## 14. Prerequisites and level switch
**Status:** done

**Acceptance criteria**
- A prerequisites concept map (reusing the feature 10 `concept_map` schema) of what to know before reading, with a short explainer per concept. Concepts and explainers that come from the paper carry a verified `SourceRef`; background knowledge from the LLM is labelled "General background" and has no source chip.
- A beginner / student / expert toggle changes summary depth: summaries are generated per level (lazily, cached in SQLite per paper and level), and the selected level persists in the browser. `student` equals the existing summaries, so existing papers keep working with no regeneration.
- Grounding rules are unchanged at every level: `grounded_text` and page numbers come from the parser, and source refs are verified.
- Mock path produces deterministic levels (e.g. beginner = shortest sentence-level summary, expert = fuller extract) without a key.
- Tests: level cache and fallback tests, endpoint test per level, prerequisite schema/sanitizer tests, Vitest for the toggle and persistence, and a Playwright test that switching level changes the displayed summary.

## 15. Quality pass
**Status:** in progress (CI passed on `main`, run #1, 2026-11-30; only the real-key `EVALUATION.md` run is left)

**Acceptance criteria**
- The 2 current `npm run lint` errors are fixed and lint reports zero errors.
- GitHub Actions workflow (`.github/workflows/ci.yml`) runs backend pytest, frontend lint, Vitest, build and Playwright e2e on push and pull request, with no API keys and no network-dependent tests, and installs Tesseract only if needed. The run passes on `main`.
- The demo paper includes a quiz (questions, pre/post split, explain prompts) so `/paper/demo-gradient-descent/understanding` works with no backend; the `CLAUDE.md` note "The demo paper has no quiz" is removed.
- `scripts/evaluate_papers.py` runs the full pipeline on 3 real papers from different fields using a real API key from env (refuses to run without one), and writes an evaluation report (e.g. `EVALUATION.md`) listing per paper: which sections got a verified source, which diagram type (if any) was produced or why none, what fell back to mock, any failures, and timings. The script and report are not run in CI; the PDFs are supplied locally and not committed unless licensed.
- Tests: Vitest/pytest for the demo quiz, a unit test for the report generation using a mocked pipeline (no network), and CI itself passing.
- `TESTING.md`, `CLAUDE.md` and `implemented.md` are updated to match.

## 16. Bulk select and delete in the library
**Status:** done

**Acceptance criteria**
- Any paper (ready, processing or failed) can be selected, with a Select all checkbox; Compare still needs 2-4 ready papers.
- "Delete selected (N)" opens one confirmation with the count; Cancel does nothing.
- `POST /api/papers/delete` takes up to 100 ids, deletes them with cascade, reports `deleted` and `not_found`, ignores duplicates and rejects empty or oversized lists with 422.
- Tests: pytest (cascade, unknown ids, duplicates, bounds), Vitest (select all, confirm, cancel, failure keeps selection), Playwright (select two, delete, gone after reload).

## 17. Local model mode (last)
**Status:** todo
**Target hardware:** laptop with RTX 4060 8 GB VRAM, 16 GB RAM.

Add Ollama `qwen3:8b` as a switchable provider, driven by small single-task agents instead of one large prompt.

**Acceptance criteria**
- `LLM_PROVIDER=ollama` (plus `OLLAMA_MODEL`, default `qwen3:8b`, and `OLLAMA_HOST`) selects a local provider; Gemini/OpenAI/mock behaviour is unchanged and still the fallback when Ollama is unreachable.
- Work is split into small single-task agents with narrow prompts and JSON schemas: **Section** (summarize/structure one section), **Visual Planner** (model spec and diagrams), **Verifier** (checks outputs against source text and references), **Quiz** (questions and grading).
- Each call fits the 8 GB budget: bounded context per call, sections processed sequentially via the item 2 checkpoints, no parallel model calls.
- Verifier rejects outputs whose references or numbers are not in the source, and failed outputs are retried or fall back as configured.
- Tests mock the Ollama HTTP API (no model needed in CI); a documented manual smoke test describes running against a real local model.