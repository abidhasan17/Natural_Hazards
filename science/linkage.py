"""
How sure is it that a piece of Storm Events and a line of the SPC list are the same tornado?

pipeline/tornado_link.py decides which belong together, with rules. This gives each of its decisions a probability, after
Fellegi and Sunter (1969), doi:10.1080/01621459.1969.10501049: pairs that are the same tornado agree in time, place, size,
rating and casualties far more often than pairs that are not. How much more often is learned from the data:

  u   how often two different tornadoes of the same hours and region agree: counted on pairs of which one partner is known to
      be another tornado, because minute, place, length and rating all match there
  m   how often the same tornado agrees in both lists: estimated by expectation and maximization on the remaining pairs

The features are taken as independent of each other, which they are not quite. So the probability is checked against
damage, which neither the rules nor this model use. Result: datasets/us-tornado/VALIDATION.md.
"""
import sys
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import numpy as np
import pandas as pd

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "pipeline"))
from tornado_link import km, minutes                                                        # noqa: E402

LEVELS = {"time": 5, "place": 5, "county": 2, "length": 3, "width": 3, "rating": 3, "harm": 3}
PARTNER = 0.99                                                      # share of chains that have a partner in the list at all


def chains(rows):
    """One line for each chain of county pieces, as the linkage saw it."""
    f = rows[~rows["how"].isin(["sum", "none"])].sort_values(["piece_of", "b"]).groupby("piece_of")
    return f.agg(year=("year", "first"), b=("b", "first"), la=("la", "first"), lo=("lo", "first"), len=("len", "sum"), wid=("wid", "max"), r=("r", "max"), dead=("dead", "sum"), hurt=("hurt", "sum"),
                 sf=("sf", "first"), cf=("cf", "first"), om=("om", "first"), how=("how", "first"), cost=("cost", "first")).reset_index()


def pairs(job):
    """All pairs of one year that could be the same tornado, with the level of agreement of each feature."""
    c, q = job
    out, sb = [], minutes(q["b"])
    Q = {k: q[k].to_numpy("f8") for k in ("slat", "slon", "stf", "f1", "f2", "f3", "f4", "len", "wid", "mag", "fat", "inj", "om")}
    for t, b in zip(c.itertuples(), minutes(c["b"])):
        dt = b - sb
        k = np.where(np.abs(dt) <= 150)[0]
        d = km(t.la, t.lo, Q["slat"][k], Q["slon"][k]) if t.la == t.la else np.full(len(k), np.nan)
        same = (Q["stf"][k] == t.sf) & np.any([Q[f][k] == t.cf for f in ("f1", "f2", "f3", "f4")], axis=0)
        ok = same | (d <= 60)
        k, d, same, dt = k[ok], d[ok], same[ok], dt[k][ok]
        if not len(k):
            continue
        late = np.abs(dt)
        time = np.select([late <= 2, (np.abs(late - 60) <= 2) | (np.abs(late - 120) <= 2), late <= 15, late <= 75], [0, 1, 2, 3], 4)
        place = np.select([np.isnan(d), d <= 1, d <= 5, d <= 25], [4, 0, 1, 2], 3)
        gap = np.abs(t.len - Q["len"][k])
        length = np.select([gap <= 0.02 + 0.01 * Q["len"][k], gap <= 0.3 + 0.08 * Q["len"][k]], [0, 1], 2)
        wide = np.abs(t.wid - Q["wid"][k])
        width = np.select([wide < 0.5, wide <= 15 + 0.15 * Q["wid"][k]], [0, 1], 2)
        rating = np.select([np.isnan(t.r) | (Q["mag"][k] < 0), Q["mag"][k] == t.r], [1, 0], 2)
        alike = (t.dead == Q["fat"][k]) & (t.hurt == Q["inj"][k])
        harm = np.select([alike & (t.dead + t.hurt > 0), alike], [0, 1], 2)
        out.append(np.column_stack([np.full(len(k), t.Index), Q["om"][k], time, place, ~same, length, width, rating, harm]))
    a = np.vstack(out).astype(int) if out else np.zeros((0, 9), int)
    return pd.DataFrame(a, columns=["chain", "om", *LEVELS])


def table(x, weight):
    """Share of each level of each feature, with a little added so that nothing is impossible."""
    return {k: (np.bincount(x[k], weights=weight, minlength=n) + 0.5) / (weight.sum() + 0.5 * n) for k, n in LEVELS.items()}


def learn(p, rounds=60):
    """m and u. Pairs whose chain is known to be another line of the list are not the same tornado."""
    u = table(p[p["known"] & ~p["is"]], np.ones(int((p["known"] & ~p["is"]).sum())))
    x = p[~p["known"]]
    m, share = {k: np.r_[0.8, np.full(n - 1, 0.2 / (n - 1))] for k, n in LEVELS.items()}, 0.5
    for _ in range(rounds):
        a, b = (np.prod([t[k][x[k]] for k in LEVELS], axis=0) for t in (m, u))
        g = share * a / (share * a + (1 - share) * b)
        m, share = table(x, g), float(g.mean())
    return m, u


def probability(rows, spc):
    """
    One line for each chain of the years the list covers: p, the probability of the tornado it was joined with; other and p_other, the best
    other one; alike, how many lines of the list say exactly the same as the joined one. With which of these a chain goes makes no
    difference, so p is the sum over them. rows: link(..., scores=True). The second result holds the learned shares.
    """
    c = chains(rows[rows["year"] <= spc["yr"].max()])
    with ProcessPoolExecutor() as pool:
        p = pd.concat(pool.map(pairs, [(g, spc[spc["yr"] == y].reset_index(drop=True)) for y, g in c.groupby("year")]), ignore_index=True)
    p["known"] = (c["how"] == "same").to_numpy()[p["chain"]]
    p["is"] = p["om"].to_numpy() == c["om"].to_numpy()[p["chain"]]
    m, u = learn(p)
    p["ratio"] = np.prod([m[k][p[k]] / u[k][p[k]] for k in LEVELS], axis=0)
    n = p.groupby("chain")["om"].transform("size")
    prior = PARTNER / n * p["ratio"]
    p["p"] = prior / (prior.groupby(p["chain"]).transform("sum") + 1 - PARTNER)
    says = spc.assign(says=spc.groupby(["yr", "b", "slat", "slon", "len", "wid", "mag", "fat", "inj"]).ngroup()).set_index(["yr", "om"])["says"]
    entry = says.reindex(pd.MultiIndex.from_arrays([c["year"].to_numpy()[p["chain"]], p["om"]])).to_numpy()
    own = pd.Series(entry[p["is"]], index=p.loc[p["is"], "chain"])
    p["same_entry"] = entry == own.reindex(p["chain"]).to_numpy()
    p = p.sort_values("p", ascending=False)
    mine, other = p[p["same_entry"]].groupby("chain")["p"].agg(["sum", "size"]), p[~p["same_entry"]].drop_duplicates("chain").set_index("chain")
    out = pd.DataFrame({"chain": c["piece_of"], "p": mine["sum"].reindex(c.index), "alike": mine["size"].reindex(c.index), "other": other["om"].reindex(c.index), "p_other": other["p"].reindex(c.index)})
    return out.set_index("chain"), {"m": {k: v.round(5).tolist() for k, v in m.items()}, "u": {k: v.round(5).tolist() for k, v in u.items()}, "pairs": len(p), "chains": len(c)}
