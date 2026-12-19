"""FastAPI app: serves the web app and the engine API.

Endpoints
---------
GET  /api/health              server check
POST /api/validate            DFA JSON -> {valid, issues}
POST /api/minimize            DFA JSON -> full result + step trace (or status "invalid")
POST /api/quickfix/trap       DFA JSON -> {dfa (completed), trap id}
GET  /api/samples             list of sample DFAs
GET  /api/samples/{id}        one sample DFA
POST /api/recognize           image (PNG/JPG/WebP, <= 8 MB) -> draft DFA + what to review
GET  /docs                    interactive API docs (built into FastAPI)
"""
from pathlib import Path

from fastapi import Body, FastAPI, Request, UploadFile
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles

from engine import __version__

from . import service
from .service import ApiError

WEB_DIR = Path(__file__).resolve().parent.parent / "web"

app = FastAPI(title="MinDFA Studio API", version=__version__)


@app.exception_handler(ApiError)
async def api_error_handler(_: Request, exc: ApiError) -> JSONResponse:
    return JSONResponse(status_code=exc.status, content={"error": exc.message})


@app.get("/api/health")
def health() -> dict:
    return {"status": "ok", "version": __version__, "recognition": service.recognition_status()}


@app.post("/api/validate")
def validate(dfa: dict = Body(...)) -> dict:
    return service.validate_dfa(dfa)


@app.post("/api/minimize")
def minimize(dfa: dict = Body(...)) -> dict:
    return service.minimize_dfa(dfa)


@app.post("/api/quickfix/trap")
def quickfix_trap(dfa: dict = Body(...)) -> dict:
    return service.add_trap(dfa)


@app.get("/api/samples")
def samples() -> list:
    return service.list_samples()


@app.get("/api/samples/{sample_id}")
def sample(sample_id: str) -> dict:
    return service.get_sample(sample_id)


@app.post("/api/recognize")
async def recognize(image: UploadFile) -> dict:
    data = await image.read(service.MAX_IMAGE_BYTES + 1)
    # recognition is CPU-heavy: run it off the event loop so the server stays responsive
    return await run_in_threadpool(service.recognize_image, data, image.content_type)


# The static web app is mounted LAST so the /api routes take priority.
app.mount("/", StaticFiles(directory=WEB_DIR, html=True), name="web")