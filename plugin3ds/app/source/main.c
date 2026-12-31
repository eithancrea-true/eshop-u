// eShop-U Config: puts everything eShop-U needs on a Nintendo 3DS, from one place: the eShop plugin, the system
// patches (Theme Shop, adding funds, Badge Arcade; see patches.h) and the server they all use.
// The account comes from the console's network id by itself. Settings: Includes/eshopu_config.h.
#include <3ds.h>
#include <citro2d.h>
#include <math.h>
#include <stdarg.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/stat.h>
#include "eshopu_config.h"
#include "eshopu_moved.h"
#include "eshopu_notices.h"
#include "hometheme.h"
#include "themeadd.h"
#include "miis.h"
#include "patches.h"
#include "unpack.h"
#include "zonefind.h"

#ifndef APP_VERSION
#define APP_VERSION "1.0.0"
#define APP_BUILD 0
#endif
#define SD(path) "sdmc:" path
#define PLUGIN_NAME "eshopu.3gx"
#define PLUGIN_MAX  (4 * 1024 * 1024)
#define APP_TITLE   0x000400000E5B0C00ULL   // this app on the HOME menu (eshopu-config.rsf)

// ---- state -------------------------------------------------------------------------------------
static EshopuServer server;
static EshopuOptions options = {0, 1, 1, 0, 0, ""};
static int serverErr;                 // config.ini problem (the global server is used meanwhile)
static int badgeGame;                 // Badge Arcade (USA) with its update is on the SD card
static int themes, applet, badge, zone;   // P_...
static int zoneVer;                   // Nintendo Zone (USA) on this console: its version
static int restart;                   // a change that only works after restarting the console

static const struct { const char *tid, *name; } kEshops[] = {   // the Nintendo eShop, per region
    {"0004001000021900", "USA"}, {"0004001000022900", "EUR"}, {"0004001000020900", "JPN"},
};
#define ESHOP_COUNT 3
static int eshopInstalled[ESHOP_COUNT];   // the eShop title is on this console (AM)
static u32 pluginVer[ESHOP_COUNT];        // version of the installed plugin per region (0: none)
static int appOnHome;                     // the .cia of this app is installed
static u32 bundledVer, serverVer;         // the plugin inside this app (romfs) / on the server (0: unknown)

int debugNotes(void) { return options.debug; }

// ---- texts --------------------------------------------------------------------------------------
static int lang = 1;                  // 0 Spanish, 1 English (also any other language), 2 French, 3 Portuguese
static const char *L(const char *es, const char *en, const char *fr, const char *pt)
{
    const char *all[] = {es, en, fr, pt};
    return all[lang];
}

static void findLanguage(void)
{
    u8 code = CFG_LANGUAGE_EN;
    if (R_SUCCEEDED(cfguInit())) { CFGU_GetSystemLanguage(&code); cfguExit(); }
    lang = code == CFG_LANGUAGE_ES ? 0 : code == CFG_LANGUAGE_FR ? 2 : code == CFG_LANGUAGE_PT ? 3 : 1;
}

// ---- messages (top screen) ---------------------------------------------------------------------
enum { C_TEXT, C_SUB, C_OK, C_WARN, C_ERR, C_INFO };
#include "sfx.h"
static void sfxFor(int color) { if (color == C_OK) sfx(SFX_GOOD); else if (color == C_ERR || color == C_WARN) sfx(SFX_BAD); }
static struct { char text[96]; int color; } msgs[2];

static void say(int color, const char *fmt, ...)
{
    msgs[0] = msgs[1];
    va_list ap;
    va_start(ap, fmt);
    vsnprintf(msgs[1].text, sizeof(msgs[1].text), fmt, ap);
    va_end(ap);
    msgs[1].color = color;
    sfxFor(color);
}

// ---- SD card -----------------------------------------------------------------------------------
static int readText(const char *path, char *out, size_t size)
{
    FILE *f = fopen(path, "rb");
    if (!f) { out[0] = 0; return 0; }
    size_t n = fread(out, 1, size - 1, f);
    fclose(f);
    out[n] = 0;
    return 1;
}

// Write a whole file safely (a temporary file, then renamed over the old one).
int writeFile(const char *path, const void *data, size_t len)
{
    char tmp[128];
    snprintf(tmp, sizeof(tmp), "%s.tmp", path);
    FILE *f = fopen(tmp, "wb");
    if (!f) return 0;
    int ok = fwrite(data, 1, len, f) == len;
    ok = (fclose(f) == 0) && ok;
    if (ok) { remove(path); ok = rename(tmp, path) == 0; }
    if (!ok) remove(tmp);
    return ok;
}

static int writeText(const char *dir, const char *path, const char *text)
{
    mkdir(SD("/3ds"), 0777);
    mkdir(dir, 0777);
    return writeFile(path, text, strlen(text));
}

static void loadConfig(void)
{
    char text[ESHOPU_MOVED_MAX];
    if (readText(SD(ESHOPU_MOVED_FILE), text, sizeof(text))) eshopuMovedTake(text);
    if (readText(SD(ESHOPU_CONFIG_FILE), text, sizeof(text))) {
        serverErr = eshopuConfigParse(text, &server);
        eshopuOptionsParse(text, &options);
    }
    else { eshopuServerGlobal(&server); serverErr = 0; }
}

static int saveConfig(const EshopuServer *s)
{
    char text[512];
    eshopuConfigFormat(s, &options, text, sizeof(text));
    if (!writeText(SD(ESHOPU_CONFIG_DIR), SD(ESHOPU_CONFIG_FILE), text)) return 0;
    server = *s;
    serverErr = 0;
    return 1;
}

// ---- plugin files ------------------------------------------------------------------------------
// A .3gx starts with "3GX$" and its version at +8: (major << 24) | (minor << 16) | (revision << 8) | series.
// Series 1 began when all of eShop-U took the same version number (1.6.0). The betas before it (up to 1.8.1, series 0)
// are older whatever their number says: here series 1 has the highest bit on, so that versions compare as numbers.
#define SERIES1 0x80000000u
static u32 versionOf(const u8 *head, size_t len)
{
    if (len < 12 || memcmp(head, "3GX$", 4) != 0) return 0;
    u32 v = head[8] | (head[9] << 8) | (head[10] << 16) | ((u32) head[11] << 24);
    if (v & 0xFF) return (v & ~0xFFu) | SERIES1;
    return v ? v : 1;   // a real plugin with version 0.0.0 still counts as present
}

static u32 fileVersion(const char *path)
{
    u8 head[12];
    FILE *f = fopen(path, "rb");
    if (!f) return 0;
    size_t n = fread(head, 1, sizeof(head), f);
    fclose(f);
    return versionOf(head, n);
}

static const char *verText(u32 v)
{
    static char buf[4][16];
    static int i;
    i = (i + 1) & 3;
    snprintf(buf[i], sizeof(buf[i]), "%lu.%lu.%lu", (unsigned long) ((v >> 24) & 0x7F), (unsigned long) ((v >> 16) & 0xFF),
             (unsigned long) ((v >> 8) & 0xFF));
    return buf[i];
}

static void pluginPath(int i, char *out, size_t size)
{
    snprintf(out, size, "sdmc:/luma/plugins/%s/" PLUGIN_NAME, kEshops[i].tid);
}

static void scanPlugins(void)
{
    for (int i = 0; i < ESHOP_COUNT; i++) {
        char path[80];
        pluginPath(i, path, sizeof(path));
        pluginVer[i] = fileVersion(path);
    }
    bundledVer = fileVersion("romfs:/" PLUGIN_NAME);
}

// Which regions' eShop is on the console, and Badge Arcade with its update.
static void scanTitles(void)
{
    if (R_FAILED(amInit())) return;
    int game = 0;
    for (int m = 0; m < 2; m++) {
        const FS_MediaType media = m ? MEDIATYPE_SD : MEDIATYPE_NAND;
        u32 count = 0, got = 0;
        if (R_FAILED(AM_GetTitleCount(media, &count)) || !count) continue;
        u64 *ids = malloc(count * sizeof(u64));
        if (ids && R_SUCCEEDED(AM_GetTitleList(&got, media, count, ids)))
            for (u32 j = 0; j < got; j++) {
                for (int i = 0; i < ESHOP_COUNT; i++)
                    if (ids[j] == strtoull(kEshops[i].tid, NULL, 16)) eshopInstalled[i] = 1;
                appOnHome |= ids[j] == APP_TITLE;
                game |= ids[j] == 0x0004000000153500ULL ? 1 : ids[j] == 0x0004000E00153500ULL ? 2 : 0;
            }
        free(ids);
    }
    badgeGame = game == 3;
    u64 id = 0x0004001000021B00ULL;
    AM_TitleEntry entry;
    if (R_SUCCEEDED(AM_GetTitleInfo(MEDIATYPE_NAND, 1, &id, &entry))) zoneVer = entry.version;
    amExit();
}

static const char *zoneHost(void)   // Nintendo Zone's server; "" when there is none it can use
{
    static char host[64];
    if (!eshopuZoneHost(&server, &options, host, sizeof(host))) host[0] = 0;
    return host;
}

static int appletRenewed;            // an old patch was taken out: said once
static void scanPatches(void)
{
    appletRenewed |= appletRenew(options.nintendo && options.aside & ASIDE_APPLET);
    themes = themesStatus(server.host);
    applet = appletStatus(&server);
    badge = badgeStatus(badgeGame, server.host);
    zone = zoneStatus(zoneVer, zoneHost());
}

static u32 installedVer(void)   // newest installed plugin (0: none)
{
    u32 v = 0;
    for (int i = 0; i < ESHOP_COUNT; i++) if (pluginVer[i] > v) v = pluginVer[i];
    return v;
}

static int isTarget(int i)   // install for every eShop the console has (all three if none was found)
{
    int any = 0;
    for (int j = 0; j < ESHOP_COUNT; j++) any |= eshopInstalled[j];
    return any ? eshopInstalled[i] : 1;
}

static int pluginMissing(u32 v)   // one of those eShops is without the plugin, or has one older than this
{
    for (int i = 0; i < ESHOP_COUNT; i++) if (isTarget(i) && (!pluginVer[i] || pluginVer[i] < v)) return 1;
    return 0;
}

// ---- eShop-U server ----------------------------------------------------------------------------
// GET https://<server>/<path>, or a whole http:// address, into a malloc'ed buffer (NUL-terminated, *len bytes). HTTP status or 0.
// extra: more header fields (name, value, name, value, NULL), or NULL.
static void (*fetchNews)(u32 bytes);    // called as a long download advances, or NULL
static u32 httpFetchWith(const char *path, const char *const *extra, u8 **data, u32 *len, u32 max)
{
    char url[400];
    if (path[0] == '/') snprintf(url, sizeof(url), "https://%s%s", server.host, path);
    else snprintf(url, sizeof(url), "%s", path);
    httpcContext ctx;
    u32 status = 0, total = 0, cap = 4096;
    u8 *buf = malloc(cap + 1);
    *data = NULL;
    *len = 0;
    if (!buf) return 0;
    if (R_FAILED(httpcOpenContext(&ctx, HTTPC_METHOD_GET, url, 1))) { free(buf); return 0; }
    for (; extra && *extra; extra += 2) httpcAddRequestHeaderField(&ctx, extra[0], extra[1]);
    if (R_SUCCEEDED(httpcSetSSLOpt(&ctx, SSLCOPT_DisableVerify)) &&
        R_SUCCEEDED(httpcAddRequestHeaderField(&ctx, "User-Agent", "eShop-U Config/" APP_VERSION)) &&
        R_SUCCEEDED(httpcSetKeepAlive(&ctx, HTTPC_KEEPALIVE_DISABLED)) &&
        R_SUCCEEDED(httpcBeginRequest(&ctx)) && R_SUCCEEDED(httpcGetResponseStatusCodeTimeout(&ctx, &status, 10000000000ULL))) {
        Result r;
        void (*const news)(u32) = threadGetCurrent() ? NULL : fetchNews;      // only the main thread draws
        do {
            if (total == cap) {
                if (cap >= max) break;
                cap = cap * 2 > max ? max : cap * 2;
                u8 *nb = realloc(buf, cap + 1);
                if (!nb) break;
                buf = nb;
            }
            u32 got = 0;
            r = httpcDownloadData(&ctx, buf + total, news && cap - total > 0x10000 ? 0x10000 : cap - total, &got);
            total += got;
            if (news && got) news(total);
        } while (r == (Result) HTTPC_RESULTCODE_DOWNLOADPENDING);
    }
    httpcCloseContext(&ctx);
    buf[total] = 0;
    *data = buf;
    *len = total;
    return status;
}

static u32 httpFetch(const char *path, u8 **data, u32 *len, u32 max) { return httpFetchWith(path, NULL, data, len, max); }

static u32 httpGet(const char *path, char *out, u32 size)   // a small text answer
{
    u8 *data;
    u32 len;
    u32 st = httpFetch(path, &data, &len, size - 1);
    snprintf(out, size, "%s", data ? (char *) data : "");
    free(data);
    return st;
}

// The string value of "key" in a flat JSON object (the eShop-U answers need no escapes).
static int jsonString(const char *json, const char *key, char *out, size_t size)
{
    char pat[40];
    snprintf(pat, sizeof(pat), "\"%s\"", key);
    const char *p = strstr(json, pat);
    if (!p) return 0;
    p += strlen(pat);
    while (*p == ' ') p++;
    if (*p++ != ':') return 0;
    while (*p == ' ') p++;
    if (*p++ != '"') return 0;
    size_t n = 0;
    while (*p && *p != '"' && n + 1 < size) out[n++] = *p++;
    out[n] = 0;
    return 1;
}

static u32 parseVersion(const char *s)
{
    unsigned a = 0, b = 0, c = 0;
    if (sscanf(s, "%u.%u.%u", &a, &b, &c) < 2 || a > 255 || b > 255 || c > 255) return 0;
    return (a << 24) | (b << 16) | (c << 8);
}

// What the server has for this console: the notifications' lines and this app's newest version. Asked for once, from
// its own thread: a server that is off takes a while to give up on.
static char noticesText[2048], appAnswer[128];
static volatile int asked;            // 1: the answers are there
static int offered;                   // the update was already offered
static int newAddress;                // the global server moved: the patches that name it are made again

static void askMoved(void)
{
    char text[ESHOPU_MOVED_MAX];
    if (server.custom || (httpGet("/eshopu/server", text, sizeof(text)) != 200 && httpGet(ESHOPU_MOVED_URL, text, sizeof(text)) != 200)) return;
    if (!eshopuMovedTake(text)) return;
    writeText(SD(ESHOPU_CONFIG_DIR), SD(ESHOPU_MOVED_FILE), text);
    if (server.custom) return;        // chosen meanwhile
    eshopuServerGlobal(&server);
    newAddress = 1;
}

// The HOME Menu themes on the SD card, "<pack>:<index>-<content id>,...;<pack>:..." (malloc'ed, "" when there are none),
// and this console's number for the shop. NULL: not known.
static char *themesOnCard(char number[24])
{
    static const u32 packs[] = {0x00008F00, 0x00009800, 0x00008200};   // Americas, Europe, Japan: ten packs in each
    AM_ContentInfo *info = calloc(128, sizeof(*info));
    char *said = malloc(2048);
    size_t at = 0;
    int fine = 0;
    u32 device = 0;
    s32 failed;
    if (info && said && R_SUCCEEDED(amInit())) {
        const Result known = AM_GetDeviceId(&failed, &device);
        amExit();
        if (R_SUCCEEDED(known) && device && R_SUCCEEDED(amAppInit())) {
            fine = 1;
            said[0] = 0;
            for (u32 i = 0; i < 30; i++) {
                const u64 pack = 0x0004008C00000000ULL | packs[i / 10] | i % 10;
                u32 count = 0, got = 0;
                if (R_FAILED(AMAPP_GetNumExistingDLCContentInfos(&count, pack, MEDIATYPE_SD)) || !count) continue;
                if (R_FAILED(AMAPP_ListExistingDLCContentInfos(&got, info, 0, count < 128 ? count : 128, pack, MEDIATYPE_SD))) continue;
                if (at < 1980) at += snprintf(said + at, 2048 - at, "%s%016llX:", at ? ";" : "", (unsigned long long) pack);
                for (u32 j = 0; j < got && j < 128 && at < 2020; j++)
                    if (info[j].index < 1024) at += snprintf(said + at, 2048 - at, "%u-%08lX,", info[j].index, (unsigned long) info[j].contentId);
            }
            amExit();
        }
    }
    free(info);
    if (!fine) { free(said); return NULL; }
    snprintf(number, 24, "%llu", 4ULL << 32 | device);     // as the console's own shop says it
    return said;
}

// Tells the server which HOME Menu themes are on the SD card. The console's permission for all of them is one ticket,
// which the server makes from what it knows: one that does not know this console yet would take the older themes away.
static void tellThemes(void)
{
    char number[24], *said = themesOnCard(number);
    if (said && *said) {
        u8 *answer = NULL;
        u32 len;
        const char *extra[] = {"X-EshopU-Console", number, "X-EshopU-Themes", said, NULL};
        httpFetchWith("/eshopu/themes/have", extra, &answer, &len, 128);
        free(answer);
    }
    free(said);
}

static volatile int plazaThere;       // this server has Theme Plaza's themes

static void askPlaza(void)
{
    u8 *answer = NULL;
    u32 len;
    plazaThere = httpFetch("/eshopu/plaza", &answer, &len, 0x4000) == 200 && answer && !strncmp((char *) answer, "PLAZA ", 6);
    free(answer);
}

static void askServer(void *arg)
{
    (void) arg;
    askMoved();
    tellThemes();
    askPlaza();
    char path[96];
    snprintf(path, sizeof(path), "/eshopu/notices?lang=%s", noticeLanguage());
    if (httpGet("/eshopu/app/version", appAnswer, sizeof(appAnswer)) != 200) appAnswer[0] = 0;
    if (!options.notices || httpGet(path, noticesText, sizeof(noticesText)) != 200) noticesText[0] = 0;
    asked = 1;
}

static void showNotices(void)
{
    static char seen[ESHOPU_NOTICES_SEEN];
    readText(SD(ESHOPU_NOTICES_FILE), seen, sizeof(seen));
    if (noticesText[0] && noticesShow(noticesText, seen)) writeText(SD(ESHOPU_LINK_DIR), SD(ESHOPU_NOTICES_FILE), seen);
}

// ---- drawing -----------------------------------------------------------------------------------
static C3D_RenderTarget *topTarget, *topRight, *bottomTarget;
static C2D_TextBuf textBuf;
static C2D_SpriteSheet sheet;

#define RGB(r, g, b) C2D_Color32(r, g, b, 0xFF)
#define RGBA(r, g, b, a) C2D_Color32(r, g, b, a)
static const u32 *palette(void)
{
    static u32 c[6];
    c[C_TEXT] = RGB(0xF4, 0xF5, 0xF7); c[C_SUB] = RGB(0xA6, 0xA6, 0xB0); c[C_OK] = RGB(0x34, 0xD3, 0x99);
    c[C_WARN] = RGB(0xFB, 0xBF, 0x24); c[C_ERR] = RGB(0xF8, 0x71, 0x71); c[C_INFO] = RGB(0x7D, 0xB4, 0xFF);
    return c;
}
#define COL(i) (palette()[i])
#define ORANGE RGB(0xFF, 0x8A, 0x1E)
#define BACK   RGB(0x1B, 0x1B, 0x20)
#define CARD   RGB(0x2A, 0x2A, 0x31)
#define DIM    RGB(0x70, 0x70, 0x7A)

static void rect(float x, float y, float w, float h, u32 c) { C2D_DrawRectSolid(x, y, 0.5f, w, h, c); }

static void roundRect(float x, float y, float w, float h, float r, u32 c)
{
    C2D_DrawRectSolid(x + r, y, 0.5f, w - 2 * r, h, c);
    C2D_DrawRectSolid(x, y + r, 0.5f, r, h - 2 * r, c);
    C2D_DrawRectSolid(x + w - r, y + r, 0.5f, r, h - 2 * r, c);
    C2D_DrawCircleSolid(x + r, y + r, 0.5f, r, c);
    C2D_DrawCircleSolid(x + w - r, y + r, 0.5f, r, c);
    C2D_DrawCircleSolid(x + r, y + h - r, 0.5f, r, c);
    C2D_DrawCircleSolid(x + w - r, y + h - r, 0.5f, r, c);
}

// Text in the system font. flags: C2D_AlignLeft/Center/Right; wrap > 0 wraps at that width.
static void text(float x, float y, float size, u32 color, u32 flags, float wrap, const char *fmt, ...)
{
    char buf[256];
    va_list ap;
    va_start(ap, fmt);
    vsnprintf(buf, sizeof(buf), fmt, ap);
    va_end(ap);
    C2D_Text t;
    C2D_TextParse(&t, textBuf, buf);
    C2D_TextOptimize(&t);
    if (wrap > 0) C2D_DrawText(&t, C2D_WithColor | C2D_WordWrap | flags, x, y, 0.5f, size, size, color, wrap);
    else C2D_DrawText(&t, C2D_WithColor | flags, x, y, 0.5f, size, size, color);
}

#include "scroll.h"

// ---- UI ------------------------------------------------------------------------------------------
enum { M_SETUP, M_ALL, M_STORE, M_PLUGIN, M_THEMES, M_APPLET, M_BADGE, M_ZONE, M_SERVER, M_ZONESERVER, M_MIIS, M_NOTICES, M_DEBUG, M_PLAZA, M_COUNT };
#define ROWS (M_COUNT - !plazaThere)       // Theme Plaza: only with a server that has it
static int sel;
static const char *busyText;                       // a blocking action is running
static const char *dlgTitle, *dlgBody, *dlgYes, *dlgNo;   // a question with two answers
static int dlgChoice = 1;                          // 1: the first one highlighted

static Scroll menuScroll = {.pitch = 45, .row = 41, .pad = 4, .height = 217};

static int setupView;                              // the setup is being checked: its list is on the top screen
static int setupBad(void);
static void drawSetup(void);

static const char *yes(void) { return L("Sí", "Yes", "Oui", "Sim"); }
static const char *no(void) { return "No"; }
static u32 newest(void) { return bundledVer > serverVer ? bundledVer : serverVer; }

static const char *rowName(int i)
{
    switch (i) {
    case M_SETUP:  return L("Revisar la instalación", "Check the setup", "Vérifier l'installation", "Verificar a instalação");
    case M_ALL:    return L("Instalar todo", "Install everything", "Tout installer", "Instalar tudo");
    case M_STORE:  return L("Tienda", "Store", "Boutique", "Loja");
    case M_PLUGIN: return L("Plugin de la eShop", "eShop plugin", "Plugin de l'eShop", "Plugin da eShop");
    case M_THEMES: return L("Tienda de Temas", "Theme Shop", "Boutique de thèmes", "Loja de Temas");
    case M_APPLET: return L("Añadir fondos", "Add funds", "Ajouter des fonds", "Adicionar fundos");
    case M_BADGE:  return "Badge Arcade";
    case M_ZONE:   return "Nintendo Zone";
    case M_PLAZA:  return "Theme Plaza";
    case M_ZONESERVER: return L("Servidor de la Zone", "Zone server", "Serveur Zone", "Servidor da Zone");
    case M_MIIS:   return L("Miis especiales", "Special Miis", "Mii spéciaux", "Miis especiais");
    case M_NOTICES: return L("Notificaciones", "Notifications", "Notifications", "Notificações");
    case M_DEBUG:  return L("Depuración", "Debug", "Débogage", "Depuração");
    default:       return L("Servidor", "Server", "Serveur", "Servidor");
    }
}

static int patchOf(int i) { return i == M_THEMES ? themes : i == M_APPLET ? applet : i == M_ZONE ? zone : badge; }

static const char *patchText(int s)
{
    return s == P_ON ? L("Puesto", "On", "Activé", "Ativo") : s == P_OFF ? L("Quitado", "Off", "Désactivé", "Inativo") :
           s == P_OLD ? L("Actualizar", "Update", "Mettre à jour", "Atualizar") :
           s == P_MISSING ? L("No disponible", "Not available", "Indisponible", "Indisponível") :
                            L("Otro parche", "Other patch", "Autre patch", "Outro patch");
}

static int patchColor(int s) { return s == P_ON ? C_OK : s == P_OLD || s == P_OTHER ? C_WARN : C_SUB; }

static void rowValue(int i, char *out, size_t size, int *color)
{
    out[0] = 0;
    *color = C_SUB;
    if (i == M_PLUGIN) {
        const u32 v = installedVer();
        snprintf(out, size, v ? "v%s" : "%s", v ? verText(v) : L("Sin instalar", "Not installed", "Non installé", "Não instalado"));
        *color = !v ? C_ERR : newest() > v ? C_WARN : C_OK;
    } else if (i == M_STORE) {
        snprintf(out, size, "%s", options.nintendo ? "Nintendo" : "eShop-U");
        *color = options.nintendo ? C_WARN : C_OK;
    } else if (options.nintendo && (((i == M_THEMES || i == M_APPLET) && patchOf(i) != P_OTHER) || i == M_BADGE)) {
        const int back = i == M_THEMES ? options.aside & ASIDE_THEMES : i == M_APPLET ? options.aside & ASIDE_APPLET : badge == P_ON || badge == P_OLD;
        snprintf(out, size, "%s", back ? L("En pausa", "Paused", "En pause", "Em pausa") : patchText(P_OFF));
    } else if (i == M_SERVER) {
        snprintf(out, size, "%s", server.custom ? server.host : "Global");
        *color = serverErr ? C_ERR : C_TEXT;
    } else if (i == M_ZONESERVER) {
        snprintf(out, size, "%s", options.zone[0] ? options.zone : L("El de la eShop", "Same as the eShop", "Celui de l'eShop", "O da eShop"));
        *color = zoneHost()[0] ? C_TEXT : C_SUB;
    } else if (i == M_NOTICES || i == M_DEBUG || i == M_MIIS) {
        const int on = i == M_NOTICES ? options.notices : i == M_MIIS ? options.miis : options.debug;
        snprintf(out, size, "%s", on ? L("Sí", "On", "Oui", "Sim") : L("No", "Off", "Non", "Não"));
        *color = !on ? C_SUB : i == M_DEBUG ? C_WARN : C_OK;
    } else if (i == M_PLAZA) {
        snprintf(out, size, "%s", L("Buscar temas", "Browse themes", "Voir les thèmes", "Buscar temas"));
        *color = C_INFO;
    } else if (i == M_SETUP) {
        const int bad = setupBad();
        snprintf(out, size, bad ? L("Por arreglar: %d", "To fix: %d", "À corriger : %d", "A corrigir: %d") :
                 L("Todo en orden", "All in order", "Tout est en ordre", "Tudo em ordem"), bad);
        *color = bad ? C_WARN : C_OK;
    } else if (i == M_ALL) {
        snprintf(out, size, "%s", L("El plugin y los parches, de una vez", "The plugin and the patches, at once", "Le plugin et les patchs, d'un coup", "O plugin e os patches, de uma vez"));
    } else if (i == M_APPLET && applet == P_MISSING && appletPending()) {
        snprintf(out, size, "%s", L("Ábrelo en la eShop", "Open it in the eShop", "À ouvrir dans l'eShop", "Abra na eShop"));
        *color = C_WARN;
    } else {
        snprintf(out, size, "%s", patchText(patchOf(i)));
        *color = patchColor(patchOf(i));
    }
}

// The top screen, once for each eye. `eye` is -1 (left) or 1 (right) times the 3D slider. A layer's depth is in
// pixels: positive goes behind the screen, negative comes out of it.
static int plazaView;             // 0: the menu, 1: Theme Plaza's list, 2: one of its themes
static void drawPlazaTop(void);
static void drawTop(C3D_RenderTarget *target, float eye)
{
#define AT(x, depth) ((x) + eye * (depth))
    C2D_TargetClear(target, BACK);
    C2D_SceneBegin(target);
    if (plazaView) { drawPlazaTop(); return; }
    if (setupView) { drawSetup(); return; }
    const float t = (float) (osGetTime() % 6283) / 1000.0f, up = 2.5f * sinf(t);
    // the wall, far behind: a few quiet squares
    for (int i = 0; i < 6; i++)
        roundRect(AT(-24 + i * 78, 7), 16 + (i % 2) * 34, 58, 58, 12, RGB(0x21, 0x21, 0x27));
    // the logo is a solid block: slices from its back to its front
    C2D_DrawEllipseSolid(AT(112, 4), 100, 0.5f, 176, 9, RGBA(0, 0, 0, 0x50));
    if (sheet) {
        C2D_Image logo = C2D_SpriteSheetGetImage(sheet, 1);
        C2D_ImageTint side;
        C2D_PlainImageTint(&side, RGB(0x5A, 0x34, 0x14), 1.0f);
        for (int k = 8; k >= 0; k--)
            C2D_DrawImageAt(logo, AT(104, -6 + k * 0.9f), 22 + up + k * 0.35f, 0.5f, k ? &side : NULL, 1, 1);
    }
    text(AT(200, -2), 112, 0.5f, COL(C_SUB), C2D_AlignCenter, 0, "Config v" APP_VERSION);

    // what is on, on the plane of the screen
    static const int shown[] = {M_PLUGIN, M_THEMES, M_APPLET, M_BADGE, M_ZONE};
    for (int i = 0; i < 5; i++) {
        const float x = 14 + (i % 2) * 190, y = 130 + (i / 2) * 18;
        char value[40];
        int color;
        rowValue(shown[i], value, sizeof(value), &color);
        C2D_DrawCircleSolid(AT(x + 5, -1), y + 8, 0.5f, 4, COL(color));
        text(x + 16, y, 0.5f, COL(C_TEXT), 0, 0, "%s", rowName(shown[i]));
    }
    rect(0, 186, 400, 54, CARD);
    if (!msgs[0].text[0] && !msgs[1].text[0])
        text(200, 204, 0.5f, COL(C_SUB), C2D_AlignCenter, 0, "%s", restart ?
             L("Reinicia la consola para aplicar los cambios.", "Restart the console to apply the changes.",
               "Redémarrez la console pour appliquer.", "Reinicie o console para aplicar.") : options.nintendo ?
             L("La eShop abre la tienda de Nintendo.", "The eShop opens Nintendo's store.",
               "L'eShop ouvre la boutique de Nintendo.", "A eShop abre a loja da Nintendo.") :
             L("Tu cuenta es la de la consola (PNID).", "Your account is the console's (PNID).",
               "Votre compte est celui de la console (PNID).", "Sua conta é a do console (PNID)."));
    else for (int i = 0; i < 2; i++)
        if (msgs[i].text[0]) text(14, 192 + i * 21, 0.48f, COL(msgs[i].color), 0, 0, "%s", msgs[i].text);
#undef AT
}

static void drawButton(float x, float y, float w, float h, int selected, const char *label)
{
    roundRect(x, y, w, h, 8, selected ? ORANGE : RGB(0x3A, 0x3A, 0x43));
    text(x + w / 2, y + (h - 18) / 2 + 1, 0.55f, selected ? RGB(0x20, 0x14, 0x06) : COL(C_TEXT), C2D_AlignCenter, 0, "%s", label);
}

static void drawOver(void)      // the question, or what is being done
{
    if (!busyText && !dlgTitle) return;
    rect(0, 0, 320, 240, RGBA(0, 0, 0, 0xB0));
    if (busyText) {
        roundRect(30, 92, 260, 56, 10, CARD);
        text(160, 110, 0.55f, COL(C_TEXT), C2D_AlignCenter, 0, "%s", busyText);
        return;
    }
    roundRect(12, 22, 296, 196, 10, CARD);
    text(160, 32, 0.6f, COL(C_TEXT), C2D_AlignCenter, 0, "%s", dlgTitle);
    if (dlgBody) text(26, 60, 0.47f, COL(C_SUB), 0, 270, "%s", dlgBody);
    drawButton(26, 174, 128, 34, dlgChoice == 1, dlgYes);
    drawButton(166, 174, 128, 34, dlgChoice == 0, dlgNo);
}

#include "plazaview.h"

static void drawBottom(void)
{
    C2D_TargetClear(bottomTarget, BACK);
    C2D_SceneBegin(bottomTarget);
    if (plazaView) { drawPlazaBottom(); drawOver(); return; }
    Scroll *const s = &menuScroll;
    scrollStep(s, sel, ROWS);
    for (int i = 0; i < ROWS; i++) if (scrollSeen(s, i)) roundRect(6, scrollY(s, i), 304, s->row, 8, CARD);
    roundRect(6, floorf(s->pad + s->mark - s->at + 0.5f), 304, s->row, 8, ORANGE);       // it goes from row to row
    for (int i = 0; i < ROWS; i++) {
        if (!scrollSeen(s, i)) continue;
        const int on = fabsf(s->mark - i * s->pitch) < s->pitch / 2.0f;
        const float y = scrollY(s, i);
        char value[80];
        int color;
        rowValue(i, value, sizeof(value), &color);
        text(18, y + 2, 0.62f, on ? RGB(0x20, 0x14, 0x06) : COL(C_TEXT), 0, 0, "%s", rowName(i));
        fitText(18, y + 22, 0.5f, on ? RGB(0x20, 0x14, 0x06) : COL(color), 0, 284, value);
    }
    scrollEdges(s, ROWS);
    text(160, 222, 0.44f, COL(C_SUB), C2D_AlignCenter, 0, "%s", L("A: elegir   START: salir", "A: choose   START: exit",
         "A : choisir   START : quitter", "A: escolher   START: sair"));
    drawOver();
}

static void render(void)
{
    const float depth = osGet3DSliderState();
    C2D_TextBufClear(textBuf);
    C3D_FrameBegin(C3D_FRAME_SYNCDRAW);
    drawTop(topTarget, -depth);
    if (depth > 0) drawTop(topRight, depth);
    drawBottom();
    C3D_FrameEnd(0);
}

// ---- input ---------------------------------------------------------------------------------------
// A tap on the bottom screen ended this frame (pressed and released at about the same place)?
// A touch already held when the app starts is ignored.
static int tapping, tapX, tapY, lastX, lastY;
static int tapped(int *x, int *y)
{
    u32 down = hidKeysDown(), held = hidKeysHeld(), up = hidKeysUp();
    if (held & KEY_TOUCH) {
        touchPosition t;
        hidTouchRead(&t);
        lastX = t.px; lastY = t.py;
        if (down & KEY_TOUCH) { tapping = 1; tapX = lastX; tapY = lastY; }
    }
    if (!(up & KEY_TOUCH) || !tapping) return 0;
    tapping = 0;
    *x = tapX; *y = tapY;
    return abs(lastX - tapX) < 16 && abs(lastY - tapY) < 16;
}

static int inside(int x, int y, float rx, float ry, float rw, float rh)
{
    return x >= rx && x < rx + rw && y >= ry && y < ry + rh;
}

// One frame while a blocking call is about to run.
static void busy(const char *what)
{
    busyText = what;
    render();
    render();
}

static void done(void) { busyText = NULL; }

// A question with two answers on the bottom screen. 1: the first, 0: the second, -1: B.
static int choose(const char *title, const char *body, const char *first, const char *second)
{
    dlgTitle = title; dlgBody = body; dlgYes = first; dlgNo = second;
    dlgChoice = 1;
    int answer = -1;
    if (osGetTime() - sfxAt > 150) sfx(SFX_POP);            // else the button that opened it was heard
    while (aptMainLoop()) {
        hidScanInput();
        u32 k = hidKeysDown();
        int x, y;
        if (k & (KEY_LEFT | KEY_RIGHT)) { dlgChoice ^= 1; sfx(SFX_MOVE); }
        if (k & KEY_A) { answer = dlgChoice; break; }
        if (k & (KEY_B | KEY_START)) break;
        if (tapped(&x, &y)) {
            if (inside(x, y, 26, 174, 128, 34)) { answer = 1; break; }
            if (inside(x, y, 166, 174, 128, 34)) { answer = 0; break; }
        }
        render();
    }
    dlgTitle = dlgBody = NULL;
    sfx(answer == 1 ? SFX_OK : SFX_BACK);
    return answer;
}

static int ask(const char *title, const char *body) { return choose(title, body, yes(), no()) == 1; }

static void sdError(void)
{
    say(C_ERR, "%s", L("No se pudo escribir en la tarjeta SD.", "Could not write to the SD card.",
                       "Écriture impossible sur la carte SD.", "Não foi possível gravar no cartão SD."));
}

// ---- patches -------------------------------------------------------------------------------------
static void putThemes(void)
{
    busy(L("Preparando el parche…", "Preparing the patch…", "Préparation du patch…", "Preparando o patch…"));
    const int r = themesInstall(server.host);
    done();
    if (r == 1) {
        restart = 1;
        say(C_OK, "%s", L("Tienda de Temas lista. Reinicia la consola.", "Theme Shop ready. Restart the console.",
                          "Boutique de thèmes prête. Redémarrez.", "Loja de Temas pronta. Reinicie o console."));
    } else if (r == 0) sdError();
    else if (r == -2) say(C_WARN, "%s", L("Temas: hay un parche de otro programa; no se toca.", "Themes: another program's patch is there; not touched.",
                                          "Thèmes : patch d'un autre programme, laissé tel quel.", "Temas: há um patch de outro programa; não foi alterado."));
    else if (r == -3) say(C_ERR, "%s", L("Temas: la dirección del servidor pasa de 25 letras.", "Themes: the server's address is over 25 characters.",
                                         "Thèmes : adresse du serveur de plus de 25 lettres.", "Temas: o endereço do servidor passa de 25 letras."));
    else say(C_ERR, "%s", options.debug ? L("Temas: no se pudo; detalles en /eshopu/patches.txt", "Themes: failed; details in /eshopu/patches.txt",
                            "Thèmes : échec, voir /eshopu/patches.txt", "Temas: falhou; detalhes em /eshopu/patches.txt") :
                            L("Temas: no se pudo. Activa Depuración y repite.", "Themes: failed. Turn on Debug and try again.",
                            "Thèmes : échec. Activez Débogage et réessayez.", "Temas: falhou. Ative Depuração e repita."));
}

static void putApplet(void)
{
    if (!appletInstall(&server)) { sdError(); return; }
    say(C_OK, "%s", L("Añadir fondos: listo.", "Add funds: ready.", "Ajouter des fonds : prêt.", "Adicionar fundos: pronto."));
}

static void putBadge(void)
{
    if (!badgeInstall()) { sdError(); return; }
    busy(L("Preparando el parche…", "Preparing the patch…", "Préparation du patch…", "Preparando o patch…"));
    const int r = badgeShop(server.host);
    done();
    if (r == 1) restart = 1;
    if (r > 0 && (applet == P_OFF || applet == P_OLD)) putApplet();      // the window where the plays are paid
    if (r > 0 && applet == P_MISSING)
        say(C_WARN, "%s", L("Para comprar jugadas, abre antes Añadir fondos en la eShop.", "To buy plays, first open Add Funds in the eShop.",
                            "Pour acheter, ouvrez d'abord Ajouter des fonds dans l'eShop.", "Para comprar, abra antes Adicionar fundos na eShop."));
    if (r == 1) say(C_OK, "%s", L("Badge Arcade: listo. Reinicia la consola.", "Badge Arcade: ready. Restart the console.",
                                  "Badge Arcade : prêt. Redémarrez.", "Badge Arcade: pronto. Reinicie o console."));
    else if (r == 2) say(C_OK, "%s", L("Badge Arcade: listo.", "Badge Arcade: ready.", "Badge Arcade : prêt.", "Badge Arcade: pronto."));
    else say(C_WARN, "%s", L("Badge Arcade: listo, sin comprar jugadas.", "Badge Arcade: ready, without buying plays.",
                             "Badge Arcade : prêt, sans acheter de parties.", "Badge Arcade: pronto, sem comprar jogadas."));
}

static void putZone(void)
{
    busy(L("Preparando el parche…", "Preparing the patch…", "Préparation du patch…", "Preparando o patch…"));
    const int r = zoneInstall(zoneVer, zoneHost());
    done();
    if (r == 1) {
        restart = 1;
        say(C_OK, "%s", L("Nintendo Zone lista. Reinicia la consola.", "Nintendo Zone ready. Restart the console.",
                          "Nintendo Zone prête. Redémarrez.", "Nintendo Zone pronta. Reinicie o console."));
    } else if (r == 0) sdError();
    else if (r == -2) say(C_WARN, "%s: %s", rowName(M_ZONE), L("hay un parche de otro programa.", "another program's patch is there.", "patch d'un autre programme.", "há um patch de outro programa."));
    else if (r == -3) say(C_ERR, "%s", L("Zone: el servidor pasa de 18 letras.", "Zone: the server's address is over 18 characters.",
                                         "Zone : adresse de plus de 18 lettres.", "Zone: o endereço passa de 18 letras."));
    else say(C_ERR, "%s", L("Zone: no se pudo leer el menú HOME.", "Zone: could not read the HOME Menu.", "Zone : menu HOME illisible.", "Zone: não foi possível ler o menu HOME."));
}

static const char *themesNote(void)
{
    return L("La Tienda de Temas y las compras de otros programas irán a eShop-U.\n\nMientras esté puesto, la consola dirá siempre que "
             "no hay actualizaciones del sistema. Puedes quitarlo aquí.",
             "The Theme Shop and other programs' purchases will go to eShop-U.\n\nWhile it is on, the console always says there are "
             "no system updates. You can take it off here.",
             "La boutique de thèmes et les achats d'autres programmes iront vers eShop-U.\n\nTant qu'il est actif, la console dit "
             "toujours qu'il n'y a pas de mise à jour. Vous pouvez l'enlever ici.",
             "A Loja de Temas e as compras de outros programas irão para o eShop-U.\n\nEnquanto estiver ativo, o console sempre dirá "
             "que não há atualizações. Você pode remover aqui.");
}

static const char *badgeNote(void)
{
    return L("Sus compras irán a eShop-U, con saldo simulado.\n\nMientras esté puesto, la consola dirá siempre que no hay "
             "actualizaciones del sistema.",
             "Its purchases will go to eShop-U, with the simulated balance.\n\nWhile it is on, the console always says there are "
             "no system updates.",
             "Ses achats iront vers eShop-U, avec le solde simulé.\n\nTant qu'il est actif, la console dit toujours qu'il n'y a "
             "pas de mise à jour.",
             "As compras dele irão para o eShop-U, com saldo simulado.\n\nEnquanto estiver ativo, o console sempre dirá que não "
             "há atualizações.");
}

static void togglePatch(int i)
{
    const int s = patchOf(i);
    const char *name = rowName(i);
    if (s == P_MISSING) {
        if (i == M_APPLET) ask(name, L("Primero abre la eShop y entra una vez en Añadir fondos. Después vuelve aquí.\n\nSi sale la eShop normal, activa Plugin Loader con L + Abajo + SELECT.",
                                       "First open the eShop and enter Add Funds once. Then come back here.\n\nIf the normal eShop opens, turn on Plugin Loader with L + Down + SELECT.",
                                       "Ouvrez d'abord l'eShop et entrez une fois dans Ajouter des fonds. Revenez ensuite ici.\n\nSi l'eShop normal s'ouvre, activez Plugin Loader avec L + Bas + SELECT.",
                                       "Primeiro abra a eShop e entre uma vez em Adicionar fundos. Depois volte aqui.\n\nSe abrir a eShop normal, ative o Plugin Loader com L + Baixo + SELECT."));
        else if (i == M_ZONE) ask(name, L("Por ahora solo funciona en consolas de América, con el sistema actualizado.", "For now it only works on consoles from the Americas, with the system up to date.",
                                          "Pour l'instant, seulement sur les consoles d'Amérique, système à jour.", "Por enquanto só funciona em consoles das Américas, com o sistema atualizado."));
        else ask(name, L("Necesitas Nintendo Badge Arcade (América) con su actualización 1.3.1.", "You need Nintendo Badge Arcade (Americas) with its 1.3.1 update.",
                         "Il faut Nintendo Badge Arcade (Amérique) avec sa mise à jour 1.3.1.", "Você precisa do Nintendo Badge Arcade (Américas) com a atualização 1.3.1."));
        return;
    }
    if (s == P_ON) {
        if (!ask(name, L("¿Quitar este parche?", "Remove this patch?", "Retirer ce patch ?", "Remover este patch?"))) return;
        int shop = 0;
        const int ok = i == M_THEMES ? themesRemove()
                       : i == M_APPLET ? appletRemove() : i == M_ZONE ? zoneRemove() : badgeRemove(&shop);
        if (!ok) { sdError(); return; }
        if (i == M_THEMES || i == M_ZONE || shop) restart = 1;
        say(C_TEXT, "%s: %s", name, L("parche quitado.", "patch removed.", "patch retiré.", "patch removido."));
        return;
    }
    if (s == P_OTHER) {
        if (i != M_BADGE) {
            say(C_WARN, "%s: %s", name, L("hay un parche de otro programa.", "another program's patch is there.", "patch d'un autre programme.", "há um patch de outro programa."));
            return;
        }
        if (!ask(name, L("Hay otro parche para este juego. ¿Cambiarlo por el de eShop-U? El anterior se guarda como code.ips.bak.",
                         "There is another patch for this game. Replace it with eShop-U's? The old one is kept as code.ips.bak.",
                         "Il y a un autre patch pour ce jeu. Le remplacer par celui d'eShop-U ? L'ancien est gardé (code.ips.bak).",
                         "Há outro patch para este jogo. Trocar pelo do eShop-U? O anterior fica como code.ips.bak."))) return;
    }
    if (i == M_THEMES) { if (ask(name, themesNote())) putThemes(); }
    else if (i == M_APPLET) putApplet();
    else if (i == M_ZONE) {
        if (!zoneHost()[0]) say(C_WARN, "%s", L("Elige antes el servidor de la Zone.", "Choose the Zone server first.", "Choisissez d'abord le serveur Zone.", "Escolha antes o servidor da Zone."));
        else putZone();
    }
    else if (themes == P_ON || ask(name, badgeNote())) putBadge();
}

// ---- actions -------------------------------------------------------------------------------------
static void testServer(void)
{
    char answer[256];
    busy(L("Probando la conexión…", "Testing the connection…",
                "Test de la connexion…", "Testando a conexão…"));
    u32 st = httpGet("/ninja/ws/service_hosts", answer, sizeof(answer));
    done();
    if (st == 200) say(C_OK, "%s", L("El servidor responde.", "The server answers.",
                "Le serveur répond.", "O servidor responde."));
    else if (st) say(C_WARN, L("El servidor responde con el error %lu.", "The server answers with error %lu.",
                "Le serveur répond avec l'erreur %lu.", "O servidor responde com o erro %lu."), (unsigned long) st);
    else say(C_ERR, "%s", L("El servidor no responde (se guardó igual).", "The server does not answer (saved anyway).",
                "Pas de réponse du serveur (enregistré).", "O servidor não responde (salvo mesmo assim)."));
}

// These patches have the server's address in them.
static void serverMoved(void)
{
    serverVer = 0;
    scanPatches();
    if (!options.nintendo) {
        if (themes == P_OLD) putThemes();
        if (applet == P_OLD) putApplet();
        if (badge == P_OLD) putBadge();
    }
    if (zone == P_OLD && zoneHost()[0]) putZone();
    busy(L("Avisando al servidor de tus temas…", "Telling the server about your themes…",
           "Envoi de la liste des thèmes au serveur…", "Avisando o servidor sobre seus temas…"));
    tellThemes();
    askPlaza();
    plazaCount = 0;
    if (sel >= ROWS) sel = 0;
    done();
}

static void useGlobal(void)
{
    if (!server.custom && !serverErr) { say(C_TEXT, "%s", L("Ya se usa el servidor global.", "The global server is already in use.",
                "Le serveur global est déjà utilisé.", "O servidor global já está em uso.")); return; }
    EshopuServer s;
    eshopuServerGlobal(&s);
    if (!saveConfig(&s)) { sdError(); return; }
    say(C_OK, "%s", L("Servidor global elegido.", "Global server chosen.",
                "Serveur global choisi.", "Servidor global escolhido."));
    serverMoved();
}

static void useCustom(void)
{
    char host[64];
    SwkbdState kb;
    swkbdInit(&kb, SWKBD_TYPE_WESTERN, 2, ESHOPU_MAX_HOST);
    swkbdSetHintText(&kb, "192.168.1.20:8443");
    swkbdSetValidation(&kb, SWKBD_NOTEMPTY_NOTBLANK, 0, 0);
    swkbdSetInitialText(&kb, server.custom ? server.host : "");
    if (swkbdInputText(&kb, host, sizeof(host)) != SWKBD_BUTTON_CONFIRM) { say(C_SUB, "%s", L("Sin cambios.", "No changes.",
                "Aucun changement.", "Sem alterações.")); return; }
    char *h = host;   // typed with a scheme or a path? keep only host[:port]
    if (!strncmp(h, "https://", 8)) h += 8;
    else if (!strncmp(h, "http://", 7)) h += 7;
    char *slash = strchr(h, '/');
    if (slash) *slash = 0;
    EshopuServer s;
    int err = eshopuServerCustom(&s, h, NULL, NULL);
    if (err) { say(C_ERR, "%s", eshopuCfgError(err)); return; }
    if (!saveConfig(&s)) { sdError(); return; }
    say(C_INFO, "%s: %s", rowName(M_SERVER), s.host);
    testServer();
    serverMoved();
}

// Did the owner of eShop-U sign this file? The server only passes the signature on: it cannot make one.
static int ownerSigned(const char *path, const char *kind, const char *number, const uint8_t *sha)
{
    char text[ESHOPU_MOVED_MAX];
    return httpGet(path, text, sizeof(text)) == 200 && eshopuFileSigned(text, kind, number, sha);
}

// Install or update the plugin: the newest of the copy inside this app and the server's.
static void installPlugin(int all)
{
    char answer[256], ver[24];
    busy(L("Buscando la última versión…", "Looking for the latest version…",
                "Recherche de la dernière version…", "Procurando a última versão…"));
    u32 st = httpGet("/eshopu/plugin3ds/version", answer, sizeof(answer));
    done();
    serverVer = (st == 200 && jsonString(answer, "version", ver, sizeof(ver))) ? parseVersion(ver) : 0;
    if (serverVer && jsonString(answer, "series", ver, sizeof(ver)) && ver[0] == '1') serverVer |= SERIES1;
    int fromServer = serverVer > bundledVer;
    u32 best = fromServer ? serverVer : bundledVer, inst = installedVer();
    if (!best) { say(C_ERR, "%s", L("No hay plugin en la app ni en el servidor.", "No plugin in the app or on the server.",
                "Aucun plugin dans l'app ni sur le serveur.", "Nenhum plugin no app nem no servidor.")); return; }

    char body[160];
    if (all && inst >= best && !pluginMissing(best)) return;
    if (!all) {
        snprintf(body, sizeof(body), inst >= best ? L("Ya tienes la v%s, la más reciente. ¿Instalarla de nuevo?", "You have v%s, the latest. Install it again?",
                 "Vous avez la v%s, la plus récente. La réinstaller ?", "Você já tem a v%s, a mais recente. Instalar de novo?") :
                 L("¿Instalar la versión %s?", "Install version %s?", "Installer la version %s ?", "Instalar a versão %s?"), verText(best));
        if (!ask(rowName(M_PLUGIN), body)) return;
    }

    u8 *data = NULL;
    u32 len = 0;
    if (fromServer) {
        busy(L("Descargando el plugin…", "Downloading the plugin…",
                "Téléchargement du plugin…", "Baixando o plugin…"));
        st = httpFetch("/eshopu/plugin3ds/" PLUGIN_NAME, &data, &len, PLUGIN_MAX);
        uint8_t sha[32];
        if (st == 200 && data) eshopuSha256(data, len, sha);
        const int ours = st == 200 && data && versionOf(data, len) == serverVer &&
                         ownerSigned("/eshopu/plugin3ds/" PLUGIN_NAME ".sig", "plugin", verText(serverVer), sha);
        done();
        if (st == 200 && !ours) say(C_WARN, "%s", L("Esa versión no lleva la firma de eShop-U.", "That version does not have eShop-U's signature.",
                "Cette version n'a pas la signature d'eShop-U.", "Essa versão não tem a assinatura do eShop-U."));
        if (!ours) {
            say(C_WARN, "%s", L("La descarga falló; se usa la copia de la app.", "Download failed; using the app's copy.",
                "Échec du téléchargement ; copie de l'app utilisée.", "O download falhou; usando a cópia do app."));
            free(data);
            data = NULL;
            if (!bundledVer) return;
        }
    }
    if (!data) {
        FILE *f = fopen("romfs:/" PLUGIN_NAME, "rb");
        if (f) {
            fseek(f, 0, SEEK_END);
            len = ftell(f);
            fseek(f, 0, SEEK_SET);
            data = malloc(len);
            if (data && fread(data, 1, len, f) != len) { free(data); data = NULL; }
            fclose(f);
        }
        if (!data) { say(C_ERR, "%s", L("No se pudo leer el plugin de la app.", "Could not read the app's plugin.",
                "Lecture du plugin impossible.", "Não foi possível ler o plugin do app.")); return; }
    }

    busy(L("Instalando el plugin…", "Installing the plugin…",
                "Installation du plugin…", "Instalando o plugin…"));
    int ok = 0, fail = 0;
    mkdir(SD("/luma"), 0777);
    mkdir(SD("/luma/plugins"), 0777);
    for (int i = 0; i < ESHOP_COUNT; i++) {
        if (!isTarget(i)) continue;
        char dir[64], path[80];
        snprintf(dir, sizeof(dir), "sdmc:/luma/plugins/%s", kEshops[i].tid);
        mkdir(dir, 0777);
        pluginPath(i, path, sizeof(path));
        if (writeFile(path, data, len)) ok++;
        else fail++;
    }
    free(data);
    scanPlugins();
    done();
    if (fail || !ok) { sdError(); return; }
    say(C_OK, "Plugin v%s: %s", verText(installedVer()), L("instalado.", "installed.",
                "installé.", "instalado."));
    if (!all) say(C_TEXT, "%s", L("Activa el Plugin Loader (L + Abajo + SELECT).", "Turn on the Plugin Loader (L + Down + SELECT).",
                "Activez le Plugin Loader (L + Bas + SELECT).", "Ative o Plugin Loader (L + Baixo + SELECT)."));
}


// ---- this app ------------------------------------------------------------------------------------
// Downloads the server's .cia of this app and installs it on the SD card, like FBI does. 1 when it worked.
static int installApp(const char *build)
{
    EshopuSha sum;
    uint8_t sha[32];
    int foreign = 0;
    eshopuShaStart(&sum);
    char url[160], line[64];
    snprintf(url, sizeof(url), "https://%s/eshopu/app/eshopu-config.cia", server.host);
    httpcContext ctx;
    Handle cia = 0;
    u32 status = 0, size = 0, done = 0;
    u8 *buf = malloc(0x10000);
    if (!buf) return 0;
    busy(L("Descargando la app…", "Downloading the app…", "Téléchargement de l'app…", "Baixando o app…"));
    Result rc = httpcOpenContext(&ctx, HTTPC_METHOD_GET, url, 1);
    if (R_SUCCEEDED(rc)) {
        rc = httpcSetSSLOpt(&ctx, SSLCOPT_DisableVerify);
        if (R_SUCCEEDED(rc)) rc = httpcAddRequestHeaderField(&ctx, "User-Agent", "eShop-U Config/" APP_VERSION);
        if (R_SUCCEEDED(rc)) rc = httpcBeginRequest(&ctx);
        if (R_SUCCEEDED(rc)) rc = httpcGetResponseStatusCode(&ctx, &status);
        if (R_SUCCEEDED(rc)) rc = httpcGetDownloadSizeState(&ctx, NULL, &size);
        if (R_SUCCEEDED(rc) && (status != 200 || !size)) rc = -1;
        if (R_SUCCEEDED(rc) && R_SUCCEEDED(rc = amInit())) {
            rc = AM_StartCiaInstall(MEDIATYPE_SD, &cia);
            Result more = HTTPC_RESULTCODE_DOWNLOADPENDING;
            while (R_SUCCEEDED(rc) && more == (Result) HTTPC_RESULTCODE_DOWNLOADPENDING) {
                u32 got = 0, written = 0;
                more = httpcDownloadData(&ctx, buf, 0x10000, &got);
                if (got) rc = FSFILE_Write(cia, &written, done, buf, got, 0);
                eshopuShaAdd(&sum, buf, got);
                done += got;
                snprintf(line, sizeof(line), "%s %lu %%", L("Instalando la app…", "Installing the app…", "Installation de l'app…", "Instalando o app…"),
                         (unsigned long) (done / (size / 100 + 1)));
                busyText = line;
                render();
            }
            if (R_SUCCEEDED(rc) && (R_FAILED(more) || done != size)) rc = -1;
            eshopuShaEnd(&sum, sha);
            if (R_SUCCEEDED(rc) && !ownerSigned("/eshopu/app/eshopu-config.cia.sig", "app", build, sha)) { foreign = 1; rc = -1; }     // cancelled below
            if (cia) {
                if (R_SUCCEEDED(rc)) rc = AM_FinishCiaInstall(cia);
                else AM_CancelCIAInstall(cia);
            }
            amExit();
        }
        httpcCloseContext(&ctx);
    }
    free(buf);
    busyText = NULL;
    if (foreign) {
        say(C_ERR, "%s", L("No se instaló: no lleva la firma de eShop-U.", "Not installed: it does not have eShop-U's signature.",
                           "Non installée : sans la signature d'eShop-U.", "Não instalado: sem a assinatura do eShop-U."));
        return 0;
    }
    if (R_FAILED(rc)) {
        say(C_ERR, "%s (%08lX)", L("No se pudo instalar la app.", "Could not install the app.", "Installation de l'app impossible.",
                                   "Não foi possível instalar o app."), (unsigned long) rc);
        return 0;
    }
    appOnHome = 1;
    return 1;
}

// The server's app is newer? Offer it. 1: installed, and this copy has to close.
static int offerUpdate(void)
{
    char ver[24], build[12], body[200];
    offered = 1;
    if (envIsHomebrew() || !jsonString(appAnswer, "name", ver, sizeof(ver)) || !jsonString(appAnswer, "build", build, sizeof(build))
        || atoi(build) <= APP_BUILD) return 0;
    snprintf(body, sizeof(body), L("Hay una versión nueva de eShop-U Config: %s (tienes la %s).\n\n¿Actualizar ahora? La app se volverá a abrir.",
             "A new version of eShop-U Config is out: %s (you have %s).\n\nUpdate now? The app will open again.",
             "Nouvelle version d'eShop-U Config : %s (vous avez la %s).\n\nMettre à jour ? L'app se rouvrira.",
             "Há uma versão nova do eShop-U Config: %s (você tem a %s).\n\nAtualizar agora? O app abrirá de novo."), ver, APP_VERSION);
    if (!ask(L("Actualización", "Update", "Mise à jour", "Atualização"), body)) return 0;
    romfsExit();                      // it is a file of the app that is about to be replaced
    if (!installApp(build)) { romfsInit(); return 0; }
    aptSetChainloader(APP_TITLE, MEDIATYPE_SD);
    return 1;
}

static void toggleOption(int i)
{
    int *o = i == M_NOTICES ? &options.notices : &options.debug;
    *o = !*o;
    if (!saveConfig(&server)) { *o = !*o; sdError(); return; }
    if (i == M_DEBUG)
        say(options.debug ? C_WARN : C_OK, "%s", options.debug ?
            L("Textos y registros activados (carpeta /eshopu).", "Texts and logs are on (/eshopu folder).", "Textes et journaux activés (/eshopu).", "Textos e registros ativados (/eshopu).") :
            L("Textos y registros desactivados.", "Texts and logs are off.", "Textes et journaux désactivés.", "Textos e registros desativados."));
    else if (!options.notices)
        say(C_TEXT, "%s", L("Notificaciones desactivadas.", "Notifications are off.", "Notifications désactivées.", "Notificações desativadas."));
    else {
        const Result rc = noticePost("eShop-U", L("Las notificaciones están activadas.", "Notifications are on.", "Les notifications sont activées.", "As notificações estão ativadas."));
        if (R_FAILED(rc)) say(C_ERR, "%s (%08lX)", L("La consola no aceptó la notificación.", "The console refused the notification.", "Notification refusée par la console.", "O console recusou a notificação."), (unsigned long) rc);
        else say(C_OK, "%s", L("Activadas: mira la lista del menú HOME.", "On: look at the HOME Menu's list.", "Activées : voir la liste du menu HOME.", "Ativadas: veja a lista do menu HOME."));
    }
}

static void pickServer(void)
{
    const int c = choose(rowName(M_SERVER), L("Global: el de eShop-U.\n\nPropio: la dirección de tu servidor.", "Global: eShop-U's.\n\nOwn: your server's address.",
                                             "Global : celui d'eShop-U.\n\nPersonnel : l'adresse de votre serveur.", "Global: o do eShop-U.\n\nPróprio: o endereço do seu servidor."),
                         "Global", L("Propio…", "Own…", "Personnel…", "Próprio…"));
    if (c == 1) useGlobal();
    else if (!c) useCustom();
}

// ---- Nintendo Zone's server ----------------------------------------------------------------------
static void setZone(const char *host)   // "": the eShop's
{
    char was[sizeof(options.zone)];
    strcpy(was, options.zone);
    snprintf(options.zone, sizeof(options.zone), "%s", host);
    if (!saveConfig(&server)) { strcpy(options.zone, was); sdError(); return; }
    say(C_INFO, "%s: %s", rowName(M_ZONESERVER), host[0] ? host : server.host);
    scanPatches();
    if (zone == P_OLD && zoneHost()[0]) putZone();
}

static void typeZone(void)
{
    char host[64];
    SwkbdState kb;
    swkbdInit(&kb, SWKBD_TYPE_WESTERN, 2, 40);
    swkbdSetHintText(&kb, L("192.168.1.20 (vacío: el de la eShop)", "192.168.1.20 (empty: same as the eShop)", "192.168.1.20 (vide : celui de l'eShop)", "192.168.1.20 (vazio: o da eShop)"));
    swkbdSetInitialText(&kb, options.zone);
    if (swkbdInputText(&kb, host, sizeof(host)) != SWKBD_BUTTON_CONFIRM) return;
    char *h = !strncmp(host, "https://", 8) ? host + 8 : host;
    h[strcspn(h, "/")] = 0;
    if (h[0] && (strlen(h) > ESHOPU_MAX_ZONE || strchr(h, ':') || !eshopuValidHost(h))) {
        say(C_ERR, "%s", L("Zone: hasta 18 letras y sin puerto.", "Zone: up to 18 characters, without a port.", "Zone : 18 lettres au plus, sans port.", "Zone: até 18 letras e sem porta."));
        return;
    }
    setZone(h);
}

static void pickZone(void)
{
    const int c = choose(rowName(M_ZONESERVER), L("Buscar: las Zones que hay en tu red.\n\nEscribir: la dirección de cualquier otra.", "Search: the Zones on your network.\n\nType: the address of any other.",
                                                 "Chercher : les Zones de votre réseau.\n\nÉcrire : l'adresse d'une autre.", "Buscar: as Zones da sua rede.\n\nDigitar: o endereço de outra."),
                         L("Buscar", "Search", "Chercher", "Buscar"), L("Escribir…", "Type…", "Écrire…", "Digitar…"));
    if (!c) typeZone();
    if (c != 1) return;
    static FoundZone zones[ZONE_FOUND];
    busy(L("Buscando Zones…", "Looking for Zones…", "Recherche de Zones…", "Procurando Zones…"));
    const int n = findZones(zones, zoneHost());
    done();
    if (!n) { say(C_WARN, "%s", L("No se encontró ninguna Zone en tu red.", "No Zones found on your network.", "Aucune Zone sur votre réseau.", "Nenhuma Zone na sua rede.")); return; }
    for (int i = 0; i < n; i++) {
        char title[40], body[160];
        snprintf(title, sizeof(title), "Zone %d / %d", i + 1, n);
        snprintf(body, sizeof(body), "%s\n\n%s%s", zones[i].name, zones[i].host, strcmp(zones[i].host, zoneHost()) ? "" :
                 L("\n\nEs la que usas ahora.", "\n\nThe one in use now.", "\n\nCelle utilisée.", "\n\nA que você usa agora."));
        const int a = choose(title, body, L("Usar esta", "Use this one", "Choisir", "Usar esta"), i + 1 < n ? L("Siguiente", "Next", "Suivante", "Próxima") : L("Cancelar", "Cancel", "Annuler", "Cancelar"));
        if (a == 1) { setZone(zones[i].host); return; }
        if (a < 0) return;
    }
}

// ---- the store that opens --------------------------------------------------------------------------
static int useEshopu(void)
{
    const int aside = options.aside;
    options.nintendo = options.aside = 0;
    if (!saveConfig(&server)) { options.nintendo = 1; options.aside = aside; sdError(); return 0; }
    scanPatches();
    say(C_OK, "%s", L("La eShop vuelve a abrir eShop-U.", "The eShop opens eShop-U again.", "L'eShop ouvre de nouveau eShop-U.", "A eShop volta a abrir o eShop-U."));
    if (aside & ASIDE_APPLET && (applet == P_OFF || applet == P_OLD)) putApplet();
    if (aside & ASIDE_THEMES && themes == P_OFF) putThemes();
    scanPatches();
    if (badge == P_OLD) putBadge();
    return 1;
}

static void useNintendo(void)
{
    if (!ask(rowName(M_STORE), L("La eShop abrirá la tienda de Nintendo. Temas, Añadir fondos y las compras de Badge Arcade quedan en pausa.\n\nSi usas "
                                 "Nimbus, elige Nintendo en él para entrar con tu cuenta.",
                                 "The eShop will open Nintendo's store. Themes, Add funds and Badge Arcade's purchases are paused.\n\nIf you use "
                                 "Nimbus, choose Nintendo in it to use your account.",
                                 "L'eShop ouvrira la boutique de Nintendo. Thèmes, fonds et achats de Badge Arcade en pause.\n\nSi vous utilisez "
                                 "Nimbus, choisissez-y Nintendo pour votre compte.",
                                 "A eShop abrirá a loja da Nintendo. Temas, fundos e compras do Badge Arcade ficam em pausa.\n\nSe você usa o "
                                 "Nimbus, escolha Nintendo nele para usar sua conta."))) return;
    if (installedVer() && installedVer() < bundledVer) installPlugin(1);          // an older one does not know this option
    options.nintendo = 1;
    if (!saveConfig(&server)) { options.nintendo = 0; sdError(); return; }
    int which = 0;
    const int ok = patchesAside(&which);
    options.aside = which;
    if (which & (ASIDE_THEMES | ASIDE_SHOP)) restart = 1;
    if (!saveConfig(&server) || !ok) { sdError(); return; }
    say(C_OK, "%s", restart ? L("Tienda de Nintendo elegida. Reinicia la consola.", "Nintendo's store chosen. Restart the console.",
                                "Boutique de Nintendo choisie. Redémarrez.", "Loja da Nintendo escolhida. Reinicie o console.") :
                              L("La eShop abre la tienda de Nintendo.", "The eShop opens Nintendo's store.", "L'eShop ouvre la boutique de Nintendo.", "A eShop abre a loja da Nintendo."));
}

static void pickStore(void)
{
    if (!options.nintendo) useNintendo();
    else if (ask(rowName(M_STORE), L("¿Volver a eShop-U? Los parches en pausa se ponen otra vez.", "Go back to eShop-U? The paused patches are put back.",
                                     "Revenir à eShop-U ? Les patchs en pause sont remis.", "Voltar ao eShop-U? Os patches em pausa são recolocados."))) useEshopu();
}

#include "setup.h"

static void installAll(void)
{
    if (!ask(rowName(M_ALL), themesNote())) return;
    installPlugin(1);
    if (themes != P_ON) putThemes();
    if (applet == P_OFF || applet == P_OLD) putApplet();
    if (badge == P_OFF || badge == P_OLD) putBadge();
    if ((zone == P_OFF || zone == P_OLD) && zoneHost()[0]) putZone();
    char build[12];
    if (!appOnHome && jsonString(appAnswer, "build", build, sizeof(build)) && installApp(build))
        say(C_OK, "%s", L("eShop-U Config está en el menú HOME.", "eShop-U Config is on the HOME Menu.", "eShop-U Config est dans le menu HOME.", "eShop-U Config está no menu HOME."));
    scanPatches();
    if (applet == P_MISSING)
        say(C_WARN, "%s", L("Falta Añadir fondos: ábrelo una vez en la eShop.", "Add funds is left: open it once in the eShop.",
                            "Reste Ajouter des fonds : ouvrez-le dans l'eShop.", "Falta Adicionar fundos: abra uma vez na eShop."));
    setupScan();
    if (setupBad()) setupRun();
}

// ---- special Miis ---------------------------------------------------------------------------------

static void getMiis(void)
{
    static SpecialMii list[MIIS_MOST];
    static char had[MIIS_HAD];
    char key[17];
    u8 *data;
    u32 len;
    busy(L("Buscando Miis…", "Looking for Miis…", "Recherche de Mii…", "Procurando Miis…"));
    const u32 status = httpFetch("/eshopu/miis", &data, &len, MIIS_BYTES);
    const int n = status == 200 ? miisRead(data, len, list) : 0;
    free(data);
    done();
    if (!n) {
        say(status == 200 || status == 404 ? C_INFO : C_ERR, "%s", status == 200 || status == 404 ?
            L("Este servidor no tiene Miis especiales.", "This server has no special Miis.", "Ce serveur n'a pas de Mii spéciaux.", "Este servidor não tem Miis especiais.") :
            L("El servidor no responde.", "The server does not answer.", "Le serveur ne répond pas.", "O servidor não responde."));
        return;
    }
    readText(SD(MIIS_FILE), had, sizeof(had));
    int fresh = 0;
    for (int i = 0; i < n; i++) { miiKey(&list[i], key); fresh += !noticeSeen(had, key); }
    if (!fresh && !ask(rowName(M_MIIS), L("Ya recibiste los de este servidor.\n\n¿Recibirlos otra vez?", "You already received this server's.\n\nReceive them again?",
               "Vous avez déjà reçu ceux de ce serveur.\n\nLes recevoir à nouveau ?", "Você já recebeu os deste servidor.\n\nReceber de novo?"))) return;
    busy(L("Avisando a la Plaza…", "Telling the Plaza…", "Envoi à la place…", "Avisando a Praça…"));
    int sent = 0, waiting = 0, r = 0;
    Result why = 0;
    for (int i = 0; i < n; i++) {
        miiKey(&list[i], key);
        if (fresh && noticeSeen(had, key)) continue;
        r = miiDeliver(&list[i], &why);
        if (r < 0) break;
        if (r) sent++; else waiting++;
        if (!noticeSeen(had, key)) noticeAdd(had, sizeof(had), key);
    }
    done();
    if (sent) writeText(SD(ESHOPU_LINK_DIR), SD(MIIS_FILE), had);
    if (sent) say(C_OK, L("Miis especiales en camino: %d. Abre la Plaza Mii.", "Special Miis on their way: %d. Open Mii Plaza.",
                          "Mii spéciaux en route : %d. Ouvrez la place Mii.", "Miis especiais a caminho: %d. Abra a Praça Mii."), sent);
    else if (waiting && r >= 0) say(C_INFO, "%s", L("Ya están esperando: abre la Plaza Mii.", "They are already waiting: open Mii Plaza.",
                                          "Ils attendent déjà : ouvrez la place Mii.", "Já estão esperando: abra a Praça Mii."));
    if (r == MIIS_NOPLAZA) say(C_WARN, "%s", L("Activa antes StreetPass en la Plaza Mii.", "First turn on StreetPass in Mii Plaza.",
                                               "Activez d'abord StreetPass sur la place Mii.", "Ative antes o StreetPass na Praça Mii."));
    else if (r == MIIS_FULL) say(C_WARN, "%s", L("El buzón está lleno: visita la Plaza Mii.", "The mailbox is full: visit Mii Plaza.",
                                                 "La boîte est pleine : visitez la place Mii.", "A caixa está cheia: visite a Praça Mii."));
    else if (r == MIIS_BUSY) say(C_WARN, "%s", L("StreetPass está ocupado: prueba otra vez.", "StreetPass is busy: try again.",
                                                 "StreetPass est occupé : réessayez.", "O StreetPass está ocupado: tente de novo."));
    else if (r == MIIS_FAIL) say(C_ERR, L("La Plaza no los aceptó (%08lX).", "The Plaza did not take them (%08lX).",
                                          "La place les a refusés (%08lX).", "A Praça não os aceitou (%08lX)."), (unsigned long) why);
}

// They come by themselves when the eShop opens (the plugin): here they are turned off, or received at once.
static void pickMiis(void)
{
    if (options.miis) {
        const int c = choose(rowName(M_MIIS), L("Los Miis especiales de tu servidor, con pantalón dorado, llegan solos a la Plaza Mii de StreetPass al abrir la eShop.",
                                               "Your server's special Miis, with golden trousers, reach StreetPass Mii Plaza by themselves when you open the eShop.",
                                               "Les Mii spéciaux de votre serveur, au pantalon doré, arrivent d'eux-mêmes sur la place Mii StreetPass quand vous ouvrez l'eShop.",
                                               "Os Miis especiais do seu servidor, de calças douradas, chegam sozinhos à Praça Mii do StreetPass quando você abre a eShop."),
                             L("Recibir ya", "Get them now", "Recevoir", "Receber já"), L("Desactivar", "Turn off", "Désactiver", "Desativar"));
        if (c < 0) return;
        if (c == 1) { getMiis(); return; }
    }
    options.miis = !options.miis;
    if (!saveConfig(&server)) { options.miis = !options.miis; sdError(); return; }
    say(options.miis ? C_OK : C_TEXT, "%s", options.miis ? L("Llegarán al abrir la eShop.", "They will come when you open the eShop.", "Ils arriveront à l'ouverture de l'eShop.", "Chegarão ao abrir a eShop.") :
        L("Los Miis especiales ya no llegarán.", "Special Miis will not come any more.", "Les Mii spéciaux ne viendront plus.", "Os Miis especiais não chegarão mais."));
}

#include "plaza.h"

static void runMenu(int i)
{
    if (options.nintendo && (i == M_ALL || i == M_THEMES || i == M_APPLET || i == M_BADGE)) {     // they are for eShop-U's
        pickStore();
        if (options.nintendo) return;
        scanPatches();
        if (i != M_ALL) return;
    }
    if (i == M_SETUP) setupRun();
    else if (i == M_ALL) installAll();
    else if (i == M_STORE) pickStore();
    else if (i == M_PLUGIN) installPlugin(0);
    else if (i == M_SERVER) pickServer();
    else if (i == M_ZONESERVER) pickZone();
    else if (i == M_MIIS) pickMiis();
    else if (i == M_PLAZA) { plazaRun(); return; }
    else if (i == M_NOTICES || i == M_DEBUG) toggleOption(i);
    else togglePatch(i);
    scanPatches();
    setupScan();
}

int main(void)
{
    romfsInit();
    gfxInitDefault();
    gfxSet3D(true);
    C3D_Init(C3D_DEFAULT_CMDBUF_SIZE);
    C2D_Init(C2D_DEFAULT_MAX_OBJECTS);
    C2D_Prepare();
    topTarget = C2D_CreateScreenTarget(GFX_TOP, GFX_LEFT);
    topRight = C2D_CreateScreenTarget(GFX_TOP, GFX_RIGHT);
    bottomTarget = C2D_CreateScreenTarget(GFX_BOTTOM, GFX_LEFT);
    textBuf = C2D_TextBufNew(4096);
    sheet = C2D_SpriteSheetLoad("romfs:/gfx/sprites.t3x");
    httpcInit(0);
    sfxStart();
    LightLock_Init(&picLock);
    hidSetRepeatParameters(20, 6);

    findLanguage();
    loadConfig();
    scanTitles();
    int here = 0;                               // the region: the eShop this console has
    for (int i = ESHOP_COUNT; i--;) if (eshopInstalled[i]) here = i;
    appletRegion((u32) strtoull(kEshops[here].tid, NULL, 16));
    scanPlugins();
    scanPatches();
    setupScan();
    if (serverErr) say(C_ERR, "%s", L("config.ini no válido: se usa el servidor global.", "Invalid config.ini: using the global server.",
                                      "config.ini non valide : serveur global utilisé.", "config.ini inválido: usando o servidor global."));
    else if (appletRenewed) say(C_WARN, "%s", L("Añadir fondos se renueva: ábrelo una vez en la eShop.", "Add funds is being renewed: open it once in the eShop.",
                                                "Ajouter des fonds change : ouvrez-le une fois dans l'eShop.", "Adicionar fundos mudou: abra uma vez na eShop."));
    else if (setupBad()) say(C_WARN, "%s", L("Falta algo: elige Revisar la instalación.", "Something is missing: choose Check the setup.",
                                             "Il manque quelque chose : Vérifier l'installation.", "Falta algo: escolha Verificar a instalação."));

    // While the main thread draws, or waits in a question: core 0, a little below it.
    s32 prio = 0x30;
    svcGetThreadPriority(&prio, CUR_THREAD_HANDLE);
    Thread asking = threadCreate(askServer, NULL, 0x4000, prio + 1, -2, false);

    for (int i = 0; i < 20 && aptMainLoop(); i++) { hidScanInput(); render(); }   // let go of launch input
    while (aptMainLoop()) {
        hidScanInput();
        u32 k = hidKeysDown();
        if (k & KEY_START) {
            sfx(SFX_BACK);
            if (restart && ask(L("¿Reiniciar ahora?", "Restart now?", "Redémarrer maintenant ?", "Reiniciar agora?"),
                               L("Los parches se aplican al reiniciar la consola.", "The patches apply when the console restarts.",
                                 "Les patchs s'appliquent au redémarrage.", "Os patches são aplicados ao reiniciar.")))
                APT_HardwareResetAsync();
            break;
        }
        sel = scrollKeys(&menuScroll, hidKeysDownRepeat(), sel, ROWS);
        scrollTouch(&menuScroll, ROWS);
        int x, y, go = (k & KEY_A) != 0;
        if (tapped(&x, &y)) {
            const int i = scrollTapped(&menuScroll, ROWS, x, y);
            if (i >= 0) { sel = i; go = 1; }
        }
        if (go) { sfx(SFX_OK); runMenu(sel); }
        if (leaving) break;
        if (asked && newAddress) {
            newAddress = 0;
            serverMoved();
            say(C_OK, "%s", L("El servidor global tiene una dirección nueva: guardada.", "The global server has a new address: saved.",
                              "Le serveur global a une nouvelle adresse : enregistrée.", "O servidor global tem um endereço novo: salvo."));
        }
        if (asked && !offered) {
            showNotices();
            if (offerUpdate()) break;
        }
        render();
    }

    if (asking) {
        picStop = 1;
        if (!asked || picThreads[0]) { busyText = L("Cerrando…", "Closing…", "Fermeture…", "Fechando…"); render(); render(); }
        threadJoin(asking, U64_MAX);
        threadFree(asking);
    }
    picsEnd();
    sfxEnd();
    httpcExit();
    if (sheet) C2D_SpriteSheetFree(sheet);
    C2D_TextBufDelete(textBuf);
    C2D_Fini();
    C3D_Fini();
    gfxExit();
    romfsExit();
    return 0;
}
