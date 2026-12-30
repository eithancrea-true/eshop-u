// Theme Plaza's pictures in the list of eShop-U Config (included by main.c): each theme's icon and the top screen of the
// chosen one. Two threads bring them while the list moves, through the server: the console cannot open Theme Plaza's site by
// itself. Nothing is kept on the SD card.
#pragma once

#define PLAZA_TOPS 5
#define PLAZA_ICONS 6                           // asked for at once
enum { PIC_NONE, PIC_LOADING, PIC_READY, PIC_FAILED };
static LightLock picLock;                       // over all of this, and the list
static Thread picThreads[2];
static volatile int picStop, picPause;
static int picFirst;                            // the first row that is seen: its icon goes first
static u32 picTurn;                             // changes with the list
static u32 picWant;                             // the theme whose top screen is wanted
static C3D_Tex picIcons;                        // 8 x 4 squares of 64
static struct { u8 state, tries; u64 since; } picIcon[PLAZA_MOST];
static struct { C3D_Tex tex; u32 id, used; int state; float seen; u64 since; } picTop[PLAZA_TOPS];

static u8 *plazaFetchPicture(u32 id, const char *which, int *w, int *h)      // RGB, or NULL
{
    char path[80];
    u8 *png = NULL;
    u32 len;
    snprintf(path, sizeof(path), "/eshopu/plaza/pic?id=%lu&which=%s", (unsigned long) id, which);
    const u32 st = httpFetch(path, &png, &len, 2 << 20);
    u8 *rgb = st == 200 && png ? pngRead(png, len, w, h) : NULL;
    free(png);
    return rgb;
}

// Part of a picture into a texture (RGB565, in the GPU's order). toX and toY: multiples of 8.
static void paint(C3D_Tex *tex, int toX, int toY, int wide, int high, const u8 *rgb, int w, int fromX, int fromY)
{
    u16 *out = tex->data;
    for (int y = 0; y < high; y++)
        for (int x = 0; x < wide; x++) {
            const u8 *p = rgb + ((fromY + y) * w + fromX + x) * 3;
            out[(((toY + y) >> 3) * (tex->width >> 3) + ((toX + x) >> 3)) * 64 + ((x & 1) | (y & 1) << 1 | (x & 2) << 1 | (y & 2) << 2 | (x & 4) << 2 | (y & 4) << 3)] =
                (p[0] >> 3) << 11 | (p[1] >> 2) << 5 | p[2] >> 3;
        }
    C3D_TexFlush(tex);
}

static int nextIcons(int *rows, u32 *ids)       // the ones that are seen go first; one that failed has two more chances
{
    int count = 0;
    for (int n = 0; n < plazaCount && count < PLAZA_ICONS; n++) {
        const int i = (picFirst + n) % plazaCount;
        if (picIcon[i].state != PIC_NONE && !(picIcon[i].state == PIC_FAILED && picIcon[i].tries < 3 && osGetTime() - picIcon[i].since > 4000)) continue;
        picIcon[i].state = PIC_LOADING;
        picIcon[i].tries++;
        rows[count] = i;
        ids[count++] = plazaList[i].id;
    }
    return count;
}

static void bringIcons(const int *rows, const u32 *ids, int count, u32 turn)
{
    char path[160];
    u8 *data = NULL;
    u32 len = 0, at = 0;
    int n = snprintf(path, sizeof(path), "/eshopu/plaza/icons?ids=%lu", (unsigned long) ids[0]);
    for (int k = 1; k < count; k++) n += snprintf(path + n, sizeof(path) - n, ",%lu", (unsigned long) ids[k]);
    const u32 st = httpFetch(path, &data, &len, 1 << 20);
    for (int k = 0; k < count; k++) {                           // each one: its size, then its PNG
        u32 size = 0;
        int w = 0, h = 0;
        if (st == 200 && data && len - at >= 4) {
            memcpy(&size, data + at, 4);
            at += 4;
            if (size > len - at) size = len - at;
        }
        u8 *rgb = size ? pngRead(data + at, size, &w, &h) : NULL;
        at += size;
        LightLock_Lock(&picLock);
        if (turn == picTurn) {                                  // else the list is another one now
            const int i = rows[k], ok = rgb && w == 48 && h == 48;
            if (ok) paint(&picIcons, i % 8 * 64, i / 8 * 64, 48, 48, rgb, w, 0, 0);
            picIcon[i].since = osGetTime();
            picIcon[i].state = ok ? PIC_READY : PIC_FAILED;
        }
        LightLock_Unlock(&picLock);
        free(rgb);
    }
    free(data);
}

static int nextTop(void)
{
    int best = -1;
    if (!picWant) return -1;
    for (int i = 0; i < PLAZA_TOPS; i++) {
        if (picTop[i].id == picWant) {                          // here, coming, or it failed: again in a while
            if (picTop[i].state != PIC_FAILED || osGetTime() - picTop[i].since < 5000) return -1;
            picTop[i].state = PIC_LOADING;
            return i;
        }
        if (picTop[i].state != PIC_LOADING && picTop[i].seen <= 0 && (best < 0 || picTop[i].used < picTop[best].used)) best = i;
    }
    if (best >= 0) { picTop[best].id = picWant; picTop[best].state = PIC_LOADING; }
    return best;
}

static void picWork(void *topsFirst)
{
    while (!picStop) {
        int rows[PLAZA_ICONS], icons = 0, top = -1, w = 0, h = 0;
        u32 ids[PLAZA_ICONS];
        LightLock_Lock(&picLock);
        const u32 turn = picTurn;
        if (plazaView == 1 && !picPause) {
            if (topsFirst) top = nextTop();
            if (top < 0) icons = nextIcons(rows, ids);
            if (top < 0 && !icons) top = nextTop();
        }
        const u32 id = top >= 0 ? picTop[top].id : 0;
        LightLock_Unlock(&picLock);
        if (icons) { bringIcons(rows, ids, icons, turn); continue; }
        if (!id) { svcSleepThread(30000000LL); continue; }
        u8 *rgb = plazaFetchPicture(id, "top", &w, &h);         // nobody else touches it while it is loading
        const int ok = rgb && w >= 400 && h == 240;
        if (ok) paint(&picTop[top].tex, 0, 0, 400, 240, rgb, w, (w - 400) / 2, 0);
        LightLock_Lock(&picLock);
        picTop[top].since = osGetTime();
        picTop[top].state = ok ? PIC_READY : PIC_FAILED;
        LightLock_Unlock(&picLock);
        free(rgb);
    }
}

static void picsStart(void)
{
    if (picThreads[0]) return;
    int ok = C3D_TexInit(&picIcons, 512, 256, GPU_RGB565);
    for (int i = 0; i < PLAZA_TOPS; i++) ok = ok && C3D_TexInit(&picTop[i].tex, 512, 256, GPU_RGB565);
    if (!ok) return;                                            // no room: the list goes without them
    s32 prio = 0x30;
    svcGetThreadPriority(&prio, CUR_THREAD_HANDLE);
    for (int i = 0; i < 2; i++) picThreads[i] = threadCreate(picWork, (void *) i, 0x5000, prio + 1, -2, false);
}

static void picsEnd(void)                       // threads first, then their textures
{
    picStop = 1;
    for (int i = 0; i < 2; i++) if (picThreads[i]) { threadJoin(picThreads[i], U64_MAX); threadFree(picThreads[i]); }
}

static void picsNewList(void)                   // with the lock
{
    picTurn++;
    picFirst = 0;
    memset(picIcon, 0, sizeof(picIcon));
}

// The chosen theme's top screen is asked for once the choice rests, and appears little by little. Once per picture.
static void picsStep(u32 id)
{
    static u32 was, uses;
    static u64 since, last;
    const u64 now = osGetTime();
    const float step = (now - last > 50 ? 50 : now - last) / 220.0f;
    last = now;
    if (id != was) { was = id; since = now; }
    LightLock_Lock(&picLock);
    picWant = now - since > 200 ? id : 0;
    for (int i = 0; i < PLAZA_TOPS; i++) {
        const int on = picTop[i].id == id && picTop[i].state == PIC_READY;
        if (on) picTop[i].used = ++uses;
        picTop[i].seen += on ? step : -step;
        picTop[i].seen = picTop[i].seen < 0 ? 0 : picTop[i].seen > 1 ? 1 : picTop[i].seen;
    }
    LightLock_Unlock(&picLock);
}

static int picTopState(u32 id)
{
    for (int i = 0; i < PLAZA_TOPS; i++) if (picTop[i].id == id) return picTop[i].state;
    return PIC_NONE;
}

static void drawTops(u32 id)
{
    static const Tex3DS_SubTexture part = {400, 240, 0, 1, 400 / 512.0f, 1 - 240 / 256.0f};
    for (int on = 0; on < 2; on++)              // the ones going away, then the chosen one
        for (int i = 0; i < PLAZA_TOPS; i++) {
            if (picTop[i].seen <= 0 || (picTop[i].id == id) != on) continue;
            C2D_ImageTint tint;
            C2D_AlphaImageTint(&tint, picTop[i].seen);
            C2D_DrawImageAt((C2D_Image) {&picTop[i].tex, &part}, 0, 0, 0.5f, &tint, 1, 1);
        }
}

static void drawIcon(int i, float x, float y)
{
    roundRect(x, y, 48, 48, 4, RGB(0x3A, 0x3A, 0x43));
    if (picIcon[i].state != PIC_READY) return;
    const float ago = (osGetTime() - picIcon[i].since) / 200.0f, left = i % 8 * 64, top = i / 8 * 64;
    const Tex3DS_SubTexture part = {48, 48, left / 512, 1 - top / 256, (left + 48) / 512, 1 - (top + 48) / 256};
    C2D_ImageTint tint;
    C2D_AlphaImageTint(&tint, ago < 1 ? ago : 1);
    C2D_DrawImageAt((C2D_Image) {&picIcons, &part}, x, y, 0.5f, &tint, 1, 1);
}
