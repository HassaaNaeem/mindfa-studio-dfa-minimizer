"""Property-based testing with Hypothesis (runs only when Hypothesis is installed)."""
import pytest

hypothesis = pytest.importorskip("hypothesis")
from hypothesis import given, settings, strategies as st  # noqa: E402

from engine.model import DFA, Table  # noqa: E402
from engine.pipeline import minimize  # noqa: E402
from oracle import equivalence_classes  # noqa: E402


@st.composite
def dfas(draw):
    n = draw(st.integers(1, 6))
    alphabet = ["a", "b", "c"][: draw(st.integers(1, 3))]
    states = [f"q{i}" for i in range(n)]
    finals = [q for q in states if draw(st.booleans())]
    transitions = [{"from": q, "to": draw(st.sampled_from(states)), "symbols": [a]}
                   for q in states for a in alphabet]
    return DFA.from_json({"alphabet": alphabet, "states": [{"id": q, "label": q} for q in states],
                          "start": draw(st.sampled_from(states)), "finals": finals,
                          "transitions": transitions})


@settings(max_examples=1500, deadline=None)
@given(dfas())
def test_partition_matches_oracle(dfa):
    t = Table.from_dfa(dfa)
    result = minimize(dfa)
    partition = next(s for s in result["trace"] if s["kind"] == "merge")["data"]["partition"]
    assert {frozenset(ms) for ms in partition.values()} == \
        equivalence_classes(t.states, t.alphabet, t.delta, t.start, t.finals)
