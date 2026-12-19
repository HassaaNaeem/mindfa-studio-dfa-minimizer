// Exports for the result stage. Everything is generated in the browser; nothing is uploaded.
//  - PNG: Cytoscape's own renderer.
//  - SVG: drawn from the geometry Cytoscape computed, so it matches the screen (sharp in reports/slides).
//  - JSON: MinDFA's own format (re-importable in the editor).
//  - Trace: plain text for reading, JSON for tools.
//  - JFLAP .jff: for cross-checking in JFLAP.

export function download(name, content, type) {
  const blob =
    content instanceof Blob ? content : new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const a = Object.assign(document.createElement("a"), {
    href: url,
    download: name,
  });
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

// ---------------------------------------------------------------- PNG
export function pngBlob(cy) {
  return cy.png({ output: "blob", full: true, scale: 2, bg: "#ffffff" });
}

// ---------------------------------------------------------------- SVG
const xmlEsc = (s) =>
  String(s).replace(
    /[<>&"']/g,
    (c) =>
      ({
        "<": "&lt;",
        ">": "&gt;",
        "&": "&amp;",
        '"': "&quot;",
        "'": "&apos;",
      })[c],
  );
const n2 = (v) => Math.round(v * 10) / 10;

function rgb(cyColor) {
  return cyColor || "#000";
}

/** Points Cytoscape used to draw an edge: [x0,y0, x1,y1, ...]. Straight: 2 points; bezier: quadratic segments. */
function edgePoints(e) {
  const rs = e._private.rscratch;
  const s = e.sourceEndpoint(),
    t = e.targetEndpoint();
  if (!rs || !Array.isArray(rs.allpts) || rs.allpts.length < 4)
    return [s.x, s.y, t.x, t.y];
  // allpts may start/end at node centres; snap the ends to the visible border so arrowheads aren't hidden
  const p = rs.allpts.slice();
  p[0] = s.x;
  p[1] = s.y;
  p[p.length - 2] = t.x;
  p[p.length - 1] = t.y;
  return p;
}

export function toSvg(cy, { title = "" } = {}) {
  const visible = cy
    .elements()
    .filter(
      (el) =>
        el.visible() && el.style("opacity") > 0.01 && !el.hasClass("token"),
    );
  const bb = visible.boundingBox({
    includeLabels: true,
    includeOverlays: false,
  });
  const pad = 24,
    top = title ? 34 : 0;
  const W = Math.ceil(bb.w + 2 * pad),
    H = Math.ceil(bb.h + 2 * pad + top);
  const ox = -bb.x1 + pad,
    oy = -bb.y1 + pad + top;
  const font = "Inter, 'Segoe UI', Arial, sans-serif",
    mono = "Consolas, 'Courier New', monospace";
  const out = [];
  out.push(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">`,
  );
  out.push(`<rect width="100%" height="100%" fill="#ffffff"/>`);
  if (title)
    out.push(
      `<text x="${pad}" y="24" font-family="${font}" font-size="16" font-weight="700" fill="#171a23">${xmlEsc(title)}</text>`,
    );
  out.push(`<g transform="translate(${n2(ox)},${n2(oy)})">`);

  // edges first (under the states)
  visible.edges().forEach((e) => {
    const p = edgePoints(e);
    const col = rgb(e.style("line-color"));
    const w = parseFloat(e.style("width")) || 2;
    let d = `M${n2(p[0])},${n2(p[1])}`;
    if (p.length === 4) d += ` L${n2(p[2])},${n2(p[3])}`;
    else
      for (let i = 2; i + 3 < p.length; i += 4)
        d += ` Q${n2(p[i])},${n2(p[i + 1])} ${n2(p[i + 2])},${n2(p[i + 3])}`;
    const eo = parseFloat(e.style("opacity"));
    out.push(`<g${eo < 1 ? ` opacity="${n2(eo)}"` : ""}>`);
    out.push(
      `<path d="${d}" fill="none" stroke="${col}" stroke-width="${w}"/>`,
    );
    // arrowhead at the target end, pointing along the last segment
    const tx = p[p.length - 2],
      ty = p[p.length - 1],
      fx = p[p.length - 4],
      fy = p[p.length - 3];
    const ang = Math.atan2(ty - fy, tx - fx),
      L = 11,
      S = 5.5;
    const bx = tx - L * Math.cos(ang),
      by = ty - L * Math.sin(ang);
    const pts = [
      [tx, ty],
      [bx + S * Math.sin(ang), by - S * Math.cos(ang)],
      [bx - S * Math.sin(ang), by + S * Math.cos(ang)],
    ];
    out.push(
      `<polygon points="${pts.map(([x, y]) => `${n2(x)},${n2(y)}`).join(" ")}" fill="${col}"/>`,
    );
    const label = e.data("label");
    if (label && e.style("label")) {
      const rs = e._private.rscratch;
      const lx = rs?.labelX ?? e.midpoint().x,
        ly = rs?.labelY ?? e.midpoint().y;
      const isStart = e.id() === "__start_edge";
      const fs = isStart ? 12 : 13;
      const tw = label.length * fs * 0.62 + 8;
      if (!isStart)
        out.push(
          `<rect x="${n2(lx - tw / 2)}" y="${n2(ly - 10)}" width="${n2(tw)}" height="20" rx="5" fill="#ffffff"/>`,
        );
      out.push(
        `<text x="${n2(lx)}" y="${n2(ly + (isStart ? -12 : 0))}" text-anchor="middle" dominant-baseline="central" font-family="${isStart ? font : mono}" font-size="${fs}" font-weight="600" fill="${rgb(e.style("color"))}">${xmlEsc(label)}</text>`,
      );
    }
    out.push(`</g>`);
  });

  // states
  visible.nodes(".state").forEach((n) => {
    const { x, y } = n.position();
    const w = n.width(),
      h = n.height(),
      r = h / 2;
    const fill = rgb(n.style("background-color")),
      stroke = rgb(n.style("border-color"));
    const dashed =
      n.style("border-style") === "dashed" ? ` stroke-dasharray="6 4"` : "";
    const op = parseFloat(n.style("opacity"));
    const g = op < 1 ? ` opacity="${n2(op)}"` : "";
    out.push(
      `<g${g}><rect x="${n2(x - w / 2)}" y="${n2(y - h / 2)}" width="${n2(w)}" height="${n2(h)}" rx="${n2(r)}" fill="${fill}" stroke="${stroke}" stroke-width="2.5"${dashed}/>`,
    );
    if (n.hasClass("final")) {
      out.push(
        `<rect x="${n2(x - w / 2 + 5)}" y="${n2(y - h / 2 + 5)}" width="${n2(w - 10)}" height="${n2(h - 10)}" rx="${n2(r - 5)}" fill="none" stroke="${stroke}" stroke-width="2"/>`,
      );
    }
    out.push(
      `<text x="${n2(x)}" y="${n2(y)}" text-anchor="middle" dominant-baseline="central" font-family="${font}" font-size="15" font-weight="600" fill="#171a23">${xmlEsc(n.data("label"))}</text></g>`,
    );
  });

  // block badges
  visible.nodes(".badge").forEach((b) => {
    if (!b.data("label")) return;
    const { x, y } = b.position();
    out.push(
      `<circle cx="${n2(x)}" cy="${n2(y)}" r="11" fill="${b.data("color")}" stroke="#ffffff" stroke-width="2"/>`,
    );
    out.push(
      `<text x="${n2(x)}" y="${n2(y)}" text-anchor="middle" dominant-baseline="central" font-family="${font}" font-size="11.5" font-weight="800" fill="#171a23">${xmlEsc(b.data("label"))}</text>`,
    );
  });

  out.push(`</g></svg>`);
  return out.join("\n");
}

// ---------------------------------------------------------------- JSON (MinDFA format)
export function dfaJson(dfa) {
  return JSON.stringify(
    {
      alphabet: dfa.alphabet,
      states: dfa.states.map((s) => ({
        id: s.id,
        label: s.label,
        x: Math.round(s.x ?? 0),
        y: Math.round(s.y ?? 0),
        ...(s.trap ? { trap: true } : {}),
      })),
      start: dfa.start,
      finals: dfa.finals,
      transitions: dfa.transitions.map((t) => ({
        from: t.from,
        to: t.to,
        symbols: t.symbols,
      })),
    },
    null,
    2,
  );
}

// ---------------------------------------------------------------- JFLAP
export function toJff(dfa) {
  const xs = dfa.states.map((s) => s.x ?? 0),
    ys = dfa.states.map((s) => s.y ?? 0);
  const dx = 80 - Math.min(...xs),
    dy = 80 - Math.min(...ys);
  const num = {};
  dfa.states.forEach((s, i) => {
    num[s.id] = i;
  });
  const finals = new Set(dfa.finals);
  const lines = [
    `<?xml version="1.0" encoding="UTF-8" standalone="no"?><!--Created with MinDFA Studio-->`,
    `<structure>`,
    `\t<type>fa</type>`,
    `\t<automaton>`,
  ];
  for (const s of dfa.states) {
    lines.push(
      `\t\t<state id="${num[s.id]}" name="${xmlEsc(s.label)}">`,
      `\t\t\t<x>${((s.x ?? 0) + dx).toFixed(1)}</x>`,
      `\t\t\t<y>${((s.y ?? 0) + dy).toFixed(1)}</y>`,
      ...(s.id === dfa.start ? [`\t\t\t<initial/>`] : []),
      ...(finals.has(s.id) ? [`\t\t\t<final/>`] : []),
      `\t\t</state>`,
    );
  }
  for (const t of dfa.transitions)
    for (const a of t.symbols) {
      lines.push(
        `\t\t<transition>`,
        `\t\t\t<from>${num[t.from]}</from>`,
        `\t\t\t<to>${num[t.to]}</to>`,
        `\t\t\t<read>${xmlEsc(a)}</read>`,
        `\t\t</transition>`,
      );
    }
  lines.push(`\t</automaton>`, `</structure>`);
  return lines.join("\n");
}

// ---------------------------------------------------------------- trace
export function traceText(model) {
  const r = model.result,
    L = (id) => model.labels[id] ?? id;
  const set = (ids) => `{${ids.map(L).join(", ")}}`;
  const part = (p) =>
    Object.entries(p)
      .map(([b, ms]) => `${b} = ${set(ms)}`)
      .join(", ");
  const lines = ["MinDFA Studio: minimization trace", "=".repeat(34), ""];
  r.trace.forEach((s, i) => {
    lines.push(`${i + 1}. ${s.title}`, `   ${s.explanation}`);
    if (s.kind === "refine_round" || s.kind === "stable") {
      const before =
        s.kind === "refine_round" ? s.data.before : s.data.partition;
      lines.push(
        `   state | ${model.alphabet.map((a) => `on ${a}`).join(" | ")}`,
      );
      for (const ms of Object.values(before))
        for (const q of ms) {
          lines.push(
            `   ${L(q).padEnd(5)} | ${model.alphabet.map((a, ai) => `${L(model.delta[q][a])} (${s.data.signatures[q][ai]})`).join(" | ")}`,
          );
        }
      lines.push(
        `   partition: ${part(s.kind === "refine_round" ? s.data.after : s.data.partition)}`,
      );
    }
    if (s.kind === "partition_p0")
      lines.push(`   partition: ${part(s.data.partition)}`);
    lines.push("");
  });
  lines.push("Mapping (original -> minimal):");
  for (const st of model.original.states) {
    lines.push(
      `   ${L(st.id)} -> ${r.mapping[st.id] ? L(r.mapping[st.id]) : "removed (unreachable)"}`,
    );
  }
  lines.push("", "Distinguishing strings (shortest, per pair):");
  for (const w of r.witnesses)
    lines.push(
      `   ${L(w.p)} vs ${L(w.q)}: ${w.shown}   (split in round ${w.round})`,
    );
  lines.push(
    "",
    `Status: ${r.status}  |  ${r.stats.original_states} -> ${r.stats.minimal_states} states`,
  );
  return lines.join("\n");
}
