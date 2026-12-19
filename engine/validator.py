"""DFA validation.

Every issue reports: severity, code, what is wrong, why, how to fix it,
the IDs of the affected states (for highlighting), and an optional quick-fix.
Any "error" blocks minimization; warnings and info never do.

Errors
  E01 no states                         E06 epsilon / empty-label transition
  E02 no (valid) start state            E07 symbol not in the alphabet
  E03 more than one start state         E08 missing transitions (quick-fix: trap state)
  E04 empty alphabet                    E09 duplicate / empty state ids or labels
  E05 nondeterminism                    E10 reference to a state that doesn't exist
  E11 blank or duplicate alphabet symbols
Warnings
  W01 unreachable states                W02 identical duplicate edges
Info
  I01 no final states (L = ∅)           I02 every reachable state is final (L = Σ*)
  I03 dead states present
"""
from __future__ import annotations

from collections import Counter, deque
from dataclasses import asdict, dataclass, field
from typing import Literal, Optional

from .model import DFA

Severity = Literal["error", "warning", "info"]

EPSILON_SYMBOLS = {"", "ε", "eps", "epsilon", "λ", "lambda"}


@dataclass
class Issue:
    severity: Severity
    code: str
    what: str
    why: str
    fix: str
    states: list[str] = field(default_factory=list)
    quick_fix: Optional[str] = None   # e.g. "add_trap_state"

    def to_json(self) -> dict:
        return asdict(self)


def _names(dfa: DFA, ids) -> str:
    return ", ".join(dfa.label_of(i) for i in ids)


def validate(dfa: DFA) -> list[Issue]:
    """Return every issue found, errors first."""
    issues: list[Issue] = []
    add = issues.append
    ids = dfa.state_ids()
    id_set = set(ids)

    # ---------- E01 ----------
    if not ids:
        add(Issue("error", "E01", "The DFA has no states.",
                  "A DFA needs a non-empty, finite set of states Q.",
                  "Add at least one state on the canvas."))
        return issues

    # ---------- E09: ids / labels ----------
    for sid, n in Counter(ids).items():
        if n > 1:
            add(Issue("error", "E09", f"The state id '{sid}' is used {n} times.",
                      "Every state must be uniquely identifiable.",
                      "Delete or re-create the duplicate state.", [sid]))
    blank = [s.id for s in dfa.states if not s.label.strip()]
    if blank:
        add(Issue("error", "E09", "Some states have no name.",
                  "Unnamed states make the steps and the result impossible to follow.",
                  "Give every state a name (e.g. q0, q1 ...).", blank))
    for label, n in Counter(s.label.strip() for s in dfa.states if s.label.strip()).items():
        if n > 1:
            dup = [s.id for s in dfa.states if s.label.strip() == label]
            add(Issue("error", "E09", f"{n} states are named '{label}'.",
                      "State names must be unique, or the explanation becomes ambiguous.",
                      "Rename them so each name is different.", dup))

    # ---------- E04 / E11: alphabet ----------
    if not dfa.alphabet:
        add(Issue("error", "E04", "The alphabet Σ is empty.",
                  "Transitions are defined for each symbol of Σ; with no symbols there is no input.",
                  "Add the input symbols (e.g. a, b) in the alphabet field."))
    bad_syms = [a for a in dfa.alphabet if a.strip() in EPSILON_SYMBOLS or a != a.strip()]
    if bad_syms:
        add(Issue("error", "E11", "The alphabet contains a blank, padded or ε symbol.",
                  "Σ must contain real input symbols; ε is not an input symbol of a DFA.",
                  "Remove the blank/ε entries from the alphabet."))
    dups = [a for a, n in Counter(dfa.alphabet).items() if n > 1]
    if dups:
        add(Issue("error", "E11", f"Symbol(s) {', '.join(dups)} appear more than once in Σ.",
                  "Σ is a set, so each symbol appears exactly once.",
                  "Remove the duplicate entries from the alphabet."))

    # ---------- E02 / E03: start ----------
    if dfa.start_candidates:
        add(Issue("error", "E03", f"There are {len(dfa.start_candidates)} start states.",
                  "A DFA has exactly one start state q0.",
                  "Keep one start state and remove the start marker from the others.",
                  [s for s in dfa.start_candidates if s in id_set]))
    elif dfa.start is None:
        add(Issue("error", "E02", "No start state is set.",
                  "A DFA must have exactly one start state q0 where every input begins.",
                  "Right-click a state and choose 'Set as start'."))
    elif dfa.start not in id_set:
        add(Issue("error", "E10", "The start state refers to a state that doesn't exist.",
                  "q0 must be one of the DFA's states.",
                  "Choose an existing state as the start state."))

    # ---------- E10: finals / edges referencing unknown states ----------
    ghost_finals = [f for f in dfa.finals if f not in id_set]
    if ghost_finals:
        add(Issue("error", "E10", "A final-state marker refers to a state that doesn't exist.",
                  "F must be a subset of Q.",
                  "Remove the stale final marker (re-mark the intended state as final)."))
    for t in dfa.transitions:
        missing = [x for x in (t.source, t.target) if x not in id_set]
        if missing:
            add(Issue("error", "E10", "A transition is connected to a state that doesn't exist.",
                      "Every transition must go from a state in Q to a state in Q.",
                      "Delete that transition and draw it again.",
                      [x for x in (t.source, t.target) if x in id_set]))

    # ---------- E06 / E07: symbols on edges ----------
    alpha = set(dfa.alphabet)
    for t in dfa.transitions:
        if t.source not in id_set or t.target not in id_set:
            continue
        if not t.symbols or any(s.strip() in EPSILON_SYMBOLS for s in t.symbols):
            add(Issue("error", "E06",
                      f"The transition {dfa.label_of(t.source)} → {dfa.label_of(t.target)} has no symbol (or uses ε).",
                      "A DFA reads exactly one input symbol per move; ε-moves belong to NFAs.",
                      "Give the transition a symbol from Σ, or delete it.",
                      [t.source, t.target]))
        for s in t.symbols:
            if s.strip() and s.strip() not in EPSILON_SYMBOLS and s not in alpha:
                add(Issue("error", "E07",
                          f"Symbol '{s}' on {dfa.label_of(t.source)} → {dfa.label_of(t.target)} is not in Σ.",
                          "δ is defined only on Q × Σ.",
                          f"Add '{s}' to the alphabet, or relabel the transition.",
                          [t.source, t.target]))

    # ---------- E05 nondeterminism / W02 duplicates / E08 missing ----------
    delta = dfa.targets()
    for q in ids:
        for a, outs in delta.get(q, {}).items():
            if a in alpha and len(outs) > 1:
                add(Issue("error", "E05",
                          f"{dfa.label_of(q)} has {len(outs)} transitions on '{a}' (to {_names(dfa, outs)}).",
                          "In a DFA, δ(q, a) is exactly one state. Several choices make it an NFA.",
                          "Keep one of these transitions and delete the others. (NFA → DFA conversion is outside this tool.)",
                          [q, *outs]))
    triples = Counter((t.source, t.target, s) for t in dfa.transitions for s in t.symbols)
    for (src, dst, s), n in triples.items():
        if n > 1:
            add(Issue("warning", "W02",
                      f"The transition {dfa.label_of(src)} → {dfa.label_of(dst)} on '{s}' is drawn {n} times.",
                      "Identical copies are redundant (they don't change δ).",
                      "Delete the extra copies.", [src, dst]))
    missing_pairs = [(q, a) for q in ids for a in dfa.alphabet
                     if a in alpha and not delta.get(q, {}).get(a)]
    if missing_pairs and dfa.alphabet:
        shown = ", ".join(f"δ({dfa.label_of(q)}, {a})" for q, a in missing_pairs[:6])
        more = f" and {len(missing_pairs) - 6} more" if len(missing_pairs) > 6 else ""
        add(Issue("error", "E08",
                  f"{len(missing_pairs)} transition(s) are missing: {shown}{more}.",
                  "A DFA's transition function must be total: every state needs a move on every symbol. "
                  "Minimization algorithms rely on this.",
                  "Add the missing transitions, or use 'Add trap state' to send them all to a new "
                  "non-accepting state that loops to itself.",
                  sorted({q for q, _ in missing_pairs}, key=ids.index),
                  quick_fix="add_trap_state"))

    # ---------- Structural info (only if the basics are sound) ----------
    if dfa.start in id_set and not dfa.start_candidates:
        reach = _reachable_any(dfa.start, delta)
        unreachable = [q for q in ids if q not in reach]
        if unreachable:
            add(Issue("warning", "W01",
                      f"{len(unreachable)} unreachable state(s): {_names(dfa, unreachable)}.",
                      "No input string leads from the start state to them, so they can never affect the language.",
                      "Nothing to fix. Minimization removes them in its first step.", unreachable))
        finals = set(dfa.finals) & id_set
        reach_list = [q for q in ids if q in reach]
        if not finals:
            add(Issue("info", "I01", "There are no final states.",
                      "The DFA accepts no strings at all (L = ∅). This is valid.",
                      "The minimal DFA will be a single non-accepting state."))
        elif all(q in finals for q in reach_list):
            add(Issue("info", "I02", "Every reachable state is final.",
                      "The DFA accepts every string (L = Σ*). This is valid.",
                      "The minimal DFA will be a single accepting state."))
        else:
            dead = [q for q in reach_list if not (_reachable_any(q, delta) & finals)]
            if dead:
                add(Issue("info", "I03",
                          f"Dead state(s): {_names(dfa, dead)}.",
                          "They are reachable but can never reach a final state. They are not removed; "
                          "minimization merges all of them into one.",
                          "Nothing to fix.", dead))

    order = {"error": 0, "warning": 1, "info": 2}
    issues.sort(key=lambda i: order[i.severity])
    return issues


def _reachable_any(start: str, delta: dict) -> set[str]:
    seen = {start}
    todo = deque([start])
    while todo:
        q = todo.popleft()
        for outs in delta.get(q, {}).values():
            for t in outs:
                if t not in seen:
                    seen.add(t)
                    todo.append(t)
    return seen


def is_valid(issues: list[Issue]) -> bool:
    return not any(i.severity == "error" for i in issues)
