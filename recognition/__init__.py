"""Image -> draft DFA recognition (Phase 6).

Uses OpenCV for shapes and EasyOCR for labels, or Tesseract if EasyOCR
isn't installed. The output is only ever a DRAFT with per-element
confidence flags; the user always reviews it on the canvas.
"""
