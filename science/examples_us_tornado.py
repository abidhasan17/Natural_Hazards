"""
Writes and runs the example notebook of the tornado database -> datasets/us-tornado/examples/tornado_examples.ipynb

    pip install matplotlib nbformat nbclient ipykernel
    python science/examples_us_tornado.py
"""
from pathlib import Path

import nbformat
from nbclient import NotebookClient

OUT = Path(__file__).resolve().parent.parent / "datasets" / "us-tornado" / "examples"
CELLS = [
    """# Three questions to the tornado database

Needs Python with pandas, pyarrow and matplotlib. Winds and ratings in this database are **judgments from damage**, not measurements.""",
    '''from pathlib import Path
import numpy as np
import pandas as pd
import matplotlib.pyplot as plt

here = Path("../data")                       # beside the notebook, else from the website
base = str(here) if here.exists() else "https://abidhasan17.github.io/Natural_Hazards/datasets/us-tornado/data"
t = pd.read_parquet(f"{base}/tornadoes.parquet")
t["year"] = t["begin_utc"].dt.year
flag = lambda code: t["flags"].str.split().map(lambda f: code in f)
print(len(t), "tornadoes,", t["begin_utc"].min().date(), "to", t["begin_utc"].max().date())''',
    """## 1. Tornadoes a year

More weak tornadoes are found today than in 1950: more people, phones, radar. That is why the two lines part. The lower one has no rise before the 2000s. It is higher in several recent years, and this chart alone cannot say whether that is the weather, better surveys, or the EF scale that began in 2007. Do not read a trend in tornadoes from a trend in reports.""",
    '''per_year = lambda k: t[k & t["year"].between(1954, 2025)].groupby("year").size()
fig, ax = plt.subplots(figsize=(8, 3.6))
ax.plot(per_year(t["year"] > 0), label="all reports")
ax.plot(per_year(t["rating"].ge(1).fillna(False) & ~flag("R2")), label="rated F/EF1 or stronger, without ratings estimated in 2016")
ax.set(ylabel="tornadoes a year", title=f"SPC list and Storm Events, joined: {t['year'].between(1954, 2025).sum():,} tornadoes, 1954 to 2025"); ax.legend(frameon=False); ax.grid(alpha=0.3); ax.set_ylim(0)
plt.show()''',
    """## 2. How often is a path at least so wide?

Only since 2007, where the width is the greatest one and the rating is on the EF scale. The step-like lines come from offices rounding to 25, 50 and 100 yards.""",
    '''k = t["year"].ge(2007) & t["width_yd"].gt(0) & t["rating"].notna()
fig, ax = plt.subplots(figsize=(8, 3.8))
for r in range(5):
    w = np.sort(t.loc[k & t["rating"].eq(r).fillna(False), "width_yd"].to_numpy() * 0.9144)
    ax.step(w, 1 - np.arange(len(w)) / len(w), where="pre", label=f"EF{r} (n = {len(w):,})")
ax.set(xscale="log", yscale="log", xlabel="greatest width of the path, m", ylabel="share at least so wide", title="Width of tornado paths by rating, 2007 to 2026"); ax.legend(frameon=False); ax.grid(alpha=0.3, which="both")
plt.show()''',
    """## 3. How fast do they move?

Length over duration, for paths of a mile or more that lasted five minutes or more. Begin and end are estimates to the minute, so single speeds can be far off; the middle of many is sound. Flag L2 (length and positions contradict each other) and T3 (the two lists differ in time) are left out.""",
    '''k = t["year"].ge(2007) & t["length_mi"].ge(1) & t["duration_min"].ge(5) & t["rating"].notna() & ~flag("L2") & ~flag("T3")
d = t[k].assign(speed=lambda d: d["length_mi"] * 1609.344 / (d["duration_min"] * 60))
d = d[d["speed"] < 40]                       # faster than that is a wrong minute somewhere
table = d.groupby("rating")["speed"].describe(percentiles=[0.25, 0.5, 0.75])[["count", "25%", "50%", "75%"]].round(1)
table.columns = ["tornadoes", "quarter slower than, m/s", "median, m/s", "quarter faster than, m/s"]
table''',
    """## 4. Which joins should I not trust?

Every join of the two lists has a probability. These are the least certain ones that carry a text.""",
    '''cols = ["tornado_id", "begin_utc", "state", "county", "rating", "join", "join_probability", "maybe_same_as"]
t[t["join_probability"].lt(0.5)].sort_values("join_probability")[cols].head(8)'''
]


def run(cells, out, name):
    """Cells by turns text and code: written as a notebook, run from the folder it lies in, saved with its results."""
    nb = nbformat.v4.new_notebook(metadata={"kernelspec": {"name": "python3", "display_name": "Python 3", "language": "python"}})
    nb.cells = [nbformat.v4.new_code_cell(c) if i % 2 else nbformat.v4.new_markdown_cell(c) for i, c in enumerate(cells)]
    for i, c in enumerate(nb.cells):
        c["id"] = f"cell-{i}"
    NotebookClient(nb, timeout=180, resources={"metadata": {"path": str(out)}}).execute()
    for c in nb.cells:
        c.metadata.pop("execution", None)
    nbformat.write(nb, out / name)
    for c in nb.cells:
        for o in c.get("outputs", []):
            print(o.get("text") or o.get("data", {}).get("text/plain", "")[:900])


if __name__ == "__main__":
    run(CELLS, OUT, "tornado_examples.ipynb")
