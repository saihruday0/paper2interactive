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
- `POST /api/paper/upload` — multipart `file` (PDF); parses, structures and returns `PaperData`. Returns 422 `"This PDF has N page(s); at least 5 are required."` when the PDF has fewer than `MIN_PAGES` (default 5) pages. Response header `X-Paper-Source: llm|mock`.
- `GET  /api/paper/{paper_id}` — fetch a previously processed paper (in-memory cache, lost on restart).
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
      "page_number": 1
    }
  ],
  "methodology": {
    "problem_formulation": "string",
    "core_equation_or_rule": "string",
    "assumptions": ["string"]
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
        "step": 0.01
      }
    ]
  }
}

