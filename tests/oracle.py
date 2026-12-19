"""Brute-force oracle: deliberately naive, shares NO code with the engine's algorithms.

Two reachable states are equivalent iff they agree on every string of length <= n.
(This bound is safe: distinguishable states in an n-state DFA always differ on
some string of length <= n - 2.)
"""
from itertools import product


def reachable(start, alphabet, delta):
    seen, stack = {start}, [start]
    while stack:
        q = stack.pop()
        for a in alphabet:
            t = delta[(q, a)]
            if t not in seen:
                seen.add(t)
                stack.append(t)
    return seen


def run(q, word, delta):
    for a in word:
        q = delta[(q, a)]
    return q


def all_words(alphabet, max_len):
    for n in range(max_len + 1):
        yield from product(alphabet, repeat=n)


def equivalence_classes(states, alphabet, delta, start, finals):
    """Classes of equivalent REACHABLE states, as a set of frozensets."""
    reach = [q for q in states if q in reachable(start, alphabet, delta)]
    words = list(all_words(alphabet, len(states)))
    behaviour = {q: tuple(run(q, w, delta) in finals for w in words) for q in reach}
    classes = {}
    for q in reach:
        classes.setdefault(behaviour[q], set()).add(q)
    return {frozenset(c) for c in classes.values()}


def shortest_distinguishing_length(p, q, alphabet, delta, finals, limit):
    for w in all_words(alphabet, limit):
        if (run(p, w, delta) in finals) != (run(q, w, delta) in finals):
            return len(w)
    return None
