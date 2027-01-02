// Makes the site an app that opens without a network.
// Code and data: always the newest from the network; without one, the copy on the device.
// Pictures and fonts: from the device at once, renewed behind the scenes.
// The next two lines are written by pipeline/app.py. Run it before you publish a change.
const VERSION = "cd6b090406";
const SHELL = ["./", "assets/css/site.css", "assets/fjord/eruptions.jpg", "assets/fjord/fires.jpg", "assets/fjord/floods.jpg", "assets/fjord/hurricanes.jpg", "assets/fjord/quakes.jpg", "assets/fjord/tornadoes.jpg", "assets/fjord/tsunamis.jpg", "assets/fjord/winds.jpg", "assets/fjord/winter.jpg", "assets/fonts/Sofia-Sans-Extra-Condensed-ext.woff2", "assets/fonts/Sofia-Sans-Extra-Condensed.woff2", "assets/fonts/Sofia-Sans-Italic.woff2", "assets/fonts/Sofia-Sans-ext.woff2", "assets/fonts/Sofia-Sans.woff2", "assets/img/app/icon-192.png", "assets/img/icon.svg", "assets/js/airsection.js", "assets/js/canada.js", "assets/js/closeup.js", "assets/js/contour.js", "assets/js/device.js", "assets/js/eventparts.js", "assets/js/fjord/cloud.js", "assets/js/fjord/gl.js", "assets/js/fjord/land.js", "assets/js/fjord/living.js", "assets/js/fjord/weather.js", "assets/js/forecast.js", "assets/js/glyphs.js", "assets/js/ground.js", "assets/js/hazards/eruptions.js", "assets/js/hazards/fires.js", "assets/js/hazards/floods.js", "assets/js/hazards/quakes.js", "assets/js/hazards/tsunamis.js", "assets/js/hazards/winds.js", "assets/js/hazards/winter.js", "assets/js/hazards/worldfloods.js", "assets/js/lab/air.js", "assets/js/lab/aircharts.js", "assets/js/lab/analyse.js", "assets/js/lab/ask.js", "assets/js/lab/charts.js", "assets/js/lab/compoundcharts.js", "assets/js/lab/exhibit.js", "assets/js/lab/export.js", "assets/js/lab/extremes.js", "assets/js/lab/figure.js", "assets/js/lab/grib.js", "assets/js/lab/hrrr.js", "assets/js/lab/near.js", "assets/js/lab/nearcharts.js", "assets/js/lab/package.js", "assets/js/lab/passage.js", "assets/js/lab/query.js", "assets/js/lab/stats.js", "assets/js/lab/table.js", "assets/js/lab/thermo.js", "assets/js/lab/tiles.js", "assets/js/lab/together.js", "assets/js/lab/windcharts.js", "assets/js/lab/words.js", "assets/js/lab/zip.js", "assets/js/labs/basin.js", "assets/js/labs/bench.js", "assets/js/labs/blaze.js", "assets/js/labs/burst.js", "assets/js/labs/chamber.js", "assets/js/labs/cyclone.js", "assets/js/labs/drift.js", "assets/js/labs/erupt.js", "assets/js/labs/flood.js", "assets/js/labs/gl.js", "assets/js/labs/haze.js", "assets/js/labs/hurricane.js", "assets/js/labs/index.js", "assets/js/labs/inflow.js", "assets/js/labs/lava.js", "assets/js/labs/membrane.js", "assets/js/labs/pour.js", "assets/js/labs/shallow.js", "assets/js/labs/snow.js", "assets/js/labs/spread.js", "assets/js/labs/storm3d.js", "assets/js/labs/surf.js", "assets/js/labs/tornado.js", "assets/js/labs/whirl.js", "assets/js/labs/whirl3d.js", "assets/js/labs/world.js", "assets/js/landfall.js", "assets/js/local.js", "assets/js/main.js", "assets/js/map.js", "assets/js/modelsection.js", "assets/js/pages/address.js", "assets/js/pages/app.js", "assets/js/pages/compound.js", "assets/js/pages/datasets.js", "assets/js/pages/engineering.js", "assets/js/pages/forecast.js", "assets/js/pages/hazards.js", "assets/js/pages/house.js", "assets/js/pages/hurricanes.js", "assets/js/pages/methods.js", "assets/js/pages/pictures.js", "assets/js/pages/record.js", "assets/js/pages/season.js", "assets/js/pages/site-tornadoes.js", "assets/js/pages/site.js", "assets/js/pages/sources.js", "assets/js/pages/storm.js", "assets/js/pages/tornado-day.js", "assets/js/pages/tornado-year.js", "assets/js/pages/tornado.js", "assets/js/pages/tornadoes.js", "assets/js/pages/trust.js", "assets/js/pages/workbench.js", "assets/js/parts.js", "assets/js/passchart.js", "assets/js/people.js", "assets/js/pictures.js", "assets/js/plots.js", "assets/js/postcard.js", "assets/js/prices.js", "assets/js/radar/bunzip2.js", "assets/js/radar/draw.js", "assets/js/radar/level2.js", "assets/js/radar/source.js", "assets/js/radar/unfold.js", "assets/js/radar/view.js", "assets/js/radar/worker.js", "assets/js/record.js", "assets/js/refs.js", "assets/js/research.js", "assets/js/scene/camera.js", "assets/js/scene/funnel.js", "assets/js/scene/house.js", "assets/js/scene/passing.js", "assets/js/sea.js", "assets/js/shapes.js", "assets/js/shares.js", "assets/js/state.js", "assets/js/streaks.js", "assets/js/survey.js", "assets/js/today.js", "assets/js/trackmap.js", "assets/js/twister.js", "assets/js/twisters.js", "assets/js/vortex.js", "assets/js/yearpicker.js", "data/map-front.json", "data/offline.json", "manifest.webmanifest"];

const ROOT = new URL("./", self.location).pathname, shell = `shell-${VERSION}`, kept = "kept", MOST = { seen: 250, pictures: 500 };
const PICTURE = /^assets\/(?:img|fonts|fjord)\//, CODE = /^(?:$|index\.html$|manifest\.webmanifest$|assets\/(?:js|css)\/)/;

self.addEventListener("install", e => e.waitUntil(caches.open(shell).then(c => c.addAll(SHELL.map(u => new Request(u, { cache: "reload" })))).then(() => self.skipWaiting())));
self.addEventListener("activate", e => e.waitUntil((async () => { for (const k of await caches.keys()) if (k.startsWith("shell-") && k !== shell) await caches.delete(k); await self.clients.claim(); })()));

self.addEventListener("fetch", e => {
  const r = e.request, u = new URL(r.url); if (r.method !== "GET" || u.origin !== self.location.origin || !u.pathname.startsWith(ROOT) || u.search === "?keep") return;      // ?keep: the app page fills its own store
  const p = u.pathname.slice(ROOT.length); if (p !== "sw.js") e.respondWith(PICTURE.test(p) ? picture(e, r) : newest(e, r, p));
});

const late = ms => new Promise((_, no) => setTimeout(no, ms));
/** The copy on the device. Every address of the site is the one page, the rest stands behind the #. */
const copy = (r, p) => caches.match(r.mode === "navigate" || p === "index.html" ? ROOT : r, { ignoreSearch: true, ignoreVary: true });

async function newest(e, r, p) {
  const net = fetch(r), have = copy(r, p); net.catch(() => {});
  try {
    const a = await Promise.race([net, have.then(b => b ? late(r.mode === "navigate" ? 3500 : 9000) : net)]);      // a network that hardly answers is no network
    if (a.status === 200 && !CODE.test(p) && !/\.(csv|parquet)$/.test(p)) e.waitUntil(store("seen", r, a.clone()));
    return a;
  } catch { return await have ?? net; }
}

async function picture(e, r) {
  const b = await caches.match(r, { ignoreVary: true }), net = fetch(r).then(a => { if (a.ok) e.waitUntil(store("pictures", r, a.clone())); return a; });
  if (!b) return net;
  e.waitUntil(net.catch(() => {})); return b;
}

let puts = 0;
async function store(name, r, a) {
  try {
    const k = await caches.open(kept); if (await k.match(r, { ignoreVary: true })) return await k.put(r, a);
    const c = await caches.open(name); await c.put(r, a); if (++puts % 20 === 0) for (const old of (await c.keys()).slice(0, -MOST[name])) await c.delete(old);
  } catch { /* the device is full: it works without the copy, too */ }
}
