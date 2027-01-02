// A tropical cyclone at an airport: a row of data/cyclone-gusts.json (science/cyclone_gusts.py), and the wind model of the page there.

import { siteHistory } from "../vortex.js";

/** Airports of the archive have three letters in the contiguous states, four elsewhere. */
export const archiveId = icao => icao[0] === "K" ? icao.slice(1) : icao;
/** One airport as an object. hour: hours since the first point of the track. */
export const unpack = (r, airports) => { const [id, kt, adj, h, deg, km, near, model, mh, mkm, then, tdeg, missing] = r, [name, place, lat, lon] = airports[id]; return { id, name, place, lat, lon, kt, adj, h, deg, km, near, model, mh, mkm, then, tdeg, missing: !!missing }; };
/** Strongest one-minute wind of the model at a place within six hours of hour h, knots. In steps of ten minutes, the same ones as in science/cyclone_model.mjs. */
export const modelAt = (track, basin, a, tune) => siteHistory({ at: q => track.at(Math.round((a.mh - 6 + q) * 6) / 6), end: 12 }, basin, a.lat, a.lon, tune).reduce((m, r) => Math.max(m, r.kt), 0);
