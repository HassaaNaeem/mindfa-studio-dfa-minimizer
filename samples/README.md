# Sample DFAs

Each file is a DFA in the app's JSON format plus an `expected` block holding the
hand-verified answer. `tests/test_samples.py` checks the engine against these answers,
and also checks every answer against an independent brute-force oracle.

**Start with the numbered ones (`01_` to `08_`): easy and medium "language" examples** (starts with, ends with, even/odd, contains), each drawn with a few redundant states so you can watch them merge. They sort first in the sample picker.

| File                                | What it demonstrates                                                           | Result                                    |
| ----------------------------------- | ------------------------------------------------------------------------------ | ----------------------------------------- |
| `01_binary_even.json`               | Binary numbers ending in 0 (even); q0 and q2 do the same job                   | 3 → 2, reduced                            |
| `02_starts_with_a.json`             | Strings starting with a; two final states and two dead states merge            | 5 → 3, reduced                            |
| `03_ends_with_a.json`               | Strings ending in a; "remember the last symbol" built twice                    | 4 → 2, reduced                            |
| `04_even_number_of_a.json`          | Even number of a's, counted mod 4 (only parity matters)                        | 4 → 2, reduced                            |
| `05_at_least_two_a.json`            | At least two a's; "two" and "three or more" merge                              | 4 → 3, reduced                            |
| `06_contains_ab.json`               | Contains the substring ab; the two accepting states merge                      | 4 → 3, reduced                            |
| `07_no_double_a.json`               | No "aa"; a dead state, and q0 ≡ q2                                             | 4 → 3, reduced                            |
| `08_even_a_and_even_b.json`         | Even a's AND even b's; all four parity states differ                           | 4, already minimal                        |
| `landing_demo.json`                 | The landing-page animation (block letters must match it)                       | 6 → 3, reduced                            |
| `textbook_length2.json`             | Unreachable state + two merges; strings of length exactly 2                    | 7 → 4, reduced                            |
| `hopcroft_ullman.json`              | Classic textbook example; D is **unreachable** and must be removed, not merged | 8 → 5, reduced                            |
| `binary_divisible_by_3.json`        | Binary numbers ≡ 0 (mod 3), built redundantly with 6 states                    | 6 → 3, reduced                            |
| `already_minimal_ends_ab.json`      | Strings ending in "ab"                                                         | 3, already minimal                        |
| `partial_starts_with_a.json`        | Missing transition → error E08 → trap-state quick-fix                          | 3, minimal except trap                    |
| `multiple_dead_states.json`         | Two dead states merge into one                                                 | 4 → 3, reduced                            |
| `no_final_states.json`              | L = ∅                                                                          | 3 → 1, reduced                            |
| `all_states_final.json`             | L = Σ\*                                                                        | 3 → 1, reduced                            |
| `single_state_accepting.json`       | Smallest possible DFA                                                          | 1, already minimal                        |
| `single_state_rejecting.json`       | Smallest possible DFA                                                          | 1, already minimal                        |
| `even_length_start_final.json`      | Start state is final (ε accepted)                                              | 4 → 2, reduced                            |
| `only_start_reachable.json`         | Everything except the start state is unreachable                               | 3 → 1, minimal after removing unreachable |
| `unreachable_looks_equivalent.json` | An unreachable state that _looks_ equivalent                                   | 2 → 1, minimal after removing unreachable |
| `long_refinement_chain.json`        | L = {aaaa}: the worst case, n − 2 = 4 splitting rounds                         | 6, already minimal                        |
| `equivalent_cycle.json`             | Equivalent states pointing at each other                                       | 3 → 2, reduced                            |
