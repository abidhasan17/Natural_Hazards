"""
Tests your model of the wind in a moving tornado. Needs Python with numpy, pandas and pyarrow, and nothing else of this repository.

    python benchmark_score.py                    # scores the models at the end of this file

A model is a function. It gets what is known of a tornado before anybody looks at the test data

    t = {"gust_ms": strongest gust by survey or rating, "width_m": greatest width of the damage path, "forward_ms": forward speed, "rating": 0 to 5}

and returns a function wind(x, y): the 3-second gust over the ground, along the track and to its left, in m/s, at a place x meters ahead
and y meters left of the point of the recorded track where the tornado is. x and y are arrays. As a second value it can return
pressure(x, y), the drop below the surroundings in hPa, or None.

Three tests, from hard evidence to soft. Report all three, for split "test", and never tune on it.

  directions   trees that were uprooted or snapped: the model's wind at its strongest against the way they fell
  stations     instruments at airports, in both halves, because there are so few. Inside the damage path of a surveyed tornado the model is
               compared with the measured gust. Farther away it may only not be stronger: weaker proves nothing, because storms have
               strong wind of their own
  damage       does the strongest gust lie between the lowest and highest wind of the degree of damage? These limits are judgments of
               experts, so a model can be right and fail
"""
from functools import lru_cache
from pathlib import Path

import numpy as np
import pandas as pd

SITE = "https://abidhasan17.github.io/Natural_Hazards/datasets/tornado-wind-benchmark/data/"
MPH, MOVE = 0.44704, 15.6                                             # m/s in a mile per hour; forward speed where none is known, 35 mph


def load(folder=None):
    """All tables of the benchmark, from a folder or from the website."""
    return {n: pd.read_parquet(f"{folder or SITE}/{n}.parquet") for n in ("tornadoes", "stations", "directions", "damage")}


def known(t):
    """What a model may use."""
    return {"gust_ms": float(t.gust_ms), "width_m": float(t.width_m) if t.width_m > 0 else 45.0, "forward_ms": float(t.forward_ms) if t.forward_ms > 0 else MOVE, "rating": int(t.rating) if pd.notna(t.rating) else 0}


def passing(wind, y, far):
    """The model's wind at places y meters left of the track while the tornado passes: [steps, places] along and left, and the places x."""
    x = far * np.linspace(-1, 1, 601) ** 3
    along, left = wind(x[:, None], np.asarray(y, float)[None, :])
    return np.broadcast_to(along, (len(x), len(y))), np.broadcast_to(left, (len(x), len(y))), x


@lru_cache
def chance(n):
    """n numbers between 0 and 1 from the generator of Park and Miller (1988), which gives the same ones in MATLAB."""
    x, out = 1, np.empty(n)
    for k in range(n):
        x = 16807 * x % 2147483647
        out[k] = x / 2147483647
    return out


def interval(values, rounds=2000):
    """Mean over tornadoes, each counting the same, with the 95% interval from tornadoes drawn again."""
    v = np.asarray(values, float)
    if not len(v):
        return [np.nan] * 3
    m = v[(chance(rounds * len(v)) * len(v)).astype(int)].reshape(rounds, len(v)).mean(1)
    return [round(float(q), 3) for q in (v.mean(), *np.quantile(m, [0.025, 0.975]))]


def score(model, data, split="test", least=(5, 20)):
    """All three tests for one model."""
    T = data["tornadoes"]
    T = T[T["gust_ms"].notna()].set_index("tornado_id", drop=False)
    groups = {n: dict(list(data[n][data[n]["use"].eq("score")].groupby("tornado_id"))) for n in ("directions", "damage", "stations")}
    cos, error, half, ef, names, inside, above, below, rows = [], [], [], [], [], [], [], [], []
    for t in T.itertuples():
        k = known(t)
        wind, pressure = model(k)
        d, g, s = (groups[n].get(t.tornado_id) if n == "stations" or t.split == split else None for n in ("directions", "damage", "stations"))
        if d is not None and len(d) >= least[0]:
            a, b, _ = passing(wind, d["left_m"], max(3000, 8 * k["width_m"]))
            i = np.hypot(a, b).argmax(0), np.arange(len(d))
            off = (np.degrees(np.arctan2(b[i], a[i])) - d["lean_deg"].to_numpy() + 180) % 360 - 180
            cos.append(np.cos(np.radians(off)).mean())
            error.append(np.abs(off).mean())
            half.append((np.abs(off) <= 45).mean())
            ef.append(k["rating"])
            names.append(t.tornado_id)
        if g is not None and len(g) >= least[1]:
            a, b, _ = passing(wind, g["left_m"], max(3000, 8 * k["width_m"]))
            v = np.hypot(a, b).max(0) / MPH
            inside.append(((v >= g["lower_mph"]) & (v <= g["upper_mph"])).mean())
            above.append((v > g["upper_mph"]).mean())
            below.append((v < g["lower_mph"]).mean())
        for q in (s.itertuples() if s is not None else ()):           # the distance is uncertain: the kindest of three places counts
            y = q.left_m + np.array([-1, 0, 1]) * q.distance_error_m
            hit = t.track_kind == "surveyed" and abs(q.left_m) <= q.half_width_m + q.distance_error_m
            a, b, x = passing(wind, y, 8000)
            v = np.hypot(a, b).max(0)
            row = {"place": f"{q.station} {q.closest_utc:%Y-%m-%d}", "hit": hit, "model": v[1], "least": v.min(), "most": v.max(), "measured": q.gust_ms}
            if pressure:
                p = np.broadcast_to(pressure(x[:, None], y[None, :]), (len(x), 3))
                time = -x / k["forward_ms"]
                at = np.arange(-90, 91)
                minute = np.ones(60) / 60                             # the instrument gives means of a minute
                dip = [np.convolve(np.interp(at, time[::-1], p[::-1, j]), minute, "valid").max() for j in range(3)]
                row |= {"dip": dip[1], "least_dip": min(dip), "measured_dip": q.pressure_dip_hpa}
            rows.append(row)
    s = pd.DataFrame(rows) if rows else pd.DataFrame({c: pd.Series(dtype=float) for c in ("model", "least", "most", "measured")} | {"hit": pd.Series(dtype=bool)})
    h = s[s["hit"]]
    cos, ef = np.array(cos), np.array(ef)
    out = {"directions": {"tornadoes": len(cos), "mean_cosine": interval(cos), "mean_cosine_ef0_ef1": interval(cos[ef <= 1]), "mean_cosine_ef2": interval(cos[ef == 2]), "mean_cosine_ef3_up": interval(cos[ef >= 3]), "mean_error_deg": interval(error), "share_within_45_deg": interval(half),
                          "single": [[n, int(e), round(float(c), 4)] for n, e, c in zip(names, ef, cos)]},
           "damage": {"tornadoes": len(inside), "share_inside_limits": interval(inside), "share_too_strong": interval(above), "share_too_weak": interval(below)},
           "stations": {"passes": len(s), "share_too_strong": interval(s["least"] > s["measured"] + 5), "inside_the_path": len(h), "mean_difference_ms": interval(h["model"] - h["measured"]), "mean_distance_ms": interval((h["model"] - h["measured"]).abs()),
                        "single": [[r.place, *(round(float(v), 1) for v in (r.measured, r.model, r.least, r.most))] for r in h.itertuples()]}}
    if "dip" in s:
        q = s[s["measured_dip"].notna()]
        out["stations"] |= {"passes_with_pressure": len(q), "share_dip_too_deep": interval(q["least_dip"] > q["measured_dip"] + 1)}
    return out


def better(a, b, ratings=range(6)):
    """Is model a closer to the fallen trees than model b? Mean difference of their cosines, tornado by tornado, with its 95% interval. a, b: results of score."""
    q = {n: c for n, _, c in b["directions"]["single"]}
    d = [c - q[n] for n, e, c in a["directions"]["single"] if e in ratings]
    return len(d), interval(d)


# ---- models ---------------------------------------------------------------------------------------------------------------------------
def straight(t):
    """Reference without a vortex: the strongest gust in the direction of motion, as wide as the damage path."""
    return lambda x, y: (np.where(np.abs(y) <= t["width_m"] / 2, t["gust_ms"], 0.0) * np.exp(-(x / t["width_m"]) ** 2), np.zeros(np.broadcast_shapes(np.shape(x), np.shape(y)))), None


PROFILE = {"rankine": lambda q, d: np.where(q < 1, q, np.maximum(q, 1e-9) ** -d), "burgers": lambda q, d: (1 - np.exp(-1.25643 * q ** 2)) / (0.715332 * np.maximum(q, 1e-9)), "baker": lambda q, d: 2 * q / (1 + q ** 2)}


def vortex(shape="rankine", inflow=30.0, decay=0.6, least=65 * MPH):
    """
    The model of the website: a round vortex with its wind turned inward by a constant angle, plus the forward speed, which fades outside the
    core. The strongest gust equals the given one, the strip with 65 mph or more has the given width, and the strongest gust runs along
    the recorded track. Shapes: modified Rankine, Burgers-Rott, Baker and Sterling.
    """
    f, a = PROFILE[shape], np.radians(inflow)

    def model(t):
        u, s = t["forward_ms"], max(t["gust_ms"] - t["forward_ms"], 0.35 * t["gust_ms"])

        def field(x, y, r):
            d = np.maximum(np.hypot(x, y), 1e-9)
            g = f(d / r, decay)
            v = s * g / d
            return v * (-y * np.cos(a) - x * np.sin(a)) + u * np.where(d > r, g, 1), v * (x * np.cos(a) - y * np.sin(a))

        def reach(side):                                              # how far gusts of 65 mph reach from a vortex with a core of 1 m
            top = lambda y: np.hypot(*field(np.linspace(-1, 1, 801) ** 3 * max(6, 3 * y), side * y, 1.0)).max()
            if top(1) < least:
                return 0.0
            lo, hi = 1.0, 1.5
            while top(hi) >= least and hi < 400:
                lo, hi = hi, hi * 1.5
            for _ in range(18):
                mid = (lo + hi) / 2
                lo, hi = (mid, hi) if top(mid) >= least else (lo, mid)
            return lo
        both = reach(-1) + reach(1)
        r = float(np.clip(t["width_m"] / both, 5, 2000)) if both > 0 else t["width_m"] / 2
        shift = r * np.cos(a)

        def pressure(x, y):                                           # balance of pressure and curving wind; only for the modified Rankine shape
            q = np.hypot(x, y - shift) / r
            return 1.2 * s ** 2 * np.where(q < 1, (1 - q ** 2) / 2 + 1 / (2 * decay), np.maximum(q, 1e-9) ** (-2 * decay) / (2 * decay)) / 100
        return lambda x, y: field(x, y - shift, r), pressure if shape == "rankine" else None
    return model


# The last one was chosen on the development half: of inflow angles from 0 to 75 degrees and decay exponents of 0.4, 0.6 and 0.8 it followed the fallen trees best.
MODELS = {"straight wind": straight, "website, modified Rankine": vortex(), "website, Burgers-Rott": vortex("burgers"), "website, Baker-Sterling": vortex("baker"), "Rankine, 60 deg inflow, decay 0.8": vortex("rankine", 60, 0.8)}

if __name__ == "__main__":
    here = Path(__file__).resolve().parent.parent / "datasets" / "tornado-wind-benchmark" / "data"
    data = load(here if here.exists() else None)
    for name, m in MODELS.items():
        print(name)
        for test, r in score(m, data).items():
            print(f"  {test:11s}", ", ".join(f"{k} {v[0]:.2f} ({v[1]:.2f} to {v[2]:.2f})" if isinstance(v, list) else f"{k} {v}" for k, v in r.items() if k != "single"))
