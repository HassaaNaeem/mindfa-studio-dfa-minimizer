"""Image -> draft DFA, with classical computer vision (OpenCV) and OCR.

Pipeline
  1. normalize   grayscale, even out lighting, black/white ink mask, stroke width
  2. states      closed round regions (the inside of each drawn circle); two nested
                 circles = final state
  3. names       OCR of the text inside each circle
  4. strokes     erase the circles; what is left is arrows (long) and labels (small)
  5. arrows      each arrow touches states at its ends; the end with the arrowhead
                 (more ink) is the target; one state touched twice = self-loop; an
                 arrow touching one state with a loose end = start arrow; arrows that
                 cross merge into one blob and are split by keeping straight lines straight
  6. labels      small text blobs are grouped into words, read, and given to the nearest arrow
Anything unclear is reported in `uncertain` instead of being guessed silently.
"""
from __future__ import annotations

import math
import re
from dataclasses import dataclass, field

import cv2
import numpy as np

from . import ocr

MAX_SIDE = 1600
MIN_SIDE = 700
MAX_STATES = 20


class RecognitionError(Exception):
    """The picture can't be turned into a draft (with a user-facing message)."""


@dataclass
class StateBlob:
    x: float
    y: float
    r_in: float          # radius of the empty inside
    r_out: float         # radius to the outside of the (outer) circle line
    final: bool = False
    label: str = ""
    conf: float = 0.0
    id: str = ""


@dataclass
class End:
    state: int
    angle: float
    mass: int
    point: tuple[float, float]


@dataclass
class Edge:
    a: int
    b: int
    pts: np.ndarray                      # (n, 2) points used to place labels
    sure_dir: bool = True
    symbols: list[str] = field(default_factory=list)
    label_conf: float = 1.0
    notes: list[str] = field(default_factory=list)
    alts: list[list[str]] = field(default_factory=list)   # second readings of its label


# ---------------------------------------------------------------- 1. normalize
def load(data: bytes) -> np.ndarray:
    arr = np.frombuffer(data, np.uint8)
    img = cv2.imdecode(arr, cv2.IMREAD_COLOR)
    if img is None:
        raise RecognitionError("That file couldn't be opened as an image. Please use PNG, JPG or WebP.")
    return img


def normalize(img: np.ndarray):
    h, w = img.shape[:2]
    scale = 1.0
    if max(h, w) > MAX_SIDE:
        scale = MAX_SIDE / max(h, w)
    elif max(h, w) < MIN_SIDE:
        scale = MIN_SIDE / max(h, w)
    if scale != 1.0:
        img = cv2.resize(img, None, fx=scale, fy=scale, interpolation=cv2.INTER_AREA if scale < 1 else cv2.INTER_CUBIC)
    gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
    # even out lighting: divide by a blurred "paper" estimate
    k = max(31, (min(gray.shape) // 12) | 1)
    paper = cv2.morphologyEx(gray, cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (15, 15)))
    paper = cv2.medianBlur(paper, k if k < 255 else 255)
    flat = cv2.divide(gray, np.maximum(paper, 1), scale=255)
    _, ink = cv2.threshold(flat, 0, 255, cv2.THRESH_BINARY_INV + cv2.THRESH_OTSU)
    # very light pencil marks / paper grain: Otsu can pick a threshold that is too low
    if (ink > 0).mean() > 0.25:
        _, ink = cv2.threshold(flat, 150, 255, cv2.THRESH_BINARY_INV)
    # drop specks
    n, lab, stats, _ = cv2.connectedComponentsWithStats(ink, 8)
    keep = np.zeros(n, bool)
    keep[1:] = stats[1:, cv2.CC_STAT_AREA] >= 12
    ink = np.where(keep[lab], 255, 0).astype(np.uint8)
    if (ink > 0).sum() < 200:
        raise RecognitionError("The picture looks empty. Use a dark pen on white paper, or a clearer screenshot.")
    dist = cv2.distanceTransform(ink, cv2.DIST_L2, 3)
    t = float(max(2.0, 2 * np.percentile(dist[ink > 0], 85)))
    return flat, ink, t, scale


# ---------------------------------------------------------------- 2. states
def find_states(ink: np.ndarray, t: float) -> list[StateBlob]:
    contours, hier = cv2.findContours(ink, cv2.RETR_CCOMP, cv2.CHAIN_APPROX_NONE)
    if hier is None:
        return []
    cands = []
    for c, h in zip(contours, hier[0]):
        if h[3] == -1:                    # outer boundary of a blob: not a hole
            continue
        area = cv2.contourArea(c)
        if area < 150:
            continue
        per = cv2.arcLength(c, True)
        circ = 4 * math.pi * area / (per * per) if per else 0
        (cx, cy), rc = cv2.minEnclosingCircle(c)
        req = math.sqrt(area / math.pi)
        hull = cv2.convexHull(c)
        solidity = area / max(cv2.contourArea(hull), 1)
        if len(c) >= 5:
            (_, _), (ma, mi), _ = cv2.fitEllipse(c)
            aspect = max(ma, mi) / max(min(ma, mi), 1)
        else:
            aspect = 9
        if circ >= 0.72 and solidity >= 0.93 and aspect <= 1.7 and rc / req <= 1.35:
            m = cv2.moments(c)
            cands.append((m["m10"] / m["m00"], m["m01"] / m["m00"], req, circ))
    if not cands:
        return []
    # size filter: letter holes (o, 0, a, q...) are far smaller than state circles
    big = max(r for _, _, r, _ in cands)
    typical = float(np.median([r for _, _, r, _ in cands if r >= 0.5 * big]))
    cands = [c for c in cands if 0.45 * typical <= c[2] <= 2.2 * typical]
    # nested circles (centres close, one inside the other) = final state
    cands.sort(key=lambda c: -c[2])
    states: list[StateBlob] = []
    for x, y, r, _ in cands:
        outer = next((s for s in states if math.hypot(s.x - x, s.y - y) < 0.35 * s.r_in and r < s.r_in), None)
        if outer is not None:
            outer.final = True
            continue
        inside = next((s for s in states if math.hypot(s.x - x, s.y - y) < s.r_in), None)
        if inside is not None:          # some other round thing inside a state (e.g. a big 'O')
            continue
        # a smaller round region pressed against a state is the space inside a self-loop
        if any(math.hypot(o.x - x, o.y - y) < o.r_in + r + 4 * t for o in states):
            continue
        states.append(StateBlob(x, y, r, r + t))
    # look outward from the empty inside of each circle: one ring of ink = normal state,
    # two rings (even if blur or a shaky hand made them touch in places) = final state
    for s in states:
        final, r_out = ring_profile(ink, s, t)
        if final and not s.final:
            s.final = True
            s.label_r = s.r_in
        s.r_out = max(s.r_out, r_out)
    # the radius used for "inside" should be the innermost empty area, for label crops
    for s in states:
        if s.final:
            inner = [c for c in cands if math.hypot(c[0] - s.x, c[1] - s.y) < 0.35 * s.r_in and c[2] < s.r_in]
            if inner:
                s.label_r = min(c[2] for c in inner)
    return states


def ring_profile(ink: np.ndarray, s: StateBlob, t: float) -> tuple[bool, float]:
    h, w = ink.shape
    reach = int(s.r_in + 5 * t + 4)
    doubles, outs = 0, []
    rays = 72
    for k in range(rays):
        a = 2 * math.pi * k / rays
        prof = []
        for r in range(int(s.r_in) - 1, reach):
            x, y = int(round(s.x + r * math.cos(a))), int(round(s.y + r * math.sin(a)))
            prof.append(0 <= x < w and 0 <= y < h and ink[y, x] > 0)
        runs, cur = [], None
        for i, on in enumerate(prof):
            if on and cur is None:
                cur = i
            elif not on and cur is not None:
                runs.append((cur, i))
                cur = None
        if cur is not None:
            runs.append((cur, len(prof)))
        if not runs or runs[0][0] > 1.5 * t:
            continue
        first = runs[0]
        thick = first[1] - first[0]
        second = next((r for r in runs[1:] if r[0] - first[1] <= 2.2 * t), None)
        if second is not None and second[1] - second[0] <= 2 * t:
            doubles += 1
            outs.append(s.r_in - 1 + second[1])
        elif 2.1 * t <= thick <= 4.5 * t:
            doubles += 1
            outs.append(s.r_in - 1 + first[1])
        else:
            outs.append(s.r_in - 1 + first[1])
    if not outs:
        return False, s.r_out
    final = doubles >= 0.55 * rays
    return final, float(np.median(outs))


# ---------------------------------------------------------------- 3. names
STATE_NAME = re.compile(r"^[A-Za-z_]*\d*'*$")


AMBIG_DIGIT = str.maketrans({"o": "0", "O": "0", "D": "0", "l": "1", "I": "1", "|": "1", "i": "1",
                             "z": "2", "Z": "2", "S": "5", "s": "5", "B": "8", "g": "9"})


def clean_state_label(text: str) -> str:
    """Fix the usual OCR slips in names like q0, q1, r2: 'qo' -> q0, 'ql' -> q1, 'g0' -> q0."""
    s = re.sub(r"\s+", "", text)
    m = re.match(r"^([A-Za-z])([0-9oODlI|iSsZzBg]+)$", s)
    if m and (any(ch.isdigit() for ch in m.group(2)) or all(ch in "oOlI|i" for ch in m.group(2))):
        s = m.group(1) + m.group(2).translate(AMBIG_DIGIT)
        if s[0] in "gG9" and len(s) > 1:
            s = "q" + s[1:]
    return s


NUMBERED = re.compile(r"^([A-Za-z])(\d+)$")
# characters OCR commonly returns for digits in a short name
DIGITISH = str.maketrans({"o": "0", "O": "0", "D": "0", "Q": "0", "l": "1", "I": "1", "i": "1", "|": "1",
                          "!": "1", "j": "1", "J": "1", "t": "1", "Z": "2", "z": "2", "S": "5", "s": "5",
                          "G": "6", "b": "6", "T": "7", "B": "8", "g": "9"})
SAFE_SLIPS = set("0123456789oOlI|i")      # slips so common they need no review


def harmonize_numbered(labels: list[str]) -> list[tuple[str, bool]]:
    """When most names are a letter plus a number (q0, q1, d1, d2), read the near-misses the
    same way. Returns (label, unsure) for every input label, in order."""
    out = [(lab, False) for lab in labels]
    matched = [NUMBERED.match(x) for x in labels if x]
    prefixes = [m.group(1) for m in matched if m]
    if len(prefixes) < max(2, 0.5 * len(labels)):
        return out
    main = max(set(prefixes), key=prefixes.count)
    known = set(prefixes)
    taken = {x for x in labels if x and NUMBERED.match(x)}
    for k, lab in enumerate(labels):
        if not lab or NUMBERED.match(lab) or len(lab) < 2:
            continue
        guessed_prefix = False
        if lab[0] in known:
            pre, body = lab[0], lab[1:]
        elif lab[0].swapcase() in known:
            pre, body = lab[0].swapcase(), lab[1:]
        elif lab[0] in "gG9" and "q" in known:
            pre, body = "q", lab[1:]
        elif lab[0] in "1ilI|7tf":                       # the letter itself misread: 10 -> r0
            pre, body, guessed_prefix = main, lab[1:], True
        else:
            continue
        fixed = body.translate(DIGITISH)
        cand = pre + fixed
        if fixed.isdigit() and cand not in taken:
            unsure = guessed_prefix or pre != lab[0] or any(c not in SAFE_SLIPS for c in body)
            out[k] = (cand, unsure)
            taken.add(cand)
    return out



def read_state_names(flat: np.ndarray, states: list[StateBlob]) -> None:
    for s in states:
        r = getattr(s, "label_r", s.r_in) * 0.92
        x0, y0 = int(max(0, s.x - r)), int(max(0, s.y - r))
        x1, y1 = int(min(flat.shape[1], s.x + r)), int(min(flat.shape[0], s.y + r))
        crop = flat[y0:y1, x0:x1].copy()
        if crop.size == 0:
            continue
        yy, xx = np.ogrid[y0:y1, x0:x1]
        outside = (xx - s.x) ** 2 + (yy - s.y) ** 2 > r * r
        crop[outside] = 255
        # tight box around the ink so OCR sees just the word
        dark = crop < 128
        if dark.sum() < 6:
            continue
        ys, xs = np.where(dark)
        crop = crop[max(0, ys.min() - 3): ys.max() + 4, max(0, xs.min() - 3): xs.max() + 4]
        text, conf = ocr.read(crop, ocr.STATE_CHARS)
        text = clean_state_label(text)
        if text and STATE_NAME.match(text) and len(text) <= 6:
            s.label, s.conf = text, conf


# ---------------------------------------------------------------- 4/5. strokes & arrows
def _angle_clusters(angles: np.ndarray, gap: float = math.radians(28)) -> list[np.ndarray]:
    """Group angles (radians) that are close together on the circle; returns index arrays."""
    if len(angles) == 0:
        return []
    order = np.argsort(angles)
    a = angles[order]
    diffs = np.diff(np.concatenate([a, [a[0] + 2 * math.pi]]))
    cuts = np.where(diffs > gap)[0]
    if len(cuts) == 0:
        return [order]
    groups = []
    start = (cuts[-1] + 1) % len(a)
    idx = list(range(start, len(a))) + list(range(0, start)) if start else list(range(len(a)))
    cur = [idx[0]]
    for k in idx[1:]:
        prev = cur[-1]
        d = (a[k] - a[prev]) % (2 * math.pi)
        if d > gap:
            groups.append(order[cur])
            cur = [k]
        else:
            cur.append(k)
    groups.append(order[cur])
    return groups


ERASE = 0.6       # circles are erased out to r_out + ERASE * t


def split_strokes(ink: np.ndarray, states: list[StateBlob], t: float):
    """Erase the circles; return (stroke components, text components, typical state radius).

    A blob that touches an erased circle was attached to it, so it is (part of) an arrow.
    A small blob that touches nothing is text. A big free blob is a stroke too.
    """
    rest = ink.copy()
    for s in states:
        cv2.circle(rest, (int(round(s.x)), int(round(s.y))), int(round(s.r_out + ERASE * t)), 0, -1)
    n, lab, stats, _ = cv2.connectedComponentsWithStats(rest, 8)
    R = float(np.median([s.r_out for s in states]))
    strokes, texts = [], []
    for i in range(1, n):
        x, y, w, h, area = stats[i]
        if area < max(8, t * t * 0.8):
            continue
        ys, xs = np.where(lab[y:y + h, x:x + w] == i)
        ys, xs = ys + y, xs + x
        touches = any(np.min(np.hypot(xs - st.x, ys - st.y)) <= st.r_out + ERASE * t + 2.5 for st in states)
        if not touches and max(w, h) < 1.1 * R:
            texts.append((ys, xs))
        elif touches and max(w, h) < 0.45 * R and area < 2.5 * R * t:
            continue                       # a crumb of circle line left after erasing
        else:
            strokes.append((ys, xs))
    return strokes, texts, R


def _box_dist(s: StateBlob, x, y, w, h) -> float:
    dx = max(x - s.x, 0, s.x - (x + w))
    dy = max(y - s.y, 0, s.y - (y + h))
    return math.hypot(dx, dy) - s.r_out


def stroke_ends(ys, xs, states: list[StateBlob], t: float) -> list[End]:
    """Where a stroke meets a circle. The `mass` is the ink just outside the circle at that
    end: an arrowhead (a filled or open triangle) has much more ink there than a bare line."""
    ends = []
    for si, s in enumerate(states):
        d = np.hypot(xs - s.x, ys - s.y)
        r0 = s.r_out + ERASE * t
        touch = d <= r0 + 2.5
        if touch.sum() < 2:
            continue
        ang_all = np.arctan2(ys - s.y, xs - s.x)
        tang = ang_all[touch]
        for grp in _angle_clusters(tang, gap=math.radians(14)):
            a = math.atan2(np.sin(tang[grp]).mean(), np.cos(tang[grp]).mean())
            # ink in a short band outside the circle, near this angle
            band = (d > r0) & (d <= r0 + 4.5 * t)
            win = np.abs((ang_all - a + math.pi) % (2 * math.pi) - math.pi) <= math.radians(30)
            sel = band & win
            mass = int(sel.sum())
            px = float(s.x + (r0 + 1.5 * t) * math.cos(a))
            py = float(s.y + (r0 + 1.5 * t) * math.sin(a))
            ends.append(End(si, a, mass, (px, py)))
    return ends


def is_tangential(ys, xs, s: StateBlob, end: End, t: float) -> bool:
    """True when the ink at this 'end' runs along the circle instead of away from it:
    a line that only brushes past the state, not an arrow that starts or ends there."""
    d = np.hypot(xs - s.x, ys - s.y)
    r0 = s.r_out + ERASE * t
    ang = np.arctan2(ys - s.y, xs - s.x)
    win = (np.abs((ang - end.angle + math.pi) % (2 * math.pi) - math.pi) <= math.radians(22)) & (d > r0) & (d <= r0 + 4 * t)
    if win.sum() < 6:
        return False
    ex = s.x + r0 * math.cos(end.angle)
    ey = s.y + r0 * math.sin(end.angle)
    vx, vy = float(xs[win].mean() - ex), float(ys[win].mean() - ey)
    n = math.hypot(vx, vy)
    if n < 1e-6:
        return False
    radial = (vx * math.cos(end.angle) + vy * math.sin(end.angle)) / n
    return radial < 0.35


class Tracer:
    """Follows a pen line from one end, the way your eye does: keep going in roughly the
    same direction, go straight through crossings, bridge small gaps, and stop when the
    line runs INTO a state (not when it just passes near one)."""

    def __init__(self, mask: np.ndarray, states: list[StateBlob], t: float, ends: list | None = None):
        self.ends = ends or []
        self.m = mask > 0
        self.h, self.w = mask.shape
        self.states = states
        self.t = t
        self.step = max(3.0, 1.4 * t)
        self.zone = np.full(mask.shape, -1, np.int16)
        for i, st in enumerate(states):
            cv2.circle(self.zone, (int(round(st.x)), int(round(st.y))), int(round(st.r_out + ERASE * t + 3)), i, -1)
        self.R = float(np.median([st.r_out for st in states]))

    def ink(self, x, y) -> bool:
        xi, yi = int(round(x)), int(round(y))
        r = 1
        if xi < r or yi < r or xi >= self.w - r or yi >= self.h - r:
            return False
        return bool(self.m[yi - r: yi + r + 1, xi - r: xi + r + 1].any())

    def _ahead(self, x, y, h, cone=40):
        """Direction of ink one step ahead (the run of ink nearest straight on), or None."""
        angs = np.radians(np.arange(-cone, cone + 1, 5)) + h
        hits = [self.ink(x + self.step * math.cos(a), y + self.step * math.sin(a)) for a in angs]
        if not any(hits):
            return None
        runs, cur = [], []
        for k, hit in enumerate(hits):
            if hit:
                cur.append(k)
            elif cur:
                runs.append(cur)
                cur = []
        if cur:
            runs.append(cur)
        mid = len(angs) // 2
        best = min(runs, key=lambda r: min(abs(k - mid) for k in r))
        return float(angs[int(round(np.mean(best)))])

    def _bridge(self, x, y, h, steps):
        """Look up to `steps` steps ahead (gently curving cone) for the line to continue."""
        for k in range(1, steps + 1):
            for da in (0, -10, 10, -20, 20, -30, 30):
                a = h + math.radians(da)
                qx, qy = x + k * self.step * math.cos(a), y + k * self.step * math.sin(a)
                if self.ink(qx, qy):
                    return qx, qy, a
        return None

    def _near_state(self, x, y, start_state, travelled):
        """(state, angle) when the line stopped within a few pen widths of a circle."""
        for i, sz in enumerate(self.states):
            if i == start_state and travelled < 1.5 * sz.r_out:
                continue
            d = math.hypot(x - sz.x, y - sz.y)
            if d - sz.r_out <= ERASE * self.t + 3 + 2.0 * self.t:
                return i, math.atan2(y - sz.y, x - sz.x)
        return None

    def walk(self, start: End):
        st0 = self.states[start.state]
        x, y = start.point
        h = start.angle
        pts = [(x, y)]
        travelled = 0.0
        max_gap = int(math.ceil(0.9 * self.R / self.step))
        for _ in range(int(4 * (self.w + self.h) / self.step)):
            if not (0 <= x < self.w and 0 <= y < self.h):
                return None, pts, travelled
            z = int(self.zone[int(y), int(x)])
            if z == start.state and travelled < 1.5 * st0.r_out:
                z = -1                                   # still leaving the start state
            a = self._ahead(x, y, h)
            if a is None:
                if z >= 0:
                    sz = self.states[z]
                    pos_ang = math.atan2(y - sz.y, x - sz.x)
                    # an arrow really ends here only if a line end was detected at this spot;
                    # otherwise the line just brushed past the circle: jump the gap and go on
                    has_end = any(e.state == z and abs((e.angle - pos_ang + math.pi) % (2 * math.pi) - math.pi)
                                  < math.radians(40) for e in self.ends)
                    br = None if has_end else self._bridge(x, y, h, 5)
                    if br is None:
                        return (z, pos_ang), pts, travelled
                    x, y, a = br
                else:
                    br = self._bridge(x, y, h, max_gap)
                    if br is None:
                        # thick or blurred ink can stop just short of the circle's zone
                        near = self._near_state(x, y, start.state, travelled)
                        if near is not None:
                            return near, pts, travelled
                        return None, pts, travelled     # the line just ends
                    x, y, a = br
            else:
                x += self.step * math.cos(a)
                y += self.step * math.sin(a)
            travelled += self.step
            dh = (a - h + math.pi) % (2 * math.pi) - math.pi
            h = h + 0.7 * dh
            pts.append((x, y))
        return None, pts, travelled


def trace_mask(ink, states, texts):
    """Ink for following lines: everything except the circles themselves and the text."""
    m = ink.copy()
    for st in states:
        cv2.circle(m, (int(round(st.x)), int(round(st.y))), int(round(st.r_out + 1)), 0, -1)
    for ys, xs in texts:
        m[ys, xs] = 0
    return m


def find_arrows(trace_mask: np.ndarray, strokes, states, t, notes):
    """All arrows (and start arrows) from the stroke ink."""
    raw: list[tuple[End, np.ndarray, np.ndarray]] = []
    for ys, xs in strokes:
        for e in stroke_ends(ys, xs, states, t):
            raw.append((e, ys, xs))
    if not raw:
        return [], []
    line_mass = float(np.percentile([e.mass for e, _, _ in raw], 25))
    ends: list[End] = []
    for e, ys, xs in raw:
        # a line that only brushes a circle leaves a sideways "end" with no arrowhead: skip it
        if e.mass < 1.4 * line_mass and is_tangential(ys, xs, states[e.state], e, t):
            continue
        ends.append(e)
    tracer = Tracer(trace_mask, states, t, ends)

    def match_end(state, angle, exclude):
        best, bd = None, math.radians(40)
        for k, e in enumerate(ends):
            if e.state != state or k == exclude:
                continue
            d = abs((e.angle - angle + math.pi) % (2 * math.pi) - math.pi)
            if d < bd:
                best, bd = k, d
        return best

    walks: dict[int, int | None] = {}
    paths: dict[int, np.ndarray] = {}
    starts: list[int] = []
    for k, e in enumerate(ends):
        hit, pts, travelled = tracer.walk(e)
        paths[k] = np.array(pts, np.float32)
        if hit is None:
            walks[k] = None
            # a start arrow: a fairly straight line from empty paper into the state
            p0, p1 = paths[k][0], paths[k][-1]
            straight = math.hypot(*(p1 - p0)) / max(travelled, 1)
            clear = min(math.hypot(p1[0] - st.x, p1[1] - st.y) - st.r_out for st in states)
            if travelled > 0.8 * states[e.state].r_in and straight > 0.85 and clear > 0.6 * states[e.state].r_in:
                starts.append(k)
            continue
        j = match_end(hit[0], hit[1], k)
        walks[k] = j
        if j is None:                     # reached a state where no end was detected: make one
            ends.append(End(hit[0], hit[1], 0, (0.0, 0.0)))
            walks[k] = len(ends) - 1

    edges: list[Edge] = []
    seen: dict[frozenset, Edge] = {}
    used = set()
    for k, j in walks.items():
        if j is None:
            continue
        key = frozenset((k, j))
        if key in seen:
            continue
        used |= {k, j}
        e1, e2 = ends[k], ends[j]
        back = walks.get(j)
        agree = back == k or (back is not None and ends[back].state == e1.state)
        if e1.mass == e2.mass:
            a, b, sure = e1, e2, False
        else:
            big, small = (e1, e2) if e1.mass > e2.mass else (e2, e1)
            a, b, sure = small, big, big.mass >= 1.3 * small.mass
        ed = Edge(a.state, b.state, paths[k], sure_dir=sure)
        if not sure:
            ed.notes.append("arrow direction unclear")
        if not agree:
            ed.notes.append("lines cross or meet here: check which states this arrow joins")
        seen[key] = ed
        edges.append(ed)

    start_states = [ends[k].state for k in starts if k not in used]
    loose = [k for k in range(len(ends)) if k not in used and k not in starts]
    if loose:
        names = sorted({states[ends[k].state].label or "?" for k in loose})
        notes.append(f"{len(loose)} line end(s) near {', '.join(names)} couldn't be followed to another state; "
                     "check for a missing arrow there.")
    return edges, start_states, list(paths.values())


# ---------------------------------------------------------------- 6. labels
def group_text(texts, shape, R, t):
    if not texts:
        return []
    m = np.zeros(shape, np.uint8)
    for ys, xs in texts:
        m[ys, xs] = 255
    kx = max(3, int(0.42 * R)) | 1
    ky = max(3, int(0.12 * R)) | 1
    grp = cv2.dilate(m, cv2.getStructuringElement(cv2.MORPH_RECT, (kx, ky)))
    n, lab, stats, cents = cv2.connectedComponentsWithStats(grp, 8)
    out = []
    for i in range(1, n):
        x, y, w, h, _ = stats[i]
        inside = m[y:y + h, x:x + w] & np.where(lab[y:y + h, x:x + w] == i, 255, 0).astype(np.uint8)
        if inside.sum() == 0:
            continue
        ys, xs = np.where(inside > 0)
        out.append((x + xs.min(), y + ys.min(), x + xs.max(), y + ys.max()))
    return out


def parse_symbols(text: str) -> list[str]:
    parts = [p for p in re.split(r"[,;.\s]+", text) if p]
    return parts


def touching_text(ink, states, paths, t, R):
    rest = ink.copy()
    for st in states:
        cv2.circle(rest, (int(round(st.x)), int(round(st.y))), int(round(st.r_out + 0.55 * R)), 0, -1)
    for p in paths:
        if len(p) > 1:
            cv2.polylines(rest, [np.round(p).astype(np.int32).reshape(-1, 1, 2)], False, 0, int(round(2.6 * t + 2)))
    n, lab, stats, _ = cv2.connectedComponentsWithStats(rest, 8)
    out = []
    for i in range(1, n):
        x, y, w, h, area = stats[i]
        if area < max(10, 1.2 * t * t) or max(w, h) > 1.1 * R:
            continue
        ys, xs = np.where(lab[y:y + h, x:x + w] == i)
        out.append((ys + y, xs + x))
    return out


def _midpoint(pts: np.ndarray):
    if len(pts) < 2:
        return pts[0]
    seg = np.hypot(*np.diff(pts, axis=0).T)
    c = np.concatenate([[0], np.cumsum(seg)])
    k = int(np.searchsorted(c, c[-1] / 2))
    return pts[min(k, len(pts) - 1)]


def assign_labels(flat, boxes, edges: list[Edge], states, R, notes, t):
    reads = []
    for (x0, y0, x1, y1) in boxes:
        crop = flat[max(0, y0 - 3): y1 + 4, max(0, x0 - 3): x1 + 4]
        text, conf = ocr.read(crop, ocr.EDGE_CHARS)
        if text.lower() in ("start", "begin", "st"):
            continue
        # a second, wider reading: helps when part of a letter touched a line and was cut off
        p = max(4, int(round(1.1 * t)))
        alt, _ = ocr.read(flat[max(0, y0 - p): y1 + p + 1, max(0, x0 - p): x1 + p + 1], ocr.EDGE_CHARS)
        reads.append(((x0 + x1) / 2, (y0 + y1) / 2, text, conf, alt))
    mids = [_midpoint(e.pts) for e in edges]
    # every label goes to one arrow; prefer arrows with no label yet, then the nearest,
    # measured to the line and (more loosely) to the middle of the line where labels usually sit
    cand = []
    for bi, (cx, cy, text, conf, _alt) in enumerate(reads):
        for k, e in enumerate(edges):
            d_line = float(np.min(np.hypot(e.pts[:, 0] - cx, e.pts[:, 1] - cy)))
            if d_line > 1.8 * R:
                continue
            d_mid = math.hypot(mids[k][0] - cx, mids[k][1] - cy)
            cand.append((d_line + 0.25 * d_mid, d_line, bi, k))
    cand.sort()
    best_of = {}
    for score, d_line, bi, k in cand:
        best_of.setdefault(bi, []).append((score, k))
    taken_box, labelled = set(), set()
    for rnd in (0, 1):                 # round 0: one label per arrow; round 1: leftovers
        for score, d_line, bi, k in cand:
            if bi in taken_box or (rnd == 0 and k in labelled):
                continue
            taken_box.add(bi)
            labelled.add(k)
            cx, cy, text, conf, alt = reads[bi]
            e = edges[k]
            syms = parse_symbols(text)
            if parse_symbols(alt) and parse_symbols(alt) != syms:
                e.alts.append(parse_symbols(alt))
            if not syms:
                e.label_conf = 0.0
                e.notes.append("label couldn't be read")
                continue
            e.symbols += [x for x in syms if x not in e.symbols]
            e.label_conf = min(e.label_conf, conf)
            if conf < 0.55:
                e.notes.append(f"label '{text}' read with low confidence")
            alts = best_of[bi]
            if len(alts) > 1 and alts[1][0] < 1.15 * alts[0][0] + 3:
                e.notes.append("label is close to another arrow: check it belongs here")


# ---------------------------------------------------------------- assemble
def recognize(data: bytes) -> dict:
    img = load(data)
    oh, ow = img.shape[:2]
    flat, ink, t, scale = normalize(img)
    states = find_states(ink, t)
    if not states:
        raise RecognitionError("No states (circles) were found. Draw each state as a closed circle, "
                               "use a dark pen on white paper, and crop the photo to the diagram.")
    if len(states) > MAX_STATES:
        raise RecognitionError(f"{len(states)} round shapes were found; the limit is {MAX_STATES}. "
                               "Crop to just the diagram, or draw a DFA this big in the editor.")
    eng = ocr.engine()
    notes: list[str] = []
    if eng is None:
        notes.append("Text reading is unavailable (Tesseract isn't installed), so all names and symbols are placeholders.")
    read_state_names(flat, states)

    # order states left-to-right, top-to-bottom for stable ids/placeholder names
    order = sorted(range(len(states)), key=lambda i: (round(states[i].x / max(1, 2 * states[i].r_out)), states[i].y))
    states = [states[i] for i in order]

    strokes, texts, R = split_strokes(ink, states, t)
    edges, start_hits, walk_paths = find_arrows(trace_mask(ink, states, texts), strokes, states, t, notes)
    # labels written so close that they touch a line: remove the traced lines and the
    # circles (with room for arrowheads); what is left near the lines is text
    texts = texts + touching_text(ink, states, walk_paths, t, R)
    boxes = group_text(texts, ink.shape, R, t)
    assign_labels(flat, boxes, edges, states, R, notes, t)

    # ---- names: most diagrams number their states (q0, q1, d1 ...); near-misses such as
    # qi, qt, 10 are read the same way. A guess that isn't a usual OCR slip is flagged.
    for st_, (lab, unsure) in zip(states, harmonize_numbered([s.label for s in states])):
        if lab != st_.label:
            st_.label = lab
            if unsure:
                st_.conf = min(st_.conf, 0.4)

    # single-letter names (A, B, C, ...): a ring edge read as an extra letter ('Cc') -> 'C'
    singles = [s.label for s in states if s.label and len(s.label) == 1 and s.label.isalpha()]
    if len(singles) >= max(2, 0.5 * len(states)):
        letters = {x for x in singles}
        for st_ in states:
            lab = st_.label
            if lab and len(lab) > 1 and lab.isalpha() and len(set(lab.lower())) == 1:
                one = lab[0].upper() if sum(x.isupper() for x in singles) >= len(singles) / 2 else lab[0].lower()
                if one not in letters:
                    st_.label = one
                    letters.add(one)
                    st_.conf = min(st_.conf, 0.4)

    # ---- names: letters like c/C, o/O, s/S look the same in both cases; follow the others
    same_shape = set("cosuvwxzkp")
    named = [s.label for s in states if s.label]
    if named:
        ups = sum(1 for x in named if x[:1].isupper())
        lows = sum(1 for x in named if x[:1].islower())
        for st_ in states:
            lab = st_.label
            if lab and lab[0].lower() in same_shape:
                if lab[0].islower() and ups > lows:
                    st_.label = lab[0].upper() + lab[1:]
                elif lab[0].isupper() and lows > ups:
                    st_.label = lab[0].lower() + lab[1:]

    # ---- names
    uncertain_states = []
    used = set()
    for k, s in enumerate(states):
        s.id = f"s{k}"
        if not s.label or s.label in used or (eng and s.conf < 0.45):
            if s.label and s.label not in used and s.conf >= 0.3:
                pass                                  # readable but not sure: keep, flag
            else:
                s.label = ""
            uncertain_states.append(s.id)
        if s.label:
            used.add(s.label)
    n = 0
    for s in states:
        if not s.label:
            while f"q{n}" in used:
                n += 1
            s.label = f"q{n}"
            used.add(s.label)

    # ---- symbols: digit alphabets (0/1) are often read as O / l
    all_syms = [x for e in edges for x in e.symbols]
    zeroish, oneish = set("oOD0Q"), set("lIi|1")

    def as_digit(x):
        if x and set(x) <= zeroish:
            return "0"
        if x and set(x) <= oneish:
            return "1"
        return x
    digits = sum(x.isdigit() for x in all_syms)
    looks = sum(as_digit(x).isdigit() for x in all_syms)
    if all_syms and digits >= 1 and looks >= 0.75 * len(all_syms):
        for e in edges:
            new = []
            for x in e.symbols:
                d = as_digit(x)
                if d != x and len(x) > 1:
                    e.notes.append(f"read '{x}' as {d}")
                if d not in new:
                    new.append(d)
            e.symbols = new
    # 'ab' written without a comma when every other symbol is one character
    singles = [x for e in edges for x in e.symbols if len(x) == 1]
    if singles and all(len(x) <= 1 for e in edges for x in e.symbols if not x.isalpha() or len(x) == 1):
        for e in edges:
            new = []
            for x in e.symbols:
                if len(x) > 1 and len(singles) >= 2 and all(c in set(singles) for c in x):
                    new += list(x)
                    e.notes.append(f"read '{x}' as separate symbols {', '.join(x)}")
                else:
                    new.append(x)
            e.symbols = new

    # ---- sanity checks on the symbols, so a misread label is never silently accepted
    from collections import Counter
    use = Counter(x for e in edges for x in set(e.symbols))
    common = [x for x, c in use.items() if c >= 2]
    for e in edges:
        odd = [x for x in e.symbols if use[x] == 1 and len(common) >= 2 and x not in common]
        better = [a for a in e.alts if odd and all(y in common for y in a)]
        if better:
            e.symbols = better[0]
            e.notes.append(f"label re-read as '{','.join(better[0])}' (first reading had '{odd[0]}')")
            continue
        for x in e.symbols:
            if use[x] == 1 and len(common) >= 2 and x not in common:
                e.notes.append(f"symbol '{x}' appears on no other arrow: check it was read correctly")
    seen: dict[tuple[int, str], list] = {}
    for e in edges:
        for x in e.symbols:
            seen.setdefault((e.a, x), []).append(e)
    for (a, x), es in seen.items():
        if len({e.b for e in es}) > 1:
            for e in es:
                e.notes.append(f"'{x}' leaves {states[a].label} on more than one arrow: a DFA allows only one")

    # ---- start
    start = None
    if len(set(start_hits)) == 1:
        start = states[start_hits[0]].id
    elif len(set(start_hits)) > 1:
        notes.append("More than one start arrow was found; the first one is used. Please check.")
        start = states[start_hits[0]].id
    else:
        notes.append("No start arrow was found; please set the start state.")

    # ---- transitions (merge arrows between the same pair)
    merged: dict[tuple[str, str], dict] = {}
    uncertain_edges = []
    for e in edges:
        key = (states[e.a].id, states[e.b].id)
        m = merged.setdefault(key, {"from": key[0], "to": key[1], "symbols": []})
        for x in e.symbols:
            if x not in m["symbols"]:
                m["symbols"].append(x)
        if e.notes or not e.symbols or not e.sure_dir:
            if not e.symbols and "label couldn't be read" not in e.notes:
                e.notes.append("no label found")
            uncertain_edges.append({"from": key[0], "to": key[1], "why": "; ".join(dict.fromkeys(e.notes))})
    transitions = list(merged.values())
    alphabet = sorted({x for t_ in transitions for x in t_["symbols"]})

    inv = 1.0 / scale
    dfa = {
        "alphabet": alphabet,
        "states": [{"id": s.id, "label": s.label, "x": round(s.x * inv, 1), "y": round(s.y * inv, 1)} for s in states],
        "start": start,
        "finals": [s.id for s in states if s.final],
        "transitions": transitions,
    }
    return {
        "dfa": dfa,
        "uncertain": {"states": uncertain_states, "edges": uncertain_edges, "notes": notes},
        "image": {"width": ow, "height": oh},
        "ocr": eng,
        "summary": {"states": len(states), "finals": sum(s.final for s in states), "transitions": len(transitions),
                    "radius": round(float(np.median([s.r_out for s in states])) * inv, 1)},
    }