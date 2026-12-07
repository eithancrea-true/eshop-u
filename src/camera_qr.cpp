#include "camera_qr.h"

#include <camera/camera.h>
#include <coreinit/cache.h>
#include <coreinit/dynload.h>
#include <coreinit/memdefaultheap.h>
#include <coreinit/thread.h>
#include <cstdio>
#include <cstring>

extern "C" {
#include "quirc/quirc.h"
}

// ---------------------------------------------------------------------------
// camera.rpl, loaded only when the store asks for the camera
// ---------------------------------------------------------------------------
typedef CAMHandle (*CAMInit_t)(int, CAMSetupInfo *, CAMError *);
typedef void (*CAMExit_t)(CAMHandle);
typedef CAMError (*CAMOpen_t)(CAMHandle);
typedef CAMError (*CAMClose_t)(CAMHandle);
typedef int32_t (*CAMGetMemReq_t)(CAMStreamInfo *);
typedef CAMError (*CAMSubmitTargetSurface_t)(CAMHandle, CAMSurface *);
typedef CAMError (*CAMCheckMemSegmentation_t)(void *, uint32_t);

static OSDynLoad_Module s_mod = nullptr;
static CAMInit_t p_CAMInit;
static CAMExit_t p_CAMExit;
static CAMOpen_t p_CAMOpen;
static CAMClose_t p_CAMClose;
static CAMGetMemReq_t p_CAMGetMemReq;
static CAMSubmitTargetSurface_t p_CAMSubmitTargetSurface;
static CAMCheckMemSegmentation_t p_CAMCheckMemSegmentation;

static bool load_camera_rpl() {
    if (s_mod) return true;
    if (OSDynLoad_Acquire("camera.rpl", &s_mod) != OS_DYNLOAD_OK) { s_mod = nullptr; return false; }
    bool ok = true;
#define FIND(name) ok &= OSDynLoad_FindExport(s_mod, OS_DYNLOAD_EXPORT_FUNC, #name, (void **) &p_##name) == OS_DYNLOAD_OK
    FIND(CAMInit);
    FIND(CAMExit);
    FIND(CAMOpen);
    FIND(CAMClose);
    FIND(CAMGetMemReq);
    FIND(CAMSubmitTargetSurface);
    FIND(CAMCheckMemSegmentation);
#undef FIND
    if (!ok) { OSDynLoad_Release(s_mod); s_mod = nullptr; }
    return ok;
}

// ---------------------------------------------------------------------------
// Capture: two NV12 surfaces queued to the camera; each decoded frame's luma (Y) plane is copied
// into one of two 640x480 grayscale buffers, and the newest complete one is published.
// ---------------------------------------------------------------------------
#define CAM_W 640
#define CAM_H 480
#define NSURF 2

static CAMHandle s_cam = -1;
static void *s_work = nullptr;
static CAMSurface s_surf[NSURF];
static uint8_t *s_gray[2] = {nullptr, nullptr};
static volatile int s_ready = -1;      // index of the newest complete gray buffer
static volatile uint32_t s_frames = 0;
static volatile bool s_running = false;

static void on_camera_event(CAMEventData *ev) {
    if (!ev || ev->eventType != CAMERA_DECODE_DONE || !s_running) return;
    void *buf = ev->decode.surfaceBuffer;
    if (!ev->decode.failed && buf) {
        DCInvalidateRange(buf, CAMERA_Y_BUFFER_SIZE);
        int w = s_ready == 0 ? 1 : 0;  // write into the buffer that is not the published one
        const uint8_t *src = (const uint8_t *) buf;
        uint8_t *dst = s_gray[w];
        for (int y = 0; y < CAM_H; y++) memcpy(dst + y * CAM_W, src + y * CAMERA_PITCH, CAM_W);
        s_ready  = w;
        s_frames = s_frames + 1;
    }
    for (int i = 0; i < NSURF; i++)  // queue the surface again for the next frame
        if (s_surf[i].surfaceBuffer == buf) { p_CAMSubmitTargetSurface(s_cam, &s_surf[i]); break; }
}

static void free_all() {
    for (int i = 0; i < NSURF; i++) {
        if (s_surf[i].surfaceBuffer) MEMFreeToDefaultHeap(s_surf[i].surfaceBuffer);
        s_surf[i].surfaceBuffer = nullptr;
    }
    for (auto &g : s_gray) {
        if (g) MEMFreeToDefaultHeap(g);
        g = nullptr;
    }
    if (s_work) MEMFreeToDefaultHeap(s_work);
    s_work = nullptr;
}

bool cam_running() { return s_running; }
uint32_t cam_frames() { return s_frames; }

int cam_start() {
    if (s_running) return 0;
    if (!load_camera_rpl()) return -100;
    CAMSetupInfo setup;
    memset(&setup, 0, sizeof(setup));
    setup.streamInfo.type   = CAMERA_STREAM_TYPE_1;
    setup.streamInfo.width  = CAM_W;
    setup.streamInfo.height = CAM_H;
    int32_t need = p_CAMGetMemReq(&setup.streamInfo);
    if (need <= 0) return -101;
    s_work = MEMAllocFromDefaultHeapEx((uint32_t) need, 256);
    if (!s_work) return -102;
    if (p_CAMCheckMemSegmentation(s_work, (uint32_t) need) != CAMERA_ERROR_OK) { free_all(); return -103; }
    setup.workMem.size     = (uint32_t) need;
    setup.workMem.pMem     = s_work;
    setup.eventHandler     = on_camera_event;
    setup.mode.forceDrc    = FALSE;
    setup.mode.fps         = CAMERA_FPS_15;
    setup.threadAffinity   = OS_THREAD_ATTRIB_AFFINITY_ANY;
    for (auto &g : s_gray) {
        g = (uint8_t *) MEMAllocFromDefaultHeapEx(CAM_W * CAM_H, 64);
        if (!g) { free_all(); return -104; }
    }
    for (int i = 0; i < NSURF; i++) {
        memset(&s_surf[i], 0, sizeof(s_surf[i]));
        s_surf[i].surfaceSize   = CAMERA_YUV_BUFFER_SIZE;
        s_surf[i].surfaceBuffer = MEMAllocFromDefaultHeapEx(CAMERA_YUV_BUFFER_SIZE, CAMERA_YUV_BUFFER_ALIGNMENT);
        s_surf[i].height        = CAM_H;
        s_surf[i].width         = CAM_W;
        s_surf[i].pitch         = CAMERA_PITCH;
        s_surf[i].alignment     = CAMERA_YUV_BUFFER_ALIGNMENT;
        if (!s_surf[i].surfaceBuffer) { free_all(); return -105; }
    }
    CAMError err = 0;
    s_ready  = -1;
    s_frames = 0;
    s_cam    = p_CAMInit(0, &setup, &err);
    if (s_cam < 0) { free_all(); return err ? -200 + err : -106; } // -2xx: CAMInit error
    s_running = true;
    err = p_CAMOpen(s_cam);
    if (err != CAMERA_ERROR_OK) {
        s_running = false;
        p_CAMExit(s_cam);
        s_cam = -1;
        free_all();
        return -300 + err; // -3xx: CAMOpen error
    }
    for (int i = 0; i < NSURF; i++) p_CAMSubmitTargetSurface(s_cam, &s_surf[i]);
    return 0;
}

static struct quirc *s_qr = nullptr;
static uint32_t s_scannedFrame = 0;

void cam_stop() {
    if (s_running) {
        s_running = false;
        p_CAMClose(s_cam);
        p_CAMExit(s_cam);
        s_cam = -1;
    }
    free_all();
    s_ready = -1;
    if (s_qr) { quirc_destroy(s_qr); s_qr = nullptr; }
}

size_t cam_preview_bmp(uint8_t *out, size_t cap) {
    int r = s_ready;
    if (r < 0 || !s_gray[r]) return 0;
    const int W = CAM_W / 2, H = CAM_H / 2;
    const size_t pal = 256 * 4, hdr = 14 + 40, img = (size_t) W * H, total = hdr + pal + img;
    if (cap < total) return 0;
    memset(out, 0, hdr);
    auto le32 = [](uint8_t *p, uint32_t v) { p[0] = v; p[1] = v >> 8; p[2] = v >> 16; p[3] = v >> 24; };
    out[0] = 'B'; out[1] = 'M';
    le32(out + 2, (uint32_t) total);
    le32(out + 10, (uint32_t) (hdr + pal));
    le32(out + 14, 40);
    le32(out + 18, W);
    le32(out + 22, H);
    out[26] = 1;  // planes
    out[28] = 8;  // bits per pixel
    le32(out + 34, (uint32_t) img);
    le32(out + 46, 256);
    for (int i = 0; i < 256; i++) {
        uint8_t *p = out + hdr + i * 4;
        p[0] = p[1] = p[2] = (uint8_t) i;
        p[3] = 0;
    }
    const uint8_t *g = s_gray[r];
    uint8_t *px = out + hdr + pal;
    for (int y = 0; y < H; y++) {  // BMP rows go bottom-up; 2x2 average
        const uint8_t *a = g + (size_t) (y * 2) * CAM_W, *b = a + CAM_W;
        uint8_t *d = px + (size_t) (H - 1 - y) * W;
        for (int x = 0; x < W; x++) d[x] = (uint8_t) ((a[2 * x] + a[2 * x + 1] + b[2 * x] + b[2 * x + 1] + 2) / 4);
    }
    return total;
}

bool cam_scan(char *out, size_t cap) {
    int r = s_ready;
    uint32_t f = s_frames;
    if (r < 0 || !s_gray[r] || f == s_scannedFrame || cap == 0) return false;
    s_scannedFrame = f;
    if (!s_qr) {
        s_qr = quirc_new();
        if (!s_qr) return false;
        if (quirc_resize(s_qr, CAM_W, CAM_H) < 0) { quirc_destroy(s_qr); s_qr = nullptr; return false; }
    }
    int w = 0, h = 0;
    uint8_t *img = quirc_begin(s_qr, &w, &h);
    memcpy(img, s_gray[r], (size_t) CAM_W * CAM_H);
    quirc_end(s_qr);
    int n = quirc_count(s_qr);
    for (int i = 0; i < n; i++) {
        static struct quirc_code code;  // big structs (about 13 KB): not on the server thread's stack
        static struct quirc_data data;
        quirc_extract(s_qr, i, &code);
        if (quirc_decode(&code, &data) != QUIRC_SUCCESS) {
            quirc_flip(&code);  // a mirrored code (the camera image is not flipped, but some screens are)
            if (quirc_decode(&code, &data) != QUIRC_SUCCESS) continue;
        }
        size_t len = (size_t) data.payload_len;
        if (len >= cap) len = cap - 1;
        memcpy(out, data.payload, len);
        out[len] = '\0';
        return true;
    }
    return false;
}

// The Wii U Menu calls this once the eShop is gone. Plugin memory is shared by every process, but the
// camera, its handle and the frame buffers (eShop heap) died with the eShop: only forget them. The QR
// reader's memory is the plugin's own (malloc), so it is freed for real.
void cam_forget() {
    s_running = false;
    s_cam     = -1;
    s_mod     = nullptr;
    s_work    = nullptr;
    s_ready   = -1;
    s_frames  = 0;
    for (auto &sf : s_surf) sf.surfaceBuffer = nullptr;
    for (auto &g : s_gray) g = nullptr;
    if (s_qr) { quirc_destroy(s_qr); s_qr = nullptr; }
    s_scannedFrame = 0;
}

const char *cam_error_text(int code) {
    switch (code) {
    case 0: return "ok";
    case -100: return "camera.rpl not available";
    case -101: return "CAMGetMemReq failed";
    case -102: return "not enough memory (work)";
    case -103: return "work memory not usable by the camera";
    case -104: return "not enough memory (frames)";
    case -105: return "not enough memory (surfaces)";
    case -106: return "CAMInit failed";
    default: return code <= -300 ? "CAMOpen failed" : (code <= -200 ? "CAMInit failed" : "error");
    }
}
