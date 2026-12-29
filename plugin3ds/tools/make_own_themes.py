"""Draw eShop-U's own HOME menu themes into tools/themes/ (pictures made here from plain shapes, nobody else's art).

    python make_own_themes.py        (themes that are already there are left alone)
"""
import math
import os
import random

from PIL import Image, ImageDraw

import themes3ds

K = 3           # drawn larger, then scaled down: smooth edges
W, H = 400 * K, 240 * K
WIDE = 1008     # a background that goes round


def sky(*stops):
    image = Image.new('RGB', (1, H))
    for y in range(H):
        at = y / (H - 1) * (len(stops) - 1)
        n = min(int(at), len(stops) - 2)
        image.putpixel((0, y), tuple(round(a + (b - a) * (at - n)) for a, b in zip(stops[n], stops[n + 1])))
    return image.resize((W, H))


def wave(draw, color, height, size, turns, shift):
    line = [(x, height * K + size * K * math.sin(x / W * turns * math.tau + shift)) for x in range(0, W + 8, 8)]
    draw.polygon([(0, H), *line, (W, H)], fill=color)


def ridge(draw, rnd, color, height, rough):
    points = [(x, (height + rnd.uniform(-rough, rough)) * K) for x in range(0, W + 1, W // 9)]
    draw.polygon([(0, H), *points, (W, H)], fill=color)


def sea(top):
    image = sky((255, 214, 165), (255, 170, 150), (120, 190, 215))
    draw = ImageDraw.Draw(image)
    if top:
        draw.ellipse((W // 2 - 42 * K, 60 * K, W // 2 + 42 * K, 144 * K), fill=(255, 244, 214))
    base = 130 if top else 40
    for n, color in enumerate([(92, 180, 205), (58, 150, 190), (32, 118, 168), (18, 86, 138)]):
        wave(draw, color, base + n * (28 if top else 50), 7 + n, 1.6 + n * .5, n * 1.9)
    return image


def mountains(top):
    rnd = random.Random(7 + top)
    image = sky((64, 70, 140), (196, 120, 160), (255, 190, 140)) if top else sky((58, 92, 110), (22, 48, 66))
    draw = ImageDraw.Draw(image)
    if top:
        draw.ellipse((285 * K, 34 * K, 325 * K, 74 * K), fill=(255, 240, 214))
    for n, color in enumerate([(120, 104, 160), (84, 86, 142), (54, 72, 112), (30, 56, 78)]):
        ridge(draw, rnd, color, (120 if top else 30) + n * (28 if top else 54), 24 - n * 3)
    return image


def retro(top):
    image = sky((26, 10, 60), (96, 24, 120), (240, 80, 130)) if top else sky((40, 10, 74), (16, 6, 40))
    draw = ImageDraw.Draw(image)
    level = 160 * K if top else 0
    if top:
        sun, shape = sky((255, 214, 90), (255, 214, 90), (255, 90, 170), (255, 90, 170)), Image.new('L', (W, H))
        cut = ImageDraw.Draw(shape)
        cut.ellipse((W // 2 - 58 * K, 60 * K, W // 2 + 58 * K, 176 * K), fill=255)
        for n in range(7):          # the gaps grow downwards
            cut.rectangle((0, (98 + n * 10) * K, W, (98 + n * 10 + 1.5 + n * .7) * K), fill=0)
        image.paste(sun, (0, 0), shape)
        draw.rectangle((0, level, W, H), fill=(28, 8, 58))
    for n in range(-14, 15):
        draw.line((W // 2 + n * 26 * K, level, W // 2 + n * (90 if top else 40) * K, H), fill=(255, 90, 200), width=K)
    for n in range(9):
        y = level + (H - level) * (n / 8) ** 1.8
        draw.line((0, y, W, y), fill=(90, 220, 255), width=K)
    return image


def forest(top):
    rnd = random.Random(20 + top)
    image = sky((200, 232, 214), (150, 208, 186)) if top else sky((70, 130, 110), (40, 92, 80))
    draw = ImageDraw.Draw(image)
    for n, color in enumerate([(134, 192, 164), (84, 156, 126), (44, 114, 92), (22, 78, 66)]):
        base, tall = (150 if top else 90) + n * (30 if top else 50), 50 + n * 10
        x = -20
        while x < 420:
            high = tall * rnd.uniform(.7, 1.15)
            for part in range(3):
                y, wide = base - high + part * high * .27, high * (.17 + part * .09)
                draw.polygon([(x * K, y * K), ((x - wide) * K, (y + high * .46) * K), ((x + wide) * K, (y + high * .46) * K)], fill=color)
            x += rnd.uniform(16, 30) + n * 3
        draw.rectangle((0, base * K, W, H), fill=color)
    return image


def candy(top):
    image = Image.new('RGB', (W, H), (255, 232, 240))
    draw = ImageDraw.Draw(image)
    for n in range(-12, 24):
        x = n * 44 * K
        draw.polygon([(x, 0), (x + 22 * K, 0), (x + 22 * K - H, H), (x - H, H)], fill=(255, 214, 228))
    if top:
        rnd = random.Random(5)
        for n in range(26):
            x, y, r = (n % 9) * 48 + rnd.uniform(-8, 8), (n // 9) * 90 + 28 + rnd.uniform(-14, 14), rnd.uniform(9, 17)
            color = [(255, 120, 150), (110, 200, 220), (255, 196, 90), (170, 140, 230)][n % 4]
            draw.ellipse(((x - r) * K, (y - r) * K, (x + r) * K, (y + r) * K), fill=color)
            draw.ellipse(((x - r * .5) * K, (y - r * .6) * K, (x - r * .1) * K, (y - r * .2) * K), fill='white')
    return image


def tiles(top):
    rnd = random.Random(31 + top)
    image = Image.new('RGB', (W, H))
    draw = ImageDraw.Draw(image)
    colors = [(24, 58, 92), (30, 82, 120), (40, 112, 146), (62, 146, 168), (240, 176, 82)]
    for y in range(6):
        for x in range(10):
            a, b = rnd.choice(colors[:3]), rnd.choices(colors[1:], (5, 4, 3, 1 if top else 0))[0]
            box = (x * 40 * K, y * 40 * K, (x + 1) * 40 * K, (y + 1) * 40 * K)
            draw.rectangle(box, fill=a)
            corners = [(box[0], box[1]), (box[2], box[1]), (box[2], box[3]), (box[0], box[3])]
            corners.pop(rnd.randrange(4))
            draw.polygon(corners, fill=b)
    return image


def space(top):
    rnd = random.Random(41 + top)
    image = sky((12, 8, 40), (38, 18, 84), (70, 32, 110)) if top else sky((38, 18, 84), (14, 8, 44))
    draw = ImageDraw.Draw(image)
    for n in range(150):
        x, y, r = rnd.uniform(0, 400), rnd.uniform(0, 240), rnd.choice([.5, .6, .8, 1.3])
        draw.ellipse(((x - r) * K, (y - r) * K, (x + r) * K, (y + r) * K), fill=rnd.choice(['white', (255, 226, 180), (190, 210, 255)]))
    def ball(x, y, r, light, dark):
        shape, shade = Image.new('L', (W, H)), Image.new('RGB', (W, H), dark)
        ImageDraw.Draw(shape).ellipse(((x - r) * K, (y - r) * K, (x + r) * K, (y + r) * K), fill=255)
        ImageDraw.Draw(shade).ellipse(((x - r * 1.35) * K, (y - r * 1.3) * K, (x + r * .65) * K, (y + r * .7) * K), fill=light)
        image.paste(shade, (0, 0), shape)
    if top:
        ball(120, 125, 40, (255, 176, 104), (222, 118, 82))
        ring = Image.new('L', (W, H))
        pen = ImageDraw.Draw(ring)
        pen.ellipse((46 * K, 106 * K, 194 * K, 146 * K), outline=255, width=6 * K)
        pen.rectangle((80 * K, 100 * K, 160 * K, 124 * K), fill=0)      # it passes behind the planet
        image.paste((255, 224, 170), (0, 0), ring)
        ball(306, 78, 22, (120, 214, 220), (60, 150, 184))
        ball(262, 188, 9, (244, 150, 190), (200, 96, 150))
    else:
        ball(330, 236, 70, (112, 84, 180), (74, 50, 140))
    return image


def city(top):
    rnd = random.Random(52 + top)
    image = sky((18, 24, 66), (62, 48, 112), (226, 120, 120)) if top else sky((30, 34, 78), (12, 14, 38))
    draw = ImageDraw.Draw(image)
    if top:
        draw.ellipse((300 * K, 28 * K, 340 * K, 68 * K), fill=(255, 238, 205))
    for n, (color, light) in enumerate([((70, 58, 118), None), ((40, 40, 88), (255, 206, 120)), ((20, 22, 54), (255, 224, 150))]):
        x = -10
        while x < 400:
            wide, high = rnd.randint(26, 46), rnd.randint(46, 104) - n * 14
            y = (160 if top else 96) + n * (24 if top else 52) - high * (.8 if top else .5)
            draw.rectangle((x * K, y * K, (x + wide) * K, H), fill=color)
            for wy in range(int(y) + 7, 240, 11) if light else ():
                for wx in range(x + 5, x + wide - 6, 9):
                    if rnd.random() < (.42 if top else .2):
                        draw.rectangle((wx * K, wy * K, (wx + 4) * K, (wy + 5) * K), fill=light)
            x += wide + rnd.choice([0, 0, 5])
    return image


def dunes(top):
    image = sky((255, 170, 96), (255, 206, 130), (255, 232, 180)) if top else sky((236, 160, 92), (206, 116, 66))
    draw = ImageDraw.Draw(image)
    if top:
        draw.ellipse((78 * K, 38 * K, 138 * K, 98 * K), fill=(255, 248, 220))
    base = 138 if top else 36
    for n, color in enumerate([(240, 170, 98), (226, 142, 78), (206, 114, 62), (176, 86, 52)]):
        wave(draw, color, base + n * (26 if top else 52), 13 - n, .8 + n * .27, 1 + n * 2.1)
    if top:
        def arm(x0, y0, x1, y1, r):
            draw.rounded_rectangle(((x0 - r) * K, (y0 - r) * K, (x1 + r) * K, (y1 + r) * K), r * K, fill=(56, 110, 84))
        arm(318, 116, 318, 196, 9)
        arm(294, 140, 294, 158, 5)
        arm(294, 158, 318, 158, 5)
        arm(342, 128, 342, 148, 5)
        arm(318, 148, 342, 148, 5)
    return image


def blossom(top):
    rnd = random.Random(63 + top)
    image = sky((196, 226, 246), (244, 226, 240), (255, 214, 228)) if top else sky((255, 222, 234), (246, 190, 212))
    draw = ImageDraw.Draw(image)
    def flower(x, y, r, color):
        for n in range(5):
            a = n * math.tau / 5 + r
            px, py = x + math.cos(a) * r * .75, y + math.sin(a) * r * .75
            draw.ellipse(((px - r * .62) * K, (py - r * .62) * K, (px + r * .62) * K, (py + r * .62) * K), fill=color)
        draw.ellipse(((x - r * .3) * K, (y - r * .3) * K, (x + r * .3) * K, (y + r * .3) * K), fill=(255, 226, 150))
    if top:
        points = [(400 - n * 16, 26 + 34 * math.sin(n * .22) + n * 2.2) for n in range(18)]
        for n, ((x0, y0), (x1, y1)) in enumerate(zip(points, points[1:])):
            draw.line((x0 * K, y0 * K, x1 * K, y1 * K), fill=(112, 74, 70), width=round((9 - n * .42) * K))
            if n % 4 == 2:
                draw.line((x0 * K, y0 * K, (x0 - 26) * K, (y0 + 30) * K), fill=(112, 74, 70), width=3 * K)
                points.append((x0 - 26, y0 + 30))
        for x, y in points:
            for _ in range(3):
                flower(x + rnd.uniform(-15, 15), y + rnd.uniform(-13, 13), rnd.uniform(6, 10), rnd.choice([(255, 178, 204), (255, 200, 218), (250, 156, 188)]))
    for n in range(34 if top else 22):      # loose petals
        x, y, r = rnd.uniform(0, 400), rnd.uniform(60 if top else 0, 240), rnd.uniform(2.5, 4.5)
        draw.ellipse(((x - r) * K, (y - r * .6) * K, (x + r) * K, (y + r * .6) * K), fill=(252, 170, 198) if top else (255, 206, 222))
    return image


def aurora(top):
    rnd = random.Random(74)
    image = sky((6, 14, 40), (14, 44, 74), (28, 84, 100)) if top else sky((18, 60, 82), (8, 24, 48))
    draw = ImageDraw.Draw(image)
    for n in range(80):
        x, y, r = rnd.uniform(0, 400), rnd.uniform(0, 150), rnd.choice([.5, .7, 1])
        draw.ellipse(((x - r) * K, (y - r) * K, (x + r) * K, (y + r) * K), fill='white')
    if top:
        for color, height, shift in (((70, 240, 170), 104, 0), ((90, 200, 240), 82, 1.7), ((180, 120, 240), 60, 3.1)):
            glow = Image.new('L', (W, H))
            pen = ImageDraw.Draw(glow)
            for x in range(0, W, K):
                at = x / W
                low = height + 20 * math.sin(at * 7 + shift) + 9 * math.sin(at * 17 + shift)
                tall = 46 + 18 * math.sin(at * 23 + shift * 2)
                for s in range(12):
                    pen.rectangle((x, (low - tall * (s + 1) / 12) * K, x + K, (low - tall * s / 12) * K), fill=round(150 * (1 - s / 12) ** 1.4))
            image.paste(Image.new('RGB', (W, H), color), (0, 0), glow)
        draw = ImageDraw.Draw(image)
    snow = [(56, 92, 118), (120, 160, 184), (214, 232, 242)]
    for n, color in enumerate(snow):
        if n < 1:
            ridge(draw, rnd, color, 156 if top else 60, 22)
        else:
            wave(draw, color, (176 if top else 100) + n * (14 if top else 40), 8, 1 + n * .4, n * 2.3)
    for n in range(9 if top else 0):
        x, y, r = 24 + n * 45 + rnd.uniform(-12, 12), 176 + rnd.uniform(-4, 10), rnd.uniform(20, 34)
        for part in range(3):
            draw.polygon([(x * K, (y - r + part * r * .3) * K), ((x - r * (.16 + part * .08)) * K, (y - r * .5 + part * r * .3) * K),
                          ((x + r * (.16 + part * .08)) * K, (y - r * .5 + part * r * .3) * K)], fill=(20, 56, 72))
    return image


def autumn(top):
    rnd = random.Random(85 + top)
    image = sky((255, 236, 206), (250, 214, 170)) if top else sky((244, 200, 150), (226, 164, 112))
    colors = [(214, 84, 48), (236, 134, 50), (246, 182, 72), (170, 62, 46), (150, 118, 60)]
    if not top:
        colors = [(236, 178, 122), (230, 158, 104), (222, 146, 94)]
    for n in range(46 if top else 30):
        r, turn = rnd.uniform(13, 27), rnd.uniform(0, 360)
        size = round(r * 2.6 * K)
        leaf = Image.new('RGBA', (size, size))
        pen, c, u = ImageDraw.Draw(leaf), size / 2, r * K
        color = rnd.choice(colors)
        edge = [(c + u * math.sin(a / 24 * math.tau) * .52 * (1 if a % 2 else .82), c - u * math.cos(a / 24 * math.tau)) for a in range(24)]
        pen.polygon(edge, fill=color)
        vein = tuple(round(v * .8) for v in color)
        pen.line((c, c - u * .8, c, c + u * 1.25), fill=vein, width=K)
        for s in (-.4, 0, .4):
            pen.line((c, c + u * (s + .2), c - u * .3, c + u * (s - .1)), fill=vein, width=K)
            pen.line((c, c + u * (s + .2), c + u * .3, c + u * (s - .1)), fill=vein, width=K)
        leaf = leaf.rotate(turn, Image.BICUBIC, expand=True)
        x, y = rnd.uniform(-10, 410), rnd.uniform(-10, 250)
        if top and 70 < x < 330 and 60 < y < 180:         # the middle stays calmer
            y = rnd.choice([rnd.uniform(-5, 55), rnd.uniform(185, 245)])
        image.paste(leaf, (round(x * K - leaf.width / 2), round(y * K - leaf.height / 2)), leaf)
    return image


def reef(top):
    rnd = random.Random(96 + top)
    image = sky((40, 170, 200), (18, 104, 160), (8, 48, 104)) if top else sky((10, 60, 116), (4, 22, 58))
    beams = Image.new('L', (W, H))
    pen = ImageDraw.Draw(beams)
    for n in range(5):
        x = 30 + n * 84
        pen.polygon([(x * K, 0), ((x + 26) * K, 0), ((x - 10) * K, H), ((x - 84) * K, H)], fill=30)
    image.paste(Image.new('RGB', (W, H), 'white'), (0, 0), beams if top else beams.point(lambda v: v // 3))
    draw = ImageDraw.Draw(image)
    for n in range(26):
        x, y, r = rnd.uniform(0, 400), rnd.uniform(0, 220), rnd.uniform(2, 6)
        draw.ellipse(((x - r) * K, (y - r) * K, (x + r) * K, (y + r) * K), outline=(150, 220, 236) if top else (50, 112, 160), width=K)
    def fish(x, y, r, color, way):
        draw.polygon([((x - way * r * .8) * K, y * K), ((x - way * r * 1.7) * K, (y - r * .6) * K), ((x - way * r * 1.7) * K, (y + r * .6) * K)], fill=color)
        draw.ellipse(((x - r) * K, (y - r * .58) * K, (x + r) * K, (y + r * .58) * K), fill=color)
        draw.ellipse(((x + way * r * .5 - 1.8) * K, (y - r * .2 - 1.8) * K, (x + way * r * .5 + 1.8) * K, (y - r * .2 + 1.8) * K), fill=(20, 30, 50))
    if top:
        for x, y, r, color, way in ((110, 90, 20, (255, 170, 70), 1), (66, 122, 12, (255, 200, 90), 1), (286, 70, 14, (250, 120, 130), -1), (320, 128, 18, (255, 224, 120), -1), (214, 134, 11, (170, 230, 210), 1)):
            fish(x, y, r, color, way)
    for n in range(24):         # sea plants
        x, high = n * 17 + rnd.uniform(-5, 5), rnd.uniform(26, 62)
        color = rnd.choice([(220, 90, 130), (240, 140, 96), (54, 150, 130), (120, 90, 170)] if top else [(20, 74, 110), (30, 58, 112), (18, 90, 112)])
        for s in range(14):
            y, bend = 240 - high * s / 13, 5 * math.sin(s * .6 + n)
            r = 6 - s * .3
            draw.ellipse(((x + bend - r) * K, (y - r) * K, (x + bend + r) * K, (y + r) * K), fill=color)
    return image


def pixels(top):
    """Blocks of 8 pixels: a meadow, clouds and a rainbow."""
    rnd = random.Random(107 + top)
    small = Image.new('RGB', (50, 30), (124, 200, 244) if top else (96, 176, 92))
    draw = ImageDraw.Draw(small)
    if top:
        draw.rectangle((0, 16, 50, 30), fill=(150, 214, 248))
        for n, color in enumerate([(238, 98, 98), (246, 164, 84), (250, 220, 110), (124, 206, 124), (110, 150, 230), (150, 214, 248)]):
            draw.ellipse((9 + n, 5 + n, 41 - n, 37 - n), fill=color)
        for x, y in ((3, 5), (37, 3), (20, 12)):
            draw.rectangle((x + 2, y, x + 7, y + 3), fill='white')
            draw.rectangle((x, y + 1, x + 10, y + 3), fill='white')
        for x in range(50):
            h = 21 + round(1.6 * math.sin(x * .24))
            draw.line((x, h, x, 30), fill=(108, 190, 100))
            draw.point((x, h), fill=(150, 220, 120))
    for n in range(26 if top else 60):
        x, y = rnd.randrange(50), rnd.randrange(24 if top else 0, 30)
        draw.point((x, y), fill=rnd.choice([(84, 162, 84), (84, 162, 84), (250, 220, 110), (250, 150, 170)] if top else [(84, 162, 84), (110, 190, 102)]))
    return small.resize((W, H), Image.NEAREST)


def around(draw_at):
    """Draws the same thing three times: what leaves by one side comes in by the other."""
    for shift in (-WIDE, 0, WIDE):
        draw_at(shift)


def wide_wave(draw, color, height, size, turns, shift):
    line = [(x, height * K + size * K * math.sin(x / (WIDE * K) * turns * math.tau + shift)) for x in range(0, WIDE * K + 8, 8)]
    draw.polygon([(0, H), *line, (WIDE * K, H)], fill=color)


def journey(top):
    """A whole day as you move: dawn, noon, dusk and night over the same hills."""
    rnd = random.Random(118 + top)
    hours = [((255, 176, 150), (255, 226, 178)), ((96, 184, 240), (196, 232, 250)), ((120, 180, 236), (214, 236, 246)),
             ((236, 110, 110), (255, 190, 120)), ((40, 34, 92), (104, 66, 134)), ((16, 20, 58), (44, 48, 104))]
    small = Image.new('RGB', (WIDE, 240))
    px = small.load()
    ground = [(150, 170, 120), (104, 178, 104), (112, 176, 98), (140, 120, 84), (48, 62, 96), (30, 46, 80)]
    def at(x, table):
        n = x / WIDE * len(table)
        a, b, part = table[int(n) % len(table)], table[(int(n) + 1) % len(table)], n % 1
        if isinstance(a[0], tuple):
            return tuple(tuple(u + (v - u) * part for u, v in zip(p, q)) for p, q in zip(a, b))
        return tuple(u + (v - u) * part for u, v in zip(a, b))
    hills = [(150, 13, 4, .3), (174, 11, 6, 2), (200, 9, 7, 4.1)] if top else [(54, 14, 5, 1), (112, 12, 6, 3.3), (176, 10, 8, 5)]
    for x in range(WIDE):
        (high, low), soil = at(x, hours), at(x, ground)
        for y in range(240):
            part = min(1, y / (170 if top else 60))
            px[x, y] = tuple(round(u + (v - u) * part) for u, v in zip(high, low))
        for n, (base, size, turns, shift) in enumerate(hills):
            start = round(base + size * math.sin(x / WIDE * turns * math.tau + shift))
            color = tuple(round(v * (1 - n * .17)) for v in soil)
            for y in range(start, 240):
                px[x, y] = color
    image = small.resize((WIDE * K, H), Image.BICUBIC)
    draw = ImageDraw.Draw(image)
    def dot(x, y, r, color):
        around(lambda s: draw.ellipse(((x + s - r) * K, (y - r) * K, (x + s + r) * K, (y + r) * K), fill=color))
    if top:
        for n in range(60):
            dot(rnd.uniform(690, 985), rnd.uniform(4, 118), rnd.choice([.6, .8, 1.2]), (255, 250, 226))
        dot(252, 52, 24, (255, 246, 190))
        dot(505, 118, 24, (255, 214, 130))
        dot(800, 52, 20, (240, 240, 222))
        dot(809, 46, 17, tuple(image.getpixel((800 * K, 24 * K))))
        for x, y, size in ((60, 60, 1), (180, 92, .8), (330, 50, 1.2), (425, 84, .9)):
            for dx, dy, r in ((-18, 4, 9), (-5, -2, 13), (11, 1, 11), (22, 5, 7)):
                dot(x + dx * size, y + dy * size, r * size, (255, 250, 246))
        for n in range(15):                             # houses and trees along the way
            x, y = 34 + n * 67 + rnd.uniform(-12, 12), 0
            y = 200 + 9 * math.sin(x / WIDE * 7 * math.tau + 4.1) + 3
            night = 590 < x < 1000
            if n % 3 == 1:
                around(lambda s: (draw.rectangle(((x + s - 11) * K, (y - 16) * K, (x + s + 11) * K, (y + 2) * K), fill=(70, 62, 104) if night else (250, 236, 214)),
                                  draw.polygon([((x + s - 15) * K, (y - 16) * K), ((x + s) * K, (y - 29) * K), ((x + s + 15) * K, (y - 16) * K)], fill=(44, 34, 76) if night else (206, 92, 76)),
                                  draw.rectangle(((x + s - 4) * K, (y - 12) * K, (x + s + 3) * K, (y - 5) * K), fill=(255, 220, 130) if night else (120, 170, 200))))
            else:
                r = rnd.uniform(8, 12)
                around(lambda s: draw.rectangle(((x + s - 1.6) * K, (y - 14) * K, (x + s + 1.6) * K, (y + 2) * K), fill=(60, 46, 58)))
                dot(x, y - 17, r, (28, 44, 74) if night else (74, 142, 84))
    else:
        for n in range(90):
            x = rnd.uniform(0, WIDE)
            dot(x, rnd.uniform(78, 236), rnd.uniform(1, 2), (92, 104, 150) if 590 < x < 1000 else rnd.choice([(250, 226, 130), (250, 250, 236), (240, 150, 160)]))
    return image


def bubbles(top):
    """Under the sea, going round: light, bubbles, fish and plants."""
    rnd = random.Random(129 + top)
    image = (sky((70, 206, 214), (24, 134, 178), (10, 66, 122)) if top else sky((14, 84, 140), (6, 36, 84))).resize((WIDE * K, H))
    beams = Image.new('L', (WIDE * K, H))
    pen = ImageDraw.Draw(beams)
    for n in range(12):
        around(lambda s: pen.polygon([((n * 84 + s + 30) * K, 0), ((n * 84 + s + 58) * K, 0), ((n * 84 + s - 20) * K, H), ((n * 84 + s - 84) * K, H)], fill=34 if top else 12))
    image.paste(Image.new('RGB', image.size, 'white'), (0, 0), beams)
    draw = ImageDraw.Draw(image)
    for n, color in enumerate([(16, 92, 146), (12, 74, 124), (8, 54, 100)] if top else [(10, 66, 118), (8, 50, 98), (6, 38, 80)]):
        wide_wave(draw, color, (176 if top else 96) + n * (20 if top else 46), 9, 5 + n * 2, n * 2.2)
    for n in range(64):
        x, y, r = rnd.uniform(0, WIDE), rnd.uniform(8, 226), rnd.uniform(2, 9 if top else 6)
        edge, shine = ((196, 242, 246), 'white') if top else ((60, 130, 176), (110, 170, 204))
        around(lambda s: (draw.ellipse(((x + s - r) * K, (y - r) * K, (x + s + r) * K, (y + r) * K), outline=edge, width=K),
                          draw.ellipse(((x + s - r * .5) * K, (y - r * .55) * K, (x + s - r * .15) * K, (y - r * .2) * K), fill=shine)))
    for n in range(13 if top else 0):
        x, y, r, way = 40 + n * 77 + rnd.uniform(-16, 16), rnd.uniform(48, 158), rnd.uniform(9, 19), rnd.choice([-1, 1])
        color = [(255, 176, 74), (255, 118, 130), (255, 226, 120), (160, 236, 206), (196, 160, 240)][n % 5]
        around(lambda s: (draw.polygon([((x + s - way * r * .8) * K, y * K), ((x + s - way * r * 1.7) * K, (y - r * .6) * K), ((x + s - way * r * 1.7) * K, (y + r * .6) * K)], fill=color),
                          draw.ellipse(((x + s - r) * K, (y - r * .6) * K, (x + s + r) * K, (y + r * .6) * K), fill=color),
                          draw.ellipse(((x + s + way * r * .5 - 1.7) * K, (y - r * .2 - 1.7) * K, (x + s + way * r * .5 + 1.7) * K, (y - r * .2 + 1.7) * K), fill=(16, 30, 60))))
    for n in range(60):
        x, high = n * WIDE / 60 + rnd.uniform(-5, 5), rnd.uniform(20, 56 if top else 34)
        color = rnd.choice([(226, 96, 138), (246, 150, 104), (60, 172, 146), (134, 104, 190)] if top else [(18, 86, 118), (34, 66, 122), (14, 100, 120)])
        for part in range(14):
            y, bend, r = 240 - high * part / 13, 5 * math.sin(part * .6 + n), 6 - part * .3
            around(lambda s: draw.ellipse(((x + bend + s - r) * K, (y - r) * K, (x + bend + s + r) * K, (y + r) * K), fill=color))
    return image


# These go round as you move, and give the menu their own colours (see themebody3ds.py): the part the shop shows starts at "view".
MOVING = [(9000017, 'viaje', 'Un día de viaje', 'El fondo gira contigo: amanece, atardece y se hace de noche. Cambia los colores del menú.', journey, 330,
           {'dark': '#7a3350', 'main': '#d8643c', 'light': '#ffb072', 'text': '#ffffff', 'paper': '#fff0dc'}),
          (9000018, 'burbujas', 'Burbujas', 'Un mar sin fin que se mueve contigo. Cambia los colores del menú.', bubbles, 0,
           {'dark': '#0a4a78', 'main': '#1592b4', 'light': '#7fe0e4', 'text': '#ffffff', 'paper': '#e2f7f8'})]

OWN = [(9000003, 'marea', 'Marea', 'Olas tranquilas al atardecer.', sea),
       (9000004, 'cumbres', 'Cumbres', 'Montañas en capas con la luna saliendo.', mountains),
       (9000005, 'neon', 'Neón', 'Sol a rayas y una rejilla de neón.', retro),
       (9000006, 'bosque', 'Bosque', 'Un pinar con niebla por la mañana.', forest),
       (9000007, 'caramelo', 'Caramelo', 'Rayas y bolas de colores.', candy),
       (9000008, 'mosaico', 'Mosaico', 'Azulejos azules con un toque naranja.', tiles),
       (9000009, 'galaxia', 'Galaxia', 'Planetas y estrellas de colores.', space),
       (9000010, 'ciudad', 'Ciudad', 'Edificios con luces al caer la noche.', city),
       (9000011, 'desierto', 'Desierto', 'Dunas cálidas y un cactus.', dunes),
       (9000012, 'cerezo', 'Cerezo', 'Una rama en flor y pétalos al viento.', blossom),
       (9000013, 'aurora', 'Aurora', 'Luces del norte sobre la nieve.', aurora),
       (9000014, 'otono', 'Otoño', 'Hojas secas en tonos cálidos.', autumn),
       (9000015, 'arrecife', 'Arrecife', 'Peces y corales bajo el mar.', reef),
       (9000016, 'pixeles', 'Píxeles', 'Una pradera con arcoíris hecha de cuadritos.', pixels)]

if __name__ == '__main__':
    used = {t['id'] for t in themes3ds.themes(every=True)}
    for number, folder, name, about, draw in OWN:
        if number in used:
            continue
        path = os.path.join(themes3ds.FOLDER, 'eshopu-' + folder)
        os.makedirs(path, exist_ok=True)
        top = draw(1).resize((400, 240), Image.LANCZOS)
        top.save(os.path.join(path, 'top.png'))
        draw(0).resize((400, 240), Image.LANCZOS).crop((40, 0, 360, 240)).save(os.path.join(path, 'bottom.png'))
        top.crop((80, 0, 320, 240)).resize((48, 48), Image.LANCZOS).save(os.path.join(path, 'icon.png'))
        themes3ds.write_info(path, {'id': number, 'name': name, 'author': 'eShop-U', 'description': about, 'music': ''})
        print('made', name)
    for number, folder, name, about, draw, view, colors in MOVING:
        if number in used:
            continue
        path = os.path.join(themes3ds.FOLDER, 'eshopu-' + folder)
        os.makedirs(path, exist_ok=True)
        top, bottom = (draw(n).resize((WIDE, 240), Image.LANCZOS) for n in (1, 0))
        top.save(os.path.join(path, 'top_wide.png'))
        bottom.save(os.path.join(path, 'bottom_wide.png'))
        top.crop((view, 0, view + 400, 240)).save(os.path.join(path, 'top.png'))
        bottom.crop((view + 40, 0, view + 360, 240)).save(os.path.join(path, 'bottom.png'))
        top.crop((view + 80, 0, view + 320, 240)).resize((48, 48), Image.LANCZOS).save(os.path.join(path, 'icon.png'))
        themes3ds.write_info(path, {'id': number, 'name': name, 'author': 'eShop-U', 'description': about, 'music': '',
                                    'scroll': 'slow', 'colors': colors})
        print('made', name)
