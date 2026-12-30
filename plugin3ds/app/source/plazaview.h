// Theme Plaza in eShop-U Config: what is on the screens (included by main.c). What it does: plaza.h.
#pragma once

#define PLAZA_MOST 24                 // themes in a page of Theme Plaza
enum { MUSIC_UNSAID, MUSIC_YES, MUSIC_NO };       // its author may forget to say it: sure only once the file is here
typedef struct { u32 id, downloads, likes; int music; char author[100], title[200]; } PlazaTheme;
static PlazaTheme plazaList[PLAZA_MOST];
static int plazaCount, plazaSel, plazaPage = 1, plazaPages, plazaSort;
static u32 plazaTotal;
static char plazaWords[128], plazaNote[128];
static int plazaNoteColor, plazaButton;     // the button chosen in a theme: 0 use, 1 save
static C3D_Tex plazaTex[2];                 // a theme's two screens
static int plazaPicture;                    // they are there
static Scroll plazaScroll = {.pitch = 56, .row = 52, .pad = 3, .height = 194};
static u64 plazaCame;                       // when this page came, and from which side
static int plazaFrom = 1;

#include "plazapics.h"

static const char *plazaSortName(int i)
{
    return i == 0 ? L("Más descargados", "Most downloaded", "Plus téléchargés", "Mais baixados") :
           i == 1 ? L("Más queridos", "Most liked", "Plus aimés", "Mais curtidos") :
                    L("Más nuevos", "Newest", "Plus récents", "Mais novos");
}

// Text that has to fit in a width: a little smaller, then cut.
static void fitText(float x, float y, float size, u32 color, u32 flags, float width, const char *s)
{
    char buf[210];
    float w, h;
    C2D_Text t;
    snprintf(buf, sizeof(buf), "%s", s);
    C2D_TextParse(&t, textBuf, buf);
    C2D_TextGetDimensions(&t, size, size, &w, &h);
    if (w > width) {
        const float small = size * (width / w > 0.8f ? width / w : 0.8f);
        size_t n = strlen(buf);
        y += (size - small) * 15;
        size = small;
        for (int tries = 0; tries < 6 && w * (small / size) > width; tries++) {
            C2D_TextGetDimensions(&t, size, size, &w, &h);
            if (w <= width) break;
            n = (size_t) (n * width / w * 0.97f);
            if (n > sizeof(buf) - 4) n = sizeof(buf) - 4;
            while (n && (buf[n] & 0xC0) == 0x80) n--;      // whole letters
            strcpy(buf + n, "…");
            C2D_TextParse(&t, textBuf, buf);
            C2D_TextGetDimensions(&t, size, size, &w, &h);
        }
    }
    C2D_TextOptimize(&t);
    C2D_DrawText(&t, C2D_WithColor | flags, x, y, 0.5f, size, size, color);
}

static void drawPicture(int i)
{
    const Tex3DS_SubTexture part = {i ? 320 : 400, 240, 0, 1, (i ? 320 : 400) / 512.0f, 1 - 240 / 256.0f};
    C2D_DrawImageAt((C2D_Image) {&plazaTex[i], &part}, 0, 0, 0.5f, NULL, 1, 1);
}

static void drawPlazaNote(void)
{
    if (!plazaNote[0]) return;
    rect(0, 214, 400, 26, RGBA(0x1B, 0x1B, 0x20, 0xE8));
    fitText(200, 219, 0.48f, COL(plazaNoteColor), C2D_AlignCenter, 384, plazaNote);
}

// The theme's name, in one line or two; the last one ends over `y`.
static void drawPlazaName(float y, const char *s)
{
    float w, h;
    C2D_Text t;
    C2D_TextParse(&t, textBuf, s);
    C2D_TextGetDimensions(&t, 0.74f, 0.74f, &w, &h);
    if (w > 380) {
        char first[200];
        size_t cut = 0;
        for (size_t i = 1; s[i] && i < sizeof(first); i++) {
            if (s[i] != ' ') continue;
            memcpy(first, s, i);
            first[i] = 0;
            C2D_TextParse(&t, textBuf, first);
            C2D_TextGetDimensions(&t, 0.62f, 0.62f, &w, &h);
            if (w > 380) break;
            cut = i;
        }
        if (cut) {
            memcpy(first, s, cut);
            first[cut] = 0;
            fitText(200, y - 38, 0.62f, COL(C_TEXT), C2D_AlignCenter, 380, first);
            fitText(200, y - 20, 0.62f, COL(C_TEXT), C2D_AlignCenter, 380, s + cut + 1);
            return;
        }
    }
    fitText(200, y - 24, 0.74f, COL(C_TEXT), C2D_AlignCenter, 380, s);
}

static void drawPlazaTop(void)
{
    if (plazaView == 2 && plazaPicture) { drawPicture(0); drawPlazaNote(); return; }
    char line[160];
    if (plazaCount) {
        const PlazaTheme *t = &plazaList[plazaSel];
        const u32 clear = RGBA(0, 0, 0, 0), dark = RGBA(0, 0, 0, 0xD8);
        const int state = picTopState(t->id);
        if (state != PIC_READY) text(200, 84, 0.5f, COL(C_SUB), C2D_AlignCenter, 0, "%s", state == PIC_FAILED ?
            L("Sin vista previa", "No preview", "Pas d'aperçu", "Sem prévia") : L("Cargando vista previa…", "Loading preview…", "Chargement de l'aperçu…", "Carregando prévia…"));
        drawTops(t->id);
        C2D_DrawRectangle(0, 112, 0.5f, 400, 46, clear, clear, dark, dark);
        rect(0, 158, 400, 82, dark);
        drawPlazaName(181, t->title);
        snprintf(line, sizeof(line), "%s %s", L("de", "by", "de", "de"), t->author);
        fitText(200, 183, 0.52f, COL(C_INFO), C2D_AlignCenter, 380, line);
        text(200, 203, 0.46f, COL(C_TEXT), C2D_AlignCenter, 0, L("%lu descargas   ·   %lu me gusta%s", "%lu downloads   ·   %lu likes%s",
             "%lu téléchargements   ·   %lu j'aime%s", "%lu downloads   ·   %lu curtidas%s"), (unsigned long) t->downloads, (unsigned long) t->likes,
             t->music == MUSIC_YES ? L("   ·   con música", "   ·   with music", "   ·   avec musique", "   ·   com música") :
             t->music == MUSIC_NO ? L("   ·   sin música", "   ·   no music", "   ·   sans musique", "   ·   sem música") : "");
        text(200, 221, 0.4f, COL(C_SUB), C2D_AlignCenter, 0, "themeplaza.art/item/%lu", (unsigned long) t->id);
    }
    rect(0, 0, 400, 28, RGBA(0x1B, 0x1B, 0x20, 0xE0));
    text(12, 5, 0.58f, ORANGE, 0, 0, "Theme Plaza");
    snprintf(line, sizeof(line), "%s%s%s", plazaWords[0] ? plazaWords : "", plazaWords[0] ? "  ·  " : "", plazaSortName(plazaSort));
    fitText(388, 7, 0.46f, COL(C_TEXT), C2D_AlignRight, 250, line);
    drawPlazaNote();
}

static void drawPlazaBottom(void)
{
    if (plazaView == 2) {
        if (plazaPicture) drawPicture(1);
        else text(160, 90, 0.5f, COL(C_SUB), C2D_AlignCenter, 280, "%s", L("Este tema no trae una imagen que se pueda mostrar.", "This theme has no picture that can be shown.",
                  "Pas d'image affichable dans ce thème.", "Este tema não traz uma imagem que possa ser mostrada."));
        rect(0, 196, 320, 44, RGBA(0x1B, 0x1B, 0x20, 0xE0));
        drawButton(8, 201, 148, 34, plazaButton == 0, L("Usar este tema", "Use this theme", "Utiliser", "Usar este tema"));
        drawButton(164, 201, 148, 34, plazaButton == 1, L("Guardar en la SD", "Save to the SD", "Garder sur la SD", "Salvar no SD"));
        return;
    }
    Scroll *const s = &plazaScroll;
    if (plazaCount) {
        const u32 ink = RGB(0x20, 0x14, 0x06);
        scrollStep(s, plazaSel, plazaCount);
        picsStep(plazaList[plazaSel].id);
        int seen = -1;
        for (int i = 0; i < plazaCount; i++) {
            if (!scrollSeen(s, i)) continue;
            if (seen < 0) seen = i;
            // a new page: its rows arrive from the side, one after another
            float in = ((float) (osGetTime() - plazaCame) - (i - seen) * 45) / 260.0f;
            in = in < 0 ? 0 : in > 1 ? 1 : in;
            const float y = scrollY(s, i), x = floorf(plazaFrom * 330 * (1 - in) * (1 - in) * (1 - in)), away = fabsf(s->mark - i * s->pitch);
            const int on = away < s->pitch / 2.0f;
            const PlazaTheme *t = &plazaList[i];
            roundRect(6 + x, y, 304, s->row, 8, CARD);
            if (away < s->pitch) {                              // the highlight goes from row to row
                const float to = floorf(s->pad + s->mark - s->at + 0.5f), top = to > y ? to : y, end = (to < y ? to : y) + s->row;
                if (end - top >= 16) roundRect(6 + x, top, 304, end - top, 8, ORANGE);
            }
            drawIcon(i, 8 + x, y + 2);
            fitText(64 + x, y + 2, 0.58f, on ? ink : COL(C_TEXT), 0, 240, t->title);
            fitText(64 + x, y + 20, 0.46f, on ? ink : COL(C_INFO), 0, 240, t->author);
            text(64 + x, y + 35, 0.42f, on ? ink : COL(C_SUB), 0, 0, L("%lu descargas", "%lu downloads", "%lu téléchargements", "%lu downloads"), (unsigned long) t->downloads);
        }
        picFirst = seen < 0 ? 0 : seen;
    }
    scrollEdges(s, plazaCount);
    if (!plazaCount) text(160, 80, 0.5f, COL(C_SUB), C2D_AlignCenter, 280, "%s", L("No hay temas con esa búsqueda.", "No themes found.", "Aucun thème trouvé.", "Nenhum tema encontrado."));
    drawButton(8, 197, 44, 26, 0, "L");
    drawButton(56, 197, 100, 26, 0, L("Buscar", "Search", "Chercher", "Buscar"));
    drawButton(160, 197, 104, 26, 0, L("Orden", "Sort", "Trier", "Ordem"));
    drawButton(268, 197, 44, 26, 0, "R");
    text(160, 225, 0.42f, COL(C_SUB), C2D_AlignCenter, 0, L("Página %d de %d   A: ver   Y: buscar   X: orden   B: volver", "Page %d of %d   A: view   Y: search   X: sort   B: back",
         "Page %d sur %d   A : voir   Y : chercher   X : trier   B : retour", "Página %d de %d   A: ver   Y: buscar   X: ordem   B: voltar"), plazaPages ? plazaPage : 0, plazaPages);
}
