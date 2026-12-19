"""Draw a DFA as a picture, the way a student would on paper, for testing image recognition.

Circles with names inside, double circles for final states, a start arrow coming from the
left, straight arrows between states (curved when two states point at each other, or when
a straight line would cut through another state), self-loops drawn above the state, and
the symbols written next to each arrow. `noisy=True` adds blur, grain, uneven lighting,
a small rotation and wobbly lines, to imitate a phone photo.

Only used by the tests (and to make demo images); not part of the app.
"""
from __future__ import annotations

import math
from collections import deque

import cv2
import numpy as np

R = 38            # state radius in pixels
GAP_X, GAP_Y = 210, 190
MARGIN = 110


def layout(dfa: dict) -> dict[str, tuple[float, float]]:
    ids = [s["id"] for s in dfa["states"]]
    out = {i: [] for i in ids}
    for t in dfa["transitions"]:
        out[t["from"]].append(t["to"])
    start = dfa["start"] if isinstance(dfa["start"], str) else dfa["start"][0]
    level = {start: 0}
    q = deque([start])
    while q:
        a = q.popleft()
        for b in out[a]:
            if b not in level:
                level[b] = level[a] + 1
                q.append(b)
    cols: dict[int, list[str]] = {}
    unreachable = []
    for i in ids:
        if i in level:
            cols.setdefault(level[i], []).append(i)
        else:
            unreachable.append(i)
    pos = {}
    tallest = max(len(c) for c in cols.values())
    for c, col in cols.items():
        for k, i in enumerate(col):
            pos[i] = (MARGIN + 60 + c * GAP_X, MARGIN + 60 + (tallest - 1) * GAP_Y / 2 + (k - (len(col) - 1) / 2) * GAP_Y)
    bottom = max(p[1] for p in pos.values())
    for k, i in enumerate(unreachable):
        pos[i] = (MARGIN + 60 + k * GAP_X, bottom + GAP_Y)
    return pos


def _qbez(p0, c, p1, n=40):
    return [((1 - t) ** 2 * p0[0] + 2 * (1 - t) * t * c[0] + t * t * p1[0],
             (1 - t) ** 2 * p0[1] + 2 * (1 - t) * t * c[1] + t * t * p1[1]) for t in np.linspace(0, 1, n)]


def _dist_seg(p, a, b):
    ax, ay = a
    bx, by = b
    dx, dy = bx - ax, by - ay
    L = dx * dx + dy * dy
    t = 0 if L == 0 else max(0, min(1, ((p[0] - ax) * dx + (p[1] - ay) * dy) / L))
    return math.hypot(p[0] - (ax + t * dx), p[1] - (ay + t * dy))


FONT_PATHS = [
    "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
    "/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf",
    "C:/Windows/Fonts/arialbd.ttf", "C:/Windows/Fonts/arial.ttf",
    "/System/Library/Fonts/Supplemental/Arial Bold.ttf",
]


def _draw_texts(img, texts, ink):
    """Labels in an ordinary sans font (OpenCV's own font draws zero with a slash)."""
    try:
        from PIL import Image, ImageDraw, ImageFont
        path = next(p for p in FONT_PATHS if __import__("os").path.isfile(p))
    except (ImportError, StopIteration):
        for s, cx, cy, scale in texts:
            (tw, th), _ = cv2.getTextSize(s, cv2.FONT_HERSHEY_SIMPLEX, scale, 2)
            cv2.putText(img, s, (int(cx - tw / 2), int(cy + th / 2)), cv2.FONT_HERSHEY_SIMPLEX, scale, ink, 2, cv2.LINE_AA)
        return
    pil = Image.fromarray(cv2.cvtColor(img, cv2.COLOR_BGR2RGB))
    d = ImageDraw.Draw(pil)
    for s, cx, cy, scale in texts:
        f = ImageFont.truetype(path, int(30 * scale))
        d.text((cx, cy), s, font=f, fill=ink[::-1], anchor="mm")
    img[:] = cv2.cvtColor(np.array(pil), cv2.COLOR_RGB2BGR)


def render(dfa: dict, *, noisy: bool = False, seed: int = 0, thickness: int = 3,
           font_scale: float = 1.0) -> tuple[np.ndarray, dict]:
    """Return (BGR image, positions used)."""
    rng = np.random.default_rng(seed)
    pos = layout(dfa)
    W = int(max(p[0] for p in pos.values()) + MARGIN + 60)
    H = int(max(p[1] for p in pos.values()) + MARGIN + 60)
    img = np.full((H, W, 3), 255, np.uint8)
    ink = (30, 30, 30)
    font = cv2.FONT_HERSHEY_SIMPLEX
    labels = {s["id"]: s.get("label") or s["id"] for s in dfa["states"]}
    finals = set(dfa["finals"])
    start = dfa["start"] if isinstance(dfa["start"], str) else dfa["start"][0]

    def wob(pts):
        if not noisy:
            return pts
        return [(x + rng.normal(0, 0.7), y + rng.normal(0, 0.7)) for x, y in pts]

    def poly(pts, closed=False):
        arr = np.array(wob(pts), np.int32).reshape(-1, 1, 2)
        cv2.polylines(img, [arr], closed, ink, thickness, cv2.LINE_AA)

    def arrowhead(tip, frm):
        ang = math.atan2(tip[1] - frm[1], tip[0] - frm[0])
        L, S = 17, 8
        b = (tip[0] - L * math.cos(ang), tip[1] - L * math.sin(ang))
        p1 = (b[0] + S * math.sin(ang), b[1] - S * math.cos(ang))
        p2 = (b[0] - S * math.sin(ang), b[1] + S * math.cos(ang))
        cv2.fillPoly(img, [np.array([tip, p1, p2], np.int32)], ink, cv2.LINE_AA)

    texts = []

    def text(s, cx, cy, scale):
        texts.append((s, cx, cy, scale))

    # states
    for s in dfa["states"]:
        x, y = pos[s["id"]]
        pts = [(x + R * math.cos(t), y + R * math.sin(t)) for t in np.linspace(0, 2 * math.pi, 90)]
        poly(pts, True)
        if s["id"] in finals:
            r2 = R - 8
            poly([(x + r2 * math.cos(t), y + r2 * math.sin(t)) for t in np.linspace(0, 2 * math.pi, 90)], True)
        lab = labels[s["id"]]
        text(lab, x, y, font_scale * (0.8 if len(lab) <= 2 else 0.6))

    # start arrow
    sx, sy = pos[start]
    poly([(sx - R - 70, sy), (sx - R - 2, sy)])
    arrowhead((sx - R - 1, sy), (sx - R - 40, sy))

    pairs = {(t["from"], t["to"]) for t in dfa["transitions"]}
    pending = []
    placed = np.zeros(img.shape[:2], bool)
    for t in dfa["transitions"]:
        a, b = t["from"], t["to"]
        lab = ",".join(t["symbols"])
        if a == b:
            x, y = pos[a]
            # draw the loop on the side with the most room (away from this state's other arrows)
            nbr = [math.atan2(pos[o][1] - y, pos[o][0] - x) for (f, g) in pairs for o in (f, g)
                   if a in (f, g) and f != g and o != a]
            if a == start:
                nbr.append(math.pi)
            def room(th):
                return min((abs((th - n + math.pi) % (2 * math.pi) - math.pi) for n in nbr), default=math.pi)
            th = max([-math.pi / 2, math.pi / 2, 0.0, math.pi], key=lambda d: (room(d), d == -math.pi / 2))
            ux, uy = math.cos(th), math.sin(th)      # outward direction
            vx, vy = -uy, ux                         # sideways
            def P(along, side):
                return (x + ux * along + vx * side, y + uy * along + vy * side)
            p0, p1 = P(R - 3, -16), P(R - 3, 16)
            c1, c2 = P(R + 75, -55), P(R + 75, 55)
            pts = [((1 - u) ** 3 * p0[0] + 3 * (1 - u) ** 2 * u * c1[0] + 3 * (1 - u) * u * u * c2[0] + u ** 3 * p1[0],
                    (1 - u) ** 3 * p0[1] + 3 * (1 - u) ** 2 * u * c1[1] + 3 * (1 - u) * u * u * c2[1] + u ** 3 * p1[1])
                   for u in np.linspace(0, 1, 50)]
            poly(pts[:-2])
            arrowhead(pts[-1], pts[-5])
            lx, ly = P(R + 78, 0)
            text(lab, lx + ux * 8, ly + uy * 8, font_scale * 0.75)
            continue
        (x1, y1), (x2, y2) = pos[a], pos[b]
        dx, dy = x2 - x1, y2 - y1
        L = math.hypot(dx, dy)
        nx, ny = -dy / L, dx / L
        others = [pos[o] for o in pos if o not in (a, b)]
        blocked = any(_dist_seg(o, pos[a], pos[b]) < R + 24 for o in others)
        bend = 0.0
        if (b, a) in pairs:
            bend = 34.0
        if blocked:
            # like a careful student: curve around, keeping clear of the other circles
            def clearance(bd):
                c = ((x1 + x2) / 2 + nx * bd * 2, (y1 + y2) / 2 + ny * bd * 2)
                pts = _qbez((x1, y1), c, (x2, y2), 60)
                return min(math.hypot(px - ox, py - oy) for px, py in pts for ox, oy in others)
            cands = [bd for bd in (50, 70, 90, 110, 130, 150, 175, 200) if (b, a) not in pairs or bd > 40]
            bend = max(cands, key=lambda bd: (min(clearance(bd), R + 30), -bd))
        if bend == 0:
            s = (x1 + dx / L * (R + 2), y1 + dy / L * (R + 2))
            e = (x2 - dx / L * (R + 2), y2 - dy / L * (R + 2))
            poly([s, (e[0] - dx / L * 6, e[1] - dy / L * 6)])
            arrowhead(e, s)
            path = [(s[0] + (e[0] - s[0]) * u, s[1] + (e[1] - s[1]) * u) for u in np.linspace(0, 1, 41)]
        else:
            c = ((x1 + x2) / 2 + nx * bend * 2, (y1 + y2) / 2 + ny * bend * 2)
            curve = _qbez((x1, y1), c, (x2, y2), 80)
            curve = [p for p in curve if math.hypot(p[0] - x1, p[1] - y1) > R + 2 and math.hypot(p[0] - x2, p[1] - y2) > R + 2]
            poly(curve[:-2])
            arrowhead(curve[-1], curve[-6])
            path = curve
        pending.append((lab, path))

    # labels last, like a student: beside the middle of the arrow, on the side with room
    all_paths = [np.array(pth) for _, pth in pending]
    for li, (lab, path) in enumerate(pending):
        n = len(path)
        best = None
        for k in range(int(n * 0.3), int(n * 0.7) + 1, max(1, n // 20)):
            p0, p1 = path[max(0, k - 2)], path[min(n - 1, k + 2)]
            tx, ty = p1[0] - p0[0], p1[1] - p0[1]
            tl = math.hypot(tx, ty) or 1
            for side in (1, -1):
                for off in (20, 27, 34):
                    cx = path[k][0] - ty / tl * off * side
                    cy = path[k][1] + tx / tl * off * side
                    x0, y0, x1_, y1_ = int(cx - 14), int(cy - 13), int(cx + 14), int(cy + 13)
                    if x0 < 0 or y0 < 0 or x1_ >= img.shape[1] or y1_ >= img.shape[0]:
                        continue
                    clash = int((img[y0:y1_, x0:x1_, 0] < 128).sum()) + 400 * int(placed[y0:y1_, x0:x1_].any())
                    own = float(np.min(np.hypot(all_paths[li][:, 0] - cx, all_paths[li][:, 1] - cy)))
                    other = min((float(np.min(np.hypot(q[:, 0] - cx, q[:, 1] - cy)))
                                 for qi, q in enumerate(all_paths) if qi != li), default=1e9)
                    if other < own + 10:          # would look like it belongs to another arrow
                        clash += 300
                    score = clash * 10 + abs(k - n / 2) + off * 0.5
                    if best is None or score < best[0]:
                        best = (score, cx, cy, (x0, y0, x1_, y1_))
        if best:
            _, cx, cy, (x0, y0, x1_, y1_) = best
            placed[y0:y1_, x0:x1_] = True
            text(lab, cx, cy, font_scale * 0.75)

    _draw_texts(img, texts, ink)

    if noisy:
        h, w = img.shape[:2]
        ang = rng.uniform(-4, 4)
        M = cv2.getRotationMatrix2D((w / 2, h / 2), ang, 1.0)
        img = cv2.warpAffine(img, M, (w, h), borderValue=(255, 255, 255))
        shade = np.linspace(1.0, 0.82, w)[None, :, None] * np.linspace(1.0, 0.9, h)[:, None, None]
        img = (img.astype(np.float32) * shade).astype(np.uint8)
        img = cv2.add(img, (rng.normal(0, 6, img.shape)).astype(np.int8), dtype=cv2.CV_8U)
        img = cv2.GaussianBlur(img, (3, 3), 0.9)
        # paper-ish tint
        img = cv2.addWeighted(img, 0.95, np.full_like(img, (225, 240, 245)), 0.05, 0)
    return img, pos


if __name__ == "__main__":     # python tests/render_dfa.py samples/x.json out.png [--noisy]
    import json
    import sys
    d = json.load(open(sys.argv[1]))
    im, _ = render(d, noisy="--noisy" in sys.argv)
    cv2.imwrite(sys.argv[2], im)