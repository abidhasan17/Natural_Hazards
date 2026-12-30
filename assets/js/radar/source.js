// Finds and reads scans in NOAA's NEXRAD archive on Amazon Web Services, straight from the
// browser. The bucket is public and run by Unidata for the NOAA Open Data Dissemination program.

import { readVolume } from "./level2.js";
import { unfold } from "./unfold.js";

const BUCKET = "https://unidata-nexrad-level2.s3.amazonaws.com/";

/** Scans of one radar between two dates: [{key, when}]. */
export async function listScans(site, from, to) {
  const out = [];
  for (let d = new Date(Date.UTC(from.getUTCFullYear(), from.getUTCMonth(), from.getUTCDate())); d <= to; d = new Date(+d + 864e5)) {
    const prefix = `${d.toISOString().slice(0, 10).replaceAll("-", "/")}/${site}/`; let token = "";
    do {
      const r = await fetch(`${BUCKET}?list-type=2&prefix=${prefix}${token && "&continuation-token=" + encodeURIComponent(token)}`); if (!r.ok) throw new Error("radar archive: " + r.status);
      const x = await r.text();
      for (const [, key] of x.matchAll(/<Key>([^<]+)<\/Key>/g)) {
        const m = key.match(/(\d{8})_(\d{6})(?:_V\d\d)?(?:\.gz)?$/); if (!m) continue;               // skips _MDM and .tar files
        const [a, b] = [m[1], m[2]], when = new Date(`${a.slice(0, 4)}-${a.slice(4, 6)}-${a.slice(6)}T${b.slice(0, 2)}:${b.slice(2, 4)}:${b.slice(4)}Z`);
        if (when >= from && when <= to) out.push({ key, when });
      }
      token = x.match(/<NextContinuationToken>([^<]+)</)?.[1] ?? "";
    } while (token);
  }
  return out.sort((a, b) => a.when - b.when);
}

async function* pieces(stream, seen) { const r = stream.getReader(); try { for (;;) { const { value, done } = await r.read(); if (done) return; seen?.(value.length); yield value; } } finally { r.cancel().catch(() => {}); } }

/** The lowest tilt of one scan: {site, lat, lon, ref, vel, rho} with vel.v unfolded, in m/s. */
export async function readScan(key, progress) {
  const res = await fetch(BUCKET + key); if (!res.ok) throw new Error("radar file: " + res.status);
  let got = 0; const count = new TransformStream({ transform(c, out) { got += c.length; progress?.(got); out.enqueue(c); } });
  let stream = res.body.pipeThrough(count); if (key.endsWith(".gz")) stream = stream.pipeThrough(new DecompressionStream("gzip"));
  return lowest(await readVolume(pieces(stream)));
}

/** Pick reflectivity, velocity and correlation out of the sweeps. */
export function lowest(vol) {
  const pick = name => { const s = vol.sweeps.find(q => q[name] && (name !== "ref" || !q.vel || vol.sweeps.length === 1)) ?? vol.sweeps.find(q => q[name]); return s && { ...s[name], az: s.az, elev: s.elev, start: s.start, nyquist: s.nyquist }; };
  const out = { site: vol.site, lat: vol.lat, lon: vol.lon, ref: pick("ref"), vel: pick("vel"), rho: pick("rho") }, v = vol.sweeps.find(s => s.vel);
  if (v) out.vel.v = unfold(v);
  return out;
}
