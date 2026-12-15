"""Write the Nintendo 3DS catalogue the Wii U store shows (acquire and review only, no downloads).

The source is Universal-DB (https://db.universal-team.net), the same one the 3DS store reads. The Wii U
browser can't open other sites, so the store reads this trimmed copy from the global site through the
plugin (/__global__/n3ds.json). PCs read Universal-DB live. The filter matches shop/site/3ds.js.

    python scripts/build_3ds_catalog.py OUT.json
"""
import json
import re
import sys
import time
import urllib.request

DB = "https://db.universal-team.net/data/full.json"
SKIP = {"firm", "exploit"}
FILE = re.compile(r"\.(cia|3dsx|3gx|zip|7z|ips|firm|nds|gz|tar|rar|bin)$", re.I)
OTHER = re.compile(r"(windows|win32|win64|linux|macos|osx|vita|switch|psp|android|wii)", re.I)
KEEP = ("slug", "title", "author", "color", "categories", "stars", "updated", "created", "version", "license_name", "source",
        "icon", "avatar", "image")


def files_of(x):
    out = []
    for src in (x.get("downloads"), (x.get("prerelease") or {}).get("downloads"), (x.get("nightly") or {}).get("downloads")):
        for name, f in (src or {}).items():
            if FILE.search(name) and isinstance(f, dict) and str(f.get("url", "")).startswith("https://"):
                out.append((name, f.get("size") or 0))
    mine = [f for f in out if not OTHER.search(f[0])]
    return mine or out


def build(raw):
    items = []
    for x in raw:
        if "3ds" not in [str(s).lower() for s in x.get("systems") or []]:
            continue
        if SKIP & set(x.get("categories") or []):
            continue
        files = files_of(x)
        if not files or not x.get("slug"):
            continue
        it = {k: x[k] for k in KEEP if x.get(k) not in (None, "", [])}
        desc = x.get("long_description") or x.get("description") or ""
        if desc:
            it["description"] = desc[:1500]
        it["size"] = max(f[1] for f in files)
        shots = [s["url"] for s in x.get("screenshots") or [] if isinstance(s, dict) and str(s.get("url", "")).startswith("https://")]
        if shots:
            it["screenshots"] = shots[:6]   # pictures go through the reviews server (/n3img), see reviews/worker.js
        items.append(it)
    return {"v": 1, "at": int(time.time()), "source": "Universal-DB (db.universal-team.net)", "items": items}


def main():
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    req = urllib.request.Request(DB, headers={"User-Agent": "eShop-U catalogue builder"})
    with urllib.request.urlopen(req, timeout=60) as r:
        raw = json.load(r)
    out = build(raw)
    with open(sys.argv[1], "w", encoding="utf-8") as f:
        json.dump(out, f, ensure_ascii=False, separators=(",", ":"))
    print("%d 3DS titles -> %s" % (len(out["items"]), sys.argv[1]))


if __name__ == "__main__":
    main()
