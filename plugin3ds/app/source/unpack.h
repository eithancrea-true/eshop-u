// A theme as theme managers share it: a .zip with body_LZ.bin, bgm.bcstm and preview.png. Everything in it comes from
// strangers: sizes are looked at before anything is read or written. No 3DS calls here, so it can be tested on a PC.
#pragma once
#include <stddef.h>
#include <stdint.h>

// A file of the .zip, wherever its folder is (the name in any case). malloc'ed, or NULL: not there, damaged or over `most`.
uint8_t *zipFile(const uint8_t *zip, size_t len, const char *name, size_t most, size_t *size);
// An 8-bit PNG as RGB, 3 bytes per pixel. malloc'ed, or NULL. Up to 1024x1024.
uint8_t *pngRead(const uint8_t *png, size_t len, int *w, int *h);
// Is this a theme's body the HOME Menu can open? (LZ11, whole, version 1, and it fits)
int themeBodyFine(const uint8_t *body, size_t len);
