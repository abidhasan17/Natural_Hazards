%% Does your tornado model blow trees the right way?
% Needs MATLAB R2021a or later and benchmark_directions.m beside this file (folder science/ of the repository, code/ of the package).
% Written without MATLAB at hand. The function was tested in GNU Octave against its Python twin; please tell us if a line here fails.

base = "https://abidhasan17.github.io/Natural_Hazards/datasets/tornado-wind-benchmark/data/";
for f = ["tornadoes", "directions"], if ~isfile(f + ".parquet"), websave(f + ".parquet", base + f + ".parquet"); end, end
T = parquetread("tornadoes.parquet"); D = parquetread("directions.parquet");
T = T(T.split == "test", :);                                           % tune with "development", score once with "test"
D = D(D.use == "score", :);
[here, place] = ismember(D.tornado_id, T.tornado_id);

known = struct("gust_ms", T.gust_ms, "width_m", T.width_m, "forward_ms", T.forward_ms, "rating", double(T.rating));
tree = struct("tornado", place(here), "left_m", D.left_m(here), "lean_deg", D.lean_deg(here));

plain = benchmark_directions(@straight, known, tree);
mine = benchmark_directions(@(t) rankine(t, 60, 0.8), known, tree);
fprintf("plain wind along the track: %.2f (%.2f to %.2f)\n", plain)
fprintf("Rankine vortex:             %.2f (%.2f to %.2f)\n", mine)

function wind = straight(t)
% No vortex: the strongest gust in the direction of motion.
wind = @(x, y) deal(t.gust_ms * exp(-(x / t.width_m) .^ 2), zeros(size(x)));
end

function wind = rankine(t, inflow, decay)
% A vortex with a core of a sixth of the width of the path, turned inward by inflow degrees, plus the forward speed.
core = t.width_m / 6; spin = max(t.gust_ms - t.forward_ms, 0.35 * t.gust_ms);
wind = @(x, y) field(x, y, core, spin, t.forward_ms, inflow, decay);
end

function [along, left] = field(x, y, core, spin, move, inflow, decay)
r = max(hypot(x, y), 1e-9); g = (r < core) .* r / core + (r >= core) .* (r / core) .^ -decay; v = spin * g ./ r;
along = v .* (-y * cosd(inflow) - x * sind(inflow)) + move;
left = v .* (x * cosd(inflow) - y * sind(inflow));
end
