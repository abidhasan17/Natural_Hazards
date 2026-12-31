// One season: every track on one chart, a player, and the list of storms.

import { load, loadIf, allStorms, el, on, keepDrawn, fit, ink, classInk, classOf, CLASS_NAME, CLASS_SHORT, BASIN, title, slug, wind, tip, strong,
  day, dateRange, count, money, calm } from "../state.js";
import { ChartMap, drawTrack } from "../map.js";
import { cyclone, signal } from "../glyphs.js";
import { scaleKey, thumb, LIGHT_TEXT } from "../parts.js";

const VIEWS = { all: { w: 28, e: 12, s: -46, n: 60 }, NA: { w: -101, e: -8, s: 4, n: 54 }, EP: { w: -180, e: -84, s: 1, n: 40 },
  WP: { w: 98, e: 180, s: -1, n: 52 }, NI: { w: 44, e: 101, s: -1, n: 31 }, SI: { w: 28, e: 136, s: -42, n: 1 },
  SP: { w: 132, e: -132, s: -44, n: 1 }, SA: { w: -62, e: -12, s: -44, n: 1 } };

export default async function season(room, year) {
  year = +year;
  if (!(await allStorms()).some(s => s.season === year)) {
    room.append(el("section", { class: "band" }, el("h1", {}, `${year} season`), el("p", { class: "prose", style: { "margin-top": "12px" } }, "IBTrACS has no storm on record for this season. That says more about who was watching than about the weather. ", el("a", { href: "#hurricanes" }, "Pick another year"), ".")));
    return;
  }
  const [file, all, images, losses] = await Promise.all([
    load(`data/seasons/${year}.json`), allStorms(), loadIf("data/images.json", {}), loadIf("data/losses.json", { storms: {} })]);
  const sum = new Map(all.filter(s => s.season === year).map(s => [s.sid, s]));
  const storms = file.storms.map(r => {
    const s = sum.get(r.sid), a = Date.parse(r.t0);
    return { ...s, rec: r, a, b: a + r.t.at(-1) * 3600e3, lat: r.lat.map(v => v / 100), lon: r.lon.map(v => v / 100), cls: r.w.map(classOf), loss: losses.storms[r.sid] };
  });
  const from = Math.min(...storms.map(s => s.a)), to = Math.max(...storms.map(s => s.b));
  const years = [...new Set(all.map(s => s.season))].sort((p, q) => p - q), at = years.indexOf(year);
  let clock = to, lit = null, playing = 0;

  // --- heading ------------------------------------------------------------------------------
  const strongest = storms.filter(s => s.w != null).sort((p, q) => q.w - p.w || (p.p ?? 9999) - (q.p ?? 9999))[0];
  const deepest = storms.filter(s => s.p != null).sort((p, q) => p.p - q.p)[0];
  const n = c => storms.filter(s => s.w != null && s.w >= c).length;
  const figures = el("dl", { class: "block" });
  const say = (dt, dd, note) => el("div", {}, el("dt", {}, dt), el("dd", {}, dd), note && el("dd", {}, note));
  const fillFigures = () => figures.replaceChildren(...[
    say("Storms of 34 kt or more", count(n(34)), `${count(storms.length)} ${storms.length === 1 ? "system" : "systems"} on record`),
    say("Hurricane force, 64 kt or more", count(n(64)), `${count(n(96))} reached Category 3 or higher`),
    say("Accumulated cyclone energy", count(storms.reduce((t, s) => t + s.ace, 0)), "10⁴ kt², all basins"),
    strongest && say("Strongest wind", wind(strongest.w), el("a", { href: "#" + slug(strongest.sid) }, title(strongest))),
    deepest && say("Lowest pressure", `${deepest.p} hPa`, el("a", { href: "#" + slug(deepest.sid) }, title(deepest)))].filter(Boolean));
  fillFigures(); on(window, "unit", fillFigures);

  const step = (i, name, mark) => years[i] ? el("a", { class: "key", href: `#hurricanes-${years[i]}`, "aria-label": `${name}, ${years[i]}` }, mark) : null;
  const chart = el("div", { style: { height: "clamp(270px, 37vw, 500px)" } });
  const present = ["NA", "EP", "WP", "NI", "SI", "SP", "SA"].filter(b => storms.some(s => s.basin === b));
  const basins = el("fieldset", { class: "cells" }, el("legend", { class: "hush" }, "Part of the world"),
    ["all", ...present].map((b, i) => el("label", {}, el("input", { type: "radio", name: "basin", value: b, id: "view-" + b, checked: !i, onchange: () => pick(b) }), el("span", {}, b === "all" ? "World" : BASIN[b]))));

  const play = el("button", { class: "burgee", type: "button", onclick: () => playing ? stop() : start() }, "Play the season");
  const slider = el("input", { type: "range", id: "clock", min: 0, max: 1000, value: 1000, "aria-label": "Date" });
  const dateOut = el("output", { for: "clock" });
  const list = el("table", { class: "storms" });
  room.append(
    el("header", { class: "lead" },
      el("p", { class: "crumb" }, el("a", { href: "#hurricanes" }, "All years")),
      el("div", { class: "titleyear" }, step(at - 1, "Previous season", "‹"), el("h1", {}, `${year} season`), step(at + 1, "Next season", "›"))),
    el("section", { class: "band" }, el("div", { style: { margin: "0 0 24px" } }, figures),
      el("div", { class: "row between", style: { "margin-bottom": "12px" } }, basins, scaleKey()),
      chart,
      el("div", { class: "player" }, play, el("label", { class: "slide" }, slider), dateOut),
      el("p", { class: "note", style: { "margin-top": "10px" } },
        `Tracks: IBTrACS v04r01, U.S. best-track winds (1-minute). Southern Hemisphere seasons run from July to June and carry the later year, so this one starts in July ${year - 1} there.${year > all.now ? " This season is under way in the Southern Hemisphere only." : ""}${storms.some(s => s.rec.provisional) ? ` Tracks from ${year} are provisional until each agency finishes its review.` : ""}`)),
    el("section", { class: "band", style: { "padding-top": "0" } }, el("h2", {}, "Storms of the season"), el("div", { class: "row between" }, el("p", { class: "note" }, "Press a heading to sort. Damage is in dollars of the year unless the storm page says otherwise; an empty cell means the sources used here give no figure, not that there was no loss.")), list));

  // --- chart ----------------------------------------------------------------------------------
  let basin = "all";
  const map = new ChartMap(chart, VIEWS.all, {
    over(g) {
      const live = clock < to;
      for (const s of storms) {
        if (s === lit || s.a > clock) continue;
        const done = s.b <= clock, i = done ? s.lat.length - 1 : indexAt(s, clock);
        drawTrack(g, map, s.lat, s.lon, k => classInk(s.cls[k]), { width: map.k > 9 ? 2.4 : 1.6, upto: i, alpha: lit || (live && done) ? 0.28 : 1, halo: map.k > 9 && !lit });
      }
      if (lit) drawTrack(g, map, lit.lat, lit.lon, k => classInk(lit.cls[k]), { width: 4 });
      for (const s of storms) if (live && s.a <= clock && s.b >= clock) head(g, s, indexAt(s, clock));
      if (lit) label(g, lit, lit.lat.length >> 1);
    },
    hover(lat, lon, e, p) {
      const s = p ? nearest(p) : null;
      if (s !== lit) { lit = s; map.grip.classList.toggle("hit", !!s); mark(); map.paint(); }
      s ? tip(e, strong(title(s)), `${wind(s.w)}${s.p ? `, ${s.p} hPa` : ""}`, dateRange(new Date(s.a), new Date(s.b))) : tip(null);
    },
    tap(lat, lon, e, p) { const s = nearest(p); if (s) location.hash = slug(s.sid); },
  }, { label: `Tracks of the ${year} season` });

  function indexAt(s, ms) {
    const h = (ms - s.a) / 3600e3, t = s.rec.t; let i = 0;
    while (i < t.length - 2 && t[i + 1] <= h) i++;
    return Math.min(t.length - 1, i + (h - t[i]) / (t[i + 1] - t[i] || 1));
  }
  function spot(s, i) {
    const a = Math.floor(i), b = Math.min(a + 1, s.lat.length - 1), f = i - a;
    let d = s.lon[b] - s.lon[a]; d -= 360 * Math.round(d / 360);
    return [map.x(s.lon[a] + d * f), map.y(s.lat[a] + (s.lat[b] - s.lat[a]) * f)];
  }
  function head(g, s, i) {
    const [x, y] = spot(s, i), kt = s.rec.w[Math.floor(i)], south = s.lat[0] < 0;
    cyclone(g, x, y, 5 + Math.max(0, (kt ?? 30) - 30) / 26, { fill: classInk(classOf(kt)), paper: ink("water"), open: !(kt >= 64), south, turn: calm() ? 0 : clock / 3600e3 / 5 });
    if (s.name && kt >= 34) label(g, s, i);
  }
  function label(g, s, i) {
    const [x, y] = spot(s, i);
    g.font = `600 14px "Sofia Sans", sans-serif`; g.textBaseline = "middle"; g.textAlign = "left";
    g.lineWidth = 4; g.lineJoin = "round"; g.strokeStyle = ink("water"); g.fillStyle = ink("ink");
    const t = s.name || "Unnamed"; g.strokeText(t, x + 13, y - 11); g.fillText(t, x + 13, y - 11);
  }
  function nearest([px, py]) {
    let best = null, near = 11;
    for (const s of storms) {
      let was = null;
      for (let i = 0; i < s.lat.length; i++) {
        const q = [map.x(s.lon[i]), map.y(s.lat[i])];
        if (was && Math.abs(q[0] - was[0]) < 200) {
          const dx = q[0] - was[0], dy = q[1] - was[1], f = Math.max(0, Math.min(1, ((px - was[0]) * dx + (py - was[1]) * dy) / (dx * dx + dy * dy || 1)));
          const d = Math.hypot(px - was[0] - f * dx, py - was[1] - f * dy);
          if (d < near) { near = d; best = s; }
        }
        was = q;
      }
    }
    return best;
  }
  function pick(b) { basin = b; map.home = VIEWS[b]; map.show(VIEWS[b], true); rows(); }

  // --- player -----------------------------------------------------------------------------------
  const showDate = () => { dateOut.value = clock >= to ? "Whole season" : day(new Date(clock)); };
  slider.addEventListener("input", () => { stop(); clock = from + (to - from) * slider.value / 1000; showDate(); map.paint(); });
  function start() {
    if (clock >= to) clock = from;
    lit = null; play.textContent = "Pause";
    const pace = (to - from) / 26000; let last = performance.now();
    const tick = now => {
      clock = Math.min(to, clock + pace * Math.min(60, now - last)); last = now;
      slider.value = 1000 * (clock - from) / (to - from); showDate(); map.paint();
      if (clock < to) playing = requestAnimationFrame(tick); else stop();
    };
    playing = requestAnimationFrame(tick);
  }
  function stop() { cancelAnimationFrame(playing); playing = 0; play.textContent = "Play the season"; }
  on(document, "visibilitychange", () => document.hidden && stop());
  on(window, "hashchange", stop);
  showDate();

  // --- list ----------------------------------------------------------------------------------------
  const damage = s => s.loss?.damage?.usd ?? null;
  const COLS = [["name", "Storm", s => s.name || "~"], ["start", "Dates", s => s.a], ["w", "Peak wind", s => s.w ?? -1, 1], ["p", "Lowest pressure", s => s.p ?? 2000],
    ["lf", "Wind at landfall", s => s.lf ?? -1, 1], ["ace", "ACE", s => s.ace, 1], ["dmg", "Damage", s => damage(s) ?? -1, 1]];
  let sort = "start", down = false;
  function rows() {
    const key = COLS.find(c => c[0] === sort)[2];
    const some = storms.filter(s => basin === "all" || s.basin === basin).sort((p, q) => { const a = key(p), b = key(q); return (a < b ? -1 : a > b ? 1 : p.a - q.a) * (down ? -1 : 1); });
    const heads = COLS.map(([id, name, , desc], i) => el("th", { class: i > 1 ? "r" : null, scope: "col", "aria-sort": sort === id ? (down ? "descending" : "ascending") : null },
      el("button", { type: "button", onclick: () => { down = sort === id ? !down : !!desc; sort = id; rows(); } }, name)));
    heads.splice(2, 0, el("th", { scope: "col" }, "Wind over its lifetime"));
    list.replaceChildren(el("thead", {}, el("tr", {}, heads)), el("tbody", {}, some.map(s => {
      const life = el("canvas", { class: "life", "aria-hidden": "true" }), c = classOf(s.w), flag = el("span");
      flag.innerHTML = signal(s.w ?? 0);
      s.row = el("tr", { onpointerenter: () => { lit = s; map.paint(); }, onpointerleave: () => { lit = null; map.paint(); } },
        el("td", {}, el("div", { class: "who" }, thumb(images, s, 58), el("div", {}, el("a", { href: "#" + slug(s.sid) }, title(s)), el("small", {}, BASIN[s.basin])), flag)),
        el("td", { "data-l": "Dates" }, dateRange(new Date(s.a), new Date(s.b)).replace(` ${year}`, "")),
        el("td", { class: "lifecell" }, life),
        el("td", { class: "r", "data-l": "Peak wind" }, s.w == null ? "" : [wind(s.w) + " ", c > 0 && el("span", { class: "pill", title: CLASS_NAME[c], style: { background: `var(--${["td", "ts", "c1", "c2", "c3", "c4", "c5"][c]})`, color: LIGHT_TEXT[c] } }, CLASS_SHORT[c])]),
        el("td", { class: "r", "data-l": "Lowest pressure" }, s.p ? `${s.p} hPa` : ""),
        el("td", { class: "r", "data-l": "Wind at landfall" }, s.lf ? wind(s.lf) : ""),
        el("td", { class: "r", "data-l": "ACE" }, s.ace ? s.ace.toFixed(1) : ""),
        el("td", { class: "r", "data-l": "Damage" }, damage(s) ? money(damage(s)) : ""));
      s.life = life;
      return s.row;
    })));
    requestAnimationFrame(lives);
  }
  const longest = Math.min(480, Math.max(...storms.map(s => s.rec.t.at(-1))));           // hours; one scale for all rows
  function lives() {
    for (const s of storms) {
      if (!s.life?.isConnected || !s.life.clientWidth) continue;
      const [g, W, H] = fit(s.life), x = h => Math.min(W, h / longest * W), mid = H / 2, t = s.rec.t;
      g.clearRect(0, 0, W, H); g.strokeStyle = ink("hair"); g.lineWidth = 1; g.beginPath(); g.moveTo(0, mid); g.lineTo(W, mid); g.stroke();
      for (let i = 0; i < t.length - 1; i++) {
        const p = Math.max(1, (s.rec.w[i] ?? 20) / 175 * H / 2), q = Math.max(1, (s.rec.w[i + 1] ?? 20) / 175 * H / 2), a = x(t[i]), b = x(t[i + 1]) + 0.4;
        g.fillStyle = classInk(s.cls[i]); g.beginPath(); g.moveTo(a, mid - p); g.lineTo(b, mid - q); g.lineTo(b, mid + q); g.lineTo(a, mid + p); g.fill();
      }
    }
  }
  function mark() { for (const s of storms) s.row?.classList.toggle("on", s === lit); }
  rows(); on(window, "unit", rows); keepDrawn(list, lives, { unit: false });
}
