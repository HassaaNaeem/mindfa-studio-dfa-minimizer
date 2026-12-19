// Edit & Validate stage: wires the canvas, toolbar, inspector, symbol picker,
// transition table and validation panel to the store.
import { api } from "../api.js";
import { store } from "../state.js";
import { esc, icons, toast } from "../ui.js";
import { initCanvas, layeredLayout } from "./canvas.js";
import * as ops from "./ops.js";
import { renderTable } from "./table.js";
import { renderIssues } from "./validation-panel.js";
import { openSamples } from "../samples.js";

let canvas;
let mode = "select"; // select | state | transition
let pendingFrom = null; // first click in transition mode
let validateToken = 0;
let validateTimer = null;
let onUploadRequest = () => {};

const $ = (sel) => document.querySelector(sel);

const HINTS = {
  select:
    "Drag states to move them · Click to select · Double-click empty space to add a state",
  state: "Click anywhere on the canvas to add a state",
  transition:
    "Click the FROM state, then the TO state (click the same state twice for a self-loop)",
};

/** Split "a, b c" into ["a","b","c"]. */
const parseSymbols = (text) =>
  text
    .split(/[\s,]+/)
    .map((s) => s.trim())
    .filter(Boolean);

// ---------------------------------------------------------------- toolbar
const TOOLS = [
  { mode: "select", icon: "select", title: "Select / move (V)" },
  { mode: "state", icon: "state", title: "Add state (N)" },
  { mode: "transition", icon: "transition", title: "Add transition (T)" },
  "sep",
  {
    action: "set-start",
    icon: "start",
    title: "Make selected state the start state (S)",
  },
  { action: "toggle-final", icon: "final", title: "Toggle final state (F)" },
  { action: "delete", icon: "trash", title: "Delete selection (Del)" },
  "sep",
  { action: "layout", icon: "layout", title: "Auto-arrange (L)" },
  { action: "fit", icon: "fit", title: "Fit to screen" },
  "sep",
  { action: "undo", icon: "undo", title: "Undo (Ctrl+Z)" },
  { action: "redo", icon: "redo", title: "Redo (Ctrl+Y)" },
  "sep",
  { action: "samples", icon: "samples", title: "Load a sample" },
  { action: "photo", icon: "camera", title: "Upload a photo of a DFA" },
  { action: "import", icon: "upload", title: "Import JSON" },
  { action: "export", icon: "download", title: "Export JSON" },
  { action: "clear", icon: "clear", title: "Clear everything" },
];

function buildToolbar() {
  const bar = $("#toolbar");
  bar.innerHTML = TOOLS.map((t) =>
    t === "sep"
      ? `<span class="tool-sep"></span>`
      : `<button class="tool" ${t.mode ? `data-mode="${t.mode}"` : `data-action="${t.action}"`}
       title="${esc(t.title)}" aria-label="${esc(t.title)}">${icons[t.icon]}</button>`,
  ).join("");
  bar.addEventListener("click", (e) => {
    const b = e.target.closest(".tool");
    if (!b || b.disabled) return;
    if (b.dataset.mode) setMode(b.dataset.mode);
    else runAction(b.dataset.action);
  });
}

function setMode(m) {
  mode = m;
  pendingFrom = null;
  canvas.setPending(null);
  document
    .querySelectorAll(".tool[data-mode]")
    .forEach((b) => b.classList.toggle("active", b.dataset.mode === m));
  $("#canvas-hint").textContent = HINTS[m];
  $("#cy").dataset.mode = m;
}

function refreshToolbar() {
  const sel = store.get().selection;
  const node = sel?.kind === "node";
  const set = (action, on) => {
    const b = document.querySelector(`.tool[data-action="${action}"]`);
    if (b) b.disabled = !on;
  };
  set("set-start", node);
  set("toggle-final", node);
  set("delete", !!sel);
  set("undo", store.canUndo());
  set("redo", store.canRedo());
  const hasStates = store.get().dfa.states.length > 0;
  set("layout", hasStates);
  set("fit", hasStates);
  set("export", hasStates);
  set("clear", hasStates);
}

// ---------------------------------------------------------------- actions
function commit(dfa) {
  store.commit(dfa);
}

function runAction(action) {
  const { dfa, selection } = store.get();
  switch (action) {
    case "set-start":
      if (selection?.kind === "node") commit(ops.setStart(dfa, selection.id));
      break;
    case "toggle-final":
      if (selection?.kind === "node")
        commit(ops.toggleFinal(dfa, selection.id));
      break;
    case "delete":
      deleteSelection();
      break;
    case "layout":
      autoLayout(true);
      break;
    case "fit":
      canvas.fit();
      break;
    case "undo":
      store.undo();
      break;
    case "redo":
      store.redo();
      break;
    case "samples":
      openSamples();
      break;
    case "photo":
      onUploadRequest();
      break;
    case "import":
      $("#import-file").click();
      break;
    case "export":
      exportJson();
      break;
    case "clear":
      commit(ops.emptyDfa());
      store.set({ selection: null }, "selection");
      toast("Canvas cleared", {
        action: { label: "Undo", run: () => store.undo() },
      });
      break;
  }
}

function deleteSelection() {
  const { dfa, selection } = store.get();
  if (!selection) return;
  if (selection.kind === "node") {
    const n = dfa.transitions.filter(
      (t) => t.from === selection.id || t.to === selection.id,
    ).length;
    const label = dfa.states.find((s) => s.id === selection.id)?.label;
    commit(ops.removeState(dfa, selection.id));
    toast(`Deleted ${label}${n ? ` and ${n} arrow${n > 1 ? "s" : ""}` : ""}`, {
      action: { label: "Undo", run: () => store.undo() },
    });
  } else {
    commit(ops.setEdgeSymbols(dfa, selection.from, selection.to, []));
    toast("Deleted transition", {
      action: { label: "Undo", run: () => store.undo() },
    });
  }
  store.set({ selection: null }, "selection");
}

/** Give every state a position. `force` re-arranges all states (one undoable step). */
export function autoLayout(force = false) {
  const { dfa } = store.get();
  if (!dfa.states.length) return;
  const missing = dfa.states.some(
    (s) => typeof s.x !== "number" || typeof s.y !== "number",
  );
  if (!force && !missing) return;
  const pos = layeredLayout(dfa);
  let next = dfa;
  for (const s of dfa.states) {
    if (force || typeof s.x !== "number" || typeof s.y !== "number")
      next = ops.moveState(next, s.id, pos[s.id].x, pos[s.id].y);
  }
  store.commit(next, { record: force });
  setTimeout(() => canvas.fit(), 0);
}

function exportJson() {
  const blob = new Blob([JSON.stringify(store.get().dfa, null, 2)], {
    type: "application/json",
  });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = "dfa.json";
  a.click();
  URL.revokeObjectURL(a.href);
}

function importJson(file) {
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const data = JSON.parse(reader.result);
      if (!data || !Array.isArray(data.states))
        throw new Error("missing 'states' list");
      store.load(data);
      autoLayout();
      canvas.fit();
      toast(`Imported ${data.states.length} states`);
    } catch (err) {
      toast(`That file isn't a DFA in MinDFA's JSON format (${err.message}).`, {
        kind: "error",
        ms: 6000,
      });
    }
  };
  reader.readAsText(file);
}

// ---------------------------------------------------------------- canvas gestures
function addStateAt(pos) {
  const { dfa, id } = ops.addState(
    store.get().dfa,
    Math.round(pos.x),
    Math.round(pos.y),
  );
  commit(dfa);
  store.set({ selection: { kind: "node", id } }, "selection");
}

function onTapNode(id) {
  if (mode !== "transition") {
    store.set({ selection: { kind: "node", id } }, "selection");
    return;
  }
  if (!pendingFrom) {
    pendingFrom = id;
    canvas.setPending(id);
    $("#canvas-hint").textContent =
      "Now click the TO state (or the same state for a self-loop). Esc cancels.";
    return;
  }
  const from = pendingFrom;
  pendingFrom = null;
  canvas.setPending(null);
  $("#canvas-hint").textContent = HINTS.transition;
  openSymbolPicker(from, id);
}

// ---------------------------------------------------------------- symbol picker
function openSymbolPicker(from, to) {
  const { dfa } = store.get();
  const pop = $("#symbol-picker");
  const current = new Set(ops.edgeSymbols(dfa, from, to));
  const label = (id) => esc(dfa.states.find((s) => s.id === id)?.label);
  pop.innerHTML = `
    <div class="pop-title">Transition <b>${label(from)}</b> → <b>${label(to)}</b></div>
    <div class="pop-sub">Which input symbols take this arrow?</div>
    <div class="sym-grid">${
      dfa.alphabet
        .map(
          (a) => `
      <label class="sym-check"><input type="checkbox" value="${esc(a)}" ${current.has(a) ? "checked" : ""}><span>${esc(a)}</span></label>`,
        )
        .join("") ||
      `<div class="pop-empty">The alphabet is empty. Type the symbols below (e.g. <code>a, b</code>).</div>`
    }</div>
    <input class="input" data-new placeholder="Add new symbol(s), e.g. a, b" />
    <div class="pop-actions">
      <button class="btn btn-ghost btn-sm" data-cancel>Cancel</button>
      <button class="btn btn-primary btn-sm" data-save>Save</button>
    </div>`;
  const a = canvas.renderedPosition(from),
    b = canvas.renderedPosition(to);
  const wrap = $("#canvas-wrap").getBoundingClientRect();
  const x = Math.min(Math.max((a.x + b.x) / 2 - 140, 10), wrap.width - 300);
  const y = Math.min(Math.max((a.y + b.y) / 2 + 30, 10), wrap.height - 250);
  pop.style.left = `${x}px`;
  pop.style.top = `${y}px`;
  pop.hidden = false;
  const input = pop.querySelector("[data-new]");
  (dfa.alphabet.length
    ? pop.querySelector("input[type=checkbox]")
    : input
  )?.focus();

  const close = () => {
    pop.hidden = true;
  };
  const save = () => {
    const chosen = [
      ...pop.querySelectorAll("input[type=checkbox]:checked"),
    ].map((c) => c.value);
    const extra = parseSymbols(input.value);
    let next = store.get().dfa;
    for (const s of extra) next = ops.addSymbol(next, s);
    next = ops.setEdgeSymbols(next, from, to, [...chosen, ...extra]);
    commit(next);
    if ([...chosen, ...extra].length) {
      store.set(
        { selection: { kind: "edge", id: `e:${from}->${to}`, from, to } },
        "selection",
      );
    }
    close();
  };
  pop.querySelector("[data-cancel]").onclick = close;
  pop.querySelector("[data-save]").onclick = save;
  pop.onkeydown = (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      save();
    }
    if (e.key === "Escape") {
      e.stopPropagation();
      close();
    }
  };
}

// ---------------------------------------------------------------- inspector
function renderInspector() {
  const { dfa, selection } = store.get();
  const el = $("#inspector");
  if (selection?.kind === "node") {
    const s = dfa.states.find((x) => x.id === selection.id);
    if (!s) return store.set({ selection: null }, "selection");
    const isFinal = dfa.finals.includes(s.id),
      isStart = dfa.start === s.id;
    const out = dfa.alphabet
      .map((a) => {
        const t = ops
          .targetsOf(dfa, s.id, a)
          .map((id) => dfa.states.find((x) => x.id === id)?.label);
        return `<li><code>δ(${esc(s.label)}, ${esc(a)})</code> = ${t.length ? esc(t.join(", ")) : `<span class="missing-text">missing</span>`}</li>`;
      })
      .join("");
    el.innerHTML = `
      <div class="insp-kind">State${s.trap ? ` <span class="chip">trap</span>` : ""}</div>
      <label class="field"><span>Name</span><input class="input" id="insp-label" value="${esc(s.label)}" maxlength="12"></label>
      <div class="toggles">
        <button class="toggle ${isStart ? "on" : ""}" data-insp="start" ${isStart ? "disabled" : ""}>${icons.start}<span>${isStart ? "Start state" : "Make start"}</span></button>
        <button class="toggle ${isFinal ? "on" : ""}" data-insp="final">${icons.final}<span>${isFinal ? "Final ✓" : "Make final"}</span></button>
      </div>
      ${dfa.alphabet.length ? `<ul class="delta-list">${out}</ul>` : ""}
      <button class="btn btn-ghost btn-sm danger" data-insp="delete">${icons.trash} Delete state</button>`;
    const input = el.querySelector("#insp-label");
    input.addEventListener("change", () => {
      const v = input.value.trim();
      if (v && v !== s.label) commit(ops.renameState(store.get().dfa, s.id, v));
      else input.value = s.label;
    });
    input.addEventListener("keydown", (e) => {
      if (e.key === "Enter") input.blur();
    });
  } else if (selection?.kind === "edge") {
    const syms = ops.edgeSymbols(dfa, selection.from, selection.to);
    if (!syms.length) return store.set({ selection: null }, "selection");
    const lab = (id) => esc(dfa.states.find((x) => x.id === id)?.label);
    el.innerHTML = `
      <div class="insp-kind">Transition</div>
      <div class="insp-edge"><b>${lab(selection.from)}</b> → <b>${lab(selection.to)}</b></div>
      <div class="sym-grid">${dfa.alphabet
        .map(
          (a) => `
        <label class="sym-check"><input type="checkbox" value="${esc(a)}" ${syms.includes(a) ? "checked" : ""}><span>${esc(a)}</span></label>`,
        )
        .join("")}</div>
      <p class="insp-note">Unticking every symbol deletes the arrow.</p>
      <button class="btn btn-ghost btn-sm danger" data-insp="delete">${icons.trash} Delete transition</button>`;
    el.querySelectorAll("input[type=checkbox]").forEach((c) =>
      c.addEventListener("change", () => {
        const chosen = [
          ...el.querySelectorAll("input[type=checkbox]:checked"),
        ].map((x) => x.value);
        // symbols on this arrow that are NOT in Σ are kept, so the validator can still report them
        const foreign = ops
          .edgeSymbols(store.get().dfa, selection.from, selection.to)
          .filter((s) => !dfa.alphabet.includes(s));
        commit(
          ops.setEdgeSymbols(store.get().dfa, selection.from, selection.to, [
            ...chosen,
            ...foreign,
          ]),
        );
      }),
    );
  } else {
    el.innerHTML = `
      <div class="insp-kind">Getting started</div>
      <ol class="tips">
        <li>Choose <b>Add state</b> (N) and click the canvas.</li>
        <li>Choose <b>Add transition</b> (T): click a state, then its target.</li>
        <li>Select a state to make it <b>start</b> (S) or <b>final</b> (F).</li>
        <li>Fix anything listed under <b>Problems</b>, then press <b>Minimize</b>.</li>
      </ol>`;
  }
  el.querySelectorAll("[data-insp]").forEach((b) =>
    b.addEventListener("click", () => {
      if (b.dataset.insp === "delete") deleteSelection();
      else runAction(b.dataset.insp === "start" ? "set-start" : "toggle-final");
    }),
  );
}

// ---------------------------------------------------------------- validation
function scheduleValidation() {
  clearTimeout(validateTimer);
  store.set({ validating: true }, "validation");
  validateTimer = setTimeout(async () => {
    const token = ++validateToken;
    const dfa = store.get().dfa;
    try {
      const res = await api.validate(dfa);
      if (token !== validateToken) return; // a newer edit is already being checked
      store.set(
        {
          issues: res.issues,
          valid: res.valid,
          validating: false,
          serverError: null,
        },
        "validation",
      );
    } catch (err) {
      if (token !== validateToken) return;
      store.set(
        {
          issues: [],
          valid: false,
          validating: false,
          serverError: err.message,
        },
        "validation",
      );
    }
  }, 220);
}

function renderStatus() {
  const { valid, validating, issues, serverError, dfa } = store.get();
  const pill = $("#valid-pill");
  const errors = issues.filter((i) => i.severity === "error").length;
  if (serverError) {
    pill.className = "pill pill-error";
    pill.textContent = "Engine offline";
  } else if (validating) {
    pill.className = "pill";
    pill.textContent = "Checking…";
  } else if (!dfa.states.length) {
    pill.className = "pill";
    pill.textContent = "Empty";
  } else if (valid) {
    pill.className = "pill pill-ok";
    pill.textContent = "✓ Valid DFA";
  } else {
    pill.className = "pill pill-error";
    pill.textContent = `${errors} error${errors === 1 ? "" : "s"}`;
  }
  const unreviewed = needsReview();
  $("#btn-minimize").disabled = !valid || validating || unreviewed;
  $("#btn-minimize").title = unreviewed
    ? 'First check the draft against your photo and tick "I\'ve checked this DFA"'
    : valid
      ? "Start the step-by-step minimization"
      : "Fix the errors first: minimization needs a valid DFA";
  renderIssues($("#issues"), store.get(), {
    onShow: (ids) => canvas.highlight(ids),
    onHoverEnd: () => canvas.clearHighlight(),
    onQuickFix: quickFix,
  });
}

async function quickFix(kind) {
  if (kind !== "add_trap_state") return;
  try {
    const res = await api.quickfixTrap(store.get().dfa);
    store.commit(ops.normalize(res.dfa));
    autoLayout();
    toast("Added a trap state for every missing transition", {
      action: { label: "Undo", run: () => store.undo() },
    });
  } catch (err) {
    toast(`Couldn't add the trap state: ${err.message}`, { kind: "error" });
  }
}

// ---------------------------------------------------------------- photo review
export const needsReview = () =>
  !!store.get().review && !store.get().review.confirmed;

function updateReview(patch) {
  store.set({ review: { ...store.get().review, ...patch } }, "review");
}

function renderReview() {
  const { review, dfa } = store.get();
  const bar = $("#review-bar"),
    layer = $("#photo-layer");
  if (!review) {
    bar.hidden = true;
    layer.hidden = true;
    layer.removeAttribute("src");
    canvas.setDoubts();
    return;
  }
  if (layer.getAttribute("src") !== review.photo) layer.src = review.photo;
  layer.hidden = !review.showPhoto;
  layer.style.width = `${review.photoW}px`;
  layer.style.height = `${review.photoH}px`;
  const seen = new Set(review.seen || []);
  if (review.confirmed) canvas.setDoubts();
  else
    canvas.setDoubts(
      review.doubtStates.filter((id) => !seen.has(id)),
      review.doubtEdges.map((e) => e.key).filter((k) => !seen.has(k)),
    );

  const lab = (id) => esc(dfa.states.find((s) => s.id === id)?.label ?? "?");
  const exists = (id) => dfa.states.some((s) => s.id === id);
  const items = [
    ...review.doubtStates
      .filter(exists)
      .map((id) => ({
        id,
        kind: "node",
        text: `<b>${lab(id)}</b>: name may be misread`,
      })),
    ...review.doubtEdges
      .filter((e) => exists(e.from) && exists(e.to))
      .map((e) => ({
        id: e.key,
        kind: "edge",
        from: e.from,
        to: e.to,
        text: `<b>${lab(e.from)} → ${lab(e.to)}</b>: ${esc(e.why.join("; ") || "check this arrow")}`,
      })),
  ];
  const photoBtn = `<label class="rv-switch"><input type="checkbox" data-rv="photo" ${review.showPhoto ? "checked" : ""}><span>Show photo behind</span></label>`;
  if (review.confirmed) {
    bar.className = "review-bar panel done";
    bar.innerHTML = `<div class="rv-row"><span class="rv-icon">✓</span>
      <span class="rv-title">Draft from your photo: reviewed</span>${photoBtn}
      <button class="btn btn-ghost btn-sm" data-rv="unconfirm">Review again</button>
      <button class="btn btn-ghost btn-sm" data-rv="remove">Remove photo</button></div>`;
  } else {
    const n = items.filter((it) => !seen.has(it.id)).length;
    bar.className = "review-bar panel";
    bar.innerHTML = `<div class="rv-row">
        <span class="rv-icon">📷</span>
        <div class="rv-text"><span class="rv-title">Draft read from your photo: please check it</span>
          <span class="rv-sub">${
            n
              ? `${n} item${n === 1 ? "" : "s"} the reader wasn't sure about ${n === 1 ? "is" : "are"} outlined in <b class="rv-orange">orange</b>. Click one to check it.`
              : items.length
                ? "You've looked at every outlined item. Compare the whole draft with your drawing, then confirm below."
                : "Everything was read clearly, but compare the draft with your drawing before minimizing."
          }${review.ocr ? "" : " Text reading was off, so names and symbols are placeholders."}</span></div>
        ${photoBtn}
      </div>
      ${
        items.length || review.notes.length
          ? `<ul class="rv-list">
        ${review.notes.map((t) => `<li class="rv-note">${esc(t)}</li>`).join("")}
        ${items.map((it, i) => `<li class="${seen.has(it.id) ? "seen" : ""}"><button class="link-btn rv-item" data-i="${i}">${it.text}</button></li>`).join("")}</ul>`
          : ""
      }
      <label class="rv-confirm"><input type="checkbox" data-rv="confirm"><span>I've checked this DFA against my drawing</span></label>`;
    bar.querySelectorAll(".rv-item").forEach((b) =>
      b.addEventListener("click", () => {
        const it = items[Number(b.dataset.i)];
        store.set(
          {
            selection:
              it.kind === "node"
                ? { kind: "node", id: it.id }
                : { kind: "edge", id: it.id, from: it.from, to: it.to },
          },
          "selection",
        );
        canvas.center(it.id);
      }),
    );
  }
  bar.hidden = false;
  bar
    .querySelector('[data-rv="photo"]')
    .addEventListener("change", (e) =>
      updateReview({ showPhoto: e.target.checked }),
    );
  bar.querySelector('[data-rv="confirm"]')?.addEventListener("change", (e) => {
    if (e.target.checked) {
      updateReview({ confirmed: true });
      toast("Reviewed: you can minimize now");
    }
  });
  bar
    .querySelector('[data-rv="unconfirm"]')
    ?.addEventListener("click", () => updateReview({ confirmed: false }));
  bar
    .querySelector('[data-rv="remove"]')
    ?.addEventListener("click", () => store.set({ review: null }, "review"));
}

/** Selecting an orange item counts as looking at it: its outline goes away. */
function markSeen(sel) {
  const r = store.get().review;
  if (!r || !sel) return;
  const seen = r.seen || [];
  if (seen.includes(sel.id)) return;
  if (
    r.doubtStates.includes(sel.id) ||
    r.doubtEdges.some((e) => e.key === sel.id)
  )
    updateReview({ seen: [...seen, sel.id] });
}

// ---------------------------------------------------------------- init
export function initEditor({ onMinimize, onUpload }) {
  if (onUpload) onUploadRequest = onUpload;
  buildToolbar();
  canvas = initCanvas($("#cy"), {
    onTapBackground: (pos) => {
      if (mode === "state") addStateAt(pos);
      else {
        pendingFrom = null;
        canvas.setPending(null);
        store.set({ selection: null }, "selection");
      }
      $("#symbol-picker").hidden = true;
    },
    onDoubleTapBackground: (pos) => {
      if (mode === "select") addStateAt(pos);
    },
    onTapNode,
    onTapEdge: (id, from, to) => {
      if (mode === "transition") return;
      store.set({ selection: { kind: "edge", id, from, to } }, "selection");
    },
    onDoubleTapEdge: (from, to) => openSymbolPicker(from, to),
    onMoveNode: (id, x, y) => {
      const s = store.get().dfa.states.find((st) => st.id === id);
      if (s && (Math.round(x) !== s.x || Math.round(y) !== s.y))
        commit(ops.moveState(store.get().dfa, id, x, y));
    },
  });
  setMode("select");
  canvas.onViewport(({ pan, zoom }) => {
    $("#photo-layer").style.transform =
      `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`;
  });

  $("#import-file").addEventListener("change", (e) => {
    if (e.target.files[0]) importJson(e.target.files[0]);
    e.target.value = "";
  });
  $("#btn-minimize").addEventListener("click", () => {
    if (store.get().valid) onMinimize();
  });

  // keyboard shortcuts (only on the edit stage, never while typing)
  document.addEventListener("keydown", (e) => {
    if (store.get().stage !== "edit" || document.getElementById("modal"))
      return;
    if (e.target.closest("input, textarea, select, [contenteditable]")) return;
    const k = e.key.toLowerCase();
    if ((e.ctrlKey || e.metaKey) && k === "z" && !e.shiftKey) {
      e.preventDefault();
      store.undo();
    } else if (
      (e.ctrlKey || e.metaKey) &&
      (k === "y" || (k === "z" && e.shiftKey))
    ) {
      e.preventDefault();
      store.redo();
    } else if (e.ctrlKey || e.metaKey || e.altKey) return;
    else if (k === "v") setMode("select");
    else if (k === "n") setMode("state");
    else if (k === "t") setMode("transition");
    else if (k === "s") runAction("set-start");
    else if (k === "f") runAction("toggle-final");
    else if (k === "l") runAction("layout");
    else if (k === "delete" || k === "backspace") {
      e.preventDefault();
      deleteSelection();
    } else if (k === "escape") {
      pendingFrom = null;
      canvas.setPending(null);
      $("#symbol-picker").hidden = true;
      setMode(mode);
      store.set({ selection: null }, "selection");
    }
  });

  store.subscribe((state, change) => {
    if (change === "dfa") {
      canvas.render(state.dfa, { selection: state.selection });
      renderTable($("#ttable"), $("#alphabet"), state.dfa);
      renderInspector();
      refreshToolbar();
      $("#canvas-empty").hidden = state.dfa.states.length > 0;
      scheduleValidation();
    } else if (change === "selection") {
      canvas.cy.elements().unselect();
      if (state.selection) canvas.cy.$id(state.selection.id).select();
      renderInspector();
      refreshToolbar();
      markSeen(state.selection);
    }
    if (change === "review" || change === "dfa") renderReview();
    if (change === "validation" || change === "dfa" || change === "review")
      renderStatus();
  });

  // first paint
  const s = store.get();
  canvas.render(s.dfa);
  renderTable($("#ttable"), $("#alphabet"), s.dfa);
  renderInspector();
  refreshToolbar();
  $("#canvas-empty").hidden = s.dfa.states.length > 0;
  scheduleValidation();

  return {
    /** Called when the stage becomes visible (Cytoscape needs a visible container to size itself). */
    shown(mode_) {
      canvas.resize();
      canvas.fit();
      if (mode_ === "table") $("#alphabet input")?.focus();
    },
    autoLayout,
    fit: () => canvas.fit(),
  };
}
