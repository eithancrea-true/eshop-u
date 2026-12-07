#pragma once
#include <cstddef>
#include <cstdint>

// GamePad camera + QR reader, used from the eShop process by the local server.
// camera.rpl is loaded at runtime (only when the store asks for it), so nothing changes for the
// Wii U Menu or any other process.

// Starts the camera. Returns 0, or a negative step/error code (see cam_error_text).
int cam_start();
// Stops the camera and frees its memory. Safe to call when it is not running.
void cam_stop();
bool cam_running();
// Frames captured since cam_start.
uint32_t cam_frames();
void cam_check_retry();
void cam_stats(uint32_t *events, uint32_t *failed, uint32_t *other, uint32_t *unknownBuf, int32_t *lastType);
// Writes the latest frame as a 320x240 grayscale BMP. Returns its size, or 0 (no frame yet / no room).
size_t cam_preview_bmp(uint8_t *out, size_t cap);
// Looks for a QR code in the latest frame (once per new frame). Copies its text to out (NUL-terminated)
// and returns true when one was read.
bool cam_scan(char *out, size_t cap);
const char *cam_error_text(int code);
// From the Wii U Menu after the eShop closed: drop the dead process's camera state.
void cam_forget();
