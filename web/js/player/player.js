// Minimization player: replays the engine's step trace with GSAP animations.
// Forward by one step = animated; jumping or going back = instant (no stale half-animations).
import { esc } from "../ui.js";
import { animateStep, animateWitness } from "./animations.js";
import { createGraph } from "./graph.js";
import { chip, renderPanel } from "./panels.js";
import { buildModel, sceneAt, shortLabel, tfRoundAt } from "./scene.js";
import { renderTableFilling } from "./table-filling.js";

const SPEEDS = [0.5, 1, 1.5, 2];
const BANNERS = {
  already_minimal: {
    kind: "ok",
    title: "✓ This DFA is already minimal.",
    text: "Every state is reachable and every pair of states is distinguishable. The table-filling check is the proof.",
  },
  minimal_except_trap: {
    kind: "info",
    title: "Already minimal, apart from the trap state.",
    text: "Your partial DFA had no equivalent states. The complete minimal DFA also needs the trap state.",
  },
  minimal_after_unreachable_removal: {
    kind: "info",
    title: "Only unreachable states had to go.",
    text: "No states can be merged; removing the unreachable ones is enough.",
  },
};

export function initPlayer(root, { onExit, onResult }) {
  root.innerHTML = `
    <div class="stage-head">
      <div><h1 class="stage-title">Minimize</h1>
        <p class="stage-sub">Step through the algorithm. Each step animates on the graph and explains itself below.</p></div>
      <div class="stage-actions"><button class="btn btn-ghost" data-exit>← Edit the DFA</button></div>
    </div>
    <div id="pl-banner"></div>
    <div class="player">
      <div class="panel pl-main">
        <div class="pl-tabs" role="tablist">
          <button class="pl-tab active" data-view="partition" role="tab">Partition refinement</button>
          <button class="pl-tab" data-view="table" role="tab">Table-filling check</button>
        </div>
        <div id="pl-cy"></div>
        <div id="pl-legend" class="pl-legend"></div>
      </div>
      <aside class="panel pl-side" id="pl-side"></aside>
    </div>
    <div class="panel pl-explain">
      <div class="pl-count" id="pl-count"></div>
      <h2 id="pl-title"></h2>
      <p id="pl-text"></p>
      <div id="pl-witness" class="pl-witness"></div>
    </div>
    <div class="panel pl-controls">
      <div class="pl-buttons">
        <button class="ctl" data-ctl="first" title="First step (Home)">⏮</button>
        <button class="ctl" data-ctl="prev" title="Previous step (←)">◀</button>
        <button class="ctl ctl-play" data-ctl="play" title="Play / pause (Space)">▶</button>
        <button class="ctl" data-ctl="next" title="Next step, animated (→)">▶❘</button>
        <button class="ctl" data-ctl="last" title="Last step (End)">⏭</button>
        <button class="ctl" data-ctl="replay" title="Replay this step (R)">↻</button>
      </div>
      <div class="pl-timeline" id="pl-timeline"></div>
      <label class="pl-speed">Speed <select id="pl-speed">${SPEEDS.map((s) => `<option value="${s}" ${s === 1 ? "selected" : ""}>${s}×</option>`).join("")}</select></label>
    </div>`;

  const $ = (s) => root.querySelector(s);
  const g = createGraph($("#pl-cy"));
  let model = null,
    index = 0,
    tl = null,
    witnessTl = null,
    playing = false,
    nextCall = null,
    view = "partition";

  // ---------------------------------------------------------------- scene & UI
  let framed = ""; // which picture the camera is currently fitted to
  function applyScene(i) {
    const sc = sceneAt(model, i);
    const frame = sc.graph + "|" + sc.hidden.join(",");
    g.show(
      sc.graph === "minimized" ? model.minimized : model.original,
      sc.graph,
    );
    g.setHidden(sc.hidden, true);
    const ids = g.states().map((n) => n.id());
    ids.forEach((id) => g.setBlock(id, sc.blocks[id] || null));
    renderLegend(sc);
    if (frame !== framed) {
      g.fit(framed !== "");
      framed = frame;
    }
  }

  function renderLegend(sc) {
    const part = sc.partition;
    $("#pl-legend").innerHTML = part
      ? Object.entries(part)
          .map(
            ([b, ms]) =>
              `<span class="leg">${chip(b)} {${ms.map((q) => esc(model.labels[q])).join(", ")}}</span>`,
          )
          .join("")
      : `<span class="leg muted">No groups yet</span>`;
  }

  function renderSide(i, animate) {
    const side = $("#pl-side");
    if (view === "table") {
      renderTableFilling(side, model, tfRoundAt(model, i), {
        onPair: (w) => runWitness(w),
      });
    } else {
      renderPanel(side, model, i, { animate });
      side
        .querySelector("[data-goto-result]")
        ?.addEventListener("click", () => onResult());
    }
  }

  function renderText(i) {
    const step = model.steps[i];
    $("#pl-count").textContent = `${i + 1} / ${model.steps.length}`;
    $("#pl-title").textContent = step.title;
    $("#pl-text").textContent = step.explanation;
    // distinguishing strings for pairs told apart in this round
    const round =
      step.kind === "partition_p0"
        ? 0
        : step.kind === "refine_round"
          ? step.data.round
          : null;
    const ws =
      round === null
        ? []
        : model.result.witnesses.filter((w) => w.round === round);
    $("#pl-witness").innerHTML = ws.length
      ? `<span class="wl">Try it yourself: a string that tells them apart</span>` +
        ws
          .slice(0, 6)
          .map(
            (w, k) =>
              `<button class="wchip" data-w="${k}"><b>${esc(model.labels[w.p])}</b> vs <b>${esc(model.labels[w.q])}</b>
           <code>${esc(w.shown)}</code> ▶</button>`,
          )
          .join("") +
        (ws.length > 6
          ? `<span class="wl">+${ws.length - 6} more pairs</span>`
          : "")
      : "";
    $("#pl-witness")
      .querySelectorAll("[data-w]")
      .forEach((b) =>
        b.addEventListener("click", () => runWitness(ws[+b.dataset.w])),
      );

    $("#pl-timeline").innerHTML = model.steps
      .map(
        (s, k) =>
          `<button class="tl-chip ${k === i ? "now" : k < i ? "done" : ""}" data-k="${k}" title="${esc(s.title)}">${esc(shortLabel(s))}</button>`,
      )
      .join("");
    $("#pl-timeline")
      .querySelectorAll("[data-k]")
      .forEach((b) =>
        b.addEventListener("click", () => {
          pause();
          goTo(+b.dataset.k, false);
        }),
      );
    root.querySelector('[data-ctl="prev"]').disabled = i === 0;
    root.querySelector('[data-ctl="first"]').disabled = i === 0;
    root.querySelector('[data-ctl="next"]').disabled =
      i === model.steps.length - 1;
    root.querySelector('[data-ctl="last"]').disabled =
      i === model.steps.length - 1;
  }

  // ---------------------------------------------------------------- navigation
  function stopAnimations() {
    tl?.kill();
    tl = null;
    witnessTl?.kill();
    witnessTl = null;
    nextCall?.kill();
    nextCall = null;
  }

  function goTo(i, animate) {
    if (!model) return;
    i = Math.max(0, Math.min(model.steps.length - 1, i));
    stopAnimations();
    g.clearMarks();
    index = i;
    renderText(i);
    if (animate && view === "partition") {
      applyScene(i - 1);
      renderSide(i, true);
      tl = animateStep(g, model, i, $("#pl-side"));
      tl.eventCallback("onComplete", () => {
        applyScene(i);
        $("#pl-side")
          .querySelectorAll(".pre")
          .forEach((e) => {
            e.classList.remove("pre");
            e.style.opacity = "";
            e.style.transform = "";
          });
        tl = null;
        if (playing) scheduleNext();
      });
      tl.play();
    } else {
      applyScene(i);
      renderSide(i, false);
      if (playing) scheduleNext();
    }
  }

  function scheduleNext() {
    if (index >= model.steps.length - 1) {
      pause();
      return;
    }
    nextCall = window.gsap.delayedCall(1.6, () => goTo(index + 1, true));
  }

  function play() {
    if (index >= model.steps.length - 1) goTo(0, false);
    playing = true;
    root.querySelector('[data-ctl="play"]').textContent = "❚❚";
    if (!tl) goTo(index + 1, true);
  }
  function pause() {
    playing = false;
    nextCall?.kill();
    nextCall = null;
    root.querySelector('[data-ctl="play"]').textContent = "▶";
  }

  function runWitness(w) {
    if (!w || sceneAt(model, index).graph !== "original") return;
    pause();
    stopAnimations();
    applyScene(index);
    g.clearMarks();
    witnessTl = animateWitness(g, model, w.p, w.q, w.word);
    witnessTl.eventCallback("onComplete", () => {
      g.clearMarks();
      witnessTl = null;
    });
  }

  // ---------------------------------------------------------------- controls
  root.querySelector("[data-exit]").addEventListener("click", () => {
    pause();
    stopAnimations();
    onExit();
  });
  root.querySelector(".pl-buttons").addEventListener("click", (e) => {
    const c = e.target.closest("[data-ctl]")?.dataset.ctl;
    if (!c || !model) return;
    if (c === "play") return playing ? pause() : play();
    pause();
    if (c === "next") goTo(index + 1, true);
    if (c === "prev") goTo(index - 1, false);
    if (c === "first") goTo(0, false);
    if (c === "last") goTo(model.steps.length - 1, false);
    if (c === "replay") goTo(index, index > 0);
  });
  $("#pl-speed").addEventListener("change", (e) =>
    window.gsap.globalTimeline.timeScale(+e.target.value),
  );
  root.querySelectorAll(".pl-tab").forEach((t) =>
    t.addEventListener("click", () => {
      view = t.dataset.view;
      root
        .querySelectorAll(".pl-tab")
        .forEach((x) => x.classList.toggle("active", x === t));
      stopAnimations();
      applyScene(index);
      renderSide(index, false);
    }),
  );
  document.addEventListener("keydown", (e) => {
    if (
      !model ||
      !root.closest(".stage.active") ||
      e.target.closest("input, select, textarea")
    )
      return;
    if (e.key === "ArrowRight") {
      pause();
      goTo(index + 1, true);
    } else if (e.key === "ArrowLeft") {
      pause();
      goTo(index - 1, false);
    } else if (e.key === " ") {
      e.preventDefault();
      playing ? pause() : play();
    } else if (e.key === "Home") {
      pause();
      goTo(0, false);
    } else if (e.key === "End") {
      pause();
      goTo(model.steps.length - 1, false);
    } else if (e.key.toLowerCase() === "r") {
      pause();
      goTo(index, index > 0);
    } else return;
    e.preventDefault();
  });

  function renderBanner() {
    const b = BANNERS[model.result.status];
    $("#pl-banner").innerHTML = b
      ? `<div class="pl-banner ${b.kind}">
        <div><b>${b.title}</b> <span>${b.text}</span></div>
        <div class="pl-banner-actions">
          ${model.result.status === "already_minimal" ? `<button class="btn btn-ghost btn-sm" data-proof>See the proof</button>` : ""}
          <button class="btn btn-primary btn-sm" data-walk>Walk through the steps</button></div></div>`
      : "";
    $("#pl-banner")
      .querySelector("[data-proof]")
      ?.addEventListener("click", () => {
        root.querySelector('.pl-tab[data-view="table"]').click();
        goTo(model.steps.length - 1, false);
      });
    $("#pl-banner")
      .querySelector("[data-walk]")
      ?.addEventListener("click", () => {
        goTo(0, false);
        play();
      });
  }

  return {
    /** Load a fresh engine result for this DFA and show step 1. */
    load(result, dfa) {
      pause();
      stopAnimations();
      model = buildModel(result, dfa);
      renderBanner();
      framed = "";
      goTo(0, true);
    },
    /** Called when the stage becomes visible again. */
    shown() {
      g.cy.resize();
      if (model) {
        framed = "";
        applyScene(index);
      }
    },
    stop() {
      pause();
      stopAnimations();
    },
  };
}
