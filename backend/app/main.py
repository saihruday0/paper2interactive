import asyncio
import importlib
import importlib.util
import os
from contextlib import asynccontextmanager

from dotenv import load_dotenv
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

load_dotenv()

ALLOWED_ORIGINS = ["http://localhost:3000"]

@asynccontextmanager
async def lifespan(_app: FastAPI):
    # Resume papers a restart left half-processed, without blocking startup.
    from app.services.processor import resume_incomplete

    task = asyncio.create_task(asyncio.to_thread(resume_incomplete))
    try:
        yield
    finally:
        task.cancel()


app = FastAPI(
    title="Paper2Interactive API",
    description="Transforms research PDFs into interactive, evidence-grounded reading experiences.",
    version="0.1.0",
    lifespan=lifespan,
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
    library = getattr(module, "library_router", None)
    if library is not None:
        app.include_router(library, prefix="/api/papers", tags=["library"])


    if importlib.util.find_spec("app.routers.analytics") is not None:
        analytics = importlib.import_module("app.routers.analytics")
        app.include_router(analytics.router, prefix="/api/paper", tags=["analytics"])
    if importlib.util.find_spec("app.routers.compare") is not None:
        compare = importlib.import_module("app.routers.compare")
        app.include_router(compare.router, prefix="/api/compare", tags=["compare"])
    if importlib.util.find_spec("app.routers.similar") is not None:
        similar = importlib.import_module("app.routers.similar")
        app.include_router(similar.router, prefix="/api/paper", tags=["similar"])
    if importlib.util.find_spec("app.routers.ask") is not None:
        ask = importlib.import_module("app.routers.ask")
        app.include_router(ask.router, prefix="/api/paper", tags=["ask"])
    if importlib.util.find_spec("app.routers.levels") is not None:
        levels = importlib.import_module("app.routers.levels")
        app.include_router(levels.router, prefix="/api/paper", tags=["levels"])


mount_routers()


if __name__ == "__main__":
    import uvicorn

    uvicorn.run(
        "app.main:app",
        host=os.getenv("HOST", "127.0.0.1"),
        port=int(os.getenv("PORT", "8000")),
        reload=True,
    )