"""eShop-U Config's sounds, made from scratch: romfs/sfx.bin (each one's length, then 16-bit mono at 32000 Hz).
python3 art/make_sfx.py OUT. The order is the one in source/sfx.h."""
import math, random, struct, sys

RATE = 32000
NOTES = {n + str(o): 440 * 2 ** ((i - 9) / 12 + o - 4) for o in range(4, 7)
         for i, n in enumerate(['C', 'Cs', 'D', 'Ds', 'E', 'F', 'Fs', 'G', 'Gs', 'A', 'As', 'B'])}


def voice(f, fade, at=0.0, loud=1.0, to=None, attack=.002, glide=.03):
    """A pure tone, that may slide to another, and how it fades."""
    f, to = NOTES.get(f, f), NOTES.get(to, to)

    def s(t):
        t -= at
        if t < 0:
            return 0
        turns = f * t if to is None else to * t + (f - to) * glide * (1 - math.exp(-t / glide))
        return loud * min(1, t / attack) * math.exp(-t / fade) * math.sin(math.tau * turns)
    return s


def soft(f, fade, at=0.0, loud=1.0):
    """A felt hammer: it starts gently, with a little of the octave above."""
    return [voice(f, fade, at, loud, attack=.007), voice(NOTES.get(f, f) * 2, fade * .6, at, loud * .12, attack=.007)]


def air(low, high, secs, loud, q):
    """A page that turns: noise that rises."""
    rnd, state = random.Random(low), [0.0, 0.0]

    def s(t):
        g = 2 * math.sin(math.pi * (low + (high - low) * min(1, t / secs)) / RATE)
        state[0] += g * state[1]
        state[1] += g * (rnd.uniform(-1, 1) - state[0] - state[1] / q)
        return loud * state[1] * math.sin(math.pi * min(1, t / secs)) ** 2
    return s


SOUNDS = [          # name, how loud, seconds, voices
    ('move', .42, .09, soft('E5', .02)),
    ('tick', .20, .04, soft('E6', .008)),
    ('ok', .50, .34, soft('A5', .05, 0, .8) + soft('E6', .085, .07)),
    ('back', .42, .30, soft('E6', .04, 0, .7) + soft('A5', .08, .065)),
    ('page', .45, .26, [air(400, 1900, .24, 1.6, .8)] + soft('A5', .04, .1, .35)),
    ('edge', .45, .12, soft(230, .03)),
    ('pop', .42, .18, [voice('E5', .05, to='A5', attack=.01)]),
    ('good', .50, .85, soft('A5', .1, 0, .7) + soft('Cs6', .1, .09, .8) + soft('E6', .2, .18) + soft('A6', .2, .18, .4)),
    ('bad', .45, .42, soft('C5', .07) + soft('Gs4', .11, .13)),
]


def render(loud, secs, voices):
    n = int(secs * RATE)
    raw = [sum(v(i / RATE) for v in voices) for i in range(n)]
    most, tail = max(map(abs, raw)), int(.3 * n)
    return [int(x / most * loud * 32767 * min(1, (n - 1 - i) / tail)) for i, x in enumerate(raw)]


done = [render(*row[1:]) for row in SOUNDS]
with open(sys.argv[1], 'wb') as f:
    f.write(struct.pack('<%dI' % len(done), *map(len, done)))
    for s in done:
        f.write(struct.pack('<%dh' % len(s), *s))
