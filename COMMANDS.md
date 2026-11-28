cd C:\Users\HP\OneDrive\Desktop\paper2interactive\backend

.\venv\Scripts\Activate.ps1

python -m uvicorn app.main:app --reload --host 0.0.0.0 --port 8000

cd C:\Users\HP\OneDrive\Desktop\paper2interactive\frontend

npm run dev

http://localhost:3000