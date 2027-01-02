// The page's side of tests/test_workbench.py: answers the questions of a JSON file with the code of the page.
import fs from "node:fs";
import { Table } from "../assets/js/lab/table.js";
import * as Q from "../assets/js/lab/query.js";
import * as A from "../assets/js/lab/analyse.js";
import * as S from "../assets/js/lab/stats.js";

const root = new URL("../", import.meta.url), file = p => fs.readFileSync(new URL(p, root)), catalog = JSON.parse(file("datasets/catalog.json")), kept = new Map();
function open(id) {
  if (!kept.has(id)) { const info = catalog.tables.find(t => t.id === id), b = file(info.file); kept.set(id, new Table(info, { byteLength: b.length, slice: async (x, y) => b.buffer.slice(b.byteOffset + x, b.byteOffset + (y ?? b.length)) })); }
  return kept.get(id);
}
const land = Float64Array.from(JSON.parse(file("datasets/tables/us-grid.json")).land), out = [];
for (const q of JSON.parse(fs.readFileSync(0, "utf8"))) {
  const T = open(q.data), v = q.view; await T.need([...Q.columnsOf(T.info, q), v.column, v.x, "lat", "lon", "id"].filter(c => c && T.kind.has(c)));
  const rows = Q.select(T, q), r = { n: rows.length, ids: [0, rows.length >> 1, rows.length - 1].map(k => rows.length ? T.text("id", rows[k]) : null), link: JSON.stringify(Q.unpack(Q.pack(q))) === JSON.stringify(q) };
  r.count = A.byYear(T, rows, q); if (v.column) { const c = A.byYear(T, rows, q, { column: v.column, how: "sum" }), m = A.byYear(T, rows, q, { column: v.column, how: "median" }, v.unit); r.sum = c.value; r.median = m.value; r.spread = A.spread(T, rows, v.column, { unit: v.unit, log: v.log }); delete r.spread.sorted; }
  r.month = A.byMonth(T, rows, q); r.hour = A.byHour(T, rows); const placed = T.kind.has("lat"); if (placed) r.sun = A.byHour(T, rows, "sun"); if (v.x) { r.joint = A.joint(T, rows, v.x, v.column, { unit: v.unit, logx: v.logx, logy: v.log }); delete r.joint.x; delete r.joint.y; delete r.joint.rows; }
  if (placed) { const d = A.density(T, rows, q, { land: T.info.region === "United States" ? land : null }); r.map = { used: d.used, sum: S.sum(d.value.filter(x => x === x)), top: d.value.reduce((a, b) => b > a ? b : a, 0), where: d.value.indexOf(d.value.reduce((a, b) => b > a ? b : a, 0)) }; } out.push(r);
}
const a = [3, 9, 4, 4, 12, 7, 5, 8, 30, 6], b = [1, 2, 5, 2, 0, 3, 1, 4]; out.push({ ratio: S.ratioInterval(a, b), two: S.twoSamples(S.sorted(a), S.sorted(b)), poisson: [0, 1, 250].map(k => S.poissonInterval(k)), share: [[0, 9], [1, 43668], [30, 40]].map(q => S.shareInterval(...q)), area: [Q.circleArea(100), Q.ringArea([[30, -100], [30, -95], [35, -95], [35, -100]])] });
console.log(JSON.stringify(out, (k, v) => typeof v === "number" && !Number.isFinite(v) ? null : ArrayBuffer.isView(v) ? [...v] : v));
