// Result stage: original vs. minimal DFA side by side, mapping, statistics,
// string tester (animated on both DFAs), exhaustive check, dead-state toggle and exports.
import { esc, toast } from "../ui.js";
import { createGraph } from "../player/graph.js";
import { chip } from "../player/panels.js";
import { buildModel } from "../player/scene.js";
import {
  download,
  dfaJson,
  pngBlob,
  toJff,
  toSvg,
  traceText,
} from "./export.js";
import {
  MAX_ANIMATED,
  countUpTo,
  deadStates,
  deltaOf,
  exhaustive,
  maxLengthFor,
  run,
  showWord,
  tokenize,
} from "./tester.js";

const BANNERS = {
  already_minimal: [
    "ok",
    "✓ Your DFA was already minimal.",
    "No states were removed or merged; every pair of states is distinguishable.",
  ],
  minimal_except_trap: [
    "info",
    "Already minimal, apart from the trap state.",
    "The only change is the trap state that makes δ total.",
  ],
  minimal_after_unreachable_removal: [
    "info",
    "Only unreachable states were removed.",
    "No two reachable states are equivalent.",
  ],
};

export function initResult(root, { onReplay, onEditMinimal }) {
  root.innerHTML = `
    <div class="stage-head">
      <div><h1 class="stage-title">Result</h1><p class="stage-sub" id="rs-sub"></p></div>
      <div class="stage-actions">
        <button class="btn btn-ghost" data-replay>← Replay the steps</button>
        <button class="btn btn-ghost" data-edit-min title="Load the minimal DFA into the editor">Edit the minimal DFA</button>
        <div class="menu-wrap">
          <button class="btn btn-primary" data-menu aria-haspopup="true" aria-expanded="false">Export ▾</button>
          <div class="menu" role="menu" hidden>
            <div class="menu-label">Minimal DFA</div>
            <button role="menuitem" data-x="min-json">JSON (re-import into MinDFA)</button>
            <button role="menuitem" data-x="min-jff">JFLAP file (.jff)</button>
            <button role="menuitem" data-x="min-svg">Diagram as SVG</button>
            <button role="menuitem" data-x="min-png">Diagram as PNG</button>
            <div class="menu-label">Original DFA</div>
            <button role="menuitem" data-x="orig-jff">JFLAP file (.jff)</button>
            <button role="menuitem" data-x="orig-svg">Diagram as SVG</button>
            <button role="menuitem" data-x="orig-png">Diagram as PNG</button>
            <div class="menu-label">Step trace</div>
            <button role="menuitem" data-x="trace-txt">Readable text (.txt)</button>
            <button role="menuitem" data-x="trace-json">Full data (.json)</button>
          </div>
        </div>
      </div>
    </div>
    <div id="rs-banner"></div>
    <div class="rs-stats" id="rs-stats"></div>
    <div class="rs-compare">
      <div class="panel rs-graph">
        <div class="rs-ghead"><h2>Original DFA <span id="rs-orig-n"></span></h2>
          <div class="rs-gbtns"><button class="btn btn-ghost btn-sm" data-x="orig-svg">SVG</button><button class="btn btn-ghost btn-sm" data-x="orig-png">PNG</button></div></div>
        <div id="rs-cy-orig" class="rs-cy"></div>
        <p class="rs-gnote">Badge = the minimal state it becomes. Faded and dashed = removed (unreachable).</p>
      </div>
      <div class="rs-arrow" aria-hidden="true">→</div>
      <div class="panel rs-graph">
        <div class="rs-ghead"><h2>Minimal DFA <span id="rs-min-n"></span></h2>
          <div class="rs-gbtns"><button class="btn btn-ghost btn-sm" data-x="min-svg">SVG</button><button class="btn btn-ghost btn-sm" data-x="min-png">PNG</button></div></div>
        <div id="rs-cy-min" class="rs-cy"></div>
        <div class="rs-gnote" id="rs-dead"></div>
      </div>
    </div>
    <div class="rs-bottom">
      <div class="panel rs-tester">
        <h2>Test a string</h2>
        <p class="note" id="rs-hint"></p>
        <form class="rs-form" id="rs-form" autocomplete="off">
          <input id="rs-input" class="input" spellcheck="false" aria-label="Input string" />
          <button type="button" class="btn btn-ghost" data-eps title="Test the empty string">ε</button>
          <button type="submit" class="btn btn-primary">Run ▶</button>
        </form>
        <div id="rs-out" class="rs-out" aria-live="polite"></div>
        <div class="rs-ex">
          <div class="rs-ex-row">
            <span>Check <b>every</b> string up to length</span>
            <select id="rs-len"></select>
            <button class="btn btn-ghost btn-sm" data-check>Check all</button>
          </div>
          <div id="rs-ex-out" aria-live="polite"></div>
        </div>
      </div>
      <div class="panel rs-map">
        <h2>Old → new states</h2>
        <div id="rs-map"></div>
      </div>
    </div>`;

  const $ = (s) => root.querySelector(s);
  const gO = createGraph($("#rs-cy-orig"));
  const gM = createGraph($("#rs-cy-min"));
  let model = null,
    shownResult = null,
    tl = null,
    dOrig = null,
    dMin = null,
    dead = [];

  // ---------------------------------------------------------------- render
  function render() {
    const r = model.result,
      st = r.stats,
      L = (id) => esc(model.labels[id]);
    const letter = (q) => r.mapping[q]?.slice(2);
    $("#rs-sub").textContent = r.message;

    const b = BANNERS[r.status];
    $("#rs-banner").innerHTML = b
      ? `<div class="pl-banner ${b[0]}"><div><b>${b[1]}</b> <span>${b[2]}</span></div></div>`
      : "";

    const saved = st.original_states - st.minimal_states;
    const pct = st.original_states
      ? Math.round((100 * saved) / st.original_states)
      : 0;
    $("#rs-stats").innerHTML = [
      ["Original states", st.original_states, ""],
      ["Unreachable removed", st.removed_unreachable.length, ""],
      ["Groups merged", st.merged_groups.length, ""],
      ["Refinement rounds", st.rounds, ""],
      [
        "Transitions",
        `${st.original_transitions} → ${st.minimal_transitions}`,
        "",
      ],
      [
        "Minimal states",
        st.minimal_states,
        saved > 0 ? `${pct}% fewer` : "no change",
      ],
    ]
      .map(
        ([k, v, s], i) =>
          `<div class="rs-stat ${i === 5 ? "accent" : ""}"><b>${v}</b><span>${k}</span>${s ? `<em>${s}</em>` : ""}</div>`,
      )
      .join("");

    $("#rs-orig-n").textContent = `· ${model.original.states.length} states`;
    $("#rs-min-n").textContent = `· ${model.minimized.states.length} states`;

    // mapping table, grouped by the new state
    const groups = model.minimized.states.map((s) => ({
      s,
      members: model.original.states.filter((o) => r.mapping[o.id] === s.id),
    }));
    $("#rs-map").innerHTML = `<table class="mini-table rs-maptable">
        <tr><th>New state</th><th>Original states</th><th></th></tr>
        ${groups
          .map(
            ({ s, members }) => `<tr data-min="${esc(s.id)}">
          <td>${chip(s.id.slice(2))} <b>${L(s.id)}</b></td>
          <td>${members.map((m) => `<span class="schip ${m.trap ? "added" : ""}">${L(m.id)}${m.trap ? " (added trap)" : ""}</span>`).join("")}</td>
          <td class="rs-flags">${model.minimized.start === s.id ? "start" : ""}${model.minimized.finals.includes(s.id) ? " ★" : ""}</td></tr>`,
          )
          .join("")}
        ${model.removed.length ? `<tr class="rs-removed"><td><b>Removed</b></td><td>${model.removed.map((q) => `<span class="schip struck">${L(q)}</span>`).join("")}</td><td>unreachable</td></tr>` : ""}
      </table>
      <p class="note">Hover a row (or a state in either diagram) to see the link.</p>`;
    $("#rs-map")
      .querySelectorAll("tr[data-min]")
      .forEach((tr) => {
        tr.addEventListener("mouseenter", () => link(tr.dataset.min, true));
        tr.addEventListener("mouseleave", () => link(tr.dataset.min, false));
      });

    // graphs
    gO.show(model.original, "original");
    model.original.states.forEach((s) =>
      gO.setBlock(s.id, letter(s.id) || null),
    );
    model.removed.forEach((q) => {
      gO.node(q).style({ opacity: 0.4, "border-style": "dashed" });
      gO.node(q).connectedEdges().style("opacity", 0.3);
    });
    gM.show(model.minimized, "minimized");
    model.minimized.states.forEach((s) => gM.setBlock(s.id, s.id.slice(2)));

    // dead-state toggle
    dead = deadStates(model.minimized);
    $("#rs-dead").innerHTML = dead.length
      ? `<label class="rs-toggle"><input type="checkbox" id="rs-hide-dead"> Hide the dead state ${dead.map(L).join(", ")}</label>
         <span class="rs-partial" hidden>Partial drawing: a missing arrow means "go to the dead state".</span>`
      : `This DFA has no dead state.`;
    $("#rs-hide-dead")?.addEventListener("change", (e) => {
      stopTest();
      gM.setHidden(dead, e.target.checked);
      $("#rs-dead .rs-partial").hidden = !e.target.checked;
      gM.fit();
    });

    // tester
    const single = model.alphabet.every((a) => [...a].length === 1);
    $("#rs-hint").innerHTML = `Σ = {${model.alphabet.map(esc).join(", ")}}. ${
      single
        ? "Type the symbols one after another, e.g. <code>" +
          esc(model.alphabet.slice(0, 2).join("").repeat(2)) +
          "</code>."
        : "Separate symbols with spaces or commas, e.g. <code>" +
          esc(model.alphabet.slice(0, 2).join(" ")) +
          "</code>."
    }
      Empty = ε.`;
    $("#rs-input").placeholder = single
      ? `e.g. ${model.alphabet.slice(0, 2).join("").repeat(2)}`
      : `e.g. ${model.alphabet.slice(0, 2).join(" ")}`;
    $("#rs-input").value = "";
    $("#rs-out").innerHTML = "";
    $("#rs-ex-out").innerHTML = "";
    const maxN = maxLengthFor(model.alphabet.length);
    $("#rs-len").innerHTML = Array.from(
      { length: maxN + 1 },
      (_, n) =>
        `<option value="${n}" ${n === Math.min(maxN, 6) ? "selected" : ""}>${n} (${countUpTo(model.alphabet.length, n).toLocaleString()} strings)</option>`,
    ).join("");

    requestAnimationFrame(() => {
      gO.cy.resize();
      gM.cy.resize();
      gO.fit();
      gM.fit();
    });
  }

  // highlight a minimal state and the original states merged into it
  function link(minId, on) {
    const members = model.original.states
      .filter((o) => model.result.mapping[o.id] === minId)
      .map((o) => o.id);
    const f = on ? "addClass" : "removeClass";
    gM.node(minId)[f]("probe");
    members.forEach((q) => gO.node(q)[f]("probe"));
    root
      .querySelector(`tr[data-min="${CSS.escape(minId)}"]`)
      ?.classList.toggle("hl", on);
  }
  gM.cy.on("mouseover", "node.state", (e) => link(e.target.id(), true));
  gM.cy.on("mouseout", "node.state", (e) => link(e.target.id(), false));
  gO.cy.on("mouseover", "node.state", (e) => {
    const m = model.result.mapping[e.target.id()];
    if (m) link(m, true);
  });
  gO.cy.on("mouseout", "node.state", (e) => {
    const m = model.result.mapping[e.target.id()];
    if (m) link(m, false);
  });

  // ---------------------------------------------------------------- string tester
  function stopTest() {
    tl?.kill();
    tl = null;
    gO.clearMarks();
    gM.clearMarks();
    model?.removed.forEach((q) => {
      gO.node(q).style("opacity", 0.4);
      gO.node(q).connectedEdges().style("opacity", 0.3);
    });
  }

  function pathHtml(which, res, symbols) {
    const L = (id) => esc(model.labels[id]);
    let h = `<span class="ps" data-i="0">${L(res.path[0])}</span>`;
    symbols.forEach((a, i) => {
      h += `<span class="pa">—${esc(a)}→</span><span class="ps" data-i="${i + 1}">${L(res.path[i + 1])}</span>`;
    });
    return `<div class="rs-run ${which}">
      <span class="rs-who">${which === "orig" ? "Original" : "Minimal"}</span>
      <div class="rs-path">${h}</div>
      <span class="verdict ${res.accepted ? "acc" : "rej"}">${res.accepted ? "ACCEPT ✓" : "REJECT ✗"}</span></div>`;
  }

  function test(text) {
    stopTest();
    const tok = tokenize(text, model.alphabet);
    if (tok.error) {
      $("#rs-out").innerHTML = `<div class="rs-err">⚠ ${esc(tok.error)}</div>`;
      return;
    }
    const sy = tok.symbols;
    const a = run(model.original, dOrig, sy),
      b = run(model.minimized, dMin, sy);
    const word = showWord(sy, model.alphabet);
    const anim = sy.length <= MAX_ANIMATED;
    $("#rs-out").innerHTML = `
      <div class="rs-word">Input: <code>${esc(word)}</code> <span class="muted">(${sy.length} symbol${sy.length === 1 ? "" : "s"})</span></div>
      ${pathHtml("orig", a, sy)}${pathHtml("min", b, sy)}
      <div class="rs-agree ${a.accepted === b.accepted ? "ok" : "bad"}">${
        a.accepted === b.accepted
          ? `✓ Same answer from both DFAs: the string is ${a.accepted ? "accepted" : "rejected"}.`
          : "✗ The answers differ. This should never happen; please report it."
      }</div>
      ${anim ? "" : `<p class="note">Longer than ${MAX_ANIMATED} symbols: checked instantly, without the animation.</p>`}`;
    if (anim) animate(a, b, sy);
  }

  function animate(a, b, sy) {
    const g = window.gsap;
    tl = g.timeline();
    const runs = [
      [gO, a, "#4f46e5", "orig"],
      [gM, b, "#d55e00", "min"],
    ];
    const toks = runs.map(([gr, res, col], k) => {
      if (
        gr === gM &&
        dead.includes(res.path[0]) &&
        $("#rs-hide-dead")?.checked
      )
        return null;
      const t = gr.addToken(`__tok${k}`, res.path[0], col, "", true);
      const p = gr.node(res.path[0]).position();
      t.position({ x: p.x, y: p.y - gr.R - 8 });
      return t;
    });
    const mark = (which, i) =>
      root
        .querySelectorAll(`.rs-run.${which} .ps`)
        .forEach((el) => el.classList.toggle("now", +el.dataset.i === i));
    tl.call(
      () => {
        mark("orig", 0);
        mark("min", 0);
      },
      null,
      0,
    );
    let at = 0.35;
    sy.forEach((s, i) => {
      runs.forEach(([gr, res, , which], k) => {
        const from = res.path[i],
          to = res.path[i + 1],
          tok = toks[k];
        const e = gr.edge(from, to);
        tl.call(
          () => {
            gr.cy.edges().removeClass("path-p path-q");
            e.addClass(k ? "path-q" : "path-p");
            mark(which, i + 1);
          },
          null,
          at,
        );
        if (!tok || gr.node(to).style("display") === "none") return;
        const pf = { ...gr.node(from).position() },
          pt = { ...gr.node(to).position() };
        const v = { t: 0 };
        tl.to(
          v,
          {
            t: 1,
            duration: 0.55,
            ease: "power2.inOut",
            onUpdate: () =>
              tok.position({
                x: pf.x + (pt.x - pf.x) * v.t,
                y: pf.y + (pt.y - pf.y) * v.t - gr.R - 8,
              }),
          },
          at,
        );
      });
      at += 0.7;
    });
    tl.call(
      () =>
        runs.forEach(([gr, res], k) => {
          toks[k]?.data("label", res.accepted ? "accept ✓" : "reject ✗");
          gr.node(res.path[res.path.length - 1]).addClass("probe");
        }),
      null,
      at,
    );
    tl.to({}, { duration: 2.5 }, at);
    tl.eventCallback("onComplete", () => {
      stopTest();
      tl = null;
    });
  }

  $("#rs-form").addEventListener("submit", (e) => {
    e.preventDefault();
    test($("#rs-input").value);
  });
  root.querySelector("[data-eps]").addEventListener("click", () => {
    $("#rs-input").value = "";
    test("");
  });

  root.querySelector("[data-check]").addEventListener("click", () => {
    const n = +$("#rs-len").value;
    const res = exhaustive(
      model.original,
      dOrig,
      model.minimized,
      dMin,
      model.alphabet,
      n,
    );
    const sh = (w) => `<code>${esc(showWord(w, model.alphabet))}</code>`;
    $("#rs-ex-out").innerHTML = res.mismatch
      ? `<div class="rs-agree bad">✗ Mismatch on ${sh(res.mismatch.w)}. Please report this.</div>`
      : `<div class="rs-agree ok">✓ All ${res.checked.toLocaleString()} strings of length 0–${n} get the same answer from both DFAs
          (${res.accepted.toLocaleString()} accepted).</div>
         ${
           res.examples.length
             ? `<p class="note">Shortest accepted strings: ${res.examples.map(sh).join(" ")}${res.accepted > res.examples.length ? " …" : ""}</p>`
             : `<p class="note">No string up to this length is accepted.</p>`
         }
         <p class="note">The engine also proves full language equality (for <i>all</i> lengths) with a product-automaton search on every run.</p>`;
  });

  // ---------------------------------------------------------------- exports & actions
  const base = () => "mindfa";
  async function doExport(x) {
    const r = model.result;
    switch (x) {
      case "min-json":
        return download(
          `${base()}-minimal.json`,
          dfaJson(model.minimized),
          "application/json",
        );
      case "min-jff":
        return download(
          `${base()}-minimal.jff`,
          toJff(model.minimized),
          "application/xml",
        );
      case "orig-jff":
        return download(
          `${base()}-original.jff`,
          toJff(model.original),
          "application/xml",
        );
      case "min-svg":
        return download(
          `${base()}-minimal.svg`,
          toSvg(gM.cy, {
            title: `Minimal DFA (${r.stats.minimal_states} states)`,
          }),
          "image/svg+xml",
        );
      case "orig-svg":
        return download(
          `${base()}-original.svg`,
          toSvg(gO.cy, {
            title: `Original DFA (${r.stats.original_states} states)`,
          }),
          "image/svg+xml",
        );
      case "min-png":
        return download(`${base()}-minimal.png`, await pngBlob(gM.cy));
      case "orig-png":
        return download(`${base()}-original.png`, await pngBlob(gO.cy));
      case "trace-txt":
        return download(`${base()}-trace.txt`, traceText(model), "text/plain");
      case "trace-json":
        return download(
          `${base()}-trace.json`,
          JSON.stringify({ input: model.original, ...r }, null, 2),
          "application/json",
        );
    }
  }
  const menu = $(".menu"),
    menuBtn = root.querySelector("[data-menu]");
  const closeMenu = () => {
    menu.hidden = true;
    menuBtn.setAttribute("aria-expanded", "false");
  };
  menuBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    menu.hidden = !menu.hidden;
    menuBtn.setAttribute("aria-expanded", String(!menu.hidden));
  });
  document.addEventListener("click", (e) => {
    if (!e.target.closest(".menu-wrap")) closeMenu();
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") closeMenu();
  });
  root.addEventListener("click", async (e) => {
    const x = e.target.closest("[data-x]")?.dataset.x;
    if (!x || !model) return;
    closeMenu();
    stopTest();
    try {
      await doExport(x);
      toast("Downloaded");
    } catch (err) {
      toast(`Export failed: ${err.message}`, { kind: "error" });
    }
  });
  root.querySelector("[data-replay]").addEventListener("click", () => {
    stopTest();
    onReplay();
  });
  root.querySelector("[data-edit-min]").addEventListener("click", () => {
    stopTest();
    onEditMinimal(JSON.parse(dfaJson(model.minimized)));
  });

  return {
    show(result, dfa) {
      if (result === shownResult) {
        requestAnimationFrame(() => {
          gO.cy.resize();
          gM.cy.resize();
          gO.fit();
          gM.fit();
        });
        return;
      }
      stopTest();
      shownResult = result;
      model = buildModel(result, dfa);
      dOrig = deltaOf(model.original);
      dMin = deltaOf(model.minimized);
      render();
    },
    stop: stopTest,
  };
}
