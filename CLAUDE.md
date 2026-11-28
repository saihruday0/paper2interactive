# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

Paper2Interactive: upload a research-paper PDF → FastAPI parses it, an LLM structures it → Next.js renders a section-by-section reader with page citations plus an interactive parameter-simulation widget. `spec.md` holds the data contract and intended layout; `WORKFLOW.md` is a multi-account prompt hand-off plan (Phase 1 scaffolding, the "7 accounts") and its task checklist is stale, so don't treat it as status. There are no tests, no CI, and no `.env.example` yet (spec lists one).

## Commands

Run backend and frontend in separate terminals (see `COMMANDS.md`; Windows/PowerShell).

```powershell
# Backend (from backend/), serves http://localhost:8000, docs at /docs
.\venv\Scripts\Activate.ps1
pip install -r requirements.txt
python -m uvicorn app.main:app --reload --host 0.0.0.0 --port 8000

# Frontend (from frontend/), serves http://localhost:3000
npm install
npm run dev
npm run build
npm run lint        # eslint
```

Two virtualenvs exist (`backend/venv` and a root `.venv`), both git-ignored. `COMMANDS.md` uses `backend/venv`. Run uvicorn from `backend/` so `app.*` imports resolve.

## Backend architecture (`backend/app`)

Pipeline: `routers/paper.py` → `services/pdf_parser.py` → `services/llm_service.py` → `schemas.PaperData`.

- **Routes.** `main.py` mounts the paper router under `/api/paper` via `mount_routers()` (dynamic import), so the real endpoints are `POST /api/paper/upload`, `GET /api/paper/{paper_id}` and `GET /api/health` (documented in `spec.md` §3a). CORS only allows `http://localhost:3000`.
- **Storage.** `PAPERS_DB` in `paper.py` is a process-local dict, capped by `MAX_CACHED_PAPERS` (default 200, oldest evicted) and lost on restart or `--reload`. Uploads are limited by `MAX_UPLOAD_MB` (default 25) and PDF-sniffed via `%PDF-`. The response carries an `X-Paper-Source: llm|mock` header.
- **`pdf_parser.extract_paper_structure(bytes) -> dict`** (PyMuPDF). It extracts per-page text, falls back to OCR for garbled pages (needs Tesseract, disabled with `PDF_OCR=0`, and degrades to a warning if missing), and guesses the title from font size. Heading regexes map to canonical sections (Abstract/Introduction/Methodology/Results/Discussion/Conclusion), and a References/Appendix heading stops collection. With fewer than 2 headings it falls back to one chunk per page ("Page N"). Sections carry `page_number` (start) and `page_end`.
- **`llm_service`** has one key design rule: `grounded_text` and `page_number` always come from the parser, never the LLM, so citations can't be hallucinated. The LLM returns a lenient `_Draft` (title, authors, abstract, per-section summaries keyed by `section_index`, methodology, interactive params). `_assemble()` sanitizes it into the strict `PaperData`, filling any empty field from `_mock_draft()`. Any provider failure (no key, SDK error, timeout, bad JSON) falls back to the mock, so the service never raises for provider reasons. `_sanitize_parameters` enforces min<max, default in range, step>0 and at most 4 params.
  - Env: `GEMINI_API_KEY` / `OPENAI_API_KEY` (Gemini wins when both are set unless `LLM_PROVIDER` is set), `GEMINI_MODEL` (default `gemini-2.5-flash`), `OPENAI_MODEL` (default `gpt-4o-mini`), `LLM_TIMEOUT_SECONDS`. `.env` is loaded by `python-dotenv` and git-ignored. With no key you get mock output, which is expected.
  - The JSON schema in `_LLM_SCHEMA` is shared by both providers; `_strictify` adds `additionalProperties:false` for OpenAI strict mode.
- **Schemas.** `schemas.py` defines `PaperData` (aliased `PaperResponse`) with `Section`, `Methodology`, `InteractiveConfig` and `SimulationParameter`. `SimulationParameter` validates its own range. `simulation_type` is currently only `"parameter_sweep"`.

## Frontend architecture (`frontend/src`)

Next.js 16 / React 19 / Tailwind 4 / Recharts. **`frontend/AGENTS.md` warns this Next.js version has breaking changes: read the relevant guide in `frontend/node_modules/next/dist/docs/` before writing Next-specific code.** `next.config.ts` enables `cacheComponents` and `partialPrefetching` and wires Tailwind through `@tailwindcss/turbopack`. Imports use the `@/` alias to `src/`.

- `types/paper.ts` mirrors the Pydantic schemas by hand. Keep it in sync with `schemas.py`.
- `lib/api.ts` holds `uploadPaper` / `getPaper` (`getPaper` short-circuits the bundled demo paper from `lib/demoPaper.ts`, so `/paper/demo-gradient-descent` works with no backend). Base URL is `NEXT_PUBLIC_API_URL` (default `http://127.0.0.1:8000/api`). Errors are normalized to `ApiError` from FastAPI's `detail`.
- Flow: `app/page.tsx` + `components/FileUpload.tsx` upload and then `router.push('/paper/[id]')`. `app/paper/[id]/page.tsx` is a client component that calls `getPaper(id)` and renders `PaperViewer` and `InteractiveDemo`.
- `InteractiveDemo` does not simulate the paper's own method. It runs a fixed stand-in model (1-D quadratic J(θ)=½·L·(θ−θ*)², L=4, θ*=2, seeded Gaussian-noise gradient descent). The LLM-supplied parameters are mapped onto model inputs (learning rate, iterations, noise, initial θ) by regex on `name`/`label` (`roleOf`). Unmatched params are shown but ignored. Changing the model or adding simulation types means touching both `roleOf` and the backend parameter prompt.
- **Light theme is intentional** (spec, `tailwind.config.ts` and components all agree). Do not add dark-mode variants. Note Tailwind 4 is configured through `globals.css`/`@theme`; `tailwind.config.ts` is not auto-loaded, so it documents the palette rather than driving it.

## Known gaps worth knowing

- `FileUpload.tsx` writes uploaded papers to `sessionStorage` (`paper2interactive:paper:<id>`), but the reader never reads it. A backend restart therefore 404s previously uploaded papers.
- Frontend upload limit is 25 MB (matches the backend default), but `WORKFLOW.md` says 15 MB.
