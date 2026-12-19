// Phase 7: keyboard-shortcut help (press ?) and presentation mode (larger text for projectors).
import { esc, openModal } from "./ui.js";

const GROUPS = [
  [
    "Editor",
    [
      ["V", "Select / move"],
      ["N", "Add state mode"],
      ["T", "Add transition mode"],
      ["S", "Make selected state the start"],
      ["F", "Toggle final state"],
      ["L", "Auto-layout"],
      ["Delete", "Delete selection"],
      ["Ctrl+Z / Ctrl+Y", "Undo / redo"],
      ["Esc", "Cancel / deselect"],
    ],
  ],
  [
    "Player",
    [
      ["→ / ←", "Next / previous step"],
      ["Space", "Play / pause"],
      ["Home / End", "First / last step"],
      ["R", "Replay this step"],
    ],
  ],
  [
    "Everywhere",
    [
      ["?", "Show this help"],
      ["Esc", "Close a dialog"],
    ],
  ],
];

export function openHelp() {
  const body = document.createElement("div");
  body.className = "help";
  body.innerHTML = GROUPS.map(
    ([title, rows]) => `
    <h3>${esc(title)}</h3>
    <dl>${rows
      .map(
        ([k, d]) =>
          `<dt>${k
            .split(" / ")
            .map((x) => `<kbd>${esc(x)}</kbd>`)
            .join(" ")}</dt><dd>${esc(d)}</dd>`,
      )
      .join("")}</dl>`,
  ).join("");
  openModal("Keyboard shortcuts", body);
}

export function initHelp() {
  const present = document.getElementById("btn-present");
  const apply = (on) => {
    document.documentElement.classList.toggle("present", on);
    present?.setAttribute("aria-pressed", String(on));
    window.dispatchEvent(new Event("resize")); // let the graphs re-fit
  };
  let on = false;
  try {
    on = localStorage.getItem("mindfa.present") === "1";
  } catch {
    /* storage blocked */
  }
  apply(on);
  present?.addEventListener("click", () => {
    on = !on;
    apply(on);
    try {
      localStorage.setItem("mindfa.present", on ? "1" : "0");
    } catch {
      /* ignore */
    }
  });
  document.getElementById("btn-help")?.addEventListener("click", openHelp);
  document.addEventListener("keydown", (e) => {
    if (
      e.key !== "?" ||
      e.target.closest("input, textarea, select, [contenteditable]") ||
      document.getElementById("modal")
    )
      return;
    e.preventDefault();
    openHelp();
  });
}
