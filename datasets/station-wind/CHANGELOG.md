# Versions

Numbers follow the rule *major.minor.patch*: a new major version changes or removes columns or numbers, a minor one adds years, airports or columns, a patch corrects values.

## 0.10.0, 2 January 2027 (release candidate)

- New table `cyclones`: 3,392 passages of 179 tropical cyclones within 300 km of an airport, each with the strongest gust measured and the wind of a parametric model. New file `cyclone-model.json`: how well that model does.
- Twelve gusts near tropical cyclones are no longer doubtful, among them 89 knots at Marianna in Hurricane Michael, which the report of the National Hurricane Center has, too. The daily archive ended before them, because power or instrument failed, and the rule took the calm part of the day for the whole. Nothing else changed.

## 0.9.0, 2 January 2027 (release candidate)

First version. 469 airports, 1997 to 2024: the last years that the archive of coded reports had complete when it was read.
