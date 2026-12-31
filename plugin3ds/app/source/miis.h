// Special Miis for StreetPass Mii Plaza (golden trousers), from the eShop-U server (tools/miis3ds.py).
#pragma once
#include <3ds.h>
#ifdef __cplusplus
extern "C" {
#endif

#define MIIS_MOST  16
#define MIIS_FILE  "/eshopu/miis.txt"   // the ones this console already has, one id per line
#define MIIS_HAD   2048
#define MIIS_BYTES (8 + MIIS_MOST * 266)

enum { MIIS_FAIL = -1, MIIS_NOPLAZA = -2, MIIS_FULL = -3, MIIS_BUSY = -4 };

typedef struct { u8 id[8], mii[0x60]; u16 greeting[17], country[32], region[32]; } SpecialMii;
// greeting[16] is not a letter: the hat plus one, or 0 for the hat of this console's player

int miisRead(const u8 *data, u32 len, SpecialMii *out);   // how many (0: none, or not a list)
void miiKey(const SpecialMii *m, char out[17]);           // its id as text

// Leaves it in the Plaza's mailbox, as if somebody had passed by. The console encrypts the Mii itself, and the message
// is made from the Plaza's own outgoing one: nothing leaves the console. 1: done, 0: already waiting there, MIIS_...
int miiDeliver(const SpecialMii *m, Result *why);
#ifdef __cplusplus
}
#endif
