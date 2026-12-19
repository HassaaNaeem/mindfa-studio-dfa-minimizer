"""Each validation rule fires when it should, and only then."""
import pytest

from engine.model import DFA
from engine.pipeline import minimize
from engine.validator import validate


def make(**over):
    base = {
        "alphabet": ["a", "b"],
        "states": [{"id": "s0", "label": "q0"}, {"id": "s1", "label": "q1"}],
        "start": "s0",
        "finals": ["s1"],
        "transitions": [
            {"from": "s0", "to": "s1", "symbols": ["a", "b"]},
            {"from": "s1", "to": "s1", "symbols": ["a", "b"]},
        ],
    }
    base.update(over)
    return DFA.from_json(base)


def codes(dfa, severity=None):
    return {i.code for i in validate(dfa) if severity is None or i.severity == severity}


def test_valid_dfa_has_no_errors():
    assert codes(make(), "error") == set()


@pytest.mark.parametrize("over, code", [
    ({"states": [], "start": None, "finals": [], "transitions": []}, "E01"),
    ({"start": None}, "E02"),
    ({"start": ["s0", "s1"]}, "E03"),
    ({"alphabet": []}, "E04"),
    ({"transitions": [
        {"from": "s0", "to": "s1", "symbols": ["a", "b"]},
        {"from": "s0", "to": "s0", "symbols": ["a"]},
        {"from": "s1", "to": "s1", "symbols": ["a", "b"]}]}, "E05"),
    ({"transitions": [
        {"from": "s0", "to": "s1", "symbols": ["a", "b"]},
        {"from": "s0", "to": "s1", "symbols": ["ε"]},
        {"from": "s1", "to": "s1", "symbols": ["a", "b"]}]}, "E06"),
    ({"transitions": [
        {"from": "s0", "to": "s1", "symbols": ["a", "b", "c"]},
        {"from": "s1", "to": "s1", "symbols": ["a", "b"]}]}, "E07"),
    ({"transitions": [
        {"from": "s0", "to": "s1", "symbols": ["a"]},
        {"from": "s1", "to": "s1", "symbols": ["a", "b"]}]}, "E08"),
    ({"states": [{"id": "s0", "label": "q0"}, {"id": "s1", "label": "q0"}]}, "E09"),
    ({"start": "zz"}, "E10"),
    ({"alphabet": ["a", "b", "a"]}, "E11"),
])
def test_error_rules(over, code):
    dfa = make(**over)
    assert code in codes(dfa, "error")
    result = minimize(dfa)
    assert result["status"] == "invalid" and "minimized" not in result


def test_every_issue_explains_what_why_fix():
    dfa = make(start=None, alphabet=["a", "b", "c"])
    for issue in validate(dfa):
        assert issue.what and issue.why and issue.fix


def test_missing_transitions_offer_trap_quick_fix():
    dfa = make(transitions=[{"from": "s0", "to": "s1", "symbols": ["a"]},
                            {"from": "s1", "to": "s1", "symbols": ["a", "b"]}])
    e08 = [i for i in validate(dfa) if i.code == "E08"]
    assert e08 and e08[0].quick_fix == "add_trap_state" and e08[0].states == ["s0"]


def test_warnings_and_info_do_not_block():
    dfa = make(states=[{"id": "s0", "label": "q0"}, {"id": "s1", "label": "q1"}, {"id": "s2", "label": "q2"}],
               transitions=[
                   {"from": "s0", "to": "s1", "symbols": ["a", "b"]},
                   {"from": "s1", "to": "s1", "symbols": ["a", "b"]},
                   {"from": "s1", "to": "s1", "symbols": ["a"]},          # duplicate edge
                   {"from": "s2", "to": "s2", "symbols": ["a", "b"]}])   # unreachable
    assert {"W01", "W02"} <= codes(dfa, "warning")
    assert minimize(dfa)["status"] != "invalid"


def test_info_language_empty_and_sigma_star_and_dead():
    assert "I01" in codes(make(finals=[]))
    assert "I02" in codes(make(finals=["s0", "s1"]))
    dead = make(finals=["s0"])      # s1 loops forever and is not final -> dead
    assert "I03" in codes(dead)
