"""Make the banner sound of eShop-U Config (the HOME menu plays it when the app is selected).

  python art/jingle.py      (from plugin3ds/app; writes art/banner.wav)

An original ~2.5 s jingle, synthesised here (no samples): a bright rising arpeggio on a soft bell
tone with a warm chord underneath. 16-bit stereo, 32730 Hz (the 3DS DSP rate); the HOME menu allows
up to about 3 seconds.
"""
import math, os, struct, wave

RATE = 32730
LENGTH = 2.6
HERE = os.path.dirname(os.path.abspath(__file__))


def note(n):   # MIDI note number -> Hz
    return 440.0 * 2 ** ((n - 69) / 12)


def bell(t, f, decay):
    """A soft bell: a few harmonics with a quick attack and an exponential tail."""
    if t < 0:
        return 0.0
    env = min(1.0, t / 0.008) * math.exp(-t * decay)
    return env * (math.sin(2 * math.pi * f * t) + 0.35 * math.sin(2 * math.pi * 2 * f * t)
                  + 0.12 * math.sin(2 * math.pi * 3.01 * f * t) + 0.05 * math.sin(2 * math.pi * 4.2 * f * t))


def pad(t, f, start, end):
    """A warm sustained chord tone that fades in and out."""
    if t < start or t > end:
        return 0.0
    u = t - start
    env = min(1.0, u / 0.25) * min(1.0, (end - t) / 0.6)
    return env * (math.sin(2 * math.pi * f * u) + 0.25 * math.sin(2 * math.pi * 2 * f * u + 0.5))


# (start time, MIDI note, pan -1..1): C major add9 arpeggio up to the high G, then a sparkle
MELODY = [(0.00, 72, -0.4), (0.11, 76, -0.2), (0.22, 79, 0.0), (0.33, 84, 0.2), (0.44, 86, 0.3),
          (0.62, 88, 0.1), (0.80, 91, 0.0), (0.80, 84, -0.1)]
SPARKLE = [(1.05, 96, 0.5), (1.13, 100, -0.5), (1.21, 103, 0.4)]
CHORD = [48, 55, 64, 67]   # C3 G3 E4 G4


def main():
    frames = bytearray()
    n = int(RATE * LENGTH)
    for i in range(n):
        t = i / RATE
        left = right = 0.0
        for start, m, p in MELODY:
            v = 0.30 * bell(t - start, note(m), 3.2)
            left += v * (1 - p) / 2 * 2 ** 0.5
            right += v * (1 + p) / 2 * 2 ** 0.5
        for start, m, p in SPARKLE:
            v = 0.12 * bell(t - start, note(m), 6.0)
            left += v * (1 - p) / 2 * 2 ** 0.5
            right += v * (1 + p) / 2 * 2 ** 0.5
        c = sum(0.07 * pad(t, note(m), 0.05, LENGTH) for m in CHORD)
        left += c
        right += c
        fade = min(1.0, (LENGTH - t) / 0.15)
        for v in (left, right):
            frames += struct.pack('<h', int(max(-1.0, min(1.0, v * fade * 0.8)) * 32000))
    out = os.path.join(HERE, 'banner.wav')
    with wave.open(out, 'wb') as w:
        w.setnchannels(2)
        w.setsampwidth(2)
        w.setframerate(RATE)
        w.writeframes(bytes(frames))
    print('wrote', out, f'({LENGTH} s)')


if __name__ == '__main__':
    main()
