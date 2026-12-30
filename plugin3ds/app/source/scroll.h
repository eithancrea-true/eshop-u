// A list that scrolls smoothly in eShop-U Config (included by main.c): it follows the chosen row, or the stylus.
#pragma once

typedef struct {
    int pitch, row, pad, height;        // a row with its gap, without it, before the first one, and what is seen of the list
    float at;                           // pixels scrolled
    float mark;                         // where the highlight is now, in the list
    float speed;                        // pixels per second, once the stylus lets go
    int loose;                          // it went where the stylus took it: the chosen row may be out of sight
    int held, dragged, fromY, lastY;
    float fromAt;
    int ended, notch;
    u64 last;
} Scroll;

static float scrollMost(const Scroll *s, int count)
{
    const int more = 2 * s->pad + count * s->pitch - (s->pitch - s->row) - s->height;
    return more > 0 ? more : 0;
}

static float scrollY(const Scroll *s, int i) { return floorf(s->pad + i * s->pitch - s->at + 0.5f); }

static int scrollSeen(const Scroll *s, int i) { return scrollY(s, i) + s->row > 0 && scrollY(s, i) < s->height; }

static void scrollReset(Scroll *s) { s->last = 0; s->loose = s->held = 0; s->speed = 0; }

static void scrollTouch(Scroll *s, int count)       // each frame, after reading the input
{
    const float most = scrollMost(s, count);
    touchPosition t;
    if (hidKeysDown() & KEY_TOUCH) {
        hidTouchRead(&t);
        s->held = t.py < s->height;
        s->dragged = s->held && fabsf(s->speed) > 90;           // it only stops the list, it does not choose
        s->fromY = s->lastY = t.py;
        s->fromAt = s->at;
        s->speed = 0;
    }
    if (!s->held) return;
    if (!(hidKeysHeld() & KEY_TOUCH)) { s->held = 0; return; }
    hidTouchRead(&t);
    if (!s->dragged && abs(t.py - s->fromY) > 6) { s->dragged = 1; s->fromY = t.py; }
    if (s->dragged) {
        s->loose = 1;
        s->at = s->fromAt - (t.py - s->fromY);
        if (s->at < 0) s->at *= 0.35f;                          // the ends pull back
        else if (s->at > most) s->at = most + (s->at - most) * 0.35f;
        s->speed = s->speed * 0.55f + (s->lastY - t.py) * 60 * 0.45f;
    }
    s->lastY = t.py;
}

// The row under a tap, or -1.
static int scrollTapped(const Scroll *s, int count, int x, int y)
{
    const int in = y + (int) (s->at + 0.5f) - s->pad;
    if (s->dragged || y >= s->height || x < 4 || x >= 316 || in < 0 || in % s->pitch >= s->row || in / s->pitch >= count) return -1;
    return in / s->pitch;
}

// The chosen row after the buttons, held or not (`again` is hidKeysDownRepeat's answer, which it gives only once per frame). Past an end: the other one, but only with a new press.
static int scrollKeys(Scroll *s, u32 again, int sel, int count)
{
    const u32 k = hidKeysDown();
    if (!(again & (KEY_UP | KEY_DOWN)) || !count) return sel;
    if (s->loose && !scrollSeen(s, sel)) {                      // from what is seen
        s->loose = 0;
        for (sel = 0; sel < count - 1 && scrollY(s, sel) < 0; sel++);
        s->mark = sel * s->pitch;
        sfx(SFX_MOVE);
        return sel;
    }
    s->loose = 0;
    const int was = sel, down = (again & KEY_DOWN) != 0;
    if (down) sel = sel < count - 1 ? sel + 1 : k & KEY_DOWN ? 0 : sel;
    else sel = sel ? sel - 1 : k & KEY_UP ? count - 1 : sel;
    if (sel != was) sfx(SFX_MOVE);
    else if (!s->ended) sfx(SFX_EDGE);
    s->ended = sel == was;                                      // held at the end: said once
    return sel;
}

static void scrollStep(Scroll *s, int sel, int count)           // once per picture
{
    const u64 now = osGetTime();
    const float most = scrollMost(s, count);
    const int notch = (int) floorf(s->at / s->pitch + 0.5f);    // under the stylus, each row that goes by clicks
    if (s->loose && notch != s->notch && s->at >= 0 && s->at <= most) sfx(SFX_TICK);
    s->notch = notch;
    float want = s->pad + sel * s->pitch + s->row / 2.0f - s->height / 2.0f, dt = (now - s->last) / 1000.0f;
    want = want < 0 ? 0 : want > most ? most : want;
    if (!s->last) { s->at = want; s->mark = sel * s->pitch; }
    s->last = now;
    if (dt > 0.05f) dt = 0.05f;
    s->mark += (sel * s->pitch - s->mark) * (1 - expf(-22 * dt));
    if (fabsf(sel * s->pitch - s->mark) < 0.4f) s->mark = sel * s->pitch;
    if (s->held && s->dragged) return;
    if (s->loose) {
        s->at += s->speed * dt;
        s->speed *= expf(-3.5f * dt);
        if (fabsf(s->speed) < 8) s->speed = 0;
        if (s->at >= 0 && s->at <= most) return;
        want = s->at < 0 ? 0 : most;
        s->speed *= expf(-18 * dt);
    }
    s->at += (want - s->at) * (1 - expf(-13 * dt));
    if (fabsf(want - s->at) < 0.4f) s->at = want;
}

// Over the rows: the edges fade, what is under the list is covered, and the bar says where it is.
static void scrollEdges(const Scroll *s, int count)
{
    const float most = scrollMost(s, count);
    const u32 clear = RGBA(0x1B, 0x1B, 0x20, 0);
    if (s->at > 1) C2D_DrawRectangle(0, 0, 0.5f, 320, 12, BACK, BACK, clear, clear);
    if (s->at < most - 1) C2D_DrawRectangle(0, s->height - 14, 0.5f, 320, 14, clear, clear, BACK, BACK);
    rect(0, s->height, 320, 240 - s->height, BACK);
    if (most <= 0) return;
    const float all = s->height - 8, size = all * s->height / (most + s->height);
    float y = 4 + (all - size) * s->at / most;
    y = y < 4 ? 4 : y > 4 + all - size ? 4 + all - size : y;
    roundRect(314, 4, 4, all, 2, CARD);
    roundRect(314, y, 4, size, 2, s->held || s->speed ? ORANGE : DIM);
}
