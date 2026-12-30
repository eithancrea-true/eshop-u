// eShop-U for Nintendo 3DS: the SD card settings shared by the plugin (eshopu.3gx) and the
// eShop-U Config app. Plain C, header only (both sides include it; no file I/O here).
//
// sdmc:/3ds/eshopu/config.ini (written by the app; missing or empty file = global server):
//
//   [server]
//   mode=global              ; or custom
//   host=192.168.1.20:8443   ; custom only: the server's address (host[:port])
//   samurai=                 ; optional, custom only: catalog URL (must start with https://samurai)
//   ccif=                    ; optional, custom only: must start with https://ccif
//   [options]
//   debug=0                  ; 1: status texts over the eShop and logs in /eshopu
//   notices=1                ; 0: no notifications in the HOME menu's list
//   miis=1                   ; 0: the server's special Miis are not left in StreetPass Mii Plaza
//   nintendo=0               ; 1: the plugin changes nothing and the eShop is Nintendo's
//   aside=0                  ; the app's: the patches it took off for that, to put them back (patches.h)
//   zone=                    ; optional: Nintendo Zone's server (no port); empty = the address above
//
// The plugin writes the addresses over the eShop's own strings, so they cannot be longer than
// Nintendo's: host <= 27 characters, samurai URL <= 37, ccif URL <= 34. Without samurai/ccif they
// are made from the host: https://samurai.<host> (an IPv4 address gets .nip.io, which resolves
// samurai.<ip>.nip.io to <ip>), same for ccif.
//
// sdmc:/eshopu/link.txt (the console's eShop-U account link): "<32 hex secret>\n<account name>\n".
#ifndef ESHOPU_CONFIG_H
#define ESHOPU_CONFIG_H

#include <stdio.h>
#include <string.h>

#define ESHOPU_CONFIG_DIR   "/3ds/eshopu"
#define ESHOPU_CONFIG_FILE  "/3ds/eshopu/config.ini"
#define ESHOPU_LINK_DIR     "/eshopu"
#define ESHOPU_LINK_FILE    "/eshopu/link.txt"

// The global eShop-U server (the default). Builds can override these with -D.
#ifndef ESHOPU_NINJA_HOST
#define ESHOPU_NINJA_HOST "eshopu.duckdns.org"
#endif
#ifndef ESHOPU_SAMURAI_URL   // must start with "https://samurai" (the eShop classifies hosts by prefix)
#define ESHOPU_SAMURAI_URL "https://samurai.eshopu.duckdns.org"
#endif
#ifndef ESHOPU_CCIF_URL      // must start with "https://ccif"
#define ESHOPU_CCIF_URL "https://ccif.eshopu.duckdns.org"
#endif

// Room in the eShop for each address (length of Nintendo's original string).
#define ESHOPU_MAX_HOST     27   // strlen("ninja.ctr.shop.nintendo.net")
#define ESHOPU_MAX_SAMURAI  37   // strlen("https://samurai.ctr.shop.nintendo.net")
#define ESHOPU_MAX_CCIF     34   // strlen("https://ccif.ctr.shop.nintendo.net")

typedef struct {
    int custom;                              // 0: global server, 1: the user's own
    char host[ESHOPU_MAX_HOST + 1];          // ninja host[:port], also the account-link server
    char samurai[ESHOPU_MAX_SAMURAI + 1];
    char ccif[ESHOPU_MAX_CCIF + 1];
} EshopuServer;

#define ESHOPU_MAX_ZONE     18   // what Nintendo Zone leaves for a name after https://
typedef struct { int debug, notices, miis, nintendo, aside; char zone[ESHOPU_MAX_ZONE + 1]; } EshopuOptions;

enum {
    ESHOPU_CFG_OK = 0,
    ESHOPU_CFG_BAD_HOST,       // empty, bad characters or longer than 27
    ESHOPU_CFG_LONG_SAMURAI,   // derived or given samurai URL too long / bad prefix
    ESHOPU_CFG_LONG_CCIF,      // same for ccif
};

static inline const char *eshopuCfgError(int err)
{
    switch (err) {
    case ESHOPU_CFG_BAD_HOST:     return "invalid address (up to 27 characters: letters, digits, . - :)";
    case ESHOPU_CFG_LONG_SAMURAI: return "address too long for the catalogue (samurai, max. 37)";
    case ESHOPU_CFG_LONG_CCIF:    return "address too long for ccif (max. 34)";
    default:                      return "ok";
    }
}

// The global server after it moved (eshopu_moved.h); no host: the address of this build. ESHOPU_SERVER_NUMBER is the
// move this build already knows: raise it with the three addresses above.
#ifndef ESHOPU_SERVER_NUMBER
#define ESHOPU_SERVER_NUMBER 0
#endif
static struct { unsigned long number; char host[ESHOPU_MAX_HOST + 1]; } eshopuMoved = {ESHOPU_SERVER_NUMBER, ""};
static inline int eshopuServerCustom(EshopuServer *s, const char *host, const char *samurai, const char *ccif);

static inline void eshopuServerGlobal(EshopuServer *s)
{
    if (eshopuMoved.host[0] && eshopuServerCustom(s, eshopuMoved.host, NULL, NULL) == ESHOPU_CFG_OK) { s->custom = 0; return; }
    memset(s, 0, sizeof(*s));
    snprintf(s->host, sizeof(s->host), "%s", ESHOPU_NINJA_HOST);
    snprintf(s->samurai, sizeof(s->samurai), "%s", ESHOPU_SAMURAI_URL);
    snprintf(s->ccif, sizeof(s->ccif), "%s", ESHOPU_CCIF_URL);
}

static inline int eshopuValidHost(const char *h)
{
    size_t n = strlen(h);
    if (n == 0 || n > ESHOPU_MAX_HOST || h[0] == '.' || h[0] == ':' || h[0] == '-') return 0;
    for (size_t i = 0; i < n; i++) {
        char c = h[i];
        if (!((c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || (c >= '0' && c <= '9') ||
              c == '.' || c == '-' || c == ':'))
            return 0;
    }
    const char *colon = strchr(h, ':');
    if (colon && (colon[1] == 0 || strchr(colon + 1, ':') || strspn(colon + 1, "0123456789") != strlen(colon + 1)))
        return 0;   // at most one ':', followed by a port number
    return 1;
}

// "a.b.c.d" (before any ":port")?
static inline int eshopuIsIPv4(const char *host)
{
    int dots = 0, digits = 0;
    for (const char *p = host; *p && *p != ':'; p++) {
        if (*p == '.') { if (!digits) return 0; dots++; digits = 0; }
        else if (*p >= '0' && *p <= '9') { if (++digits > 3) return 0; }
        else return 0;
    }
    return dots == 3 && digits > 0;
}

// https://<prefix>.<host>[.nip.io][:port] into out (size bytes). 0 if it does not fit in max.
// An IPv4 address that does not fit goes in nip.io's short hex form: https://<prefix>-c0a80114.nip.io
// (= 192.168.1.20), which always fits.
static inline int eshopuDeriveUrl(const char *prefix, const char *host, char *out, size_t size, size_t max)
{
    const char *colon = strchr(host, ':');
    size_t hn = colon ? (size_t) (colon - host) : strlen(host);
    int ip = eshopuIsIPv4(host);
    int n = snprintf(out, size, "https://%s.%.*s%s%s", prefix, (int) hn, host, ip ? ".nip.io" : "", colon ? colon : "");
    if (n >= 0 && (size_t) n <= max && (size_t) n < size) return 1;
    if (ip) {
        unsigned a = 0, b = 0, c = 0, d = 0;
        if (sscanf(host, "%u.%u.%u.%u", &a, &b, &c, &d) == 4 && a < 256 && b < 256 && c < 256 && d < 256) {
            n = snprintf(out, size, "https://%s-%02x%02x%02x%02x.nip.io%s", prefix, a, b, c, d, colon ? colon : "");
            if (n >= 0 && (size_t) n <= max && (size_t) n < size) return 1;
        }
    }
    out[0] = 0;
    return 0;
}

// A custom server from its address (and optional samurai/ccif URLs; NULL or "" = derive them).
static inline int eshopuServerCustom(EshopuServer *s, const char *host, const char *samurai, const char *ccif)
{
    memset(s, 0, sizeof(*s));
    s->custom = 1;
    if (!eshopuValidHost(host)) return ESHOPU_CFG_BAD_HOST;
    strcpy(s->host, host);
    if (samurai && samurai[0]) {
        if (strncmp(samurai, "https://samurai", 15) != 0 || strlen(samurai) > ESHOPU_MAX_SAMURAI) return ESHOPU_CFG_LONG_SAMURAI;
        strcpy(s->samurai, samurai);
    } else {
        char url[64];
        if (!eshopuDeriveUrl("samurai", host, url, sizeof(url), ESHOPU_MAX_SAMURAI)) return ESHOPU_CFG_LONG_SAMURAI;
        strcpy(s->samurai, url);
    }
    if (ccif && ccif[0]) {
        if (strncmp(ccif, "https://ccif", 12) != 0 || strlen(ccif) > ESHOPU_MAX_CCIF) return ESHOPU_CFG_LONG_CCIF;
        strcpy(s->ccif, ccif);
    } else {
        char url[64];
        if (!eshopuDeriveUrl("ccif", host, url, sizeof(url), ESHOPU_MAX_CCIF)) return ESHOPU_CFG_LONG_CCIF;
        strcpy(s->ccif, url);
    }
    return ESHOPU_CFG_OK;
}

// Parse config.ini text (NUL-terminated; may be NULL). Always leaves a usable server in *s: on any
// error it is the global one, and the error code is returned.
static inline int eshopuConfigParse(const char *text, EshopuServer *s)
{
    char mode[16] = "", host[64] = "", samurai[64] = "", ccif[64] = "";
    const char *p = text;
    while (p && *p) {
        const char *end = strchr(p, '\n');
        size_t len = end ? (size_t) (end - p) : strlen(p);
        char line[128];
        if (len >= sizeof(line)) len = sizeof(line) - 1;
        memcpy(line, p, len);
        line[len] = 0;
        p = end ? end + 1 : NULL;
        char *c = strpbrk(line, ";#\r");   // comments and CR
        if (c) *c = 0;
        char *eq = strchr(line, '=');
        if (!eq) continue;
        *eq = 0;
        char *key = line, *val = eq + 1;
        while (*key == ' ' || *key == '\t') key++;
        while (*val == ' ' || *val == '\t') val++;
        for (char *e = key + strlen(key); e > key && (e[-1] == ' ' || e[-1] == '\t'); ) *--e = 0;
        for (char *e = val + strlen(val); e > val && (e[-1] == ' ' || e[-1] == '\t'); ) *--e = 0;
        char *dst = !strcmp(key, "mode") ? mode : !strcmp(key, "host") ? host :
                    !strcmp(key, "samurai") ? samurai : !strcmp(key, "ccif") ? ccif : NULL;
        size_t cap = dst == mode ? sizeof(mode) : sizeof(host);
        if (dst) { strncpy(dst, val, cap - 1); dst[cap - 1] = 0; }
    }
    if (strcmp(mode, "custom") != 0) { eshopuServerGlobal(s); return ESHOPU_CFG_OK; }
    int err = eshopuServerCustom(s, host, samurai, ccif);
    if (err != ESHOPU_CFG_OK) eshopuServerGlobal(s);
    return err;
}

// The switches in config.ini's text (may be NULL): "name=0" or "name=1" at the start of a line.
static inline int eshopuOption(const char *text, const char *name, int otherwise)
{
    const size_t n = strlen(name);
    for (const char *p = text; p && *p; ) {
        if (!strncmp(p, name, n) && p[n] == '=') return p[n + 1] == '1' ? 1 : p[n + 1] == '0' ? 0 : otherwise;
        p = strchr(p, '\n');
        if (p) p++;
    }
    return otherwise;
}

static inline void eshopuOptionsParse(const char *text, EshopuOptions *o)
{
    o->debug = eshopuOption(text, "debug", 0);
    o->notices = eshopuOption(text, "notices", 1);
    o->miis = eshopuOption(text, "miis", 1);
    o->nintendo = eshopuOption(text, "nintendo", 0);
    const char *aside = text ? strstr(text, "\naside=") : NULL;
    o->aside = aside && aside[7] >= '0' && aside[7] <= '7' ? aside[7] - '0' : 0;
    o->zone[0] = 0;
    for (const char *p = text; p && *p; ) {
        if (!strncmp(p, "zone=", 5)) {
            const size_t n = strcspn(p + 5, " \t\r\n;#");
            if (n <= ESHOPU_MAX_ZONE) { memcpy(o->zone, p + 5, n); o->zone[n] = 0; }
            if (!eshopuValidHost(o->zone) || strchr(o->zone, ':')) o->zone[0] = 0;
            break;
        }
        p = strchr(p, '\n');
        if (p) p++;
    }
}

// Nintendo Zone's server: its own setting, or the eShop's address without the port. 0 when it has none it can use.
static inline int eshopuZoneHost(const EshopuServer *s, const EshopuOptions *o, char *out, size_t size)
{
    const char *from = o->zone[0] ? o->zone : s->host;
    const size_t n = strcspn(from, ":");
    snprintf(out, size, "%.*s", (int) n, from);
    return n > 0 && n <= ESHOPU_MAX_ZONE && strncmp(out, "127.", 4) != 0;
}

// config.ini text for a server choice and the switches. Returns the length written.
static inline int eshopuConfigFormat(const EshopuServer *s, const EshopuOptions *o, char *out, size_t size)
{
    return snprintf(out, size,
        "; eShop-U for Nintendo 3DS: written by the eShop-U Config app\n"
        "[server]\n"
        "mode=%s\n"
        "host=%s\n"
        "samurai=%s\n"
        "ccif=%s\n"
        "[options]\n"
        "debug=%d\n"
        "notices=%d\n"
        "miis=%d\n"
        "nintendo=%d\n"
        "aside=%d\n"
        "zone=%s\n",
        s->custom ? "custom" : "global", s->custom ? s->host : "",
        s->custom ? s->samurai : "", s->custom ? s->ccif : "", o->debug, o->notices, o->miis, o->nintendo, o->aside, o->zone);
}

#endif
