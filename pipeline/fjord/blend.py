"""Small layer over Blender: meshes from arrays, materials, scattering, sun and sky, rendering to plain float arrays."""

from paths import WORK
import bpy, numpy as np, math, os, time, warnings

warnings.filterwarnings("ignore")


def fresh():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    s = bpy.context.scene
    s.render.engine = "CYCLES"
    c = s.cycles
    c.device = "CPU"
    c.max_bounces, c.diffuse_bounces, c.glossy_bounces, c.transmission_bounces, c.transparent_max_bounces = 6, 3, 2, 3, 8
    c.caustics_reflective = c.caustics_refractive = False
    c.sample_clamp_indirect = 6
    c.use_denoising = True
    c.denoiser = "OPENIMAGEDENOISE"
    c.denoising_input_passes = "RGB_ALBEDO_NORMAL"
    c.denoising_prefilter = "ACCURATE"
    s.view_settings.view_transform = "Raw"
    s.render.use_persistent_data = True
    s.render.film_transparent = False
    return s


def mesh(name, V, F, attrs=None, smooth=False, mat=None, link=True):
    """attrs: name -> (domain POINT or FACE, array n or n x 3 or n x 4)"""
    m = bpy.data.meshes.new(name)
    n, k = len(F), F.shape[1]
    m.vertices.add(len(V))
    m.vertices.foreach_set("co", np.asarray(V, "float32").ravel())
    m.loops.add(n * k)
    m.loops.foreach_set("vertex_index", np.asarray(F, "int32").ravel())
    m.polygons.add(n)
    m.polygons.foreach_set("loop_start", np.arange(0, n * k, k, dtype="int32"))
    if smooth:
        m.polygons.foreach_set("use_smooth", np.ones(n, bool))
    for a, (dom, D) in (attrs or {}).items():
        D = np.asarray(D, "float32")
        if D.ndim == 1:
            x = m.attributes.new(a, "FLOAT", dom)
            x.data.foreach_set("value", D)
        elif D.shape[1] == 3:
            x = m.attributes.new(a, "FLOAT_VECTOR", dom)
            x.data.foreach_set("vector", D.ravel())
        else:
            x = m.attributes.new(a, "FLOAT_COLOR", dom)
            x.data.foreach_set("color", D.ravel())
    m.update(calc_edges=True)
    m.validate()
    o = bpy.data.objects.new(name, m)
    if mat:
        m.materials.append(mat)
    if link:
        bpy.context.scene.collection.objects.link(o)
    return o


class Mat:
    """Nodes by short calls: m = Mat("name"); m.node("ShaderNodeMix", ...)"""

    def __init__(self, name):
        self.m = bpy.data.materials.new(name)
        self.m.use_nodes = True
        self.t = self.m.node_tree
        self.t.nodes.clear()
        self.out = self.t.nodes.new("ShaderNodeOutputMaterial")

    def node(self, kind, props=None, **inputs):
        n = self.t.nodes.new(kind)
        for k, v in (props or {}).items():
            setattr(n, k, v)
        for k, v in inputs.items():
            self.set(n, k, v)
        return n

    def set(self, n, k, v):
        s = n.inputs[int(k[1:])] if k[0] == "i" and k[1:].isdigit() else n.inputs[k.replace("_", " ")]
        if isinstance(v, bpy.types.NodeSocket):
            self.t.links.new(v, s)
        elif isinstance(v, bpy.types.Node):
            self.t.links.new(v.outputs[0], s)
        else:
            s.default_value = v

    def attr(self, name, kind="GEOMETRY", out="Fac"):
        return self.node("ShaderNodeAttribute", {"attribute_name": name, "attribute_type": kind}).outputs[out]

    def math(self, op, a, b=0.0, c=0.0):
        return self.node("ShaderNodeMath", {"operation": op}, i0=a, i1=b, i2=c).outputs[0]

    def mix(self, f, a, b, mode="MIX"):
        n = self.node("ShaderNodeMix", {"data_type": "RGBA", "blend_type": mode, "clamp_factor": True})
        self.set(n, "i0", f)
        self.set(n, "i6", a)
        self.set(n, "i7", b)
        return n.outputs[2]

    def surface(self, s):
        self.t.links.new(s.outputs[0] if isinstance(s, bpy.types.Node) else s, self.out.inputs["Surface"])
        return self.m


C = lambda r, g, b: (r, g, b, 1.0)
WINTER = 0.0


def tree_material(name, leaf, tip, bark, bark2=None, gloss=0.35, through=0.32, marks=False):
    m = Mat(name)
    kind, shade, far, tint = m.attr("kind"), m.attr("shade"), m.attr("tip"), m.attr("tint", "INSTANCER", "Color")
    col = m.mix(m.math("POWER", far, 1.8), C(*leaf), C(*tip))
    col = m.mix(1.0, col, m.node("ShaderNodeCombineColor", i0=(v := m.math("MULTIPLY_ADD", shade, 1.1, 0.45)), i1=v, i2=v), "MULTIPLY")
    col = m.mix(1.0, col, tint, "MULTIPLY")
    if WINTER:
        up = m.node("ShaderNodeSeparateXYZ", i0=m.node("ShaderNodeNewGeometry").outputs["True Normal"]).outputs[2]
        cap = m.math(
            "MULTIPLY",
            m.node("ShaderNodeMapRange", i0=m.math("ABSOLUTE", up), i1=0.30, i2=0.75).outputs[0],
            m.node("ShaderNodeMapRange", i0=shade, i1=0.28, i2=0.52, i4=0.92 * WINTER).outputs[0],
        )
        col = m.mix(cap, col, C(0.80, 0.83, 0.87))
    g = m.node("ShaderNodeBsdfPrincipled", Base_Color=col, Roughness=0.48, **{"Specular_IOR_Level": gloss})
    lit = m.mix(1.0, col, C(1.5, 1.55, 0.75), "MULTIPLY")
    t = m.node("ShaderNodeBsdfTranslucent", Color=lit)
    l = m.node("ShaderNodeMixShader", i0=through, i1=g.outputs[0], i2=t.outputs[0])
    pos = m.node("ShaderNodeTexCoord").outputs["Object"]
    b = C(*bark)
    if bark2:
        z = m.node("ShaderNodeSeparateXYZ", i0=pos).outputs[2]
        b = m.mix(m.node("ShaderNodeMapRange", i0=z, i1=4.0, i2=9.0).outputs[0], b, C(*bark2))
    if marks:
        n = m.node("ShaderNodeTexNoise", Vector=m.node("ShaderNodeMapping", i0=pos, Scale=(3.0, 3.0, 16.0)), Scale=1.0, Detail=3.0)
        b = m.mix(m.node("ShaderNodeMapRange", i0=n.outputs[0], i1=0.56, i2=0.64).outputs[0], b, C(0.05, 0.045, 0.04))
    w = m.node("ShaderNodeBsdfPrincipled", Base_Color=b, Roughness=0.92, Specular_IOR_Level=0.15)
    return m.surface(m.node("ShaderNodeMixShader", i0=kind, i1=w.outputs[0], i2=l.outputs[0]))


def tree_materials():
    s = tree_material("spruce", (0.020, 0.041, 0.019), (0.048, 0.092, 0.030), (0.085, 0.066, 0.050))
    p = tree_material("pine", (0.034, 0.060, 0.031), (0.060, 0.096, 0.040), (0.075, 0.060, 0.050), (0.115, 0.078, 0.053))
    b = tree_material("birch", (0.052, 0.098, 0.027), (0.082, 0.150, 0.036), (0.40, 0.385, 0.35), through=0.42, marks=True)
    a = tree_material("alder", (0.032, 0.066, 0.021), (0.052, 0.104, 0.028), (0.16, 0.145, 0.125), through=0.38)
    d = tree_material("snag", (0.3, 0.28, 0.25), (0.3, 0.28, 0.25), (0.30, 0.285, 0.26))
    return {"spruce": s, "pine": p, "birch": b, "alder": a, "shrub": a, "snag": d}


def forest_kit(path=WORK / "trees.npz"):
    """All tree models in a collection of their own; returns it and the names in the order the scatterer counts them."""
    D, M = np.load(path), tree_materials()
    names = sorted({k[:-2] for k in D.files})
    c = bpy.data.collections.new("kit")
    for k in names:
        A = D[k + "_A"]
        o = mesh(
            k,
            D[k + "_V"],
            D[k + "_F"],
            {"kind": ("FACE", A[:, 0]), "shade": ("FACE", A[:, 1]), "tip": ("FACE", A[:, 2])},
            mat=M[k.rstrip("0123456789")],
            link=False,
        )
        c.objects.link(o)
    return c, names


def scatter(name, P, which, size, turn, tint, kit, lean=None):
    """A tree of the kit on every point."""
    n = len(P)
    m = bpy.data.meshes.new(name)
    m.vertices.add(n)
    m.vertices.foreach_set("co", np.asarray(P, "float32").ravel())
    x = m.attributes.new("which", "INT", "POINT")
    x.data.foreach_set("value", np.asarray(which, "int32"))
    x = m.attributes.new("size", "FLOAT", "POINT")
    x.data.foreach_set("value", np.asarray(size, "float32"))
    R = np.zeros((n, 3), "float32")
    R[:, 2] = turn
    if lean is not None:
        R[:, :2] = lean
    x = m.attributes.new("turn", "FLOAT_VECTOR", "POINT")
    x.data.foreach_set("vector", R.ravel())
    x = m.attributes.new("tint", "FLOAT_COLOR", "POINT")
    x.data.foreach_set("color", np.column_stack([tint, np.ones(n)]).astype("float32").ravel())
    o = bpy.data.objects.new(name, m)
    bpy.context.scene.collection.objects.link(o)
    g = bpy.data.node_groups.new("scatter", "GeometryNodeTree")
    g.interface.new_socket("Geometry", in_out="INPUT", socket_type="NodeSocketGeometry")
    g.interface.new_socket("Geometry", in_out="OUTPUT", socket_type="NodeSocketGeometry")
    N, L = g.nodes, g.links
    a, z = N.new("NodeGroupInput"), N.new("NodeGroupOutput")
    i, c, e = N.new("GeometryNodeInstanceOnPoints"), N.new("GeometryNodeCollectionInfo"), N.new("FunctionNodeEulerToRotation")
    c.inputs["Collection"].default_value = kit
    c.inputs["Separate Children"].default_value = True
    c.inputs["Reset Children"].default_value = True

    def named(k, t):
        q = N.new("GeometryNodeInputNamedAttribute")
        q.data_type = t
        q.inputs["Name"].default_value = k
        return next(s for s in q.outputs if s.enabled and s.name == "Attribute")

    L.new(a.outputs[0], i.inputs["Points"])
    L.new(c.outputs[0], i.inputs["Instance"])
    i.inputs["Pick Instance"].default_value = True
    L.new(named("which", "INT"), i.inputs["Instance Index"])
    L.new(named("turn", "FLOAT_VECTOR"), e.inputs[0])
    L.new(e.outputs[0], i.inputs["Rotation"])
    L.new(named("size", "FLOAT"), i.inputs["Scale"])
    L.new(i.outputs[0], z.inputs[0])
    o.modifiers.new("scatter", "NODES").node_group = g
    return o


def sun(az, el, strength=4.2, color=(1.0, 0.95, 0.88), size=0.53):
    """From `az` degrees clockwise from north, `el` degrees high."""
    l = bpy.data.lights.new("sun", "SUN")
    l.energy = strength
    l.color = color
    l.angle = math.radians(size)
    o = bpy.data.objects.new("sun", l)
    bpy.context.scene.collection.objects.link(o)
    o.rotation_euler = (math.radians(90 - el), 0, math.radians(180 - az))
    return o


def sky(az, el, strength=0.12, disc=False, picture=None):
    s = bpy.context.scene
    w = bpy.data.worlds.new("sky")
    s.world = w
    w.use_nodes = True
    t = w.node_tree
    b = t.nodes["Background"]
    if picture:
        e = t.nodes.new("ShaderNodeTexEnvironment")
        e.image = picture
        e.interpolation = "Cubic"
        t.links.new(e.outputs[0], b.inputs[0])
        b.inputs[1].default_value = strength
        return w
    k = t.nodes.new("ShaderNodeTexSky")
    k.sky_type = "MULTIPLE_SCATTERING"
    k.sun_disc = disc
    k.sun_elevation = math.radians(el)
    k.sun_rotation = math.radians(az)
    t.links.new(k.outputs[0], b.inputs[0])
    b.inputs[1].default_value = strength
    return w


def camera(eye, look, fov, shift=(0, 0)):
    """fov: horizontal, degrees; look: unit vector (x east, y north, z up)."""
    from mathutils import Vector

    c = bpy.data.cameras.new("cam")
    c.angle = math.radians(fov)
    c.clip_start, c.clip_end = 1, 60000
    c.shift_x, c.shift_y = shift
    o = bpy.data.objects.new("cam", c)
    bpy.context.scene.collection.objects.link(o)
    o.location = eye
    o.rotation_euler = Vector(look).to_track_quat("-Z", "Y").to_euler()
    bpy.context.scene.camera = o
    return o


def render(path, w, h, samples, passes=()):
    """Renders to an EXR file of 32 bits a channel and gives the picture back as an array."""
    s = bpy.context.scene
    s.render.resolution_x, s.render.resolution_y, s.render.resolution_percentage = w, h, 100
    s.cycles.samples = samples
    s.cycles.use_adaptive_sampling = samples > 20
    s.cycles.adaptive_threshold = 0.02
    s.cycles.adaptive_min_samples = 16
    s.render.image_settings.file_format = "OPEN_EXR"
    s.render.image_settings.color_depth = "32"
    s.render.image_settings.exr_codec = "ZIP"
    s.render.filepath = path
    t = time.time()
    bpy.ops.render.render(write_still=True)
    print(f"{os.path.basename(path)}: {w}x{h}, {samples} samples, {time.time() - t:.0f} s", flush=True)
    return load(path)


def load(path):
    i = bpy.data.images.load(path, check_existing=False)
    w, h = i.size
    a = np.empty(w * h * 4, "float32")
    i.pixels.foreach_get(a)
    bpy.data.images.remove(i)
    return a.reshape(h, w, 4)[::-1, :, :3]


def film(c, expose=1.0, sat=1.0):
    """AgX-like curve: rolls bright light off softly and keeps shadows open. In: linear light; out: 0 to 1 for the screen."""
    M = np.array([[0.842479, 0.0784336, 0.0792237], [0.0423303, 0.878468, 0.0791661], [0.0423756, 0.0784336, 0.879143]])
    I = np.linalg.inv(M)
    v = np.maximum(c * expose, 1e-10) @ M.T
    v = np.clip((np.log2(v) + 12.47393) / (4.026069 + 12.47393), 0, 1)
    x2 = v * v
    x4 = x2 * x2
    v = 15.5 * x4 * x2 - 40.14 * x4 * v + 31.96 * x4 - 6.868 * x2 * v + 0.4298 * x2 + 0.1191 * v - 0.00232
    l = v @ [0.2126, 0.7152, 0.0722]
    v = l[..., None] + (v - l[..., None]) * sat
    v = np.clip(v, 0, 1) ** 1.12
    return np.clip(v @ I.T, 0, 1)


def save(a, path, quality=92):
    from PIL import Image

    Image.fromarray((np.clip(a, 0, 1) * 255 + 0.5).astype("uint8")).save(path, quality=quality)
