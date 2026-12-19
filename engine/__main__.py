"""Command-line tool.

Usage:
    python -m engine minimize samples/textbook_length2.json
    python -m engine validate samples/partial_dfa.json
"""
import json
import sys
import textwrap

from .model import DFA
from .pipeline import minimize
from .validator import validate

ICON = {"error": "✗", "warning": "!", "info": "i"}


def _print_issues(issues) -> None:
    if not issues:
        print("✓ No issues. The DFA is valid.")
    for i in issues:
        print(f"[{ICON[i.severity]}] {i.code}  {i.what}")
        print(f"      Why: {i.why}")
        print(f"      Fix: {i.fix}")


def main(argv: list[str]) -> int:
    if len(argv) != 2 or argv[0] not in ("minimize", "validate"):
        print(__doc__)
        return 1
    command, path = argv
    with open(path, encoding="utf-8") as f:
        dfa = DFA.from_json(json.load(f))

    if command == "validate":
        _print_issues(validate(dfa))
        return 0

    result = minimize(dfa)
    if result["status"] == "invalid":
        print(result["message"])
        _print_issues(validate(dfa))
        return 2
    for n, step in enumerate(result["trace"]):
        print(f"\n── {n}. {step['title']}")
        print(textwrap.fill(step["explanation"], 92, initial_indent="   ", subsequent_indent="   "))
    print(f"\nStatus: {result['status']}  |  "
          f"{result['stats']['original_states']} → {result['stats']['minimal_states']} states")
    return 0


if __name__ == "__main__":
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")   # Windows consoles: show ε, δ, → correctly
    raise SystemExit(main(sys.argv[1:]))
