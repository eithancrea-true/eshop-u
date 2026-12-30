// Puts a theme from a file on the HOME Menu, the way theme managers do (layouts: https://www.3dbrew.org/wiki/Home_Menu/Themes):
// in its place for the theme in use. Bought themes are not touched: they stay in the HOME Menu's list.
#pragma once
#include <3ds.h>

enum { HT_OK, HT_NOPLACE, HT_BAD, HT_BACKUP, HT_FAIL };    // done; no theme was ever chosen on this console; does not fit; no backup; error
// folder: where the HOME Menu's settings are copied before the first change. *why: the console's error.
int homeThemePut(const u8 *body, u32 bodyLen, const u8 *music, u32 musicLen, const char *folder, Result *why);
