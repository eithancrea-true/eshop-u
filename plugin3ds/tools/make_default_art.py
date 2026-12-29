"""Draw the pictures of a 3DS program that has none of its own: no_icon.jpg (48x48) and no_banner.jpg (400x240), in tools/mock/i/.

    python tools/make_default_art.py

Neutral on purpose: a plain box in greys, without words, colours or logos, so that nobody takes it for the program's own.
"""
import os
from PIL import Image, ImageDraw, ImageFilter

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'mock', 'i')
K = 8


def box(size, light):
    """A closed box seen from a corner, size x size."""
    im = Image.new('RGBA', (size, size), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    p = lambda x, y: (size * x, size * y)
    top, left, right, mid, low = p(.5, .06), p(.09, .28), p(.91, .28), p(.5, .5), p(.5, .95)
    a, b, c = light
    d.polygon([top, right, mid, left], fill=a)
    d.polygon([left, mid, low, p(.09, .72)], fill=b)
    d.polygon([right, mid, low, p(.91, .72)], fill=c)
    d.polygon([p(.295, .17), p(.705, .39), p(.705, .56), p(.6, .618), p(.6, .445), p(.19, .225)], fill=(255, 255, 255, 235))
    return im


def draw(w, h, side, name):
    W, H, S = w * K, h * K, int(side * K)
    v = Image.linear_gradient('L').resize((W, H))
    im = Image.composite(Image.new('RGB', (W, H), (205, 209, 214)), Image.new('RGB', (W, H), (240, 242, 244)), v).convert('RGBA')
    x, y = (W - S) // 2, (H - S) // 2
    shade = Image.new('L', (W, H), 0)
    ImageDraw.Draw(shade).ellipse((x + S * .02, y + S * .74, x + S * .98, y + S * 1.04), fill=90)
    shade = shade.filter(ImageFilter.GaussianBlur(S * .05))
    im.paste((90, 96, 104), (0, 0), shade)
    im.alpha_composite(box(S, ((186, 192, 199), (150, 157, 166), (124, 131, 141))), (x, y))
    im.convert('RGB').resize((w, h), Image.LANCZOS).save(os.path.join(OUT, name), 'JPEG', quality=92)


if __name__ == '__main__':
    draw(48, 48, 36, 'no_icon.jpg')
    draw(400, 240, 112, 'no_banner.jpg')
