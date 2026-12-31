"""Models and renders the 3D pictures of the interface into src/assets/3d/ (WebP with alpha).

    blender --background --factory-startup --python scripts/blender/render-assets.py -- [--scale 1] [--threads 8] [--save 1] [name ...]

`--save 1` also writes each scene to scripts/blender/scenes/<name>.blend (not in git), to look at it in Blender.
Names: infantry cavalry cannon dice campaign board victory defeat. Without a name all of them are rendered.
The pieces are neutral white plastic: the game multiplies them with a nation's colour.
`dice` is one sheet: a row per colour (attacker, defender), six faces and then eight tumbling frames.
"""
import math
import os
import random
import sys

import bpy
from mathutils import Euler, Vector

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
OUT = os.path.join(ROOT, 'src', 'assets', '3d')
SCENES = os.path.join(ROOT, 'scripts', 'blender', 'scenes')
ARGS = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []


def option(name, fallback):
    if name not in ARGS:
        return fallback
    i = ARGS.index(name)
    value = float(ARGS[i + 1])
    del ARGS[i:i + 2]
    return value


SCALE = option('--scale', 1.0)
THREADS = int(option('--threads', 8))
SAVE = option('--save', 0)


# --- building blocks ---------------------------------------------------------------------

def rgb(value):
    """An sRGB hex colour as linear RGBA."""
    parts = [int(value[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    return (*[c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4 for c in parts], 1)


def mat(color, rough=0.45, metal=0.0):
    name = f'{color}-{rough}-{metal}'
    m = bpy.data.materials.get(name)
    if m:
        return m
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    p = next(n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
    p.inputs['Base Color'].default_value = rgb(color)
    p.inputs['Roughness'].default_value = rough
    p.inputs['Metallic'].default_value = metal
    return m


def finish(o, material, bevel=0.0, smooth=False, parent=None):
    o.data.materials.clear()
    o.data.materials.append(material)
    if bevel:
        b = o.modifiers.new('bevel', 'BEVEL')
        b.width = bevel
        b.segments = 3
        b.limit_method = 'ANGLE'
    if smooth or bevel:
        for f in o.data.polygons:
            f.use_smooth = True
        o.modifiers.new('normals', 'WEIGHTED_NORMAL')
    if parent:
        o.parent = parent
    return o


def box(size, at, material, bevel=0.03, rot=(0, 0, 0), parent=None):
    bpy.ops.mesh.primitive_cube_add(size=1, location=at, rotation=rot)
    o = bpy.context.object
    o.scale = size
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    return finish(o, material, bevel, parent=parent)


def tube(r1, r2, h, at, material, bevel=0.02, rot=(0, 0, 0), sides=32, parent=None):
    bpy.ops.mesh.primitive_cone_add(vertices=sides, radius1=r1, radius2=r2, depth=h, location=at, rotation=rot)
    return finish(bpy.context.object, material, bevel, parent=parent)


def ball(size, at, material, rot=(0, 0, 0), parent=None):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=32, ring_count=20, location=at, rotation=rot)
    o = bpy.context.object
    o.scale = size
    return finish(o, material, smooth=True, parent=parent)


def rod(a, b, r, material, r2=None, parent=None):
    """A round bar from a to b."""
    a, b = Vector(a), Vector(b)
    d = b - a
    return tube(r, r if r2 is None else r2, d.length, (a + b) / 2, material, 0.01, d.to_track_quat('Z', 'Y').to_euler(), 20, parent)


def slab(points, z0, z1, material, bevel=0.04, parent=None):
    """A prism over a polygon given counter-clockwise."""
    n = len(points)
    verts = [(x, y, z0) for x, y in points] + [(x, y, z1) for x, y in points]
    faces = [tuple(range(n - 1, -1, -1)), tuple(range(n, 2 * n))] + [(i, (i + 1) % n, n + (i + 1) % n, n + i) for i in range(n)]
    mesh = bpy.data.meshes.new('slab')
    mesh.from_pydata(verts, [], faces)
    o = bpy.data.objects.new('slab', mesh)
    bpy.context.collection.objects.link(o)
    return finish(o, material, bevel, parent=parent)


def group(at=(0, 0, 0), yaw=0.0, scale=1.0):
    e = bpy.data.objects.new('group', None)
    bpy.context.collection.objects.link(e)
    e.location = at
    e.rotation_euler = (0, 0, math.radians(yaw))
    e.scale = (scale,) * 3
    return e


# --- scene -------------------------------------------------------------------------------

def reset(shadows=True, world=0.55):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    s = bpy.context.scene
    s.render.engine = 'CYCLES'
    s.cycles.device = 'CPU'
    s.cycles.samples = 96 if SCALE >= 1 else 24
    s.cycles.use_denoising = True
    s.render.threads_mode = 'FIXED'
    s.render.threads = THREADS
    s.render.film_transparent = True
    s.view_settings.view_transform = 'Standard'
    w = bpy.data.worlds.new('world')
    s.world = w
    w.use_nodes = True
    bg = next(n for n in w.node_tree.nodes if n.type == 'BACKGROUND')
    bg.inputs[0].default_value = (1, 0.97, 0.92, 1)
    bg.inputs[1].default_value = world
    for energy, rot, angle, color in ((3.0, (48, 8, 40), 6, (1, 0.95, 0.86)), (0.7, (60, 0, -120), 40, (0.75, 0.88, 1))):
        light = bpy.data.lights.new('sun', 'SUN')
        light.energy = energy
        light.angle = math.radians(angle)
        light.color = color
        light.use_shadow = shadows
        o = bpy.data.objects.new('sun', light)
        o.rotation_euler = [math.radians(a) for a in rot]
        s.collection.objects.link(o)


def shoot(name, size, target, width, pitch=55, yaw=0):
    """Renders with an orthographic camera `width` units wide that looks at `target`; pitch 0 = from above."""
    s = bpy.context.scene
    cam = bpy.data.cameras.new('cam')
    cam.type = 'ORTHO'
    cam.ortho_scale = width * max(1, size[1] / size[0])
    o = bpy.data.objects.new('cam', cam)
    s.collection.objects.link(o)
    o.rotation_euler = (math.radians(pitch), 0, math.radians(yaw))
    bpy.context.view_layer.update()
    o.location = Vector(target) + o.matrix_world.to_3x3() @ Vector((0, 0, 40))
    s.camera = o
    s.render.resolution_x, s.render.resolution_y = (round(v * SCALE) for v in size)
    s.render.resolution_percentage = 100
    s.render.image_settings.file_format = 'WEBP'
    s.render.image_settings.color_mode = 'RGBA'
    s.render.image_settings.quality = 88
    s.render.filepath = os.path.join(OUT, f'{name}.webp')
    if SAVE:
        os.makedirs(SCENES, exist_ok=True)
        bpy.ops.wm.save_as_mainfile(filepath=os.path.join(SCENES, f'{name}.blend'), compress=True, copy=True)
    bpy.ops.render.render(write_still=True)


# --- pieces ------------------------------------------------------------------------------

def base(m, parent, r=0.95):
    tube(r, r * 0.94, 0.2, (0, 0, 0.1), m, 0.05, sides=64, parent=parent)


def soldier(m, parent, at=(0, 0, 0.2), riding=False):
    x, y, z = at
    if not riding:
        for side in (-1, 1):
            tube(0.17, 0.15, 0.62, (x + side * 0.17, y, z + 0.33), m, parent=parent)
            box((0.26, 0.42, 0.14), (x + side * 0.17, y - 0.08, z + 0.07), m, 0.05, parent=parent)
        z += 0.6
    tube(0.36, 0.3, 0.75, (x, y, z + 0.36), m, 0.06, parent=parent)
    tube(0.4, 0.33, 0.2, (x, y, z + 0.06), m, 0.04, parent=parent)
    ball((0.2, 0.17, 0.12), (x - 0.34, y, z + 0.68), m, parent=parent)
    ball((0.2, 0.17, 0.12), (x + 0.34, y, z + 0.68), m, parent=parent)
    ball((0.23, 0.23, 0.25), (x, y, z + 0.95), m, parent=parent)
    # Shako: a tall hat with a peak and a plume.
    tube(0.25, 0.3, 0.42, (x, y, z + 1.27), m, 0.03, parent=parent)
    box((0.34, 0.2, 0.05), (x, y - 0.24, z + 1.09), m, 0.02, (0.25, 0, 0), parent)
    ball((0.09, 0.09, 0.2), (x, y - 0.2, z + 1.6), m, parent=parent)
    return z


def infantry(m, parent):
    base(m, parent)
    z = soldier(m, parent)
    # Left arm along the body, right arm holds the musket upright at the shoulder.
    rod((-0.4, 0, z + 0.64), (-0.46, -0.12, z + 0.12), 0.11, m, parent=parent)
    rod((0.4, 0, z + 0.64), (0.5, -0.3, z + 0.22), 0.11, m, parent=parent)
    box((0.13, 0.2, 0.62), (0.52, -0.36, z + 0.05), m, 0.03, (-0.08, 0, 0), parent)
    rod((0.52, -0.36, z + 0.2), (0.52, -0.26, z + 1.45), 0.075, m, parent=parent)
    rod((0.52, -0.26, z + 1.4), (0.52, -0.23, z + 1.8), 0.055, m, 0.012, parent=parent)


def cavalry(m, parent):
    base(m, parent, 1.12)
    # The horse looks along -x, so that the piece has a clear side view.
    ball((0.78, 0.34, 0.4), (0.05, 0, 1.15), m, parent=parent)
    ball((0.36, 0.33, 0.42), (-0.5, 0, 1.2), m, parent=parent)
    ball((0.38, 0.35, 0.42), (0.55, 0, 1.17), m, parent=parent)
    rod((-0.6, 0, 1.3), (-1.0, 0, 1.98), 0.27, m, 0.17, parent=parent)
    box((0.52, 0.24, 0.26), (-1.18, 0, 1.96), m, 0.08, (0, -0.5, 0), parent)
    for side in (-1, 1):
        rod((-0.98, side * 0.08, 2.08), (-0.94, side * 0.1, 2.28), 0.06, m, 0.01, parent=parent)
    box((0.12, 0.08, 0.72), (-0.72, 0, 1.78), m, 0.03, (0, -0.52, 0), parent)
    for x, dx in ((-0.55, -0.12), (0.62, 0.1)):
        for side in (-1, 1):
            knee = (x + dx, side * 0.2, 0.66)
            rod((x, side * 0.2, 1.05), knee, 0.13, m, 0.09, parent=parent)
            rod(knee, (x + dx * 0.4, side * 0.2, 0.18), 0.085, m, 0.1, parent=parent)
    rod((0.88, 0, 1.35), (1.16, 0, 0.72), 0.12, m, 0.05, parent=parent)
    z = soldier(m, parent, (0.08, 0, 1.45), riding=True)
    for side in (-1, 1):
        rod((0.05, side * 0.28, z + 0.05), (-0.12, side * 0.42, z - 0.55), 0.13, m, 0.1, parent=parent)
    rod((0.08, 0.36, z + 0.62), (-0.35, 0.3, z + 0.3), 0.1, m, parent=parent)
    # The sabre, raised to charge.
    rod((0.05, -0.36, z + 0.62), (-0.34, -0.42, z + 0.95), 0.1, m, parent=parent)
    rod((-0.34, -0.42, z + 0.95), (-1.02, -0.42, z + 1.68), 0.05, m, 0.015, parent=parent)


def wheel(m, parent, at, r=0.62):
    x, y, z = at
    bpy.ops.mesh.primitive_torus_add(major_radius=r, minor_radius=0.075, major_segments=48, minor_segments=12, location=at, rotation=(math.pi / 2, 0, 0))
    finish(bpy.context.object, m, smooth=True, parent=parent)
    tube(0.13, 0.13, 0.2, at, m, 0.03, (math.pi / 2, 0, 0), parent=parent)
    for k in range(4):
        a = k * math.pi / 4
        d = Vector((math.cos(a), 0, math.sin(a))) * r
        rod(Vector(at) - d, Vector(at) + d, 0.04, m, parent=parent)


def cannon(m, parent):
    base(m, parent, 1.12)
    for side in (-1, 1):
        wheel(m, parent, (-0.1, side * 0.5, 0.86))
    rod((-0.1, -0.5, 0.86), (-0.1, 0.5, 0.86), 0.07, m, parent=parent)
    # The trail rests on the ground behind the wheels.
    box((1.5, 0.3, 0.17), (0.52, 0, 0.62), m, 0.05, (0, 0.33, 0), parent)
    # The barrel points up and to the left.
    a, b = Vector((0.55, 0, 0.92)), Vector((-1.15, 0, 1.5))
    rod(a, b, 0.26, m, 0.18, parent)
    d = (b - a).normalized()
    for t, r in ((0.05, 0.29), (0.75, 0.25), (1.72, 0.23)):
        rod(a + d * t, a + d * (t + 0.09), r, m, parent=parent)
    ball((0.12, 0.12, 0.12), a - d * 0.1, m, parent=parent)
    for x, y in ((0.55, -0.62), (0.8, -0.5), (0.68, -0.56)):
        ball((0.14, 0.14, 0.14), (x, y, 0.33 if x != 0.68 else 0.56), m, parent=parent)


PIECES = {'infantry': (infantry, (0, 0, 1.17), 3.0), 'cavalry': (cavalry, (0.02, 0, 1.45), 3.6), 'cannon': (cannon, (-0.03, 0, 0.78), 2.75)}


def piece(name):
    reset(world=0.42)
    build, target, width = PIECES[name]
    build(mat('#eceae6', 0.38), group(yaw=-24))
    shoot(name, (192, 192), target, width, 66)


# --- dice --------------------------------------------------------------------------------

PIPS = {1: [(0, 0)], 2: [(-1, -1), (1, 1)], 3: [(-1, -1), (0, 0), (1, 1)], 4: [(-1, -1), (1, 1), (-1, 1), (1, -1)], 5: [(-1, -1), (1, 1), (-1, 1), (1, -1), (0, 0)],
        6: [(-1, -1), (-1, 0), (-1, 1), (1, -1), (1, 0), (1, 1)]}
#: The rotation that turns a die's face up. Opposite faces add up to seven.
UP = {1: (0, 0, 0), 2: (90, 0, 0), 3: (0, -90, 0), 4: (0, 90, 0), 5: (-90, 0, 0), 6: (180, 0, 0)}


def die(body, pip, parent):
    box((1, 1, 1), (0, 0, 0), body, 0.14, parent=parent)
    for n, up in UP.items():
        turn = Euler([math.radians(a) for a in up]).to_matrix().inverted()
        for x, y in PIPS[n]:
            at = turn @ Vector((x * 0.26, y * 0.26, 0.5))
            o = ball((0.105, 0.105, 0.03), at, pip, parent=parent)
            o.rotation_euler = turn.to_euler()


def dice():
    reset(shadows=False, world=0.75)
    pitch = 32
    cam = Euler((math.radians(pitch), 0, 0)).to_matrix()
    rng = random.Random(4)
    for row, (body, pip) in enumerate(((mat('#c8402a', 0.3), mat('#fff3dc', 0.5)), (mat('#f3e8cf', 0.35), mat('#2a1a0f', 0.5)))):
        for col in range(14):
            g = group(cam @ Vector(((col - 6.5) * 1.9, (0.5 - row) * 1.9, 0)))
            die(body, pip, g)
            if col < 6:
                turn = Euler((0, 0, math.radians(rng.uniform(-16, 16)))).to_matrix() @ Euler([math.radians(a) for a in UP[col + 1]]).to_matrix()
                g.rotation_euler = turn.to_euler()
            else:
                g.rotation_euler = [rng.uniform(0, math.tau) for _ in range(3)]
    shoot('dice', (14 * 112, 2 * 112), (0, 0, 0), 14 * 1.9, pitch)


# --- dioramas ----------------------------------------------------------------------------

def clip(poly, a, b, c):
    """The part of a polygon where a*x + b*y <= c."""
    out = []
    for i, p in enumerate(poly):
        q = poly[(i + 1) % len(poly)]
        dp, dq = a * p[0] + b * p[1] - c, a * q[0] + b * q[1] - c
        if dp <= 0:
            out.append(p)
        if (dp < 0 < dq) or (dq < 0 < dp):
            t = dp / (dp - dq)
            out.append((p[0] + t * (q[0] - p[0]), p[1] + t * (q[1] - p[1])))
    return out


def cells(outline, seeds, gap):
    """Voronoi cells of the seeds inside a convex outline, each shrunk by half the gap."""
    result = []
    for i, (x, y) in enumerate(seeds):
        poly = outline
        for j, (u, v) in enumerate(seeds):
            if i == j:
                continue
            a, b = u - x, v - y
            n = math.hypot(a, b)
            poly = clip(poly, a / n, b / n, (a * (u + x) + b * (v + y)) / 2 / n - gap / 2)
        result.append(poly)
    return result


def flag(parent, at, color, h=1.3):
    x, y, z = at
    rod((x, y, z), (x, y, z + h), 0.035, mat('#efe7d2'), parent=parent)
    box((0.62, 0.04, 0.38), (x + 0.33, y, z + h - 0.22), mat(color, 0.6), 0.015, parent=parent)


def tank(parent, at, yaw, color):
    g = group(at, yaw)
    g.parent = parent
    body, dark = mat(color, 0.5), mat('#26363a', 0.7)
    for side in (-1, 1):
        box((1.35, 0.28, 0.36), (0, side * 0.42, 0.2), dark, 0.13, parent=g)
        for k in range(4):
            tube(0.11, 0.11, 0.3, (-0.42 + k * 0.28, side * 0.43, 0.17), mat('#50666a', 0.6), 0.02, (math.pi / 2, 0, 0), parent=g)
    box((1.25, 0.72, 0.28), (0, 0, 0.42), body, 0.07, parent=g)
    tube(0.36, 0.28, 0.27, (0.08, 0, 0.68), body, 0.06, parent=g)
    rod((-0.15, 0, 0.7), (-1.15, 0, 0.8), 0.065, body, parent=g)
    tube(0.13, 0.12, 0.08, (0.18, 0.05, 0.85), dark, 0.02, parent=g)


def tower(parent, x, y, w, h, color):
    m, window = mat(color, 0.6), mat('#ffd98a', 0.4)
    box((w, w, h), (x, y, h / 2 + 0.3), m, 0.035, parent=parent)
    for k in range(int(h / 0.26) - 1):
        for dx in (-0.22, 0.22):
            box((w * 0.2, 0.02, 0.1), (x + dx * w, y - w / 2 - 0.005, 0.55 + k * 0.26), window, 0, parent=parent)
            box((0.02, w * 0.2, 0.1), (x - w / 2 - 0.005, y + dx * w, 0.55 + k * 0.26), window, 0, parent=parent)


def pine(parent, x, y, s=1.0):
    tube(0.05 * s, 0.05 * s, 0.2, (x, y, 0.38), mat('#6d4c33'), 0, parent=parent)
    for k, r in enumerate((0.26, 0.2, 0.13)):
        tube(r * s, 0.01, 0.32 * s, (x, y, 0.3 + (0.3 + k * 0.17) * s), mat('#5f7f54', 0.8), 0, sides=9, parent=parent)


def campaign():
    """The main game: a piece of the staff map with a front, a city that defends itself and tanks that attack."""
    reset()
    g = group(yaw=38)
    r = 2.9
    square = [(-r, -r), (r, -r), (r, r), (-r, r)]
    slab(square, -0.42, 0, mat('#34626e', 0.35), 0.12, g)
    wave = lambda t: 0.35 * math.sin(t * 1.7) + 0.16 * math.sin(t * 3.9 + 1)
    front = [(wave(t), t) for t in [(-2.55 + 5.1 * k / 40) for k in range(41)]]
    west = [(-2.5, 2.2), (-2.65, 1.1), (-2.3, 0.2), (-2.62, -0.9), (-2.35, -2.35), (-1.2, -2.6)]
    east = [(1.3, -2.5), (2.45, -2.62), (2.62, -1.3), (2.28, -0.3), (2.6, 1.0), (2.3, 2.5), (1.2, 2.62)]
    slab(west + [(x - 0.05, y) for x, y in front], 0, 0.3, mat('#8fc7e8', 0.7), 0.05, g)
    slab([(x + 0.05, y) for x, y in reversed(front)] + east, 0, 0.3, mat('#e4572e', 0.7), 0.05, g)
    # The front itself, with teeth that point at the enemy, as under the game's name.
    for a, b in zip(front, front[1:]):
        rod((*a, 0.34), (*b, 0.34), 0.06, mat('#fff0c8', 0.4), parent=g)
    for k in range(2, 39, 4):
        (x, y), (u, v) = front[k], front[k + 1]
        n = Vector((-(v - y), u - x)).normalized()
        slab([(u, v), ((x + u) / 2 + n.x * 0.24, (y + v) / 2 + n.y * 0.24), (x, y)], 0.3, 0.4, mat('#fff0c8', 0.4), 0.01, g)
    for x, y, w, h in ((-1.75, 1.35, 0.55, 1.75), (-1.15, 1.75, 0.5, 1.15), (-1.95, 0.6, 0.5, 1.05), (-1.25, 0.95, 0.46, 0.8), (-2.05, 1.95, 0.42, 0.75)):
        tower(g, x, y, w, h, '#efe7d2')
    flag(g, (-1.75, 1.35, 2.05), '#8fc7e8', 0.95)
    # A bunker right behind the front.
    tube(0.52, 0.42, 0.38, (-1.0, -0.75, 0.48), mat('#a9b2ab', 0.8), 0.06, sides=8, parent=g)
    box((0.5, 0.12, 0.1), (-0.78, -0.75, 0.52), mat('#1b2a2c'), 0.01, (0, 0, math.pi / 2), g)
    for x, y, s in ((-2.0, -1.3, 1.1), (-1.6, -1.9, 0.95), (-2.15, -1.95, 1.2), (1.7, 1.95, 1.1), (2.1, 1.5, 0.95), (1.25, 2.2, 0.9)):
        pine(g, x, y, s)
    tank(g, (1.2, -0.45, 0.3), 4, '#b93f1d')
    tank(g, (1.65, -1.95, 0.3), -10, '#b93f1d')
    tank(g, (1.7, 1.0, 0.3), 12, '#b93f1d')
    flag(g, (2.25, -0.75, 0.3), '#e4572e', 1.5)
    shoot('campaign', (600, 440), (0, 0, 0.5), 8.35, 58)


REGIONS = ('#d9a24b', '#8fa668', '#c9785a', '#7f9fb0', '#b58aa5')


def board():
    """The province game: a wooden board with coloured provinces, pieces in three colours and two dice."""
    reset()
    g = group(yaw=38)
    r = 3.0
    square = lambda s: [(-s, -s), (s, -s), (s, s), (-s, s)]
    slab(square(r), -0.5, -0.05, mat('#6b4226', 0.5), 0.12, g)
    for side in range(4):
        a = side * math.pi / 2
        corners = [(r - 0.02, -r + 0.02), (r - 0.02, r - 0.02), (r - 0.28, r - 0.28), (r - 0.28, -r + 0.28)]
        slab([(x * math.cos(a) - y * math.sin(a), x * math.sin(a) + y * math.cos(a)) for x, y in corners], -0.1, 0.16, mat('#8a5a34', 0.45), 0.04, g)
    slab(square(r - 0.25), -0.05, 0.02, mat('#d8c79e', 0.8), 0, g)
    # A rounded square with an uneven coast.
    corner = lambda v: math.copysign(abs(v) ** 0.62, v)
    outline = [((2.42 + 0.09 * math.sin(5 * t)) * corner(math.cos(t)), (2.42 + 0.09 * math.sin(4 * t + 1)) * corner(math.sin(t))) for t in [k * math.tau / 44 for k in range(44)]]
    seeds = [(-1.7, 1.6), (-0.2, 1.75), (1.5, 1.6), (-1.9, 0.1), (-0.6, 0.45), (0.75, 0.5), (1.95, 0.1), (-1.6, -1.5), (0.0, -0.8), (1.5, -1.2), (0.1, -2.0)]
    region = (0, 0, 1, 3, 0, 1, 1, 3, 4, 2, 4)
    for poly, k in zip(cells(outline, seeds, 0.09), region):
        slab(poly, 0.0, 0.2, mat(REGIONS[k], 0.75), 0.035, g)
    red, blue, yellow = (mat(c, 0.32) for c in ('#c8301f', '#2f6fc4', '#e0a51d'))
    # Pieces are turned back so that they face the camera.
    for build, m, x, y, s in ((cavalry, red, 0.15, -0.75, 0.62), (infantry, red, 1.45, -1.0, 0.56), (cannon, blue, -0.55, 0.55, 0.56), (infantry, blue, -1.55, 1.4, 0.56), (infantry, blue, -1.85, 0.05, 0.56),
                              (cannon, yellow, 1.25, 1.45, 0.52), (infantry, yellow, 1.9, 0.2, 0.52)):
        p = group((x, y, 0.2), -62, s)
        p.parent = g
        build(m, p)
    for (x, y), n, yaw, body, pip in (((-1.35, -1.35), 6, 20, '#c8402a', '#fff3dc'), ((-0.55, -2.1), 4, -12, '#f3e8cf', '#2a1a0f')):
        d = group((x, y, 0.2 + 0.36), 0, 0.72)
        d.parent = g
        die(mat(body, 0.3), mat(pip, 0.5), d)
        d.rotation_euler = (Euler((0, 0, math.radians(yaw))).to_matrix() @ Euler([math.radians(a) for a in UP[n]]).to_matrix()).to_euler()
    shoot('board', (600, 440), (0, 0, 0.3), 8.7, 58)


# --- the end of a game -------------------------------------------------------------------

GOLD = ('#f2b632', 0.22, 0.85)


def lathe(profile, material, parent=None, sides=96):
    """A body of revolution around z from (radius, height) points."""
    verts = [(r * math.cos(k * math.tau / sides), r * math.sin(k * math.tau / sides), z) for r, z in profile for k in range(sides)]
    faces = [(i * sides + k, i * sides + (k + 1) % sides, (i + 1) * sides + (k + 1) % sides, (i + 1) * sides + k) for i in range(len(profile) - 1) for k in range(sides)]
    mesh = bpy.data.meshes.new('lathe')
    mesh.from_pydata(verts, [], faces)
    o = bpy.data.objects.new('lathe', mesh)
    bpy.context.collection.objects.link(o)
    return finish(o, material, smooth=True, parent=parent)


def star(at, r, depth, material, parent, rot=(math.pi / 2, 0, 0)):
    points = [((r if k % 2 == 0 else r * 0.42) * math.sin(k * math.pi / 5), (r if k % 2 == 0 else r * 0.42) * math.cos(k * math.pi / 5)) for k in range(10)]
    o = slab(points[::-1], -depth / 2, depth / 2, material, 0.03, parent)
    o.location, o.rotation_euler = at, rot
    return o


def leaf(at, out, up, size, material, parent):
    """A laurel leaf that points along `up` and faces along `out`."""
    out, up = Vector(out).normalized(), Vector(up).normalized()
    side = up.cross(out)
    o = ball((size * 0.24, size * 0.06, size * 0.5), at, material, parent=parent)
    m = o.rotation_euler.to_matrix()
    m.col[0], m.col[1], m.col[2] = side, -out, up
    o.rotation_euler = m.to_euler()


def victory():
    """A golden cup in a laurel wreath on a marble plinth."""
    reset(world=0.7)
    g = group()
    gold, dark = mat(*GOLD), mat('#1f3a3d', 0.25)
    # Plinth.
    slab([(1.35 * math.cos(math.pi / 8 + k * math.pi / 4), 1.35 * math.sin(math.pi / 8 + k * math.pi / 4)) for k in range(8)], 0, 0.3, dark, 0.06, g)
    slab([(1.08 * math.cos(math.pi / 8 + k * math.pi / 4), 1.08 * math.sin(math.pi / 8 + k * math.pi / 4)) for k in range(8)], 0.3, 0.78, dark, 0.05, g)
    tube(0.88, 0.8, 0.1, (0, 0, 0.83), gold, 0.03, sides=96, parent=g)
    star((0, -1.02, 0.54), 0.19, 0.08, gold, g)
    # Cup: foot, stem with a knob, bowl with a lip and an inside.
    lathe([(0.0, 0.88), (0.62, 0.88), (0.6, 0.96), (0.34, 1.06), (0.16, 1.22), (0.13, 1.42), (0.25, 1.5), (0.27, 1.58), (0.17, 1.68), (0.22, 1.76), (0.56, 1.92), (0.8, 2.22), (0.9, 2.6), (0.93, 3.02),
           (1.02, 3.08), (1.02, 3.14), (0.92, 3.14), (0.86, 3.0), (0.8, 2.6), (0.6, 2.2), (0.0, 2.02)], gold, g)
    for z in (2.32, 2.4):
        bpy.ops.mesh.primitive_torus_add(major_radius=0.845 + (z - 2.32) * 0.25, minor_radius=0.022, major_segments=96, minor_segments=10, location=(0, 0, z))
        finish(bpy.context.object, gold, smooth=True, parent=g)
    for side in (-1, 1):
        bow = [(side * (0.88 - 0.3 * t + 0.66 * math.sin(t * math.pi) ** 0.8), 0, 2.88 - 0.78 * t - 0.12 * math.sin(t * math.pi)) for t in [k / 20 for k in range(21)]]
        for a, b in zip(bow, bow[1:]):
            rod(a, b, 0.075, gold, parent=g)
            ball((0.075, 0.075, 0.075), b, gold, parent=g)
    star((0, -0.93, 2.72), 0.3, 0.1, mat('#fff3d0', 0.3, 0.2), g, (math.pi / 2 + 0.12, 0, 0))
    # Laurel: two branches that rise behind the cup.
    green, berry = mat('#6f9a4e', 0.55), mat('#d8452c', 0.35)
    for side in (-1, 1):
        arc = lambda t: Vector((side * 1.86 * math.sin(0.16 + 2.35 * t), 0.35, 2.0 - 1.72 * math.cos(0.16 + 2.35 * t)))
        path = [arc(k / 26) for k in range(27)]
        for a, b in zip(path, path[1:]):
            rod(a, b, 0.032, mat('#58713c', 0.7), parent=g)
        for k in range(1, 26):
            at, d = path[k], (path[k + 1] - path[k - 1]).normalized()
            n = Vector((d.z, 0, -d.x))
            size = 0.62 * (1 - 0.35 * k / 26)
            for flip in (-1, 1):
                way = (d + n * flip * 0.75).normalized()
                leaf(at + way * size * 0.42 + Vector((0, -0.05 * flip, 0)), (0.12 * flip, -1, 0.15), way, size, green, g)
            if k % 5 == 3:
                ball((0.07, 0.07, 0.07), at + Vector((0, -0.12, 0)), berry, parent=g)
    shoot('victory', (520, 520), (0, 0, 1.92), 4.5, 80)


def defeat():
    """A crown fallen into the ash beside a torn standard."""
    reset(world=0.5)
    g = group(yaw=14)
    ash, stone = mat('#45525a', 0.95), mat('#7d878b', 0.9)
    rng = random.Random(7)
    ball((2.15, 1.7, 0.42), (0, 0, 0), ash, parent=g)
    for _ in range(26):
        a, r = rng.uniform(0, math.tau), rng.uniform(0.5, 1.9)
        s = rng.uniform(0.07, 0.2)
        box((s * 1.5, s, s), (r * math.cos(a), 0.78 * r * math.sin(a), 0.36 - 0.075 * r * r), stone, 0.02, [rng.uniform(0, 3) for _ in range(3)], g)
    # The standard leans, its cloth in rags.
    pole = (Vector((0.75, 0.25, 0.2)), Vector((1.35, 0.35, 3.3)))
    rod(*pole, 0.05, mat('#6b4a30', 0.7), parent=g)
    ball((0.11, 0.11, 0.11), pole[1], mat('#8d7a4a', 0.4, 0.7), parent=g)
    # One waving sheet; its free edge is torn into tongues of different length.
    d = (pole[1] - pole[0]).normalized()
    nx, ny = 60, 40
    reach = [0.95 + 0.55 * abs(math.sin(v * 0.42 + 0.6)) + 0.42 * abs(math.sin(v * 1.13)) for v in range(ny + 1)]
    verts, faces = [], []
    for v in range(ny + 1):
        top = pole[1] - d * (0.14 + 1.45 * v / ny)
        for u in range(nx + 1):
            x = reach[v] * u / nx
            verts.append(top + Vector((-x, 0.17 * math.sin(x * 4.2 + v * 0.03) * min(1, x * 2), -0.2 * x * x - 0.04 * x)))
    hole = lambda u, v: (u - 30) ** 2 / 30 + (v - 24) ** 2 / 12 < 1 or (u - 44) ** 2 / 14 + (v - 10) ** 2 / 9 < 1
    for v in range(ny):
        for u in range(nx):
            if not hole(u, v):
                k = v * (nx + 1) + u
                faces.append((k, k + 1, k + nx + 2, k + nx + 1))
    mesh = bpy.data.meshes.new('cloth')
    mesh.from_pydata(verts, [], faces)
    o = bpy.data.objects.new('cloth', mesh)
    bpy.context.collection.objects.link(o)
    finish(o, mat('#9c3b2a', 0.85), smooth=True, parent=g)
    o.modifiers.new('thick', 'SOLIDIFY').thickness = 0.025
    # The crown has rolled on its side: its open top looks at the camera at an angle.
    c = group((-0.72, -0.78, 0.86), 0, 1.12)
    c.parent = g
    c.rotation_euler = (math.radians(28), math.radians(-34), 0)
    gold = mat('#d9a233', 0.28, 0.8)
    sides, high = 96, []
    for k in range(sides):
        t = (k * 8 / sides) % 1
        high.append(0.36 + 0.42 * (1 - abs(2 * t - 1)) ** 1.5)
    ring = lambda r0, lean, z: [((r0 + lean * z(k)) * math.cos(k * math.tau / sides), (r0 + lean * z(k)) * math.sin(k * math.tau / sides), z(k)) for k in range(sides)]
    low, top = ring(0.62, 0.14, lambda k: -0.3), ring(0.62, 0.14, lambda k: high[k] - 0.3)
    mesh = bpy.data.meshes.new('crown')
    mesh.from_pydata(low + top, [], [(k, (k + 1) % sides, sides + (k + 1) % sides, sides + k) for k in range(sides)])
    o = bpy.data.objects.new('crown', mesh)
    bpy.context.collection.objects.link(o)
    finish(o, gold, smooth=True, parent=c)
    o.modifiers.new('thick', 'SOLIDIFY').thickness = 0.07
    for z in (-0.28, -0.04):
        bpy.ops.mesh.primitive_torus_add(major_radius=0.62 + 0.14 * z, minor_radius=0.045, major_segments=96, minor_segments=10, location=(0, 0, z))
        finish(bpy.context.object, gold, smooth=True, parent=c)
    for k in range(8):
        a = (k + 0.5) * math.tau / 8
        ball((0.075, 0.075, 0.075), (0.69 * math.cos(a), 0.69 * math.sin(a), 0.52), gold, parent=c)
        ball((0.07, 0.07, 0.07), (0.63 * math.cos(a), 0.63 * math.sin(a), -0.16), mat('#c22a20' if k % 2 else '#2f6fc4', 0.15), parent=c)
    shoot('defeat', (520, 520), (0.05, 0, 1.45), 4.3, 74)


JOBS = {**{name: (lambda name=name: piece(name)) for name in PIECES}, 'dice': dice, 'campaign': campaign, 'board': board, 'victory': victory, 'defeat': defeat}
os.makedirs(OUT, exist_ok=True)
for job in ARGS or JOBS:
    JOBS[job]()
    print(f'rendered {job}: {os.path.getsize(os.path.join(OUT, job + ".webp"))} bytes')
