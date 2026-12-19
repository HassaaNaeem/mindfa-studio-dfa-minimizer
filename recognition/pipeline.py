"""Recognition pipeline (Phase 6).

1. preprocess      grayscale, denoise, threshold, deskew
2. find_states     Hough circles; concentric pairs = final states
3. find_start      arrow that starts outside every state
4. find_edges      lines/curves between circles + arrowhead direction; self-loops
5. read_labels     OCR (EasyOCR or Tesseract), then assign each label to the nearest state/edge
6. to_draft        DFA JSON + "uncertain" flags for anything with low confidence
"""
from __future__ import annotations


def ocr_backend() -> str:
    """Return 'easyocr' if it is installed, else 'tesseract'."""
    try:
        import easyocr  # noqa: F401
        return "easyocr"
    except ImportError:
        return "tesseract"


def recognize(image_bytes: bytes) -> dict:
    raise NotImplementedError("Phase 6")
