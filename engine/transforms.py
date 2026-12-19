"""DFA transforms.

add_trap_state      Makes δ total: every missing (state, symbol) goes to a new trap
                    state that loops to itself on every symbol. Only applied when the
                    user clicks the quick-fix, never silently.
reachability        BFS from the start state, level by level (the animation's "wave").
remove_unreachable  Drops unreachable states. This must run BEFORE partitioning.

Dead states (reachable, but unable to reach a final state) are NOT removed here;
they merge into one state during partition refinement.
"""
from __future__ import annotations

from .model import DFA, State, Table, Transition


def add_trap_state(dfa: DFA) -> tuple[DFA, str | None]:
    """Return (completed copy, trap id), or (copy, None) if nothing was missing."""
    out = dfa.copy()
    delta = out.targets()
    missing = [(q, a) for q in out.state_ids() for a in out.alphabet if not delta.get(q, {}).get(a)]
    if not missing:
        return out, None

    ids, labels = set(out.state_ids()), {s.label for s in out.states}
    trap_id, n = "trap", 1
    while trap_id in ids:
        trap_id, n = f"trap_{n}", n + 1
    label, n = "trap", 1
    while label in labels:
        label, n = f"trap{n}", n + 1

    xs = [s.x for s in out.states if s.x is not None]
    ys = [s.y for s in out.states if s.y is not None]
    x = (max(xs) + 140) if xs else None
    y = (sum(ys) / len(ys)) if ys else None
    out.states.append(State(trap_id, label, x, y, trap=True))

    by_source: dict[str, list[str]] = {}
    for q, a in missing:
        by_source.setdefault(q, []).append(a)
    for q, syms in by_source.items():
        out.transitions.append(Transition(q, trap_id, syms))
    out.transitions.append(Transition(trap_id, trap_id, list(out.alphabet)))
    return out, trap_id


def reachability(table: Table) -> list[list[str]]:
    """BFS levels from the start: [[q0], [states at distance 1], ...]."""
    seen = {table.start}
    levels = [[table.start]]
    while True:
        nxt = []
        for q in levels[-1]:
            for a in table.alphabet:
                t = table.delta[(q, a)]
                if t not in seen:
                    seen.add(t)
                    nxt.append(t)
        if not nxt:
            return levels
        levels.append(nxt)


def remove_unreachable(table: Table) -> tuple[Table, list[str], list[list[str]]]:
    """Return (trimmed table, removed ids in original order, BFS levels)."""
    levels = reachability(table)
    reach = {q for level in levels for q in level}
    removed = [q for q in table.states if q not in reach]
    return table.restricted_to([q for q in table.states if q in reach]), removed, levels
