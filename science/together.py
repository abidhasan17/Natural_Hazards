"""
Do two hazards come together more often than by chance? The same question and the same numbers as the page on compound hazards.

    python together.py                       # asks QUESTION below

Needs numpy, pandas and pyarrow. A case is a county and a day with hazard A. Seen: cases with hazard B in the same county from `first` to
`last` days after that day. Usual: how many would have it, by the same county and calendar day in the other years. Their ratio is an
association, not a cause. The interval draws whole years again 2,000 times.
"""
import urllib.request
from pathlib import Path

import numpy as np
import pandas as pd

SITE = "https://abidhasan17.github.io/Natural_Hazards/"
HAZARDS = ["tornado", "thunderstorm wind", "large hail", "flash flood", "flood", "high wind", "tropical cyclone", "coastal flood", "ice storm", "snow storm", "wildfire", "heat"]
DAY0 = pd.Timestamp("1996-01-01")


def load(folder="hazard-tables", home=SITE):
    path = Path(folder) / "county_days.parquet"
    if not path.exists():
        path.parent.mkdir(parents=True, exist_ok=True)
        source = "datasets/compound/data/county_days.parquet"
        path.write_bytes(urllib.request.urlopen(home + source, timeout=180).read() if "://" in str(home) else (Path(home) / source).read_bytes())
    return pd.read_parquet(path)


def ask(t, q):
    """q: {"a", "b": names of hazards, "first", "last": days, "from", "to": years, "months": list or None, "states": FIPS codes of states or None}"""
    y0, y1 = q.get("from", 1996), q.get("to", 2025)
    n = y1 - y0 + 1
    days = (pd.Timestamp("2025-12-31") - DAY0).days + 1
    t = t.assign(date=DAY0 + pd.to_timedelta(t["day"], unit="D"))
    a = t[(t["hazards"].to_numpy() >> HAZARDS.index(q["a"]) & 1).astype(bool) & t["date"].dt.year.between(y0, y1)]
    if q.get("months"):
        a = a[a["date"].dt.month.isin(q["months"])]
    if q.get("states"):
        a = a[(a["fips"] // 1000).isin(q["states"])]
    b = t[(t["hazards"].to_numpy() >> HAZARDS.index(q["b"]) & 1).astype(bool)]
    there = {f: np.sort(g.to_numpy()) for f, g in b.groupby("fips")["day"]}
    none = np.array([], int)

    def near(f, d):
        """Is there a day with B in the window around d?"""
        v, low, high = there.get(f, none), max(0, d + q["first"]), min(days - 1, d + q["last"])
        k = np.searchsorted(v, low)
        return high >= low and k < len(v) and v[k] <= high
    seen, usual, cases = np.zeros(n), np.zeros(n), np.zeros(n)
    for f, d, when in zip(a["fips"].to_numpy(), a["day"].to_numpy(), a["date"]):
        y, month, day = when.year, when.month, min(when.day, 28) if when.month == 2 else when.day       # 29 February counts as the 28th
        other = [near(f, (pd.Timestamp(z, month, day) - DAY0).days) for z in range(y0, y1 + 1) if z != y]
        cases[y - y0] += 1
        seen[y - y0] += near(f, d)
        usual[y - y0] += np.mean(other)
    x, pick = 1, np.empty(2000 * n, int)
    for k in range(len(pick)):                                         # generator of Park and Miller (1988)
        x = 16807 * x % 2147483647
        pick[k] = int(x / 2147483647 * n)
    pick = pick.reshape(2000, n)
    s, u = seen[pick].sum(1), usual[pick].sum(1)
    lo, hi = np.quantile(s[u > 0] / u[u > 0], [0.025, 0.975]) if (u > 0).any() else (np.nan, np.nan)
    return {"n": int(cases.sum()), "seen": int(seen.sum()), "usual": usual.sum(), "ratio": seen.sum() / usual.sum() if usual.sum() else np.nan, "lo": lo, "hi": hi}


QUESTION = {"a": "tornado", "b": "flash flood", "first": -1, "last": 1, "from": 1996, "to": 2025, "months": None, "states": None}

if __name__ == "__main__":
    r = ask(load(), QUESTION)
    print(f"Of {r['n']:,} county-days with {QUESTION['a']}, {r['seen']:,} had {QUESTION['b']} in the same county from {QUESTION['first']} to {QUESTION['last']} days after.")
    print(f"Usual for these counties and days: {r['usual']:,.0f}. So {r['ratio']:.1f} times as often (95%: {r['lo']:.1f} to {r['hi']:.1f}).")
