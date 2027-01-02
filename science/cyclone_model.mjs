// The website's own wind model at airports, for science/cyclone_gusts.py. It runs the same assets/js/vortex.js as the page, so what is tested is what is shown.
// Reads {storms: [season files], airports: [[id, lat, lon, hours from UTC]], times: {"sid id": hour}}. For every storm and airport: the local days on which the center
// was within 300 km while it was a tropical or subtropical cyclone with 34 knots or more, the strongest wind of the model on those whole days, and its wind at the time asked for.
import { readFileSync } from "node:fs";
import { Track, vortex, windAt, offset, KT } from "../assets/js/vortex.js";

const q = JSON.parse(readFileSync(0, "utf8")), NEAR = 300e3, STEP = 1 / 6, out = [], f = v => v == null ? null : +v.toFixed(2);
for (const file of q.storms) for (const rec of JSON.parse(readFileSync(file, "utf8")).storms) {
  if (!["NA", "EP"].includes(rec.basin) || !rec.w.some(w => w >= 34)) continue; const track = new Track(rec), now = Array.from({ length: Math.floor(track.end / STEP) + 1 }, (_, i) => track.at(i * STEP)), t0 = track.t0.getTime() / 36e5;
  let last = -99; const warm = now.map(s => { if (q.tropical.includes(s.st)) last = s.h; return s.w >= 34 && s.h - last < 24; }), live = now.map((s, i) => s.w >= 34 && q.tropical.includes(s.st));
  for (const [id, lat, lon, zone] of q.airports) {
    const day = h => Math.floor((t0 + h + zone) / 24), days = new Set(); let near = 1e12;
    for (let i = 0; i < now.length; i += 3) { if (!live[i]) continue; const r = Math.hypot(...offset(now[i], lat, lon)); near = Math.min(near, r); if (r <= NEAR) days.add(day(now[i].h)); } if (!days.size) continue;
    // side: angle from the direction in which the storm moves to the airport, positive to the right
    const at = s => { const o = vortex(s, rec.basin), [x, y] = offset(o, lat, lon), uv = windAt(o, x, y); return [Math.hypot(...uv) / KT, (Math.atan2(-uv[0], -uv[1]) * 180 / Math.PI + 360) % 360, Math.hypot(x, y) / 1000, o.rm / 1000, s.w, Math.atan2(x * s.v - y * s.u, x * s.u + y * s.v) * 180 / Math.PI]; };
    let top = null; now.forEach((s, i) => { if (!warm[i] || !days.has(day(s.h))) return; const a = at(s); if (!top || a[0] > top[1]) top = [s.h, ...a]; });
    const h = q.times[`${rec.sid} ${id}`], then = h == null || h < 0 || h > track.end || track.at(h).w == null ? Array(6).fill(null) : at(track.at(h)); out.push([rec.sid, id, f(near / 1000), Math.min(...days), Math.max(...days), ...top.map(f), ...then.map(f)]);
  }
}
process.stdout.write(JSON.stringify(out));
