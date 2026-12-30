// Gust, direction and pressure at one spot while a tornado passes. Used by the tornado pages and the house scene.

import { fit, ink, efInk, EF_LIMITS, speed, unitName } from "./state.js";
import { MPH } from "./twister.js";
import { ticks } from "./plots.js";

const KT = 0.514444;
/**
 * rows: [{t (s), v (m/s), p (Pa)}]; way(row): direction the wind blows to, radians from east;
 * now: seconds of a moving mark, or null; marks: [{v (m/s), t (s)}] small flags on the curve.
 */
export function passChart(canvas, { rows, span, way, now = null, marks = [] }) {
  const [g, W, H] = fit(canvas), l = 46, a0 = 12, a1 = H - 146, p0 = H - 92, p1 = H - 26, X = t => l + (t + span) / (2 * span) * (W - l - 10), topV = Math.max(...rows.map(r => r.v));
  const ys = ticks(Math.max(speed(topV / KT) * 1.05, speed(70 * MPH / KT)), 4), Y = v => a1 - speed(v / KT) / ys.at(-1) * (a1 - a0), low = Math.max(...rows.map(r => r.p)) / 100, P = v => p0 + v / 100 / Math.max(5, low * 1.08) * (p1 - p0);
  g.clearRect(0, 0, W, H); g.font = `500 12px "National Park", sans-serif`; g.textBaseline = "middle"; g.lineWidth = 1;
  EF_LIMITS.forEach((v, r) => { const y1 = Math.max(a0, Y((EF_LIMITS[r + 1] ?? 999) * MPH)), y0 = Y(v * MPH); if (y0 <= a0) return; g.fillStyle = efInk(r, 0.16); g.fillRect(l, y1, W - l - 10, y0 - y1); g.fillStyle = ink("ink"); g.textAlign = "right"; if (y0 - y1 > 13) g.fillText(`EF${r}`, W - 15, y0 - 8); });
  g.textAlign = "right"; for (const v of ys) { const y = a1 - v / ys.at(-1) * (a1 - a0); g.strokeStyle = ink("ink", v ? 0.16 : 1); g.beginPath(); g.moveTo(l, Math.round(y) + 0.5); g.lineTo(W - 10, Math.round(y) + 0.5); g.stroke(); g.fillStyle = ink("ink"); g.fillText(v, l - 7, y); }
  g.strokeStyle = ink("magenta"); g.lineWidth = 2.4; g.lineJoin = "round"; g.beginPath(); rows.forEach((r, k) => k ? g.lineTo(X(r.t), Y(r.v)) : g.moveTo(X(r.t), Y(r.v))); g.stroke();
  for (const m of marks) { g.beginPath(); g.arc(X(m.t), Y(m.v), 4, 0, 7); g.fillStyle = ink("flag"); g.fill(); g.lineWidth = 1.5; g.strokeStyle = ink("water"); g.stroke(); }
  const n = Math.max(8, Math.floor((W - l) / 34)); g.strokeStyle = g.fillStyle = ink("ink"); g.lineWidth = 1.4;             // arrows blow with the wind
  for (let k = 0; k <= n; k++) { const r = rows[Math.round(k / n * (rows.length - 1))], x = Math.min(W - 20, Math.max(l + 8, X(r.t))), y = a1 + 26, h = way(r), s = 5 + 7 * r.v / topV, dx = Math.cos(h), dy = -Math.sin(h); g.beginPath(); g.moveTo(x - dx * s, y - dy * s); g.lineTo(x + dx * s, y + dy * s); g.stroke(); g.beginPath(); g.moveTo(x + dx * (s + 2.5), y + dy * (s + 2.5)); g.lineTo(x + dx * (s - 4) - dy * 3.4, y + dy * (s - 4) + dx * 3.4); g.lineTo(x + dx * (s - 4) + dy * 3.4, y + dy * (s - 4) - dx * 3.4); g.fill(); }
  g.strokeStyle = ink("ink"); g.lineWidth = 1; g.beginPath(); g.moveTo(l, p0 + 0.5); g.lineTo(W - 10, p0 + 0.5); g.stroke(); g.textAlign = "right"; for (const v of ticks(low, 2)) if (v <= low * 1.08 || v === 0) g.fillText(v ? `−${v}` : "0", l - 7, P(v * 100));
  g.strokeStyle = ink("ts"); g.lineWidth = 2.2; g.beginPath(); rows.forEach((r, k) => k ? g.lineTo(X(r.t), P(r.p)) : g.moveTo(X(r.t), P(r.p))); g.stroke();
  g.fillStyle = ink("ink"); g.textAlign = "left"; g.fillText(`Gust, ${unitName()}`, l + 4, a0 - 4); g.fillText("Pressure, hPa", l + 4, p0 - 9); g.textAlign = "center";
  const step = [1, 2, 5, 10, 20, 30, 60].find(s => span / s <= 7) ?? 60; for (let t = -Math.floor(span / step) * step; t <= span; t += step) { g.fillText(t ? (t > 0 ? "+" : "−") + Math.abs(t) + (t + step > span ? " s" : "") : "closest", Math.min(W - 24, X(t)), H - 8); g.fillRect(X(t) - 0.5, p1 + 2, 1, 5); }
  if (now != null && Math.abs(now) <= span) { g.strokeStyle = ink("ink"); g.lineWidth = 1.6; g.beginPath(); g.moveTo(X(now), a0); g.lineTo(X(now), p1); g.stroke(); }
}
