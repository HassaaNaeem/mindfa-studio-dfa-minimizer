// Alphabet chips + editable transition table, synced both ways with the canvas
// (both read from and write to the same store).
// Rows = states, columns = Start / Final / one per symbol, cells = δ(state, symbol).
import { store } from "../state.js";
import { esc, toast } from "../ui.js";
import { layeredLayout } from "./canvas.js";
import * as ops from "./ops.js";

const parseSymbols = (text) =>
  text
    .split(/[\s,]+/)
    .map((s) => s.trim())
    .filter(Boolean);

export function renderTable(tableEl, alphaEl, dfa) {
  renderAlphabet(alphaEl, dfa);
  if (!dfa.states.length) {
    tableEl.innerHTML = `<div class="table-empty">No states yet.
      <button class="btn btn-ghost btn-sm" data-add-row>+ Add a state</button></div>`;
    tableEl.querySelector("[data-add-row]").onclick = addRow;
    return;
  }
  const label = (id) => dfa.states.find((s) => s.id === id)?.label ?? "?";
  const options = (selected) =>
    `<option value="">—</option>` +
    dfa.states
      .map(
        (s) =>
          `<option value="${esc(s.id)}" ${s.id === selected ? "selected" : ""}>${esc(s.label)}</option>`,
      )
      .join("");

  const head = `<tr><th class="col-state">State</th><th title="Exactly one start state">Start</th><th title="Accepting states">Final</th>
    ${dfa.alphabet.map((a) => `<th class="col-sym">δ(·, <b>${esc(a)}</b>)</th>`).join("")}<th></th></tr>`;
  const rows = dfa.states
    .map((s) => {
      const cells = dfa.alphabet
        .map((a) => {
          const t = ops.targetsOf(dfa, s.id, a);
          if (t.length > 1) {
            return `<td class="cell conflict" title="Nondeterministic: pick one target">
          <select data-cell data-from="${esc(s.id)}" data-sym="${esc(a)}">
            <option value="__keep" selected>⚠ ${esc(t.map(label).join(", "))}</option>${options(null)}</select></td>`;
          }
          return `<td class="cell ${t.length ? "" : "missing"}" ${t.length ? "" : `title="Missing transition"`}>
        <select data-cell data-from="${esc(s.id)}" data-sym="${esc(a)}">${options(t[0])}</select></td>`;
        })
        .join("");
      return `<tr data-row="${esc(s.id)}" class="${s.trap ? "trap-row" : ""}">
      <td class="col-state"><input class="cell-input" data-label="${esc(s.id)}" value="${esc(s.label)}" maxlength="12" aria-label="State name"></td>
      <td class="center"><input type="radio" name="start-radio" data-start="${esc(s.id)}" ${dfa.start === s.id ? "checked" : ""} aria-label="Start state"></td>
      <td class="center"><input type="checkbox" data-final="${esc(s.id)}" ${dfa.finals.includes(s.id) ? "checked" : ""} aria-label="Final state"></td>
      ${cells}
      <td class="center"><button class="icon-btn" data-del="${esc(s.id)}" title="Delete state" aria-label="Delete ${esc(s.label)}">✕</button></td>
    </tr>`;
    })
    .join("");

  tableEl.innerHTML = `
    <table class="ttable">${head}${rows}</table>
    <div class="table-foot">
      <button class="btn btn-ghost btn-sm" data-add-row>+ Add state</button>
      ${dfa.alphabet.length ? "" : `<span class="hint-text">Add symbols to Σ above to fill in transitions.</span>`}
    </div>`;

  tableEl.querySelectorAll("[data-cell]").forEach((sel) =>
    sel.addEventListener("change", () => {
      if (sel.value === "__keep") return;
      store.commit(
        ops.setTarget(
          store.get().dfa,
          sel.dataset.from,
          sel.dataset.sym,
          sel.value || null,
        ),
      );
    }),
  );
  tableEl.querySelectorAll("[data-label]").forEach((inp) => {
    inp.addEventListener("change", () => {
      const v = inp.value.trim();
      if (v)
        store.commit(ops.renameState(store.get().dfa, inp.dataset.label, v));
      else inp.value = label(inp.dataset.label);
    });
    inp.addEventListener("keydown", (e) => {
      if (e.key === "Enter") inp.blur();
    });
  });
  tableEl
    .querySelectorAll("[data-start]")
    .forEach((r) =>
      r.addEventListener("change", () =>
        store.commit(ops.setStart(store.get().dfa, r.dataset.start)),
      ),
    );
  tableEl
    .querySelectorAll("[data-final]")
    .forEach((c) =>
      c.addEventListener("change", () =>
        store.commit(ops.toggleFinal(store.get().dfa, c.dataset.final)),
      ),
    );
  tableEl.querySelectorAll("[data-del]").forEach((b) =>
    b.addEventListener("click", () => {
      store.commit(ops.removeState(store.get().dfa, b.dataset.del));
      toast("State deleted", {
        action: { label: "Undo", run: () => store.undo() },
      });
    }),
  );
  tableEl.querySelector("[data-add-row]").onclick = addRow;
  // highlight the row of the selected state
  const sel = store.get().selection;
  if (sel?.kind === "node")
    tableEl
      .querySelector(`[data-row="${CSS.escape(sel.id)}"]`)
      ?.classList.add("row-selected");
}

function addRow() {
  const dfa = store.get().dfa;
  // place the new state to the right of the existing drawing
  const xs = dfa.states.map((s) => s.x).filter((x) => typeof x === "number");
  const ys = dfa.states.map((s) => s.y).filter((y) => typeof y === "number");
  const x = xs.length ? Math.max(...xs) + 160 : 160;
  const y = ys.length ? ys.reduce((a, b) => a + b, 0) / ys.length : 260;
  store.commit(ops.addState(dfa, x, y).dfa);
}

function renderAlphabet(el, dfa) {
  el.innerHTML = `
    <span class="alpha-label">Σ =</span>
    <span class="alpha-brace">{</span>
    ${dfa.alphabet.map((a) => `<span class="sym-chip">${esc(a)}<button data-rm="${esc(a)}" aria-label="Remove ${esc(a)}">✕</button></span>`).join("")}
    <input class="input alpha-input" placeholder="${dfa.alphabet.length ? "add symbol" : "type symbols, e.g. a, b"}" aria-label="Add alphabet symbols">
    <span class="alpha-brace">}</span>`;
  const input = el.querySelector(".alpha-input");
  const add = () => {
    const syms = parseSymbols(input.value);
    if (!syms.length) return;
    let next = store.get().dfa;
    for (const s of syms) next = ops.addSymbol(next, s);
    store.commit(next);
    document.querySelector("#alphabet .alpha-input")?.focus();
  };
  input.addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.key === ",") {
      e.preventDefault();
      add();
    }
  });
  input.addEventListener("blur", add);
  el.querySelectorAll("[data-rm]").forEach((b) =>
    b.addEventListener("click", () => {
      const sym = b.dataset.rm,
        cur = store.get().dfa;
      const used = cur.transitions.filter((t) =>
        t.symbols.includes(sym),
      ).length;
      store.commit(ops.removeSymbol(cur, sym));
      toast(
        used
          ? `Removed '${sym}' from Σ and from ${used} arrow${used > 1 ? "s" : ""}`
          : `Removed '${sym}' from Σ`,
        { action: { label: "Undo", run: () => store.undo() } },
      );
    }),
  );
}

export { layeredLayout };
