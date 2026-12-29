// Nintendo Zone's patch (USA, 0004001000021B00, version 1034) for an address: the same as ../../nzone/make_patch.py, which
// explains each change. Only what is written is here, nothing of the app's. No 3DS calls: tests build this on a PC.
#pragma once
#include <stdio.h>
#include <string.h>

#define ZONE_VERSION 1034
#define ZONE_IPS_MAX 1024

static const struct { unsigned at, word; } ZONE_CODE[] = {
    {0x108C4C, 0xE320F000}, {0x109038, 0xEA00000C}, {0x1091B4, 0xE320F000}, {0x109214, 0x00313030}, {0x24E708, 0xEA000066},
    {0x25E99C, 0xEB019157},
    {0x2C2F00, 0xE92D4010}, {0x2C2F04, 0xE1A04000}, {0x2C2F08, 0xEBFCA18A}, {0x2C2F0C, 0xE1A00004}, {0x2C2F10, 0xE8BD4010},
    {0x2C2F14, 0xEAFCA1F0},
};
static const struct { unsigned at, size; const char *after; } ZONE_TEXTS[] = {   // where the servers' names are, and their room
    {0x2D8EB1, 43, ""}, {0x2D8EDD, 43, ""}, {0x2D8F09, 43, ""}, {0x2D8F35, 36, ""}, {0x2D8F5A, 28, ""}, {0x2D8F77, 31, ""},
    {0x2D8F97, 26, ""}, {0x2D8FB2, 40, ""}, {0x2D8FDB, 40, ""}, {0x2D9004, 34, ""}, {0x2D9027, 29, ""},
    {0x2DB1B6, 85, "/zone/GB/nzvBossContent_"}, {0x2DB20C, 85, "/zone/JP/nzvBossContent_"}, {0x2DB262, 85, "/zone/US/nzvBossContent_"},
};

static inline unsigned char *zoneRecord(unsigned char *q, unsigned at, unsigned size)
{
    at -= 0x100000;
    *q++ = at >> 16; *q++ = at >> 8; *q++ = at;
    *q++ = size >> 8; *q++ = size;
    return q;
}

// The .ips for a server (a name or an IP of up to 18 characters). Returns its size, or 0 when the address is too long.
static inline size_t zoneIps(const char *host, unsigned char *out)
{
    char text[96];
    unsigned char *q = out;
    if (!host[0] || strlen(host) > 18) return 0;
    memcpy(q, "PATCH", 5);
    q += 5;
    for (size_t i = 0; i < sizeof(ZONE_CODE) / sizeof(*ZONE_CODE); i++) {
        q = zoneRecord(q, ZONE_CODE[i].at, 4);
        for (int k = 0; k < 4; k++) *q++ = ZONE_CODE[i].word >> (8 * k);
    }
    for (size_t i = 0; i < sizeof(ZONE_TEXTS) / sizeof(*ZONE_TEXTS); i++) {
        memset(text, 0, sizeof(text));
        snprintf(text, sizeof(text), "https://%s%s", host, ZONE_TEXTS[i].after);
        q = zoneRecord(q, ZONE_TEXTS[i].at, ZONE_TEXTS[i].size);
        memcpy(q, text, ZONE_TEXTS[i].size);
        q += ZONE_TEXTS[i].size;
    }
    memcpy(q, "EOF", 3);
    return q + 3 - out;
}
