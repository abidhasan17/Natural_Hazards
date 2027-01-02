# A benchmark for parametric wind field models of moving tornadoes

Version 0.9.0, a release candidate. **Not published yet and without a DOI.** What is still open stands at the end.

Wind field models of tornadoes are usually built from a damage survey: its width, its rating, its strongest wind. Testing them against the same survey goes in a circle. This benchmark keeps the two sides apart. A model gets the track, the width, the rating and the forward speed of 1,180 tornadoes. It is held against things it did not get:

| Test | What it is | How much | How hard the evidence is |
|---|---|---|---|
| **Instruments** | One-minute wind, gust and pressure at airports while a tornado passed within 3 km | 153 passes, 6 of them inside the path of a surveyed tornado | measured |
| **Fallen trees** | The direction in which uprooted and snapped trees fell | 5,425 trees, 470 tornadoes with at least five | observed, in steps of 22.5 to 45° |
| **Damage** | The degree of damage at single places, with the lowest and highest wind the EF scale gives for it. Places that set the rating or the width are marked and not scored | 49,464 places, 730 tornadoes with at least twenty | judged by experts |

Half of the tornadoes are for choosing and tuning a model (`split` = development), the other half only for scoring (`test`).

## Files

In `data/`, as Parquet. The package for DesignSafe has the same tables as CSV.

| Table | Rows | One row is |
|---|---|---|
| `tornadoes` | 1,180 | a tornado with everything a model may know |
| `stations` | 153 | a pass at an instrument: distance, time, strongest gust, dip of the pressure |
| `minutes` | 17,779 | a minute of an instrument, an hour before to an hour after |
| `directions` | 10,152 | something that fell, with its direction |
| `damage` | 61,061 | a place of damage with its limits of wind |
| `scale` | 222 | a degree of damage of the EF scale |

[DATA_DICTIONARY.csv](DATA_DICTIONARY.csv) explains every column, [METHODOLOGY.md](METHODOLOGY.md) how it was made and the rules of the test, [VALIDATION.md](VALIDATION.md) has the first results, [RELATED.md](RELATED.md) the work it rests on.

## Test your model

Take `benchmark_score.py` (in `science/` of the repository, in `code/` of the package). It needs only numpy, pandas and pyarrow.

```python
import numpy as np
import benchmark_score as S

def mine(t):                                       # t: gust_ms, width_m, forward_ms, rating
    def wind(x, y):                                # m ahead of the tornado and left of its track -> wind along the track and to its left, m/s
        r = np.hypot(x, y) + 1e-9
        core = t["width_m"] / 6
        v = (t["gust_ms"] - t["forward_ms"]) * np.where(r < core, r / core, (core / r) ** 0.7)
        return -v * y / r + t["forward_ms"], v * x / r
    return wind, None                              # None: no pressure

print(S.score(mine, S.load()))
```

In MATLAB: `benchmark_directions.m` and `examples/score_my_model.m` do the test with the fallen trees.

## What came out first

Four models of the website and a plain wind without any vortex were scored ([VALIDATION.md](VALIDATION.md)). Inside the path the vortex models miss the measured gust by 4 to 6 m/s on average, the plain wind by 13. But for the direction of fallen trees **no vortex was better than the plain wind**, and more inflow than the usual 30° helped a little.

## Read this first

1. **Surveys see damage, not wind.** Where nothing stood, there is no point. That no damage is listed somewhere does not mean that there was no wind.
2. **Weaker than the instrument proves nothing** outside the path. Storms have strong wind of their own; gusts of 40 knots were measured at any distance from the tornado.
3. **Both inputs are judgments too.** A model that fails may have had a wrong width or rating.
4. **Six passes are few.** They can show that a model is badly wrong, not that it is right.

## What is still open before it is published

- A person who knows surveys should look at the 56 trees marked as perhaps reversed.
- Authors, affiliation and license have to be decided by the people who publish it.
- Winds measured by mobile radars and by instruments set out in front of tornadoes would make it much stronger. They exist with DOIs ([RELATED.md](RELATED.md)); their terms have to be read.
- Passes at mesonet stations are missing. They are not openly archived in one place.
