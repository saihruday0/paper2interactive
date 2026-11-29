cd C:\Users\HP\OneDrive\Desktop\paper2interactive\backend

.\venv\Scripts\Activate.ps1

python -m uvicorn app.main:app --reload --host 0.0.0.0 --port 8000

cd C:\Users\HP\OneDrive\Desktop\paper2interactive\frontend

npm run dev

http://localhost:3000

# Tests (details, coverage and latest results: TESTING.md)

# Backend (from backend/; uses the mock LLM, no API key or internet needed)
pip install -r requirements-dev.txt   # first time only
.\venv\Scripts\python -m pytest
.\venv\Scripts\python -m pytest tests/test_api.py::test_health   # single test

# Frontend unit/component tests (from frontend/)
npm test
npx vitest run src/lib/api.test.ts -t "demo"                    # single file / test name

# End-to-end (from frontend/; auto-starts backend on :8000 and Next on :3000)
npx playwright install chromium   # first time only
npm run test:e2e

# Regenerate sample PDFs in tests/fixtures (from repo root)
backend\venv\Scripts\python tests\make_fixtures.py
