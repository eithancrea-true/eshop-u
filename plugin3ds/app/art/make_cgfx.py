"""Turn art/render/banner.glb into the HOME menu banner model art/banner.cgfx with pycgfx, softer lit.

  python art/make_cgfx.py <pycgfx folder> [in.glb] [out.cgfx]

pycgfx (github.com/skyfloogle/pycgfx, MIT; needs gltflib and pillow) lights the models with one white
light straight from the camera and no ambient light, so anything not facing the viewer goes almost black.
Here the light comes from the upper left front, weaker, with ambient light and little shine.
"""
import math, os, sys

AMBIENT = 0.55        # light that reaches every face (softens the shadows)
DIFFUSE = 0.55        # the directional light
SHINE = 0.08          # specular strength
SHADOW_ALPHA = 0.063  # each of a shadow's 8 stacked layers (the middle adds up to ~0.4)
LIGHT_FROM = (-0.45, 0.55, 1.0)   # direction the light comes from (left, up, towards the viewer)


def main():
    pycgfx = os.path.abspath(sys.argv[1])
    here = os.path.dirname(os.path.abspath(__file__))
    src = sys.argv[2] if len(sys.argv) > 2 else os.path.join(here, 'render', 'banner.glb')
    dst = sys.argv[3] if len(sys.argv) > 3 else os.path.join(here, 'banner.cgfx')
    sys.path.insert(0, pycgfx)
    import gltflib
    import main as pc
    from cgfx.shared import ColorFloat, Vector3

    # pycgfx turns each rotation key into Euler angles on its own. Past 90 degrees about the vertical axis
    # its formula jumps to the other equivalent triple (x + 180, 180 - y, z + 180), and the 3DS then
    # interpolates a quick flip between two keys. Every animated node here turns a full circle (against
    # the HOME menu's spin), so pick, of the two triples, the one closest to the previous key.
    plain = pc.quat_to_euler
    last = [None]

    def near(a, ref):
        while a < ref - math.pi:
            a += 2 * math.pi
        while a > ref + math.pi:
            a -= 2 * math.pi
        return a

    def quat_to_euler(x, y, z, w):
        e = plain(x, y, z, w)
        options = [(e.x, e.y, e.z), (e.x + math.pi, math.pi - e.y, e.z + math.pi)]
        if last[0] is not None:
            options = [tuple(near(a, r) for a, r in zip(o, last[0])) for o in options]
            best = min(options, key=lambda o: sum((a - r) ** 2 for a, r in zip(o, last[0])))
        else:
            best = options[0]
        last[0] = best
        return Vector3(*best)

    pc.quat_to_euler = quat_to_euler
    gltf = gltflib.GLTF.load(src, load_file_resources=True)
    cgfx = pc.convert_gltf(gltf)
    n = math.sqrt(sum(c * c for c in LIGHT_FROM))
    for name in cgfx.data.lights:
        light = cgfx.data.lights[name]
        light.ambient = ColorFloat(1, 1, 1, 1)
        light.diffuse = ColorFloat(DIFFUSE, DIFFUSE, DIFFUSE, 1)
        light.position_or_direction = Vector3(*(-c / n for c in LIGHT_FROM))   # where the light points
    for name in cgfx.data.models:
        model = cgfx.data.models[name]
        for m in model.materials:
            mtob = model.materials[m]
            if m == 'mt_shadow':   # the shadows: translucent black, no lighting. Made translucent here and
                # not in the glTF: pycgfx reorders the nodes for translucent materials and the animation broke
                tc = mtob.fragment_shader.texture_combiners
                for k in range(3):
                    tc[k].src_rgb, tc[k].combine_rgb = (0x00E if k == 0 else 0x00F), 0   # constant colour
                    tc[k].src_alpha, tc[k].combine_alpha = (0x00E if k == 0 else 0x00F), 0
                tc[0].constant = pc.ConstantColorSource.Constant0
                mtob.material_color.constant[0] = ColorFloat(0, 0, 0, SHADOW_ALPHA)
                mtob.fragment_shader.alpha_test.enabled = False
                bo = mtob.fragment_operations.blend_operation
                bo.src_color = bo.src_alpha = pc.BlendFunction.SrcAlpha
                bo.dst_color = bo.dst_alpha = pc.BlendFunction.InvSrcAlpha
                mtob.fragment_operations.depth_operation.flags = pc.DepthFlag.TestEnabled   # no depth writes
                continue
            if m == 'mt_outline':   # the outline: pure black, the light changes nothing
                mtob.material_color.ambient = ColorFloat(0, 0, 0, 1)
                mtob.material_color.diffuse = ColorFloat(0, 0, 0, 1)
                mtob.material_color.constant[0] = ColorFloat(0, 0, 0, 1)
                continue
            mtob.material_color.ambient = ColorFloat(AMBIENT, AMBIENT, AMBIENT, 1)
            mtob.material_color.constant[0] = ColorFloat(SHINE, SHINE, SHINE, 1)
    data = pc.write(cgfx)
    with open(dst, 'wb') as f:
        f.write(data)
    print('wrote', dst, len(data), 'bytes')
    if len(data) > 0x80000:
        sys.exit('too big for the HOME menu (512 KB max)')


if __name__ == '__main__':
    main()
