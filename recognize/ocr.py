"""Text reading for image recognition.

Uses EasyOCR if it is installed (better on handwriting, but large), otherwise Tesseract
through pytesseract, otherwise nothing (shapes are still detected; labels become
placeholders and are flagged for review). All options are free.
"""
from __future__ import annotations

import os
import shutil
from functools import lru_cache

import numpy as np

WINDOWS_PATHS = [
    r"C:\Program Files\Tesseract-OCR\tesseract.exe",
    r"C:\Program Files (x86)\Tesseract-OCR\tesseract.exe",
    os.path.expandvars(r"%LOCALAPPDATA%\Programs\Tesseract-OCR\tesseract.exe"),
]


@lru_cache(maxsize=1)
def engine() -> str | None:
    """'easyocr', 'tesseract' or None."""
    if os.environ.get("MINDFA_OCR") != "tesseract":
        try:
            import easyocr  # noqa: F401
            return "easyocr"
        except Exception:
            pass
    try:
        import pytesseract
    except Exception:
        return None
    cmd = shutil.which("tesseract")
    if not cmd and os.name == "nt":
        cmd = next((p for p in WINDOWS_PATHS if os.path.isfile(p)), None)
        if cmd:
            pytesseract.pytesseract.tesseract_cmd = cmd
    if not cmd:
        return None
    try:
        pytesseract.get_tesseract_version()
    except Exception:
        return None
    return "tesseract"


@lru_cache(maxsize=1)
def _easy_reader():
    import easyocr
    return easyocr.Reader(["en"], gpu=False, verbose=False)


STATE_CHARS = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789"
EDGE_CHARS = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789,;"


def read(crop: np.ndarray, chars: str) -> tuple[str, float]:
    """Read one short line of text from a grayscale crop (dark text on white).

    Returns (text, confidence 0..1). Empty text means nothing readable.
    """
    eng = engine()
    if eng is None or crop.size == 0:
        return "", 0.0
    import cv2
    # OCR engines like ~30-40 px tall text with a white border
    h = crop.shape[0]
    scale = max(1.0, 48 / max(h, 1))
    img = cv2.resize(crop, None, fx=scale, fy=scale, interpolation=cv2.INTER_CUBIC) if scale > 1 else crop
    img = cv2.copyMakeBorder(img, 12, 12, 12, 12, cv2.BORDER_CONSTANT, value=255)
    if eng == "easyocr":
        res = _easy_reader().readtext(img, detail=1, allowlist=chars, paragraph=False)
        if not res:
            return "", 0.0
        res.sort(key=lambda r: min(p[0] for p in r[0]))
        text = " ".join(r[1] for r in res).strip()
        conf = float(np.mean([r[2] for r in res]))
        return text, conf
    import pytesseract
    best = ("", 0.0)
    for psm in (7, 8):
        cfg = f"--psm {psm} -c tessedit_char_whitelist={chars}"
        try:
            d = pytesseract.image_to_data(img, config=cfg, output_type=pytesseract.Output.DICT)
        except Exception:
            return "", 0.0
        words = [(w, float(c)) for w, c in zip(d["text"], d["conf"]) if str(w).strip() and float(c) >= 0]
        if not words:
            continue
        text = " ".join(w for w, _ in words).strip()
        conf = float(np.mean([c for _, c in words])) / 100.0
        if conf > best[1]:
            best = (text, conf)
        if conf >= 0.8:
            break
    return best