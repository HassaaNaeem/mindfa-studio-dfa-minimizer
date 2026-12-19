// String tester logic: tokenizing input, running a DFA, and the exhaustive "all strings up to n" check.
// Pure functions (no DOM), so they are easy to reason about and test.

export const MAX_ANIMATED = 30;
export const MAX_EXHAUSTIVE = 5000;

/** Transition map delta[q][a] for any complete DFA in MinDFA's JSON format. */
export function deltaOf(dfa) {
  const d = {};
  for (const t of dfa.transitions)
    for (const a of t.symbols) (d[t.from] ||= {})[a] = t.to;
  return d;
}

/**
 * Split typed input into symbols of Σ.
 * Single-character alphabets: every non-space character is a symbol ("abba", "a b b a" both work).
 * Otherwise symbols must be separated by spaces or commas.
 * Returns { symbols } or { error, at } (at = index of the offending token).
 */
export function tokenize(text, alphabet) {
  const sigma = new Set(alphabet);
  const singleChar = alphabet.every((a) => [...a].length === 1);
  const raw = text.trim();
  if (raw === "" || raw === "ε") return { symbols: [] };
  const tokens = singleChar
    ? [...raw.replace(/[\s,]+/g, "")]
    : raw.split(/[\s,]+/).filter(Boolean);
  for (let i = 0; i < tokens.length; i++) {
    if (!sigma.has(tokens[i])) {
      return {
        error:
          `'${tokens[i]}' (symbol ${i + 1}) is not in Σ = {${alphabet.join(", ")}}.` +
          (singleChar ? "" : " Separate symbols with spaces or commas."),
        at: i,
        tokens,
      };
    }
  }
  return { symbols: tokens };
}

/** Run a DFA: returns the visited states (length = symbols + 1) and whether it accepts. */
export function run(dfa, delta, symbols) {
  const path = [dfa.start];
  let q = dfa.start;
  for (const a of symbols) {
    q = delta[q][a];
    path.push(q);
  }
  return { path, accepted: dfa.finals.includes(q) };
}

/** Largest n such that all strings of length 0..n number at most MAX_EXHAUSTIVE. */
export function maxLengthFor(alphabetSize) {
  let n = 0,
    total = 1,
    pow = 1;
  while (n < 20) {
    pow *= alphabetSize;
    if (total + pow > MAX_EXHAUSTIVE) break;
    total += pow;
    n++;
  }
  return n;
}

export function countUpTo(k, n) {
  let total = 0,
    pow = 1;
  for (let i = 0; i <= n; i++) {
    total += pow;
    pow *= k;
  }
  return total;
}

/** Run every string of length 0..n on both DFAs. */
export function exhaustive(a, da, b, db, alphabet, n) {
  let checked = 0,
    accepted = 0;
  const examples = [];
  let mismatch = null;
  // breadth-first over (string, stateA, stateB) so strings come out shortest first
  let layer = [{ w: [], qa: a.start, qb: b.start }];
  const fa = new Set(a.finals),
    fb = new Set(b.finals);
  for (let len = 0; len <= n && !mismatch; len++) {
    const next = [];
    for (const { w, qa, qb } of layer) {
      checked++;
      const accA = fa.has(qa),
        accB = fb.has(qb);
      if (accA !== accB) {
        mismatch = { w, accA, accB };
        break;
      }
      if (accA) {
        accepted++;
        if (examples.length < 8) examples.push(w);
      }
      if (len < n)
        for (const s of alphabet)
          next.push({ w: [...w, s], qa: da[qa][s], qb: db[qb][s] });
    }
    layer = next;
  }
  return { checked, accepted, examples, mismatch };
}

/** States from which no final state can be reached (dead states). */
export function deadStates(dfa) {
  const back = {};
  for (const t of dfa.transitions) (back[t.to] ||= new Set()).add(t.from);
  const alive = new Set(dfa.finals);
  const queue = [...dfa.finals];
  while (queue.length) {
    const q = queue.shift();
    for (const p of back[q] || [])
      if (!alive.has(p)) {
        alive.add(p);
        queue.push(p);
      }
  }
  return dfa.states.map((s) => s.id).filter((id) => !alive.has(id));
}

export const showWord = (symbols, alphabet) => {
  if (!symbols.length) return "ε";
  return alphabet.every((a) => [...a].length === 1)
    ? symbols.join("")
    : symbols.join(" ");
};
