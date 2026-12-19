from engine.model import DFA, Table
from engine.transforms import add_trap_state, remove_unreachable
from engine import verify


def partial():
    return DFA.from_json({
        "alphabet": ["a", "b"],
        "states": [{"id": "s0", "label": "q0"}, {"id": "s1", "label": "q1"}],
        "start": "s0", "finals": ["s1"],
        "transitions": [{"from": "s0", "to": "s1", "symbols": ["a"]},
                        {"from": "s1", "to": "s1", "symbols": ["a"]}],
    })


def test_trap_state_completes_without_changing_language():
    original = partial()
    fixed, trap = add_trap_state(original)
    assert trap == "trap" and fixed.state(trap).trap
    t = Table.from_dfa(fixed)
    assert verify.is_complete_and_deterministic(t)
    assert t.delta[("s0", "b")] == "trap" and t.delta[("trap", "a")] == "trap"
    # accepted strings are exactly a+ (simulate the partial DFA by hand)
    for w in ["a", "aa", "aaa"]:
        assert t.accepts(list(w))
    for w in ["", "b", "ab", "ba", "aab"]:
        assert not t.accepts(list(w))
    assert original.state("trap") is None            # input untouched


def test_trap_not_added_when_complete():
    fixed, trap = add_trap_state(add_trap_state(partial())[0])
    assert trap is None


def test_trap_id_and_label_avoid_collisions():
    d = partial()
    d.states[1].label = "trap"
    d.states[1].id = "trap"
    d.finals = ["trap"]
    for t in d.transitions:
        t.source = "trap" if t.source == "s1" else t.source
        t.target = "trap" if t.target == "s1" else t.target
    fixed, trap = add_trap_state(d)
    assert trap == "trap_1" and fixed.label_of(trap) == "trap1"


def test_bfs_levels_and_removal():
    d = DFA.from_json({
        "alphabet": ["a"],
        "states": [{"id": q, "label": q} for q in ["q0", "q1", "q2", "q3"]],
        "start": "q0", "finals": [],
        "transitions": [{"from": "q0", "to": "q1", "symbols": ["a"]},
                        {"from": "q1", "to": "q2", "symbols": ["a"]},
                        {"from": "q2", "to": "q2", "symbols": ["a"]},
                        {"from": "q3", "to": "q0", "symbols": ["a"]}],
    })
    trimmed, removed, levels = remove_unreachable(Table.from_dfa(d))
    assert levels == [["q0"], ["q1"], ["q2"]]
    assert removed == ["q3"] and trimmed.states == ("q0", "q1", "q2")
