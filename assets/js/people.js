// People along a track, from the census: blocks of the U.S. Census Bureau (TIGERweb), read when somebody asks.
// A block is cut by the path, and nobody knows on which side its people live. So they count as spread evenly over the block.

const HOME = "https://tigerweb.geo.census.gov/arcgis/rest/services/TIGERweb/", LAYER = { 2020: "tigerWMS_Census2020/MapServer/10", 2010: "tigerWMS_Census2010/MapServer/18" };
/** Blocks within `meters` of a line [[lat, lon], ...]: [{ people, homes, rings }]. */
export async function blocks(year, path, meters) {
  const line = path.length > 1 ? path : [path[0], [path[0][0] + 1e-5, path[0][1]]], body = new URLSearchParams({ f: "json", geometry: JSON.stringify({ paths: [line.map(([a, o]) => [+o.toFixed(5), +a.toFixed(5)])], spatialReference: { wkid: 4326 } }), geometryType: "esriGeometryPolyline", inSR: 4326, outSR: 4326, distance: Math.max(1, Math.round(meters)), units: "esriSRUnit_Meter", spatialRel: "esriSpatialRelIntersects", outFields: "GEOID,POP100,HU100", returnGeometry: true, geometryPrecision: 5, maxAllowableOffset: 0.0001 });
  for (let n = 0; ; n++) { const j = await fetch(`${HOME}${LAYER[year]}/query`, { method: "POST", body }).then(r => r.ok ? r.json() : { error: r.status }).catch(e => ({ error: e })); if (j.features) return j.features.map(f => ({ id: f.attributes.GEOID, people: +f.attributes.POP100 || 0, homes: +f.attributes.HU100 || 0, rings: f.geometry?.rings ?? [] })); if (n === 2) throw new Error("the census service did not answer"); await new Promise(go => setTimeout(go, 1500 * (n + 1))); }
}
const within = (rings, x, y) => { let yes = false; for (const r of rings) for (let i = 0, j = r.length - 1; i < r.length; j = i++) if (r[i][1] > y !== r[j][1] > y && x < (r[j][0] - r[i][0]) * (y - r[i][1]) / (r[j][1] - r[i][1]) + r[i][0]) yes = !yes; return yes; };
/**
 * Share of a block for which each test holds, from a grid of points in it. at(lat, lon) says once where a point lies, the tests judge that;
 * a point without a place (null) counts for none.
 */
export function shares(rings, at, tests, grid = 16) {
  let w = 999, e = -999, s = 99, n = -99; for (const r of rings) for (const [x, y] of r) { w = Math.min(w, x); e = Math.max(e, x); s = Math.min(s, y); n = Math.max(n, y); } const hit = tests.map(() => 0); let all = 0;
  const look = (y, x) => { const q = at(y, x); if (q) tests.forEach((t, k) => { if (t(q)) hit[k]++; }); all++; };
  for (let i = 0; i < grid; i++) for (let j = 0; j < grid; j++) { const x = w + (i + 0.5) / grid * (e - w), y = s + (j + 0.5) / grid * (n - s); if (within(rings, x, y)) look(y, x); }
  if (!all) look((s + n) / 2, (w + e) / 2); return hit.map(h => h / all);
}
/** People and homes for each test: [{ people, homes }, ...] */
export const census = (list, at, tests) => { const out = tests.map(() => ({ people: 0, homes: 0 })); for (const b of list) { if (!b.rings.length || (!b.people && !b.homes)) continue; shares(b.rings, at, tests).forEach((q, k) => { out[k].people += q * b.people; out[k].homes += q * b.homes; }); } return out; };
