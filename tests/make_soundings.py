"""
Balloon soundings with the answers of MetPy -> tests/soundings.json, for tests/test_thermo.py

    pip install metpy requests; python tests/make_soundings.py      # only when the list below changes; the tests do not need MetPy

Outbreak days, quiet days, mountains, sea, winter, and old soundings with few levels.
"""
import csv
import io
import json
import time
import warnings
from pathlib import Path

import metpy
import metpy.calc as mp
import numpy as np
import requests
from metpy.units import units

LIST = [("KOUN", "2013-05-20T12:00"), ("KOUN", "1999-05-04T00:00"), ("KBMX", "2011-04-27T18:00"), ("KSGF", "2011-05-23T00:00"), ("KDDC", "2007-05-05T00:00"), ("KOUN", "2013-06-01T00:00"), ("KILX", "2013-11-17T12:00"), ("KBNA", "2021-12-11T00:00"), ("KTOP", "1966-06-09T00:00"),
        ("KDNR", "2018-06-19T00:00"), ("CWSE", "1987-08-01T00:00"), ("KKEY", "2019-08-10T00:00"), ("KABQ", "2014-07-15T00:00"), ("KBUF", "2014-11-18T12:00"), ("KDVN", "2020-08-10T12:00"), ("KFWD", "2015-12-27T00:00")]
IOWA = "https://mesonet.agron.iastate.edu/cgi-bin/request/raob.py"


def levels(text):
    """The rows of one sounding as the page reads them: hPa, m, °C, °C, m/s, m/s."""
    out = []
    for r in csv.DictReader(io.StringIO(text)):
        n = {k: None if r[k] in ("M", "") else float(r[k]) for k in ("pressure_mb", "height_m", "tmpc", "dwpc", "drct", "speed_kts")}
        kt, a = n["speed_kts"], n["drct"]
        windy = kt is not None and a is not None
        out.append({"p": n["pressure_mb"], "z": n["height_m"], "t": n["tmpc"], "d": n["dwpc"], "u": round(-kt * 0.514444 * np.sin(np.radians(a)), 4) if windy else None, "v": round(-kt * 0.514444 * np.cos(np.radians(a)), 4) if windy else None, "ground": r["levelcode"] == "9"})
    return out


def answers(s):
    g = next((q for q in s if q["ground"]), None) or max((q for q in s if q["t"] is not None and q["d"] is not None), key=lambda q: q["p"])      # old ones do not name the ground
    rest = sorted((q for q in s if q["p"] < g["p"] and q["z"] is not None and q["z"] > g["z"]), key=lambda q: -q["p"])
    wet = [g] + [{**q, "d": q["t"] - 35 if q["d"] is None else q["d"]} for q in rest if q["t"] is not None]      # high up the dewpoint is often missing; then the air counts as very dry, or the column would end there
    wet = [q for i, q in enumerate(wet) if i == 0 or q["p"] < wet[i - 1]["p"]]
    p, t, d = (np.array([q[k] for q in wet]) * u for k, u in (("p", units.hPa), ("t", units.degC), ("d", units.degC)))
    out = {}
    for name, f in (("surface", mp.surface_based_cape_cin), ("mixed", lambda *a: mp.mixed_layer_cape_cin(*a, depth=100 * units.hPa)), ("unstable", mp.most_unstable_cape_cin)):
        cape, cin = f(p, t, d)
        out[name] = [float(cape.m), float(cin.m)]
    fine = np.unique(np.r_[p.m, np.arange(np.ceil(p.m[-1] / 5) * 5, p.m[0], 5)])[::-1]              # MetPy integrates from level to level, so with few levels it needs steps in between
    x, lx = np.log(p.m[::-1]), np.log(fine)
    tf, df = (np.interp(lx, x, q.m[::-1]) * units.degC for q in (t, d))
    for name, f in (("surface_fine", mp.surface_based_cape_cin), ("mixed_fine", lambda *a: mp.mixed_layer_cape_cin(*a, depth=100 * units.hPa)), ("unstable_fine", mp.most_unstable_cape_cin)):
        out[name] = [float(q.m) for q in f(fine * units.hPa, tf, df)]
    lp, lt = mp.lcl(p[0], t[0], d[0])
    out["lcl"] = [float(lp.m_as("hPa")), float(lt.m_as("degC"))]
    w = [q for q in [g] + rest if q["u"] is not None]
    w = [q for i, q in enumerate(w) if i == 0 or q["z"] > w[i - 1]["z"]]
    z, u, v = (np.array([q[k] - (g["z"] if k == "z" else 0) for q in w]) * a for k, a in (("z", units.m), ("u", units("m/s")), ("v", units("m/s"))))
    pw = np.array([q["p"] for q in w]) * units.hPa
    if len(w) < 5:                                                     # no wind in this one
        return {**out, **dict.fromkeys(("shear1", "shear6", "srh1", "srh3", "right", "mean"))}
    for name, top in (("shear1", 1000), ("shear6", 6000)):
        a, b = mp.bulk_shear(pw, u, v, height=z, depth=top * units.m)
        out[name] = float(np.hypot(a.m, b.m))
    for name, top in (("srh1", 1000), ("srh3", 3000)):
        out[name] = float(mp.storm_relative_helicity(z, u, v, depth=top * units.m, storm_u=10 * units("m/s"), storm_v=5 * units("m/s"))[2].m)      # for a storm that moves with 10 and 5 m/s
    right, _, mean = mp.bunkers_storm_motion(pw, u, v, z)
    out["right"], out["mean"] = [float(q.m) for q in right], [float(q.m) for q in mean]
    return out


if __name__ == "__main__":
    warnings.filterwarnings("ignore")
    made = []
    for station, when in LIST:
        day = np.datetime64(when)
        for _ in range(4):
            r = requests.get(IOWA, params={"station": station, "sts": when + "Z", "ets": str(day + np.timedelta64(1, "h")) + "Z"}, headers={"User-Agent": "natural-hazards-record research script"}, timeout=60)
            if r.status_code == 200:
                break
            time.sleep(2)
        s = levels(r.text)
        if len(s) < 10:
            print(station, when, "nothing")
            continue
        a = answers(s)
        made.append({"station": station, "time": when, "levels": [[q["p"], q["z"], q["t"], q["d"], q["u"], q["v"], int(q["ground"])] for q in s], "metpy": {k: [round(x, 2) for x in v] if isinstance(v, list) else (None if v is None else round(v, 2)) for k, v in a.items()}})
        print(station, when, len(s), "levels", made[-1]["metpy"])
    Path(__file__).with_name("soundings.json").write_text(json.dumps({"metpy": metpy.__version__, "source": "Iowa Environmental Mesonet, RAOB archive", "soundings": made}, separators=(",", ":")))
