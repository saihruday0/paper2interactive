# TESTING.md

How Paper2Interactive is tested, how to run it, and the latest results. Commands are for Windows/PowerShell, as in [`COMMANDS.md`](COMMANDS.md). The testing rules live in [`CLAUDE.md`](CLAUDE.md#testing).

## Latest results

Run on **2026-11-30** against commit `8fcc6ce` plus the uncommitted feature 13-15 changes. Numbers are copied from the tools' own output.

| Layer | Tool | Command (from) | Tests | Result | Time |
| --- | --- | --- | --- | --- | --- |
| Backend | pytest | `.\venv\Scripts\python -m pytest` (`backend/`) | 238 | all passed | 153.4 s |
| Frontend | Vitest | `npm test` (`frontend/`) | 238 in 23 files | all passed | 9 s |
| End-to-end | Playwright (Chromium) | `npm run test:e2e` (`frontend/`) | 24 | all passed | 1.7 min |
| Lint | ESLint | `npm run lint` (`frontend/`) | n/a | 0 errors | n/a |

The e2e run used Playwright's own servers: a production build of the frontend, and a backend with the LLM keys blanked (mock path), a throwaway SQLite file and `S2_ENABLED=0`. Nothing was reused from a dev server.

## Rules

- Every feature or bug fix ships with tests (pytest; Vitest; plus Playwright when a user flow changes).
- pytest, `npm test` and, when frontend or API behaviour changed, `npm run test:e2e` must all pass before committing.
- Tests never need an API key or network access:
  - An autouse fixture in `backend/tests/conftest.py` removes `GEMINI_API_KEY`, `OPENAI_API_KEY` and `LLM_PROVIDER`, so the mock path is always used, and points `DATABASE_PATH` at a per-test temp file.
  - The same file replaces `urllib.request.urlopen` with a guard that raises `NetworkBlocked`, so any accidental real HTTP call fails the test loudly. Tests that need HTTP patch it themselves.
  - Provider-dependent code is tested by patching a seam (`llm_service._run_llm_sync`, `_run_section_sync`, `quiz_service._run_quiz_sync` / `_run_grade_sync`, `compare_service._run_facets_sync`, `similar_service._get_json`).
  - Playwright stubs the `/api/paper/*/similar` request in the browser, so e2e never reaches Semantic Scholar.

## Running tests

First time only:

```powershell
# backend/
pip install -r requirements-dev.txt
# frontend/
npm install
npx playwright install chromium
```

| Goal | Command |
| --- | --- |
| Whole backend suite | `.\venv\Scripts\python -m pytest` (from `backend/`) |
| One backend file / test | `.\venv\Scripts\python -m pytest tests/test_api.py` / `... tests/test_api.py::test_health` |
| Backend tests matching a name | `.\venv\Scripts\python -m pytest -k "quiz"` |
| Whole frontend suite | `npm test` (from `frontend/`) |
| One frontend file / test name | `npx vitest run src/lib/api.test.ts` / `npx vitest run src/lib/api.test.ts -t "demo"` |
| Whole e2e suite | `npm run test:e2e` (from `frontend/`) |
| One e2e test | `npx playwright test -g "compare"` |
| Lint | `npm run lint` (from `frontend/`) |
| Regenerate sample PDFs | `backend\venv\Scripts\python tests\make_fixtures.py` (from the repo root) |

## What each layer covers

### Backend (pytest, 238 tests in 17 files, `backend/tests/`)

| File | Tests | Covers |
| --- | --- | --- |
| `test_api.py` | 18 | Health, upload round trip, minimum-page rejection (2- and 4-page PDFs rejected, exactly 5 accepted, `MIN_PAGES` configurable), upload validation (non-PDF, fake PDF, empty, corrupt, oversize, text-free), unknown paper 404, CORS |
| `test_pdf_parser.py` | 12 | Section and page extraction, references not emitted as a section, title and authors, page ranges, page-chunk fallback, blank and invalid input, `count_pages` |
| `test_llm_service.py` | 7 | Mock path with no key, grounded text and pages always from the parser, equation and default parameters, provider failure falls back to the mock, LLM draft sanitising, provider selection, parameter validation |
| `test_processing.py` | 12 | SQLite storage, per-section checkpoints, resume without re-calling finished sections, restart recovery, retry only for failed sections, persistence across restart, status and 409-until-complete |
| `test_library.py` | 11 | Listing newest first, progress for processing papers, delete (cascade, unknown 404, double delete, delete mid-processing), one bad upload does not block others |
| `test_source_verifier.py` | 14 | Verbatim matching (case, whitespace, hyphenation, ligatures, curly quotes), unverified flagging, page always from the parser, section hints, verified refs on mock output, refs through the API |
| `test_model_spec.py` | 27 | Model-spec validation and fallbacks, parameter roles, model-type selection, diagrams, LLM spec sanitising |
| `test_analytics.py` | 18 | Quiz bank generation and grounding, disjoint pre/post halves, LLM question sanitising and fallback, mock and LLM grading, analytics rollup, the quiz/explain/analytics endpoints, persistence and cascade delete |
| `test_compare.py` | 10 | Facet grounding, missing facets are `null`, LLM quotes verified or dropped, caching (no rebuild on the second request), 2- and 3-paper responses in order, 422/404/409, cascade |
| `test_visuals.py` | 22 | Visual-explanation sanitiser (dangling/duplicate edges, oversize, unknown kind, timeline and before/after rules, unverified quotes), the labelled outline-only mock path (never from page chunks, needs 3 headings), LLM seam and failure give no diagram, old stored papers still load, API result |
| `test_figures.py` | 14 | Figure/table/uncaptioned-image extraction with captions, pages and sections, no figures for plain papers, a caption with nothing beside it or body text mentioning a figure is not a figure, garbage input and render errors give none, count cap, image endpoint (PNG, 404s), cascade delete, extraction failure never fails the upload |
| `test_equations.py` | 25 | LaTeX sanitising (links, macros, includes, unbalanced, oversize), symbol detection, meanings only from verified paper sentences, undefined symbols have no meaning or source, no symbols for an equation that is not from the paper, LLM symbol sanitising, LaTeX and symbols flow into the paper, old data still loads |
| `test_ask.py` | 7 | Ask the paper: verified citations, deterministic mock answer, not-in-paper refusal, unverifiable LLM citation refused, LLM failure falls back, question/history bounds, 404 |
| `test_levels.py` | 11 | Reading levels (student = stored summaries, beginner shorter than expert, cached, unknown level 422, LLM gaps filled, failure falls back) and prerequisites (only paper-defined terms offline, general background has no source, dangling edges dropped, cached, none cached as none) |
| `test_evaluate_script.py` | 4 | `scripts/evaluate_papers.py`: report content, one crashing paper does not stop the rest, refuses to run without a key, offline pipeline run |
| `test_similar.py` | 23 | Response parsing (drops unusable and unsafe-link items), title matching, `unmatched` vs `unavailable`, HTTP layer (timeouts, 429, 500, bad JSON, 404), API-key header, cache lifetimes, switched-off mode, network guard |

### Frontend (Vitest + React Testing Library, 238 tests in 23 files, beside the sources)

| File | Tests | Covers |
| --- | --- | --- |
| `src/lib/api.test.ts` | 20 | API client: URLs, methods, error normalisation (FastAPI `detail`), demo-paper short-circuit, quiz/explain/analytics/compare/similar calls |
| `src/lib/highlight.test.ts` | 4 | Splitting text around a quote for highlighting |
| `src/lib/models/models.test.ts` | 13 | Linear-regression and logistic evaluators: determinism for a seed, convergence and divergence, no NaN on extreme inputs, and a grep that fails if `eval` or `Function` appears in the model or spec code |
| `src/lib/models/spec.test.ts` | 18 | Model-spec validation and parameter-role resolution |
| `src/app/paper/[id]/page.test.tsx` | 3 | Reader page: polling while processing, then the reader; retry flow |
| `src/components/FileUpload.test.tsx` | 13 | Rejects non-PDF, empty and over-25 MB files client-side, single upload and redirect, batch uploads (independent errors, at most 3 at once) |
| `src/components/PaperLibrary.test.tsx` | 10 | Rows, progress, delete with confirmation, compare selection (needs 2, ready papers only, cap of 4) |
| `src/lib/visuals/visuals.test.ts` | 15 | Visual validation (kinds, size, dangling edges, section clamp), deterministic non-overlapping layout per kind, edge endpoints, label wrapping |
| `src/components/VisualExplanation.test.tsx` | 11 | SVG per diagram kind with alt text and caption, the outline label, verified and unverified node chips, the demo diagram and chip-to-quote in the reader, nothing rendered when there are no (or invalid) visuals, a grep for `eval`/`Function`/`dangerouslySetInnerHTML` |
| `src/lib/animation/animation.test.ts` | 17 | Stepper reducer (clamping, auto-stop, play-from-end, speed, determinism), fake-timer auto-play/pause/speed, reduced motion never auto-plays, frame sampling keeps both ends, flow-step ordering (edge order, cycles, per-step source, non-animated kinds and the outline) |
| `src/components/VisualAnimation.test.tsx` | 7 | Diagram stepping: static until used, node/edge states, flow dot, sourced caption, unverified/no-source labels, auto-play, reduced motion, keyboard use, no controls for non-flow kinds or the outline |
| `src/components/TrainingAnimation.test.tsx` | 11 | Model trajectories (length, last frame equals the final fit, finite when diverging) and the training player on all three models: final view until used, stepping, play to the final iteration, restart, slider reset, reduced motion |
| `src/components/Equation.test.tsx` | 21 | KaTeX rendering and fallbacks (invalid LaTeX, prose, blocked links), the equation explorer (hover, focus, keyboard, chips, undefined and unverified symbols, most recent interaction wins), the demo equation, figure cards (image URL, caption, page, alt text, placement in the section, none when absent) |
| `src/components/PaperViewer.test.tsx` | 11 | Sections, source chips, click-to-highlight, unverified sources |
| `src/components/ProcessingProgress.test.tsx` | 3 | Per-section status and retry |
| `src/components/InteractiveDemo.test.tsx` | 24 | The quadratic stand-in (regimes, reset, noise) and the data-model demo (live updates, deterministic samples), fallback to the generic model, assumptions and limitations, equation source |
| `src/components/ConceptDiagram.test.tsx` | 5 | Diagrams appear in their section; none for an invalid spec or a missing section |
| `src/components/Understanding.test.tsx` | 7 | Quiz panel, skippable pre-quiz, explain-it-back, dashboard rendering from stored results |
| `src/components/ComparisonTable.test.tsx` | 4 | Aligned rows for 2 and 3 papers, "Not stated in paper", source chips |
| `src/components/AskPanel.test.tsx` | 3 | Loading then answer with citation chip, refusal and history of answered turns only, inline error |
| `src/components/Levels.test.tsx` | 5 | Level toggle, persistence and junk values, summaries swapped without touching text or pages, prerequisite chips and "General background" label, nothing shown when none or on error |
| `src/lib/demoQuiz.test.ts` | 4 | Demo quiz: disjoint pre/post halves, verbatim quotes, no answers served, scoring, deterministic grading, dashboard rollup |
| `src/components/SimilarPapers.test.tsx` | 6 | Suggestions, loading, unmatched, unavailable, request failure, empty |

### End-to-end (Playwright, 24 scenarios in `frontend/e2e/reader.spec.ts`)

1. Upload a paper, reader loads with sections and simulation, and survives a reload.
2. Clicking a source chip highlights the cited sentence on its page.
3. An uploaded paper gets its own model; moving a slider changes the fit and a diagram is shown.
4. The demo paper loads without a backend and its simulation reacts to sliders.
5. A PDF under 5 pages is rejected with a clear message and the page stays put.
6. A non-PDF is rejected on the home page.
7. Multi-upload: one bad PDF does not block the other; library lists and deletes.
8. Pre quiz, post quiz and explain-it-back feed the understanding dashboard.
9. Compare: select papers in the library and see aligned facets with sources (2 and 3 papers).
10. Similar papers: suggestions render, and an outage leaves the reader untouched.
11. An uploaded paper shows the labelled section outline and a node chip opens its source.
12. A paper with no diagram shows none, not a placeholder.
13. The demo paper shows its sourced pipeline diagram.
14. Stepping the demo diagram advances the caption and the highlighted node.
15. Training animation: play reaches the final result, restart, and a slider returns to the final view.
16. Reduced motion: auto-play is off but stepping works.
17. Figures and tables from the PDF appear in their section with captions, and the image loads.
18. A paper without figures shows none.
19. Equation explorer: defined symbols cite the paper, undefined ones say so.
20. Hovering a symbol in the typeset demo equation shows its definition.
21. Ask the paper: an answer with a citation that highlights the source, and a refusal for an off-topic question.
22. Level switch changes the section summaries and persists across a reload; prerequisites are shown.
23. Demo paper: quiz and understanding dashboard work with no upload.
24. Library: select two papers and delete them in one go; they stay gone after a reload.

## Fixtures

PDFs in `tests/fixtures/`, shared by backend tests and Playwright. They are generated by `tests/make_fixtures.py`; edit the script and regenerate rather than editing the PDFs.

| File | Pages | Purpose |
| --- | --- | --- |
| `long_paper.pdf` | 7 | Real headings, an equation, a conclusion and references; the main happy-path fixture |
| `figures_paper.pdf` | 5 | Like the five-page paper plus a sentence defining two symbols (page 3), a vector figure with a caption and a ruled table with a caption (page 4), and an uncaptioned embedded image (page 5) |
| `five_page_paper.pdf` | 5 | Boundary: exactly the minimum, accepted |
| `four_page_paper.pdf` | 4 | Rejected by the minimum-page check |
| `short_paper.pdf` | 2 | Rejected by the minimum-page check |
| `not_a_pdf.pdf` | n/a | Non-PDF content, rejected at upload |

## Notes for running e2e

- Use `http://localhost:3000`, not `127.0.0.1`: backend CORS only allows that origin.
- Playwright **reuses** anything already listening on :8000 or :3000. A dev server started before your latest changes can give misleading results (a missing route returns 404; a dev frontend hides production-build errors). Stop your dev servers first for a clean run.
- The first run is slower because it builds the frontend (`next build`, retried once automatically).

## Known gaps

- **CI passes on `main`.** `.github/workflows/ci.yml` (pytest, lint, Vitest, build, Playwright) succeeded on its first run, #1 on `c94772a`, 2026-11-30. It runs on push and pull request.
- **Real LLM providers are not tested**, by design (no key or network in tests). Provider code paths are covered by patching the provider call, not by calling Gemini or OpenAI.
- **Semantic Scholar is only tested against mocked responses**; the real API's response shape is assumed from its documentation.
- **Frontend e2e runs Chromium only.**
- A production-build failure in the understanding page (a missing `<Suspense>` around `useParams()`) was found while producing this report. Earlier e2e runs had reused a dev server and missed it. It is fixed in the working tree alongside this file.
