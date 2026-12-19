// "Load a sample" picker. Samples come from /api/samples (answers are never sent).
import { api } from "./api.js";
import { store } from "./state.js";
import { closeModal, esc, openModal, toast } from "./ui.js";

let onLoaded = () => {};
export function setSampleHandler(fn) {
  onLoaded = fn;
}

export async function openSamples() {
  const body = document.createElement("div");
  body.innerHTML = `<p class="modal-lead">Start with the <b>Easy</b> and <b>Medium</b> ones (starts with, ends with, even/odd…); textbook examples and tricky edge cases follow.</p>
    <div class="sample-list"><div class="sample-loading">Loading…</div></div>
    <div class="modal-foot"><button class="btn btn-ghost btn-sm" data-import>Import a JSON file instead…</button></div>`;
  openModal("Load a sample DFA", body);
  body.querySelector("[data-import]").onclick = () => {
    closeModal();
    document.getElementById("import-file").click();
  };
  try {
    const list = await api.samples();
    body.querySelector(".sample-list").innerHTML = list
      .map(
        (s) => `
      <button class="sample" data-id="${esc(s.id)}">
        <span class="sample-name">${esc(s.name)}</span>
        <span class="sample-meta">${s.states} state${s.states === 1 ? "" : "s"}</span>
      </button>`,
      )
      .join("");
    body.querySelectorAll(".sample").forEach((b) =>
      b.addEventListener("click", async () => {
        try {
          const dfa = await api.sample(b.dataset.id);
          closeModal();
          store.load(dfa);
          onLoaded(b.querySelector(".sample-name").textContent);
        } catch (err) {
          toast(`Couldn't load that sample: ${err.message}`, { kind: "error" });
        }
      }),
    );
  } catch (err) {
    body.querySelector(".sample-list").innerHTML =
      `<div class="issue-banner error">Can't reach the engine (${esc(err.message)}). Is <code>python run.py</code> running?</div>`;
  }
}
