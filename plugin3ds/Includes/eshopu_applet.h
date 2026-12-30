// The "add funds" applet's patch (IPS) has the server's addresses in it. This puts another server's in their place, for
// when the console changes server: the patch can only be made from zero while the applet opens without one.
// Plain C, header only: plugin and app include it.
#ifndef ESHOPU_APPLET_H
#define ESHOPU_APPLET_H

#include <stdint.h>
#include <stdio.h>
#include "eshopu_config.h"

#define ESHOPU_APPLET_COPY "/eshopu/themes/applet.ips"                        // made by the plugin
#define ESHOPU_APPLET_AGAIN "/eshopu/themes/applet.again"                     // an old one was in place: put the next one there

// The applet in each region, by the low title id of that region's eShop (20900 Japan, 22900 Europe and Australia).
static inline unsigned eshopuAppletLow(unsigned eshop) { return eshop == 0x20900 ? 0xC602 : eshop == 0x22900 ? 0xD602 : 0xCE02; }
// Where Luma3DS looks for its patch: the folder, then "/code.ips".
static inline void eshopuAppletFile(char *out, size_t size, unsigned eshop, const char *name)
{
    snprintf(out, size, "/luma/titles/00040030%08X%s", eshopuAppletLow(eshop), name);
}

// Up to 1.6.8 the patch gave eShop-U's token to every program that uses the applet, and Miiverse (Juxtaposition) did not
// open (015-5016). The original instructions are not in it: it goes away and the plugin makes another.
static inline int eshopuAppletOld(const uint8_t *d, size_t n)
{
    static const uint8_t code[] = {0x00, 0x00, 0x50, 0xE3, 0x0A, 0x00, 0x00, 0x0A, 0x2C, 0x10, 0x8F, 0xE2};
    if (n < 16 || memcmp(d, "PATCH", 5) != 0) return 0;
    for (size_t i = 5; i + sizeof(code) <= n; i++) if (!memcmp(d + i, code, sizeof(code))) return 1;
    return 0;
}

// 0: not a patch of ours (nothing changes), 1: it was for this server, 2: now it is.
static inline int eshopuAppletServer(uint8_t *d, size_t n, const EshopuServer *s)
{
    static const char gone[] = "npns.invalid", scheme[] = "https://";
    size_t at;
    int mine = 0, urls = 0, changed = 0;
    if (n < 16 || memcmp(d, "PATCH", 5) != 0 || memcmp(d + n - 3, "EOF", 3) != 0) return 0;
    for (int write = 0; write < 2; write++) {       // look at all of it first
        for (at = 5; at + 5 + 3 <= n;) {
            const size_t size = (size_t) d[at + 3] << 8 | d[at + 4], head = sizeof(scheme) - 1;
            char *text = (char *) d + at + 5, url[8 + ESHOPU_MAX_HOST + 1];
            if (!size || at + 5 + size + 3 > n) return 0;
            at += 5 + size;
            for (size_t i = 0; !write && i + sizeof(gone) - 1 <= size; i++) mine |= !memcmp(text + i, gone, sizeof(gone) - 1);
            // An address and what follows it ("/ninja/..."), then zeros: Nintendo's address was as long as the record
            // without what follows, which tells which one it was.
            const int https = size > head && !memcmp(text, scheme, head);
            size_t end = https ? head : 0, len = 0;
            while (end < size && text[end] && text[end] != '/') end++;
            while (end + len < size && text[end + len]) len++;
            const size_t place = size - len;
            const char *to = https && place == 35 ? url : !https && place == 27 ? s->host : https && place == 37 ? s->samurai :
                             https && place == 34 ? s->ccif : NULL;
            if (!to || end > place || (!https && !memchr(text, '.', end))) continue;
            snprintf(url, sizeof(url), "%s%s", scheme, s->host);
            const size_t m = strlen(to);
            if (m > place) return 0;
            urls++;
            if (m == end && !memcmp(text, to, m)) continue;
            changed = 1;
            if (!write) continue;
            memmove(text + m, text + end, len);
            memcpy(text, to, m);
            memset(text + m + len, 0, place - m);
        }
        if (at + 3 != n || !mine || !urls) return 0;
        if (!changed) return 1;
    }
    return 2;
}

#endif
