// How strong is the weather model HRRR at a landfall? Strongest 10 m wind, strongest gust and lowest pressure of its analysis within 200 km of the center,
// beside the best track, at ten landfalls in the contiguous United States, 2017 to 2024. Reads about 30 MB from NOAA's archive.
//
//     node science/hrrr_landfalls.mjs
//
// The sentence on the hurricane pages ("between 49 and 97% ... 67% in the middle") comes from here.

import { readFileSync } from "node:fs";
import * as H from "../assets/js/lab/hrrr.js";
import { Track } from "../assets/js/vortex.js";

const LANDFALLS = [[2017, "Harvey", "Texas"], [2017, "Irma", "Florida"], [2018, "Florence", "North Carolina"], [2018, "Michael", "Florida"], [2020, "Laura", "Louisiana"], [2020, "Delta", "Louisiana"], [2021, "Ida", "Louisiana"], [2022, "Ian", "Florida"], [2023, "Idalia", "Florida"], [2024, "Milton", "Florida"]], share = [];
for (const [year, name, place] of LANDFALLS) {
  const rec = JSON.parse(readFileSync(new URL(`../data/seasons/${year}.json`, import.meta.url))).storms.find(s => s.name.toLowerCase() === name.toLowerCase()), track = new Track(rec), fall = rec.landfalls.filter(l => l.place === place).sort((a, b) => b.w - a.w)[0];
  const a = await H.analysis(+track.date(fall.t) + 18e5), now = track.at((a.at - track.t0) / 36e5), lon = ((now.lon + 540) % 360) - 180, [wind, gust, pressure] = (await Promise.all(["wind", "gust", "pressure"].map(k => H.field(a, k)))).map(f => H.near(f, now.lat, lon, 200));
  share.push(wind.top / now.w); console.log(`${name} ${year}, ${new Date(a.at).toISOString().slice(0, 13)} UTC: best track ${now.w.toFixed(0)} kt and ${now.p.toFixed(0)} hPa, HRRR ${wind.top.toFixed(0)} kt (gusts ${gust.top.toFixed(0)}) and ${pressure.least.toFixed(0)} hPa`);
}
share.sort((a, b) => a - b); const n = share.length; console.log(`Wind of HRRR as a share of the best track: ${share.map(v => Math.round(v * 100)).join(", ")}%; in the middle ${Math.round((share[n / 2 - 1] + share[n / 2]) * 50)}%`);
