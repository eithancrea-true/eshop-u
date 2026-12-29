"""Makes a HOME menu theme's body (before LZ11): pictures that stay still or go round as you move, and the menu's colours.

theme.json may have:
  "scroll": "slow" or "fast"    then top_wide.png and bottom_wide.png (1008x240, the right edge continues at the left one)
  "colors": {"dark", "main", "light", "text", "paper"}    "#rrggbb" each: the menu's own colours come from these

Layout after 3DS-Theme-Editor (usagirei, MIT).
"""
import os
import struct

WIDE = 1008
FAST, STILL, SLOW = 0, 1, 3


def rgb(text):
    return tuple(int(text[i:i + 2], 16) for i in (1, 3, 5))


def mix(a, b, part):
    return tuple(round(x + (y - x) * part) for x, y in zip(a, b))


def color_blocks(colors):
    """[(where its switch is, [where each block's address goes], [blocks])]"""
    dark, main, light, text, paper = (rgb(colors[k]) for k in ('dark', 'main', 'light', 'text', 'paper'))
    black, clear = mix(dark, (0, 0, 0), .45), lambda c, a=0x80: (*c, a)
    def make(*parts):
        return b''.join(struct.pack('<f', p) if isinstance(p, float) else bytes(p) for p in parts)
    def button(d, m, l, ink):
        return make(0., d, m, l, clear(black), l, d, ink, ink, (0, 0, 0))
    return [(0x2C, [0x30], [make(dark, main, light, light)]),                                       # cursor
            (0x34, [0x38], [make(dark, main, light, black)]),                                       # folders
            (0x48, [0x4C], [make(mix(paper, dark, .35), paper, (255, 255, 255), clear(black))]),    # programs' frames
            (0x5C, [0x60], [make(dark, main, light, clear(black))]),                                # side buttons
            (0x64, [0x68], [make(dark, text, light)]),                                              # their arrows
            (0x6C, [0x70, 0x74], [button(dark, main, light, text),                                  # Open; Close
                                  button(mix(paper, dark, .35), paper, (255, 255, 255), dark)]),
            (0x78, [0x7C], [make(paper, (255, 255, 255), clear(black), dark)]),                     # the program's name
            (0x90, [0x94], [make(mix(paper, main, .45), mix(paper, main, .2), paper, clear(black))]),   # inside a folder
            (0x98, [0x9C], [button(dark, main, light, text)]),                                      # its back arrow
            (0xA0, [0xA4], [make(dark, main, light, black, text, light, text)]),                    # bottom corners
            (0xA8, [0xAC], [make(main, light, dark, text)]),                                        # top corners
            (0xB0, [0xB4], [make(main, text)])]                                                     # demos' text


def tiled(image, wide):
    """RGB565 in 8x8 tiles, on 512x256 or 1024x256."""
    from PIL import Image
    width = 1024 if wide else 512
    canvas = Image.new('RGB', (width, 256))
    canvas.paste(image.convert('RGB'))
    data = canvas.tobytes()
    plain = [(data[i] >> 3) << 11 | (data[i + 1] >> 2) << 5 | data[i + 2] >> 3 for i in range(0, len(data), 3)]
    order = [((i >> 1 & 1) | (i >> 2 & 2) | (i >> 3 & 4)) * width + ((i & 1) | (i >> 1 & 2) | (i >> 2 & 4)) for i in range(64)]
    out = [plain[ty * width + tx + o] for ty in range(0, 256, 8) for tx in range(0, width, 8) for o in order]
    return struct.pack(f'<{len(out)}H', *out)


def screen(path, name, size, moves):
    from PIL import Image
    image = Image.open(os.path.join(path, name + ('_wide.png' if moves else '.png')))
    if moves and image.size != (WIDE, 240):
        raise ValueError(f'{name}_wide.png has to be {WIDE}x240')
    return tiled(image if moves else image.convert('RGB').resize(size, Image.LANCZOS), moves)


def body(theme):
    moves = {'slow': SLOW, 'fast': FAST}.get(theme.get('scroll'), STILL)
    head, rest = bytearray(0xD0), bytearray()
    def add(data):
        at = len(head) + len(rest)
        rest.extend(data + bytes(-len(data) % 16))
        return at
    struct.pack_into('<I', head, 0, 1)
    for switch, places, blocks in color_blocks(theme['colors']) if theme.get('colors') else ():
        struct.pack_into('<I', head, switch, 1)
        for place, block in zip(places, blocks, strict=True):
            struct.pack_into('<I', head, place, add(block))
    struct.pack_into('<II', head, 0x0C, 3, moves)
    struct.pack_into('<I', head, 0x18, add(screen(theme['path'], 'top', (412, 240), moves != STILL)))
    struct.pack_into('<II', head, 0x20, 3, moves)
    struct.pack_into('<I', head, 0x28, add(screen(theme['path'], 'bottom', (320, 240), moves != STILL)))
    return bytes(head + rest)
