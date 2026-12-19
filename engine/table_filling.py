"""Table-filling (Myhill–Nerode pair marking), the independent cross-check.

Round 0: mark every pair {p, q} where exactly one of them is final.
Round k: mark {p, q} if, for some symbol a, {δ(p, a), δ(q, a)} was marked
         in an EARLIER round (so round numbers match Moore's rounds).
Stop when a round marks nothing. Unmarked pairs are equivalent.

Written separately from moore.py on purpose: the pipeline refuses to show a
result unless both algorithms produce exactly the same equivalence classes.
"""
from __future__ import annotations

from dataclasses import dataclass

from .model import Table


@dataclass
class PairMark:
    round: int           # 0 = final vs non-final
    symbol: str | None   # symbol that led to an already-marked pair (None in round 0)
    via: tuple[str, str] | None


@dataclass
class TableFilling:
    pairs: list[tuple[str, str]]          # all unordered pairs, in table order
    marks: dict[tuple[str, str], PairMark]
    classes: list[list[str]]
    rounds: int


def fill_table(table: Table) -> TableFilling:
    states = list(table.states)
    idx = {q: i for i, q in enumerate(states)}
    key = lambda p, q: (p, q) if idx[p] < idx[q] else (q, p)  # noqa: E731
    pairs = [(states[i], states[j]) for i in range(len(states)) for j in range(i + 1, len(states))]

    marks: dict[tuple[str, str], PairMark] = {}
    for p, q in pairs:
        if (p in table.finals) != (q in table.finals):
            marks[(p, q)] = PairMark(0, None, None)

    rnd = 0
    while True:
        rnd += 1
        new = {}
        for p, q in pairs:
            if (p, q) in marks:
                continue
            for a in table.alphabet:
                tp, tq = table.delta[(p, a)], table.delta[(q, a)]
                if tp != tq and key(tp, tq) in marks:      # marked in an earlier round only
                    new[(p, q)] = PairMark(rnd, a, key(tp, tq))
                    break
        if not new:
            break
        marks.update(new)

    # unmarked pairs form an equivalence relation -> classes
    classes: list[list[str]] = []
    placed: set[str] = set()
    for p in states:
        if p in placed:
            continue
        cls = [p] + [q for q in states if q != p and q not in placed and key(p, q) not in marks]
        placed.update(cls)
        classes.append(cls)
    return TableFilling(pairs, marks, classes, rnd - 1)
