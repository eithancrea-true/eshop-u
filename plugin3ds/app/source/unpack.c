// See unpack.h.
#include "unpack.h"
#include <stdlib.h>
#include <string.h>
#include <strings.h>

#define BODY_MOST 0x2B0000

// ---- inflate (RFC 1951) --------------------------------------------------------------------------
typedef struct { const uint8_t *in; size_t inLen, at; uint32_t bits; int have, bad; uint8_t *out; size_t outLen, done; } Flow;
#define FAST 10
typedef struct { uint16_t count[16], symbol[288], fast[1 << FAST]; } Codes;      // fast: symbol << 4 | length

static void fill(Flow *f, int n)
{
    while (f->have < n) {
        uint32_t byte = 0;
        if (f->at < f->inLen) byte = f->in[f->at++];
        else if (++f->bad > 8) return;                      // (a few zeros after the end are looked at, never used)
        f->bits |= byte << f->have;
        f->have += 8;
    }
}

static uint32_t take(Flow *f, int n)
{
    if (!n) return 0;
    fill(f, n);
    const uint32_t v = f->bits & ((1u << n) - 1);
    f->bits >>= n;
    f->have -= n;
    return v;
}

static int makeCodes(Codes *c, const uint8_t *lengths, int n)
{
    uint16_t offs[16], code = 0, next[16];
    memset(c, 0, sizeof(*c));
    for (int i = 0; i < n; i++) c->count[lengths[i]]++;
    int left = 1;
    for (int l = 1; l < 16; l++) if ((left = left * 2 - c->count[l]) < 0) return 0;
    c->count[0] = 0;
    offs[1] = 0;
    for (int l = 1; l < 15; l++) offs[l + 1] = offs[l] + c->count[l];
    for (int l = 1; l < 16; l++) { code = (code + c->count[l - 1]) << 1; next[l] = code; }
    for (int i = 0; i < n; i++) {
        const int l = lengths[i];
        if (!l) continue;
        c->symbol[offs[l]++] = i;
        uint32_t k = next[l]++, back = 0;
        if (l > FAST) continue;
        for (int b = 0; b < l; b++) back |= (k >> b & 1) << (l - 1 - b);
        for (; back < 1 << FAST; back += 1u << l) c->fast[back] = i << 4 | l;
    }
    return 1;
}

static int symbol(Flow *f, const Codes *c)
{
    fill(f, 15);
    const uint16_t quick = c->fast[f->bits & ((1 << FAST) - 1)];
    if (quick) { f->bits >>= quick & 15; f->have -= quick & 15; return quick >> 4; }
    int code = 0, first = 0, index = 0;
    for (int l = 1; l < 16; l++) {
        code |= f->bits >> (l - 1) & 1;
        const int count = c->count[l];
        if (code - count < first) { f->bits >>= l; f->have -= l; return c->symbol[index + code - first]; }
        index += count;
        first = (first + count) << 1;
        code <<= 1;
    }
    return -1;
}

static int block(Flow *f, const Codes *lit, const Codes *dist)
{
    static const uint16_t base[] = {3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17, 19, 23, 27, 31, 35, 43, 51, 59, 67, 83, 99, 115, 131, 163, 195, 227, 258};
    static const uint8_t more[] = {0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 0};
    static const uint16_t far[] = {1, 2, 3, 4, 5, 7, 9, 13, 17, 25, 33, 49, 65, 97, 129, 193, 257, 385, 513, 769, 1025, 1537, 2049, 3073, 4097, 6145, 8193, 12289, 16385, 24577};
    for (;;) {
        int s = symbol(f, lit);
        if (s < 0 || f->bad > 8) return 0;
        if (s == 256) return 1;
        if (s < 256) {
            if (f->done == f->outLen) return 0;
            f->out[f->done++] = s;
            continue;
        }
        if ((s -= 257) > 28) return 0;
        const size_t len = base[s] + take(f, more[s]);
        if ((s = symbol(f, dist)) < 0 || s > 29) return 0;
        const size_t back = far[s] + take(f, s < 2 ? 0 : s / 2 - 1);
        if (back > f->done || len > f->outLen - f->done) return 0;
        for (size_t i = 0; i < len; i++, f->done++) f->out[f->done] = f->out[f->done - back];
    }
}

// Exactly `outLen` bytes come out, or 0.
static int inflateTo(const uint8_t *in, size_t inLen, uint8_t *out, size_t outLen)
{
    Flow f = {in, inLen, 0, 0, 0, 0, out, outLen, 0};
    Codes *c = malloc(2 * sizeof(*c));
    int last = 0, ok = c != NULL;
    while (ok && !last) {
        last = take(&f, 1);
        const int kind = take(&f, 2);
        uint8_t l[320] = {0};
        if (kind == 0) {
            f.at -= f.have / 8;                              // whole bytes already taken go back
            f.bits = f.have = 0;
            if (f.at > inLen || inLen - f.at < 4) { ok = 0; break; }
            const size_t n = in[f.at] | in[f.at + 1] << 8;
            if ((n ^ 0xFFFF) != (size_t) (in[f.at + 2] | in[f.at + 3] << 8) || n > inLen - f.at - 4 || n > outLen - f.done) { ok = 0; break; }
            memcpy(out + f.done, in + f.at + 4, n);
            f.at += 4 + n;
            f.done += n;
            continue;
        }
        if (kind == 1) {
            memset(l, 8, 144); memset(l + 144, 9, 112); memset(l + 256, 7, 24); memset(l + 280, 8, 8);
            ok = makeCodes(&c[0], l, 288);
            memset(l, 5, 30);
            ok = ok && makeCodes(&c[1], l, 30) && block(&f, &c[0], &c[1]);
        } else if (kind == 2) {
            static const uint8_t order[] = {16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15};
            const int lits = take(&f, 5) + 257, dists = take(&f, 5) + 1, n = take(&f, 4) + 4;
            for (int i = 0; i < n; i++) l[order[i]] = take(&f, 3);
            if (lits > 286 || dists > 30 || !makeCodes(&c[0], l, 19)) { ok = 0; break; }
            memset(l, 0, sizeof(l));
            for (int i = 0; ok && i < lits + dists;) {
                const int s = symbol(&f, &c[0]);
                if (s < 0 || f.bad > 8 || (s == 16 && !i)) { ok = 0; break; }
                if (s < 16) { l[i++] = s; continue; }
                const uint8_t what = s == 16 ? l[i - 1] : 0;
                int times = s == 16 ? 3 + take(&f, 2) : s == 17 ? 3 + take(&f, 3) : 11 + take(&f, 7);
                if (i + times > lits + dists) { ok = 0; break; }
                while (times--) l[i++] = what;
            }
            ok = ok && l[256] && makeCodes(&c[1], l + lits, dists) && makeCodes(&c[0], l, lits) && block(&f, &c[0], &c[1]);
        } else ok = 0;
    }
    free(c);
    return ok && f.done == outLen;
}

// ---- .zip ------------------------------------------------------------------------------------------
static uint32_t le16(const uint8_t *p) { return p[0] | p[1] << 8; }
static uint32_t le32(const uint8_t *p) { return le16(p) | le16(p + 2) << 16; }

uint8_t *zipFile(const uint8_t *zip, size_t len, const char *name, size_t most, size_t *size)
{
    const size_t want = strlen(name);
    if (len < 22) return NULL;
    size_t end = len - 22;
    for (size_t tries = 0; le32(zip + end) != 0x06054B50; tries++) if (!end-- || tries > 0xFFFF) return NULL;
    size_t at = le32(zip + end + 16);
    for (uint32_t n = le16(zip + end + 10); n--;) {
        if (at > end || end - at < 46 || le32(zip + at) != 0x02014B50) return NULL;
        const uint8_t *row = zip + at;
        const size_t nameLen = le16(row + 28), next = 46 + nameLen + le16(row + 30) + le16(row + 32);
        if (next > end - at) return NULL;
        const char *there = (const char *) row + 46;
        if (nameLen >= want && !strncasecmp(there + nameLen - want, name, want) && (nameLen == want || strchr("/\\", there[nameLen - want - 1]))) {
            const size_t packed = le32(row + 20), full = le32(row + 24), head = le32(row + 42);
            const uint32_t how = le16(row + 10);
            if (le16(row + 8) & 1 || !full || full > most || head > end || end - head < 30 || le32(zip + head) != 0x04034B50) return NULL;
            const size_t from = head + 30 + le16(zip + head + 26) + le16(zip + head + 28);
            if (from > end || packed > end - from) return NULL;
            uint8_t *out = malloc(full);
            if (!out) return NULL;
            if (how == 0 && packed == full) memcpy(out, zip + from, full);
            else if (how != 8 || !inflateTo(zip + from, packed, out, full)) { free(out); return NULL; }
            *size = full;
            return out;
        }
        at += next;
    }
    return NULL;
}

// ---- PNG -------------------------------------------------------------------------------------------
static uint32_t be32(const uint8_t *p) { return (uint32_t) p[0] << 24 | p[1] << 16 | p[2] << 8 | p[3]; }

uint8_t *pngRead(const uint8_t *png, size_t len, int *w, int *h)
{
    static const uint8_t bytes[] = {1, 0, 3, 1, 2, 0, 4};
    const uint8_t *colors = NULL;
    size_t colorCount = 0, idat = 0;
    if (len < 33 || memcmp(png, "\x89PNG\r\n\x1A\n", 8) || memcmp(png + 12, "IHDR", 4)) return NULL;
    const uint32_t wide = be32(png + 16), high = be32(png + 20), kind = png[25];
    if (!wide || !high || wide > 1024 || high > 1024 || png[24] != 8 || kind > 6 || !bytes[kind] || png[28]) return NULL;
    uint8_t *packed = malloc(len), *raw = NULL, *out = NULL;
    if (!packed) return NULL;
    for (size_t at = 8; at <= len - 12;) {
        const size_t n = be32(png + at);
        if (n > len - 12 - at) break;
        const uint8_t *data = png + at + 8;
        if (!memcmp(png + at + 4, "PLTE", 4)) { colors = data; colorCount = n / 3; }
        else if (!memcmp(png + at + 4, "IDAT", 4)) { memcpy(packed + idat, data, n); idat += n; }
        else if (!memcmp(png + at + 4, "IEND", 4)) break;
        at += n + 12;
    }
    const size_t bpp = bytes[kind], row = wide * bpp, total = (row + 1) * high;
    if (idat > 6 && (kind != 3 || colors) && (raw = malloc(total)) && inflateTo(packed + 2, idat - 2, raw, total) && (out = malloc(wide * high * 3))) {
        for (size_t y = 0; y < high; y++) {
            uint8_t *line = raw + y * (row + 1) + 1, *up = y ? line - row - 1 : NULL;
            const int filter = line[-1];
            for (size_t x = 0; x < row; x++) {
                const int a = x >= bpp ? line[x - bpp] : 0, b = up ? up[x] : 0, c = up && x >= bpp ? up[x - bpp] : 0;
                int add = 0;
                if (filter == 1) add = a;
                else if (filter == 2) add = b;
                else if (filter == 3) add = (a + b) / 2;
                else if (filter == 4) {
                    const int pa = abs(b - c), pb = abs(a - c), pc = abs(a + b - 2 * c);
                    add = pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
                }
                line[x] += add;
            }
            for (size_t x = 0; x < wide; x++) {
                const uint8_t *p = line + x * bpp;
                uint8_t *o = out + (y * wide + x) * 3;
                if (kind == 3) { if (*p < colorCount) memcpy(o, colors + *p * 3, 3); else memset(o, 0, 3); }
                else if (bpp < 3) memset(o, *p, 3);
                else memcpy(o, p, 3);
            }
        }
        *w = wide;
        *h = high;
    }
    free(raw);
    free(packed);
    return out;
}

// ---- the theme's body --------------------------------------------------------------------------------
int themeBodyFine(const uint8_t *in, size_t len)
{
    if (len < 0x20 || in[0] != 0x11) return 0;
    const size_t full = in[1] | in[2] << 8 | in[3] << 16;
    if (full < 0xD0 || full > BODY_MOST) return 0;
    uint8_t *out = malloc(full);
    if (!out) return 0;
    size_t at = 4, done = 0;
    int ok = 1;
    while (ok && done < full) {
        if (at >= len) { ok = 0; break; }
        for (int flags = in[at++], bit = 7; bit >= 0 && done < full; bit--) {
            if (at >= len) { ok = 0; break; }
            if (!(flags >> bit & 1)) { out[done++] = in[at++]; continue; }
            const int kind = in[at] >> 4, step = kind == 0 ? 3 : kind == 1 ? 4 : 2;
            if (len - at < (size_t) step) { ok = 0; break; }
            const uint8_t *p = in + at;
            size_t n = kind == 0 ? ((p[0] & 15) << 4 | p[1] >> 4) + 0x11 : kind == 1 ? ((p[0] & 15) << 12 | p[1] << 4 | p[2] >> 4) + 0x111 : kind + 1;
            const size_t back = ((p[step - 2] & 15) << 8 | p[step - 1]) + 1;
            at += step;
            if (back > done) { ok = 0; break; }
            for (; n-- && done < full; done++) out[done] = out[done - back];
        }
    }
    ok = ok && out[0] == 1 && !out[1] && !out[2] && !out[3];
    free(out);
    return ok;
}
