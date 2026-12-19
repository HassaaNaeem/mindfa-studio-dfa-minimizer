"""Runs the full minimization in the correct order and builds the step trace.

1. validate            -> stop if there are errors (a wrong result is never returned)
2. remove unreachable  (a trap state, if needed, was already added by the user's quick-fix)
3. Moore refinement    -> partition + rounds + witness strings
4. table-filling       -> must give the same classes (independent cross-check)
5. build quotient DFA  -> with well-definedness checks
6. verify              -> language equivalence, minimality, witnesses, completeness
7. classify            -> already_minimal | minimal_except_trap
                          | minimal_after_unreachable_removal | reduced
"""
from __future__ import annotations

from .construct import build_quotient
from .model import DFA, Table
from .moore import refine
from .table_filling import fill_table
from .trace import Step, show_word
from .transforms import remove_unreachable
from .validator import is_valid, validate
from . import verify


class EngineError(Exception):
    """An internal consistency check failed. Never shown as a result."""


def sub(n: int) -> str:
    """P + subscript digits: 2 -> '₂'."""
    return str(n).translate(str.maketrans("0123456789", "₀₁₂₃₄₅₆₇₈₉"))


def _set(table: Table, ids) -> str:
    return "{" + ", ".join(table.labels[q] for q in ids) + "}"


def _named(table: Table, partition: dict[str, list[str]]) -> str:
    return ", ".join(f"{n} = {_set(table, ms)}" for n, ms in partition.items())


def minimize(dfa: DFA | dict) -> dict:
    if isinstance(dfa, dict):
        dfa = DFA.from_json(dfa)

    # ---------- 1. validate ----------
    issues = validate(dfa)
    if not is_valid(issues):
        n = sum(i.severity == "error" for i in issues)
        return {
            "status": "invalid",
            "message": f"This DFA is invalid ({n} error{'s' if n != 1 else ''}). "
                       "Minimization requires a valid DFA.",
            "issues": [i.to_json() for i in issues],
        }

    full = Table.from_dfa(dfa)
    positions = {s.id: (s.x, s.y) for s in dfa.states}
    traps = [s.id for s in dfa.states if s.trap]
    steps: list[Step] = []

    steps.append(Step("overview", "The DFA we start with",
        f"M = (Q, Σ, δ, q0, F) with {len(full.states)} states, Σ = {{{', '.join(full.alphabet)}}}, "
        f"start state {full.labels[full.start]} and final states "
        f"{_set(full, [q for q in full.states if q in full.finals]) if full.finals else '∅'}.",
        {"states": list(full.states), "finals": [q for q in full.states if q in full.finals]}))

    if traps:
        steps.append(Step("trap_state", "Completing δ with a trap state",
            f"Some transitions were missing, so they were sent to the trap state "
            f"{_set(full, traps)}. A DFA's transition function must be total. The trap state "
            "is non-accepting and loops to itself, so the language does not change.",
            {"trap": traps}))

    # ---------- 2. reachability ----------
    table, removed, levels = remove_unreachable(full)
    if not removed:
        reach_text = "Every state is reachable, so nothing is removed."
    elif len(removed) == 1:
        reach_text = (f"{_set(full, removed)} can never be reached by any input string, so it is "
                      "removed. It cannot affect the language.")
    else:
        reach_text = (f"{_set(full, removed)} can never be reached by any input string, so they are "
                      "removed. They cannot affect the language.")
    steps.append(Step("reachability", "Step 1 · Remove unreachable states",
        "Starting from the start state, we follow every transition (breadth-first). " + reach_text,
        {"levels": levels, "removed": removed}))

    # ---------- 3. Moore refinement ----------
    ref = refine(table)
    f_block = [n for n, ms in ref.p0.items() if ms[0] in table.finals]
    if len(ref.p0) == 2:
        p0_text = ("The empty string ε already separates accepting from rejecting states, "
                   f"so we start with two groups: {_named(table, ref.p0)}.")
    elif f_block:
        p0_text = f"Every state is final, so P₀ has a single group: {_named(table, ref.p0)}."
    else:
        p0_text = f"No state is final, so P₀ has a single group: {_named(table, ref.p0)}."
    steps.append(Step("partition_p0", "Step 2 · Split final and non-final states (P₀)", p0_text,
                      {"partition": ref.p0, "final_blocks": f_block}))

    for rnd in ref.rounds:
        if rnd.changed:
            parts = []
            for sp in rnd.splits:
                descr = "; ".join(
                    f"{_set(table, ms)} → ({', '.join(rnd.signatures[ms[0]])})"
                    for ms in sp["parts"].values())
                parts.append(f"Group {sp['block']} splits because its states lead to different groups "
                             f"on ({', '.join(table.alphabet)}): {descr}.")
            text = " ".join(parts) + f" New partition P{sub(rnd.number)}: {_named(table, rnd.after)}."
            steps.append(Step("refine_round", f"Step 3 · Refine the groups (P{sub(rnd.number)})", text, {
                "round": rnd.number, "before": rnd.before, "signatures": rnd.signatures,
                "after": rnd.after, "splits": rnd.splits}))
        else:
            steps.append(Step("stable", f"Step 3 · Check again: stable (P{sub(rnd.number)} = P{sub(rnd.number - 1)})",
                "For every group, all its states lead to the same groups on every symbol, so nothing "
                "splits. The partition is stable: states in the same group are equivalent.",
                {"round": rnd.number, "partition": rnd.after, "signatures": rnd.signatures}))

    # ---------- 4. independent cross-check ----------
    tf = fill_table(table)
    moore_classes = sorted(sorted(ms) for ms in ref.final.values())
    tf_classes = sorted(sorted(c) for c in tf.classes)
    if moore_classes != tf_classes:
        raise EngineError(f"Moore {moore_classes} and table-filling {tf_classes} disagree")

    # ---------- 5. construct ----------
    minimized, mapping, checks = build_quotient(table, ref.final, positions)
    merges = {n: ms for n, ms in ref.final.items() if len(ms) > 1}
    steps.append(Step("merge", "Step 4 · Merge equivalent states",
        ((f"Each group becomes one state: {', '.join(_set(table, ms) for ms in merges.values())} "
          "are merged. " if merges else "Every group contains a single state, so nothing is merged. ")
         + "Transitions are well-defined: every member of a group goes to the same group on each symbol."),
        {"partition": ref.final, "mapping": mapping, "checks": checks}))

    # ---------- 6. verify ----------
    min_table = Table.from_dfa(minimized)
    problems = []
    if not verify.is_complete_and_deterministic(min_table):
        problems.append("minimized DFA is not complete")
    if not verify.all_reachable(min_table):
        problems.append("minimized DFA has unreachable states")
    eq, counter = verify.languages_equal(full, min_table)
    if not eq:
        problems.append(f"languages differ on {counter}")
    if not verify.pairwise_distinguishable(min_table):
        problems.append("minimized DFA still has equivalent states")
    for (p, q), w in ref.witnesses.items():
        if table.accepts_from(p, w) == table.accepts_from(q, w):
            problems.append(f"witness {w} does not separate {p}, {q}")
    if problems:
        raise EngineError("; ".join(problems))

    # ---------- 7. classify ----------
    no_merge = len(ref.final) == len(table.states)
    if no_merge and not removed:
        status = "minimal_except_trap" if any(t in table.states for t in traps) else "already_minimal"
    elif no_merge:
        status = "minimal_after_unreachable_removal"
    else:
        status = "reduced"

    messages = {
        "already_minimal": "This DFA is already minimal: every state is reachable and every pair of "
                           "states is distinguishable.",
        "minimal_except_trap": "Your DFA was already minimal as a partial DFA. The complete minimal DFA "
                               "also needs the trap state.",
        "minimal_after_unreachable_removal": "No states could be merged. Removing the unreachable "
                                             "states was enough to make it minimal.",
        "reduced": f"Minimized from {len(full.states)} to {len(minimized.states)} states.",
    }
    steps.append(Step("result", "Result: the minimal DFA", messages[status],
                      {"status": status, "minimized": minimized.to_json()}))

    witnesses = [{"p": p, "q": q, "word": w, "shown": show_word(w), "round": ref.split_round[(p, q)]}
                 for (p, q), w in ref.witnesses.items()]
    return {
        "status": status,
        "message": messages[status],
        "issues": [i.to_json() for i in issues],
        "trace": [s.to_json() for s in steps],
        "minimized": minimized.to_json(),
        "mapping": mapping,
        "witnesses": witnesses,
        "table_filling": {
            "pairs": [list(p) for p in tf.pairs],
            "marks": {f"{p}|{q}": {"round": m.round, "symbol": m.symbol, "via": list(m.via) if m.via else None}
                      for (p, q), m in tf.marks.items()},
            "classes": tf.classes,
        },
        "stats": {
            "original_states": len(full.states),
            "reachable_states": len(table.states),
            "removed_unreachable": removed,
            "minimal_states": len(minimized.states),
            "merged_groups": list(merges.values()),
            "rounds": len(ref.rounds),
            "trap_added": bool(traps),
            "original_transitions": len(full.delta),
            "minimal_transitions": len(min_table.delta),
        },
    }
