"""Make eShop-U Config's 3D, animated HOME menu banner with Blender (no GUI).

  blender -b --factory-startup -P art/blender_banner.py            (from plugin3ds/app)
  python art/make_cgfx.py <pycgfx folder>     (writes art/banner.cgfx)

Builds, from the project's logo (assets/logo/eshop-u-logo-light.svg, same geometry), the eShop-U wordmark
as thick 3D letters, CONFIG in 3D and three closed shopping bags with the logo's gradient; bakes their
colours into one texture and exports art/render/banner.glb, where the bags orbit the logo while they spin.
pycgfx (github.com/skyfloogle/pycgfx, MIT) turns it into the CGFX banner model with the COMMON animation.
Other modes (after --): logo, config, bags render preview pictures to art/render/.
"""
import math, os, sys
import bpy
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, 'render')
os.makedirs(OUT, exist_ok=True)

ORANGE, PINK, PURPLE = (1.0, 0.643, 0.106), (0.949, 0.314, 0.431), (0.486, 0.227, 0.929)
WHITE = (0.957, 0.961, 0.969)


def srgb(c):
    return tuple(((x + 0.055) / 1.055) ** 2.4 if x > 0.04045 else x / 12.92 for x in c) + (1.0,)


# ---- scene ---------------------------------------------------------------------------------------
def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    engines = [e.identifier for e in sc.render.bl_rna.properties['engine'].enum_items]
    sc.render.engine = 'BLENDER_EEVEE_NEXT' if 'BLENDER_EEVEE_NEXT' in engines else 'BLENDER_EEVEE'
    sc.render.film_transparent = True
    sc.render.image_settings.file_format = 'PNG'
    sc.render.image_settings.color_mode = 'RGBA'
    sc.view_settings.view_transform = 'Standard'
    world = bpy.data.worlds.new('w')
    sc.world = world
    world.use_nodes = True
    world.node_tree.nodes['Background'].inputs[0].default_value = (0.55, 0.5, 0.6, 1)
    world.node_tree.nodes['Background'].inputs[1].default_value = 2.2
    # soft key light from the top left, fill from the right, rim from behind
    for name, loc, energy, size in (('key', (-4, 6, 8), 900, 6), ('fill', (6, 1, 5), 300, 6), ('rim', (0, -3, -6), 400, 4)):
        light = bpy.data.lights.new(name, 'AREA')
        light.energy, light.size = energy, size
        obj = bpy.data.objects.new(name, light)
        obj.location = loc
        obj.rotation_euler = (Vector((0, 0, 0)) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
        sc.collection.objects.link(obj)
    return sc


def camera(sc, width, height, ortho_scale, look=(0, 0, 0), dist=20, angle=(0, 0)):
    cam = bpy.data.cameras.new('cam')
    cam.type = 'ORTHO'
    cam.ortho_scale = ortho_scale
    obj = bpy.data.objects.new('cam', cam)
    sc.collection.objects.link(obj)
    ax, ay = angle   # small tilt so the thickness shows (a camera with no rotation looks down -Z, up +Y)
    from mathutils import Euler
    rot = Euler((ax, ay, 0), 'XYZ')
    obj.rotation_euler = rot
    obj.location = Vector(look) + rot.to_matrix() @ Vector((0, 0, dist))
    sc.camera = obj
    sc.render.resolution_x, sc.render.resolution_y = width, height
    sc.render.resolution_percentage = 100


def material(name, color=None, gradient=None, rough=0.35, axis='diag'):
    """A glossy material: a flat colour, or the logo's orange -> pink -> purple gradient."""
    if name in bpy.data.materials and name == 'mt_outline':
        return bpy.data.materials[name]   # one outline material for all its pieces
    m = bpy.data.materials.new(name)
    m.use_backface_culling = True   # single-sided in glTF (pycgfx doubles double-sided geometry)
    m.use_nodes = True
    nt = m.node_tree
    bsdf = nt.nodes['Principled BSDF']
    bsdf.inputs['Roughness'].default_value = rough
    if 'Coat Weight' in bsdf.inputs:
        bsdf.inputs['Coat Weight'].default_value = 0.3
    if color:
        bsdf.inputs['Base Color'].default_value = srgb(color)
    if gradient:
        tc = nt.nodes.new('ShaderNodeTexCoord')
        sep = nt.nodes.new('ShaderNodeSeparateXYZ')
        nt.links.new(tc.outputs['Generated'], sep.inputs[0])
        mix = nt.nodes.new('ShaderNodeMath')   # diagonal: top left (x 0, y 1) -> bottom right (x 1, y 0)
        mix.operation = 'SUBTRACT'
        nt.links.new(sep.outputs['X'], mix.inputs[0])
        nt.links.new(sep.outputs['Y'], mix.inputs[1])
        rng = nt.nodes.new('ShaderNodeMapRange')
        rng.inputs['From Min'].default_value, rng.inputs['From Max'].default_value = -1.0, 1.0
        nt.links.new(mix.outputs[0], rng.inputs['Value'])
        ramp = nt.nodes.new('ShaderNodeValToRGB')
        els = ramp.color_ramp.elements
        els[0].position, els[0].color = 0.0, srgb(ORANGE)
        els[1].position, els[1].color = 1.0, srgb(PURPLE)
        mid = els.new(0.55)
        mid.color = srgb(PINK)
        nt.links.new(rng.outputs['Result'], ramp.inputs['Fac'])
        nt.links.new(ramp.outputs['Color'], bsdf.inputs['Base Color'])
    return m


# ---- SVG path geometry (only what the logo uses: absolute M L H V Q A Z) -----------------------------
def arc_points(p0, rx, ry, rot, large, sweep, p1, steps=48):
    x1, y1 = p0
    x2, y2 = p1
    phi = math.radians(rot)
    cp, sp = math.cos(phi), math.sin(phi)
    dx, dy = (x1 - x2) / 2, (y1 - y2) / 2
    x1p, y1p = cp * dx + sp * dy, -sp * dx + cp * dy
    lam = (x1p / rx) ** 2 + (y1p / ry) ** 2
    if lam > 1:
        rx, ry = rx * math.sqrt(lam), ry * math.sqrt(lam)
    num = rx * rx * ry * ry - rx * rx * y1p * y1p - ry * ry * x1p * x1p
    den = rx * rx * y1p * y1p + ry * ry * x1p * x1p
    co = math.sqrt(max(0.0, num / den)) * (-1 if large == sweep else 1)
    cxp, cyp = co * rx * y1p / ry, -co * ry * x1p / rx
    cx, cy = cp * cxp - sp * cyp + (x1 + x2) / 2, sp * cxp + cp * cyp + (y1 + y2) / 2
    a1 = math.atan2((y1p - cyp) / ry, (x1p - cxp) / rx)
    a2 = math.atan2((-y1p - cyp) / ry, (-x1p - cxp) / rx)
    da = a2 - a1
    if sweep and da < 0:
        da += 2 * math.pi
    elif not sweep and da > 0:
        da -= 2 * math.pi
    pts = []
    for i in range(1, steps + 1):
        a = a1 + da * i / steps
        pts.append((cx + rx * math.cos(a) * cp - ry * math.sin(a) * sp, cy + rx * math.cos(a) * sp + ry * math.sin(a) * cp))
    return pts


def parse_path(d):
    toks = d.replace(',', ' ')
    import re
    toks = re.findall(r'[MLHVQAZ]|-?\d*\.?\d+', toks)
    subs, cur, pos, i, cmd = [], None, (0.0, 0.0), 0, None
    while i < len(toks):
        if toks[i] in 'MLHVQAZ':
            cmd = toks[i]
            i += 1
        n = lambda k: float(toks[i + k])
        if cmd == 'M':
            cur = [(n(0), n(1))]
            subs.append([cur, False])
            pos = cur[0]
            i += 2
            cmd = 'L'
        elif cmd == 'L':
            pos = (n(0), n(1)); cur.append(pos); i += 2
        elif cmd == 'H':
            pos = (n(0), pos[1]); cur.append(pos); i += 1
        elif cmd == 'V':
            pos = (pos[0], n(0)); cur.append(pos); i += 1
        elif cmd == 'Q':
            c, e = (n(0), n(1)), (n(2), n(3))
            for k in range(1, 13):
                t = k / 12
                cur.append(((1 - t) ** 2 * pos[0] + 2 * (1 - t) * t * c[0] + t * t * e[0],
                            (1 - t) ** 2 * pos[1] + 2 * (1 - t) * t * c[1] + t * t * e[1]))
            pos = e
            i += 4
        elif cmd == 'A':
            e = (n(5), n(6))
            cur.extend(arc_points(pos, n(0), n(1), n(2), int(n(3)), int(n(4)), e))
            pos = e
            i += 7
        elif cmd == 'Z':
            subs[-1][1] = True
            cmd = None
    return subs


def ellipse(cx, cy, rx, ry, steps=64):
    return [[[(cx + rx * math.cos(2 * math.pi * k / steps), cy + ry * math.sin(2 * math.pi * k / steps))
              for k in range(steps)], True]]


S = 0.02   # SVG units -> Blender units


def to3d(p, xf=None):
    x, y = p
    if xf:
        x, y = xf(x, y)
    return Vector((x * S, -y * S, 0))


def profile(width, depth, name):
    """Rounded-rectangle cross-section for thick strokes: `width` across, `depth` deep (Blender units)."""
    cu = bpy.data.curves.new(name, 'CURVE')
    sp = cu.splines.new('POLY')
    pts = []
    r = min(width, depth) * 0.3
    for cx, cy, a0 in ((width / 2 - r, depth / 2 - r, 0), (-width / 2 + r, depth / 2 - r, 90),
                       (-width / 2 + r, -depth / 2 + r, 180), (width / 2 - r, -depth / 2 + r, 270)):
        for k in range(5):
            a = math.radians(a0 + 90 * k / 4)
            pts.append((cx + r * math.cos(a), cy + r * math.sin(a)))
    sp.points.add(len(pts) - 1)
    for p, (x, y) in zip(sp.points, pts):
        p.co = (x, y, 0, 1)
    sp.use_cyclic_u = True
    obj = bpy.data.objects.new(name, cu)
    bpy.context.scene.collection.objects.link(obj)
    obj.hide_render = True
    return obj


def stroke(sc, name, subs, width, depth, mat, xf=None):
    """A path drawn as a thick 3D stroke (the cross-section swept along the path)."""
    cu = bpy.data.curves.new(name, 'CURVE')
    cu.dimensions = '3D'
    for pts, closed in subs:
        sp = cu.splines.new('POLY')
        sp.points.add(len(pts) - 1)
        for p, q in zip(sp.points, pts):
            v = to3d(q, xf)
            p.co = (v.x, v.y, v.z, 1)
        sp.use_cyclic_u = closed
    cu.bevel_mode = 'OBJECT'
    cu.bevel_object = profile(width * S, depth * S, name + '_profile')
    cu.use_fill_caps = True
    cu.twist_mode = 'Z_UP'
    obj = bpy.data.objects.new(name, cu)
    obj.data.materials.append(mat)
    sc.collection.objects.link(obj)
    return obj


def slab(sc, name, pts, depth, mat, xf=None, bevel=0.06):
    """A filled outline extruded `depth` (SVG units) with rounded edges."""
    if len(pts) > 2 and abs(pts[0][0] - pts[-1][0]) < 1e-6 and abs(pts[0][1] - pts[-1][1]) < 1e-6:
        pts = pts[:-1]   # the closing point repeats the first one: a doubled vertex breaks the fill
    cu = bpy.data.curves.new(name, 'CURVE')
    cu.dimensions = '2D'
    cu.fill_mode = 'BOTH'
    sp = cu.splines.new('POLY')
    sp.points.add(len(pts) - 1)
    for p, q in zip(sp.points, pts):
        v = to3d(q, xf)
        p.co = (v.x, v.y, 0, 1)
    sp.use_cyclic_u = True
    cu.extrude = depth * S / 2
    cu.bevel_depth = bevel
    cu.bevel_resolution = 4
    obj = bpy.data.objects.new(name, cu)
    obj.data.materials.append(mat)
    sc.collection.objects.link(obj)
    return obj


def bag(sc, name, xf, white, grad, depth=34):
    """The logo's bag: handle, body and the U (white on the bag, gradient below it)."""
    slab(sc, name + '_body', parse_path('M70 70 H186 Q200 70 202 84 L212 180 Q213 196 197 196 H59 Q43 196 44 180 L54 84 Q56 70 70 70 Z')[0][0],
         depth, grad, xf)
    stroke(sc, name + '_handle', parse_path('M92 86 V62 A36 36 0 0 1 164 62 V86'), 16, 14, grad, xf)
    u_in = [[[(94, 112), (94, 196)], False], [[(162, 112), (162, 196)], False]]
    u_out = parse_path('M94 196 V200 A34 34 0 0 0 162 200 V196')
    # the U sits on the front face of the bag: lift it by half the bag's depth
    lift = lambda x, y: xf(x, y)
    a = stroke(sc, name + '_u', u_in, 24, 18, white, lift)
    b = stroke(sc, name + '_u_out', u_out, 24, depth, grad, lift)
    a.location.z += depth * S / 2 + 0.1   # clearly raised off the bag's front, not just painted on it
    return [a, b]


# ---- renders -------------------------------------------------------------------------------------
def render(sc, name):
    sc.render.filepath = os.path.join(OUT, name)
    bpy.ops.render.render(write_still=True)
    print('rendered', name)


def extend_ends(subs, d):
    """Open sub-paths made longer by d at both ends (along their direction), so an outline covers the ends."""
    out = []
    for pts, closed in subs:
        pts = list(pts)
        if not closed and len(pts) >= 2:
            for i, j in ((0, 1), (-1, -2)):
                (x0, y0), (x1, y1) = pts[i], pts[j]
                n = math.hypot(x0 - x1, y0 - y1) or 1.0
                tip = (x0 + (x0 - x1) / n * d, y0 + (y0 - y1) / n * d)
                if i == 0:
                    pts.insert(0, tip)
                else:
                    pts.append(tip)
        out.append([pts, closed])
    return out


def build_logo(sc, outline=None):
    """The eShop-U wordmark as thick 3D strokes, in SVG units * S (x 0.6..13, y -0.4..-4.4).
    With outline=<width in SVG units>: only the letters' black outline (the same strokes, wider on each
    side by that much, thin, set behind the letters; the bag has none)."""
    def rot_e(x, y, a=math.radians(-20), cx=72, cy=130):
        dx, dy = x - cx, y - cy
        return cx + dx * math.cos(a) - dy * math.sin(a), cy + dx * math.sin(a) + dy * math.cos(a)
    if outline is not None:
        black = material('mt_outline', (0.0, 0.0, 0.0), rough=1.0)
        w, d = 18 + 2 * outline, 6
        for name, subs, xf in (('e', parse_path('M40 130 H104 A32 31 0 1 0 96.5 150'), rot_e),
                               ('S', parse_path('M188.2 71.8 A28 25.5 0 1 0 164 110 A30 25.5 0 1 1 138 148.3'), None),
                               ('h', parse_path('M226 50 V170 M226 125 A26 26 0 0 1 278 125 V170'), None),
                               ('o', ellipse(338, 130, 31, 31), None),
                               ('p1', parse_path('M400 90 V214'), None),
                               ('p2', ellipse(430, 130, 30, 31), None)):
            o = stroke(sc, 'ol_' + name, extend_ends(subs, outline), w, d, black, xf)
            o.location.z = -3 * S   # its front stays behind the letters' front (11 units out)
        return
    white = material('white', WHITE, rough=0.25)
    grad = material('grad', gradient=True, rough=0.3)
    # wordmark strokes (eshop-u-logo-light.svg)
    # the "e" gets the logo's full gradient across itself (orange top left -> pink -> purple bottom right)
    e_ref = bpy.data.objects.new('e_grad', None)
    sc.collection.objects.link(e_ref)
    e_ref.location = (72 * S, -130 * S, 0)
    stroke(sc, 'e', parse_path('M40 130 H104 A32 31 0 1 0 96.5 150'), 18, 22, gradient_object('e', e_ref, 1.0), rot_e)
    stroke(sc, 'S', parse_path('M188.2 71.8 A28 25.5 0 1 0 164 110 A30 25.5 0 1 1 138 148.3'), 18, 22, white)
    stroke(sc, 'h', parse_path('M226 50 V170 M226 125 A26 26 0 0 1 278 125 V170'), 18, 22, white)
    stroke(sc, 'o', ellipse(338, 130, 31, 31), 18, 22, white)
    stroke(sc, 'p1', parse_path('M400 90 V214'), 18, 22, white)
    stroke(sc, 'p2', ellipse(430, 130, 30, 31), 18, 22, white)
    bag(sc, 'bag', lambda x, y: (460 + 0.82 * x, 21 + 0.82 * y), white, grad, depth=30)


def logo():
    sc = reset()
    build_logo(sc)
    # centre of the wordmark: x 31..656, y 21..220 (SVG) -> camera on it, slightly from below-left
    cx, cy = (31 + 650) / 2 * S, -(21 + 222) / 2 * S
    camera(sc, 1024, 336, 700 * S, look=(cx, cy - 6 * S, 0), angle=(math.radians(-8), math.radians(10)))
    render(sc, 'logo.png')


def build_config(sc, outline=None):
    """CONFIG as extruded 3D letters, centred on the origin (about 4.6 x 0.7 units).
    With outline=<width>: only its black outline (the letters grown by that much, thin, set behind)."""
    white = material('mt_outline', (0.0, 0.0, 0.0), rough=1.0) if outline is not None else material('white', WHITE, rough=0.25)
    cu = bpy.data.curves.new('config', 'FONT')
    cu.body = 'CONFIG'
    font = 'C:/Windows/Fonts/segoeuib.ttf'
    if os.path.isfile(font):
        cu.font = bpy.data.fonts.load(font)
    cu.align_x, cu.align_y = 'CENTER', 'CENTER'
    cu.space_character = 1.25
    cu.extrude = 0.12
    cu.bevel_depth = 0.025
    cu.bevel_resolution = 3
    if outline is not None:
        cu.offset = outline
        cu.extrude, cu.bevel_depth = 0.03, 0.0
    obj = bpy.data.objects.new('ol_config' if outline is not None else 'config', cu)
    if outline is not None:
        obj.location.z = -0.1
    obj.data.materials.append(white)
    sc.collection.objects.link(obj)
    return obj


def config_text():
    sc = reset()
    build_config(sc)
    camera(sc, 1024, 112, 6.4, look=(0, -0.05, 0), angle=(math.radians(-8), math.radians(6)))
    render(sc, 'config.png')


BAG_VIEWS = [  # (yaw, pitch, roll) in degrees: the three bags flying around the logo
    (-38, 14, -14), (30, -10, 12), (65, 22, -24),
]


def gradient_object(name, ref, size):
    """The logo's gradient in the coordinates of `ref` (so it turns with the whole bag)."""
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    bsdf = nt.nodes['Principled BSDF']
    bsdf.inputs['Roughness'].default_value = 0.42
    if 'Coat Weight' in bsdf.inputs:
        bsdf.inputs['Coat Weight'].default_value = 0.25
    tc = nt.nodes.new('ShaderNodeTexCoord')
    tc.object = ref
    sep = nt.nodes.new('ShaderNodeSeparateXYZ')
    nt.links.new(tc.outputs['Object'], sep.inputs[0])
    diff = nt.nodes.new('ShaderNodeMath')   # top left (-x, +y) -> bottom right (+x, -y)
    diff.operation = 'SUBTRACT'
    nt.links.new(sep.outputs['X'], diff.inputs[0])
    nt.links.new(sep.outputs['Y'], diff.inputs[1])
    rng = nt.nodes.new('ShaderNodeMapRange')
    rng.inputs['From Min'].default_value, rng.inputs['From Max'].default_value = -size, size
    nt.links.new(diff.outputs[0], rng.inputs['Value'])
    ramp = nt.nodes.new('ShaderNodeValToRGB')
    els = ramp.color_ramp.elements
    els[0].position, els[0].color = 0.0, srgb(ORANGE)
    els[1].position, els[1].color = 1.0, srgb(PURPLE)
    els.new(0.55).color = srgb(PINK)
    nt.links.new(rng.outputs['Result'], ramp.inputs['Fac'])
    nt.links.new(ramp.outputs['Color'], bsdf.inputs['Base Color'])
    return m


def shopping_bag(sc, root, mat, w=1.0, h=1.15, d=0.32):
    """A paper shopping bag: folded-in side gussets, folding in as triangles from the bottom to a closed top, two cord handles."""
    import bmesh
    bm = bmesh.new()
    x, z, g = w / 2, d / 2, d * 0.18          # g: how far the side gussets fold in
    # from the bottom of each side the gussets fold in, each side making a triangle,
    # until the front and back meet in a closed top edge
    t = 0.018
    shapes = [(0.0, z, g), (h, t, x - t)]
    ring = []
    for y, zz, gg in shapes:
        gx = x - gg
        ring.append([bm.verts.new(v) for v in (
            (-x, y, zz), (0, y, zz), (x, y, zz), (gx, y, 0), (x, y, -zz),
            (0, y, -zz), (-x, y, -zz), (-gx, y, 0))])
    n = len(ring[0])
    for a, b in zip(ring, ring[1:]):
        for k in range(n):
            bm.faces.new((a[k], a[(k + 1) % n], b[(k + 1) % n], b[k]))
    bm.faces.new(list(reversed(ring[0])))   # bottom
    bm.faces.new(ring[-1])                  # the closed top edge
    mesh = bpy.data.meshes.new('bag')
    bm.to_mesh(mesh)
    bm.free()
    body = bpy.data.objects.new('bag_body', mesh)
    body.data.materials.append(mat)
    sc.collection.objects.link(body)
    body.parent = root
    body.location = (0, -h / 2, 0)
    # no Solidify: the bag is closed, and an inner shell would show through (no depth buffer in the banner)
    bev = body.modifiers.new('edges', 'BEVEL')
    bev.width, bev.segments = 0.012, 2
    for poly in body.data.polygons:
        poly.use_smooth = False
    # cord handles: two arches out of the closed top
    for side in (1, -1):
        cu = bpy.data.curves.new('handle', 'CURVE')
        cu.dimensions = '3D'
        sp = cu.splines.new('BEZIER')
        sp.bezier_points.add(2)
        pts = [(-w * 0.2, h * 0.96, side * 0.03), (0, h * 1.36, side * 0.05), (w * 0.2, h * 0.96, side * 0.03)]
        for bp, co in zip(sp.bezier_points, pts):
            bp.co = co
            bp.handle_left_type = bp.handle_right_type = 'AUTO'
        cu.bevel_depth = 0.028
        cu.bevel_resolution = 4
        cu.use_fill_caps = True
        obj = bpy.data.objects.new('bag_handle', cu)
        obj.data.materials.append(mat)
        sc.collection.objects.link(obj)
        obj.parent = root
        obj.location = (0, -h / 2, 0)
    return body


def bags():
    sc = reset()
    root = bpy.data.objects.new('root', None)
    sc.collection.objects.link(root)
    mat = gradient_object('bag', root, 0.9)
    shopping_bag(sc, root, mat)
    camera(sc, 320, 320, 2.3, look=(0, 0.08, 0))
    for i, (yaw, pitch, roll) in enumerate(BAG_VIEWS):
        root.rotation_euler = (math.radians(pitch), math.radians(yaw), math.radians(roll))
        bpy.context.view_layer.update()
        render(sc, f'bag_{i:02d}.png')


# ---- the banner as real 3D models -----------------------------------------------------------------
# Units are the banner model's: its plane spans x -13..13, y -7.5..5.5 (centre y -1), z towards the viewer.
# (name, location, rotation (pitch, yaw, roll) in degrees, scale): where the pieces sit in the banner.
PLACES = {
    'logo': ((-10.7, 4.85, 0.0), (0, 0, 0), 1.6),    # the wordmark is built from SVG units: x 0.6..13
    'config': ((0.0, -4.4, 0.4), (0, 0, 0), 2.1),
    'bag0': ((-10.4, 2.6, -2.5), (14, -38, -14), 2.6),
    'bag1': ((10.6, -3.6, 1.2), (-10, 30, 12), 2.6),
    'bag2': ((-9.6, -4.9, 2.2), (22, 65, -24), 2.4),
}


def mesh_of(sc, objs, name):
    """Join objects (curves become meshes, modifiers applied) into one mesh object."""
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs:
        o.hide_render = False
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.convert(target='MESH')
    if len(objs) > 1:
        bpy.ops.object.join()
    obj = bpy.context.view_layer.objects.active
    obj.name = name
    return obj


# ---- the animated banner: glTF for pycgfx ---------------------------------------------------------
# The logo and CONFIG stay still; the three bags orbit around the logo (passing behind and in front
# of it) while they spin. pycgfx turns every glTF node into a bone and the animation into the COMMON
# skeletal animation, and the 3DS lights the models itself: only the colours are baked here.
ORBIT_SECONDS = 10.0          # the loop: the HOME menu's own spin (one turn per 10 s) and one orbit
ORBIT_CENTRE = (0.0, 0.6, 0.0)
ORBIT_RADIUS = (12.8, 5.0)    # x, z: wide around the logo, shallow in depth
BAG_SCALE = 2.7
BAG_FACING = (8.0, -28.0, 0.0)   # degrees: each bag shows its front and a side (it then only sways)
BAG_SWAY = 14.0               # degrees the bags sway left and right about the vertical as they fly
FLOOR_Y = -4.7                # the level floor the bags' shadows fall on (level with CONFIG; not drawn)
LIGHT_DIR = (0.25, -1.0, -0.3)   # where the shadows' light travels: from above, a little left and front,
                              # so each shadow lies under its bag
SHADOW_CELLS = 0.12           # the shadow is worked out on a grid this fine (banner units)
SHADOW_BLUR = (0.5, 1.7)      # its blur across and in depth: more in depth, as the HOME camera looks almost
                              # level and flattens it
SHADOW_LAYERS = 8             # stacked translucent layers, each a level of the blurred shadow (soft edge)
SHADOW_SIDES = 32             # sides of each layer
LOGO_BOB = 0.35            # how far the logo rises and sinks (banner units) over one loop
GLB = os.path.join(OUT, 'banner.glb')
GLB_TRIS = {'logo': 3800, 'bag': 500}


OUTLINE_LOGO = 4.0      # black outline around the logo's letters (SVG units on each side), for light themes
OUTLINE_CONFIG = 0.05   # around CONFIG (font units)
OUTLINE_TRIS = 1600


def floor_frame():
    """The level floor in a bag's own coordinates (the bag only flies level and sways about the vertical):
    a point on it, its normal (up), and two axes along it."""
    from mathutils import Vector
    return (Vector((0.0, FLOOR_Y - ORBIT_CENTRE[1], 0.0)), Vector((0.0, 1.0, 0.0)),
            Vector((1.0, 0.0, 0.0)), Vector((0.0, 0.0, 1.0)))


def add_shadow(bag, mat):
    """The bag's shadow as flat geometry on the floor: the bag projected along the light, blurred, and
    drawn as stacked translucent layers, dark in the middle and fading out. Part of the bag's own node, so
    it flies with the bag."""
    import bmesh
    import numpy as np
    p0, n, u, w = floor_frame()
    L = Vector(LIGHT_DIR).normalized()
    pts = []
    for v in bag.data.vertices:
        t = (p0 - v.co).dot(n) / L.dot(n)
        q = v.co + L * t - p0
        pts.append((q.dot(u), q.dot(w)))
    pts = np.array(pts)
    c = SHADOW_CELLS
    lo = pts.min(0) - 2 * c
    W, H = (np.ceil((pts.max(0) + 2 * c - lo) / c)).astype(int)
    gx, gy = np.meshgrid((np.arange(W) + 0.5) * c + lo[0], (np.arange(H) + 0.5) * c + lo[1])
    mask = np.zeros((H, W), bool)
    for poly in bag.data.polygons:
        vs = [pts[i] for i in poly.vertices]
        for k in range(1, len(vs) - 1):
            a, b, cc = vs[0], vs[k], vs[k + 1]
            d = (b[1] - cc[1]) * (a[0] - cc[0]) + (cc[0] - b[0]) * (a[1] - cc[1])
            if abs(d) < 1e-12:
                continue
            l1 = ((b[1] - cc[1]) * (gx - cc[0]) + (cc[0] - b[0]) * (gy - cc[1])) / d
            l2 = ((cc[1] - a[1]) * (gx - cc[0]) + (a[0] - cc[0]) * (gy - cc[1])) / d
            mask |= (l1 >= -0.02) & (l2 >= -0.02) & (l1 + l2 <= 1.02)
    pad = [int(np.ceil(3 * b / c)) for b in SHADOW_BLUR]
    field = np.pad(mask.astype(float), ((pad[1], pad[1]), (pad[0], pad[0])))
    lo = lo - np.array(pad) * c
    for axis, sigma in ((1, SHADOW_BLUR[0]), (0, SHADOW_BLUR[1])):
        r = int(np.ceil(3 * sigma / c))
        k = np.exp(-0.5 * (np.arange(-r, r + 1) * c / sigma) ** 2)
        field = np.apply_along_axis(lambda line: np.convolve(line, k / k.sum(), 'same'), axis, field)
    field /= field.max()
    H, W = field.shape
    yy, xx = np.mgrid[0:H, 0:W]
    centre = np.array([(field * xx).sum(), (field * yy).sum()]) / field.sum()
    # each layer: a fan from the centre out to where the blurred shadow falls to that layer's level
    reach = np.linspace(0, 1, 400)[:, None] * np.array([W, H])
    bm = bmesh.new()
    for layer in range(SHADOW_LAYERS):
        level = 0.08 + 0.84 * layer / (SHADOW_LAYERS - 1)
        ring = []
        for k in range(SHADOW_SIDES):
            t = 2 * math.pi * k / SHADOW_SIDES
            cells = centre + reach * np.array([math.cos(t), math.sin(t)])
            ix = np.clip(np.rint(cells).astype(int), 0, [W - 1, H - 1])
            inside = np.cumprod(field[ix[:, 1], ix[:, 0]] >= level).sum()
            x, y = lo + (cells[max(inside - 1, 0)] + 0.5) * c
            ring.append(bm.verts.new(p0 + u * x + w * y))
        x, y = lo + (centre + 0.5) * c
        mid = bm.verts.new(p0 + u * x + w * y)
        for k in range(SHADOW_SIDES):   # wound to face up
            bm.faces.new((mid, ring[(k + 1) % SHADOW_SIDES], ring[k]))
    bm.normal_update()
    assert all(f.normal.dot(n) >= 0 for f in bm.faces), 'shadow facing down'
    me = bpy.data.meshes.new('shadow')
    bm.to_mesh(me)
    bm.free()
    me.materials.append(mat)
    sh = bpy.data.objects.new('shadow_' + bag.name, me)
    bpy.context.scene.collection.objects.link(sh)
    sh.matrix_world = bag.matrix_world
    print('shadow', bag.name, len(me.polygons), 'triangles')
    bpy.ops.object.select_all(action='DESELECT')
    bag.select_set(True)
    sh.select_set(True)
    bpy.context.view_layer.objects.active = bag
    bpy.ops.object.join()


def banner_glb():
    import bmesh
    from mathutils import Matrix, Euler
    sc = reset()
    sc.render.fps = 60
    pieces = {}
    before = set(sc.collection.objects)
    build_logo(sc)
    pieces['logo'] = [o for o in sc.collection.objects if o not in before and o.type == 'CURVE' and not o.name.endswith('_profile')]
    pieces['config'] = [build_config(sc)]
    roots = {}
    for i in range(3):
        root = bpy.data.objects.new(f'root{i}', None)
        sc.collection.objects.link(root)
        root.matrix_world = Matrix.Scale(BAG_SCALE, 4)   # the gradient is in the root's (bag) units
        mat = gradient_object(f'bag{i}', root, 0.9)
        before = set(sc.collection.objects)
        shopping_bag(sc, root, mat)
        pieces[f'bag{i}'] = [o for o in sc.collection.objects if o not in before]
        roots[f'bag{i}'] = root
    objs = []
    bpy.context.view_layer.update()   # matrix_world must include the offsets set above (the raised U)
    for name, parts in pieces.items():
        for o in parts:
            mw = o.matrix_world.copy()
            o.parent = None
            o.matrix_world = mw
        obj = mesh_of(sc, parts, name)
        if name.startswith('bag'):
            # parts were built at unit size under the root; mesh_of kept world positions (no root scale)
            facing = Euler([math.radians(a) for a in BAG_FACING], 'XYZ').to_matrix().to_4x4()
            obj.data.transform(facing @ Matrix.Scale(BAG_SCALE, 4))
            roots[name].matrix_world = facing @ Matrix.Scale(BAG_SCALE, 4)   # the gradient turns with it
        else:
            loc, rot, scale = PLACES[name]
            m = Matrix.Translation(loc) @ Euler([math.radians(a) for a in rot], 'XYZ').to_matrix().to_4x4() @ Matrix.Scale(scale, 4)
            obj.data.transform(m)
            if name == 'logo':   # the e's gradient follows the e
                ref = bpy.data.objects['e_grad']
                ref.matrix_world = m @ ref.matrix_world
        obj.matrix_world = Matrix()
        objs.append(obj)
    # the black outline of the letters, built from the same curves (no gaps), placed like them
    def place(name):
        loc, rot, scale = PLACES[name]
        return Matrix.Translation(loc) @ Euler([math.radians(a) for a in rot], 'XYZ').to_matrix().to_4x4() @ Matrix.Scale(scale, 4)
    before = set(sc.collection.objects)
    build_logo(sc, outline=OUTLINE_LOGO)
    bpy.context.view_layer.update()
    outline = mesh_of(sc, [o for o in sc.collection.objects if o not in before and o.type == 'CURVE' and not o.name.endswith('_profile')], 'outline')
    outline.data.transform(place('logo'))
    outline.matrix_world = Matrix()
    ol_config = mesh_of(sc, [build_config(sc, outline=OUTLINE_CONFIG)], 'ol_config')
    ol_config.data.transform(place('config'))
    ol_config.matrix_world = Matrix()
    bpy.ops.object.select_all(action='DESELECT')
    outline.select_set(True)
    ol_config.select_set(True)
    bpy.context.view_layer.objects.active = outline
    bpy.ops.object.join()
    for o in list(sc.collection.objects):
        if o.type == 'CURVE':
            bpy.data.objects.remove(o)
    bm = bmesh.new()
    bm.from_mesh(outline.data)
    bmesh.ops.triangulate(bm, faces=bm.faces)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.normal.z < -0.3], context='FACES')
    bm.to_mesh(outline.data)
    bm.free()
    if len(outline.data.polygons) > OUTLINE_TRIS:
        dec = outline.modifiers.new('dec', 'DECIMATE')
        dec.ratio = OUTLINE_TRIS / len(outline.data.polygons)
        bpy.context.view_layer.objects.active = outline
        bpy.ops.object.modifier_apply(modifier='dec')
    # the logo and CONFIG move together: one node (the 3DS HOME menu copes with few animated nodes)
    logo = bpy.data.objects['logo']
    config = bpy.data.objects['config']
    objs = [o for o in objs if o is not config]
    bpy.ops.object.select_all(action='DESELECT')
    logo.select_set(True)
    config.select_set(True)
    bpy.context.view_layer.objects.active = logo
    bpy.ops.object.join()
    # triangles, outward normals; the still pieces lose the faces that never face the viewer
    total = 0
    for o in objs:
        bm = bmesh.new()
        bm.from_mesh(o.data)
        bmesh.ops.triangulate(bm, faces=bm.faces)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        if not o.name.startswith('bag'):
            bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.normal.z < -0.3], context='FACES')
        bm.to_mesh(o.data)
        bm.free()
        total += len(o.data.polygons)
    for o in objs:   # triangle budget per piece: the 3DS takes CGFX files up to 512 KB
        budget = GLB_TRIS['bag' if o.name.startswith('bag') else o.name]
        if len(o.data.polygons) > budget:
            dec = o.modifiers.new('dec', 'DECIMATE')
            dec.ratio = budget / len(o.data.polygons)
            bpy.context.view_layer.objects.active = o
            bpy.ops.object.modifier_apply(modifier='dec')
        for poly in o.data.polygons:
            poly.use_smooth = not o.name.startswith('bag')   # paper bags: flat faces; letters: smooth
    print('triangles', total, '->', sum(len(o.data.polygons) for o in objs))
    # one UV atlas, colours only (the 3DS does the lighting)
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=math.radians(60), island_margin=0.01, scale_to_bounds=True)
    bpy.ops.object.mode_set(mode='OBJECT')
    img = bpy.data.images.new('atlas', 512, 512, alpha=False)
    for o in objs:
        for m in o.data.materials:
            node = m.node_tree.nodes.new('ShaderNodeTexImage')
            node.image = img
            m.node_tree.nodes.active = node
    sc.render.engine = 'CYCLES'
    sc.cycles.samples = 4
    sc.cycles.device = 'CPU'
    sc.render.bake.use_pass_direct = sc.render.bake.use_pass_indirect = False
    sc.render.bake.use_pass_color = True
    sc.render.bake.margin = 4
    bpy.ops.object.bake(type='DIFFUSE')
    img.filepath_raw = os.path.join(OUT, 'atlas_color_512.png')   # save the bake first (a copy of an
    img.file_format = 'PNG'                                          # unsaved image loses it)
    img.save()
    small = bpy.data.images.load(img.filepath_raw)
    small.scale(256, 256)
    small.name = 'atlas_color'
    small.filepath_raw = os.path.join(OUT, 'atlas_color.png')
    small.save()
    # one plain material with the atlas for everything
    mat = bpy.data.materials.new('mt_banner')
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes['Principled BSDF']
    bsdf.inputs['Roughness'].default_value = 0.45
    mat.use_backface_culling = True   # single-sided: pycgfx doubles the geometry of double-sided materials
    tex = nt.nodes.new('ShaderNodeTexImage')
    tex.image = small
    nt.links.new(tex.outputs['Color'], bsdf.inputs['Base Color'])
    for o in objs:
        o.data.materials.clear()
        o.data.materials.append(mat)
    shadow_mat = material('mt_shadow', (0, 0, 0))   # art/make_cgfx.py makes it translucent black
    for i in range(3):
        add_shadow(bpy.data.objects[f'bag{i}'], shadow_mat)
    bpy.ops.object.select_all(action='DESELECT')   # the outline joins the logo's node
    outline.select_set(True)
    logo.select_set(True)
    bpy.context.view_layer.objects.active = logo
    bpy.ops.object.join()
    # The HOME menu spins every banner one turn per 10 s about the vertical axis (Pokemon Y counters it
    # with its y_autorotate bone). Every animated node here turns the other way at the same rate about
    # that axis, so on screen the logo stays put and the bags fly exactly as authored.
    from mathutils import Quaternion, Vector
    # linear keys: Blender's default (Bezier) eases in and out at the first and last key, so the bags
    # slowed to a stop at every loop; with linear keys the speed stays even across the loop point
    bpy.context.preferences.edit.keyframe_new_interpolation_type = 'LINEAR'
    frames = int(ORBIT_SECONDS * 60)
    steps = 60

    def key(o, f, pos, rot, phase):
        counter = Quaternion((0, 1, 0), 2 * math.pi * phase)   # against the HOME menu's spin (measured in Azahar)
        o.location = counter @ Vector(pos)
        q = counter @ rot
        if o.get('_q') is not None and Quaternion(o['_q']).dot(q) < 0:
            q.negate()   # keep neighbouring keys on the same side (no flips between them)
        o['_q'] = list(q)
        o.rotation_quaternion = q
        o.keyframe_insert('location', frame=f)
        o.keyframe_insert('rotation_quaternion', frame=f)

    # the bags' flight: an orbit around the logo, each a third of a turn apart, swaying as they go
    for i in range(3):
        o = bpy.data.objects[f'bag{i}']
        o.rotation_mode = 'QUATERNION'
        for step in range(steps + 1):
            t = step / steps
            a = 2 * math.pi * (t + i / 3)
            pos = (ORBIT_CENTRE[0] + ORBIT_RADIUS[0] * math.sin(a),
                   ORBIT_CENTRE[1],     # level flight: the shadow below keeps its distance
                   ORBIT_CENTRE[2] + ORBIT_RADIUS[1] * math.cos(a))
            # only a sway about the vertical (two per loop): the shadow, part of the bag's node, stays right
            rot = Quaternion((0, 1, 0), math.radians(BAG_SWAY) * math.sin(4 * math.pi * t + 2 * i))
            key(o, step * frames // steps, pos, rot, t)
    # the logo (with CONFIG) does not turn: it only rises and sinks, slowly and softly
    logo.rotation_mode = 'QUATERNION'
    for step in range(steps + 1):
        t = step / steps
        key(logo, step * frames // steps, (0.0, LOGO_BOB * math.sin(2 * math.pi * t), 0.0), Quaternion(), t)
    for o in [logo] + [bpy.data.objects[f'bag{i}'] for i in range(3)]:
        if '_q' in o:
            del o['_q']
    sc.frame_start, sc.frame_end = 0, frames   # time 0 to 10 s: the loop has no gap
    # export: the pieces only (no lights, cameras or empties)
    for o in list(sc.objects):
        if o not in objs:
            bpy.data.objects.remove(o)
    bpy.ops.export_scene.gltf(filepath=GLB, export_format='GLB', export_animations=True,
                              export_force_sampling=True, export_frame_step=5, export_yup=False, export_apply=True)
    print('wrote banner.glb')


if __name__ == '__main__':
    which = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else ['glb']
    if 'logo' in which: logo()
    if 'config' in which: config_text()
    if 'bags' in which: bags()
    if 'glb' in which: banner_glb()
