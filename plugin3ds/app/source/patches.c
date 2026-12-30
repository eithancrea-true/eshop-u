// See patches.h. Theme Shop: the HOME menu and NIM have Nintendo's addresses in their code. Their running code is read
// (Luma3DS lets homebrew do that) only to find where those addresses are; the .ips files hold ours and nothing else
// than the rest of each address. A broken .ips stops the console at the start, so each one is checked after writing.
#include <stdarg.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/stat.h>
#include "patches.h"
#include "zonepatch.h"

Result svcMapProcessMemoryEx(Handle dst, u32 to, Handle src, u32 from, u32 size, u32 flags);
Result svcUnmapProcessMemoryEx(Handle dst, u32 to, u32 size);

#define IPS_MAX 8192
typedef struct { u8 data[IPS_MAX]; size_t len; int count; } Ips;

static const struct { const char *name; u32 high, low; } PROGRAMS[] = {
    {"HOME", 0x00040030, 0x00008F02}, {"HOME", 0x00040030, 0x00009802}, {"HOME", 0x00040030, 0x00008202},
    {"NIM", 0x00040130, 0x00002C02},
};
static const struct { const char *name, *from, *after; } PLACES[] = {
    {"HOME", "https://npdl.cdn.nintendowifi.net", "/p01/nsa/%s/thm"},     // the shop's pages (4)
    {"HOME", "https://npfl.c.app.nintendowifi.net", "/p01/filelist/"},      // the list of theme details
    {"NIM", "https://ecs.c.shop.nintendowifi.net", "/ecs/services/"},       // catalogue, tickets (2)
    {"NIM", "https://ninja.ctr.shop.nintendo.net", "/ninja/ws/"},
    {"NIM", "https://nus.c.shop.nintendowifi.net", "/nus/services/"},       // "is there a system update?"
};
#define PLACE_COUNT 5
#define HOME_TOTAL 5
#define NIM_TOTAL 4
#define SCHEME "https://"

static size_t readFile(const char *path, u8 *out, size_t size)
{
    FILE *f = fopen(path, "rb");
    if (!f) return 0;
    size_t n = fread(out, 1, size, f);
    fclose(f);
    return n;
}

static int isIps(const u8 *d, size_t n) { return n >= 15 && n < IPS_MAX && !memcmp(d, "PATCH", 5) && !memcmp(d + n - 3, "EOF", 3); }

static const u8 *find(const u8 *d, size_t n, const char *what)
{
    size_t m = strlen(what);
    for (size_t i = 0; i + m <= n; i++) if (!memcmp(d + i, what, m)) return d + i;
    return NULL;
}

static int saveChecked(const char *path, const u8 *data, size_t len)
{
    static u8 back[IPS_MAX];
    if (!writeFile(path, data, len)) return 0;
    if (readFile(path, back, sizeof(back)) == len && !memcmp(back, data, len)) return 1;
    remove(path);
    return 0;
}

// What was found, for when it is not what was expected: sizes, places and counts, nothing else.
#define NOTES "sdmc:/eshopu/patches.txt"
static void note(const char *mode, const char *fmt, ...)
{
    if (!debugNotes()) return;
    FILE *f = fopen(NOTES, mode);
    if (!f) return;
    va_list ap;
    va_start(ap, fmt);
    vfprintf(f, fmt, ap);
    va_end(ap);
    fclose(f);
}

static void ipsStart(Ips *p) { memcpy(p->data, "PATCH", 5); p->len = 5; p->count = 0; }

static int ipsAdd(Ips *p, u32 offset, const char *data, u32 size)
{
    if (p->len + 5 + size + 3 > IPS_MAX || offset > 0xFFFFFF || offset == 0x454F46) return 0;
    u8 *q = p->data + p->len;
    *q++ = offset >> 16; *q++ = offset >> 8; *q++ = offset;
    *q++ = size >> 8; *q++ = size;
    memcpy(q, data, size);
    p->len += 5 + size;
    p->count++;
    return 1;
}

static int hostChar(char c)
{
    return (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || (c >= '0' && c <= '9') || c == '.' || c == '-' || c == ':';
}

// Finds a program's addresses, Nintendo's or already changed (to any server): each starts where Nintendo's did.
static void collect(Ips *out, const char *name, const char *mem, u32 size, u32 offset, const char *host)
{
    char text[256];
    const u32 s = strlen(SCHEME);
    for (u32 i = 0; i + s < size; i++) {
        if (mem[i] != 'h' || memcmp(mem + i, SCHEME, s)) continue;
        u32 h = s;
        while (h < 64 && i + h < size && hostChar(mem[i + h])) h++;
        for (int p = 0; p < PLACE_COUNT; p++) {
            const u32 a = strlen(PLACES[p].after), n = strlen(PLACES[p].from);
            if (strcmp(name, PLACES[p].name) || h > n || i + h + a >= size || memcmp(mem + i + h, PLACES[p].after, a)) continue;
            const u32 rest = strnlen(mem + i + h, size - i - h), total = n + rest;
            if (i + h + rest >= size || total >= sizeof(text)) break;
            memset(text, 0, sizeof(text));
            snprintf(text, sizeof(text), SCHEME "%s%.*s", host, (int) rest, mem + i + h);
            if (strlen(text) <= total) ipsAdd(out, offset + i, text, total);
            break;
        }
    }
}

// The HOME menu keeps lists of the programs it calls discontinued; this finds Nintendo Zone (USA, number 0x21B) in each,
// by its neighbours, also when it is already taken out.
static void collectZone(Ips *out, const char *mem, u32 size, u32 offset)
{
    for (u32 a = 4; a + 8 <= size; a += 4) {
        const u32 *w = (const u32 *) (mem + a);
        if ((w[0] == 0x21B || !w[0]) && w[-1] == 0x212 && w[1] == 0x211) ipsAdd(out, offset + a, "\0", 2);
    }
}

// Makes a program's patch: the addresses for a server, or, without one, Nintendo Zone out of the HOME menu's lists.
// Returns its title's low id, or 0.
static u32 makeIps(const char *name, const char *host, Ips *out)
{
    static u32 pids[64];
    s32 n = 0;
    u32 low = 0;
    ipsStart(out);
    const Result list = svcGetProcessList(&n, pids, 64);
    note("a", "%s: list %08lX, %ld programs\n", name, (unsigned long) list, (long) n);
    if (R_FAILED(list)) return 0;
    for (s32 i = 0; i < n && !low; i++) {
        Handle proc;
        Result rc = svcOpenProcess(&proc, pids[i]);
        if (R_FAILED(rc)) { note("a", " open %ld: %08lX\n", (long) i, (unsigned long) rc); continue; }
        s64 title = 0, info[6] = {0};   // Luma3DS: title id; sizes of text, rodata, data; their addresses
        rc = svcGetProcessInfo(&title, proc, 0x10001);
        for (size_t k = 0; k < sizeof(PROGRAMS) / sizeof(*PROGRAMS); k++)
            if (R_SUCCEEDED(rc) && !strcmp(PROGRAMS[k].name, name) && (u32) ((u64) title >> 32) == PROGRAMS[k].high &&
                (u32) title == PROGRAMS[k].low) low = PROGRAMS[k].low;
        if (low) {
            for (int k = 0; k < 6; k++) svcGetProcessInfo(&info[k], proc, 0x10002 + k);
            u32 offset = 0;             // in the file Luma patches: the sections one after another, in whole pages
            for (int k = 0; k < 3; k++) {
                const u32 size = ((u32) info[k] + 0xFFF) & ~0xFFF, from = (u32) info[k + 3], window = 0x0E000000;
                note("a", " part %d: %08lX, %lX\n", k, (unsigned long) from, (unsigned long) info[k]);
                if (!size || size > 0x00800000 || from != (u32) info[3] + offset) { low = 0; break; }
                rc = svcMapProcessMemoryEx(CUR_PROCESS_HANDLE, window, proc, from, size, 0);
                if (R_FAILED(rc)) { note("a", " map: %08lX\n", (unsigned long) rc); low = 0; break; }
                // The third part (data) is working memory too: NIM keeps copies of its addresses there once it
                // has been used, and those aren't in the file Luma patches. Only look at the fixed parts.
                if (host && k < 2) collect(out, name, (const char *) window, size, offset, host);
                if (!host && !k) collectZone(out, (const char *) window, size, offset);
                svcUnmapProcessMemoryEx(CUR_PROCESS_HANDLE, window, size);
                offset += size;
            }
        }
        svcCloseHandle(proc);
    }
    memcpy(out->data + out->len, "EOF", 3);
    out->len += 3;
    note("a", " title %08lX, addresses %d\n", (unsigned long) low, out->count);
    return low;
}

#define NIM_PATH "sdmc:/luma/sysmodules/0004013000002C02.ips"
static void homePath(char *out, size_t size, u32 low, int file)
{
    snprintf(out, size, "sdmc:/luma/titles/00040030%08lX%s", (unsigned long) low, file ? "/code.ips" : "");
}

// A patch of ours only has records that start with an address (*urls of them; *same: whether all go to this server) or,
// in the HOME menu's, two zeros (*marks of them: Nintendo Zone).
static int ours(const u8 *d, size_t n, const char *host, int *same, int *urls, int *marks)
{
    char want[64];
    snprintf(want, sizeof(want), SCHEME "%s/", host);
    if (!isIps(d, n)) return 0;
    *same = 1;
    *urls = *marks = 0;
    for (size_t at = 5; at + 3 < n;) {
        const u32 size = d[at + 3] << 8 | d[at + 4];
        if (size == 2 && at + 7 + 3 <= n && !d[at + 5] && !d[at + 6]) { ++*marks; at += 7; continue; }
        if (size < 24 || at + 5 + size + 3 > n || memcmp(d + at + 5, SCHEME, strlen(SCHEME))) return 0;
        if (memcmp(d + at + 5, want, strlen(want))) *same = 0;
        ++*urls;
        at += 5 + size;
    }
    return 1;
}

static int urlStatus(const char *path, const char *host)
{
    static u8 d[IPS_MAX];
    int same = 0, urls = 0, marks = 0;
    size_t n = readFile(path, d, sizeof(d));
    if (!n) return P_OFF;
    if (!ours(d, n, host, &same, &urls, &marks)) return P_OTHER;
    if (!urls) return P_OFF;
    return same ? P_ON : P_OLD;
}

// Adds to p the records a patch of ours has: the addresses, or Nintendo Zone's.
static int keep(Ips *p, const char *path, int addresses)
{
    static u8 d[IPS_MAX];
    int same, urls, marks, kept = 0;
    const size_t n = readFile(path, d, sizeof(d));
    if (!n || !ours(d, n, "-", &same, &urls, &marks)) return 0;
    for (size_t at = 5; at + 3 < n;) {
        const u32 size = d[at + 3] << 8 | d[at + 4];
        if ((size != 2) == addresses) kept += ipsAdd(p, d[at] << 16 | d[at + 1] << 8 | d[at + 2], (const char *) d + at + 5, size);
        at += 5 + size;
    }
    return kept;
}

static void ipsEnd(Ips *p) { memcpy(p->data + p->len, "EOF", 3); p->len += 3; }

// Leaves in the HOME menu's patch only the addresses, or only Nintendo Zone's; without any of them the file goes.
static int homeOnly(const char *path, int addresses)
{
    static Ips p;
    ipsStart(&p);
    const int kept = keep(&p, path, addresses);
    ipsEnd(&p);
    return kept ? saveChecked(path, p.data, p.len) : remove(path) == 0;
}

// The HOME menu's half of the Theme Shop.
static int homeStatus(const char *host)
{
    int home = P_OFF;
    for (int k = 0; k < 3; k++) {
        char path[64];
        homePath(path, sizeof(path), PROGRAMS[k].low, 1);
        int s = urlStatus(path, host);
        if (s != P_OFF) home = s;
    }
    return home;
}

int themesStatus(const char *host)
{
    const int home = homeStatus(host), nim = urlStatus(NIM_PATH, host);
    if (home == P_OTHER || nim == P_OTHER) return P_OTHER;
    return home == P_OFF || home == nim ? home : P_OLD;      // NIM's half alone is Badge Arcade's
}

static int tooLong(const char *host)
{
    for (int p = 0; p < PLACE_COUNT; p++) if (strlen(SCHEME) + strlen(host) > strlen(PLACES[p].from)) return 1;
    return 0;
}

// Only NIM's half, for the purchases of other programs. Returns like themesInstall.
static int shopInstall(const char *host)
{
    static Ips nim;
    if (urlStatus(NIM_PATH, host) == P_OTHER) return -2;
    if (tooLong(host)) return -3;
    mkdir("sdmc:/eshopu", 0777);
    note("w", "eShop-U Config " APP_VERSION " (purchases)\n");
    if (!makeIps("NIM", host, &nim) || nim.count != NIM_TOTAL) return -1;
    mkdir("sdmc:/luma/sysmodules", 0777);
    return saveChecked(NIM_PATH, nim.data, nim.len);
}

int themesInstall(const char *host)
{
    static Ips home, nim;
    if (themesStatus(host) == P_OTHER) return -2;
    if (tooLong(host)) return -3;
    mkdir("sdmc:/eshopu", 0777);
    note("w", "eShop-U Config " APP_VERSION "\n");
    const u32 low = makeIps("HOME", host, &home), found = makeIps("NIM", host, &nim);
    if (!low || !found || home.count != HOME_TOTAL || nim.count != NIM_TOTAL) return -1;
    char dir[64], path[64];
    homePath(dir, sizeof(dir), low, 0);
    homePath(path, sizeof(path), low, 1);
    mkdir("sdmc:/luma/titles", 0777);
    mkdir("sdmc:/luma/sysmodules", 0777);
    mkdir(dir, 0777);
    home.len -= 3;                      // Nintendo Zone's part, if it is there, stays
    keep(&home, path, 0);
    ipsEnd(&home);
    if (saveChecked(path, home.data, home.len) && saveChecked(NIM_PATH, nim.data, nim.len)) return 1;
    themesRemove();                     // both or none
    return 0;
}

static int badgeOurs(void);

int themesRemove(void)
{
    int ok = 1;
    for (int k = 0; k < (badgeOurs() ? 3 : 4); k++) {       // Badge Arcade goes on using NIM's
        char path[64];
        if (k < 3) homePath(path, sizeof(path), PROGRAMS[k].low, 1);
        else snprintf(path, sizeof(path), NIM_PATH);
        int s = urlStatus(path, "-");
        if (s == P_OLD || s == P_ON) ok &= k < 3 ? homeOnly(path, 0) : remove(path) == 0;   // never somebody else's
    }
    return ok;
}

// ---- the purchase applet -----------------------------------------------------------------------
#define APPLET_FROM "sdmc:" ESHOPU_APPLET_COPY
static char appletDir[64] = "sdmc:", appletFile[64] = "sdmc:";     // of this console's region
static u8 fileA[IPS_MAX], fileB[IPS_MAX];

void appletRegion(u32 eshop)
{
    eshopuAppletFile(appletDir + 5, sizeof(appletDir) - 5, eshop, "");
    eshopuAppletFile(appletFile + 5, sizeof(appletFile) - 5, eshop, "/code.ips");
}

int appletStatus(const EshopuServer *server)
{
    const size_t a = readFile(APPLET_FROM, fileA, IPS_MAX), b = readFile(appletFile, fileB, IPS_MAX);
    const int made = a < IPS_MAX ? eshopuAppletServer(fileA, a, server) : 0, put = b < IPS_MAX ? eshopuAppletServer(fileB, b, server) : 0;
    if (!b) return made ? P_OFF : P_MISSING;
    if (!put) return P_OTHER;
    return put == 1 && (!made || (a == b && !memcmp(fileA, fileB, a))) ? P_ON : P_OLD;
}

int appletInstall(const EshopuServer *server)
{
    size_t a = readFile(APPLET_FROM, fileA, IPS_MAX);
    int made = a < IPS_MAX ? eshopuAppletServer(fileA, a, server) : 0;
    if (!made) {                       // the plugin's copy is gone: the one in place
        a = readFile(appletFile, fileA, IPS_MAX);
        made = a < IPS_MAX ? eshopuAppletServer(fileA, a, server) : 0;
        if (!made) return 0;
    } else if (made == 2 && !saveChecked(APPLET_FROM, fileA, a)) return 0;
    mkdir("sdmc:/luma/titles", 0777);
    mkdir(appletDir, 0777);
    return saveChecked(appletFile, fileA, a);
}

int appletRemove(void)
{
    remove("sdmc:" ESHOPU_APPLET_AGAIN);
    return remove(appletFile) == 0;
}

int appletPending(void)
{
    FILE *f = fopen("sdmc:" ESHOPU_APPLET_AGAIN, "rb");
    if (f) fclose(f);
    return f != NULL;
}

int appletRenew(int paused)
{
    const size_t a = readFile(APPLET_FROM, fileA, IPS_MAX), b = readFile(appletFile, fileB, IPS_MAX);
    const int copy = a < IPS_MAX && eshopuAppletOld(fileA, a), placed = b < IPS_MAX && eshopuAppletOld(fileB, b);
    if (placed || (copy && paused)) {
        FILE *f = fopen("sdmc:" ESHOPU_APPLET_AGAIN, "wb");
        if (!f) return 0;
        fclose(f);
    }
    if (placed) remove(appletFile);
    if (copy) remove(APPLET_FROM);
    return placed;
}

// ---- Badge Arcade --------------------------------------------------------------------------------
#define BADGE_FROM "romfs:/badge.ips"
#define BADGE_DIR "sdmc:/luma/titles/0004000000153500"

static int badgeOurs(void)
{
    const size_t a = readFile(BADGE_FROM, fileA, IPS_MAX), b = readFile(BADGE_DIR "/code.ips", fileB, IPS_MAX);
    return a && a == b && !memcmp(fileA, fileB, a);
}

int badgeStatus(int installed, const char *host)
{
    const int shop = urlStatus(NIM_PATH, host);
    if (badgeOurs()) return shop == P_ON || shop == P_OTHER || tooLong(host) ? P_ON : P_OLD;   // P_OLD: its purchases are missing
    if (readFile(BADGE_DIR "/code.ips", fileB, 1)) return P_OTHER;
    return installed && readFile(BADGE_FROM, fileA, 1) ? P_OFF : P_MISSING;
}

int badgeShop(const char *host) { return urlStatus(NIM_PATH, host) == P_ON ? 2 : shopInstall(host); }

int badgeInstall(void)
{
    if (badgeOurs()) return 1;
    const size_t a = readFile(BADGE_FROM, fileA, IPS_MAX);
    if (!isIps(fileA, a)) return 0;
    mkdir("sdmc:/luma/titles", 0777);
    mkdir(BADGE_DIR, 0777);
    if (readFile(BADGE_DIR "/code.ips", fileB, 1)) {
        remove(BADGE_DIR "/code.ips.bak");
        if (rename(BADGE_DIR "/code.ips", BADGE_DIR "/code.ips.bak")) return 0;
    }
    return saveChecked(BADGE_DIR "/code.ips", fileA, a);
}

int badgeRemove(int *shop)
{
    const int nim = urlStatus(NIM_PATH, "-");
    if (remove(BADGE_DIR "/code.ips")) return 0;
    *shop = (nim == P_OLD || nim == P_ON) && homeStatus("-") == P_OFF;    // the Theme Shop goes on using NIM's
    return !*shop || remove(NIM_PATH) == 0;
}

// ---- Nintendo's own eShop ------------------------------------------------------------------------
// It downloads through NIM and pays in the applet, so neither can go to our server. Other people's patches stay.
int patchesAside(int *which)
{
    int s = homeStatus("-"), ok = 1;
    *which = s == P_ON || s == P_OLD ? ASIDE_THEMES : 0;
    s = urlStatus(NIM_PATH, "-");
    if (s == P_ON || s == P_OLD) *which |= ASIDE_SHOP;
    mkdir("sdmc:/eshopu", 0777);
    mkdir("sdmc:/eshopu/themes", 0777);
    EshopuServer any;
    eshopuServerGlobal(&any);
    const size_t b = readFile(appletFile, fileB, IPS_MAX);
    if (b && b < IPS_MAX && eshopuAppletServer(fileB, b, &any)) {
        const size_t a = readFile(APPLET_FROM, fileA, IPS_MAX);          // only this console can make it: never without a copy
        if (a && a < IPS_MAX && eshopuAppletServer(fileA, a, &any)) *which |= ASIDE_APPLET;
        else if (readFile(appletFile, fileB, IPS_MAX) == b && saveChecked(APPLET_FROM, fileB, b)) *which |= ASIDE_APPLET;
        else ok = 0;
    }
    for (int k = 0; k < 3 && *which & ASIDE_THEMES; k++) {
        char path[64];
        homePath(path, sizeof(path), PROGRAMS[k].low, 1);
        s = urlStatus(path, "-");
        if (s == P_ON || s == P_OLD) ok &= homeOnly(path, 0);
    }
    if (*which & ASIDE_SHOP) ok &= remove(NIM_PATH) == 0;
    if (*which & ASIDE_APPLET) ok &= remove(appletFile) == 0;
    return ok;
}

// ---- Nintendo Zone -----------------------------------------------------------------------------
// Two parts: the app's (any Wi-Fi network, our server, the page without a connection) and the HOME menu's (it does not
// let the app open: "discontinued"). The second one shares its file with the Theme Shop's.
#define ZONE_DIR "sdmc:/luma/titles/0004001000021B00"
#define ZONE_PAGES ZONE_DIR "/romfs/www/included_html/offline_mode/OFFLINE_US"
static const char *const ZONE_LANGS[] = {"en", "es", "fr", "pt"};

// The HOME menu's patch file: its state for Nintendo Zone.
static int zoneHome(char *path, size_t size)
{
    int state = P_OFF;
    for (int k = 0; k < 3; k++) {
        int same, urls, marks;
        char one[64];
        homePath(one, sizeof(one), PROGRAMS[k].low, 1);
        const size_t n = readFile(one, fileB, IPS_MAX);
        if (!n) continue;
        snprintf(path, size, "%s", one);
        if (!ours(fileB, n, "-", &same, &urls, &marks)) return P_OTHER;
        state = marks ? P_ON : P_OFF;
    }
    return state;
}

// The page without a connection: its button tries this server again.
static int zonePage(const char *host, char *page, size_t size)
{
    const int m = snprintf(page, size,
        "<html>\n<head>\n<meta name=\"platform\" content=\"mars\"><meta name=\"save\" content=\"saveable=no\">\n<title>No connection</title>\n"
        "<style type=\"text/css\">\nbody {\nbackground-image: url(offline_mode.jpg);\nbackground-repeat: no-repeat;\nmargin: 0px;\n}\n"
        ".k0 {\ndisplay: block;\nposition: absolute;\nleft: 10px;\ntop: 146px;\nwidth: 300px;\nheight: 54px;\n}\n</style>\n</head>\n<body>\n"
        "<a class=\"k0\" href=\"https://%s/zone/home/top.html,https://%s/zone/home/index.html\"></a>\n</body>\n</html>\n", host, host);
    return m > 0 && m < (int) size ? m : 0;
}

// Whether the pages on the SD card are these.
static int zonePagesOk(const char *host)
{
    static u8 a[32768], b[32768];
    static char page[1024];
    const size_t n = readFile("romfs:/zone-offline.jpg", a, sizeof(a)), m = zonePage(host, page, sizeof(page));
    for (int i = 0; i < 4; i++) {
        char path[128];
        snprintf(path, sizeof(path), ZONE_PAGES "/%s/offline_mode.jpg", ZONE_LANGS[i]);
        if (readFile(path, b, sizeof(b)) != n || memcmp(a, b, n)) return 0;
        snprintf(path, sizeof(path), ZONE_PAGES "/%s/offline_mode.html", ZONE_LANGS[i]);
        if (readFile(path, b, sizeof(b)) != m || memcmp(page, b, m)) return 0;
    }
    return 1;
}

int zoneStatus(int version, const char *host)
{
    char path[64];
    if (version != ZONE_VERSION) return P_MISSING;
    const size_t n = readFile(ZONE_DIR "/code.ips", fileB, IPS_MAX), made = zoneIps(host, fileA);
    if (n && (!isIps(fileB, n) || !find(fileB, n, "/zone/US/nzvBossContent_"))) return P_OTHER;
    const int app = !n ? P_OFF : made == n && !memcmp(fileA, fileB, n) ? P_ON : P_OLD;
    const int home = zoneHome(path, sizeof(path));
    if (home == P_OTHER) return P_OTHER;
    return app == P_OFF ? P_OFF : app == P_ON && home == P_ON && zonePagesOk(host) ? P_ON : P_OLD;
}

// A folder and the ones before it.
static void makeDirs(const char *path)
{
    char p[128];
    snprintf(p, sizeof(p), "%s", path);
    for (char *c = strchr(p + 6, '/'); c; c = strchr(c + 1, '/')) { *c = 0; mkdir(p, 0777); *c = '/'; }
    mkdir(p, 0777);
}

static int zonePages(const char *host)
{
    static u8 picture[32768];
    const size_t n = readFile("romfs:/zone-offline.jpg", picture, sizeof(picture));
    static char page[1024];
    const int m = zonePage(host, page, sizeof(page));
    if (!n || n == sizeof(picture) || !m) return 0;
    for (int i = 0; i < 4; i++) {
        char path[128];
        snprintf(path, sizeof(path), ZONE_PAGES "/%s", ZONE_LANGS[i]);
        makeDirs(path);
        snprintf(path, sizeof(path), ZONE_PAGES "/%s/offline_mode.jpg", ZONE_LANGS[i]);
        if (!writeFile(path, picture, n)) return 0;
        snprintf(path, sizeof(path), ZONE_PAGES "/%s/offline_mode.html", ZONE_LANGS[i]);
        if (!writeFile(path, page, m)) return 0;
    }
    return 1;
}

int zoneInstall(int version, const char *host)
{
    static Ips home;
    char path[64] = "", dir[64];
    if (zoneStatus(version, host) == P_OTHER) return -2;
    const size_t n = zoneIps(host, fileA);
    if (!n) return -3;
    if (zoneHome(path, sizeof(path)) != P_ON) {
        mkdir("sdmc:/eshopu", 0777);
        note("w", "eShop-U Config " APP_VERSION " (Nintendo Zone)\n");
        const u32 low = makeIps("HOME", NULL, &home);
        if (!low || !home.count) return -1;
        homePath(dir, sizeof(dir), low, 0);
        homePath(path, sizeof(path), low, 1);
        makeDirs(dir);
        home.len -= 3;
        keep(&home, path, 1);           // the Theme Shop's part stays
        ipsEnd(&home);
        if (!saveChecked(path, home.data, home.len)) return 0;
    }
    if (!zonePages(host)) return 0;     // also makes the title's folder
    return saveChecked(ZONE_DIR "/code.ips", fileA, zoneIps(host, fileA));
}

int zoneRemove(void)
{
    char path[128];
    int ok = remove(ZONE_DIR "/code.ips") == 0;
    for (int i = 0; i < 4; i++) {
        snprintf(path, sizeof(path), ZONE_PAGES "/%s/offline_mode.jpg", ZONE_LANGS[i]);
        remove(path);
        snprintf(path, sizeof(path), ZONE_PAGES "/%s/offline_mode.html", ZONE_LANGS[i]);
        remove(path);
    }
    if (zoneHome(path, sizeof(path)) == P_ON) ok &= homeOnly(path, 1);
    return ok;
}
