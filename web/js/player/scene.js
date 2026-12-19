// Turns the engine result into what the graph should look like at each step.
// A "scene" is the static END state of a step; animations only travel between scenes.
// Everything here is read from the engine trace, so the picture can't disagree with the math.
import { layeredLayout } from "../editor/canvas.js";

const SUB = "₀₁₂₃₄₅₆₇₈₉";
export const sub = (n) =>
  String(n)
    .split("")
    .map((d) => SUB[+d])
    .join("");

function withPositions(dfa) {
  if (
    dfa.states.every((s) => typeof s.x === "number" && typeof s.y === "number")
  )
    return dfa;
  const pos = layeredLayout(dfa);
  return {
    ...dfa,
    states: dfa.states.map((s) => ({
      ...s,
      ...(typeof s.x === "number" ? {} : pos[s.id]),
    })),
  };
}

/** Lay the minimized DFA out cleanly (engine centroids can crowd), centred where the original's reachable part was. */
function placeMinimized(min, original, removed) {
  const pos = layeredLayout(min);
  const box = (pts) => {
    const xs = pts.map((p) => p.x),
      ys = pts.map((p) => p.y);
    return {
      x: (Math.min(...xs) + Math.max(...xs)) / 2,
      y: (Math.min(...ys) + Math.max(...ys)) / 2,
    };
  };
  const from = box(Object.values(pos));
  const to = box(original.states.filter((s) => !removed.includes(s.id)));
  return {
    ...min,
    states: min.states.map((s) => ({
      ...s,
      x: pos[s.id].x - from.x + to.x,
      y: pos[s.id].y - from.y + to.y,
    })),
  };
}

export function buildModel(result, dfa) {
  const original = withPositions(dfa);
  const steps = result.trace;
  const labels = {};
  original.states.forEach((s) => {
    labels[s.id] = s.label;
  });

  const delta = {}; // delta[q][a] = target (original DFA, valid so exactly one)
  for (const t of original.transitions)
    for (const a of t.symbols) (delta[t.from] ||= {})[a] = t.to;

  const idx = (kind) => steps.findIndex((s) => s.kind === kind);
  const reach = steps[idx("reachability")];
  const removed = reach ? reach.data.removed : [];
  const minimized = placeMinimized(result.minimized, original, removed);
  minimized.states.forEach((s) => {
    labels[s.id] = s.label;
  });
  const reachable = original.states
    .map((s) => s.id)
    .filter((id) => !removed.includes(id));

  return {
    result,
    steps,
    original,
    minimized,
    labels,
    delta,
    removed,
    reachable,
    alphabet: original.alphabet,
    reachIndex: idx("reachability"),
    mergeIndex: idx("merge"),
    finals: new Set(original.finals),
  };
}

/** The partition (block letter -> state ids) in force at the end of step i, or null before P0. */
export function partitionAt(model, i) {
  let part = null;
  for (let k = 0; k <= i; k++) {
    const s = model.steps[k];
    if (s.kind === "partition_p0") part = s.data.partition;
    else if (s.kind === "refine_round") part = s.data.after;
    else if (s.kind === "stable" || s.kind === "merge") part = s.data.partition;
  }
  return part;
}

export function sceneAt(model, i) {
  if (i < 0) return { graph: "original", hidden: [], blocks: {} };
  const kind = model.steps[i].kind;
  const graph =
    kind === "merge" || kind === "result" ? "minimized" : "original";
  const part = partitionAt(model, i);
  const blocks = {};
  if (part) {
    for (const [letter, members] of Object.entries(part)) {
      if (graph === "minimized") blocks[`m_${letter}`] = letter;
      else
        members.forEach((q) => {
          blocks[q] = letter;
        });
    }
  }
  const hidden =
    graph === "original" && model.reachIndex !== -1 && i >= model.reachIndex
      ? model.removed
      : [];
  return { graph, hidden, blocks, partition: part };
}

/** Table-filling marks are shown up to this round at step i (-1 = none yet). */
export function tfRoundAt(model, i) {
  const s = model.steps[i];
  if (!s) return -1;
  if (s.kind === "partition_p0") return 0;
  if (s.kind === "refine_round") return s.data.round;
  if (["stable", "merge", "result"].includes(s.kind)) return Infinity;
  return -1;
}

export function shortLabel(step) {
  switch (step.kind) {
    case "overview":
      return "Start";
    case "trap_state":
      return "Trap";
    case "reachability":
      return "Reach";
    case "partition_p0":
      return "P₀";
    case "refine_round":
      return `P${sub(step.data.round)}`;
    case "stable":
      return "Stable";
    case "merge":
      return "Merge";
    case "result":
      return "Result";
    default:
      return step.kind;
  }
}
