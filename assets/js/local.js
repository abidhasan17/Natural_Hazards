// What a map of a few counties shows besides the coast: county lines and names, towns.

import { ink, load } from "./state.js";
import { counties } from "./twisters.js";

let lines, towns;
export const countyLines = () => lines ??= load("data/map-counties.json").then(d => d.lines.map(r => {
  const n = r.length / 2, x = new Float32Array(n), y = new Float32Array(n); let a = 0, b = 0, w = 999, e = -999, s = 99, t = -99;
  for (let i = 0; i < n; i++) { a += r[2 * i]; b += r[2 * i + 1]; x[i] = a * d.unit; y[i] = b * d.unit; w = Math.min(w, x[i]); e = Math.max(e, x[i]); s = Math.min(s, y[i]); t = Math.max(t, y[i]); }
  return { x, y, w, e, s, n: t };
}));
const townList = () => towns ??= load("data/map-towns.json").then(d => d.name.map((name, i) => ({ name, lat: d.lat[i] / 1000, lon: d.lon[i] / 1000, people: d.people[i] * 100 })));

/** Names of cities of 100,000 people or more anywhere on Earth, once the map is close enough. Returns a function to call from over(). */
export function cityNames(ready, from = 9) {
  let list = []; load("data/map-cities.json").then(d => { list = d.name.map((name, i) => ({ name, lat: d.lat[i] / 100, lon: d.lon[i] / 100, people: d.people[i] })); ready(); }).catch(() => {});
  return (g, map) => {
    if (map.k < from) return; const s = map.seen, taken = [], room = Math.max(8, map.W * map.H / 42000); let shown = 0; g.save(); g.textAlign = "left"; g.textBaseline = "middle"; g.lineJoin = "round";
    for (const p of list) {
      if (shown >= room) break; if (p.lat < s.s || p.lat > s.n) continue; const x = map.x(p.lon), y = map.y(p.lat); if (x < 22 || x > map.W - 60 || y < 20 || y > map.H - 20) continue;
      g.font = `${p.people > 1000 ? 600 : 500} ${p.people > 1000 ? 13.5 : 12}px "Sofia Sans", sans-serif`; const w = g.measureText(p.name).width; if (taken.some(b => x - 5 < b[2] && x + w + 10 > b[0] && y - 9 < b[3] && y + 9 > b[1])) continue; taken.push([x - 5, y - 9, x + w + 10, y + 9]);
      g.lineWidth = 3; g.strokeStyle = ink("land", 0.9); g.beginPath(); g.arc(x, y, 2.6, 0, 7); g.fillStyle = ink("ink"); g.fill(); g.strokeText(p.name, x + 6, y + 0.5); g.fillText(p.name, x + 6, y + 0.5); shown++;
    } g.restore();
  };
}

/** Loads what is needed, then calls ready(). Give the result's under() and over() to a ChartMap. lines: with the counties, which only the U.S. has here. */
export function localLayers(ready, lines = true) {
  let borders = [], places = [], names = [];
  Promise.all([lines ? countyLines() : [], townList(), lines ? counties() : new Map()]).then(([b, t, n]) => { borders = b; places = t; names = [...n.values()]; ready(); }).catch(() => {});
  return {
    /** Under the coast line: county borders. */
    under(g, map) {
      g.strokeStyle = map.photo ? "rgba(255,255,255,0.65)" : ink("land-edge", 0.55); g.lineWidth = 0.9; g.setLineDash([7, 3, 1.5, 3]); g.stroke(map.path(borders, false)); g.setLineDash([]);
    },
    /** On top: names, the largest towns first, leaving out what would overlap. `keep`: boxes [x0, y0, x1, y1] to stay clear of. */
    over(g, map, keep = []) {
      const taken = [...keep], free = (x0, y0, x1, y1) => { if (taken.some(b => x0 < b[2] && x1 > b[0] && y0 < b[3] && y1 > b[1])) return false; taken.push([x0, y0, x1, y1]); return true; };
      const m = map.inner, inside = (x, y) => x > m.l + 14 && x < map.W - m.r - 14 && y > m.t + 14 && y < map.H - m.b - 14, s = map.seen, room = Math.max(24, map.W * map.H / 16000);
      const halo = map.photo ? "rgba(0,0,0,0.75)" : ink(map.halo ?? "land", 0.95), tone = map.photo ? "#fff" : ink("ink");
      g.lineJoin = "round"; g.textBaseline = "middle"; g.textAlign = "left"; g.lineWidth = 3.4; g.strokeStyle = halo;
      let shown = 0;
      for (const p of places) {
        if (shown >= room) break;
        if (p.lat < s.s || p.lat > s.n || p.lon < s.w || p.lon > s.e) continue;
        const x = map.x(p.lon), y = map.y(p.lat); if (!inside(x, y)) continue;
        const size = p.people > 1e5 ? 15 : p.people > 2e4 ? 13.5 : 12; g.font = `${p.people > 2e4 ? 600 : 500} ${size}px "Sofia Sans", sans-serif`;
        const w = g.measureText(p.name).width; if (!free(x - 5, y - 8, x + w + 11, y + 8)) continue;
        g.beginPath(); g.arc(x, y, p.people > 1e5 ? 3.6 : 2.6, 0, 7); g.stroke(); g.fillStyle = map.photo ? "#fff" : ink("water"); g.fill(); g.lineWidth = 1.2; g.strokeStyle = tone; g.stroke();
        g.lineWidth = 3.4; g.strokeStyle = halo; g.strokeText(p.name, x + 7, y + 0.5); g.fillStyle = tone; g.fillText(p.name, x + 7, y + 0.5); shown++;
      }
      if (map.k < 190) return;                                             // county names once there is room for them
      g.textAlign = "center"; g.font = `italic 400 14px "Sofia Sans", sans-serif`; g.fillStyle = map.photo ? "rgba(255,255,255,0.85)" : ink("land-edge");
      for (const [n, a, o] of names) {
        if (a < s.s || a > s.n || o < s.w || o > s.e) continue;
        const x = map.x(o), y = map.y(a), w = g.measureText(n).width / 2; if (!inside(x, y) || !free(x - w - 3, y - 9, x + w + 3, y + 9)) continue;
        g.strokeText(n, x, y); g.fillText(n, x, y);
      }
    },
  };
}
