# First results

Made by `python science/wind_benchmark.py baseline`, version 0.9.0. Every number can be made again with that command.

## What the fallen trees say

Mean direction of fall, in degrees to the left of the motion of the tornado, and how closely the directions agree (1: all the same, 0: no common direction). In brackets the number of trees.

| | Right of the track | Middle | Left of the track |
|---|---|---|---|
| EF0 and EF1 | +29°, 0.68 (1,493) | +28°, 0.59 (434) | +23°, 0.51 (1,140) |
| EF2 | +29°, 0.67 (534) | +24°, 0.65 (209) | +4°, 0.49 (420) |
| EF3 and more | +31°, 0.75 (527) | +37°, 0.63 (247) | -40°, 0.29 (421) |

On the right trees fell with the motion and inward. On the left the vortex works against the motion: in strong tornadoes trees there lean inward from the other side, with much scatter.

## Models on the test half

244 tornadoes with fallen trees, 373 with damage points, 129 passes at instruments (both halves). In brackets the 95% interval, from tornadoes drawn again.

**Directions of fallen trees.** Mean cosine of the error: 1 is perfect, 0 is no better than chance.

| Model | All | EF0 and EF1 | EF2 | EF3 and more | Within 45° |
|---|---|---|---|---|---|
| straight wind | 0.52 (0.48 to 0.56) | 0.53 (0.47 to 0.57) | 0.54 (0.44 to 0.63) | 0.45 (0.34 to 0.56) | 0.54 (0.50 to 0.57) |
| website, modified Rankine | 0.50 (0.46 to 0.54) | 0.50 (0.45 to 0.55) | 0.53 (0.42 to 0.62) | 0.47 (0.35 to 0.58) | 0.56 (0.52 to 0.59) |
| website, Burgers-Rott | 0.49 (0.46 to 0.54) | 0.49 (0.44 to 0.54) | 0.52 (0.42 to 0.61) | 0.47 (0.35 to 0.58) | 0.55 (0.52 to 0.58) |
| website, Baker-Sterling | 0.48 (0.45 to 0.53) | 0.48 (0.43 to 0.53) | 0.51 (0.41 to 0.60) | 0.46 (0.34 to 0.58) | 0.54 (0.51 to 0.57) |
| Rankine, 60 deg inflow, decay 0.8 | 0.52 (0.48 to 0.56) | 0.52 (0.47 to 0.56) | 0.55 (0.44 to 0.64) | 0.47 (0.35 to 0.57) | 0.56 (0.53 to 0.59) |

**Instruments.** Difference between the model and the measured gust inside the damage path, in m/s.

| Model | Mean difference | Mean distance | Too strong anywhere |
|---|---|---|---|
| straight wind | 0.4 (-10.6 to 11.1) | 13.2 (9.5 to 17.3) | 0.01 (0.00 to 0.02) |
| website, modified Rankine | 4.4 (0.7 to 8.7) | 5.1 (2.2 to 9.0) | 0.00 (0.00 to 0.00) |
| website, Burgers-Rott | 4.5 (0.8 to 8.9) | 5.2 (2.5 to 9.0) | 0.00 (0.00 to 0.00) |
| website, Baker-Sterling | 3.8 (0.3 to 8.3) | 4.2 (1.1 to 8.4) | 0.00 (0.00 to 0.00) |
| Rankine, 60 deg inflow, decay 0.8 | 4.1 (-0.5 to 9.2) | 6.2 (3.6 to 9.7) | 0.00 (0.00 to 0.00) |

The 6 passes one by one, for the model of the website (modified Rankine), in m/s. The range comes from moving the track 100 m to either side.

| Instrument and day | Measured | Model | Range |
|---|---|---|---|
| TOI 2020-03-31 | 21.1 | 35.1 | 16.0 to 35.1 |
| GRD 2023-01-12 | 33.4 | 37.7 | 13.0 to 37.7 |
| VIH 2023-04-15 | 43.2 | 41.0 | 36.4 to 47.6 |
| AZO 2024-05-07 | 17.5 | 20.2 | 15.2 to 35.5 |
| ORD 2024-07-16 | 27.8 | 34.5 | 30.1 to 34.5 |
| SPI 2026-06-11 | 21.1 | 21.8 | 15.1 to 40.0 |

**Damage.** Share of places where the strongest gust of the model lies between the lowest and the highest wind of the degree of damage.

| Model | Inside | Too strong | Too weak |
|---|---|---|---|
| straight wind | 0.24 (0.22 to 0.27) | 0.63 (0.61 to 0.66) | 0.12 (0.11 to 0.14) |
| website, modified Rankine | 0.47 (0.46 to 0.49) | 0.37 (0.35 to 0.39) | 0.16 (0.15 to 0.17) |
| website, Burgers-Rott | 0.43 (0.41 to 0.45) | 0.42 (0.40 to 0.44) | 0.15 (0.14 to 0.17) |
| website, Baker-Sterling | 0.44 (0.43 to 0.46) | 0.39 (0.37 to 0.41) | 0.16 (0.15 to 0.18) |
| Rankine, 60 deg inflow, decay 0.8 | 0.40 (0.38 to 0.41) | 0.44 (0.42 to 0.46) | 0.16 (0.14 to 0.17) |

## What this means

- **No vortex here follows the fallen trees better than a plain wind along the track.** Tornado by tornado, the website's model differs from it by -0.017 (95%: -0.035 to +0.003; 244 tornadoes) in the cosine. For EF0 and EF1 it is -0.023 (95%: -0.043 to -0.005; 169 tornadoes), for EF3 and more +0.019 (95%: -0.075 to +0.113; 28 tornadoes): with so few strong tornadoes that is undecided.
- **Trees ask for more inflow than 30°.** With 60° and a faster decay the same model gains +0.015 (95%: +0.007 to +0.022; 244 tornadoes). That is little, but it is there on both halves.
- **Too strong at many places of damage** is to be expected: a model gets one strength and the greatest width for the whole path, and a tornado has both only for a moment.
- **Six passes are few.** Most of the other instruments stood outside the path, where the storm's own wind hides the vortex.

One choice in the website's model is not independent of the third test: that the strongest gust runs along the recorded track was decided with 9,933 damage points of 168 tornadoes.
