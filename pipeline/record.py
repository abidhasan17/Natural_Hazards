"""One file format for every hazard that is a list of events: an overview file, and the longer entries in files by year, decade or all in one."""
import json

import numpy as np
import pandas as pd

from common import DATA, write_json

EPOCH = pd.Timestamp("1900-01-01")
minute = lambda t: int((t - EPOCH).total_seconds() // 60)


def sparse(values, digits=0):
    """[[index, value], ...] of everything that is not zero or missing."""
    out = []
    for i, v in enumerate(values):
        if v and v == v:
            v = round(float(v), digits)
            out.append([i, int(v) if v == int(v) else v])
    return out


def save(key, events, source, through, **more):
    """
    events: dicts with id, t (UTC) and, where known, end, a, o (position), k (class, -1 unknown), v (main measure),
    loose (how much of the date is missing), s (list of places), dead, hurt, usd, ins (insurance paid), name, page (goes to the year file).
    more: further columns {name: list} or anything else the overview needs.
    """
    events.sort(key=lambda e: (e["t"], str(e["id"])))
    order = {}
    for e in events:
        for s in e.get("s") or [""]:
            order.setdefault(s, len(order))
    t = [minute(e["t"]) for e in events]
    whole = lambda v: None if v is None or v != v else round(float(v) * 1000)
    col = lambda k, d=0: sparse([e.get(k) or 0 for e in events], d)
    out = {"source": source, "through": str(through)[:10], "n": len(events), "places": list(order), "id": [e["id"] for e in events], "t": [t[0]] + np.diff(t).tolist() if t else [],
           "dur": sparse([max(0, (e["end"] - e["t"]).total_seconds() / 60) if e.get("end") is not None else 0 for e in events]), "a": [whole(e.get("a")) for e in events], "o": [whole(e.get("o")) for e in events],
           "k": "".join("u" if e.get("k", -1) is None or e.get("k", -1) < 0 else str(int(e["k"])) for e in events), "v": [None if e.get("v") is None or e["v"] != e["v"] else round(float(e["v"]), 3) for e in events],
           "s": [order[(e.get("s") or [""])[0]] for e in events], "also": [[i, *[order[s] for s in e["s"][1:]]] for i, e in enumerate(events) if len(e.get("s") or []) > 1],
           "dead": col("dead"), "hurt": col("hurt"), "usd": col("usd"), "ins": col("ins"), "name": [e.get("name") or "" for e in events], **more}
    if any(e.get("loose") for e in events):                    # 1: only the month is known, 2: only the year
        out["loose"] = col("loose")
    # Few and short entries go into one file, middling ones into one a decade: hundreds of tiny files help nobody.
    weight = sum(len(json.dumps(e["page"], ensure_ascii=False)) for e in events if e.get("page"))
    out["pages"] = "all" if weight < 1e6 else "decade" if weight < 4e6 else "year"
    shelf = {"all": lambda y: "all", "decade": lambda y: f"{y // 10 * 10}s", "year": lambda y: y}[out["pages"]]
    write_json(DATA / f"{key}.json", out)
    years = {}
    for e in events:
        if e.get("page"):
            years.setdefault(shelf(e["t"].year), {})[str(e["id"])] = e["page"]
    folder, size = DATA / key, 0
    for old in folder.glob("*.json"):
        old.unlink()
    for y, pages in years.items():
        write_json(folder / f"{y}.json", pages)
        size += (folder / f"{y}.json").stat().st_size
    print(f"{key}: {len(events)} events, overview {(DATA / f'{key}.json').stat().st_size / 1e6:.2f} MB, {len(years)} files of entries by {out['pages']}, {size / 1e6:.1f} MB", flush=True)


def cut(text, most):
    """Shortens a text at the end of a sentence, or at least of a word."""
    if len(text) <= most:
        return text
    head = text[:most]
    stop = max(head.rfind(". "), head.rfind(".\n"))
    return head[:stop + 1] if stop > most * 0.6 else head[:head.rfind(" ")].rstrip(",;") + " ..."


def dollars(s):
    """'25.00K' -> 25000, for a whole column of Storm Events."""
    m = s.str.extract(r"^([\d.]+)?([KMB]?)$")
    return pd.to_numeric(m[0], errors="coerce").fillna(0) * m[1].map({"": 1, "K": 1e3, "M": 1e6, "B": 1e9}).fillna(0)
