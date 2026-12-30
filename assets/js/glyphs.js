// Meteorological symbols drawn on canvas.

/**
 * The tropical cyclone symbol. Open center below hurricane force, filled above, arms
 * reversed in the southern hemisphere. turn: rotation in radians.
 */
export function cyclone(g, x, y, r, { fill, paper, open = false, south = false, turn = 0 }) {
  const s = south ? -1 : 1;
  g.save(); g.translate(x, y); g.scale(s, 1); g.rotate(-turn);
  g.fillStyle = fill; g.strokeStyle = paper; g.lineWidth = r * 0.42; g.lineJoin = "round";
  const arm = a => {
    // Outward along the arm the angle falls, so the storm winds up counterclockwise.
    const p = (q, rr) => [Math.cos(q) * rr, -Math.sin(q) * rr];
    g.moveTo(...p(a + 0.5, r * 0.98));
    for (let i = 0; i <= 10; i++) { const u = i / 10; g.lineTo(...p(a + 0.5 - 1.75 * u, r * (0.98 + 1.02 * u))); }
    for (let i = 10; i >= 0; i--) { const u = i / 10; g.lineTo(...p(a - 0.62 - 0.63 * u, r * (0.96 + 1.02 * u * u))); }
    g.closePath();
  };
  g.beginPath(); arm(Math.PI / 2); arm(-Math.PI / 2); g.stroke(); g.fill();
  g.beginPath(); g.arc(0, 0, r, 0, 7); g.stroke(); g.fill();
  g.beginPath(); g.arc(0, 0, r * (open ? 0.62 : 0.3), 0, 7); g.fillStyle = paper; g.fill();
  g.restore();
}

/** Wind barb: pennant 50 kt, full barb 10, half barb 5. Barbs sit on the low-pressure side. */
export function barb(g, x, y, kt, from, size, south, color) {
  let v = Math.round(kt / 5) * 5;
  g.save(); g.translate(x, y); g.strokeStyle = g.fillStyle = color; g.lineWidth = 1.3; g.lineCap = "round";
  if (v < 5) { g.beginPath(); g.arc(0, 0, 2.6, 0, 7); g.stroke(); g.restore(); return; }
  g.rotate(from * Math.PI / 180);
  const side = south ? -1 : 1, L = size, b = size * 0.42, gap = size * 0.14;
  let p = -L;
  g.beginPath(); g.moveTo(0, 0); g.lineTo(0, -L); g.stroke();
  while (v >= 50) { g.beginPath(); g.moveTo(0, p); g.lineTo(side * b, p + gap * 0.2); g.lineTo(0, p + gap * 1.25); g.fill(); p += gap * 1.55; v -= 50; }
  while (v >= 10) { g.beginPath(); g.moveTo(0, p); g.lineTo(side * b, p - gap * 0.9); g.stroke(); p += gap; v -= 10; }
  if (v >= 5) { if (p === -L) p += gap; g.beginPath(); g.moveTo(0, p); g.lineTo(side * b * 0.55, p - gap * 0.5); g.stroke(); }
  g.restore();
}

/** Compass rose as line segments on a unit disc, x east and y north, for drawing in perspective. */
export function roseLines() {
  const thin = [], bold = [];
  const at = (deg, r) => [Math.sin(deg * Math.PI / 180) * r, Math.cos(deg * Math.PI / 180) * r];
  for (let d = 0; d < 360; d += 2) thin.push([at(d, 1), at(d, d % 10 ? 0.965 : 0.935)]);
  for (let d = 0; d < 360; d += 30) bold.push([at(d, 1), at(d, 0.9)]);
  for (const r of [1, 0.72]) for (let d = 0; d < 360; d += 4) thin.push([at(d, r), at(d + 4, r)]);
  for (let d = 0; d < 360; d += 5) thin.push([at(d, 0.72), at(d, d % 15 ? 0.7 : 0.675)]);
  bold.push([at(0, 0.62), at(180, 0.62)], [at(90, 0.62), at(270, 0.62)], [at(0, 0.62), at(9, 0.53)], [at(0, 0.62), at(-9, 0.53)]);
  return { thin, bold };
}

/** The two-flag hurricane signal, one storm flag, or two gale pennants, as inline SVG. */
export function signal(kt) {
  const square = y => `<path d="M3 ${y}h13v10H3z" fill="var(--flag)"/><path d="M7.3 ${y + 3.3}h4.4v3.4H7.3z" fill="#15181b"/>`;
  const pennant = y => `<path d="M3 ${y}l14 4.5L3 ${y + 9}z" fill="var(--flag)"/>`;
  const [flags, name] = kt >= 64 ? [square(1) + square(12), "hurricane-force"] : kt >= 48 ? [square(1), "storm-force"]
    : kt >= 34 ? [pennant(1) + pennant(12), "gale-force"] : ["", ""];
  return flags && `<svg viewBox="0 0 18 24" width="16" height="22" role="img" aria-label="${name} wind signal"><path d="M2 0v24" stroke="var(--ink)" stroke-width="2"/>${flags}</svg>`;
}
