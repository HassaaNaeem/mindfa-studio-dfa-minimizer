// Table-filling (Myhill–Nerode) view: the classic triangular table of state pairs.
// It's computed independently by the engine and must agree with the partition view;
// here it is shown in sync with the player (marks appear round by round).
import { esc } from "../ui.js";

const shade = (r) =>
  ["#fde2e1", "#fbc9c6", "#f7a9a4", "#f1857e", "#e9625a"][Math.min(r, 4)];

export function renderTableFilling(el, model, upto, { onPair } = {}) {
  const states = model.reachable;
  const tf = model.result.table_filling;
  const wit = {};
  model.result.witnesses.forEach((w) => {
    wit[`${w.p}|${w.q}`] = w;
  });
  const L = (id) => esc(model.labels[id]);

  if (states.length < 2) {
    el.innerHTML = `<h3>Table-filling check</h3><p>Only one reachable state, so there are no pairs to compare.</p>`;
    return;
  }
  const done = upto === Infinity;
  let rows = "";
  for (let i = 1; i < states.length; i++) {
    let cells = "";
    for (let j = 0; j < i; j++) {
      const key = `${states[j]}|${states[i]}`;
      const m = tf.marks[key];
      if (m && m.round <= upto) {
        cells += `<td class="tf-x" style="--tfbg:${shade(m.round)}" data-key="${esc(key)}">✕<sub>${m.round}</sub></td>`;
      } else if (done) {
        cells += `<td class="tf-eq" data-key="${esc(key)}">≡</td>`;
      } else {
        cells += `<td class="tf-open" data-key="${esc(key)}"></td>`;
      }
    }
    rows += `<tr><th>${L(states[i])}</th>${cells}${"<td class='tf-none'></td>".repeat(states.length - 1 - i)}</tr>`;
  }
  rows += `<tr><th></th>${states
    .slice(0, -1)
    .map((s) => `<th>${L(s)}</th>`)
    .join("")}</tr>`;

  el.innerHTML = `<h3>Table-filling check</h3>
    <p class="note">${
      upto < 0
        ? "Marks appear here from P₀ onwards."
        : "✕ₖ = pair told apart in round k. " +
          (done
            ? "≡ = never marked, so equivalent."
            : "Empty = not told apart yet.")
    }
      Hover a cell for the reason.</p>
    <table class="tf-table">${rows}</table>
    <div class="tf-info" aria-live="polite">Both methods give exactly the same groups. The engine checks this on every run.</div>`;

  const info = el.querySelector(".tf-info");
  el.querySelectorAll("td[data-key]").forEach((td) =>
    td.addEventListener("mouseenter", () => {
      const [p, q] = td.dataset.key.split("|");
      const m = tf.marks[td.dataset.key];
      const w = wit[td.dataset.key];
      if (m && m.round <= upto) {
        const why =
          m.round === 0
            ? `one is final and the other isn't (ε tells them apart)`
            : `on '${esc(m.symbol)}' they go to ${L(m.via[0])} and ${L(m.via[1])}, a pair already marked`;
        info.innerHTML = `<b>${L(p)} ≠ ${L(q)}</b>: marked in round ${m.round} because ${why}.
        Shortest distinguishing string: <code>${esc(w?.shown ?? "?")}</code>
        ${onPair ? ` <button class="link-btn" data-run>▶ run it</button>` : ""}`;
        info
          .querySelector("[data-run]")
          ?.addEventListener("click", () => onPair(w));
      } else if (done) {
        info.innerHTML = `<b>${L(p)} ≡ ${L(q)}</b>: never marked, so no string tells them apart. They merge.`;
      } else {
        info.innerHTML = `<b>${L(p)}, ${L(q)}</b>: not told apart yet.`;
      }
    }),
  );
}
