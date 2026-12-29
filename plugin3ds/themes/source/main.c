// eShop-U Temas: test program for reviving the HOME menu's Theme Shop on a real console (Luma3DS).
//
// A: read only. Writes to sdmc:/eshopu/themes/
//      addresses.txt  the web addresses the HOME menu, BOSS and NIM have in memory (nothing else of them)
//      spotpass.bin   what this console's own PS service gives for encrypting zeros as SpotPass data with
//                     one fixed IV: our server uses it to pack our own files. No key is read or saved.
// X: makes the HOME menu ask our server for the Theme Shop's pages, and the system's shop module (NIM) for its
//    catalogue and downloads. Only in memory: turning the console off or restarting it undoes it, and nothing
//    on the NAND is touched. The system update check goes there too, because the Theme Shop stops without an answer:
//    our server always says "up to date", so until the restart System Settings says the same.
// Y: puts in place, or takes away, the patch for the purchase applet (Mint): the plugin writes it the first time
//    "add funds" is opened in the eShop. It changes web addresses and what the applet says when it signs in to the
//    shop (this console's eShop-U identity: the file is private). Luma3DS applies it to that applet only.
// B: after X, asks NIM to connect with the shop, as any program that uses its nim:s service does, and writes what
//    it answers (result codes), where it looked for addresses and which ones it has then to nim.txt.
// SELECT: what the console has of our theme pack: its tickets, the themes each one allows and the ones on the SD
//    (also in installed.txt). If our first test ticket is still there, SELECT again deletes that one and nothing
//    else: with two tickets the HOME menu can go by the old one and not show the themes got later.
#include <3ds.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/stat.h>
#include "eshopu_config.h"

Result svcMapProcessMemoryEx(Handle dst, u32 to, Handle src, u32 from, u32 size, u32 flags);
Result svcUnmapProcessMemoryEx(Handle dst, u32 to, u32 size);
void svcFlushEntireDataCache(void);

#define DIR "sdmc:/eshopu/themes"
#define STREAM (256 * 1024)   // the largest file we can pack
#define TOTAL 9                // addresses redirect() changes
static const char IV[] = "eShop-U tema";   // 12 characters

static EshopuServer server;

static const struct { u32 high, low; const char *name; } PROGRAMS[] = {
    {0x00040030, 0x00008F02, "HOME"}, {0x00040030, 0x00009802, "HOME"}, {0x00040030, 0x00008202, "HOME"},
    {0x00040130, 0x00003402, "BOSS"}, {0x00040130, 0x00002C02, "NIM"},
};

static FILE *report;   // B: where programs() notes NIM's memory regions (address, size, state, rights)

typedef void (*Visit)(const char *name, char *mem, u32 size, u32 address, void *arg);

// Calls visit() with each section (text, rodata, data) of the programs whose name is in `which`.
static int programs(const char *which, Visit visit, void *arg)
{
    static u32 pids[64];
    s32 n = 0;
    int found = 0;
    Result rc = svcGetProcessList(&n, pids, 64);
    if (R_FAILED(rc)) { printf("Lista de procesos: %08lX\n", rc); return 0; }
    for (s32 i = 0; i < n; i++) {
        Handle proc;
        if (R_FAILED(svcOpenProcess(&proc, pids[i]))) continue;
        s64 title = 0, info[6] = {0};   // Luma3DS: title id; sizes of text, rodata, data; their addresses
        rc = svcGetProcessInfo(&title, proc, 0x10001);
        const char *name = NULL;
        for (size_t k = 0; k < sizeof(PROGRAMS) / sizeof(*PROGRAMS); k++)
            if (R_SUCCEEDED(rc) && (u32) ((u64) title >> 32) == PROGRAMS[k].high && (u32) title == PROGRAMS[k].low) name = PROGRAMS[k].name;
        if (name && strstr(which, name)) {
            found++;
            for (int k = 0; k < 6; k++) svcGetProcessInfo(&info[k], proc, 0x10002 + k);
            for (int k = 0; k < 3; k++) {
                const u32 size = ((u32) info[k] + 0xFFF) & ~0xFFF, from = (u32) info[k + 3], window = 0x0E000000;
                if (!size || size > 0x00800000 || !from) continue;
                rc = svcMapProcessMemoryEx(CUR_PROCESS_HANDLE, window, proc, from, size, 0);
                if (R_FAILED(rc)) { printf("%s, parte %d: %08lX\n", name, k, rc); continue; }
                visit(name, (char *) window, size, from, arg);
                svcUnmapProcessMemoryEx(CUR_PROCESS_HANDLE, window, size);
            }
            // NIM copies its addresses to its working memory when the console starts: look there too
            const u32 last = (u32) info[5] + (((u32) info[2] + 0xFFF) & ~0xFFF);
            for (u32 at = last; !strcmp(name, "NIM") && last > 0x00100000 && at < 0x10000000;) {
                MemInfo mem;
                PageInfo page;
                if (R_FAILED(svcQueryProcessMemory(&mem, &page, proc, at)) || !mem.size) break;
                const u32 from = mem.base_addr > last ? mem.base_addr : last, end = mem.base_addr + mem.size, window = 0x0E000000;
                if (end <= at) break;
                if (report && mem.state != MEMSTATE_FREE)
                    fprintf(report, "region %08lX %08lX state %lu perm %lu\n", from, end - from, (u32) mem.state, (u32) mem.perm);
                if (mem.state != MEMSTATE_FREE && mem.state != MEMSTATE_IO && mem.state != MEMSTATE_SHARED &&
                    (mem.perm & MEMPERM_READWRITE) == MEMPERM_READWRITE && end - from <= 0x00800000) {
                    rc = svcMapProcessMemoryEx(CUR_PROCESS_HANDLE, window, proc, from, end - from, 0);
                    if (R_SUCCEEDED(rc)) {
                        visit("NIM+", (char *) window, end - from, from, arg);
                        svcUnmapProcessMemoryEx(CUR_PROCESS_HANDLE, window, end - from);
                    } else printf("NIM %08lX: %08lX\n", from, rc);
                }
                at = end;
            }
        }
        svcCloseHandle(proc);
    }
    return found;
}

static bool printable(char c) { return c >= 0x20 && c < 0x7F; }

typedef struct { FILE *file; int count; } Listing;

static void listAddresses(const char *name, char *mem, u32 size, u32 address, void *arg)
{
    Listing *l = arg;
    for (u32 i = 0; i < size;) {
        u32 n = 0;
        while (i + n < size && printable(mem[i + n])) n++;
        if (n >= 10 && n < 300 && i + n < size && !mem[i + n]) {
            char text[301];
            memcpy(text, mem + i, n);
            text[n] = 0;
            if (strstr(text, "://") || strstr(text, "nintendo.net") || strstr(text, "nintendowifi.net")) {
                char *query = strchr(text, '?');
                if (query) query[1] = 0;   // no private values
                fprintf(l->file, "%s %08lX %s\n", name, address + i, text);
                l->count++;
            }
        }
        i += n + 1;
    }
}

static void redirect(const char *name, char *mem, u32 size, u32 address, void *arg)
{
    (void) address;
    static const struct { const char *name, *from, *after; } PLACES[] = {
        {"HOME", "https://npdl.cdn.nintendowifi.net", "/p01/nsa/%s/thm"},   // the shop's pages (4)
        {"HOME", "https://npfl.c.app.nintendowifi.net", "/p01/filelist/"},     // the list of theme details
        {"NIM", "https://ecs.c.shop.nintendowifi.net", "/ecs/services/"},      // catalogue, tickets (2)
        {"NIM", "https://ninja.ctr.shop.nintendo.net", "/ninja/ws/"},
        {"NIM", "https://nus.c.shop.nintendowifi.net", "/nus/services/"},      // "is there a system update?"
        {"NIM", "https://ias.c.shop.nintendowifi.net", "/ias/services/"},      // (only in its working memory)
        {"NIM", "https://cas.c.shop.nintendowifi.net", "/cas/services/"},
    };
    int *counts = arg;                          // [0] in the programs, [1] in NIM's working memory
    const bool extra = !strcmp(name, "NIM+");
    char to[64];
    snprintf(to, sizeof(to), "https://%s", server.host);
    const u32 m = strlen(to);
    for (size_t p = 0; p < sizeof(PLACES) / sizeof(*PLACES); p++) {
        const u32 n = strlen(PLACES[p].from), a = strlen(PLACES[p].after);
        if (m > n || strncmp(name, PLACES[p].name, strlen(PLACES[p].name))) continue;
        for (u32 i = 0; i + n + a < size; i++) {
            if (mem[i] == 'h' && !memcmp(mem + i, to, m) && !memcmp(mem + i + m, PLACES[p].after, a)) counts[extra]++;   // done before
            if (mem[i] != 'h' || memcmp(mem + i, PLACES[p].from, n) || memcmp(mem + i + n, PLACES[p].after, a)) continue;
            const u32 rest = strnlen(mem + i + n, size - i - n);
            if (i + n + rest >= size) continue;
            memcpy(mem + i, to, m);
            memmove(mem + i + m, mem + i + n, rest);
            memset(mem + i + m + rest, 0, n - m);
            i += m + rest;
            counts[extra]++;
        }
    }
}

static bool saveStream(void)
{
    u8 *zeros = calloc(1, STREAM), *out = malloc(STREAM);
    Result rc = zeros && out ? psInit() : -1;
    if (R_SUCCEEDED(rc)) {
        for (u32 at = 0; at < STREAM && R_SUCCEEDED(rc); at += 0x4000) {   // the counter starts at 1, 16 bytes each
            const u32 counter = __builtin_bswap32(1 + at / 16);
            u8 iv[16];
            memcpy(iv, IV, 12);
            memcpy(iv + 12, &counter, 4);
            rc = PS_EncryptDecryptAes(0x4000, zeros + at, out + at, PS_ALGORITHM_CTR_ENC, PS_KEYSLOT_38, iv);
        }
        psExit();
    }
    bool ok = R_SUCCEEDED(rc);
    if (!ok) printf("Cifrado: %08lX\n", rc);
    if (ok) {
        FILE *f = fopen(DIR "/spotpass.bin", "wb");
        ok = f && fwrite(IV, 1, 12, f) == 12 && fwrite(out, 1, STREAM, f) == STREAM;
        if (f && fclose(f)) ok = false;
        if (!ok) printf("No se pudo escribir en la SD.\n");
    }
    free(zeros);
    free(out);
    return ok;
}

#define PATCH_FROM DIR "/applet.ips"
#define PATCH_DIR "sdmc:/luma/titles/000400300000CE02"
#define PATCH_TO PATCH_DIR "/code.ips"

static size_t readFile(const char *path, u8 *out, size_t size)
{
    FILE *f = fopen(path, "rb");
    if (!f) return 0;
    const size_t n = fread(out, 1, size, f);
    fclose(f);
    return n;
}

static void appletPatch(void)
{
    static u8 ours[8193], placed[8193];
    const size_t a = readFile(PATCH_FROM, ours, sizeof(ours)), b = readFile(PATCH_TO, placed, sizeof(placed));
    if (b) {
        if (a != b || memcmp(ours, placed, a)) { printf("\x1b[31mHay otro parche en ese lugar; no lo toco.\x1b[0m\n"); return; }
        printf(remove(PATCH_TO) ? "No se pudo quitar.\n" : "Parche del applet: quitado\n");
        return;
    }
    if (a < 16 || a > 8192 || memcmp(ours, "PATCH", 5) || memcmp(ours + a - 3, "EOF", 3)) {
        printf("\x1b[31mFalta el parche: entra antes en la eShop,\nen la pantalla para agregar fondos.\x1b[0m\n");
        return;
    }
    mkdir("sdmc:/luma/titles", 0777);
    mkdir(PATCH_DIR, 0777);
    FILE *f = fopen(PATCH_TO, "wb");
    bool ok = f && fwrite(ours, 1, a, f) == a;
    if (f && fclose(f)) ok = false;
    if (!ok) remove(PATCH_TO);
    printf(ok ? "\x1b[32mParche del applet: puesto\x1b[0m\n" : "\x1b[31mNo se pudo escribir.\x1b[0m\n");
}

// One request to nim:s. The answer is only its result code.
static Result nimAsk(Handle nim, const char *what, u32 header, const u32 *words, int n)
{
    u32 *cmd = getThreadCommandBuffer();
    cmd[0] = header;
    for (int i = 0; i < n; i++) cmd[1 + i] = words[i];
    Result rc = svcSendSyncRequest(nim);
    if (R_SUCCEEDED(rc)) rc = cmd[1];
    fprintf(report, "%s %08lX\n", what, rc);
    printf("%s: %08lX\n", what, rc);
    return rc;
}

static void nimTest(void)
{
    static u8 work[0x20000] __attribute__((aligned(0x1000)));
    static const char name[] = "TIN", value[] = "56789";   // what the eShop sets
    report = fopen(DIR "/nim.txt", "w");
    if (!report) { printf("No se pudo escribir en la SD.\n"); return; }
    u32 wifi = 0;
    if (R_SUCCEEDED(acInit())) {
        for (int i = 0; i < 150 && !wifi; i++, svcSleepThread(100000000LL)) ACU_GetWifiStatus(&wifi);
        acExit();
    }
    fprintf(report, "server %s wifi %lu\n", server.host, wifi);
    printf("Conectando (puede tardar un minuto)...\n");
    gfxFlushBuffers();
    Handle nim = 0;
    Result rc = srvGetServiceHandle(&nim, "nim:s");
    fprintf(report, "nim:s %08lX\n", rc);
    if (R_SUCCEEDED(rc)) {
        nimAsk(nim, "inicio", 0x003F0000, NULL, 0);
        nimAsk(nim, "registro", 0x003C0002, (const u32[]) {IPC_Desc_CurProcessId(), IPC_Desc_MoveHandles(1)}, 2);
        nimAsk(nim, "TIN", 0x000B0084, (const u32[]) {sizeof(name), sizeof(value), IPC_Desc_StaticBuffer(sizeof(name), 0), (u32) name,
               IPC_Desc_StaticBuffer(sizeof(value), 1), (u32) value}, 6);
        nimAsk(nim, "conexion", 0x00570082, (const u32[]) {(u32) work, sizeof(work), IPC_Desc_Buffer(sizeof(work), IPC_BUFFER_W), (u32) work}, 4);
        nimAsk(nim, "version", 0x000A0000, NULL, 0);   // is there a system update? Only asks (our server, after X)
        svcCloseHandle(nim);
    } else printf("nim:s: %08lX\n", rc);
    rc = srvGetServiceHandle(&nim, "nim:aoc");      // the service for add-on content, such as themes
    fprintf(report, "nim:aoc %08lX\n", rc);
    if (R_SUCCEEDED(rc)) {
        nimAsk(nim, "temas", 0x00210000, NULL, 0);
        nimAsk(nim, "hora", 0x00250000, NULL, 0);      // RefreshServerTime
        nimAsk(nim, "saldo", 0x00180000, NULL, 0);     // GetBalance
        svcCloseHandle(nim);
    } else printf("nim:aoc: %08lX\n", rc);
    Listing l = {report, 0};
    programs("NIM", listAddresses, &l);
    fclose(report);
    report = NULL;
    printf("\x1b[32mListo. Abre ftpd.\x1b[0m\n");
}

#define PACK 0x0004008C00008F09ULL
#define OLD_TICKET 0x000470BC605E447CULL   // "eShop-U pack 9": it allowed the first two themes
#define TICKET 0x0004505650634E83ULL       // "eShop-U pack 2 9", see tools/themesoap3ds.py

static void both(FILE *f, const char *text) { printf("%s", text); if (f) fputs(text, f); }

// Shows the pack's state. With `clean`, deletes the old ticket first. Returns whether the old ticket is there.
static bool installed(bool clean)
{
    static AM_TicketInfo tickets[16];
    static AM_ContentInfo contents[64];
    static u8 rights[0x84];
    char line[160];
    bool old = false;
    FILE *f = fopen(DIR "/installed.txt", "a");
    if (clean) {
        Result rc = amInit();                 // am:net
        if (R_SUCCEEDED(rc)) { rc = AMNET_DeleteTicket(PACK, OLD_TICKET); amExit(); }
        snprintf(line, sizeof(line), "Quitar el ticket viejo: %08lX\n", rc);
        both(f, line);
    }
    u32 n = 0, got = 0;
    Result rc = amAppInit();                  // am:app, the only one with the add-on functions
    if (R_FAILED(rc)) {
        snprintf(line, sizeof(line), "am:app: %08lX\n", rc);
        both(f, line);
        if (f) fclose(f);
        return false;
    }
    rc = AMAPP_GetDLCOrLicenseNumTickets(&n, PACK);
    if (R_SUCCEEDED(rc) && n) rc = AMAPP_ListDLCOrLicenseTicketInfos(&got, tickets, 0, n < 16 ? n : 16, PACK);
    snprintf(line, sizeof(line), "Tickets: %lu (%08lX)\n", n, rc);
    both(f, line);
    for (u32 i = 0; i < got && i < 16; i++) {
        const u64 id = tickets[i].ticketId;
        u32 records = 0, next = 0;
        memset(rights, 0, sizeof(rights));
        rc = AMAPP_GetDLCOrLicenseItemRights(&records, &next, rights, sizeof(rights), 3, 0, PACK, id);
        old |= id == OLD_TICKET;
        int at = snprintf(line, sizeof(line), " %s, temas:", id == OLD_TICKET ? "viejo" : id == TICKET ? "nuevo" : "otro");
        for (int k = 1; k < 64 && at < 130; k++)
            if (rights[4 + k / 8] >> (k % 8) & 1) at += snprintf(line + at, sizeof(line) - at, " %d", k);
        snprintf(line + at, sizeof(line) - at, " (%lu, %08lX)\n", records, rc);
        both(f, line);
    }
    u64 pack = PACK;
    AM_TitleInfo title = {0};
    rc = AMAPP_GetDLCTitleInfos(&title, &pack, 1, MEDIATYPE_SD);
    n = got = 0;
    Result rn = AMAPP_GetNumExistingDLCContentInfos(&n, PACK, MEDIATYPE_SD);
    if (R_SUCCEEDED(rn) && n) rn = AMAPP_ListExistingDLCContentInfos(&got, contents, 0, n < 64 ? n : 64, PACK, MEDIATYPE_SD);
    int at = snprintf(line, sizeof(line), "Paquete v%u (%08lX). En la SD:", title.version, rc);
    for (u32 i = 0; i < got && i < 64 && at < 130; i++) at += snprintf(line + at, sizeof(line) - at, " %u", contents[i].index);
    snprintf(line + at, sizeof(line) - at, " (%lu, %08lX)\n", n, rn);
    both(f, line);
    amExit();
    at = snprintf(line, sizeof(line), "Permitidos:");
    rc = amInit();
    if (R_SUCCEEDED(rc)) {                    // what the system itself says about each theme
        for (u16 k = 1; k < 64 && at < 130; k++) {
            u8 yes = 0;
            const Result rk = AM_CheckContentRights(&yes, PACK, k);
            if (R_FAILED(rk)) rc = rk;
            else if (yes) at += snprintf(line + at, sizeof(line) - at, " %u", k);
        }
        amExit();
    }
    snprintf(line + at, sizeof(line) - at, " (%08lX)\n", rc);
    both(f, line);
    if (f) { fputs("--\n", f); fclose(f); }
    return old;
}

int main(void)
{
    gfxInitDefault();
    consoleInit(GFX_TOP, NULL);
    mkdir("sdmc:/eshopu", 0777);
    mkdir(DIR, 0777);
    char text[512] = "";
    FILE *f = fopen("sdmc:" ESHOPU_CONFIG_FILE, "rb");
    if (f) { text[fread(text, 1, sizeof(text) - 1, f)] = 0; fclose(f); }
    if (!text[0] || eshopuConfigParse(text, &server)) eshopuServerGlobal(&server);
    printf("\x1b[33meShop-U Temas\x1b[0m (prueba)\n\nServidor: %s\n\n", server.host);
    printf("A  Guardar los datos de prueba en la SD\n   (solo lectura)\n\n");
    printf("X  Llevar la Tienda de Temas a eShop-U\n   (en memoria: se deshace al reiniciar)\n\n");
    printf("Y  Poner o quitar el parche del applet\n   de compras\n\n");
    printf("B  Probar la conexion de NIM (despues de X)\n\n");
    printf("SELECT  Revisar los temas instalados\n\n");
    printf("START  Salir\n\n");
    bool old = false;     // our first test ticket is there: SELECT again deletes it
    bool moved = false;   // X worked
    while (aptMainLoop()) {
        gspWaitForVBlank();
        hidScanInput();
        const u32 keys = hidKeysDown();
        if (keys & KEY_START) break;
        if (keys & KEY_A) {
            Listing l = {fopen(DIR "/addresses.txt", "w"), 0};
            if (l.file) {
                const int n = programs("HOME BOSS NIM", listAddresses, &l);
                fclose(l.file);
                printf("Direcciones: %d en %d programas\n", l.count, n);
            } else printf("No se pudo escribir en la SD.\n");
            if (saveStream()) printf("Cifrado: bien\n");
            printf("\x1b[32mListo. Abre ftpd.\x1b[0m\n");
        }
        if (keys & KEY_Y) appletPatch();
        if (keys & KEY_SELECT) {
            old = installed(old);
            if (old) printf("\x1b[33mPulsa SELECT otra vez para quitar solo el\nticket viejo de prueba.\x1b[0m\n");
            else printf("Revision terminada.\n");
        }
        if (keys & KEY_B) {
            if (moved) nimTest();
            else printf("Pulsa X primero.\n");
        }
        if (keys & KEY_X) {
            int counts[2] = {0};
            programs("HOME NIM", redirect, counts);
            const int count = counts[0];
            svcFlushEntireDataCache();
            printf("En la memoria de NIM: %d\n", counts[1]);
            moved = count >= TOTAL;
            if (moved)
                printf("\x1b[32mListo: abre Temas desde el menu HOME.\x1b[0m\n");
            else printf("\x1b[31mCambiadas %d de %d direcciones.\x1b[0m\n", count, TOTAL);
        }
    }
    gfxExit();
    return 0;
}
