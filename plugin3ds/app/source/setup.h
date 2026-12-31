// "Check the setup": what the eShop needs to open eShop-U, one thing after another, and how to put each one right.
// Included by main.c.
enum { S_LUMA, S_OPTIONS, S_LOADER, S_PLUGIN, S_STORE, S_NIMBUS, S_WUMIIBO, S_BADGECADE, S_SERVER, S_COUNT };
enum { S_UNKNOWN = -1, S_BAD, S_GOOD };   // unknown: it could not be asked, or it waits for another one
#define LUMA_OLDEST 13                     // the first with the Plugin Loader; its settings have kept their order since
#define LUMA_INFO   0x10000
#define NIMBUS_SSL  SD("/luma/sysmodules/0004013000002F02.ips")

static int setup[S_COUNT] = {S_UNKNOWN, S_UNKNOWN, S_UNKNOWN, S_UNKNOWN, S_UNKNOWN, S_UNKNOWN, S_GOOD, S_GOOD, S_UNKNOWN};
static int clashSeen[S_COUNT];             // these two are only in the list once they were found
static int leaving;                        // the app closes, and another one opens
static int setupAt = -1;                   // the one being explained

// ---- Luma's Plugin Loader: port plg:ldr, 2: is it on?, 3: turn it on or off (Luma saves it) ----------------------
static int loaderCall(u32 header, u32 value, u32 *answer)
{
    Handle port = 0;
    // Luma takes one connection at a time, and needs a moment to let go of the last one
    for (int i = 0; R_FAILED(svcConnectToPort(&port, "plg:ldr")); i++) {
        if (i == 20) return 0;
        svcSleepThread(10 * 1000 * 1000LL);
    }
    u32 *cmd = getThreadCommandBuffer();
    cmd[0] = header;
    cmd[1] = value;
    const int ok = R_SUCCEEDED(svcSendSyncRequest(port)) && R_SUCCEEDED(cmd[1]);
    if (ok && answer) *answer = cmd[2];
    svcCloseHandle(port);
    return ok;
}

static int loaderState(void)
{
    u32 on = 0;
    return loaderCall(IPC_MakeHeader(2, 0, 0), 0, &on) ? (on & 0xFF ? S_GOOD : S_BAD) : S_UNKNOWN;
}

static int loaderOn(void) { return loaderCall(IPC_MakeHeader(3, 1, 0), 1, NULL) && loaderState() != S_BAD; }

// ---- the checks ----------------------------------------------------------------------------------
static int nimbusFiles;        // its patches are on the SD card

static int nimbusState(void)   // its patches are there, and Pretendo is the network in use
{
    struct stat st;
    nimbusFiles = !stat(NIMBUS_SSL, &st);
    if (!nimbusFiles) return S_BAD;
    u8 net = 0, type, number;
    if (R_FAILED(frdInit(true))) return S_UNKNOWN;
    const Result rc = FRD_GetServerTypes(&net, &type, &number);
    frdExit();
    return R_FAILED(rc) ? S_UNKNOWN : net ? S_GOOD : S_BAD;      // 0: Nintendo
}

// Other people's programs that do not work next to eShop-U's. wumiibo takes the place of the system's NFC module and leaves
// the console without room for the window of Add funds, which closes with an error; rehid is another file and does no harm.
// BadgeCade's game files are not the ones that go with eShop-U's Badge Arcade patch.
static const char *clashPath(int i)
{
    return i == S_WUMIIBO ? SD("/luma/sysmodules/0004013000004002.cxi") : SD("/luma/titles/0004000000153500/romfs");
}

static void clashScan(int i, int matters)
{
    struct stat st;
    setup[i] = matters && !stat(clashPath(i), &st) ? S_BAD : S_GOOD;
    clashSeen[i] |= setup[i] == S_BAD;
}

static int clashAside(int i)   // nothing is deleted: Luma does not look at the new name
{
    char to[80];
    struct stat st;
    for (int n = 1; n < 100; n++) {
        if (n == 1) snprintf(to, sizeof(to), "%s.off", clashPath(i));
        else snprintf(to, sizeof(to), "%s.off%d", clashPath(i), n);
        if (stat(to, &st)) return !rename(clashPath(i), to);
    }
    return 0;
}

static void setupScan(void)    // everything but the server
{
    clashScan(S_WUMIIBO, 1);
    clashScan(S_BADGECADE, badge == P_ON || badge == P_OLD);
    s64 emulator = 0, version = 0, bits = 0;
    svcGetSystemInfo(&emulator, 0x20000, 0);
    setup[S_LUMA] = setup[S_OPTIONS] = setup[S_LOADER] = setup[S_NIMBUS] = S_UNKNOWN;
    if (!emulator) {
        const int luma = R_SUCCEEDED(svcGetSystemInfo(&version, LUMA_INFO, 0));
        setup[S_LUMA] = luma && (((u32) version >> 24) & 0xFF) >= LUMA_OLDEST;
        if (setup[S_LUMA] == S_GOOD) {
            if (R_SUCCEEDED(svcGetSystemInfo(&bits, LUMA_INFO, 3))) setup[S_OPTIONS] = (bits & 6) == 6;   // external modules, game patching
            setup[S_LOADER] = loaderState();
        }
        setup[S_NIMBUS] = nimbusState();
    }
    setup[S_PLUGIN] = !pluginMissing(bundledVer);
    setup[S_STORE] = !options.nintendo;
#ifdef SETUP_FAKE                          // tests in the emulator: one bit for each one that is wrong
    static u32 fake = SETUP_FAKE;
    for (int i = 0; i < S_SERVER; i++) if (setup[i] == S_UNKNOWN) setup[i] = !(fake >> i & 1);
#endif
}

static int setupBad(void)
{
    int n = 0;
    for (int i = 0; i < S_COUNT; i++) n += setup[i] == S_BAD;
    return n;
}

// ---- texts ---------------------------------------------------------------------------------------
static const char *setupName(int i)
{
    switch (i) {
    case S_LUMA:    return "Luma3DS";
    case S_OPTIONS: return L("Opciones de Luma3DS", "Luma3DS settings", "Réglages de Luma3DS", "Opções do Luma3DS");
    case S_LOADER:  return "Plugin Loader";
    case S_PLUGIN:  return rowName(M_PLUGIN);
    case S_STORE:   return rowName(M_STORE);
    case S_NIMBUS:  return "Nimbus";
    case S_WUMIIBO: return "wumiibo";
    case S_BADGECADE: return "BadgeCade";
    default:        return rowName(M_SERVER);
    }
}

static const char *setupHelp(int i)
{
    switch (i) {
    case S_LUMA:
        return L("Hace falta Luma3DS 13 o más nuevo: es el que carga los plugins.\n\nActualízalo con su guía oficial, 3ds.hacks.guide, y vuelve aquí.",
                 "Luma3DS 13 or newer is needed: it loads the plugins.\n\nUpdate it with its official guide, 3ds.hacks.guide, and come back.",
                 "Il faut Luma3DS 13 ou plus récent : il charge les plugins.\n\nMettez-le à jour avec le guide officiel, 3ds.hacks.guide, puis revenez.",
                 "É preciso o Luma3DS 13 ou mais novo: ele carrega os plugins.\n\nAtualize com o guia oficial, 3ds.hacks.guide, e volte aqui.");
    case S_OPTIONS:
        return L("Apaga la consola y enciéndela con SELECT pulsado. Activa estas dos y pulsa START:\n\n- Enable loading external FIRMs and modules\n- Enable game patching",
                 "Turn the console off, then on while holding SELECT. Turn on these two and press START:\n\n- Enable loading external FIRMs and modules\n- Enable game patching",
                 "Éteignez la console, puis allumez-la en tenant SELECT. Activez ces deux options et appuyez sur START :\n\n- Enable loading external FIRMs and modules\n- Enable game patching",
                 "Desligue o console e ligue segurando SELECT. Ative estas duas e aperte START:\n\n- Enable loading external FIRMs and modules\n- Enable game patching");
    case S_LOADER:
        return L("Está apagado, y sin él se abre la eShop de Nintendo.\n\n¿Encenderlo ahora?",
                 "It is off, and without it Nintendo's eShop opens.\n\nTurn it on now?",
                 "Il est désactivé : sans lui, c'est l'eShop de Nintendo qui s'ouvre.\n\nL'activer maintenant ?",
                 "Está desligado, e sem ele abre a eShop da Nintendo.\n\nLigar agora?");
    case S_PLUGIN:
        return L("Falta en esta consola, o es de una versión anterior.\n\n¿Instalarlo ahora?", "It is missing on this console, or it is an older version.\n\nInstall it now?",
                 "Il manque sur cette console, ou la version est ancienne.\n\nL'installer maintenant ?", "Falta neste console, ou é de uma versão anterior.\n\nInstalar agora?");
    case S_STORE:
        return L("La eShop está puesta para abrir la tienda de Nintendo.\n\n¿Volver a eShop-U?", "The eShop is set to open Nintendo's store.\n\nGo back to eShop-U?",
                 "L'eShop est réglé pour ouvrir la boutique de Nintendo.\n\nRevenir à eShop-U ?", "A eShop está configurada para abrir a loja da Nintendo.\n\nVoltar ao eShop-U?");
    case S_NIMBUS:
        if (!nimbusFiles)
            return L("Faltan sus parches en la SD, aunque uses Pretendo.\n\n¿Ponerlos ahora? Se abrirá Nimbus: cuando diga que se ha actualizado, pulsa START y la consola se reinicia.",
                     "Its patches are not on the SD card, even if you use Pretendo.\n\nPut them now? Nimbus will open: when it says it has been updated, press START and the console restarts.",
                     "Ses patchs ne sont pas sur la SD, même si vous utilisez Pretendo.\n\nLes mettre ? Nimbus s'ouvrira : quand il dira qu'il est à jour, appuyez sur START pour redémarrer.",
                     "Faltam os patches no SD, mesmo usando o Pretendo.\n\nColocar agora? O Nimbus vai abrir: quando disser que foi atualizado, aperte START e o console reinicia.");
        return L("Está puesto en Nintendo.\n\n¿Abrir Nimbus ahora? Elige Pretendo en él y deja que la consola se reinicie.",
                 "It is set to Nintendo.\n\nOpen Nimbus now? Choose Pretendo in it and let the console restart.",
                 "Il est réglé sur Nintendo.\n\nOuvrir Nimbus ? Choisissez-y Pretendo et laissez la console redémarrer.",
                 "Está em Nintendo.\n\nAbrir o Nimbus agora? Escolha Pretendo nele e deixe o console reiniciar.");
    case S_WUMIIBO:
        return L("Con wumiibo puesto, la consola puede fallar al abrir Añadir fondos.\n\n¿Desactivarlo? No se borra: en la SD, su archivo de luma/sysmodules pasa a terminar en .off.",
                 "With wumiibo in place, the console can crash when Add funds opens.\n\nTurn it off? It is not deleted: on the SD card, its file in luma/sysmodules gets .off at the end.",
                 "Avec wumiibo, la console peut planter à l'ouverture d'Ajouter des fonds.\n\nLe désactiver ? Rien n'est effacé : son fichier dans luma/sysmodules finira par .off.",
                 "Com o wumiibo, o console pode travar ao abrir Adicionar fundos.\n\nDesativar? Nada é apagado: no SD, o arquivo dele em luma/sysmodules passa a terminar em .off.");
    case S_BADGECADE:
        return L("Quedan archivos de BadgeCade, y con ellos Badge Arcade falla al abrirse.\n\n¿Apartarlos? No se borran: en la SD, su carpeta romfs pasa a llamarse romfs.off.",
                 "BadgeCade's files are still there, and with them Badge Arcade crashes when it opens.\n\nPut them aside? They are not deleted: on the SD card, their romfs folder becomes romfs.off.",
                 "Il reste des fichiers de BadgeCade : avec eux, Badge Arcade plante au démarrage.\n\nLes écarter ? Rien n'est effacé : leur dossier romfs devient romfs.off.",
                 "Restam arquivos do BadgeCade, e com eles o Badge Arcade trava ao abrir.\n\nSeparar? Nada é apagado: no SD, a pasta romfs deles passa a se chamar romfs.off.");
    default:
        return L("No responde. Comprueba el Wi-Fi en Configuración de la consola, o prueba con otra red.\n\nSi usas un servidor propio, mira que esté encendido.",
                 "It does not answer. Check the Wi-Fi in System Settings, or try another network.\n\nIf you use your own server, see that it is on.",
                 "Pas de réponse. Vérifiez le Wi-Fi dans les paramètres de la console, ou essayez un autre réseau.\n\nSi vous avez votre serveur, vérifiez qu'il est allumé.",
                 "Não responde. Verifique o Wi-Fi nas configurações do console, ou tente outra rede.\n\nSe usa um servidor próprio, veja se está ligado.");
    }
}

// The list, on the top screen, while they are looked at.
static void drawSetup(void)
{
    text(200, 12, 0.65f, COL(C_TEXT), C2D_AlignCenter, 0, "%s", rowName(M_SETUP));
    int rows = 0, row = 0;
    for (int i = 0; i < S_COUNT; i++) rows += (i != S_WUMIIBO && i != S_BADGECADE) || clashSeen[i];
    const float step = rows > 7 ? 188.0f / rows : 26;
    for (int i = 0; i < S_COUNT; i++) {
        if ((i == S_WUMIIBO || i == S_BADGECADE) && !clashSeen[i]) continue;
        const float y = 44 + row++ * step - (26 - step) / 2;
        const int s = setup[i], color = s == S_GOOD ? C_OK : s == S_BAD ? C_ERR : C_SUB;
        roundRect(30, y, 340, step - 3, 7, i == setupAt ? RGB(0x3A, 0x3A, 0x43) : CARD);
        C2D_DrawCircleSolid(46, y + (step - 3) / 2, 0.5f, 5, COL(color));
        text(62, y + (step - 20) / 2, 0.52f, COL(C_TEXT), 0, 0, "%s", setupName(i));
        text(358, y + (step - 20) / 2, 0.5f, COL(color), C2D_AlignRight, 0, "%s", s == S_GOOD ? L("Bien", "OK", "OK", "Certo") :
             s == S_BAD ? L("Por arreglar", "To fix", "À corriger", "A corrigir") : L("Sin comprobar", "Not checked", "Non vérifié", "Não verificado"));
    }
}

// ---- Nimbus --------------------------------------------------------------------------------------
// Nimbus puts its own patches in Luma's folder when it opens, and repairs the Pretendo account while at it, but only if
// its .zip's 3ds/nimbus/update is on the SD card: whoever installed the .cia alone never gets them. The server passes on
// Nimbus's own .zip, signed by eShop-U's owner; the files go where Nimbus looks for them, and Nimbus does the rest.
#define NIMBUS_TITLE 0x000400000D40D200ULL
#define NIMBUS_DIR   "/3ds/nimbus/update"
#define NIMBUS_MAX   (6 * 1024 * 1024)

static int nimbusThere(void)
{
    u64 id = NIMBUS_TITLE;
    AM_TitleEntry entry;
    if (R_FAILED(amInit())) return 0;
    const int there = R_SUCCEEDED(AM_GetTitleInfo(MEDIATYPE_SD, 1, &id, &entry));
    amExit();
    return there;
}

static Result ciaInstall(const u8 *data, u32 len)
{
    Handle cia = 0;
    Result rc = amInit();
    if (R_FAILED(rc)) return rc;
    rc = AM_StartCiaInstall(MEDIATYPE_SD, &cia);
    if (R_SUCCEEDED(rc)) {
        for (u32 at = 0, n; at < len && R_SUCCEEDED(rc); at += n) {
            u32 written = 0;
            n = len - at > 0x10000 ? 0x10000 : len - at;
            rc = FSFILE_Write(cia, &written, at, data + at, n, 0);
            if (R_SUCCEEDED(rc) && written != n) rc = -1;
        }
        if (R_SUCCEEDED(rc)) rc = AM_FinishCiaInstall(cia);
        else AM_CancelCIAInstall(cia);
    }
    amExit();
    return rc;
}

// Its files from the .zip to the SD card. update.txt, which tells Nimbus to use them, goes last: never half of them.
static int nimbusUnpack(const u8 *zip, u32 len)
{
    static const char *const files[] = {"0004013000003202.ips", "0004013000003802.ips", "0004013000002902.ips", "0004013000002E02.ips",
                                        "0004013000002F02.ips", "000400300000BC02.ips", "000400300000BD02.ips", "000400300000BE02.ips",
                                        "nimbus.3gx", "juxt-prod.pem"};
    mkdir(SD("/3ds"), 0777);
    mkdir(SD("/3ds/nimbus"), 0777);
    mkdir(SD(NIMBUS_DIR), 0777);
    remove(SD(NIMBUS_DIR "/update.txt"));
    for (size_t i = 0; i < sizeof(files) / sizeof(files[0]); i++) {
        char path[80];
        size_t size = 0;
        u8 *data = zipFile(zip, len, files[i], NIMBUS_MAX, &size);
        snprintf(path, sizeof(path), SD(NIMBUS_DIR "/%s"), files[i]);
        const int ok = data && writeFile(path, data, size);
        free(data);
        if (!ok) return 0;
    }
    return writeFile(SD(NIMBUS_DIR "/update.txt"), "\n", 1);
}

static int nimbusFix(void)     // 1: this app has to close, and Nimbus opens
{
    int there = nimbusThere();
    if (!nimbusFiles || !there) {
        char answer[128], ver[24] = "";
        u8 *zip = NULL, sha[32];
        u32 len = 0;
        busy(L("Descargando Nimbus…", "Downloading Nimbus…", "Téléchargement de Nimbus…", "Baixando o Nimbus…"));
        int ok = httpGet("/eshopu/nimbus/version", answer, sizeof(answer)) == 200 && jsonString(answer, "version", ver, sizeof(ver)) &&
                 httpFetch("/eshopu/nimbus/nimbus.zip", &zip, &len, NIMBUS_MAX) == 200 && zip;
        if (ok) {
            eshopuSha256(zip, len, sha);
            ok = ownerSigned("/eshopu/nimbus/nimbus.zip.sig", "nimbus", ver, sha);
        }
        if (!ok) {
            done();
            free(zip);
            say(C_ERR, "%s", L("No se pudo descargar: copia el .zip de Nimbus a la SD.", "Could not download it: copy Nimbus's .zip to the SD card.",
                               "Échec : copiez le .zip de Nimbus sur la carte SD.", "Falhou: copie o .zip do Nimbus para o cartão SD."));
            return 0;
        }
        busy(L("Instalando Nimbus…", "Installing Nimbus…", "Installation de Nimbus…", "Instalando o Nimbus…"));
        size_t size = 0;
        u8 *cia = zipFile(zip, len, "nimbus.cia", NIMBUS_MAX, &size);
        const Result rc = cia ? ciaInstall(cia, size) : -1;
        free(cia);
        there |= R_SUCCEEDED(rc);      // the console refuses the version it already has: that one will do
        ok = there && nimbusUnpack(zip, len);
        free(zip);
        done();
        if (!there) {
            say(C_ERR, "%s (%08lX)", L("No se pudo instalar Nimbus.", "Could not install Nimbus.", "Installation de Nimbus impossible.",
                                       "Não foi possível instalar o Nimbus."), (unsigned long) rc);
            return 0;
        }
        if (!ok) { sdError(); return 0; }
    }
    if (envIsHomebrew()) {
        say(C_WARN, "%s", L("Sal y abre Nimbus en el menú HOME.", "Leave, and open Nimbus on the HOME Menu.",
                            "Quittez et ouvrez Nimbus dans le menu HOME.", "Saia e abra o Nimbus no menu HOME."));
        return 0;
    }
    aptSetChainloader(NIMBUS_TITLE, MEDIATYPE_SD);
    return 1;
}

// ---- doing it ------------------------------------------------------------------------------------
static void setupRun(void)
{
    char answer[256];
    setupView = 1;
    setup[S_SERVER] = S_UNKNOWN;
    setupScan();
    busy(L("Revisando…", "Checking…", "Vérification…", "Verificando…"));
    setup[S_SERVER] = httpGet("/ninja/ws/service_hosts", answer, sizeof(answer)) == 200;
    done();
    for (int i = 0; i < S_COUNT; i++) {
        if (setup[i] != S_BAD) continue;
        setupAt = i;
        const int here = i == S_LOADER || i == S_PLUGIN || i == S_STORE || i == S_NIMBUS || i == S_WUMIIBO || i == S_BADGECADE;       // the app can do it
        const int c = choose(setupName(i), setupHelp(i), here ? L("Arreglar", "Fix it", "Corriger", "Corrigir") : L("Entendido", "Got it", "Compris", "Entendi"),
                             here ? L("Ahora no", "Not now", "Plus tard", "Agora não") : L("Salir", "Leave", "Quitter", "Sair"));
        if (c < 0 || (!here && !c)) break;
        if (!here || !c) continue;
        if (i == S_LOADER) {
#ifdef SETUP_FAKE
            continue;
#endif
            if (loaderOn()) say(C_OK, "%s", L("Plugin Loader encendido.", "Plugin Loader is on.", "Plugin Loader activé.", "Plugin Loader ligado."));
            else say(C_ERR, "%s", L("No se pudo: actívalo con L + Abajo + SELECT.", "It failed: turn it on with L + Down + SELECT.",
                                                "Échec : activez-le avec L + Bas + SELECT.", "Falhou: ative com L + Baixo + SELECT."));
        }
        else if (i == S_PLUGIN) installPlugin(1);
        else if (i == S_NIMBUS) {
            if (!nimbusFix()) break;
            leaving = 1;
            setupAt = -1;
            setupView = 0;
            return;
        }
        else if (i == S_WUMIIBO || i == S_BADGECADE) {
            if (!clashAside(i)) sdError();
            else {
                restart |= i == S_WUMIIBO;       // the console already started with it
                say(C_OK, "%s: %s", setupName(i), L("desactivado.", "turned off.", "désactivé.", "desativado."));
            }
        }
        else useEshopu();
        setupScan();
    }
    setupAt = -1;
    const int bad = setupBad();
    if (!bad) choose(L("Todo listo", "All ready", "Tout est prêt", "Tudo pronto"), restart ?
                     L("Sal con START para reiniciar la consola y abre la Nintendo eShop.", "Leave with START to restart the console, and open the Nintendo eShop.",
                       "Quittez avec START pour redémarrer, puis ouvrez le Nintendo eShop.", "Saia com START para reiniciar o console e abra a Nintendo eShop.") :
                     L("Sal con START y abre la Nintendo eShop: debe salir eShop-U.", "Leave with START and open the Nintendo eShop: eShop-U must appear.",
                       "Quittez avec START et ouvrez le Nintendo eShop : eShop-U doit apparaître.", "Saia com START e abra a Nintendo eShop: deve aparecer o eShop-U."),
                     "OK", L("Cerrar", "Close", "Fermer", "Fechar"));
    setupView = 0;
    if (bad) say(C_WARN, L("Queda por arreglar: %d. Vuelve a revisar después.", "Left to fix: %d. Check again afterwards.",
                           "Reste à corriger : %d. Revérifiez ensuite.", "Falta corrigir: %d. Verifique de novo depois."), bad);
    else say(C_OK, "%s", L("La instalación está bien.", "The setup is fine.", "L'installation est bonne.", "A instalação está certa."));
}
