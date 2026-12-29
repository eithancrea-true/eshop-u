#!/usr/bin/env python3
"""Package what a Nintendo 3DS server needs, with its guide: dist/eshop-u-3ds-server-v<version>.zip

    python scripts/package_server_3ds.py

Build first: plugin3ds/app/build.sh (plugin and app) and plugin3ds/themes/build.sh (eShop-U Temas).
Only files that git tracks go in, plus those builds: no keys, no consoles' data, no catalogue (the guide's step 3 gets it).
"""
import json
import re
import subprocess
import sys
import zipfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from package_server import OUTPUT_DIR, ROOT, plugin_version

FILES = {"LICENSE", "CHANGELOG.md", "docs/3DS.md", "docs/OWN_SERVER.md", "docs/OWN_SERVER_3DS.md", "docs/screenshots/qr-eshopu-config.png",
         "plugin3ds/README.md", "plugin3ds/app/README.md", "plugin3ds/app/cia/base.bin", "plugin3ds/Includes/eshopu_config.h",
         "plugin3ds/Includes/eshopu_moved.h", "plugin3ds/app/source/patches.c"}      # the last three: the guides link to them
FOLDERS = ("server/", "plugin3ds/tools/", "plugin3ds/nzone/", "plugin3ds/deploy/", "plugin3ds/badge/reclawed/")
BUILT = ("plugin3ds/plugin3ds-release.3gx", "plugin3ds/app/eshopu-config.cia", "plugin3ds/app/eshopu-config.version",
         "plugin3ds/themes/eshopu-temas.3dsx")
STORE = {"title": "eShop-U", "balance": "$0.00", "featured": [], "sections": [], "items": [], "news": [], "items3ds": []}
README = """# eShop-U server for Nintendo 3DS, v%s

Your own store for the Nintendo eShop of a 3DS. **Start with the guide: [docs/OWN_SERVER_3DS.md](docs/OWN_SERVER_3DS.md).**

- You need Python 3 with Pillow (`pip install pillow`) and `openssl` (included with Git for Windows).
- Run the guide's commands from this folder.
- The plugin and eShop-U Config are already here: your server offers their updates.
- This package is only for the 3DS. For a Wii U store, download `eshop-u-server-v%s.zip`.

Project, source code and new versions: https://github.com/eithancrea-true/eshop-u
"""


def main():
    version = plugin_version()
    app = (ROOT / "plugin3ds/app/eshopu-config.version").read_text().strip()
    if app != version:
        raise SystemExit("eShop-U Config is %s and the release %s: build it again" % (app, version))
    tracked = subprocess.run(["git", "ls-files"], cwd=ROOT, check=True, capture_output=True, text=True).stdout.splitlines()
    rels = sorted({f for f in tracked if f in FILES or f.startswith(FOLDERS)} | set(BUILT))
    private = [f for f in rels if re.search(r"\.(pem|key|log)$|spotpass|dev_data|global_admin", f)]
    if private:
        raise SystemExit("private files: " + ", ".join(private))
    OUTPUT_DIR.mkdir(exist_ok=True)
    root = "eshop-u-3ds-server-v" + version
    output = OUTPUT_DIR / (root + ".zip")
    with zipfile.ZipFile(output, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=6) as archive:
        def add(rel, data):
            info = zipfile.ZipInfo(root + "/" + rel, (2026, 1, 1, 0, 0, 0))
            info.compress_type = zipfile.ZIP_DEFLATED
            info.external_attr = (0o755 if rel.endswith(".sh") else 0o644) << 16
            archive.writestr(info, data)
        for rel in rels:
            data = (ROOT / rel).read_bytes()
            add(rel, data.replace(b"\r\n", b"\n") if rel.endswith(".sh") else data)
        add("README.md", (README % (version, version)).encode())
        add("shop/catalog.json", (json.dumps(STORE, indent=2) + "\n").encode())
        add("shop/files/.gitkeep", b"")
        add("shop/img/.gitkeep", b"")
    print("Created %s (%d files, %d bytes)" % (output.relative_to(ROOT), len(rels) + 4, output.stat().st_size))


if __name__ == "__main__":
    main()
