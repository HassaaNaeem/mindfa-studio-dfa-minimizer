// Cytoscape.js canvas: draws the DFA and reports user gestures.
// It never edits the DFA itself; editor.js turns gestures into ops + store commits.
//
// Drawing conventions: single circle = state, double circle = final state,
// arrow from nowhere = start state, one arrow per (from, to) labelled "a, b",
// dashed grey circle = trap state.

import { classifyAndRoute } from "../edge-routing.js";

const START_ANCHOR = "__start";
const START_EDGE = "__start_edge";
const R = 27; // node radius in model units

function cssVar(name, fallback) {
  const v = getComputedStyle(document.documentElement)
    .getPropertyValue(name)
    .trim();
  return v || fallback;
}

function styles() {
  const c = {
    text: cssVar("--text", "#171a23"),
    muted: cssVar("--text-muted", "#5d6475"),
    stroke: cssVar("--state-stroke", "#2b3040"),
    edge: cssVar("--edge", "#6b7385"),
    accent: cssVar("--accent", "#4f46e5"),
    error: cssVar("--error", "#dc2626"),
    warning: cssVar("--warning", "#d97706"),
    surface2: cssVar("--surface-2", "#f1f3f9"),
    font: cssVar("--font", "system-ui, sans-serif"),
    mono: cssVar("--font-mono", "monospace"),
  };
  return [
    {
      selector: "node",
      style: {
        width: 2 * R,
        height: 2 * R,
        "background-color": "#fff",
        "border-width": 2.5,
        "border-color": c.stroke,
        label: "data(label)",
        "text-valign": "center",
        "text-halign": "center",
        "font-family": c.font,
        "font-size": 15,
        "font-weight": 600,
        color: c.text,
        "text-max-width": 2 * R - 6,
        "text-wrap": "ellipsis",
        "transition-property":
          "border-color, background-color, underlay-opacity",
        "transition-duration": "180ms",
      },
    },
    {
      selector: "node.final",
      style: { "border-style": "double", "border-width": 7 },
    },
    {
      selector: "node.trap",
      style: {
        "background-color": c.surface2,
        "border-style": "dashed",
        color: c.muted,
      },
    },
    {
      selector: "node:selected",
      style: {
        "border-color": c.accent,
        "underlay-color": c.accent,
        "underlay-opacity": 0.16,
        "underlay-padding": 7,
        "underlay-shape": "ellipse",
      },
    },
    {
      selector: "node.pending",
      style: {
        "border-color": c.accent,
        "underlay-color": c.accent,
        "underlay-opacity": 0.28,
        "underlay-padding": 10,
        "underlay-shape": "ellipse",
      },
    },
    {
      selector: "node.hl",
      style: {
        "border-color": c.error,
        "underlay-color": c.error,
        "underlay-opacity": 0.2,
        "underlay-padding": 9,
        "underlay-shape": "ellipse",
      },
    },
    {
      selector: "edge",
      style: {
        "curve-style": "bezier",
        "control-point-step-size": 56,
        width: 2,
        "line-color": c.edge,
        "target-arrow-shape": "triangle",
        "target-arrow-color": c.edge,
        "arrow-scale": 1.15,
        label: "data(label)",
        "font-family": c.mono,
        "font-size": 13,
        "font-weight": 600,
        color: c.muted,
        "text-background-color": "#fff",
        "text-background-opacity": 1,
        "text-background-padding": 3,
        "text-background-shape": "roundrectangle",
        "loop-direction": "0deg",
        "loop-sweep": "-50deg",
        "control-point-distance": 60,
      },
    },
    {
      selector: "edge.arc",
      style: {
        "curve-style": "unbundled-bezier",
        "control-point-distances": -70,
        "control-point-weights": 0.5,
      },
    },
    {
      selector: "edge:selected",
      style: {
        "line-color": c.accent,
        "target-arrow-color": c.accent,
        width: 3,
        color: c.accent,
      },
    },
    {
      selector: "node.doubt",
      style: {
        "border-color": c.warning,
        "underlay-color": c.warning,
        "underlay-opacity": 0.28,
        "underlay-padding": 9,
        "underlay-shape": "ellipse",
      },
    },
    {
      selector: "edge.doubt",
      style: {
        "line-color": c.warning,
        "target-arrow-color": c.warning,
        color: c.warning,
        width: 3,
        "underlay-color": c.warning,
        "underlay-opacity": 0.22,
        "underlay-padding": 5,
      },
    },
    {
      selector: "edge.hl",
      style: {
        "line-color": c.error,
        "target-arrow-color": c.error,
        color: c.error,
        width: 3,
      },
    },
    {
      selector: `#${START_ANCHOR}`,
      style: { width: 1, height: 1, opacity: 0, events: "no", label: "" },
    },
    {
      selector: `#${START_EDGE}`,
      style: {
        "curve-style": "straight",
        "line-color": c.text,
        "target-arrow-color": c.text,
        width: 2.2,
        events: "no",
        label: "start",
        "font-family": c.font,
        "font-size": 12,
        color: c.muted,
        "text-margin-y": -12,
        "text-background-opacity": 0,
      },
    },
  ];
}

export function initCanvas(container, handlers) {
  const cy = window.cytoscape({
    container,
    style: styles(),
    minZoom: 0.3,
    maxZoom: 2.5,
    boxSelectionEnabled: false,
    selectionType: "single",
  });

  // ---------- gestures -> handlers ----------
  cy.on("tap", (e) => {
    if (e.target === cy) handlers.onTapBackground?.(e.position);
  });
  cy.on("dbltap", (e) => {
    if (e.target === cy) handlers.onDoubleTapBackground?.(e.position);
  });
  cy.on("tap", "node", (e) => handlers.onTapNode?.(e.target.id()));
  cy.on("tap", "edge", (e) =>
    handlers.onTapEdge?.(
      e.target.id(),
      e.target.data("from"),
      e.target.data("to"),
    ),
  );
  cy.on("dbltap", "edge", (e) =>
    handlers.onDoubleTapEdge?.(e.target.data("from"), e.target.data("to")),
  );
  cy.on("drag", "node", (e) => {
    if (e.target.hasClass("start")) placeStartAnchor();
  });
  cy.on("dragfree", "node", (e) => {
    const p = e.target.position();
    handlers.onMoveNode?.(e.target.id(), p.x, p.y);
    reroute();
  });

  // arrows that would cross another state are bent around it (e.g. q4 -> q1 in a row)
  const realStates = () => cy.nodes().filter((n) => n.id() !== START_ANCHOR);
  function reroute() {
    classifyAndRoute(cy, realStates());
  }

  function placeStartAnchor() {
    const s = cy.$("node.start");
    const a = cy.$id(START_ANCHOR);
    if (s.nonempty() && a.nonempty()) {
      const p = s.position();
      a.position({ x: p.x - R - 58, y: p.y });
    }
  }

  // ---------- rendering ----------
  let doubts = { states: [], edges: [] }; // items read from a photo that need checking
  function applyDoubts() {
    cy.elements().removeClass("doubt");
    doubts.states.forEach((id) => cy.$id(id).addClass("doubt"));
    doubts.edges.forEach((k) => cy.$id(k).addClass("doubt"));
  }

  function render(dfa, { selection } = {}) {
    const finals = new Set(dfa.finals);
    const ids = new Set(dfa.states.map((s) => s.id));
    const elements = dfa.states.map((s) => ({
      group: "nodes",
      data: { id: s.id, label: s.label || "?" },
      position: { x: s.x ?? 0, y: s.y ?? 0 },
      classes: [
        finals.has(s.id) && "final",
        dfa.start === s.id && "start",
        s.trap && "trap",
      ]
        .filter(Boolean)
        .join(" "),
    }));
    for (const t of dfa.transitions) {
      if (!ids.has(t.from) || !ids.has(t.to)) continue;
      elements.push({
        group: "edges",
        data: {
          id: `e:${t.from}->${t.to}`,
          source: t.from,
          target: t.to,
          from: t.from,
          to: t.to,
          label: t.symbols.length ? t.symbols.join(", ") : "?",
        },
      });
    }
    if (dfa.start && ids.has(dfa.start)) {
      elements.push({
        group: "nodes",
        data: { id: START_ANCHOR },
        selectable: false,
        grabbable: false,
      });
      elements.push({
        group: "edges",
        data: { id: START_EDGE, source: START_ANCHOR, target: dfa.start },
      });
    }
    cy.batch(() => {
      cy.elements().remove();
      cy.add(elements);
      cy.$id(START_ANCHOR).ungrabify().unselectify();
      cy.$id(START_EDGE).unselectify();
      placeStartAnchor();
      reroute();
      if (selection) cy.$id(selection.id).select();
      applyDoubts();
    });
  }

  function fit() {
    const els = cy.elements();
    if (els.nonempty()) cy.fit(els, 60);
    if (cy.zoom() > 1.35) {
      cy.zoom(1.35);
      cy.center(els);
    }
  }

  return {
    cy,
    render,
    fit,
    setPending(id) {
      cy.nodes().removeClass("pending");
      if (id) cy.$id(id).addClass("pending");
    },
    highlight(stateIds = [], edgeKeys = []) {
      cy.elements().removeClass("hl");
      stateIds.forEach((id) => cy.$id(id).addClass("hl"));
      edgeKeys.forEach((k) => cy.$id(k).addClass("hl"));
    },
    clearHighlight() {
      cy.elements().removeClass("hl");
    },
    /** Model coordinates of a node, converted to pixels inside the container (for popovers). */
    renderedPosition(id) {
      const n = cy.$id(id);
      return n.nonempty() ? n.renderedPosition() : null;
    },
    viewportCenter() {
      const ext = cy.extent();
      return { x: (ext.x1 + ext.x2) / 2, y: (ext.y1 + ext.y2) / 2 };
    },
    resize() {
      cy.resize();
    },
    setDoubts(states = [], edges = []) {
      doubts = { states, edges };
      applyDoubts();
    },
    /** fn({pan, zoom}) on every pan / zoom / resize (keeps the photo layer aligned). */
    onViewport(fn) {
      const call = () => fn({ pan: cy.pan(), zoom: cy.zoom() });
      cy.on("viewport resize", call);
      call();
    },
    select(id) {
      cy.elements().unselect();
      cy.$id(id).select();
    },
    center(id) {
      const el = cy.$id(id);
      if (el.nonempty())
        cy.animate({ center: { eles: el } }, { duration: 300 });
    },
  };
}

/** Left-to-right layered layout: column = BFS distance from the start state.
 *  Unreachable states go in an extra column on the right. Deterministic. */
export function layeredLayout(dfa) {
  const ids = dfa.states.map((s) => s.id);
  const out = new Map(ids.map((id) => [id, []]));
  for (const t of dfa.transitions)
    if (out.has(t.from) && out.has(t.to)) out.get(t.from).push(t.to);

  const level = new Map();
  const start = ids.includes(dfa.start) ? dfa.start : ids[0];
  if (start !== undefined) {
    level.set(start, 0);
    const queue = [start];
    while (queue.length) {
      const q = queue.shift();
      for (const t of out.get(q))
        if (!level.has(t)) {
          level.set(t, level.get(q) + 1);
          queue.push(t);
        }
    }
  }
  const columns = [];
  const unreachable = [];
  for (const id of ids) {
    if (level.has(id)) (columns[level.get(id)] ||= []).push(id);
    else unreachable.push(id);
  }
  const pos = {};
  const GAP_X = 160,
    GAP_Y = 150;
  let bottom = 260;
  columns.forEach((col, c) => {
    (col || []).forEach((id, i) => {
      pos[id] = {
        x: 140 + c * GAP_X,
        y: 260 + (i - (col.length - 1) / 2) * GAP_Y,
      };
      bottom = Math.max(bottom, pos[id].y);
    });
  });
  // unreachable states sit in their own row underneath, so their arrows don't cut through the diagram
  unreachable.forEach((id, i) => {
    pos[id] = { x: 140 + i * GAP_X, y: bottom + GAP_Y + 20 };
  });
  return pos;
}
