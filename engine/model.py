"""DFA data model and JSON conversion.

JSON format (shared by the engine, the API and the web app):

{
  "alphabet": ["a", "b"],
  "states": [{"id": "s0", "label": "q0", "x": 120, "y": 200, "trap": false}],
  "start": "s0",
  "finals": ["s3"],
  "transitions": [{"from": "s0", "to": "s1", "symbols": ["a"]}]
}

- "start" may also be a list (e.g. from image recognition); more than one entry is a
  validation error (E03), not something the model silently picks from.
- "trap": true marks a trap state the app added through the quick-fix.
- Transitions are stored as a list on purpose, so the validator can SEE
  nondeterminism instead of a dictionary silently overwriting a target.
"""
from __future__ import annotations

import copy
from dataclasses import dataclass, field
from typing import Optional


@dataclass
class State:
    id: str
    label: str
    x: Optional[float] = None
    y: Optional[float] = None
    trap: bool = False


@dataclass
class Transition:
    source: str
    target: str
    symbols: list[str]


@dataclass
class DFA:
    alphabet: list[str] = field(default_factory=list)
    states: list[State] = field(default_factory=list)
    start: Optional[str] = None
    finals: list[str] = field(default_factory=list)
    transitions: list[Transition] = field(default_factory=list)
    start_candidates: list[str] = field(default_factory=list)  # set only when JSON lists several starts

    # ---------- JSON ----------
    @classmethod
    def from_json(cls, data: dict) -> "DFA":
        raw_start = data.get("start")
        start, candidates = raw_start, []
        if isinstance(raw_start, list):
            candidates = [str(s) for s in raw_start]
            start = candidates[0] if len(candidates) == 1 else None
        return cls(
            alphabet=[str(a) for a in data.get("alphabet", [])],
            states=[
                State(
                    str(s["id"]),
                    str(s.get("label", s["id"])),
                    s.get("x"),
                    s.get("y"),
                    bool(s.get("trap", False)),
                )
                for s in data.get("states", [])
            ],
            start=start,
            finals=[str(f) for f in data.get("finals", [])],
            transitions=[
                Transition(str(t["from"]), str(t["to"]), [str(x) for x in t.get("symbols", [])])
                for t in data.get("transitions", [])
            ],
            start_candidates=candidates if len(candidates) > 1 else [],
        )

    def to_json(self) -> dict:
        return {
            "alphabet": list(self.alphabet),
            "states": [
                {"id": s.id, "label": s.label, "x": s.x, "y": s.y, "trap": s.trap}
                for s in self.states
            ],
            "start": self.start if not self.start_candidates else list(self.start_candidates),
            "finals": list(self.finals),
            "transitions": [
                {"from": t.source, "to": t.target, "symbols": list(t.symbols)}
                for t in self.transitions
            ],
        }

    def copy(self) -> "DFA":
        return copy.deepcopy(self)

    # ---------- helpers ----------
    def state_ids(self) -> list[str]:
        return [s.id for s in self.states]

    def state(self, state_id: str) -> Optional[State]:
        for s in self.states:
            if s.id == state_id:
                return s
        return None

    def label_of(self, state_id: str) -> str:
        s = self.state(state_id)
        return s.label if s else state_id

    def targets(self) -> dict[str, dict[str, list[str]]]:
        """delta as {state: {symbol: [targets...]}}; a list so nondeterminism stays visible."""
        delta: dict[str, dict[str, list[str]]] = {sid: {} for sid in self.state_ids()}
        for t in self.transitions:
            for sym in t.symbols:
                bucket = delta.setdefault(t.source, {}).setdefault(sym, [])
                if t.target not in bucket:
                    bucket.append(t.target)
        return delta


@dataclass(frozen=True)
class Table:
    """A VALID, complete DFA in a compact form used by the algorithms.

    states  : ordered state ids
    delta   : {(state, symbol): target}, total over states x alphabet
    """
    states: tuple[str, ...]
    alphabet: tuple[str, ...]
    delta: dict
    start: str
    finals: frozenset
    labels: dict

    @classmethod
    def from_dfa(cls, dfa: DFA) -> "Table":
        """Build from a DFA that passed validation (no errors)."""
        delta = {}
        for t in dfa.transitions:
            for a in t.symbols:
                delta[(t.source, a)] = t.target
        return cls(
            states=tuple(dfa.state_ids()),
            alphabet=tuple(dfa.alphabet),
            delta=delta,
            start=dfa.start,
            finals=frozenset(f for f in dfa.finals if f in set(dfa.state_ids())),
            labels={s.id: s.label for s in dfa.states},
        )

    def restricted_to(self, keep: list[str]) -> "Table":
        keep_set = set(keep)
        order = tuple(s for s in self.states if s in keep_set)
        return Table(
            states=order,
            alphabet=self.alphabet,
            delta={(q, a): t for (q, a), t in self.delta.items() if q in keep_set},
            start=self.start,
            finals=frozenset(f for f in self.finals if f in keep_set),
            labels={q: self.labels[q] for q in order},
        )

    def run(self, state: str, word) -> str:
        for a in word:
            state = self.delta[(state, a)]
        return state

    def accepts_from(self, state: str, word) -> bool:
        return self.run(state, word) in self.finals

    def accepts(self, word) -> bool:
        return self.accepts_from(self.start, word)
