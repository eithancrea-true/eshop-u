// eShop-U Config's sounds (included by main.c), made by art/make_sfx.py. They play by themselves while the app goes on.
// The DSP plays them if the console has its firmware on the SD card (most have it), else the older sound chip.
#pragma once

enum { SFX_MOVE, SFX_TICK, SFX_OK, SFX_BACK, SFX_PAGE, SFX_EDGE, SFX_POP, SFX_GOOD, SFX_BAD, SFX_COUNT };
#define SFX_RATE   32000
#define SFX_VOICES 4
static s16 *sfxData;                        // all of them, one after another
static u32 sfxFrom[SFX_COUNT], sfxLen[SFX_COUNT];
static int sfxBy;                           // 0: silent, 1: DSP, 2: CSND
static u64 sfxAt;                           // when the last one began

static void sfxStart(void)
{
    FILE *f = fopen("romfs:/sfx.bin", "rb");
    u32 total = 0;
    if (!f) return;
    int ok = fread(sfxLen, 4, SFX_COUNT, f) == SFX_COUNT;
    for (int i = 0; ok && i < SFX_COUNT; i++) { sfxFrom[i] = total; total += sfxLen[i]; ok = sfxLen[i] < 0x10000; }
    ok = ok && (sfxData = linearAlloc(total * 2)) && fread(sfxData, 2, total, f) == total;
    fclose(f);
    if (!ok) return;
    if (R_SUCCEEDED(ndspInit())) {
        ndspSetOutputMode(NDSP_OUTPUT_STEREO);
        DSP_FlushDataCache(sfxData, total * 2);
        sfxBy = 1;
    } else if (R_SUCCEEDED(csndInit())) {
        CSND_FlushDataCache(sfxData, total * 2);
        sfxBy = 2;
    }
}

static void sfxEnd(void)
{
    if (sfxBy == 1) ndspExit();
    if (sfxBy == 2) csndExit();
    sfxBy = 0;
    if (sfxData) linearFree(sfxData);
}

static void sfxPlay(int what, float pitch)
{
    static ndspWaveBuf bufs[SFX_VOICES];
    static int turn;
    if (!sfxBy) return;
    sfxAt = osGetTime();
    const int v = turn++ % SFX_VOICES;
    s16 *from = sfxData + sfxFrom[what];
    if (sfxBy == 1) {
        float mix[12] = {0.8f, 0.8f};
        ndspChnReset(v);                    // whatever it was playing ends
        ndspChnSetInterp(v, NDSP_INTERP_LINEAR);
        ndspChnSetRate(v, SFX_RATE * pitch);
        ndspChnSetFormat(v, NDSP_FORMAT_MONO_PCM16);
        ndspChnSetMix(v, mix);
        memset(&bufs[v], 0, sizeof(bufs[v]));
        bufs[v].data_vaddr = from;
        bufs[v].nsamples = sfxLen[what];
        ndspChnWaveBufAdd(v, &bufs[v]);
    } else csndPlaySound(8 + v, SOUND_ONE_SHOT | SOUND_FORMAT_16BIT, SFX_RATE * pitch, 0.8f, 0, from, from, sfxLen[what] * 2);
}

static void sfx(int what) { sfxPlay(what, 1); }

// Going through a list plays a little tune: each row has its note, always one that goes well with the others.
static void sfxRow(int what, int row)
{
    static const float notes[] = {1, 1.1225f, 1.2599f, 1.4983f, 1.6818f, 1.4983f, 1.2599f, 1.1225f};
    sfxPlay(what, notes[row & 7]);
}
