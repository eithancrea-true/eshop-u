#pragma once
/**
 * Background download queue — the "download homebrew while you are not in the eShop" feature.
 *
 * The queue lives in the plugin's static memory, which is visible from both the eShop process
 * and the Wii U Menu process, and it is mirrored to a small text file on the SD card so it also
 * survives a reboot. The eShop page only *enqueues* jobs; the actual downloading is done by a
 * worker thread that runs while the Wii U Menu has the screen (exactly like news_watch.cpp):
 * when you leave the eShop, the menu's background app keeps pulling the queue and writes each
 * file to the SD, blinking the GamePad HOME LED when a job finishes.
 *
 * Scope / boundary: this ONLY ever writes plain files to the SD card (Aroma plugins .wps and
 * homebrew apps .wuhb / .rpx). It never speaks to the system download manager (NIM), never
 * fetches NUS title content, and never touches tickets, TMDs or title installation — so there
 * is no signature-verification path here at all. It is the system's background-download *idea*
 * reimplemented safely in a plugin, not a hook into MCP.
 */
#include <cstdint>

enum {
    DLQ_QUEUED = 0, // waiting for the worker
    DLQ_ACTIVE,     // being downloaded right now
    DLQ_DONE,       // finished and verified, renamed into place
    DLQ_FAILED      // gave up; err says why
};

// Add a job to the queue. dest is "plugins" (a .wps) or "apps" (a .wuhb / .rpx); file is the
// destination file name (validated); url is an http:// URL; sha is the lowercase hex SHA-256 to
// check (empty = skip); size is the expected length in bytes (0 = unknown). Returns false if the
// queue is full, a job for the same dest+file is already pending, or a parameter is rejected.
bool dlqueue_add(const char *url, const char *dest, const char *file, const char *sha, uint32_t size);

// JSON snapshot for the eShop page to poll (see local_server /__plugin__/queue).
// {"running":1,"items":[{"file":"..","dest":"..","state":0,"got":123,"total":456,"err":".."}, ...]}
int dlqueue_status_json(char *out, int outSize);

// Drop every DONE/FAILED job from the list (the page calls this after it has shown the result).
void dlqueue_clear_finished();

// Wii U Menu lifecycle — call sites mirror news_watch exactly (main.cpp).
void dlqueue_start();          // Wii U Menu started: load the saved queue, spin up the worker
void dlqueue_stop();           // the menu is closing: join the worker
void dlqueue_pause(bool paused); // an applet (the eShop...) took the screen / gave it back
