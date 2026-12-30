// See hometheme.h.
#include "hometheme.h"
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/stat.h>

int writeFile(const char *path, const void *data, size_t len);     // main.c

#define SAVE_LEN   0x2CB0        // SaveData.dat is at least up to here
#define THEME_AT   0x13B8        // the theme in use: number (4), pack, kind, 2 unknown; then ten more for the shuffle
#define SHUFFLE_AT 0x141B
#define PIECE      0x20000

static Result openPlace(FS_Archive *ar, u32 id)
{
    const u32 path[3] = {MEDIATYPE_SD, id, 0};
    return FSUSER_OpenArchive(ar, ARCHIVE_EXTDATA, (FS_Path) {PATH_BINARY, sizeof(path), path});
}

static Result openFile(Handle *f, FS_Archive ar, const char *name, u32 flags, u32 *size)
{
    u64 n = 0;
    Result rc = FSUSER_OpenFile(f, ar, fsMakePath(PATH_ASCII, name), flags, 0);
    if (R_FAILED(rc)) return rc;
    if (R_FAILED(rc = FSFILE_GetSize(*f, &n))) FSFILE_Close(*f);
    *size = (u32) n;
    return rc;
}

static u8 *readAll(FS_Archive ar, const char *name, u32 least, u32 *size, Result *rc)
{
    Handle f;
    u32 got = 0;
    if (R_FAILED(*rc = openFile(&f, ar, name, FS_OPEN_READ, size))) return NULL;
    u8 *data = *size >= least && *size <= 0x10000 ? malloc(*size) : NULL;
    if (data && (R_FAILED(*rc = FSFILE_Read(f, &got, 0, data, *size)) || got != *size)) { free(data); data = NULL; }
    FSFILE_Close(f);
    return data;
}

// The whole file: `data`, then zeros. These files never change their size.
static Result writeAll(FS_Archive ar, const char *name, const u8 *data, u32 len)
{
    Handle f;
    u32 size, put;
    u8 *piece = malloc(PIECE);
    if (!piece) return -1;
    Result rc = openFile(&f, ar, name, FS_OPEN_WRITE, &size);
    if (R_FAILED(rc)) { free(piece); return rc; }
    if (len > size) rc = -1;
    for (u32 at = 0; R_SUCCEEDED(rc) && at < size; at += PIECE) {
        const u32 n = size - at < PIECE ? size - at : PIECE, there = at >= len ? 0 : len - at < n ? len - at : n;
        memset(piece, 0, n);
        if (there) memcpy(piece, data + at, there);
        rc = FSFILE_Write(f, &put, at, piece, n, at + n == size ? FS_WRITE_FLUSH : 0);
        if (R_SUCCEEDED(rc) && put != n) rc = -1;
    }
    FSFILE_Close(f);
    free(piece);
    return rc;
}

static int keep(const char *folder, const char *name, const u8 *data, u32 len)      // only the first time
{
    char path[96];
    struct stat st;
    snprintf(path, sizeof(path), "%s%s", folder, name);
    return stat(path, &st) == 0 || writeFile(path, data, len);
}

int homeThemePut(const u8 *body, u32 bodyLen, const u8 *music, u32 musicLen, const char *folder, Result *why)
{
    static const u32 homes[] = {0x82, 0x8F, 0x98}, caches[] = {0x2CC, 0x2CD, 0x2CE};   // Japan, Americas, Europe
    u8 region = 0;
    *why = cfguInit();
    if (R_SUCCEEDED(*why)) { *why = CFGU_SecureInfoGetRegion(&region); cfguExit(); }
    if (R_FAILED(*why)) return HT_FAIL;
    if (region > 2) return HT_NOPLACE;

    FS_Archive home, cache;
    if (R_FAILED(*why = openPlace(&home, homes[region]))) return HT_NOPLACE;
    if (R_FAILED(*why = openPlace(&cache, caches[region]))) { FSUSER_CloseArchive(home); return HT_NOPLACE; }
    u32 saveLen = 0, manageLen = 0, bodyMost = 0, musicMost = 0;
    Handle f;
    int done = HT_FAIL;
    u8 *save = readAll(home, "/SaveData.dat", SAVE_LEN, &saveLen, why);
    u8 *manage = save ? readAll(cache, "/ThemeManage.bin", 0x20, &manageLen, why) : NULL;
    if (!manage) { done = HT_NOPLACE; goto end; }
    if (R_FAILED(*why = openFile(&f, cache, "/BodyCache.bin", FS_OPEN_READ, &bodyMost))) { done = HT_NOPLACE; goto end; }
    FSFILE_Close(f);
    if (R_FAILED(*why = openFile(&f, cache, "/BgmCache.bin", FS_OPEN_READ, &musicMost))) { done = HT_NOPLACE; goto end; }
    FSFILE_Close(f);
    if (bodyLen > bodyMost || musicLen > musicMost) { done = HT_BAD; goto end; }
    mkdir(folder, 0777);
    if (!keep(folder, "/SaveData.dat", save, saveLen) || !keep(folder, "/ThemeManage.bin", manage, manageLen)) { done = HT_BACKUP; goto end; }

    // the theme first, and what says to use it last: if something fails halfway, the HOME Menu's choice has not changed
    if (R_FAILED(*why = writeAll(cache, "/BodyCache.bin", body, bodyLen))) goto end;
    if (R_FAILED(*why = writeAll(cache, "/BgmCache.bin", music, musicLen))) goto end;
    const u32 now[8] = {1, 0, bodyLen, musicLen, 0xFF, 1, 0xFF, 0x200};
    memcpy(manage, now, sizeof(now));
    if (R_FAILED(*why = writeAll(cache, "/ThemeManage.bin", manage, manageLen))) goto end;
    memset(save + THEME_AT, 0, 11 * 8);
    save[THEME_AT] = 0xFF;                  // its number: none of the bought ones
    save[THEME_AT + 5] = 3;                 // its kind: a theme
    save[SHUFFLE_AT] = 0;
    if (R_SUCCEEDED(*why = writeAll(home, "/SaveData.dat", save, saveLen))) done = HT_OK;
end:
    free(save);
    free(manage);
    FSUSER_CloseArchive(cache);
    FSUSER_CloseArchive(home);
    return done;
}
