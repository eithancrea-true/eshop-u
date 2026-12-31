// "Check the setup": what the eShop needs to open eShop-U, one thing after another, and how to put each one right.
// Included by main.c.
enum { S_LUMA, S_OPTIONS, S_LOADER, S_PLUGIN, S_STORE, S_NIMBUS, S_SERVER, S_COUNT };
enum { S_UNKNOWN = -1, S_BAD, S_GOOD };   // unknown: it could not be asked, or it waits for another one
#define LUMA_OLDEST 13                     // the first with the Plugin Loader; its settings have kept their order since
#define LUMA_INFO   0x10000
#define NIMBUS_SSL  SD("/luma/sysmodules/0004013000002F02.ips")

static int setup[S_COUNT] = {S_UNKNOWN, S_UNKNOWN, S_UNKNOWN, S_UNKNOWN, S_UNKNOWN, S_UNKNOWN, S_UNKNOWN};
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
static int nimbusState(void)   // its patches are there, and Pretendo is the network in use
{
    struct stat st;
    if (stat(NIMBUS_SSL, &st)) return S_BAD;
    u8 net = 0, type, number;
    if (R_FAILED(frdInit(true))) return S_UNKNOWN;
    const Result rc = FRD_GetServerTypes(&net, &type, &number);
    frdExit();
    return R_FAILED(rc) ? S_UNKNOWN : net ? S_GOOD : S_BAD;      // 0: Nintendo
}

static void setupScan(void)    // everything but the server
{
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
        return L("Faltan sus parches, o está puesto en Nintendo.\n\nAbre Nimbus, elige Pretendo y deja que la consola se reinicie. Si no lo tienes, instálalo desde pretendo.network.",
                 "Its patches are missing, or it is set to Nintendo.\n\nOpen Nimbus, choose Pretendo and let the console restart. If you do not have it, get it from pretendo.network.",
                 "Ses patchs manquent, ou il est réglé sur Nintendo.\n\nOuvrez Nimbus, choisissez Pretendo et laissez la console redémarrer. Sinon, installez-le depuis pretendo.network.",
                 "Faltam os patches dele, ou está em Nintendo.\n\nAbra o Nimbus, escolha Pretendo e deixe o console reiniciar. Se não o tem, instale em pretendo.network.");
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
    for (int i = 0; i < S_COUNT; i++) {
        const float y = 44 + i * 26;
        const int s = setup[i], color = s == S_GOOD ? C_OK : s == S_BAD ? C_ERR : C_SUB;
        roundRect(30, y, 340, 23, 7, i == setupAt ? RGB(0x3A, 0x3A, 0x43) : CARD);
        C2D_DrawCircleSolid(46, y + 11.5f, 0.5f, 5, COL(color));
        text(62, y + 3, 0.52f, COL(C_TEXT), 0, 0, "%s", setupName(i));
        text(358, y + 3, 0.5f, COL(color), C2D_AlignRight, 0, "%s", s == S_GOOD ? L("Bien", "OK", "OK", "Certo") :
             s == S_BAD ? L("Por arreglar", "To fix", "À corriger", "A corrigir") : L("Sin comprobar", "Not checked", "Non vérifié", "Não verificado"));
    }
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
        const int here = i == S_LOADER || i == S_PLUGIN || i == S_STORE;       // the app can do it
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
