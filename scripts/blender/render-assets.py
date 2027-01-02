"""Models and renders the 3D pictures of the interface into src/assets/3d/ (WebP with alpha).

    blender --background --factory-startup --python scripts/blender/render-assets.py -- [--scale 1] [--threads 8] [--save 1] [name ...]

`--save 1` also writes each scene to scripts/blender/scenes/<name>.blend (not in git), to look at it in Blender.
Names: infantry cavalry cannon dice campaign title gold chest board victory defeat, and avatar-<id> for the profile pictures of the shop
(src/assets/avatars/, square with a coloured ground). Without a name all of them are rendered.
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
AVATAR_OUT = os.path.join(ROOT, 'src', 'assets', 'avatars')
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


def shoot(name, size, target, width, pitch=55, yaw=0, ground=None):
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
    if ground:
        # A flat sheet far behind the model that only the camera sees. No pattern on it: the picture is cropped to a circle.
        bpy.ops.mesh.primitive_circle_add(vertices=4, radius=width * 2, fill_type='NGON', location=(0, 0, -70))
        sheet = bpy.context.object
        sheet.parent = o
        sheet.visible_diffuse = sheet.visible_glossy = sheet.visible_shadow = False
        glow = mat(ground, 1.0, 0.001)
        p = next(n for n in glow.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
        p.inputs['Base Color'].default_value = (0, 0, 0, 1)
        p.inputs['Specular IOR Level'].default_value = 0
        p.inputs['Emission Color'].default_value = rgb(ground)
        p.inputs['Emission Strength'].default_value = 1
        sheet.data.materials.append(glow)
    s.render.resolution_x, s.render.resolution_y = (round(v * SCALE) for v in size)
    s.render.resolution_percentage = 100
    s.render.image_settings.file_format = 'WEBP'
    s.render.image_settings.color_mode = 'RGB' if ground else 'RGBA'
    s.render.image_settings.quality = 88
    s.render.filepath = os.path.join(AVATAR_OUT if ground else OUT, f'{name}.webp')
    if SAVE:
        os.makedirs(SCENES, exist_ok=True)
        bpy.ops.wm.save_as_mainfile(filepath=os.path.join(SCENES, f'{name}.blend'), compress=True, copy=True)
    bpy.ops.render.render(write_still=True)
    print(f'rendered {name}: {os.path.getsize(s.render.filepath)} bytes')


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


def tank(parent, at, yaw, color, scale=1.0):
    g = group(at, yaw, scale)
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


def peak(parent, x, y, r, h):
    tube(r, 0.02, h, (x, y, 0.3 + h / 2), mat('#8a9a98', 0.85), 0, sides=7, parent=parent)
    tube(r * 0.44, 0.02, h * 0.4, (x, y, 0.3 + h * 0.815), mat('#f4f1e6', 0.7), 0, sides=7, parent=parent)


def plane(parent, at, yaw, color):
    g = group(at, yaw)
    g.parent = parent
    body = mat(color, 0.45)
    rod((-0.62, 0, 0), (0.55, 0, 0.03), 0.1, body, 0.05, g)
    ball((0.16, 0.085, 0.09), (-0.18, 0, 0.09), mat('#26363a', 0.3), parent=g)
    slab([(-0.3, -0.95), (-0.08, -0.95), (0.06, 0), (-0.08, 0.95), (-0.3, 0.95), (-0.42, 0)], -0.02, 0.03, body, 0.01, g)
    slab([(0.38, -0.32), (0.52, -0.32), (0.58, 0), (0.52, 0.32), (0.38, 0.32), (0.34, 0)], 0.0, 0.04, body, 0.01, g)
    box((0.2, 0.03, 0.26), (0.48, 0, 0.14), body, 0.01, (0, 0.3, 0), g)


def title():
    """The strip under the game's name: two empires on one map, the front between them, the sea on both sides."""
    reset()
    g = group(yaw=-4)
    corner = lambda x, y, a0: [(x + 1.1 * math.cos(math.radians(a0 + 15 * k)), y + 1.1 * math.sin(math.radians(a0 + 15 * k))) for k in range(7)]
    slab(corner(5.2, 0.7, 0) + corner(-5.2, 0.7, 90) + corner(-5.2, -0.7, 180) + corner(5.2, -0.7, 270), -0.34, 0, mat('#34626e', 0.35), 0.14, g)
    front = [(0.55 + 0.34 * math.sin(t * 2.1) + 0.14 * math.sin(t * 5.3 + 1), t) for t in [(-1.6 + 3.2 * k / 32) for k in range(33)]]
    west = [(0.2, 1.62), (-1.4, 1.5), (-2.5, 1.63), (-3.9, 1.45), (-4.5, 0.95), (-4.2, 0.2), (-4.65, -0.5), (-4.1, -1.25), (-2.8, -1.45), (-1.5, -1.6)]
    east = [(1.9, -1.5), (3.1, -1.62), (4.2, -1.3), (4.75, -0.45), (4.4, 0.35), (4.7, 1.05), (3.7, 1.55), (2.2, 1.45)]
    slab([p for p in west] + [(x - 0.01, y) for x, y in front], 0, 0.3, mat('#8fc7e8', 0.7), 0.04, g)
    slab([(x + 0.01, y) for x, y in reversed(front)] + east, 0, 0.3, mat('#e4572e', 0.7), 0.04, g)
    for a, b in zip(front, front[1:]):
        rod((*a, 0.34), (*b, 0.34), 0.05, mat('#fff0c8', 0.4), parent=g)
    for x, y, w, h in ((-2.9, 0.75, 0.46, 1.5), (-2.4, 1.05, 0.42, 1.05), (-3.35, 1.0, 0.4, 0.95), (-2.5, 0.35, 0.42, 0.7), (-3.3, 0.35, 0.38, 0.6)):
        tower(g, x, y, w, h, '#efe7d2')
    flag(g, (-2.9, 0.75, 1.8), '#8fc7e8', 0.7)
    for x, y, r, h in ((-0.95, 1.1, 0.5, 1.15), (-0.35, 1.25, 0.4, 0.85), (-1.5, 1.25, 0.36, 0.7)):
        peak(g, x, y, r, h)
    tube(0.42, 0.34, 0.34, (-0.55, -0.5, 0.46), mat('#a9b2ab', 0.8), 0.05, sides=8, parent=g)
    box((0.1, 0.42, 0.09), (-0.2, -0.5, 0.5), mat('#1b2a2c'), 0.01, parent=g)
    for x, y, k in ((-1.5, -0.9, 0.95), (-1.85, -0.6, 1.1), (-2.2, -1.0, 0.9), (-3.5, -0.75, 1.0), (-3.85, -0.35, 0.8), (2.6, 1.0, 0.95), (2.95, 1.15, 1.1), (4.1, 0.75, 0.9)):
        pine(g, x, y, k)
    for x, y, yaw in ((1.75, -1.0, -6), (1.5, 0.2, 5), (2.75, -0.45, 2)):
        tank(g, (x, y, 0.3), yaw, '#b93f1d', 0.8)
    # A factory of the east.
    box((0.95, 0.6, 0.42), (3.75, 0.15, 0.5), mat('#efe7d2', 0.6), 0.03, parent=g)
    for k in range(3):
        slab([(3.28 + k * 0.32, -0.15), (3.6 + k * 0.32, -0.15), (3.6 + k * 0.32, 0.45), (3.28 + k * 0.32, 0.45)], 0.7, 0.8, mat('#7d3a24', 0.6), 0.02, g)
    for x in (3.5, 3.95):
        tube(0.1, 0.08, 1.0, (x, 0.42, 1.0), mat('#b98a6a', 0.7), 0.01, parent=g)
    flag(g, (3.35, 0.42, 0.7), '#e4572e', 1.35)
    plane(g, (0.95, 0.5, 1.75), 8, '#8fc7e8')
    boat = group((-5.45, -0.55, 0.02), -8, 0.42)
    boat.parent = g
    hull(boat)
    other = group((5.5, -0.35, 0.02), 176, 0.36)
    other.parent = g
    hull(other)
    shoot('title', (1200, 300), (0, 0, 0.6), 13.1, 62)


def ingot(parent, at, yaw=0.0):
    """A gold bar: narrower at the top, with a raised star."""
    g = group(at, yaw)
    g.parent = parent
    gold = mat('#f0b429', 0.3, 0.85)
    (a, b), (c, d), h = (0.95, 0.42), (0.8, 0.27), 0.42
    verts = [(-a, -b, 0), (a, -b, 0), (a, b, 0), (-a, b, 0), (-c, -d, h), (c, -d, h), (c, d, h), (-c, d, h)]
    mesh = bpy.data.meshes.new('ingot')
    mesh.from_pydata(verts, [], [(3, 2, 1, 0), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)])
    o = bpy.data.objects.new('ingot', mesh)
    bpy.context.collection.objects.link(o)
    finish(o, gold, 0.045, parent=g)
    box((1.0, 0.28, 0.03), (0, 0, h), mat('#d99a1c', 0.35, 0.85), 0.012, parent=g)


def gold():
    """The currency of the shop: a stack of gold bars."""
    reset(world=0.9)
    g = group(yaw=28)
    for y in (-0.92, 0, 0.92):
        ingot(g, (0, y, 0))
    for y in (-0.46, 0.46):
        ingot(g, (0.05, y, 0.43))
    ingot(g, (-0.05, 0.02, 0.86), 6)
    shoot('gold', (640, 400), (0, 0, 0.42), 4.1, 60)


def chest():
    """The welcome chest: dark wood with gold bands, a lid that stands ajar and light that comes out of the gap."""
    reset(world=0.8)
    g = group(yaw=-24)
    wood, dark, brass = mat('#7a4526', 0.55), mat('#55301b', 0.6), mat(*GOLD)
    for k in range(4):
        box((3.0, 1.9, 0.33), (0, 0, 0.27 + 0.34 * k), wood if k % 2 else dark, 0.035, parent=g)
    for x in (-1.32, 1.32):
        box((0.26, 2.02, 1.44), (x, 0, 0.78), brass, 0.05, parent=g)
    box((3.1, 2.0, 0.16), (0, 0, 0.1), brass, 0.05, parent=g)
    box((3.1, 2.0, 0.12), (0, 0, 1.46), brass, 0.04, parent=g)
    glow = mat('#ffd86b', 0.9)
    p = next(n for n in glow.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
    p.inputs['Emission Color'].default_value, p.inputs['Emission Strength'].default_value = rgb('#ffc64a'), 5
    ball((1.42, 0.86, 0.42), (0, 0, 1.5), glow, parent=g)
    for x, y, z, turn in ((-0.72, -0.42, 1.56, 12), (0.72, -0.42, 1.56, -14), (-0.62, 0.3, 1.72, -20), (0.66, 0.3, 1.72, 16), (0, -0.16, 1.9, 4)):
        ingot(g, (x, y, z), turn)
    lid = group((0, 0.95, 1.55))
    lid.parent = g
    lid.rotation_euler = (math.radians(-38), 0, 0)
    arch = lambda r: [(-0.95 + r * math.cos(t), 0.62 * r * math.sin(t)) for t in [k * math.pi / 24 for k in range(25)]]
    for r, half, material in ((0.94, 1.5, wood), (1.02, 0, brass)):
        for at, width in (((0, 2 * half),) if half else ((-1.32, 0.26), (1.32, 0.26), (0, 0.3))):
            o = slab(arch(r), -width / 2, width / 2, material, 0.04, lid)
            o.rotation_euler, o.location = (math.pi / 2, 0, math.pi / 2), (at, 0, 0)
    box((0.62, 0.2, 0.66), (0, -1.0, 1.22), brass, 0.06, parent=g)
    tube(0.11, 0.11, 0.12, (0, -1.1, 1.28), dark, 0, (math.pi / 2, 0, 0), parent=g)
    box((0.09, 0.12, 0.24), (0, -1.1, 1.13), dark, 0, parent=g)
    shoot('chest', (840, 680), (0, 0.1, 1.15), 4.5, 66)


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


def trophy(g):
    """A golden cup in a laurel wreath on a marble plinth."""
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


def victory():
    reset(world=0.7)
    trophy(group())
    shoot('victory', (520, 520), (0, 0, 1.92), 4.5, 80)


def crown(c):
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
    crown(c)
    shoot('defeat', (520, 520), (0.05, 0, 1.45), 4.3, 74)


# --- profile pictures --------------------------------------------------------------------

BONE, STEEL, RED = ('#efe6d2', 0.55), ('#c9d2d3', 0.32, 0.55), ('#c8382a', 0.5)


def ring(r, thin, at, material, parent, rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_torus_add(major_radius=r, minor_radius=thin, major_segments=96, minor_segments=14, location=at, rotation=rot)
    return finish(bpy.context.object, material, smooth=True, parent=parent)


def bow(points, r, material, parent, r2=None):
    """A bent bar through the points; its thickness runs from r to r2."""
    n = len(points) - 1
    size = lambda k: r + ((r if r2 is None else r2) - r) * k / n
    for k, (a, b) in enumerate(zip(points, points[1:])):
        rod(a, b, size(k), material, size(k + 1), parent)
        ball((size(k + 1),) * 3, b, material, parent=parent)


def plate(points, depth, at, material, bevel, parent, yaw=0.0, lean=0.0):
    """A slab that stands upright and faces the viewer."""
    o = slab(points, -depth / 2, depth / 2, material, bevel, parent)
    o.location, o.rotation_euler = at, (math.pi / 2, lean, yaw)
    return o


def compass(g):
    brass = mat(*GOLD)
    lathe([(0, 0), (1.3, 0), (1.42, 0.1), (1.42, 0.36), (1.32, 0.46), (1.2, 0.46), (1.16, 0.3), (0, 0.3)], brass, g)
    tube(1.17, 1.17, 0.04, (0, 0, 0.31), mat('#f4e8cc', 0.6), 0, sides=96, parent=g)
    for k in range(16):
        a, size = k * math.tau / 16, 0.26 if k % 4 == 0 else 0.13
        box((0.07 if k % 4 == 0 else 0.04, size, 0.03), ((1.08 - size / 2) * math.sin(a), (1.08 - size / 2) * math.cos(a), 0.34), mat('#4a3626', 0.6), 0, (0, 0, -a), g)
    needle = group((0, 0, 0.4), -32)
    needle.parent = g
    slab([(-0.19, 0), (0.19, 0), (0, 0.98)], 0, 0.08, mat(*RED), 0.02, needle)
    slab([(0.19, 0), (-0.19, 0), (0, -0.98)], 0, 0.08, mat('#2c4a55', 0.4), 0.02, needle)
    tube(0.12, 0.09, 0.12, (0, 0, 0.1), brass, 0.02, parent=needle)
    ring(0.22, 0.07, (0, 1.6, 0.2), brass, g)


def anchor(g):
    m = mat(*BONE)
    ring(0.3, 0.1, (0, 0, 3.05), m, g, (math.pi / 2, 0, 0))
    rod((0, 0, 2.75), (0, 0, 0.3), 0.15, m, 0.19, g)
    rod((-0.78, 0, 2.38), (0.78, 0, 2.38), 0.12, m, parent=g)
    for side in (-1, 1):
        ball((0.17, 0.17, 0.17), (side * 0.8, 0, 2.38), m, parent=g)
        bow([(side * 1.3 * math.sin(t), 0, 1.45 - 1.3 * math.cos(t)) for t in [k * 1.28 / 14 for k in range(15)]], 0.2, m, g, 0.13)
        plate([(-0.36, -0.2), (0.36, -0.2), (0, 0.5)], 0.2, (side * 1.27, 0, 1.12), m, 0.04, g, lean=side * 0.32)


def two_dice(g):
    for at, turn, body, pip in (((-0.62, 0.1, 0.6), (0, 0, 24), '#c8382a', '#fff6e4'), ((0.62, -0.35, 0.6), (90, 0, -18), '#f3ead6', '#2b2420')):
        d = group(at, scale=1.18)
        d.parent = g
        d.rotation_euler = [math.radians(a) for a in turn]
        die(mat(body, 0.3), mat(pip, 0.5), d)


def castle(g):
    stone, dark = mat('#cfc3ac', 0.8), mat('#3a302a', 0.8)
    tube(1.12, 0.92, 0.35, (0, 0, 0.17), stone, 0.04, sides=64, parent=g)
    tube(0.92, 0.82, 1.9, (0, 0, 1.25), stone, 0.02, sides=64, parent=g)
    lathe([(0.8, 2.05), (1.06, 2.3), (1.06, 2.62), (0.88, 2.62), (0.88, 2.4), (0, 2.4)], stone, g)
    for k in range(10):
        a = k * math.tau / 10 + 0.16
        box((0.36, 0.2, 0.32), (0.97 * math.cos(a), 0.97 * math.sin(a), 2.75), stone, 0.03, (0, 0, a + math.pi / 2), g)
    box((0.46, 0.3, 0.62), (0, -0.84, 0.5), dark, 0.02, parent=g)
    tube(0.23, 0.23, 0.3, (0, -0.84, 0.8), dark, 0, (math.pi / 2, 0, 0), parent=g)
    for x, z in ((-0.42, 1.45), (0.42, 1.45), (0, 1.75)):
        box((0.12, 0.3, 0.36), (x, -0.76 if x else -0.82, z), dark, 0.02, (0, 0, x * 0.55), g)
    flag(g, (0, 0, 2.4), RED[0], 1.35)


def hull(g):
    wood, cloth = mat('#8a5530', 0.65), mat('#f6edd8', 0.8)
    for k, z in enumerate((0, 0.2, 0.4)):
        w, l = 0.3 + 0.1 * k, 1.12 + 0.17 * k
        slab([(-l, -w * 0.7), (l * 0.75, -w), (l * 1.18, 0), (l * 0.75, w), (-l, w * 0.7)], z, z + 0.22, wood if k < 2 else mat('#a86a3c', 0.6), 0.03, g)
    box((0.62, 0.72, 0.34), (-1.12, 0, 0.75), wood, 0.05, parent=g)
    rod((1.3, 0, 0.6), (2.05, 0, 1.0), 0.05, wood, 0.03, g)
    for x, top, sails in ((-0.62, 2.7, ((0.95, 1.65, 1.1), (1.78, 2.4, 0.86))), (0.5, 3.15, ((0.9, 1.75, 1.24), (1.88, 2.6, 0.98)))):
        rod((x, 0, 0.5), (x, 0, top), 0.06, wood, 0.04, g)
        for z0, z1, w in sails:
            rod((x - w / 2 - 0.08, -0.05, z1), (x + w / 2 + 0.08, -0.05, z1), 0.04, wood, parent=g)
            n = 14
            verts = [(x + (u / n - 0.5) * w * (1.08 - 0.08 * v / n), -0.07 - 0.3 * math.sin(math.pi * u / n) ** 0.7 * math.sin(math.pi * v / n) ** 0.7, z0 + (z1 - z0) * v / n) for v in range(n + 1) for u in range(n + 1)]
            mesh = bpy.data.meshes.new('sail')
            mesh.from_pydata(verts, [], [(v * (n + 1) + u, v * (n + 1) + u + 1, (v + 1) * (n + 1) + u + 1, (v + 1) * (n + 1) + u) for v in range(n) for u in range(n)])
            o = bpy.data.objects.new('sail', mesh)
            bpy.context.collection.objects.link(o)
            finish(o, cloth, smooth=True, parent=g)
        plate([(0, 0), (0.5, 0.1), (0, 0.22)], 0.02, (x, 0, top - 0.2), mat(*RED), 0, g)


def ship(g):
    hull(g)
    slab([(-4, -0.9), (4, -0.9), (4, 0.9), (-4, 0.9)], -2, 0.12, mat('#3f8a99', 0.25), 0.1, g)


def dome(r, material, parent, z=0.0):
    """The upper half of a helmet, open below."""
    return lathe([(r * math.cos(t), z + 1.12 * r * math.sin(t)) for t in [k * math.pi / 40 for k in range(20)]] + [(0.001, z + 1.12 * r)], material, parent)


def viking(g):
    steel, brass, horn = mat(*STEEL), mat(*GOLD), mat(*BONE)
    dome(1.0, steel, g, 0.2)
    lathe([(0.98, 0.0), (1.08, 0.0), (1.1, 0.3), (1.0, 0.32)], brass, g)
    for a in (0, math.pi / 2):
        bow([(1.02 * math.cos(t) * math.cos(a), 1.02 * math.cos(t) * math.sin(a), 0.2 + 1.14 * math.sin(t)) for t in [k * math.pi / 24 for k in range(25)]], 0.075, brass, g)
    for k in range(12):
        t = (k + 0.5) * math.tau / 12
        ball((0.06, 0.06, 0.06), (1.09 * math.cos(t), 1.09 * math.sin(t), 0.15), steel, parent=g)
    plate([(-0.13, 0.1), (-0.17, -0.62), (0, -0.74), (0.17, -0.62), (0.13, 0.1)], 0.1, (0, -1.08, 0.12), brass, 0.03, g)
    for side in (-1, 1):
        rod((side * 0.86, 0, 0.62), (side * 1.12, 0, 0.7), 0.3, brass, 0.26, g)
        bow([(side * (1.1 + 0.62 * math.sin(t)), 0, 0.7 + 1.25 * (1 - math.cos(t)) + 0.12 * t) for t in [k * 1.75 / 16 for k in range(17)]], 0.25, horn, g, 0.03)


def roman(g):
    steel, brass, red = mat(*STEEL), mat(*GOLD), mat(*RED)
    dome(1.0, steel, g, 0.2)
    lathe([(0.98, 0.02), (1.05, 0.02), (1.06, 0.26), (0.99, 0.28)], brass, g)
    # Brow guard in front (-y), neck guard behind, a cheek plate on either side.
    ball((0.92, 0.36, 0.05), (0, -0.92, 0.3), brass, (0.25, 0, 0), g)
    ball((0.98, 0.62, 0.06), (0, 0.92, 0.0), steel, (-0.35, 0, 0), g)
    for side in (-1, 1):
        front = [(-0.32, 0.1), (-0.3, -0.62), (-0.04, -0.98), (0.2, -0.78), (0.34, 0.1)]
        plate([(x * side, y) for x, y in front][::side], 0.08, (side * 0.97, -0.3, 0.05), steel, 0.03, g, side * math.pi / 2)
        ball((0.05, 0.1, 0.1), (side * 1.03, -0.3, -0.25), brass, parent=g)
    # The crest: a brush of thin plates from the brow to the neck.
    for k in range(58):
        t = 0.32 + 2.5 * k / 57
        box((0.2, 0.05, 0.56), (0, -1.42 * math.cos(t), 0.2 + 1.5 * math.sin(t)), red, 0, (t - math.pi / 2, 0, 0), g)
    bow([(0, -1.07 * math.cos(t), 0.2 + 1.19 * math.sin(t)) for t in [0.32 + 2.5 * k / 24 for k in range(25)]], 0.09, brass, g)


def solid(parts, material, parent, voxel=0.045, cuts=()):
    """Melts the parts into one body with soft seams and carves the cuts out of it."""
    bpy.ops.object.select_all(action='DESELECT')
    for o in parts:
        o.modifiers.clear()
        o.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]
    bpy.ops.object.join()
    o = bpy.context.object
    o.data.materials.clear()
    o.data.materials.append(material)
    melt = o.modifiers.new('melt', 'REMESH')
    melt.mode, melt.voxel_size, melt.use_smooth_shade = 'VOXEL', voxel, True
    soft = o.modifiers.new('soft', 'SMOOTH')
    soft.factor, soft.iterations = 0.6, 9
    for cut in cuts:
        cut.hide_render = cut.hide_viewport = True
        carve = o.modifiers.new('carve', 'BOOLEAN')
        carve.operation, carve.object = 'DIFFERENCE', cut
    o.parent = parent
    return o


def skull(g):
    bone, tooth, dark = mat(*BONE), mat('#fbf4e4', 0.4), mat('#1d1a1c', 0.9)
    # Two crossed bones behind the head.
    for side in (-1, 1):
        a, b = (-1.42 * side, 1.0, 0.5), (1.42 * side, 1.0, 2.6)
        rod(a, b, 0.15, mat('#d8cbb0', 0.6), parent=g)
        for x, y, z in (a, b):
            out = 1 if x > 0 else -1
            up = 1 if z > 1.5 else -1
            for dx, dz in ((0.16, -0.02), (-0.02, 0.16)):
                ball((0.22, 0.2, 0.22), (x + out * dx, y, z + up * dz), mat('#d8cbb0', 0.6), parent=g)
    head = [ball((1.02, 1.15, 0.96), (0, 0.12, 1.92), bone), ball((0.86, 0.5, 0.42), (0, -0.62, 1.72), bone),
            ball((0.56, 0.5, 0.5), (0, -0.66, 1.06), bone), ball((0.46, 0.34, 0.26), (0, -0.86, 0.9), bone)]
    for side in (-1, 1):
        head.append(ball((0.28, 0.46, 0.17), (side * 0.66, -0.58, 1.2), bone, (0, side * 0.35, side * 0.5)))
        head.append(ball((0.2, 0.34, 0.5), (side * 0.78, -0.35, 1.55), bone))
    cuts = []
    for side in (-1, 1):
        cuts.append(ball((0.3, 0.6, 0.27), (side * 0.37, -1.22, 1.46), dark, (0, side * -0.42, 0)))
        cuts.append(ball((0.09, 0.5, 0.2), (side * 0.085, -1.3, 1.1), dark, (0, side * -0.38, 0)))
        ball((0.27, 0.18, 0.24), (side * 0.37, -0.78, 1.46), dark, (0, side * -0.42, 0), g)
        ball((0.095, 0.12, 0.18), (side * 0.085, -0.98, 1.1), dark, (0, side * -0.38, 0), g)
    for cut in cuts:
        cut.parent = g
    solid(head, bone, g, cuts=cuts)
    # The jaw: a horseshoe of overlapping balls that rises to the hinges under the cheeks.
    jaw = [ball((0.26, 0.2, 0.19), (0, -0.98, 0.24), bone)]
    for k in range(-9, 10):
        t = math.radians(k * 11)
        back = max(0, abs(k) - 6) / 3
        jaw.append(ball((0.15, 0.17, 0.17 + 0.06 * back), (0.5 * math.sin(t) * (1 + 0.12 * back), -0.42 - 0.5 * math.cos(t), 0.28 + 0.6 * back), bone))
    solid(jaw, bone, g)
    for k in range(6):
        t = (k - 2.5) * 0.3
        x, y = 0.44 * math.sin(t), -0.72 - 0.44 * math.cos(t)
        box((0.118, 0.1, 0.24), (x, y, 0.69), tooth, 0.035, (0, 0, t), g)
        box((0.112, 0.1, 0.2), (x, y + 0.03, 0.47), tooth, 0.035, (0, 0, t), g)


def pyramid(g):
    ball((0.62, 0.62, 0.62), (1.9, 2.6, 2.0), mat('#ffd36b', 0.9), parent=g)
    slab([(-5, -2), (5, -2), (5, 4), (-5, 4)], -3, 0, mat('#d9a860', 0.95), 0.05, g)
    for x, y, size, n in ((-0.1, 0, 1.5, 15), (1.35, 1.0, 0.8, 9)):
        for k in range(n):
            w, h = 2 * size * (1 - k / n), 1.3 * size / n
            box((w, w, h), (x, y, h * (k + 0.5)), mat('#edc88a' if k < n - 2 else '#f6e2b0', 0.9), 0.012, parent=g)


def rocket(g):
    white, red, dark = mat('#f3efe6', 0.35), mat(*RED), mat('#2c4a55', 0.3)
    lathe([(0.3, 0.32), (0.46, 0.5), (0.58, 1.0), (0.6, 1.6), (0.52, 2.2), (0.42, 2.5)], white, g)
    lathe([(0.425, 2.49), (0.3, 2.78), (0.14, 3.04), (0.001, 3.2)], red, g)
    lathe([(0.0, 0.2), (0.36, 0.2), (0.3, 0.42)], dark, g)
    ring(0.23, 0.06, (0, -0.57, 1.75), mat(*GOLD), g, (math.pi / 2, 0, 0))
    ball((0.22, 0.1, 0.22), (0, -0.54, 1.75), dark, parent=g)
    for k in range(4):
        plate([(0.42, 0.35), (1.05, -0.1), (1.05, 0.42), (0.56, 1.15)], 0.1, (0, 0, 0), red, 0.03, g, k * math.pi / 2 + 0.5)
    lathe([(0.001, -0.95), (0.16, -0.5), (0.3, -0.12), (0.28, 0.2)], mat('#ff9a2e', 0.9), g)
    lathe([(0.001, -0.55), (0.1, -0.3), (0.2, 0.0), (0.31, 0.21)], mat('#ffe08a', 0.9), g)


# Rough outlines (lon, lat) of the land that the globe turns to the viewer.
LAND = [
    [(-6, 35.8), (-1, 35.2), (3, 36.9), (10, 37.3), (11, 34), (15, 32.3), (19.5, 30.5), (22, 32.8), (29, 31), (32.4, 31.2), (32.6, 29.9), (33.8, 27.5), (35.5, 24), (37.2, 21), (37.5, 18.5), (39.5, 15.5), (43, 12.5), (43.3, 11.3), (51.2, 11.8),
     (48, 4.5), (45, 2), (42, -1), (39.6, -4.5), (39.3, -8), (40.6, -11), (40.7, -15), (37, -17.8), (35, -20), (35.5, -24), (32.8, -26), (30.5, -31), (27.5, -33.2), (22, -34.2), (18.4, -34.2), (17.5, -30.5), (15, -26.5), (14.4, -22.5), (12, -18),
     (13.7, -10.5), (12.3, -6), (9.5, -2.5), (9.7, 4), (6, 4.3), (4.3, 6.3), (-4, 5.2), (-7.5, 4.4), (-11.5, 6.9), (-15, 11), (-17.2, 14.7), (-16.2, 19), (-17, 21), (-14.5, 26), (-10, 29.5), (-9.7, 31.5)],
    [(-9, 37), (-5.5, 36), (-2, 36.8), (0, 38.7), (3, 41.8), (3.2, 43.2), (7.5, 43.8), (10.3, 43), (12.3, 41.5), (15.6, 40), (16, 38), (16.8, 39), (18.4, 40), (16, 41.8), (13.6, 43.5), (12.5, 45.4), (15, 44), (19, 42), (19.5, 40.5), (21.5, 37), (23, 36.5),
     (24, 38), (23, 40.3), (26, 40.8), (29, 41.2), (28, 43.5), (30.5, 46), (33.5, 46), (36, 45.2), (38, 47), (41.5, 42), (31, 41.2), (26.5, 39.5), (27.5, 37), (36, 36.5), (34.3, 31.3), (32.7, 30), (34.9, 28), (38.5, 22), (42.5, 16.5), (43.5, 12.8), (52, 16),
     (59.8, 22.3), (56.4, 26), (51.5, 25), (48, 30), (50.5, 30), (57, 27), (66.5, 25), (72.8, 19), (77.5, 8), (80.3, 15.5), (87, 21.5), (100, 20), (110, 75), (80, 73), (68, 73), (60, 69), (45, 68), (41, 66.5), (30, 70), (25, 71), (18, 69.5), (12, 65), (5, 61.5),
     (5.5, 59), (8, 58), (11, 59), (12.5, 56), (14.3, 55.5), (16.5, 57), (18.8, 60), (17.3, 61), (21.5, 65), (25, 65.2), (21.5, 62), (23, 60), (29, 60), (23.5, 59), (21, 57), (21, 55), (14, 54), (11, 54.2), (10.7, 57.6), (8.2, 57), (8.5, 54), (4.5, 52.5),
     (2, 51), (-1.5, 49.5), (-4.7, 48.4), (-1.5, 46.5), (-1.6, 43.4), (-9, 43.2)],
    [(-5.5, 50), (1.4, 51.2), (1.6, 52.8), (-0.2, 54), (-2, 56), (-2, 57.6), (-5, 58.6), (-6, 56.5), (-3, 54.5), (-4.7, 52.5), (-3, 51.4)],
    [(-10, 52), (-6.3, 52.2), (-6, 55), (-9.5, 54)], [(-24, 65.6), (-19, 63.4), (-13.8, 65), (-17, 66.5)], [(49.3, -12), (50.3, -15.5), (47, -25), (44, -24), (44.3, -17)],
    [(-45, 60), (-52, 65), (-55, 71), (-70, 77), (-35, 83), (-15, 80), (-22, 71), (-38, 66)],
    [(-35, -6), (-39, -14), (-41, -22), (-48, -26), (-53, -33), (-58, -38), (-65, -42), (-68, -53), (-75, -50), (-71, -18), (-81, -5), (-77, 7), (-62, 10.5), (-51, 4), (-44, -2.5)],
]


def inside(x, y, poly):
    hit = False
    for (ax, ay), (bx, by) in zip(poly, poly[1:] + poly[:1]):
        if (ay > y) != (by > y) and x < (bx - ax) * (y - ay) / (by - ay) + ax:
            hit = not hit
    return hit


def globe(g):
    brass, wood = mat(*GOLD), mat('#6b4028', 0.5)
    lathe([(0, 0), (0.85, 0), (0.85, 0.1), (0.5, 0.2), (0.16, 0.3), (0.12, 0.62), (0, 0.62)], wood, g)
    tilt = group((0, 0, 1.95))
    tilt.parent = g
    tilt.rotation_euler = (math.radians(12), math.radians(-23), 0)
    # One face per degree; a face is land if its middle lies in one of the outlines.
    p = lambda lon, lat: (1.18 * math.cos(math.radians(lat)) * math.sin(math.radians(lon - 18)), -1.18 * math.cos(math.radians(lat)) * math.cos(math.radians(lon - 18)), 1.18 * math.sin(math.radians(lat)))
    verts = [p(lon, lat) for lat in range(-90, 91) for lon in range(-180, 180)]
    faces = [((a + 90) * 360 + o, (a + 90) * 360 + (o + 1) % 360, (a + 91) * 360 + (o + 1) % 360, (a + 91) * 360 + o) for a in range(-90, 90) for o in range(360)]
    mesh = bpy.data.meshes.new('earth')
    mesh.from_pydata(verts, [], faces)
    o = bpy.data.objects.new('earth', mesh)
    bpy.context.collection.objects.link(o)
    o.parent = tilt
    o.data.materials.append(mat('#2f7f96', 0.3))
    o.data.materials.append(mat('#e9d9ab', 0.6))
    for i, f in enumerate(mesh.polygons):
        f.use_smooth = True
        lat, lon = i // 360 - 89.5, i % 360 - 179.5
        f.material_index = 1 if any(inside(lon, lat, poly) for poly in LAND) else 0
    # The meridian ring stands beside the ball, from pole to pole.
    bow([(-1.34 * math.cos(t), 0, 1.34 * math.sin(t)) for t in [(k / 30 - 0.5) * math.pi for k in range(31)]], 0.07, brass, tilt)
    rod((0, 0, -1.38), (0, 0, 1.38), 0.05, brass, parent=tilt)


def mushroom(g):
    glow, cloud, dark = mat('#ff9d3c', 0.9), mat('#f6d9a8', 0.95), mat('#b5512c', 0.95)
    rng = random.Random(7)
    lathe([(0.95, 0.0), (0.5, 0.35), (0.36, 0.9), (0.4, 1.5), (0.7, 1.95)], glow, g)
    for n, r, z, size, flat, m in ((15, 1.2, 0.12, 0.42, 0.7, dark), (13, 0.8, 0.22, 0.36, 0.8, cloud), (14, 1.02, 2.12, 0.46, 0.85, dark), (13, 0.98, 2.42, 0.5, 0.9, cloud), (9, 0.55, 2.78, 0.5, 0.9, cloud), (1, 0, 2.95, 0.55, 0.9, cloud), (11, 0.62, 1.3, 0.13, 0.7, cloud)):
        for k in range(n):
            a = k * math.tau / n + rng.uniform(-0.12, 0.12)
            v = size * rng.uniform(0.85, 1.15)
            ball((v, v, v * flat), (r * math.cos(a), r * math.sin(a), z + rng.uniform(-0.05, 0.05)), m, parent=g)


# --- rulers: painted figures on a golden base, told apart by what everybody knows them by ----------------

def bust(g, coat, skin='#e9b891', hair=None, smile=0.0):
    """Base, shoulders, head and face. The head is centred at (0, 0, 2.15), the face looks at -y."""
    tube(0.92, 0.84, 0.24, (0, 0, 0.12), mat(*GOLD), 0.05, sides=96, parent=g)
    body = lathe([(0.5, 0.22), (0.62, 0.42), (1.0, 0.95), (1.05, 1.12), (0.92, 1.3), (0.5, 1.48), (0.26, 1.52)], coat, g)
    body.scale = (1, 0.64, 1)
    m, dark = mat(skin, 0.5), mat('#2b211d', 0.4)
    tube(0.27, 0.25, 0.45, (0, 0, 1.6), m, 0, parent=g)
    ball((0.54, 0.55, 0.64), (0, -0.02, 2.15), m, parent=g)
    ball((0.1, 0.16, 0.14), (0, -0.57, 2.08), m, parent=g)
    for side in (-1, 1):
        ball((0.09, 0.13, 0.17), (side * 0.53, 0.02, 2.13), m, parent=g)
        ball((0.06, 0.04, 0.075), (side * 0.2, -0.53, 2.24), dark, parent=g)
        rod((side * 0.1, -0.56, 2.38), (side * 0.31, -0.5, 2.39 - smile), 0.032, mat(hair or '#2b211d', 0.8), parent=g)
    rod((-0.12, -0.545, 1.86), (0.12, -0.545, 1.86), 0.025, mat('#a8604e', 0.6), parent=g)


def cap_of_hair(g, color, parts):
    """Hair as one soft body."""
    return solid([ball(size, at, mat(color, 0.85)) for size, at in parts], mat(color, 0.85), g)


def lapels(g, color, tie=None, shirt='#f4efe4'):
    """An open collar: shirt, lapels, and a tie or a bow."""
    plate([(-0.24, 0.1), (0, -0.55), (0.24, 0.1)], 0.1, (0, -0.56, 1.38), mat(shirt, 0.7), 0.01, g)
    for side in (-1, 1):
        o = plate([(-0.1, 0.1), (-0.02, -0.72), (0.14, 0.02)][::1], 0.08, (side * 0.27, -0.6, 1.36), mat(color, 0.6), 0.02, g, lean=side * -0.38)
        o.scale = (side * 1.0, 1, 1)
    if tie:
        plate([(-0.07, 0.05), (-0.1, -0.44), (0, -0.54), (0.1, -0.44), (0.07, 0.05)], 0.06, (0, -0.66, 1.34), mat(tie, 0.5), 0.02, g)


def napoleon(g):
    navy, white = mat('#26365f', 0.6), mat('#f4efe4', 0.7)
    bust(g, navy, hair='#4a3222')
    plate([(-0.3, 0.14), (-0.36, -0.75), (0.36, -0.75), (0.3, 0.14)], 0.16, (0, -0.63, 1.28), white, 0.05, g)
    for k in range(3):
        ball((0.04, 0.03, 0.04), (0, -0.72, 1.2 - 0.17 * k), mat(*GOLD), parent=g)
    for side in (-1, 1):
        ball((0.27, 0.27, 0.1), (side * 0.86, 0, 1.33), mat(*GOLD), parent=g)
        for k in range(9):
            a = k * math.pi / 8 - math.pi / 2
            rod((side * (0.86 + 0.22 * math.cos(a)), 0.24 * math.sin(a), 1.3), (side * (0.88 + 0.25 * math.cos(a)), 0.27 * math.sin(a), 1.12), 0.035, mat(*GOLD), parent=g)
    cap_of_hair(g, '#4a3222', [((0.56, 0.5, 0.42), (0, 0.1, 2.42)), ((0.14, 0.16, 0.3), (-0.5, -0.05, 2.2)), ((0.14, 0.16, 0.3), (0.5, -0.05, 2.2)), ((0.2, 0.1, 0.1), (0.05, -0.48, 2.52))])
    # The hat, worn sideways: a wide crescent with a cockade.
    hat = [(-1.12, 2.5), (-0.5, 2.58), (0, 2.6), (0.5, 2.58), (1.12, 2.5), (0.86, 2.86), (0.45, 3.12), (0, 3.2), (-0.45, 3.12), (-0.86, 2.86)]
    plate(hat, 0.52, (0, -0.06, 0), mat('#1d2027', 0.75), 0.12, g)
    bow([(x, -0.36, z + 0.05) for x, z in hat[:5]], 0.03, mat(*GOLD), g)
    for r, color, y in ((0.17, '#c8382a', -0.36), (0.12, '#f4efe4', -0.39), (0.06, '#2f5fb0', -0.42)):
        tube(r, r, 0.05, (0.34, y, 2.86), mat(color, 0.6), 0, (math.pi / 2, 0, 0), parent=g)


def caesar(g):
    bust(g, mat('#f4efe4', 0.8), hair='#6b5a48')
    red = mat('#a8282c', 0.7)
    for k in range(5):
        bow([(-0.95 + 0.2 * k + 0.1 * t, -0.3 - 0.36 * math.sin(math.pi * t / 8), 1.36 - 0.02 * k - 0.13 * t) for t in range(9)], 0.09, red, g, 0.06)
    ball((0.16, 0.1, 0.16), (-0.62, -0.5, 1.3), mat(*GOLD), parent=g)
    cap_of_hair(g, '#6b5a48', [((0.56, 0.54, 0.4), (0, 0.08, 2.42)), ((0.4, 0.14, 0.12), (0, -0.42, 2.56)), ((0.12, 0.2, 0.26), (-0.5, 0, 2.3)), ((0.12, 0.2, 0.26), (0.5, 0, 2.3))])
    gold = mat(*GOLD)
    for side in (-1, 1):
        for k in range(9):
            t = 0.12 + k * 0.27
            at = (side * 0.6 * math.sin(t), -0.6 * math.cos(t), 2.5 + 0.03 * k)
            for up in (0.55, -0.25):
                leaf((at[0] * 1.03, at[1] * 1.03, at[2] + up * 0.16), (at[0], at[1], 0.2), (-side * math.cos(t) * 0.8, -math.sin(t) * 0.8, up), 0.36, gold, g)


def cleopatra(g):
    skin, hair, gold, blue = '#c98d5e', mat('#191518', 0.5), mat(*GOLD), mat('#1f8fa0', 0.4)
    bust(g, mat('#f4efe4', 0.7), skin)
    for k, (r, m) in enumerate(((0.98, gold), (0.84, blue), (0.7, gold), (0.56, mat('#c8382a', 0.5)), (0.44, gold))):
        o = ring(r, 0.085, (0, 0, 1.2 + 0.075 * k), m, g)
        o.scale = (1, 0.72, 1)
    cap_of_hair(g, '#191518', [((0.66, 0.62, 0.5), (0, 0.1, 2.44)), ((0.24, 0.36, 0.62), (-0.56, 0.06, 1.98)), ((0.24, 0.36, 0.62), (0.56, 0.06, 1.98)), ((0.56, 0.3, 0.6), (0, 0.42, 1.95)), ((0.5, 0.14, 0.14), (0, -0.46, 2.56))])
    o = ring(0.66, 0.06, (0, 0.06, 2.62), gold, g, (0.06, 0, 0))
    o.scale = (1, 0.98, 1)
    bow([(0, -0.62, 2.6), (0, -0.74, 2.7), (0, -0.72, 2.84), (0, -0.64, 2.93), (0, -0.7, 3.03), (0, -0.8, 3.04)], 0.06, gold, g, 0.05)
    ball((0.11, 0.05, 0.14), (0, -0.7, 2.86), blue, parent=g)
    for side in (-1, 1):
        rod((side * 0.1, -0.565, 2.235), (side * 0.36, -0.475, 2.25), 0.024, hair, parent=g)
        ball((0.07, 0.07, 0.14), (side * 0.5, -0.32, 1.84), gold, parent=g)
    ball((0.11, 0.04, 0.045), (0, -0.55, 1.86), mat('#a8282c', 0.4), parent=g)


def genghis(g):
    fur, black = mat('#8a6242', 0.95), '#1f1a18'
    bust(g, mat('#2f5a7a', 0.6), '#d9a273', black)
    rng = random.Random(3)
    for n, r, z, size, flat in ((22, 0.62, 2.62, 0.17, 1.1), (20, 0.7, 1.46, 0.17, 0.8)):
        for k in range(n):
            a = k * math.tau / n
            v = size * rng.uniform(0.9, 1.15)
            ball((v, v, v * flat), (r * math.cos(a), (r * 0.94 if z > 2 else r * 0.7) * math.sin(a), z), fur, parent=g)
    lathe([(0.58, 2.62), (0.56, 2.85), (0.36, 3.08), (0.12, 3.24), (0.001, 3.28)], mat('#a8282c', 0.6), g)
    ball((0.11, 0.11, 0.13), (0, 0, 3.34), mat(*GOLD), parent=g)
    for side in (-1, 1):
        bow([(side * 0.05, -0.6, 1.97), (side * 0.2, -0.58, 1.95), (side * 0.27, -0.54, 1.8), (side * 0.28, -0.52, 1.64)], 0.045, mat(black, 0.8), g, 0.02)
    lathe([(0.15, 1.72), (0.13, 1.55), (0.05, 1.3), (0.001, 1.22)], mat(black, 0.9), g).location = (0, -0.47, 0)
    plate([(-0.14, 0.1), (-0.75, -0.75), (-0.5, -0.82), (0.16, 0.0)], 0.07, (0.14, -0.68, 1.22), mat(*GOLD), 0.02, g)


def victoria(g):
    black = mat('#22202a', 0.6)
    bust(g, black, '#f0c6a8', '#8d8580')
    cap_of_hair(g, '#9b938d', [((0.57, 0.55, 0.42), (0, 0.08, 2.42)), ((0.17, 0.26, 0.34), (-0.46, -0.1, 2.26)), ((0.17, 0.26, 0.34), (0.46, -0.1, 2.26))])
    veil = mat('#f4f1ea', 0.9)
    solid([ball((0.6, 0.42, 0.5), (0, 0.32, 2.5), veil), ball((0.74, 0.3, 0.9), (0, 0.46, 1.9), veil), ball((0.9, 0.3, 0.5), (0, 0.42, 1.4), veil)], veil, g)
    gold = mat(*GOLD)
    lathe([(0.3, 2.84), (0.34, 2.84), (0.37, 2.98), (0.33, 2.98), (0.3, 2.84)], gold, g)
    for k in range(8):
        a = k * math.tau / 8
        rod((0.35 * math.cos(a), 0.35 * math.sin(a), 2.95), (0.4 * math.cos(a), 0.4 * math.sin(a), 3.16), 0.055, gold, 0.02, g)
        ball((0.05, 0.05, 0.05), (0.4 * math.cos(a), 0.4 * math.sin(a), 3.19), mat('#f4efe4', 0.2), parent=g)
    for k in range(13):
        a = math.pi * (k / 12)
        ball((0.06, 0.06, 0.06), (0.34 * math.cos(a), -0.36 - 0.28 * math.sin(a), 1.5 - 0.17 * math.sin(a)), mat('#fbf7ee', 0.2), parent=g)
    plate([(-0.95, 0.15), (0.5, -0.72), (0.72, -0.56), (-0.72, 0.32)], 0.05, (0, -0.64, 1.1), mat('#2f6fb5', 0.5), 0.01, g)
    star((0.34, -0.72, 0.78), 0.2, 0.06, gold, g)


def bismarck(g):
    white = '#e9e4da'
    bust(g, mat('#2c3f63', 0.6), '#eab494', white)
    for side in (-1, 1):
        plate([(-0.16, 0), (0.16, 0), (0.16, 0.2), (-0.16, 0.2)], 0.1, (side * 0.17, -0.3, 1.42), mat('#c8382a', 0.6), 0.03, g)
        box((0.44, 0.3, 0.07), (side * 0.78, 0, 1.34), mat(*GOLD), 0.03, (0, side * 0.3, 0), g)
        for k in range(4):
            ball((0.05, 0.04, 0.05), (side * 0.22, -0.64, 1.2 - 0.17 * k), mat(*GOLD), parent=g)
    solid([ball((0.2, 0.12, 0.1), (side * 0.15, -0.55, 1.95), mat(white, 0.9)) for side in (-1, 1)] + [ball((0.1, 0.09, 0.13), (side * 0.34, -0.48, 1.88), mat(white, 0.9)) for side in (-1, 1)], mat(white, 0.9), g, 0.03)
    black, gold = mat('#17181c', 0.25), mat(*GOLD)
    dome(0.62, black, g, 2.38)
    ball((0.5, 0.34, 0.04), (0, -0.5, 2.43), black, (0.25, 0, 0), g)
    ring(0.63, 0.03, (0, 0, 2.42), gold, g)
    tube(0.17, 0.13, 0.08, (0, 0, 3.08), gold, 0.02, parent=g)
    rod((0, 0, 3.08), (0, 0, 3.52), 0.08, gold, 0.012, g)
    plate([(-0.3, 0.12), (-0.12, 0.06), (0, 0.22), (0.12, 0.06), (0.3, 0.12), (0.12, -0.14), (-0.12, -0.14)][::-1], 0.06, (0, -0.64, 2.7), gold, 0.02, g, lean=0)


def lincoln(g):
    black = '#1d1b1d'
    bust(g, mat('#26262c', 0.7), '#e0ad85', black)
    lapels(g, '#33333b')
    for side in (-1, 1):
        plate([(0, 0), (side * 0.3, 0.13), (side * 0.3, -0.13)][::side], 0.1, (0, -0.68, 1.42), mat(black, 0.5), 0.02, g)
    beard = [ball((0.14, 0.16, 0.2), (0.48 * math.sin(t), -0.44 * math.cos(t) - 0.03, 1.7 + 0.42 * (1 - math.cos(t)) ** 1.3), mat(black, 0.95)) for t in [(k - 7) * 0.21 for k in range(15)]]
    solid(beard + [ball((0.2, 0.15, 0.2), (0, -0.42, 1.58), mat(black, 0.95))], mat(black, 0.95), g, 0.035)
    cap_of_hair(g, black, [((0.56, 0.52, 0.34), (0, 0.12, 2.42)), ((0.11, 0.22, 0.32), (-0.52, 0.04, 2.2)), ((0.11, 0.22, 0.32), (0.52, 0.04, 2.2))])
    hat = mat('#1a1a1f', 0.35)
    tube(0.86, 0.86, 0.07, (0, 0, 2.6), hat, 0.03, sides=96, parent=g)
    lathe([(0.56, 2.6), (0.54, 3.0), (0.57, 3.55), (0.6, 3.66), (0.57, 3.69), (0.001, 3.69)], hat, g)
    lathe([(0.57, 2.62), (0.57, 2.84), (0.55, 2.84)], mat('#4a4a55', 0.6), g)


def churchill(g):
    black = '#1f2026'
    bust(g, mat('#2b2e38', 0.7), '#f0bd9d', '#a59a90')
    lapels(g, '#3a3e4b')
    for side in (-1, 1):
        ball((0.2, 0.16, 0.22), (side * 0.3, -0.34, 1.9), mat('#f0bd9d', 0.5), parent=g)
        plate([(0, 0), (side * 0.3, 0.14), (side * 0.3, -0.14)][::side], 0.1, (0, -0.68, 1.42), mat('#2f5fb0', 0.5), 0.02, g)
        for k in range(3):
            ball((0.03, 0.03, 0.03), (side * (0.1 + 0.07 * k), -0.75, 1.42 + 0.03 * (k - 1)), mat('#f4efe4', 0.6), parent=g)
    ball((0.07, 0.07, 0.07), (0, -0.72, 1.42), mat('#2f5fb0', 0.5), parent=g)
    hat = mat(black, 0.6)
    brim = lathe([(0.5, 2.52), (0.86, 2.56), (0.96, 2.66), (0.92, 2.68), (0.84, 2.62), (0.5, 2.6)], hat, g)
    brim.scale = (1, 0.95, 1)
    lathe([(0.6, 2.56), (0.6, 2.9), (0.5, 3.1), (0.3, 3.18), (0.001, 3.14)], hat, g)
    lathe([(0.615, 2.62), (0.615, 2.78), (0.6, 2.78)], mat('#4b4f5e', 0.6), g)
    rod((0.1, -0.52, 1.86), (0.5, -1.1, 1.9), 0.075, mat('#6b4028', 0.8), 0.07, g)
    rod((0.49, -1.09, 1.9), (0.54, -1.16, 1.905), 0.074, mat('#ff8a3c', 0.9), parent=g)
    rod((0.53, -1.15, 1.904), (0.57, -1.21, 1.91), 0.07, mat('#cfc9c2', 0.95), 0.05, g)


def stalin(g):
    coat, black = '#8d8a72', '#221c1a'
    bust(g, mat(coat, 0.7), '#dca57e', black)
    for side in (-1, 1):
        plate([(0, 0.1), (side * 0.34, 0.16), (side * 0.3, -0.14), (side * 0.06, -0.2)][::side], 0.1, (0, -0.44, 1.46), mat(coat, 0.6), 0.02, g)
        box((0.42, 0.3, 0.07), (side * 0.78, 0, 1.34), mat(*GOLD), 0.03, (0, side * 0.3, 0), g)
    for k in range(4):
        ball((0.045, 0.04, 0.045), (0, -0.66, 1.22 - 0.16 * k), mat(*GOLD), parent=g)
    star((0.42, -0.62, 1.12), 0.17, 0.06, mat(*GOLD), g)
    solid([ball((0.17, 0.12, 0.1), (side * 0.13, -0.57, 1.95), mat(black, 0.9)) for side in (-1, 1)] + [ball((0.1, 0.08, 0.07), (side * 0.3, -0.52, 1.93), mat(black, 0.9)) for side in (-1, 1)], mat(black, 0.9), g, 0.03)
    cap_of_hair(g, black, [((0.55, 0.52, 0.3), (0, 0.12, 2.42)), ((0.1, 0.2, 0.3), (-0.52, 0.06, 2.24)), ((0.1, 0.2, 0.3), (0.52, 0.06, 2.24))])
    cap = mat('#8f8c74', 0.7)
    lathe([(0.58, 2.5), (0.6, 2.74)], mat('#b5322c', 0.6), g)
    top = lathe([(0.6, 2.72), (0.86, 2.92), (0.88, 3.0), (0.78, 3.08), (0.4, 3.12), (0.001, 3.12)], cap, g)
    top.rotation_euler = (0.06, 0, 0)
    ball((0.5, 0.36, 0.045), (0, -0.56, 2.5), mat('#1a1a1c', 0.2), (0.35, 0, 0), g)
    star((0, -0.66, 2.66), 0.14, 0.06, mat('#d83a2e', 0.4), g)


def hitler(g):
    """Coat and tie, a peaked cap with a bare band and a plain Iron Cross: no eagle, no skull, no swastika, no armband."""
    coat, black = '#7b6a4c', '#231d1a'
    bust(g, mat(coat, 0.7), '#e6b795', black)
    lapels(g, '#8d7b5b', '#26221f')
    plate([(-0.085, -0.07), (0.085, -0.07), (0.085, 0.07), (-0.085, 0.07)], 0.07, (0, -0.58, 1.955), mat(black, 0.9), 0.02, g)
    cap_of_hair(g, black, [((0.57, 0.54, 0.38), (0, 0.1, 2.46)), ((0.12, 0.2, 0.28), (-0.5, 0.02, 2.28)), ((0.12, 0.2, 0.28), (0.5, 0.02, 2.28))])
    lathe([(0.58, 2.5), (0.6, 2.74)], mat('#4a3b2a', 0.7), g)
    top = lathe([(0.6, 2.72), (0.84, 2.9), (0.86, 2.97), (0.76, 3.05), (0.4, 3.09), (0.001, 3.09)], mat('#85734f', 0.7), g)
    top.rotation_euler = (-0.08, 0, 0)
    ball((0.5, 0.36, 0.045), (0, -0.56, 2.5), mat('#1a1a1c', 0.2), (0.35, 0, 0), g)
    # The cross of 1813: four arms that widen outwards, black with a silver rim.
    def cross(size, arm, waist):
        corners = [(-arm, size), (arm, size), (waist, waist), (size, arm), (size, -arm), (waist, -waist), (arm, -size), (-arm, -size), (-waist, -waist), (-size, -arm), (-size, arm), (-waist, waist)]
        return corners[::-1]
    plate(cross(0.19, 0.125, 0.045), 0.05, (0.47, -0.58, 0.9), mat('#d9dde0', 0.25), 0.008, g)
    plate(cross(0.155, 0.095, 0.03), 0.05, (0.47, -0.592, 0.9), mat('#17181a', 0.4), 0.006, g)


# id: model, colours of the ground and its disc, point the camera looks at, width, pitch, turn of the model
AVATARS = {
    'infantry': (lambda g: infantry(mat('#3f7fc4', 0.4), g), '#2a6a74', (0, 0, 1.2), 3.3, 68, -24),
    'cannon': (lambda g: cannon(mat('#c8382a', 0.4), g), '#7a4a30', (-0.1, 0, 0.85), 3.3, 66, -24),
    'compass': (compass, '#2a6a74', (0, 0.12, 0.2), 3.9, 28, 0),
    'anchor': (anchor, '#2f5f8f', (0, 0, 1.6), 4.3, 78, -14),
    'dice': (two_dice, '#7a4a30', (0, -0.1, 0.55), 3.4, 48, 0),
    'tower': (castle, '#66794a', (0.1, 0, 1.75), 4.9, 74, -12),
    'cavalry': (lambda g: cavalry(mat('#e0a22f', 0.4), g), '#83383d', (0, 0, 1.55), 4.1, 70, -20),
    'tank': (lambda g: tank(g, (0, 0, 0), 0, '#6f8a45'), '#b08548', (-0.17, 0, 0.42), 2.35, 62, 28),
    'ship': (ship, '#5f9dbb', (0.15, 0, 1.5), 4.8, 78, 0),
    'viking': (viking, '#4c5580', (0, 0, 0.95), 4.6, 78, 12),
    'roman': (roman, '#83383d', (0, 0.05, 0.7), 4.2, 78, 52),
    'skull': (skull, '#5e2a30', (0, 0, 1.55), 4.0, 82, 14),
    'pyramid': (pyramid, '#e08f4d', (0.3, 0, 1.05), 4.3, 78, 22),
    'rocket': (rocket, '#38437c', (0, 0, 1.15), 5.2, 82, 0),
    'globe': (globe, '#4c5580', (0, 0, 1.68), 4.4, 80, 0),
    'crown': (crown, '#6e3b80', (0, 0, 0.16), 2.15, 66, 0),
    'trophy': (trophy, '#2a6a74', (0, 0, 1.92), 5.2, 80, 0),
    'mushroom': (mushroom, '#8a2f22', (0, 0, 1.6), 4.7, 82, 0),
    'napoleon': (napoleon, '#8a3f3a', (0, 0, 1.78), 3.9, 84, -14),
    'caesar': (caesar, '#3f6f5a', (0, 0, 1.62), 3.5, 84, 14),
    'cleopatra': (cleopatra, '#8a6a2f', (0, 0, 1.68), 3.6, 84, -14),
    'genghis': (genghis, '#5d6a3c', (0, 0, 1.78), 3.8, 84, 14),
    'victoria': (victoria, '#6e3b80', (0, 0, 1.68), 3.6, 84, -14),
    'bismarck': (bismarck, '#5a6570', (0, 0, 1.84), 3.9, 84, 14),
    'lincoln': (lincoln, '#2f5f8f', (0, 0, 1.92), 4.1, 84, -14),
    'churchill': (churchill, '#7a5a3a', (0, 0, 1.68), 3.7, 84, 14),
    'hitler': (hitler, '#565b60', (0, 0, 1.68), 3.7, 84, 14),
    'stalin': (stalin, '#7c2f33', (0, 0, 1.64), 3.6, 84, -14),
}


def avatar(name):
    build, ground, target, width, pitch, yaw = AVATARS[name]
    reset(world=0.6)
    g = group(yaw=yaw)
    build(g)
    if name == 'rocket':
        g.rotation_euler = (0, math.radians(32), 0)
        g.location = (-0.62, 0, 0.2)
    shoot(name, (256, 256), target, width, pitch, ground=ground)


JOBS = {**{name: (lambda name=name: piece(name)) for name in PIECES}, 'dice': dice, 'campaign': campaign, 'title': title, 'gold': gold, 'chest': chest, 'board': board, 'victory': victory, 'defeat': defeat,
        **{f'avatar-{name}': (lambda name=name: avatar(name)) for name in AVATARS}}
os.makedirs(OUT, exist_ok=True)
os.makedirs(AVATAR_OUT, exist_ok=True)
for job in ARGS or JOBS:
    JOBS[job]()
