#include "dlqueue.h"
#include "config.h"
#include "sdfs.h"
#include "sha256.h"

#include <coreinit/thread.h>
#include <coreinit/time.h>
#include <nn/acp/drcled_c.h>
#include <nn/act/client_cpp.h>
#include <nsysnet/_netdb.h>
#include <nsysnet/_socket.h>
#include <notifications/notifications.h>

#include <cstdio>
#include <cstring>
#include <cstdlib>
#include <malloc.h>

// ---------------------------------------------------------------------------
// Tunables
// ---------------------------------------------------------------------------
#define DLQ_MAX        16                 // jobs held at once
#define QUEUE_PATH     "wiiu/eshop-u/queue.txt" // relative to the SD root
#define FIRST_WAIT_MS  12000              // let the network come up after the menu opens
#define IDLE_TICK_MS   250                // loop granularity (also the stop/pause latency)
#define NOTE_MS        6000               // HOME LED blink length when a job finishes
#define CHUNK          0x10000            // streaming buffer (also the SD write size)

// ---------------------------------------------------------------------------
// The queue (static → shared between the eShop and Wii U Menu processes)
// ---------------------------------------------------------------------------
struct Job {
    char     url[256];
    char     dest[16];
    char     file[72];
    char     sha[65];
    uint32_t size;    // expected total, 0 = unknown
    uint32_t got;     // bytes written so far (for the progress bar)
    int      state;   // DLQ_*
    char     err[32];
};

static Job          s_jobs[DLQ_MAX];
static volatile int s_count = 0;
static volatile int s_lock  = 0;   // tiny spin-guard around the array

static void q_lock()   { while (!__sync_bool_compare_and_swap(&s_lock, 0, 1)) OSSleepTicks(OSMillisecondsToTicks(1)); }
static void q_unlock() { __sync_lock_release(&s_lock); }

// ---------------------------------------------------------------------------
// Worker thread state (mirrors news_watch.cpp)
// ---------------------------------------------------------------------------
static OSThread       s_thread __attribute__((aligned(16)));
static uint8_t       *s_stack  = nullptr;
static volatile bool  s_run = false, s_started = false;
static volatile bool  s_paused = false; // an applet has the screen: no SD or network work
static volatile bool  s_busy   = false; // worker is mid-SD/network operation
static uint8_t        s_chunk[CHUNK] __attribute__((aligned(0x40)));
static int            s_sock = -1;
static OSTime         s_ledOffAt = 0;
static uint32_t       s_pid = 0;

static bool work_begin() {
    __atomic_store_n(&s_busy, true, __ATOMIC_SEQ_CST);
    if (s_paused || !s_run) { __atomic_store_n(&s_busy, false, __ATOMIC_SEQ_CST); return false; }
    return true;
}
static void work_end() { __atomic_store_n(&s_busy, false, __ATOMIC_SEQ_CST); }
static bool keep_going() { return s_run && !s_paused; }

// ---------------------------------------------------------------------------
// Validation (same rules as local_server.cpp's download handler)
// ---------------------------------------------------------------------------
static bool safe_name(const char *s, int maxLen) {
    int n = 0;
    for (; s[n]; n++) {
        char c = s[n];
        bool ok = (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || (c >= '0' && c <= '9') || c == '.' || c == '_' || c == '-';
        if (!ok || n >= maxLen) return false;
    }
    return n > 0 && s[0] != '.';
}
static bool ends_with(const char *s, const char *suf) {
    size_t a = strlen(s), b = strlen(suf);
    return a >= b && strcmp(s + a - b, suf) == 0;
}
// dest + file -> directory + path relative to the SD root. Homebrew only: plugins and apps.
static bool dest_path(const char *dest, const char *file, char *dir, int dirSz, char *path, int pathSz) {
    if (!safe_name(file, 64)) return false;
    const char *d = nullptr;
    if (strcmp(dest, "plugins") == 0 && ends_with(file, ".wps")) d = "wiiu/environments/aroma/plugins";
    else if (strcmp(dest, "apps") == 0 && (ends_with(file, ".wuhb") || ends_with(file, ".rpx"))) d = "wiiu/apps";
    if (!d) return false;
    snprintf(dir, dirSz, "%s", d);
    snprintf(path, pathSz, "%s/%s", d, file);
    return true;
}

// ---------------------------------------------------------------------------
// GamePad HOME LED + on-screen notification (same primitives as news_watch / assets)
// ---------------------------------------------------------------------------
static void led(bool on) {
    if (!s_pid) {
        nn::act::Initialize();
        s_pid = nn::act::GetPersistentId();
        for (uint8_t sl = 1; !s_pid && sl <= 12; sl++) s_pid = nn::act::GetPersistentIdEx(sl);
        nn::act::Finalize();
    }
    if (on) { if (s_pid) ACPTurnOnDrcLed(s_pid, (ACPDrcLedPattern) 1); }
    else ACPTurnOffDrcLed();
}
static void blink() { led(true); s_ledOffAt = OSGetTime() + OSMillisecondsToTicks(NOTE_MS); }
static void notify(const char *file) {
    char t[96];
    snprintf(t, sizeof(t), "eShop-U: downloaded %s", file);
    NotificationModule_AddInfoNotification(t);
}

// ---------------------------------------------------------------------------
// Persistence: one "url\tdest\tfile\tsha\tsize\tstate" line per job on the SD card
// ---------------------------------------------------------------------------
// Writes the queue to the SD with its own FS client. No pause gate: the eShop enqueues while the
// Wii U Menu worker is paused, and the foreground/background model keeps the two from writing at
// once (eShop foreground => menu worker paused; the eShop only enqueues while it is foreground).
static void save_queue() {
    SdSession s;
    if (sd_begin(s)) {
        static char text[DLQ_MAX * 420];
        int n = 0;
        q_lock();
        for (int i = 0; i < s_count; i++) {
            Job &j = s_jobs[i];
            if (j.state == DLQ_DONE) continue; // finished jobs are not worth persisting
            n += snprintf(text + n, sizeof(text) - n, "%s\t%s\t%s\t%s\t%u\n",
                          j.url, j.dest, j.file, j.sha[0] ? j.sha : "-", (unsigned) j.size);
            if (n >= (int) sizeof(text) - 1) break;
        }
        q_unlock();
        sd_mkdirs(s, "wiiu/eshop-u");
        sd_write_small(s, QUEUE_PATH, text, n);
        sd_end(s);
    }
}

static void load_queue() {
    SdSession s;
    if (sd_begin(s)) {
        static char text[DLQ_MAX * 420];
        int n = sd_read_small(s, QUEUE_PATH, text, sizeof(text) - 1);
        sd_end(s);
        if (n > 0) {
            text[n] = '\0';
            q_lock();
            s_count = 0;
            char *save = nullptr;
            for (char *line = strtok_r(text, "\n", &save); line && s_count < DLQ_MAX; line = strtok_r(nullptr, "\n", &save)) {
                Job &j = s_jobs[s_count];
                memset(&j, 0, sizeof(j));
                char sha[72] = "-";
                unsigned size = 0;
                // url, dest, file, sha, size are tab separated
                char *p = line, *tab;
                int field = 0;
                while (field < 4 && (tab = strchr(p, '\t'))) {
                    *tab = '\0';
                    if (field == 0) snprintf(j.url, sizeof(j.url), "%s", p);
                    else if (field == 1) snprintf(j.dest, sizeof(j.dest), "%s", p);
                    else if (field == 2) snprintf(j.file, sizeof(j.file), "%s", p);
                    else if (field == 3) snprintf(sha, sizeof(sha), "%s", p);
                    p = tab + 1; field++;
                }
                if (field == 4) {
                    size = (unsigned) strtoul(p, nullptr, 10);
                    if (sha[0] && strcmp(sha, "-") != 0) snprintf(j.sha, sizeof(j.sha), "%s", sha);
                    j.size  = size;
                    j.state = DLQ_QUEUED;
                    if (j.url[0] && j.dest[0] && j.file[0]) s_count = s_count + 1;
                }
            }
            q_unlock();
        }
    }
}

// ---------------------------------------------------------------------------
// Sockets (nonblocking, stop/pause aware — same shape as news_watch's fetch_rev)
// ---------------------------------------------------------------------------
static bool wait_sock(int s, bool rd, int ms) {
    for (int t = 0; t < ms && keep_going(); t += 250) {
        nsysnet_fd_set fs;
        struct nsysnet_timeval tv = {0, 250000};
        NSYSNET_FD_ZERO(&fs);
        NSYSNET_FD_SET(s, &fs);
        int r = rd ? RPLWRAP(select)(s + 1, &fs, nullptr, nullptr, &tv)
                   : RPLWRAP(select)(s + 1, nullptr, &fs, nullptr, &tv);
        if (r > 0) return true;
        if (r < 0) return false;
    }
    return false;
}
static bool send_all(int s, const void *data, int len) {
    const char *p = (const char *) data;
    while (len > 0) {
        if (!keep_going()) return false;
        if (!wait_sock(s, false, 6000)) return false;
        int n = RPLWRAP(send)(s, p, len, 0);
        if (n <= 0) return false;
        p += n; len -= n;
    }
    return true;
}
static void close_sock() {
    int s = __sync_lock_test_and_set(&s_sock, -1);
    if (s >= 0) RPLWRAP(socketclose)(s);
}

// Download one job (http:// only). Returns true on a verified file renamed into place.
// On a clean stop/pause mid-stream it returns false and leaves the job QUEUED to retry later.
static bool download(Job &j) {
    if (strncmp(j.url, "http://", 7) != 0) { snprintf(j.err, sizeof(j.err), "url"); return false; }
    const char *hp = j.url + 7;
    const char *slash = strchr(hp, '/');
    char host[128]; int port = 80;
    int hl = slash ? (int) (slash - hp) : (int) strlen(hp);
    if (hl <= 0 || hl >= (int) sizeof(host)) { snprintf(j.err, sizeof(j.err), "url"); return false; }
    memcpy(host, hp, hl); host[hl] = '\0';
    char *colon = strchr(host, ':');
    if (colon) { *colon = '\0'; port = atoi(colon + 1); if (port <= 0) port = 80; }
    const char *path = slash ? slash : "/";

    char dir[64], rel[160], part[180];
    if (!dest_path(j.dest, j.file, dir, sizeof(dir), rel, sizeof(rel))) { snprintf(j.err, sizeof(j.err), "dest"); return false; }
    snprintf(part, sizeof(part), "%s.part", rel);

    if (!work_begin()) return false;
    struct hostent *he = RPLWRAP(gethostbyname)(host);
    if (!he || !he->h_addr_list || !he->h_addr_list[0]) { work_end(); snprintf(j.err, sizeof(j.err), "dns"); return false; }
    struct sockaddr_in a; memset(&a, 0, sizeof(a));
    a.sin_family = AF_INET; a.sin_port = htons((uint16_t) port);
    memcpy(&a.sin_addr, he->h_addr_list[0], 4);

    int s = RPLWRAP(socket)(AF_INET, SOCK_STREAM, IPPROTO_TCP);
    if (s < 0 || s >= NSYSNET_FD_SETSIZE) { if (s >= 0) RPLWRAP(socketclose)(s); work_end(); snprintf(j.err, sizeof(j.err), "socket"); return false; }
    int one = 1; RPLWRAP(setsockopt)(s, SOL_SOCKET, SO_NBIO, &one, sizeof(one));
    __sync_lock_test_and_set(&s_sock, s);
    RPLWRAP(connect)(s, (struct sockaddr *) &a, sizeof(a));
    if (!wait_sock(s, false, 8000)) { close_sock(); work_end(); snprintf(j.err, sizeof(j.err), keep_going() ? "connect" : ""); return false; }

    char req[384];
    int rl = snprintf(req, sizeof(req),
        "GET %s HTTP/1.0\r\nHost: %s\r\nUser-Agent: eShop-U\r\nConnection: close\r\n\r\n", path, host);
    if (!send_all(s, req, rl)) { close_sock(); work_end(); snprintf(j.err, sizeof(j.err), keep_going() ? "send" : ""); return false; }

    // Read headers into s_chunk until the blank line.
    int have = 0, body = -1, status = 0;
    while (have < (int) sizeof(s_chunk) - 1) {
        if (!wait_sock(s, true, 8000)) break;
        int n = RPLWRAP(recv)(s, s_chunk + have, sizeof(s_chunk) - 1 - have, 0);
        if (n <= 0) break;
        have += n;
        s_chunk[have] = '\0';
        char *end = strstr((char *) s_chunk, "\r\n\r\n");
        if (end) { body = (int) (end - (char *) s_chunk) + 4; break; }
    }
    if (body < 0) { close_sock(); work_end(); snprintf(j.err, sizeof(j.err), keep_going() ? "http" : ""); return false; }
    if (strncmp((char *) s_chunk, "HTTP/1.", 7) == 0) status = atoi((char *) s_chunk + 9);
    if (status != 200) { close_sock(); work_end(); snprintf(j.err, sizeof(j.err), "http %d", status); return false; }
    char *cl = strstr((char *) s_chunk, "Content-Length:");
    uint32_t total = cl ? (uint32_t) strtoul(cl + 15, nullptr, 10) : 0;
    if (j.size == 0) j.size = total;

    SdSession sd;
    if (!sd_begin(sd)) { close_sock(); work_end(); snprintf(j.err, sizeof(j.err), "sd"); return false; }
    sd_mkdirs(sd, dir);
    FSFileHandle fh;
    if (!sd_open_write(sd, part, &fh)) { sd_end(sd); close_sock(); work_end(); snprintf(j.err, sizeof(j.err), "sd-open"); return false; }

    Sha256 sha; sha256_init(sha);
    int fill = have - body;
    memmove(s_chunk, s_chunk + body, fill);
    j.got = 0;
    bool ok = true, aborted = false;
    for (;;) {
        if (!keep_going()) { aborted = true; ok = false; break; }
        int n = 0;
        if (fill < (int) sizeof(s_chunk)) {
            if (wait_sock(s, true, 8000)) n = RPLWRAP(recv)(s, s_chunk + fill, sizeof(s_chunk) - fill, 0);
            else if (keep_going()) { ok = false; break; } // read timeout
            if (n > 0) fill += n;
        }
        if (fill == (int) sizeof(s_chunk) || (n <= 0 && fill > 0)) {
            sha256_update(sha, s_chunk, fill);
            if (!sd_write_chunk(sd, fh, s_chunk, fill)) { ok = false; break; }
            j.got += fill;
            fill = 0;
        }
        if (n <= 0) break;
    }
    close_sock();
    sd_close(sd, fh);

    if (aborted) { sd_remove(sd, part); sd_end(sd); work_end(); j.err[0] = '\0'; return false; }
    char hex[65]; sha256_hex(sha, hex);
    if (ok && total && j.got != total) ok = false;
    if (ok && j.sha[0] && strcmp(hex, j.sha) != 0) { sd_remove(sd, part); sd_end(sd); work_end(); snprintf(j.err, sizeof(j.err), "sha"); return false; }
    if (!ok || !sd_rename(sd, part, rel)) { sd_remove(sd, part); sd_end(sd); work_end(); snprintf(j.err, sizeof(j.err), ok ? "rename" : "write"); return false; }
    sd_end(sd);
    work_end();
    return true;
}

// ---------------------------------------------------------------------------
// Public: enqueue / status
// ---------------------------------------------------------------------------
bool dlqueue_add(const char *url, const char *dest, const char *file, const char *sha, uint32_t size) {
    if (!url || strncmp(url, "http://", 7) != 0) return false;
    if (!dest || !file) return false;
    char dir[64], rel[160];
    if (!dest_path(dest, file, dir, sizeof(dir), rel, sizeof(rel))) return false; // validates dest+file
    if (sha && sha[0]) { for (const char *p = sha; *p; p++) if (!((*p >= '0' && *p <= '9') || (*p >= 'a' && *p <= 'f')) || strlen(sha) != 64) return false; }

    bool added = false;
    q_lock();
    bool dup = false;
    for (int i = 0; i < s_count; i++)
        if (s_jobs[i].state != DLQ_DONE && s_jobs[i].state != DLQ_FAILED &&
            strcmp(s_jobs[i].dest, dest) == 0 && strcmp(s_jobs[i].file, file) == 0) { dup = true; break; }
    if (!dup && s_count < DLQ_MAX) {
        Job &j = s_jobs[s_count];
        memset(&j, 0, sizeof(j));
        snprintf(j.url, sizeof(j.url), "%s", url);
        snprintf(j.dest, sizeof(j.dest), "%s", dest);
        snprintf(j.file, sizeof(j.file), "%s", file);
        if (sha && sha[0]) snprintf(j.sha, sizeof(j.sha), "%s", sha);
        j.size = size; j.state = DLQ_QUEUED;
        s_count = s_count + 1;
        added = true;
    }
    q_unlock();
    if (added) save_queue();
    return added;
}

int dlqueue_status_json(char *out, int outSize) {
    int n = snprintf(out, outSize, "{\"running\":%d,\"items\":[", s_started ? 1 : 0);
    q_lock();
    for (int i = 0; i < s_count && n < outSize - 2; i++) {
        Job &j = s_jobs[i];
        n += snprintf(out + n, outSize - n,
            "%s{\"file\":\"%s\",\"dest\":\"%s\",\"state\":%d,\"got\":%u,\"total\":%u,\"err\":\"%s\"}",
            i ? "," : "", j.file, j.dest, j.state, (unsigned) j.got, (unsigned) j.size, j.err);
    }
    q_unlock();
    n += snprintf(out + n, outSize - n, "]}");
    return n;
}

void dlqueue_clear_finished() {
    q_lock();
    int w = 0;
    for (int i = 0; i < s_count; i++)
        if (s_jobs[i].state != DLQ_DONE && s_jobs[i].state != DLQ_FAILED) {
            if (w != i) s_jobs[w] = s_jobs[i];
            w++;
        }
    s_count = w;
    q_unlock();
    save_queue();
}

// ---------------------------------------------------------------------------
// Worker
// ---------------------------------------------------------------------------
static int next_queued() {
    q_lock();
    int idx = -1;
    for (int i = 0; i < s_count; i++) if (s_jobs[i].state == DLQ_QUEUED) { idx = i; break; }
    q_unlock();
    return idx;
}

static int worker_main(int, const char **) {
    led(false);
    load_queue();
    OSTime next = OSGetTime() + OSMillisecondsToTicks(FIRST_WAIT_MS);
    while (s_run) {
        OSSleepTicks(OSMillisecondsToTicks(IDLE_TICK_MS));
        if (s_ledOffAt != 0 && OSGetTime() >= s_ledOffAt) { s_ledOffAt = 0; led(false); }
        if (s_paused || OSGetTime() < next) continue;
        int idx = next_queued();
        if (idx < 0) { next = OSGetTime() + OSMillisecondsToTicks(2000); continue; }

        q_lock(); s_jobs[idx].state = DLQ_ACTIVE; s_jobs[idx].err[0] = '\0'; q_unlock();
        bool done = download(s_jobs[idx]);
        if (!s_run) { s_jobs[idx].state = DLQ_QUEUED; break; }
        if (s_paused && s_jobs[idx].err[0] == '\0') { s_jobs[idx].state = DLQ_QUEUED; continue; } // retry after the applet closes

        q_lock();
        s_jobs[idx].state = done ? DLQ_DONE : DLQ_FAILED;
        q_unlock();
        save_queue();
        if (done) { blink(); notify(s_jobs[idx].file); }
        next = OSGetTime(); // go straight to the next job
    }
    return 0;
}

void dlqueue_start() {
    if (s_started) return;
    if (!s_stack) s_stack = (uint8_t *) memalign(16, 0x8000);
    if (!s_stack) return;
    s_run = true;
    if (!OSCreateThread(&s_thread, worker_main, 0, nullptr, s_stack + 0x8000, 0x8000, 18, OS_THREAD_ATTRIB_AFFINITY_ANY)) {
        s_run = false; return;
    }
    OSSetThreadName(&s_thread, "eShop-U downloads");
    OSResumeThread(&s_thread);
    s_started = true;
}

void dlqueue_stop() {
    if (!s_started) return;
    s_run = false;
    close_sock();
    int r; OSJoinThread(&s_thread, &r);
    if (s_ledOffAt != 0) { s_ledOffAt = 0; led(false); }
    s_started = false;
}

void dlqueue_pause(bool paused) {
    __atomic_store_n(&s_paused, paused, __ATOMIC_SEQ_CST);
    if (paused) {
        close_sock(); // drop any in-flight connection so the worker returns quickly
        OSTime start = OSGetTime();
        while (__atomic_load_n(&s_busy, __ATOMIC_SEQ_CST) && OSTicksToMilliseconds(OSGetTime() - start) < 1500)
            OSSleepTicks(OSMillisecondsToTicks(10));
    }
}
