"""
Extreme value analysis of measured gusts, in Python: the same numbers as the wind engineering page (assets/js/lab/extremes.js).

    from extremes import load, run
    run({"station": "KOKC", "storms": ["thunderstorm", "large-scale", "tropical cyclone"], "method": "peaks", "threshold": 40})

Needs numpy, pandas, pyarrow, scipy and matplotlib. Distributions as in Coles (2001), with the shape xi > 0 for a heavy tail:

    GEV  F(x) = exp(-(1 + xi (x - mu) / sigma)^(-1/xi)),          Gumbel for xi = 0
    GPD  H(y) = 1 - (1 + xi y / sigma)^(-1/xi),  y = x - threshold,  exponential for xi = 0

For research and teaching. These are not design wind speeds: a code uses many stations together, corrects them for height, terrain and
averaging time, treats hurricanes by simulation, and has been through review.
"""
import math
import urllib.request
from pathlib import Path

import numpy as np
import pandas as pd

SITE = "https://abidhasan17.github.io/Natural_Hazards/"
KINDS = ["large-scale", "thunderstorm", "tropical cyclone"]
WIND = {"kt": 1, "mph": 1.150779, "m/s": 0.514444, "km/h": 1.852}


# ---- distributions ------------------------------------------------------------------------------------------------------------
def lmoments(s):
    """First two L-moments and the ratio t3 of sorted values (Hosking 1990)."""
    n, i = len(s), np.arange(len(s))
    b0, b1, b2 = s.mean(), (s * i).sum() / (n * (n - 1)), (s * i * (i - 1)).sum() / (n * (n - 1) * (n - 2))
    return b0, 2 * b1 - b0, (6 * b2 - 6 * b1 + b0) / (2 * b1 - b0)


def fit_gumbel(s):
    a, l2, _ = lmoments(s)
    return {"mu": a - np.euler_gamma * l2 / math.log(2), "sigma": l2 / math.log(2), "xi": 0.0}


def fit_square(s):
    """Gumbel distribution of the square of the speed, which is what loads follow. Strong winds come closer to it than the speed (Cook and Harris 2004)."""
    return {**fit_gumbel(s ** 2), "square": True}


def fit_gev(s):
    """Hosking, Wallis and Wood (1985), the shape refined by Newton's method."""
    a, l2, t3 = lmoments(s)
    c = 2 / (3 + t3) - math.log(2) / math.log(3)
    k = 7.8590 * c + 2.9554 * c * c
    f = lambda k: 2 * (1 - 3 ** -k) / (1 - 2 ** -k) - 3 - t3
    for _ in range(20):
        slope = (f(k + 1e-6) - f(k)) / 1e-6
        if not slope or not math.isfinite(f(k) / slope):
            break
        step = f(k) / slope
        k -= step
        if abs(step) < 1e-10:
            break
    if abs(k) < 1e-6:
        return fit_gumbel(s)
    g = math.gamma(1 + k)
    sigma = l2 * k / ((1 - 2 ** -k) * g)
    return {"mu": a + sigma * (g - 1) / k, "sigma": sigma, "xi": -k}


def fit_pareto(s):
    """Excesses over a known threshold (Hosking and Wallis 1987)."""
    a, l2, _ = lmoments(s)
    k = a / l2 - 2
    return {"sigma": (1 + k) * a, "xi": -k}


def fit_exponential(s):
    return {"sigma": s.mean(), "xi": 0.0}


FIT = {"gumbel": fit_gumbel, "square": fit_square, "gev": fit_gev, "pareto": fit_pareto, "exponential": fit_exponential}


def gev_cdf(x, m):
    x = np.maximum(np.asarray(x, float), 0) ** 2 if m.get("square") else np.asarray(x, float)
    z = (x - m["mu"]) / m["sigma"]
    if abs(m["xi"]) < 1e-9:
        return np.exp(-np.exp(-z))
    t = 1 + m["xi"] * z
    with np.errstate(invalid="ignore", divide="ignore"):
        return np.where(t <= 0, 0.0 if m["xi"] > 0 else 1.0, np.exp(-np.maximum(t, 0) ** (-1 / m["xi"])))


def gev_inv(p, m):
    y = -np.log(p)
    if m.get("square"):
        return np.sqrt(np.maximum(0, m["mu"] - m["sigma"] * np.log(y)))
    return m["mu"] - m["sigma"] * np.log(y) if abs(m["xi"]) < 1e-9 else m["mu"] + m["sigma"] * (y ** -m["xi"] - 1) / m["xi"]


def pareto_cdf(y, m):
    y = np.maximum(np.asarray(y, float), 0)
    if abs(m["xi"]) < 1e-9:
        return 1 - np.exp(-y / m["sigma"])
    t = 1 + m["xi"] * y / m["sigma"]
    with np.errstate(invalid="ignore", divide="ignore"):
        return np.where(t <= 0, 1.0, 1 - np.maximum(t, 0) ** (-1 / m["xi"]))


def pareto_inv(p, m):
    return -m["sigma"] * np.log1p(-p) if abs(m["xi"]) < 1e-9 else m["sigma"] * ((1 - p) ** -m["xi"] - 1) / m["xi"]


def year_below(x, m):
    """Chance that a whole year stays below x."""
    if "rate" not in m:
        return float(gev_cdf(x, m))
    return math.nan if x < m["threshold"] else math.exp(-m["rate"] * (1 - float(pareto_cdf(x - m["threshold"], m))))


def level(years, models):
    """Speed that is exceeded in a year with a chance of 1/years. Several kinds of storm are taken as independent of each other."""
    p = 1 - 1 / years
    if len(models) == 1:
        m = models[0]
        if "rate" not in m:
            return float(gev_inv(p, m))
        q = -math.log(p) / m["rate"]
        return math.nan if q >= 1 else m["threshold"] + float(pareto_inv(1 - q, m))
    low = max((m["threshold"] for m in models if "rate" in m), default=0)
    high = low + 400 if low else 600
    every = lambda x: math.prod(year_below(x, m) for m in models)
    if every(low) > p:
        return math.nan
    for _ in range(100):
        if high - low <= 1e-10:
            break
        middle = (low + high) / 2
        low, high = (middle, high) if every(middle) < p else (low, middle)
    return (low + high) / 2


# ---- choosing the peaks ---------------------------------------------------------------------------------------------------------
def apart(t, v, gap):
    """Peaks at least `gap` apart, in the unit of t: the strongest first, then all that are far enough from those already taken."""
    t, v = np.asarray(t), np.asarray(v)
    dead, keep = np.zeros(len(t), bool), []
    for i in np.lexsort((np.arange(len(t)), -v)):
        if dead[i]:
            continue
        keep.append(i)
        dead[np.searchsorted(t, t[i] - gap, "right"):np.searchsorted(t, t[i] + gap, "left")] = True
    return np.sort(keep).astype(int)


def dice(seed=1):
    """The generator of Park and Miller (1988): the same numbers in every language."""
    x = seed
    while True:
        x = 16807 * x % 2147483647
        yield x / 2147483647


def poisson(mean, u):
    if mean >= 500:
        return max(0, math.floor(mean + math.sqrt(mean) * math.sqrt(-2 * math.log(next(u))) * math.cos(2 * math.pi * next(u)) + 0.5))
    limit, k, p = math.exp(-mean), 0, 1.0
    while True:
        k, p = k + 1, p * next(u)
        if p <= limit:
            return k - 1


def anderson_darling(s, cdf):
    """Distance between sorted values and a distribution that weighs the tails more than other tests."""
    n, c = len(s), np.clip(cdf(s), 1e-12, 1 - 1e-12)
    return -n - ((2 * np.arange(n) + 1) * (np.log(c) + np.log(1 - c[::-1]))).sum() / n


def analyse(parts, years, periods=(10, 25, 50, 100), rounds=1000, seed=1):
    """
    Fits each part, and repeats the fit with samples drawn from it (parametric bootstrap, as Kysely 2008 advises for short records).
    parts: {"kind": "gumbel" or "gev", "values": yearly maxima} or {"kind": "pareto" or "exponential", "values": excesses, "threshold", "rate"}
    """
    models = [{**FIT[p["kind"]](np.sort(np.asarray(p["values"], float))), "kind": p["kind"], "n": len(p["values"]), **({"rate": p["rate"], "threshold": p["threshold"]} if "rate" in p else {})} for p in parts]
    cdf = lambda m: (lambda v: pareto_cdf(v, m)) if "rate" in m else (lambda v: gev_cdf(v, m))
    real = [anderson_darling(np.sort(np.asarray(p["values"], float)), cdf(m)) for p, m in zip(parts, models)]
    worse, draws, u = [0] * len(models), [[] for _ in periods], dice(seed)
    for _ in range(rounds):
        again = []
        for k, m in enumerate(models):
            n = poisson(m["rate"] * years, u) if "rate" in m else m["n"]
            p = np.array([next(u) for _ in range(n)])
            s = np.sort(pareto_inv(p, m) if "rate" in m else gev_inv(p, m))
            if n < 5:
                again.append(None)
                continue
            f = {**FIT[m["kind"]](s), **({"rate": n / years, "threshold": m["threshold"]} if "rate" in m else {})}
            worse[k] += anderson_darling(s, cdf(f)) >= real[k]
            again.append(f)
        if all(again):
            for d, T in zip(draws, periods):
                v = level(T, again)
                if v == v:
                    d.append(v)
    return {"models": models, "levels": [{"T": T, "v": level(T, models), "lo": float(np.quantile(d, 0.025)), "hi": float(np.quantile(d, 0.975))} for T, d in zip(periods, draws)], "fit": [{"a2": a, "p": w / rounds} for a, w in zip(real, worse)]}


# ---- a station --------------------------------------------------------------------------------------------------------------------
def load(folder="hazard-tables", home=SITE):
    """Peaks and years of all airports. Kept in `folder`, so the second run needs no network."""
    out = []
    for name in ("peaks", "years"):
        path = Path(folder) / f"station-{name}.parquet"
        if not path.exists():
            path.parent.mkdir(parents=True, exist_ok=True)
            source = f"datasets/station-wind/data/{name}.parquet"
            path.write_bytes(urllib.request.urlopen(home + source, timeout=180).read() if "://" in str(home) else (Path(home) / source).read_bytes())
        out.append(pd.read_parquet(path))
    return out


def choose(peaks, years, q):
    """What goes into the fit: yearly maxima, or independent peaks over the threshold, for each kind of storm that was asked for."""
    good = years[years["icao"].eq(q["station"]) & years["complete"]]["year"].to_numpy()
    p = peaks[peaks["icao"].eq(q["station"]) & peaks["storm"].isin(q["storms"]) & (q.get("doubtful", False) | ~peaks["doubtful"])]
    p = p[p["date"].dt.year.isin(good)].sort_values("time_local_standard", kind="stable")
    p = p.assign(v=p["adjusted_kt"] if q.get("adjusted", True) else p["speed_kt"], year=p["date"].dt.year)
    if q["method"] == "maxima":
        best = p.groupby("year")["v"].max()
        return ([{"kind": q.get("distribution", "gumbel"), "values": best.to_numpy(float)}] if len(best) >= 10 else []), len(good), p
    parts = []
    for storm in [s for s in KINDS if s in q["storms"]]:
        d = p[p["storm"].eq(storm)]
        t = ((d["time_local_standard"] - pd.Timestamp("1997-01-01")) // pd.Timedelta(hours=1)).to_numpy()
        gap = 12 if storm == "thunderstorm" else 96                    # hours between independent storms: 12 for thunderstorms, 4 days for all others
        v = d["v"].to_numpy(float)[apart(t, d["v"].to_numpy(float), gap)]
        v = v[v > q["threshold"]] - q["threshold"]
        if len(v) >= 10:
            parts.append({"storm": storm, "kind": q.get("distribution", "exponential"), "values": v, "threshold": q["threshold"], "rate": len(v) / len(good)})
    return parts, len(good), p


def run(q, unit="mph", folder="hazard-tables", home=SITE, file="extremes.pdf"):
    """Fits, prints the return levels with their intervals, and draws the plot."""
    import matplotlib.pyplot as plt
    peaks, years = load(folder, home)
    parts, n, chosen = choose(peaks, years, q)
    periods = q.get("periods", [10, 25, 50, 100])
    r, k = analyse(parts, n, periods), WIND[unit]
    print(f"{q['station']}: {n} complete years, {len(chosen)} days with a peak of at least 30 kt")
    for p, m, f in zip(parts, r["models"], r["fit"]):
        print(f"  {p.get('storm') or 'all together'}: {m['kind']}, n = {m['n']}, " + ", ".join(f"{a} = {m[a]:.4g}" for a in ("mu", "sigma", "xi", "rate", "threshold") if a in m) + f"; Anderson-Darling p = {f['p']:.2f}")
    print(pd.DataFrame([{"years": v["T"], unit: round(v["v"] * k, 1), "95% from": round(v["lo"] * k, 1), "to": round(v["hi"] * k, 1)} for v in r["levels"]]).to_string(index=False))
    fig, ax = plt.subplots(figsize=(7.2, 3.9), layout="constrained")
    T = np.geomspace(1.1, max(periods), 80)
    ax.plot(T, [level(t, r["models"]) * k for t in T], color="#338ced")
    ax.fill_between([v["T"] for v in r["levels"]], [v["lo"] * k for v in r["levels"]], [v["hi"] * k for v in r["levels"]], color="#338ced", alpha=0.2, lw=0)
    best = np.sort(chosen.groupby("year")["v"].max().to_numpy(float))
    ax.plot(1 / (1 - (np.arange(1, len(best) + 1) - 0.44) / (len(best) + 0.12)), best * k, "ko", ms=4)
    ax.set(xscale="log", xlabel="Return period, years", ylabel=f"Gust, {unit}", title=f"{q['station']}: measured gusts at the airport")
    ax.grid(alpha=0.3)
    ax.spines[["top", "right"]].set_visible(False)
    fig.savefig(file)
    return r
