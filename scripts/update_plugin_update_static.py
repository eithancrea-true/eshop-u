#!/usr/bin/env python3
"""Mirror the current plugin into the static default-store updater endpoint."""

import hashlib
import json
import re
import subprocess
from pathlib import Path


ROOT = Path(__file__).resolve().parent.parent
PLUGIN = ROOT / "eshop-u.wps"
SOURCE = ROOT / "src" / "config.h"
UPDATE_DIR = ROOT / "shop" / "__eshopu__" / "plugin-update"
STORE_JS = ROOT / "shop" / "ninja" / "js" / "eshop.js"     # the store page shows the same version as the plugin
MANIFEST = UPDATE_DIR / "index.html"
ASSET = UPDATE_DIR / "file"
ASSET_URL = "/__eshopu__/plugin-update/file"
SIGNING_KEY = ROOT / "keys" / "update-signing.pem"   # private, git-ignored
SIGNATURE = ROOT / "eshop-u.wps.sig"                  # attach to the GitHub release next to eshop-u.wps


def sign(binary):
    """Hex DER ECDSA P-256 signature of the file's SHA-256, checked by the plugin before installing."""
    if not SIGNING_KEY.is_file():
        raise SystemExit("No signing key at keys/update-signing.pem: updates can't be published unsigned")
    der = subprocess.run(["openssl", "dgst", "-sha256", "-sign", str(SIGNING_KEY)], input=binary,
                         capture_output=True, check=True).stdout
    pub = subprocess.run(["openssl", "ec", "-in", str(SIGNING_KEY), "-pubout"], capture_output=True, check=True).stdout
    tmp_sig, tmp_pub = ROOT / "keys" / ".check.sig", ROOT / "keys" / ".check.pub"
    tmp_sig.write_bytes(der)
    tmp_pub.write_bytes(pub)
    try:
        subprocess.run(["openssl", "dgst", "-sha256", "-verify", str(tmp_pub), "-signature", str(tmp_sig)],
                       input=binary, capture_output=True, check=True)
    finally:
        tmp_sig.unlink()
        tmp_pub.unlink()
    return der.hex()


def main():
    source = SOURCE.read_text(encoding="utf-8")
    version = re.search(r'#define ESHOPU_VERSION "(v?[0-9]+(?:\.[0-9]+){1,3})"', source)
    if not version:
        raise SystemExit("Could not read ESHOPU_VERSION from src/config.h")
    if not PLUGIN.is_file():
        raise SystemExit("Build the plugin first; eshop-u.wps is missing")

    binary = PLUGIN.read_bytes()
    digest = hashlib.sha256(binary).hexdigest()
    signature = sign(binary)
    UPDATE_DIR.mkdir(parents=True, exist_ok=True)
    ASSET.write_bytes(binary)
    SIGNATURE.write_text(signature + "\n", encoding="utf-8")
    data = {
        "ok": 1,
        "version": "v" + version.group(1).lstrip("v"),
        "size": len(binary),
        "sha256": digest,
        "url": ASSET_URL,
        "sig": signature,
    }
    MANIFEST.write_text(json.dumps(data, separators=(",", ":")) + "\n", encoding="utf-8")
    js = STORE_JS.read_text(encoding="utf-8")
    synced = re.sub(r"var VERSION = '[0-9.]+';", "var VERSION = '%s';" % version.group(1).lstrip("v"), js, count=1)
    if synced != js:
        STORE_JS.write_text(synced, encoding="utf-8", newline="\n")
    print("Static updater: %s (%d bytes, sha256 %s, signed)" % (data["version"], len(binary), digest))


if __name__ == "__main__":
    main()
