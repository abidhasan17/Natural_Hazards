"""
Consumer prices in the United States, to compare losses of different years -> science/cpi.csv and assets/js/prices.js

    python pipeline/prices.py

CPI-U, all items, U.S. city average, not seasonally adjusted, 1982-84 = 100 (Bureau of Labor Statistics, series CUUR0000SA0), read
through the open copy at github.com/datasets/cpi-us. A loss in prices of 2024 is the loss in dollars of the year times the mean index
of 2024 divided by the mean index of its year. Prices only: that there are more people and more things to lose today is not in it.
"""
import sys
from pathlib import Path

import pandas as pd

ROOT = Path(__file__).resolve().parent.parent
sys.path[:0] = [str(ROOT / "pipeline")]
from common import RAW, download                                                              # noqa: E402

URL, TO = "https://raw.githubusercontent.com/datasets/cpi-us/main/data/cpiai.csv", 2024
KNOWN = {1913: 9.9, 1950: 24.1, 1980: 82.4, 2000: 172.2, 2010: 218.056, 2020: 258.811, 2024: 313.689}           # annual means as the bureau publishes them


def read():
    d = pd.read_csv(download(URL, RAW / "cpi" / "cpiai.csv"))
    y = d.groupby(d["Date"].str[:4].astype(int))["Index"].agg(["mean", "size"])
    for year, v in KNOWN.items():
        assert abs(y.loc[year, "mean"] - v) < 0.06, (year, y.loc[year, "mean"], v)
    return y


if __name__ == "__main__":
    y = read()
    y.rename(columns={"mean": "cpi_u", "size": "months"}).round(3).rename_axis("year").to_csv(ROOT / "science" / "cpi.csv")
    few = {int(k): int(n) for k, n in y["size"].items() if n < 12}
    (ROOT / "assets" / "js" / "prices.js").write_text(f"""// Losses of different years in the same prices. Written by pipeline/prices.py: CPI-U, all items, yearly means, Bureau of Labor Statistics.
// Prices only: that there are more people and more things to lose today is not in it.

import {{ money }} from "./state.js";

export const PRICES = {TO};
const FIRST = {y.index[0]}, CPI = [{", ".join(f"{v:.3f}".rstrip("0").rstrip(".") for v in y["mean"])}];
/** Dollars of a year in prices of {TO}, or NaN before {y.index[0]} and after the last year. */
export const inPrices = (usd, year) => usd * CPI[PRICES - FIRST] / (CPI[year - FIRST] ?? NaN);
/** " $1.2 billion in {TO} prices" for a sentence, or "" where it says nothing new. */
export const thenToday = (usd, year) => {{ const v = inPrices(usd, year); return v > 0 && year !== PRICES ? `${{money(v)}} in ${{PRICES}} prices` : ""; }};
""", encoding="utf-8")
    print(f"{len(y)} years, {y.index[0]} to {y.index[-1]}; not whole: {few}; one dollar of 1974 is {y.loc[TO, 'mean'] / y.loc[1974, 'mean']:.2f} dollars of {TO}")
