"""
The Research Workbench of the Natural Hazards Record in Python: the same questions, the same numbers, the same figures.

    from workbench import load, select, by_year
    data, info = load("us-tornado")
    picked = select(data, info, {"from": 1995, "to": 2025, "where": [{"column": "rating", "min": 1}]})
    print(by_year(picked, info, {"from": 1995, "to": 2025})["mean"])

Needs numpy, pandas, pyarrow, scipy and matplotlib. The page writes scripts that contain this file and your question, so they
run on their own. tests/test_workbench.py compares it with the page (assets/js/lab/).
"""
import hashlib
import json
import math
import urllib.request
from pathlib import Path

import numpy as np
import pandas as pd
from scipy import stats

SITE = "https://abidhasan17.github.io/Natural_Hazards/"
EARTH = 6371.0088                                                     # mean radius, km
WIND = {"kt": 1, "mph": 1.150779, "m/s": 0.514444, "km/h": 1.852}


# ---- data and selection ---------------------------------------------------------------------------------------------------
def load(name, folder="hazard-tables", home=SITE, sha256=None):
    """A table and its entry in the catalog. Files are kept in `folder`, so the second run needs no network."""
    folder = Path(folder)
    folder.mkdir(parents=True, exist_ok=True)

    def fetch(path, renew=False):
        kept = folder / Path(path).name
        if renew or not kept.exists():
            kept.write_bytes(urllib.request.urlopen(home + path, timeout=120).read() if "://" in str(home) else (Path(home) / path).read_bytes())
        return kept
    info = next(t for t in json.loads(fetch("datasets/catalog.json").read_text(encoding="utf-8"))["tables"] if t["id"] == name)
    path = fetch(info["file"])
    found = hashlib.sha256(path.read_bytes()).hexdigest()
    if sha256 and found != sha256:
        print(f"Note: {path.name} is not the version this question was first asked with. Numbers can differ.")
    return pd.read_parquet(path), info


def calendar(d, info):
    """Year, month and hour in local standard time where the zone is known. Month is 0 and hour -1 where the date is not known so well."""
    t = d[info["time"]]
    local = t + pd.to_timedelta(d["utc_offset_h"].astype(float), unit="h") if "utc_offset_h" in d else t
    known = d["time_precision"].map({"year": 0, "month": 1, "day": 2}).fillna(3).to_numpy() if "time_precision" in d else np.full(len(d), 3)
    year = d[info["season"]].astype(int).to_numpy() if info.get("season") else local.dt.year.to_numpy()
    return local, year, np.where(known > 0, local.dt.month, 0), np.where(known > 2, local.dt.hour, -1)


def distance(lat, lon, a, o):
    """Great-circle distance in km."""
    lat, lon, a, o = (np.radians(v) for v in (lat, lon, a, o))
    return 2 * EARTH * np.arcsin(np.minimum(1, np.sqrt(np.sin((a - lat) / 2) ** 2 + np.cos(lat) * np.cos(a) * np.sin((o - lon) / 2) ** 2)))


def inside(ring, lat, lon):
    """Points inside a ring of [lat, lon] corners, by counting crossings."""
    yes = np.zeros(len(lat), bool)
    with np.errstate(divide="ignore", invalid="ignore"):
        for (a, o), (b, p) in zip(ring, ring[-1:] + ring[:-1]):
            yes ^= ((a > lat) != (b > lat)) & (lon < (p - o) * (lat - a) / (b - a) + o)
    return yes


def select(d, info, q):
    """The rows that fit the question, in the order of the table. Limits are included."""
    local, year, month, _ = calendar(d, info)
    keep = np.ones(len(d), bool)
    for k, sign in (("from", 1), ("to", -1)):
        v = q.get(k)
        if isinstance(v, str):                                        # a day, which counts as a whole
            keep &= (local >= pd.Timestamp(v)).to_numpy() if sign > 0 else (local < pd.Timestamp(v) + pd.Timedelta(days=1)).to_numpy()
        elif v is not None:
            keep &= sign * year >= sign * v
    if q.get("months") and len(q["months"]) < 12:
        keep &= np.isin(month, q["months"])
    place = q.get("place") or {}
    if "in" in place:
        keep &= d[info["place"]].isin(place["in"]).to_numpy()
    if "counties" in place:
        keep &= d[info["county"]].isin(place["counties"]).to_numpy(bool, na_value=False)
    if "circle" in place:
        lat, lon, km = place["circle"]
        keep &= distance(lat, lon, d["lat"].to_numpy(float), d["lon"].to_numpy(float)) <= km
    if "polygon" in place:
        keep &= inside(place["polygon"], d["lat"].to_numpy(float), d["lon"].to_numpy(float))
    for w in q.get("where") or []:
        c = d[w["column"]]
        if "in" in w:
            keep &= c.isin(w["in"]).to_numpy()
        else:
            v = c.to_numpy(float, na_value=np.nan)
            keep &= np.where(np.isnan(v), bool(w.get("empty")), (v >= w.get("min", -np.inf)) & (v <= w.get("max", np.inf)))
    if q.get("without"):
        bad = set(q["without"])
        keep &= ~d["flags"].map({f: bool(bad & set(f.split())) for f in d["flags"].unique()}).to_numpy(bool)
    return d[keep]


def years(info, q):
    """The years a question covers, and those of them that are complete."""
    y = lambda v: int(v[:4]) if isinstance(v, str) else v
    a, b = max(y(q.get("from", -10 ** 9)), int(info["first"][:4])), min(y(q.get("to", 10 ** 9)), int(info["through"][:4]))
    gap = info.get("gap") or [1, 0]
    every = [v for v in range(a, b + 1) if not gap[0] <= v <= gap[1]]
    cut = {int(v[:4]) for v, whole in ((q.get("from"), "01-01"), (q.get("to"), "12-31")) if isinstance(v, str) and v[5:] != whole}
    return every, [v for v in every if v <= info["last"] and v not in cut]


# ---- statistics -------------------------------------------------------------------------------------------------------------
def resample(n, rounds=2000, seed=1):
    """Years drawn with replacement. The generator of Park and Miller (1988) gives the same draws in every language."""
    x, out = seed, []
    for _ in range(n * rounds):
        x = 16807 * x % 2147483647
        out.append(int(x / 2147483647 * n))
    return np.array(out).reshape(rounds, n)


def year_interval(x, draws=None):
    """95% interval of a mean per year. Whole years are drawn again, because events come in clusters and are not independent."""
    x = np.asarray(x, float)
    if len(x) < 5:
        return np.nan, np.nan
    means = np.sort(x[resample(len(x)) if draws is None else draws].mean(1))
    return tuple(np.quantile(means, [0.025, 0.975]))


def ratio_interval(a, b, rounds=2000):
    """Ratio of two means per year with its 95% interval."""
    a, b = np.asarray(a, float), np.asarray(b, float)
    r = a[resample(len(a), rounds, 1)].mean(1) / b[resample(len(b), rounds, 2)].mean(1)
    return a.mean() / b.mean(), *np.quantile(r, [0.025, 0.975])


def poisson_interval(k):
    """Exact 95% interval for a count of independent events (Garwood 1936)."""
    return (stats.chi2.ppf(0.025, 2 * k) / 2 if k else 0.0), stats.chi2.ppf(0.975, 2 * k + 2) / 2


def trend(t, x):
    """Mann-Kendall test and Sen's slope with its 95% interval."""
    t, x = np.asarray(t, float), np.asarray(x, float)
    n, s = len(x), sum(np.sign(x[i + 1:] - x[i]).sum() for i in range(len(x)))
    _, ties = np.unique(x, return_counts=True)
    var = (n * (n - 1) * (2 * n + 5) - (ties * (ties - 1) * (2 * ties + 5)).sum()) / 18
    z = (s - np.sign(s)) / math.sqrt(var) if var > 0 else 0.0
    line = stats.theilslopes(x, t, 0.95)
    rest = x - line.slope * t
    rest = rest - rest.mean()
    return {"S": s, "z": z, "p": 2 * stats.norm.sf(abs(z)), "slope": line.slope, "lo": line.low_slope, "hi": line.high_slope, "start": line.intercept, "lag1": (rest[1:] * rest[:-1]).sum() / (rest ** 2).sum() if rest.any() else 0.0}


def quantile_interval(s, p):
    """95% interval of a quantile from the order of the values alone. Nothing is assumed about their distribution."""
    n = len(s)
    low, high = int(stats.binom.ppf(0.025, n, p)), int(stats.binom.ppf(0.975, n, p)) + 1
    return (s[low - 1] if low >= 1 else np.nan), (s[high - 1] if high <= n else np.nan)


def share_interval(k, n):
    """95% interval of a share, k out of n (Wilson 1927)."""
    p, z = np.asarray(k) / n, stats.norm.ppf(0.975) ** 2 / n
    middle, half = (p + z / 2) / (1 + z), np.sqrt(z * (p * (1 - p) + z / 4)) / (1 + z)
    return np.maximum(0, middle - half), np.minimum(1, middle + half)


def spearman(x, y):
    """Rank correlation with a 95% interval (Fisher's transformation, standard error of Bonett and Wright 2000)."""
    rho, n = stats.spearmanr(x, y).statistic, len(x)
    e = stats.norm.ppf(0.975) * math.sqrt((1 + rho ** 2 / 2) / (n - 3))
    return {"rho": rho, "lo": math.tanh(math.atanh(rho) - e), "hi": math.tanh(math.atanh(rho) + e)}


# ---- analyses ---------------------------------------------------------------------------------------------------------------
def factor(info, column, unit):
    """From the unit of the table to the one of the figure. Only winds are converted."""
    c = next(c for c in info["columns"] if c["name"] == column)
    return WIND[unit] / WIND[c["unit"]] if c.get("wind") and unit else 1


def by_year(picked, info, q, measure="count", unit=None):
    """One number for each year. measure: "count" or {"column": ..., "how": "sum", "max" or "median"}."""
    every, full = years(info, q)
    year = pd.Series(calendar(picked, info)[1], index=picked.index)
    if measure == "count":
        value = year.value_counts().reindex(every, fill_value=0).astype(float)
    else:
        v = pd.Series(picked[measure["column"]].to_numpy(float, na_value=np.nan) * factor(info, measure["column"], unit), index=picked.index).dropna()
        value = v.groupby(year).agg(measure["how"]).reindex(every, fill_value=0.0 if measure["how"] == "sum" else np.nan)
    use = value.reindex(full).dropna()
    out = {"years": every, "value": value.to_numpy(), "x": use.to_numpy(), "t": use.index.to_numpy(), "used": len(use)}
    if len(use):
        out["mean"], (out["lo"], out["hi"]) = use.mean(), year_interval(use)
    if measure == "count" and len(use) > 2 and use.sum():
        out["poisson"] = tuple(v / len(use) for v in poisson_interval(int(use.sum())))
        ratio = use.var() / use.mean()
        out["dispersion"] = {"ratio": ratio, "p": stats.chi2.sf(ratio * (len(use) - 1), len(use) - 1)}
    if len(use) >= 10:
        out["trend"] = trend(use.index, use)
    return out


def by_month(picked, info, q):
    """Mean number in each month of a year, with an interval from whole years drawn again."""
    _, full = years(info, q)
    local, year, month, _ = calendar(picked, info)
    year = local.dt.year.to_numpy() if info.get("season") else year
    draws = resample(len(full)) if len(full) >= 5 else None
    rows = []
    for m in range(1, 13):
        x = pd.Series(year[month == m]).value_counts().reindex(full, fill_value=0).to_numpy(float)
        lo, hi = year_interval(x, draws) if draws is not None else (np.nan, np.nan)
        rows.append({"month": m, "count": x.sum(), "mean": x.mean(), "lo": lo, "hi": hi})
    return pd.DataFrame(rows)


def by_hour(picked, info, clock="standard"):
    """Number in each hour of local standard time, or of the sun's time (12 is when the sun is highest), from the longitude."""
    hour = calendar(picked, info)[3]
    if clock == "sun":
        t = picked[info["time"]]
        h = (t - pd.Timestamp("1970-01-01")).dt.total_seconds().to_numpy() / 3600 + picked["lon"].to_numpy(float) / 15
        ok = (hour >= 0) & ~np.isnan(h)
        hour = np.floor(h[ok] % 24).astype(int)
    return np.bincount(hour[hour >= 0], minlength=24)


SHARES = [0.05, 0.25, 0.5, 0.75, 0.9, 0.95, 0.99]


def spread(picked, info, column, edges=None, unit=None, log=False):
    """Histogram and quantiles of one column."""
    x = np.sort(picked[column].to_numpy(float, na_value=np.nan) * factor(info, column, unit))
    x = x[~np.isnan(x)]
    x = x[x > 0] if log else x
    out = {"n": len(x), "sorted": x, "mean": x.mean(), "sd": x.std(ddof=1), "quantiles": [(p, np.quantile(x, p), *quantile_interval(x, p)) for p in SHARES]}
    if edges is not None:
        out["edges"], out["counts"] = edges, np.histogram(x, [e if e is not None and math.isfinite(e) else 1e300 for e in edges])[0]
    return out


def joint(picked, info, cx, cy, edges=None, unit=None, logx=False, logy=False):
    """Two columns against each other: rank correlation, and the median of the second in classes of the first."""
    x, y = (picked[c].to_numpy(float, na_value=np.nan) * factor(info, c, unit) for c in (cx, cy))
    ok = ~np.isnan(x) & ~np.isnan(y) & ((x > 0) | (not logx)) & ((y > 0) | (not logy))
    x, y = x[ok], y[ok]
    out = {"n": len(x), "x": x, "y": y, "rank": spearman(x, y)}
    if edges is not None:
        k, rows = np.clip(np.searchsorted(np.array([math.inf if e is None else e for e in edges]), x, "right") - 1, 0, len(edges) - 2), []
        for i in range(len(edges) - 1):
            s = np.sort(y[k == i])
            rows.append({"from": edges[i], "to": edges[i + 1], "n": len(s), "median": np.median(s) if len(s) else np.nan, "ci": quantile_interval(s, 0.5) if len(s) else (np.nan, np.nan)})
        out["medians"] = rows
    return out


# ---- map ----------------------------------------------------------------------------------------------------------------------
def albers(p1, p2, lat0, lon0):
    """Albers' equal-area cone, km."""
    n = (math.sin(math.radians(p1)) + math.sin(math.radians(p2))) / 2
    c = math.cos(math.radians(p1)) ** 2 + 2 * n * math.sin(math.radians(p1))
    r0 = EARTH * math.sqrt(c - 2 * n * math.sin(math.radians(lat0))) / n

    def project(lat, lon):
        r = EARTH * np.sqrt(c - 2 * n * np.sin(np.radians(lat))) / n
        a = n * np.radians((np.asarray(lon) - lon0 + 180) % 360 - 180)
        return r * np.sin(a), r0 - r * np.cos(a)
    return project


def cylinder(lat, lon):
    """Equal-area cylinder, true to scale at 35 degrees, km."""
    return EARTH * np.radians(lon) * math.cos(math.radians(35)), EARTH * np.sin(np.radians(lat)) / math.cos(math.radians(35))


GRIDS = {"United States": {"project": albers(29.5, 45.5, 37.5, -96), "x0": -2400, "y0": -1440, "nx": 120, "ny": 75, "cell": 40}, "Canada": {"project": albers(50, 70, 55, -95), "x0": -2800, "y0": -1600, "nx": 140, "ny": 90, "cell": 40},
         "World": {"project": cylinder, "x0": -16400, "y0": -7800, "nx": 164, "ny": 78, "cell": 200}}


def blur(v, sigma):
    """Gaussian smoothing with sigma in cells. What would fall outside the grid is lost."""
    if not sigma:
        return v
    r = math.ceil(3 * sigma)
    k = np.exp(-np.arange(-r, r + 1) ** 2 / (2 * sigma ** 2))
    k /= k.sum()
    for axis in (1, 0):
        v = np.apply_along_axis(lambda line: np.convolve(np.pad(line, r), k, "valid"), axis, v)
    return v


def density(picked, info, q, smooth=1.5, land=None):
    """Events per 10,000 km2 and year on a grid of equal cells. land: share of land in each cell, as in datasets/tables/us-grid.json."""
    g = GRIDS.get(info["region"], GRIDS["World"])
    full = years(info, q)[1]
    d = picked[np.isin(calendar(picked, info)[1], full) & picked["lat"].notna()]
    x, y = g["project"](d["lat"].to_numpy(float), d["lon"].to_numpy(float))
    a, b = np.floor((x - g["x0"]) / g["cell"]).astype(int), np.floor((y - g["y0"]) / g["cell"]).astype(int)
    ok = (a >= 0) & (b >= 0) & (a < g["nx"]) & (b < g["ny"])
    if land is not None:
        land = np.asarray(land, float).reshape(g["ny"], g["nx"])
        ok[ok] = land[b[ok], a[ok]] > 0
    n = np.zeros((g["ny"], g["nx"]))
    np.add.at(n, (b[ok], a[ok]), 1)
    per = 1e4 / g["cell"] ** 2 / len(full)
    s = blur(n, smooth) * per
    return (np.where(land >= 0.1, s / np.where(land >= 0.1, blur(land, smooth), 1), np.nan) if land is not None else s), g


# ---- figures ------------------------------------------------------------------------------------------------------------------
COLOR = ["#338ced", "#e76624"]


def draw(picked, infos, queries, view):
    """The figure of the page. picked, infos, queries: one of each, or two to compare. Returns the numbers behind it."""
    import matplotlib.pyplot as plt
    names, kind, unit, out = view.get("names") or ["Selection"], view["kind"], view.get("unit"), []
    fig, ax = plt.subplots(figsize=(7.2, 3.9), layout="constrained")
    ax.spines[["top", "right"]].set_visible(False)
    ax.grid(axis="y", alpha=0.3)
    two, label = len(picked) > 1, dict.fromkeys(names)
    for k, (d, info, q, name) in enumerate(zip(picked, infos, queries, label)):
        c, shift = COLOR[k], (k - 0.5) * 0.4 if two else 0
        if kind == "years":
            r = by_year(d, info, q, view.get("measure", "count"), unit)
            ax.plot(r["years"], r["value"], "o-", color=c, ms=3, label=name) if two else ax.bar(r["years"], r["value"], color=c, width=0.85, label=name)
            if r["used"] >= 5:
                ax.plot([r["t"][0] - 0.5, r["t"][-1] + 0.5], [r["mean"]] * 2, color=c if two else "k", lw=1)
                ax.fill_between([r["t"][0] - 0.5, r["t"][-1] + 0.5], r["lo"], r["hi"], color=c if two else "k", alpha=0.15, lw=0)
            if view.get("trend") and "trend" in r:
                ax.plot(r["t"], r["trend"]["start"] + r["trend"]["slope"] * r["t"], "--", color=c if two else COLOR[1])
        elif kind == "months":
            r = by_month(d, info, q)
            ax.bar(r["month"] + shift, r["mean"], width=0.4 if two else 0.75, color=c, label=name)
            ax.errorbar(r["month"] + shift, r["mean"], yerr=[(r["mean"] - r["lo"]).clip(lower=0), (r["hi"] - r["mean"]).clip(lower=0)], fmt="none", ecolor="k", elinewidth=0.9, capsize=2)
            ax.set_xticks(range(1, 13), ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"])
        elif kind == "hours":
            r = by_hour(d, info, view.get("clock", "standard"))
            ax.bar(np.arange(24) + 0.5 + shift, 100 * r / r.sum(), width=0.4 if two else 0.85, color=c, label=name)
        elif kind in ("histogram", "curve"):
            r = spread(d, info, view["column"], view.get("edges"), unit, view.get("log"))
            if kind == "histogram":
                share = 100 * r["counts"] / r["n"]
                if view.get("classes"):
                    ax.bar(np.arange(len(share)) + shift, share, width=0.4 if two else 0.8, color=c, label=name)
                    ax.set_xticks(range(len(share)), view["classes"])
                else:
                    ax.stairs(share, view["edges"], fill=not two, color=c, lw=1.5, label=name)
            else:
                v, first = np.unique(r["sorted"], return_index=True)
                share, (low, high) = (r["n"] - first) / r["n"], share_interval(r["n"] - first, r["n"])
                ax.step(v, 100 * share, where="post", color=c, label=name)
                ax.fill_between(v, 100 * low, 100 * high, step="post", color=c, alpha=0.2, lw=0)
                if view.get("logy"):
                    ax.set_yscale("log")
            if view.get("log"):
                ax.set_xscale("log")
        elif kind == "joint":
            r = joint(d, info, view["x"], view["column"], view.get("edges"), unit, view.get("logx"), view.get("log"))
            ax.scatter(r["x"], r["y"], s=5, color=c, alpha=0.25 if r["n"] > 600 else 0.6, lw=0)
            m = [q for q in r["medians"] if q["n"] >= 10]
            mid = [q["from"] if q["to"] is None or view.get("classed") else math.sqrt(q["from"] * q["to"]) if view.get("logx") else (q["from"] + q["to"]) / 2 for q in m]
            ax.plot(mid, [q["median"] for q in m], "ko-", ms=4)
            ax.vlines(mid, [q["ci"][0] for q in m], [q["ci"][1] for q in m], color="k", lw=1)
            ax.set_xscale("log" if view.get("logx") else "linear")
            ax.set_yscale("log" if view.get("log") else "linear")
        elif kind == "map":
            land = json.loads(Path(view["land"]).read_text())["land"] if view.get("land") else None
            r, g = density(d, info, q, view.get("smooth", 1.5), land)
            edges = [0, *view["limits"], 1e300]
            tone = plt.get_cmap("Blues")(np.linspace(0.2, 1, len(edges) - 1))
            shown = np.where(r > 0, np.searchsorted(view["limits"], np.nan_to_num(r), "right"), np.nan)
            ax.imshow(shown, origin="lower", extent=[g["x0"], g["x0"] + g["nx"] * g["cell"], g["y0"], g["y0"] + g["ny"] * g["cell"]], cmap=plt.matplotlib.colors.ListedColormap(tone), vmin=-0.5, vmax=len(tone) - 0.5)
            for i, t in enumerate(tone):
                ax.plot([], [], "s", color=t, label=f"up to {edges[i + 1]:g}" if i < len(tone) - 1 else f"{edges[i]:g} and more")
            ax.legend(fontsize=7, frameon=False, loc="lower left")
            ax.set_axis_off()
        out.append(r)
    ax.set(xlabel=view.get("xlabel", ""), ylabel=view.get("ylabel", ""))
    if two:
        ax.legend(frameon=False)
    fig.suptitle(view.get("title", ""), fontsize=10, x=0.01, ha="left")
    fig.text(0.01, -0.01, view.get("caption", ""), fontsize=6.5, va="top", wrap=True)
    fig.savefig(view.get("file", "figure.pdf"), bbox_inches="tight")
    return out


def tell(kind, r):
    """Prints the numbers behind a figure."""
    if kind == "years":
        print(f"mean {r['mean']:.4g} a year, 95% interval {r['lo']:.4g} to {r['hi']:.4g} from {r['used']} complete years")
        if "trend" in r:
            t = r["trend"]
            print(f"Sen's slope {t['slope']:.4g} a year ({t['lo']:.4g} to {t['hi']:.4g}), Mann-Kendall p = {t['p']:.3g}")
        print(pd.DataFrame({"year": r["years"], "value": r["value"]}).to_string(index=False))
    elif kind == "months":
        print(r.round(3).to_string(index=False))
    elif kind == "hours":
        print(pd.DataFrame({"hour": range(24), "count": r}).to_string(index=False))
    elif kind in ("histogram", "curve"):
        print(f"n = {r['n']}, mean {r['mean']:.5g}, standard deviation {r['sd']:.5g}")
        print(pd.DataFrame(r["quantiles"], columns=["share below", "value", "95% from", "to"]).to_string(index=False))
    elif kind == "joint":
        print(f"n = {r['n']}, Spearman's rho {r['rank']['rho']:.3f} ({r['rank']['lo']:.3f} to {r['rank']['hi']:.3f})")
        print(pd.DataFrame(r["medians"]).to_string(index=False))


def run(queries, view, folder="hazard-tables", home=SITE):
    """Asks the questions, draws the figure, prints the numbers."""
    picked, infos = [], []
    for q in queries:
        d, info = load(q["data"], folder, home, q.get("sha256"))
        picked.append(select(d, info, q))
        infos.append(info)
        print(f"{info['title']}: {len(picked[-1])} of {len(d)} {info['many']}")
    if view.get("land") and not Path(view["land"]).exists():
        Path(view["land"]).write_bytes(urllib.request.urlopen(home + "datasets/tables/us-grid.json", timeout=120).read() if "://" in str(home) else (Path(home) / "datasets/tables/us-grid.json").read_bytes())
    for r in draw(picked, infos, queries, view):
        tell(view["kind"], r)
    return picked
