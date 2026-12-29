// Looks for Nintendo Zone servers on this network: the question of ../../nzone/zonepeers.py, asked from the console.
#pragma once
#include <arpa/inet.h>
#include <errno.h>
#include <fcntl.h>
#include <malloc.h>
#include <netinet/in.h>
#include <sys/socket.h>
#include <unistd.h>

#define ZONE_PORT 24430
#define ZONE_FOUND 8
typedef struct { char host[ESHOPU_MAX_ZONE + 1], name[33]; } FoundZone;

// Only what can be drawn and used: "ESHOPU-ZONE!\n<address>\n<name>".
static int readZone(char *text, FoundZone *z)
{
    static const char head[] = "ESHOPU-ZONE!\n";
    if (strncmp(text, head, sizeof(head) - 1)) return 0;
    char *host = text + sizeof(head) - 1, *name = strchr(host, '\n');
    if (!name) return 0;
    *name++ = 0;
    if (strlen(host) > ESHOPU_MAX_ZONE || strchr(host, ':') || !eshopuValidHost(host)) return 0;
    strcpy(z->host, host);
    size_t n = 0;
    for (; *name && n < sizeof(z->name) - 1; name++) z->name[n++] = *name >= ' ' && *name < 127 ? *name : ' ';
    z->name[n] = 0;
    return 1;
}

// Asks everybody on the network, for two or three seconds: all at once and, when nobody answers
// (some routers drop those), one address after the other. `also`: an address to ask directly too. How many answered.
static int findZones(FoundZone *out, const char *also)
{
    int found = 0;
    u32 *room = memalign(0x1000, 0x40000);
    if (!room) return 0;
    if (R_SUCCEEDED(socInit(room, 0x40000))) {
        const int s = socket(AF_INET, SOCK_DGRAM, 0);
        if (s >= 0) {
            fcntl(s, F_SETFL, fcntl(s, F_GETFL, 0) | O_NONBLOCK);
            struct sockaddr_in to = {0};
            to.sin_family = AF_INET;
            to.sin_port = htons(ZONE_PORT);
            struct in_addr me, mask, all;
            me.s_addr = gethostid();
            all.s_addr = 0xFFFFFFFF;
            SOCU_GetIPInfo(&me, &mask, &all);
            for (int turn = 0, next = 1; turn < (found ? 40 : 75); turn++) {
                for (int k = 0; !found && turn >= 25 && next < 255 && k < 8; k++, next++) {
                    to.sin_addr.s_addr = (me.s_addr & 0xFFFFFF) | (u32) next << 24;
                    sendto(s, "ESHOPU-ZONE?", 12, 0, (struct sockaddr *) &to, sizeof(to));
                }
                if (turn % 14 == 0 && turn < 40) {
                    const u32 targets[] = {all.s_addr, 0xFFFFFFFF, inet_addr(also)};
                    for (int k = 0; k < 3; k++) {
                        if (k == 2 && targets[k] == 0xFFFFFFFF) continue;      // a name, not numbers
                        to.sin_addr.s_addr = targets[k];
                        sendto(s, "ESHOPU-ZONE?", 12, 0, (struct sockaddr *) &to, sizeof(to));
                    }
                }
                char text[200];
                struct sockaddr_in from;
                socklen_t size = sizeof(from);
                const ssize_t n = recvfrom(s, text, sizeof(text) - 1, 0, (struct sockaddr *) &from, &size);
                if (n <= 0) { svcSleepThread(50000000LL); continue; }
                text[n] = 0;
                FoundZone z;
                if (!readZone(text, &z)) continue;
                int known = 0;
                for (int i = 0; i < found; i++) known |= !strcmp(out[i].host, z.host);
                if (!known && found < ZONE_FOUND) out[found++] = z;
            }
            closesocket(s);
        }
        socExit();
    }
    free(room);
    return found;
}
