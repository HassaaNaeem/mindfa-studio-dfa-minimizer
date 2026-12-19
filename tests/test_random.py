"""Randomized testing against the brute-force oracle (thousands of DFAs).

Uses a seeded generator, so it runs without extra packages and every failure
is reproducible. test_hypothesis.py adds Hypothesis-driven testing when installed.
"""
import random

import pytest

from engine.model import DFA, Table
from engine.moore import refine
from engine.pipeline import minimize
from engine.table_filling import fill_table
from engine import verify
from oracle import all_words, equivalence_classes, run, shortest_distinguishing_length


def random_dfa(rng: random.Random) -> DFA:
    n = rng.randint(1, 7)
    k = rng.randint(1, 3)
    alphabet = ["a", "b", "c"][:k]
    states = [f"q{i}" for i in range(n)]
    finals = [q for q in states if rng.random() < 0.4]
    transitions = [{"from": q, "to": rng.choice(states), "symbols": [a]} for q in states for a in alphabet]
    return DFA.from_json({"alphabet": alphabet, "states": [{"id": q, "label": q} for q in states],
                          "start": rng.choice(states), "finals": finals, "transitions": transitions})


@pytest.mark.parametrize("seed", range(40))
def test_random_dfas_match_oracle(seed):
    rng = random.Random(seed)
    for _ in range(100):                                  # 40 x 100 = 4000 DFAs
        dfa = random_dfa(rng)
        t = Table.from_dfa(dfa)
        result = minimize(dfa)
        assert result["status"] != "invalid"

        # 1. same equivalence classes as brute force
        partition = next(s for s in result["trace"] if s["kind"] == "merge")["data"]["partition"]
        got = {frozenset(ms) for ms in partition.values()}
        assert got == equivalence_classes(t.states, t.alphabet, t.delta, t.start, t.finals)

        # 2. minimized DFA accepts exactly the same strings (brute force)
        m = Table.from_dfa(DFA.from_json(result["minimized"]))
        for w in all_words(t.alphabet, 6 if len(t.alphabet) <= 2 else 4):
            assert t.accepts(w) == m.accepts(w)

        # 3. witnesses are correct AND shortest
        for wit in result["witnesses"]:
            p, q, w = wit["p"], wit["q"], wit["word"]
            assert (run(p, w, t.delta) in t.finals) != (run(q, w, t.delta) in t.finals)
            assert len(w) == shortest_distinguishing_length(p, q, t.alphabet, t.delta, t.finals, len(w))
            assert len(w) == wit["round"]


@pytest.mark.parametrize("seed", range(10))
def test_minimizing_twice_changes_nothing(seed):
    rng = random.Random(1000 + seed)
    for _ in range(50):
        result = minimize(random_dfa(rng))
        again = minimize(result["minimized"])
        assert again["status"] == "already_minimal"
        assert verify.canonical_form(Table.from_dfa(DFA.from_json(again["minimized"]))) == \
            verify.canonical_form(Table.from_dfa(DFA.from_json(result["minimized"])))


@pytest.mark.parametrize("seed", range(10))
def test_minimal_dfa_is_unique_up_to_renaming(seed):
    """Inflate a DFA with redundant copies of its states; both must minimize to the same DFA."""
    rng = random.Random(2000 + seed)
    for _ in range(50):
        dfa = random_dfa(rng)
        t = Table.from_dfa(dfa)
        copies = {q: f"{q}_copy" for q in t.states}
        states = [*t.states, *copies.values()]
        transitions = []
        for (q, a), target in t.delta.items():
            for src in (q, copies[q]):          # each copy randomly points to the original or its copy
                transitions.append({"from": src, "to": rng.choice([target, copies[target]]), "symbols": [a]})
        inflated = DFA.from_json({
            "alphabet": list(t.alphabet), "states": [{"id": s, "label": s} for s in states],
            "start": t.start, "finals": [*t.finals, *(copies[f] for f in t.finals)],
            "transitions": transitions})
        a = Table.from_dfa(DFA.from_json(minimize(dfa)["minimized"]))
        b = Table.from_dfa(DFA.from_json(minimize(inflated)["minimized"]))
        assert verify.canonical_form(a) == verify.canonical_form(b)


def test_moore_and_table_filling_agree_on_rounds():
    rng = random.Random(7)
    for _ in range(500):
        t = Table.from_dfa(random_dfa(rng))
        ref, tf = refine(t), fill_table(t)
        assert sorted(sorted(c) for c in ref.final.values()) == sorted(sorted(c) for c in tf.classes)
        for (p, q), mark in tf.marks.items():      # same round of separation
            assert ref.split_round[(p, q)] == mark.round
