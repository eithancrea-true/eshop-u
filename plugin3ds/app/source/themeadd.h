// A theme for the HOME Menu's own list: installed as the console's Theme Shop does, one content of a theme pack.
#pragma once
#include <3ds.h>

// data: the server's answer to /eshopu/plaza/install (themesoap3ds.for_app). 1 when it worked; else what failed and why.
int themeAdd(const u8 *data, u32 len, int *step, Result *why);
