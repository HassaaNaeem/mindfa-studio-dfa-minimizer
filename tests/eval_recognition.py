"""Measure recognition accuracy on generated drawings of every sample.
Run:  python tests/eval_recognition.py    (needs OpenCV and Tesseract)"""
import zlib
import json
import sys
from pathlib import Path

import cv2

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "tests"))
from render_dfa import render  # noqa: E402
from recognize import recognize  # noqa: E402


def truth_of(d):
    lab = {s["id"]: s.get("label") or s["id"] for s in d["states"]}
    start = d["start"] if isinstance(d["start"], str) else d["start"][0]
    tr = {(lab[t["from"]], lab[t["to"]]): sorted(t["symbols"]) for t in d["transitions"]}
    return set(lab.values()), lab[start], {lab[f] for f in d["finals"]}, tr


def compare(d, r):
    states, start, finals, tr = truth_of(d)
    g = r["dfa"]
    lab = {s["id"]: s["label"] for s in g["states"]}
    gs = set(lab.values())
    gstart = lab.get(g["start"])
    gfin = {lab[f] for f in g["finals"]}
    gtr = {(lab[t["from"]], lab[t["to"]]): sorted(t["symbols"]) for t in g["transitions"]}
    pairs_ok = sum(1 for k in tr if k in gtr)
    labels_ok = sum(1 for k in tr if gtr.get(k) == tr[k])
    flagged = {(lab[e["from"]], lab[e["to"]]) for e in r["uncertain"]["edges"]}
    wrong_unflagged = [k for k in gtr if (k not in tr or gtr[k] != tr[k]) and k not in flagged]
    missing = [k for k in tr if k not in gtr]
    return {
        "states": gs == states, "start": gstart == start, "finals": gfin == finals,
        "arrows": f"{pairs_ok}/{len(tr)}", "labels": f"{labels_ok}/{len(tr)}",
        "extra": len([k for k in gtr if k not in tr]), "missing": missing,
        "wrong_unflagged": wrong_unflagged, "flags": len(r["uncertain"]["edges"]),
        "perfect": gs == states and gstart == start and gfin == finals and gtr == tr,
    }


if __name__ == "__main__":
    total = perfect = 0
    for f in sorted((ROOT / "samples").glob("*.json")):
        d = json.loads(f.read_text())
        for noisy in (False, True):
            img, _ = render(d, noisy=noisy, seed=zlib.crc32(f.stem.encode()) % 1000)
            ok, buf = cv2.imencode(".png", img)
            r = recognize(buf.tobytes())
            c = compare(d, r)
            total += 1
            perfect += c["perfect"]
            print(f"{f.stem:30} {'noisy' if noisy else 'clean'}  "
                  + ("PERFECT " if c["perfect"] else "        ")
                  + " ".join(f"{k}={v}" for k, v in c.items() if k != "perfect"))
    print(f"\n{perfect}/{total} drawings recognized perfectly")