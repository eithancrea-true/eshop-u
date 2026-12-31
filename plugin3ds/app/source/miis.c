// See miis.h. The mailbox calls and layouts are the ones NetPass documents (https://gitlab.com/3ds-netpass/netpass,
// GPL-3.0). The only box touched is the Plaza's, and only to add a message to its inbox.
#include "miis.h"
#include "eshopu_config_smdh.h"      // eshopu-config.smdh as an array (app/Makefile makes it)
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <time.h>

#define PLAZA 0x020800
enum { BOX_INFO = 2, INBOX = 3, OUTBOX = 4 };
#define MESSAGE_MOST 0x19000
#define CEC_BUSY ((Result) 0xC8A10BF0)

typedef struct { u32 year; u8 month, day, weekday, hour, minute, second; u16 ms; } Stamp;
typedef struct {
    u16 magic, pad; u32 size, headers, body, title, title2, batch, transfer; u8 id[8]; u32 version; u8 id2[8];
    u8 to, method, unopened, isNew; u8 sender[8], sender2[8]; Stamp sent, received, created; u8 sends, forwards; u16 user;
} Message;
typedef struct { u16 magic, pad; u32 fileSize, mostSize, size, most, count, mostBatch, mostMessage; } Box;
typedef struct { u16 magic, pad; u32 title, priv; u8 type, enabled; u16 pad2; u8 key[32]; u32 pad3; Stamp seen; u8 unread, isNew, f5, f6; Stamp received; u32 pad4; Stamp other; } Info;
_Static_assert(sizeof(Message) == 0x70 && sizeof(Box) == 0x20 && sizeof(Info) == 0x60, "mailbox layout");
_Static_assert(sizeof(SpecialMii) == 266, "server's layout");

// the Plaza's message, from the start of its body
enum { B_MII = 0x36BC, B_COUNTRY = 0x3760, B_REGION = 0x3B60, B_HAT = 0x3F66, B_GREETING = 0x3F70, B_REPLIES = 0x3F92, B_RATED = 0x4482, B_PUZZLES = 0x45C4, B_NOW = 0x7280 };

static Handle cec;

static Result call(u32 *cmd)
{
    const Result rc = svcSendSyncRequest(cec);
    return R_FAILED(rc) ? rc : (Result) cmd[1];
}

static Result fileCall(int write, u32 path, u32 size, void *buf)
{
    u32 *cmd = getThreadCommandBuffer();
    cmd[0] = IPC_MakeHeader(write ? 0x11 : 0x12, 4, 4);
    cmd[1] = size; cmd[2] = PLAZA; cmd[3] = path; cmd[4] = 0;
    cmd[5] = IPC_Desc_CurProcessId(); cmd[6] = 0;
    cmd[7] = IPC_Desc_Buffer(size, write ? IPC_BUFFER_R : IPC_BUFFER_W); cmd[8] = (u32) buf;
    return call(cmd);
}

static Result readMessage(int outbox, u32 size, void *buf, u8 id[8])
{
    u32 *cmd = getThreadCommandBuffer();
    cmd[0] = IPC_MakeHeader(0x03, 4, 4);
    cmd[1] = PLAZA; cmd[2] = outbox; cmd[3] = 8; cmd[4] = size;
    cmd[5] = IPC_Desc_Buffer(8, IPC_BUFFER_R); cmd[6] = (u32) id;
    cmd[7] = IPC_Desc_Buffer(size, IPC_BUFFER_W); cmd[8] = (u32) buf;
    return call(cmd);
}

static Result writeMessage(u32 size, void *buf, u8 id[8], u8 key[32])   // the console signs it with the box's key
{
    u32 *cmd = getThreadCommandBuffer();
    cmd[0] = IPC_MakeHeader(0x07, 4, 6);
    cmd[1] = PLAZA; cmd[2] = 0; cmd[3] = 8; cmd[4] = size;
    cmd[5] = IPC_Desc_Buffer(size, IPC_BUFFER_R); cmd[6] = (u32) buf;
    cmd[7] = IPC_Desc_Buffer(32, IPC_BUFFER_R); cmd[8] = (u32) key;
    cmd[9] = IPC_Desc_Buffer(8, IPC_BUFFER_RW); cmd[10] = (u32) id;
    return call(cmd);
}

static void commit(void)
{
    static u32 nothing;
    u32 *cmd = getThreadCommandBuffer();
    cmd[0] = IPC_MakeHeader(0x09, 3, 2);
    cmd[1] = PLAZA; cmd[2] = 4; cmd[3] = 5;
    cmd[4] = IPC_Desc_Buffer(4, IPC_BUFFER_R); cmd[5] = (u32) &nothing;
    call(cmd);
}

static int scanning(void)
{
    u32 *cmd = getThreadCommandBuffer();
    cmd[0] = IPC_MakeHeader(0x0E, 0, 0);
    return R_SUCCEEDED(call(cmd)) && (cmd[2] == 3 || cmd[2] == 4);
}

// The format of a Mii in a message: 8 bytes of it in the clear, the rest encrypted by the console, and a check.
static Result wrap(const u8 mii[0x60], u8 out[0x70])
{
    // by hand, not with libctru's: the plugin runs inside an application that has its own applet session
    u32 *cmd = getThreadCommandBuffer();
    Handle applets, lock;
    Result rc = srvGetServiceHandle(&applets, "APT:U");
    if (R_FAILED(rc)) return rc;
    cmd[0] = IPC_MakeHeader(0x01, 1, 0);        // GetLockHandle
    cmd[1] = 0;
    rc = svcSendSyncRequest(applets);
    if (R_SUCCEEDED(rc)) rc = cmd[1];
    lock = cmd[5];
    svcCloseHandle(applets);                    // only one is open at a time, by whoever has the lock
    if (R_FAILED(rc)) return rc;
    if (R_SUCCEEDED(rc = svcWaitSynchronization(lock, 5000000000LL))) {
        if (rc) rc = MAKERESULT(RL_TEMPORARY, RS_WOULDBLOCK, RM_APPLET, RD_TIMEOUT);
        else {
            if (R_SUCCEEDED(rc = srvGetServiceHandle(&applets, "APT:U"))) {
                cmd[0] = IPC_MakeHeader(0x46, 4, 4);
                cmd[1] = 0x70; cmd[2] = 0x60; cmd[3] = 12; cmd[4] = 8;
                cmd[5] = IPC_Desc_Buffer(0x60, IPC_BUFFER_R); cmd[6] = (u32) mii;
                cmd[7] = IPC_Desc_Buffer(0x70, IPC_BUFFER_W); cmd[8] = (u32) out;
                rc = svcSendSyncRequest(applets);
                if (R_SUCCEEDED(rc)) rc = cmd[1];
                svcCloseHandle(applets);
            }
            svcReleaseMutex(lock);
        }
    }
    svcCloseHandle(lock);
    return rc;
}

static Stamp now(void)
{
    const time_t t = time(NULL);
    const struct tm *g = gmtime(&t);
    return (Stamp) {g->tm_year + 1900, g->tm_mon + 1, g->tm_mday, g->tm_wday, g->tm_hour, g->tm_min, g->tm_sec, 0};
}

int miisRead(const u8 *data, u32 len, SpecialMii *out)
{
    u32 n;
    if (len < 8 || memcmp(data, "ESMI", 4)) return 0;
    memcpy(&n, data + 4, 4);
    if (n > MIIS_MOST || len != 8 + n * sizeof(SpecialMii)) return 0;
    memcpy(out, data + 8, n * sizeof(SpecialMii));
    for (u32 i = 0; i < n; i++) out[i].country[31] = out[i].region[31] = 0;
    return n;
}

void miiKey(const SpecialMii *m, char out[17])
{
    for (int i = 0; i < 8; i++) snprintf(out + i * 2, 3, "%02x", m->id[i]);
}

// A box and the headers of its messages, or NULL.
static Box *readBox(u32 path, u32 *room, Result *why)
{
    Box head;
    if (R_FAILED(*why = fileCall(0, path, sizeof(head), &head)) || head.magic != 0x6262 || head.most > 1000 || head.count > head.most) return NULL;
    *room = sizeof(Box) + head.most * sizeof(Message);
    Box *b = calloc(1, *room);
    if (b && R_SUCCEEDED(*why = fileCall(0, path, *room, b)) && b->magic == 0x6262 && b->most == head.most && b->count <= b->most) return b;
    free(b);
    return NULL;
}

static int holds(const Box *b, const u8 id[8])
{
    const Message *m = (const Message *) (b + 1);
    for (u32 i = 0; i < b->count; i++) if (!memcmp(m[i].id, id, 8)) return 1;
    return 0;
}

static int deliver(const SpecialMii *it, Result *why)
{
    u32 room;
    int answer = MIIS_NOPLAZA;
    Info info;
    u8 *buf = NULL;
    Box *in = NULL, *out = readBox(OUTBOX, &room, why);
    if (!out || !out->count || R_FAILED(*why = fileCall(0, BOX_INFO, sizeof(info), &info)) || info.magic != 0x6363) goto end;

    // the Plaza's own message is the mould
    Message *own = (Message *) (out + 1);
    const u32 size = own->size;
    if (own->magic != 0x6060 || size > MESSAGE_MOST || own->headers < sizeof(Message) || own->headers > size || own->body > size ||
        size != own->headers + own->body + 32 || own->body < B_PUZZLES) goto end;
    answer = MIIS_FAIL;
    if (!(buf = calloc(1, size)) || R_FAILED(*why = readMessage(1, size, buf, own->id))) goto end;
    Message *m = (Message *) buf;
    u8 *body = buf + own->headers;
    if (m->magic != 0x6060 || m->size != size || m->headers != own->headers || m->body != own->body || memcmp(body + B_MII, "CFPB", 4)) goto end;

    static u8 plain[0x60], sealed[0x70];
    memcpy(plain, it->mii, sizeof(plain));
    if (R_FAILED(*why = wrap(plain, sealed))) goto end;
    memcpy(body + B_MII + 0x18, sealed, sizeof(sealed));
    for (int i = 0; i < 16; i++) {      // once per language
        memcpy(body + B_COUNTRY + i * 64, it->country, 64);
        memcpy(body + B_REGION + i * 64, it->region, 64);
    }
    // the last program it used: this app, not the user's own (the same parts as in an icon file, in another order)
    memcpy(body + 0x30, eshopu_config_smdh + 8, 0x2000);
    memset(body + 0x14, 0, 0x1C);       // no program number: it is not in the eShop as such
    memcpy(body + 0x2030, eshopu_config_smdh + 0x2038, 0x1688);
    memcpy(body + B_GREETING, it->greeting, 32);
    memset(body + B_GREETING + 32, 0, 2);
    if (it->greeting[16]) {      // a Plaza that was never updated has the shorter message and only the first hats
        const u32 hat = it->greeting[16] - 1;
        body[B_HAT] = hat < (own->body >= B_NOW ? 204 : 76) ? hat : 0;
    }
    memset(body + B_REPLIES, 0, B_RATED + 2 + 320 - B_REPLIES);     // the user's own replies and votes

    memcpy(m->id, it->id, 8);
    memcpy(m->id2, it->id, 8);
    memcpy(m->sender, it->mii + 4, 8);      // the made-up one of the Mii
    memcpy(m->sender2, it->mii + 4, 8);
    m->sent = m->received = m->created = now();
    m->unopened = m->isNew = 1;
    m->sends = 1;
    m->forwards = 0;

    if (!(in = readBox(INBOX, &room, why))) goto end;
    if (holds(in, m->id)) { answer = 0; goto end; }
    if (in->count >= in->most || in->size + size > in->mostSize || size > in->mostMessage) { answer = MIIS_FULL; goto end; }
    u8 id[8];
    memcpy(id, m->id, 8);
    if (R_FAILED(*why = writeMessage(size, buf, id, info.key))) goto end;

    // the console adds it to the list by itself, or does not
    free(in);
    if (!(in = readBox(INBOX, &room, why))) goto end;
    if (!holds(in, it->id)) {
        if (in->count >= in->most) goto end;
        memcpy((Message *) (in + 1) + in->count, m, sizeof(Message));
        in->count++;
        in->fileSize = sizeof(Box) + in->count * sizeof(Message);
        in->size += size;
        if (R_FAILED(*why = fileCall(1, INBOX, in->fileSize, in))) goto end;
    }
    // the green dot on the HOME Menu
    if (R_SUCCEEDED(fileCall(0, BOX_INFO, sizeof(info), &info)) && info.magic == 0x6363) {
        info.received = now();
        info.unread = info.isNew = 1;
        fileCall(1, BOX_INFO, sizeof(info), &info);
    }
    commit();
    answer = 1;
end:
    free(buf); free(in); free(out);
    return answer < 0 && *why == CEC_BUSY ? MIIS_BUSY : answer;
}

int miiDeliver(const SpecialMii *m, Result *why)
{
    *why = 0;
    if (R_FAILED(*why = srvGetServiceHandle(&cec, "cecd:s")) && R_FAILED(*why = srvGetServiceHandle(&cec, "cecd:u"))) return MIIS_FAIL;
    int r = MIIS_BUSY;
    for (int i = 0; i < 20 && r == MIIS_BUSY; i++) {     // the box is locked while StreetPass looks around
        if (i) svcSleepThread(500000000LL);
        if (!scanning()) r = deliver(m, why);
    }
    svcCloseHandle(cec);
    return r;
}
