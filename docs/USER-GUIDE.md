# MinDFA Studio: User Guide

MinDFA Studio takes a DFA, checks it, and shows how it is reduced to the smallest DFA that accepts the same language.

## The four stages

The bar at the top shows where you are: **1 Input → 2 Edit & Validate → 3 Minimize → 4 Result**.

### 1. Input: three ways to start

- **Start a new DFA**: opens an empty editor.
- **Try a sample**: 24 ready-made DFAs, each with a known answer. The first eight are easy/medium language examples (starts with a, ends with a, even number of a's, contains ab…), each drawn with a few redundant states so you can see them merge; the rest are textbook and tricky cases (unreachable states, dead states, an already-minimal DFA).
- **Upload a photo**: photograph or screenshot a DFA drawing (see below).
- You can also import a JSON file saved earlier.

### 2. Edit & Validate

- **Canvas tools** (left toolbar, or keys): Select `V`, Add state `N`, Add transition `T`, Set start `S`, Toggle final `F`, Auto-layout `L`, Delete `Del`, Undo/Redo `Ctrl+Z / Ctrl+Y`.
- To add a transition: choose the transition tool, click the source state, then the target, and tick the symbols. Click a state or an arrow to edit it in the side panel.
- The **transition table** is a second view of the same DFA; edit either one.
- **Σ (alphabet)**: add or remove symbols above the table.
- **Validation** runs as you work. Each problem says what is wrong, why it matters and how to fix it; click it to highlight the element. Many have a one-click fix (for example **Add trap state** for a missing transition).
- **Minimize** stays locked until the DFA is valid (no errors).

### 3. Minimize: the animated player

Every step is explained in words and animated. Use the buttons or the keyboard: `→` next, `←` back, `Space` play/pause, `Home`/`End` first/last, `R` replay the step.

The steps:

1. **Overview**: the DFA you gave.
2. **Trap state**: only if transitions are missing (a dead state is added so every state has every move).
3. **Reachability**: states that cannot be reached from the start are shown and removed.
4. **P₀**: split into final states (block A) and non-final states.
5. **Refinement rounds**: states in a block are compared by where each symbol sends them; blocks that disagree split. Click a split to see the **shortest string that tells two states apart** and watch both runs.
6. **Stable**: no block splits any more.
7. **Merge**: each block becomes one state.
8. **Result**.

Colors are always paired with letters (A, B, C…), so the player also works without color. The **Table-filling** tab shows the same answer computed a second, independent way.

### 4. Result

- Original and minimized DFA side by side, an old → new **state mapping** (hover to link them), and statistics.
- **String tester**: type a string (single-character alphabets: `abba`; longer symbols: separate with spaces; empty = ε). Both DFAs run it with animated tokens and must agree.
- **Check all strings**: runs every string up to a chosen length (max 5,000) through both DFAs.
- **Dead-state toggle**: hide the dead state for the textbook drawing.
- **Export**: PNG, SVG, JSON (re-importable), the step trace (.txt / .json), and JFLAP `.jff`.
- **Edit the minimal DFA** loads it back into the editor.

## Uploading a photo

1. Click **Upload a photo** (home page or the camera button in the editor).
2. Choose a PNG, JPG or WebP (up to 8 MB). Rotate it if needed and **drag on the image to crop** to just the diagram, then **Read the diagram**.
3. The draft opens in the editor with your photo faintly behind it. Anything the reader was unsure about is **outlined in orange** and listed in the bar above the canvas; click an item to inspect it.
4. Compare the draft with your drawing, fix anything wrong, then tick **I've checked this DFA against my drawing**. Minimize unlocks.

**For best results:** dark pen on plain white paper, good even light, photo taken straight on, cropped to the diagram. Draw states as closed circles and finals as double circles; draw the start arrow from empty space; write each label near the middle of its arrow (`a,b` for several symbols); keep arrows from running over other states' self-loops. Up to 20 states.

If Tesseract (text reading) is not installed, shapes and arrows are still found but names and symbols become placeholders (`q0, q1…`) for you to fill in.

## Presentation mode and help

- **Aa** button (top bar): larger text for projectors. It is remembered.
- **?** button or the `?` key: keyboard shortcuts.

## Common questions

- **Why can't I press Minimize?** The DFA has errors (see the status pill and the list), or a photo draft has not been checked yet.
- **Already minimal?** A banner explains this and offers the proof (a table showing why every pair of states is distinguishable).
- **My work disappeared?** Work is saved in the browser automatically; clearing browser data removes it. Export JSON to keep a copy.
