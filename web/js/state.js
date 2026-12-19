// Single app store: current DFA, undo/redo history, autosave, validation and result state.
// Any change to the DFA clears the minimization result (it would be stale).
import { emptyDfa, normalize } from "./editor/ops.js";

const SAVE_KEY = "mindfa.dfa.v1";
const HISTORY_LIMIT = 100;
const listeners = new Set();

let state = {
  stage: "input",
  dfa: emptyDfa(),
  issues: [], // from /api/validate
  valid: false,
  validating: false,
  result: null, // from /api/minimize (Phase 4)
  stale: false, // true when the DFA changed after a result was computed
  selection: null, // { kind: "node" | "edge", id }
  review: null, // draft read from a photo: { photo, confirmed, doubtStates, doubtEdges, ... }
};
let past = [];
let future = [];

function emit(change) {
  listeners.forEach((fn) => fn(state, change));
}

function save() {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(state.dfa));
  } catch {
    /* storage unavailable: ignore */
  }
}

export const store = {
  get: () => state,

  /** UI-only updates (stage, selection, validation status). Not recorded in history. */
  set(patch, change = "ui") {
    state = { ...state, ...patch };
    emit(change);
  },

  /** Replace the DFA as one undoable step. */
  commit(dfa, { record = true } = {}) {
    if (JSON.stringify(dfa) === JSON.stringify(state.dfa)) return;
    if (record) {
      past.push(state.dfa);
      if (past.length > HISTORY_LIMIT) past.shift();
      future = [];
    }
    state = {
      ...state,
      dfa,
      stale: !!state.result || state.stale,
      result: null,
    };
    save();
    emit("dfa");
  },

  /** Load a whole new DFA (sample, import, new). Undoable. */
  load(dfa) {
    this.commit(normalize(dfa));
    this.set({ selection: null }, "selection");
    if (state.review) this.set({ review: null }, "review"); // a new DFA ends any photo review
  },

  undo() {
    if (!past.length) return;
    future.push(state.dfa);
    state = { ...state, dfa: past.pop(), selection: null, result: null };
    save();
    emit("dfa");
  },

  redo() {
    if (!future.length) return;
    past.push(state.dfa);
    state = { ...state, dfa: future.pop(), selection: null, result: null };
    save();
    emit("dfa");
  },

  canUndo: () => past.length > 0,
  canRedo: () => future.length > 0,

  /** A DFA saved by an earlier visit, or null. */
  saved() {
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      const dfa = raw ? JSON.parse(raw) : null;
      return dfa && Array.isArray(dfa.states) && dfa.states.length
        ? normalize(dfa)
        : null;
    } catch {
      return null;
    }
  },

  subscribe(fn) {
    listeners.add(fn);
    return () => listeners.delete(fn);
  },
};
