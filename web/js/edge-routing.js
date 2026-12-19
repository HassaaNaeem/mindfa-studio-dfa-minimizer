// Shared edge routing for the editor canvas and the player graph.
// A straight arrow that would run through another state (e.g. q4 -> q1 in a row of states)
// is bent into an arc, on whichever side and depth keeps it clear of every state.
// Pure drawing aid: it never changes the DFA.

export const R = 27; // state radius in model units

export function distToSegment(p, a, b) {
  const dx = b.x - a.x,
    dy = b.y - a.y,
    len = dx * dx + dy * dy;
  const t = len
    ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len))
    : 0;
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

/** Does a straight arrow from `from` to `to` pass through any other state? */
export function isBlocked(from, to, others) {
  return others.some((p) => distToSegment(p, from, to) < R + 10);
}

/** Bend each ".arc" edge to whichever side and depth keeps it furthest from other states.
 *  `states` = the Cytoscape collection of real state nodes (not start anchors or badges). */
export function routeArcs(cy, states) {
  cy.edges(".arc").forEach((e) => {
    const others = states.filter(
      (n) => n.id() !== e.source().id() && n.id() !== e.target().id(),
    );
    // obstacles: other states, plus the self-loop drawn above any state that has one
    const obs = [];
    others.forEach((n) =>
      obs.push({ p: n.position(), r: Math.max((n.data("w") || 2 * R) / 2, R) }),
    );
    states.forEach((n) => {
      if (n.edgesTo(n).nonempty())
        obs.push({
          p: { x: n.position().x, y: n.position().y - R - 26 },
          r: 24,
        });
    });
    const s = e.source().position(),
      t = e.target().position();
    let best = null;
    for (const d of [70, -70, 110, -110, 150, -150, 200, -200]) {
      e.style("control-point-distances", d);
      const cp = e.controlPoints?.()?.[0];
      if (!cp || Number.isNaN(cp.x)) continue;
      let clear = Infinity;
      for (let k = 1; k < 20; k++) {
        const u = k / 20,
          a = (1 - u) * (1 - u),
          b = 2 * (1 - u) * u,
          c = u * u;
        const x = a * s.x + b * cp.x + c * t.x,
          y = a * s.y + b * cp.y + c * t.y;
        for (const o of obs)
          clear = Math.min(clear, Math.hypot(x - o.p.x, y - o.p.y) - o.r);
      }
      // prefer the gentlest bend that clears every state by 14px
      const score = clear >= 14 ? 1000 - Math.abs(d) : clear;
      if (!best || score > best.score) best = { d, score };
    }
    if (best) e.style("control-point-distances", best.d);
  });
}

/** Editor use: (re)classify every edge from the CURRENT state positions, then route the arcs.
 *  Call after render and after a state is dragged. */
export function classifyAndRoute(cy, states) {
  const pos = new Map(states.map((n) => [n.id(), n.position()]));
  const keys = new Set();
  cy.edges().forEach((e) => {
    if (pos.has(e.source().id()) && pos.has(e.target().id()))
      keys.add(`${e.source().id()}->${e.target().id()}`);
  });
  cy.batch(() => {
    cy.edges().forEach((e) => {
      const a = e.source().id(),
        b = e.target().id();
      if (!pos.has(a) || !pos.has(b) || a === b) return;
      const others = [...pos]
        .filter(([id]) => id !== a && id !== b)
        .map(([, p]) => p);
      const blocked = isBlocked(pos.get(a), pos.get(b), others);
      e.toggleClass("arc", blocked);
      e.toggleClass("arc-far", blocked && keys.has(`${b}->${a}`));
      if (!blocked) e.removeStyle("control-point-distances");
    });
  });
  routeArcs(cy, states);
}
