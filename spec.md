# spec.md — Paper2Interactive Specification & Status

## 1. Project Overview
Paper2Interactive transforms scientific research PDFs into interactive, evidence-grounded reading experiences with structured sectioning, citations, and interactive parameter explorations.

## 2. Tech Stack
- Frontend: Next.js 14+ (App Router), TypeScript, Tailwind CSS, Lucide-react, Recharts / Plotly.js. UI uses a **light theme** (near-white `#fcfcfd` canvas, neutral ink, soft borders, subtle cyan accent); dark mode is intentionally not supported.
- Backend: Python 3.11+, FastAPI, PyMuPDF (fitz), Pydantic v2.
- LLM Provider: Google Gemini API or OpenAI API (structured JSON output mode).
- Target Paper for Review 2: A standard ML/Algorithm paper (e.g., standard gradient descent / learning rate dynamics or linear regression paper) to demonstrate validated interactive parameter simulation.

## 3. Directory Layout
paper2interactive/
├── spec.md
├── backend/
│   ├── app/
│   │   ├── __init__.py
│   │   ├── main.py               # FastAPI entry point & CORS
│   │   ├── schemas.py           # Pydantic models for paper extraction & interactive data
│   │   ├── services/
│   │   │   ├── __init__.py
│   │   │   ├── pdf_parser.py    # PyMuPDF section extraction with page mapping
│   │   │   └── llm_service.py   # Structured extraction via LLM
│   │   └── routers/
│   │       ├── __init__.py
│   │       └── paper.py         # POST /api/paper/upload, GET /api/paper/{id}
│   ├── requirements.txt
│   └── .env.example
└── frontend/
    ├── src/
    │   ├── app/
    │   │   ├── page.tsx          # Upload screen & recent papers
    │   │   ├── paper/[id]/page.tsx # Interactive reader page
    │   │   └── layout.tsx
    │   ├── components/
    │   │   ├── FileUpload.tsx
    │   │   ├── PaperViewer.tsx   # Grounded section view with source citations
    │   │   └── InteractiveDemo.tsx # Interactive parameter simulation component
    │   ├── types/
    │   │   └── paper.ts         # TypeScript interfaces mirroring Pydantic schemas
    │   └── lib/
    │       └── api.ts           # Axios / fetch wrapper
    ├── package.json
    ├── tailwind.config.ts
    └── tsconfig.json

## 3a. API Routes
- `GET  /api/health` — health check.
- `POST /api/paper/upload` — multipart `file` (PDF); validates, parses, stores the paper in SQLite and answers `202` with `PaperProgress` (`paper_id`, `status: processing|complete|failed`, `sections[{index, section_name, page_number, status: pending|running|done|failed, error}]`). Sections are then processed one at a time in the background; each result is checkpointed. Returns 422 `"This PDF has N page(s); at least 5 are required."` when the PDF has fewer than `MIN_PAGES` (default 5) pages.
- `GET  /api/paper/{paper_id}/status` — current `PaperProgress`.
- `POST /api/paper/{paper_id}/sections/{index}/retry` — re-run a failed section and the rest (409 if that section is not failed). Finished sections are not re-sent to the LLM.
- `GET  /api/paper/{paper_id}` — the finished `PaperData` (409 until `complete`). Header `X-Paper-Source: llm|mock`. Papers persist across restarts; the database path is `DATABASE_PATH` (default `backend/data/paper2interactive.db`).
- **Understanding analytics** (all 404 for unknown papers, 409 until `complete`): `GET /api/paper/{id}/quiz?phase=pre|post` (questions without answers; bank of up to 10 is generated once and stored, split into disjoint pre/post halves), `POST /api/paper/{id}/quiz/{phase}` with `{answers: {question_id: choice_index}}` (returns score and per-question results with `SourceRef`; unanswered counts wrong; unknown ids or choices outside 0-3 give 422), `GET /api/paper/{id}/explain-prompts`, `POST /api/paper/{id}/explain` with `{prompt_id, text}` (grade 0-1, feedback, verified `evidence`), `GET /api/paper/{id}/analytics` (latest pre/post score and per-concept `understood|weak|untested`; understood means mean of post-quiz and explain scores >= 0.7). Every attempt is stored in SQLite.
- **Compare papers:** `GET /api/compare?ids=a,b[,c[,d]]` (2-4 distinct finished papers, order preserved; 422 for a bad count or duplicates, 404 naming an unknown id, 409 if any is not complete). Each paper returns `facets` `problem|method|results|limitations`, each `{statement, source: SourceRef}` or `null` meaning "not stated in paper", plus `source: llm|mock`. Facets are generated once per paper and cached in `paper_facets`.
- **Similar papers:** `GET /api/paper/{id}/similar` returns `{status: ok|unmatched|unavailable, message, papers[{title, authors, year, url}]}`; always 200 for a complete paper (404 unknown, 409 not complete). The server matches the paper's title on Semantic Scholar (accepted only at >= 0.8 word overlap), then fetches up to 5 recommendations; only the title is sent. Cached in SQLite: ok/unmatched for 7 days, unavailable for 10 minutes. Env: `SEMANTIC_SCHOLAR_API_KEY` (optional), `S2_TIMEOUT_SECONDS` (default 8), `S2_ENABLED=0` to switch off.
- The reader route `/paper/demo-gradient-descent` is served from a bundled sample (`frontend/src/lib/demoPaper.ts`) and needs no backend.

## 4. Universal Data Contract (Pydantic / TypeScript)
```json
{
  "paper_id": "string",
  "title": "string",
  "authors": ["string"],
  "abstract": "string",
  "sections": [
    {
      "section_name": "string",
      "summary": "string",
      "grounded_text": "string",
      "page_number": 1,
      "source": { "page_number": 1, "quote": "string", "section_index": 0, "verified": true }
    }
  ],
  "methodology": {
    "problem_formulation": "string",
    "core_equation_or_rule": "string",
    "assumptions": ["string"],
    "problem_source": "SourceRef | null",
    "equation_source": "SourceRef | null",
    "assumption_sources": ["SourceRef | null  (same length as assumptions)"]
  },
  "interactive_config": {
    "simulation_type": "parameter_sweep",
    "title": "Learning Rate & Loss Exploration",
    "description": "Adjust learning rate and noise to observe parameter convergence.",
    "parameters": [
      {
        "name": "learning_rate",
        "label": "Learning Rate (α)",
        "min": 0.001,
        "max": 1.0,
        "default": 0.05,
        "step": 0.01,
        "source": "SourceRef | null",
        "role": "learning_rate | iterations | noise | initial_value | regularization | n_points | null"
      }
    ],
    "model_spec": "ModelSpec | null"
  }
}
```

**`ModelSpec` (feature 5).** Declarative description of the model the demo runs; it is data, never executed as code (no `eval`).

```json
{
  "model_type": "quadratic_gd | linear_regression | logistic_classification",
  "equation_text": "display text of the paper's rule",
  "data": { "n_points": 60, "noise": 0.5, "seed": 42, "true_slope": 2.0, "true_intercept": 1.0, "separation": 2.0 },
  "assumptions": ["string"], "limitations": ["string"],
  "source": "SourceRef | null",
  "diagrams": [{ "kind": "loss_landscape | regression_fit | decision_boundary", "section_index": 2, "caption": "string", "alt_text": "string" }]
}
```

The backend validates it (`llm_service._sanitize_model_spec`): unknown type, empty equation, a data model (linear/logistic) without `learning_rate` and `iterations` slider roles, or an out-of-range value yield `model_spec: null`; bad diagrams are dropped. The frontend re-validates (`lib/models/spec.ts`). With no valid spec, the reader runs the generic quadratic stand-in and shows a "Generic model" notice. Each slider's `role` says which model input it drives; papers stored without roles fall back to a name guess.

**`SourceRef` (traceability).** Every `source` field is optional/nullable. `quote` and `page_number` always come from the PDF parser's text, never from the LLM: the LLM only proposes a candidate quote, and `services/source_verifier.py` searches the page text for it (ignoring case, whitespace runs, ligatures, curly quotes and end-of-line hyphenation). A match gives `verified: true` with the parser's own wording, the page it was found on, and the `section_index` whose text contains it. No match gives `verified: false`, with the candidate quote and the hinted section's page; the UI shows these as "Unverified source" and offers no highlight.

```json
{ "page_number": 3, "quote": "We assume the loss is convex and quadratic.", "section_index": 2, "verified": true }
```

