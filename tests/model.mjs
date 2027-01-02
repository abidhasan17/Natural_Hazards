// The reader of weather model files and the map, with the page's own code.
import { readFileSync } from "node:fs";
import { grib } from "../assets/js/lab/grib.js";
import * as H from "../assets/js/lab/hrrr.js";
import { fieldChart } from "../assets/js/lab/aircharts.js";

const here = n => new URL(`./data/${n}`, import.meta.url), want = JSON.parse(readFileSync(here("hrrr.json"), "utf8")).files, out = { files: {} };
for (const [name, r] of Object.entries(want)) {
  const g = grib(readFileSync(here(`hrrr-${name}.grib2`))), v = g.values; let sum = 0, gone = 0; for (const x of v) x === x ? sum += x : gone++;
  out.files[name] = { nx: g.grid.nx, ny: g.grid.ny, sum, gone, when: new Date(g.when).toISOString(), cells: r.cells.map(([k, la, lo]) => { const i = k % g.grid.nx, j = Math.floor(k / g.grid.nx), [a, o] = g.grid.from(i, j), [x, y] = g.grid.to(la, lo); return [v[k] === v[k] ? v[k] : null, a - la, ((o - lo + 540) % 360) - 180, x - i, y - j]; }), turned: [g.grid.turned(-97.5), g.grid.turned(-87.5)] };
}
const index = H.parseIndex("1:0:d=2021121103:REFC:entire atmosphere:anl:\n2:413000:d=2021121103:CAPE:90-0 mb above ground:anl:\n3:755000:d=2021121103:VUCSH:0-6000 m above ground:anl:\n4:900000:d=2021121103:VVCSH:0-6000 m above ground:anl:\n"), a = { index };
out.index = [index.get("REFC:entire atmosphere"), index.get("VVCSH:0-6000 m above ground"), H.has(a, "cape"), H.has(a, "gust"), H.sizeOf(a, ["cape", "rain", "shear"]), H.fileOf(Date.UTC(2020, 7, 7, 6))];
// a made-up field on the grid of a real one: the value is the column
const g = grib(readFileSync(here("hrrr-cape.grib2"))).grid, f = { kind: "cape", grid: g, values: Float32Array.from({ length: g.nx * g.ny }, (_, k) => k % g.nx) }, [la, lo] = g.from(80, 60), near = H.near(f, la, lo, 30.1), half = H.near(f, la, lo, 30.1, k => k % g.nx > 80), c = H.cut(f, la, lo, 90, 60), edge = H.cut(f, ...g.from(2, 2), 90, 60);
out.near = near; out.half = half; out.cut = { nx: c.nx, ny: c.ny, at: c.to(la, lo), mid: c.value[10 * c.nx + 15], back: c.from(15, 10), place: [la, lo], outside: edge.value.filter(v => v !== v).length };
const draw = theme => fieldChart(c, { w: 700, h: 500, theme, limits: [70, 75, 80, 85], unit: "J/kg", lines: [{ kind: "county", points: [[1, 1], [8, 9], [-1, -1], [12, 4]] }, { kind: "track", points: [[3, 3], [20, 12]] }], dots: [{ x: 15, y: 10, name: "KXYZ", on: true }], bar: { length: 30, name: "30 km" }, tell: (i, j, v) => [`${v}`] }).svg();
out.charts = [draw("screen"), draw("paper")]; process.stdout.write(JSON.stringify(out));
