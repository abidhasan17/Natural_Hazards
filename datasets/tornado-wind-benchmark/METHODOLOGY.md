# Method and rules

The code is `science/wind_benchmark.py`, the scorer `science/benchmark_score.py`.

## 1. Against circles

A damage survey gives three numbers that go into most models: the greatest width, the rating, the strongest wind. So nothing that made these numbers may test the model.

| Given to the model | Not given | Why it can test |
|---|---|---|
| track line, begin, end | wind, gust and pressure at airports | instruments know nothing of the survey |
| greatest width | directions of fallen trees | the rating does not use them |
| rating, strongest wind | damage at places below the class of the tornado and inside the outermost point | they did not set the width or the rating |

What stays: surveyors draw the line of the track from the same damage, also from the way trees fell toward each other. So the middle of the path is not quite independent of the trees.

## 2. Tornadoes

From the database us-tornado: all with a surveyed line since 2010 that have at least five directions or twenty places of damage to score, and all since 2000 that passed an instrument. `forward_ms` is length over duration, for paths over 1 km and 3 minutes and results of 2 to 40 m/s. `gust_ms` is the strongest wind of the survey, else the middle of the class: 75, 98, 123, 150, 183, 210 mph.

## 3. Places of damage

All 243,336 points of the Damage Assessment Toolkit were read on 2 January 2027. The toolkit does not say which tornado a point belongs to. A point is given to a surveyed track if it lies within 1.5 half widths plus 100 m of the line, not beyond its ends, within 18 hours, and if no other track is nearly as near (at least twice the distance, in half widths). Comments of the surveyors are left out, because they can hold names.

`left_m` is the distance from the line, positive to the left. The limits of wind come from the tables of the EF scale (Wind Science and Engineering Center, Texas Tech University, 2006, revision 2), read from [the document at the Storm Prediction Center](https://www.spc.noaa.gov/efscale/ef-ttu.pdf).

## 4. Directions

The toolkit has a field for the direction of damage. Most surveyors leave it empty. That it means *toward*, not *from*, follows from the data: right of the track, where rotation and motion add up, trees point with the motion and a little inward. Scored are trees that were uprooted, snapped or debarked. In five tornadoes the trees right of the track point against the motion on average (mean cosine below -0.4). There the surveyor probably entered where the wind came from; they are marked and not scored.

## 5. Instruments

Airport stations (ASOS) with their place from the station history of NCEI. A pass is a track within 3 km that does not end before. One-minute records come from the archive at Iowa State University; 153 of 213 passes have one. The time of the closest approach is interpolated between begin and end and can be wrong by minutes. So the strongest gust is taken from ten minutes before to ten minutes after.

How far off can the line be? 8,889 tornadoes have both a surveyed line and a straight one between two places. Nine of ten straight lines lie closer on average than 200 m (under 5 km length), 400 m (5 to 10 km), 650 m (10 to 20 km) and 950 m (longer). For surveyed lines 100 m is assumed, not measured.

## 6. Scores

For every tornado the model passes each place on a straight line. Each tornado counts the same, however many points it has. Intervals draw the tornadoes again 2,000 times.

- **Fallen trees:** the direction of the model's wind at its strongest, against the direction of fall. *Mean cosine* of the difference: 1 is perfect, 0 is chance. That a tree falls at the strongest wind is an assumption: it can break earlier, when the wind reaches what it can bear. To compare two models use `better(a, b)`, which takes the difference tornado by tornado.
- **Instruments:** inside the path of a surveyed tornado (half width plus 100 m) the model's strongest gust minus the measured one. Anywhere: is the model more than 5 m/s stronger than the measured gust, even where the track is moved by its error in the model's favor? For pressure: is the model's dip, as a mean of one minute, more than 1 hPa deeper?
- **Damage:** does the model's strongest gust lie between the lower and the upper bound of the degree of damage?

## 7. Rules

1. Choose and tune on `development` only. Score on `test` once, at the end.
2. Never tune on instruments. They count in both halves, because there are so few.
3. Say what the model used: track, width, rating, strongest wind, forward speed.
4. Report all three tests with their intervals and the numbers of tornadoes, and compare with the plain wind.
5. A model fitted to the damage points of the same tornado is a reconstruction. It cannot be scored here on that tornado.
