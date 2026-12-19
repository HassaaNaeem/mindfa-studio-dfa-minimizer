"""Build the minimized (quotient) DFA from a stable partition.

- New states   = blocks of the partition
- Start state  = block containing the original start state
- Final states = blocks containing a final state (each block must be entirely
                 final or entirely non-final; checked)
- δ'([q], a)   = [δ(q, a)], checked for EVERY member of the block
                 (well-definedness), and the check results are returned for the trace.
"""
from __future__ import annotations

from .model import DFA, State, Table, Transition


class ConstructionError(Exception):
    pass


def build_quotient(table: Table, partition: dict[str, list[str]], positions: dict | None = None):
    """Return (minimized DFA, mapping old_id -> new_id, well-definedness checks)."""
    positions = positions or {}
    where = {q: name for name, members in partition.items() for q in members}
    new_id = {name: f"m_{name}" for name in partition}

    states, finals, checks = [], [], []
    for name, members in partition.items():
        is_final = [q in table.finals for q in members]
        if any(is_final) and not all(is_final):
            raise ConstructionError(f"Block {name} mixes final and non-final states")
        label = table.labels[members[0]] if len(members) == 1 else \
            "{" + ", ".join(table.labels[q] for q in members) + "}"
        pts = [positions[q] for q in members if positions.get(q) and None not in positions[q]]
        x = sum(p[0] for p in pts) / len(pts) if pts else None
        y = sum(p[1] for p in pts) / len(pts) if pts else None
        states.append(State(new_id[name], label, x, y))
        if all(is_final):
            finals.append(new_id[name])

    edges: dict[tuple[str, str], list[str]] = {}
    for name, members in partition.items():
        for a in table.alphabet:
            target_blocks = {where[table.delta[(q, a)]] for q in members}
            checks.append({
                "block": name, "symbol": a,
                "targets": {q: where[table.delta[(q, a)]] for q in members},
                "ok": len(target_blocks) == 1,
            })
            if len(target_blocks) != 1:
                raise ConstructionError(f"δ' is not well-defined for block {name} on '{a}'")
            tgt = target_blocks.pop()
            edges.setdefault((new_id[name], new_id[tgt]), []).append(a)

    dfa = DFA(
        alphabet=list(table.alphabet),
        states=states,
        start=new_id[where[table.start]],
        finals=finals,
        transitions=[Transition(s, t, syms) for (s, t), syms in edges.items()],
    )
    mapping = {q: new_id[where[q]] for q in where}
    return dfa, mapping, checks
