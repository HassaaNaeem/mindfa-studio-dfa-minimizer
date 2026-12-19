# MinDFA Studio

**An interactive, step-by-step visualizer for DFA minimization.**
Draw, type or photograph a Deterministic Finite Automaton, then watch it shrink to the smallest equivalent DFA, one animated and explained step at a time. Every answer is proved correct before it is shown.

![Editor](docs/images/editor.jpg)

---

## Table of contents

1. [What it does](#1-what-it-does)
2. [Quick start](#2-quick-start)
3. [Detailed setup](#3-detailed-setup)
4. [Using the app](#4-using-the-app)
5. [How the minimization works](#5-how-the-minimization-works)
6. [Command-line tool](#6-command-line-tool)
7. [REST API](#7-rest-api)
8. [DFA JSON format](#8-dfa-json-format)
9. [Sample DFAs](#9-sample-dfas)
10. [Testing](#10-testing)
11. [Project structure](#11-project-structure)
12. [Architecture](#12-architecture)
13. [Configuration](#13-configuration)
14. [Troubleshooting](#14-troubleshooting)
15. [Limitations](#15-limitations)
16. [Tech stack and references](#16-tech-stack-and-references)
17. [Contributing and license](#17-contributing-and-license)

---

## 1. What it does

| Feature | Details |
|---|---|
| **Four ways to enter a DFA** | Draw on a canvas, edit a transition table (both views stay in sync), pick one of 24 ready-made samples, or upload a photo of a DFA drawn on paper. JSON import and export are also supported. |
| **Live validation** | 16 coded checks (11 errors, 2 warnings, 3 notes). Each message says what is wrong, why it matters and how to fix it. A missing transition can be repaired with one click by adding a trap state. Minimization stays locked until the DFA is valid. |
| **Animated step player** | Overview, trap state, reachability, P₀ split, every refinement round, stable check and merge, each with a plain-language explanation. Blocks have colour-blind-safe colours and letter labels (A, B, C…). Click a split to see the shortest string that tells two states apart (the *witness*). |
| **Two algorithms, one answer** | Moore's partition refinement is the main method; the table-filling (Myhill–Nerode) method runs independently as a cross-check and has its own tab. |
| **Automatic verification** | Every result must pass four checks: both algorithms agree, the minimal DFA accepts the same language (product-automaton search), every pair of result states is distinguishable (so it is truly minimal), and both machines agree on a large set of test strings. |
| **Result stage** | Original and minimal DFA side by side, old-to-new state mapping, statistics, a string tester that animates both runs, an "already minimal" proof, and a dead-state toggle. |
| **Exports** | PNG, SVG, JSON (re-importable), step trace (`.txt` / `.json`) and JFLAP `.jff` files. |
| **Photo to DFA** | OpenCV finds the circles, double rings and arrows; Tesseract (or optionally EasyOCR) reads the labels. The result is a *draft*: anything unsure is outlined in orange and you must confirm it before minimizing. |
| **Presentation mode** | Larger text and controls for projectors (button **Aa**), plus a keyboard help sheet (press `?`). |

| | |
|---|---|
| ![Player](docs/images/player-refinement.jpg) | ![Table filling](docs/images/table-filling.jpg) |
| *The player explains each split.* | *Table-filling cross-check.* |
| ![Result](docs/images/result.jpg) | ![Photo review](docs/images/photo-review.jpg) |
| *Result stage with tester and exports.* | *A photographed DFA after reading.* |

Everything uses **free and open-source** software. There is no database, no account and no paid service: it is a single-user app that runs on your own computer, and your work is autosaved in your browser.

---

## 2. Quick start

You need **Python 3.10 or newer** and **Git**. Then:

```bash
git clone https://github.com/<your-username>/<your-repo>.git
cd <your-repo>

python -m venv .venv
# Windows (PowerShell):   .venv\Scripts\Activate.ps1
# Windows (cmd):          .venv\Scripts\activate.bat
# macOS / Linux:          source .venv/bin/activate

pip install -r requirements.txt
python run.py
```

Your browser opens at **http://127.0.0.1:8000**. The top-right corner should say **Engine ready**. Choose **Try a sample**, open `landing_demo`, press **Minimize**, and press `→` to step through.

> Replace `<your-username>/<your-repo>` with the address of your GitHub repository.
> The folder that contains `run.py` must be your current folder when you run the commands.
> "Upload a photo" additionally needs the free Tesseract program; see [Detailed setup](#3-detailed-setup).

---

## 3. Detailed setup

### 3.1 Requirements

| Requirement | Needed for | Notes |
|---|---|---|
| **Python 3.10+** | Everything | https://www.python.org/downloads/. On Windows tick **Add Python to PATH** during installation. Check with `python --version` (use `python3` on macOS / Linux if `python` is not found). |
| **Git** | Getting the code | https://git-scm.com/downloads (or download the repository as a ZIP from GitHub instead). |
| **A modern browser** | The app | Chrome, Edge or Firefox. |
| **Tesseract OCR** | Photo upload only | Free. See below. The rest of the app works without it. |
| Internet connection | `pip install` only | The app runs fully offline once installed: Cytoscape.js and GSAP are bundled in `web/vendor/`. |

### 3.2 Get the code

```bash
git clone https://github.com/<your-username>/<your-repo>.git
cd <your-repo>
```

No Git? On the repository page choose **Code → Download ZIP**, extract it and open a terminal in the extracted folder.

### 3.3 Create a virtual environment (recommended)

A virtual environment keeps this project's packages separate from the rest of your computer.

```bash
python -m venv .venv
```

Activate it (do this in every new terminal before running the app):

| System | Command |
|---|---|
| Windows PowerShell | `.venv\Scripts\Activate.ps1` |
| Windows cmd | `.venv\Scripts\activate.bat` |
| macOS / Linux | `source .venv/bin/activate` |

If PowerShell says *running scripts is disabled*, run this once in the same window, then activate again:

```powershell
Set-ExecutionPolicy -Scope Process -ExecutionPolicy Bypass
```

### 3.4 Install the Python packages

```bash
pip install -r requirements.txt
```

This installs FastAPI, Uvicorn, NetworkX, OpenCV (headless), NumPy, Pillow, pytesseract, pytest, Hypothesis and httpx.

### 3.5 Install Tesseract (only for "Upload a photo")

| System | Install |
|---|---|
| Windows | Download the installer from https://github.com/UB-Mannheim/tesseract/wiki and keep the default folder `C:\Program Files\Tesseract-OCR`. The app finds it there automatically. |
| macOS | `brew install tesseract` |
| Ubuntu / Debian | `sudo apt install tesseract-ocr` |

Restart the app afterwards. To confirm it is found, open http://127.0.0.1:8000/api/health and look for `"recognition": {"available": true, "ocr": "tesseract"}`.

Without Tesseract the app still finds circles and arrows in a photo, but state names and symbols become placeholders (`q0`, `q1`, …) with a note telling you so.

### 3.6 Optional: better handwriting recognition

```bash
pip install -r requirements-ocr.txt
```

This installs **EasyOCR**, which pulls in PyTorch (a download of over 1 GB). If it is installed, the app uses it automatically; if not, it uses Tesseract. Set `MINDFA_OCR=tesseract` to force Tesseract even when EasyOCR is installed.

### 3.7 Run

```bash
python run.py
```

This starts the server on `127.0.0.1:8000` and opens your browser. Stop it with `Ctrl+C` in the terminal.

| Address | What it is |
|---|---|
| http://127.0.0.1:8000/ | The app |
| http://127.0.0.1:8000/docs | Interactive API documentation (Swagger UI) |
| http://127.0.0.1:8000/api/health | Server status and whether image recognition is available |

### 3.8 Updating later

```bash
git pull
pip install -r requirements.txt
```

Then press **Ctrl+F5** in the browser to bypass the cached page.

---

## 4. Using the app

The bar at the top shows the four stages: **1 Input → 2 Edit & Validate → 3 Minimize → 4 Result**.

1. **Input.** Start a new DFA, try a sample, upload a photo, or import a JSON file.
2. **Edit and validate.** Fix any problems the validator lists (many have a one-click fix). **Minimize** unlocks when there are no errors.
3. **Minimize.** Watch the animated steps. Use the buttons or the keyboard.
4. **Result.** Compare the original and minimal DFAs, test strings on both, and export.

### Keyboard shortcuts

| Where | Key | Action |
|---|---|---|
| Editor | `V` / `N` / `T` | Select / add state / add transition |
| Editor | `S` / `F` | Set start state / toggle final state |
| Editor | `L` | Auto-layout |
| Editor | `Del` | Delete selection |
| Editor | `Ctrl+Z` / `Ctrl+Y` | Undo / redo |
| Player | `→` / `←` | Next / previous step |
| Player | `Space` | Play / pause |
| Player | `Home` / `End` | First / last step |
| Player | `R` | Replay the current step |
| Anywhere | `?` | Show the keyboard help |

For a longer walk-through see **[docs/USER-GUIDE.md](docs/USER-GUIDE.md)**. For presenting the project see **[docs/DEMO-SCRIPT.md](docs/DEMO-SCRIPT.md)**.

### Photo upload tips

- Draw each state as a **closed circle** and a final state as **two nested circles**. Use a dark pen on plain white paper.
- Write names (`q0`, `q1`, …) inside the circles and the symbols next to the arrows. Draw a short arrow into the start state.
- Crop the photo to the diagram; the upload dialog lets you rotate and crop. Limits: PNG, JPG or WebP, at most 8 MB, at most 20 states.
- Always **review the draft**. Orange outlines mark anything the reader was unsure about, and Minimize stays locked until you tick *"I've checked this DFA against my drawing"*.

---

## 5. How the minimization works

A DFA is a 5-tuple **M = (Q, Σ, δ, q₀, F)**. Two states *p* and *q* are **equivalent** when, for every string *w*, the machine ends in a final state from *p* exactly when it does from *q*. If some string treats them differently, that string is a **witness** and the states are **distinguishable**. By the Myhill–Nerode theorem, the classes of equivalent states are the states of the unique smallest DFA for the language.

The engine runs these stages in order and records each one as a step in a trace:

1. **Validate.** The DFA must be complete and deterministic, with a start state and a defined alphabet. A partial DFA can be completed with a trap state (a non-final state that loops to itself).
2. **Remove unreachable states** (breadth-first search from the start state).
3. **P₀ = { final states, non-final states }.** The final block is named **A**.
4. **Refine.** Two states stay together only if every symbol sends them into the same block. When a block splits, its largest part keeps the letter. Repeat until nothing splits.
5. **Merge** each block into one state, building the quotient DFA, and check that the new transition function is well defined.
6. **Verify** the result (see [What it does](#1-what-it-does)).

**Worked example** (`samples/landing_demo.json`: strings of length ≥ 2 over {a, b}). The DFA has six states; q5 is unreachable. After removing it, P₀ = {A = {q3, q4}, B = {q0, q1, q2}}. In B, q0 goes to B on both symbols, but q1 and q2 go to A, so q0 splits off as block C. The next check changes nothing, so the partition {q0}, {q1, q2}, {q3, q4} is stable. Merging gives **3 states and 6 transitions** (down from 6 states and 12).

Running time: Moore's method is O(k·n²) for n states and k symbols. Hopcroft's O(k·n·log n) algorithm is faster but is not used because its worklist order is hard to animate.

---

## 6. Command-line tool

The engine also works without the web app:

```bash
python -m engine minimize samples/hopcroft_ullman.json   # full step-by-step trace and result
python -m engine validate samples/partial_starts_with_a.json   # list validation problems
```

---

## 7. REST API

The server (FastAPI) serves the web app and a small JSON API. Full interactive documentation is at `/docs` while the app is running.

| Method and path | Purpose |
|---|---|
| `GET /api/health` | Server status, version, whether image recognition is available |
| `POST /api/validate` | DFA JSON → `{ valid, issues }` |
| `POST /api/minimize` | DFA JSON → full result and step trace, or `status: "invalid"` with the issues |
| `POST /api/quickfix/trap` | DFA JSON → the same DFA completed with a trap state |
| `GET /api/samples` | List of sample DFAs |
| `GET /api/samples/{id}` | One sample DFA |
| `POST /api/recognize` | Image upload (PNG / JPG / WebP, ≤ 8 MB) → draft DFA and a list of items to review |

Example:

```bash
curl -s -X POST http://127.0.0.1:8000/api/minimize \
     -H "Content-Type: application/json" \
     --data @samples/landing_demo.json
```

> On Windows PowerShell use `curl.exe` (plain `curl` is an alias for another command), or simply use the `/docs` page.

---

## 8. DFA JSON format

```json
{
  "name": "Strings of length >= 2",
  "alphabet": ["a", "b"],
  "states": [
    { "id": "q0", "label": "q0" },
    { "id": "q1", "label": "q1" }
  ],
  "start": "q0",
  "finals": ["q1"],
  "transitions": [
    { "from": "q0", "to": "q1", "symbols": ["a", "b"] },
    { "from": "q1", "to": "q1", "symbols": ["a", "b"] }
  ]
}
```

- `alphabet` is explicit. Symbols are single tokens; one transition may carry several symbols.
- State `id`s must be unique and non-empty. Optional `x` and `y` give canvas positions.
- Files in `samples/` also contain an `expected` block with the hand-verified answer; the app ignores it, and the tests check the engine against it.

---

## 9. Sample DFAs

`samples/` holds 24 DFAs with known answers. `01_` to `08_` are gentle starters (starts with, ends with, even or odd, contains); the rest are textbook and edge cases:

| Case | Sample |
|---|---|
| Landing-page example (6 → 3, one unreachable state) | `landing_demo` |
| Classic textbook example, unreachable state must be removed | `hopcroft_ullman` |
| Already minimal | `already_minimal_ends_ab`, `08_even_a_and_even_b`, `long_refinement_chain` |
| Missing transitions (trap-state quick-fix) | `partial_starts_with_a` |
| Several dead states merge into one | `multiple_dead_states` |
| Empty language / all strings | `no_final_states`, `all_states_final` |
| Unreachable states that look equivalent | `unreachable_looks_equivalent`, `only_start_reachable` |
| Single state | `single_state_accepting`, `single_state_rejecting` |

The complete table with expected results is in [samples/README.md](samples/README.md).

---

## 10. Testing

```bash
pytest -q
```

About 130 tests run (`pytest` reports a few as skipped if optional parts such as Tesseract are missing). They cover:

- **Random testing:** thousands of seeded random DFAs checked against a brute-force oracle that shares no code with the engine (`tests/oracle.py`).
- **Property tests** with Hypothesis (1,500 examples per property).
- **All 24 samples** against their expected answers.
- **The validator** (every error, warning and note code), **the API** and **the photo reader**.

```bash
python tests/eval_recognition.py   # accuracy report for the photo reader on generated drawings
```

---

## 11. Project structure

```
mindfa-studio/
├── run.py                    # one-command start (server + browser)
├── requirements.txt          # Python dependencies (free / open source)
├── requirements-ocr.txt      # optional: EasyOCR
├── engine/                   # pure DFA logic, no web code: the single source of truth
│   ├── model.py              #   DFA and Table data classes, JSON
│   ├── validator.py          #   16 coded checks (E01–E11, W01–W02, I01–I03)
│   ├── transforms.py         #   trap state, reachability, unreachable removal
│   ├── moore.py              #   partition refinement (primary algorithm)
│   ├── table_filling.py      #   Myhill–Nerode pair marking (cross-check)
│   ├── construct.py          #   quotient (minimal) DFA
│   ├── verify.py             #   language equality, minimality, canonical form
│   ├── trace.py              #   the step trace the browser replays
│   ├── pipeline.py           #   minimize(): runs everything in order
│   └── __main__.py           #   command-line tool
├── api/
│   ├── main.py               # FastAPI app (serves web/ and /api/*)
│   └── service.py            # request handling
├── recognize/                # photo → draft DFA
│   ├── vision.py             #   OpenCV: circles, arrows, labels
│   └── ocr.py                #   Tesseract / EasyOCR
├── web/                      # the single-page app: plain HTML, CSS, JavaScript (no build step)
│   ├── index.html
│   ├── css/                  #   theme.css (colours, sizes, timing), app/editor/player/result.css
│   ├── js/
│   │   ├── app.js, api.js, state.js, ui.js, samples.js, help.js, demo.js
│   │   ├── edge-routing.js   #   keeps arrows from hiding behind states
│   │   ├── editor/           #   canvas, transition table, validation panel
│   │   ├── player/           #   animated minimization player (GSAP)
│   │   ├── result/           #   comparison, string tester, exports
│   │   └── upload/           #   photo upload, rotate / crop, review
│   └── vendor/               #   bundled Cytoscape.js and GSAP (works offline)
├── samples/                  # 24 DFAs with hand-verified answers
├── tests/                    # pytest suite and brute-force oracle
└── docs/                     # USER-GUIDE.md, DEMO-SCRIPT.md, images
```

---

## 12. Architecture

```
 Browser (plain JS)                FastAPI (api/)              Python engine (engine/)
 ┌──────────────────────┐  JSON   ┌──────────────────┐  DFA   ┌──────────────────────┐
 │ Editor  (Cytoscape)  │ ──────► │ /api/validate    │ ─────► │ validator            │
 │ Player  (GSAP)       │         │ /api/minimize    │        │ transforms           │
 │ Result  (tester,     │ ◄────── │ /api/quickfix/…  │ ◄───── │ moore + table_filling│
 │         exports)     │  trace  │ /api/recognize ──┼──┐     │ construct, verify    │
 └──────────────────────┘         └──────────────────┘  │     │ trace                │
                                                        ▼     └──────────────────────┘
                                              recognize/ (OpenCV + OCR)
```

**Key design rule: the browser only replays what the engine computed.** The engine returns an ordered step trace; the player draws it. The animation therefore cannot disagree with the mathematics, and moving back or jumping to a step simply redraws that step.

---

## 13. Configuration

| Setting | How | Default |
|---|---|---|
| Port or host | Edit `HOST` and `PORT` at the top of `run.py`, or run `uvicorn api.main:app --port 8010` | `127.0.0.1:8000` |
| Force Tesseract even when EasyOCR is installed | Environment variable `MINDFA_OCR=tesseract` | EasyOCR if installed, otherwise Tesseract |
| Development with auto-reload | `uvicorn api.main:app --reload` | off |
| Theme (colours, sizes, animation timing) | `web/css/theme.css` | – |

Setting an environment variable: PowerShell `$env:MINDFA_OCR="tesseract"`; macOS / Linux `export MINDFA_OCR=tesseract`.

Size limits: full per-state animation up to 15 states; up to 40 states with a summarized trace; photo upload up to 20 states. Beyond that the app explains the limit.

---

## 14. Troubleshooting

| Problem | Fix |
|---|---|
| `python` is not recognized | Reinstall Python and tick **Add Python to PATH**, or try `py` (Windows) or `python3` (macOS / Linux). |
| `uvicorn is not installed` | Activate the virtual environment, then run `pip install -r requirements.txt`. |
| PowerShell: "running scripts is disabled" | `Set-ExecutionPolicy -Scope Process -ExecutionPolicy Bypass`, then activate again. |
| `pip install` fails for `opencv-python-headless` or `numpy` | Use Python 3.10–3.13 and upgrade pip: `python -m pip install --upgrade pip`. |
| Page looks old after `git pull` | Hard-refresh with **Ctrl+F5**. |
| Browser did not open | Go to http://127.0.0.1:8000 yourself. |
| Port 8000 already in use | Close the other copy of the app, or change `PORT` in `run.py`. |
| "Image upload isn't available" | `pip install -r requirements.txt` (OpenCV), then restart. |
| Photo upload works but names are `q0, q1…` | Tesseract is not found. Install it ([section 3.5](#35-install-tesseract-only-for-upload-a-photo)), restart, and check `/api/health`. |
| Top-right corner does not say "Engine ready" | The server is not running or crashed: look at the terminal for the error. |
| My work disappeared | Work is autosaved in the browser; clearing browser data removes it. Use **Export JSON** to keep a copy. |
| Animations feel too fast or slow | Use the **Speed** menu in the player. |

---

## 15. Limitations

- DFAs only: NFAs, pushdown automata and Turing machines are not minimized (an NFA-to-DFA view is a possible extension).
- Moore's method is O(k·n²); very large DFAs would need Hopcroft's algorithm.
- Photo reading works best on clean drawings with a dark pen. Known hard cases (flagged for review, never silently guessed): an arc drawn straight over another state's self-loop, two arrows leaving from exactly the same point, and nearly parallel lines.
- Single-user local app: there is no login, sharing or server-side storage.

---

## 16. Tech stack and references

**Stack (all free / open source):** Python 3 · [FastAPI](https://fastapi.tiangolo.com/) · [Uvicorn](https://www.uvicorn.org/) · HTML, CSS and JavaScript (no build step) · [Cytoscape.js](https://js.cytoscape.org/) · [GSAP](https://gsap.com/) · [OpenCV](https://opencv.org/) · [Tesseract OCR](https://github.com/tesseract-ocr/tesseract) (optional EasyOCR) · [NetworkX](https://networkx.org/) · [pytest](https://pytest.org/) · [Hypothesis](https://hypothesis.readthedocs.io/).

**Theory:**

1. E. F. Moore. 1956. Gedanken-experiments on sequential machines. In *Automata Studies*, Princeton University Press, 129–153.
2. J. E. Hopcroft. 1971. An n log n algorithm for minimizing states in a finite automaton. In *Theory of Machines and Computations*, Academic Press, 189–196.
3. A. Nerode. 1958. Linear automaton transformations. *Proc. Amer. Math. Soc.* 9, 4, 541–544. https://doi.org/10.1090/S0002-9939-1958-0135681-9
4. J. E. Hopcroft, R. Motwani, and J. D. Ullman. 2006. *Introduction to Automata Theory, Languages, and Computation* (3rd ed.). Pearson/Addison-Wesley.
5. M. Sipser. 2013. *Introduction to the Theory of Computation* (3rd ed.). Cengage Learning.

---

## 17. Contributing and license

Fork the repository, create a branch, make your change, run `pytest -q`, and open a pull request. Please keep the engine free of web code and the browser free of its own minimization logic, so that the app and the mathematics stay in agreement.

No license file is included yet. Until one is added, all rights are reserved by the authors; if you want others to reuse the code, add a `LICENSE` file (for example MIT) to the repository root.