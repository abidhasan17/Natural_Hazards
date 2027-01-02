// An event with everything around it as files: what it was, its track, the airports, the balloon, the sources, and programs that draw it.
// Plain function of its data, so that tests/test_package.py can build one and run the program inside.

const cell = v => v == null || v !== v ? "" : /[",\n]/.test(v) ? `"${String(v).replaceAll('"', '""')}"` : String(v), csv = (head, rows) => [head, ...rows].map(r => r.map(cell).join(",")).join("\n") + "\n", r2 = v => v == null ? null : +v.toFixed(2), utc = ms => new Date(ms).toISOString().slice(0, 16) + "Z";
const AIR = ["utc", "temperature_c", "dewpoint_c", "direction_deg", "wind_kt", "gust_kt", "pressure_hpa", "rain_mm"], air = r => [utc(r.at), r2(r.t), r2(r.d), r.deg, r.kt, r.gust, r2(r.p), r2(r.rain)];

/**
 * event: { title, slug, begin, end, facts: [[name, value]], record }, line: [[lat, lon]], airports: [{ id, name, lat, lon, km, rows, minute }],
 * balloon: { id, name, lat, lon, km, at, levels, values: [[name, value, unit, meaning]] } or null, asked: [addresses], sources: [text], programs: { py, m }
 */
export function packageFiles({ event, line, airports, balloon, asked, sources, programs, page, when = new Date() }) {
  const box = event.slug + "/", files = [], add = (name, data) => files.push([box + name, data]), day = when.toISOString().slice(0, 10);
  add("README.txt", [event.title, "", ...event.facts.map(([a, b]) => `${a}: ${b}`), "", "Put together by the Natural Hazards Record on " + day + ": " + page, "", "FILES", "event.json            what is on record about the event", "track.geojson         its track", "airports.csv          reports of the airports nearby, all in one table",
    ...airports.filter(a => a.minute).map(a => `airport_${a.id}.csv${" ".repeat(Math.max(1, 10 - a.id.length))}one-minute data of ${a.name}`), ...(balloon ? [`balloon.csv           weather balloon of ${balloon.name} (${balloon.id}), ${utc(balloon.at)}, ${Math.round(balloon.km)} km away`, "balloon_values.csv    what was computed from it"] : []), "sources.txt           sources, and the addresses that were asked", "plot_event.py, .m     draw the figures, in Python (pandas, matplotlib) and MATLAB",
    "", "READ THIS FIRST", "Wind near a tornado is not the wind of the tornado. An airport close to it measures the thunderstorm around it: the cold air that runs out of", "the storm (gust front, rear-flank downdraft), or the air that flows in. Ratings and winds of tornadoes are read from damage.", "A balloon can be far away and hours old, and may have risen in other air. Look at its distance and time.", "All times are UTC. Empty fields: not measured or not reported. Nothing was filled in.", "For research and teaching, not for design."].join("\n") + "\n");
  add("event.json", JSON.stringify({ title: event.title, begin_utc: utc(event.begin), end_utc: utc(event.end), ...Object.fromEntries(event.facts.map(([a, b]) => [a.toLowerCase().replace(/[^a-z0-9]+/g, "_"), b])), record: event.record }, null, 1));
  add("track.geojson", JSON.stringify({ type: "FeatureCollection", features: [{ type: "Feature", properties: { title: event.title }, geometry: line.length > 1 ? { type: "LineString", coordinates: line.map(([a, o]) => [o, a]) } : { type: "Point", coordinates: [line[0][1], line[0][0]] } }, ...airports.map(a => ({ type: "Feature", properties: { airport: a.id, name: a.name, distance_km: r2(a.km) }, geometry: { type: "Point", coordinates: [a.lon, a.lat] } }))] }));
  add("airports.csv", csv(["airport", "name", "lat", "lon", "distance_km", ...AIR, "weather", "peak_wind_utc", "peak_wind_kt", "peak_wind_direction_deg"], airports.flatMap(a => a.rows.map(r => [a.id, a.name, a.lat, a.lon, r2(a.km), ...air(r), r.code, r.peak ? utc(r.peak.at) : null, r.peak?.kt, r.peak?.deg]))));
  for (const a of airports) if (a.minute) add(`airport_${a.id}.csv`, csv(AIR, a.minute.map(air)));
  if (balloon) { add("balloon.csv", csv(["pressure_hpa", "height_m", "temperature_c", "dewpoint_c", "direction_deg", "wind_kt", "u_ms", "v_ms"], balloon.levels.map(l => [l.p, l.z, l.t, l.d, l.deg, l.kt, r2(l.u), r2(l.v)]))); add("balloon_values.csv", csv(["what", "value", "unit", "meaning"], balloon.values)); }
  add("sources.txt", ["SOURCES", ...sources, "", "ADDRESSES ASKED ON " + day, ...asked].join("\n") + "\n"); add("plot_event.py", programs.py); add("plot_event.m", programs.m); return files;
}
