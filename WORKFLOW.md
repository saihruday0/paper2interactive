---

#### Account 1: Backend Foundation & API Contract
* **Goal**: Initialize FastAPI server, CORS, folders, and request/response models.
* **Prompt to Claude Account 1**:
  > "You are Senior Backend Engineer 1 for Paper2Interactive. 
  > Read the attached `spec.md`. Your task is strictly Phase 1: Backend Scaffolding.
  > Generate the full, complete code for:
  > 1. `backend/requirements.txt` (FastAPI, uvicorn, pymupdf, pydantic, python-dotenv, google-generativeai or openai).
  > 2. `backend/app/schemas.py` implementing all Pydantic models listed in Section 4 of `spec.md`.
  > 3. `backend/app/main.py` setting up FastAPI with CORS allowed for `http://localhost:3000`, a health check route (`/api/health`), and router inclusion.
  > Output exact file contents only, ready to copy and paste without placeholders."
* **What you do**: Save the files into `backend/`. Run `pip install -r requirements.txt` and verify with `uvicorn app.main:app --reload`.

---

#### Account 2: PDF Parsing & Text Grounding Engine
* **Goal**: Build extraction service using PyMuPDF that maps text and sections to exact page numbers.
* **Prompt to Claude Account 2**:
  > "You are Senior Backend Engineer 2 for Paper2Interactive. 
  > Attached are `spec.md` and `backend/app/schemas.py`.
  > Implement `backend/app/services/pdf_parser.py`:
  > 1. Read an uploaded PDF byte stream or filepath using PyMuPDF (`fitz`).
  > 2. Extract metadata (title, author if available).
  > 3. Extract text page-by-page while preserving page numbers.
  > 4. Segment text into identified standard scientific sections (Abstract, Introduction, Methodology, Experiments/Results, Conclusion) and link each chunk to its corresponding page number.
  > 5. Handle fallbacks gracefully if headers are unstructured.
  > Provide complete, production-ready Python code."
* **What you do**: Save to `backend/app/services/pdf_parser.py`.

---

#### Account 3: Structured AI Extraction Service & Paper Router
* **Goal**: Send chunks to the LLM and return validated data adhering to `PaperResponse` schema.
* **Prompt to Claude Account 3**:
  > "You are Senior Backend Engineer 3 for Paper2Interactive. 
  > Attached are `spec.md`, `backend/app/schemas.py`, and `backend/app/services/pdf_parser.py`.
  > Your task is to implement:
  > 1. `backend/app/services/llm_service.py`: Use an LLM API (e.g. Gemini `gemini-1.5-flash` or OpenAI `gpt-4o-mini`) using structured schema enforcement / JSON mode to process the parsed text and return the complete JSON matching `PaperResponse` in `schemas.py`. Include fallback mock data for testing if API keys are absent.
  > 2. `backend/app/routers/paper.py`: Create `POST /api/paper/upload` which receives a `.pdf` file, runs `pdf_parser`, passes text to `llm_service`, saves the output in an in-memory dictionary cache (keyed by `paper_id`), and returns the processed paper data.
  > Provide complete code for both files."
* **What you do**: Place files in `backend/app/services/` and `backend/app/routers/`. Test uploading a sample paper with Postman/cURL or Swagger docs at `http://localhost:8000/docs`.

---

#### Account 4: Frontend Foundation & Type Definitions
* **Goal**: Set up Next.js 14 App Router, Tailwind theme, and API client.
* **Prompt to Claude Account 4**:
  > "You are Frontend Engineer 1 for Paper2Interactive. 
  > Read the attached `spec.md`. Your task is:
  > 1. Define `frontend/src/types/paper.ts` matching the backend schema in `spec.md`.
  > 2. Provide `frontend/src/lib/api.ts` with typed fetch utilities (`uploadPaper(file: File): Promise<PaperResponse>`, `getPaper(id: string): Promise<PaperResponse>`).
  > 3. Provide `frontend/src/app/globals.css` and `frontend/tailwind.config.ts` configured for a dark, minimalist scientific dashboard (slate/zinc palette with subtle indigo/cyan accents).
  > Ensure types are 100% strict and match backend properties."
* **What you do**: Put files in `frontend/src/types/`, `frontend/src/lib/`, and root config.

---

#### Account 5: Upload & Processing Interface
* **Goal**: Build the upload view with drag-and-drop and progress/processing indicators.
* **Prompt to Claude Account 5**:
  > "You are Frontend Engineer 2 for Paper2Interactive. 
  > Attached are `spec.md`, `frontend/src/types/paper.ts`, and `frontend/src/lib/api.ts`.
  > Build `frontend/src/components/FileUpload.tsx` and the homepage `frontend/src/app/page.tsx`:
  > 1. Minimalist dark UI drag-and-drop zone for research paper PDFs.
  > 2. Validation for file size (< 15MB) and `.pdf` extension.
  > 3. Animated scientific processing indicator ('Extracting sections...', 'Grounding citations...', 'Generating simulation parameters...').
  > 4. Upon completion, redirect to `/paper/[id]` or load the data in view.
  > Use Tailwind CSS and Lucide-react icons."
* **What you do**: Save files into `frontend/src/components/` and `frontend/src/app/`. Run `npm run dev` to test the upload drag-and-drop.

---

#### Account 6: Grounded Paper Viewer & Citation Popover
* **Goal**: Render the structured paper with side-by-side section navigation and page badges.
* **Prompt to Claude Account 6**:
  > "You are Frontend Engineer 3 for Paper2Interactive. 
  > Attached are `spec.md` and `frontend/src/types/paper.ts`.
  > Implement `frontend/src/components/PaperViewer.tsx`:
  > 1. Displays Title, Authors, Abstract, Problem Formulation, and Sections.
  > 2. Each section shows a pill badge for `Page X` grounding.
  > 3. Clicking or hovering a passage reveals an evidence popover or highlights the source context.
  > 4. Sticky sidebar with navigation links to jump between sections (Abstract, Methodology, Interactive Demo, Results).
  > 5. Dark mode, readable typography (`prose-invert`), clean scientific styling."
* **What you do**: Save to `frontend/src/components/PaperViewer.tsx`.

---

#### Account 7: Scientific Interactive Simulation & Review 2 Demo Integration
* **Goal**: Build the interactive parameter simulation widget and assemble the page.
* **Prompt to Claude Account 7**:
  > "You are Lead Full-Stack Engineer (Account 7) for Paper2Interactive. 
  > Attached are `spec.md`, `frontend/src/types/paper.ts`, and `frontend/src/components/PaperViewer.tsx`.
  > Implement:
  > 1. `frontend/src/components/InteractiveDemo.tsx`: An interactive canvas or Recharts visualization based on `paper.interactive_config`. Provide dynamic sliders (e.g., learning rate, epochs/iterations) that recalculate and graph a real-time mathematical curve (e.g., cost function convergence vs divergence). Clearly display assumptions and limitations.
  > 2. `frontend/src/app/paper/[id]/page.tsx`: Full page integrating `PaperViewer` and `InteractiveDemo`.
  > 3. A 2nd-review demonstration walkthrough note explaining the pipeline from upload to interactive visualization."
* **What you do**: Save files and run full end-to-end test.

---

### What to Present in the 2nd Review Presentation / Viva

When the evaluators ask to see your progress:
1. **System Architecture Slide**: Show the diagram from `spec.md` (PyMuPDF $\rightarrow$ Pydantic $\rightarrow$ LLM Structuring $\rightarrow$ Next.js UI).
2. **Live Demonstration**:
   - Upload a test paper PDF.
   - Show terminal logs extracting pages with PyMuPDF.
   - Show the generated structured reader with page citations grounded in the paper.
   - Interact with the simulation slider (demonstrating that the paper is not just read as static text, but synthesized into an interactive model).
3. **Status Check**: State that **Module 1 (Parsing & Ingestion)**, **Module 2 (Schema-Enforced Extraction)**, and **Module 3 (Interactive Reader UI)** are complete, setting up the foundation for multi-simulation generation in the final phase.

---

[ ] Task 1: Environment scaffolding and FastAPI core setup (Backend base).

[ ] Task 2: PyMuPDF parsing service with page reference mapping.

[ ] Task 3: Pydantic schemas & LLM structured output pipeline.

[ ] Task 4: Next.js scaffolding + Dark theme UI base.

[ ] Task 5: Upload interface & processing state integration.

[ ] Task 6: Grounded Interactive Paper Viewer component.

[ ] Task 7: Interactive simulation widget + end-to-end dry run verification.

---

### Step-by-Step Multi-Account Hand-Off Workflow

To keep 7 accounts from hallucinating or overwriting each other, **each account does exactly one bounded task** and outputs the exact file contents.