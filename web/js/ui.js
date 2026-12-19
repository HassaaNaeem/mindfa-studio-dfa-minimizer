// Small shared UI helpers: toasts, modal, HTML escaping, icons.

export const esc = (s) =>
  String(s ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );

let toastTimer = null;
/** toast("Deleted q1", { action: { label: "Undo", run: fn } }) */
export function toast(message, { action, kind = "info", ms = 4000 } = {}) {
  let el = document.getElementById("toast");
  if (!el) {
    el = document.createElement("div");
    el.id = "toast";
    el.setAttribute("role", "status");
    document.body.appendChild(el);
  }
  el.className = `toast toast-${kind}`;
  el.innerHTML = `<span>${esc(message)}</span>`;
  if (action) {
    const b = document.createElement("button");
    b.textContent = action.label;
    b.onclick = () => {
      action.run();
      el.classList.remove("show");
    };
    el.appendChild(b);
  }
  requestAnimationFrame(() => el.classList.add("show"));
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove("show"), ms);
}

/** Opens a modal with the given title and body element; returns a close() function. */
export function openModal(title, body) {
  closeModal();
  const back = document.createElement("div");
  back.className = "modal-back";
  back.id = "modal";
  back.innerHTML = `<div class="modal panel" role="dialog" aria-modal="true" aria-label="${esc(title)}">
      <div class="modal-head"><h2>${esc(title)}</h2><button class="icon-btn" data-close aria-label="Close">✕</button></div>
      <div class="modal-body"></div></div>`;
  back.querySelector(".modal-body").appendChild(body);
  back.addEventListener("click", (e) => {
    if (e.target === back || e.target.closest("[data-close]")) closeModal();
  });
  document.body.appendChild(back);
  requestAnimationFrame(() => back.classList.add("show"));
  return closeModal;
}

export function closeModal() {
  document.getElementById("modal")?.remove();
}

document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") closeModal();
});

const P =
  'fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"';
export const icons = {
  select: `<svg viewBox="0 0 24 24" ${P}><path d="M5 3l14 8-6 2-3 6z"/></svg>`,
  state: `<svg viewBox="0 0 24 24" ${P}><circle cx="12" cy="12" r="7"/><path d="M12 9v6M9 12h6"/></svg>`,
  transition: `<svg viewBox="0 0 24 24" ${P}><circle cx="5" cy="12" r="2.5"/><circle cx="19" cy="12" r="2.5"/><path d="M8 12h7M13 9l3 3-3 3"/></svg>`,
  start: `<svg viewBox="0 0 24 24" ${P}><path d="M2 12h8M7 9l3 3-3 3"/><circle cx="16" cy="12" r="5"/></svg>`,
  final: `<svg viewBox="0 0 24 24" ${P}><circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="4.5"/></svg>`,
  trash: `<svg viewBox="0 0 24 24" ${P}><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/></svg>`,
  layout: `<svg viewBox="0 0 24 24" ${P}><circle cx="5" cy="12" r="2.5"/><circle cx="14" cy="6" r="2.5"/><circle cx="14" cy="18" r="2.5"/><circle cx="21" cy="12" r="1.5"/><path d="M7 11l5-4M7 13l5 4"/></svg>`,
  fit: `<svg viewBox="0 0 24 24" ${P}><path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5"/></svg>`,
  undo: `<svg viewBox="0 0 24 24" ${P}><path d="M9 14L4 9l5-5"/><path d="M4 9h10a6 6 0 010 12h-3"/></svg>`,
  redo: `<svg viewBox="0 0 24 24" ${P}><path d="M15 14l5-5-5-5"/><path d="M20 9H10a6 6 0 000 12h3"/></svg>`,
  samples: `<svg viewBox="0 0 24 24" ${P}><path d="M4 6h16M4 12h16M4 18h10"/></svg>`,
  upload: `<svg viewBox="0 0 24 24" ${P}><path d="M12 16V4M7 9l5-5 5 5M4 20h16"/></svg>`,
  download: `<svg viewBox="0 0 24 24" ${P}><path d="M12 4v12M7 11l5 5 5-5M4 20h16"/></svg>`,
  camera: `<svg viewBox="0 0 24 24" ${P}><rect x="3" y="6" width="18" height="14" rx="2"/><circle cx="12" cy="13" r="3.5"/><path d="M8 6l1.5-2.5h5L16 6"/></svg>`,
  clear: `<svg viewBox="0 0 24 24" ${P}><path d="M6 6l12 12M18 6L6 18"/></svg>`,
};
