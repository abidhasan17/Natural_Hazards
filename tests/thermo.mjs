// The page's side of tests/test_thermo.py: the same soundings, computed by the page's own functions.
import fs from "node:fs"; import * as T from "../assets/js/lab/thermo.js";
const all = JSON.parse(fs.readFileSync(new URL("soundings.json", import.meta.url))).soundings;
console.log(JSON.stringify(all.map(({ levels }) => { const r = T.judge(levels.map(([p, z, t, d, u, v, ground]) => ({ p, z, t, d, u, v, ground: !!ground }))), c = { u: 10, v: 5 }, g = r.s.find(l => l.t != null && l.d != null), l = T.lcl(g.p, g.t, g.d), e = q => r.parcels[q] ? [r.parcels[q].cape, r.parcels[q].cin] : null;
  return { surface: e("surface"), mixed: e("mixed"), unstable: e("unstable"), lcl: [l.p, l.t - 273.15], shear1: r.shear1?.speed, shear6: r.shear6?.speed, srh1: T.helicity(r.s, 1000, c), srh3: T.helicity(r.s, 3000, c), right: r.storm && [r.storm.right.u, r.storm.right.v], mean: r.storm && [r.storm.mean.u, r.storm.mean.v] }; })));
