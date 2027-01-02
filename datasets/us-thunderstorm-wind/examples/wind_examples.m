%% Four questions to the thunderstorm wind reports
% Needs MATLAB R2021a or later. Written without MATLAB at hand: please tell us if a line fails.
% Most speeds in this database are guesses of people, not measurements. The column speed_kind says which is which.

base = "https://abidhasan17.github.io/Natural_Hazards/datasets/us-thunderstorm-wind/data/";
if ~isfile("reports.parquet"), websave("reports.parquet", base + "reports.parquet"); end
d = parquetread("reports.parquet");
d.year = year(d.begin_utc);
measured = d.speed_kind == "measured gust" & d.speed_kt >= 50;
fprintf("%d reports, %d of them a measured gust of 50 kt or more\n", height(d), sum(measured))

%% 1. Reports a year
% The rise is people, telephones, spotters, and the wish to verify warnings. It is not wind.
years = (1955:2025)';
count = @(k) arrayfun(@(y) sum(d.year(k) == y), years);
figure
n = count(measured); since = years >= 2006;
plot(years, count(true(height(d), 1)), years(since), n(since), LineWidth = 1.5)
legend("all reports", "measured gusts of 50 kt or more", Location = "northwest"), ylabel("reports a year"), grid on
title("Thunderstorm wind reports, SPC list and Storm Events, paired")

%% 2. Guessed and measured speeds are two different things
k = d.year >= 2006 & d.speed_kt >= 50 & d.speed_kt <= 90;
mph = round(d.speed_kt * 1.150779);
figure
kinds = ["estimated gust", "measured gust"];
for i = 1:2
    subplot(2, 1, i)
    v = mph(k & d.speed_kind == kinds(i));
    histogram(v, 57.5:1:103.5, Normalization = "probability"), grid on
    ylabel("share of reports"), title(sprintf("%s, %d reports since 2006", kinds(i), numel(v)))
end
xlabel("gust, mph")

%% 3. Share of measured gusts by state, 50 kt or more since 2006
k = d.year >= 2006 & d.speed_kt >= 50;
[g, state] = findgroups(d.state(k));
s = table(state, splitapply(@numel, measured(k), g), 100 * splitapply(@mean, double(measured(k)), g), VariableNames = ["state", "reports", "percent_measured"]);
s = sortrows(s(s.reports >= 500, :), "percent_measured");
disp([head(s, 5); tail(s, 5)])

%% 4. A clean selection: one report each, no tropical cyclone, no tornado within 5 km, nothing above 100 kt
% Not an extreme value analysis: nobody reads every instrument every day.
clean = measured & d.year >= 2006 & d.year <= 2025 & ~d.repeats & ~contains(d.flags, ["N1", "N2", "V4"]);
v = sort(d.speed_mph(clean));
figure
stairs(v, 1 - (0:numel(v) - 1)' / numel(v)), set(gca, YScale = "log"), grid on
xlabel("measured gust, mph"), ylabel("share at least so strong"), title(sprintf("%d measured gusts of 50 kt or more, 2006 to 2025", numel(v)))
for m = [58 65 75 85 100], fprintf("%5.2f%% reach %d mph\n", 100 * mean(v >= m - 0.5), m), end
