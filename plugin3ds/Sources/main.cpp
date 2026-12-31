// eShop-U for Nintendo 3DS: a Luma3DS (.3gx) plugin loaded into the Nintendo eShop.
// Redirects the genuine eShop to the eShop-U servers and lets it install eShop-U's own homebrew.
#include <CTRPluginFramework.hpp>
#include <algorithm>
#include <3ds.h>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <new>
#include <cstdarg>
#include "csvc.h"
#include "eshopu_notices.h"
#include "../app/source/miis.h"
#include "eshopu_applet.h"   // the "add funds" applet's patch, for another server
#include "eshopu_moved.h"    // the global server's new address, signed by the owner
#include "eshopu_config.h"   // sdmc:/3ds/eshopu/config.ini and link.txt, shared with the eShop-U Config app

#define PLUGIN_VERSION "1.7.1"   // and plugin3ds.plgInfo, app/Makefile

// Debug: log failed allocations (size + caller) to the emulator log before stopping.
static void *eshopu_alloc(size_t n, void *caller)
{
    void *p = malloc(n ? n : 1);
    if (!p) {
        char buf[96];
        int len = snprintf(buf, sizeof(buf), "eShopU: new failed size=0x%X caller=%p", (unsigned) n, caller);
        svcOutputDebugString(buf, len);
        svcBreak(USERBREAK_PANIC);
    }
    return p;
}
void *operator new(size_t n) { return eshopu_alloc(n, __builtin_return_address(0)); }
void *operator new[](size_t n) { return eshopu_alloc(n, __builtin_return_address(0)); }
void *operator new(size_t n, const std::nothrow_t &) noexcept { return malloc(n ? n : 1); }
void *operator new[](size_t n, const std::nothrow_t &) noexcept { return malloc(n ? n : 1); }
void operator delete(void *p) noexcept { free(p); }
void operator delete[](void *p) noexcept { free(p); }
void operator delete(void *p, size_t) noexcept { free(p); }
void operator delete[](void *p, size_t) noexcept { free(p); }

// The switches of the eShop-U Config app, read before anything else. Debug (off unless the user turns it on) is what
// shows texts over the eShop and writes logs.
static EshopuOptions options = {0, 1, 1, 0, 0, ""};
static void osd(const std::string &text) { if (options.debug) CTRPluginFramework::OSD::Notify(text); }

static bool spanish;   // the console's language; every other one gets English
static const char *T(const char *en, const char *es) { return spanish ? es : en; }

// Debug output that shows up in the Azahar log (Debug.Emulated) and in Luma's GDB.
static void dbg(const char *fmt, ...)
{
    if (!options.debug) return;
    char buf[256];
    va_list ap;
    va_start(ap, fmt);
    int len = vsnprintf(buf, sizeof(buf), fmt, ap);
    va_end(ap);
    if (len > 0) svcOutputDebugString(buf, len < (int) sizeof(buf) ? len : (int) sizeof(buf) - 1);
}

// Find a code sequence (aligned words) in the eShop's text. Returns its address or 0.
static u32 findCode(const u32 *pattern, u32 count, u32 from = 0x00100000)
{
    using namespace CTRPluginFramework;
    const u32 *w = (const u32 *) 0x00100000;
    const u32 n = Process::GetTextSize() / 4;
    for (u32 i = (from - 0x00100000) / 4; i + count <= n; i++)
        if (w[i] == pattern[0] && memcmp(w + i, pattern, count * 4) == 0) return 0x00100000 + i * 4;
    return 0;
}


// The eShop asks nim:s CheckSysupdateAvailableSOAP (header 0x000A0000) whether a system update is
// needed. Emulators don't implement it (and eShop-U's servers aren't Nintendo's update servers), so
// answer "no update" ourselves: the wrapper becomes `*out = false; return 0;`.
static void skipSysupdateCheck(void)
{
    using namespace CTRPluginFramework;
    static const u32 wrapper[] = {
        0xE92D4070,  // push {r4, r5, r6, lr}
        0xE1A05000,  // mov  r5, r0          (bool *available)
        0xEE1D4F70,  // mrc  p15, 0, r4, c13, c0, 3   (IPC command buffer)
        0xE3A0080A,  // mov  r0, #0x000A0000 (CheckSysupdateAvailableSOAP)
    };
    static const u32 noUpdate[] = {
        0xE3A01000,  // mov  r1, #0
        0xE5C01000,  // strb r1, [r0]        (*available = false)
        0xE3A00000,  // mov  r0, #0          (success)
        0xE12FFF1E,  // bx   lr
    };
    int count = 0;   // the eShop links this IPC wrapper more than once: patch every copy
    for (u32 addr = findCode(wrapper, 4); addr; addr = findCode(wrapper, 4, addr + 4)) {
        bool ok = Process::Patch(addr, (void *) noUpdate, sizeof(noUpdate));
        dbg("eShopU: sysupdate check at %08lX %s", (unsigned long) addr, ok ? "patched" : "FAILED");
        count++;
    }
    if (!count) dbg("eShopU: sysupdate check NOT FOUND");
}

// The servers' certificates are eShop-U's own, which the console does not know: without Nimbus's patches it refuses them
// (007-2720). So the eShop's connections ask HTTP not to look at the certificate, as the plugin's do, right before each one
// starts (httpc SetSSLOpt). Only the eShop's connections. The new code lives in the eShop, in the unused rest of the wrapper that
// skipSysupdateCheck() replaced: Luma takes the plugin out of memory while an applet is open, and connections go on.
static void acceptCertificates(void)
{
    using namespace CTRPluginFramework;
    static const u32 dead[] = {0xE3A01000, 0xE5C01000, 0xE3A00000, 0xE12FFF1E};
    static const u32 option[] = {0xE92D4010, 0xEE1D4F70, 0xE59F3020, 0xE5A43080, 0xE284C004};   // (session, context, options)
    static const u32 begin[] = {0xE92D4010, 0xEE1D4F70, 0xE59F201C, 0xE5A42080, 0xE5841004};    // (session, context)
    u32 cave = findCode(dead, 4), set = findCode(option, 5);
    while (set && *(const u32 *) (set + 0x30) != 0x002B0080) set = findCode(option, 5, set + 4);
    if (!cave || !set) { dbg("eShopU: certificates NOT FOUND (%08lX %08lX)", (unsigned long) cave, (unsigned long) set); return; }
    cave += 16;
    for (u32 i = 0; i < 6; i++) {               // the rest of that wrapper, up to its end: nothing else may be there
        const u32 w = ((const u32 *) cave)[i];
        if ((w & 0xFFFF4000) == 0xE92D4000) { dbg("eShopU: certificates: no room"); return; }
    }
    const u32 code[] = {
        0xE92D4013,                                             // push {r0, r1, r4, lr}
        0xE3A02C02,                                             // mov  r2, #0x200     (do not verify)
        0xEB000000 | (((set - (cave + 8) - 8) >> 2) & 0xFFFFFF),   // bl   SetSSLOpt
        0xE8BD4013,                                             // pop  {r0, r1, r4, lr}
        0xEE1D4F70,                                             // mrc  p15, 0, r4, c13, c0, 3   (the instruction replaced below)
        0xE12FFF1E,                                             // bx   lr
    };
    if (!Process::Patch(cave, (void *) code, sizeof(code))) return;
    int n = 0;
    for (u32 at = findCode(begin, 5); at; at = findCode(begin, 5, at + 4)) {
        const u32 header = *(const u32 *) (at + 0x2C);
        if (header != 0x00090040 && header != 0x000A0040) continue;    // BeginRequest, BeginRequestAsync
        const u32 bl = 0xEB000000 | (((cave - (at + 4) - 8) >> 2) & 0xFFFFFF);
        if (Process::Patch(at + 4, (void *) &bl, 4)) n++;
    }
    dbg("eShopU: certificates accepted in %d calls, code at %08lX", n, (unsigned long) cave);
}

// Patch every copy of a nim:s IPC wrapper (found by its first code words, and checked by the IPC
// header in its literal pool at `headerOffset`) with `body`.
static void patchWrapper(const char *what, const u32 *pattern, u32 count, u32 headerOffset, u32 header,
                         const u32 *body, u32 bodyWords)
{
    using namespace CTRPluginFramework;
    int n = 0;
    for (u32 addr = findCode(pattern, count); addr; addr = findCode(pattern, count, addr + 4)) {
        if (*(const u32 *) (addr + headerOffset) != header) continue;
        bool ok = Process::Patch(addr, (void *) body, bodyWords * 4);
        dbg("eShopU: %s at %08lX %s", what, (unsigned long) addr, ok ? "patched" : "FAILED");
        n++;
    }
    if (!n) dbg("eShopU: %s NOT FOUND", what);
}

// The country chosen in System Settings ("GB"). The accounts we make up must be from there: when they are from another
// one, the eShop tries to move the account to the console's country, NIM cannot, and it stops with 005-4069.
static const char *homeCountry(void)
{
#ifdef ESHOPU_TEST_COUNTRY
    return ESHOPU_TEST_COUNTRY;
#endif
    static char name[3];
    if (name[0]) return name;
    u8 block[4] = {0};
    u16 code = 0;
    if (R_SUCCEEDED(cfguInit())) {
        if (R_SUCCEEDED(CFGU_GetConfigInfoBlk2(sizeof(block), 0x000B0000, block))) CFGU_GetCountryCodeString(block[3], &code);
        cfguExit();
    }
    const char a = (char) (code & 0xFF), b = (char) (code >> 8);
    if (a < 'A' || a > 'Z' || b < 'A' || b > 'Z') return "US";
    name[1] = b;
    name[0] = a;
    return name;
}

// nim:s 0x57 (header 0x00570082): the eShop asks NIM for the console's eShop account status (an ECS
// GetAccountStatus-like SOAP call). NIM parses the answer into the caller's buffer and returns a
// pointer to the parsed object. What the eShop reads from it (see the caller near 0x0022B5E4):
//   +0x00 char* numeric text (converted to a number)   +0x04 char* account status: "R" or "T"
//   +0x14 char* the account's country                   +0x24 u32 error code: must be 0
// Emulators don't implement the call, so we answer it ourselves: a registered account, no error.
extern "C" Result eshopuNim57(u32 *out, u32 bufAddr, void *buf, u32 size)
{
    (void) bufAddr;
    if (!buf || size < 0x100) { *out = 0; return 0xD8E007F7; }
    u32 *obj = (u32 *) buf;
    char *text = (char *) buf + 0x80;
    memset(buf, 0, 0x100);
    strcpy(text + 0x00, "");     // empty
    strcpy(text + 0x04, "0");    // numeric
    strcpy(text + 0x08, "R");    // registered
    strcpy(text + 0x0C, homeCountry());
    for (int i = 0; i < 9; i++) obj[i] = (u32) (text + 0x00);
    obj[0] = (u32) (text + 0x04);
    obj[1] = (u32) (text + 0x08);
    obj[5] = (u32) (text + 0x0C);
    obj[9] = 0;                  // +0x24 error code
    *out = (u32) obj;
    return 0;
}

static void fakeNim57(void)
{
    static const u32 wrapper[] = {
        0xE92D4070,  // push {r4, r5, r6, lr}
        0xE1A05000,  // mov  r5, r0
        0xEE1D4F70,  // mrc  p15, 0, r4, c13, c0, 3
        0xE59F0038,  // ldr  r0, =0x00570082
        0xE2844080,  // add  r4, r4, #0x80
    };
    const u32 jump[] = {
        0xE51FF004,                 // ldr pc, [pc, #-4]
        (u32) &eshopuNim57,
    };
    patchWrapper("nim:s 0x57", wrapper, 5, 0x4C, 0x00570082, jump, 2);
}

// ---- Friends service (frd:u) fallback, for emulators --------------------------------------
// After the catalog, the eShop logs into the Friends service and reads the console's friend key
// (principal ID). On a real 3DS that is the console's network account. Emulators stub
// the service: principal ID 0, and some calls don't exist (the reply then has a single parameter).
// These hooks make the real call first and only fill in a test identity when the reply is empty.
static Handle *frdHandle;
static const u32 kTestPrincipalId = 0x1E5409F0;   // emulator-only test identity

static u32 rol(u32 x, int n) { return (x << n) | (x >> (32 - n)); }

// First byte of SHA-1 over the 4-byte little-endian principal ID (the friend code checksum).
static u8 sha1FirstByte(u32 pid)
{
    u32 w[80];
    memset(w, 0, sizeof(w));
    w[0] = ((pid & 0xFF) << 24) | ((pid & 0xFF00) << 8) | ((pid >> 8) & 0xFF00) | (pid >> 24);
    w[1] = 0x80000000;
    w[15] = 32;   // message length in bits
    for (int i = 16; i < 80; i++) w[i] = rol(w[i - 3] ^ w[i - 8] ^ w[i - 14] ^ w[i - 16], 1);
    u32 a = 0x67452301, b = 0xEFCDAB89, c = 0x98BADCFE, d = 0x10325476, e = 0xC3D2E1F0;
    for (int i = 0; i < 80; i++) {
        u32 f, k;
        if (i < 20)      { f = (b & c) | (~b & d);          k = 0x5A827999; }
        else if (i < 40) { f = b ^ c ^ d;                   k = 0x6ED9EBA1; }
        else if (i < 60) { f = (b & c) | (b & d) | (c & d); k = 0x8F1BBCDC; }
        else             { f = b ^ c ^ d;                   k = 0xCA62C1D6; }
        u32 t = rol(a, 5) + f + e + k + w[i];
        e = d; d = c; c = rol(b, 30); b = a; a = t;
    }
    return (u8) ((a + 0x67452301) >> 24);
}

static u64 friendCodeOf(u32 pid) { return ((u64) (sha1FirstByte(pid) >> 1) << 32) | pid; }

static u32 replyParams(const u32 *cmd) { return (cmd[0] >> 6) & 0x3F; }

extern "C" Result eshopuGetMyFriendKey(u32 *key)   // FriendKey: u32 pid, u32 pad, u64 friend code
{
    u32 *cmd = getThreadCommandBuffer();
    cmd[0] = 0x00050000;
    Result r = svcSendSyncRequest(*frdHandle);
    if (R_FAILED(r)) return r;
    if (replyParams(cmd) >= 5 && R_SUCCEEDED(cmd[1]) && cmd[2] != 0) {
        key[0] = cmd[2]; key[1] = cmd[3]; key[2] = cmd[4]; key[3] = cmd[5];
        return cmd[1];
    }
    u64 fc = friendCodeOf(kTestPrincipalId);
    key[0] = kTestPrincipalId; key[1] = 0; key[2] = (u32) fc; key[3] = (u32) (fc >> 32);
    return 0;
}

extern "C" Result eshopuPrincipalIdToFriendCode(u64 *out, u32 pid)
{
    u32 *cmd = getThreadCommandBuffer();
    cmd[0] = 0x00240040;
    cmd[1] = pid;
    Result r = svcSendSyncRequest(*frdHandle);
    if (R_FAILED(r)) return r;
    if (replyParams(cmd) >= 3 && R_SUCCEEDED(cmd[1])) {
        *out = cmd[2] | ((u64) cmd[3] << 32);
        return cmd[1];
    }
    *out = friendCodeOf(pid);
    return 0;
}

extern "C" Result eshopuResultToErrorCode(u32 *out, Result res)
{
    u32 *cmd = getThreadCommandBuffer();
    cmd[0] = 0x00270040;
    cmd[1] = res;
    Result r = svcSendSyncRequest(*frdHandle);
    if (R_FAILED(r)) return r;
    if (replyParams(cmd) >= 2 && R_SUCCEEDED(cmd[1])) {
        *out = cmd[2];
        return cmd[1];
    }
    // Emulator: 0 for success and for 0xE7E3FFFF (the eShop's "no result yet" value, which it
    // converts before its first Friends login); otherwise the result's description.
    *out = (res == 0 || (u32) res == 0xE7E3FFFF) ? 0 : (u32) (res & 0x3FF);
    return 0;
}

static void hookFriends(void)
{
    using namespace CTRPluginFramework;
    static const u32 getKey[] = {0xE92D4070, 0xE1A05000, 0xEE1D4F70, 0xE3A00805, 0xE5A40080};
    static const u32 twoParam[] = {0xE92D4070, 0xE1A05000, 0xEE1D4F70, 0xE59F0028, 0xE2844080, 0xE1C400F0};
    // Other services' wrappers look the same: tell frd:u's apart by its handle, taken from the
    // ResultToErrorCode wrapper (header 0x00270040 is unique to frd).
    for (u32 addr = findCode(twoParam, 6); addr; addr = findCode(twoParam, 6, addr + 4))
        if (*(const u32 *) (addr + 0x3C) == 0x00270040) { frdHandle = *(Handle **) (addr + 0x40); break; }
    if (!frdHandle) { dbg("eShopU: frd handle NOT FOUND"); return; }
    const u32 j1[] = {0xE51FF004, (u32) &eshopuGetMyFriendKey};
    const u32 j2[] = {0xE51FF004, (u32) &eshopuPrincipalIdToFriendCode};
    const u32 j3[] = {0xE51FF004, (u32) &eshopuResultToErrorCode};
    patchWrapper("frd GetMyFriendKey", getKey, 5, 0x44, (u32) frdHandle, j1, 2);
    patchWrapper("frd PrincipalIdToFriendCode", twoParam, 6, 0x3C, 0x00240040, j2, 2);
    patchWrapper("frd ResultToErrorCode", twoParam, 6, 0x3C, 0x00270040, j3, 2);
}

// ---- Account service (act:u): consoles without a network account ----------------------------
// The eShop reads the console's network account (NNID) from ACT: GetAccountInfo(slot, buffer, size, block). Without
// one it does not install anything: it opens the Nintendo Network ID applet, and creating an account there often
// fails. eShop-U needs none (the server knows the console by the plugin's token), so when ACT has nothing to say, the
// plugin answers with an account of its own. A real one is never changed. Emulators have none either.
static Handle *actHandle;

extern "C" Result eshopuGetAccountInfo(u32 slot, void *buf, u32 size, u32 block)
{
    u32 *cmd = getThreadCommandBuffer();
    cmd[0] = 0x000600C2;
    cmd[1] = slot & 0xFF;
    cmd[2] = size;
    cmd[3] = block;
    cmd[4] = (size << 4) | 0xC;
    cmd[5] = (u32) buf;
    Result r = svcSendSyncRequest(*actHandle);
    if (R_SUCCEEDED(r)) r = cmd[1];
    if (!buf || !size || (block != 0x08 && block != 0x0B && block != 0x0C)) return r;
    // Older emulators leave the buffer as it was and answer with the result only (no translate parameter).
    const bool answered = R_SUCCEEDED(r) && (cmd[0] & 0x3F) != 0;
    if (answered && (block == 0x0C ? size >= 4 && *(u32 *) buf != 0 : *(char *) buf != 0)) return r;
    memset(buf, 0, size);
    switch (block) {
    case 0x08: strncpy((char *) buf, "eShop-U", size - 1); break;          // account ID (network account)
    case 0x0B: strncpy((char *) buf, homeCountry(), size - 1); break;      // country
    case 0x0C: if (size >= 4) *(u32 *) buf = kTestPrincipalId; break;      // principal ID (= Friends)
    }
    dbg("eShopU: no network account, block %02lX answered", (unsigned long) block);
    return 0;
}

// The eShop gets an NNID "independent service token" (0x201 bytes) for its servers through the
// Nintendo Network ID applet (ACT library code: out buffer, client ID, ...). The only one who reads it
// is the eShop-U server, and the account servers don't issue tokens for the eShop (Pretendo answers
// 022-2482, "server not found"; the emulator's empty ACT fails with 022-5362). So the plugin always
// hands back its own token, without asking the account server or opening the applet.
extern "C" { u32 tokenResume; }   // where the original function continues after its two first checks

// ---- eShop-U account link ---------------------------------------------------------------------
// The 3DS is tied to an eShop-U account (the one the Wii U shop uses) with a one-time code: the Wii U
// shop shows the code, the user types it in this plugin's menu, and the eShop-U server answers with a
// random secret for this console, kept on the SD card. The secret is then the token the eShop sends
// when it opens its session, so the server knows the account (wish list, acquired titles).
// The eShop-U Config app links / unlinks the console too (same file, ESHOPU_LINK_FILE).
static char linkSecret[33], linkName[33];
static bool linkLoaded;

static void loadLink(void)
{
    using namespace CTRPluginFramework;
    linkLoaded = true;
    linkSecret[0] = linkName[0] = 0;
    File f;
    if (File::Open(f, ESHOPU_LINK_FILE, File::READ) != 0) return;
    char buf[80] = {0};
    f.Read(buf, sizeof(buf) - 1);
    f.Close();
    char *nl = strchr(buf, '\n');
    if (nl) { *nl = 0; strncpy(linkName, nl + 1, sizeof(linkName) - 1); char *e = strchr(linkName, '\n'); if (e) *e = 0; }
    if (strlen(buf) == 32 && strspn(buf, "0123456789abcdef") == 32) strcpy(linkSecret, buf);
    else linkName[0] = 0;
}

static bool saveLink(const char *secret, const char *name)
{
    using namespace CTRPluginFramework;
    Directory::Create("/eshopu");
    File::Remove(ESHOPU_LINK_FILE);
    File f;
    if (File::Open(f, ESHOPU_LINK_FILE, File::WRITE | File::CREATE) != 0) return false;
    char buf[80];
    int n = snprintf(buf, sizeof(buf), "%s\n%s\n", secret, name);
    bool ok = f.Write(buf, n) == 0;
    f.Close();
    if (ok) { strcpy(linkSecret, secret); strncpy(linkName, name, sizeof(linkName) - 1); }
    return ok;
}

// The console's network account (with Nimbus, the Pretendo one): its principal id is the same on the Wii U, so
// both stores share one eShop-U account without linking anything. 0 if nobody is signed in. eShop threads only.
static u32 principalId(void)
{
    static u32 pid __attribute__((aligned(4)));
    if (pid || !actHandle) return pid;
    u32 *cmd = getThreadCommandBuffer();
    cmd[0] = 0x000600C2;   // GetAccountInfo(current account, size, block 0x0C = principal id)
    cmd[1] = 0xFE;
    cmd[2] = sizeof(pid);
    cmd[3] = 0x0C;
    cmd[4] = (sizeof(pid) << 4) | 0xC;
    cmd[5] = (u32) &pid;
    if (R_FAILED(svcSendSyncRequest(*actHandle)) || R_FAILED(cmd[1])) pid = 0;
    return pid;
}

// Neither linked nor signed in: a random id of this console, so the server can keep its balance and wish list.
#define ESHOPU_DEVICE_FILE "/eshopu/device.txt"
static const char *deviceId(void)
{
    using namespace CTRPluginFramework;
    static char id[33];
    if (id[0]) return id;
    File f;
    if (File::Open(f, ESHOPU_DEVICE_FILE, File::READ) == 0) {
        f.Read(id, 32);
        f.Close();
        if (strspn(id, "0123456789abcdef") == 32) return id;
    }
    u64 x = svcGetSystemTick() ^ (osGetTime() << 20);
    for (int i = 0; i < 32; i++) {
        svcSleepThread(50000);
        x = (x ^ svcGetSystemTick()) * 0x9E3779B97F4A7C15ULL;
        x ^= x >> 29;
        id[i] = "0123456789abcdef"[(x >> 40) & 15];
    }
    id[32] = 0;
    Directory::Create("/eshopu");
    if (File::Open(f, ESHOPU_DEVICE_FILE, File::WRITE | File::CREATE) == 0) { f.Write(id, 32); f.Close(); }
    return id;
}

static char tokenText[48];   // who this console is for the eShop-U server
static char tokenClient[36]; // the eShop's own name when it asks (a fixed text of the program, not of the console)

extern "C" int eshopuTokenFake(char *out, const char *clientId)
{
    if (!linkLoaded) loadLink();
    dbg("eShopU: token request (linked: %d)", linkSecret[0] != 0);
    if (!out || !clientId) return 0;
    if (strnlen(clientId, sizeof(tokenClient)) < sizeof(tokenClient)) strcpy(tokenClient, clientId);
    if (linkSecret[0]) snprintf(tokenText, sizeof(tokenText), "eshopu1:%s", linkSecret);   // linked with a code
    else if (principalId()) snprintf(tokenText, sizeof(tokenText), "eshopu2:%lu", (unsigned long) principalId());
    else snprintf(tokenText, sizeof(tokenText), "eshopu0:%s", deviceId());
    memset(out, 0, 0x201);
    strcpy(out, tokenText);
    return 1;
}

extern "C" __attribute__((naked)) void eshopuTokenHook(void)
{
    __asm__ volatile(
        "push {r0-r3, lr}\n"
        "bl eshopuTokenFake\n"
        "cmp r0, #0\n"
        "pop {r0-r3, lr}\n"
        "movne r0, #0\n"
        "bxne lr\n"
        "cmp r0, #0\n"           // the two instructions the patch replaced
        "cmpne r1, #0\n"
        "ldr ip, =tokenResume\n"
        "ldr ip, [ip]\n"
        "bx ip\n"
        ".ltorg\n");
}

static void hookToken(void)
{
    using namespace CTRPluginFramework;
    static const u32 entry[] = {0xE3500000, 0x13510000, 0x059F0124, 0x012FFF1E, 0xE92D43F8};
    u32 addr = findCode(entry, 5);
    if (!addr) { dbg("eShopU: act token request NOT FOUND"); return; }
    tokenResume = addr + 8;
    const u32 jump[] = {0xE51FF004, (u32) &eshopuTokenHook};
    bool ok = Process::Patch(addr, (void *) jump, sizeof(jump));
    dbg("eShopU: act token request at %08lX %s", (unsigned long) addr, ok ? "patched" : "FAILED");
}

// The eShop's ACT library also asks for an independent service token directly
// (AcquireIndependentServiceToken, async: it waits on an event the service signals). Emulators stub
// that command without ever signalling, so the eShop waits forever on its loading screen. Same rule:
// hand back the plugin's token instead of making the call.
extern "C" { u32 indepResume; }

extern "C" __attribute__((naked)) void eshopuIndepTokenHook(void)
{
    __asm__ volatile(
        "push {r0-r3, lr}\n"
        "bl eshopuTokenFake\n"
        "cmp r0, #0\n"
        "pop {r0-r3, lr}\n"
        "movne r0, #0\n"
        "bxne lr\n"
        "push {r0-r11, lr}\n"   // the two instructions the patch replaced
        "sub sp, sp, #20\n"
        "ldr ip, =indepResume\n"
        "ldr ip, [ip]\n"
        "bx ip\n"
        ".ltorg\n");
}

static void hookIndepToken(void)
{
    using namespace CTRPluginFramework;
    static const u32 entry[] = {0xE92D4FFF, 0xE24DD014, 0xE1A06001, 0xE1A07000};
    u32 addr = findCode(entry, 4);
    if (!addr) { dbg("eShopU: act independent token NOT FOUND"); return; }
    indepResume = addr + 8;
    const u32 jump[] = {0xE51FF004, (u32) &eshopuIndepTokenHook};
    bool ok = Process::Patch(addr, (void *) jump, sizeof(jump));
    dbg("eShopU: act independent token at %08lX %s", (unsigned long) addr, ok ? "patched" : "FAILED");
}

#ifdef ESHOPU_KEYLOG
static void eshopuKeyFile(const char *key, u32 caller, int found);
#endif

// Sizes of the titles seen in the server's ec_info answers (content_size). The eShop itself never shows them:
// its download screen takes the size from ListTitles, which the plugin answers below.
extern "C" { u32 sizeResume, sizeFree; }
static struct { u32 lo, hi, size; } sizeSeen[16];
static u32 sizeNext;
extern "C" void eshopuSizeSeen(u32 lo, u32 hi, u32 size)
{
    for (auto &e : sizeSeen) if (e.lo == lo && e.hi == hi) { e.size = size; return; }
    sizeSeen[sizeNext] = {lo, hi, size};
    sizeNext = (sizeNext + 1) % 16;
}
static u32 eshopuSizeOf(u32 lo, u32 hi)
{
    for (auto &e : sizeSeen) if (e.lo == lo && e.hi == hi) return e.size;
    return 0;
}
// Right after title_ec_info.content_size is stored: r4 = the parsed title_ec_info (+0x38 title id, +0x40 size).
extern "C" __attribute__((naked)) void eshopuSizeHook(void)
{
    __asm__ volatile(
        "push {r0-r3, ip, lr}\n"
        "ldr r0, [r4, #0x38]\n ldr r1, [r4, #0x3C]\n ldr r2, [r4, #0x40]\n bl eshopuSizeSeen\n"
        "pop {r0-r3, ip, lr}\n"
        "mov r0, r6\n ldr ip, =sizeFree\n ldr ip, [ip]\n blx ip\n"   // the two instructions the patch replaced
        "ldr ip, =sizeResume\n ldr ip, [ip]\n bx ip\n .ltorg\n");
}
static void hookContentSize(void)
{
    using namespace CTRPluginFramework;
    static const u32 store[] = {0xE3500003, 0x13500002, 0x05910008, 0x05880000, 0x15887000, 0xE1A00006};
    u32 addr = findCode(store, 6);
    u32 bl = addr ? *(const u32 *) (addr + 24) : 0;
    if ((bl >> 24) != 0xEB) { dbg("eShopU: content_size NOT FOUND"); return; }
    sizeFree = addr + 24 + 8 + ((s32) (bl << 8) >> 6);
    sizeResume = addr + 28;
    const u32 jump[] = {0xE51FF004, (u32) &eshopuSizeHook};
    bool ok = Process::Patch(addr + 20, (void *) jump, sizeof(jump));
    dbg("eShopU: content_size at %08lX %s", (unsigned long) addr, ok ? "patched" : "FAILED");
}

// What this eShop offers: applications, and DS/DSi programs, which the console keeps in its internal memory.
static bool eshopuTitle(u32 hi) { return hi == 0x00040000 || hi == 0x00048004; }
static FS_MediaType eshopuMedia(u64 title) { return (u32) (title >> 32) == 0x00048004 ? MEDIATYPE_NAND : MEDIATYPE_SD; }

// Shop::ListTitles: the eShop asks the download service (nim:s 0x16, ECommerce ListTitles) for a title's
// sale item, version and MaxUserFileSize before the download screen. Every title this eShop offers comes
// from eShop-U, not from Nintendo's servers, so for applications and DSi programs the plugin answers it.
extern "C" { u32 ltResume; }
static char ltItemName[0x40];
extern "C" int eshopuListTitlesFake(u32 ctx, const char *key, u32 lo, u32 hi, u8 *out, u64 *maxSize, u64 *version)
{
    (void) ctx;
#ifdef ESHOPU_KEYLOG
    char line[96];
    snprintf(line, sizeof(line), "lt %08lX%08lX key=%.24s out=%08lX", (unsigned long) hi, (unsigned long) lo,
             key ? key : "(null)", (unsigned long) out);
    eshopuKeyFile(line, 0, 1);
#endif
    if (!eshopuTitle(hi)) return -1;
    memset(out, 0, 0x5C);
    ((u32 *) out)[0] = lo;
    ((u32 *) out)[1] = hi;
    ((u32 *) out)[2] = 1;
    if (key) strncpy((char *) out + 0x2C, key, 31);
    ((char **) out)[0x54 / 4] = ltItemName;
    if (maxSize) *maxSize = eshopuSizeOf(lo, hi);   // "Bloques necesarios" on the download screen
    if (version) *version = 0xFFFF;   // with one that is not newer than the installed one the eShop refuses: 007-2991
    return 1;
}
extern "C" __attribute__((naked)) void eshopuListTitlesHook(void)
{
    __asm__ volatile(
        "push {r0-r6, lr}\n"
        "ldr r4, [sp, #32]\n ldr r5, [sp, #36]\n ldr r6, [sp, #40]\n"
        "sub sp, sp, #16\n str r4, [sp]\n str r5, [sp, #4]\n str r6, [sp, #8]\n"
        "bl eshopuListTitlesFake\n"
        "add sp, sp, #16\n"
        "cmn r0, #1\n"
        "addne sp, sp, #16\n popne {r4-r6, pc}\n"
        "pop {r0-r6, lr}\n"
        "push {r0-r12, lr}\n"     // the two instructions the patch replaced
        "sub sp, sp, #0x5C0\n"
        "ldr ip, =ltResume\n ldr ip, [ip]\n bx ip\n .ltorg\n");
}

static void hookListTitles(void)
{
    using namespace CTRPluginFramework;
    static const u32 entry[] = {0xE92D5FFF, 0xE24DDD17, 0xE1A04003, 0xE28D7B01};
    u32 addr = findCode(entry, 4);
    if (!addr) { dbg("eShopU: Shop::ListTitles NOT FOUND"); return; }
    ltResume = addr + 8;
    const u32 jump[] = {0xE51FF004, (u32) &eshopuListTitlesHook};
    bool ok = Process::Patch(addr, (void *) jump, sizeof(jump));
    dbg("eShopU: Shop::ListTitles at %08lX %s", (unsigned long) addr, ok ? "patched" : "FAILED");
}

// The eShop preloads the "add funds" applet (Mint, 0x407) when it starts. While it is there the system keyboard
// (0x401) gets "busy", and the eShop asks for it again and again forever (seen on an Old 3DS and on Azahar).
// So nothing is preloaded: "Añadir fondos" loads its applet when it opens.
static void dlNote(const char *step, Result rc);

static void skipAppletPreload(void)
{
    using namespace CTRPluginFramework;
    static const u32 header[] = {0x00160040};   // APT:PreloadLibraryApplet, in the wrapper's literal pool
    u32 lit = findCode(header, 1), addr = lit - 0x30;
    if (!lit || *(const u32 *) addr != 0xE92D4010 || *(const u32 *) (addr + 8) != 0xE59F1020) { dbg("eShopU: applet preload NOT FOUND"); return; }
    const u32 ok[] = {0xE3A00000, 0xE12FFF1E};   // mov r0, #0; bx lr
    // "ldr r0, =0x407; b WaitForLoaded": nothing to wait for either
    u32 wait = 0;
    for (u32 at = 0x00100000; (at = findCode((const u32[]) {0xE59F0000}, 1, at)) != 0; at += 4)
        if (*(const u32 *) (at + 8) == 0x407 && *(const u32 *) (at + 4) >> 24 == 0xEA && *(const u32 *) (at - 4) == 0xE8BD8010) { wait = at; break; }
    if (!wait) { dbg("eShopU: applet wait NOT FOUND"); return; }
    Process::Patch(wait, (void *) ok, sizeof(ok));
    bool done = Process::Patch(addr, (void *) ok, sizeof(ok));
    dbg("eShopU: applet preload at %08lX %s", (unsigned long) addr, done ? "skipped" : "FAILED");
    dlNote("applet preload skipped", (Result) done);
}

// "Analizar títulos" only offers downloads the console's activity log says were played for an hour or more.
// eShop-U has no such rule: while the eShop builds that list, the log it walks (256 entries of 24 bytes:
// title id, seconds played...) is answered with the installed programs. The server still decides which
// of them can be reviewed (the ones downloaded from this eShop).
struct PlayEntry { u64 title; u32 seconds, launches; u16 first, last; u32 pad; };
extern "C" { u32 playLog, playCaller; }
static u64 playTitles[1024];
static u32 playCount;
static PlayEntry playFake;
extern "C" PlayEntry *eshopuPlayEntry(u32 i, u32 caller)
{
    if (caller != playCaller) return *(PlayEntry **) (playLog + 16) + i;   // anyone else: the real log
    if (i == 0) {
        u32 n = 0, k = 0;
        playCount = 0;
        if (R_SUCCEEDED(amInit())) {
            if (R_SUCCEEDED(AM_GetTitleList(&n, MEDIATYPE_SD, 1024, playTitles)))
                for (u32 t = 0; t < n && k < 256; t++)
                    if ((u32) (playTitles[t] >> 32) == 0x00040000) playTitles[k++] = playTitles[t];
            u64 *more = playTitles + k;
            if (R_SUCCEEDED(AM_GetTitleList(&n, MEDIATYPE_NAND, 1024 - k, more)))
                for (u32 t = 0; t < n && k < 256; t++)
                    if ((u32) (more[t] >> 32) == 0x00048004) playTitles[k++] = more[t];
            amExit();
        }
        playCount = k;
        dbg("eShopU: %lu installed programs for the reviews", (unsigned long) k);
    }
    playFake = {i < playCount ? playTitles[i] : ~0ULL, 3600, 1, 0, 0, 0};
    return &playFake;
}
extern "C" __attribute__((naked)) void eshopuPlayHook(void)
{
    __asm__ volatile("mov r1, lr\n ldr ip, =eshopuPlayEntry\n bx ip\n .ltorg\n");
}
static void hookPlayLog(void)
{
    using namespace CTRPluginFramework;
    static const u32 hour[] = {0xE5990008, 0xE3500EE1};              // ldr r0, [r9, #8]; cmp r0, #3600
    static const u32 getter[] = {0xE59F100C, 0xE0800080, 0xE5911010, 0xE0810180, 0xE12FFF1E};
    u32 site = findCode(hour, 2);
    u32 bl = site ? *(const u32 *) (site - 0x5C) : 0;
    u32 addr = (bl >> 24) == 0xEB ? site - 0x5C + 8 + ((s32) (bl << 8) >> 6) : 0;
    if (!addr || memcmp((const void *) addr, getter, sizeof(getter)) != 0) { dbg("eShopU: play log NOT FOUND"); return; }
    playLog = *(const u32 *) (addr + 20);
    playCaller = site - 0x58;
    const u32 jump[] = {0xE51FF004, (u32) &eshopuPlayHook};
    bool ok = Process::Patch(addr, (void *) jump, sizeof(jump));
    dbg("eShopU: play log at %08lX %s", (unsigned long) addr, ok ? "patched" : "FAILED");
}

// nim:s title download. The eShop starts a download with StartDownload (0x42) and polls the
// progress (0x03) once a second; state 7 means "done", after which it checks AM for the title.
// For eShop-U's own homebrew range the plugin answers both itself (download+install of the CIA
// from the eShop-U server). Other titles go to the real nim:s untouched.
extern "C" { u32 nimProgResume, nimStartResume; }
static volatile bool dlActive;
static volatile u32 dlState, dlResult;
static volatile u64 dlDone, dlTotal;
static u64 dlTitle;
// libctru's threadCreate() copies stdin/stdout/stderr from the calling thread's C library state (TLS + 8). The
// eShop's own threads don't have one: a null pointer, which emulators read as 0 and a real console crashes on.
// Lend it the global one during the call.
static Thread pluginThreadCreate(ThreadFunc entry, void *arg, size_t stack, int prio, int core, bool detached)
{
    u32 *tls = (u32 *) getThreadLocalStorage();
    const u32 saved = tls[2];
    const bool own = tls[0] == 0x21545624 && saved;   // libctru's "!TV$"
    if (!own) tls[2] = (u32) _GLOBAL_REENT;
    Thread thread = threadCreate(entry, arg, stack, prio, core, detached);
    if (!own) tls[2] = saved;
    return thread;
}

static Thread dlThreadHandle;
static u8 dlBuf[0x8000];
static const char *eshopuNinjaHost(void);

// What each download did, step by step, for sdmc:/eshopu/download.log (written by the plugin's own thread).
static char dlLog[6144];
static volatile u32 dlLogLen;
static LightLock dlLogLock = 1;   // unlocked
static void dlNote(const char *step, Result rc)
{
    if (!options.debug) return;
    LightLock_Lock(&dlLogLock);
    u32 at = dlLogLen;
    int n = at < sizeof(dlLog) - 128 ? snprintf(dlLog + at, sizeof(dlLog) - at, "%s %08lX\n", step, (unsigned long) rc) : 0;
    if (n > 0) dlLogLen = at + n;
    LightLock_Unlock(&dlLogLock);
}
static void dlLogWrite(void)
{
    using namespace CTRPluginFramework;
    if (!dlLogLen) return;
    static char text[sizeof(dlLog)];
    LightLock_Lock(&dlLogLock);
    u32 n = dlLogLen;
    memcpy(text, dlLog, n);
    dlLogLen = 0;
    LightLock_Unlock(&dlLogLock);
    File f;
    Directory::Create("/eshopu");
    if (File::Open(f, "/eshopu/download.log", File::WRITE | File::APPEND | File::CREATE) != 0) return;
    if (f.GetSize() > 0x8000) f.Clear();
    f.Write(text, n);
    f.Flush();
    f.Close();
}

// HOME during a download: Luma swaps the plugin out of memory (Old 3DS) and freezes its threads, but the HTTP
// service could still be writing into dlBuf. Finish the current piece first, and wait until the plugin is back.
static volatile bool dlPause, dlBusy;
static volatile bool newsBusy;    // asking for the notifications
static volatile bool fundsBusy;   // changing the addresses of the "add funds" applet

static const u32 SLEEP_ASKED = 0xE5DD0004, SLEEP_NO = 0xE3A00000;   // ldrb r0, [sp, #4] (the eShop's answer); mov r0, #0
static u32 sleepAnswer;          // where that instruction is (hookSleep)
static void sleepAllow(bool yes)
{
    const u32 now = yes ? SLEEP_ASKED : SLEEP_NO;
    if (!sleepAnswer || *(const volatile u32 *) sleepAnswer == now) return;
    CTRPluginFramework::Process::Patch(sleepAnswer, (void *) &now, 4);
    svcFlushEntireDataCache();
    svcInvalidateEntireInstructionCache();
}

static void onProcessEvent(CTRPluginFramework::Process::Event event)
{
    using Event = CTRPluginFramework::Process::Event;
    if (event == Event::SWAP_ENTER) {
        dlPause = true;
        for (int i = 0; (dlBusy || fundsBusy || newsBusy) && i < 300; i++) svcSleepThread(10000000LL);   // 3 s at most
        sleepAllow(true);     // nothing downloads meanwhile
    } else if (event == Event::HOME_ENTER) {    // New 3DS: the plugin stays in memory and goes on running behind HOME
        dlPause = true;
        dlNote("home", 1);
        sleepAllow(true);
    } else if (event == Event::SWAP_EXIT || event == Event::HOME_EXIT) {
        dlPause = false;
        dlNote("home", 0);
    }
}

// The console's memory for DSi programs is small and separate from the SD card, which is what the eShop looks at:
// check it before installing, and say so, because the eShop only shows an error code.
static Result eshopuDsiRoom(u32 size)
{
    AM_TWLPartitionInfo room;
    Result rc = AM_GetTWLPartitionInfo(&room);
    dlNote("dsi memory", R_SUCCEEDED(rc) ? (Result) (u32) (room.titlesFreeSpace >> 10) : rc);
    if (R_FAILED(rc) || room.titlesFreeSpace >= (u64) size + 0x20000) return 0;   // not known: AM will tell
    CTRPluginFramework::OSD::Notify(T("eShop-U: no room for more DSi software in this 3DS.",
                                      "eShop-U: no caben mas programas de DSi en esta 3DS."));
    return MAKERESULT(RL_PERMANENT, RS_OUTOFRESOURCE, RM_APPLICATION, RD_OUT_OF_MEMORY);
}

// "Download later". Nintendo's way (NIM, in sleep mode) only takes programs from Nintendo's own servers, so the plugin
// keeps the list itself, in sdmc:/eshopu/later.txt ("title id, failed tries" per line). It downloads them when the lid
// is closed with the eShop open (the console does not sleep until they are done), and the rest the next time the eShop
// opens. File access is only for the plugin's own thread (laterTick).
#define LATER_MAX 32
#define LATER_TRIES 5
static struct Later { u64 title; u32 tries; bool tried, fresh; } later[LATER_MAX];   // fresh: added now, waits for the lid
static volatile u32 laterCount;
static volatile bool laterDirty;
static volatile bool laterRun;       // the download in progress is one of these: the eShop does not know
static volatile bool dlCancel;
static LightLock laterLock = 1;      // unlocked

static bool laterAdd(u64 title)
{
    LightLock_Lock(&laterLock);
    u32 i = 0;
    while (i < laterCount && later[i].title != title) i++;
    const bool ok = i < LATER_MAX;
    if (ok) {
        later[i] = {title, 0, false, true};
        if (i == laterCount) laterCount = i + 1;
        laterDirty = true;
    }
    LightLock_Unlock(&laterLock);
    return ok;
}

static void laterEnd(u64 title, bool done)
{
    LightLock_Lock(&laterLock);
    for (u32 i = 0; i < laterCount; i++) {
        if (later[i].title != title) continue;
        later[i].tried = true;
        if (done || ++later[i].tries >= LATER_TRIES) {
            for (u32 k = i + 1; k < laterCount; k++) later[k - 1] = later[k];
            laterCount = laterCount - 1;
        }
        laterDirty = true;
        break;
    }
    LightLock_Unlock(&laterLock);
}

// The next one, or 0. lid: closed, so also those added a moment ago.
static u64 laterNext(bool lid)
{
    u64 title = 0;
    LightLock_Lock(&laterLock);
    for (u32 i = 0; i < laterCount && !title; i++)
        if (!later[i].tried && (lid || !later[i].fresh)) title = later[i].title;
    LightLock_Unlock(&laterLock);
    return title;
}

// Downloads https://<ninja host>/eshopu/cia/<title id>.cia and installs it with AM, like FBI does.
static void noticesAsk(const char *what);
// *refused: the program arrived but AM did not take it (not a network error).
static Result eshopuInstall(const char *url, bool *refused)
{
    httpcContext ctx;
    bool ctxOpen = false;
    Handle cia = 0;
    u32 status = 0, size = 0;
    *refused = false;
    Result rc = httpcOpenContext(&ctx, HTTPC_METHOD_GET, url, 1);
    ctxOpen = R_SUCCEEDED(rc);
    dlNote("http open", rc);
    if (R_SUCCEEDED(rc)) rc = httpcSetSSLOpt(&ctx, SSLCOPT_DisableVerify);
    if (R_SUCCEEDED(rc)) rc = httpcAddRequestHeaderField(&ctx, "User-Agent", "eShop-U");
    dlNote("http options", rc);
    if (R_SUCCEEDED(rc)) { rc = httpcBeginRequest(&ctx); dlNote("http request", rc); }
    if (R_SUCCEEDED(rc)) { rc = httpcGetResponseStatusCode(&ctx, &status); dlNote("http status", R_SUCCEEDED(rc) ? (Result) status : rc); }
    if (R_SUCCEEDED(rc) && status != 200) rc = 0xD8A0A000 | (status & 0xFFF);   // shown as a download error
    if (R_SUCCEEDED(rc)) rc = httpcGetDownloadSizeState(&ctx, NULL, &size);
    if (R_SUCCEEDED(rc)) { dlTotal = size; dlNote("size", size); }
    if (R_SUCCEEDED(rc) && eshopuMedia(dlTitle) == MEDIATYPE_NAND) rc = eshopuDsiRoom(size);
    if (R_SUCCEEDED(rc)) { rc = AM_StartCiaInstall(eshopuMedia(dlTitle), &cia); dlNote("am start", rc); }
    if (R_SUCCEEDED(rc)) dlState = 4;
    while (R_SUCCEEDED(rc)) {
        if (dlCancel) { rc = MAKERESULT(RL_STATUS, RS_CANCELED, RM_APPLICATION, RD_CANCEL_REQUESTED); break; }
        u32 got = 0;
        dlBusy = true;
        if (dlPause) { dlBusy = false; svcSleepThread(20000000LL); continue; }
        Result dr = httpcDownloadData(&ctx, dlBuf, sizeof(dlBuf), &got);
        if (got) {
            u32 written = 0;
            rc = FSFILE_Write(cia, &written, dlDone, dlBuf, got, 0);
            if (R_FAILED(rc)) *refused = true;
            dlDone = dlDone + got;
        }
        dlBusy = false;
        if (R_SUCCEEDED(rc) && dr != (Result) HTTPC_RESULTCODE_DOWNLOADPENDING) { if (R_FAILED(dr)) rc = dr; break; }
    }
    dlNote("received", (Result) (u32) dlDone);
    dlNote("transfer", rc);
    if (cia) {
        if (R_SUCCEEDED(rc)) {
            dlState = 6;
            rc = AM_FinishCiaInstall(cia);
            if (R_FAILED(rc)) *refused = true;
            dlNote("am finish", rc);
        } else AM_CancelCIAInstall(cia);
    }
    if (ctxOpen) httpcCloseContext(&ctx);
    return rc;
}

static void eshopuDownloadThread(void *)
{
    char url[128];
    snprintf(url, sizeof(url), "https://%s/eshopu/cia/%016llX.cia", eshopuNinjaHost(), (unsigned long long) dlTitle);
    Result rc = httpcInit(0);
    const bool httpOpen = R_SUCCEEDED(rc);
    dlNote("http init", rc);
    bool amOpen = false, refused = false;
    if (R_SUCCEEDED(rc)) { rc = amInit(); amOpen = R_SUCCEEDED(rc); dlNote("am init", rc); }
    if (R_SUCCEEDED(rc)) rc = eshopuInstall(url, &refused);
    // AM does not write over a program with the same version ("download again", or an update whose author did not
    // change the number): the installed one goes first, as FBI and Universal-Updater do. Only after AM said no, so
    // a download that fails for another reason leaves the program as it was.
    if (R_FAILED(rc) && refused) {
        u64 title = dlTitle;
        AM_TitleInfo info;
        if (R_SUCCEEDED(AM_GetTitleInfo(eshopuMedia(title), 1, &title, &info))) {
            const Result gone = AM_DeleteTitle(eshopuMedia(title), title);
            dlNote("am delete old", gone);
            if (R_SUCCEEDED(gone)) { dlDone = 0; dlState = 3; rc = eshopuInstall(url, &refused); }
        }
    }
    if (amOpen) amExit();
    if (httpOpen) httpcExit();
    dbg("eShopU: download %s -> %08lX (%lu bytes)", url, (unsigned long) rc, (unsigned long) (u32) dlDone);
    if (!dlCancel) laterEnd(dlTitle, R_SUCCEEDED(rc));
    dlResult = R_SUCCEEDED(rc) ? 0 : rc;
    dlState = R_SUCCEEDED(rc) ? 7 : 10;
    if (R_SUCCEEDED(rc)) {
        snprintf(url, sizeof(url), "&done=%016llX", (unsigned long long) dlTitle);
        noticesAsk(url);
    }
}

static int eshopuDownload(u64 title, bool isLater);
extern "C" int eshopuNimStart(const u32 *req)
{
    if (req) { dlNote("== title", req[0]); dlNote("type", req[1]); }
    if (!req || !eshopuTitle(req[1])) return -1;   // applications and DSi programs: all of them come from eShop-U
    return eshopuDownload(((u64) req[1] << 32) | req[0], false);
}
static int eshopuDownload(u64 title, bool isLater)
{
    if (dlActive && dlState < 7) {
        // already downloading. One of the "later" ones: the eShop follows it if it is the same program; if not, it waits.
        if (isLater || !laterRun) return 0;
        if (dlTitle == title) { laterRun = false; return 0; }
        dlCancel = true;
    }
    if (dlThreadHandle) { threadJoin(dlThreadHandle, U64_MAX); threadFree(dlThreadHandle); dlThreadHandle = NULL; }
    dlCancel = false;
    laterRun = isLater;
    dlTitle = title;
    dlDone = 0; dlTotal = 0; dlResult = 0; dlState = 3;
    dlActive = true;
    dlThreadHandle = pluginThreadCreate(eshopuDownloadThread, NULL, 0x4000, 0x30, -2, false);
    dbg("eShopU: download %08lX%08lX thread %s", (unsigned long) (title >> 32), (unsigned long) title,
        dlThreadHandle ? "ok" : "FAILED");
    if (!dlThreadHandle) { dlState = 10; dlResult = 0xC8A0C3F0; dlNote("no thread", dlResult); }
    return 0;
}
extern "C" int eshopuNimProgress(u32 *out)
{
    if (!dlActive || laterRun) return -1;
    u64 done = dlDone, total = dlTotal ? dlTotal : 1;
    out[0] = dlState;
    out[1] = dlResult;
    out[2] = (u32) done; out[3] = (u32) (done >> 32);
    out[4] = (u32) total; out[5] = (u32) (total >> 32);
    return 0;
}
extern "C" __attribute__((naked)) void eshopuNimProgressHook(void)
{
    __asm__ volatile(
        "push {r0-r3, ip, lr}\n bl eshopuNimProgress\n cmp r0, #0\n"
        "addeq sp, sp, #4\n popeq {r1-r3, ip, pc}\n"
        "pop {r0-r3, ip, lr}\n push {r4-r6, lr}\n"
        "ldr ip, =nimProgResume\n ldr ip, [ip]\n bx ip\n .ltorg\n");
}
// nim:s RegisterTask (0x55, header 0x00550246: title config, name, maker). "Download now" registers the task and,
// only if that works, calls StartDownload. On a real console NIM can't register it (E0A0D0A9: no Nintendo servers),
// and there is no need: the plugin does the download. "Download later" only registers: it goes to the plugin's own list.
extern "C" u32 eshopuNimRegister(const u32 *config)
{
    const u32 caller = (u32) __builtin_return_address(0);
    // After the call "download now" does: tst r0, #0x80000000; str r0, [sp, #20]
    const bool now = config && eshopuTitle(config[1]) && *(const u32 *) (caller + 4) == 0xE58D0014;
    dlNote(now ? "register" : "register (later)", (Result) (config ? config[0] : 0));
    if (now) return 0;
    if (!config || !eshopuTitle(config[1]) || !laterAdd(((u64) config[1] << 32) | config[0])) return 0xE0A0D0A9;
    CTRPluginFramework::OSD::Notify(T("Close the lid with the eShop open to download it,", "Cierra la tapa con la eShop abierta para descargarlo,"));
    CTRPluginFramework::OSD::Notify(T("or it will download the next time you open the eShop.", "o se descargara la proxima vez que abras la eShop."));
    return 0;
}

// nim:s 0x58 (header 0x00580082: 128 KB work buffer, flag) and nim:s 0x14 (header 0x00140000, no parameters),
// once each after the session opens: NIM synchronizes
// the console with Nintendo's purchase servers (ECS). Those don't know this store, and on a real console the
// call fails and the eShop stops with 005-4069. The eShop only reads the result: answer "done" without
// contacting anybody (emulators do the same).
static void skipNimSync(void)
{
    static const u32 wrapper[] = {
        0xE92D4010,  // push {r4, lr}
        0xEE1D4F70,  // mrc  p15, 0, r4, c13, c0, 3
        0xE59F3034,  // ldr  r3, =0x00580082
    };
    const u32 ok[] = {0xE3A00000, 0xE12FFF1E};   // mov r0, #0; bx lr
    // 0x14 has its header in an instruction, and other services have a command 0x14 with the same code: tell
    // them apart by the address of the nim:s handle, taken from the wrapper of 0x58 (+0x48).
    u32 nimHandle = 0;
    for (u32 addr = findCode(wrapper, 3); addr && !nimHandle; addr = findCode(wrapper, 3, addr + 4))
        if (*(const u32 *) (addr + 0x44) == 0x00580082) nimHandle = *(const u32 *) (addr + 0x48);
    patchWrapper("nim:s 0x58", wrapper, 3, 0x44, 0x00580082, ok, 2);
    static const u32 wrapper14[] = {
        0xE92D4010,  // push {r4, lr}
        0xEE1D4F70,  // mrc  p15, 0, r4, c13, c0, 3
        0xE3A00705,  // mov  r0, #0x00140000
    };
    if (nimHandle) patchWrapper("nim:s 0x14", wrapper14, 3, 0x2C, nimHandle, ok, 2);
    // DownloadTickets (0x2D, header 0x002D0042: ticket ids), after a "purchase" and before the download: Nintendo's
    // servers have no ticket for this store's programs, and don't need one: each CIA brings its own. Again only the
    // result is used. Nothing of Nintendo's can be installed this way: every download comes from the eShop-U server.
    static const u32 wrapper2D[] = {
        0xE92D4010,  // push {r4, lr}
        0xEE1D4F70,  // mrc  p15, 0, r4, c13, c0, 3
        0xE59F2034,  // ldr  r2, =0x002D0042
    };
    patchWrapper("nim:s 0x2D", wrapper2D, 3, 0x44, 0x002D0042, ok, 2);
    static const u32 wrapper55[] = {
        0xE92D41FF,  // push {r0-r8, lr}
        0xEE1D4F70,  // mrc  p15, 0, r4, c13, c0, 3
        0xE59F3068,  // ldr  r3, =0x00550246
    };
    const u32 reg[] = {0xE51FF004, (u32) &eshopuNimRegister};
    patchWrapper("nim:s 0x55", wrapper55, 3, 0x78, 0x00550246, reg, 2);
}

extern "C" __attribute__((naked)) void eshopuNimStartHook(void)
{
    __asm__ volatile(
        "push {r0-r3, ip, lr}\n bl eshopuNimStart\n cmp r0, #0\n"
        "addeq sp, sp, #4\n popeq {r1-r3, ip, pc}\n"
        "pop {r0-r3, ip, lr}\n push {r0, r1, r4-r6, lr}\n mrc p15, 0, r4, c13, c0, 3\n"
        "ldr ip, =nimStartResume\n ldr ip, [ip]\n bx ip\n .ltorg\n");
}
// APT:U ReplySleepQuery (header 0x003E0080: app id, answer): the lid was closed and the eShop says if the console may
// sleep. Not while there is something to download: "later" ones, or one in progress. laterTick lets it sleep afterwards.
// The system also asks while an applet opens, when Luma3DS has already taken the plugin out of memory: a jump to the
// plugin there stops the console. So one instruction of the eShop's own function changes, and nothing jumps here.
static void hookSleep(void)
{
    static const u32 wrapper[] = {
        0xE92D4013,  // push {r0, r1, r4, lr}
        0xEE1D4F70,  // mrc  p15, 0, r4, c13, c0, 3
        0xE59F102C,  // ldr  r1, =0x003E0080
    };
    for (u32 a = findCode(wrapper, 3); a && !sleepAnswer; a = findCode(wrapper, 3, a + 4))
        if (*(const u32 *) (a + 0x3C) == 0x003E0080 && *(const u32 *) (a + 0x14) == SLEEP_ASKED) sleepAnswer = a + 0x14;
    dbg("eShopU: apt sleep at %08lX", (unsigned long) sleepAnswer);
}

// From the plugin's own thread, 60 times a second.
static void laterTick(void)
{
    using namespace CTRPluginFramework;
    static const char path[] = "/eshopu/later.txt";
    static bool loaded, dark, wasClosed, awake;
    static u32 frame;
    static u64 start;
    if (!loaded) {
        loaded = true;
        start = osGetTime();
        static char text[LATER_MAX * 24 + 1];
        File f;
        if (File::Open(f, path, File::READ) == 0) {
            const u32 n = f.GetSize() < sizeof(text) - 1 ? f.GetSize() : sizeof(text) - 1;
            if (f.Read(text, n) == 0) {
                text[n] = 0;
                LightLock_Lock(&laterLock);
                for (char *p = text; laterCount < LATER_MAX; ) {
                    char *e;
                    const u64 title = strtoull(p, &e, 16);
                    if (e == p) break;
                    const u32 tries = strtoul(e, &e, 10);
                    if (eshopuTitle((u32) (title >> 32))) {
                        later[laterCount] = {title, tries, false, false};
                        laterCount = laterCount + 1;
                    }
                    p = e;
                }
                LightLock_Unlock(&laterLock);
            }
            f.Close();
        }
    }
    if (dlPause) return;                 // the HOME Menu is open: use no system services meanwhile
    sleepAllow(!((dlActive && dlState < 7) || laterNext(true)));
    if (++frame % 15) return;
    if (laterDirty) {
        laterDirty = false;
        char text[LATER_MAX * 24];
        u32 n = 0;
        LightLock_Lock(&laterLock);
        for (u32 i = 0; i < laterCount; i++)
            n += snprintf(text + n, sizeof(text) - n, "%016llX %lu\n", (unsigned long long) later[i].title, (unsigned long) later[i].tries);
        LightLock_Unlock(&laterLock);
        Directory::Create("/eshopu");
        File f;
        if (File::Open(f, path, File::WRITE | File::CREATE) == 0) {
            f.Clear();
            if (n) f.Write(text, n);
            f.Flush();
            f.Close();
        }
    }
    u8 open = 1;
    if (R_SUCCEEDED(ptmuInit())) {       // never kept open, like gsp::Lcd below: the system's programs use it too
        if (R_FAILED(PTMU_GetShellState(&open))) open = 1;
        ptmuExit();
    }
    const bool closed = !open, working = dlActive && dlState < 7;
    if (closed && !wasClosed) {          // another try for the ones that failed
        dlNote(working || laterNext(true) ? "lid closed: awake" : "lid closed", 0);
        LightLock_Lock(&laterLock);
        for (u32 i = 0; i < laterCount; i++) later[i].tried = false;
        LightLock_Unlock(&laterLock);
    }
    wasClosed = closed;
    const u64 next = !working && (closed || osGetTime() - start > 20000) ? laterNext(closed) : 0;
    if (next) {
        dlNote("== later", (Result) (u32) next);
        if (!closed) OSD::Notify(T("eShop-U: downloading what you left for later.", "eShop-U: descargando lo que dejaste para despues."));
        eshopuDownload(next, true);
    }
    if (closed && (working || next)) awake = true;
    if (!closed) awake = false;
    // The backlight service is open only while the screens are off: the HOME Menu uses it too.
    if (closed && !dark && (working || next) && R_SUCCEEDED(gspLcdInit())) {
        dark = R_SUCCEEDED(GSPLCD_PowerOffAllBacklights());
        if (!dark) gspLcdExit();
    }
    if (dark && !closed) { GSPLCD_PowerOnAllBacklights(); gspLcdExit(); dark = false; }
    if (closed && !working && !next && awake) {   // all done with the lid still closed: sleep now
        awake = false;
        Handle apt;
        Result rc = srvGetServiceHandle(&apt, "APT:U");
        if (R_SUCCEEDED(rc)) {
            u32 *c = getThreadCommandBuffer();
            // AppletUtility 4, "sleep if the lid is closed" (libctru's APT_SleepIfShellClosed)
            u8 in = 0, out = 0;
            c[0] = 0x004B00C2;
            c[1] = 4;
            c[2] = c[3] = 1;
            c[4] = 0x4402;      // 1 byte, static buffer 1
            c[5] = (u32) &in;
            u32 *reply = getThreadStaticBuffers();
            const u32 old[] = {reply[0], reply[1]};
            reply[0] = 0x4002;  // 1 byte, static buffer 0
            reply[1] = (u32) &out;
            rc = svcSendSyncRequest(apt);
            if (R_SUCCEEDED(rc)) rc = (Result) c[1];
            reply[0] = old[0];
            reply[1] = old[1];
            svcCloseHandle(apt);
        }
        dlNote("sleep now", rc);
    }
}

static void hookNimDownload(void)
{
    using namespace CTRPluginFramework;
    static const u32 prog[] = {0xE1A00000, 0xE92D4070, 0xE1A05000, 0xEE1D4F70, 0xE3A00803};
    static const u32 start[] = {0xE92D4073, 0xEE1D4F70, 0xE59F1044, 0xE5A41080, 0xE890100E};
    u32 a = findCode(prog, 5), b = findCode(start, 5);
    if (a) {
        nimProgResume = a + 8;
        const u32 j[] = {0xE51FF004, (u32) &eshopuNimProgressHook};
        Process::Patch(a, (void *) j, sizeof(j));
    }
    if (b && *(const u32 *) (b + 0x54) == 0x00420240) {
        nimStartResume = b + 8;
        const u32 j[] = {0xE51FF004, (u32) &eshopuNimStartHook};
        Process::Patch(b, (void *) j, sizeof(j));
    } else b = 0;
    dbg("eShopU: nim progress %08lX start %08lX", (unsigned long) a, (unsigned long) b);
}

static void hookAccount(void)
{
    static const u32 getInfo[] = {0xE92D401F, 0xEE1D4F70, 0xE59F0038, 0xE5A40080, 0xE5DD0000};
    u32 addr = findCode(getInfo, 5);
    while (addr && *(const u32 *) (addr + 0x48) != 0x000600C2) addr = findCode(getInfo, 5, addr + 4);
    if (!addr) { dbg("eShopU: act GetAccountInfo NOT FOUND"); return; }
    actHandle = *(Handle **) (addr + 0x4C);
    const u32 jump[] = {0xE51FF004, (u32) &eshopuGetAccountInfo};
    patchWrapper("act GetAccountInfo", getInfo, 5, 0x48, 0x000600C2, jump, 2);
}

#ifdef ESHOPU_KEYLOG
// Dev: log the JSON keys the eShop looks up and doesn't find (to learn a response's format).
// Hooks the two "get member by name" helpers of this eShop build (addresses for v8.17 USA).
extern "C" { u32 keyResumeA = 0x002557A0, keyResumeB = 0x002688E0; }
extern "C" void eshopuLogMissing(const char *key, u32 caller)
{
    if (!((u32) key >= 0x00100000 && (u32) key < 0x10000000)) return;
    // Return addresses into the eShop's text found on the stack: a rough backtrace.
    u32 bt[6] = {0}; u32 n = 0; u32 probe = 0;
    const u32 *sp = &probe;
    for (u32 i = 0; i < 160 && n < 6; i++) {
        u32 v = sp[i];
        if (v >= 0x00100000 && v < 0x003C0000 && (v & 3) == 0) bt[n++] = v;
    }
    dbg("eShopU:missing key '%.40s' from %08lX bt %08lX %08lX %08lX %08lX %08lX %08lX", key, caller,
        bt[0], bt[1], bt[2], bt[3], bt[4], bt[5]);
}
// Dev: the emulator keeps its log in memory until it exits; also append to sdmc:/eshopu_keys.txt.
static void eshopuKeyFile(const char *key, u32 caller, int found)
{
    if (!((u32) key >= 0x00100000 && (u32) key < 0x10000000)) return;
    char line[96];
    int n = snprintf(line, sizeof(line), "%s %.70s %08lX\n", found == 2 ? "path" : found ? "key" : "MISSING", key, (unsigned long) caller);
    CTRPluginFramework::File f;
    if (CTRPluginFramework::File::Open(f, "/eshopu_keys.txt",
            CTRPluginFramework::File::WRITE | CTRPluginFramework::File::APPEND | CTRPluginFramework::File::CREATE) == 0) {
        f.Write(line, n);
        f.Flush();
        f.Close();
    }
}
// Dev: also log keys that were found, once per (key, caller), to learn what a parser reads.
extern "C" void eshopuLogKey(const char *key, u32 caller, u32 result)
{
    if (!result) { eshopuLogMissing(key, caller); eshopuKeyFile(key, caller, 0); return; }
    static u32 seen[512]; static u32 nseen;
    if (!((u32) key >= 0x00100000 && (u32) key < 0x10000000)) return;
    u32 h = (u32) key * 31 + caller;
    for (u32 i = 0; i < nseen; i++) if (seen[i] == h) return;
    if (nseen < 512) seen[nseen++] = h;
    dbg("eShopU:key '%.40s' from %08lX", key, caller);
    eshopuKeyFile(key, caller, 1);
}
extern "C" __attribute__((naked)) void eshopuTrampA(void)
{
    __asm__ volatile("push {r4, r5, r6, lr}\n mov r4, r0\n ldr ip, =keyResumeA\n ldr ip, [ip]\n bx ip\n .ltorg\n");
}
extern "C" __attribute__((naked)) void eshopuTrampB(void)
{
    __asm__ volatile("mov r3, r1\n push {r4, lr}\n ldr ip, =keyResumeB\n ldr ip, [ip]\n bx ip\n .ltorg\n");
}
extern "C" __attribute__((naked)) void eshopuHookA(void)   // (node, key) -> child or 0
{
    __asm__ volatile(
        "push {r1, lr}\n bl eshopuTrampA\n pop {r1, lr}\n"
        "push {r0, lr}\n mov r2, r0\n mov r0, r1\n mov r1, lr\n bl eshopuLogKey\n pop {r0, lr}\n bx lr\n");
}
extern "C" __attribute__((naked)) void eshopuHookB(void)   // (out, node, key) -> found
{
    __asm__ volatile(
        "push {r2, lr}\n bl eshopuTrampB\n pop {r2, lr}\n"
        "push {r0, lr}\n mov r1, lr\n mov r3, r0\n mov r0, r2\n mov r2, r3\n bl eshopuLogKey\n pop {r0, lr}\n bx lr\n");
}
extern "C" { u32 pathResume = 0x00236624; }
extern "C" void eshopuLogMissingPath(u32 count, const u32 *path, u32 caller)
{
    if (count == 0 || count > 4 || (u32) path < 0x00100000 || (u32) path >= 0x10000000) return;
    char buf[160]; buf[0] = 0; u32 n = 0;
    for (u32 i = 0; i < count && n < sizeof(buf) - 44; i++) {
        const char *k = (const char *) path[i];
        if ((u32) k < 0x00100000 || (u32) k >= 0x10000000) k = "?";
        n += snprintf(buf + n, sizeof(buf) - n, "%s%.40s", i ? "." : "", k);
    }
    dbg("eShopU:missing path '%s' from %08lX", buf, caller);
}
extern "C" void eshopuLogPath(u32 count, const u32 *path, u32 caller, u32 result)
{
    if (!result) { eshopuLogMissingPath(count, path, caller); }
    if (count == 0 || count > 4 || (u32) path < 0x00100000 || (u32) path >= 0x10000000) return;
    char buf[120]; buf[0] = 0; u32 n = 0;
    for (u32 i = 0; i < count && n < sizeof(buf) - 44; i++) {
        const char *k = (const char *) path[i];
        if ((u32) k < 0x00100000 || (u32) k >= 0x10000000) k = "?";
        n += snprintf(buf + n, sizeof(buf) - n, "%s%.40s", i ? "." : "", k);
    }
    static u32 seen[256]; static u32 nseen;
    u32 h = caller; for (u32 i = 0; buf[i]; i++) h = h * 33 + (u8) buf[i];
    for (u32 i = 0; i < nseen; i++) if (seen[i] == h) return;
    if (nseen < 256) seen[nseen++] = h;
    eshopuKeyFile(buf, caller, result ? 2 : 0);
}
extern "C" __attribute__((naked)) void eshopuTrampP(void)
{
    __asm__ volatile("push {r4, r5, r6, r7, r8, lr}\n sub sp, sp, #16\n ldr ip, =pathResume\n ldr ip, [ip]\n bx ip\n .ltorg\n");
}
extern "C" __attribute__((naked)) void eshopuHookP(void)   // (out, root, count, path) -> found
{
    __asm__ volatile(
        "push {r2, r3, r4, lr}\n bl eshopuTrampP\n pop {r2, r3, r4, lr}\n"
        "push {r0, r1, r2, lr}\n mov r12, r0\n mov r0, r2\n mov r1, r3\n mov r2, lr\n mov r3, r12\n bl eshopuLogPath\n pop {r0, r1, r2, lr}\n bx lr\n");
}
// Dev: the root lookups of lists ("search_categories.search_category_group", ...) go through another
// path helper, (root, count, path) -> node, at 0x2559CC. Log those paths too.
extern "C" { u32 pathResumeQ = 0x002559D4; }
extern "C" __attribute__((naked)) void eshopuTrampQ(void)
{
    __asm__ volatile("push {r4, r5, r6, r7, r8, lr}\n mov r4, r0\n ldr ip, =pathResumeQ\n ldr ip, [ip]\n bx ip\n .ltorg\n");
}
extern "C" __attribute__((naked)) void eshopuHookQ(void)   // (root, count, path) -> node or 0
{
    __asm__ volatile(
        "push {r1, r2, r4, lr}\n bl eshopuTrampQ\n pop {r1, r2, r4, lr}\n"
        "push {r0, lr}\n mov r3, r0\n mov r0, r1\n mov r1, r2\n mov r2, lr\n bl eshopuLogPath\n pop {r0, lr}\n bx lr\n");
}
static void hookKeyLog(void)
{
    using namespace CTRPluginFramework;
    if (*(const u32 *) 0x00255798 != 0xE92D4070 || *(const u32 *) 0x002688D8 != 0xE1A03001) {
        dbg("eShopU: keylog: unexpected code, skipped");
        return;
    }
    const u32 ja[] = {0xE51FF004, (u32) &eshopuHookA};
    const u32 jb[] = {0xE51FF004, (u32) &eshopuHookB};
    Process::Patch(0x00255798, (void *) ja, sizeof(ja));
    Process::Patch(0x002688D8, (void *) jb, sizeof(jb));
    if (*(const u32 *) 0x0023661C == 0xE92D41F0 && *(const u32 *) 0x00236620 == 0xE24DD010) {
        const u32 jp[] = {0xE51FF004, (u32) &eshopuHookP};
        Process::Patch(0x0023661C, (void *) jp, sizeof(jp));
    }
    if (*(const u32 *) 0x002559CC == 0xE92D41F0 && *(const u32 *) 0x002559D0 == 0xE1A04000) {
        const u32 jq[] = {0xE51FF004, (u32) &eshopuHookQ};
        Process::Patch(0x002559CC, (void *) jq, sizeof(jq));
    }
    dbg("eShopU: keylog on");
}
#endif

#ifdef ESHOPU_DIAG
// Dev, for real consoles: every service call of the eShop (header, results), once per call site and result,
// appended to sdmc:/eshopu/diag.txt. Only headers and result codes: no buffers, no account data.
extern "C" { u32 diagStub; }
struct DiagEntry { u32 site, handle, header, ipc, result, seq; };
static DiagEntry diagTable[1024], *diagOrder[1024];
static volatile u32 diagCount;
static struct { u32 handle; char name[9]; } diagNames[48];
static volatile u32 diagNameCount;
static LightLock diagLock = 1;   // unlocked

extern "C" Result eshopuDiagCall(Handle h, u32 site)
{
    u32 *cmd = getThreadCommandBuffer();
    u32 header = cmd[0], n0 = cmd[1], n1 = cmd[2];
    Result ipc = svcSendSyncRequest(h);
    u32 result = R_SUCCEEDED(ipc) ? cmd[1] : 0, got = cmd[3];
    LightLock_Lock(&diagLock);
    if (header == 0x00050100 && R_SUCCEEDED(ipc) && R_SUCCEEDED(result) && diagNameCount < 48) {   // srv:GetServiceHandle
        auto &e = diagNames[diagNameCount];
        e.handle = got; memcpy(e.name, &n0, 4); memcpy(e.name + 4, &n1, 4); e.name[8] = 0;
        diagNameCount = diagNameCount + 1;
    }
    u32 i = (site * 2654435761u ^ result * 40503u ^ (u32) ipc) >> 22;
    for (u32 k = 0; k < 1024; k++, i = (i + 1) & 1023) {
        DiagEntry &e = diagTable[i];
        if (!e.site) {
            if (diagCount >= 900) break;
            e = {site, h, header, (u32) ipc, result, diagCount};
            diagOrder[diagCount] = &e;
            diagCount = diagCount + 1;
            break;
        }
        if (e.site == site && e.result == result && e.ipc == (u32) ipc) break;
    }
    LightLock_Unlock(&diagLock);
    return ipc;
}
extern "C" __attribute__((naked)) void eshopuDiagHook(void)   // in place of "svc 0x32": r0 = handle
{
    __asm__ volatile("push {r1-r3, ip, lr}\n sub sp, sp, #4\n mov r1, lr\n bl eshopuDiagCall\n add sp, sp, #4\n pop {r1-r3, ip, pc}\n");
}
static void hookDiag(void)
{
    using namespace CTRPluginFramework;
    // A far jump in the unused rest of the wrapper that skipSysupdateCheck() replaced, in BL reach.
    static const u32 dead[] = {0xE3A01000, 0xE5C01000, 0xE3A00000, 0xE12FFF1E};
    u32 cave = findCode(dead, 4);
    if (!cave) return;
    cave += 40;   // after acceptCertificates()'s code
    const u32 stub[] = {0xE51FF004, (u32) &eshopuDiagHook};
    Process::Patch(cave, (void *) stub, sizeof(stub));
    int n = 0, skipped = 0;
    static const u32 svc[] = {0xEF000032};
    for (u32 at = findCode(svc, 1); at; at = findCode(svc, 1, at + 4)) {
        // Never the APT calls (HOME, applets): Luma swaps the plugin out of memory while one is waiting.
        // The same goes for calls that can wait long (HTTP): NIM and AM only (v8.17 USA).
        if (!((at >= 0x001E9400 && at < 0x001EA000) || (at >= 0x001E2F00 && at < 0x001E3500) || (at >= 0x0022B000 && at < 0x0022C000)))
            continue;
        bool saved = false;   // the BL overwrites lr: only inside functions that pushed it
        for (u32 b = at - 4; b > at - 0x200 && b >= 0x00100000; b -= 4) {
            u32 w = *(const u32 *) b;
            if ((w & 0xFFFF4000) == 0xE92D4000) { saved = true; break; }
            if (w == 0xE12FFF1E || (w & 0xFFFF8000) == 0xE8BD8000) break;
        }
        if (!saved) { skipped++; continue; }
        const u32 bl = 0xEB000000 | (((cave - at - 8) >> 2) & 0xFFFFFF);
        if (Process::Patch(at, (void *) &bl, 4)) n++;
    }
    dbg("eShopU: diag on %d service calls (%d skipped)", n, skipped);
}
static void diagWrite(void)   // from the plugin's own thread
{
    using namespace CTRPluginFramework;
    static u32 done; static u64 last;
    if (done == diagCount || osGetTime() - last < 500) return;
    last = osGetTime();
    File f;
    if (!done) { Directory::Create("/eshopu"); File::Remove("/eshopu/diag.txt"); }
    if (File::Open(f, "/eshopu/diag.txt", File::WRITE | File::APPEND | File::CREATE) != 0) return;
    for (u32 end = diagCount; done < end; done++) {
        DiagEntry &e = *diagOrder[done];
        const char *name = "?";
        for (u32 i = 0; i < diagNameCount; i++) if (diagNames[i].handle == e.handle) name = diagNames[i].name;
        char line[112];
        int n = snprintf(line, sizeof(line), "%03lu %-8s %08lX ipc=%08lX res=%08lX at %08lX%s\n", (unsigned long) e.seq, name,
                         (unsigned long) e.header, (unsigned long) e.ipc, (unsigned long) e.result, (unsigned long) e.site,
                         ((s32) e.result < 0 || (s32) e.ipc < 0) ? "  <-- error" : "");
        f.Write(line, n);
    }
    f.Flush();
    f.Close();
}
#endif

// Where the eShop's requests go (ninja, samurai, ccif, and the eShop-U account link): the server chosen
// in the eShop-U Config app (sdmc:/3ds/eshopu/config.ini), read once when the eShop starts. Without that
// file, or if it is not valid, the global server: ESHOPU_NINJA_HOST & co. in eshopu_config.h (dev
// builds: the PC's dev server, tools/dev_server.py; override them with -D).
static EshopuServer eshopuServer;
static int eshopuServerErr = -1;   // -1: not read yet; else ESHOPU_CFG_*

static void loadServer(void)
{
    using namespace CTRPluginFramework;
    char text[ESHOPU_MOVED_MAX] = {0};
    File f;
    if (File::Open(f, ESHOPU_MOVED_FILE, File::READ) == 0) {
        f.Read(text, sizeof(text) - 1);
        f.Close();
        eshopuMovedTake(text);
        memset(text, 0, sizeof(text));
    }
    if (File::Open(f, ESHOPU_CONFIG_FILE, File::READ) == 0) {
        f.Read(text, sizeof(text) - 1);
        f.Close();
    }
    eshopuServerErr = eshopuConfigParse(text, &eshopuServer);
    eshopuOptionsParse(text, &options);
    dbg("eShopU: server %s %s (%s) samurai %s ccif %s", eshopuServer.custom ? "custom" : "global", eshopuServer.host,
        eshopuCfgError(eshopuServerErr), eshopuServer.samurai, eshopuServer.ccif);
}

static const char *eshopuNinjaHost(void)
{
    if (eshopuServerErr < 0) loadServer();
    return eshopuServer.host;
}

static const char *eshopuLinkUrl(void)   // eShop-U account server (codes from the Wii U shop)
{
    static char url[48];
    snprintf(url, sizeof(url), "https://%s", eshopuNinjaHost());
    return url;
}

// GET a small text answer from the eShop-U server. Returns the HTTP status, or 0 on a network error.
static u32 httpGetText(const char *url, char *out, u32 size, u32 *length = nullptr)
{
    httpcContext ctx;
    u32 status = 0, got = 0;
    out[0] = 0;
    if (R_FAILED(httpcInit(0))) return 0;
    if (R_SUCCEEDED(httpcOpenContext(&ctx, HTTPC_METHOD_GET, url, 1))) {
        if (R_SUCCEEDED(httpcSetSSLOpt(&ctx, SSLCOPT_DisableVerify)) &&
            R_SUCCEEDED(httpcAddRequestHeaderField(&ctx, "User-Agent", "eShop-U")) &&
            R_SUCCEEDED(httpcBeginRequest(&ctx)) && R_SUCCEEDED(httpcGetResponseStatusCode(&ctx, &status))) {
            httpcDownloadData(&ctx, (u8 *) out, size - 1, &got);
            out[got] = 0;
        }
        httpcCloseContext(&ctx);
    }
    httpcExit();
    if (length) *length = got;
    return status;
}

// Did the global server move? (eshopu_moved.h) The new address is used the next time the eShop opens. When this server
// does not answer, the published website is asked.
static void movedAsk(void)
{
    using namespace CTRPluginFramework;
    static char url[64], answer[ESHOPU_MOVED_MAX];
    if (eshopuServer.custom) return;
    snprintf(url, sizeof(url), "https://%s/eshopu/server", eshopuNinjaHost());
    while (dlPause) svcSleepThread(20000000LL);
    newsBusy = true;
    u32 status = httpGetText(url, answer, sizeof(answer));
    const bool lost = status != 200;
    if (lost) status = httpGetText(ESHOPU_MOVED_URL, answer, sizeof(answer));
    newsBusy = false;
    if (status != 200 || !eshopuMovedTake(answer)) return;
    Directory::Create("/3ds");
    Directory::Create("/3ds/eshopu");
    File::Remove(ESHOPU_MOVED_FILE);
    File f;
    if (File::Open(f, ESHOPU_MOVED_FILE, File::WRITE | File::CREATE) != 0) return;
    f.Write(answer, strlen(answer));
    f.Flush();
    f.Close();
    if (lost) OSD::Notify(T("eShop-U has a new address: open the eShop again.", "eShop-U tiene una nueva direccion: abre otra vez la eShop."));
}

// Notifications in the HOME menu's list (eshopu_notices.h): what is new, once each time the eShop opens, and each
// finished download. Without a server there are none.
static LightLock noticesLock = 1;   // unlocked
static void noticesAsk(const char *what)
{
    using namespace CTRPluginFramework;
    static char url[192], answer[2048], seen[ESHOPU_NOTICES_SEEN];
    if (!options.notices) return;
    LightLock_Lock(&noticesLock);
    snprintf(url, sizeof(url), "https://%s/eshopu/notices?lang=%s&plugin=" PLUGIN_VERSION "&series=1%s", eshopuNinjaHost(), noticeLanguage(), what);
    while (dlPause) svcSleepThread(20000000LL);
    newsBusy = true;
    const u32 status = httpGetText(url, answer, sizeof(answer));
    newsBusy = false;
    memset(seen, 0, sizeof(seen));
    File f;
    if (File::Open(f, ESHOPU_NOTICES_FILE, File::READ) == 0) { f.Read(seen, std::min<u32>(f.GetSize(), sizeof(seen) - 1)); f.Close(); }
    const int shown = status == 200 ? noticesShow(answer, seen) : 0;
    if (shown) {
        Directory::Create("/eshopu");
        File::Remove(ESHOPU_NOTICES_FILE);
        if (File::Open(f, ESHOPU_NOTICES_FILE, File::WRITE | File::CREATE) == 0) { f.Write(seen, strlen(seen)); f.Flush(); f.Close(); }
    }
    dlNote("notices shown", status == 200 ? shown : (Result) status);
    LightLock_Unlock(&noticesLock);
}

// The server's special Miis (admin panel, "3DS Miis") go to StreetPass Mii Plaza's mailbox: each one once, and again when
// the owner changes it. Those that cannot be delivered now (no Plaza, a full mailbox) are tried the next time.
static void miisAsk(void)
{
    using namespace CTRPluginFramework;
    static SpecialMii list[MIIS_MOST];
    static char answer[MIIS_BYTES + 1], had[MIIS_HAD];
    char text[64], key[17];
    if (!options.miis) return;
    u32 length = 0;
    snprintf(text, sizeof(text), "https://%s/eshopu/miis", eshopuNinjaHost());
    while (dlPause) svcSleepThread(20000000LL);
    newsBusy = true;
    const u32 status = httpGetText(text, answer, sizeof(answer), &length);
    newsBusy = false;
    const int n = status == 200 ? miisRead((const u8 *) answer, length, list) : 0;
    File f;
    memset(had, 0, sizeof(had));
    if (File::Open(f, MIIS_FILE, File::READ) == 0) { f.Read(had, std::min<u32>(f.GetSize(), sizeof(had) - 1)); f.Close(); }
    int sent = 0, r = 0, learnt = 0;
    Result why = 0;
    for (int i = 0; i < n && r >= 0; i++) {
        miiKey(&list[i], key);
        if (noticeSeen(had, key) || (r = miiDeliver(&list[i], &why)) < 0) continue;
        sent += r;
        learnt++;
        noticeAdd(had, sizeof(had), key);
    }
    if (learnt) {
        Directory::Create("/eshopu");
        File::Remove(MIIS_FILE);
        if (File::Open(f, MIIS_FILE, File::WRITE | File::CREATE) == 0) { f.Write(had, strlen(had)); f.Flush(); f.Close(); }
    }
    dlNote("special Miis", status != 200 ? (Result) status : r < 0 ? why ? why : r : sent);
    if (sent) {
        snprintf(text, sizeof(text), "&miis=%d", sent);
        noticesAsk(text);
    }
}

// This console's name (System Settings) for the admin panel of the server it uses. The server keeps it with a hash.
static void helloSay(void)
{
    static char url[256], answer[32];
    u8 block[0x1C] = {0}, name[40] = {0};
    if (R_FAILED(cfguInit())) return;
    const Result rc = CFGU_GetConfigInfoBlk2(sizeof(block), 0x000A0000, block);     // 10 letters, UTF-16
    cfguExit();
    if (R_SUCCEEDED(rc)) utf16_to_utf8(name, (const u16 *) block, sizeof(name) - 1);
    char me[48];
    if (tokenText[0]) strcpy(me, tokenText);
    else snprintf(me, sizeof(me), "eshopu0:%s", deviceId());      // no network account: the eShop did not ask for a token
    int n = snprintf(url, sizeof(url), "https://%s/eshopu/hello?v=" PLUGIN_VERSION "&u=%.7s%%3A%s&name=", eshopuNinjaHost(), me, me + 8);
    for (const u8 *p = name; *p && n + 4 < (int) sizeof(url); p++) n += snprintf(url + n, sizeof(url) - n, "%%%02X", *p);
    while (dlPause) svcSleepThread(20000000LL);
    newsBusy = true;
    httpGetText(url, answer, sizeof(answer));
    newsBusy = false;
}

static void eshopuNoticesThread(void *)
{
    svcSleepThread(15000000000LL);   // the eShop is loading: its own requests go first
    movedAsk();
    helloSay();
    noticesAsk("");
    miisAsk();
}

// The string value of "key" in a flat JSON object (no escapes needed for our answers).
static bool jsonString(const char *json, const char *key, char *out, u32 size)
{
    char pat[40];
    snprintf(pat, sizeof(pat), "\"%s\"", key);
    const char *p = strstr(json, pat);
    if (!p) return false;
    p += strlen(pat);
    while (*p == ' ') p++;
    if (*p++ != ':') return false;
    while (*p == ' ') p++;
    if (*p++ != '"') return false;
    u32 n = 0;
    while (*p && *p != '"' && n + 1 < size) out[n++] = *p++;
    out[n] = 0;
    return true;
}

// Linking runs without opening the plugin menu (the menu pauses the eShop and its music): L+R+X
// asks the server for a code, shown in a notification; the user types it in the Wii U shop, and this
// thread asks the server every few seconds until the Wii U confirms it.
static volatile bool linkBusy;
static Thread linkThreadHandle;

static void linkNotify(const char *msg) { CTRPluginFramework::OSD::Notify(msg); }   // asked for with L+R+X: always shown
static const char *noServer(void) { return T("eShop-U: could not reach the server.", "eShop-U: no se pudo conectar con el servidor."); }

static void eshopuLinkThread(void *)
{
    char url[192], answer[256], code[16], req[40], secret[40], name[40];
    if (linkSecret[0]) {   // linked: still valid on the server? (it may have been unlinked from the Wii U)
        snprintf(url, sizeof(url), "%s/eshopu/link/check?s=%s", eshopuLinkUrl(), linkSecret);
        u32 st = httpGetText(url, answer, sizeof(answer));
        if (st != 200 || !strstr(answer, "\"ok\":0")) {
            char msg[96];
            snprintf(msg, sizeof(msg), T("eShop-U: this 3DS is linked%s%s.", "eShop-U: esta 3DS esta vinculada%s%s."), linkName[0] ? T(" to ", " con ") : "", linkName);
            linkNotify(st == 200 ? msg : noServer());
            linkBusy = false;
            return;
        }
        CTRPluginFramework::File::Remove(ESHOPU_LINK_FILE);   // no longer linked: start again
        linkSecret[0] = linkName[0] = 0;
    }
    snprintf(url, sizeof(url), "%s/eshopu/link/start", eshopuLinkUrl());
    if (httpGetText(url, answer, sizeof(answer)) != 200 || !jsonString(answer, "code", code, sizeof(code)) ||
        !jsonString(answer, "req", req, sizeof(req))) {
        linkNotify(noServer());
        linkBusy = false;
        return;
    }
    char msg[96];
    snprintf(msg, sizeof(msg), T("eShop-U: type %s in your Wii U's store", "eShop-U: escribe %s en la tienda de tu Wii U"), code);
    for (int t = 0; t < 200; t++) {   // ~10 minutes, like the code
        if (t % 3 == 0) linkNotify(msg);
        svcSleepThread(3000000000LL);
        snprintf(url, sizeof(url), "%s/eshopu/link/poll?req=%s", eshopuLinkUrl(), req);
        if (httpGetText(url, answer, sizeof(answer)) != 200) continue;
        if (jsonString(answer, "secret", secret, sizeof(secret)) && strlen(secret) == 32) {
            if (!jsonString(answer, "name", name, sizeof(name))) name[0] = 0;
            if (saveLink(secret, name)) {
                snprintf(msg, sizeof(msg), T("eShop-U: linked%s%s. Open the eShop again.", "eShop-U: vinculada%s%s. Reabre la eShop."), name[0] ? T(" to ", " con ") : "", name);
                linkNotify(msg);
            } else linkNotify(T("eShop-U: could not write to the SD card.", "eShop-U: no se pudo guardar en la tarjeta SD."));
            linkBusy = false;
            return;
        }
        if (strstr(answer, "expired")) break;
    }
    linkNotify(T("eShop-U: the code expired. Press L+R+X for another.", "eShop-U: el codigo caduco. Pulsa L+R+X para otro."));
    linkBusy = false;
}

// ---- Add funds ---------------------------------------------------------------------------------
// The eShop has no screen for it: it opens a system applet (Mint, 0x407), a program of its own that talks to the
// same shop servers. On a console the real applet opens, and while it starts the addresses in its memory are changed
// to the eShop-U server, as in the eShop (nothing on the console's NAND or SD is touched). The emulator has no such
// applet: there the plugin's own screen takes its place. The balance is play money, like in the Wii U store: nothing
// is charged, a notice says so before the applet opens, and the server refuses and never keeps card data
// (tools/wallet3ds.py). The eShop's thread waits meanwhile, as it always does for the applet.
static volatile int fundsAsk;   // 1: the eShop wants the screen, 2: it is open
static volatile bool fundsGo;   // the notice was accepted
static volatile bool fundsAdded;

typedef Result (*FundsApplet)(u8 *out, u32 *param, u32 flag, float volume);
static u32 fundsOriginal[4] __attribute__((aligned(16)));   // the first instructions and a jump to the rest

// The same changes as a Luma3DS patch (IPS), for when the applet is opened from the HOME menu's Theme Shop, where
// this plugin is not loaded. It is only kept in /eshopu/themes/; the eShop-U Temas program puts it in place.
static u8 appletIps[8192];
static u32 appletIpsSize;

static void appletIpsAdd(u32 offset, const char *data, u32 size)
{
    if (offset + size > 0x450000 || appletIpsSize + size + 8 > sizeof(appletIps)) { appletIpsSize = sizeof(appletIps); return; }   // does not fit: none
    u8 *p = appletIps + appletIpsSize;
    *p++ = offset >> 16; *p++ = offset >> 8; *p++ = offset;
    *p++ = size >> 8; *p++ = size;
    memcpy(p, data, size);
    appletIpsSize += 5 + size;
}

static void appletPlaced(char *out, u32 size, const char *name)   // where Luma3DS looks for it
{
    s64 title = 0;                   // Luma3DS: this eShop's title id, which says the region
    svcGetProcessInfo(&title, CUR_PROCESS_HANDLE, 0x10001);
    eshopuAppletFile(out, size, (u32) title, name);
}

static volatile bool appletIpsReady;   // complete: the plugin's own thread writes it (appletIpsWrite)

static void appletIpsWrite(void)
{
    using namespace CTRPluginFramework;
    if (!appletIpsReady) return;
    appletIpsReady = false;
    if (appletIpsSize <= 5 || appletIpsSize + 3 > sizeof(appletIps)) return;
    memcpy(appletIps + appletIpsSize, "EOF", 3);
    Directory::Create("/eshopu");
    Directory::Create("/eshopu/themes");
    File f;
    if (File::Open(f, ESHOPU_APPLET_COPY, File::WRITE | File::CREATE) != 0) return;
    f.Clear();
    int rc = f.Write(appletIps, appletIpsSize + 3);
    dlNote("applet patch", rc);
    f.Flush();
    f.Close();
    if (rc || !File::Exists(ESHOPU_APPLET_AGAIN)) return;
    char placed[64];
    appletPlaced(placed, sizeof(placed), "");
    Directory::Create(placed);
    appletPlaced(placed, sizeof(placed), "/code.ips");
    if (File::Exists(placed) || File::Open(f, placed, File::WRITE | File::CREATE) != 0) return;
    rc = f.Write(appletIps, appletIpsSize + 3);
    dlNote("applet patch placed", rc);
    f.Flush();
    f.Close();
    File::Remove(rc ? placed : ESHOPU_APPLET_AGAIN);
}

// The patch in place has the server it was made for, and Luma3DS applies it before the plugin looks: after a change of
// server, put the new one in it (and in the copy) before the applet opens.
static void appletIpsServer(void)
{
    using namespace CTRPluginFramework;
    char placed[64];
    appletPlaced(placed, sizeof(placed), "/code.ips");
    for (const char *path : {(const char *) placed, ESHOPU_APPLET_COPY}) {
        File f;
        if (File::Open(f, path, File::READ) != 0) continue;
        const u32 size = (u32) f.GetSize();
        const bool read = size && size < sizeof(appletIps) && f.Read(appletIps, size) == 0;
        f.Close();
        if (read && eshopuAppletOld(appletIps, size)) {
            if (path == placed && File::Create(ESHOPU_APPLET_AGAIN) != 0 && !File::Exists(ESHOPU_APPLET_AGAIN)) continue;
            dlNote(path == placed ? "applet patch: old one out" : "applet patch: old copy out", File::Remove(path));
            continue;
        }
        if (!read || eshopuAppletServer(appletIps, size, &eshopuServer) != 2) continue;
        if (File::Open(f, path, File::WRITE) != 0) continue;      // the same size
        const int rc = f.Write(appletIps, size);
        f.Flush();
        f.Close();
        dbg("eShopU: applet patch %s: new server %s", path, rc ? "FAILED" : "ok");
    }
}

// Nintendo's addresses -> eShop-U's. `offset`: where mem is in the applet's code. Returns how many (1 if that was done before)
static u32 appletSwap(char *mem, u32 size, u32 offset)
{
    const struct { const char *from, *to; } hosts[] = {
        {"https://ninja.ctr.shop.nintendo.net", eshopuLinkUrl()},
        {"ninja.ctr.shop.nintendo.net", eshopuServer.host},
        {"https://samurai.ctr.shop.nintendo.net", eshopuServer.samurai},
        {"https://ccif.ctr.shop.nintendo.net", eshopuServer.ccif},
        {"gw.sgks.shop.nintendo.net", "gw.invalid"},                        // not used here: nothing may go to Nintendo's
        {"https://%c-npns.app.nintendo.net", "https://%c-npns.invalid"},    // gone (see PatchProcess)
    };
    u32 count = 0;
    for (auto &h : hosts) {
        const u32 n = strlen(h.from), m = strlen(h.to);
        if (m > n) continue;
        for (u32 i = 0; i + n < size; i++) {
            if (mem[i] != h.from[0] || memcmp(mem + i, h.from, n) != 0) continue;
            if (i && mem[i - 1] >= 'a' && mem[i - 1] <= 'z') continue;   // the end of a longer name
            // what follows the address ("/ninja...") stays, right after the new one
            const u32 rest = strnlen(mem + i + n, size - i - n);
            memcpy(mem + i, h.to, m);
            memmove(mem + i + m, mem + i + n, rest);
            memset(mem + i + m + rest, 0, n - m);
            appletIpsAdd(offset + i, mem + i, n + rest);
            i += m + rest;
            count++;
        }
    }
    const char *done = eshopuLinkUrl();
    const u32 n = strlen(done);
    for (u32 i = 0; !count && i + n < size; i++) count = mem[i] == done[0] && !memcmp(mem + i, done, n);   // Luma3DS did it
    return count;
}


// Opened from the eShop, the applet uses the eShop's session. Opened from the HOME menu's Theme Shop it opens its own,
// and asks the account server for a token for Nintendo's shop, which Pretendo does not have (022-2482). Same rule as
// in the eShop (hookToken, hookIndepToken): it gets this console's eShop-U text. `offset` as in appletSwap.
// Other programs use this applet too: Miiverse (Juxtaposition) gets its own token through it, and with ours it fails
// (015-5016). So the applet's code gets eShop-U's text only for the eShop's name or, when that name is not
// in the applet (America's: "mint token 00000001"), for any but Miiverse's. Otherwise the function goes on as it was.
struct AppletTokenData { u32 first[2], jump, back, only; char text[48], name[36]; u32 end; };   // what follows the code below
extern "C" const u32 eshopuAppletCode[], eshopuAppletData[], eshopuAppletEnd[];
__asm__(
    ".pushsection .rodata\n"
    ".arm\n"
    ".balign 4\n"
    ".global eshopuAppletCode, eshopuAppletData, eshopuAppletEnd\n"
    "eshopuAppletCode:\n"        // (out, name)
    "push {r0-r4, lr}\n"
    "cmp r0, #0\n"
    "cmpne r1, #0\n"
    "beq 5f\n"
    "adr r2, eshopuAppletData + 68\n"
    "1: ldrb r3, [r1], #1\n"
    "ldrb r4, [r2], #1\n"
    "cmp r3, r4\n"
    "bne 2f\n"
    "cmp r3, #0\n"
    "bne 1b\n"
    "2: cmp r3, r4\n"
    "moveq r4, #1\n"
    "movne r4, #0\n"
    "ldr r2, eshopuAppletData + 16\n"
    "cmp r4, r2\n"               // only = 1: this name gets the text; 0: any but this one
    "bne 5f\n"
    "adr r2, eshopuAppletData + 20\n"
    "mov r1, #0\n"
    "3: ldrb r3, [r2, r1]\n"
    "strb r3, [r0, r1]\n"
    "add r1, r1, #1\n"
    "cmp r3, #0\n"
    "bne 3b\n"
    "4: cmp r1, #0x200\n"        // zeros up to 0x201 bytes
    "strlsb r3, [r0, r1]\n"
    "addls r1, r1, #1\n"
    "bls 4b\n"
    "pop {r0-r4, lr}\n"
    "mov r0, #0\n"
    "bx lr\n"
    "5: pop {r0-r4, lr}\n"
    "eshopuAppletData:\n"
    ".word 0, 0, 0xE51FF004, 0, 0\n"   // the function's first two instructions; ldr pc, [pc, #-4]; the rest of it
    ".space 84\n"
    ".word 1\n"                  // not zero: it ends here (appletRoom)
    "eshopuAppletEnd:\n"
    ".popsection\n");

// Where new code fits: 16 bytes or more after the last thing there is in the applet's code. 0: nowhere.
static u32 appletRoom(const char *mem, u32 size, u32 need)
{
    u32 end = size & ~3;
    while (end && !*(const u32 *) (mem + end - 4)) end -= 4;
    const u32 room = (end + 0x1F) & ~0xF;
    if (room + need <= size) return room;
    dlNote("mint: no room", size - end);
    return 0;
}

static void appletToken(char *mem, u32 size, u32 address, u32 offset)
{
    static const u32 begin[2][5] = {{0xE3500000, 0x13510000, 0x059F0124, 0x012FFF1E, 0xE92D43F8},   // through another applet
                                    {0xE92D4FFF, 0xE24DD014, 0xE1A06001, 0xE1A07000, 0}};           // the service's command
    static const char miiverse[] = "87cd32617f1985439ea608c2746e4610";
    static_assert(sizeof(AppletTokenData) == 108 && sizeof(miiverse) <= sizeof(tokenClient), "as in the code");
    u32 at[2] = {0}, found[2] = {0};
    bool named = false;                      // the eShop's name is in the applet: it asks with the same one
    const u32 letters = strlen(tokenClient);
    for (u32 i = 0; i + 0x40 <= size; i += 4) {
        for (int k = 0; k < 2; k++)
            if (!memcmp(mem + i, begin[k], k ? 16 : 20)) { found[k]++; at[k] = i; }
    }
    for (u32 i = 0; letters && !named && i + letters < size; i++) named = mem[i] == tokenClient[0] && !memcmp(mem + i, tokenClient, letters);
    dlNote("mint token", (Result) (named << 16 | found[0] << 8 | found[1]));
    if (found[0] > 1 || found[1] > 1 || found[0] + found[1] == 0 || !tokenText[0]) return;   // not sure where, or nothing to say: change nothing
    const u32 codeSize = (u32) eshopuAppletData - (u32) eshopuAppletCode, all = (u32) eshopuAppletEnd - (u32) eshopuAppletCode;
    for (int k = 0; k < 2; k++) {
        if (!found[k]) continue;
        const u32 room = appletRoom(mem, size, all);
        if (!room) return;
        memcpy(mem + room, eshopuAppletCode, all);
        AppletTokenData *data = (AppletTokenData *) (mem + room + codeSize);
        memcpy(data->first, mem + at[k], sizeof(data->first));
        data->back = address + at[k] + 8;
        data->only = named;
        strcpy(data->text, tokenText);
        strcpy(data->name, named ? tokenClient : miiverse);
        appletIpsAdd(offset + room, mem + room, all);
        const u32 jump[] = {0xE51FF004, address + room};
        memcpy(mem + at[k], jump, sizeof(jump));
        appletIpsAdd(offset + at[k], mem + at[k], sizeof(jump));
    }
    dlNote("mint token placed", address + at[found[0] ? 0 : 1]);
}

// The applet's first connection is the code's check: without Nimbus's patches it refuses the server's certificate there
// (009-2720). As acceptCertificates() does in the eShop: each request first asks HTTP not to look at the certificate
// (SetSSLOpt, by the same session). The new code goes in the zeros that end the applet's code. `offset` as in appletSwap.
static void appletCertificates(char *mem, u32 size, u32 offset)
{
    static const u32 begin[] = {0xE92D4010, 0xEE1D4F70, 0xE59F201C, 0xE5A42080, 0xE5841004, 0xE5900000, 0xEF000032};   // (session, context)
    static const u32 code[] = {
        0xE92D400B,  // push {r0, r1, r3, lr}
        0xEE1D4F70,  // mrc  p15, 0, r4, c13, c0, 3
        0xE59F201C,  // ldr  r2, =0x002B0080
        0xE5A42080,  // str  r2, [r4, #0x80]!
        0xE5841004,  // str  r1, [r4, #4]
        0xE3A02C02,  // mov  r2, #0x200     (do not verify)
        0xE5842008,  // str  r2, [r4, #8]
        0xE5900000,  // ldr  r0, [r0]
        0xEF000032,  // svc  0x32
        0xEE1D4F70,  // mrc  p15, 0, r4, c13, c0, 3   (the instruction replaced below)
        0xE8BD800B,  // pop  {r0, r1, r3, pc}
        0x002B0080,
    };
    const u32 cave = appletRoom(mem, size, sizeof(code));
    if (!cave) return;
    u32 calls = 0;
    for (u32 i = 0; i + 0x30 <= cave; i += 4) {
        const u32 *w = (const u32 *) (mem + i);
        if (w[0] != begin[0] || memcmp(w, begin, sizeof(begin)) || (w[11] != 0x00090040 && w[11] != 0x000A0040)) continue;   // BeginRequest, BeginRequestAsync
        if (!calls++) {
            memcpy(mem + cave, code, sizeof(code));
            appletIpsAdd(offset + cave, mem + cave, sizeof(code));
        }
        const u32 bl = 0xEB000000 | (((cave - (i + 4) - 8) >> 2) & 0xFFFFFF);
        memcpy(mem + i + 4, &bl, 4);
        appletIpsAdd(offset + i + 4, mem + i + 4, 4);
    }
    dlNote("mint certificates", calls);
}

static volatile bool fundsOpen;   // the applet is running
static volatile u32 fundsCount;            // addresses changed in it

// Waits for the applet's process, which starts now, and changes its addresses. It looks at every system applet.
// Luma3DS stops the plugin's threads soon after the applet starts: onProcessEvent() makes it wait 3 s for this, so give
// up before that: a thread stopped halfway leaves the applet loading for ever.
static void eshopuFundsRedirect(void *)
{
    static u32 pids[64], done[64];
    u32 doneCount = 0;
    for (int tries = 0; fundsOpen && !fundsCount && tries < 1200; tries++, svcSleepThread(2000000LL)) {
        s32 n = 0;
        Result rc = svcGetProcessList(&n, pids, 64);
        if (R_FAILED(rc)) { dlNote("mint list", rc); break; }
        for (s32 i = 0; i < n && !fundsCount; i++) {
            bool seen = false;
            for (u32 j = 0; j < doneCount; j++) seen |= done[j] == pids[i];
            if (seen || doneCount >= 64) continue;
            done[doneCount++] = pids[i];
            Handle proc;
            if (R_FAILED(rc = svcOpenProcess(&proc, pids[i]))) { dlNote("mint open", rc); continue; }
            s64 title = 0, info[6] = {0};   // Luma3DS: title id; sizes of text, rodata, data; their addresses
            rc = svcGetProcessInfo(&title, proc, 0x10001);
            const u32 low = (u32) title;
            const bool home = low == 0x00008202 || low == 0x00008F02 || low == 0x00009802;   // the HOME menu: leave it alone
            if (R_FAILED(rc) || (u32) (title >> 32) != 0x00040030 || home) {
                if (R_FAILED(rc)) dlNote("mint info", rc);
                svcCloseHandle(proc);
                continue;
            }
            for (int k = 0; k < 6; k++) svcGetProcessInfo(&info[k], proc, 0x10002 + k);
            const u32 window = 0x0E000000;   // free in the eShop
            for (int k = 0; k < 3; k++) {
                const u32 size = ((u32) info[k] + 0xFFF) & ~0xFFF, from = (u32) info[k + 3];
                if (!size || size > 0x01000000 || !from) continue;
                rc = svcMapProcessMemoryEx(CUR_PROCESS_HANDLE, window, proc, from, size, (MapExFlags) 0);
                if (R_FAILED(rc)) { dlNote("mint map", rc); continue; }
                fundsCount += appletSwap((char *) window, size, from - (u32) info[3]);
                svcUnmapProcessMemoryEx(CUR_PROCESS_HANDLE, window, size);
            }
            const u32 text = ((u32) info[0] + 0xFFF) & ~0xFFF;   // once loaded (its addresses are there)
            if (fundsCount && text && text <= 0x01000000 && R_SUCCEEDED(svcMapProcessMemoryEx(CUR_PROCESS_HANDLE, window, proc, (u32) info[3], text, (MapExFlags) 0))) {
                appletToken((char *) window, text, (u32) info[3], 0);
                appletCertificates((char *) window, text, 0);
                svcUnmapProcessMemoryEx(CUR_PROCESS_HANDLE, window, text);
            }
            svcFlushEntireDataCache();
            svcInvalidateEntireInstructionCache();
            svcCloseHandle(proc);
            if (fundsCount) dlNote("applet", (Result) low);
            else doneCount--;   // still loading: look again
        }
    }
    fundsBusy = false;
    dlNote("mint addresses", fundsCount);
}

extern "C" Result eshopuFunds(u8 *out, u32 *param, u32 flag, float volume)
{
    dbg("eShopU: funds applet, kind %lu", (unsigned long) param[6]);
    fundsGo = fundsAdded = false;
    fundsAsk = 1;
    for (int i = 0; fundsAsk; i++) {
        svcSleepThread(20000000LL);
        if (i > 250 && fundsAsk == 1) fundsAsk = 0;   // 5 s and the screen did not open: go on without it
    }
    if (fundsGo) {
        fundsCount = 0;
        memcpy(appletIps, "PATCH", 5);
        appletIpsSize = 5;
        fundsOpen = fundsBusy = true;
        Thread thread = pluginThreadCreate(eshopuFundsRedirect, nullptr, 0x2000, 0x20, -2, false);
        if (thread) {
            Result rc = ((FundsApplet) fundsOriginal)(out, param, flag, volume);
            dlNote("mint result", rc);
            dlNote("mint answer", (Result) param[8]);
            fundsOpen = false;
            threadJoin(thread, U64_MAX);
            threadFree(thread);
            appletIpsReady = true;
            return rc;
        }
        fundsOpen = fundsBusy = false;
        dlNote("mint no thread", 0);
    }
    if (out) *out = 0;
    param[8] = fundsAdded ? 1 : 0;   // the applet's answer (meaning not confirmed; the eShop shows the new balance the next time it opens)
    param[9] = 0;
    return 0;
}

static bool walletAsk(const char *what, char *answer, u32 size)
{
    char url[192];
    snprintf(url, sizeof(url), "https://%s/eshopu/wallet%s%su=%.7s%%3A%s", eshopuNinjaHost(), what, strchr(what, '?') ? "&" : "?",
             tokenText, tokenText[0] ? tokenText + 8 : "");
    return httpGetText(url, answer, size) == 200;
}

static void fundsSay(const char *title, const std::string &text)
{
    CTRPluginFramework::Keyboard(std::string(title) + "\n\n" + text, {"OK"}).Open();
}

static bool onEmulator(void)   // only they know this question (Citra, Azahar)
{
    s64 answer = 0;
    return R_SUCCEEDED(svcGetSystemInfo(&answer, 0x20000, 0)) && answer != 0;
}

static void fundsScreen(void)   // from the plugin's own thread
{
    using namespace CTRPluginFramework;
    if (fundsAsk != 1) return;
    fundsAsk = 2;
    if (!onEmulator()) {
        Keyboard notice(T("Add Funds\n\nThis is eShop-U's simulated balance: nothing is\ncharged and what you type is not kept.\n\n"
                          "Never type a real card's details.\nUse a code from eShop-U's website, or make up\none: 16 digits starting with 0000.",
                          "Añadir fondos\n\nEs un saldo simulado de eShop-U: no se cobra\nnada y no se guarda lo que escribas.\n\n"
                          "No escribas datos de una tarjeta de verdad.\nUsa un código de la web de eShop-U, o uno\ninventado de 16 números que empiece por 0000."),
                        {T("Continue", "Continuar"), T("Cancel", "Cancelar")});
        fundsGo = notice.Open() == 0;
        fundsAsk = 0;
        return;
    }
    const char *title = T("Add Funds", "Añadir fondos"), *card = T("Prepaid Card", "Tarjeta prepago");
    const char *offline = T("Could not reach the eShop-U server.", "No se pudo conectar con el servidor de eShop-U.");
    static const int amounts[] = {100, 200, 300, 500, 1000};
    char answer[192], bal[24], text[48], err[8];
    if (!walletAsk("", answer, sizeof(answer)) || !jsonString(answer, "balance", bal, sizeof(bal))) {
        fundsSay(title, offline);
        fundsAsk = 0;
        return;
    }
    for (;;) {
        std::vector<std::string> choices;
        for (int a : amounts) choices.push_back(Utils::Format("MX$%d", a));
        choices.push_back(card);
        choices.push_back(T("Exit", "Salir"));
        Keyboard list(std::string(title) + "\n\n" + T("Balance: ", "Saldo: ") + bal +
                      T("\n\nThis balance is simulated: nothing is charged.\nChoose an amount or use a card.",
                        "\n\nEs un saldo simulado: no se cobra nada.\nElige una cantidad o usa una tarjeta."), choices);
        int n = list.Open();
        if (n < 0 || n > 5) break;
        if (n == 5) {
            std::string code;
            Keyboard keys(std::string(card) + T("\n\nMake up a 16-digit code that starts with 0000.\nThis is a simulation: do not use a real\ncard's number.",
                                                "\n\nInventa un código de 16 números que empiece\npor 0000. Es una simulación: no uses el\nnúmero de una tarjeta de verdad."));
            keys.SetMaxLength(16);
            keys.SetStartingPage(Keyboard::QwertyKeyboardPage::SYMBOLS_PAGE1);
            keys.SetAllowedKeys({'0', '1', '2', '3', '4', '5', '6', '7', '8', '9', Keyboard::SpecialCodePoints::KEY_ENTER,
                                 Keyboard::SpecialCodePoints::KEY_BACKSPACE});
            if (keys.Open(code) != 0) continue;
            if (code.size() != 16 || strspn(code.c_str(), "0123456789") != 16) {
                fundsSay(card, T("The code has 16 digits.", "El código tiene 16 números."));
                continue;
            }
            snprintf(text, sizeof(text), "/card?code=%s", code.c_str());
        } else {
            std::string ask = Utils::Format(T("Add MX$%d to your balance?\n\nNothing is charged.", "¿Añadir MX$%d a tu saldo?\n\nNo se cobra nada."), amounts[n]);
            if (Keyboard(ask, {T("Add", "Añadir"), T("Cancel", "Cancelar")}).Open() != 0) continue;
            snprintf(text, sizeof(text), "/add?amt=%d00", amounts[n]);
        }
        if (!walletAsk(text, answer, sizeof(answer))) {
            fundsSay(title, offline);
            continue;
        }
        jsonString(answer, "balance", bal, sizeof(bal));
        if (jsonString(answer, "added", text, sizeof(text))) {
            fundsAdded = true;
            fundsSay(title, std::string(T("Added ", "Se añadieron ")) + text + T(".\nBalance: ", ".\nSaldo: ") + bal);
            break;
        }
        if (!jsonString(answer, "err", err, sizeof(err))) err[0] = 0;
        fundsSay(title, !strcmp(err, "code") ? T("That code does not work. It must start with 0000.", "Ese código no vale. Tiene que empezar por 0000.") :
                 !strcmp(err, "max") ? T("The balance is full.", "No cabe más saldo.") : T("Could not add it.", "No se pudo añadir."));
    }
    fundsAsk = 0;
}

#ifdef ESHOPU_DIAG
// Logs each time the eShop opens the system keyboard (0x401): free memory for applets, and how it went.
typedef u32 (*KeyboardApplet)(u8 *out, void *config, u32, u32, u32, u32, u32, u32, u32);
static u32 keyboardOriginal[4] __attribute__((aligned(16)));

extern "C" u32 eshopuKeyboard(u8 *out, void *config, u32 c, u32 d, u32 e, u32 f, u32 g, u32 h, u32 i)
{
    s64 used = 0;
    svcGetSystemInfo(&used, 0, 2);   // memory in use where the applets go
    dlNote("keyboard asked, memory used", (Result) used);
    svcSleepThread(300000000LL);     // time to write the log
    u32 rc = ((KeyboardApplet) keyboardOriginal)(out, config, c, d, e, f, g, h, i);
    dlNote("keyboard result", (Result) rc);
    if (out) dlNote("keyboard answer", (Result) *out);
    return rc;
}

static void hookKeyboard(void)
{
    using namespace CTRPluginFramework;
    static const u32 entry[] = {
        0xE92D4FF0,  // push {r4-r11, lr}
        0xE24DD01C,  // sub  sp, sp, #28
        0xE28D404C,  // add  r4, sp, #76
        0xE1A0A000,  // mov  r10, r0
    };
    u32 addr = findCode(entry, 4);
    if (!addr) { dlNote("keyboard NOT FOUND", 0); return; }
    keyboardOriginal[0] = entry[0];
    keyboardOriginal[1] = entry[1];
    keyboardOriginal[2] = 0xE51FF004;   // ldr pc, [pc, #-4]
    keyboardOriginal[3] = addr + 8;
    Process::ProtectMemory((u32) keyboardOriginal, sizeof(keyboardOriginal));
    svcFlushEntireDataCache();
    svcInvalidateEntireInstructionCache();
    const u32 jump[] = {0xE51FF004, (u32) &eshopuKeyboard};
    dlNote("keyboard hook", Process::Patch(addr, (void *) jump, sizeof(jump)) ? (Result) addr : 0);
}
#endif

static void hookFunds(void)
{
    using namespace CTRPluginFramework;
    static const u32 entry[] = {
        0xE92D4FF0,  // push {r4-r11, lr}
        0xE1A06000,  // mov  r6, r0
        0xE1A08001,  // mov  r8, r1
        0xE3A09000,  // mov  r9, #0
        0xE1A05002,  // mov  r5, r2
    };
    u32 addr = findCode(entry, 5);   // the applet's id is in its literals
    while (addr && *(const u32 *) (addr + 0x23C) != 0x00000407) addr = findCode(entry, 5, addr + 4);
    if (!addr) { dbg("eShopU: funds applet NOT FOUND"); return; }
    fundsOriginal[0] = entry[0];
    fundsOriginal[1] = entry[1];
    fundsOriginal[2] = 0xE51FF004;   // ldr pc, [pc, #-4]
    fundsOriginal[3] = addr + 8;
    Process::ProtectMemory((u32) fundsOriginal, sizeof(fundsOriginal));   // rwx
    svcFlushEntireDataCache();
    svcInvalidateEntireInstructionCache();
    const u32 jump[] = {0xE51FF004, (u32) &eshopuFunds};
    bool ok = Process::Patch(addr, (void *) jump, sizeof(jump));
    dbg("eShopU: funds applet at %08lX %s", (unsigned long) addr, ok ? "patched" : "FAILED");
}

// The plugin's own screens in the eShop's cream, brown and orange.
static void shopColors(void)
{
    using namespace CTRPluginFramework;
    const Color cream(255, 253, 232), brown(74, 58, 30), orange(255, 138, 0), key(236, 232, 214), grey(170, 160, 135);
    FwkSettings &s = FwkSettings::Get();
    s.MainTextColor = s.WindowTitleColor = s.MenuSelectedItemColor = brown;
    s.MenuUnselectedItemColor = grey;
    s.BackgroundMainColor = s.BackgroundSecondaryColor = cream;
    s.BackgroundBorderColor = orange;
    s.Keyboard.Background = cream;
    s.Keyboard.KeyBackground = key;
    s.Keyboard.KeyBackgroundPressed = orange;
    s.Keyboard.KeyText = s.Keyboard.Input = s.Keyboard.Cursor = brown;
    s.Keyboard.KeyTextPressed = Color(255, 255, 255);
    s.Keyboard.KeyTextDisabled = grey;
    s.CustomKeyboard.BackgroundMain = s.CustomKeyboard.BackgroundSecondary = cream;
    s.CustomKeyboard.BackgroundBorder = orange;
    s.CustomKeyboard.KeyBackground = key;
    s.CustomKeyboard.KeyBackgroundPressed = orange;
    s.CustomKeyboard.KeyText = brown;
    s.CustomKeyboard.KeyTextPressed = Color(255, 255, 255);
    s.CustomKeyboard.ScrollBarBackground = key;
    s.CustomKeyboard.ScrollBarThumb = orange;
}

static void loopRest(void) { svcSleepThread(16666667); }   // 60 loops a second

// Called 60 times a second (the eShop keeps running).
static void linkHotkey(void)
{
    using namespace CTRPluginFramework;
    static bool held;
    bool now = Controller::IsKeysDown(Key::L | Key::R | Key::X);
    if (now && !held) {
        if (!linkLoaded) loadLink();
        if (!linkBusy) {
            linkBusy = true;
            if (linkThreadHandle) { threadJoin(linkThreadHandle, U64_MAX); threadFree(linkThreadHandle); }
            linkThreadHandle = pluginThreadCreate(eshopuLinkThread, nullptr, 0x3000, 0x30, -2, false);
            if (!linkThreadHandle) linkBusy = false;
        }
    }
    held = now;
}

// Replace every NUL-terminated copy of `from` (optionally preceded by `prefix`) with `to`.
// `to` must not be longer than `from`; the rest is padded with NULs.
static const char *updatesUrl(void)
{
    static char url[80];
    snprintf(url, sizeof(url), "https://%s/tagaya/versionlist", eshopuNinjaHost());
    return url;
}

static int replaceString(const char *from, const char *to)
{
    using namespace CTRPluginFramework;
    const u32 start = 0x00100000;
    const u32 size = Process::GetTextSize() + Process::GetRoDataSize() + Process::GetRwDataSize();
    const u32 n = strlen(from) + 1, m = strlen(to) + 1;
    if (m > n) return -1;
    u8 *mem = (u8 *) start;
    int count = 0;
    for (u32 i = 0; i + n <= size; i++) {
        if (mem[i] != (u8) from[0] || memcmp(mem + i, from, n) != 0) continue;
        u8 buf[128] = {0};
        memcpy(buf, to, m);
        bool ok = Process::Patch(start + i, buf, n);
        dbg("eShopU: patched %08lX '%s' -> '%s' %s", (unsigned long) (start + i), from, to, ok ? "ok" : "FAILED");
        count++;
        i += n - 1;
    }
    return count;
}

namespace CTRPluginFramework
{
    void PatchProcess(FwkSettings &settings)
    {
        settings.WaitTimeToBoot = Seconds(2);
        settings.UseGameHidMemory = false; // the eShop has no svcMapMemoryBlock pattern CTRPF can hook
        loadServer();   // the eShop-U Config app's choices (sdmc:/3ds/eshopu/config.ini), or the global server
        if (options.nintendo) return;   // eShop-U Config: the eShop as Nintendo made it
        dbg("eShopU: PatchProcess");
        appletIpsServer();
        skipSysupdateCheck();
        acceptCertificates();
        fakeNim57();
        skipNimSync();
        hookFunds();
        hookFriends();
        hookAccount();
        hookToken();
        hookIndepToken();
        hookContentSize();
        hookListTitles();
        hookPlayLog();
        skipAppletPreload();
        hookNimDownload();
        hookSleep();
#ifdef ESHOPU_KEYLOG
        hookKeyLog();
#endif
#ifdef ESHOPU_DIAG
        hookDiag();
        hookKeyboard();
#endif
        replaceString("ninja.ctr.shop.nintendo.net", eshopuServer.host);
        replaceString("https://ninja.ctr.shop.nintendo.net", eshopuLinkUrl());
        replaceString("https://samurai.ctr.shop.nintendo.net", eshopuServer.samurai);
        replaceString("https://ccif.ctr.shop.nintendo.net", eshopuServer.ccif);
        // The list of program versions behind "Updates".
        replaceString("https://tagaya-ctr.cdn.nintendo.net/tagaya/versionlist", updatesUrl());
        replaceString("tagaya-ctr.cdn.nintendo.net", eshopuServer.host);
        // "About": the server adds this plugin's version to the text.
        replaceString("%s/samurai/ws/%s/eshop_message/about?lang=%s&shop_id=1&_type=json",
                      "%s/samurai/ws/%s/eshop_about/" PLUGIN_VERSION "?lang=%s&shop_id=1&_type=json");
        // Push notifications (NPNS): the eShop registers the console while it loads, and waits. That server is
        // gone, and Pretendo's name for it does not answer: 2 minutes until the timeout. A name that does not
        // exist fails at once, and the eShop goes on without them.
        replaceString("https://%c-npns.app.nintendo.net/api/v1/", "https://%c-npns.invalid/api/v1/");
    }

    void OnProcessExit(void)
    {
    }


    int main(void)
    {
        PluginMenu *menu = new PluginMenu("eShop-U", 1, 6, 1, "eShop-U for Nintendo 3DS");
        menu->ShowWelcomeMessage(false);
        // Not with the eShop's frames: the "add funds" screen opens while it draws none. This loop then never
        // rests by itself, and the eShop would get no CPU time: loopRest does it.
        menu->SynchronizeWithFrame(false);
        if (options.nintendo) {         // nothing of ours; the plugin only waits for the eShop to close
            menu->Callback(loopRest);
            menu->Run();
            delete menu;
            return 0;
        }
        spanish = !strcmp(noticeLanguage(), "es");
        osd("eShop-U: plugin v" PLUGIN_VERSION);
        if (eshopuServerErr > 0) osd(T("eShop-U: invalid config.ini, using the global server", "eShop-U: config.ini no valido, se usa el servidor global"));
        else if (eshopuServer.custom) osd(std::string(T("eShop-U: own server ", "eShop-U: servidor propio ")) + eshopuServer.host);
        pluginThreadCreate(eshopuNoticesThread, nullptr, 0x4000, 0x31, -2, true);
        dbg("eShopU: main running");
        shopColors();
        if (!linkLoaded) loadLink();
        Process::SetProcessEventCallback(onProcessEvent);
        menu->Callback(loopRest);
        menu->Callback(linkHotkey);
        menu->Callback(fundsScreen);
        menu->Callback(appletIpsWrite);
        menu->Callback(laterTick);
        menu->Callback(dlLogWrite);
#ifdef ESHOPU_DIAG
        menu->Callback(diagWrite);
#endif
        menu->Run();
        delete menu;
        return 0;
    }
}
