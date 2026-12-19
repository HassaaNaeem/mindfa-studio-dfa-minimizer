"""MinDFA Studio engine: pure, deterministic DFA logic with no UI code.

Modules
-------
model          DFA data structure + JSON load/save
validator      Checks a DFA and reports issues (what / why / how to fix)
transforms     Trap-state completion and unreachable-state removal
moore          Moore's partition refinement (primary algorithm, produces trace)
table_filling  Table-filling / Myhill-Nerode method (independent cross-check)
construct      Builds the minimized (quotient) DFA from the final partition
verify         Post-checks: language equivalence, minimality, canonical form
trace          Step-trace data structures that the UI replays
pipeline       Runs everything in the correct order and returns one result
"""

__version__ = "0.1.0"
