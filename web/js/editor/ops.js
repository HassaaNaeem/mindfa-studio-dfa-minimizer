// Pure editing operations on the DFA JSON (same format as engine/model.py).
// Every function returns a NEW object and never mutates its input, which keeps undo/redo simple.
//
// Invariant kept by these ops: at most ONE transition entry per (from, to) pair;
// its `symbols` list holds every symbol on that arrow. Nondeterminism (one state,
// one symbol, two targets) is still representable, and the validator reports it.

export const emptyDfa = () => ({
  alphabet: [],
  states: [],
  start: null,
  finals: [],
  transitions: [],
});

const clone = (d) => JSON.parse(JSON.stringify(d));

export function nextLabel(dfa) {
  const used = new Set(dfa.states.map((s) => s.label));
  let i = 0;
  while (used.has(`q${i}`)) i++;
  return `q${i}`;
}

function nextId(dfa) {
  const used = new Set(dfa.states.map((s) => s.id));
  let i = dfa.states.length;
  while (used.has(`s${i}`)) i++;
  return `s${i}`;
}

export function addState(dfa, x, y) {
  const d = clone(dfa);
  const id = nextId(d);
  d.states.push({ id, label: nextLabel(d), x, y, trap: false });
  if (!d.start) d.start = id; // the first state becomes the start state
  return { dfa: d, id };
}

export function removeState(dfa, id) {
  const d = clone(dfa);
  d.states = d.states.filter((s) => s.id !== id);
  d.finals = d.finals.filter((f) => f !== id);
  d.transitions = d.transitions.filter((t) => t.from !== id && t.to !== id);
  if (d.start === id) d.start = null;
  if (Array.isArray(d.start)) d.start = d.start.filter((s) => s !== id);
  return d;
}

export function renameState(dfa, id, label) {
  const d = clone(dfa);
  const s = d.states.find((s) => s.id === id);
  if (s) s.label = label;
  return d;
}

export function moveState(dfa, id, x, y) {
  const d = clone(dfa);
  const s = d.states.find((s) => s.id === id);
  if (s) {
    s.x = Math.round(x);
    s.y = Math.round(y);
  }
  return d;
}

export function setStart(dfa, id) {
  const d = clone(dfa);
  d.start = id;
  return d;
}

export function toggleFinal(dfa, id) {
  const d = clone(dfa);
  d.finals = d.finals.includes(id)
    ? d.finals.filter((f) => f !== id)
    : [...d.finals, id];
  return d;
}

/** Symbols on the arrow from -> to ([] if no arrow). */
export function edgeSymbols(dfa, from, to) {
  return dfa.transitions
    .filter((t) => t.from === from && t.to === to)
    .flatMap((t) => t.symbols);
}

/** Replace the symbols on the arrow from -> to. An empty list deletes the arrow. */
export function setEdgeSymbols(dfa, from, to, symbols) {
  const d = clone(dfa);
  d.transitions = d.transitions.filter(
    (t) => !(t.from === from && t.to === to),
  );
  const uniq = [...new Set(symbols)].filter((s) => s !== undefined);
  if (uniq.length)
    d.transitions.push({ from, to, symbols: orderBy(uniq, d.alphabet) });
  return d;
}

/** Table edit: make δ(from, symbol) = to (or remove it when `to` is null). */
export function setTarget(dfa, from, symbol, to) {
  let d = clone(dfa);
  for (const t of d.transitions)
    if (t.from === from) t.symbols = t.symbols.filter((s) => s !== symbol);
  d.transitions = d.transitions.filter((t) => t.symbols.length > 0);
  if (to)
    d = setEdgeSymbols(d, from, to, [...edgeSymbols(d, from, to), symbol]);
  return d;
}

/** Targets of δ(from, symbol), as a list so nondeterminism stays visible. */
export function targetsOf(dfa, from, symbol) {
  return dfa.transitions
    .filter((t) => t.from === from && t.symbols.includes(symbol))
    .map((t) => t.to);
}

export function addSymbol(dfa, symbol) {
  const d = clone(dfa);
  if (!d.alphabet.includes(symbol)) d.alphabet.push(symbol);
  return d;
}

/** Remove a symbol from Σ AND from every arrow (arrows left with no symbol are deleted). */
export function removeSymbol(dfa, symbol) {
  const d = clone(dfa);
  d.alphabet = d.alphabet.filter((a) => a !== symbol);
  for (const t of d.transitions)
    t.symbols = t.symbols.filter((s) => s !== symbol);
  d.transitions = d.transitions.filter((t) => t.symbols.length > 0);
  return d;
}

export function symbolInUse(dfa, symbol) {
  return dfa.transitions.some((t) => t.symbols.includes(symbol));
}

/** Merge duplicate (from, to) entries, e.g. from imported JSON, so the canvas shows one arrow per pair. */
export function normalize(dfa) {
  const d = clone(dfa);
  d.states = (d.states || []).map((s) => ({
    trap: false,
    x: null,
    y: null,
    ...s,
    label: String(s.label ?? s.id),
  }));
  d.alphabet = (d.alphabet || []).map(String);
  d.finals = d.finals || [];
  if (d.start === undefined) d.start = null;
  const merged = new Map();
  for (const t of d.transitions || []) {
    const key = `${t.from}\u0000${t.to}`;
    const prev = merged.get(key);
    // keep duplicates of the same symbol visible to the validator (W02) by not deduplicating here
    merged.set(key, {
      from: t.from,
      to: t.to,
      symbols: [...(prev ? prev.symbols : []), ...t.symbols.map(String)],
    });
  }
  d.transitions = [...merged.values()];
  delete d.name;
  delete d.expected;
  return d;
}

function orderBy(symbols, alphabet) {
  const idx = (s) => {
    const i = alphabet.indexOf(s);
    return i === -1 ? Infinity : i;
  };
  return [...symbols].sort(
    (a, b) => idx(a) - idx(b) || String(a).localeCompare(String(b)),
  );
}
