%% Three questions to the tornado database
% Needs MATLAB R2019a or later (parquetread). Written without MATLAB at hand: please tell us if a line fails.
% Winds and ratings in this database are judgments from damage, not measurements.

base = "https://abidhasan17.github.io/Natural_Hazards/datasets/us-tornado/data/";
if ~isfile("tornadoes.parquet"), websave("tornadoes.parquet", base + "tornadoes.parquet"); end
t = parquetread("tornadoes.parquet");
t.year = year(t.begin_utc);

%% 1. Tornadoes a year, all and EF1 or stronger
% More weak tornadoes are found today than in 1950. That is why the two lines part.
% A trend in reports is not a trend in tornadoes.
years = (1954:2025)';
count = @(k) arrayfun(@(y) sum(t.year(k) == y), years);
figure
plot(years, count(true(height(t), 1)), years, count(t.rating >= 1 & ~contains(t.flags, "R2")), LineWidth = 1.5)
legend("all reports", "rated F/EF1 or stronger", Location = "northwest"), ylabel("tornadoes a year"), grid on
title("SPC and Storm Events, joined; 1954 to 2025")

%% 2. Path width by rating, since 2007, when the greatest width is given
k = t.year >= 2007 & t.width_yd > 0 & t.rating >= 0;
figure
boxchart(double(t.rating(k)), t.width_yd(k) * 0.9144), set(gca, YScale = "log")
xlabel("EF rating"), ylabel("greatest path width, m"), title(sprintf("%d tornadoes, 2007 to 2026", sum(k)))

%% 3. How fast do they move? Length over duration, where both are known
k = t.year >= 2007 & t.length_mi >= 1 & t.duration_min >= 5 & ~contains(t.flags, ["L2", "T3"]);
speed = t.length_mi(k) * 1609.344 ./ (t.duration_min(k) * 60);      % m/s
fprintf("%d tornadoes: median %.1f m/s, middle half %.1f to %.1f m/s\n", sum(k), median(speed), quantile(speed, [0.25 0.75]))
