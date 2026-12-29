// eShop-U for Nintendo 3DS: notifications in the HOME menu's list, shared by the plugin and the eShop-U Config app.
//
// The server's /eshopu/notices answers one per line, "id|title|text". Each id is shown once per console: the ones
// already shown are in sdmc:/eshopu/notices.txt (one per line), written by whoever includes this.
#ifndef ESHOPU_NOTICES_H
#define ESHOPU_NOTICES_H

#include <3ds.h>
#include <stdio.h>
#include <string.h>

#define ESHOPU_NOTICES_FILE "/eshopu/notices.txt"
#define ESHOPU_NOTICES_SEEN 2048   // the file's room; the oldest ids are forgotten first
#define ESHOPU_NOTICES_MOST 3      // at once

static inline const char *noticeLanguage(void)
{
    static const char *const codes[] = {"ja", "en", "fr", "de", "it", "es", "en", "en", "nl", "pt", "en", "en"};
    u8 n = CFG_LANGUAGE_EN;
    if (R_SUCCEEDED(cfguInit())) { CFGU_GetSystemLanguage(&n); cfguExit(); }
    return codes[n < 12 ? n : 1];
}

static inline Result noticePost(const char *title, const char *body)
{
    static u16 head[33], text[401];
    ssize_t n = utf8_to_utf16(head, (const u8 *) title, 31), m = utf8_to_utf16(text, (const u8 *) body, 400);
    n = n < 0 ? 0 : n > 31 ? 31 : n;
    m = m < 0 ? 0 : m > 400 ? 400 : m;
    head[n] = text[m] = 0;
    Result rc = newsInit();
    if (R_FAILED(rc)) return rc;
    rc = NEWS_AddNotification(head, n, text, m, NULL, 0, false);
    newsExit();
    return rc;
}

static inline int noticeSeen(const char *seen, const char *id)
{
    const size_t n = strlen(id);
    for (const char *p = seen; (p = strstr(p, id)); p += n)
        if ((p == seen || p[-1] == '\n') && p[n] == '\n') return 1;
    return 0;
}

// Adds an id to a list of `size` bytes, forgetting the oldest ones when it is full.
static inline void noticeAdd(char *seen, size_t size, const char *id)
{
    size_t have = strlen(seen);
    const size_t add = strlen(id) + 1;
    while (have + add >= size) {
        const char *cut = strchr(seen, '\n');
        if (!cut) { seen[0] = 0; have = 0; break; }
        memmove(seen, cut + 1, strlen(cut + 1) + 1);
        have = strlen(seen);
    }
    snprintf(seen + have, size - have, "%s\n", id);
}

// Shows the lines of `answer` (changed while it is read) that are not in `seen` (ESHOPU_NOTICES_SEEN bytes), and adds
// them to it. Returns how many were shown: then `seen` has to be saved.
static inline int noticesShow(char *answer, char *seen)
{
    int shown = 0;
    for (char *line = answer, *next; line && *line && shown < ESHOPU_NOTICES_MOST; line = next) {
        next = strchr(line, '\n');
        if (next) *next++ = 0;
        char *title = strchr(line, '|'), *body = title ? strchr(title + 1, '|') : NULL;
        if (!body || title == line || title - line > 47) continue;
        *title++ = 0;
        *body++ = 0;
        if (noticeSeen(seen, line) || R_FAILED(noticePost(title, body))) continue;
        shown++;
        noticeAdd(seen, ESHOPU_NOTICES_SEEN, line);
    }
    return shown;
}

#endif
