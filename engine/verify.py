"""Correctness checks run on EVERY result before it is shown."""
from __future__ import annotations

from collections import deque

from .model import Table


def is_complete_and_deterministic(table: Table) -> bool:
    return all((q, a) in table.delta and table.delta[(q, a)] in table.states
               for q in table.states for a in table.alphabet)


def all_reachable(table: Table) -> bool:
    seen, todo = {table.start}, deque([table.start])
    while todo:
        q = todo.popleft()
        for a in table.alphabet:
            t = table.delta[(q, a)]
            if t not in seen:
                seen.add(t)
                todo.append(t)
    return seen == set(table.states)


def languages_equal(a: Table, b: Table) -> tuple[bool, list[str] | None]:
    """BFS over the product automaton. Returns (equal, counterexample or None)."""
    if a.alphabet != b.alphabet and set(a.alphabet) != set(b.alphabet):
        return False, None
    start = (a.start, b.start)
    seen = {start: []}
    todo = deque([start])
    while todo:
        p, q = todo.popleft()
        word = seen[(p, q)]
        if (p in a.finals) != (q in b.finals):
            return False, word
        for s in a.alphabet:
            nxt = (a.delta[(p, s)], b.delta[(q, s)])
            if nxt not in seen:
                seen[nxt] = word + [s]
                todo.append(nxt)
    return True, None


def pairwise_distinguishable(table: Table) -> bool:
    from .moore import refine
    return len(refine(table).final) == len(table.states)


def canonical_form(table: Table) -> tuple:
    """Rename reachable states 0..n-1 in BFS order (alphabet order) from the start.

    Two DFAs are isomorphic iff their canonical forms are equal.
    """
    order = {table.start: 0}
    todo = deque([table.start])
    while todo:
        q = todo.popleft()
        for a in table.alphabet:
            t = table.delta[(q, a)]
            if t not in order:
                order[t] = len(order)
                todo.append(t)
    rows = tuple(
        tuple(order[table.delta[(q, a)]] for a in table.alphabet)
        for q in sorted(order, key=order.get)
    )
    finals = tuple(sorted(order[q] for q in table.finals if q in order))
    return (tuple(table.alphabet), rows, finals)
