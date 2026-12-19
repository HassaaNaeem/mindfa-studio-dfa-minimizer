// Live list of validation issues: what is wrong, why, and how to fix it.
// Hovering or clicking "Show" highlights the affected states on the canvas.
import { esc } from "../ui.js";

const SEV = {
  error: { icon: "✕", label: "Error" },
  warning: { icon: "!", label: "Warning" },
  info: { icon: "i", label: "Note" },
};

export function renderIssues(el, state, { onShow, onHoverEnd, onQuickFix }) {
  const { issues, valid, validating, serverError, dfa } = state;
  const count = (s) => issues.filter((i) => i.severity === s).length;

  if (serverError) {
    el.innerHTML = `<div class="issues-head"><h3>Problems</h3></div>
      <div class="issue-banner error">Can't reach the engine (${esc(serverError)}). Is <code>python run.py</code> still running?</div>`;
    return;
  }

  const head = `<div class="issues-head"><h3>Problems</h3>
      <div class="counts">
        <span class="count c-error" title="Errors">${count("error")}</span>
        <span class="count c-warning" title="Warnings">${count("warning")}</span>
        <span class="count c-info" title="Notes">${count("info")}</span>
      </div></div>`;

  let banner = "";
  if (!dfa.states.length)
    banner = `<div class="issue-banner">Start by adding states, or load a sample.</div>`;
  else if (valid)
    banner = `<div class="issue-banner ok"><b>✓ Valid DFA.</b> You can minimize it now.${count("warning") + count("info") ? " The notes below are for your information only." : ""}</div>`;
  else if (!validating)
    banner = `<div class="issue-banner error"><b>Not a valid DFA yet.</b> Minimization stays locked until the errors below are fixed.</div>`;

  const cards = issues
    .filter((i) => !(i.code === "E01" && !dfa.states.length))
    .map(
      (i, n) => `
    <div class="issue sev-${i.severity}" data-i="${n}">
      <div class="issue-top"><span class="sev-icon">${SEV[i.severity].icon}</span>
        <span class="issue-what">${esc(i.what)}</span><span class="code">${esc(i.code)}</span></div>
      <div class="issue-why"><b>Why:</b> ${esc(i.why)}</div>
      <div class="issue-fix"><b>Fix:</b> ${esc(i.fix)}</div>
      <div class="issue-actions">
        ${i.states?.length ? `<button class="link-btn" data-show="${n}">Show on canvas</button>` : ""}
        ${i.quick_fix === "add_trap_state" ? `<button class="btn btn-primary btn-sm" data-fix="${n}">Add trap state</button>` : ""}
      </div>
    </div>`,
    )
    .join("");

  el.innerHTML = head + banner + `<div class="issue-list">${cards}</div>`;
  const visible = issues.filter(
    (i) => !(i.code === "E01" && !dfa.states.length),
  );
  el.querySelectorAll(".issue").forEach((card) => {
    const issue = visible[+card.dataset.i];
    card.addEventListener(
      "mouseenter",
      () => issue.states?.length && onShow(issue.states),
    );
    card.addEventListener("mouseleave", onHoverEnd);
  });
  el.querySelectorAll("[data-show]").forEach((b) =>
    b.addEventListener("click", () => onShow(visible[+b.dataset.show].states)),
  );
  el.querySelectorAll("[data-fix]").forEach((b) =>
    b.addEventListener("click", () =>
      onQuickFix(visible[+b.dataset.fix].quick_fix),
    ),
  );
}
