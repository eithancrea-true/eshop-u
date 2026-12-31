// A theme for the HOME Menu's own list: installed as the console's Theme Shop does, one content of a theme pack.
#pragma once
#include <3ds.h>

// data: the server's answer to /eshopu/plaza/install (themesoap3ds.for_app). 1 when it worked; else what failed and why.
// onCard: the themes on the SD card, as themesOnCard() says them. trail: every way it tried, with its result.
int themeAdd(const u8 *data, u32 len, const char *onCard, int *step, Result *why, char *trail, u32 trailSize);
