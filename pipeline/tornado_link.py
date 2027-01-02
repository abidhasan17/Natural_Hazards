"""
Put whole tornadoes back together.

NOAA Storm Events has one row per county. The Storm Prediction Center (SPC) list has one row per
tornado, better coordinates before 2007, and no text. link() joins the two:

  1. A row that says the same as an SPC line (minute, place, length, rating) is that tornado.
  2. The other rows are chained where one county's piece ends and the next begins.
  3. Chains are matched to SPC tornadoes on start, time, length, width, rating, deaths, injuries.
  4. Loose rows go to the tornado whose line they lie on, if its length still has room for them.
  5. Where tornadoes follow each other, pieces can end up with the wrong one. If one set of pieces meets the length, width,
     rating, dead and injured of a line exactly, and the present one does not, the line gets that set.

Years the SPC list does not cover yet use the chains alone.

link(..., scores=True) also gives how each row was joined and how good the second choice was. The joins are the same.
"""
import re
from concurrent.futures import ProcessPoolExecutor

import numpy as np
import pandas as pd

# Standard time of each zone in Storm Events, hours from UTC. GST is Guam, SST Samoa.
ZONE = {"AST": -4, "EST": -5, "CST": -6, "MST": -7, "PST": -8, "AKST": -9, "HST": -10, "SST": -11, "GST": 10, "GMT": 0}
KM = 111.2
# Storm Events numbers the territories in its own way; back to the usual FIPS codes.
TERRITORY = {99: 72, 96: 78, 98: 66, 97: 60}


def utc_offset(zone):
    """'CST-6', 'CST', 'EDT', 'AKST-9', 'GST10' -> hours from UTC. What is not a zone (UNK, CSC) counts as Central, as the SPC list does."""
    name = re.match(r"[A-Z]*", zone)[0]
    if name.endswith("DT"):
        return ZONE.get(name[:-2] + "ST", -6) + 1
    return ZONE.get(name, -6)


def tidy_rows(path):
    """Storm Events rows with numbers as numbers and times in UTC."""
    d = pd.read_parquet(path)
    num = {"year": "YEAR", "sf": "STATE_FIPS", "cf": "CZ_FIPS", "la": "BEGIN_LAT", "lo": "BEGIN_LON", "lb": "END_LAT", "lp": "END_LON",
           "len": "TOR_LENGTH", "wid": "TOR_WIDTH", "dead": "DEATHS_DIRECT", "hurt": "INJURIES_DIRECT"}
    for new, old in num.items():
        d[new] = pd.to_numeric(d[old], errors="coerce")
    d["sf"] = d["sf"].replace(TERRITORY)
    d["r"] = pd.to_numeric(d["TOR_F_SCALE"].str[-1:], errors="coerce")
    shift = pd.to_timedelta(d["CZ_TIMEZONE"].str.strip().map(utc_offset), unit="h")
    for new, old in (("b", "BEGIN_DATE_TIME"), ("e", "END_DATE_TIME")):
        t = pd.to_datetime(d[old], format="%d-%b-%y %H:%M:%S")
        t = t.where(t.dt.year <= d["year"] + 1, t - pd.DateOffset(years=100))      # two-digit years
        d[new] = t - shift
    odd = (d["e"] < d["b"]) | (d["e"] - d["b"] > pd.Timedelta(hours=6))
    d.loc[odd, "e"] = d.loc[odd, "b"]
    # Some positions have a wrong sign or a slip of a digit that puts them outside the country.
    for a, b in (("la", "lo"), ("lb", "lp")):
        off = ~(d[a].between(15, 72) & d[b].between(-180, -60))
        d.loc[off, [a, b]] = np.nan
    return d


def minutes(t):
    return t.to_numpy().astype("datetime64[s]").astype("f8") / 60


def km(a1, o1, a2, o2):
    return KM * np.hypot(a1 - a2, (o1 - o2) * np.cos(np.radians((a1 + a2) / 2)))


def chain(g):
    """Number the chains in one year's rows. Returns an array of chain numbers."""
    n = len(g)
    la, lo, lb, lp, r, L = (g[c].to_numpy() for c in ("la", "lo", "lb", "lp", "r", "len"))
    b, e = minutes(g["b"]), minutes(g["e"])
    county = (g["STATE_FIPS"] + "-" + g["CZ_FIPS"]).to_numpy()
    timed = g["year"].iloc[0] >= 1996                          # end times are real from here on
    links = []
    for i in range(n):
        if np.isnan(lb[i]):
            continue
        gap = km(lb[i], lp[i], la, lo)
        if timed:
            wait = np.abs(b - e[i])
            # Storm Events cuts a tornado only at county lines, so two rows of one county are two tornadoes.
            ok = (county != county[i]) & (((gap <= 1.0) & (wait <= 12)) | ((gap <= 7) & (wait <= 1) & (b > b[i])))
        else:
            wait = b - b[i]
            ok = (gap <= 2.6) & (wait >= 0) & (wait <= 35 + L[i] * 1.609 / 0.6) & ((r == r[i]) | np.isnan(r) | np.isnan(r[i]))
            wait = np.abs(wait - L[i] * 1.609 / 0.9) / 4
        ok[i] = False
        links += [(gap[j] + wait[j] / 6, i, j) for j in np.where(ok)[0]]
    after, before = {}, {}
    for _, i, j in sorted(links):
        k = j
        while k in after and k != i:
            k = after[k]
        if i not in after and j not in before and k != i:      # one follower each, no circles
            after[i], before[j] = j, i
    name = np.full(n, -1)
    for i in range(n):
        if i not in before:
            k = i
            while k is not None:
                name[k] = i
                k = after.get(k)
    return name


def soft(x, scale, most):
    return np.minimum(np.abs(x) / scale, most)


def twins(g, q):
    """Rows and SPC lines that say the same, one to one. Returns the line of every row, or -1."""
    gb, sb, own = minutes(g["b"]), minutes(q["b"]), np.full(len(g), -1)
    la, lo, length, r, sf, cf = (g[k].to_numpy("f8") for k in ("la", "lo", "len", "r", "sf", "cf"))
    hits = []
    for i, t in enumerate(q.itertuples()):
        k = np.where((np.abs(gb - sb[i]) <= 2) & (sf == t.stf) & (cf == t.f1) & (np.abs(length - t.len) <= 0.02 + 0.01 * t.len) & ((r == t.mag) | (np.isnan(r) & (t.mag < 0))))[0]
        hits += [(i, j) for j in k if km(la[j], lo[j], t.slat, t.slon) < 1]
    lines, rows = [i for i, _ in hits], [j for _, j in hits]
    for i, j in hits:
        if lines.count(i) == 1 and rows.count(j) == 1:
            own[j] = i
    return own


TERMS = ["begin_km", "begin_min", "length_mi", "width_yd", "rating_differs", "deaths", "injuries", "other_county"]      # what the cost of a join is made of


def match(g, q, scores=None):
    """
    Owner (row number in q) of every Storm Events row of one year, or -1.
    scores: a dictionary to fill with one entry for each row: how it was joined, the cost, and the best other tornado it could have gone to.
    """
    same, name = twins(g, q), np.arange(len(g))
    free = np.where(same < 0)[0]
    name[free] = free[chain(g.iloc[free].reset_index(drop=True))]      # a twin is a chain of its own
    g = g.assign(c=name)
    f = g.sort_values(["c", "b"]).groupby("c").agg(b=("b", "first"), la=("la", "first"), lo=("lo", "first"), len=("len", "sum"), wid=("wid", "max"),
                                                    r=("r", "max"), dead=("dead", "sum"), hurt=("hurt", "sum"), sf=("sf", "first"), cf=("cf", "first"))
    cb, sb = minutes(f["b"]), minutes(q["b"])
    place = {c: k for k, c in enumerate(f.index)}
    owner = {place[name[j]]: same[j] for j in np.where(same >= 0)[0]}
    used, room = set(owner.values()), q["len"].to_numpy(copy=True)
    for j, i in owner.items():
        room[i] -= f["len"].iloc[j]
    how = {j: ("same", 0.0) for j in owner}
    pairs, terms = [], {}
    la, lo, length, wid, rate, dead, hurt, sf, cf = (f[k].to_numpy("f8") for k in ("la", "lo", "len", "wid", "r", "dead", "hurt", "sf", "cf"))
    for i, t in enumerate(q.itertuples()):
        k = np.where(np.abs(cb - sb[i]) <= 1500)[0]             # candidates: chains within a day
        dt = cb[k] - sb[i]
        near = np.nan_to_num(km(la[k], lo[k], t.slat, t.slon), nan=30)
        county = (sf[k] == t.stf) & np.isin(cf[k], [t.f1, t.f2, t.f3, t.f4]) if t.ns == 1 else np.zeros(len(k), bool)
        ok = (np.abs(dt) <= 75) & ((near <= 25) | county) | county
        fail = (rate[k] != t.mag) & ~np.isnan(rate[k]) & (t.mag >= 0)
        cost = soft(near, 2, 6) + soft(dt, 6, 9) + soft(length[k] - t.len, 0.3 + 0.08 * t.len, 5) + soft(wid[k] - t.wid, 15 + 0.15 * t.wid, 3) \
            + 3 * fail + soft(dead[k] - t.fat, 1, 4) + soft(hurt[k] - t.inj, 1 + 0.2 * t.inj, 3) + 1.0 * ~county
        pairs += [(cost[j], i, k[j]) for j in np.where(ok & (cost < 17))[0]]
        if scores is not None:
            for j in np.where(ok & (cost < 17))[0]:
                c = k[j]
                terms[i, c] = (near[j], dt[j], length[c] - t.len, wid[c] - t.wid, int(fail[j]), dead[c] - t.fat, hurt[c] - t.inj, int(not county[j]))
    for _, i, j in sorted(pairs):
        if j not in owner and i not in used:
            owner[j] = i
            used.add(i)
            room[i] -= f["len"].iloc[j]
            how[j] = ("chain", float(_))
    # Loose pieces: on the line, or touching what the tornado already has, and short enough to fit.
    ends = {i: [(t.slat, t.slon), (t.elat, t.elon)] for i, t in enumerate(q.itertuples())}
    for j, i in owner.items():
        rows = g[g["c"] == f.index[j]]
        ends[i] += list(zip(rows["la"], rows["lo"])) + list(zip(rows["lb"], rows["lp"]))
    last = g.sort_values("b").groupby("c").last().to_dict("index")
    pieces, lines, long = f.to_dict("records"), q.to_dict("records"), q["len"].to_numpy()
    for reach in (3, 9, 30):
        for j in range(len(f)):
            if j in owner:
                continue
            p, z, best = pieces[j], last[f.index[j]], (1e9, None)
            for i in np.where((cb[j] - sb >= -15) & (cb[j] - sb <= 60 + long * 3))[0]:
                t = lines[i]
                if room[i] < p["len"] * 0.7 - 1.5 or (p["r"] > t["mag"] and t["mag"] >= 0):
                    continue
                if np.isnan(p["la"]):
                    gap = 5 if t["ns"] == 1 and p["sf"] == t["stf"] and p["cf"] in (t["f1"], t["f2"], t["f3"], t["f4"]) else 99
                else:
                    gap = min(km(p["la"], p["lo"], a, o) for a, o in ends[i] if a == a)
                    gap = min([gap] + [km(z["lb"], z["lp"], a, o) for a, o in ends[i][:1] if z["lb"] == z["lb"]])
                    gap = min(gap, off_line(p["la"], p["lo"], t))
                cost = gap + abs(cb[j] - sb[i]) / 40
                if gap <= reach and cost < best[0]:
                    best = (cost, i)
            if best[1] is not None:
                owner[j] = best[1]
                room[best[1]] -= p["len"]
                how[j] = ("piece", float(best[0]))
    if scores is not None:
        other = {}
        for cost, i, j in sorted(pairs):
            if owner.get(j) != i:
                other.setdefault(j, (float(cost), i))
        for c in f.index:
            j = place[c]
            kind, cost = how.get(j, ("none", np.nan))
            far, second = other.get(j, (np.nan, -1))
            scores[c] = (kind, cost, second, far, *terms.get((owner.get(j, -1), j), (np.nan,) * len(TERMS)))
        scores["chain"] = name
    own, touched = by_sums(g, q, np.array([owner.get(place[c], -1) for c in g["c"]]))
    if scores is not None:
        scores["sums"] = sorted(touched)
    return own


def by_sums(g, q, own, most=18):
    """
    The last step of match(): own is the line of every row, or -1. Returns it repaired, and which rows it touched.
    Only tornadoes that do not fit give or take pieces, and only when exactly one set of pieces fits.
    """
    own, gb, sb, lines = own.copy(), minutes(g["b"]), minutes(q["b"]), q.to_dict("records")
    la, lo, r, sf, cf = (g[k].to_numpy("f8") for k in ("la", "lo", "r", "sf", "cf"))
    length, wide, dead, hurt = (np.nan_to_num(g[k].to_numpy("f8")) for k in ("len", "wid", "dead", "hurt"))
    room = lambda t: 0.11 + 0.002 * t["len"]

    def fits(t, k):
        top = max((r[j] for j in k if r[j] == r[j]), default=np.nan)
        return abs(sum(length[j] for j in k) - t["len"]) <= room(t) and abs(max(wide[j] for j in k) - t["wid"]) <= 1 and sum(dead[j] for j in k) == t["fat"] and sum(hurt[j] for j in k) == t["inj"] and (top == t["mag"] or top != top or t["mag"] < 0)

    mine = {}
    for j in np.flatnonzero(own >= 0):
        mine.setdefault(int(own[j]), []).append(int(j))
    bad = [i for i, t in enumerate(lines) if i not in mine or not fits(t, mine[i])]
    touched, done = set(), set()
    while True:                                                  # a set that is taken can leave only one for a neighbor
        loose, found = np.flatnonzero((own < 0) | np.isin(own, bad)), []
        loose = loose[~np.isin(loose, list(touched))]
        for i in bad:
            t = lines[i]
            if i in done:
                continue
            k = loose[(gb[loose] - sb[i] >= -20) & (gb[loose] - sb[i] <= 60 + 4 * t["len"]) & (length[loose] <= t["len"] + room(t)) & (wide[loose] <= t["wid"] + 1) & ((t["mag"] < 0) | ~(r[loose] > t["mag"]))]
            gap = {int(j): off_line(la[j], lo[j], t) if la[j] == la[j] else 0 if sf[j] == t["stf"] and cf[j] in (t["f1"], t["f2"], t["f3"], t["f4"]) else 99 for j in k}
            k = sorted((j for j in gap if gap[j] <= 12), key=gap.get)[:most]
            k.sort(key=lambda j: -length[j])
            rest, sets = np.r_[np.cumsum(length[k][::-1])[::-1], 0] if k else np.zeros(1), []

            def grow(n, chosen, total):
                """All sets of pieces whose lengths add up. Stops where they cannot any more, or after the second that fits."""
                if len(sets) > 1 or total > t["len"] + room(t) or total + rest[n] < t["len"] - room(t):
                    return
                if n == len(k):
                    if chosen and fits(t, chosen):
                        sets.append(list(chosen))
                    return
                grow(n + 1, [*chosen, k[n]], total + length[k[n]])
                grow(n + 1, chosen, total)
            grow(0, [], 0.0)
            if len(sets) == 1 and (len(sets[0]) > 1 or (abs(gb[sets[0][0]] - sb[i]) <= 15 and km(la[sets[0][0]], lo[sets[0][0]], t["slat"], t["slon"]) <= 5)):
                found.append((-t["len"], i, sets[0]))
        if not found:
            break
        for _, i, k in sorted(found):
            if not touched & set(k):
                touched |= set(k)
                done.add(i)
                own[own == i] = -1
                own[k] = i
    return own, touched


def off_line(lat, lon, t):
    """km from a point to the straight line of an SPC tornado."""
    c = np.cos(np.radians(t["slat"]))
    ax, ay, dx, dy = t["slon"] * c, t["slat"], (t["elon"] - t["slon"]) * c, t["elat"] - t["slat"]
    n = dx * dx + dy * dy
    f = np.clip(((lon * c - ax) * dx + (lat - ay) * dy) / n, 0, 1) if n > 0 else 0.0
    return KM * np.hypot(lon * c - ax - f * dx, lat - ay - f * dy)


def doubles(rows):
    """
    {index of a row: number of the event it repeats}. Storm Events keeps some entries twice, the old version beside the corrected
    one. Only the corrected one finds its line in the SPC list; the other has no partner and begins at the same place and time.
    """
    out, held = {}, {y: g for y, g in rows[rows["om"] >= 0].groupby("year")}
    for w in rows[(rows["om"] < 0) & rows["la"].notna()].itertuples():
        g = held.get(w.year)
        if g is None:
            continue
        g = g[(g["b"] - w.b).abs() <= pd.Timedelta(minutes=2)]
        gap = km(w.la, w.lo, g["la"].to_numpy(), g["lo"].to_numpy())
        if len(gap) and np.nanmin(np.r_[gap, 99]) <= 1.5:
            out[w.Index] = int(g["EVENT_ID"].iloc[int(np.nanargmin(gap))])
    return out


def _year(job):
    g, q, wanted = job
    if q is None:
        return chain(g), None
    scores = {} if wanted else None
    return match(g, q, scores), scores


def link(rows, spc, scores=False):
    """
    rows: tidy_rows(); spc: SPC list with columns yr om b mag inj fat slat slon elat elon len wid stf ns f1..f4.
    Adds 'om' (SPC number, -1 when the row matches none) and, for years after the SPC list, 'chain'.
    scores: also 'how' (same, chain, piece, sum or none), 'cost', 'second' (SPC number of the next best tornado), 'second_cost',
    'piece_of' (the chain within the year) and the TERMS of the cost: what Storm Events says less what the SPC list says.
    """
    years = sorted(rows["year"].unique())
    last = spc["yr"].max()
    jobs = [(rows[rows["year"] == y].reset_index(), spc[spc["yr"] == y].reset_index(drop=True) if y <= last else None, scores) for y in years]
    with ProcessPoolExecutor() as pool:
        out = list(pool.map(_year, jobs, chunksize=1))
    rows = rows.assign(om=-1, chain=-1)
    if scores:
        rows = rows.assign(how="", cost=np.nan, second=-1, second_cost=np.nan, piece_of=-1, **{k: np.nan for k in TERMS})
    for (g, q, _), (a, found) in zip(jobs, out):
        if q is None:
            rows.loc[g["index"], "chain"] = g["index"].to_numpy()[a]
            continue
        rows.loc[g["index"], "om"] = np.where(a >= 0, q["om"].to_numpy()[a], -1)
        if found:
            names, sums = found.pop("chain"), found.pop("sums")
            table = pd.DataFrame([found[c] for c in names], columns=["how", "cost", "second", "second_cost", *TERMS], index=g["index"])
            table["second"] = np.where(table["second"] >= 0, q["om"].to_numpy()[table["second"]], -1)
            rows.loc[g["index"], "piece_of"] = g["index"].to_numpy()[names]
            table.iloc[sums, 0] = "sum"
            table.iloc[np.flatnonzero((a < 0) & (table["how"] != "none")), 0] = "none"        # let go by the last step
            for c in table:
                rows.loc[table.index, c] = table[c]
    return rows
