// See themeadd.h.
#include "themeadd.h"
#include <string.h>

#define PIECE 0x20000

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

int themeAdd(const u8 *data, u32 len, int *step, Result *why)
{
    u32 head[4], sizes[2][2];                       // the theme's index, ticket, TMD, contents; index and size of each
    u64 pack;
    *step = 1;
    *why = -1;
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
    Handle h = 0;
    Result rc = amInit();
    if (R_FAILED(rc)) { *why = rc; return 0; }
    *step = 2;                                        // the permission: this theme and the ones the console had
    if (R_SUCCEEDED(rc = AMNET_InstallTicketBegin(&h))) {
        rc = put(h, ticket, ticketLen);
        if (R_SUCCEEDED(rc)) rc = AMNET_InstallTicketFinish(h);
        else AMNET_InstallTicketAbort(h);
    }
    if (R_SUCCEEDED(rc) && count) {
        u16 index[2] = {0};
        for (u32 i = 0; i < count; i++) index[i] = (u16) sizes[i][0];
        *step = 3;
        rc = AMNET_InstallTitleBegin(MEDIATYPE_SD, pack, false);
        if (R_FAILED(rc)) {                           // one that was left halfway
            AM_DeletePendingTitle(MEDIATYPE_SD, pack);
            rc = AMNET_InstallTitleBegin(MEDIATYPE_SD, pack, false);
        }
        if (R_SUCCEEDED(rc)) {
            *step = 4;                                // the pack's list of contents
            if (R_SUCCEEDED(rc = AMNET_InstallTmdBegin(&h))) {
                rc = put(h, tmd, tmdLen);
                if (R_SUCCEEDED(rc)) rc = AMNET_InstallTmdFinish(h, true);
                else AMNET_InstallTmdAbort(h);
            }
            if (R_SUCCEEDED(rc)) { *step = 5; rc = AMNET_CreateImportContentContexts(count, index); }
            for (u32 i = 0; R_SUCCEEDED(rc) && i < count; content += sizes[i++][1]) {
                *step = 6 + (int) i;
                if (R_FAILED(rc = AMNET_InstallContentBegin(&h, index[i]))) break;
                rc = put(h, content, sizes[i][1]);
                if (R_SUCCEEDED(rc)) rc = AMNET_InstallContentFinish(h);
                else AMNET_InstallContentCancel(h);
            }
            if (R_SUCCEEDED(rc)) { *step = 8; rc = AMNET_InstallTitleFinish(); }
            if (R_SUCCEEDED(rc)) { *step = 9; rc = AMNET_CommitImportTitles(MEDIATYPE_SD, 1, false, &pack); }
            else AMNET_InstallTitleAbort();
        }
    }
    amExit();
    *why = rc;
    return R_SUCCEEDED(rc);
}
