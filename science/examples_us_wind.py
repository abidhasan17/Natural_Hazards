"""
Writes and runs the example notebook of the thunderstorm wind reports -> datasets/us-thunderstorm-wind/examples/wind_examples.ipynb

    pip install matplotlib nbformat nbclient ipykernel
    python science/examples_us_wind.py
"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from science.examples_us_tornado import run                                                # noqa: E402

CELLS = [
    """# Four questions to the thunderstorm wind reports

Needs Python with pandas, pyarrow and matplotlib. Most speeds in this database are **guesses of people**, not measurements. The column `speed_kind` says which is which.""",
    '''from pathlib import Path
import numpy as np
import pandas as pd
import matplotlib.pyplot as plt

here = Path("../data")                       # beside the notebook, else from the website
base = str(here) if here.exists() else "https://abidhasan17.github.io/Natural_Hazards/datasets/us-thunderstorm-wind/data"
d = pd.read_parquet(f"{base}/reports.parquet")
d["year"] = d["begin_utc"].dt.year
print(f"{len(d):,} reports, {d['begin_utc'].min().date()} to {d['begin_utc'].max().date()}")
d["speed_kind"].value_counts()''',
    """## 1. Reports a year

The rise is people, telephones, spotters, and the wish to verify warnings. It is not wind. Measured gusts rise too, because more instruments are read.""",
    '''k = d["year"].between(1955, 2025)
measured = d["speed_kind"].eq("measured gust") & d["speed_kt"].ge(50)
fig, ax = plt.subplots(figsize=(8, 3.6))
ax.plot(d[k].groupby("year").size(), label="all reports")
ax.plot(d[k & measured & d["year"].ge(2006)].groupby("year").size(), label="measured gusts of 50 kt or more, since 2006")
ax.set(ylabel="reports a year", title="Thunderstorm wind reports, SPC list and Storm Events, paired"); ax.legend(frameon=False); ax.grid(alpha=0.3); ax.set_ylim(0)
plt.show()''',
    """## 2. Guessed and measured speeds are two different things

People like round numbers, and 50 or 52 knots (the limit for a warning) are often entered for damage. The instruments know nothing of that. (Nothing falls on 65, 73 or 80 mph, because speeds are kept in whole knots.)""",
    '''k = d["year"].ge(2006) & d["speed_kt"].between(50, 90)
mph = (d["speed_kt"] * 1.150779).round()
fig, axes = plt.subplots(2, 1, figsize=(8, 4.8), sharex=True)
for ax, kind in zip(axes, ("estimated gust", "measured gust")):
    v = mph[k & d["speed_kind"].eq(kind)]
    ax.hist(v, bins=np.arange(57.5, 104.5), weights=np.full(len(v), 100 / len(v)), rwidth=0.9)
    ax.set(ylabel="% of reports", title=f"{kind}, {len(v):,} reports since 2006"); ax.grid(alpha=0.3, axis="y")
axes[1].set_xlabel("gust, mph")
plt.tight_layout(); plt.show()''',
    """## 3. Where is a gust measured at all?

Share of measured gusts among all reports of 50 knots or more since 2006, by state. A map of reports is therefore also a map of instruments and of habits.""",
    '''k = d["year"].ge(2006) & d["speed_kt"].ge(50)
s = d[k].assign(measured=measured).groupby("state")["measured"].agg(["size", "mean"])
s = s[s["size"] >= 500].sort_values("mean")
s.columns = ["reports", "share measured"]
pd.concat([s.head(5), s.tail(5)]).assign(**{"share measured": lambda q: (100 * q["share measured"]).round(1).astype(str) + "%"})''',
    """## 4. A clean selection of measured gusts

One report each, no tropical cyclone, no tornado within 5 km, no speed above 100 knots that nobody has looked at. How often is a severe gust at least so strong?

This is **not** an extreme value analysis: nobody reads every instrument every day, and the instruments change from year to year.""",
    '''flag = lambda code: d["flags"].str.split().map(lambda f: code in f)
clean = measured & d["year"].between(2006, 2025) & ~d["repeats"] & ~flag("N1") & ~flag("N2") & ~flag("V4")
v = np.sort(d.loc[clean, "speed_mph"].to_numpy())
share = pd.Series({f"{m} mph": 100 * (v >= m - 0.5).mean() for m in (58, 65, 75, 85, 100)}).round(2)
fig, ax = plt.subplots(figsize=(8, 3.6))
ax.step(v, 1 - np.arange(len(v)) / len(v), where="pre")
ax.set(yscale="log", xlabel="measured gust, mph", ylabel="share at least so strong", title=f"{len(v):,} measured gusts of 50 kt or more, 2006 to 2025"); ax.grid(alpha=0.3, which="both")
plt.show()
print("of 100 such gusts reach at least")
share'''
]

if __name__ == "__main__":
    run(CELLS, Path(__file__).resolve().parent.parent / "datasets" / "us-thunderstorm-wind" / "examples", "wind_examples.ipynb")
