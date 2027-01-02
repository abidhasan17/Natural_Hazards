% The Research Workbench of the Natural Hazards Record in MATLAB: the same questions, the same numbers.
%
% The page writes a file that begins with your question and ends with this program. Needs MATLAB R2019a or later, no toolboxes.
% tests/test_workbench_m.py runs the computing part in GNU Octave and compares it with the twin in Python. Loading and drawing
% use functions that only MATLAB has (websave, parquetread, table).

%% ---- the program ------------------------------------------------------------------------------------------------------------
site = 'https://abidhasan17.github.io/Natural_Hazards/';
answers = cell(size(questions));
for n = 1:numel(questions)
    q = jsondecode(questions{n});
    [d, info] = load_table(q, site);
    rows = select_rows(d, info, q);
    fprintf('%s: %d of %d %s\n', info.title, nnz(rows), numel(rows), info.many);
    answers{n} = answer(d, info, q, rows, view, site);
end
draw(answers, view)

%% ---- data and selection -------------------------------------------------------------------------------------------------------
function [d, info] = load_table(q, site)
% The table and its entry in the catalog. Files are kept in hazard-tables, so the second run needs no network.
    if ~isfolder('hazard-tables'), mkdir('hazard-tables'); end
    fetch = @(path) keep_file(fullfile('hazard-tables', regexprep(path, '^.*/', '')), [site path]);
    catalog = jsondecode(fileread(fetch('datasets/catalog.json')));
    for t = as_cells(catalog.tables)'
        if strcmp(t{1}.id, q.data), info = t{1}; end
    end
    d = parquetread(fetch(info.file));
end
function file = keep_file(file, address)
    if ~isfile(file), websave(file, address); end
end

function c = as_cells(x)
% jsondecode gives a struct array or a cell array, depending on whether all entries have the same fields.
    if isempty(x), c = cell(0, 1); elseif iscell(x), c = x(:); else, c = num2cell(x(:)); end
end

function v = field(s, name, default)
    if isfield(s, name) && ~isempty(s.(name)), v = s.(name); else, v = default; end
end

function yes = has_column(d, name)
    if isstruct(d), yes = isfield(d, name); else, yes = any(strcmp(name, d.Properties.VariableNames)); end
end

function t = as_days(t)
% Days since year 0, as datenum counts them.
    if ~isnumeric(t), t = datenum(t); end
end

function [local, y, m, h] = calendar(d, info)
% Time in local standard time where the zone is known. Month is 0 and hour -1 where the date is not known so well.
    local = as_days(d.(info.time));
    if has_column(d, 'utc_offset_h'), local = local + double(d.utc_offset_h) / 24; end
    v = datevec(round(local * 1440) / 1440);
    y = v(:, 1); m = v(:, 2); h = v(:, 4);
    if isfield(info, 'season') && ~isempty(info.season), y = double(d.(info.season)); end
    if has_column(d, 'time_precision')
        known = cellstr(d.time_precision);
        m(strcmp(known, 'year')) = 0;
        h(ismember(known, {'year', 'month', 'day'})) = -1;
    end
end

function km = distance(lat, lon, a, o)
    s = sind((a - lat) / 2).^2 + cosd(lat) .* cosd(a) .* sind((o - lon) / 2).^2;
    km = 2 * 6371.0088 * asin(min(1, sqrt(s)));
end

function yes = inside(ring, lat, lon)
% Points inside a ring of [lat lon] corners, by counting crossings.
    yes = false(size(lat));
    last = ring([end, 1:end-1], :);
    for k = 1:size(ring, 1)
        a = ring(k, 1); o = ring(k, 2); b = last(k, 1); p = last(k, 2);
        if a ~= b, yes = xor(yes, (a > lat) ~= (b > lat) & lon < (p - o) * (lat - a) / (b - a) + o); end
    end
end

function keep = select_rows(d, info, q)
% The rows that fit the question. Limits are included.
    [local, y, m] = calendar(d, info);
    keep = true(size(y));
    from = field(q, 'from', -inf); to = field(q, 'to', inf);
    if ischar(from), keep = keep & local >= datenum(from, 'yyyy-mm-dd') - 1e-9; else, keep = keep & y >= from; end
    if ischar(to), keep = keep & local < datenum(to, 'yyyy-mm-dd') + 1 - 1e-9; else, keep = keep & y <= to; end
    months = field(q, 'months', []);
    if ~isempty(months) && numel(months) < 12, keep = keep & ismember(m, months); end
    place = field(q, 'place', struct());
    if isfield(place, 'in'), keep = keep & ismember(cellstr(d.(info.place)), cellstr(place.in)); end
    if isfield(place, 'counties'), keep = keep & ismember(double(d.(info.county)), place.counties); end
    if isfield(place, 'circle'), c = place.circle; keep = keep & distance(c(1), c(2), double(d.lat), double(d.lon)) <= c(3); end
    if isfield(place, 'polygon'), keep = keep & inside(place.polygon, double(d.lat), double(d.lon)); end
    for w = as_cells(field(q, 'where', []))'
        w = w{1};
        if isfield(w, 'in') && ~isempty(w.in)
            keep = keep & ismember(cellstr(d.(w.column)), cellstr(w.in));
        else
            v = double(d.(w.column));
            ok = v >= field(w, 'min', -inf) & v <= field(w, 'max', inf);
            if field(w, 'empty', false), ok = ok | isnan(v); end
            keep = keep & ok;
        end
    end
    bad = field(q, 'without', {});
    if ~isempty(bad)
        [flags, ~, k] = unique(cellstr(d.flags));
        hit = cellfun(@(f) any(ismember(strsplit(f, ' '), cellstr(bad))), flags);
        keep = keep & ~hit(k(:));
    end
end

function [every, full] = covered_years(info, q)
% The years a question covers, and those of them that are complete.
    first = str2double(info.first(1:4)); last = str2double(info.through(1:4));
    from = field(q, 'from', -inf); to = field(q, 'to', inf); cut = [];
    if ischar(from), if ~strcmp(from(6:end), '01-01'), cut(end+1) = str2double(from(1:4)); end, from = str2double(from(1:4)); end
    if ischar(to), if ~strcmp(to(6:end), '12-31'), cut(end+1) = str2double(to(1:4)); end, to = str2double(to(1:4)); end
    every = (max(from, first):min(to, last))';
    gap = field(info, 'gap', []);
    if ~isempty(gap), every = every(every < gap(1) | every > gap(2)); end
    full = every(every <= info.last & ~ismember(every, cut));
end

%% ---- statistics -----------------------------------------------------------------------------------------------------------------
function draws = resample(n, rounds, seed)
% Years drawn with replacement. The generator of Park and Miller (1988) gives the same draws in every language.
    draws = zeros(n, rounds); x = seed;
    for k = 1:n * rounds, x = mod(16807 * x, 2147483647); draws(k) = floor(x / 2147483647 * n) + 1; end
end
function v = quantile_of(s, p)
% Quantile of sorted values, linear between the two nearest.
    h = (numel(s) - 1) * p + 1; k = floor(h); v = s(k) + (h - k) .* (s(min(k + 1, numel(s))) - s(k));
end
function [lo, hi] = year_interval(x, draws)
% 95% interval of a mean per year. Whole years are drawn again, because events come in clusters.
    lo = NaN; hi = NaN; x = x(:);
    if numel(x) < 5, return, end
    if nargin < 2, draws = resample(numel(x), 2000, 1); end
    m = sort(mean(reshape(x(draws), size(draws)), 1)); lo = quantile_of(m, 0.025); hi = quantile_of(m, 0.975);
end
function [lo, hi] = quantile_interval(s, p)
% 95% interval of a quantile from the order of the values alone.
    n = numel(s); l = binomial_inverse(0.025, n, p); u = binomial_inverse(0.975, n, p) + 1; lo = NaN; hi = NaN;
    if l >= 1, lo = s(l); end
    if u <= n, hi = s(u); end
end
function k = binomial_inverse(q, n, p)
    lo = -1; k = n;
    while k - lo > 1
        m = floor((lo + k) / 2);
        if m >= n, c = 1; else, c = betainc(1 - p, n - m, m + 1); end
        if c >= q - 1e-12, k = m; else, lo = m; end
    end
end
function t = trend(y, x)
% Mann-Kendall test and Sen's slope with its 95% interval.
    y = y(:); x = x(:); n = numel(x); [i, j] = find(triu(true(n), 1));
    s = sum(sign(x(j) - x(i))); slopes = sort((x(j) - x(i)) ./ (y(j) - y(i)));
    [~, ~, k] = unique(x); ties = accumarray(k(:), 1);
    v = (n * (n - 1) * (2 * n + 5) - sum(ties .* (ties - 1) .* (2 * ties + 5))) / 18;
    z = 0; if v > 0, z = (s - sign(s)) / sqrt(v); end
    half = 1.959963984540054 * sqrt(v); N = numel(slopes);
    t = struct('S', s, 'z', z, 'p', erfc(abs(z) / sqrt(2)), 'slope', quantile_of(slopes, 0.5), 'lo', slopes(max(round((N - half) / 2) - 1, 0) + 1), 'hi', slopes(min(round((N + half) / 2), N - 1) + 1));
    t.start = quantile_of(sort(x), 0.5) - t.slope * quantile_of(sort(y), 0.5);
end
function r = ranks(x)
    [u, ~, k] = unique(x(:)); c = accumarray(k(:), 1); up = cumsum(c); r = up(k) - (c(k) - 1) / 2; r = r(:); if isempty(u), r = []; end
end
function [rho, lo, hi] = spearman(x, y)
% Rank correlation with a 95% interval (Fisher's transformation, standard error of Bonett and Wright 2000).
    a = ranks(x); b = ranks(y); a = a - mean(a); b = b - mean(b); rho = sum(a .* b) / sqrt(sum(a.^2) * sum(b.^2));
    e = 1.959963984540054 * sqrt((1 + rho^2 / 2) / (numel(x) - 3)); lo = tanh(atanh(rho) - e); hi = tanh(atanh(rho) + e);
end

%% ---- analyses ---------------------------------------------------------------------------------------------------------------------
function k = unit_factor(info, column, unit)
% From the unit of the table to the one of the figure. Only winds are converted.
    k = 1; wind = struct('kt', 1, 'mph', 1.150779, 'ms', 0.514444, 'kmh', 1.852); short = @(u) strrep(u, '/', '');
    for c = as_cells(info.columns)'
        if strcmp(c{1}.name, column) && isfield(c{1}, 'wind') && isequal(c{1}.wind, true) && ~isempty(unit), k = wind.(short(unit)) / wind.(short(c{1}.unit)); end
    end
end

function r = answer(d, info, q, rows, view, site)
    unit = field(view, 'unit', ''); [~, y, m, h] = calendar(d, info); y = y(rows); m = m(rows); h = h(rows); [every, full] = covered_years(info, q);
    r = struct('kind', view.kind, 'n', nnz(rows));
    switch view.kind
        case 'years'
            r.years = every; measure = field(view, 'measure', 'count');
            if ischar(measure)
                r.value = arrayfun(@(a) sum(y == a), every);
            else
                v = double(d.(measure.column)); v = v(rows) * unit_factor(info, measure.column, unit); r.value = zeros(size(every));
                for k = 1:numel(every)
                    a = sort(v(y == every(k) & ~isnan(v)));
                    if strcmp(measure.how, 'sum'), r.value(k) = sum(a); elseif isempty(a), r.value(k) = NaN; elseif strcmp(measure.how, 'max'), r.value(k) = a(end); else, r.value(k) = quantile_of(a, 0.5); end
                end
            end
            use = ismember(every, full) & ~isnan(r.value); x = r.value(use); r.t = every(use);
            r.mean = mean(x); [r.lo, r.hi] = year_interval(x);
            if numel(x) >= 10, r.trend = trend(r.t, x); end
        case 'months'
            if isfield(info, 'season') && ~isempty(info.season), v = datevec(as_days(d.(info.time))); y = v(rows, 1); end
            r.mean = zeros(12, 1); r.lo = nan(12, 1); r.hi = nan(12, 1); draws = []; if numel(full) >= 5, draws = resample(numel(full), 2000, 1); end
            for k = 1:12
                x = arrayfun(@(a) sum(y == a & m == k), full); r.mean(k) = mean(x);
                if ~isempty(draws), [r.lo(k), r.hi(k)] = year_interval(x, draws); end
            end
        case 'hours'
            if strcmp(field(view, 'clock', 'standard'), 'sun')              % hours since 1970, which is day 719529
                t = mod(round((as_days(d.(info.time)) - 719529) * 1440) / 60 + double(d.lon) / 15, 24); t = t(rows); h(h >= 0) = floor(t(h >= 0)); h(isnan(t)) = -1;
            end
            r.count = accumarray(h(h >= 0) + 1, 1, [24, 1]);
        case {'histogram', 'curve'}
            x = double(d.(view.column)); x = sort(x(rows) * unit_factor(info, view.column, unit)); x = x(~isnan(x));
            if field(view, 'log', false), x = x(x > 0); end
            r.sorted = x; r.n = numel(x); r.mean = mean(x); r.sd = std(x); p = [0.05 0.25 0.5 0.75 0.9 0.95 0.99]; r.quantiles = zeros(numel(p), 4);
            for k = 1:numel(p), [lo, hi] = quantile_interval(x, p(k)); r.quantiles(k, :) = [p(k), quantile_of(x, p(k)), lo, hi]; end
            r.edges = limits(view.edges); r.count = zeros(numel(r.edges) - 1, 1);
            for k = 1:numel(r.count), r.count(k) = sum(x >= r.edges(k) & (x < r.edges(k + 1) | (k == numel(r.count) & x <= r.edges(k + 1)))); end
        case 'joint'
            x = double(d.(view.x)) * unit_factor(info, view.x, unit); z = double(d.(view.column)) * unit_factor(info, view.column, unit); x = x(rows); z = z(rows);
            ok = ~isnan(x) & ~isnan(z) & (x > 0 | ~field(view, 'logx', false)) & (z > 0 | ~field(view, 'log', false)); r.x = x(ok); r.y = z(ok); r.n = nnz(ok);
            [r.rho, r.lo, r.hi] = spearman(r.x, r.y); r.edges = limits(view.edges); r.medians = nan(numel(r.edges) - 1, 4);
            for k = 1:numel(r.edges) - 1
                s = sort(r.y(r.x >= r.edges(k) & (r.x < r.edges(k + 1) | k == numel(r.edges) - 1))); r.medians(k, 1) = numel(s);
                if ~isempty(s), [lo, hi] = quantile_interval(s, 0.5); r.medians(k, 2:4) = [quantile_of(s, 0.5), lo, hi]; end
            end
        case 'map'
            r = density(d, info, rows, y, full, field(view, 'smooth', 0), field(view, 'land', ''), site);
    end
end

function e = limits(edges)
% Limits of classes. An open upper end is null in the question.
    if iscell(edges), e = cellfun(@(v) isempty(v) * inf + sum(v), edges(:)); e(cellfun(@isempty, edges(:))) = inf; else, e = edges(:); e(isnan(e)) = inf; end
end

function r = density(d, info, rows, y, full, smooth, land, site)
% Events per 10,000 km2 and year on a grid of equal cells.
    lat = double(d.lat); lon = double(d.lon); lat = lat(rows); lon = lon(rows); ok = ismember(y, full) & ~isnan(lat);
    switch info.region
        case 'United States', g = [-2400 -1440 120 75 40]; [x, z] = albers(lat, lon, 29.5, 45.5, 37.5, -96);
        case 'Canada', g = [-2800 -1600 140 90 40]; [x, z] = albers(lat, lon, 50, 70, 55, -95);
        otherwise, g = [-16400 -7800 164 78 200]; x = 6371.0088 * lon * pi / 180 * cosd(35); z = 6371.0088 * sind(lat) / cosd(35);
    end
    a = floor((x - g(1)) / g(5)) + 1; b = floor((z - g(2)) / g(5)) + 1; ok = ok & a >= 1 & b >= 1 & a <= g(3) & b <= g(4); share = [];
    if ~isempty(land)
        s = jsondecode(fileread(keep_file(fullfile('hazard-tables', 'us-grid.json'), [site 'datasets/tables/us-grid.json']))); share = reshape(s.land, g(3), g(4))';
        at = find(ok); ok(at) = share(sub2ind(size(share), b(at), a(at))) > 0;
    end
    n = accumarray([b(ok), a(ok)], 1, [g(4), g(3)]); v = blur(n, smooth) * 1e4 / g(5)^2 / numel(full);
    if ~isempty(share), v = v ./ blur(share, smooth); v(share < 0.1) = NaN; end
    r = struct('kind', 'map', 'value', v, 'x', g(1) + (0.5:g(3)) * g(5), 'y', g(2) + (0.5:g(4)) * g(5), 'n', nnz(ok));
end
function [x, y] = albers(lat, lon, p1, p2, lat0, lon0)
    n = (sind(p1) + sind(p2)) / 2; c = cosd(p1)^2 + 2 * n * sind(p1); R = 6371.0088; r = R * sqrt(c - 2 * n * sind(lat)) / n; a = n * (mod(lon - lon0 + 180, 360) - 180);
    x = r .* sind(a); y = R * sqrt(c - 2 * n * sind(lat0)) / n - r .* cosd(a);
end
function v = blur(v, sigma)
    if sigma > 0, r = ceil(3 * sigma); k = exp(-(-r:r).^2 / (2 * sigma^2)); k = k / sum(k); v = conv2(k, k, v, 'same'); end
end

%% ---- figure -----------------------------------------------------------------------------------------------------------------------
function draw(answers, view)
    color = [0.20 0.55 0.93; 0.91 0.40 0.14]; figure('Color', 'w', 'Units', 'inches', 'Position', [1 1 7.2 3.9]); ax = axes; hold(ax, 'on'); two = numel(answers) > 1; shape = gobjects(0);
    for n = 1:numel(answers)
        r = answers{n}; c = color(n, :); shift = two * (n - 1.5) * 0.4; w = 0.8 - two * 0.4;
        switch r.kind
            case 'years'
                if two, shape(n) = plot(r.years, r.value, '-o', 'Color', c, 'MarkerFaceColor', c, 'MarkerSize', 3); else, shape(n) = bar(r.years, r.value, 0.85, 'FaceColor', c, 'EdgeColor', 'none'); end
                fill([r.t(1) r.t(end) r.t(end) r.t(1)], [r.lo r.lo r.hi r.hi], 'k', 'FaceAlpha', 0.12, 'EdgeColor', 'none'); plot(r.t([1 end]), [r.mean r.mean], 'k');
                fprintf('mean %.4g a year, 95%% interval %.4g to %.4g\n', r.mean, r.lo, r.hi);
                if isfield(r, 'trend'), t = r.trend; fprintf('Sen''s slope %.4g a year (%.4g to %.4g), Mann-Kendall p = %.3g\n', t.slope, t.lo, t.hi, t.p); if field(view, 'trend', false), plot(r.t, t.start + t.slope * r.t, '--', 'Color', color(2, :)); end, end
                disp(table(r.years, r.value, 'VariableNames', {'year', 'value'}))
            case 'months'
                shape(n) = bar((1:12)' + shift, r.mean, w, 'FaceColor', c, 'EdgeColor', 'none'); errorbar((1:12)' + shift, r.mean, r.mean - r.lo, r.hi - r.mean, 'k.', 'CapSize', 4, 'Marker', 'none');
                xticks(1:12); xticklabels({'Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'}); disp(table((1:12)', r.mean, r.lo, r.hi, 'VariableNames', {'month', 'mean', 'lo', 'hi'}))
            case 'hours'
                shape(n) = bar((0:23)' + 0.5 + shift, 100 * r.count / sum(r.count), w, 'FaceColor', c, 'EdgeColor', 'none'); disp(table((0:23)', r.count, 'VariableNames', {'hour', 'count'}))
            case 'histogram'
                e = r.edges; if isinf(e(end)), e(end) = 2 * e(end-1) - e(end-2); end
                share = 100 * r.count / r.n; shape(n) = stairs(e, [share; share(end)], 'Color', c, 'LineWidth', 1.5); tell_spread(r)
            case 'curve'
                [v, first] = unique(r.sorted, 'first'); p = (r.n - first + 1) / r.n; z = 1.959963984540054^2 / r.n;              % with Wilson's 95% interval at each value
                mid = (p + z / 2) / (1 + z); half = sqrt(z * (p .* (1 - p) + z / 4)) / (1 + z); shape(n) = stairs(v, 100 * p, 'Color', c, 'LineWidth', 1.5);
                stairs(v, 100 * max(mid - half, 0), ':', 'Color', c); stairs(v, 100 * min(mid + half, 1), ':', 'Color', c); tell_spread(r)
            case 'joint'
                scatter(r.x, r.y, 6, c, 'filled', 'MarkerFaceAlpha', 0.3); m = r.medians; ok = m(:, 1) >= 10; e = r.edges; if isinf(e(end)), e(end) = e(end-1); end
                mid = (e(1:end-1) + e(2:end)) / 2; if field(view, 'logx', false), mid = sqrt(e(1:end-1) .* e(2:end)); end, if field(view, 'classed', false), mid = e(1:end-1); end
                errorbar(mid(ok), m(ok, 2), m(ok, 2) - m(ok, 3), m(ok, 4) - m(ok, 2), 'k-o', 'MarkerFaceColor', 'k', 'MarkerSize', 4); fprintf('n = %d, Spearman''s rho %.3f (%.3f to %.3f)\n', r.n, r.rho, r.lo, r.hi);
                disp(array2table([e(1:end-1) m], 'VariableNames', {'from', 'n', 'median', 'lo', 'hi'}))
            case 'map'
                v = r.value; v(~(v > 0)) = NaN; imagesc(r.x, r.y, v, 'AlphaData', ~isnan(v)); axis(ax, 'xy', 'equal', 'off'); cb = colorbar; cb.Label.String = 'per 10,000 km^2 and year';
        end
    end
    if field(view, 'log', false) && ismember(view.kind, {'histogram', 'curve'}), set(ax, 'XScale', 'log'); end
    if strcmp(view.kind, 'joint'), if field(view, 'log', false), set(ax, 'YScale', 'log'); end, if field(view, 'logx', false), set(ax, 'XScale', 'log'); end, end
    if field(view, 'logy', false), set(ax, 'YScale', 'log'); end
    xlabel(field(view, 'xlabel', '')); ylabel(field(view, 'ylabel', '')); title(field(view, 'title', ''), 'Interpreter', 'none'); if two && ~isempty(shape), legend(shape, view.names, 'Box', 'off'); end
    if exist('exportgraphics', 'file'), exportgraphics(gcf, 'figure.pdf', 'ContentType', 'vector'); else, print(gcf, 'figure', '-dpdf'); end
end
function tell_spread(r)
    fprintf('n = %d, mean %.5g, standard deviation %.5g\n', r.n, r.mean, r.sd); disp(array2table(r.quantiles, 'VariableNames', {'share_below', 'value', 'lo', 'hi'}))
end
