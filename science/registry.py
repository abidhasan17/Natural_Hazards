"""
Permanent numbers for events. They never change, whatever the sources do.

datasets/registry/<name>.csv has one line for each number ever given out:
    id       UST-000001; the number says nothing about the event, so nothing in it can become wrong
    keys     the numbers the event has in its sources (se:10120412 is event 10120412 of Storm Events, spc:1950:192 number 192 of the SPC list of 1950)
    since    the version of the dataset that gave it out
    status   active, merged (it turned out to be part of another event) or withdrawn (no source has it any more)
    see      where a merged event went, or from which one a new event was split
    website  its address on the website, which does not change either

assign() looks up the events of a new build by their source numbers. One shared source number is enough to find an event again.
"""
import csv
from collections import Counter, defaultdict
from pathlib import Path

FOLDER = Path(__file__).resolve().parent.parent / "datasets" / "registry"
FIELDS = ["id", "keys", "since", "status", "see", "website"]


def read(name, folder=FOLDER):
    path = folder / f"{name}.csv"
    return list(csv.DictReader(open(path, encoding="utf-8"))) if path.exists() else []


def write(name, rows, folder=FOLDER):
    folder.mkdir(parents=True, exist_ok=True)
    with open(folder / f"{name}.csv", "w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, FIELDS, lineterminator="\n")
        w.writeheader()
        w.writerows(rows)


def assign(events, known, prefix, version):
    """
    events: the source numbers of each event, a list of lists. known: the registry as read().
    Returns the permanent number of each event and the new registry.
    """
    known = [dict(r) for r in known]
    row = {r["id"]: r for r in known}
    owner = {k: r["id"] for r in known if r["status"] == "active" for k in r["keys"].split()}
    shared = []
    for keys in events:
        shared.append(Counter())
        for k in keys:                                         # a line of the SPC list is a whole tornado, a row of Storm Events only a piece of one
            if k in owner:
                shared[-1][owner[k]] += 10 if k.startswith("spc:") else 1
    # Every number goes to the event that shares most source numbers with it; ties go to the earlier number, then the earlier event.
    claims = sorted((-n, i, e) for e, c in enumerate(shared) for i, n in c.items())
    given, taken = {}, set()
    for _, i, e in claims:
        if e not in given and i not in taken:
            given[e] = i
            taken.add(i)
    last = max((int(r["id"].rsplit("-", 1)[1]) for r in known), default=0)
    for e, keys in enumerate(events):
        if e not in given:
            last += 1
            given[e] = f"{prefix}-{last:06d}"
            row[given[e]] = {"id": given[e], "keys": "", "since": version, "status": "active", "see": min(shared[e], default=""), "website": ""}      # split from that one
            known.append(row[given[e]])
            taken.add(given[e])
        # Old source numbers stay, so that an event is found again even if a source drops a number and takes it back.
        r = row[given[e]]
        r["keys"] = " ".join(dict.fromkeys([*r["keys"].split(), *keys]))
    now = {k: given[e] for e, keys in enumerate(events) for k in keys}
    for r in known:                                            # a source number belongs to one event only: the one that has it now
        mine = [k for k in r["keys"].split() if now.get(k, r["id"]) == r["id"]]
        gone = Counter(now[k] for k in r["keys"].split() if now.get(k, r["id"]) != r["id"])
        if r["status"] == "active" and r["id"] not in taken:
            r["status"], r["see"] = ("merged", gone.most_common(1)[0][0]) if gone else ("withdrawn", "")
        elif r["status"] == "active":
            r["keys"] = " ".join(mine)
    return [given[e] for e in range(len(events))], known


def current(i, rows):
    """Where an old number leads today: itself, or the event it was merged into."""
    row = {r["id"]: r for r in rows}
    while row[i]["status"] == "merged":
        i = row[i]["see"]
    return i if row[i]["status"] == "active" else None


def check(rows):
    """No number twice, no source number in two active events, every pointer leads somewhere."""
    ids = [r["id"] for r in rows]
    assert len(ids) == len(set(ids)), "a number was given out twice"
    seen = defaultdict(list)
    for r in rows:
        if r["status"] == "active":
            for k in r["keys"].split():
                seen[k].append(r["id"])
    assert not [k for k, v in seen.items() if len(v) > 1], "a source number belongs to two events"
    assert all(r["see"] in set(ids) for r in rows if r["see"]), "a pointer leads nowhere"
    web = [r["website"] for r in rows if r["website"] and r["status"] == "active"]
    assert len(web) == len(set(web)), "two events with one address"
