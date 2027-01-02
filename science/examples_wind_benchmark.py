"""
Writes and runs the example notebook of the benchmark -> datasets/tornado-wind-benchmark/examples/benchmark_examples.ipynb

    pip install matplotlib nbformat nbclient ipykernel
    python science/examples_wind_benchmark.py
"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from science.examples_us_tornado import run                                                # noqa: E402

CELLS = [
    """# Testing a model of tornado wind

Needs Python with numpy, pandas, pyarrow and matplotlib, and `benchmark_score.py` (folder `science/` of the repository, `code/science/` of the package).""",
    '''import sys
from pathlib import Path
import numpy as np
import pandas as pd
import matplotlib.pyplot as plt

for folder in ("../../../science", "../code/science", "."):
    sys.path.append(folder)
import benchmark_score as S
here = Path("../data")                       # beside the notebook, else from the website
data = S.load(here if here.exists() else None)
minutes = pd.read_parquet(f"{here if here.exists() else S.SITE}/minutes.parquet")
T = data["tornadoes"]
print(len(T), "tornadoes,", T["split"].value_counts().to_dict())''',
    """## 1. A tornado passes an instrument

Vichy, Missouri, 15 April 2023, rated EF2. The instruments of the airport stood about 200 m right of the track, inside the path. Gray: what the website's model gives for that place, if the track is right, and if it is 100 m off to either side. The model knows nothing of this record. Its time is shifted so that the strongest gusts meet, because the time of the passage is only known to some minutes.""",
    '''p = data["stations"].query("station == 'VIH' and closest_utc.dt.year == 2023").iloc[0]
m = minutes[(minutes["tornado_id"] == p["tornado_id"]) & (minutes["station"] == "VIH") & minutes["minute"].between(-20, 20)]
t = S.known(T.set_index("tornado_id").loc[p["tornado_id"]])
wind, pressure = S.vortex()(t)
a, b, x = S.passing(wind, p["left_m"] + np.array([-100, 0, 100]), 20000)
v, minute = np.hypot(a, b), -x / t["forward_ms"] / 60 + p["gust_minute"]
fig, ax = plt.subplots(figsize=(8, 3.8))
ax.fill_between(minute, v.min(1), v.max(1), color="0.85", label="model, track up to 100 m off"); ax.plot(minute, v[:, 1], color="0.5", label="model")
ax.plot(m["minute"], m["gust_ms"], "o-", ms=3, label="measured: strongest gust of each minute"); ax.plot(m["minute"], m["wind_ms"], label="measured: mean of two minutes")
ax.set(xlim=(-20, 20), ylim=0, xlabel="minutes from the closest approach", ylabel="m/s", title=f"{p['name'].title()}, {p['closest_utc']:%d %B %Y}"); ax.legend(frameon=False, fontsize=8); ax.grid(alpha=0.3)
plt.show()''',
    """Gaps in the line are minutes without a record. Before and after the tornado the wind of the storm is stronger than the model: a parametric vortex has no storm around it.

## 2. Which way did the trees fall?

Angle between the fall and the motion of the tornado, for uprooted and snapped trees. Zero: with the motion. Positive: to the left of it.""",
    '''d = data["directions"].query("use == 'score'").merge(T[["tornado_id", "rating"]], on="tornado_id")
fig, axes = plt.subplots(2, 2, figsize=(8, 5), sharex=True)
for row, (name, k) in zip(axes, {"EF0 and EF1": d["rating"] <= 1, "EF3 and more": d["rating"] >= 3}.items()):
    for ax, (side, q) in zip(row, {"left of the track": d["left_m"] > 20, "right of the track": d["left_m"] < -20}.items()):
        v = d.loc[k & q, "lean_deg"]
        ax.hist(v, bins=np.arange(-180, 181, 22.5), weights=np.full(len(v), 100 / len(v))); ax.axvline(0, color="k", lw=0.8)
        ax.set(title=f"{name}, {side}: {len(v)} trees", xticks=[-180, -90, 0, 90, 180], ylim=(0, 35)); ax.title.set_fontsize(9); ax.grid(alpha=0.3, axis="y")
for ax in axes[1]: ax.set_xlabel("degrees to the left of the motion")
for ax in axes[:, 0]: ax.set_ylabel("% of trees")
plt.tight_layout(); plt.show()''',
    """In weak tornadoes trees on both sides fall with the motion and somewhat to the left. In strong ones the left side is different: trees there fall to all sides, many against the motion, as one expects of a strong vortex.

## 3. Score your own model

`development` is for choosing and tuning, `test` for the final score, once. Here is how the inflow angle of 60 degrees was chosen: only with the development half.""",
    '''rows = []
for inflow in (0, 15, 30, 45, 60, 75):
    r = S.score(S.vortex("rankine", inflow, 0.8), data, "development")["directions"]
    rows.append([inflow, *r["mean_cosine"], r["mean_cosine_ef3_up"][0]])
plain = S.score(S.straight, data, "development")["directions"]
q = np.array(rows)
fig, ax = plt.subplots(figsize=(7, 3.4))
ax.plot(q[:, 0], q[:, 1], "o-", label="all tornadoes"); ax.plot(q[:, 0], q[:, 4], "s-", label="EF3 and more")
ax.axhline(plain["mean_cosine"][0], color="C0", ls=":"); ax.axhline(plain["mean_cosine_ef3_up"][0], color="C1", ls=":")
ax.set(xlabel="inflow angle of the model, degrees", ylabel="mean cosine of the error", title="Development half. Dotted: plain wind without a vortex"); ax.legend(frameon=False); ax.grid(alpha=0.3)
plt.show()''',
    """And the final score with the test half, compared tornado by tornado with the plain wind:""",
    '''mine, plain = S.score(S.vortex("rankine", 60, 0.8), data), S.score(S.straight, data)
for name, ratings in {"all": range(6), "EF0 and EF1": (0, 1), "EF2": (2,), "EF3 and more": (3, 4, 5)}.items():
    n, (d_, lo, hi) = S.better(mine, plain, ratings)
    print(f"{name:13s} {n:4d} tornadoes: vortex minus plain wind {d_:+.3f} (95%: {lo:+.3f} to {hi:+.3f})")
print("\\ninside the path, measured and model, m/s:")
pd.DataFrame(mine["stations"]["single"], columns=["instrument and day", "measured", "model", "lowest", "highest"])'''
]

if __name__ == "__main__":
    run(CELLS, Path(__file__).resolve().parent.parent / "datasets" / "tornado-wind-benchmark" / "examples", "benchmark_examples.ipynb")
