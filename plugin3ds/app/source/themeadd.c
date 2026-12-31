// See themeadd.h.
#include "themeadd.h"
#include <stdio.h>
#include <string.h>

#define PIECE 0x20000
#define TMD_CONTENTS 0xB04                 // the records of the contents: id (4 bytes), index, type, size, hash

static Result put(Handle to, const u8 *data, u32 len)
{
    Result rc = 0;
    for (u32 at = 0, wrote; R_SUCCEEDED(rc) && at < len; at += wrote) {
        const u32 n = len - at < PIECE ? len - at : PIECE;
        wrote = 0;
        rc = FSFILE_Write(to, &wrote, at, data + at, n, 0);
        if (R_SUCCEEDED(rc) && !wrote) rc = -1;
    }
    return rc;
}

// Packs of themes only: Americas, Europe, Japan.
static int isPack(u64 id)
{
    const u32 low = (u32) id & ~0xFFu, last = (u32) id & 0xFF;
    return id >> 32 == 0x0004008C && last < 10 && (low == 0x8F00 || low == 0x9800 || low == 0x8200);
}

typedef struct { const u8 *data; u32 index, len; } Part;

enum { WHOLE, ADDED, WHOLE_PLAIN, WAYS };
// One way of installing it. WHOLE: the pack's list of contents (TMD) and all the parts, for a pack that is new or has
// changed. ADDED: only the theme, into the pack as it is on the card: the console refuses the list it already has.
// WHOLE_PLAIN: as WHOLE, but the list does not make its own places for the parts.
static Result install(int way, u64 pack, const u8 *tmd, u32 tmdLen, const Part *all, u32 count, int *step)
{
    Handle h = 0;
    Part parts[2];
    u16 index[2] = {0};
    u32 n = 0;
    for (u32 i = 0; i < count; i++)
        if (way != ADDED || all[i].index) { index[n] = (u16) all[i].index; parts[n++] = all[i]; }
    if (!n) return 0;                                 // it was there already: the permission is enough
    *step = 3;
    Result rc = AMNET_InstallTitleBegin(MEDIATYPE_SD, pack, false);
    if (R_FAILED(rc)) {                               // one that was left halfway
        AM_DeletePendingTitle(MEDIATYPE_SD, pack);
        rc = AMNET_InstallTitleBegin(MEDIATYPE_SD, pack, false);
    }
    if (R_FAILED(rc)) return rc;
    if (way != ADDED) {
        *step = 4;
        if (R_SUCCEEDED(rc = AMNET_InstallTmdBegin(&h))) {
            rc = put(h, tmd, tmdLen);
            if (R_SUCCEEDED(rc)) rc = AMNET_InstallTmdFinish(h, way == WHOLE);
            else AMNET_InstallTmdAbort(h);
        }
    }
    if (R_SUCCEEDED(rc)) { *step = 5; rc = AMNET_CreateImportContentContexts(n, index); }
#ifdef THEME_REFUSE                                   // tests in the emulator: the first ways, one bit each, are refused
    if (THEME_REFUSE >> way & 1) rc = 0xD8A08004;
#endif
    for (u32 i = 0; R_SUCCEEDED(rc) && i < n; i++) {
        *step = 6 + (int) i;
        if (R_FAILED(rc = AMNET_InstallContentBegin(&h, index[i]))) break;
        rc = put(h, parts[i].data, parts[i].len);
        if (R_SUCCEEDED(rc)) rc = AMNET_InstallContentFinish(h);
        else AMNET_InstallContentCancel(h);
    }
    if (R_SUCCEEDED(rc)) { *step = 8; rc = AMNET_InstallTitleFinish(); }
    if (R_SUCCEEDED(rc)) { *step = 9; rc = AMNET_CommitImportTitles(MEDIATYPE_SD, 1, false, &pack); }
    else AMNET_InstallTitleAbort();
    return rc;
}

int themeAdd(const u8 *data, u32 len, const char *onCard, int *step, Result *why, char *trail, u32 trailSize)
{
    u32 head[4], sizes[2][2];                       // the theme's index, ticket, TMD, contents; index and size of each
    u64 pack;
    *step = 1;
    *why = -1;
    trail[0] = 0;
    if (len < 32 || memcmp(data, "ESHOPUT1", 8)) return 0;
    memcpy(&pack, data + 8, 8);
    memcpy(head, data + 16, 16);
    const u32 ticketLen = head[1], tmdLen = head[2], count = head[3];
    if (!isPack(pack) || count > 2 || len < 32 + count * 8) return 0;
    memcpy(sizes, data + 32, count * 8);
    u64 total = 32ULL + count * 8 + ticketLen + tmdLen;
    for (u32 i = 0; i < count; i++) total += sizes[i][1];
    if (total != len) return 0;

    const u8 *ticket = data + 32 + count * 8, *tmd = ticket + ticketLen, *content = tmd + tmdLen;
    Part parts[2];
    for (u32 i = 0; i < count; content += sizes[i++][1]) parts[i] = (Part) {content, sizes[i][0], sizes[i][1]};
    // The pack is on the card as the server has it: the same content 0 (names and icons of all its themes).
    int same = 0;
    if (onCard && tmdLen >= TMD_CONTENTS + 4) {
        const u8 *id = tmd + TMD_CONTENTS;
        char row[40];
        snprintf(row, sizeof(row), "%016llX:0-%02X%02X%02X%02X,", (unsigned long long) pack, id[0], id[1], id[2], id[3]);
        same = strstr(onCard, row) != NULL;
    }
    Handle h = 0;
    Result rc = amInit();
    if (R_FAILED(rc)) { *why = rc; return 0; }
    *step = 2;                                        // the permission: this theme and the ones the console had
    if (R_SUCCEEDED(rc = AMNET_InstallTicketBegin(&h))) {
        rc = put(h, ticket, ticketLen);
        if (R_SUCCEEDED(rc)) rc = AMNET_InstallTicketFinish(h);
        else AMNET_InstallTicketAbort(h);
    }
    u32 at = snprintf(trail, trailSize, "pack %016llX parts %lu same %d ticket %08lX\n", (unsigned long long) pack, (unsigned long) count, same, (unsigned long) rc);
    if (R_SUCCEEDED(rc) && count) {
        static const u8 order[2][WAYS] = {{WHOLE, ADDED, WHOLE_PLAIN}, {ADDED, WHOLE, WHOLE_PLAIN}};
        for (int i = 0; i < WAYS; i++) {
            const int way = order[same][i];
            rc = install(way, pack, tmd, tmdLen, parts, count, step);
            if (at < trailSize) at += snprintf(trail + at, trailSize - at, "way %d step %d %08lX\n", way, *step, (unsigned long) rc);
            if (R_SUCCEEDED(rc)) break;
        }
    }
    amExit();
    *why = rc;
    return R_SUCCEEDED(rc);
}
