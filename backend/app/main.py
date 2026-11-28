import importlib
import importlib.util
import os

from dotenv import load_dotenv
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

load_dotenv()

ALLOWED_ORIGINS = ["http://localhost:3000"]

app = FastAPI(
    title="Paper2Interactive API",
    description="Transforms research PDFs into interactive, evidence-grounded reading experiences.",
    version="0.1.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=ALLOWED_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/api/health")
async def health_check() -> dict:
    return {
        "status": "ok",
        "service": "paper2interactive-backend",
        "version": app.version,
    }


def mount_routers() -> None:
    """Mount the paper router under /api/paper once app/routers/paper.py defines `router`."""
    if importlib.util.find_spec("app.routers.paper") is None:
        return
    module = importlib.import_module("app.routers.paper")
    router = getattr(module, "router", None)
    if router is not None:
        app.include_router(router, prefix="/api/paper", tags=["paper"])


mount_routers()


if __name__ == "__main__":
    import uvicorn

    uvicorn.run(
        "app.main:app",
        host=os.getenv("HOST", "127.0.0.1"),
        port=int(os.getenv("PORT", "8000")),
        reload=True,
    )