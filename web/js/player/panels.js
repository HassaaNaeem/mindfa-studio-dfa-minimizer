// Side-panel content for each step. Elements marked with data-a="..." start hidden
// (class "pre") when the step is animated, and animations.js reveals them in sync with the graph.
import { esc } from "../ui.js";
import { blockColor, tint } from "./graph.js";
import { sub } from "./scene.js";

export const chip = (letter) =>
  letter
    ? `<span class="bchip" style="--c:${blockColor(letter)};--t:${tint(blockColor(letter), 0.3)}">${esc(letter)}</span>`
    : "";

const set = (model, ids) =>
  `{${ids.map((id) => esc(model.labels[id])).join(", ")}}`;

export function renderPanel(el, model, i, { animate }) {
  const step = model.steps[i];
  const pre = animate ? "pre" : "";
  const L = (id) => esc(model.labels[id]);
  let html = "";

  switch (step.kind) {
    case "overview": {
      const o = model.original;
      html = `<h3>The DFA M = (Q, Σ, δ, q₀, F)</h3>
        <dl class="tuple">
          <dt>Q</dt><dd>${set(
            model,
            o.states.map((s) => s.id),
          )}</dd>
          <dt>Σ</dt><dd>{${o.alphabet.map(esc).join(", ")}}</dd>
          <dt>q₀</dt><dd>${L(o.start)}</dd>
          <dt>F</dt><dd>${o.finals.length ? set(model, o.finals) : "∅"}</dd>
        </dl>
        <table class="mini-table"><tr><th>δ</th>${o.alphabet.map((a) => `<th>${esc(a)}</th>`).join("")}</tr>
          ${o.states
            .map(
              (
                s,
              ) => `<tr class="${pre}" data-a="row"><td><b>${L(s.id)}</b>${o.start === s.id ? " →" : ""}${o.finals.includes(s.id) ? " ★" : ""}</td>
            ${o.alphabet.map((a) => `<td>${L(model.delta[s.id]?.[a])}</td>`).join("")}</tr>`,
            )
            .join("")}
        </table>
        <p class="note">→ start state · ★ final state</p>`;
      break;
    }
    case "trap_state":
      html = `<h3>Trap state</h3><p>Missing moves now go to ${set(model, step.data.trap)}, which rejects and loops on every symbol.</p>
        <p class="note">This makes δ total without changing which strings are accepted.</p>`;
      break;
    case "reachability": {
      const levels = step.data.levels;
      html = `<h3>Breadth-first search from ${L(model.original.start)}</h3>
        <ol class="levels">${levels
          .map(
            (lv, k) => `<li class="${pre}" data-a="level" data-k="${k}">
          <span class="lv">distance ${k}</span>${lv.map((q) => `<span class="schip">${L(q)}</span>`).join("")}</li>`,
          )
          .join("")}</ol>
        ${
          step.data.removed.length
            ? `<div class="removed ${pre}" data-a="removed"><b>Never reached → removed:</b> ${step.data.removed.map((q) => `<span class="schip struck">${L(q)}</span>`).join("")}</div>`
            : `<div class="ok-box ${pre}" data-a="removed">✓ Every state is reachable.</div>`
        }`;
      break;
    }
    case "partition_p0": {
      const finals = new Set(step.data.final_blocks);
      html = `<h3>P₀: accepting vs. rejecting</h3>
        ${Object.entries(step.data.partition)
          .map(
            ([b, ms]) => `
          <div class="group-card ${pre}" data-a="group" data-b="${esc(b)}">${chip(b)}
            <div><b>${finals.has(b) ? "Final states" : "Non-final states"}</b><div>${set(model, ms)}</div></div></div>`,
          )
          .join("")}
        <p class="note">${
          Object.keys(step.data.partition).length === 2
            ? "Any final state differs from any non-final state on the empty string ε."
            : "Only one kind of state exists, so P₀ is a single group."
        }</p>`;
      break;
    }
    case "refine_round":
    case "stable": {
      const before =
        step.kind === "refine_round" ? step.data.before : step.data.partition;
      const after =
        step.kind === "refine_round" ? step.data.after : step.data.partition;
      const where = {};
      Object.entries(after).forEach(([b, ms]) =>
        ms.forEach((q) => {
          where[q] = b;
        }),
      );
      const splitBlocks = new Set((step.data.splits || []).map((s) => s.block));
      const k = step.data.round;
      html = `<h3>${step.kind === "stable" ? "Check" : "Refine"}: where does each state go?</h3>
        <p class="note">Each cell shows δ(state, symbol) and the group it belongs to in P${sub(k - 1)}.
          States stay together only if every column matches.</p>
        <table class="sig-table"><tr><th>State</th>${model.alphabet.map((a) => `<th>on <b>${esc(a)}</b></th>`).join("")}<th>P${sub(k)}</th></tr>
        ${Object.entries(before)
          .map(
            ([b, ms]) => `
          <tr class="grp"><td colspan="${model.alphabet.length + 2}">${chip(b)} Group ${esc(b)}
            ${splitBlocks.has(b) ? `<span class="tag split">splits</span>` : `<span class="tag same">stays together</span>`}</td></tr>
          ${ms
            .map(
              (q) => `<tr data-q="${esc(q)}"><td><b>${L(q)}</b></td>
            ${model.alphabet
              .map(
                (
                  a,
                  ai,
                ) => `<td class="sig ${pre}" data-a="sig" data-q="${esc(q)}" data-ai="${ai}">
              ${L(model.delta[q][a])} ${chip(step.data.signatures[q][ai])}</td>`,
              )
              .join("")}
            <td class="${pre}" data-a="new" data-q="${esc(q)}">${chip(where[q])}</td></tr>`,
            )
            .join("")}`,
          )
          .join("")}
        </table>
        ${step.kind === "stable" ? `<div class="ok-box ${pre}" data-a="stable">✓ No group splits: P${sub(k)} = P${sub(k - 1)}. The partition is stable.</div>` : ""}`;
      break;
    }
    case "merge": {
      const m = model.minimized;
      const checks = step.data.checks;
      const okCount = checks.filter((c) => c.ok).length;
      html = `<h3>Each group becomes one state</h3>
        <table class="mini-table"><tr><th>New state</th><th>Merged from</th><th></th></tr>
          ${Object.entries(step.data.partition)
            .map(
              ([b, ms]) => `<tr class="${pre}" data-a="row">
            <td>${chip(b)} <b>${L(`m_${b}`)}</b></td><td>${ms.length > 1 ? `${ms.length} states` : "itself"}</td>
            <td>${m.start === `m_${b}` ? "start" : ""}${m.finals.includes(`m_${b}`) ? " ★" : ""}</td></tr>`,
            )
            .join("")}
        </table>
        <div class="ok-box ${pre}" data-a="checks">✓ ${okCount}/${checks.length} transition checks agree: every member of a group moves to the same group on each symbol.</div>`;
      break;
    }
    case "result": {
      const st = model.result.stats;
      html = `<h3>Minimal DFA</h3>
        <div class="stats">
          <div class="stat"><b data-count="${st.original_states}">${st.original_states}</b><span>original</span></div>
          <div class="stat"><b data-count="${st.removed_unreachable.length}">${st.removed_unreachable.length}</b><span>unreachable</span></div>
          <div class="stat accent"><b data-count="${st.minimal_states}">${st.minimal_states}</b><span>minimal</span></div>
        </div>
        <p>${esc(model.result.message)}</p>
        <button class="btn btn-primary btn-sm" data-goto-result>See the full result →</button>`;
      break;
    }
  }
  el.innerHTML = html;
}
