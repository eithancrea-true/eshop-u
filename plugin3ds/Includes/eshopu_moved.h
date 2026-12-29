// The global server's new address, when it moves: every console learns it by itself.
//
// GET https://<server>/eshopu/server, or ESHOPU_MOVED_URL when that server does not answer, gives nothing or:
//
//   eshopu-server 1 <number> <host>\n<signature: 512 hex digits>\n
//
// The signature (RSA-2048, PKCS#1 v1.5, SHA-256) covers the first line, and only the owner has its key
// so nobody can send the consoles to another server, not even over plain HTTP. The number grows
// with each move: an old answer is never taken again. The text is kept as it came in ESHOPU_MOVED_FILE and checked
// each time it is read. A server the user chose is never changed. Plain C, header only: plugin and app include it.
#ifndef ESHOPU_MOVED_H
#define ESHOPU_MOVED_H

#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include "eshopu_config.h"

#define ESHOPU_MOVED_FILE  "/3ds/eshopu/server.txt"
#define ESHOPU_MOVED_URL   "http://eshop-u.surge.sh/server3ds.txt"
#define ESHOPU_MOVED_MAX   640

static const uint32_t eshopuMoveN[64] = {     // the public key's modulus, lowest word first
    0x33DDE057, 0xDFEC7547, 0xF977DB37, 0x3B6B9400, 0x46519367, 0xCDDC5727, 0x080CBA9A, 0x18BA6547,
    0x2973A133, 0xFD92710E, 0x7119856E, 0xBD6FB1C8, 0xC4C8FA2D, 0x6388C635, 0x785B7262, 0xAD6B1F9C,
    0x127B37B5, 0xC6233266, 0x46A1D239, 0xE687E216, 0xB5E09BEC, 0x3B5FBBFB, 0x48A6B822, 0x49211F38,
    0x0D8AA05A, 0x594607FD, 0x4886FC24, 0xE131DBAA, 0x189FC1AB, 0x10FF2122, 0x960FC48F, 0xB307CB6F,
    0xF35CFB6C, 0xC36068B7, 0x01D8831F, 0x19F45956, 0xE177A141, 0xFF1728EB, 0x6DEA0876, 0xEA5022AD,
    0xE9997BA1, 0x6444E615, 0x75177A32, 0x7A8D65A5, 0xB3426A34, 0xF3AF7A89, 0x48585B51, 0x00EB5BD8,
    0xE3FFA78D, 0x202756E9, 0xD74A0302, 0x962BDE17, 0x41A9E6B4, 0x180F446D, 0xA3CCA29D, 0x6E65DDE1,
    0x466A2A2C, 0xCD9D3695, 0x027B572E, 0x392415FB, 0x3D6BB850, 0xF3482638, 0xF4C5393F, 0x8B2FDCD9
};
static const uint32_t eshopuMoveRR[64] = {    // 2^4096 mod N
    0xCDCFC5CC, 0xA5F0DD36, 0x38377534, 0x4E3163C3, 0xAF53E8FD, 0x6550540E, 0xC58CBCFC, 0x321FB6C0,
    0xBDCF0242, 0x470D9D8F, 0xD080366B, 0xACD30C5C, 0x5C60F197, 0xC1F5A70F, 0xA3E23B69, 0xCDEB9A03,
    0xDA9158CD, 0x194A0AD8, 0x533CA495, 0x6C4971FE, 0xE5AEA47E, 0xA7345913, 0x95F5185A, 0xCE9BE74D,
    0x89C3F09E, 0x955D8FED, 0xE48C8EF3, 0x551149E1, 0x87249514, 0xB80345E9, 0x466B1C3F, 0xC8610A36,
    0x4A2F63A6, 0xAF7138EF, 0x0880B908, 0x0FB856F8, 0xBCF47681, 0x2FF54807, 0x0ECCAB69, 0x12C23D6B,
    0x2BA29A91, 0x9C1D3D39, 0xEE2E5237, 0x50B47D06, 0xEE32435A, 0xC2865447, 0x0073353A, 0xA64826F8,
    0xEC97B630, 0xA94C9497, 0xFB9EA7B0, 0x5DD067CB, 0x51D5668F, 0x52810DE7, 0x42CDEA5E, 0x75295177,
    0x438BECA2, 0x391C5F32, 0x322B28D6, 0xB40B4B1A, 0x5F1B977F, 0xBADE6467, 0x99832E89, 0x69F4CFB8
};
#define ESHOPU_MOVE_INV 0x6ABEF499u              // -1/N mod 2^32

typedef struct { uint32_t h[8]; uint64_t size; uint8_t part[64]; } EshopuSha;     // SHA-256, a piece at a time

static inline void eshopuShaBlock(uint32_t *h, const uint8_t *m)
{
    static const uint32_t K[64] = {
        0x428a2f98,0x71374491,0xb5c0fbcf,0xe9b5dba5,0x3956c25b,0x59f111f1,0x923f82a4,0xab1c5ed5,0xd807aa98,0x12835b01,0x243185be,0x550c7dc3,
        0x72be5d74,0x80deb1fe,0x9bdc06a7,0xc19bf174,0xe49b69c1,0xefbe4786,0x0fc19dc6,0x240ca1cc,0x2de92c6f,0x4a7484aa,0x5cb0a9dc,0x76f988da,
        0x983e5152,0xa831c66d,0xb00327c8,0xbf597fc7,0xc6e00bf3,0xd5a79147,0x06ca6351,0x14292967,0x27b70a85,0x2e1b2138,0x4d2c6dfc,0x53380d13,
        0x650a7354,0x766a0abb,0x81c2c92e,0x92722c85,0xa2bfe8a1,0xa81a664b,0xc24b8b70,0xc76c51a3,0xd192e819,0xd6990624,0xf40e3585,0x106aa070,
        0x19a4c116,0x1e376c08,0x2748774c,0x34b0bcb5,0x391c0cb3,0x4ed8aa4a,0x5b9cca4f,0x682e6ff3,0x748f82ee,0x78a5636f,0x84c87814,0x8cc70208,
        0x90befffa,0xa4506ceb,0xbef9a3f7,0xc67178f2};
#define ROR(x, n) ((x) >> (n) | (x) << (32 - (n)))
    uint32_t w[64], v[8];
    for (int i = 0; i < 16; i++) {
        const uint8_t *p = m + i * 4;
        w[i] = (uint32_t) p[0] << 24 | (uint32_t) p[1] << 16 | (uint32_t) p[2] << 8 | p[3];
    }
    for (int i = 16; i < 64; i++)
        w[i] = w[i - 16] + (ROR(w[i - 15], 7) ^ ROR(w[i - 15], 18) ^ w[i - 15] >> 3) + w[i - 7] + (ROR(w[i - 2], 17) ^ ROR(w[i - 2], 19) ^ w[i - 2] >> 10);
    memcpy(v, h, sizeof(v));
    for (int i = 0; i < 64; i++) {
        const uint32_t t1 = v[7] + (ROR(v[4], 6) ^ ROR(v[4], 11) ^ ROR(v[4], 25)) + ((v[4] & v[5]) ^ (~v[4] & v[6])) + K[i] + w[i];
        const uint32_t t2 = (ROR(v[0], 2) ^ ROR(v[0], 13) ^ ROR(v[0], 22)) + ((v[0] & v[1]) ^ (v[0] & v[2]) ^ (v[1] & v[2]));
        memmove(v + 1, v, 7 * sizeof(v[0]));
        v[4] += t1;
        v[0] = t1 + t2;
    }
    for (int i = 0; i < 8; i++) h[i] += v[i];
#undef ROR
}

static inline void eshopuShaStart(EshopuSha *s)
{
    static const uint32_t first[8] = {0x6a09e667,0xbb67ae85,0x3c6ef372,0xa54ff53a,0x510e527f,0x9b05688c,0x1f83d9ab,0x5be0cd19};
    memcpy(s->h, first, sizeof(first));
    s->size = 0;
}

static inline void eshopuShaAdd(EshopuSha *s, const uint8_t *data, size_t len)
{
    size_t have = (size_t) (s->size & 63);
    s->size += len;
    while (len) {
        if (!have && len >= 64) { eshopuShaBlock(s->h, data); data += 64; len -= 64; continue; }
        const size_t n = len < 64 - have ? len : 64 - have;
        memcpy(s->part + have, data, n);
        data += n; len -= n; have += n;
        if (have == 64) { eshopuShaBlock(s->h, s->part); have = 0; }
    }
}

static inline void eshopuShaEnd(EshopuSha *s, uint8_t out[32])
{
    static const uint8_t pad[64] = {0x80};
    const uint64_t bits = s->size * 8;
    const size_t have = (size_t) (s->size & 63);
    uint8_t tail[8];
    for (int i = 0; i < 8; i++) tail[i] = (uint8_t) (bits >> (56 - 8 * i));
    eshopuShaAdd(s, pad, (have < 56 ? 56 : 120) - have);
    eshopuShaAdd(s, tail, 8);
    for (int i = 0; i < 32; i++) out[i] = (uint8_t) (s->h[i / 4] >> (24 - 8 * (i % 4)));
}

static inline void eshopuSha256(const uint8_t *msg, size_t len, uint8_t out[32])
{
    EshopuSha s;
    eshopuShaStart(&s);
    eshopuShaAdd(&s, msg, len);
    eshopuShaEnd(&s, out);
}

static inline int eshopuMoveBelowN(const uint32_t *a)
{
    for (int i = 63; i >= 0; i--) if (a[i] != eshopuMoveN[i]) return a[i] < eshopuMoveN[i];
    return 0;
}

static inline void eshopuMoveMul(uint32_t *out, const uint32_t *a, const uint32_t *b)     // Montgomery: a * b / 2^2048 mod N
{
    uint32_t t[66] = {0};
    for (int i = 0; i < 64; i++) {
        uint64_t c = 0;
        for (int j = 0; j < 64; j++) { c += (uint64_t) a[j] * b[i] + t[j]; t[j] = (uint32_t) c; c >>= 32; }
        c += t[64]; t[64] = (uint32_t) c; t[65] = (uint32_t) (c >> 32);
        const uint32_t q = t[0] * ESHOPU_MOVE_INV;
        c = ((uint64_t) q * eshopuMoveN[0] + t[0]) >> 32;
        for (int j = 1; j < 64; j++) { c += (uint64_t) q * eshopuMoveN[j] + t[j]; t[j - 1] = (uint32_t) c; c >>= 32; }
        c += t[64]; t[63] = (uint32_t) c; t[64] = t[65] + (uint32_t) (c >> 32);
    }
    if (t[64] || !eshopuMoveBelowN(t)) {
        uint64_t under = 0;
        for (int j = 0; j < 64; j++) { const uint64_t d = (uint64_t) t[j] - eshopuMoveN[j] - under; t[j] = (uint32_t) d; under = d >> 63; }
    }
    memcpy(out, t, 64 * sizeof(uint32_t));
}

static inline int eshopuMoveSigned(const char *msg, size_t len, const char *hex)     // hex: at least 512 characters
{
    static const uint8_t kind[19] = {0x30,0x31,0x30,0x0d,0x06,0x09,0x60,0x86,0x48,0x01,0x65,0x03,0x04,0x02,0x01,0x05,0x00,0x04,0x20};
    static const uint32_t one[64] = {1};
    uint32_t s[64] = {0}, x[64], m[64];
    uint8_t good[256];
    if (len > 119) return 0;
    for (int i = 0; i < 512; i++) {
        const char c = hex[i];
        const int d = c >= '0' && c <= '9' ? c - '0' : c >= 'a' && c <= 'f' ? c - 'a' + 10 : -1;
        if (d < 0) return 0;
        s[(511 - i) / 8] |= (uint32_t) d << 4 * ((511 - i) % 8);
    }
    if (!eshopuMoveBelowN(s)) return 0;
    eshopuMoveMul(m, s, eshopuMoveRR);
    memcpy(x, m, sizeof(x));
    for (int i = 0; i < 16; i++) eshopuMoveMul(x, x, x);      // the exponent is 65537
    eshopuMoveMul(x, x, m);
    eshopuMoveMul(x, x, one);
    memset(good, 0xFF, sizeof(good));                         // the whole block must be the expected one
    good[0] = 0; good[1] = 1; good[204] = 0;
    memcpy(good + 205, kind, sizeof(kind));
    eshopuSha256((const uint8_t *) msg, len, good + 224);
    uint8_t bad = 0;
    for (int i = 0; i < 256; i++) bad |= good[i] ^ (uint8_t) (x[(255 - i) / 4] >> 8 * ((255 - i) % 4));
    return !bad;
}

// Is this file the owner's? text: what the server gives for it (tools/sign3ds.py), signed with the same key:
//   eshopu-file <kind> <number> <sha256>\n<signature: 512 hex digits>\n
// kind and number are the ones expected: an old update, or the other file, is not taken for this one.
static inline int eshopuFileSigned(const char *text, const char *kind, const char *number, const uint8_t sha[32])
{
    char line[120];
    int n = snprintf(line, sizeof(line), "eshopu-file %s %s ", kind, number);
    if (!text || n < 0 || n + 65 > (int) sizeof(line)) return 0;
    for (int i = 0; i < 32; i++) n += snprintf(line + n, sizeof(line) - n, "%02x", sha[i]);
    if (strncmp(text, line, (size_t) n) != 0 || text[n] != '\n' || strlen(text + n + 1) < 512) return 0;
    return eshopuMoveSigned(line, (size_t) n, text + n + 1);
}

// Take the address of a text like the one above if it is the owner's and newer than the one in use: 1 when it changes.
// eshopuServerGlobal() gives it from then on.
static inline int eshopuMovedTake(const char *text)
{
    static const char head[] = "eshopu-server 1 ";
    const char *end = text ? strchr(text, '\n') : NULL;
    if (!end || strncmp(text, head, sizeof(head) - 1) != 0 || strlen(end + 1) < 512) return 0;
    char *host;
    const unsigned long n = strtoul(text + sizeof(head) - 1, &host, 10);
    if (*host != ' ' || n <= eshopuMoved.number || n > 1000000) return 0;
    const size_t len = (size_t) (end - ++host);
    EshopuServer s;
    char name[ESHOPU_MAX_HOST + 1];
    if (len > ESHOPU_MAX_HOST) return 0;
    memcpy(name, host, len);
    name[len] = 0;
    if (eshopuServerCustom(&s, name, NULL, NULL) != ESHOPU_CFG_OK || !eshopuMoveSigned(text, (size_t) (end - text), end + 1)) return 0;
    eshopuMoved.number = n;
    strcpy(eshopuMoved.host, name);
    return 1;
}

#endif
