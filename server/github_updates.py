"""Keeps the store's programs up to date from their GitHub releases (Wii U and Nintendo 3DS).

An app of catalog.json can have  "github": {"repo": "owner/name", "asset": "App-*.wuhb", "pre": false}
(set in the admin portal). While the server runs, it asks GitHub about each one every hour. When there is a new
release, its file is downloaded and checked, and takes the place of the old one at the same address
(/files/<name>), so every download gets the new version. If anything is wrong, the old file stays.

What was found last (release, time, error) is in <cache>/github.json, not in the catalog.
GITHUB_TOKEN, optional, raises GitHub's limit of 60 questions an hour.
"""
import fnmatch
import hashlib
import json
import os
import re
import threading
import time
import urllib.error
import urllib.request
import zipfile

import admin
import cia3ds

HOUR = 3600
RETRY = 600                     # after an error
KINDS = {"wiiu": ("items", (".wuhb", ".rpx", ".wps")), "3ds": ("items3ds", (".cia",))}
REPO_RE = re.compile(r"^(?:https?://)?(?:www\.)?github\.com/([A-Za-z0-9-]{1,39})/([A-Za-z0-9._-]{1,100})(?:[/?#].*)?$", re.I)
NAME_RE = re.compile(r"^[A-Za-z0-9-]{1,39}/[A-Za-z0-9._-]{1,100}$")
before_update = None            # hooks of the owner's global panel
after_update = None
busy = threading.Lock()         # one download at a time
state_lock = threading.Lock()


# --------------------------------------------------------------------------- GitHub
def repo_of(link):
    m = REPO_RE.match(str(link).strip())
    name = "%s/%s" % (m.group(1), re.sub(r"\.git$", "", m.group(2))) if m else str(link).strip()
    if not NAME_RE.match(name) or name.endswith(("/.", "/..")):
        raise ValueError("Enter a GitHub address such as https://github.com/owner/program.")
    return name


def ask(path):
    headers = {"Accept": "application/vnd.github+json", "User-Agent": "eShop-U store server"}
    if os.environ.get("GITHUB_TOKEN"):
        headers["Authorization"] = "Bearer " + os.environ["GITHUB_TOKEN"]
    try:
        with urllib.request.urlopen(urllib.request.Request("https://api.github.com/repos/" + path, headers=headers), timeout=20) as r:
            return json.loads(r.read(8 * 1024 * 1024))
    except urllib.error.HTTPError as e:
        if e.code == 404:
            return None
        if e.code in (403, 429):
            raise ValueError("GitHub's hourly limit was reached. It will be tried again later.")
        raise ValueError("GitHub answered HTTP %d." % e.code)
    except (OSError, ValueError) as e:
        raise ValueError("GitHub could not be reached (%s)." % e)


def release_of(repo, pre):
    """The latest stable release or, with pre, the newest one of any kind."""
    if pre:
        rel = next((r for r in ask(repo + "/releases?per_page=10") or [] if not r.get("draft")), None)
    else:
        rel = ask(repo + "/releases/latest")
    if not rel:
        raise ValueError("%s has no %s." % (repo, "releases" if pre else "stable releases (try including pre-releases)"))
    return rel


def version_of(rel):
    tag = str(rel.get("tag_name") or "")
    m = re.search(r"\d+(?:[._]\d+)+[A-Za-z0-9.+-]*", tag)
    ver = re.sub(r"^[vV](?=\d)", "", m.group(0) if m else tag)
    if len(ver) > 20 and m:                                 # 3.2.0-protarium-online-r30-... -> 3.2.0
        ver = re.match(r"\d+(?:[._]\d+)+", ver).group(0)
    return ver[:20]


def pattern_of(name, rel):
    """App-v1.2.3.wuhb -> App-v*.wuhb: the same file in later releases."""
    base = re.sub(r"([\[\]*?])", "?", name)
    ver = version_of(rel)
    for x in (str(rel.get("tag_name") or ""), ver, ver.replace(".", "_"), ver.replace(".", "-")):
        if len(x) > 1 and re.search(r"\d", x) and x in base:
            return base.replace(x, "*")
    return re.sub(r"\d+(?:[._-]\d+)+", "*", base)


def usable(rel, kind):
    """The release's files for this console; a .zip may have the program inside."""
    exts = KINDS[kind][1]
    rows = [a for a in rel.get("assets") or [] if str(a.get("name", "")).lower().endswith(exts)
            and a.get("state", "uploaded") == "uploaded"]
    return rows + [a for a in rel.get("assets") or [] if str(a.get("name", "")).lower().endswith(".zip")
                   and a.get("state", "uploaded") == "uploaded"]


def pick(rel, kind, pattern):
    rows = [a for a in usable(rel, kind) if fnmatch.fnmatchcase(a["name"].lower(), pattern.lower())]
    if len(rows) != 1:
        raise ValueError("Release %s has %s file like %s." % (rel.get("tag_name"), "more than one" if rows else "no", pattern))
    return rows[0]


def download(asset, target):
    """One release file into target; its size and SHA-256 must be the ones GitHub says."""
    url, size = str(asset.get("browser_download_url") or ""), int(asset.get("size") or 0)
    if not url.startswith("https://github.com/"):
        raise ValueError("Unexpected download address.")
    if not 0 < size <= admin.MAX_UPLOAD:
        raise ValueError("The file is too big.")
    sha, got = hashlib.sha256(), 0
    try:
        with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "eShop-U store server"}), timeout=60) as r, \
                open(target, "wb") as f:
            while got <= size:
                part = r.read(256 * 1024)
                if not part:
                    break
                f.write(part)
                sha.update(part)
                got += len(part)
    except OSError as e:
        raise ValueError("The download failed (%s)." % e)
    digest = str(asset.get("digest") or "")
    if got != size or (digest.startswith("sha256:") and digest[7:].lower() != sha.hexdigest()):
        raise ValueError("The download is damaged or incomplete.")


class Choose(ValueError):
    """A .zip with several programs: the owner has to say which one."""
    def __init__(self, names):
        super().__init__("The .zip has several programs: " + ", ".join(names))
        self.names = names


def unzip(path, kind, inner, target):
    """Takes the program out of a release's .zip. inner: pattern of its name, when there are several."""
    try:
        with zipfile.ZipFile(path) as z:
            rows = [i for i in z.infolist() if not i.is_dir() and i.filename.lower().endswith(KINDS[kind][1])]
            if inner:
                rows = [i for i in rows if fnmatch.fnmatchcase(i.filename.lower(), inner.lower())]
            whole = {i.filename.lower()[:-5] for i in rows if i.filename.lower().endswith(".wuhb")}
            rows = [i for i in rows if not (i.filename.lower().endswith(".rpx") and i.filename.lower()[:-4] in whole)]   # same program
            if not rows:
                raise ValueError("The .zip does not have a %s file." % " / ".join(KINDS[kind][1]))
            if len(rows) > 1:
                raise Choose([i.filename for i in rows][:20])
            if rows[0].file_size > admin.MAX_UPLOAD:
                raise ValueError("The file is too big.")
            with z.open(rows[0]) as src, open(target, "wb") as f:
                left = rows[0].file_size
                while left > 0:
                    part = src.read(min(256 * 1024, left))
                    if not part:
                        break
                    f.write(part)
                    left -= len(part)
            return rows[0].filename
    except (zipfile.BadZipFile, RuntimeError, NotImplementedError, OSError) as e:
        raise ValueError("The .zip could not be read (%s)." % e)


def fetch(key, kind, conf, rel):
    """Downloads the program of a release. Returns (temporary file, extension, details)."""
    asset = pick(rel, kind, conf["asset"])
    folder = os.path.join(admin.SHOP, "files")
    os.makedirs(folder, exist_ok=True)
    tmp = os.path.join(folder, "github-%s.part" % key.replace(":", "-"))
    name = asset["name"]
    try:
        if name.lower().endswith(".zip"):
            download(asset, tmp + ".zip.part")
            name = unzip(tmp + ".zip.part", kind, conf.get("inner"), tmp)
        else:
            download(asset, tmp)
        ext = os.path.splitext(name)[1].lower()
        info = {"size": os.path.getsize(tmp), "source": name}
        if ext == ".cia":
            info.update(cia3ds.read(tmp))
        else:
            sha = hashlib.sha256()
            with open(tmp, "rb") as f:
                head = f.read(4)
                f.seek(0)
                for part in iter(lambda: f.read(1024 * 1024), b""):
                    sha.update(part)
            if head != (b"WUHB" if ext == ".wuhb" else b"\x7fELF"):
                raise ValueError("%s is not a Wii U program." % name)
            info["sha256"] = sha.hexdigest()
        return tmp, ext, info
    except Exception:
        remove(tmp)
        raise
    finally:
        remove(tmp + ".zip.part")


def remove(path):
    try:
        os.remove(path)
    except OSError:
        pass


# --------------------------------------------------------------------------- what was found last
def state():
    return admin.read_json(os.path.join(admin.CACHE, "github.json"), {})


def remember(key, **kw):
    with state_lock:
        s = state()
        s[key] = dict(s.get(key) or {}, **kw)
        admin.write_json(os.path.join(admin.CACHE, "github.json"), s)


def stamp(rel, asset):
    return {"tag": str(rel.get("tag_name") or "")[:60], "asset_id": asset.get("id")}


def clean(conf):
    """The "github" settings of an app as they are saved, or None to stop following it."""
    if not isinstance(conf, dict) or not conf.get("repo"):
        return None
    out = {"repo": repo_of(conf["repo"]), "asset": str(conf.get("asset") or "").strip()[:120], "pre": bool(conf.get("pre"))}
    if not out["asset"]:
        raise ValueError("Choose the file to follow.")
    if conf.get("inner"):
        out["inner"] = str(conf["inner"])[:200]
    return out


# --------------------------------------------------------------------------- admin portal
def kind_of(q):
    if q.get("kind") not in KINDS:
        raise ValueError("Invalid console.")
    return q["kind"]


def api_find(q):
    """What a GitHub address has: its latest release's files, and texts to fill in the form."""
    kind, repo = kind_of(q), repo_of(q.get("repo", ""))
    about = ask(repo)
    if not about:
        raise ValueError("That GitHub project does not exist or is private.")
    repo = about["full_name"]
    rel = release_of(repo, bool(q.get("pre")))
    rows = usable(rel, kind)
    if not rows:
        raise ValueError("Release %s has no %s or .zip file." % (rel.get("tag_name"), " / ".join(KINDS[kind][1])))
    lic = (about.get("license") or {}).get("spdx_id") or ""
    return {"ok": 1, "repo": repo, "tag": rel.get("tag_name"), "version": version_of(rel),
            "files": [{"name": a["name"], "size": a["size"], "pattern": pattern_of(a["name"], rel)} for a in rows],
            "about": {"name": about["name"], "publisher": about["owner"]["login"], "description": about.get("description") or "",
                      "license": "" if lic == "NOASSERTION" else lic, "url": about["html_url"]}}


def api_get(q):
    """Downloads the chosen file now, like an upload from the PC. The app is saved afterwards with the form."""
    kind, iid = kind_of(q), str(q.get("id", ""))
    if not admin.ID_RE.match(iid):
        raise ValueError("ID must use lowercase letters, numbers, and hyphens (e.g. my-app).")
    conf, key = clean(q), kind + ":" + iid
    if not conf:
        raise ValueError("Enter the GitHub address.")
    with busy:
        rel = release_of(conf["repo"], conf["pre"])
        try:
            tmp, ext, info = fetch(key, kind, conf, rel)
        except Choose as e:
            return {"ok": 1, "choose": [{"name": n, "pattern": pattern_of(n, rel)} for n in e.names]}
        with admin.lock:
            items = admin.catalog().get(KINDS[kind][0], [])
            old = next((i for i in items if i.get("id") == iid), {})
            twin = next((i for i in items if i is not old and kind == "3ds" and i.get("title_id") == info["title_id"]), None)
            name = file_name(items, old, iid, ext)
            icon = info.pop("icon_png", None)
            if twin or not name:
                remove(tmp)
                raise ValueError("%s already uses this app's title ID." % twin["name"] if twin else "Another app already has a file with that name.")
            put(tmp, name)
            if icon:
                folder = os.path.join(admin.SHOP, "img", iid)
                os.makedirs(folder, exist_ok=True)
                with open(os.path.join(folder, "icon3ds.png"), "wb") as f:
                    f.write(icon)
                info["icon"] = "/img/%s/icon3ds.png" % iid
        remember(key, repo=conf["repo"], checked=int(time.time()), updated=int(time.time()), err="", **stamp(rel, pick(rel, kind, conf["asset"])))
    return dict(info, ok=1, file=name, version=version_of(rel), github=conf)


def current(it):
    return str(it.get("file") or (it.get("download") or {}).get("file") or "")


def file_name(items, old, iid, ext):
    """The app keeps its file name, so its address and the copy on the consoles' SD stay the same."""
    now = current(old)
    if now.lower().endswith(ext):
        return now
    name = iid + ext
    return None if any(current(i).lower() == name for i in items if i is not old) else name


def put(tmp, name):
    try:
        os.replace(tmp, os.path.join(admin.SHOP, "files", name))
    except OSError:         # Windows: a console is downloading the old one right now
        remove(tmp)
        raise ValueError("The file is in use. It will be tried again later.")


# --------------------------------------------------------------------------- following
def followed():
    c = admin.catalog()
    return [(kind, it) for kind, (part, _) in KINDS.items() for it in c.get(part, []) if it.get("github")]


def update(kind, it):
    """Asks about one app; puts the new version in place if there is one. Returns its name and version, or None."""
    key, conf = kind + ":" + it["id"], it["github"]
    rel = release_of(conf["repo"], conf.get("pre"))
    asset = pick(rel, kind, conf["asset"])
    was, now = state().get(key) or {}, stamp(rel, asset)
    if was.get("repo") == conf["repo"] and all(was.get(k) == v for k, v in now.items()):
        remember(key, checked=int(time.time()), err="")
        return None
    tmp, ext, info = fetch(key, kind, conf, rel)
    if before_update:
        before_update()
    with admin.lock:
        c = admin.catalog()
        mine = next((i for i in c.get(KINDS[kind][0], []) if i.get("id") == it["id"]), None)
        if not mine or mine.get("github") != conf:       # edited or removed meanwhile
            remove(tmp)
            return None
        if kind == "3ds" and info["title_id"] != mine.get("title_id"):
            remove(tmp)
            raise ValueError("Release %s has another title ID (%s): it was not installed. Edit the app to accept it." % (now["tag"], info["title_id"]))
        name = file_name(c[KINDS[kind][0]], mine, it["id"], ext)
        if not name:
            remove(tmp)
            raise ValueError("Another app already has a file with that name.")
        same = kind == "wiiu" and (mine.get("download") or {}).get("sha256") == info["sha256"]
        put(tmp, name)
        ver = version_of(rel)
        mine["version"] = ver
        if kind == "3ds":
            mine.update(file=name, size=info["size"], title_version=info["title_version"], updated=time.strftime("%Y-%m-%d"))
        else:
            mine["download"] = {"url": "/files/" + name, "file": name, "dest": "plugins" if ext == ".wps" else "apps",
                                "size": info["size"], "sha256": info["sha256"], "ver": ver}
            mine["size"] = "%.1f MB" % (info["size"] / 1048576.0)
            day = str(rel.get("published_at") or "")[:10].split("-")
            if not same and len(day) == 3:
                mine["release"] = "/".join(reversed(day))
        admin.write_json(admin.CATALOG, c)
    remember(key, repo=conf["repo"], checked=int(time.time()), updated=int(time.time()), err="", **now)
    return None if same else "%s %s" % (mine.get("name") or it["id"], ver)


def check(only=None):
    """Asks about every followed app (or one). Returns the ones updated."""
    done = []
    with busy:
        for kind, it in followed():
            key = kind + ":" + it["id"]
            if only and key != only:
                continue
            try:
                new = update(kind, it)
                if new:
                    done.append(new)
                    print("[github] updated: " + new, flush=True)
            except Exception as e:  # noqa: BLE001 - kept for the panel; the old file stays
                remember(key, checked=int(time.time()), err=str(e)[:300])
                print("[github] %s: %s" % (key, e), flush=True)
        if done and after_update:
            after_update(done)
    return done


def api_check(q):
    only = "%s:%s" % (kind_of(q), q["id"]) if q.get("id") else None
    done = check(only)
    s = state()
    keys = [k + ":" + i["id"] for k, i in followed()]
    return {"ok": 1, "updated": done, "errors": [(s.get(k) or {}).get("err") for k in keys
                                                 if (not only or k == only) and (s.get(k) or {}).get("err")]}


def loop():
    time.sleep(20)
    while True:
        wait = HOUR
        try:
            apps = followed()
            if apps:
                check()
                s = state()
                if any((s.get(k + ":" + i["id"]) or {}).get("err") for k, i in apps):
                    wait = RETRY
                wait = max(wait, len(apps) * 120)        # GitHub allows 60 questions an hour
        except Exception as e:  # noqa: BLE001
            print("[github] %s" % e, flush=True)
        time.sleep(wait)


def start():
    threading.Thread(target=loop, daemon=True).start()


admin.NET_API.update({"github_find": api_find, "github_get": api_get, "github_check": api_check})
