"""Image recognition (Phase 6) on generated drawings of every sample.

Skipped when OpenCV is not installed. Tests that read text are also skipped when
Tesseract (or EasyOCR) is not available.

The full accuracy report (clean + photo-like drawings) is:  python tests/eval_recognition.py
"""
import json
import zlib
from pathlib import Path

import pytest

cv2 = pytest.importorskip("cv2")

from eval_recognition import compare  # noqa: E402
from render_dfa import render  # noqa: E402
from recognize import RecognitionError, ocr_engine, recognize  # noqa: E402

ROOT = Path(__file__).resolve().parents[1]
SAMPLES = sorted((ROOT / "samples").glob("*.json"))
needs_ocr = pytest.mark.skipif(ocr_engine() is None, reason="Tesseract/EasyOCR not installed")


def png(img) -> bytes:
    ok, buf = cv2.imencode(".png", img)
    assert ok
    return buf.tobytes()


def drawing(path: Path, noisy=False):
    d = json.loads(path.read_text())
    img, _ = render(d, noisy=noisy, seed=zlib.crc32(path.stem.encode()) % 1000)
    return d, png(img)


@pytest.fixture(scope="module")
def clean_results():
    out = {}
    for f in SAMPLES:
        d, data = drawing(f)
        out[f.stem] = (d, recognize(data))
    return out


def test_shapes_found_on_every_clean_drawing(clean_results):
    """Number of states, finals and the start arrow do not depend on text reading."""
    for name, (d, r) in clean_results.items():
        g = r["dfa"]
        assert len(g["states"]) == len(d["states"]), name
        assert len(g["finals"]) == len(d["finals"]), name
        assert g["start"] is not None, name
        assert r["summary"]["states"] == len(d["states"])


@needs_ocr
def test_no_silent_mistakes_on_clean_drawings(clean_results):
    """Anything read wrongly must be flagged for review: nothing is silently guessed."""
    for name, (d, r) in clean_results.items():
        c = compare(d, r)
        assert c["states"] and c["finals"], (name, c)
        # a misread start arrow is allowed only when the reader said so ("more than one start arrow...")
        assert c["start"] or any("start" in n.lower() for n in r["uncertain"]["notes"]), (name, c)
        assert c["wrong_unflagged"] == [], (name, c)


@needs_ocr
def test_clean_accuracy(clean_results):
    perfect = [n for n, (d, r) in clean_results.items() if compare(d, r)["perfect"]]
    assert len(perfect) >= len(clean_results) - 4, sorted(set(clean_results) - set(perfect))


@needs_ocr
def test_photo_like_drawing():
    d, data = drawing(ROOT / "samples" / "landing_demo.json", noisy=True)
    c = compare(d, recognize(data))
    assert c["states"] and c["start"] and c["finals"] and c["wrong_unflagged"] == []


def test_name_near_misses():
    """OCR slips in numbered names are fixed; unusual ones are fixed AND flagged."""
    from recognize.vision import harmonize_numbered as h
    assert h(["q0", "qt", "d1", "d2"]) == [("q0", False), ("q1", True), ("d1", False), ("d2", False)]
    assert h(["q0", "qi", "q2"]) == [("q0", False), ("q1", False), ("q2", False)]
    assert h(["r1", "10", "r2", "r3"])[1] == ("r0", True)          # the letter was guessed: flagged
    assert h(["q0", "q1", "qo"])[2] == ("qo", False)               # q0 is taken: left for review
    assert h(["A", "B", "Cc"]) == [("A", False), ("B", False), ("Cc", False)]   # not numbered: untouched


def test_positions_are_in_image_pixels():
    d, data = drawing(ROOT / "samples" / "landing_demo.json")
    r = recognize(data)
    w, h = r["image"]["width"], r["image"]["height"]
    for s in r["dfa"]["states"]:
        assert 0 <= s["x"] <= w and 0 <= s["y"] <= h


def test_without_ocr_names_become_placeholders(monkeypatch):
    from recognize import vision
    monkeypatch.setattr(vision.ocr, "engine", lambda: None)
    monkeypatch.setattr(vision.ocr, "read", lambda crop, chars: ("", 0.0))
    d, data = drawing(ROOT / "samples" / "landing_demo.json")
    r = recognize(data)
    labels = [s["label"] for s in r["dfa"]["states"]]
    assert labels == [f"q{k}" for k in range(len(labels))]
    assert any("Tesseract" in n for n in r["uncertain"]["notes"])
    assert len(r["uncertain"]["states"]) == len(labels)       # every name flagged


def test_blank_and_bad_images():
    blank = png(255 * __import__("numpy").ones((400, 400, 3), "uint8"))
    with pytest.raises(RecognitionError):
        recognize(blank)
    with pytest.raises(RecognitionError):
        recognize(b"not an image")


@pytest.fixture
def client():
    pytest.importorskip("fastapi")
    pytest.importorskip("httpx")
    from fastapi.testclient import TestClient
    from api.main import app
    return TestClient(app)


def test_api_recognize(client):
    d, data = drawing(ROOT / "samples" / "landing_demo.json")
    r = client.post("/api/recognize", files={"image": ("d.png", data, "image/png")})
    assert r.status_code == 200
    body = r.json()
    assert set(body) >= {"dfa", "uncertain", "image", "ocr", "summary"}
    blank = png(255 * __import__("numpy").ones((300, 300, 3), "uint8"))
    r = client.post("/api/recognize", files={"image": ("b.png", blank, "image/png")})
    assert r.status_code == 422 and r.json()["error"]
    big = b"0" * (8 * 1024 * 1024 + 10)
    r = client.post("/api/recognize", files={"image": ("big.png", big, "image/png")})
    assert r.status_code == 413
    h = client.get("/api/health").json()
    assert h["recognition"]["available"] is True