"""Step-trace structures.

The engine produces a list of immutable steps; the web app only REPLAYS them,
so the animation can never disagree with the math.

Step kinds (in order):
  overview -> trap_state (optional) -> reachability -> partition_p0
  -> refine_round (one per round that changed something) -> stable -> merge -> result
"""
from __future__ import annotations

from dataclasses import asdict, dataclass, field
from typing import Any


@dataclass(frozen=True)
class Step:
    kind: str
    title: str
    explanation: str
    data: dict[str, Any] = field(default_factory=dict)

    def to_json(self) -> dict:
        return asdict(self)


def show_word(word: list[str]) -> str:
    """['a','b'] -> 'ab'; multi-character symbols are joined with '·'; [] -> 'ε'."""
    if not word:
        return "ε"
    return "".join(word) if all(len(s) == 1 for s in word) else "·".join(word)
