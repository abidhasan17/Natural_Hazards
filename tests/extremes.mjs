// The page's side of tests/test_extremes.py.
import fs from "node:fs"; import * as E from "../assets/js/lab/extremes.js";
const out = JSON.parse(fs.readFileSync(0, "utf8")).map(q => { const st = JSON.parse(fs.readFileSync(new URL(`../data/stations/${q.station}.json`, import.meta.url))), c = E.choose(st, { ...q, storms: q.storms.map(s => ["large-scale", "thunderstorm", "tropical cyclone"].indexOf(s)) }); return { years: c.years, n: c.rows.length, maxima: c.maxima.map(r => r.v), sizes: c.parts.map(p => p.values.length), ...(c.parts.length ? E.analyse(c.parts, c.years, [10, 50, 100], { rounds: 300 }) : {}) }; });
console.log(JSON.stringify(out, (k, v) => k === "sorted" ? undefined : typeof v === "number" && !Number.isFinite(v) ? null : v));
