"""Every sample DFA must give exactly the hand-verified expected answer,
and the hand-verified answer must agree with the brute-force oracle."""
import json
from pathlib import Path

import pytest

from engine.model import DFA, Table
from engine.pipeline import minimize
from engine.transforms import add_trap_state
from engine.validator import validate
from oracle import equivalence_classes

SAMPLES = sorted((Path(__file__).resolve().parent.parent / "samples").glob("*.json"))


def load(path):
    data = json.loads(path.read_text(encoding="utf-8"))
    return data, DFA.from_json(data)


@pytest.mark.parametrize("path", SAMPLES, ids=lambda p: p.stem)
def test_sample(path):
    data, dfa = load(path)
    exp = data["expected"]

    if "invalid_codes" in exp:
        codes = {i.code for i in validate(dfa) if i.severity == "error"}
        assert codes == set(exp["invalid_codes"])
        result = minimize(dfa)
        assert result["status"] == "invalid"
        assert "minimized" not in result          # never a result for an invalid DFA
        fixed, trap = add_trap_state(dfa)
        assert trap is not None
        result = minimize(fixed)
        assert result["status"] == exp["after_trap"]["status"]
        assert result["stats"]["minimal_states"] == exp["after_trap"]["minimal_states"]
        return

    result = minimize(dfa)
    assert result["status"] == exp["status"]
    assert result["stats"]["minimal_states"] == exp["minimal_states"]
    assert result["stats"]["removed_unreachable"] == exp["removed_unreachable"]

    final_partition = next(s for s in result["trace"] if s["kind"] == "merge")["data"]["partition"]
    got = {frozenset(ms) for ms in final_partition.values()}
    assert got == {frozenset(c) for c in exp["partition"]}

    # the hand-written expectation itself must match the brute-force oracle
    t = Table.from_dfa(dfa)
    assert equivalence_classes(t.states, t.alphabet, t.delta, t.start, t.finals) == got

    if "named_partition" in exp:
        # block letters must match the landing-page animation exactly
        assert {k: sorted(v) for k, v in final_partition.items()} == exp["named_partition"]
    if "rounds" in exp:
        assert result["stats"]["rounds"] == exp["rounds"]


def test_cli_runs_on_every_sample(capsys):
    from engine.__main__ import main
    for path in SAMPLES:
        assert main(["minimize", str(path)]) in (0, 2)
    assert "Result" in capsys.readouterr().out
