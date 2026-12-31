// eShop-U for 3DS (web): a two-screen store for 3DS homebrew, laid out like the 3DS eShop.
// Catalogue: Universal-DB (https://db.universal-team.net), read live, whose downloads link to the author's file, and the
// store's own 3DS programs ("items3ds" of catalog.json), which this site serves.
// The screens are drawn here and in 3ds.css, measured from the 3DS eShop running eShop-U; every icon is our own drawing.
(function () {
  var DB = 'https://db.universal-team.net/data/full.json';
  var BLOCK = 131072;                       // 1 block = 128 KB, as the 3DS counts space
  var SKIP = { firm: 1, exploit: 1 };       // system-level entries are left out of the store
  var PAGE = 20;                            // titles per page, as in the 3DS eShop lists
  var KINDS = ['cia', '3dsx', '3gx', 'zip', '7z', 'ips', 'firm', 'nds', 'gz', 'tar', 'rar', 'bin'];
  var FILE = new RegExp('\\.(' + KINDS.join('|') + ')$');
  var OTHER = /(windows|win32|win64|linux|macos|osx|vita|switch|psp|android|wii)/i;
  var CATS = ['game', 'utility', 'app', 'emulator', 'media', 'save-tool', 'plugin'];
  var TX = {
    en: { news: 'News', noNews: 'There are currently no news items.', all: 'All', charts: 'Charts', arrivals: 'Recent Arrivals', sCat: 'Category', sKind: 'File type', results: function (n) { return 'Search results: ' + n; },
      lists: { stars: 'Most popular', updated: 'Latest updates', created: 'New titles' },
      cinfo: { charts: 'Charts\nSee the most popular titles or the latest updates. Pick a chart.', arrivals: 'Recent Arrivals\nCheck out the newest titles and the latest updates.',
        recent: 'Recent Arrivals\nCheck out the newest titles and the latest updates.', find: 'Search\nType a name, author or kind, narrow it down by category or file type, then touch Search.',
        stars: 'The titles with the most stars on GitHub.', updated: 'The titles updated most recently.', created: 'The newest titles in the catalogue.',
        search: 'Titles that match your search.', wish: 'Titles you added with the notepad button on their page.', hist: 'Titles you downloaded here, latest first.', list: 'Titles in this list.', own: 'Programs published by eShop-U, downloaded from its own server.',
        game: 'Homebrew games made by the community: platformers, puzzles, ports and much more.', utility: 'Tools to manage and customise your system.',
        app: 'Everyday apps: readers, clients, players and more.', emulator: 'Emulators to play classic systems on your 3DS.',
        media: 'Music, video, picture and drawing apps.', 'save-tool': 'Managers to back up and edit your save data.', plugin: 'Luma3DS plugins that add features to games.' },
      home: 'Popular', recent: 'Recently Updated', menu: 'Menu', search: 'Search', back: 'Back', isnew: 'New',
      free: 'Free', by: 'by', loading: 'Loading…', fail: 'The catalogue could not be loaded. Try again later.',
      find: 'Name, author or kind', none: 'Nothing found.', bal: function (n) { return n + ' apps'; },
      avail: 'Available now in eShop-U', authorOnly: 'Download from the author’s page', gh: 'on GitHub',
      sort: 'Sort By…', sortT: 'Sort by', sorts: { stars: 'Popularity', updated: 'Latest updates', name: 'Name' },
      prev: 'Previous', next: 'Next', page: function (a, b) { return 'Go to Page ' + a + ' / ' + b; },
      pageOf: function (a, b) { return 'Page ' + a + '/' + b; },
      tip: 'Did you know?\nTouch Sort By… to order this list by popularity, latest updates or name.',
      ticker: 'Welcome to eShop-U for 3DS',
      blocks1: 'block', blocksN: 'blocks', dl: 'Download', nofile: 'This one has no direct download yet.',
      author: 'Author page', source: 'Source code', qr: 'Show QR', qrT: 'QR Code', qrHow: 'To open this title on your 3DS:\n\nNintendo eShop > Settings/Other >\nScan QR Code, and point the camera\nat the upper screen.\n\n(Needs the eShop-U plugin.)',
      menuTop: 'Main Menu', close: 'Close', apps: 'Titles:', inWish: 'Titles on your\nWish List:', pickOpt: 'Tap a menu option.', data: 'Info', platf: 'Nintendo 3DS', filt: 'Filtered Search', filtT: 'Set filters to narrow down\nyour search.', word: 'Keyword', apply: 'Apply Filters', clearF: 'Clear Filters', secHist: 'History', receipt: 'View Receipt', receiptT: 'Download Receipt',
      plat: 'Nintendo 3DS · Downloadable', rel: 'Release', others: 'Other versions',
      proceed: 'Proceed to Download', publisher: 'Publisher', genre: 'Genre', upd: 'Last Updated', files: 'Files', lic: 'License', links: 'Links', ver: 'Version', unavail: 'Not available',
      dlHead: 'Download', readLower: 'Read the information\non the lower screen.', software: 'Software', blocksReq: 'Blocks Required\n(SD Card)',
      funds: 'Funds', curBal: 'Current Balance', price: 'Price', tax: 'Tax', total: 'Total', balAfter: 'Balance After Purchase', freeDl: 'Free Download',
      thanks: 'Thank you!', nowLater: 'Please select whether you want to download this title now or later.\n\nTap Download Now to start the download immediately.',
      dlLater: 'Download Later', dlNow: 'Download Now', aboutLater: 'About Downloading Later',
      aboutLaterTxt: 'Download Later adds this title to your Wish List, so you can download it whenever you like.', laterMsg: 'Added to your Wish List.',
      doneHead: 'Software Download Complete', doneBub: 'Your software download has finished.\nDo you want to keep browsing the shop?',
      doneTxt: 'Save the file to the SD card of your 3DS.', cont: 'Continue', secSet: 'Settings', secOther: 'Other',
      dling: 'Downloading Software', dest: 'Destination: SD Card', downloading: 'Downloading…', done: 'Download complete!',
      warn: 'Keep this page open.', save: 'Save file', ok: 'OK', cancel: 'Cancel', online: 'Internet', offline: 'Offline',
      days: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'], date: function (d) { return (d.getMonth() + 1) + '/' + d.getDate(); },
      m: { search: ['Search for Software', 'Find a title by name, author or kind.'], cats: ['Categories', 'Browse titles by category.'],
        wish: ['Wish List', 'Titles you added with the notepad button on their page. Saved in this browser.'], hist: ['Download History', 'Titles you downloaded here, latest first.'],
        settings: ['Settings/Other', 'Language, preferred file, download animation and more.'] },
      st: { lang: ['Language', 'Language of the store.'], fmt: ['Preferred File', 'Which file to list first when a title has more than one.'],
        zoom: ['Screen Size', 'Fit fills the window. Real pixels keeps the 3DS resolution and only scales it by whole steps (1×, 2×…).'],
        anim: ['Download Animation', 'Full shows the whole animation; Short finishes quicker.'], clrh: ['Clear Download History', 'Removes the list of titles you downloaded here.'],
        clrw: ['Clear Wish List', 'Removes every title from your Wish List.'], about: ['About eShop-U for 3DS', 'What this store is and where its titles come from.'],
        web: ['eShop-U Website', 'Back to the eShop-U home page.'] },
      zfit: 'Fit', zpx: 'Real pixels', full: 'Full', short: 'Short', cleared: 'Done.', emptyWish: 'Your Wish List is empty. Add titles with the notepad button on their page.', emptyHist: 'You have not downloaded anything here yet.',
      wishAdd: 'Add to Wish List', wishDel: 'Remove from Wish List',
      about: 'eShop-U for 3DS is an unofficial fan store for 3DS homebrew, not affiliated with Nintendo.\n\nThis is the web version. The same store also opens on the 3DS itself, with the eShop-U plugin.\n\nMost of the catalogue comes from Universal-DB, and those files download from their author\u2019s own page. The programs published by eShop-U download from its own server.',
      c: { own: 'From eShop-U', game: 'Games', utility: 'Utilities', app: 'Apps', emulator: 'Emulators', media: 'Media', 'save-tool': 'Save Tools', plugin: 'Plugins' },
      c1: { game: 'Game', utility: 'Utility', app: 'App', emulator: 'Emulator', media: 'Media', 'save-tool': 'Save tool', plugin: 'Plugin' } },
    es: { news: 'Noticias', noNews: 'Por ahora no hay noticias.', all: 'Todas', charts: 'Rankings', arrivals: 'Novedades', sCat: 'Categoría', sKind: 'Tipo de archivo', results: function (n) { return 'Resultados de la búsqueda: ' + n; },
      lists: { stars: 'Más populares', updated: 'Últimas actualizaciones', created: 'Programas nuevos' },
      cinfo: { charts: 'Rankings\nMira los programas más populares o los últimos actualizados. Elige un ranking.', arrivals: 'Novedades\nDescubre lo más nuevo del catálogo y las últimas actualizaciones.',
        recent: 'Novedades\nDescubre lo más nuevo del catálogo y las últimas actualizaciones.', find: 'Buscar\nEscribe un nombre, autor o tipo, filtra por categoría o tipo de archivo y toca Buscar.',
        stars: 'Los programas con más estrellas en GitHub.', updated: 'Los programas actualizados más recientemente.', created: 'Los programas más nuevos del catálogo.',
        search: 'Los programas que coinciden con tu búsqueda.', wish: 'Los programas que agregaste con el botón de la libreta de su página.', hist: 'Lo que descargaste aquí, lo más reciente primero.', list: 'Los programas de esta lista.', own: 'Programas publicados por eShop-U, que se descargan de su propio servidor.',
        game: 'Juegos homebrew hechos por la comunidad: plataformas, puzles, ports y mucho más.', utility: 'Herramientas para administrar y personalizar tu consola.',
        app: 'Aplicaciones para el día a día: lectores, clientes, reproductores y más.', emulator: 'Emuladores para jugar a sistemas clásicos en tu 3DS.',
        media: 'Programas de música, video, imágenes y dibujo.', 'save-tool': 'Gestores para respaldar y editar tus partidas guardadas.', plugin: 'Plugins de Luma3DS que añaden funciones a los juegos.' },
      home: 'Populares', recent: 'Actualizados', menu: 'Menú', search: 'Buscar', back: 'Atrás', isnew: 'Nuevo',
      free: 'Gratis', by: 'de', loading: 'Cargando…', fail: 'No se pudo cargar el catálogo. Prueba más tarde.',
      find: 'Nombre, autor o tipo', none: 'No se encontró nada.', bal: function (n) { return n + ' programas'; },
      avail: 'Disponible ya en eShop-U', authorOnly: 'Descarga en la página del autor', gh: 'en GitHub',
      sort: 'Ordenar por…', sortT: 'Ordenar por', sorts: { stars: 'Popularidad', updated: 'Últimas actualizaciones', name: 'Nombre' },
      prev: 'Anterior', next: 'Siguiente', page: function (a, b) { return 'Ir a la página ' + a + ' / ' + b; },
      pageOf: function (a, b) { return 'Página ' + a + '/' + b; },
      tip: '¿Sabías que…?\nToca Ordenar por… para ordenar esta lista por popularidad, últimas actualizaciones o nombre.',
      ticker: 'Bienvenido a eShop-U para 3DS',
      blocks1: 'bloque', blocksN: 'bloques', dl: 'Descargar', nofile: 'Este todavía no tiene descarga directa.',
      author: 'Página del autor', source: 'Código fuente', qr: 'Mostrar QR', qrT: 'QR Code', qrHow: 'Para abrir este programa en tu 3DS:\n\nNintendo eShop > Configuración/Otros >\nLeer QR Code, y apunta la cámara\na la pantalla superior.\n\n(Necesita el plugin eShop-U.)',
      menuTop: 'Ir al menú principal', close: 'Cerrar', apps: 'Programas:', inWish: 'Títulos en tu\nlista de deseos:', pickOpt: 'Toca una opción del menú.', data: 'Datos', platf: 'Nintendo 3DS', filt: 'Buscar con filtro', filtT: 'Establece filtros para delimitar\ntu búsqueda.', word: 'Palabra', apply: 'Aplicar filtros', clearF: 'Eliminar filtros', secHist: 'Historial', receipt: 'Ver comprobante', receiptT: 'Comprobante de descarga',
      plat: 'Nintendo 3DS · Descargable', rel: 'Lanzamiento', others: 'Otras versiones',
      proceed: 'Pantalla de descarga', publisher: 'Autor', genre: 'Género', upd: 'Última actualización', files: 'Archivos', lic: 'Licencia', links: 'Enlaces', ver: 'Versión', unavail: 'No disponible',
      dlHead: 'Descargar', readLower: 'Lee la información\nde la pantalla inferior.', software: 'Programa', blocksReq: 'Bloques necesarios\n(tarjeta SD)',
      funds: 'Fondos', curBal: 'Saldo actual', price: 'Precio', tax: 'Impuestos', total: 'Total', balAfter: 'Saldo tras la compra', freeDl: 'Descarga gratuita',
      thanks: '¡Gracias!', nowLater: 'Selecciona si quieres descargar este programa ahora o más tarde.\n\nToca «Descargar ahora» para empezar la descarga inmediatamente.',
      dlLater: 'Descargar más tarde', dlNow: 'Descargar ahora', aboutLater: 'Acerca de descargar más tarde',
      aboutLaterTxt: '«Descargar más tarde» agrega este programa a tu lista de deseos para que lo descargues cuando quieras.', laterMsg: 'Se agregó a tu lista de deseos.',
      doneHead: 'Descarga completada', doneBub: 'Se ha terminado de descargar\nel programa. ¿Quieres volver\na la tienda?',
      doneTxt: 'Guarda el archivo en la tarjeta SD de tu 3DS.', cont: 'Continuar', secSet: 'Configuración', secOther: 'Otros',
      dling: 'Descarga de programas', dest: 'Destino: tarjeta SD', downloading: 'Descargando…', done: '¡Descarga completada!',
      warn: 'No cierres esta página.', save: 'Guardar archivo', ok: 'Aceptar', cancel: 'Cancelar', online: 'Internet', offline: 'Sin conexión',
      days: ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'], date: function (d) { return d.getDate() + '/' + (d.getMonth() + 1); },
      m: { search: ['Buscar programas', 'Busca un programa por nombre, autor o tipo.'], cats: ['Categorías', 'Explora los programas por categoría.'],
        wish: ['Lista de deseos', 'Los programas que agregaste con el botón de la libreta de su página. Se guarda en este navegador.'], hist: ['Historial de descargas', 'Lo que descargaste aquí, lo más reciente primero.'],
        settings: ['Configuración/Otros', 'Idioma, archivo preferido, animación de descarga y más.'] },
      st: { lang: ['Idioma', 'Idioma de la tienda.'], fmt: ['Archivo preferido', 'Qué archivo mostrar primero cuando un programa tiene varios.'],
        zoom: ['Tamaño de pantalla', 'Ajustar llena la ventana. Píxeles reales mantiene la resolución de la 3DS y solo la agranda en pasos enteros (1×, 2×…).'],
        anim: ['Animación de descarga', 'Completa muestra toda la animación; Corta termina más rápido.'], clrh: ['Borrar historial de descargas', 'Quita la lista de lo que descargaste aquí.'],
        clrw: ['Borrar lista de deseos', 'Quita todos los programas de tu lista de deseos.'], about: ['Acerca de eShop-U para 3DS', 'Qué es esta tienda y de dónde vienen sus programas.'],
        web: ['Web de eShop-U', 'Volver a la página principal de eShop-U.'] },
      zfit: 'Ajustar', zpx: 'Píxeles reales', full: 'Completa', short: 'Corta', cleared: 'Listo.', emptyWish: 'Tu lista de deseos está vacía.\nAgrega programas con el botón de la libreta de su página.', emptyHist: 'Todavía no descargaste nada aquí.',
      wishAdd: 'Agregar a la lista de deseos', wishDel: 'Quitar de la lista de deseos',
      about: 'eShop-U para 3DS es una tienda no oficial de homebrew para 3DS, hecha por fans. No tiene relación con Nintendo.\n\nEsta es la versión web. La misma tienda se abre también en la propia 3DS, con el plugin eShop-U.\n\nCasi todo el catálogo viene de Universal-DB, y esos archivos se descargan de la página de su autor. Los programas publicados por eShop-U se descargan de su propio servidor.',
      c: { own: 'De eShop-U', game: 'Juegos', utility: 'Utilidades', app: 'Aplicaciones', emulator: 'Emuladores', media: 'Multimedia', 'save-tool': 'Partidas guardadas', plugin: 'Plugins' },
      c1: { game: 'Juego', utility: 'Utilidad', app: 'Aplicación', emulator: 'Emulador', media: 'Multimedia', 'save-tool': 'Partidas guardadas', plugin: 'Plugin' } }
  };
  function L() { return TX[document.documentElement.lang] || TX.en; }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function nblocks(bytes) { return Math.max(1, Math.ceil((bytes || 0) / BLOCK)); }
  function blocks(bytes) { if (!bytes) return '? ' + L().blocksN; var n = nblocks(bytes); return n + ' ' + (n === 1 ? L().blocks1 : L().blocksN); }
  function cssUrl(u) { return u ? 'url("' + String(u).replace(/["\\\n]/g, '') + '")' : 'none'; }
  function safeUrl(u) { return /^https:\/\//i.test(u || '') ? u : ''; }
  function stars(n) { n = n || 0; return n >= 1000 ? (n / 1000).toFixed(n >= 10000 ? 0 : 1) + 'k' : String(n); }
  function relYMD(s) { if (!s) return '—'; var m = String(s).match(/(\d{4})-(\d{2})-(\d{2})/); return m ? m[3] + '/' + m[2] + '/' + m[1] : String(s).slice(0, 10); }
  var DLICON = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="#fff" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v11"/><path d="M7 10l5 5 5-5"/><path d="M5 20h14"/></svg>';

  var T0 = Date.now(), TICK = 14;           // the ticker keeps one clock, so changing apps never restarts it
  var all = [], big = [], failed = false;
  var view = 'loading', hrow = 0, ha = 0, hb = 0, fsel = 0;                 // home: focused row, selection in each row
  var list = [], ltitle = '', lkey = '', sortBy = 'stars', page = 0, sel = 0, sortOpen = false, ssel = 0;
  var PREF = 'eshopu.3ds', prefs = readPrefs(), rsel = { menu: -1, cats: -1, settings: -1, choice: 0 }, listBack = 'home', note = '', lsrc = [];
  function readPrefs() {
    var p = {}; try { p = JSON.parse(localStorage.getItem('eshopu.3ds')) || {}; } catch (e) {}
    return { fmt: p.fmt === '3dsx' ? '3dsx' : 'cia', anim: p.anim === 'short' ? 'short' : 'full', zoom: p.zoom === 'px' ? 'px' : 'fit',
      wish: Array.isArray(p.wish) ? p.wish.slice(0, 200) : [], hist: Array.isArray(p.hist) ? p.hist.slice(0, 50) : [] };
  }
  function savePrefs() { try { localStorage.setItem(PREF, JSON.stringify(prefs)); } catch (e) {} }
  function bySlug(sl) { for (var i = 0; i < all.length; i++) if (all[i].slug === sl) return all[i]; return null; }
  function filesOf(x) {      // the preferred kind first, pre-release and nightly builds last
    function rank(f) { var k = f.inner || f.kind; return (f.ch ? 100 : 0) + (prefs.fmt === '3dsx' && k === '3dsx' ? -1 : KINDS.indexOf(k)); }
    return x.files.slice().sort(function (a, b) { return rank(a) - rank(b); });
  }
  var query = '', qsel = 0, results = [], msel = 0, cur = null, from = 'list', dl = null, turning = 0;
  var top, bottom, net = { on: true, bars: 4 }, bat = { level: 1, charging: false };

  // ---------- visits: anonymous counts for the owner's panel (3DS traffic) ----------
  // A random id kept by this browser, the action and the title; no account, no search text, no IP (the
  // server keeps the country only). Skipped with Do Not Track and when the page runs on this PC (testing).
  var VISITS = 'https://api.nshop-u.com/visit';
  function visitId() {
    try {
      var v = localStorage.getItem('eshopu3ds_vid');
      if (!v || !/^[a-z0-9]{16}$/.test(v)) { v = ''; for (var i = 0; i < 16; i++) v += 'abcdefghijklmnopqrstuvwxyz0123456789'.charAt(Math.floor(Math.random() * 36)); localStorage.setItem('eshopu3ds_vid', v); }
      return v;
    } catch (e) { return ''; }
  }
  function visit(what, x) {
    if (navigator.doNotTrack === '1' || window.doNotTrack === '1') return;
    if (/^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname) && !/[?&]visits=1/.test(location.search)) return;
    var id = visitId(); if (!id) return;
    var item = x && x.slug ? '3ds:' + String(x.slug).replace(/[^A-Za-z0-9_.+-]/g, '-').slice(0, 76) : '';
    new Image().src = VISITS + '?id=' + id + '&what=' + what + (item ? '&item=' + encodeURIComponent(item) : '');
  }

  // ---------- data ----------
  var catalog = fetch('../catalog.json', { cache: 'no-cache' }).then(function (r) { return r.ok ? r.json() : {}; }).catch(function () { return {}; });
  function load() {
    Promise.all([
      fetch(DB, { cache: 'default' }).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); }).catch(function () { return null; }),
      catalog
    ]).then(function (got) {
      var d = got[0] || [], own = ownItems(got[1]), ids = eshopIds(d);
      if (!got[0] && !own.length) throw new Error('no catalogue');
      all = own.concat(d.filter(function (x) {
        var sys = (x.systems || []).map(function (s) { return String(s).toLowerCase(); });
        if (sys.indexOf('3ds') < 0) return false;
        for (var i = 0; i < (x.categories || []).length; i++) if (SKIP[x.categories[i]]) return false;
        return true;
      }).map(function (x) {
        var files = [];
        function grab(src, ch) {
          for (var name in (src || {})) {
            var f = src[name], m = name.toLowerCase().match(FILE);
            if (m && safeUrl(f.url)) {
              var inner = '';
              if (/^(zip|7z|gz|tar|rar)$/.test(m[1])) { var im = name.toLowerCase().match(/(3dsx|cia|3gx|nds|firm)\.(zip|7z|gz|tar|rar)$/); if (im) inner = im[1]; }
              files.push({ name: name, url: f.url, size: f.size || 0, kind: m[1], inner: inner, ch: ch });
            }
          }
        }
        grab(x.downloads, ''); grab((x.prerelease || {}).downloads, 'beta'); grab((x.nightly || {}).downloads, 'nightly');
        var mine = files.filter(function (f) { return !OTHER.test(f.name); });   // builds for other systems go
        if (mine.length) files = mine;
        return { title: x.title || x.slug, author: x.author || '', icon: safeUrl(x.icon) || safeUrl(x.avatar), image: safeUrl(x.image),
          color: /^#[0-9a-f]{6}$/i.test(x.color || '') ? x.color : '#e98a2b', desc: x.description || '', long: x.long_description || x.description || '',
          cats: x.categories || [], stars: x.stars || 0, updated: x.updated || '', version: x.version || '', license: x.license_name || '',
          files: files, page: safeUrl(x.download_page), source: safeUrl(x.source), slug: x.slug, created: x.created || '', eshop: ids[x.slug] || 0 };
      }).filter(function (x) { return x.files.length; }));  // only titles with a file to download
      var byStars = sorted(all, 'stars');
      big = [{ k: 'stars', items: byStars }, { k: 'updated', items: sorted(all, 'updated') }];
      if (own.length) big.push({ k: 'own', items: sorted(own, 'created') });
      CATS.forEach(function (c) {
        var items = byStars.filter(function (x) { return x.cats.indexOf(c) >= 0; });
        if (items.length) big.push({ k: c, items: items });
      });
      buildHome();
      var h0 = location.hash;
      if (h0 && h0 !== '#' && h0 !== '#/') applyRoute(h0); else { view = 'home'; render(); }
      navStack = [routeNow()];
      try { history.replaceState(null, '', navStack[0]); } catch (e) {}
      visit('open');
    }).catch(function () { failed = true; render(); });
  }
  // The store's own programs, with the same names and numbers as in the console's store (plugin3ds/tools/store3ds.py)
  function ownItems(c) {
    return ((c && c.items3ds) || []).filter(function (i) { return i && i.id && i.name && /\.cia$/i.test(i.file || ''); }).map(function (i) {
      var tid = /^[0-9a-f]{16}$/i.test(i.title_id || '') ? parseInt(i.title_id.slice(8, 14), 16) : 0, git = /^https:\/\/github\.com\//i.test(i.url || '');
      return { own: true, title: i.name, author: i.publisher || 'Homebrew', icon: i.icon ? siteUrl(i.icon) : '', image: '', color: '#e98a2b',
        desc: i.description || '', long: i.description || '', cats: [i.category || 'app'], stars: 0, updated: i.updated || '', version: i.version || '',
        license: i.license || '', files: [{ name: i.file, url: siteUrl('/files/' + encodeURIComponent(i.file)), size: i.size || 0, kind: 'cia', inner: '', ch: '', own: true }],
        page: git ? '' : safeUrl(i.url), source: git ? safeUrl(i.url) : safeUrl(i.code), slug: 'own0-' + i.id, created: i.created || '', eshop: tid ? 50010000000000 + tid : 0 };
    });
  }
  function siteUrl(p) { return new URL('..' + p, location.href.split('#')[0]).href; }
  // The 3DS store's number of each title (the same rules as plugin3ds/tools/build_catalog.py): only titles with
  // a .cia and an ID of their own are there, and that number is what its QR code carries.
  function eshopIds(raw) {
    var out = {}, seen = {};
    raw.forEach(function (x) {
      if ((x.systems || []).map(function (s) { return String(s).toLowerCase(); }).indexOf('3ds') < 0 || !x.slug) return;
      if ((x.categories || []).some(function (c) { return SKIP[c]; })) return;
      var dls = x.downloads || {}, cia = Object.keys(dls).some(function (n) { return /\.cia$/i.test(n) && dls[n] && /^https:\/\//.test(dls[n].url || ''); });
      var uid = (x.unique_ids || []).filter(function (u) { return typeof u === 'number' && u > 0 && u < 0x100000; })[0];
      if (!cia || !uid || seen[uid]) return;
      seen[uid] = 1; out[x.slug] = 50010000000000 + uid;
    });
    return out;
  }
  function sorted(src, by) {
    var a = src.slice();
    if (by === 'created') a.sort(function (x, y) { return x.created < y.created ? 1 : x.created > y.created ? -1 : 0; });
    else if (by === 'updated') a.sort(function (x, y) { return x.updated < y.updated ? 1 : x.updated > y.updated ? -1 : 0; });
    else if (by === 'name') a.sort(function (x, y) { return x.title.toLowerCase() < y.title.toLowerCase() ? -1 : 1; });
    else a.sort(function (x, y) { return y.stars - x.stars; });
    return a;
  }
  function bigLabel(b) { return b.k === 'stars' ? L().home : b.k === 'updated' ? L().recent : L().c[b.k] || b.k; }

  // ---------- status bar (signal, connection, date, time, battery) ----------
  function sbar() { return '<div class="s-bar" id="sbar">' + sbarInner() + '</div>'; }
  function sbarInner() {
    var d = new Date(), b = '';
    // the colon blinks once a second like the console's clock, in step with the real second
    var t = esc(('0' + d.getHours()).slice(-2)) + '<span class="colon" style="animation-delay:-' + (Date.now() % 1000) + 'ms">:</span>' + esc(('0' + d.getMinutes()).slice(-2));
    for (var i = 1; i <= 4; i++) b += '<b class="' + (net.on && i <= net.bars ? 'on' : '') + '" style="height:' + (1 + i * 3) + 'px"></b>';
    var segs = '', lit = Math.max(1, Math.ceil(bat.level * 4));
    for (var j = 0; j < 4; j++) segs += '<b class="' + (j < lit ? 'on' : '') + '"></b>';
    return '<i class="sig">' + b + '</i><span class="net' + (net.on ? '' : ' off') + '">' + esc(net.on ? L().online : L().offline) + '</span>' +
      '<span class="when">' + esc(L().days[d.getDay()] + ', ' + L().date(d) + ' ') + t + '</span>' +
      '<i class="bat' + (bat.charging ? ' chg' : '') + '">' + segs + '</i>';
  }
  function refreshBar() { var s = document.getElementById('sbar'); if (s) s.innerHTML = sbarInner(); }
  function watchStatus() {
    function readNet() {
      var c = navigator.connection || {}, t = c.effectiveType;
      net.on = navigator.onLine !== false;
      net.bars = t === 'slow-2g' ? 1 : t === '2g' ? 2 : t === '3g' ? 3 : 4;
      refreshBar();
    }
    window.addEventListener('online', readNet); window.addEventListener('offline', readNet);
    if (navigator.connection && navigator.connection.addEventListener) navigator.connection.addEventListener('change', readNet);
    readNet();
    if (navigator.getBattery) navigator.getBattery().then(function (b) {
      function rd() { bat.level = b.level; bat.charging = b.charging; refreshBar(); }
      b.addEventListener('levelchange', rd); b.addEventListener('chargingchange', rd); rd();
    }).catch(function () {});
    setInterval(refreshBar, 10000);
  }

  // ---------- shared pieces ----------
  function ring() { var s = '<div class="ring">'; for (var i = 0; i < 8; i++) s += '<b style="transform:rotate(' + (i * 45) + 'deg) translateY(-11px);opacity:' + (0.3 + i * 0.1).toFixed(1) + '"></b>'; return s + '</div>'; }
  function icon(x, cls) {
    return '<i class="ico' + (cls ? ' ' + cls : '') + '" style="' + esc('--c:' + x.color + ';background-image:' + cssUrl(x.icon)) + '">' + (x.icon ? '' : esc((x.title || '?').charAt(0).toUpperCase())) + '</i>';
  }
  function banner(x, tag) {
    if (!x) return '<div class="t-banner empty"></div>';
    var inner = x.image ? '<img src="' + esc(x.image) + '" alt="" draggable="false">' :
      '<div class="gen">' + icon(x, 'big') + '<b>' + esc(x.title) + '</b></div>';
    return '<div class="t-banner" style="' + esc('--c:' + x.color) + '">' + inner + (tag ? '<span class="tag">' + esc(tag) + '</span>' : '') + '</div>';
  }
  function balance() { return '<div class="t-bal">' + esc(L().bal(all.length)) + '</div>'; }
  function head(t) { return '<div class="t-head">' + esc(t) + '</div>'; }
  var ARROW = '<svg viewBox="0 0 24 24" class="arr"><path d="M10.5 3.5L4 9l6.5 5.5V11h3.2a3.6 3.6 0 0 1 0 7.2H9.5" fill="none" stroke="#fff" stroke-width="3.2" stroke-linejoin="round" stroke-linecap="round"/><path d="M10.5 3.5L4 9l6.5 5.5z" fill="#fff"/></svg>';
  var BOOK = '<svg viewBox="0 0 24 24" class="book"><path fill="#fff" d="M1.5 4.6C1.5 3 4 2 5.6 2S9.6 3 9.6 4.6v16.6C8.6 20 7 19.6 5.6 19.6S2.5 20 1.5 21.2z"/><path fill="#fff" fill-rule="evenodd" d="M11 3.6h10.2a1.3 1.3 0 0 1 1.3 1.3v14.8a1.3 1.3 0 0 1-1.3 1.3H11zm2.6 3.7v2h6.4v-2zm0 4v2h6.4v-2zm0 4v2h6.4v-2z"/></svg>';
  function backBtn() { return '<button class="b-back" data-back="1" aria-label="' + esc(L().back) + '">' + ARROW + '</button>'; }
  function menuTab() { return '<button class="card-tab" data-menu="1" aria-label="' + esc(L().menu) + '">' + BOOK + '</button>'; }
  function infoCard(x, pageMsg) {
    if (pageMsg) return menuTab() + '<div class="card-cat"><b>' + esc(pageMsg) + '</b></div>';
    var fs = filesOf(x);
    return '<div class="card"><div class="card-h">' + esc(L().platf) + '</div><div class="card-t"><span>' + esc(x.title) + '</span></div>' +
      '<div class="card-a">' + esc(L().free + (fs.length && fs[0].size ? ' · ' + blocks(fs[0].size) : '')) + '</div></div>' + menuTab();
  }

  // ---------- views ----------
  function render() { draw(); syncUrl(); }
  function draw() {
    if (!top) return;
    if (view === 'download') return renderDownload();
    if (view === 'dlconf') return renderConf();
    if (view === 'dlthanks') return renderThanks();
    if (view === 'dldone') return renderDone();
    if (view === 'loading') {
      top.innerHTML = sbar() + '<div class="t-body">' + (failed ? '<div class="t-msg">' + esc(L().fail) + '</div>' : ring()) + '</div>';
      bottom.innerHTML = '<div class="bt">' + (failed ? '' : ring()) + '</div>'; return;
    }
    if (view === 'home') return renderHome();
    if (view === 'list') return renderList();
    if (view === 'menu') return renderMenu();
    if (view === 'cats' || view === 'settings') return renderRows();
    if (view === 'about') return renderAbout();
    if (view === 'search') return renderSearch();
    if (view === 'choice') return renderChoice();
    if (view === 'news') return renderNews();
    if (view === 'detail') return renderDetail();
  }

  // home: the function buttons above (grey, with orange line drawings) and the categories below, as in the console's store
  var lastX = {}, home = [], rowb = [];
  function line(d) { return '<svg viewBox="0 0 64 56" class="ln"><g fill="none" stroke="currentColor" stroke-width="3.4" stroke-linejoin="round" stroke-linecap="round">' + d + '</g></svg>'; }
  var FN = {
    settings: line('<path d="M39 48H11.5a2.5 2.5 0 0 1-2.5-2.7L11.6 18h34.8l.7 8"/><path d="M19 18v-3a10 10 0 0 1 20 0v3"/><path d="M55.5 32.3l-5 5-3.9-3.9 5-5a8 8 0 0 0-10 10.3l-8 8a3 3 0 0 0 4.3 4.3l8-8a8 8 0 0 0 9.6-10.7z"/>'),
    wish: line('<path d="M47 32v14a4 4 0 0 1-4 4H15a4 4 0 0 1-4-4V14a4 4 0 0 1 4-4h20"/><path d="M19 22h15M19 31h10M19 40h20"/><path d="M50 6.5l5.5 4L41.5 30l-6.6 3.4.9-7.3z"/>'),
    hist: line('<path d="M9 36v9a4 4 0 0 0 4 4h38a4 4 0 0 0 4-4v-9"/><path d="M32 7v28M21 25l11 11 11-11"/>'),
    search: line('<circle cx="28" cy="24" r="15.5"/><path d="M39.5 35.5L53 49" stroke-width="6"/>'),
    charts: line('<path d="M7 49V34h16v15M23 49V20h18v29M41 49V28h16v21M5 49h54"/><path d="M32 4l1.8 3.7 4 .6-2.9 2.8.7 4L32 13.200l-3.600 1.900.7-4-2.900-2.800 4-.6z" stroke-width="2.200"/>'),
    news: line('<path d="M32 7c14 0 24 7.500 24 17.500S46 42 33.500 42L24 51l-.6-10C14 39 8 32.500 8 24.500 8 14.500 18 7 32 7z"/><path d="M21 19h22M21 26h22M21 33h13"/>')
  };
  var FNS = ['settings', 'wish', 'hist', 'search', 'charts', 'news'];
  function glyph(d) { return '<svg viewBox="-1.05 -1.05 2.1 2.1" class="gl3"><g fill="#fff">' + d + '</g></svg>'; }
  function star5() { var p = []; for (var i = 0; i < 10; i++) { var r = i % 2 ? .42 : .88, a = i * Math.PI / 5; p.push((r * Math.sin(a)).toFixed(3) + ' ' + (.05 - r * Math.cos(a)).toFixed(3)); } return p.join('L'); }
  function gear() { var h = ''; for (var i = 0; i < 8; i++) h += '<path transform="rotate(' + i * 45 + ')" d="M-.24-.6L-.16-.97H.16L.24-.6z"/>'; return h; }
  function pins() { var h = ''; [-.45, -.15, .15, .45].forEach(function (o) { h += '<path d="M' + (o - .06) + '-.98h.12v1.96h-.12zM-.98 ' + (o - .06) + 'h1.96v.12h-1.96z"/>'; }); return h; }
  var STARG = '<path d="M' + star5() + 'z" stroke="#fff" stroke-width=".14" stroke-linejoin="round"/>';
  // category: light and dark colour, symbol (the same as in the console's store)
  var CAT = {
    own: ['#ff8a5c', '#a02c9c', '<path fill-rule="evenodd" d="M-.34-.42V-.56a.34.34 0 0 1 .68 0V-.42H.66L.8.9H-.8L-.66-.42zM-.18-.42H.18V-.56a.18.18 0 0 0-.36 0zM-.36-.12V.26a.36.36 0 0 0 .72 0V-.12H.14V.26a.14.14 0 0 1-.28 0V-.12z"/>'],
    updated: ['#ffb228', '#f05c00', STARG], stars: ['#ffb228', '#f05c00', STARG],
    game: ['#ff6a6e', '#c81834', '<path fill-rule="evenodd" d="M-.6-.52H.6C.9-.52.95-.2.98.2 1 .5.86.63.68.63.45.63.4.4.3.36h-.6C-.4.4-.45.63-.68.63-.86.63-1 .5-.98.2-.95-.2-.9-.52-.6-.52zM-.55-.3v.17h-.17v.18h.17v.17h.18V.05h.17v-.18h-.17V-.3z"/><g fill="#d63a50"><circle cx=".46" cy="-.24" r=".1"/><circle cx=".46" cy=".16" r=".1"/><circle cx=".26" cy="-.04" r=".1"/><circle cx=".66" cy="-.04" r=".1"/></g>'],
    app: ['#58baff', '#1260ce', '<rect x="-.86" y="-.86" width=".78" height=".78" rx=".2"/><rect x=".08" y="-.86" width=".78" height=".78" rx=".2"/><rect x="-.86" y=".08" width=".78" height=".78" rx=".2"/><rect x=".08" y=".08" width=".78" height=".78" rx=".2"/>'],
    utility: ['#8ca0ba', '#3a4a64', gear() + '<path fill-rule="evenodd" d="M0-.74a.74.74 0 1 1 0 1.480.74.74 0 1 1 0-1.480zM0-.32a.32.32 0 1 0 0 .64.32.32 0 1 0 0-.64z"/>'],
    emulator: ['#ba82ff', '#5c28b0', pins() + '<path fill-rule="evenodd" d="M-.6-.76H.6A.16.16 0 0 1 .76-.6V.6A.16.16 0 0 1 .6.76H-.6A.16.16 0 0 1-.76.6V-.6A.16.16 0 0 1-.6-.76zM-.42-.42V.42H.42V-.42z"/><path d="M-.16-.24L.26 0-.16.24z"/>'],
    media: ['#46dcb8', '#008070', '<circle cx="-.5" cy=".6" r=".3"/><circle cx=".52" cy=".42" r=".3"/><path d="M-.36-.62L.82-.86V.42H.66V-.42L-.2-.24V.6h-.16z"/>'],
    'save-tool': ['#ffce50', '#d68000', '<path fill-rule="evenodd" d="M-.7-.86H.52L.86-.52V.7A.16.16 0 0 1 .7.86H-.7A.16.16 0 0 1-.86.7V-.7A.16.16 0 0 1-.7-.86zM-.5-.86v.58H.36v-.58zM-.58.06v.8H.58v-.8z"/><path d="M.06-.76h.18v.38H.06zM-.42.24h.84v.1h-.84zM-.42.5h.84v.1h-.84z"/>'],
    plugin: ['#84d660', '#228630', '<path d="M-.6-.5h.24a.27.27 0 1 1 .52 0H.4a.12.12 0 0 1 .12.12v.24a.27.27 0 1 1 0 .52v.24A.12.12 0 0 1 .4.74H.13a.24.24 0 1 0-.46 0H-.6A.12.12 0 0 1-.72.62V.35a.24.24 0 1 0 0-.46v-.27A.12.12 0 0 1-.6-.5z"/>']
  };
  function catVars(k) { var c = CAT[k] || CAT.app; return '--c1:' + c[0] + ';--c2:' + c[1]; }
  function catGlyph(k) { return glyph((CAT[k] || CAT.app)[2]); }
  function buildHome() {
    home = FNS.map(function (id) { return { t: 'fn', id: id }; });
    rowb = big.filter(function (g) { return g.k !== 'stars'; }).map(function (g) { return { t: 'cat', g: g }; });
    ha = 0; hb = 0; hrow = 1;
  }
  function homeLabel(it) {
    var T = L();
    if (it.t === 'cat') return bigLabel(it.g);
    return { settings: T.m.settings[0], wish: T.m.wish[0], hist: T.m.hist[0], search: T.search, charts: T.charts, news: T.news }[it.id];
  }
  function catBanner(g) {
    return '<div class="t-banner cat" style="' + catVars(g.k) + '"><div class="cb-h">' + catGlyph(g.k) + '<b>' + esc(bigLabel(g)) + '</b></div><div class="cb-i">' +
      g.items.slice(0, 6).map(function (x) { return icon(x); }).join('') + '</div></div>';
  }
  function fnBanner(it) { return '<div class="t-banner fnb2"><div class="fa b">' + FN[it.id] + '</div><div class="fa a">' + FN[it.id] + '</div></div>'; }
  function renderHome() {
    var it = hrow === 1 ? rowb[hb] : home[ha];
    top.innerHTML = sbar() + '<div class="t-body home">' + (it.t === 'cat' ? catBanner(it.g) : fnBanner(it)) +
      '<div class="ticker"><span style="animation-delay:-' + (((Date.now() - T0) / 1000) % TICK).toFixed(2) + 's;animation-duration:' + TICK + 's">' + esc(L().ticker) + '</span></div>' + balance() + '</div>';
    bottom.innerHTML = '<div class="bt home"><div class="h-bar"><button class="h-menu" data-menu="1">' + BOOK + esc(L().menu) + '</button>' +
      '<button class="h-find" data-find="1">' + esc(L().search) + '</button><button class="h-go" data-find="1" aria-label="' + esc(L().search) + '">' + FN.search + '</button></div>' +
      '<div class="row-a' + (hrow === 0 ? ' focus' : '') + '"><div class="trk" id="ra">' + home.map(function (y, i) {
        return '<button class="h-tile' + (i === ha ? ' sel' : '') + '" data-hi="' + i + '" aria-label="' + esc(homeLabel(y)) + '">' + FN[y.id] + '<em>' + esc(homeLabel(y)).replace('/', '/<wbr>') + '</em></button>';
      }).join('') + '</div></div>' +
      '<div class="row-b' + (hrow === 1 ? ' focus' : '') + '"><div class="trk" id="rb">' + rowb.map(function (y, i) {
        return '<button class="k-tile' + (i === hb ? ' sel' : '') + '" data-hb="' + i + '" style="' + catVars(y.g.k) + '" aria-label="' + esc(homeLabel(y)) + '">' + catGlyph(y.g.k) + '</button>';
      }).join('') + '</div></div><div class="lbl ' + (hrow === 1 ? 'dn1' : 'up1') + '">' + esc(homeLabel(it)) + '</div></div>';
    place('ra', 'home-a'); place('rb', 'home-b');
  }
  // centre the selected tile; slide from where the row was so moving feels like the console
  function place(id, key) {
    var trk = document.getElementById(id); if (!trk) return;
    var s = trk.querySelector('.sel'); if (!s) return;
    var x = Math.round(160 - (s.offsetLeft + s.offsetWidth / 2)), prev = lastX[key], from = prev != null ? prev : x;
    // the row was just redrawn: put it back where it was with no transition, so only a row that really moved slides
    trk.style.transition = 'none'; trk.style.transform = 'translateX(' + from + 'px)'; void trk.offsetWidth; trk.style.transition = '';
    if (from !== x) trk.style.transform = 'translateX(' + x + 'px)';
    lastX[key] = x;
  }
  function homeAct(i) { var it = home[i]; if (it) fnAct(it.id); }
  function rowbAct(k) { var it = rowb[k]; if (it) openBig(big.indexOf(it.g), 'home'); }
  function fnAct(id) {
    if (id === 'settings') { rowsBack = 'home'; rsel.settings = -1; view = 'settings'; return render(); }
    if (id === 'wish') return openList('wish', L().m.wish[0], prefs.wish.map(bySlug).filter(Boolean), 'home');
    if (id === 'hist') return openList('hist', L().m.hist[0], prefs.hist.map(function (h) { return bySlug(h.s); }).filter(Boolean), 'home');
    if (id === 'search') return openSearch();
    if (id === 'news') { nsel = 0; view = 'news'; dlgOpen(); return render(); }
    choice = id; rsel.choice = 0; view = 'choice'; dlgOpen(); render();
  }
  // Menu: a dialog over whatever screen is open
  var menuFrom = 'home';
  function goMenu() {
    if (view === 'menu') return;
    menuFrom = /^(list|detail|search|settings|cats|about)$/.test(view) && !(view === 'list' && !list.length) ? view : 'home';
    note = ''; rsel.menu = -1; view = 'menu'; dlgOpen(); render();
  }
  function renderMenu() {
    var T = L(), fresh = dlgFresh;
    view = menuFrom; draw(); view = 'menu'; dlgFresh = fresh;
    if (document.activeElement && document.activeElement.id === 'q') document.activeElement.blur();
    top.insertAdjacentHTML('beforeend', dlgWrap('<div class="dlg3 dt"><div class="dlg3-h">' + esc(T.menu) + '</div><div class="mn-bk">' + BOOK + '</div>' +
      '<div class="mn-l" style="top:72px"><span>' + esc(T.apps) + '</span><b>' + all.length + '</b></div>' +
      '<div class="mn-l" style="top:122px"><span>' + esc(T.inWish) + '</span><b>' + prefs.wish.length + '</b></div></div>'));
    bottom.insertAdjacentHTML('beforeend', dlgBottom(rowsFor('menu').map(function (r, k) {
      return '<button class="mrow' + (k === rsel.menu ? ' sel' : '') + '" data-row="' + k + '">' + r.ico + '<b>' + esc(r.t[0]) + '</b></button>';
    }).join(''), T.close));
    dlgDone();
  }
  // ---------- 3DS dialogs: a cream box over the dimmed screen, the button as a full-width bar along its bottom.
  // As on the console they fade in and out in about a fifth of a second (no zoom); only opening/closing animates.
  var dlgFresh = false, dlgClosing = false;
  function dlgWrap(inner) { var a = dlgFresh ? ' in' : ''; return '<div class="dlg3-wrap' + a + '">' + inner + '</div>'; }
  function dlgTop(title, text) {
    return dlgWrap('<div class="dlg3 dt"><div class="dlg3-h">' + esc(title) + '</div><div class="dlg3-t">' + esc(text).replace(/\n/g, '<br>') + '</div></div>');
  }
  function dlgBottom(inner, btn) {
    return dlgWrap('<div class="dlg3 db"><div class="dlg3-in">' + inner + '</div><button class="dlg3-b" data-back="1">' + esc(btn) + '</button></div>');
  }
  function dlgOpen() { dlgFresh = true; }
  function dlgDone() { dlgFresh = false; }
  function closeDlg(fn) {
    var w = document.querySelectorAll('.dlg3-wrap');
    if (!w.length || dlgClosing) { fn(); return; }
    dlgClosing = true;
    for (var i = 0; i < w.length; i++) { w[i].classList.remove('in'); w[i].classList.add('out'); }
    setTimeout(function () { dlgClosing = false; fn(); }, 170);
  }
  function cinfoSplit(t) { var i = t.indexOf('\n'); return i < 0 ? ['', t] : [t.slice(0, i), t.slice(i + 1)]; }

  // News: the notices the global panel publishes for the 3DS or for both consoles (catalog.json), in the console's dialog
  var news = [], nsel = 0;
  catalog.then(function (d) { news = ((d && d.news) || []).filter(function (n) { return n && (n.target === '3ds' || n.target === 'all'); }); })
    .catch(function () { news = []; });
  function newsTx(n) { var t = n.i18n && n.i18n[document.documentElement.lang]; return { title: (t && t.title) || n.title || '', body: (t && t.body) || n.body || '', date: n.date || '' }; }
  function renderNews() {
    var T = L();
    for (var h = 0; h < home.length; h++) if (home[h].id === 'news') { ha = h; hrow = 0; }
    renderHome();
    if (!news.length) {
      bottom.insertAdjacentHTML('beforeend', dlgBottom('<div class="dlg3-msg">' + esc(T.noNews) + '</div>', 'OK'));
    } else {
      var c = newsTx(news[Math.min(nsel, news.length - 1)]);
      top.insertAdjacentHTML('beforeend', dlgTop(c.title, (c.date ? c.date + '\n\n' : '') + c.body));
      bottom.insertAdjacentHTML('beforeend', dlgBottom('<div class="dlg3-sec">' + esc(T.news) + '</div>' + news.map(function (n, j) {
        return '<button class="pop-row' + (j === nsel ? ' sel' : '') + '" data-nw="' + j + '">' + esc(newsTx(n).title) + '</button>';
      }).join(''), T.back));
    }
    dlgDone();
  }

  // Charts / Recent Arrivals: a dialog over the menu with the lists to pick from
  var choice = '', rowsBack = 'menu';
  function choiceOpts() { return choice === 'charts' ? ['stars', 'updated'] : ['created', 'updated']; }
  function renderChoice() {
    var T = L(), opts = choiceOpts(), i = rsel.choice, ci = cinfoSplit(T.cinfo[choice]);
    var it = home[ha];                         // the menu stays underneath, its tile still picked
    if (!it || it.id !== choice) for (var h = 0; h < home.length; h++) if (home[h].id === choice) { ha = h; hrow = 0; }
    renderHome();
    top.insertAdjacentHTML('beforeend', dlgTop(ci[0] || (choice === 'charts' ? T.charts : T.arrivals), ci[1]));
    bottom.insertAdjacentHTML('beforeend', dlgBottom('<div class="dlg3-sec">' + esc(choice === 'charts' ? T.charts : T.arrivals) + '</div>' + opts.map(function (k, j) {
      return '<button class="pop-row' + (j === i ? ' sel' : '') + '" data-ch="' + j + '">' + esc(T.lists[k]) + '</button>';
    }).join(''), T.back));
    dlgDone();
  }
  function choiceAct(j) { var k = choiceOpts()[j]; closeDlg(function () { openList(k, L().lists[k], sorted(all, k), 'choice'); }); }

  function pages() { return Math.max(1, Math.ceil(list.length / PAGE)); }
  function tiles() {           // the tiles of the current page: [Info] [prev?] titles [next?]
    var t = [];
    if (page === 0 && list.length) t.push({ info: 1 });
    if (page > 0) t.push({ nav: -1 });
    list.slice(page * PAGE, page * PAGE + PAGE).forEach(function (x) { t.push({ x: x }); });
    if (page < pages() - 1) t.push({ nav: 1 });
    return t;
  }
  function openList(key, title, items, backTo) {
    lkey = key; ltitle = title; list = items; lsrc = items.slice(); page = 0; sel = 0; sortOpen = false; listBack = backTo || 'home';
    sortBy = key === 'stars' || key === 'updated' || key === 'created' ? key : key === 'wish' || key === 'hist' || key === 'search' ? '' : 'stars';
    lastX = {}; view = 'list'; if (!items.length) dlgOpen(); render();
  }
  function renderList() {
    var t = tiles(), cs = t[sel] || {}, n = pages();
    if (!t.length) {
      top.innerHTML = sbar() + '<div class="t-body">' + head(ltitle) + '<div class="t-banner empty"></div>' + balance() + '</div>';
      bottom.innerHTML = '<div class="bt"></div>' + dlgBottom('<div class="dlg3-msg">' + esc(lkey === 'wish' ? L().emptyWish : L().emptyHist) + '</div>', 'OK');
      dlgDone();
      return;
    }
    var topInner = turning ? '<div class="t-wait">' + ring() + '</div>' :
      cs.info ? '<div class="t-info"><div class="scan">' + esc(L().cinfo[lkey] || L().cinfo.list) + '</div></div>' :
      cs.nav ? '<div class="t-info"><div class="scan">' + esc(L().tip) + '</div></div>' : banner(cs.x, null);
    top.innerHTML = sbar() + '<div class="t-body">' + head(ltitle) + topInner + balance() + '</div>';
    var h = '<div class="bt">' + (cs.info ? infoCard(null, L().pageOf(page + 1, n)) :
      infoCard(cs.x, cs.nav ? L().page(page + 1 + cs.nav, n) : '')) +
      '<div class="car"><div class="trk" id="trk">';
    t.forEach(function (it, i) {
      var lab = it.info ? L().data : it.nav ? (it.nav < 0 ? L().prev : L().next) : it.x.title;
      h += '<button class="c-tile' + (i === sel ? ' sel' : '') + (it.nav || it.info ? ' nav' : '') + '" data-ci="' + i + '" aria-label="' + esc(lab) + '">' +
        (it.nav || it.info ? '<span>' + esc(lab) + '</span>' : icon(it.x)) + '</button>';
    });
    h += '</div></div>' + backBtn() +
      '<button class="b-sort" data-sort="1">' + esc(L().sort) + '</button>';
    h += '</div>';
    if (sortOpen) {
      h += dlgBottom('<div class="dlg3-sec">' + esc(L().sortT) + '</div>' + ['stars', 'updated', 'name'].map(function (k, i) {
        return '<button class="pop-row' + (i === ssel ? ' sel' : '') + (k === sortBy ? ' cur' : '') + '" data-sortby="' + k + '">' + esc(L().sorts[k]) + '</button>';
      }).join(''), L().back);
      dlgDone();
    }
    bottom.innerHTML = h;
    place('trk', 'list' + page);
  }
  function moveList(step) {
    var t = tiles(); sel = Math.max(0, Math.min(t.length - 1, sel + step)); render();
  }
  function turnPage(dir) {
    page += dir; sel = dir > 0 ? 1 : tiles().length - 2;
    turning = 1; render();
    setTimeout(function () { turning = 0; if (view === 'list') render(); }, 450);
  }
  function pickTile(i) {
    var t = tiles(), it = t[i]; if (!it) return;
    if (i !== sel) { sel = i; render(); return; }
    if (it.info) return;
    if (it.nav) turnPage(it.nav); else openDetail(it.x, 'list');
  }
  function setSort(k) {
    closeDlg(function () { sortBy = k; sortOpen = false; list = sorted(lsrc, k); page = 0; sel = 0; render(); });
  }

  var HOMEI = line('<path d="M12 8v40" stroke-width="7"/><path d="M34 6L20 18l14 12v-8h8a10 10 0 0 1 0 20h-9" stroke-width="6"/>');
  var GRIDI = line('<rect x="12" y="8" width="17" height="17" rx="3"/><rect x="35" y="8" width="17" height="17" rx="3"/><rect x="12" y="31" width="17" height="17" rx="3"/><rect x="35" y="31" width="17" height="17" rx="3"/>');
  function rowsFor(v) {
    var T = L();
    if (v === 'menu') return [
      { id: 'home', t: [T.menuTop], ico: HOMEI }, { id: 'search', t: [T.search], ico: FN.search }, { id: 'wish', t: T.m.wish, ico: FN.wish },
      { id: 'cats', t: T.m.cats, ico: GRIDI }, { id: 'hist', t: T.m.hist, ico: FN.hist }, { id: 'settings', t: T.m.settings, ico: FN.settings }];
    if (v === 'cats') return big.map(function (g, i) {
      return { id: 'big:' + i, t: [bigLabel(g), bigLabel(g) + ' · ' + g.items.length], v: g.items.length, ico: icon(g.items[0], 's') };
    });
    return [
      { id: 'hist', sec: T.secHist, t: T.m.hist, v: prefs.hist.length }, { id: 'wish', t: T.m.wish, v: prefs.wish.length },
      { id: 'lang', sec: T.secSet, t: T.st.lang, v: document.documentElement.lang === 'es' ? 'Español' : 'English' },
      { id: 'fmt', t: T.st.fmt, v: prefs.fmt.toUpperCase() },
      { id: 'anim', t: T.st.anim, v: prefs.anim === 'short' ? T.short : T.full },
      { id: 'zoom', t: T.st.zoom, v: prefs.zoom === 'px' ? T.zpx : T.zfit },
      { id: 'clrh', sec: T.secOther, t: T.st.clrh }, { id: 'clrw', t: T.st.clrw }, { id: 'about', t: T.st.about }];
  }
  // The lower page and the upper screen are one tall sheet: what scrolls off the lower screen carries on, a copy, at
  // the bottom of the upper one.
  function sheet(html, cls) {
    return '<div class="sh ' + (cls || '') + '" id="sh"><div class="sh-p">' + html + '</div></div>';
  }
  function mirror(keepY) {
    var sh = document.getElementById('sh'), body = top.querySelector('.t-body'); if (!sh || !body) return;
    var m = document.createElement('div'); m.className = 'fl ' + sh.className; m.setAttribute('aria-hidden', 'true'); m.inert = true;
    m.innerHTML = sh.innerHTML; body.appendChild(m);
    function sync() { m.style.transform = 'translateY(' + (-sh.scrollTop) + 'px)'; }
    if (keepY) sh.scrollTop = keepY;
    sh.addEventListener('scroll', sync); sync();
  }
  function hint(text, mark) { return '<div class="t-hint"><span>' + esc(text) + '</span></div>' + (mark ? '<div class="t-mark">' + mark + '</div>' : ''); }
  function renderRows() {
    var rows = rowsFor(view), i = rsel[view], r = rows[i], old = document.getElementById('sh'), y = old && old.classList.contains('v-' + view) ? old.scrollTop : 0;
    top.innerHTML = sbar() + '<div class="t-body">' + head(view === 'cats' ? L().m.cats[0] : L().m.settings[0]) + hint(note || (r && view === 'settings' ? r.t[1] : L().pickOpt), view === 'cats' ? GRIDI : FN.settings) + '</div>';
    bottom.innerHTML = '<div class="bt">' + sheet((view === 'cats' ? '<div class="sh-gap"></div>' : '') + rows.map(function (row, k) {
      return (row.sec ? '<div class="sec">' + esc(row.sec) + '</div>' : '') + '<button class="row2' + (row.ico ? ' ic' : '') + (k === i ? ' sel' : '') + '" data-row="' + k + '">' + (row.ico || '') + '<b>' + esc(row.t[0]) + '</b>' +
        (row.v !== undefined && row.v !== '' ? '<small>' + esc(row.v) + '</small>' : '') + '</button>';
    }).join(''), 'v-' + view) + menuTab() + backBtn() + '</div>';
    mirror(y);
  }
  function renderAbout() {
    top.innerHTML = sbar() + '<div class="t-body">' + head(L().st.about[0]) + '<div class="t-tip panel">' + esc(L().about) + '</div>' + '</div>';
    bottom.innerHTML = '<div class="bt"><div class="list"><div class="about panel">Universal-DB · <a href="https://db.universal-team.net/" target="_blank" rel="noopener">db.universal-team.net</a><br>' +
      'eShop-U · <a href="https://github.com/eithancrea-true/eshop-u" target="_blank" rel="noopener">GitHub</a><br>' + esc(L().bal(all.length)) + '</div></div>' + backBtn() + '</div>';
  }
  function act(id) {
    note = '';
    if (id === 'search') return openSearch();
    else if (id === 'home') { view = 'home'; }
    else if (id === 'cats' || id === 'settings') { rowsBack = 'home'; rsel[id] = -1; view = id; }
    else if (id === 'wish') return openList('wish', L().m.wish[0], prefs.wish.map(bySlug).filter(Boolean), 'home');
    else if (id === 'hist') return openList('hist', L().m.hist[0], prefs.hist.map(function (h) { return bySlug(h.s); }).filter(Boolean), view === 'settings' ? 'settings' : 'home');
    else if (id.indexOf('big:') === 0) return openBig(+id.slice(4), 'cats');
    else if (id === 'lang') {
      var l = document.documentElement.lang === 'es' ? 'en' : 'es';
      try { localStorage.setItem('eshopu.site_lang', l); } catch (e) {}
      document.documentElement.lang = l; return;             // the language watcher redraws
    }
    else if (id === 'fmt') { prefs.fmt = prefs.fmt === 'cia' ? '3dsx' : 'cia'; savePrefs(); }
    else if (id === 'anim') { prefs.anim = prefs.anim === 'full' ? 'short' : 'full'; savePrefs(); }
    else if (id === 'zoom') { prefs.zoom = prefs.zoom === 'px' ? 'fit' : 'px'; savePrefs(); fit(); }
    else if (id === 'clrh') { prefs.hist = []; savePrefs(); note = L().cleared; }
    else if (id === 'clrw') { prefs.wish = []; savePrefs(); note = L().cleared; }
    else if (id === 'about') view = 'about';
    render();
  }

  var sCat = '', sKind = '';
  var pickF = '';
  function openSearch() { query = ''; sCat = ''; sKind = ''; pickF = ''; view = 'search'; bottom.innerHTML = ''; render(); }
  function searchHits() {
    var q = query.toLowerCase().trim();
    return sorted(all.filter(function (y) {
      if (sCat && y.cats.indexOf(sCat) < 0) return false;
      if (sKind && !y.files.some(function (f) { return f.kind === sKind; })) return false;
      return !q || (y.title + ' ' + y.author + ' ' + y.cats.join(' ') + ' ' + y.desc).toLowerCase().indexOf(q) >= 0;
    }), 'stars');
  }
  function renderSearch() {
    var T = L(), hits = searchHits(), cat = sCat ? T.c[sCat] : T.all, kind = sKind ? sKind.toUpperCase() : T.all;
    top.innerHTML = sbar() + '<div class="t-body">' + head(T.filt) + '<div class="sf-t">' + esc(T.filtT) + '</div><div class="sf-tb">' +
      [[T.word, query], [T.sCat, cat], [T.sKind, kind], [T.apps.replace(':', ''), hits.length]].map(function (r) { return '<div><span>' + esc(r[0]) + '</span><b>' + esc(r[1]) + '</b></div>'; }).join('') + '</div></div>';
    if (!document.getElementById('q')) {
      bottom.innerHTML = '<div class="bt"><div class="sf"><label>' + esc(T.word) + '</label><input id="q" type="search" autocomplete="off" placeholder="' + esc(T.find) + '">' +
        '<label>' + esc(T.sCat) + '</label><button class="sf-b" data-pf="cat" id="sfc"></button><label>' + esc(T.sKind) + '</label><button class="sf-b" data-pf="kind" id="sfk"></button>' +
        '<hr><button class="sf-x" data-clr="1">' + esc(T.clearF) + '</button></div><div class="sf-bar"></div>' + backBtn() + '<button class="sf-go" data-go="1" id="sgo"></button></div>';
      var q = document.getElementById('q'); q.value = query; if (!pickF && view === 'search') q.focus();
    }
    document.getElementById('sfc').textContent = cat; document.getElementById('sfk').textContent = kind;
    var go = document.getElementById('sgo'); go.textContent = T.apply; go.disabled = !hits.length;
    var w = bottom.querySelector('.dlg3-wrap'); if (w) w.parentNode.removeChild(w);
    if (pickF) {
      var isC = pickF === 'cat';
      bottom.insertAdjacentHTML('beforeend', dlgBottom('<div class="dlg3-sec">' + esc(isC ? T.sCat : T.sKind) + '</div>' + (isC ? [''].concat(CATS) : ['', 'cia', '3dsx', '3gx']).map(function (k) {
        return '<button class="pop-row' + (k === (isC ? sCat : sKind) ? ' cur' : '') + '" data-' + (isC ? 'sc' : 'sk') + '="' + k + '">' + esc(!k ? T.all : isC ? T.c[k] : k.toUpperCase()) + '</button>';
      }).join(''), T.back));
      dlgDone();
    }
  }
  function runSearch() { visit('search'); var hits = searchHits(); if (hits.length) openList('search', L().results(hits.length), hits, 'search'); }

  function openDetail(x, origin) { if (!x) return; if (x !== cur) visit('title', x); cur = x; from = origin; fsel = 0; dexp = false; qrOn = false; view = 'detail'; render(); }
  var dexp = false, qrOn = false;
  function renderDetail() {
    var x = cur, T = L(), fs = filesOf(x), old = document.getElementById('sh'), y = old && old.dataset.s === x.slug ? old.scrollTop : 0;
    var cat = x.cats.map(function (c) { return T.c1[c] || c; }).slice(0, 2).join(' · ');
    var kinds = x.files.map(function (f) { return (f.inner || f.kind).toUpperCase(); }).filter(function (k, i, a) { return a.indexOf(k) === i; }).join(' / ');
    function kv(k, v) { return v ? '<div class="dc-k"><span>' + esc(k) + '</span><b>' + esc(v) + '</b></div>' : ''; }
    top.innerHTML = sbar() + '<div class="t-body dt-top"><div class="dt-ttl"><span>' + esc(x.title) + '</span></div><div class="dt-cv">' + icon(x, 'big') + '</div>' +
      '<div class="dt-r a"><b><i class="st">★</i> ' + (x.own ? 'eShop-U' : esc(stars(x.stars)) + ' <small>' + esc(T.gh) + '</small>') + '</b><small>' + esc(x.author) + '</small></div>' +
      '<div class="dt-r b">' + esc(T.platf) + '</div><div class="dt-r c"><span>' + esc(T.rel) + '</span><span>' + esc(relYMD(x.created || x.updated)) + '</span></div>' + balance() + '</div>';
    var on = prefs.wish.indexOf(x.slug) >= 0;
    bottom.innerHTML = '<div class="bt dt2">' + sheet('<div class="dc-desc' + (dexp ? '' : ' clamp') + '">' + esc(x.long) + '</div><button class="dc-exp" data-exp="1" aria-label="+"></button><hr>' +
        (x.eshop ? '<button class="dc-btn qr" data-qr="1">' + QRI + esc(T.qr) + '</button>' : '') +
        '<div class="sec">' + esc(T.data) + '</div>' + kv(T.publisher, x.author) + kv(T.genre, cat) + kv(T.files, kinds) + kv(T.upd, x.updated ? relYMD(x.updated) : '') + kv(T.ver, x.version) + kv(T.lic, x.license) +
        (x.page || x.source ? '<div class="sec">' + esc(T.links) + '</div>' + (x.page ? '<a class="dc-btn" href="' + esc(x.page) + '" target="_blank" rel="noopener">' + esc(T.author) + '</a>' : '') +
          (x.source ? '<a class="dc-btn" href="' + esc(x.source) + '" target="_blank" rel="noopener">' + esc(T.source) + '</a>' : '') : ''), 'dc') + menuTab() + backBtn() +
      (fs.length ? '<button class="dc-go" data-proceed="1">' + esc(T.proceed) + '</button>' : '<button class="dc-go off" disabled>' + esc(T.unavail) + '</button>') +
      '<button class="dc-wish' + (on ? ' on' : '') + '" data-wish="1" title="' + esc(on ? T.wishDel : T.wishAdd) + '" aria-label="' + esc(on ? T.wishDel : T.wishAdd) + '">' + FN.wish + '</button></div>';
    var sh = document.getElementById('sh'), de = sh.querySelector('.dc-desc'); sh.dataset.s = x.slug;
    if (dexp || de.scrollHeight <= de.clientHeight + 2) sh.querySelector('.dc-exp').style.display = 'none';
    mirror(y);
    if (qrOn && x.eshop) {      // what the console's store reads with "Scan QR Code"
      top.insertAdjacentHTML('beforeend', dlgWrap('<div class="qr3">' + window.EshopQR.svg('ESHOP://' + x.eshop) + '<div>' + icon(x) + '<b>' + esc(x.title) + '</b></div></div>'));
      bottom.insertAdjacentHTML('beforeend', dlgBottom('<div class="dlg3-msg">' + esc(T.qrHow).replace(/\n/g, '<br>') + '</div>', T.close));
      dlgDone();
    }
  }
  var QRI = '<svg viewBox="0 0 16 16"><path fill="#ff8a2a" fill-rule="evenodd" d="M1 1h6v6H1zm1.500 1.500v3h3v-3zM9 1h6v6H9zm1.500 1.500v3h3v-3zM1 9h6v6H1zm1.500 1.500v3h3v-3zM9 9h2v2H9zm4 0h2v2h-2zm-2 2h2v2h-2zm-2 2h2v2H9zm4 0h2v2h-2z"/></svg>';

  // ---------- download, like the console: confirm -> Thank you! -> Downloading Software -> complete ----------
  function bagHtml(cls, id) { return '<div class="bag ' + cls + '"' + (id ? ' id="' + id + '"' : '') + '><i class="h"></i><i class="b"></i><i class="m"></i><i class="f1"></i><i class="f2"></i></div>'; }
  function proceed() {
    var f = filesOf(cur)[0]; if (!f) return;
    dl = { x: cur, f: f, n: f.size ? nblocks(f.size) : 48 }; view = 'dlconf'; render();
  }
  // ---------- the real download, in the background while the animation plays ----------
  // The file hosts send no CORS headers, so it comes through the eShop-U worker, which passes on only
  // Universal-DB's own download links (the store's own programs come straight from this site). When it's done, Save File hands over the file at once; if anything
  // fails (or the file is huge, or the browser is too old), Save File is the plain link to the author's file.
  var DLPROXY = 'https://api.nshop-u.com/dl?u=', BGMAX = 256 * 1048576;
  function bgFetch(d) {
    if (!window.fetch || !window.Blob || !window.URL || !URL.createObjectURL || (d.f.size && d.f.size > BGMAX)) return;
    var ac = window.AbortController ? new AbortController() : null, b = { state: 'loading', got: 0, total: d.f.size || 0, ac: ac };
    d.bg = b;
    fetch(d.f.own ? d.f.url : DLPROXY + encodeURIComponent(d.f.url), ac ? { signal: ac.signal } : {}).then(function (r) {
      if (!r.ok) throw new Error(r.status);
      b.total = +r.headers.get('Content-Length') || b.total;
      // the catalogue had no size: use the real one, if the first row hasn't started yet
      if (!d.f.size && b.total && d === dl && view === 'download' && d.stage === 0 && d.t0 && performance.now() - d.t0 < d.intro * 800) {
        d.n = nblocks(b.total); pieces(d);
      }
      if (!r.body || !r.body.getReader) return r.blob();
      var rd = r.body.getReader(), parts = [];
      function pump() {
        return rd.read().then(function (x) {
          if (x.done) return new Blob(parts, { type: 'application/octet-stream' });
          parts.push(x.value); b.got += x.value.length; bgShow(d); return pump();
        });
      }
      return pump();
    }).then(function (blob) {
      b.url = URL.createObjectURL(blob); b.state = 'ready'; bgShow(d);
      if (b.want) saveNow(d);
    }).catch(function () {
      if (b.state === 'gone') return;
      b.state = 'failed'; bgShow(d);
      if (b.want) location.href = d.f.url;
    });
  }
  function bgShow(d) {           // point Save File at the downloaded file (it shows no progress: it just works)
    if (d !== dl || !d.bg) return;
    var b = d.bg, s = document.getElementById('save');
    if (s) s.href = b.state === 'ready' ? b.url : d.f.url;
  }
  function saveNow(d) {
    var a = document.createElement('a'); a.href = d.bg.url; a.download = d.f.name; a.style.display = 'none';
    document.body.appendChild(a); a.click(); setTimeout(function () { if (a.parentNode) a.parentNode.removeChild(a); }, 0);
  }
  function dropDl() {            // leaving the download: stop the transfer and free the file
    var b = dl && dl.bg; if (!b) return;
    if (b.state === 'loading' && b.ac) { b.state = 'gone'; b.ac.abort(); }
    if (b.url) setTimeout(function () { URL.revokeObjectURL(b.url); }, 60000);
  }
  function later() {
    dropDl();
    var x = dl ? dl.x : cur;
    if (prefs.wish.indexOf(x.slug) < 0) { prefs.wish.unshift(x.slug); savePrefs(); }
    dl = null; cur = x; view = 'detail'; render(); toast(L().laterMsg);
  }
  function toast(msg) {
    var t = document.createElement('div'); t.className = 'toast'; t.textContent = msg; bottom.appendChild(t);
    setTimeout(function () { if (t.parentNode) t.parentNode.removeChild(t); }, 2200);
  }
  function renderConf() {
    var T = L(), x = dl.x, f = dl.f, $ = '$0.00';
    top.innerHTML = sbar() + '<div class="t-body">' + head(T.dlHead) + '<div class="t-read">' + esc(T.readLower) + '</div></div>';
    function two(a) { return '<div class="cf-kv o"><span>' + esc(a) + '</span><b>' + $ + '</b></div>'; }
    bottom.innerHTML = '<div class="bt">' + sheet('<div class="cf-p">' + esc(T.platf) + '</div><div class="cf-sw">' + icon(x) + '<b>' + esc(x.title) + '<small>' + esc(f.name) + '</small></b></div>' +
      '<div class="cf-kv o"><span>' + esc(T.blocksReq) + '</span><b>' + esc(dl.n) + '</b></div><div class="cf-ln"></div>' +
      '<div class="sec">' + esc(T.funds) + '</div>' +
      '<div class="cf-l">' + esc(T.curBal) + '</div><div class="cf-r">' + $ + '</div><div class="cf-ln"></div>' + two(T.price) + two(T.tax) + two(T.total) +
      '<div class="cf-ln"></div><div class="cf-l">' + esc(T.balAfter) + '</div><div class="cf-r">' + $ + '</div>', 'cf') +
      '<div class="act2"><button class="cf-b" data-back="1">' + esc(T.cancel) + '</button><button class="cf-b blue" data-dlfree="1">' + esc(T.freeDl) + '</button></div></div>';
    mirror(0);
  }
  function renderThanks() {
    var T = L();
    top.innerHTML = sbar() + '<div class="t-body">' + head(T.dlHead) + '<div class="ty"><div class="ty-bub">' + esc(T.thanks) + '</div><div class="eu-m">' + MASCOT + '</div></div></div>';
    thanksBottom();
  }
  function thanksBottom() {           // only the lower screen changes, so the bubble and the mascot keep animating
    var T = L();
    bottom.innerHTML = '<div class="bt"><div class="ty-txt">' + esc(dl.about ? T.aboutLaterTxt : T.nowLater) + '</div>' +
      '<div class="ty-act"><button class="cf-b" data-dllater="1">' + esc(T.dlLater) + '</button><button class="cf-b" data-dlnow="1">' + esc(T.dlNow) + '</button></div>' +
      '<button class="cf-b ty-about" data-dlabout="1">' + esc(T.aboutLater) + '</button></div>';
  }
  function renderDone() {
    var T = L(), f = dl.f, n = dl.n + ' ' + (dl.n === 1 ? T.blocks1 : T.blocksN);
    if (dl.rc) {               // the receipt
      top.innerHTML = sbar() + '<div class="t-body">' + head(T.doneHead) + '<div class="t-read">' + esc(T.readLower) + '</div></div>';
      bottom.innerHTML = '<div class="bt">' + sheet('<div class="sec">' + esc(T.receiptT) + '</div>' +
        [[T.software, dl.x.title], [T.publisher, dl.x.author], [T.files, f.name], [T.blocksReq.replace('\n', ' '), dl.n], [T.total, '$0.00']].map(function (r) {
          return '<div class="rc"><b>' + esc(r[0]) + '</b><span>' + esc(r[1]) + '</span></div>';
        }).join(''), 'rcs') + backBtn() + '</div>';
      mirror(0); return;
    }
    top.innerHTML = sbar() + '<div class="t-body">' + head(T.doneHead) + '<div class="done-bub">' + esc(T.doneBub) + '</div></div>';
    bottom.innerHTML = '<div class="bt"><div class="dn"><div>' + esc(T.doneTxt) + '</div><div class="dn-f">' + esc(f.name + ' · ' + n) + '</div>' +
      '<a class="cf-b blue" href="' + esc(f.url) + '" download="' + esc(f.name) + '" rel="noopener" id="save">' + esc(T.save) + '</a></div>' +
      '<div class="act2 e"><button class="cf-b" data-dlrc="1">' + esc(T.receipt) + '</button><button class="cf-b pl" data-dldone="1">' + esc(T.cont) + '</button></div></div>';
    bgShow(dl);
    document.getElementById('save').addEventListener('click', function (e) {     // still arriving: save it the moment it's done
      var b = dl && dl.bg; if (!b || b.state !== 'loading') return;
      e.preventDefault(); b.want = true;
    });
  }
  // the eShop-U bag (the logo: gradient bag, handle and white U) as a little mascot; the U is its smile
  var EUG = '<linearGradient id="eug" gradientUnits="userSpaceOnUse" x1="44" y1="20" x2="212" y2="248"><stop offset="0" stop-color="#FFA41B"/><stop offset=".55" stop-color="#F2506E"/><stop offset="1" stop-color="#7C3AED"/></linearGradient>';
  var BAGP = 'M70 70H186Q200 70 202 84L212 180Q213 196 197 196H59Q43 196 44 180L54 84Q56 70 70 70Z';
  // the logo's bag with feet; the U's two white strokes (without its bottom) are its eyes, and they blink
  var MASCOT = '<svg viewBox="0 0 256 250" aria-hidden="true"><defs>' + EUG + '</defs>' +
    '<ellipse cx="84" cy="221" rx="26" ry="14" fill="#7C3AED"/><ellipse cx="172" cy="221" rx="26" ry="14" fill="#7C3AED"/>' +
    '<path d="M92 86V62A36 36 0 0 1 164 62V86" fill="none" stroke="url(#eug)" stroke-width="16"/>' +
    '<path d="' + BAGP + '" fill="url(#eug)"/>' +
    '<g class="eu-eyes"><path d="M100 112V156M156 112V156" stroke="#fff" stroke-width="22" stroke-linecap="round"/></g></svg>';
  var BOW = '<svg viewBox="0 0 64 36" aria-hidden="true"><g fill="#fff" stroke="#F2506E" stroke-width="3" stroke-linejoin="round">' +
    '<path d="M32 21C22 4 5 2 6 15c1 10 16 11 26 6z"/><path d="M32 21C42 4 59 2 58 15c-1 10-16 11-26 6z"/><circle cx="32" cy="21" r="6.5"/></g></svg>';

  // Downloading Software in real 3D (CSS 3D transforms): a camera over an orange world with a floor, a rail whose pins
  // carry rows of four gummy cubes, and the title's open box; each gummy drops in as it passes over the box,
  // the box fills from the bottom with the eShop-U gradient, and when it is full it becomes a gift
  var GUM = ['#FFA41B', '#F2506E', '#7C3AED', '#FF6F3C', '#E0459A', '#9B5CF6', '#FFC247', '#3FB6F0'];
  var VEL = 180, SP = 40, ENTER = .75, PAUSE = .3, GRAV = 1100, RAILY = -124, HANGY = -104, BOXTOP = -72, GAP = .45, EDGE = 250;
  var SHAPES = ['cube', 'ball', 'heart', 'star'];
  var SHP = {
    heart: '<path d="M10 17.2C4.6 13 2 10.2 2 6.9 2 4.3 4 2.6 6.2 2.6c1.6 0 2.9.9 3.8 2.2.9-1.3 2.2-2.2 3.8-2.2 2.2 0 4.2 1.7 4.2 4.3 0 3.3-2.6 6.1-8 10.3z"/>',
    star: '<path d="M10 2.6l2.3 4.7 5.1.7-3.7 3.6.9 5.1L10 14.3l-4.6 2.4.9-5.1L2.6 8l5.1-.7z"/>'
  };
  function gumHtml(k) {
    if (ATLAS) return '<i class="spr"></i>';
    if (k === 'cube') return cubeFaces('gf');
    if (k === 'ball') return '<i class="gb"></i>';
    var svg = '<svg viewBox="0 0 20 20">' + SHP[k] + '</svg>', h = '';
    for (var z = -4; z <= 4; z += 2) h += '<i class="gl' + (z === 4 ? ' fr' : z === -4 ? ' bk' : '') + '" style="transform:translateZ(' + z + 'px)">' + svg + '</i>';
    return h;
  }
  function bowLayers(cls) {
    var h = '';
    for (var z = -3; z <= 3; z += 1.5) h += '<i class="bl' + cls + (z === 3 ? ' fr' : '') + '" style="--z:' + z + 'px">' + BOW + '</i>';
    return h;
  }
  // jelly pieces drawn by a real fragment shader (WebGL): each shape is a signed distance field, ray-marched and lit with
  // a sharp specular glint, a Fresnel rim, wrap-around diffuse and light glowing through the bottom; rendered once into a
  // sprite atlas (rows: shape x colour, columns: AF turns around the vertical axis) and used as camera-facing sprites
  var ATLAS = null, ATLAS_TRIED = false, AF = 16, AC = 64, AS = 34;
  function gumAtlas() {
    if (ATLAS_TRIED) return; ATLAS_TRIED = true;
    try {
      var rows = SHAPES.length * GUM.length, cv = document.createElement('canvas');
      cv.width = AF * AC; cv.height = rows * AC;
      var gl = cv.getContext('webgl', { preserveDrawingBuffer: true, premultipliedAlpha: true, antialias: false });
      if (!gl) return;
      var vs = 'attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}';
      var fs = [
        'precision highp float;uniform float H;uniform vec3 C[8];',
        'float d2(vec2 a){return dot(a,a);}',
        'float heart(vec2 p){p.x=abs(p.x);if(p.y+p.x>1.)return sqrt(d2(p-vec2(.25,.75)))-.35355339;return sqrt(min(d2(p-vec2(0.,1.)),d2(p-.5*max(p.x+p.y,0.))))*sign(p.x-p.y);}',
        'float star(vec2 p,float r,float rf){vec2 k1=vec2(.809016994,-.587785252),k2=vec2(-k1.x,k1.y);p.x=abs(p.x);p-=2.*max(dot(k1,p),0.)*k1;p-=2.*max(dot(k2,p),0.)*k2;p.x=abs(p.x);p.y-=r;vec2 ba=rf*vec2(-k1.y,k1.x)-vec2(0.,1.);float h=clamp(dot(p,ba)/dot(ba,ba),0.,r);return length(p-ba*h)*sign(p.y*ba.x-p.x*ba.y);}',
        'float ex(float d,float z,float h){vec2 w=vec2(d,abs(z)-h);return min(max(w.x,w.y),0.)+length(max(w,0.));}',
        'float S;',
        'float map(vec3 p){',
        ' if(S<.5){vec3 q=abs(p)-vec3(.26);return length(max(q,0.))+min(max(q.x,max(q.y,q.z)),0.)-.42;}',
        ' if(S<1.5)return length(p)-.66;',
        ' if(S<2.5){float s=.9;float d=heart(p.xy/s+vec2(0.,.58))*s;return ex(d+.16,p.z,.2)-.16;}',
        ' float d=star(p.xy+vec2(0.,.04),.88,.52);return ex(d+.15,p.z,.18)-.15;}',
        'vec3 nor(vec3 p){vec2 e=vec2(.002,0.);return normalize(vec3(map(p+e.xyy)-map(p-e.xyy),map(p+e.yxy)-map(p-e.yxy),map(p+e.yyx)-map(p-e.yyx)));}',
        'void main(){',
        ' vec2 fc=gl_FragCoord.xy;float col=floor(fc.x/' + AC + '.),row=floor((H-fc.y)/' + AC + '.);',
        ' S=floor(row/8.);float ci=mod(row,8.);vec3 c=C[0];',
        ' for(int i=0;i<8;i++){if(float(i)==ci)c=C[i];}',
        ' vec2 uv=(mod(fc,' + AC + '.)/' + AC + '.)*2.-1.;',
        ' float a=col/' + AF + '.*6.2831853,ca=cos(a),sa=sin(a),pt=.2,cp=cos(pt),spp=sin(pt);',
        ' vec3 ro=vec3(uv*1.12,3.),rd=vec3(0.,0.,-1.);',
        ' ro=vec3(ro.x,ro.y*cp-ro.z*spp,ro.y*spp+ro.z*cp);rd=vec3(rd.x,rd.y*cp-rd.z*spp,rd.y*spp+rd.z*cp);',
        ' mat3 R=mat3(ca,0.,sa,0.,1.,0.,-sa,0.,ca);vec3 o=R*ro,dd=R*rd;',
        ' float t=0.,dm=9.;bool hit=false;',
        ' for(int i=0;i<64;i++){float d=map(o+dd*t);dm=min(dm,d);if(d<.001){hit=true;break;}t+=d;if(t>6.)break;}',
        ' if(!hit){float al=1.-smoothstep(0.,.03,dm);gl_FragColor=vec4(mix(c,vec3(1.),.4)*al*.4,al*.4);return;}',
        ' vec3 p=o+dd*t,n=transpose3(R)*nor(p);',
        '}'
      ].join('\n');
      // GLSL ES 1.0 has no transpose(): rotate the normal back by hand
      fs = fs.replace(' vec3 p=o+dd*t,n=transpose3(R)*nor(p);\n}', [
        ' vec3 p=o+dd*t,nn=nor(p),n=vec3(ca*nn.x+sa*nn.z,nn.y,-sa*nn.x+ca*nn.z);',
        ' n=vec3(n.x,n.y*cp+n.z*spp,-n.y*spp+n.z*cp);',
        ' vec3 v=vec3(0.,0.,1.),L=normalize(vec3(-.55,.65,.55)),Hh=normalize(L+v);',
        ' float dif=max(dot(n,L),0.)*.25+.75,nh=max(dot(n,Hh),0.),fr=pow(1.-max(dot(n,v),0.),1.6);',
        // jelly as in the footage: light passes through toward the lower left (pastel, almost white),
        // the colour deepens toward the upper right, soft light edges, a round white glint at the upper left
        ' vec3 deep=c*.86,pas=mix(c,vec3(1.),.62);',
        ' float sub=smoothstep(-.35,.85,-uv.x*.55-uv.y*.85);',
        ' vec3 k=mix(c,deep,smoothstep(.0,.9,uv.x*.7+uv.y*.5)*.55)*dif;',
        ' k=mix(k,pas,sub*.72);',
        ' k=mix(k,pas,fr*.45);',
        ' k=mix(k,mix(c,vec3(1.),.3),smoothstep(.5,.95,dot(n,Hh))*.25);',
        ' float g=length((uv-vec2(-.3,.3))*vec2(1.,1.1));',
        ' k=mix(k,vec3(1.),smoothstep(.12,.055,g)*.97+smoothstep(.28,.1,g)*.14);',
        ' gl_FragColor=vec4(clamp(k,0.,1.)*.96,.96);',
        '}'].join('\n'));
      function sh(type, src) { var o = gl.createShader(type); gl.shaderSource(o, src); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(o)); return o; }
      var pr = gl.createProgram();
      gl.attachShader(pr, sh(gl.VERTEX_SHADER, vs)); gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, fs)); gl.linkProgram(pr);
      if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(pr));
      gl.useProgram(pr);
      var bf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, bf);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]), gl.STATIC_DRAW);
      var lp = gl.getAttribLocation(pr, 'p'); gl.enableVertexAttribArray(lp); gl.vertexAttribPointer(lp, 2, gl.FLOAT, false, 0, 0);
      gl.uniform1f(gl.getUniformLocation(pr, 'H'), cv.height);
      var cols = [];
      GUM.forEach(function (h) { cols.push(parseInt(h.substr(1, 2), 16) / 255, parseInt(h.substr(3, 2), 16) / 255, parseInt(h.substr(5, 2), 16) / 255); });
      gl.uniform3fv(gl.getUniformLocation(pr, 'C'), new Float32Array(cols));
      gl.viewport(0, 0, cv.width, cv.height); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
      gl.drawArrays(gl.TRIANGLES, 0, 6);
      var url = cv.toDataURL('image/png'), st = document.createElement('style');
      st.textContent = '.gq .spr{position:absolute;display:block;left:' + (-AS / 2) + 'px;top:' + (-AS / 2) + 'px;width:' + AS + 'px;height:' + AS + 'px;' +
        'background:url(' + url + ') 0 0/' + (AF * AS) + 'px ' + (rows * AS) + 'px no-repeat}';
      document.head.appendChild(st);
      ATLAS = url;
      var lose = gl.getExtension('WEBGL_lose_context'); if (lose) lose.loseContext();
    } catch (e) { ATLAS = null; if (window.console) console.warn('gummy shader unavailable:', e.message); }
  }
  function cubeFaces(cls, inner) {
    return ['f', 'b', 'l', 'r', 't', 'd'].map(function (k) { return '<i class="' + cls + ' ' + k + '">' + ((inner || {})[k] || '') + '</i>'; }).join('');
  }
  // how many pieces drop into the box: one more each time the size grows by about a quarter (3 for a tiny
  // file, ~10 for 5 MB, ~16 for 25 MB, ~29 for 500 MB); rows of 4, the last one with 1-4
  function pieces(d) {
    var short = prefs.anim === 'short', P = Math.round(2 + 3 * Math.log(1 + d.n / 8) / Math.LN2);
    P = Math.max(short ? 1 : 3, Math.min(48, short ? Math.ceil(P / 3) : P));
    d.G = Math.ceil(P / 4); d.N = P;
    d.cnt = []; for (var r0 = 0; r0 < d.G; r0++) d.cnt.push(Math.min(4, P - r0 * 4));
    d.gd = ENTER + PAUSE + 3 * SP / VEL + (EDGE + 40) / VEL;
    d.tF = d.intro + (d.G - 1) * (d.gd + GAP) + ENTER + PAUSE + 3 * SP / VEL + .9;
    d.cols = []; d.shp = [];
    for (var g = 0; g < d.G; g++) { var c = [], q = []; for (var j = 0; j < 4; j++) { c.push(Math.floor(Math.random() * GUM.length)); q.push(SHAPES[Math.floor(Math.random() * SHAPES.length)]); } d.cols.push(c); d.shp.push(q); }
  }
  function startDownload() {
    visit('download', cur);
    dl.intro = prefs.anim === 'short' ? 1.1 : 2; dl.got = 0; dl.fill = 0; dl.bump = -9; dl.stage = 0; dl.cg = -1;
    pieces(dl);
    bgFetch(dl);
    dl.still = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
    gumAtlas();
    view = 'download'; render();
    dl.t0 = dl.last = performance.now(); requestAnimationFrame(anim);
  }

  function renderDownload() {
    var T = L(), x = dl.x, hk = '', gm = '';
    for (var j = 0; j < 4; j++) { hk += '<i class="hk3"></i>'; gm += '<b class="gq"></b>'; }
    var side = '<i class="fill"></i><i class="rib"></i><i class="rib h"></i><i class="flash"></i>';
    top.innerHTML = sbar() + '<div class="dl3"><div class="dl3-head">' + esc(T.dling) + '</div>' +
      '<div class="d3"><div class="d3-w" id="d3w"><i class="d3-floor"></i><i class="d3-rail"></i>' + hk + gm +
        '<b class="d3-bag" id="dlbag">' + MASCOT + '</b>' +
        '<b class="cube" id="dlbox">' + cubeFaces('cf', {
          f: '<i class="fill"></i>' + icon(x) + '<i class="shine"></i><i class="rib"></i><i class="rib h"></i><i class="flash"></i>', l: side, r: side, b: '<i class="rib"></i><i class="rib h"></i>',
          t: '<i class="rib"></i><i class="rib h"></i>' }) +
          '<i class="cf s" id="dlsurf"></i><b class="d3-bow" id="dlbow"><i class="bw">' + bowLayers('') + '<i class="kn"></i></i></b></b>' +
      '</div></div><div class="dl3-name">' + esc(x.title) + '</div></div>';
    bottom.innerHTML = '<div class="bt"><div class="dlb"><div class="dlb-dest">' + esc(T.dest) + '</div><div class="dlb-msg">' + esc(T.downloading) + '\n' + esc(T.warn) + '</div>' +
      '<button class="cf-b" data-dllater="1">' + esc(T.dlLater) + '</button></div></div>';
    var box = document.getElementById('dlbox');
    dl.el = { hk: top.querySelectorAll('.hk3'), gm: top.querySelectorAll('.gq'), bag: document.getElementById('dlbag'), box: box,
      fills: box.querySelectorAll('.fill'), surf: document.getElementById('dlsurf'), bow: document.getElementById('dlbow'), w: document.getElementById('d3w') };
  }
  function anim(now) {
    if (!dl || view !== 'download' || !dl.el) return;
    var t = (now - dl.t0) / 1000, dt = Math.min(.05, (now - dl.last) / 1000), el = dl.el, j;
    // the box is full but the file is still coming: hold here, the pieces in, until it has arrived
    if (t >= dl.tF && dl.stage < 1 && dl.bg && dl.bg.state === 'loading') { dl.t0 += now - dl.last; t = (now - dl.t0) / 1000; }
    dl.last = now;
    // the camera sways a little so the depth shows
    var yaw = 0;
    // starts on a diagonal from the side and from a little higher, then turns slowly and smoothly to face the box
    var pitch = -5;
    if (!dl.still) {
      var CAM = dl.intro, e0 = Math.min(1, t / CAM), sm = e0 * e0 * e0 * (e0 * (e0 * 6 - 15) + 10);
      yaw = 38 * (1 - sm) + 3 * (1 - Math.cos(Math.max(0, t - CAM) * 0.6)) / 2;
      pitch = -5 - 13 * (1 - sm);
    }
    var ck = t >= dl.intro && dl.stage < 1 ? camKeys : {}, ease = Math.min(1, dt * 4);
    dl.cx = (dl.cx || 0) + (((ck.a ? 1 : 0) - (ck.d ? 1 : 0)) * 14 - (dl.cx || 0)) * ease;
    dl.cy = (dl.cy || 0) + (((ck.s ? 1 : 0) - (ck.w ? 1 : 0)) * 9 - (dl.cy || 0)) * ease;
    yaw += dl.cx; pitch += dl.cy;
    el.w.style.transform = 'rotateX(' + pitch.toFixed(2) + 'deg) rotateY(' + yaw.toFixed(2) + 'deg)';
    var face = 'rotateY(' + (-yaw).toFixed(2) + 'deg)';          // things drawn flat turn back to the camera
    // the bag waits next to the box, hops, then jumps in
    var bag = el.bag, it = dl.intro;
    if (t < it) {
      var bx = -64, by = 0, s = 1;
      if (t < .25) s = Math.max(.05, t / .25);
      else if (t < it - .6) by = -Math.abs(Math.sin((t - .25) * Math.PI * 2.4)) * 8;
      else { var u0 = (t - (it - .6)) / .6; bx = -64 + 64 * u0; by = -34 * u0 - 100 * Math.sin(Math.PI * u0); }
      bag.style.display = 'block';
      bag.style.transform = 'translate3d(' + bx.toFixed(1) + 'px,' + by.toFixed(1) + 'px,6px) ' + face + ' scale(' + s.toFixed(3) + ')';
    } else bag.style.display = 'none';
    // which row of gummies is on the rail now
    var got = 0, g = -1, u = 0, tg = t - it;
    for (var k = 0; k < dl.G; k++) { var uu = tg - k * (dl.gd + GAP); if (uu >= 0 && uu <= dl.gd) { g = k; u = uu; } if (uu > dl.gd) got += dl.cnt[k]; }
    for (j = 0; j < 4; j++) { el.hk[j].style.display = 'none'; el.gm[j].style.display = 'none'; }
    if (g >= 0) {
      if (dl.cg !== g) { dl.cg = g; for (j = 0; j < 4; j++) { el.gm[j].style.setProperty('--c', GUM[dl.cols[g][j]]); el.gm[j].dataset.row = SHAPES.indexOf(dl.shp[g][j]) * GUM.length + dl.cols[g][j]; el.gm[j].className = 'gq ' + dl.shp[g][j]; el.gm[j].innerHTML = gumHtml(dl.shp[g][j]); } }
      var d = g % 2 ? -1 : 1, r;
      if (u < ENTER) { var e = 1 - Math.pow(1 - u / ENTER, 3), st = -d * EDGE; r = st * (1 - e); }
      else if (u < ENTER + PAUSE) r = 0;
      else r = d * VEL * (u - ENTER - PAUSE);
      if (dl.pg !== g) { dl.pg = g; dl.th = [0, 0, 0, 0]; dl.om = [0, 0, 0, 0]; dl.pr = r; dl.pv = null; }
      var v = dt > 0 ? (r - dl.pr) / dt : 0, acc = dl.pv === null || dt <= 0 ? 0 : (v - dl.pv) / dt;
      dl.pr = r; dl.pv = v;
      if (dl.still) acc = 0;
      for (j = 0; j < 4; j++) {
        var n = 4, hdt = dt / n;
        for (var s2 = 0; s2 < n; s2++) {
          dl.om[j] += (-90 * Math.sin(dl.th[j]) - acc * .03 * Math.cos(dl.th[j]) - 3.2 * dl.om[j]) * hdt;
          dl.th[j] = Math.max(-1.1, Math.min(1.1, dl.th[j] + dl.om[j] * hdt));
        }
      }
      for (j = 0; j < dl.cnt[g]; j++) {
        var hx = r - d * j * SP, td = ENTER + PAUSE + j * SP / VEL, h = el.hk[j], b = el.gm[j], k = dl.shp[g][j], spin = (t * 110 + j * 37) % 360, rot;
        if (ATLAS) {
          var rel = k === 'cube' ? spin + yaw : k === 'ball' ? 0 : Math.sin(t * 3 + j) * 35;
          var fr = ((Math.round(rel / (360 / AF)) % AF) + AF) % AF, sp = b.firstChild;
          if (sp) sp.style.backgroundPosition = (-fr * AS) + 'px ' + (-b.dataset.row * AS) + 'px';
          rot = face;
        } else rot = k === 'cube' ? 'rotateY(' + spin.toFixed(1) + 'deg) rotateX(-12deg)' : k === 'ball' ? face : 'rotateY(' + (-yaw + Math.sin(t * 3 + j) * 35).toFixed(1) + 'deg)';
        var th = u < td ? dl.th[j] : 0, sw = 'rotateZ(' + (-th * 57.3).toFixed(1) + 'deg) ';
        if (Math.abs(hx) < EDGE + 10) { h.style.display = 'block'; h.style.transform = 'translate3d(' + hx.toFixed(1) + 'px,' + RAILY + 'px,0) ' + face + ' ' + sw; }
        if (u < td) {
          var L = HANGY - RAILY, gx = hx + L * Math.sin(th), gy = RAILY + L * Math.cos(th);
          if (Math.abs(hx) < EDGE + 14) { b.style.display = 'block'; b.style.transform = 'translate3d(' + gx.toFixed(1) + 'px,' + gy.toFixed(1) + 'px,0) ' + sw + rot; }
        } else {
          var fy = HANGY + .5 * GRAV * (u - td) * (u - td);
          if (fy < BOXTOP + 26) { b.style.display = 'block'; b.style.transform = 'translate3d(0,' + fy.toFixed(1) + 'px,0) ' + rot + (k === 'ball' || ATLAS ? '' : ' rotateX(' + ((fy - HANGY) * 2).toFixed(1) + 'deg)'); }
          else got++;
        }
      }
    }
    if (got > dl.got) { dl.got = got; dl.bump = t; }
    var box = el.box;
    dl.fill += (dl.got / dl.N - dl.fill) * Math.min(1, dt * 5);
    var pct = (dl.fill * 100).toFixed(1) + '%';
    for (j = 0; j < el.fills.length; j++) el.fills[j].style.height = pct;
    el.surf.style.opacity = dl.fill > .01 ? 1 : 0;
    el.surf.style.transform = 'translateY(' + (35 - 70 * dl.fill).toFixed(1) + 'px) rotateX(90deg)';
    var e2 = dl.stage < 2 ? Math.exp(-(t - dl.bump) / .12) : 0, sy = 1 - .08 * e2, sx = 1 + .06 * e2;
    box.style.transform = 'translate3d(0,' + (-36 * sy).toFixed(2) + 'px,0) scale3d(' + sx.toFixed(3) + ',' + sy.toFixed(3) + ',' + sx.toFixed(3) + ')';
    el.bow.style.transform = 'translate3d(0,-3px,38px)';
    // full: it shines, flashes white and becomes a gift in the eShop-U colours
    if (t >= dl.tF && dl.stage < 1) { dl.stage = 1; dl.fill = 1; box.classList.add('glow'); }
    if (t >= dl.tF + 1.05 && dl.stage < 2) { dl.stage = 2; box.classList.add('white'); }
    if (t >= dl.tF + 1.35 && dl.stage < 3) { dl.stage = 3; box.classList.add('gift'); }
    if (t >= dl.tF + 3.3) {
      prefs.hist = [{ s: dl.x.slug, f: dl.f.name, t: Date.now() }].concat(prefs.hist.filter(function (q) { return q.s !== dl.x.slug; })).slice(0, 50);
      savePrefs(); view = 'dldone'; render(); return;
    }
    requestAnimationFrame(anim);
  }

  // ---------- input ----------
  var swiped = false;
  function onClick(e) {
    if (swiped) { swiped = false; return; }
    var b = e.target.closest('button,a'); if (!b) return;
    var d = b.dataset || {};
    if (d.hi != null) { var i = +d.hi; if (hrow === 0 && i === ha) homeAct(i); else { hrow = 0; ha = i; render(); } return; }
    if (d.nw != null) { nsel = +d.nw; render(); return; }
    if (d.ch != null) { if (+d.ch === rsel.choice) choiceAct(+d.ch); else { rsel.choice = +d.ch; render(); } return; }
    if (d.sc != null || d.sk != null) { closeDlg(function () { if (d.sc != null) sCat = d.sc; else sKind = d.sk; pickF = ''; render(); }); return; }
    if (d.pf) { pickF = d.pf; dlgOpen(); render(); return; }
    if (d.clr) { sCat = sKind = query = ''; document.getElementById('q').value = ''; render(); return; }
    if (d.exp) { dexp = true; render(); return; }
    if (d.qr) { qrOn = true; dlgOpen(); render(); return; }
    if (d.dlrc) { dl.rc = true; render(); return; }
    if (d.go) { runSearch(); return; }
    if (d.hb != null) { var k = +d.hb; if (hrow === 1 && k === hb) rowbAct(k); else { hrow = 1; hb = k; render(); } return; }
    if (d.menu) { goMenu(); return; }
    if (d.find) { openSearch(); return; }
    if (d.row != null) { var r = +d.row; rsel[view] = r; act(rowsFor(view)[r].id); return; }
    if (d.wish) { var w = prefs.wish.indexOf(cur.slug); if (w >= 0) prefs.wish.splice(w, 1); else prefs.wish.unshift(cur.slug); savePrefs(); render(); return; }
    if (d.qi != null) { if (+d.qi === qsel) openDetail(results[qsel], 'search'); else { qsel = +d.qi; render(); } return; }
    if (d.ci != null) { pickTile(+d.ci); return; }
    if (d.sort) { if (sortOpen) { back(); return; } sortOpen = true; dlgOpen(); ssel = ['stars', 'updated', 'name'].indexOf(sortBy); render(); return; }
    if (d.sortby) { setSort(d.sortby); return; }
    if (d.back) { back(); return; }
    if (d.pick != null) { fsel = +d.pick; render(); return; }
    if (d.proceed) { proceed(); return; }
    if (d.dlfree) { dl.about = false; view = 'dlthanks'; render(); return; }
    if (d.dlabout) { dl.about = !dl.about; thanksBottom(); return; }
    if (d.dlnow) { startDownload(); return; }
    if (d.dllater) { later(); return; }
    if (d.dldone) { dropDl(); dl = null; view = 'detail'; render(); return; }
  }
  // ---------- addresses: each screen has its own (#/app/<slug>, #/list/<key>, #/charts...), so the browser's
  // Back and Forward work and a title or a category can be linked to. The store's own Back walks the same history.
  var navStack = [], applying = false, skipPop = false;
  function routeNow() {
    var e = encodeURIComponent;
    switch (view) {
      case 'detail': case 'dlconf': case 'dlthanks': case 'download': case 'dldone': return cur ? '#/app/' + e(cur.slug) : '#/';
      case 'list':
        if (lkey === 'search') return '#/results?q=' + e(query) + (sCat ? '&c=' + e(sCat) : '') + (sKind ? '&k=' + e(sKind) : '');
        return '#/list/' + e(lkey);
      case 'choice': return choice === 'charts' ? '#/charts' : '#/recent';
      case 'news': return '#/news';
      case 'search': return '#/search';
      case 'menu': return '#/menu';
      case 'cats': return '#/categories';
      case 'settings': return '#/settings';
      case 'about': return '#/about';
      default: return '#/';
    }
  }
  function syncUrl() {
    if (applying || !all.length || view === 'loading' || !navStack.length) return;
    var r = routeNow(), now = location.hash || '#/';
    if (r === now) return;
    if (navStack.length > 1 && navStack[navStack.length - 2] === r) { navStack.pop(); skipPop = true; history.back(); return; }
    navStack.push(r);
    try { history.pushState(null, '', r); } catch (e) {}
  }
  function applyRoute(h) {
    var m = /^#\/([a-z]*)(?:\/([^?]*))?(?:\?(.*))?$/.exec(h || '') || [], page = m[1] || '', arg = m[2] ? decodeURIComponent(m[2]) : '';
    var q = {}; (m[3] || '').split('&').forEach(function (kv) { var i = kv.indexOf('='); if (i > 0) q[kv.slice(0, i)] = decodeURIComponent(kv.slice(i + 1)); });
    applying = true;
    try {
      if (dl) { dropDl(); dl = null; }
      sortOpen = false; note = ''; qrOn = false; pickF = ''; rsel.cats = rsel.settings = rsel.menu = -1;
      var T = L(), x, i;
      if (page === 'app' && (x = bySlug(arg))) openDetail(x, 'home');
      else if (page === 'list') {
        for (i = 0; i < big.length && big[i].k !== arg; i++);
        if (i < big.length) openBig(i, 'home');
        else if (arg === 'created') openList('created', T.lists.created, sorted(all, 'created'), 'home');
        else if (arg === 'wish') openList('wish', T.m.wish[0], prefs.wish.map(bySlug).filter(Boolean), 'home');
        else if (arg === 'hist') openList('hist', T.m.hist[0], prefs.hist.map(function (hh) { return bySlug(hh.s); }).filter(Boolean), 'settings');
        else { view = 'home'; render(); }
      }
      else if (page === 'results') { query = q.q || ''; sCat = q.c || ''; sKind = q.k || ''; var hits = searchHits(); openList('search', T.results(hits.length), hits, 'search'); }
      else if (page === 'charts' || page === 'recent') { choice = page; rsel.choice = 0; view = 'choice'; dlgOpen(); render(); }
      else if (page === 'news') { nsel = 0; view = 'news'; dlgOpen(); render(); }
      else if (page === 'search') openSearch();
      else if (page === 'menu') { view = 'home'; goMenu(); }
      else if (page === 'about') { view = page; render(); }
      else if (page === 'categories') { rowsBack = 'home'; view = 'cats'; render(); }
      else if (page === 'settings') { rowsBack = 'home'; view = 'settings'; render(); }
      else { view = 'home'; render(); }
    } finally { applying = false; }
    var fix = routeNow();               // an unknown or stale address: show the one for where it landed
    if (fix !== (h || '#/')) { try { history.replaceState(null, '', fix); } catch (e) {} if (navStack.length) navStack[navStack.length - 1] = fix; }
  }
  window.addEventListener('popstate', function () {
    if (skipPop) { skipPop = false; return; }
    if (!all.length) return;
    var h = location.hash || '#/';
    if (navStack.length > 1 && navStack[navStack.length - 2] === h) navStack.pop(); else navStack.push(h);
    applyRoute(h);
  });
  function openBig(i, backTo) { var g = big[i]; openList(g.k, bigLabel(g), g.items.slice(), backTo); }
  function back() {
    if (!dlgClosing && document.querySelector('.dlg3-wrap') && (qrOn || pickF || sortOpen || view === 'menu' || view === 'choice' || view === 'news' || (view === 'list' && !list.length))) { closeDlg(back2); return; }
    back2();
  }
  function back2() {
    if (view === 'dldone' && dl && dl.rc) { dl.rc = false; render(); return; }
    if (qrOn) { qrOn = false; render(); return; }
    if (pickF) { pickF = ''; render(); return; }
    if (view === 'menu') { view = menuFrom; if (view === 'search') bottom.innerHTML = ''; render(); return; }
    if (view === 'download' || view === 'dlconf' || view === 'dlthanks' || view === 'dldone') { dropDl(); dl = null; view = 'detail'; }
    else if (sortOpen) sortOpen = false;
    else if (view === 'detail') view = from === 'search' ? 'search' : from === 'home' ? 'home' : 'list';
    else if (view === 'list') { view = listBack; if (view === 'choice') dlgOpen(); }
    else if (view === 'cats' || view === 'settings') view = rowsBack;
    else if (view === 'choice' || view === 'news') view = 'home';
    else if (view === 'about') view = 'settings';
    else if (view === 'menu' || view === 'search') view = 'home';
    note = '';
    if (view === 'search') bottom.innerHTML = '';
    render();
  }
  var camKeys = {};
  function camKey(e) {
    var c = (e.key || '').toLowerCase();
    if ('wasd'.indexOf(c) < 0 || c.length !== 1) return false;
    if (view !== 'download' || e.ctrlKey || e.metaKey || e.altKey) { camKeys = {}; return false; }
    camKeys[c] = e.type === 'keydown'; e.preventDefault(); return true;
  }
  document.addEventListener('keyup', camKey);
  window.addEventListener('blur', function () { camKeys = {}; });
  function onKey(e) {
    if (camKey(e)) return;
    var k = e.key, inQ = e.target && e.target.id === 'q';
    if (inQ && k !== 'Enter' && k !== 'Escape' && k !== 'ArrowDown' && k !== 'ArrowUp') return;
    if (k === 'Escape' || (k === 'Backspace' && !inQ)) { back(); e.preventDefault(); return; }
    var lr = k === 'ArrowLeft' ? -1 : k === 'ArrowRight' ? 1 : 0, ud = k === 'ArrowUp' ? -1 : k === 'ArrowDown' ? 1 : 0;
    if (!lr && !ud && k !== 'Enter') return;
    e.preventDefault();
    if (view === 'home') {
      if (ud) hrow = ud > 0 ? 1 : 0;
      else if (lr && hrow === 0) ha = Math.max(0, Math.min(home.length - 1, ha + lr));
      else if (lr) hb = Math.max(0, Math.min(rowb.length - 1, hb + lr));
      else if (k === 'Enter') { if (hrow === 0) homeAct(ha); else rowbAct(hb); return; }
      render();
    } else if (view === 'list') {
      if (sortOpen) { if (ud) { ssel = Math.max(0, Math.min(2, ssel + ud)); render(); } else if (k === 'Enter') setSort(['stars', 'updated', 'name'][ssel]); return; }
      if (lr) moveList(lr); else if (k === 'Enter') pickTile(sel);
    } else if (rsel[view] !== undefined) {
      var rows = rowsFor(view);
      if (ud) { rsel[view] = Math.max(0, Math.min(rows.length - 1, rsel[view] + ud)); note = ''; render(); } else if (k === 'Enter' && rows[rsel[view]]) act(rows[rsel[view]].id);
    } else if (view === 'news') {
      if (ud && news.length) { nsel = Math.max(0, Math.min(news.length - 1, nsel + ud)); render(); } else if (k === 'Enter' && !news.length) back();
    } else if (view === 'choice') {
      if (ud) { rsel.choice = Math.max(0, Math.min(choiceOpts().length - 1, rsel.choice + ud)); render(); } else if (k === 'Enter') choiceAct(rsel.choice);
    } else if (view === 'search' && k === 'Enter') runSearch();
  }
  function swipe(dx) {
    var n = (dx < 0 ? 1 : -1) * Math.max(1, Math.round(Math.abs(dx) / 55));
    if (view === 'list') moveList(n);
    else if (view === 'home') { if (hrow === 0) ha = Math.max(0, Math.min(home.length - 1, ha + n)); else hb = Math.max(0, Math.min(rowb.length - 1, hb + n)); render(); }
  }

  // ---------- sizing: the console fits the window ----------
  function fit() {
    var con = document.getElementById('console');
    var f = Math.min(window.innerWidth / 400, (window.innerHeight - 8) / 486);
    // the screens are always the 3DS's 400x240 / 320x240 pixels; 'Real pixels' scales them only by whole steps
    var k = prefs.zoom === 'px' && f >= 1 ? Math.floor(f) : Math.max(0.5, f);
    con.style.setProperty('--k', k.toFixed(3));
  }

  document.addEventListener('DOMContentLoaded', function () {
    top = document.getElementById('top'); bottom = document.getElementById('bottom');
    bottom.addEventListener('click', onClick);
    bottom.addEventListener('input', function (e) { if (e.target.id === 'q') { query = e.target.value; render(); } });
    bottom.addEventListener('wheel', function (e) {
      if (view !== 'list' && view !== 'home') return;
      e.preventDefault(); swipe((e.deltaY || e.deltaX) > 0 ? -60 : 60);
    }, { passive: false });
    document.addEventListener('keydown', onKey);
    var sx = null;
    bottom.addEventListener('pointerdown', function (e) {
      if (e.target.closest('.car,.row-a,.row-b')) { sx = e.clientX; if (view === 'home') hrow = e.target.closest('.row-b') ? 1 : 0; }
    });
    bottom.addEventListener('pointerup', function (e) {
      if (sx === null) return;
      var dx = (e.clientX - sx) / (parseFloat(getComputedStyle(document.getElementById('console')).getPropertyValue('--k')) || 1); sx = null;
      swiped = Math.abs(dx) > 18;
      if (swiped) swipe(dx);
    });
    window.addEventListener('resize', fit);
    new MutationObserver(function () { if (view === 'search') bottom.innerHTML = ''; lastX = {}; if (view !== 'download') render(); else refreshBar(); })
      .observe(document.documentElement, { attributes: true, attributeFilter: ['lang'] });
    fit(); render(); watchStatus(); load();
  });
}());
