% Extreme value analysis of measured gusts in MATLAB: the same numbers as the wind engineering page and as extremes.py.
%
% The page writes a file that begins with your question and ends with this program. Needs MATLAB R2019a or later, no toolboxes.
% tests/test_extremes_m.py runs everything but loading and drawing in GNU Octave and compares it with the twin in Python.
%
% Distributions as in Coles (2001), with the shape xi > 0 for a heavy tail:
%   GEV  F(x) = exp(-(1 + xi (x - mu) / sigma)^(-1/xi)),          Gumbel for xi = 0
%   GPD  H(y) = 1 - (1 + xi y / sigma)^(-1/xi),  y = x - threshold,  exponential for xi = 0
%
% For research and teaching. These are not design wind speeds.

%% ---- the program ------------------------------------------------------------------------------------------------------------
site = 'https://abidhasan17.github.io/Natural_Hazards/';
st = load_station(q.station, site);
[parts, years, best] = choose(st, q);
if isempty(parts), error('Fewer than ten gusts of this kind: too few for a fit.'); end
r = analyse(parts, years, q.periods(:)', 1000, 1);
report(q, unit, st, r, years, best)

%% ---- the gusts ----------------------------------------------------------------------------------------------------------------
function st = load_station(id, site)
% One airport: t, hours of local standard time since 1997 as differences; kt and adj, gusts as reported and adjusted, in tenths of a
% knot; storm, its kind as a digit (0 large-scale, 1 thunderstorm, 2 tropical cyclone); doubt, places of doubtful gusts counted from 0.
    if ~isfolder('hazard-tables'), mkdir('hazard-tables'); end
    file = fullfile('hazard-tables', [id '.json']);
    if ~isfile(file), websave(file, [site 'data/stations/' id '.json']); end
    st = jsondecode(fileread(file));
end

function [parts, years, best] = choose(st, q)
% What goes into the fit: yearly maxima, or independent peaks over the threshold for each kind of storm.
    t = cumsum(st.t(:)); v = st.adj(:) / 10; if ~q.adjusted, v = st.kt(:) / 10; end
    kind = double(st.storm(:)) - double('0'); bad = false(size(t)); bad(st.doubt(:) + 1) = true;
    names = {'large-scale', 'thunderstorm', 'tropical cyclone'}; wanted = find(ismember(names, q.storms)) - 1;
    when = datevec(datenum(1997, 1, 1) + (t + 0.001) / 24); y = when(:, 1); good = st.years(:); years = numel(good);
    use = ismember(kind, wanted) & ismember(y, good) & (~bad | q.doubtful); best = [];
    for k = 1:years
        x = v(use & y == good(k)); if ~isempty(x), best(end + 1, :) = [good(k), max(x)]; end %#ok<AGROW>
    end
    parts = {};
    if strcmp(q.method, 'maxima')
        if size(best, 1) >= 10, parts = {struct('storm', 'all together', 'kind', q.distribution, 'values', best(:, 2), 'threshold', NaN, 'rate', NaN)}; end
        return
    end
    for k = wanted(:)'
        on = use & kind == k; a = t(on); b = v(on); gap = 96; if k == 1, gap = 12; end        % hours between independent storms
        x = b(apart(a, b, gap)); x = x(x > q.threshold) - q.threshold;
        if numel(x) >= 10, parts{end + 1} = struct('storm', names{k + 1}, 'kind', q.distribution, 'values', x, 'threshold', q.threshold, 'rate', numel(x) / years); end %#ok<AGROW>
    end
end

function keep = apart(t, v, gap)
% Peaks at least gap apart: the strongest first, then all that are far enough from those already taken.
    [~, order] = sort(-v); dead = false(size(t)); keep = false(size(t));
    for i = order(:)'
        if dead(i), continue; end
        keep(i) = true; dead(abs(t - t(i)) < gap) = true;
    end
end

%% ---- distributions ----------------------------------------------------------------------------------------------------------------
function [a, l2, t3] = lmoments(s)
% Mean, second L-moment and the ratio t3 of sorted values (Hosking 1990).
    n = numel(s); i = (0:n - 1)'; s = s(:);
    b0 = mean(s); b1 = sum(s .* i) / (n * (n - 1)); b2 = sum(s .* i .* (i - 1)) / (n * (n - 1) * (n - 2));
    a = b0; l2 = 2 * b1 - b0; t3 = (6 * b2 - 6 * b1 + b0) / l2;
end

function m = fit(kind, s)
    m = struct('kind', kind, 'mu', NaN, 'sigma', NaN, 'xi', 0, 'square', false, 'n', numel(s), 'rate', NaN, 'threshold', NaN);
    switch kind
        case 'square', m.square = true; [m.mu, m.sigma] = gumbel(s .^ 2);
        case 'gumbel', [m.mu, m.sigma] = gumbel(s);
        case 'exponential', m.sigma = mean(s);
        case 'pareto', [a, l2] = lmoments(s); k = a / l2 - 2; m.sigma = (1 + k) * a; m.xi = -k;       % Hosking and Wallis (1987)
        case 'gev'                                                     % Hosking, Wallis and Wood (1985), refined by Newton's method
            [a, l2, t3] = lmoments(s); c = 2 / (3 + t3) - log(2) / log(3); k = 7.8590 * c + 2.9554 * c ^ 2; f = @(k) 2 * (1 - 3 ^ -k) / (1 - 2 ^ -k) - 3 - t3;
            for step = 1:20
                d = f(k) / ((f(k + 1e-6) - f(k)) / 1e-6); if ~isfinite(d), break; end
                k = k - d; if abs(d) < 1e-10, break; end
            end
            if abs(k) < 1e-6, [m.mu, m.sigma] = gumbel(s); else, g = gamma(1 + k); m.sigma = l2 * k / ((1 - 2 ^ -k) * g); m.mu = a + m.sigma * (g - 1) / k; m.xi = -k; end
    end
end

function [mu, sigma] = gumbel(s)
    [a, l2] = lmoments(s); sigma = l2 / log(2); mu = a - 0.5772156649015329 * sigma;
end

function p = below(x, m)
% Distribution function of a yearly maximum, or of an excess over the threshold.
    if isnan(m.rate)
        if m.square, x = max(x, 0) .^ 2; end
        z = (x - m.mu) / m.sigma;
        if abs(m.xi) < 1e-9, p = exp(-exp(-z)); else, u = 1 + m.xi * z; p = exp(-max(u, 0) .^ (-1 / m.xi)); p(u <= 0) = m.xi < 0; end
    else
        x = max(x, 0); if abs(m.xi) < 1e-9, p = 1 - exp(-x / m.sigma); else, u = 1 + m.xi * x / m.sigma; p = 1 - max(u, 0) .^ (-1 / m.xi); p(u <= 0) = 1; end
    end
end

function x = inverse(p, m)
    if isnan(m.rate)
        y = -log(p); if m.square, x = sqrt(max(0, m.mu - m.sigma * log(y))); elseif abs(m.xi) < 1e-9, x = m.mu - m.sigma * log(y); else, x = m.mu + m.sigma * (y .^ -m.xi - 1) / m.xi; end
    elseif abs(m.xi) < 1e-9, x = -m.sigma * log1p(-p); else, x = m.sigma * ((1 - p) .^ -m.xi - 1) / m.xi;
    end
end

function v = level(years, models)
% Speed that is exceeded in a year with a chance of 1/years. Kinds of storm are independent, so their chances of a year below x are multiplied.
    p = 1 - 1 / years; m = models{1};
    if numel(models) == 1
        if isnan(m.rate), v = inverse(p, m); return; end
        q = -log(p) / m.rate; if q >= 1, v = NaN; else, v = m.threshold + inverse(1 - q, m); end
        return
    end
    low = max(cellfun(@(m) m.threshold, models)); high = low + 400; if together(low, models) > p, v = NaN; return; end
    for k = 1:100
        if high - low <= 1e-10, break; end
        x = (low + high) / 2; if together(x, models) < p, low = x; else, high = x; end
    end
    v = (low + high) / 2;
end

function p = together(x, models)
    p = 1; for k = 1:numel(models), m = models{k}; p = p * exp(-m.rate * (1 - below(x - m.threshold, m))); end
end

%% ---- fit, intervals, goodness of fit -------------------------------------------------------------------------------------------------
function r = analyse(parts, years, periods, rounds, seed)
% Fits each part and repeats the fit with samples drawn from it (parametric bootstrap, Kysely 2008).
    K = numel(parts); models = cell(1, K); real = zeros(1, K); worse = zeros(1, K); draws = nan(rounds, numel(periods)); x = seed;
    for k = 1:K
        s = sort(parts{k}.values(:)); models{k} = fit(parts{k}.kind, s); models{k}.rate = parts{k}.rate; models{k}.threshold = parts{k}.threshold; models{k}.storm = parts{k}.storm; real(k) = distance(s, models{k});
    end
    for j = 1:rounds
        again = cell(1, K); whole = true;
        for k = 1:K
            m = models{k}; n = m.n; if ~isnan(m.rate), [n, x] = poisson(m.rate * years, x); end
            [u, x] = uniform(n, x); s = sort(inverse(u, m)); if n < 5, whole = false; continue; end
            f = fit(m.kind, s); f.threshold = m.threshold; if ~isnan(m.rate), f.rate = n / years; end
            worse(k) = worse(k) + (distance(s, f) >= real(k)); again{k} = f;
        end
        if whole, for c = 1:numel(periods), draws(j, c) = level(periods(c), again); end, end
    end
    r = struct('models', {models}, 'periods', periods, 'level', zeros(size(periods)), 'low', zeros(size(periods)), 'high', zeros(size(periods)), 'a2', real, 'p', worse / rounds);
    for c = 1:numel(periods), d = draws(~isnan(draws(:, c)), c); r.level(c) = level(periods(c), models); r.low(c) = quantile_of(sort(d), 0.025); r.high(c) = quantile_of(sort(d), 0.975); end
end

function a = distance(s, m)
% Anderson and Darling (1954): weighs the tails more than other tests.
    n = numel(s); c = min(max(below(s(:), m), 1e-12), 1 - 1e-12); a = -n - sum((2 * (0:n - 1)' + 1) .* (log(c) + log(1 - flipud(c)))) / n;
end

function [u, x] = uniform(n, x)
% The generator of Park and Miller (1988): the same numbers in every language.
    u = zeros(n, 1); for i = 1:n, x = mod(16807 * x, 2147483647); u(i) = x; end
    u = u / 2147483647;
end

function [k, x] = poisson(mean_value, x)
    if mean_value >= 500, [u, x] = uniform(2, x); k = max(0, floor(mean_value + sqrt(mean_value) * sqrt(-2 * log(u(1))) * cos(2 * pi * u(2)) + 0.5)); return; end
    limit = exp(-mean_value); k = 0; p = 1;
    while true
        k = k + 1; [u, x] = uniform(1, x); p = p * u; if p <= limit, k = k - 1; return; end
    end
end

function v = quantile_of(s, p)
    n = numel(s); if n == 0, v = NaN; return; end
    h = (n - 1) * p + 1; a = floor(h); b = min(a + 1, n); v = s(a) + (h - a) * (s(b) - s(a));
end

%% ---- words and figure --------------------------------------------------------------------------------------------------------------------
function report(q, unit, st, r, years, best)
    f = struct('kt', 1, 'mph', 1.150779, 'ms', 0.514444, 'kmh', 1.852); f = f.(strrep(unit, '/', ''));
    fprintf('%s, %s: %d complete years\n', st.name, st.state, years);
    for k = 1:numel(r.models), m = r.models{k}; fprintf('  %s: %s, n = %d, mu = %.4g, sigma = %.4g, xi = %.4g, rate = %.4g; Anderson-Darling p = %.2f\n', m.storm, m.kind, m.n, m.mu, m.sigma, m.xi, m.rate, r.p(k)); end
    fprintf('%8s %10s %10s %10s\n', 'years', unit, '95% from', 'to'); fprintf('%8g %10.1f %10.1f %10.1f\n', [r.periods; r.level * f; r.low * f; r.high * f]);
    place = @(T) -log(-log(1 - 1 ./ T)); T = exp(linspace(log(1.1), log(max(r.periods)), 80)); v = arrayfun(@(t) level(t, r.models), T) * f; n = size(best, 1);
    figure('Color', 'w'); hold on
    fill(place([r.periods, fliplr(r.periods)]), [r.low, fliplr(r.high)] * f, [0.2 0.55 0.93], 'FaceAlpha', 0.2, 'EdgeColor', 'none'); plot(place(T), v, 'Color', [0.2 0.55 0.93], 'LineWidth', 1.6);
    plot(place(1 ./ (1 - ((1:n)' - 0.44) / (n + 0.12))), sort(best(:, 2)) * f, 'ko', 'MarkerFaceColor', 'k', 'MarkerSize', 4);
    marks = [1.1 2 5 10 25 50 100 300 1000]; marks = marks(marks <= max(r.periods)); set(gca, 'XTick', place(marks), 'XTickLabel', marks); grid on; box off
    xlabel('Return period, years'); ylabel(['Gust, ' unit]); title([st.name ', ' st.state]);
end
