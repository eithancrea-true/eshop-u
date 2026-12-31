"""Special Miis for StreetPass Mii Plaza on the 3DS (golden trousers): what the panel saves and the console receives.

catalog.json "miis3ds": [{id, name, greeting, country, region, color, birthday, female, look, hat, off}, ...]. Shared by the admin
panel and the 3DS server (plugin3ds/tools/miis3ds.py). Only made-up characters or the owner's own, never Nintendo's.
Layout of a Mii: NetPass's server (GPL-3.0, https://gitlab.com/3ds-netpass/netpass-server), src/types/mii.rs.
Numbers of the hats: ctrpass (MIT, https://github.com/finthetechguy/ctrpass), titles/mii-plaza.toml.
"""
import binascii
import hashlib
import secrets
import struct

MOST = 8                    # being sent at the same time
KEEP = 60                   # saved
ENTRY = 8 + 0x60 + 34 + 64 + 64
COLORS = ("red", "orange", "yellow", "lime", "green", "blue", "cyan", "pink", "purple", "brown", "white", "black")
# a face's numbers, in the order of the Mii: name, bits, what it is when not said, the most it can be. "-": unused bits.
FACE = (("height", 8, 64, 127), ("build", 8, 64, 127),
        ("-", 1, 0, 0), ("face", 4, 0, 11), ("skin", 3, 0, 5), ("wrinkles", 4, 0, 11), ("makeup", 4, 0, 11),
        ("hair", 8, 33, 131), ("hair_color", 3, 1, 7), ("flip_hair", 1, 0, 1), ("-", 4, 0, 0),
        ("eyes", 6, 2, 59), ("eye_color", 3, 0, 5), ("eye_size", 4, 4, 7), ("eye_stretch", 3, 3, 6), ("eye_turn", 5, 4, 7),
        ("eye_apart", 4, 2, 12), ("eye_y", 5, 12, 18), ("-", 2, 0, 0),
        ("brows", 5, 6, 23), ("brow_color", 3, 1, 7), ("brow_size", 4, 4, 8), ("brow_stretch", 3, 3, 6), ("-", 1, 0, 0),
        ("brow_turn", 4, 9, 11), ("-", 1, 0, 0), ("brow_apart", 4, 2, 12), ("brow_y", 5, 10, 18), ("-", 2, 0, 0),
        ("nose", 5, 1, 17), ("nose_size", 4, 4, 8), ("nose_y", 5, 9, 18), ("-", 2, 0, 0),
        ("mouth", 6, 33, 35), ("mouth_color", 3, 0, 4), ("mouth_size", 4, 4, 8), ("mouth_stretch", 3, 3, 6), ("mouth_y", 5, 13, 18),
        ("mustache", 3, 0, 5), ("-", 8, 0, 0), ("beard", 3, 0, 5), ("beard_color", 3, 0, 7), ("mustache_size", 4, 4, 8),
        ("mustache_y", 5, 10, 16), ("-", 1, 0, 0),
        ("glasses", 4, 0, 8), ("glasses_color", 3, 0, 5), ("glasses_size", 4, 4, 7), ("glasses_y", 5, 10, 20),
        ("mole", 1, 0, 1), ("mole_size", 4, 4, 8), ("mole_x", 5, 2, 16), ("mole_y", 5, 20, 30), ("-", 1, 0, 0))
LOOK = {n: (normal, most) for n, _, normal, most in FACE if n != "-"}
HATS = [n for n in range(204) if n not in (69, 75, 168, 169)]       # 0: none. The Plaza refuses those four
LEAST = {"brow_y": 3}        # the others start at 0

# eShop-U's own, until the global panel saves others
OURS = [
    {"id": "yu", "name": "Yu", "greeting": "Visit eShop-U!", "country": "eShop-U", "region": "The Shop", "color": "orange", "birthday": [12, 21],
     "look": {"hair": 33, "hair_color": 1, "eyes": 2, "eye_color": 4, "mouth": 14}},
    {"id": "zoni", "name": "Zoni", "greeting": "See you online!", "country": "eShop-U", "region": "eShop-U Zone", "color": "cyan",
     "birthday": [12, 27], "female": True,
     "look": {"hair": 12, "hair_color": 3, "brow_color": 3, "eyes": 4, "eye_color": 5, "eye_turn": 3, "mouth": 33}},
]


def text(s, letters):
    """UTF-16 with at least one zero at the end."""
    b = str(s or "").encode("utf-16-le", "replace")[:(letters - 1) * 2]
    if b and 0xD8 <= b[-1] <= 0xDB:      # half a letter
        b = b[:-2]
    return b.ljust(letters * 2, b"\0")


def clean(q, old=None):
    """What the panel sends, checked. ValueError with a text for the owner."""
    it = {"id": (old or {}).get("id") or secrets.token_hex(6)}
    for key, letters, label in (("name", 10, "Name"), ("greeting", 16, "Message"), ("country", 31, "Country"), ("region", 31, "Region")):
        s = " ".join(str(q.get(key) or "").split())
        if len(s.encode("utf-16-le", "replace")) > letters * 2:
            raise ValueError("%s: up to %d letters." % (label, letters))
        it[key] = s
    if not it["name"]:
        raise ValueError("Name is required.")
    it["color"] = q.get("color") if q.get("color") in COLORS else "orange"
    try:
        month, day = (int(x) for x in q.get("birthday") or (0, 0))
    except (TypeError, ValueError):
        month = day = 0
    if month or day:
        if not (1 <= month <= 12 and 1 <= day <= (31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31)[month - 1]):
            raise ValueError("That birthday does not exist.")
        it["birthday"] = [month, day]
    if q.get("female"):
        it["female"] = True
    if q.get("off"):
        it["off"] = True
    if q.get("hat") is not None:         # without it, the Mii wears the hat of the player who receives it
        if isinstance(q["hat"], bool) or q["hat"] not in HATS:
            raise ValueError("That hat does not exist.")
        it["hat"] = q["hat"]
    look = q.get("look") if isinstance(q.get("look"), dict) else {}
    it["look"] = {}
    for key, (normal, most) in LOOK.items():
        v = look.get(key, normal)
        if isinstance(v, bool) or not isinstance(v, int) or not LEAST.get(key, 0) <= v <= most:
            raise ValueError("Face: %s must be between %d and %d." % (key.replace("_", " "), LEAST.get(key, 0), most))
        it["look"][key] = v
    return it


def pack(it):
    """The 0x60 bytes of a special Mii: with a made-up identity, always the same for the same id."""
    look = it.get("look") or {}
    n = at = 0
    for key, size, normal, most in FACE:
        n |= max(LEAST.get(key, 0), min(int(look.get(key, normal)), most)) << at
        at += size
    face = bytearray(n.to_bytes(26, "little"))
    face[2] |= 1                                                       # not shared
    month, day = it.get("birthday") or (0, 0)
    color = COLORS.index(it["color"]) if it.get("color") in COLORS else 1
    who = hashlib.sha256(b"eshop-u mii " + str(it.get("id") or it["name"]).encode()).digest()
    b = bytes((3, 0, 0, 3 << 4))                                       # version 3; no copies; from a 3DS
    b += who[:8]                                                       # nobody's console
    b += bytes((0x10 | who[8] & 15,)) + who[9:12]                      # the highest bit off: special
    b += bytes((2,)) + who[12:17] + b"\0\0"                            # a network address nobody has
    b += struct.pack("<H", bool(it.get("female")) | month << 1 | day << 5 | color << 10)
    b += text(it["name"], 11)[:20] + face + text("eShop-U", 11)[:20] + b"\0\0"
    return b + struct.pack(">H", binascii.crc_hqx(b, 0))


def unpack(b):
    """The name, face... of a Mii saved by an editor as FFSD (Wii U and 3DS): 96 bytes, or 92 without its check."""
    if len(b) not in (0x5C, 0x60) or b[0] != 3 or len(b) == 0x60 and struct.unpack(">H", b[0x5E:])[0] != binascii.crc_hqx(b[:0x5E], 0):
        raise ValueError("That is not a Wii U or 3DS Mii. In the editor, save it as FFSD.")
    word = struct.unpack_from("<H", b, 0x18)[0]
    n, look = int.from_bytes(b[0x2E:0x48], "little"), {}
    for key, size, _, most in FACE:
        if key != "-":
            look[key] = max(LEAST.get(key, 0), min(n & ((1 << size) - 1), most))
        n >>= size
    return {"name": b[0x1A:0x2E].decode("utf-16-le", "ignore").split("\0")[0], "female": bool(word & 1),
            "birthday": [word >> 1 & 15, word >> 5 & 31], "color": COLORS[min(word >> 10 & 15, 11)], "look": look}


def entry(it):
    """For the console: an id that changes with the Mii (whoever has it gets it again), the Mii and its texts."""
    # the hat plus one goes in the greeting's last letter, always a zero before: plugins older than 1.7.2 clear it
    hat = it["hat"] + 1 if it.get("hat") in HATS else 0
    body = pack(it) + text(it.get("greeting"), 17)[:32] + struct.pack("<H", hat) + text(it.get("country"), 32) + text(it.get("region"), 32)
    return hashlib.sha256(body).digest()[:8] + body


if __name__ == "__main__":
    for x in OURS:
        y = unpack(pack(x))
        assert len(entry(x)) == ENTRY and pack({**clean(y), "id": x["id"]}) == pack(x), x["name"]
    print("ok")
