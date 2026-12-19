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
6. [DFA JSON format](#6-dfa-json-format)
7. [Sample DFAs](#7-sample-dfas)
8. [Configuration](#8-configuration)
9. [Troubleshooting](#9-troubleshooting)
10. [Limitations](#10-limitations)

---

## 1. What it does

| Feature                        | Details                                                                                                                                                                                                                                                                                         |
| ------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Four ways to enter a DFA**   | Draw on a canvas, edit a transition table (both views stay in sync), pick one of 24 ready-made samples, or upload a photo of a DFA drawn on paper. JSON import and export are also supported.                                                                                                   |
| **Live validation**            | 16 coded checks (11 errors, 2 warnings, 3 notes). Each message says what is wrong, why it matters and how to fix it. A missing transition can be repaired with one click by adding a trap state. Minimization stays locked until the DFA is valid.                                              |
| **Animated step player**       | Overview, trap state, reachability, P₀ split, every refinement round, stable check and merge, each with a plain-language explanation. Blocks have colour-blind-safe colours and letter labels (A, B, C…). Click a split to see the shortest string that tells two states apart (the _witness_). |
| **Two algorithms, one answer** | Moore's partition refinement is the main method; the table-filling (Myhill–Nerode) method runs independently as a cross-check and has its own tab.                                                                                                                                              |
| **Automatic verification**     | Every result must pass four checks: both algorithms agree, the minimal DFA accepts the same language (product-automaton search), every pair of result states is distinguishable (so it is truly minimal), and both machines agree on a large set of test strings.                               |
| **Result stage**               | Original and minimal DFA side by side, old-to-new state mapping, statistics, a string tester that animates both runs, an "already minimal" proof, and a dead-state toggle.                                                                                                                      |
| **Exports**                    | PNG, SVG, JSON (re-importable), step trace (`.txt` / `.json`) and JFLAP `.jff` files.                                                                                                                                                                                                           |
| **Photo to DFA**               | OpenCV finds the circles, double rings and arrows; Tesseract (or optionally EasyOCR) reads the labels. The result is a _draft_: anything unsure is outlined in orange and you must confirm it before minimizing.                                                                                |
| **Presentation mode**          | Larger text and controls for projectors (button **Aa**), plus a keyboard help sheet (press `?`).                                                                                                                                                                                                |

|                                              |                                                 |
| -------------------------------------------- | ----------------------------------------------- |
| ![Player](docs/images/player-refinement.jpg) | ![Table filling](docs/images/table-filling.jpg) |
| _The player explains each split._            | _Table-filling cross-check._                    |
| ![Result](docs/images/result.jpg)            | ![Photo review](docs/images/photo-review.jpg)   |
| _Result stage with tester and exports._      | _A photographed DFA after reading._             |

Everything uses **free and open-source** software. There is no account and no paid service: the app runs on your own computer, and your work is autosaved in your browser.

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

| Requirement          | Needed for         | Notes                                                                                                                                                                                   |
| -------------------- | ------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Python 3.10+**     | Everything         | https://www.python.org/downloads/. On Windows tick **Add Python to PATH** during installation. Check with `python --version` (use `python3` on macOS / Linux if `python` is not found). |
| **Git**              | Getting the code   | https://git-scm.com/downloads (or download the repository as a ZIP from GitHub instead).                                                                                                |
| **A modern browser** | The app            | Chrome, Edge or Firefox.                                                                                                                                                                |
| **Tesseract OCR**    | Photo upload only  | Free. See below. The rest of the app works without it.                                                                                                                                  |
| Internet connection  | `pip install` only | The app runs fully offline once installed: Cytoscape.js and GSAP are bundled in `web/vendor/`.                                                                                          |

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

| System             | Command                      |
| ------------------ | ---------------------------- |
| Windows PowerShell | `.venv\Scripts\Activate.ps1` |
| Windows cmd        | `.venv\Scripts\activate.bat` |
| macOS / Linux      | `source .venv/bin/activate`  |

If PowerShell says _running scripts is disabled_, run this once in the same window, then activate again:

```powershell
Set-ExecutionPolicy -Scope Process -ExecutionPolicy Bypass
```

### 3.4 Install the Python packages

```bash
pip install -r requirements.txt
```

This installs everything the app needs. It is a one-time step and takes a minute or two.

### 3.5 Install Tesseract (only for "Upload a photo")

| System          | Install                                                                                                                                                                       |
| --------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Windows         | Download the installer from https://github.com/UB-Mannheim/tesseract/wiki and keep the default folder `C:\Program Files\Tesseract-OCR`. The app finds it there automatically. |
| macOS           | `brew install tesseract`                                                                                                                                                      |
| Ubuntu / Debian | `sudo apt install tesseract-ocr`                                                                                                                                              |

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

| Address                          | What it is                                                                 |
| -------------------------------- | -------------------------------------------------------------------------- |
| http://127.0.0.1:8000/           | The app                                                                    |
| http://127.0.0.1:8000/api/health | Shows whether the server is running and whether photo reading is available |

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

| Where    | Key                 | Action                               |
| -------- | ------------------- | ------------------------------------ |
| Editor   | `V` / `N` / `T`     | Select / add state / add transition  |
| Editor   | `S` / `F`           | Set start state / toggle final state |
| Editor   | `L`                 | Auto-layout                          |
| Editor   | `Del`               | Delete selection                     |
| Editor   | `Ctrl+Z` / `Ctrl+Y` | Undo / redo                          |
| Player   | `→` / `←`           | Next / previous step                 |
| Player   | `Space`             | Play / pause                         |
| Player   | `Home` / `End`      | First / last step                    |
| Player   | `R`                 | Replay the current step              |
| Anywhere | `?`                 | Show the keyboard help               |

For a longer walk-through see **[docs/USER-GUIDE.md](docs/USER-GUIDE.md)**.

### Photo upload tips

- Draw each state as a **closed circle** and a final state as **two nested circles**. Use a dark pen on plain white paper.
- Write names (`q0`, `q1`, …) inside the circles and the symbols next to the arrows. Draw a short arrow into the start state.
- Crop the photo to the diagram; the upload dialog lets you rotate and crop. Limits: PNG, JPG or WebP, at most 8 MB, at most 20 states.
- Always **review the draft**. Orange outlines mark anything the reader was unsure about, and Minimize stays locked until you tick _"I've checked this DFA against my drawing"_.

---

## 5. How the minimization works

A DFA is a 5-tuple **M = (Q, Σ, δ, q₀, F)**. Two states _p_ and _q_ are **equivalent** when, for every string _w_, the machine ends in a final state from _p_ exactly when it does from _q_. If some string treats them differently, that string is a **witness** and the states are **distinguishable**. By the Myhill–Nerode theorem, the classes of equivalent states are the states of the unique smallest DFA for the language.

The engine runs these stages in order and records each one as a step in a trace:

1. **Validate.** The DFA must be complete and deterministic, with a start state and a defined alphabet. A partial DFA can be completed with a trap state (a non-final state that loops to itself).
2. **Remove unreachable states** (breadth-first search from the start state).
3. **P₀ = { final states, non-final states }.** The final block is named **A**.
4. **Refine.** Two states stay together only if every symbol sends them into the same block. When a block splits, its largest part keeps the letter. Repeat until nothing splits.
5. **Merge** each block into one state, building the quotient DFA, and check that the new transition function is well defined.
6. **Verify** the result (see [What it does](#1-what-it-does)).

**Worked example** (`samples/landing_demo.json`: strings of length ≥ 2 over {a, b}). The DFA has six states; q5 is unreachable. After removing it, P₀ = {A = {q3, q4}, B = {q0, q1, q2}}. In B, q0 goes to B on both symbols, but q1 and q2 go to A, so q0 splits off as block C. The next check changes nothing, so the partition {q0}, {q1, q2}, {q3, q4} is stable. Merging gives **3 states and 6 transitions** (down from 6 states and 12).

---

## 6. DFA JSON format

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

---

## 7. Sample DFAs

`samples/` holds 24 ready-made DFAs. `01_` to `08_` are gentle starters (starts with, ends with, even or odd, contains); the rest are textbook and edge cases:

| Case                                                        | Sample                                                                     |
| ----------------------------------------------------------- | -------------------------------------------------------------------------- |
| Landing-page example (6 → 3, one unreachable state)         | `landing_demo`                                                             |
| Classic textbook example, unreachable state must be removed | `hopcroft_ullman`                                                          |
| Already minimal                                             | `already_minimal_ends_ab`, `08_even_a_and_even_b`, `long_refinement_chain` |
| Missing transitions (trap-state quick-fix)                  | `partial_starts_with_a`                                                    |
| Several dead states merge into one                          | `multiple_dead_states`                                                     |
| Empty language / all strings                                | `no_final_states`, `all_states_final`                                      |
| Unreachable states that look equivalent                     | `unreachable_looks_equivalent`, `only_start_reachable`                     |
| Single state                                                | `single_state_accepting`, `single_state_rejecting`                         |

The complete table with expected results is in [samples/README.md](samples/README.md).

---

## 8. Configuration

| Setting                                        | How                                           | Default                                   |
| ---------------------------------------------- | --------------------------------------------- | ----------------------------------------- |
| Port or host                                   | Edit `HOST` and `PORT` at the top of `run.py` | `127.0.0.1:8000`                          |
| Force Tesseract even when EasyOCR is installed | Environment variable `MINDFA_OCR=tesseract`   | EasyOCR if installed, otherwise Tesseract |

Setting an environment variable: PowerShell `$env:MINDFA_OCR="tesseract"`; macOS / Linux `export MINDFA_OCR=tesseract`.

Size limits: full per-state animation up to 15 states; up to 40 states with a summarized trace; photo upload up to 20 states. Beyond that the app explains the limit.

---

## 9. Troubleshooting

| Problem                                                     | Fix                                                                                                                                  |
| ----------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| `python` is not recognized                                  | Reinstall Python and tick **Add Python to PATH**, or try `py` (Windows) or `python3` (macOS / Linux).                                |
| `uvicorn is not installed`                                  | Activate the virtual environment, then run `pip install -r requirements.txt`.                                                        |
| PowerShell: "running scripts is disabled"                   | `Set-ExecutionPolicy -Scope Process -ExecutionPolicy Bypass`, then activate again.                                                   |
| `pip install` fails for `opencv-python-headless` or `numpy` | Use Python 3.10–3.13 and upgrade pip: `python -m pip install --upgrade pip`.                                                         |
| Page looks old after `git pull`                             | Hard-refresh with **Ctrl+F5**.                                                                                                       |
| Browser did not open                                        | Go to http://127.0.0.1:8000 yourself.                                                                                                |
| Port 8000 already in use                                    | Close the other copy of the app, or change `PORT` in `run.py`.                                                                       |
| "Image upload isn't available"                              | `pip install -r requirements.txt` (OpenCV), then restart.                                                                            |
| Photo upload works but names are `q0, q1…`                  | Tesseract is not found. Install it ([section 3.5](#35-install-tesseract-only-for-upload-a-photo)), restart, and check `/api/health`. |
| Top-right corner does not say "Engine ready"                | The server is not running or crashed: look at the terminal for the error.                                                            |
| My work disappeared                                         | Work is autosaved in the browser; clearing browser data removes it. Use **Export JSON** to keep a copy.                              |
| Animations feel too fast or slow                            | Use the **Speed** menu in the player.                                                                                                |

---

## 10. Limitations

- DFAs only: NFAs, pushdown automata and Turing machines are not minimized.
- Built for teaching-size DFAs (see the size limits in [Configuration](#8-configuration)), not for very large machines.
- Photo reading works best on clean drawings with a dark pen. Known hard cases (flagged for review, never silently guessed): an arc drawn straight over another state's self-loop, two arrows leaving from exactly the same point, and nearly parallel lines.
- Single-user local app: there is no login, sharing or server-side storage.

---
