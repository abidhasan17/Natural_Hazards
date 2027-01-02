// The section "What airports measured" with the page's own code: its model at every airport of some seasons, and its chart.
import { readFileSync } from "node:fs";
import { Track } from "../assets/js/vortex.js";
import { unpack, modelAt, archiveId } from "../assets/js/lab/passage.js";
import { versusChart, weatherChart } from "../assets/js/lab/aircharts.js";

const q = JSON.parse(readFileSync(0, "utf8")), D = JSON.parse(readFileSync(new URL("../data/cyclone-gusts.json", import.meta.url), "utf8")), out = { same: [], tuned: [] };
for (const y of q.years) for (const rec of JSON.parse(readFileSync(new URL(`../data/seasons/${y}.json`, import.meta.url), "utf8")).storms) {
  const list = (D.storms[rec.sid] ?? []).map(r => unpack(r, D.airports)); if (!list.length) continue; const track = new Track(rec);
  for (const a of list) out.same.push([rec.sid, a.id, a.model, modelAt(track, rec.basin, a, {})]);
  if (rec.name.toLowerCase() === "laura") for (const a of list) out.tuned.push([a.id, a.km, modelAt(track, rec.basin, a, {}), modelAt(track, rec.basin, a, { r: 1.5 })]);
}
out.ids = ["KLCH", "PHNL", "PASI"].map(archiveId);
const points = [{ id: "KAAA", x: 120, y: 100, lines: ["a"] }, { id: "KBBB", x: 40, y: 45, open: true, lines: ["b"] }, { id: "KCCC", x: 60, y: 50, on: true, lines: ["c"] }], text = theme => versusChart(points, { w: 600, h: 400, theme, x: "model", y: "measured", share: 0.82 }).svg();
out.charts = [text("screen"), text("paper")];
const t0 = Date.UTC(2020, 7, 27), rows = Array.from({ length: 200 }, (_, i) => ({ at: t0 + i * 6e4, kt: 20 + i / 10, gust: 30 + i / 8, deg: 90, t: 25, d: 24, p: 1000 - i / 10 })), model = Array.from({ length: 21 }, (_, i) => ({ at: t0 + i * 6e5, kt: 60 - i, deg: (340 + i * 4) % 360 }));
out.charts.push(weatherChart(rows, { w: 900, h: 560, theme: "paper", from: t0, to: t0 + 200 * 6e4, event: [t0, t0 + 6e4], model, k: 1, unit: "kt", warm: c => c, degree: "C" }).svg());
process.stdout.write(JSON.stringify(out));
