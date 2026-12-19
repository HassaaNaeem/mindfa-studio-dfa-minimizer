// Read-only Cytoscape view used by the minimization player.
// Knows how to draw the ORIGINAL DFA and the MINIMIZED DFA, colour states by
// partition block (colour + letter badge), and expose nodes/edges for GSAP to animate.
// It never decides WHAT to show; scene.js and animations.js do that from the engine trace.

import { R, distToSegment, routeArcs as routeArcsOn } from "../edge-routing.js";

const START_ANCHOR = "__start";
const START_EDGE = "__start_edge";
const PALETTE_VARS = [
  "--block-a",
  "--block-b",
  "--block-c",
  "--block-d",
  "--block-e",
  "--block-f",
  "--block-g",
  "--block-h",
];

const css = (name, fb) =>
  getComputedStyle(document.documentElement).getPropertyValue(name).trim() ||
  fb;

function hexToRgb(hex) {
  const h = hex.replace("#", "");
  const n = parseInt(
    h.length === 3
      ? h
          .split("")
          .map((c) => c + c)
          .join("")
      : h,
    16,
  );
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
const toHex = (rgb) =>
  "#" + rgb.map((v) => Math.round(v).toString(16).padStart(2, "0")).join("");
/** Mix a colour with white: amount 0 = white, 1 = the colour. */
export const tint = (hex, amount) =>
  toHex(hexToRgb(hex).map((v) => 255 + (v - 255) * amount));

/** Block letter -> colour. A, B, C ... cycle through the colour-blind-safe palette. */
export function blockColor(letter) {
  let n = 0;
  for (const ch of letter) n = n * 26 + (ch.charCodeAt(0) - 64);
  return css(PALETTE_VARS[(n - 1) % PALETTE_VARS.length], "#999999");
}

function styles() {
  const c = {
    text: css("--text", "#171a23"),
    muted: css("--text-muted", "#5d6475"),
    stroke: css("--state-stroke", "#2b3040"),
    edge: css("--edge", "#6b7385"),
    accent: css("--accent", "#4f46e5"),
    surface2: css("--surface-2", "#f1f3f9"),
    font: css("--font", "system-ui"),
    mono: css("--font-mono", "monospace"),
    success: css("--success", "#16a34a"),
    error: css("--error", "#dc2626"),
  };
  return [
    {
      selector: "node.state",
      style: {
        width: "data(w)",
        height: 2 * R,
        shape: "round-rectangle",
        "corner-radius": R,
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
      },
    },
    {
      selector: "node.state.final",
      style: { "border-style": "double", "border-width": 7 },
    },
    { selector: "node.state.trap", style: { "border-style": "dashed" } },
    { selector: "node.state.final.trap", style: { "border-style": "double" } },
    {
      selector: "node.state.probe",
      style: {
        "underlay-color": c.accent,
        "underlay-opacity": 0.22,
        "underlay-padding": 10,
        "underlay-shape": "round-rectangle",
      },
    },
    {
      selector: "node.state.reached",
      style: {
        "underlay-color": c.accent,
        "underlay-opacity": 0.14,
        "underlay-padding": 8,
        "underlay-shape": "round-rectangle",
      },
    },
    {
      selector: "node.badge",
      style: {
        width: 22,
        height: 22,
        "background-color": "data(color)",
        "border-width": 2,
        "border-color": "#fff",
        label: "data(label)",
        "font-family": c.font,
        "font-size": 11.5,
        "font-weight": 800,
        color: c.text,
        "text-valign": "center",
        "text-halign": "center",
        events: "no",
        opacity: 0,
      },
    },
    {
      selector: "node.token",
      style: {
        width: 18,
        height: 18,
        "background-color": "data(color)",
        "border-width": 3,
        "border-color": "#fff",
        label: "data(label)",
        "font-family": c.font,
        "font-size": 12,
        "font-weight": 700,
        color: "data(color)",
        "text-valign": "bottom",
        "text-margin-y": 6,
        events: "no",
        "z-index": 99,
        "text-background-color": "#fff",
        "text-background-opacity": 0.9,
        "text-background-padding": 2,
      },
    },
    {
      selector: "node.token.up",
      style: { "text-valign": "top", "text-margin-y": -6 },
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
    { selector: "edge.arc-far", style: { "control-point-distances": -110 } },
    {
      selector: "edge.probe",
      style: {
        "line-color": c.accent,
        "target-arrow-color": c.accent,
        width: 3.5,
        color: c.accent,
        "z-index": 9,
      },
    },
    {
      selector: "edge.path-p",
      style: {
        "line-color": c.accent,
        "target-arrow-color": c.accent,
        width: 4,
      },
    },
    {
      selector: "edge.path-q",
      style: {
        "line-color": "#d55e00",
        "target-arrow-color": "#d55e00",
        width: 4,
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

const widthFor = (label) => Math.max(2 * R, 14 + label.length * 8.4);

function elementsFor(dfa, { idPrefix = "" } = {}) {
  const finals = new Set(dfa.finals);
  const ids = new Set(dfa.states.map((s) => s.id));
  const els = [];
  for (const s of dfa.states) {
    els.push({
      group: "nodes",
      data: { id: s.id, label: s.label, w: widthFor(s.label) },
      position: { x: s.x ?? 0, y: s.y ?? 0 },
      classes: ["state", finals.has(s.id) && "final", s.trap && "trap"]
        .filter(Boolean)
        .join(" "),
    });
    els.push({
      group: "nodes",
      data: { id: `badge:${s.id}`, label: "", color: "#fff", of: s.id },
      position: { x: (s.x ?? 0) + R, y: (s.y ?? 0) - R },
      classes: "badge",
    });
  }
  const at = Object.fromEntries(
    dfa.states.map((s) => [s.id, { x: s.x ?? 0, y: s.y ?? 0 }]),
  );
  const pairs = new Set(dfa.transitions.map((t) => `${t.from}->${t.to}`));
  for (const t of dfa.transitions) {
    if (!ids.has(t.from) || !ids.has(t.to)) continue;
    // a straight arrow that would pass through another state is bent around it
    const blocked =
      t.from !== t.to &&
      dfa.states.some(
        (s) =>
          s.id !== t.from &&
          s.id !== t.to &&
          distToSegment(at[s.id], at[t.from], at[t.to]) < R + 10,
      );
    const reverse = pairs.has(`${t.to}->${t.from}`);
    els.push({
      group: "edges",
      data: {
        id: `${idPrefix}e:${t.from}->${t.to}`,
        source: t.from,
        target: t.to,
        label: t.symbols.join(", "),
      },
      classes: blocked ? (reverse ? "arc arc-far" : "arc") : "",
    });
  }
  if (dfa.start && ids.has(dfa.start)) {
    els.push({
      group: "nodes",
      data: { id: START_ANCHOR },
      position: { x: 0, y: 0 },
    });
    els.push({
      group: "edges",
      data: { id: START_EDGE, source: START_ANCHOR, target: dfa.start },
    });
  }
  return els;
}

export function createGraph(container) {
  const cy = window.cytoscape({
    container,
    style: styles(),
    minZoom: 0.3,
    maxZoom: 2.2,
    autoungrabify: true,
    autounselectify: true,
    boxSelectionEnabled: false,
  });
  let mode = null; // "original" | "minimized"
  let startId = null;

  const g = {
    cy,
    get mode() {
      return mode;
    },

    show(dfa, which) {
      mode = which;
      startId = dfa.start;
      cy.batch(() => {
        cy.elements().remove();
        cy.add(elementsFor(dfa));
      });
      routeArcsOn(cy, cy.nodes(".state"));
      g.syncDecorations();
    },

    fit(animated = false) {
      const els = cy
        .elements()
        .filter(
          (e) =>
            e.style("display") !== "none" &&
            !e.hasClass("badge") &&
            !e.hasClass("token"),
        );
      if (els.empty()) return;
      cy.stop();
      cy.resize(); // the pane may have been laid out after the graph was created
      // work out the target camera, then jump or glide to it
      const before = { zoom: cy.zoom(), pan: { ...cy.pan() } };
      cy.fit(els, 55);
      if (cy.zoom() > 1.6) {
        cy.zoom(1.6);
        cy.center(els);
      }
      const after = { zoom: cy.zoom(), pan: { ...cy.pan() } };
      if (!animated) return;
      cy.viewport(before);
      cy.animate(
        { zoom: after.zoom, pan: after.pan },
        { duration: 450, easing: "ease-in-out-cubic" },
      );
    },

    node: (id) => cy.$id(id),
    badge: (id) => cy.$id(`badge:${id}`),
    edge: (from, to) => cy.$id(`e:${from}->${to}`),
    states: () => cy.nodes(".state"),

    /** Keep badges and the start arrow attached to their states (call after moving nodes). */
    syncDecorations() {
      cy.nodes(".state").forEach((n) => {
        const p = n.position();
        cy.$id(`badge:${n.id()}`).position({
          x: p.x + n.data("w") / 2 - 4,
          y: p.y - R + 2,
        });
      });
      const s = cy.$id(startId),
        a = cy.$id(START_ANCHOR);
      if (s.nonempty() && a.nonempty())
        a.position({
          x: s.position().x - s.data("w") / 2 - 58,
          y: s.position().y,
        });
    },

    /** Instantly colour a state as a member of block `letter` (null = neutral). */
    setBlock(id, letter) {
      const n = cy.$id(id),
        b = cy.$id(`badge:${id}`);
      if (n.empty()) return;
      if (!letter) {
        n.style({
          "background-color": "#fff",
          "border-color": css("--state-stroke", "#2b3040"),
        });
        b.style("opacity", 0);
        return;
      }
      const col = blockColor(letter);
      n.style({ "background-color": tint(col, 0.32), "border-color": col });
      b.data({ label: letter, color: col });
      b.style("opacity", 1);
    },

    /** Hide (or show) states and every edge touching them. */
    setHidden(ids, hidden = true) {
      for (const id of ids) {
        const n = cy.$id(id);
        if (n.empty()) continue;
        const v = hidden ? "none" : "element";
        n.style("display", v);
        cy.$id(`badge:${id}`).style("display", v);
        n.connectedEdges().style("display", v);
      }
    },

    clearMarks() {
      cy.elements().removeClass("probe reached path-p path-q");
      cy.nodes(".token").remove();
      cy.nodes(".state").style("opacity", 1);
      cy.edges().style("opacity", 1);
    },

    addToken(id, atState, color, label = "", up = false) {
      const p = cy.$id(atState).position();
      return cy.add({
        group: "nodes",
        data: { id, color, label },
        position: { x: p.x, y: p.y + R + 4 },
        classes: up ? "token up" : "token",
      });
    },

    neutralColors() {
      return { fill: "#ffffff", stroke: css("--state-stroke", "#2b3040") };
    },
    R,
  };
  return g;
}
