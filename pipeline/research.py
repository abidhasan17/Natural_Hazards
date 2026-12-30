"""
State of the art: the papers on the main page of every hazard.

    python pipeline/research.py      # needs only curated/research.csv and the network

curated/research.csv holds what a person wrote: the hazard, the kind of study, the first author, the
year, the DOI, the title and one or two sentences on what the paper found, taken from its abstract.
Everything else in a citation comes from Crossref, where publishers register their DOIs. An entry
whose title, first author or year does not match the record behind its DOI stops the script, so a
wrong or invented reference cannot get onto the site.
"""
import csv
import difflib
import html
import json
import re
import time
import unicodedata
import urllib.parse
from datetime import date

import requests

from common import CURATED, DATA, RAW, write_json

KINDS = {"field", "lab", "model", "data", "design"}
SMALL = {"a", "an", "and", "as", "at", "by", "for", "from", "in", "into", "of", "on", "or", "over", "the", "to", "with", "during", "using", "under", "vs"}


def plain(s):
    """Letters and digits only, no accents, for comparing."""
    s = unicodedata.normalize("NFKD", re.sub(r"<[^>]+>", "", html.unescape(s or "")).replace("ı", "i").replace("ø", "o"))
    return re.sub(r"[^a-z0-9]+", " ", s.encode("ascii", "ignore").decode().lower()).strip()


def record(doi):
    """The Crossref record of a DOI, kept in raw/ so the script can be run again without asking twice."""
    path = RAW / "crossref" / (re.sub(r"[^a-z0-9.]+", "_", doi.lower()) + ".json")
    if not path.exists():
        path.parent.mkdir(parents=True, exist_ok=True)
        for wait in (0, 2, 5, 10, 20):
            time.sleep(wait or 0.15)
            r = requests.get("https://api.crossref.org/works/" + urllib.parse.quote(doi, safe="/()."), timeout=60)
            if r.ok and r.headers.get("content-type", "").startswith("application/json"):
                break
        else:
            raise SystemExit(f"Crossref gives nothing for {doi}: {r.status_code}")
        path.write_text(json.dumps(r.json()["message"]), encoding="utf-8")
    return json.loads(path.read_text(encoding="utf-8"))


def year_of(m):
    """Year of the printed issue where there is one, else the year it went online."""
    for k in ("published-print", "journal-issue", "published", "issued"):
        d = m.get(k) or {}
        d = d.get("published-print") or d.get("published-online") or d if k == "journal-issue" else d
        if d.get("date-parts") and d["date-parts"][0][0]:
            return d["date-parts"][0][0]


def people(m):
    """Wurman, J., K. Kosiba and T. White. Six or more: the first three and Coauthors."""
    out = []
    for a in m.get("author", []):
        if not a.get("family"):
            continue
        first = " ".join(p[0] + "." if "-" not in p else "-".join(q[0] + "." for q in p.split("-") if q) for p in re.split(r"[\s.]+", a.get("given", "")) if p)
        name = a["family"].title() if a["family"].isupper() else a["family"]
        out.append(f"{name}, {first}" if not out else f"{first} {name}".strip())
    if len(out) > 5:
        return ", ".join(out[:3]) + " and Coauthors"
    return out[0] if len(out) == 1 else ", and ".join(out) if len(out) == 2 else ", ".join(out[:-1]) + " and " + out[-1]


def surnames(m):
    """For the running text: Nolan; Natarajan and Hangan; Kosiba and others."""
    n = [a["family"].title() if a["family"].isupper() else a["family"] for a in m.get("author", []) if a.get("family")]
    return n[0] if len(n) == 1 else " and ".join(n) if len(n) == 2 else n[0] + " and others"


def title_of(m):
    t = re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", "", m["title"][0]))).strip().rstrip(".*")
    t = re.sub(r"\bM\s?w\s?(?=\d)", "Mw ", t)
    if t.isupper():                                                                  # a few publishers register titles in capitals
        t = t.capitalize()
    return t


def main():
    rows = list(csv.DictReader((CURATED / "research.csv").open(encoding="utf-8")))
    out, bad = {}, []
    for r in rows:
        m = record(r["doi"])
        first = plain((m.get("author") or [{}])[0].get("family", ""))
        y, like = year_of(m), difflib.SequenceMatcher(None, plain(r["title"]), plain(m["title"][0])).ratio()
        close = plain(m["title"][0]).startswith(plain(r["title"])[:60])
        if (like < 0.86 and not close) or plain(r["author"]).split()[-1] not in first or abs(y - int(r["year"])) > 1 or r["kind"] not in KINDS:
            bad.append(f"{r['hazard']} {r['author']} {r['year']}: record says {first} {y}, {m['title'][0][:90]} ({like:.2f})")
            continue
        journal = html.unescape((m.get("container-title") or [""])[0])
        note = "abstract, European Conference on Severe Storms" if m["DOI"].startswith("10.5194/ecss") else "preprint" if m["type"] == "posted-content" else "book chapter" if m["type"] == "book-chapter" else ""
        p = {"k": r["kind"], "y": y, "who": people(m), "t": title_of(m), "j": journal, "v": m.get("volume", ""), "p": (m.get("page") or m.get("article-number") or "").replace("-", "–"), "doi": m["DOI"], "f": r["finding"], "s": surnames(m), "key": f"{r['author']} {r['year']}"}
        if r["open"]:
            p["o"] = 1
        if note:
            p["n"] = note
        out.setdefault(r["hazard"], []).append({k: v for k, v in p.items() if v != ""})
    if bad:
        raise SystemExit("These entries do not match their DOI:\n  " + "\n  ".join(bad))
    for h, v in out.items():
        seen = [p["doi"].lower() for p in v]
        assert len(seen) == len(set(seen)), f"{h}: the same paper twice"
        assert len({p["key"] for p in v}) + 2 >= len(v), f"{h}: keys clash"
        v.sort(key=lambda p: -p["y"])
    write_json(DATA / "research.json", {"checked": date.today().isoformat(), "hazards": out})
    for h, v in out.items():
        print(f"{h:14s}{len(v):4d} papers, {min(p['y'] for p in v)} to {max(p['y'] for p in v)}, " + ", ".join(f"{k} {sum(p['k'] == k for p in v)}" for k in ("field", "lab", "model", "data", "design")))


if __name__ == "__main__":
    main()
