function [score, each] = benchmark_directions(model, known, tree)
% Does the wind of a model point the way trees fell in tornadoes? Twin of the first test in benchmark_score.py.
%
%   model   function handle: wind = model(t) gives a handle [along, left] = wind(x, y), the gust over the ground in m/s at x m ahead of
%           the tornado and y m left of its track. t has the fields gust_ms, width_m, forward_ms, rating.
%   known   struct with one value for each tornado: gust_ms, width_m, forward_ms (NaN where unknown), rating
%   tree    struct with one value for each tree: tornado (its place in known), left_m, lean_deg
%   score   mean cosine of the error over all tornadoes, and its 95% interval: [mean, low, high]
%   each    mean cosine for each tornado, NaN where it has fewer than five trees
%
% No toolbox is needed. It also runs in GNU Octave.
n = numel(known.gust_ms); each = nan(n, 1);
for i = 1:n
    k = find(tree.tornado == i);
    if numel(k) < 5 || isnan(known.gust_ms(i)), continue, end
    t = struct('gust_ms', known.gust_ms(i), 'width_m', known.width_m(i), 'forward_ms', known.forward_ms(i), 'rating', known.rating(i));
    if ~(t.width_m > 0), t.width_m = 45; end
    if ~(t.forward_ms > 0), t.forward_ms = 15.6; end                   % 35 mph, as in the Python twin
    wind = model(t); far = max(3000, 8 * t.width_m);
    x = far * linspace(-1, 1, 601)' .^ 3; y = reshape(tree.left_m(k), 1, []);
    [a, b] = wind(repmat(x, 1, numel(y)), repmat(y, numel(x), 1));
    [~, top] = max(hypot(a, b), [], 1);
    at = sub2ind(size(a), top, 1:numel(y));
    each(i) = mean(cosd(atan2(b(at), a(at)) * 180 / pi - reshape(tree.lean_deg(k), 1, [])));
end
v = each(~isnan(each)); m = numel(v); means = zeros(2000, 1); r = 1;
for q = 1:2000                                                          % tornadoes drawn again, generator of Park and Miller (1988)
    s = 0;
    for j = 1:m
        r = mod(16807 * r, 2147483647); s = s + v(floor(r / 2147483647 * m) + 1);
    end
    means(q) = s / m;
end
means = sort(means); at = @(p) interp1(1:2000, means, 1 + p * 1999);
score = [mean(v), at(0.025), at(0.975)];
end
