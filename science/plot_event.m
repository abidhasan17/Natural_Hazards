% Draws an event from the files beside this one. Needs MATLAB R2019b or later, no toolboxes.
% Wind near a tornado is not the wind of the tornado; see README.txt. Not tried in MATLAB yet.

event = jsondecode(fileread('event.json'));
when = @(t) datetime(t, 'InputFormat', 'yyyy-MM-dd''T''HH:mm''Z''', 'TimeZone', 'UTC');
all = readtable('airports.csv', 'TextType', 'string', 'Delimiter', ',');
disp(event.title)
for code = unique(all.airport, 'stable')'
    file = "airport_" + code + ".csv";
    if isfile(file), d = readtable(file, 'TextType', 'string', 'Delimiter', ','); else, d = all(all.airport == code, :); end
    t = when(d.utc); [t, order] = sort(t); d = d(order, :);
    figure('Color', 'w', 'Position', [100 100 760 820]); layout = tiledlayout(4, 1, 'TileSpacing', 'compact'); title(layout, code)
    a1 = nexttile; plot(t, d.wind_kt, 'Color', [0.2 0.55 0.93]); hold on; plot(t, d.gust_kt, '.-', 'Color', [0.91 0.4 0.14]); ylabel('Wind, kt'); legend('mean wind', 'gust', 'Box', 'off')
    a2 = nexttile; plot(t, d.direction_deg, 'k.'); ylim([0 360]); yticks(0:90:360); ylabel('From, deg')
    a3 = nexttile; plot(t, d.temperature_c, 'Color', [0.91 0.4 0.14]); hold on; plot(t, d.dewpoint_c, 'Color', [0.2 0.55 0.93]); ylabel('deg C'); legend('temperature', 'dewpoint', 'Box', 'off')
    a4 = nexttile; plot(t, d.pressure_hpa, 'k'); ylabel('Pressure, hPa'); xlabel('UTC')
    linkaxes([a1 a2 a3 a4], 'x')
    for a = [a1 a2 a3 a4], grid(a, 'on'); xline(a, when(string(event.begin_utc)), '--'); xline(a, when(string(event.end_utc)), '--'); end
end
if isfile('balloon.csv')
    b = readtable('balloon.csv', 'Delimiter', ','); b = sortrows(b(~isnan(b.temperature_c), :), 'pressure_hpa', 'descend');
    figure('Color', 'w'); semilogy(b.temperature_c, b.pressure_hpa, 'Color', [0.91 0.4 0.14], 'LineWidth', 1.5); hold on; semilogy(b.dewpoint_c, b.pressure_hpa, 'Color', [0.2 0.55 0.93], 'LineWidth', 1.5);
    set(gca, 'YDir', 'reverse', 'YTick', [100 200 300 500 700 850 1000]); ylim([100 1050]); grid on; xlabel('deg C'); ylabel('hPa'); legend('temperature', 'dewpoint', 'Box', 'off'); title('Weather balloon')
    disp(readtable('balloon_values.csv', 'TextType', 'string', 'Delimiter', ','))
end
