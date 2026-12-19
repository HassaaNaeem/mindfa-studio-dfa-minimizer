# MinDFA Studio

An interactive, step-by-step visualizer for DFA minimization: draw, type or upload a DFA, watch every
step animate (unreachable states, partition refinement, merging), then compare the result and test strings.
CSC205 – Theory of Automata · UIT University · Fall 2026

New here? Read **docs/USER-GUIDE.md**. Presenting it? See **docs/DEMO-SCRIPT.md**.

## 1. Requirements

- **Python 3.10+**: https://www.python.org/downloads/ (on Windows, tick "Add Python to PATH")
- A modern browser (Chrome, Edge or Firefox)
- **Tesseract OCR** (only needed for "Upload a photo"), free. On Windows keep the default folder `C:\Program Files\Tesseract-OCR`:
  - Windows: https://github.com/UB-Mannheim/tesseract/wiki
  - macOS: `brew install tesseract`
  - Linux: `sudo apt install tesseract-ocr`

## 2. Setup (one time)

```bash
cd mindfa-studio
python -m venv .venv

# Windows
.venv\Scripts\activate
# macOS / Linux
source .venv/bin/activate

pip install -r requirements.txt
# Optional, large (~1 GB+): better handwriting recognition
# pip install -r requirements-ocr.txt
```

## 3. Run

```bash
python run.py
```

The app opens at http://127.0.0.1:8000. The top-right corner should say **Engine ready**.
Check http://127.0.0.1:8000/api/health to confirm image upload is available (`"recognition": {"available": true, "ocr": "tesseract"}`).
API docs: http://127.0.0.1:8000/docs

## 4. Test

```bash
pytest -q                   # ~120 tests, including thousands of random DFAs vs. a brute-force check
python tests/eval_recognition.py   # accuracy report for the image reader (generated drawings of every sample)
python -m engine minimize samples/hopcroft_ullman.json   # see a full step-by-step trace
python -m engine validate samples/partial_starts_with_a.json
```

## 5. Folder structure

```
mindfa-studio/
├── run.py                  # one-command start
├── requirements.txt        # Python dependencies
├── requirements-ocr.txt    # optional EasyOCR
├── engine/                 # pure DFA logic (no UI): the single source of truth
│   ├── model.py            #   DFA data model + JSON
│   ├── validator.py        #   error/warning/info rules
│   ├── transforms.py       #   trap state, unreachable removal
│   ├── moore.py            #   partition refinement (primary)
│   ├── table_filling.py    #   Myhill–Nerode table (cross-check)
│   ├── construct.py        #   minimized DFA
│   ├── verify.py           #   equivalence + minimality checks
│   ├── trace.py            #   step trace the UI replays
│   ├── pipeline.py         #   runs everything in order
│   └── __main__.py         #   command-line tool
├── api/main.py             # FastAPI server (serves web/ + /api)
├── recognize/              # image → draft DFA (OpenCV + OCR)
├── web/                    # the single-page app (HTML/CSS/JS)
│   ├── index.html
│   ├── css/theme.css       #   all colors, sizes, timing
│   ├── css/app.css         #   layout
│   ├── js/app.js           #   stage navigation
│   ├── js/api.js           #   backend calls
│   ├── js/state.js         #   app store
│   ├── js/editor/          #   canvas, table, validation panel
│   ├── js/player/          #   minimization player + GSAP animations
│   ├── js/result/          #   result stage: comparison, string tester, exports
│   ├── js/upload/          #   photo upload, rotate/crop, review flow
│   ├── js/help.js          #   keyboard help + presentation mode
│   └── vendor/             #   optional offline library copies
├── samples/                # DFAs with hand-verified expected answers
├── tests/                  # pytest
└── docs/
```

## 6. Troubleshooting

| Problem                                           | Fix                                                                      |
| ------------------------------------------------- | ------------------------------------------------------------------------ |
| Page looks old after an update                    | Hard-refresh with **Ctrl+F5**                                            |
| "Image upload isn't available"                    | `pip install -r requirements.txt` (OpenCV), then restart `python run.py` |
| Upload works but names are `q0, q1…` placeholders | Tesseract isn't found: install it (see section 1), restart the app       |
| Port 8000 already in use                          | Close the other copy of the app, or edit `PORT` in `run.py`              |
| Animations feel too fast/slow                     | Use the **Speed** menu in the player                                     |

## 7. Build status

All phases (0–7) are complete: engine, API, editor, animated player, result stage, photo upload, polish.
