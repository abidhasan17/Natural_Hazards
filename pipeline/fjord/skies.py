"""The sky of a view: the clear atmosphere from Blender's model, clouds in it from clouds.py, and the sunlight that belongs to it."""

import numpy as np, math, os, bpy
from scipy import ndimage as nd
import clouds as K
from paths import RENDERS

UNIT = 0.115  # one unit of the atmosphere model in my light units
_t = None


def clear(az, el, disc=False, w=1024):
    """Radiance of the clear sky all around, north in the middle; and what falls on level ground, with or without the sun."""
    from blend import load

    old = bpy.context.scene
    s = bpy.data.scenes.new("air")
    bpy.context.window.scene = s if bpy.context.window else old
    s.render.engine = "CYCLES"
    W = bpy.data.worlds.new("air")
    s.world = W
    W.use_nodes = True
    t = W.node_tree
    k = t.nodes.new("ShaderNodeTexSky")
    k.sky_type = "MULTIPLE_SCATTERING"
    k.sun_disc = False
    k.sun_elevation = math.radians(el)
    k.sun_rotation = math.radians(az)
    t.links.new(k.outputs[0], t.nodes["Background"].inputs[0])
    c = bpy.data.cameras.new("c")
    c.type = "PANO"
    c.panorama_type = "EQUIRECTANGULAR"
    o = bpy.data.objects.new("c", c)
    s.collection.objects.link(o)
    o.rotation_euler = (math.pi / 2, 0, 0)
    s.camera = o
    s.cycles.samples = 4
    s.view_settings.view_transform = "Raw"
    s.render.resolution_x, s.render.resolution_y = w, w // 2
    s.render.image_settings.file_format = "OPEN_EXR"
    s.render.image_settings.color_depth = "32"
    p = str(RENDERS / f"air-{az}-{el}.exr")
    s.render.filepath = p
    bpy.ops.render.render(write_still=True, scene=s.name)
    A = load(p)
    if bpy.context.window:
        bpy.context.window.scene = old
    bpy.data.scenes.remove(s)
    return A


def direct(el):
    """Sunlight that reaches the ground through the air, by color: Rayleigh and haze over the slant path (Kasten and Young's air mass)."""
    m = 1 / (math.sin(math.radians(el)) + 0.50572 * (el + 6.07995) ** -1.6364)
    tau = np.array([0.049, 0.095, 0.205]) + 0.055 * np.array([0.83, 1.0, 1.28])
    return np.exp(-tau * m)


def make(v, path):
    global _t
    az, el = v["sun"]
    key = str(sorted(v.items()))
    A = clear(az, el) * UNIT
    h = A.shape[0]
    lat = np.pi / 2 - (np.arange(h) + 0.5) / h * np.pi
    up = lat > 0
    level = (A[up] * (np.sin(lat[up]) * np.cos(lat[up]))[:, None, None]).sum((0, 1)) * (np.pi / h) ** 2  # sky light on level ground
    sunc = direct(el)
    sunc = sunc / sunc.mean() * level.mean() * v.get("sunny", 6.0) * (0.35 + 0.65 * min(1, el / 30))
    q = v.get("clouds", {})
    w = q.get("w", 4096)
    hh = w // 2
    if q.get("cover", 0.5) <= 0:
        B = np.stack([nd.zoom(A[..., i], (hh / h, w / A.shape[1]), order=1) for i in range(3)], -1)
        return B.astype("float32"), sunc
    if _t is None:
        _t = K.tables()
    lon = (np.arange(w) + 0.5) / w * 2 * np.pi - np.pi
    la = np.pi / 2 - (np.arange(hh) + 0.5) / hh * np.pi
    LO, LA = np.meshgrid(lon, la)
    D = np.stack([np.sin(LO) * np.cos(LA), np.cos(LO) * np.cos(LA), np.sin(LA)], -1).reshape(-1, 3)
    u = (LA > 0.004).ravel()
    d = D[u]
    a, e = math.radians(az), math.radians(el)
    sv = (math.sin(a) * math.cos(e), math.cos(a) * math.cos(e), math.sin(e))
    base = np.stack([nd.zoom(A[..., i], (hh / h, w / A.shape[1]), order=1) for i in range(3)], -1).reshape(-1, 3)
    amb = A[: h // 3].reshape(-1, 3).mean(0) * q.get("amb", 1.0)
    hz = A[h // 2 - 12 : h // 2 - 4].mean((0, 1))
    off = np.degrees(np.arccos(np.clip(D @ np.array(sv), -1, 1)))[:, None]
    tone = sunc / sunc.max()
    base = base + tone * (45 * np.clip((0.42 - off) / 0.12, 0, 1) + 1.3 * np.exp(-off / 0.9) + 0.30 * np.exp(-off / 4.0)) * min(
        1, sunc.max() / 5
    )  # the sun itself, so that clouds can cover it; its share of the light is tiny
    rs = np.random.default_rng(1).random(len(d)).astype("float32")
    out = base.copy()
    sd = q.get("seed", 0.0)
    for lo, hi, cover, size, fluff, sigma, steps in q.get("layers", [[1750, 3300, q.get("cover", 0.52), 5200, 0.42, 0.020, 84]]):
        o = K.march(
            *_t,
            np.array([sd * 1000.0, sd * 700.0, 150.0]),
            d[:, 0],
            d[:, 1],
            d[:, 2],
            np.full(len(d), 1e9),
            lo,
            hi,
            cover,
            size,
            fluff,
            sigma,
            *sv,
            sunc * q.get("bright", 0.34),
            amb * 1.05,
            amb * 0.42 + sunc * 0.012,
            np.array([*hz, 0.000024]),
            steps,
            rs,
        )
        out[u] = out[u] * o[:, 3:] + o[:, :3]
    P = out.reshape(hh, w, 3).astype("float32")
    g = hh // 2
    P[g:] = P[g - 3] * 0.35
    np.save(path, P)
    return P, sunc
