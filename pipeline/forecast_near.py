"""
What the record holds near every place of the mainland, for the forecast page -> data/forecast-near.json

    python pipeline/forecast_near.py          # after winds.py and tornadoes.py

One entry for each quarter of a degree: days with severe thunderstorm wind within 25 miles (20 years, by month), the
strongest measured gust, and the strongest tornado since 1950, with the links to their pages.
"""
import json

import numpy as np

from common import DATA, write_json
from forecast import AREAS, LEARNED, NEAR, grid

YEARS = range(2006, 2026)                                       # since 2006 the list says which gusts were measured


def main():
    shown = np.load(LEARNED)["mask_mainland"].astype(bool)
    lat, lon = (v[shown] for v in grid(*AREAS["mainland"], 0.25))
    cos = np.cos(np.radians(lat))
    near = lambda la, lo: np.hypot(lat[:, None] - la, (lon[:, None] - lo) * cos[:, None]) * 111.195 <= NEAR
    months, gust, when = np.zeros((12, len(lat)), int), np.zeros(len(lat), int), np.zeros(len(lat), int)
    for y in YEARS:
        for day, page in json.loads((DATA / "storm-winds" / f"{y}.json").read_text()).items():
            r = np.array([q[1:5] for q in page.get("r", [])], float)
            if not len(r) or not day[:8].isdigit():
                continue
            spots = np.unique(np.round(r[:, :2] / 5) * 5, axis=0) / 100          # within 3 km is the same place here
            months[int(day[4:6]) - 1] += near(spots[:, 0], spots[:, 1]).any(axis=1)
            m = r[r[:, 3] == 2]
            if len(m):
                hit = near(m[:, 0] / 100, m[:, 1] / 100)
                top = np.where(hit, m[:, 2], 0).max(axis=1).astype(int)
                new = top > gust
                gust[new], when[new] = top[new], int(day[:8])
    t = json.loads((DATA / "tornadoes.json").read_text())
    a, o, r, ids = np.array(t["a"]) / 1000, np.array(t["o"]) / 1000, np.array([-1 if c == "u" else int(c) for c in t["r"]]), t["id"]
    b, p = a + np.array(t["da"]) / 1000, o + np.array(t["do"]) / 1000
    days = np.cumsum(t["t"]) // 1440                                # since 1 January 1950
    count, best, which = np.zeros(len(lat), int), np.full(len(lat), -1), np.zeros(len(lat), int)
    for c in range(len(lat)):
        box = np.flatnonzero((np.minimum(a, b) < lat[c] + 0.4) & (np.maximum(a, b) > lat[c] - 0.4) & (np.minimum(o, p) < lon[c] + 0.55) & (np.maximum(o, p) > lon[c] - 0.55))
        if not len(box):
            continue
        # distance from the place to the line between the two ends of each track, in km
        ax, ay, bx, by = (o[box] - lon[c]) * cos[c] * 111.195, (a[box] - lat[c]) * 111.195, (p[box] - lon[c]) * cos[c] * 111.195, (b[box] - lat[c]) * 111.195
        dx, dy = bx - ax, by - ay
        f = np.clip(-(ax * dx + ay * dy) / np.maximum(1e-9, dx * dx + dy * dy), 0, 1)
        hit = box[np.hypot(ax + f * dx, ay + f * dy) <= NEAR]
        count[c] = len(hit)
        if len(hit):
            best[c] = r[hit].max()
            which[c] = hit[r[hit] == best[c]][-1]                # the latest of the strongest
    slug = lambda i: str(ids[i]) if ids[i] > 0 else f"{-ids[i] // 10**6}n{-ids[i] % 10**6}"
    cell = np.flatnonzero(shown.ravel())
    write_json(DATA / "forecast-near.json", {"grid": [AREAS["mainland"][0], AREAS["mainland"][3], 0.25, shown.shape[1], shown.shape[0]], "years": [YEARS[0], YEARS[-1]], "through": t["through"],
               "cell": np.diff(cell, prepend=0).tolist(), "months": months.tolist(), "gust": gust.tolist(), "day": when.tolist(), "tornadoes": count.tolist(), "strongest": best.tolist(), "which": [slug(i) if n else 0 for i, n in zip(which, count)], "on": [int(days[i]) if n else 0 for i, n in zip(which, count)]})
    print(len(cell), "places;", "most days a year", months.sum(axis=0).max() / len(YEARS), "strongest gust", gust.max(), "most tornadoes", count.max(), round((DATA / "forecast-near.json").stat().st_size / 1e6, 2), "MB")


if __name__ == "__main__":
    main()
