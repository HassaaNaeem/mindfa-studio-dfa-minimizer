// GSAP animations, one per trace step kind. Each starts from the scene of the
// previous step and ends exactly at the scene of its own step (the player re-applies
// that scene afterwards, so an interrupted animation can never leave a wrong picture).
import { blockColor, tint } from "./graph.js";

const gsap = () => window.gsap;

// ---------- helpers ----------
function lerpHex(a, b, t) {
  const p = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const [x, y] = [p(a), p(b)];
  return (
    "#" +
    x
      .map((v, i) =>
        Math.round(v + (y[i] - v) * t)
          .toString(16)
          .padStart(2, "0"),
      )
      .join("")
  );
}

function colorsOf(g, letter) {
  if (!letter) return { fill: "#ffffff", stroke: g.neutralColors().stroke };
  const c = blockColor(letter);
  return { fill: tint(c, 0.32), stroke: c };
}

/** Tween a state from one block colour to another (letters or null), updating its badge too. */
function recolor(tl, g, id, from, to, at, dur = 0.55) {
  const n = g.node(id),
    b = g.badge(id);
  const A = colorsOf(g, from),
    B = colorsOf(g, to);
  const proxy = { t: 0 };
  tl.to(
    proxy,
    {
      t: 1,
      duration: dur,
      ease: "power2.out",
      onStart: () => {
        if (to) {
          b.data({ label: to, color: blockColor(to) });
        }
        b.style("opacity", to ? 1 : 0);
      },
      onUpdate: () =>
        n.style({
          "background-color": lerpHex(A.fill, B.fill, proxy.t),
          "border-color": lerpHex(A.stroke, B.stroke, proxy.t),
        }),
    },
    at,
  );
  // badge pop
  if (to) {
    const s = { v: 0.4 };
    tl.to(
      s,
      {
        v: 1,
        duration: dur,
        ease: "back.out(3)",
        onUpdate: () => b.style({ width: 22 * s.v, height: 22 * s.v }),
      },
      at,
    );
  }
}

function fade(tl, eles, from, to, at, dur = 0.45) {
  const p = { v: from };
  tl.to(
    p,
    {
      v: to,
      duration: dur,
      ease: "power1.inOut",
      onUpdate: () => eles.style("opacity", p.v),
    },
    at,
  );
}

function reveal(tl, panel, selector, at, stagger = 0.08) {
  const els = [...panel.querySelectorAll(selector)];
  if (els.length)
    tl.to(
      els,
      {
        opacity: 1,
        y: 0,
        duration: 0.35,
        stagger,
        ease: "power2.out",
        onStart: () => els.forEach((e) => e.classList.remove("pre")),
      },
      at,
    );
}

function pulse(tl, g, ids, at) {
  tl.call(() => ids.forEach((id) => g.node(id).addClass("probe")), null, at);
  tl.call(
    () => ids.forEach((id) => g.node(id).removeClass("probe")),
    null,
    at + 0.7,
  );
}

// ---------- per step ----------
const steps = {
  overview(tl, g, model, step, panel) {
    const nodes = g.states();
    nodes.style("opacity", 0);
    g.cy.edges().style("opacity", 0);
    nodes.forEach((n, k) => fade(tl, n, 0, 1, k * 0.07, 0.4));
    fade(tl, g.cy.edges(), 0, 1, 0.25 + nodes.length * 0.07, 0.6);
    reveal(tl, panel, '[data-a="row"]', 0.2, 0.06);
  },

  trap_state(tl, g, model, step) {
    pulse(tl, g, step.data.trap, 0.1);
    pulse(tl, g, step.data.trap, 0.9);
  },

  reachability(tl, g, model, step, panel) {
    const levels = step.data.levels;
    levels.forEach((lv, k) => {
      const at = 0.2 + k * 0.6;
      tl.call(() => lv.forEach((q) => g.node(q).addClass("reached")), null, at);
      reveal(tl, panel, `[data-a="level"][data-k="${k}"]`, at, 0);
    });
    const end = 0.4 + levels.length * 0.6;
    const removed = step.data.removed;
    if (removed.length) {
      const eles = g.cy.collection();
      removed.forEach((q) => {
        eles
          .merge(g.node(q))
          .merge(g.badge(q))
          .merge(g.node(q).connectedEdges());
      });
      fade(tl, eles, 1, 0.15, end, 0.5);
      tl.call(
        () =>
          removed.forEach((q) => g.node(q).style({ "border-style": "dashed" })),
        null,
        end,
      );
      fade(tl, eles, 0.15, 0, end + 1.3, 0.5);
      tl.call(
        () => {
          g.setHidden(removed, true);
          g.fit(true);
        },
        null,
        end + 1.85,
      );
    }
    reveal(tl, panel, '[data-a="removed"]', end, 0);
    tl.call(
      () => g.cy.nodes().removeClass("reached"),
      null,
      end + (removed.length ? 2 : 0.8),
    );
  },

  partition_p0(tl, g, model, step, panel) {
    let at = 0.2;
    for (const [b, members] of Object.entries(step.data.partition)) {
      reveal(tl, panel, `[data-a="group"][data-b="${CSS.escape(b)}"]`, at, 0);
      members.forEach((q, k) => recolor(tl, g, q, null, b, at + k * 0.08));
      at += 0.5 + members.length * 0.08;
    }
  },

  refine_round(tl, g, model, step, panel, opts) {
    signatureSweep(tl, g, model, step, panel, opts);
    const at = tl.duration() + 0.2;
    // the split: new-group column, then recolour states that moved to a new group
    reveal(tl, panel, '[data-a="new"]', at, 0.04);
    const before = {},
      after = {};
    Object.entries(step.data.before).forEach(([b, ms]) =>
      ms.forEach((q) => {
        before[q] = b;
      }),
    );
    Object.entries(step.data.after).forEach(([b, ms]) =>
      ms.forEach((q) => {
        after[q] = b;
      }),
    );
    const moved = Object.keys(after).filter((q) => after[q] !== before[q]);
    moved.forEach((q, k) =>
      recolor(tl, g, q, before[q], after[q], at + 0.3 + k * 0.1, 0.7),
    );
    pulse(tl, g, moved, at + 0.3);
  },

  stable(tl, g, model, step, panel, opts) {
    signatureSweep(tl, g, model, step, panel, { ...opts, fast: true });
    const at = tl.duration() + 0.1;
    reveal(tl, panel, '[data-a="new"]', at, 0.02);
    reveal(tl, panel, '[data-a="stable"]', at + 0.3, 0);
    pulse(tl, g, model.reachable, at + 0.3);
  },

  merge(tl, g, model, step, panel) {
    // original graph, coloured by the final partition: members glide to the merged state's spot
    const targets = {};
    model.minimized.states.forEach((s) => {
      targets[s.id] = { x: s.x, y: s.y };
    });
    const moves = [];
    for (const [b, members] of Object.entries(step.data.partition)) {
      const to = targets[`m_${b}`];
      members.forEach((q) =>
        moves.push({ n: g.node(q), from: { ...g.node(q).position() }, to }),
      );
    }
    fade(
      tl,
      g.cy.edges().filter((e) => e.id() !== "__start_edge"),
      1,
      0,
      0,
      0.5,
    );
    const p = { t: 0 };
    tl.to(
      p,
      {
        t: 1,
        duration: 1.1,
        ease: "power2.inOut",
        onUpdate: () => {
          moves.forEach(({ n, from, to }) =>
            n.position({
              x: from.x + (to.x - from.x) * p.t,
              y: from.y + (to.y - from.y) * p.t,
            }),
          );
          g.syncDecorations();
        },
      },
      0.3,
    );
    // swap in the minimized DFA and fade its arrows in
    tl.call(
      () => {
        g.show(model.minimized, "minimized");
        Object.keys(step.data.partition).forEach((b) =>
          g.setBlock(`m_${b}`, b),
        );
        g.cy
          .edges()
          .filter((e) => e.id() !== "__start_edge")
          .style("opacity", 0);
        g.fit(true);
      },
      null,
      1.5,
    );
    const e = { v: 0 }; // edges are looked up at update time: they only exist after the swap
    tl.to(
      e,
      {
        v: 1,
        duration: 0.6,
        ease: "power1.inOut",
        onUpdate: () => g.cy.edges().style("opacity", e.v),
      },
      1.55,
    );
    reveal(tl, panel, '[data-a="row"]', 1.6, 0.1);
    reveal(tl, panel, '[data-a="checks"]', 2.1, 0);
  },

  result(tl, g, model, step, panel) {
    pulse(
      tl,
      g,
      model.minimized.states.map((s) => s.id),
      0.1,
    );
    panel.querySelectorAll("[data-count]").forEach((el) => {
      const c = { v: 0 },
        end = +el.dataset.count;
      tl.to(
        c,
        {
          v: end,
          duration: 0.8,
          ease: "power1.out",
          onUpdate: () => {
            el.textContent = Math.round(c.v);
          },
        },
        0.1,
      );
    });
  },
};

/** Visit each state: light up its outgoing arrow on each symbol and fill in its signature cells. */
function signatureSweep(tl, g, model, step, panel, { fast = false } = {}) {
  const order = Object.values(
    step.kind === "refine_round" ? step.data.before : step.data.partition,
  ).flat();
  const big = order.length > 15;
  if (fast || big) {
    reveal(tl, panel, '[data-a="sig"]', 0.1, big ? 0.01 : 0.025);
    return;
  }
  let at = 0.2;
  for (const q of order) {
    tl.call(
      () => {
        g.node(q).addClass("probe");
        panel
          .querySelector(`tr[data-q="${CSS.escape(q)}"]`)
          ?.classList.add("probing");
      },
      null,
      at,
    );
    model.alphabet.forEach((a, ai) => {
      const t = model.delta[q][a];
      const e = g.edge(q, t);
      tl.call(() => e.addClass("probe"), null, at);
      reveal(
        tl,
        panel,
        `[data-a="sig"][data-q="${CSS.escape(q)}"][data-ai="${ai}"]`,
        at + 0.05,
        0,
      );
      tl.call(() => e.removeClass("probe"), null, at + 0.42);
      at += 0.45;
    });
    tl.call(
      () => {
        g.node(q).removeClass("probe");
        panel
          .querySelector(`tr[data-q="${CSS.escape(q)}"]`)
          ?.classList.remove("probing");
      },
      null,
      at,
    );
    at += 0.1;
  }
}

export function animateStep(g, model, i, panel) {
  const step = model.steps[i];
  const tl = gsap().timeline({ paused: true });
  steps[step.kind]?.(tl, g, model, step, panel, {});
  if (tl.duration() === 0) tl.to({}, { duration: 0.3 });
  return tl;
}

/** Run a distinguishing string from p and from q at the same time and show who accepts. */
export function animateWitness(g, model, p, q, word) {
  const tl = gsap().timeline();
  const P = "#4f46e5",
    Q = "#d55e00";
  const tp = g.addToken("__tok_p", p, P, model.labels[p], true);
  const tq = g.addToken("__tok_q", q, Q, model.labels[q]);
  let cp = p,
    cq = q,
    at = 0.4;
  const off = (n, dy) => ({
    x: g.node(n).position().x + (dy < 0 ? -8 : 8),
    y: g.node(n).position().y + dy,
  });
  tp.position(off(p, -(g.R + 6)));
  tq.position(off(q, g.R + 6));
  for (const a of word) {
    const np = model.delta[cp][a],
      nq = model.delta[cq][a];
    const ep = g.edge(cp, np),
      eq = g.edge(cq, nq);
    const fromP = { ...tp.position() },
      fromQ = { ...tq.position() };
    const toP = off(np, -(g.R + 6)),
      toQ = off(nq, g.R + 6);
    tl.call(
      () => {
        ep.addClass("path-p");
        eq.addClass("path-q");
        tp.data("label", `${a} →`);
        tq.data("label", `${a} →`);
      },
      null,
      at,
    );
    const t = { v: 0 };
    tl.to(
      t,
      {
        v: 1,
        duration: 0.7,
        ease: "power2.inOut",
        onUpdate: () => {
          tp.position({
            x: fromP.x + (toP.x - fromP.x) * t.v,
            y: fromP.y + (toP.y - fromP.y) * t.v,
          });
          tq.position({
            x: fromQ.x + (toQ.x - fromQ.x) * t.v,
            y: fromQ.y + (toQ.y - fromQ.y) * t.v,
          });
        },
      },
      at,
    );
    cp = np;
    cq = nq;
    at += 0.9;
  }
  const accP = model.finals.has(cp),
    accQ = model.finals.has(cq);
  tl.call(
    () => {
      tp.data("label", `${model.labels[p]}: ${accP ? "accept ✓" : "reject ✗"}`);
      tq.data("label", `${model.labels[q]}: ${accQ ? "accept ✓" : "reject ✗"}`);
    },
    null,
    at,
  );
  tl.to({}, { duration: 2.2 }, at);
  return tl;
}
