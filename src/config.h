#pragma once
// Plugin settings (eshop-u.ini on the SD card), shared by the eShop hooks and the local server.

#define INI_REL "wiiu/eshop-u.ini"          // relative to the SD root
#define MUSIC_DIR_REL "wiiu/eshop-u/music"   // user's own .bfstm files (seasonal music)
#define GLOBAL_HOST "nshop-u.com"   // default store + global apps and news for everyone
#define OLD_GLOBAL_HOST "eshop-u.surge.sh"   // its address until 1.7.0, written in many eshop-u.ini
#define LOCAL_PORT 8571                     // in-eShop local server (Mii, music, downloads)
#define ARCHIVE_STREAM_HOST "api.nshop-u.com"
// Background homebrew downloads (src/dlqueue.cpp): an experimental prototype, not tested on a console yet.
// 0 = off: the Wii U Menu starts no download thread and the page's /queue routes answer 404.
#define ESHOPU_BG_DOWNLOADS 0
// Global reviews (our own server): Homebrew App Store apps and the default store's apps.
#define ESHOPU_VERSION "1.7.3" // the only place to change the version: menu, logs, /ping and the updater all use it
#define REVIEWS_HOST "api.nshop-u.com"
#define LANG_MIGRATION_VER "1.4.2"

struct Config {
    bool enabled           = true;
    bool override_nintendo = false;      // also replace the real Nintendo page (when Inkay is off)
    bool proxy             = true;       // the eShop opens http://127.0.0.1/ and the plugin fetches the store
    char host[64]          = GLOBAL_HOST;
    int port               = 80;
    char bgm[40]           = "auto";     // auto | BGM_WOOD_MAIN | BGM_WOOD_SETTING | BGM_WOOD_BOOT_0 | sd:<name>
    bool assets            = true;       // get the original eShop images on the console (assets.cpp)
    char lang[8]           = "en";       // es | en | fr | de | it | pt | nl | ja
    char lang_ver[16]      = "";         // version that last applied one-time console language migration
};

extern Config g_cfg;

bool parse_config_text(const char *text, Config &out);
bool bgm_value_ok(const char *v);
const char *season_now(); // "christmas", "halloween", "winter", "spring", "summer" or "autumn"

// Replace (or add) "key=value" in an ini text. Returns the new length, or -1 if it does not fit.
int ini_set(const char *in, const char *key, const char *value, char *out, int outSize);
