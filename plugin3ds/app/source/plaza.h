// Theme Plaza (https://themeplaza.art) in eShop-U Config (included by main.c). The lists come from the eShop-U server,
// which asks Theme Plaza's API with its own key; so do the pictures and the files, because Theme Plaza's site refuses
// the console's old connections.
#pragma once

#define PLAZA_ZIP  (12 << 20)
#define THEME_BODY 0x150000               // what the HOME Menu has room for
#define THEME_BGM  0x337000
#define KEEP_THEME ESHOPU_CONFIG_DIR "/home-theme"

static void plazaSay(int color, const char *fmt, ...)
{
    va_list ap;
    va_start(ap, fmt);
    vsnprintf(plazaNote, sizeof(plazaNote), fmt, ap);
    va_end(ap);
    plazaNoteColor = color;
    sfxFor(color);
}

static char *plazaField(char **at)        // up to the next tab
{
    char *start = *at, *end = strchr(start, '\t');
    if (end) { *end = 0; *at = end + 1; } else *at = start + strlen(start);
    return start;
}

// A page of the list. 0: nothing changed (the reason is in the note).
static int plazaLoad(int page)
{
    static const char *const sorts[] = {"most-downloaded", "most-liked", "newest"};
    char path[380];
    size_t n = snprintf(path, sizeof(path), "/eshopu/plaza?sort=%s&page=%d&q=", sorts[plazaSort], page);
    for (const char *p = plazaWords; *p && n + 4 < sizeof(path); p++)
        n += snprintf(path + n, sizeof(path) - n, (*p >= '0' && *p <= '9') || ((*p | 32) >= 'a' && (*p | 32) <= 'z') ? "%c" : "%%%02X", (unsigned char) *p);
    u8 *data = NULL;
    u32 len;
    int pages;
    unsigned long total;
    plazaNote[0] = 0;
    busy(L("Buscando temas…", "Looking for themes…", "Recherche de thèmes…", "Procurando temas…"));
    const u32 st = httpFetch(path, &data, &len, 0x4000);
    done();
    if (st != 200 || !data || sscanf((char *) data, "PLAZA %*d %d %lu", &pages, &total) != 2) {
        if (st == 503) plazaSay(C_WARN, "%s", L("Muchas búsquedas seguidas: espera un minuto.", "Too many searches: wait a minute.", "Trop de recherches : attendez une minute.", "Muitas buscas seguidas: espere um minuto."));
        else plazaSay(C_ERR, "%s", L("Theme Plaza no responde ahora.", "Theme Plaza is not answering now.", "Theme Plaza ne répond pas.", "O Theme Plaza não responde agora."));
        free(data);
        return 0;
    }
    LightLock_Lock(&picLock);
    picsNewList();
    plazaCount = plazaSel = 0;
    plazaFrom = page < plazaPage ? -1 : 1;
    plazaPage = page;
    plazaPages = pages;
    plazaTotal = total;
    char *save = NULL;
    strtok_r((char *) data, "\n", &save);
    for (char *line; plazaCount < PLAZA_MOST && (line = strtok_r(NULL, "\n", &save));) {
        PlazaTheme *t = &plazaList[plazaCount];
        t->id = strtoul(plazaField(&line), NULL, 10);
        t->downloads = strtoul(plazaField(&line), NULL, 10);
        t->likes = strtoul(plazaField(&line), NULL, 10);
        t->music = plazaField(&line)[0] == '1' ? MUSIC_YES : MUSIC_UNSAID;
        snprintf(t->author, sizeof(t->author), "%s", plazaField(&line));
        snprintf(t->title, sizeof(t->title), "%s", plazaField(&line));
        plazaCount += t->id != 0;
    }
    LightLock_Unlock(&picLock);
    scrollReset(&plazaScroll);
    plazaCame = osGetTime();
    free(data);
    return 1;
}

static void plazaNews(u32 bytes)
{
    static char line[64];
    snprintf(line, sizeof(line), "%s %lu KB", L("Descargando…", "Downloading…", "Téléchargement…", "Baixando…"), (unsigned long) (bytes / 1024));
    busyText = line;
    render();
}

static int plazaRoom(int i) { return plazaTex[i].data || C3D_TexInit(&plazaTex[i], 512, 256, GPU_RGB565); }

static int plazaPaint(int i, const u8 *rgb, int w, int fromX, int fromY)        // part of a picture into a screen's texture
{
    if (!plazaRoom(i)) return 0;
    paint(&plazaTex[i], 0, 0, i ? 320 : 400, 240, rgb, w, fromX, fromY);
    return 1;
}

static int plazaPaintFile(int i, const u8 *zip, u32 len, const char *name)      // a picture of one screen
{
    size_t size;
    int w = 0, h = 0, ok = 0;
    u8 *png = zipFile(zip, len, name, 4 << 20, &size), *rgb = png ? pngRead(png, size, &w, &h) : NULL;
    if (rgb && w == (i ? 320 : 400) && h == 240) ok = plazaPaint(i, rgb, w, 0, 0);
    free(rgb);
    free(png);
    return ok;
}

static int plazaPaintBoth(const u8 *zip, u32 len)
{
    if (plazaPaintFile(0, zip, len, "pt_top.png") && plazaPaintFile(1, zip, len, "pt_bottom.png")) return 1;
    size_t size;                                     // else the usual one, with both: 400 or 412 wide, the bottom one centred
    int w = 0, h = 0, ok = 0;
    u8 *png = zipFile(zip, len, "preview.png", 4 << 20, &size), *rgb = png ? pngRead(png, size, &w, &h) : NULL;
    if (rgb && w >= 400 && h >= 480) ok = plazaPaint(0, rgb, w, (w - 400) / 2, 0) && plazaPaint(1, rgb, w, (w - 320) / 2, h - 240);
    free(rgb);
    free(png);
    return ok;
}

// Its music, if it has one the HOME Menu can play.
static u8 *plazaMusic(const u8 *zip, u32 len, size_t *size)
{
    u8 *music = zipFile(zip, len, "bgm.bcstm", THEME_BGM, size);
    if (music && *size >= 0x40 && !memcmp(music, "CSTM", 4)) return music;
    free(music);
    *size = 0;
    return NULL;
}

// The theme's own file: only once it is wanted, the pictures are enough to look at it. 0: no (the reason is in the note).
static int plazaHave(PlazaTheme *t, u8 **zip, u32 *len)
{
    if (*zip) return 1;
    char path[80];
    busy(L("Descargando…", "Downloading…", "Téléchargement…", "Baixando…"));
    fetchNews = plazaNews;
    snprintf(path, sizeof(path), "/eshopu/plaza/file?id=%lu", (unsigned long) t->id);
    const u32 st = httpFetch(path, zip, len, PLAZA_ZIP);
    fetchNews = NULL;
    if (st != 200 || *len < 4 || memcmp(*zip, "PK\3\4", 4)) {
        done();
        free(*zip);
        *zip = NULL;
        plazaSay(C_ERR, "%s", L("No se pudo descargar este tema.", "Could not download this theme.", "Téléchargement impossible.", "Não foi possível baixar este tema."));
        return 0;
    }
    size_t musicLen = 0;
    u8 *music = plazaMusic(*zip, *len, &musicLen);
    t->music = music ? MUSIC_YES : MUSIC_NO;
    free(music);
    done();
    return 1;
}

// A screen's picture from Theme Plaza (its top ones are 412 wide: the HOME Menu's parallax).
static int plazaPreview(const PlazaTheme *t, int i)
{
    int w = 0, h = 0, ok = 0;
    LightLock_Lock(&picLock);
    for (int k = 0; !i && k < PLAZA_TOPS && !ok; k++)           // the list has it already
        if (picTop[k].id == t->id && picTop[k].state == PIC_READY && plazaRoom(0)) {
            memcpy(plazaTex[0].data, picTop[k].tex.data, plazaTex[0].size);
            C3D_TexFlush(&plazaTex[0]);
            ok = 1;
        }
    LightLock_Unlock(&picLock);
    if (ok) return 1;
    u8 *rgb = plazaFetchPicture(t->id, i ? "bottom" : "top", &w, &h);
    if (rgb && w >= (i ? 320 : 400) && h == 240) ok = plazaPaint(i, rgb, w, (w - (i ? 320 : 400)) / 2, 0);
    free(rgb);
    return ok;
}

static void plazaSave(PlazaTheme *t, u8 **file, u32 *fileLen)
{
    if (!plazaHave(t, file, fileLen)) return;
    const u8 *zip = *file;
    const u32 len = *fileLen;
    char path[300], name[200];
    snprintf(name, sizeof(name), "%s", t->title);
    for (char *p = name; *p; p++) if ((unsigned char) *p < 32 || strchr("\\/:*?\"<>|.", *p)) *p = '_';
    size_t n = strlen(name);
    if (n > 80) { n = 80; while (n && (name[n] & 0xC0) == 0x80) n--; name[n] = 0; }
    mkdir(SD("/Themes"), 0777);
    snprintf(path, sizeof(path), SD("/Themes/%s (%lu).zip"), name, (unsigned long) t->id);
    busy(L("Guardando…", "Saving…", "Enregistrement…", "Salvando…"));
    const int ok = writeFile(path, zip, len);
    done();
    if (ok) plazaSay(C_OK, "%s", L("Guardado en la carpeta /Themes de la SD.", "Saved in the SD card's /Themes folder.", "Enregistré dans /Themes sur la carte SD.", "Salvo na pasta /Themes do SD."));
    else plazaSay(C_ERR, "%s", L("No se pudo escribir en la SD.", "Could not write to the SD card.", "Écriture impossible sur la carte SD.", "Não foi possível gravar no SD."));
}

static void plazaUse(PlazaTheme *t, u8 **file, u32 *fileLen)
{
    if (!ask(L("¿Usar este tema?", "Use this theme?", "Utiliser ce thème ?", "Usar este tema?"),
             L("Cambia el tema de tu menú HOME. Los de la Tienda de Temas siguen en su lista.\n\nDespués hay que reiniciar.",
               "It changes your HOME Menu's theme. The Theme Shop's stay in their list.\n\nThe console restarts afterwards.",
               "Il remplace le thème du menu HOME. Ceux de la boutique restent dans la liste.\n\nIl faudra redémarrer.",
               "Muda o tema do seu menu HOME. Os da Loja de Temas continuam na lista.\n\nDepois é preciso reiniciar."))) return;
    if (!plazaHave(t, file, fileLen)) return;
    const u8 *zip = *file;
    const u32 len = *fileLen;
    busy(L("Poniendo el tema…", "Setting the theme…", "Application du thème…", "Aplicando o tema…"));
    size_t bodyLen = 0, musicLen = 0;
    Result why = 0;
    int r = HT_BAD;
    u8 *body = zipFile(zip, len, "body_LZ.bin", THEME_BODY, &bodyLen), *music = NULL;
    if (body && themeBodyFine(body, bodyLen)) {
        mkdir(SD("/3ds"), 0777);
        mkdir(SD(ESHOPU_CONFIG_DIR), 0777);
        music = plazaMusic(zip, len, &musicLen);
        r = homeThemePut(body, bodyLen, music, musicLen, SD(KEEP_THEME), &why);
    }
    free(body);
    free(music);
    done();
    if (r == HT_OK) {
        restart = 1;
        plazaSay(C_OK, "%s", L("Tema puesto. Reinicia para verlo.", "Theme set. Restart to see it.", "Thème appliqué. Redémarrez pour le voir.", "Tema aplicado. Reinicie para ver."));
        if (ask(L("¿Reiniciar ahora?", "Restart now?", "Redémarrer maintenant ?", "Reiniciar agora?"), L("El tema se ve al reiniciar la consola.", "The theme shows when the console restarts.",
                "Le thème s'affiche au redémarrage.", "O tema aparece ao reiniciar o console."))) {
            APT_HardwareResetAsync();
            svcSleepThread(5000000000LL);
        }
    } else if (r == HT_BAD) plazaSay(C_ERR, "%s", L("Este tema está dañado o es demasiado grande.", "This theme is damaged or too large.", "Thème endommagé ou trop gros.", "Este tema está danificado ou é grande demais."));
    else if (r == HT_NOPLACE) plazaSay(C_WARN, "%s", L("Elige antes cualquier tema en el menú HOME, y vuelve.", "First choose any theme in the HOME Menu, then come back.",
                                       "Choisissez d'abord un thème dans le menu HOME.", "Antes escolha um tema qualquer no menu HOME."));
    else if (r == HT_BACKUP) plazaSay(C_ERR, "%s", L("No se pudo guardar la copia en la SD: no se cambió nada.", "No room for the backup on the SD card: nothing changed.", "Copie impossible sur la carte SD : rien n'a changé.", "Não foi possível salvar a cópia: nada mudou."));
    else plazaSay(C_ERR, "%s (%08lX)", L("La consola no aceptó el tema.", "The console did not take the theme.", "La console a refusé le thème.", "O console não aceitou o tema."), (unsigned long) why);
}

// In the HOME Menu's own list, as if it came from the Theme Shop. If the server cannot (an old one, or it has given too many
// today), the other way: as the theme in use.
static void plazaInstall(PlazaTheme *t, u8 **file, u32 *fileLen)
{
    static const char *const regions[] = {"JPN", "USA", "EUR"};
    char number[24], path[80];
    u8 region = 9, *data = NULL;
    u32 len = 0, st = 0;
    Result why = 0;
    int step = 0;
    busy(L("Descargando…", "Downloading…", "Téléchargement…", "Baixando…"));
    if (R_SUCCEEDED(cfguInit())) { CFGU_SecureInfoGetRegion(&region); cfguExit(); }
    char *said = themesOnCard(number);
    if (said && region < 3) {
        const char *extra[] = {"X-EshopU-Console", number, *said ? "X-EshopU-Themes" : NULL, said, NULL};
        snprintf(path, sizeof(path), "/eshopu/plaza/install?id=%lu&region=%s", (unsigned long) t->id, regions[region]);
        fetchNews = plazaNews;
        st = httpFetchWith(path, extra, &data, &len, PLAZA_ZIP);
        fetchNews = NULL;
    }
    if (st != 200) {
        free(said);
        free(data);
        done();
        if (ask(L("No se pudo añadir a tu lista", "Could not add it to your list", "Ajout impossible", "Não foi possível adicionar"),
                L("¿Ponerlo ahora como tema en uso? Hay que reiniciar.", "Set it now as the theme in use? The console has to restart.",
                  "L'appliquer maintenant ? Il faudra redémarrer.", "Usar agora como tema atual? É preciso reiniciar."))) plazaUse(t, file, fileLen);
        return;
    }
    busy(L("Instalando el tema…", "Installing the theme…", "Installation du thème…", "Instalando o tema…"));
    char trail[256];
    const int r = themeAdd(data, len, said, &step, &why, trail, sizeof(trail));
    free(said);
    writeText(SD(ESHOPU_CONFIG_DIR), SD(ESHOPU_CONFIG_DIR "/theme-install.txt"), trail);
    free(data);
    done();
    if (r) plazaSay(C_OK, "%s", L("Instalado. Ajustes del menú HOME > Cambiar tema.", "Installed. HOME Menu Settings > Change Theme.",
                                  "Installé. Paramètres HOME > Changer de thème.", "Instalado. Configurações HOME > Mudar tema."));
    else plazaSay(C_ERR, "%s (%d: %08lX)", L("La consola no aceptó el tema.", "The console did not take the theme.", "La console a refusé le thème.", "O console não aceitou o tema."),
                  step, (unsigned long) why);
}

static void plazaShow(void)
{
    PlazaTheme *t = &plazaList[plazaSel];
    char path[80];
    u8 *data = NULL;
    u32 len = 0;
    plazaNote[0] = 0;
    busy(L("Abriendo el tema…", "Opening the theme…", "Ouverture du thème…", "Abrindo o tema…"));
    snprintf(path, sizeof(path), "/eshopu/plaza/theme?id=%lu", (unsigned long) t->id);
    u32 st = httpFetch(path, &data, &len, 0x1000);       // still there, and for everyone (the server looks at its tags)
    free(data);
    data = NULL;
    len = 0;
    if (st != 200) {
        done();
        plazaSay(C_ERR, "%s", L("Este tema ya no está disponible.", "This theme is not available now.", "Ce thème n'est plus disponible.", "Este tema não está mais disponível."));
        return;
    }
    plazaPicture = plazaPreview(t, 0) && plazaPreview(t, 1);
    done();
    if (!plazaPicture) {                                  // the ones inside its file, then
        if (!plazaHave(t, &data, &len)) return;
        plazaPicture = plazaPaintBoth(data, len);
    }
    plazaButton = 0;
    plazaView = 2;
    while (aptMainLoop()) {
        hidScanInput();
        const u32 k = hidKeysDown();
        int x, y, go = (k & KEY_A) != 0;
        if (k & (KEY_LEFT | KEY_RIGHT)) { plazaButton ^= 1; sfx(SFX_MOVE); }
        if (k & (KEY_B | KEY_START)) { sfx(SFX_BACK); break; }
        if (tapped(&x, &y) && inside(x, y, 0, 196, 320, 44)) { plazaButton = x >= 160; go = 1; }
        if (go) sfx(SFX_OK);
        if (go && plazaButton) plazaSave(t, &data, &len);
        else if (go) plazaInstall(t, &data, &len);
        render();
    }
    plazaView = 1;
    plazaNote[0] = 0;
    free(data);
}

static void plazaOpen(void)
{
    picPause = 1;                             // the list's pictures wait
    plazaShow();
    picPause = 0;
}

static void plazaSearch(void)
{
    char words[sizeof(plazaWords)], was[sizeof(plazaWords)];
    SwkbdState kb;
    swkbdInit(&kb, SWKBD_TYPE_WESTERN, 2, 40);
    swkbdSetHintText(&kb, L("Nombre del tema (vacío: todos)", "Theme's name (empty: all)", "Nom du thème (vide : tous)", "Nome do tema (vazio: todos)"));
    swkbdSetInitialText(&kb, plazaWords);
    if (swkbdInputText(&kb, words, sizeof(words)) != SWKBD_BUTTON_CONFIRM) return;
    strcpy(was, plazaWords);
    strcpy(plazaWords, words);
    if (!plazaLoad(1)) strcpy(plazaWords, was);
}

static void plazaRun(void)
{
    picsStart();
    plazaView = 1;
    if (!plazaCount) plazaLoad(1);
    while (aptMainLoop()) {
        hidScanInput();
        const u32 k = hidKeysDown(), again = hidKeysDownRepeat();
        int x, y, open = (k & KEY_A) != 0, page = k & KEY_R ? 1 : k & KEY_L ? -1 : 0, search = (k & KEY_Y) != 0, sort = (k & KEY_X) != 0, end = 0;
        if (k & (KEY_B | KEY_START)) { sfx(SFX_BACK); break; }
        if (plazaCount && plazaPages > 1 && k & KEY_DOWN && plazaSel == plazaCount - 1 && !plazaScroll.loose) page = 1;       // the list goes on
        else if (plazaCount && plazaPages > 1 && k & KEY_UP && !plazaSel && !plazaScroll.loose) { page = -1; end = 1; }
        else plazaSel = scrollKeys(&plazaScroll, again, plazaSel, plazaCount);
        if (again & (KEY_LEFT | KEY_RIGHT) && plazaCount) {
            const int was = plazaSel;
            plazaScroll.loose = 0;
            plazaSel += again & KEY_RIGHT ? 3 : -3;
            plazaSel = plazaSel < 0 ? 0 : plazaSel >= plazaCount ? plazaCount - 1 : plazaSel;
            if (plazaSel != was) sfx(SFX_MOVE);
            else if (k & (KEY_LEFT | KEY_RIGHT)) sfx(SFX_EDGE);
        }
        scrollTouch(&plazaScroll, plazaCount);
        if (tapped(&x, &y)) {
            const int i = scrollTapped(&plazaScroll, plazaCount, x, y);
            if (i >= 0) { open = i == plazaSel; plazaSel = i; if (!open) sfx(SFX_MOVE); }     // once: about it, again: open it
            else if (y >= 195 && y < 225) { page = x < 54 ? -1 : x >= 266 ? 1 : 0; search = x >= 54 && x < 158; sort = x >= 158 && x < 266; }
        }
        if (search) { sfx(SFX_POP); plazaSearch(); }
        else if (sort) {
            sfx(SFX_PAGE);
            plazaSort = (plazaSort + 1) % 3;
            if (!plazaLoad(1)) plazaSort = (plazaSort + 2) % 3;
        }
        else if (page && plazaPage + page >= 1 && plazaPage + page <= plazaPages) {
            sfx(SFX_PAGE);
            if (plazaLoad(plazaPage + page) && end) plazaSel = plazaCount - 1;
        } else if (page) sfx(SFX_EDGE);
        else if (open && plazaCount) { sfx(SFX_OK); plazaOpen(); }
        render();
    }
    plazaView = 0;
}
