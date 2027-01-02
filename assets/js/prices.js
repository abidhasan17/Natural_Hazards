// Losses of different years in the same prices. Written by pipeline/prices.py: CPI-U, all items, yearly means, Bureau of Labor Statistics.
// Prices only: that there are more people and more things to lose today is not in it.

import { money } from "./state.js";

export const PRICES = 2024;
const FIRST = 1913, CPI = [9.883, 10.017, 10.108, 10.883, 12.825, 15.042, 17.333, 20.042, 17.85, 16.75, 17.05, 17.125, 17.542, 17.7, 17.358, 17.158, 17.158, 16.7, 15.208, 13.642, 12.933, 13.383, 13.725, 13.867, 14.383, 14.092, 13.908, 14.008, 14.725, 16.333, 17.308, 17.592, 17.992, 19.517, 22.325, 24.042, 23.808, 24.067, 25.958, 26.55, 26.767, 26.85, 26.775, 27.183, 28.092, 28.858, 29.15, 29.575, 29.892, 30.25, 30.625, 31.017, 31.508, 32.458, 33.358, 34.783, 36.683, 38.825, 40.492, 41.817, 44.4, 49.308, 53.817, 56.908, 60.608, 65.233, 72.575, 82.408, 90.925, 96.5, 99.6, 103.883, 107.567, 109.608, 113.625, 118.258, 123.967, 130.658, 136.192, 140.317, 144.458, 148.225, 152.383, 156.85, 160.517, 163.008, 166.575, 172.2, 177.067, 179.875, 183.958, 188.883, 195.292, 201.592, 207.342, 215.303, 214.537, 218.056, 224.939, 229.594, 232.957, 236.736, 237.017, 240.007, 245.12, 251.107, 255.657, 258.811, 270.97, 292.655, 304.702, 313.689, 321.943, 333.067];
/** Dollars of a year in prices of 2024, or NaN before 1913 and after the last year. */
export const inPrices = (usd, year) => usd * CPI[PRICES - FIRST] / (CPI[year - FIRST] ?? NaN);
/** " $1.2 billion in 2024 prices" for a sentence, or "" where it says nothing new. */
export const thenToday = (usd, year) => { const v = inPrices(usd, year); return v > 0 && year !== PRICES ? `${money(v)} in ${PRICES} prices` : ""; };
