// The system patches the app puts on the SD card for Luma3DS to apply. Nothing on the NAND is changed: deleting the
// files (or the app's switches) undoes them at the next start.
#pragma once
#include <3ds.h>

#include "eshopu_applet.h"

enum { P_OFF, P_ON, P_OLD, P_MISSING, P_OTHER };   // not there / in place / for another server or version / cannot yet / somebody else's

int themesStatus(const char *host);                // the HOME menu's Theme Shop and the system's shop module (NIM)
int themesInstall(const char *host);               // 1: written; 0: SD error; -1: this system's code is not the known one; -2: somebody else's;
                                                   // -3: the server's address is too long (25 characters at most)
int themesRemove(void);                            // NIM's half stays while Badge Arcade is on

void appletRegion(u32 eshop);                       // first of all: low title id of the console's eShop
int appletStatus(const EshopuServer *server);                // the purchase applet (Mint). Made by the plugin on this console
int appletInstall(const EshopuServer *server);    // for that server
int appletRemove(void);
int appletRenew(int paused);                      // takes out a patch from before 1.6.9 (1: there was one). paused: it was in use, and is aside now
int appletPending(void);                          // the plugin makes and places the new one when Add funds opens

int badgeStatus(int installed, const char *host);  // Nintendo Badge Arcade (USA, v1.3.1). P_OLD: without its purchases, or for another server
int badgeInstall(void);                            // the game's part; another patch there is kept as code.ips.bak
int badgeShop(const char *host);                   // its purchases (NIM's half of the Theme Shop): like themesInstall, or 2: already there
int badgeRemove(int *shop);                        // *shop: NIM's half went too

enum { ASIDE_THEMES = 1, ASIDE_SHOP = 2, ASIDE_APPLET = 4 };   // the patches that keep Nintendo's own eShop from working
int patchesAside(int *which);                      // takes them off; *which: the ones there were. 0: SD error

int zoneStatus(int version, const char *host);     // Nintendo Zone (USA). version: the title's, 0 without it
int zoneInstall(int version, const char *host);    // like themesInstall (18 characters at most, no port)
int zoneRemove(void);

extern int debugNotes(void);                       // main.c: the Debug switch is on
int writeFile(const char *path, const void *data, size_t len);   // main.c
