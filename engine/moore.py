"""Moore's partition refinement, the primary algorithm.

P0 = {F, Q \\ F}  (empty blocks dropped; F is block "A" when it is non-empty)
Round k: signature(q) = (block in P_{k-1} of δ(q, a) for each a in Σ).
         Two states stay together iff they were together in P_{k-1}
         AND have equal signatures. Signatures always use P_{k-1},
         never the partition while it's being updated.
Stop when P_k == P_{k-1}.

Block naming (stable, so colours don't jump between rounds):
  when a block splits, the LARGEST part keeps the old letter (ties: the part
  holding the earliest state); the other parts get fresh letters.

Witness strings: if p, q split in round k on symbol a, then
  w(p, q) = a · w(δ(p, a), δ(q, a)), and |w| = k, which is the SHORTEST
  string that distinguishes them. (Final vs non-final: w = ε.)
"""
from __future__ import annotations

from dataclasses import dataclass, field

from .model import Table


def block_name(i: int) -> str:
    """0 -> A, 25 -> Z, 26 -> AA, 27 -> AB ..."""
    name = ""
    i += 1
    while i:
        i, r = divmod(i - 1, 26)
        name = chr(65 + r) + name
    return name


@dataclass
class Round:
    number: int                         # 1, 2, ...
    before: dict[str, list[str]]        # block name -> states (P_{k-1})
    signatures: dict[str, list[str]]    # state -> [block of δ(q, a) for a in Σ]
    after: dict[str, list[str]]         # P_k
    splits: list[dict] = field(default_factory=list)
    changed: bool = False


@dataclass
class Refinement:
    p0: dict[str, list[str]]
    rounds: list[Round]
    final: dict[str, list[str]]
    witnesses: dict[tuple[str, str], list[str]]   # ordered pair (p, q) by state order -> word
    split_round: dict[tuple[str, str], int]       # pair -> round where it split (0 = P0)


def _pair(table: Table, p: str, q: str) -> tuple[str, str]:
    order = {s: i for i, s in enumerate(table.states)}
    return (p, q) if order[p] < order[q] else (q, p)


def refine(table: Table) -> Refinement:
    """Run Moore's algorithm on a complete DFA with only reachable states."""
    order = {s: i for i, s in enumerate(table.states)}
    finals = [q for q in table.states if q in table.finals]
    others = [q for q in table.states if q not in table.finals]

    partition: dict[str, list[str]] = {}
    counter = 0
    for block in (finals, others):
        if block:
            partition[block_name(counter)] = block
            counter += 1

    witnesses: dict[tuple[str, str], list[str]] = {}
    split_round: dict[tuple[str, str], int] = {}
    for p in finals:
        for q in others:
            key = _pair(table, p, q)
            witnesses[key] = []
            split_round[key] = 0

    p0 = {k: list(v) for k, v in partition.items()}
    rounds: list[Round] = []
    k = 0
    while True:
        k += 1
        where = {q: name for name, members in partition.items() for q in members}
        sigs = {q: [where[table.delta[(q, a)]] for a in table.alphabet] for q in table.states}

        new_partition: dict[str, list[str]] = {}
        splits = []
        for name, members in partition.items():
            groups: dict[tuple, list[str]] = {}
            for q in members:                       # members are kept in state order
                groups.setdefault(tuple(sigs[q]), []).append(q)
            parts = list(groups.values())
            if len(parts) == 1:
                new_partition[name] = members
                continue
            keeper = max(parts, key=lambda g: (len(g), -order[g[0]]))
            new_partition[name] = keeper
            fresh = []
            for g in parts:
                if g is keeper:
                    continue
                new_name = block_name(counter)
                counter += 1
                new_partition[new_name] = g
                fresh.append(new_name)
            splits.append({"block": name, "kept": name, "new": fresh,
                           "parts": {n: new_partition[n] for n in [name, *fresh]}})

        # witnesses for every pair separated in this round
        new_where = {q: n for n, ms in new_partition.items() for q in ms}
        for members in partition.values():
            for i, p in enumerate(members):
                for q in members[i + 1:]:
                    if new_where[p] == new_where[q]:
                        continue
                    for ai, a in enumerate(table.alphabet):
                        if sigs[p][ai] != sigs[q][ai]:
                            sub = witnesses[_pair(table, table.delta[(p, a)], table.delta[(q, a)])]
                            key = _pair(table, p, q)
                            witnesses[key] = [a, *sub]
                            split_round[key] = k
                            break

        # keep blocks in a stable display order: by earliest member
        new_partition = dict(sorted(new_partition.items(), key=lambda kv: order[kv[1][0]]))
        changed = len(new_partition) != len(partition)
        rounds.append(Round(k, {n: list(m) for n, m in partition.items()}, sigs,
                            {n: list(m) for n, m in new_partition.items()}, splits, changed))
        partition = new_partition
        if not changed:
            break

    return Refinement(p0, rounds, partition, witnesses, split_round)
