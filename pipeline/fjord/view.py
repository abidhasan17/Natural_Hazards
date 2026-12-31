"""Step 4. One view of the fjord, path traced in layers: python view.py NAME WIDTH HEIGHT SAMPLES [parts]. Parts: sun, sky, flash, data (or both, sun and sky together, to try things).
The pictures of the site: 2560 1440 36 sun,sky,flash,data. CROP=left,top,right,bottom (shares) renders a cut-out only, SET='sun=[150,35]' tries other values.
"""

import sys, json, math, os, time

ARGS = sys.argv[1:]
t00 = time.time()
from blend import *
import terrain as T
from scipy import ndimage as nd
from paths import HERE, RENDERS

V = json.loads((HERE / "views.json").read_text())
name, W, H, N = ARGS[0], int(ARGS[1]), int(ARGS[2]), int(ARGS[3])
parts = ARGS[4].split(",") if len(ARGS) > 4 else ["sun", "sky"]
v = V[name]
eye = np.array(v["eye"], float)
yaw, pitch, fov = math.radians(v["yaw"]), math.radians(v["pitch"]), v["fov"]
vf = 2 * math.degrees(math.atan(math.tan(math.radians(fov / 2)) * H / W))
s = fresh()
import blend

blend.WINTER = v.get("winter", 0.0)
CROP = [float(q) for q in os.environ["CROP"].split(",")] if os.environ.get("CROP") else None
my, mf, mw = yaw, fov, W
if CROP:
    a0, a1 = (math.atan((2 * q - 1) * math.tan(math.radians(fov / 2)) / math.cos(pitch)) for q in (CROP[0], CROP[2]))
    my, mf, mw = yaw - (a0 + a1) / 2, math.degrees(a1 - a0), int(W * (CROP[2] - CROP[0]))
for q in filter(None, os.environ.get("SET", "").split(";")):
    k_, v_ = q.split("=", 1)
    v[k_] = json.loads(v_)  # SET='sun=[150,35];cloudy=0' tries other values
# ground
az, R = T.view_mesh(eye, my, mf, pitch, mw, H, vf, near=v.get("near", 40), cell=v.get("cell", 1.25))
P, F, C, Q = T.ground(eye, az, R, winter=v.get("winter", 0.0))
g = Mat("ground")
pos = g.node("ShaderNodeNewGeometry").outputs["Position"]
n1 = g.node("ShaderNodeTexNoise", Vector=pos, Scale=1.6, Detail=5.0, Roughness=0.62)
bump = g.node("ShaderNodeBump", Strength=0.8, Distance=0.22, Height=n1.outputs[0])
col = g.attr("col", out="Color")
f = g.node("ShaderNodeMapRange", i0=n1.outputs[0], i1=0.3, i2=0.7, i3=0.78, i4=1.22).outputs[0]
col = g.mix(1.0, col, g.node("ShaderNodeCombineColor", i0=f, i1=f, i2=f), "MULTIPLY")
gm = g.surface(g.node("ShaderNodeBsdfPrincipled", Base_Color=col, Roughness=g.attr("rough"), Normal=bump, Specular_IOR_Level=0.12))
gr = mesh("ground", P, F, {"col": ("POINT", np.column_stack([C, np.ones(len(C))])), "rough": ("POINT", Q)}, True, gm)
gr.pass_index = 1
P2, F2, C2 = T.around(eye, my, mf)
a2 = mesh(
    "around", P2, F2, {"col": ("POINT", np.column_stack([C2, np.ones(len(C2))])), "rough": ("POINT", np.full(len(C2), 0.9))}, True, gm
)
a2.pass_index = 1
print(f"ground {len(P) / 1e6:.1f} million points, {time.time() - t00:.0f} s", flush=True)
# trees: the satellite says conifer or birch; the kind, the size and the exact place are my choice
kit, names = forest_kit()
B = T.trees(eye, my, mf, v.get("reach", 5200))
x, y, z, slope, wood, big, q = B[:, 0], B[:, 1], B[:, 2], B[:, 3], B[:, 4], B[:, 5], B[:, 6:]
L_ = T.LEDGE
n_ = len(L_)
r_ = np.random.default_rng(3)
B = np.vstack([B, np.column_stack([L_, np.full(n_, 0.6), np.full(n_, 0.3), np.full(n_, 0.62), r_.random((n_, 4))])]) if n_ else B
x, y, z, slope, wood, big, q = B[:, 0], B[:, 1], B[:, 2], B[:, 3], B[:, 4], B[:, 5], B[:, 6:]
onrock = np.arange(len(B)) >= len(B) - n_
con = T.of("conifer", x, y)
I = lambda k: names.index(k)
edge = np.clip((wood - 0.25) / 0.5, 0, 1)
isc = q[:, 0] < con * 0.62 + 0.10
which = np.where(
    isc,
    np.select(
        [q[:, 1] < 0.22, q[:, 1] < 0.42, q[:, 1] < 0.58, q[:, 1] < 0.70, q[:, 1] < 0.86],
        [I("spruce1"), I("spruce2"), I("spruce3"), I("spruce4"), I("pine1")],
        I("pine2"),
    ),
    np.select(
        [q[:, 1] < 0.24, q[:, 1] < 0.58, q[:, 1] < 0.66, q[:, 1] < 0.95, q[:, 1] < 0.99],
        [I("birch1"), I("birch2"), I("birch3"), I("alder"), I("shrub2")],
        I("snag"),
    ),
)
which = np.where(onrock & (q[:, 1] < 0.72), np.where(q[:, 0] < 0.5, I("shrub1"), I("shrub2")), which)
size = (
    (0.66 + 0.62 * q[:, 2] ** 1.4)
    * big
    * (0.62 + 0.38 * edge)
    * (1 - 0.45 * np.clip((z - 300) / 450, 0, 1))
    * (1 - 0.30 * np.clip((slope - 0.9) / 1.0, 0, 1))
)
sc = np.stack([T.of("rgb", x, y, c=i) for i in range(3)], -1)
ref = np.array([0.030, 0.052, 0.025])
tint = (
    np.clip(sc / ref, 0.45, 1.9) ** 0.55 * (1 + (q[:, 3:4] - 0.5) * 0.30) * (1 + np.random.default_rng(1).normal(size=(len(x), 3)) * 0.05)
)
o = scatter("wood", np.column_stack([x, y, z - 0.35 - 0.30 * np.minimum(slope, 1.5)]), which, size, q[:, 2] * 40, tint, kit)
o.pass_index = 2
print(f"{len(x)} trees, {time.time() - t00:.0f} s", flush=True)
# waterfalls: hundreds of thin threads that run down the wall as it is in the picture, jump off where it steps back, spread at every ledge and tear into pieces on the way
if v.get("falls"):
    fm = Mat("falls")
    fm.surface(
        fm.node(
            "ShaderNodeMixShader",
            i0=0.35,
            i1=fm.node("ShaderNodeBsdfDiffuse", Color=(0.88, 0.91, 0.94, 1)).outputs[0],
            i2=fm.node("ShaderNodeBsdfTranslucent", Color=(0.88, 0.91, 0.94, 1)).outputs[0],
        )
    )
    na, nr = R.shape
    WALL = np.hypot(P[:, 0] - eye[0], P[:, 1] - eye[1]).reshape(na, nr)
    ZW = P[:, 2].reshape(na, nr)
    rg = np.random.default_rng(6)
    VV, FF = [], []
    count = 0
    for k, L in enumerate(v["falls"]):
        L = np.array(L, float)
        L = np.column_stack([L[:, 0], -L[:, 2], L[:, 1]])
        tt = np.linspace(0, 1, 220)
        Q = np.column_stack([np.interp(tt, np.linspace(0, 1, len(L)), L[:, i]) for i in range(3)])
        top, low = Q[0, 2], max(Q[-1, 2], 0.5)
        A0 = np.arctan2(Q[:, 1] - eye[1], Q[:, 0] - eye[0])
        D0 = np.hypot(Q[:, 0] - eye[0], Q[:, 1] - eye[1])
        zz = np.linspace(top, low, 260)
        path = np.interp(-zz, -Q[:, 2], A0) if np.all(np.diff(Q[:, 2]) <= 0) else np.interp(np.linspace(0, 1, 260), tt, A0)
        dist0 = float(D0.mean())
        if abs(np.angle(np.exp(1j * (A0.mean() - yaw)))) > math.radians(fov / 2) * 1.05:
            continue
        col = lambda a: np.clip(np.round((a - az[0]) / (az[1] - az[0])).astype(int), 0, na - 1)
        big = 0.6 + 0.9 * ((k * 0.618) % 1)

        def wall_at(ci):  # how far away the wall is at every height of this column; water never falls back into it
            r_, z_ = WALL[ci], ZW[ci]
            near_ = (r_ > dist0 * 0.55) & (r_ < dist0 * 1.6)
            o_ = np.argsort(z_[near_])
            return np.minimum.accumulate(np.interp(zz, z_[near_][o_], r_[near_][o_]))

        hold = {}
        n = int(210 * big)
        spread = np.zeros(n) + rg.normal(size=n) * (0.28 + 0.32 * big)
        vs = np.zeros(n)
        drift = nd.gaussian_filter1d(rg.normal(size=260), 26) * 6.0
        pts = np.zeros((n, 260, 3))
        c0 = int(col(np.array([path[0]]))[0])
        ref = np.array([wall_at(int(col(np.array([path[j]]))[0]))[j] for j in range(0, 260, 10)])
        ref = np.interp(np.arange(260), np.arange(0, 260, 10), ref)
        hit = np.concatenate([[0], -np.diff(ref)])
        hit = np.clip(hit - 2.0 * max(np.median(hit), 0.05), 0, 3)
        hit = nd.gaussian_filter1d(hit, 1.2)  # ledges, not the lean of the wall
        for j in range(260):
            vs = vs * 0.88 + rg.normal(size=n) * (0.013 + 0.10 * min(hit[j], 1.0)) - spread * 0.0010
            spread = spread + vs
            pts[:, j, 0] = spread + drift[j]
        aa = path[None] + pts[:, :, 0] / dist0
        rr = np.empty_like(aa)
        for i in range(n):
            c_ = int(col(np.array([aa[i, 130]]))[0])
            if c_ not in hold:
                hold[c_] = wall_at(c_)
            rr[i] = np.minimum(hold[c_], ref + 2.0) - 0.5 - 1.6 * rg.random()
        X_ = eye[0] + np.cos(aa) * rr
        Y_ = eye[1] + np.sin(aa) * rr
        Z_ = np.broadcast_to(zz, aa.shape)
        w_ = (0.045 + 0.11 * rg.random((n, 1)) ** 2) * (1 + 0.5 * np.linspace(0, 1, 260))[None]
        tear = nd.gaussian_filter1d(rg.normal(size=(n, 260)), 2.2, axis=1)
        tear /= tear.std()
        keep_ = tear > np.linspace(-1.0, 0.95, 260)[None]
        px_, py_ = eye[0] + np.cos(path) * ref, eye[1] + np.sin(path) * ref
        lean = np.hypot(T.height(px_ + 9, py_) - T.height(px_ - 9, py_), T.height(px_, py_ + 9) - T.height(px_, py_ - 9)) / 18
        lean = nd.gaussian_filter1d(lean, 3)
        foot = min(259, np.nonzero(lean > 1.35)[0].max(initial=200) + 4)
        trees_ = np.nonzero((T.of("wood", px_, py_) > 0.3) & (lean < 1.35) & (np.arange(260) > 170))[0]
        foot = min(foot, trees_.min(initial=259))
        keep_ &= np.arange(260)[None] < foot + 9 * rg.normal(
            size=(n, 1)
        )  # below the wall the water goes on between the boulders, out of sight
        kk = keep_[:, 1:] & keep_[:, :-1]
        sx, sy = -np.sin(aa) * w_, np.cos(aa) * w_
        a_ = np.stack([X_ - sx, Y_ - sy, Z_], -1)
        b_ = np.stack([X_ + sx, Y_ + sy, Z_], -1)
        VV.append(np.stack([a_, b_], 2).reshape(-1, 3))
        i_, j_ = np.nonzero(kk)
        q0 = count + (i_ * 260 + j_) * 2
        FF.append(np.stack([q0, q0 + 1, q0 + 3, q0 + 2], -1))
        count += n * 260 * 2
    if VV:
        fo = mesh("falls", np.concatenate(VV), np.concatenate(FF), mat=fm.m)
        fo.pass_index = 4
        print("falls", len(np.concatenate(FF)), "pieces", f"{time.time() - t00:.0f} s", flush=True)
# water: a perfect mirror; ripples, color and glitter come later, in the page. Land and mirror image are two pictures: in the first the camera sees the water black, in the second all but the water
wm = Mat("water")
hide = wm.node("ShaderNodeValue")
wm.surface(
    wm.node(
        "ShaderNodeMixShader",
        i0=wm.math("MULTIPLY", wm.node("ShaderNodeLightPath").outputs["Is Camera Ray"], hide.outputs[0]),
        i1=wm.node("ShaderNodeBsdfAnisotropic", Color=(1, 1, 1, 1), Roughness=0.0).outputs[0],
        i2=wm.node("ShaderNodeEmission", Color=(0, 0, 0, 1)).outputs[0],
    )
)
k = 40000
w = mesh("water", np.array([[-k, -k, 0], [k, -k, 0], [k, k, 0], [-k, k, 0]], float), np.array([[0, 1, 2, 3]]), mat=wm.m)
w.pass_index = 3
camera(eye, (math.cos(yaw) * math.cos(pitch), math.sin(yaw) * math.cos(pitch), math.sin(pitch)), fov)
saz, sel = v["sun"]
out = str(RENDERS / name)
lamp = sun(saz, sel, 1.0, v.get("light", [1.0, 0.95, 0.88]))
lamp.data.energy = 10.0
import skies

bare = parts == ["data"] or (CROP and not os.environ.get("CLOUDS"))
pan, sunc = skies.make({**v, "clouds": {"cover": 0, "w": 1024}} if bare else v, f"{out}{'-bare' if bare else ''}-pano.npy")
im = bpy.data.images.new("pano", pan.shape[1], pan.shape[0], float_buffer=True, alpha=False)
im.colorspace_settings.name = "Linear Rec.709"
q4 = np.ones((*pan.shape[:2], 4), "float32")
q4[..., :3] = np.roll(pan, -pan.shape[1] // 4, 1)[::-1]
im.pixels.foreach_set(q4.ravel())
im.update()
world = sky(saz, sel, 1.0, picture=im)
bg = world.node_tree.nodes["Background"]
lamp.data.color = tuple(np.array(sunc) / max(sunc))
lamp.data.energy = float(max(sunc))
print("sun", np.round(sunc, 2), f"{time.time() - t00:.0f} s", flush=True)
if CROP:  # only a part of the picture, in full detail: CROP=left,top,right,bottom as shares
    l_, t_, r_, b_ = CROP
    q_ = s.render
    q_.use_border = q_.use_crop_to_border = True
    q_.border_min_x, q_.border_max_x, q_.border_min_y, q_.border_max_y = l_, r_, 1 - b_, 1 - t_
    out += "-crop"
land = [q for q in bpy.context.scene.objects if q.type == "MESH" and q.name != "water"]


def two(kind, w, h, n):
    """The land with black water, then what the water mirrors, at half the size."""
    hide.outputs[0].default_value = 1.0
    render(f"{out}-{kind}.exr", w, h, n)
    hide.outputs[0].default_value = 0.0
    for q in land:
        q.is_holdout = True
    s.world.cycles_visibility.camera = False
    render(f"{out}-m{kind}.exr", w // 2, h // 2, n)
    s.world.cycles_visibility.camera = True
    for q in land:
        q.is_holdout = False


later = (
    parts.index("data") if "data" in parts and parts[0] != "data" else len(parts)
)  # masks and distances need the scene with other materials; a fresh start for them, or both would lie in memory
for p in parts[:later]:
    if p == "both":
        lamp.hide_render = False
        bg.inputs[1].default_value = 1.0
        render(f"{out}-both.exr", W, H, N)
    if p == "sun":
        lamp.hide_render = False
        bg.inputs[1].default_value = 0.0
        two("sun", W, H, max(12, round(N * 0.6)))
    if p == "sky":
        lamp.hide_render = True
        bg.inputs[1].default_value = 1.0
        two("sky", W, H, N)
    if p == "flash":
        lamp.hide_render = False
        lamp.rotation_euler = (math.radians(v.get("flash", [18, 30])[0]), 0, math.radians(v.get("flash", [18, 30])[1]))
        lamp.data.angle = math.radians(35)
        lamp.data.color = (1, 1, 1)
        lamp.data.energy = 3.0
        bg.inputs[1].default_value = 0.0
        two("flash", W // 2, H // 2, 24)
    if p == "data":  # what is where: red water, green trees, blue sky; then how far away, one ray through the middle of each pixel
        hide.outputs[0].default_value = 0.0

        def flat(name, color):
            m = Mat(name)
            m.surface(m.node("ShaderNodeEmission", Color=color(m)))
            bpy.context.view_layer.material_override = m.m

        lamp.hide_render = True
        s.cycles.use_denoising = False
        s.cycles.max_bounces = 0
        plain = bpy.data.worlds.new("plain")
        plain.use_nodes = True
        plain.node_tree.nodes["Background"].inputs[0].default_value = (0, 0, 1, 1)
        s.world = plain

        def kinds(m):
            i = m.node("ShaderNodeObjectInfo").outputs["Object Index"]
            return m.node(
                "ShaderNodeCombineColor",
                i0=m.math("MULTIPLY", m.math("GREATER_THAN", i, 2.5), m.math("LESS_THAN", i, 3.5)),
                i1=m.math("MULTIPLY", m.math("GREATER_THAN", i, 1.5), m.math("LESS_THAN", i, 2.5)),
                i2=m.math("MULTIPLY", m.math("GREATER_THAN", i, 3.5), 0.45),
            )

        flat("kinds", kinds)
        render(f"{out}-mask.exr", W, H, 12)
        plain.node_tree.nodes["Background"].inputs[1].default_value = 0.0
        s.cycles.pixel_filter_type = "BOX"
        s.cycles.filter_width = 0.01
        flat(
            "far",
            lambda m: m.node(
                "ShaderNodeCombineColor",
                i0=m.math("DIVIDE", m.node("ShaderNodeCameraData").outputs["View Distance"], 10000.0),
                i1=0.0,
                i2=0.0,
            ),
        )
        render(f"{out}-dist.exr", W, H, 1)
        s.cycles.pixel_filter_type = "BLACKMAN_HARRIS"
        s.cycles.filter_width = 1.5
        s.cycles.use_denoising = True
        s.cycles.max_bounces = 8
        bpy.context.view_layer.material_override = None
        s.world = world
if later < len(parts):
    sys.stdout.flush()
    os.execv(sys.executable, [sys.executable, sys.argv[0], *ARGS[:4], ",".join(parts[later:])])
print(f"all done in {time.time() - t00:.0f} s")
