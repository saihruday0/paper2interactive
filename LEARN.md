# Learn Paper2Interactive: from beginner to pro

This is a teaching guide. It explains what the project is, which tools it uses, why each was chosen, and how the pieces work together. Read it top to bottom. Each level assumes the one before it.

> Pitch: **"We don't just visualize papers; we make understanding interactive, traceable, and measurable."**

Reference files in the repo: `CLAUDE.md` (dense architecture notes), `ROADMAP.md` (features and status), `TESTING.md` (test coverage), `spec.md` (data contract).

---

## Contents

1. Level 0: The idea in plain words
2. Level 1: Tech stack and why each piece
3. Level 2: Project map (where things live)
4. Level 3: Following one upload end to end
5. Level 4: The key design rule: no hallucinated citations
6. Level 5: Backend deep dive
7. Level 6: Frontend deep dive
8. Level 7: Testing strategy
9. Level 8: Patterns that make it "pro"
10. Level 9: Run it yourself, and exercises
11. Glossary

---

## Level 0: The idea in plain words

Research papers are dense PDFs. Reading one is slow, and you can't play with the ideas. Paper2Interactive does this:

1. You **upload a PDF**.
2. The backend **extracts the text**, page by page, and splits it into sections (Abstract, Introduction, Methods...).
3. An **LLM** (Gemini or OpenAI) writes a short summary for each section and works out what could be made interactive.
4. The frontend shows a **section-by-section reader**. Every claim has a **citation chip** showing the page and the exact quote from the PDF.
5. An **interactive widget** lets you drag sliders (learning rate, noise...) and watch a model train.

On top of that there are extras: a quiz that measures whether you learned something, "ask the paper" Q&A, side-by-side comparison of papers, similar-paper suggestions, reading levels, diagrams, figures and equations.

The three promises in the pitch map to features:

| Promise | What delivers it |
|---|---|
| Interactive | Sliders and model simulations, animated diagrams, training player |
| Traceable | `SourceRef` citations checked against the PDF text |
| Measurable | Pre/post quiz, "explain it back" grading, understanding dashboard |

---

## Level 1: Tech stack and why each piece

### Backend (Python)

| Tool | Role | Why it was chosen |
|---|---|---|
| **FastAPI** | Web framework / HTTP API | Fast to write, automatic validation, free interactive docs at `/docs` |
| **Uvicorn** | Server that runs FastAPI | The standard ASGI server |
| **Pydantic v2** | Data models and validation (`schemas.py`) | Every API response is a typed, validated object. Bad data fails loudly |
| **PyMuPDF** (`pymupdf`) | Read PDFs: text, fonts, images, drawings | Fast, gives font sizes (used to guess titles) and page layout |
| **Tesseract OCR** (optional) | Read scanned/garbled pages | Fallback only. Turned off with `PDF_OCR=0` |
| **SQLite** (`sqlite3`, stdlib) | Storage | Zero setup, one file, plenty for a single-user app |
| **google-generativeai / openai** | LLM providers | Either works; Gemini wins if both keys are set |
| **python-dotenv** | Load `.env` | Keeps API keys out of the code |
| **python-multipart** | File upload parsing | FastAPI needs it for `multipart/form-data` |
| **pytest** | Tests | Standard |

### Frontend (TypeScript)

| Tool | Role | Why |
|---|---|---|
| **Next.js 16** (App Router) | React framework with routing | File-based routes under `src/app` |
| **React 19** | UI components | Component model, hooks |
| **TypeScript** | Types | `types/paper.ts` mirrors the backend schemas |
| **Tailwind CSS 4** | Styling | Utility classes, configured in `globals.css` via `@theme` |
| **Recharts** | Charts | The loss curve and data plots |
| **KaTeX** | Render math equations | Fast, safe (`trust:false`) |
| **lucide-react** | Icons | |
| **clsx + tailwind-merge** | Build class-name strings | |
| **Vitest + React Testing Library** (jsdom) | Unit and component tests | |
| **Playwright** | End-to-end browser tests | Drives a real browser against real servers |
| **ESLint** | Linting | |

### Tooling

* **GitHub Actions** (`.github/workflows/ci.yml`) runs pytest, lint, Vitest and Playwright with no API keys.
* **Git** with small, feature-per-commit history.

Note on the theme: the UI is **light-theme only, on purpose**. Do not add dark variants.

---

## Level 2: Project map

```
paper2interactive/
├─ backend/
│  ├─ app/
│  │  ├─ main.py              # creates the FastAPI app, CORS, mounts routers
│  │  ├─ db.py                # SQLite layer (tables, helper functions)
│  │  ├─ schemas.py           # ALL Pydantic data shapes (the contract)
│  │  ├─ routers/             # HTTP endpoints (thin: validate, call a service, return)
│  │  │   paper, analytics, ask, compare, levels, similar
│  │  └─ services/            # the real logic
│  │      pdf_parser, llm_service, processor, source_verifier,
│  │      quiz_service, compare_service, similar_service,
│  │      visual_service, figure_service, equation_service,
│  │      ask_service, level_service, prereq_service
│  └─ tests/                  # pytest suites, one per area
├─ frontend/
│  ├─ src/app/                # pages: /, /library, /paper/[id], /compare, ...
│  ├─ src/components/         # React components (+ *.test.tsx beside them)
│  ├─ src/lib/                # pure logic: api.ts, models/, animation/, visuals/
│  ├─ src/types/paper.ts      # TypeScript mirror of schemas.py
│  └─ e2e/                    # Playwright specs
├─ tests/fixtures/            # sample PDFs (generated by tests/make_fixtures.py)
├─ scripts/evaluate_papers.py # real-pipeline evaluation (needs an API key)
├─ ROADMAP.md  TESTING.md  spec.md  CLAUDE.md
```

**Rule of thumb:** routers are thin, services hold logic, `schemas.py` is the single source of truth for data shape, and `lib/` on the frontend holds pure functions that are easy to test.

---

## Level 3: One upload, end to end

This is the most important section. If you understand this flow, you understand the app.

```
Browser                         FastAPI                              SQLite
  │  POST /api/paper/upload (PDF)  │                                    │
  │ ─────────────────────────────▶ │ 1. check size (<=25MB), "%PDF-"    │
  │                                │ 2. count pages (>=5 else 422)      │
  │                                │ 3. pdf_parser.extract_paper_       │
  │                                │    structure → pages + sections    │
  │                                │ 4. figure_service.extract_figures  │
  │                                │ 5. save papers + sections(pending) │
  │ ◀───────────────────────────── │ 6. return 202 PaperProgress        │ ◀─ rows
  │                                │ 7. background: processor           │
  │  GET /{id}/status  (every 1s)  │    for each section:               │
  │ ─────────────────────────────▶ │      llm_service.summarize_section │
  │ ◀── sections: done/running...  │      save checkpoint ───────────── ▶ sections.done
  │                                │ 8. finalize_paper → PaperData      │
  │  GET /{id}  (when complete)    │    save result_json                │
  │ ◀── full PaperData             │                                    │
  ▼  render PaperViewer + demo
```

Step by step:

1. **Upload.** `FileUpload.tsx` sends the file. The backend rejects non-PDFs (it sniffs for `%PDF-`), files over `MAX_UPLOAD_MB`, and papers under `MIN_PAGES` (5).
2. **Parse.** `pdf_parser.extract_paper_structure(bytes)` returns a dict: per-page text, a title guess, and sections with `page_number` and `page_end`. Headings are matched with regexes and mapped to canonical names. If fewer than 2 headings are found it falls back to one chunk per page ("Page N").
3. **Store with status.** The paper and one row per section (status `pending`) go into SQLite. The API immediately returns **202 Accepted**. It does not make you wait for the LLM.
4. **Process in the background.** `processor.py` walks sections one at a time: `pending → running → done` (or `failed`). Each finished summary is **saved immediately** (a checkpoint).
5. **Poll.** The page `/paper/[id]` calls `getPaperStatus` every second and shows `ProcessingProgress`.
6. **Finalize.** After the last section, `finalize_paper` builds the title, abstract, methodology and interactive config, then `save_result`.
7. **Show.** Once complete, `GET /api/paper/{id}` returns the full `PaperData` (409 until then), and the frontend renders it.

### Why checkpoints?

LLM calls fail and are slow. Because each section is saved when done, a crash, a timeout or a restart never wastes finished work. `resume_incomplete()` runs at app startup and picks up unfinished papers. A failed section shows a **Retry** button (`POST /{id}/sections/{n}/retry`).

---

## Level 4: The key design rule: no hallucinated citations

LLMs invent things. A "traceable" product cannot allow invented citations. The project's central rule:

> **`grounded_text` and `page_number` always come from the PDF parser, never from the LLM.**

How this is enforced:

1. The LLM may only return **candidate quotes** (fields like `problem_quote`). A candidate is just a *search string*.
2. `source_verifier.SourceIndex.locate(candidate)` searches the parser's page text. Matching ignores case, whitespace, ligatures, curly quotes and end-of-line hyphenation.
3. If found: the result is a `SourceRef` with **the parser's own wording and the real page**, `verified=True`.
4. If not found: `verified=False`. The UI shows a non-clickable "Unverified source" label instead of a fake link.
5. Made-up defaults (an assumption or parameter the paper never stated) get **no source at all**.

The same trick is reused everywhere:

* **Ask the paper:** no verified citation → the answer is literally `"Not in the paper."`
* **Compare:** a facet that cannot be verified is `null` ("Not stated in paper"), never invented.
* **Equation symbols:** a meaning is shown only if a verbatim sentence in the paper defines it.
* **Quiz questions:** kept only if their quote verifies.
* **Visual nodes:** quotes resolved by `SourceIndex`.

Learn this pattern: **let the model propose, let deterministic code verify.**

---

## Level 5: Backend deep dive

### 5.1 Schemas (`schemas.py`)

The contract. `PaperData` contains `Section`s, a `Methodology`, an `InteractiveConfig` (with `SimulationParameter`s and an optional `ModelSpec`), plus `visuals` and `figures`. Notable validation:

* `SimulationParameter` checks `min < max`, `default` in range, `step > 0` (a `model_validator`).
* `SourceRef.page_number >= 1`.
* Visual graphs are capped: 12 nodes, 20 edges, 3 visuals, one per kind.

Because Pydantic validates on construction, bad LLM output cannot leak into the API.

### 5.2 Routers

* `routers/paper.py`: upload, status, get, retry, delete, figures (`/api/paper/...`), plus a `library_router` at `/api/papers` (list and bulk delete).
* `analytics.py`: quiz and analytics. `ask.py`: Q&A. `compare.py`: `GET /api/compare?ids=`. `levels.py`: reading levels and prerequisites. `similar.py`: similar papers.
* `main.py` mounts them with `mount_routers()` and sets CORS to allow only `http://localhost:3000`.

### 5.3 Storage (`db.py`)

SQLite with tables: `papers`, `sections`, `figures` (PNG blobs), `paper_facets`, `section_levels`, `prerequisites`, `quizzes`, `quiz_attempts`, `explanations`, `similar_papers`. Child tables use `ON DELETE CASCADE`, so deleting a paper cleans everything. The path comes from `DATABASE_PATH` and is read on every call, which lets tests point at a temp file.

### 5.4 The LLM layer (`llm_service.py`, the biggest file)

* One **JSON schema** (`_LLM_SCHEMA`) is shared by both providers. `_strictify` adds `additionalProperties:false` for OpenAI strict mode.
* The model returns a lenient **`_Draft`**. `_assemble()` converts it into the strict `PaperData`, filling any empty field from `_mock_draft()`.
* `_sanitize_parameters` enforces valid ranges and at most 4 sliders.
* **It never raises for provider reasons.** No key, SDK error, timeout, bad JSON: all fall back to the mock. (With a key set, per-section errors are surfaced as `failed` so you can retry.)
* Environment: `GEMINI_API_KEY`, `OPENAI_API_KEY`, `LLM_PROVIDER`, `GEMINI_MODEL`, `OPENAI_MODEL`, `LLM_TIMEOUT_SECONDS`.

### 5.5 The mock path (important for beginners)

With no API key you still get a working app. The mock is **extractive**: it picks real sentences from the PDF. This makes the app demoable, and makes **every test deterministic and free**.

### 5.6 Feature services (quick tour)

| Service | What it does |
|---|---|
| `quiz_service` | Lazily builds <=10 questions, split into disjoint pre/post halves; LLM or cloze mock; grades "explain it back" (keyword-coverage mock) |
| `compare_service` | Facets (problem, method, results, limitations) per paper, cached; `null` when not stated |
| `similar_service` | Semantic Scholar via stdlib `urllib`; title must reach 0.8 word overlap else `unmatched`; failures are `unavailable`, never 5xx; cached |
| `visual_service` | Sanitises LLM diagrams (drops dangling edges, bad kinds); offline it builds only a real "Paper outline" from headings |
| `figure_service` | Crops figures/tables next to "Figure N." captions into PNGs |
| `equation_service` | Sanitises LaTeX (no links/macros); symbols only when the paper defines them |
| `ask_service` | Keyword retrieval (top 6 sentences) → LLM answers only from them → citations verified |
| `level_service` | Beginner / student / expert rewrites, cached per level |
| `prereq_service` | A concept map of prerequisites; nodes are `paper` (verified) or `general` (background, never cited) |

### 5.7 Test seams

Each LLM-calling service exposes one small function (`_run_llm_sync`, `_run_quiz_sync`, `_run_ask_sync`, `_run_visual_sync`, ...). Tests monkeypatch that one function to inject fake model output. This is the key to testing AI code without calling the AI.

---

## Level 6: Frontend deep dive

### 6.1 Routing (Next.js App Router)

| Route | File | Purpose |
|---|---|---|
| `/` | `app/page.tsx` | Upload (1 file → redirect; several → batch of up to 3 in parallel) |
| `/library` | `app/library/page.tsx` | List, select, compare, bulk delete |
| `/paper/[id]` | `app/paper/[id]/page.tsx` | Poll status, then reader + demo |
| `/paper/[id]/understanding` | | Analytics dashboard |
| `/compare?ids=` | | Comparison table |

Warning from `frontend/AGENTS.md`: this Next.js version has breaking changes. Read the docs in `frontend/node_modules/next/dist/docs/` before writing Next-specific code. `next.config.ts` enables `cacheComponents` and `partialPrefetching`.

### 6.2 The API client (`lib/api.ts`)

All backend calls live here: `uploadPaper`, `getPaperStatus`, `retrySection`, `getPaper`, and more. Errors are normalized into an `ApiError` using FastAPI's `detail`. The base URL is `NEXT_PUBLIC_API_URL`. The **demo paper** (`/paper/demo-gradient-descent`) is served from `lib/demoPaper.ts` with no backend at all.

### 6.3 The reader

`PaperViewer` renders sections. Next to each claim with a `SourceRef` it renders a `SourceChip`:

* Verified chip: click → scroll to `#section-{n}` and open `SourceTextPanel` with the quote highlighted (`lib/highlight.ts#splitByQuote`).
* Unverified: plain label, not clickable.

### 6.4 Interactive models (`lib/models/`)

`InteractiveDemo` validates the model spec (`validateModelSpec`) and dispatches:

* `quadratic_gd`: a 1-D quadratic J(θ)=½·L·(θ−θ*)², with seeded noisy gradient descent (the fallback, "Generic model").
* `linear_regression` and `logistic_classification`: fit seeded toy data by gradient descent.

Sliders connect to model inputs by `SimulationParameter.role` (`learning_rate`, `iterations`, `noise`, ...). The spec is **data only**. There is no `eval` or `Function` anywhere, and a test greps for it. This matters: an LLM must never be able to inject code.

Seeded random numbers (`rng.ts`) make runs reproducible, so tests are stable and the same slider values always give the same picture.

### 6.5 Animations

* `lib/animation/stepper.ts` is a **pure reducer**: state is `{step, playing, speed}`. Everything on screen is a function of `step`. A timer only dispatches `tick`.
* `useStepper` never auto-plays if the user prefers reduced motion.
* `TrainingPlayer` samples at most 100 frames; the last frame equals the non-animated result.

Lesson: separate **state logic (pure, testable)** from **effects (timers)**.

### 6.6 Visuals, equations, figures

* `lib/visuals/validate.ts` and `layout.ts` are pure. `VisualExplanation` draws SVG with a source-chip list.
* `Equation` uses KaTeX (`renderToString`, `trust:false`). Invalid LaTeX falls back to the paper's plain text. Hover or click a symbol to see its meaning and source.
* `FigureCard` shows PNG crops served by `GET /api/paper/{id}/figures/{n}`.

### 6.7 Measuring understanding

`QuizPanel`, `ExplainItBack`, `UnderstandingSteps` (pre-quiz banner above the reader, post-quiz below) and the dashboard. The analytics compare the latest pre vs post attempt. For the demo paper it all runs in the browser (`lib/demoQuiz.ts`, sessionStorage).

---

## Level 7: Testing strategy

Rules from `CLAUDE.md`:

* Every feature or bug fix ships with tests.
* All tests pass before committing.
* **Tests never need an API key or network.**

| Layer | Tool | How |
|---|---|---|
| Backend | pytest + FastAPI `TestClient` | An autouse fixture strips LLM keys so the mock path runs; temp SQLite file per test |
| Network guard | `conftest.py` | Any real `urlopen` raises `NetworkBlocked` |
| Frontend units | Vitest + RTL (jsdom) | Test files sit beside sources (`*.test.tsx`) |
| End to end | Playwright | Starts backend (keys blanked) and a production build of the frontend; must use `http://localhost:3000` because of CORS |
| Fixtures | `tests/make_fixtures.py` | Generates sample PDFs (long, short, 4-page, 5-page boundary, figures, not-a-PDF). Edit the script, not the PDFs |

Commands:

```powershell
# backend (from backend/)
.\venv\Scripts\python -m pytest
# frontend (from frontend/)
npm test
npm run test:e2e
```

---

## Level 8: Patterns that make it "pro"

1. **Propose, then verify.** LLM output is untrusted; deterministic code checks it (Level 4).
2. **Graceful degradation.** Every AI feature has an offline fallback. Failures become `null`, "unavailable" or "Not in the paper", not crashes or fakes.
3. **Single source of truth for data.** `schemas.py` with the hand-mirrored `types/paper.ts`. Change one, change the other.
4. **Checkpointing and resumability.** Long jobs save progress per unit of work.
5. **Async via polling, not blocking.** 202 + status endpoint + 1s poll is simple and robust.
6. **Data-only specs, never code.** Model specs and diagrams are JSON; the client interprets them with fixed code.
7. **Sanitise at the boundary.** Clamp ranges, cap sizes, strip dangerous LaTeX, drop dangling graph edges.
8. **Caching expensive results** (levels, facets, similar papers) in SQLite, with different lifetimes for success and failure.
9. **Pure core, thin shell.** Logic in pure functions; React and FastAPI only wire things up.
10. **Test seams.** One tiny function wraps each external call so tests can swap it.
11. **Accessibility.** `alt_text` and captions on diagrams, reduced-motion respected, hover plus focus plus click for symbol info.
12. **Honest UI.** Unverified sources are labelled; missing facts say so.

---

## Level 9: Run it yourself, and exercises

### Run

```powershell
# Terminal 1: backend (from backend/)
.\venv\Scripts\Activate.ps1
pip install -r requirements.txt
python -m uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
# API docs: http://localhost:8000/docs

# Terminal 2: frontend (from frontend/)
npm install
npm run dev
# App: http://localhost:3000
```

No API key? It still works (mock mode). To use a real model, create `backend/.env` with `GEMINI_API_KEY=...` or `OPENAI_API_KEY=...`. Then check the `X-Paper-Source: llm|mock` response header on `GET /api/paper/{id}`.

Try first: open `http://localhost:3000/paper/demo-gradient-descent`. It needs no backend.

### Exercises (easy → hard)

1. Open `http://localhost:8000/docs`, upload `tests/fixtures/long_paper.pdf`, then call `/status` and `GET /{id}` by hand.
2. Upload `short_paper.pdf` and find where the 422 comes from (`count_pages`, `MIN_PAGES`).
3. Read `source_verifier._normalize`; explain why `"mod-\nel"` matches `"model"`.
4. In `llm_service`, find where the mock is chosen; set a fake key and watch a section fail.
5. Change a slider's range in `demoPaper.ts` and see the UI follow.
6. Add a test in `backend/tests` that monkeypatches `_run_ask_sync` and asserts `"Not in the paper."` for an unverifiable quote.
7. Add a new `ParamRole` (touch `schemas.py`, the LLM schema, `lib/models/spec.ts`).
8. **Pro:** add a new model type. The checklist is in `CLAUDE.md` ("To add a model type...").

---

## Glossary

* **ASGI / Uvicorn:** the async Python web-server interface and the server implementing it.
* **Pydantic:** library that validates data against Python type hints.
* **202 Accepted:** "I got your request; the work continues in the background."
* **Checkpoint:** saved partial progress so a retry does not start over.
* **Grounded text:** text copied from the PDF by the parser, as opposed to model-written text.
* **SourceRef:** a citation: page, quote, section index and a `verified` flag.
* **Mock path:** deterministic, offline substitute for the LLM.
* **Test seam:** a small function that tests replace to control an external dependency.
* **Reducer:** a pure function `(state, action) → newState`.
* **CORS:** browser rule limiting which origins may call an API (here only `localhost:3000`).
* **OCR:** turning an image of text into text (Tesseract).
* **KaTeX:** fast LaTeX math renderer for the web.
* **E2E test:** a test that drives the real app in a real browser.
