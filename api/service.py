"""API logic as plain functions (no FastAPI imports), so it can be tested on its own.

main.py only turns these into HTTP endpoints and ApiError into HTTP status codes.
"""
from __future__ import annotations

import json
from pathlib import Path

from engine.model import DFA
from engine.pipeline import EngineError, minimize
from engine.transforms import add_trap_state
from engine.validator import is_valid, validate

SAMPLES_DIR = Path(__file__).resolve().parent.parent / "samples"
MAX_STATES = 40            # above this the step-by-step trace is unreadable


class ApiError(Exception):
    def __init__(self, status: int, message: str):
        super().__init__(message)
        self.status = status
        self.message = message


def _parse(data) -> DFA:
    """Turn request JSON into a DFA, rejecting malformed shapes with a clear message."""
    if not isinstance(data, dict):
        raise ApiError(422, "The request body must be a JSON object describing a DFA.")
    for key, kind in (("alphabet", list), ("states", list), ("finals", list), ("transitions", list)):
        if key in data and not isinstance(data[key], kind):
            raise ApiError(422, f"'{key}' must be a list.")
    try:
        dfa = DFA.from_json(data)
    except (KeyError, TypeError, AttributeError) as exc:
        raise ApiError(422, f"Malformed DFA JSON (every state needs an 'id', every "
                            f"transition needs 'from' and 'to'): {exc}") from exc
    if len(dfa.states) > MAX_STATES:
        raise ApiError(413, f"This DFA has {len(dfa.states)} states. The visualizer supports up to "
                            f"{MAX_STATES} states so that every step stays readable.")
    return dfa


def validate_dfa(data) -> dict:
    issues = validate(_parse(data))
    return {"valid": is_valid(issues), "issues": [i.to_json() for i in issues]}


def minimize_dfa(data) -> dict:
    dfa = _parse(data)
    try:
        return minimize(dfa)
    except EngineError as exc:
        # An internal cross-check failed. Never send a possibly-wrong result.
        raise ApiError(500, "An internal correctness check failed, so no result is shown. "
                            f"Please report this DFA. Details: {exc}") from exc


def add_trap(data) -> dict:
    fixed, trap = add_trap_state(_parse(data))
    return {"dfa": fixed.to_json(), "trap": trap}


def list_samples() -> list[dict]:
    out = []
    for path in sorted(SAMPLES_DIR.glob("*.json")):
        data = json.loads(path.read_text(encoding="utf-8"))
        out.append({"id": path.stem, "name": data.get("name", path.stem),
                    "states": len(data.get("states", []))})
    return out


def get_sample(sample_id: str) -> dict:
    path = SAMPLES_DIR / f"{sample_id}.json"
    # only plain names (no paths) and only files that really are in samples/
    if not sample_id.replace("_", "").isalnum() or not path.is_file():
        raise ApiError(404, f"No sample named '{sample_id}'.")
    data = json.loads(path.read_text(encoding="utf-8"))
    data.pop("expected", None)          # answers stay in the tests, not in the editor
    return data


# ---------------------------------------------------------------- image recognition (Phase 6)
MAX_IMAGE_BYTES = 8 * 1024 * 1024
IMAGE_TYPES = {"image/png", "image/jpeg", "image/jpg", "image/webp", "application/octet-stream", None, ""}


def recognition_status() -> dict:
    """What the upload feature can do on this machine."""
    try:
        import cv2  # noqa: F401
    except Exception:
        return {"available": False, "ocr": None,
                "hint": "OpenCV is not installed. Run: pip install -r requirements.txt"}
    from recognize import ocr_engine
    eng = ocr_engine()
    return {"available": True, "ocr": eng,
            "hint": None if eng else "Tesseract is not installed, so names and symbols will be placeholders."}


def recognize_image(data: bytes, content_type: str | None) -> dict:
    if len(data) > MAX_IMAGE_BYTES:
        raise ApiError(413, "That image is larger than 8 MB. Please use a smaller or cropped photo.")
    if not data:
        raise ApiError(422, "The uploaded file is empty.")
    if content_type not in IMAGE_TYPES:
        raise ApiError(415, "Please upload a PNG, JPG or WebP image.")
    status = recognition_status()
    if not status["available"]:
        raise ApiError(503, "Image upload needs OpenCV on the server. " + status["hint"])
    from recognize import RecognitionError, recognize
    try:
        return recognize(data)
    except RecognitionError as e:
        raise ApiError(422, str(e))