// App entry: stage navigation, landing demo, editor, minimize gate, server health check.
import { api } from "./api.js";
import { store } from "./state.js";
import { initDemo } from "./demo.js";
import { initEditor, needsReview } from "./editor/editor.js";
import { draftFromRecognition, openUpload } from "./upload/upload.js";
import { initPlayer } from "./player/player.js";
import { initResult } from "./result/result.js";
import { emptyDfa } from "./editor/ops.js";
import { openSamples, setSampleHandler } from "./samples.js";
import { esc, toast } from "./ui.js";
import { initHelp } from "./help.js";

const $ = (s) => document.querySelector(s);
initHelp();
const demo = initDemo(document.getElementById("demo"));

// Restore the DFA from the last visit (not an undo step).
const saved = store.saved();
if (saved) store.commit(saved, { record: false });

const editor = initEditor({
  onMinimize: () => showStage("minimize"),
  onUpload: startUpload,
});

// ---------------------------------------------------------------- upload a photo
function startUpload() {
  openUpload((r) => {
    const { dfa, review } = draftFromRecognition(r);
    store.load(dfa);
    store.set({ review }, "review");
    showStage("edit");
    const n = review.doubtStates.length + review.doubtEdges.length;
    toast(
      `Read ${dfa.states.length} states and ${dfa.transitions.length} arrows${n ? `: ${n} to check` : ""}`,
      {
        ms: 6000,
        action: {
          label: "Undo",
          run: () => {
            store.undo();
            store.set({ review: null }, "review");
          },
        },
      },
    );
  });
}

// ---------------------------------------------------------------- stages
function showStage(name, opts = {}) {
  const btn = document.querySelector(`.step-btn[data-stage="${name}"]`);
  if (btn?.disabled) return;
  document
    .querySelectorAll(".stage")
    .forEach((s) => s.classList.toggle("active", s.id === `stage-${name}`));
  document.querySelectorAll(".step-btn").forEach((b) => {
    if (b.dataset.stage === name) b.setAttribute("aria-current", "step");
    else b.removeAttribute("aria-current");
  });
  if (name === "input") {
    demo.restart();
    refreshContinue();
  } else demo.stop();
  store.set({ stage: name }, "stage");
  window.scrollTo({ top: 0, behavior: "smooth" });
  if (name === "edit") requestAnimationFrame(() => editor.shown(opts.focus));
  if (name === "minimize") renderMinimize();
  else player.stop();
  if (name === "result") renderResult();
  else resultView.stop();
}

function refreshStepper() {
  const { valid, validating, result } = store.get();
  const step3 = $('.step-btn[data-stage="minimize"]');
  const unreviewed = needsReview();
  step3.disabled = !valid || validating || unreviewed;
  step3.title = unreviewed
    ? "Check the draft from your photo first"
    : step3.disabled
      ? "Available once the DFA is valid"
      : "";
  const step4 = $('.step-btn[data-stage="result"]');
  step4.disabled = !result;
  step4.title = step4.disabled ? "Available after minimization" : "";
}

function refreshContinue() {
  const n = store.get().dfa.states.length;
  const b = $("#btn-continue");
  b.hidden = n === 0;
  b.textContent = `Continue your DFA (${n} state${n === 1 ? "" : "s"}) →`;
}

// ---------------------------------------------------------------- entry points
function startNew(focus) {
  if (store.get().dfa.states.length) {
    store.load(emptyDfa());
    toast("Started a new, empty DFA", {
      action: { label: "Undo", run: () => store.undo() },
    });
  }
  showStage("edit", { focus });
}

document
  .querySelectorAll(".step-btn")
  .forEach((b) =>
    b.addEventListener("click", () => showStage(b.dataset.stage)),
  );
document
  .querySelectorAll("[data-goto]")
  .forEach((el) =>
    el.addEventListener("click", () => showStage(el.dataset.goto)),
  );
document
  .querySelectorAll("[data-start]")
  .forEach((el) =>
    el.addEventListener("click", () => startNew(el.dataset.start)),
  );
document
  .querySelectorAll("[data-upload]")
  .forEach((el) => el.addEventListener("click", startUpload));
document
  .querySelectorAll("[data-open-samples]")
  .forEach((el) => el.addEventListener("click", openSamples));
$("#btn-continue").addEventListener("click", () => showStage("edit"));

setSampleHandler((name) => {
  editor.autoLayout();
  showStage("edit");
  toast(`Loaded sample: ${name}`);
});

// ---------------------------------------------------------------- minimize stage: animated player
const player = initPlayer($("#min-player"), {
  onExit: () => showStage("edit"),
  onResult: () => showStage("result"),
});
let playedResult = null; // the result object the player currently shows

async function renderMinimize() {
  const lock = $("#min-lock"),
    host = $("#min-player");
  const { valid, issues, dfa, result } = store.get();
  const showLock = (html) => {
    player.stop();
    host.hidden = true;
    lock.hidden = false;
    lock.innerHTML = html;
    lock
      .querySelector("[data-back]")
      ?.addEventListener("click", () => showStage("edit"));
  };
  if (!valid) {
    const errors = issues.filter((i) => i.severity === "error");
    return showLock(`<div class="panel lock">
      <div class="lock-icon">🔒</div>
      <h2>This DFA is invalid</h2>
      <p>Minimization requires a valid DFA, so no result is shown. Fix ${errors.length} error${errors.length === 1 ? "" : "s"}:</p>
      <ul>${errors.map((e) => `<li><b>${esc(e.code)}</b> ${esc(e.what)}</li>`).join("")}</ul>
      <button class="btn btn-primary" data-back>← Back to the editor</button></div>`);
  }
  // Same DFA as last time: keep the player where it was.
  if (result && result === playedResult) {
    lock.hidden = true;
    host.hidden = false;
    requestAnimationFrame(() => player.shown());
    return;
  }
  showLock(
    `<div class="panel lock"><div class="spinner"></div><p>Minimizing…</p></div>`,
  );
  try {
    const fresh = result || (await api.minimize(dfa));
    if (store.get().dfa !== dfa) return; // the DFA changed while we waited
    store.set({ result: fresh, stale: false }, "result");
    playedResult = fresh;
    lock.hidden = true;
    host.hidden = false;
    requestAnimationFrame(() => player.load(fresh, dfa));
  } catch (err) {
    showLock(`<div class="panel lock"><h2>Couldn't minimize</h2><p>${esc(err.message)}</p>
      <button class="btn btn-ghost" data-back>← Back to the editor</button></div>`);
  }
}

// ---------------------------------------------------------------- result stage
const resultView = initResult($("#result-view"), {
  onReplay: () => showStage("minimize"),
  onEditMinimal: (dfa) => {
    store.load(dfa);
    showStage("edit");
    toast("The minimal DFA is now in the editor", {
      action: { label: "Undo", run: () => store.undo() },
    });
  },
});

function renderResult() {
  const { result, dfa } = store.get();
  if (!result) return showStage("edit");
  resultView.show(result, dfa);
}

store.subscribe((state, change) => {
  if (
    change === "validation" ||
    change === "dfa" ||
    change === "result" ||
    change === "review"
  )
    refreshStepper();
  if (change === "dfa") refreshContinue();
});
refreshStepper();
refreshContinue();

// ---------------------------------------------------------------- server status
async function checkServer() {
  const el = $("#server-status");
  try {
    const h = await api.health();
    el.textContent = `Engine ready · v${h.version}`;
    el.className = "server-status ok";
  } catch {
    el.textContent = "Server offline";
    el.className = "server-status down";
  }
}
checkServer();
