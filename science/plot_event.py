"""
Draws an event from the files beside this one: python plot_event.py

Needs pandas and matplotlib. With MetPy (pip install metpy) the balloon is drawn as a skew-T diagram, without it over the height.
Wind near a tornado is not the wind of the tornado; see README.txt.
"""
import json
from pathlib import Path

import matplotlib.pyplot as plt
import pandas as pd

HERE = Path(__file__).resolve().parent
event = json.loads((HERE / "event.json").read_text(encoding="utf-8"))
begin, end = pd.Timestamp(event["begin_utc"]), pd.Timestamp(event["end_utc"])
BLUE, ORANGE = "#338ced", "#e76624"


def weather(d, title, name):
    """Wind, direction, temperature and pressure on one clock, with the time of the event in gray."""
    d = d.assign(utc=pd.to_datetime(d["utc"])).sort_values("utc")
    fig, ax = plt.subplots(4, 1, figsize=(7.2, 7.6), sharex=True, layout="constrained", height_ratios=[3, 1.2, 2, 1.5])
    ax[0].plot(d.utc, d.wind_kt, color=BLUE, label="mean wind")
    ax[0].plot(d.utc, d.gust_kt, color=ORANGE, label="gust", marker="." if len(d) < 60 else None, ls="none" if len(d) < 60 else "-")
    ax[0].set(ylabel="Wind, kt", ylim=(0, None), title=title)
    ax[0].legend(frameon=False, ncols=2)
    ax[1].plot(d.utc, d.direction_deg.where(d.wind_kt > 0), "k.", ms=3)
    ax[1].set(ylabel="From, °", ylim=(0, 360), yticks=[0, 90, 180, 270, 360])
    ax[2].plot(d.utc, d.temperature_c, color=ORANGE, label="temperature")
    ax[2].plot(d.utc, d.dewpoint_c, color=BLUE, label="dewpoint")
    ax[2].set(ylabel="°C")
    ax[2].legend(frameon=False, ncols=2)
    ax[3].plot(d.utc, d.pressure_hpa, color="k")
    ax[3].set(ylabel="Pressure, hPa", xlabel="UTC")
    for a in ax:
        a.axvspan(begin, max(end, begin + pd.Timedelta(minutes=1)), color="0.8", lw=0)
        a.grid(alpha=0.3)
        a.spines[["top", "right"]].set_visible(False)
    fig.savefig(HERE / name)
    print("drawn:", name)


def balloon(d):
    d = d.dropna(subset=["temperature_c"]).sort_values("pressure_hpa", ascending=False)
    try:
        import metpy.calc as mpcalc
        from metpy.plots import SkewT
        from metpy.units import units
    except ImportError:
        fig, ax = plt.subplots(figsize=(5.2, 6), layout="constrained")
        z = (d.height_m - d.height_m.iloc[0]) / 1000
        ax.plot(d.temperature_c, z, color=ORANGE, label="temperature")
        ax.plot(d.dewpoint_c, z, color=BLUE, label="dewpoint")
        ax.set(xlabel="°C", ylabel="Height above ground, km", ylim=(0, 16))
        ax.legend(frameon=False)
        ax.grid(alpha=0.3)
    else:
        fig = plt.figure(figsize=(6.4, 7))
        skew = SkewT(fig, rotation=45)
        p, t, td = d.pressure_hpa.to_numpy() * units.hPa, d.temperature_c.to_numpy() * units.degC, d.dewpoint_c.to_numpy() * units.degC
        skew.plot(p, t, color=ORANGE)
        skew.plot(p, td, color=BLUE)
        skew.plot(p, mpcalc.parcel_profile(p, t[0], td[0]).to("degC"), "k--", lw=1)
        skew.ax.set(ylim=(1050, 100), xlim=(-35, 40), xlabel="°C", ylabel="hPa")
    fig.savefig(HERE / "balloon.pdf")
    print("drawn: balloon.pdf")


if __name__ == "__main__":
    print(event["title"])
    done = set()
    for path in sorted(HERE.glob("airport_*.csv")):
        weather(pd.read_csv(path), f"{path.stem.removeprefix('airport_')}, one-minute data", f"{path.stem}.pdf")
        done.add(path.stem.removeprefix("airport_"))
    for code, d in pd.read_csv(HERE / "airports.csv", dtype={"airport": str}).groupby("airport", sort=False):
        if code not in done:
            weather(d, f"{code}, {d["name"].iloc[0]}, {d.distance_km.iloc[0]:.0f} km away", f"airport_{code}.pdf")
    if (HERE / "balloon.csv").exists():
        balloon(pd.read_csv(HERE / "balloon.csv"))
        print(pd.read_csv(HERE / "balloon_values.csv")[["what", "value", "unit"]].to_string(index=False))
