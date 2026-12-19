// Animated landing-page preview of DFA minimization.
// Self-contained (SVG + CSS transitions, no libraries) so it works offline.
//
// Demo DFA (verified by hand): Σ = {a, b}, start q0, F = {q3, q4}
//   q0 -a-> q1, q0 -b-> q2, q1 -a,b-> q3, q2 -a,b-> q4, q3/q4 loop on a,b, q5 -a,b-> q0 (q5 unreachable)
//   Language: strings of length >= 2.
//   P0 = {q3,q4} | {q0,q1,q2};  P1 = {q3,q4} | {q1,q2} | {q0};  P2 = P1 (stable).
//   Minimal DFA: 3 states.

const NS = "http://www.w3.org/2000/svg";
const R = 26;

const POS = {
  q0: [120, 160], q1: [280, 78], q2: [280, 242], q3: [440, 78], q4: [440, 242], q5: [120, 286],
};
const MERGED = { q0: [120, 160], q1: [280, 160], q2: [280, 160], q3: [440, 160], q4: [440, 160] };
const FINALS = new Set(["q3", "q4"]);

const ORIGINAL_EDGES = [
  ["q0", "q1", "a"], ["q0", "q2", "b"], ["q1", "q3", "a,b"], ["q2", "q4", "a,b"],
  ["q5", "q0", "a,b"], ["q3", "q3", "a,b", "up"], ["q4", "q4", "a,b", "down"],
];
const MIN_EDGES = [
  [[120, 160], [280, 160], "a,b"], [[280, 160], [440, 160], "a,b"], [[440, 160], [440, 160], "a,b", "up"],
];

const STEPS = [
  { title: "The original DFA", text: "6 states over {a, b}. It accepts every string of length 2 or more.", ms: 2600 },
  { title: "Step 1 · Remove unreachable states", text: "No path from q0 reaches q5, so it can never affect the language. It's removed.", ms: 2800 },
  { title: "Step 2 · Final vs. non-final (P₀)", text: "The empty string ε already separates them: A = {q3, q4} accept, B = {q0, q1, q2} reject.", ms: 3200 },
  { title: "Step 3 · Refine the groups (P₁)", text: "On 'a', q1 and q2 go to group A, but q0 goes to group B. So q0 splits off into group C.", ms: 3400 },
  { title: "Step 4 · Check again: stable", text: "Refining once more changes nothing, so states in the same group are equivalent.", ms: 2800 },
  { title: "Step 5 · Merge equivalent states", text: "{q1, q2} become one state, and {q3, q4} become one state.", ms: 3000 },
  { title: "Result: minimal DFA with 3 states", text: "Same language, half the states, and no smaller DFA exists.", ms: 3600 },
];

const el = (tag, attrs = {}, parent) => {
  const n = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
  if (parent) parent.appendChild(n);
  return n;
};

function edgeGeometry([x1, y1], [x2, y2], loop) {
  if (loop) {
    const s = loop === "up" ? -1 : 1;
    const d = `M ${x1 - 12} ${y1 + s * (R - 3)} C ${x1 - 34} ${y1 + s * 78}, ${x1 + 34} ${y1 + s * 78}, ${x1 + 12} ${y1 + s * (R - 1)}`;
    return { d, lx: x1, ly: y1 + s * 72 };
  }
  const dx = x2 - x1, dy = y2 - y1, len = Math.hypot(dx, dy);
  const ux = dx / len, uy = dy / len;
  const sx = x1 + ux * R, sy = y1 + uy * R, ex = x2 - ux * (R + 3), ey = y2 - uy * (R + 3);
  // label sits beside the midpoint, on the left of the direction of travel
  const lx = (sx + ex) / 2 + uy * 14, ly = (sy + ey) / 2 - ux * 14;
  return { d: `M ${sx} ${sy} L ${ex} ${ey}`, lx, ly };
}

function drawEdges(layer, list) {
  for (const [a, b, label, loop] of list) {
    const g = el("g", { class: "edge" }, layer);
    const { d, lx, ly } = edgeGeometry(a, b, loop);
    el("path", { d, "marker-end": "url(#demo-arrow)" }, g);
    el("text", { x: lx, y: ly, "dominant-baseline": "central" }, g).textContent = label;
  }
}

function buildSvg(host) {
  const svg = el("svg", { viewBox: "0 0 560 330", role: "img", "aria-label": "Animated example of DFA minimization" });
  const defs = el("defs", {}, svg);
  const m = el("marker", { id: "demo-arrow", viewBox: "0 0 10 10", refX: "8", refY: "5", markerWidth: "7", markerHeight: "7", orient: "auto-start-reverse" }, defs);
  el("path", { d: "M 0 0 L 10 5 L 0 10 z", fill: "var(--edge)" }, m);

  // start arrow
  const start = el("g", { class: "edge" }, svg);
  el("path", { d: `M 50 160 L ${120 - R - 3} 160`, "marker-end": "url(#demo-arrow)" }, start);
  el("text", { x: 62, y: 146 }, start).textContent = "start";

  const orig = el("g", { class: "layer" }, svg);
  drawEdges(orig, ORIGINAL_EDGES.map(([a, b, l, loop]) => [POS[a], POS[b], l, loop]));
  const min = el("g", { class: "layer hidden" }, svg);
  drawEdges(min, MIN_EDGES);

  const nodes = {};
  for (const id of Object.keys(POS)) {
    const g = el("g", { class: "st" }, svg);
    el("circle", { r: R }, g);
    if (FINALS.has(id)) el("circle", { r: R - 5, class: "ring" }, g);
    const label = el("text", {}, g);
    label.textContent = id;
    const tagG = el("g", { class: "tag-g", transform: `translate(${R - 4}, ${-R + 2})` }, g);
    const tagBg = el("circle", { r: 10, class: "tagbg" }, tagG);
    const tag = el("text", { class: "tag" }, tagG);
    nodes[id] = { g, label, tagBg, tag, circles: g.querySelectorAll("circle:not(.tagbg)") };
  }
  host.replaceChildren(svg);
  return { orig, min, nodes };
}

function place(node, [x, y]) { node.g.style.transform = `translate(${x}px, ${y}px)`; }

function setBlock(node, letter, cssVar) {
  node.circles.forEach((c) => {
    c.style.fill = cssVar ? `color-mix(in srgb, var(${cssVar}) 26%, white)` : "";
    c.style.stroke = cssVar ? `var(${cssVar})` : "";
  });
  if (letter) {
    node.tag.textContent = letter;
    node.tagBg.style.fill = `var(${cssVar})`;
    node.tag.style.fill = "var(--text)";
    node.g.classList.add("tagged");
  } else node.g.classList.remove("tagged");
}

export function initDemo(root) {
  const host = root.querySelector("[data-demo-svg]");
  const titleEl = root.querySelector("[data-demo-title]");
  const textEl = root.querySelector("[data-demo-text]");
  const bars = root.querySelector("[data-demo-steps]");
  let timer = null;
  let s;

  bars.replaceChildren(...STEPS.map(() => document.createElement("span")));

  const actions = [
    () => {},                                                      // 0 original
    () => s.nodes.q5.g.classList.add("faded"),                     // 1 unreachable
    () => {                                                        // 2 P0
      ["q3", "q4"].forEach((q) => setBlock(s.nodes[q], "A", "--block-a"));
      ["q0", "q1", "q2"].forEach((q) => setBlock(s.nodes[q], "B", "--block-b"));
    },
    () => {                                                        // 3 P1: q0 splits
      setBlock(s.nodes.q0, "C", "--block-c");
      s.nodes.q0.g.classList.add("pulse");
    },
    () => Object.keys(MERGED).forEach((q) => s.nodes[q].g.classList.add("pulse")), // 4 stable
    () => {                                                        // 5 merge
      s.nodes.q5.g.style.opacity = "0";
      s.orig.classList.add("hidden");
      for (const [q, p] of Object.entries(MERGED)) place(s.nodes[q], p);
      setTimeout(() => {
        s.nodes.q2.g.style.opacity = "0";
        s.nodes.q4.g.style.opacity = "0";
        s.nodes.q1.label.textContent = "q1,q2";
        s.nodes.q3.label.textContent = "q3,q4";
        s.nodes.q1.label.style.fontSize = "11.5px";
        s.nodes.q3.label.style.fontSize = "11.5px";
        s.min.classList.remove("hidden");
      }, 850);
    },
    () => {},                                                      // 6 result
  ];

  function show(i) {
    const step = STEPS[i];
    titleEl.textContent = step.title;
    textEl.textContent = step.text;
    [...bars.children].forEach((b, j) => {
      b.className = j < i ? "done" : j === i ? "now" : "";
      b.style.setProperty("--step-ms", `${step.ms}ms`);
    });
    Object.values(s.nodes).forEach((n) => n.g.classList.remove("pulse"));
    actions[i]();
    timer = setTimeout(() => (i + 1 < STEPS.length ? show(i + 1) : restart()), step.ms);
  }

  function restart() {
    clearTimeout(timer);
    s = buildSvg(host);
    for (const [q, p] of Object.entries(POS)) place(s.nodes[q], p);
    show(0);
  }

  root.querySelector("[data-demo-replay]")?.addEventListener("click", restart);
  restart();
  return { restart, stop: () => clearTimeout(timer) };
}
