// eShop-U for 3DS (web): a two-screen store for 3DS homebrew, laid out like the 3DS eShop.
// Catalogue: Universal-DB (https://db.universal-team.net), read live; every download links to the author's file.
// The screens are drawn here and in 3ds.css. The few icons the 3DS shares with the Wii U eShop (back arrow,
// magnifier, News bubble, Charts ribbon) load at runtime from the same public archive the PC store uses;
// they are never copied into this site.
(function () {
  var DB = 'https://db.universal-team.net/data/full.json';
  var BLOCK = 131072;                       // 1 block = 128 KB, as the 3DS counts space
  var SKIP = { firm: 1, exploit: 1 };       // system-level entries are left out of the store
  var PAGE = 20;                            // titles per page, as in the 3DS eShop lists
  var KINDS = ['cia', '3dsx', '3gx', 'zip', '7z', 'ips', 'firm', 'nds', 'gz', 'tar', 'rar', 'bin'];
  var FILE = new RegExp('\\.(' + KINDS.join('|') + ')$');
  var OTHER = /(windows|win32|win64|linux|macos|osx|vita|switch|psp|android|wii)/i;
  var CATS = ['game', 'utility', 'app', 'emulator', 'media', 'save-tool', 'plugin'];
  var ARCH = 'https://raw.githubusercontent.com/Greeeeen-lol/Greeeeen-lol.github.io/main/geisha_wup.cdn.nintendo.net/geisha-wup.cdn.nintendo.net/geisha/image/';
  var MENU = ARCH + 'menu-s86d7c3ff7b.png', TOPS = ARCH + 'top-sf60fceedc4.png';
  // [sheet, sheet width, sheet height, y, icon width, icon height]
  var SPR = { back: [MENU, 170, 1080, 518, 50, 56], find: [MENU, 170, 1080, 1028, 52, 52],
    news: [TOPS, 45, 197, 38, 45, 40], charts: [TOPS, 45, 197, 123, 45, 42] };

  window.PORTAL_ES = {
    nav_home: 'Inicio', nav_codes: 'Códigos de tarjeta', nav_3ds: '3DS',
    t3_title: 'eShop-U para 3DS',
    t3_lead: 'Homebrew de 3DS en una tienda de dos pantallas. Elige un programa en la pantalla de abajo para verlo arriba y descárgalo a tu tarjeta SD.',
    t3_keys: 'Consejo: usa las flechas, Enter para abrir y Esc para volver.',
    t3_credit: 'Catálogo de', t3_credit2: 'Cada descarga viene de la página de su autor.'
  };
  var TX = {
    en: { all: 'All', charts: 'Charts', arrivals: 'Recent Arrivals', sCat: 'Category', sKind: 'File type', results: function (n) { return 'Search results (' + n + ')'; },
      lists: { stars: 'Most popular', updated: 'Latest updates', created: 'New titles' },
      cinfo: { charts: 'Charts\nSee the most popular titles or the latest updates. Pick a chart.', arrivals: 'Recent Arrivals\nCheck out the newest titles and the latest updates.',
        recent: 'Recent Arrivals\nCheck out the newest titles and the latest updates.', find: 'Search\nType a name, author or kind, narrow it down by category or file type, then touch Search.',
        stars: 'The titles with the most stars on GitHub.', updated: 'The titles updated most recently.', created: 'The newest titles in the catalogue.',
        search: 'Titles that match your search.', wish: 'Titles you starred on their page.', hist: 'Titles you downloaded here, latest first.', list: 'Titles in this list.',
        game: 'Homebrew games made by the community: platformers, puzzles, ports and much more.', utility: 'Tools to manage and customise your system.',
        app: 'Everyday apps: readers, clients, players and more.', emulator: 'Emulators to play classic systems on your 3DS.',
        media: 'Music, video, picture and drawing apps.', 'save-tool': 'Managers to back up and edit your save data.', plugin: 'Luma3DS plugins that add features to games.' },
      home: 'Popular', recent: 'Recently Updated', menu: 'Menu', search: 'Search', back: 'Back', isnew: 'New',
      free: 'Free', by: 'by', loading: 'Loading…', fail: 'The catalogue could not be loaded. Try again later.',
      find: 'Name, author or kind', none: 'Nothing found.', bal: function (n) { return n + ' apps'; },
      avail: 'Available now in eShop-U', authorOnly: 'Download from the author’s page', gh: 'on GitHub',
      sort: 'Sort By…', sortT: 'Sort by', sorts: { stars: 'Popularity', updated: 'Latest updates', name: 'Name' },
      prev: 'Previous', next: 'Next', page: function (a, b) { return 'Go to Page ' + a + ' / ' + b; },
      pageOf: function (a, b) { return 'Page ' + a + ' / ' + b; },
      tip: 'Did you know?\nTouch Sort By… to order this list by popularity, latest updates or name.',
      ticker: 'Welcome to eShop-U for 3DS',
      blocks1: 'block', blocksN: 'blocks', dl: 'Download', nofile: 'This one has no direct download yet.',
      author: 'Author page', source: 'Source code', qr: 'QR to open it in the eShop on your 3DS: coming with the eShop-U plugin.',
      plat: 'Nintendo 3DS · Downloadable', rel: 'Release', others: 'Other versions',
      dling: 'Downloading Software', dest: 'Destination: SD Card', downloading: 'Downloading…', done: 'Download complete!',
      warn: 'Keep this page open.', save: 'Save file', ok: 'OK', cancel: 'Cancel', online: 'Internet', offline: 'Offline',
      days: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'], date: function (d) { return (d.getMonth() + 1) + '/' + d.getDate(); },
      m: { search: ['Search for Software', 'Find a title by name, author or kind.'], cats: ['Categories', 'Browse titles by category.'],
        wish: ['Wish List', 'Titles you starred on their page. Saved in this browser.'], hist: ['Download History', 'Titles you downloaded here, latest first.'],
        settings: ['Settings / Other', 'Language, preferred file, download animation and more.'] },
      st: { lang: ['Language', 'Language of the store.'], fmt: ['Preferred File', 'Which file to list first when a title has more than one.'],
        zoom: ['Screen Size', 'Fit fills the window. Real pixels keeps the 3DS resolution and only scales it by whole steps (1×, 2×…).'],
        anim: ['Download Animation', 'Full shows the whole belt; Short finishes quicker.'], clrh: ['Clear Download History', 'Removes the list of titles you downloaded here.'],
        clrw: ['Clear Wish List', 'Removes every title from your Wish List.'], about: ['About eShop-U for 3DS', 'What this store is and where its titles come from.'],
        web: ['eShop-U Website', 'Back to the eShop-U home page.'] },
      zfit: 'Fit', zpx: 'Real pixels', full: 'Full', short: 'Short', cleared: 'Done.', emptyWish: 'Your Wish List is empty.\nStar a title on its page to add it.', emptyHist: 'You have not downloaded anything here yet.',
      wishAdd: 'Add to Wish List', wishDel: 'Remove from Wish List',
      about: 'eShop-U for 3DS is an unofficial fan store for 3DS homebrew, not affiliated with Nintendo.\n\nThis web version is not finished yet. A version of this store that runs on the 3DS itself is being worked on.\n\nThe catalogue comes from Universal-DB, and every file downloads from its author\u2019s own page.',
      c: { game: 'Games', utility: 'Utilities', app: 'Apps', emulator: 'Emulators', media: 'Media', 'save-tool': 'Save Tools', plugin: 'Plugins' },
      c1: { game: 'Game', utility: 'Utility', app: 'App', emulator: 'Emulator', media: 'Media', 'save-tool': 'Save tool', plugin: 'Plugin' } },
    es: { all: 'Todas', charts: 'Rankings', arrivals: 'Novedades', sCat: 'Categoría', sKind: 'Tipo de archivo', results: function (n) { return 'Resultados (' + n + ')'; },
      lists: { stars: 'Más populares', updated: 'Últimas actualizaciones', created: 'Programas nuevos' },
      cinfo: { charts: 'Rankings\nMira los programas más populares o los últimos actualizados. Elige un ranking.', arrivals: 'Novedades\nDescubre lo más nuevo del catálogo y las últimas actualizaciones.',
        recent: 'Novedades\nDescubre lo más nuevo del catálogo y las últimas actualizaciones.', find: 'Buscar\nEscribe un nombre, autor o tipo, filtra por categoría o tipo de archivo y toca Buscar.',
        stars: 'Los programas con más estrellas en GitHub.', updated: 'Los programas actualizados más recientemente.', created: 'Los programas más nuevos del catálogo.',
        search: 'Los programas que coinciden con tu búsqueda.', wish: 'Los programas que marcaste con la estrella en su página.', hist: 'Lo que descargaste aquí, lo más reciente primero.', list: 'Los programas de esta lista.',
        game: 'Juegos homebrew hechos por la comunidad: plataformas, puzles, ports y mucho más.', utility: 'Herramientas para administrar y personalizar tu consola.',
        app: 'Aplicaciones para el día a día: lectores, clientes, reproductores y más.', emulator: 'Emuladores para jugar a sistemas clásicos en tu 3DS.',
        media: 'Programas de música, video, imágenes y dibujo.', 'save-tool': 'Gestores para respaldar y editar tus partidas guardadas.', plugin: 'Plugins de Luma3DS que añaden funciones a los juegos.' },
      home: 'Populares', recent: 'Actualizados', menu: 'Menú', search: 'Buscar', back: 'Volver', isnew: 'Nuevo',
      free: 'Gratis', by: 'de', loading: 'Cargando…', fail: 'No se pudo cargar el catálogo. Prueba más tarde.',
      find: 'Nombre, autor o tipo', none: 'No se encontró nada.', bal: function (n) { return n + ' programas'; },
      avail: 'Disponible ya en eShop-U', authorOnly: 'Descarga en la página del autor', gh: 'en GitHub',
      sort: 'Ordenar por…', sortT: 'Ordenar por', sorts: { stars: 'Popularidad', updated: 'Últimas actualizaciones', name: 'Nombre' },
      prev: 'Anterior', next: 'Siguiente', page: function (a, b) { return 'Ir a la página ' + a + ' / ' + b; },
      pageOf: function (a, b) { return 'Página ' + a + ' / ' + b; },
      tip: '¿Sabías que…?\nToca Ordenar por… para ordenar esta lista por popularidad, últimas actualizaciones o nombre.',
      ticker: 'Bienvenido a eShop-U para 3DS',
      blocks1: 'bloque', blocksN: 'bloques', dl: 'Descargar', nofile: 'Este todavía no tiene descarga directa.',
      author: 'Página del autor', source: 'Código fuente', qr: 'QR para abrirlo en la eShop de tu 3DS: llegará con el plugin eShop-U.',
      plat: 'Nintendo 3DS · Descargable', rel: 'Lanzamiento', others: 'Otras versiones',
      dling: 'Descargando programa', dest: 'Destino: tarjeta SD', downloading: 'Descargando…', done: '¡Descarga completada!',
      warn: 'No cierres esta página.', save: 'Guardar archivo', ok: 'Aceptar', cancel: 'Cancelar', online: 'Internet', offline: 'Sin conexión',
      days: ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'], date: function (d) { return d.getDate() + '/' + (d.getMonth() + 1); },
      m: { search: ['Buscar programas', 'Busca un programa por nombre, autor o tipo.'], cats: ['Categorías', 'Explora los programas por categoría.'],
        wish: ['Lista de deseos', 'Los programas que marcaste con la estrella en su página. Se guarda en este navegador.'], hist: ['Historial de descargas', 'Lo que descargaste aquí, lo más reciente primero.'],
        settings: ['Configuración / Otros', 'Idioma, archivo preferido, animación de descarga y más.'] },
      st: { lang: ['Idioma', 'Idioma de la tienda.'], fmt: ['Archivo preferido', 'Qué archivo mostrar primero cuando un programa tiene varios.'],
        zoom: ['Tamaño de pantalla', 'Ajustar llena la ventana. Píxeles reales mantiene la resolución de la 3DS y solo la agranda en pasos enteros (1×, 2×…).'],
        anim: ['Animación de descarga', 'Completa muestra toda la cinta; Corta termina más rápido.'], clrh: ['Borrar historial de descargas', 'Quita la lista de lo que descargaste aquí.'],
        clrw: ['Borrar lista de deseos', 'Quita todos los programas de tu lista de deseos.'], about: ['Acerca de eShop-U para 3DS', 'Qué es esta tienda y de dónde vienen sus programas.'],
        web: ['Web de eShop-U', 'Volver a la página principal de eShop-U.'] },
      zfit: 'Ajustar', zpx: 'Píxeles reales', full: 'Completa', short: 'Corta', cleared: 'Listo.', emptyWish: 'Tu lista de deseos está vacía.\nMarca un programa con la estrella en su página para agregarlo.', emptyHist: 'Todavía no descargaste nada aquí.',
      wishAdd: 'Agregar a la lista de deseos', wishDel: 'Quitar de la lista de deseos',
      about: 'eShop-U para 3DS es una tienda no oficial de homebrew para 3DS, hecha por fans. No tiene relación con Nintendo.\n\nEsta versión web todavía no está terminada. Se está trabajando en una versión de esta tienda que funcione en la propia 3DS.\n\nEl catálogo viene de Universal-DB y cada archivo se descarga de la página de su autor.',
      c: { game: 'Juegos', utility: 'Utilidades', app: 'Aplicaciones', emulator: 'Emuladores', media: 'Multimedia', 'save-tool': 'Partidas guardadas', plugin: 'Plugins' },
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
  function spr(k, size, cls) {
    var s = SPR[k], f = size / Math.max(s[4], s[5]);
    return '<i class="spr' + (cls ? ' ' + cls : '') + '" style="' + esc('background-image:url(' + s[0] + ');background-size:' + (s[1] * f).toFixed(1) + 'px ' + (s[2] * f).toFixed(1) +
      'px;background-position:0 ' + (-s[3] * f).toFixed(1) + 'px;width:' + (s[4] * f).toFixed(1) + 'px;height:' + (s[5] * f).toFixed(1) + 'px') + '"></i>';
  }

  var T0 = Date.now(), TICK = 14;           // the ticker keeps one clock, so changing apps never restarts it
  var all = [], fresh = [], big = [], failed = false;
  var view = 'loading', hrow = 0, ha = 0, hb = 0;                 // home: focused row, selection in each row
  var list = [], ltitle = '', lkey = '', sortBy = 'stars', page = 0, sel = 0, sortOpen = false, ssel = 0;
  var PREF = 'eshopu.3ds', prefs = readPrefs(), rsel = { menu: 0, cats: 0, settings: 0, choice: 0 }, listBack = 'home', note = '', lsrc = [];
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

  // ---------- data ----------
  function load() {
    fetch(DB, { cache: 'default' }).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); }).then(function (d) {
      all = d.filter(function (x) {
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
          files: files, page: safeUrl(x.download_page), source: safeUrl(x.source), slug: x.slug, created: x.created || '' };
      }).filter(function (x) { return x.files.length; });   // only titles with a file to download
      var byStars = sorted(all, 'stars');
      fresh = sorted(all, 'updated').slice(0, 12);
      big = [{ k: 'stars', spr: 'charts', items: byStars }, { k: 'updated', spr: 'news', items: sorted(all, 'updated') }];
      CATS.forEach(function (c) {
        var items = byStars.filter(function (x) { return x.cats.indexOf(c) >= 0; });
        if (items.length) big.push({ k: c, items: items });
      });
      buildHome();
      view = 'home'; render();
    }).catch(function () { failed = true; render(); });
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
    for (var i = 1; i <= 4; i++) b += '<b class="' + (net.on && i <= net.bars ? 'on' : '') + '" style="height:' + (2 + i * 2) + 'px"></b>';
    var segs = '', lit = Math.max(1, Math.ceil(bat.level * 4));
    for (var j = 0; j < 4; j++) segs += '<b class="' + (j < lit ? 'on' : '') + '"></b>';
    return '<i class="sig">' + b + '</i><span class="net' + (net.on ? '' : ' off') + '">' + esc(net.on ? L().online : L().offline) + '</span>' +
      '<span class="when">' + esc(L().date(d) + ' (' + L().days[d.getDay()] + ') ') + t + '</span>' +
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
  function backBtn() { return '<button class="b-back" data-back="1" aria-label="' + esc(L().back) + '">' + spr('back', 20) + '</button>'; }
  function infoCard(x, pageMsg, wish) {
    if (pageMsg) return '<div class="card"><button class="card-tab" data-menu="1" aria-label="' + esc(L().menu) + '"><i></i></button><div class="card-page">' + esc(pageMsg) + '</div></div>';
    var on = prefs.wish.indexOf(x.slug) >= 0, fs = filesOf(x);
    var kinds = x.files.map(function (f) { return f.kind.toUpperCase(); }).filter(function (k, i, a) { return a.indexOf(k) === i; }).join(' / ');
    var cat = x.cats.map(function (c) { return L().c1[c] || c; }).slice(0, 2).join(' · ');
    return '<div class="card"><button class="card-tab" data-menu="1" aria-label="' + esc(L().menu) + '"><i></i></button><div class="card-h">' + esc([cat, kinds].filter(Boolean).join(' · ') || 'Homebrew') + '</div>' +
      '<div class="card-r"><span class="st">★</span> ' + esc(stars(x.stars)) + ' <small>' + esc(L().gh) + '</small></div>' +
      '<div class="card-t">' + esc(x.title) + '</div>' +
      '<div class="card-p">' + esc(fs.length && fs[0].size ? blocks(fs[0].size) + ' · ' : '') + '<b>' + esc(L().free) + '</b></div>' +
      (wish ? '<button class="wish' + (on ? ' on' : '') + '" data-wish="1" title="' + esc(on ? L().wishDel : L().wishAdd) + '" aria-label="' + esc(on ? L().wishDel : L().wishAdd) + '">' + (on ? '★' : '☆') + '</button>' : '') + '</div>';
  }

  // ---------- views ----------
  function render() {
    if (!top) return;
    if (view === 'download') return renderDownload();
    if (view === 'loading') {
      top.innerHTML = sbar() + '<div class="t-body">' + (failed ? '<div class="t-msg">' + esc(L().fail) + '</div>' : ring()) + '</div>';
      bottom.innerHTML = '<div class="bt">' + (failed ? '' : ring()) + '</div>'; return;
    }
    if (view === 'home') return renderHome();
    if (view === 'list') return renderList();
    if (view === 'menu' || view === 'cats' || view === 'settings') return renderRows();
    if (view === 'about') return renderAbout();
    if (view === 'search') return renderSearch();
    if (view === 'choice') return renderChoice();
    if (view === 'detail') return renderDetail();
  }

  // home: function buttons, two featured titles and the category buttons on top; New titles below
  var CCOL = { game: '#e2553f', utility: '#2f8fd6', app: '#8a5bd0', emulator: '#21a36a', media: '#ef8a17', 'save-tool': '#c49a06', plugin: '#d94c7a' };
  var SPARK = '<svg viewBox="0 0 24 24" width="26" height="26"><path fill="#fff" d="M9 2l1.6 4.4L15 8l-4.4 1.6L9 14l-1.6-4.4L3 8l4.4-1.6zM17.5 11l.9 2.6 2.6.9-2.6.9-.9 2.6-.9-2.6-2.6-.9 2.6-.9z"/><path fill="#fff" d="M4 18.5h16l-2 2.5H6z" opacity=".85"/></svg>';
  var home = [], lastX = {};
  function buildHome() {
    var T = L(), games = big.filter(function (g) { return g.k === 'game'; })[0];
    var f1 = big[0].items[0], f2 = games ? games.items.filter(function (x) { return x !== f1; })[0] : big[0].items[1];
    home = [{ t: 'fn', id: 'charts', c: 'gold', ico: LAUREL }, { t: 'fn', id: 'recent', c: 'teal', ico: SPARK },
      { t: 'fn', id: 'search', c: 'blue', ico: SEARCHW }, { t: 'fn', id: 'wish', c: 'rose', ico: HEARTW },
      { t: 'fn', id: 'settings', c: 'slate', ico: GEARW }];
    var first = home.length;
    [f1, f2].forEach(function (x) { if (x) home.push({ t: 'app', x: x }); });
    big.forEach(function (g) { if (CCOL[g.k]) home.push({ t: 'cat', g: g }); });
    ha = first;
  }
  function homeLabel(it) {
    var T = L();
    if (it.t === 'app') return it.x.title;
    if (it.t === 'cat') return bigLabel(it.g);
    return { settings: T.m.settings[0], wish: T.m.wish[0], search: T.search, charts: T.charts, recent: T.arrivals }[it.id];
  }
  function catBanner(g, tag) {
    var ic = g.items.slice(0, 3).map(function (x, i) { return '<span class="cb' + i + '">' + icon(x, 'big') + '</span>'; }).join('');
    return '<div class="t-banner cat" style="' + esc('--cc:' + CCOL[g.k]) + '">' + ic + '<b class="cb-name">' + esc(bigLabel(g)) + '</b>' + (tag ? '<span class="tag">' + esc(tag) + '</span>' : '') + '</div>';
  }
  function fnBanner(it) {
    return '<div class="t-banner fnb ' + it.c + '"><span class="fb a">' + it.ico + '</span><span class="fb b">' + it.ico + '</span><span class="fb c">' + it.ico + '</span>' +
      '<span class="tag">' + esc(homeLabel(it)) + '</span></div>';
  }
  function homeTile(it, i) {
    var on = hrow === 0 && i === ha, cls = 'h-tile ' + it.t + (it.t === 'fn' ? ' ' + it.c : '') + (i === ha ? ' sel' : '');
    var face = it.t === 'fn' ? '<span class="fi">' + it.ico + '</span>' : it.t === 'app' ? icon(it.x) :
      '<span class="cc" style="' + esc('--cc:' + CCOL[it.g.k]) + '">' + icon(it.g.items[0], 's') + icon(it.g.items[1] || it.g.items[0], 's') + '</span>';
    return '<button class="' + cls + '" data-hi="' + i + '" aria-label="' + esc(homeLabel(it)) + '">' + face + '</button>';
  }
  function renderHome() {
    var it = home[ha], x = hrow === 1 ? fresh[hb] : null;
    var ban = hrow === 1 ? banner(x, L().isnew) : it.t === 'app' ? banner(it.x, null) : it.t === 'cat' ? catBanner(it.g) : fnBanner(it);
    top.innerHTML = sbar() + '<div class="t-body home">' + ban +
      '<div class="ticker"><span style="animation-delay:-' + (((Date.now() - T0) / 1000) % TICK).toFixed(2) + 's;animation-duration:' + TICK + 's">' + esc(L().ticker) + '</span></div>' + balance() + '</div>';
    var h = '<div class="bt home">' +
      '<div class="h-bar"><button class="h-menu" data-menu="1"><i></i>' + esc(L().menu) + '</button>' +
      '<button class="h-find" data-find="1">' + esc(L().search) + '</button><button class="h-go" data-find="1" aria-label="' + esc(L().search) + '">' + spr('find', 16) + '</button></div>' +
      '<div class="row-a' + (hrow === 0 ? ' focus' : '') + '"><div class="trk" id="ra">' + home.map(homeTile).join('') + '</div>' +
      '<div class="lbl">' + esc(homeLabel(it)) + '</div></div>' +
      '<div class="row-b' + (hrow === 1 ? ' focus' : '') + '"><div class="trk" id="rb">';
    fresh.forEach(function (y, i) {
      h += '<button class="sm-tile' + (i === hb ? ' sel' : '') + '" data-hb="' + i + '" aria-label="' + esc(y.title) + '"><span class="new">' + esc(L().isnew) + '</span>' + icon(y) + '</button>';
    });
    bottom.innerHTML = h + '</div></div></div>';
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
  function homeAct(i) {
    var it = home[i]; if (!it) return;
    if (it.t === 'app') return openDetail(it.x, 'home');
    if (it.t === 'cat') return openBig(big.indexOf(it.g), 'home');
    if (it.id === 'settings') { rowsBack = 'home'; view = 'settings'; return render(); }
    if (it.id === 'wish') return openList('wish', L().m.wish[0], prefs.wish.map(bySlug).filter(Boolean), 'home');
    if (it.id === 'search') return openSearch();
    choice = it.id; rsel.choice = 0; view = 'choice'; render();
  }
  // Charts / Recent Arrivals: a panel with a few lists to pick from
  var choice = '', rowsBack = 'menu';
  function choiceOpts() { return choice === 'charts' ? ['stars', 'updated'] : ['created', 'updated']; }
  function renderChoice() {
    var T = L(), opts = choiceOpts(), i = rsel.choice;
    top.innerHTML = sbar() + '<div class="t-body">' + head(choice === 'charts' ? T.charts : T.arrivals) +
      '<div class="t-info"><div class="scan">' + esc(T.cinfo[choice]) + '</div></div>' + balance() + '</div>';
    bottom.innerHTML = '<div class="bt"><div class="choice">' + opts.map(function (k, j) {
      return '<button class="pop-row' + (j === i ? ' sel' : '') + '" data-ch="' + j + '">' + esc(T.lists[k]) + '</button>';
    }).join('') + '</div>' + backBtn() + '</div>';
  }
  function choiceAct(j) { var k = choiceOpts()[j]; openList(k, L().lists[k], sorted(all, k), 'choice'); }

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
    lastX = {}; view = 'list'; render();
  }
  function renderList() {
    var t = tiles(), cs = t[sel] || {}, n = pages();
    if (!t.length) {
      top.innerHTML = sbar() + '<div class="t-body">' + head(ltitle) + '<div class="t-banner empty"></div>' + balance() + '</div>';
      bottom.innerHTML = '<div class="bt">' + infoCard(null, lkey === 'wish' ? L().emptyWish : L().emptyHist) + backBtn() + '</div>';
      return;
    }
    var topInner = turning ? '<div class="t-wait">' + ring() + '</div>' :
      cs.info ? '<div class="t-info"><div class="scan">' + esc(L().cinfo[lkey] || L().cinfo.list) + '</div></div>' :
      cs.nav ? '<div class="t-info"><div class="scan">' + esc(L().tip) + '</div></div>' : banner(cs.x, null);
    top.innerHTML = sbar() + '<div class="t-body">' + head(ltitle) + topInner + balance() + '</div>';
    var h = '<div class="bt">' + (cs.info ? '<div class="card-cat"><button class="card-tab" data-menu="1" aria-label="' + esc(L().menu) + '"><i></i></button><b>' + esc(ltitle) + '</b></div>' :
      infoCard(cs.x, cs.nav ? L().page(page + 1 + cs.nav, n) : '')) +
      '<div class="car"><div class="trk" id="trk">';
    t.forEach(function (it, i) {
      var lab = it.info ? 'Info' : it.nav ? (it.nav < 0 ? L().prev : L().next) : it.x.title;
      h += '<button class="c-tile' + (i === sel ? ' sel' : '') + (it.nav || it.info ? ' nav' : '') + '" data-ci="' + i + '" aria-label="' + esc(lab) + '">' +
        (it.nav || it.info ? '<span>' + esc(lab) + '</span>' : icon(it.x)) + '</button>';
    });
    h += '</div></div>' + backBtn() + '<span class="b-page">' + esc(L().pageOf(page + 1, n)) + '</span>' +
      '<button class="b-sort" data-sort="1">' + esc(L().sort) + '</button>';
    if (sortOpen) {
      h += '<div class="pop"><div class="pop-box panel"><div class="pop-h">' + esc(L().sortT) + '</div>' + ['stars', 'updated', 'name'].map(function (k, i) {
        return '<button class="pop-row' + (i === ssel ? ' sel' : '') + (k === sortBy ? ' cur' : '') + '" data-sortby="' + k + '">' + esc(L().sorts[k]) + '</button>';
      }).join('') + '</div></div>';
    }
    bottom.innerHTML = h + '</div>';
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
    sortBy = k; sortOpen = false;
    list = sorted(lsrc, k); page = 0; sel = 0; render();
  }

  var GEAR = '<svg viewBox="0 0 16 16" width="18" height="18"><path fill="#f08a16" d="M7 1h2l.4 1.8 1.3.6 1.6-1 1.4 1.4-1 1.6.6 1.3L15 7v2l-1.8.4-.6 1.3 1 1.6-1.4 1.4-1.6-1-1.3.6L9 15H7l-.4-1.8-1.3-.6-1.6 1-1.4-1.4 1-1.6-.6-1.3L1 9V7l1.8-.4.6-1.3-1-1.6 1.4-1.4 1.6 1 1.3-.6z"/><circle cx="8" cy="8" r="2.4" fill="#fff"/></svg>';
  var GRID = '<svg viewBox="0 0 16 16" width="18" height="18"><g fill="#f08a16"><rect x="1.5" y="1.5" width="5.5" height="5.5" rx="1.2"/><rect x="9" y="1.5" width="5.5" height="5.5" rx="1.2"/><rect x="1.5" y="9" width="5.5" height="5.5" rx="1.2"/><rect x="9" y="9" width="5.5" height="5.5" rx="1.2"/></g></svg>';
  var STAR = '<svg viewBox="0 0 16 16" width="18" height="18"><path fill="#f2b200" d="m8 1 2.1 4.4 4.8.6-3.5 3.3.9 4.8L8 11.8 3.7 14.1l.9-4.8L1.1 6l4.8-.6z"/></svg>';
  var CLOCK = '<svg viewBox="0 0 16 16" width="18" height="18"><circle cx="8" cy="8" r="6" fill="none" stroke="#f08a16" stroke-width="2"/><path d="M8 4.5V8l2.5 1.5" stroke="#f08a16" stroke-width="2" fill="none" stroke-linecap="round"/></svg>';
  var LAUREL = '<svg viewBox="0 0 24 24" width="26" height="26"><g fill="none" stroke="#fff" stroke-width="1.7" stroke-linecap="round"><path d="M8.5 20.5C4 19 2 14.5 3 10"/><path d="M15.5 20.5C20 19 22 14.5 21 10"/></g><g fill="#fff"><circle cx="3.6" cy="9.6" r="1.05"/><circle cx="4.2" cy="12.7" r="1.05"/><circle cx="5.7" cy="15.5" r="1.05"/><circle cx="7.9" cy="17.9" r="1.05"/><circle cx="20.4" cy="9.6" r="1.05"/><circle cx="19.8" cy="12.7" r="1.05"/><circle cx="18.3" cy="15.5" r="1.05"/><circle cx="16.1" cy="17.9" r="1.05"/></g><path fill="#fff" d="M12 5.3l1.2 2.6 2.8.3-2.1 1.9.6 2.8L12 11.5 9.5 12.9l.6-2.8L8 8.2l2.8-.3z"/></svg>';
  var SEARCHW = '<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="#fff" stroke-width="2.6" stroke-linecap="round"><circle cx="10.5" cy="10.5" r="6.3"/><path d="M15.4 15.4l5 5"/></svg>';
  var HEARTW = '<svg viewBox="0 0 24 24" width="24" height="24"><path fill="#fff" d="M12 21C5 16 3 11.6 3 8.6 3 5.5 5.4 3.1 8.3 3.1c1.9 0 3 1 3.7 2 .7-1 1.8-2 3.7-2 2.9 0 5.3 2.4 5.3 5.5 0 3-2 7.4-9 12.4z"/></svg>';
  var GEARW = '<svg viewBox="0 0 16 16" width="24" height="24"><path fill="#fff" d="M7 1h2l.4 1.8 1.3.6 1.6-1 1.4 1.4-1 1.6.6 1.3L15 7v2l-1.8.4-.6 1.3 1 1.6-1.4 1.4-1.6-1-1.3.6L9 15H7l-.4-1.8-1.3-.6-1.6 1-1.4-1.4 1-1.6-.6-1.3L1 9V7l1.8-.4.6-1.3-1-1.6 1.4-1.4 1.6 1 1.3-.6z"/><circle cx="8" cy="8" r="2.3" fill="#6c7883"/></svg>';
  function rowsFor(v) {
    var T = L();
    if (v === 'menu') return [
      { id: 'search', t: T.m.search, ico: spr('find', 18) }, { id: 'cats', t: T.m.cats, ico: GRID },
      { id: 'wish', t: T.m.wish, v: prefs.wish.length, ico: STAR }, { id: 'hist', t: T.m.hist, v: prefs.hist.length, ico: CLOCK },
      { id: 'settings', t: T.m.settings, ico: GEAR }];
    if (v === 'cats') return big.map(function (g, i) {
      return { id: 'big:' + i, t: [bigLabel(g), bigLabel(g) + ' · ' + g.items.length], v: g.items.length, ico: g.spr ? spr(g.spr, 18) : icon(g.items[0], 's') };
    });
    return [
      { id: 'lang', t: T.st.lang, v: document.documentElement.lang === 'es' ? 'Español' : 'English' },
      { id: 'fmt', t: T.st.fmt, v: prefs.fmt.toUpperCase() },
      { id: 'anim', t: T.st.anim, v: prefs.anim === 'short' ? T.short : T.full },
      { id: 'zoom', t: T.st.zoom, v: prefs.zoom === 'px' ? T.zpx : T.zfit },
      { id: 'clrh', t: T.st.clrh, v: prefs.hist.length }, { id: 'clrw', t: T.st.clrw, v: prefs.wish.length },
      { id: 'about', t: T.st.about }];
  }
  function renderRows() {
    var rows = rowsFor(view), i = Math.min(rsel[view], rows.length - 1), r = rows[i];
    var title = view === 'menu' ? L().menu : view === 'cats' ? L().m.cats[0] : L().m.settings[0];
    var g = view === 'cats' ? big[i] : null;
    top.innerHTML = sbar() + '<div class="t-body">' + head(title) + (g ? banner(g.items[0], bigLabel(g)) :
      '<div class="t-tip panel"><b>' + esc(r.t[0]) + '</b>' + esc(note || r.t[1]) + '</div>') + balance() + '</div>';
    bottom.innerHTML = '<div class="bt"><div class="list">' + rows.map(function (row, k) {
      return '<button class="row' + (k === i ? ' sel' : '') + '" data-row="' + k + '">' + (row.ico ? '<span class="ph s">' + row.ico + '</span>' : '') +
        '<b>' + esc(row.t[0]) + '</b>' + (row.v !== undefined && row.v !== '' ? '<small>' + esc(row.v) + '</small>' : '') + '</button>';
    }).join('') + '</div>' + backBtn() + '</div>';
  }
  function renderAbout() {
    top.innerHTML = sbar() + '<div class="t-body">' + head(L().st.about[0]) + '<div class="t-tip panel">' + esc(L().about) + '</div>' + balance() + '</div>';
    bottom.innerHTML = '<div class="bt"><div class="list"><div class="about panel">Universal-DB · <a href="https://db.universal-team.net/" target="_blank" rel="noopener">db.universal-team.net</a><br>' +
      'eShop-U · <a href="https://github.com/eithancrea-true/eshop-u" target="_blank" rel="noopener">GitHub</a><br>' + esc(L().bal(all.length)) + '</div></div>' + backBtn() + '</div>';
  }
  function act(id) {
    note = '';
    if (id === 'search') return openSearch();
    else if (id === 'cats' || id === 'settings') { rowsBack = 'menu'; view = id; }
    else if (id === 'wish') return openList('wish', L().m.wish[0], prefs.wish.map(bySlug).filter(Boolean), 'menu');
    else if (id === 'hist') return openList('hist', L().m.hist[0], prefs.hist.map(function (h) { return bySlug(h.s); }).filter(Boolean), 'menu');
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
  function openSearch() { query = ''; sCat = ''; sKind = ''; view = 'search'; bottom.innerHTML = ''; render(); }
  function searchHits() {
    var q = query.toLowerCase().trim();
    return sorted(all.filter(function (y) {
      if (sCat && y.cats.indexOf(sCat) < 0) return false;
      if (sKind && !y.files.some(function (f) { return f.kind === sKind; })) return false;
      return !q || (y.title + ' ' + y.author + ' ' + y.cats.join(' ') + ' ' + y.desc).toLowerCase().indexOf(q) >= 0;
    }), 'stars');
  }
  function renderSearch() {
    var T = L(), hits = searchHits();
    top.innerHTML = sbar() + '<div class="t-body">' + head(T.search) + '<div class="t-info"><div class="scan">' + esc(T.cinfo.find) + '</div></div>' + balance() + '</div>';
    var had = document.getElementById('q'), focused = had && document.activeElement === had;
    var chips = '<div class="s-lbl">' + esc(T.sCat) + '</div><div class="chips">' + [''].concat(CATS).map(function (c) {
      return '<button class="chip3' + (c === sCat ? ' on' : '') + '" data-sc="' + c + '">' + esc(c ? T.c[c] : T.all) + '</button>';
    }).join('') + '</div><div class="s-lbl">' + esc(T.sKind) + '</div><div class="chips">' + ['', 'cia', '3dsx', '3gx'].map(function (k) {
      return '<button class="chip3' + (k === sKind ? ' on' : '') + '" data-sk="' + k + '">' + esc(k ? k.toUpperCase() : T.all) + '</button>';
    }).join('') + '</div>';
    if (!had) {
      bottom.innerHTML = '<div class="bt"><div class="h-bar"><input id="q" type="search" autocomplete="off" placeholder="' + esc(T.find) + '">' +
        '<span class="h-go">' + spr('find', 16) + '</span></div><div class="s-filters" id="sf"></div>' + backBtn() +
        '<button class="pill go s-go" data-go="1" id="sgo"></button></div>';
      had = document.getElementById('q'); had.value = query;
    }
    document.getElementById('sf').innerHTML = chips;
    var go = document.getElementById('sgo'); go.textContent = T.search + ' (' + hits.length + ')'; go.disabled = !hits.length;
    if (!focused && !had._f) { had._f = 1; had.focus(); }
  }
  function runSearch() { var hits = searchHits(); if (hits.length) openList('search', L().results(hits.length), hits, 'search'); }

  function openDetail(x, origin) { if (!x) return; cur = x; from = origin; view = 'detail'; render(); }
  function renderDetail() {
    var x = cur, T = L(), fs = filesOf(x), primary = fs[0], others = fs.slice(1);
    var kinds = x.files.map(function (f) { return (f.inner || f.kind).toUpperCase(); }).filter(function (k, i, a) { return a.indexOf(k) === i; }).join(' / ');
    var cat = x.cats.map(function (c) { return T.c1[c] || c; }).slice(0, 2).join(' · ');
    var badge = primary ? (primary.inner || primary.kind).toUpperCase() : 'HB';
    // top screen: title, cover, rating, platform, release date, kind box (like the eShop)
    top.innerHTML = sbar() + '<div class="t-body dt-top">' +
      '<div class="dt-ttl">' + esc(x.title) + '</div>' +
      '<div class="dt-hd">' +
        '<div class="dt-cover">' + icon(x, 'big') + '</div>' +
        '<div class="dt-mt">' +
          '<div class="dt-rate"><span class="st">★</span> ' + esc(stars(x.stars)) + ' <small>' + esc(T.gh) + '</small></div>' +
          '<div class="dt-ln">' + esc(T.plat) + '</div>' +
          '<div class="dt-ln"><span class="dt-dim">' + esc(T.rel) + '</span> ' + esc(relYMD(x.created || x.updated)) + '</div>' +
          (x.author ? '<div class="dt-ln dt-by"><span class="dt-dim">' + esc(T.by) + '</span> ' + esc(x.author) + '</div>' : '') +
        '</div>' +
        '<div class="dt-cls"><b>' + esc(badge) + '</b><span>' + esc(T.c1[x.cats[0]] || 'Homebrew') + '</span></div>' +
      '</div>' + balance() + '</div>';
    // bottom screen: menu tab, type header, download button + picked file, description, other versions
    var on = prefs.wish.indexOf(x.slug) >= 0;
    function dlRow(f, i) {
      return '<button class="dt-dl" data-dl="' + i + '" title="' + esc(f.name) + '"><span class="kind k-' + esc(f.inner || f.kind) + '">' +
        esc((f.inner || f.kind).toUpperCase()) + (f.inner ? '<i>' + esc(f.kind) + '</i>' : '') + '</span><b>' + esc(f.name) +
        (f.ch ? ' <i class="ch">' + esc(f.ch) + '</i>' : '') + '</b><small>' + esc(blocks(f.size)) + '</small></button>';
    }
    var h = '<div class="bt dt-bot">' +
      '<button class="card-tab" data-menu="1" aria-label="' + esc(T.menu) + '"><i></i></button>' +
      '<div class="dt-type">' + esc([cat, kinds].filter(Boolean).join(' · ') || 'Homebrew') + '</div>' +
      '<button class="wish dt-wish' + (on ? ' on' : '') + '" data-wish="1" aria-label="' + esc(on ? T.wishDel : T.wishAdd) + '">' + (on ? '★' : '☆') + '</button>' +
      (primary ?
        '<button class="dt-get" data-dl="0"><span class="g-ic">' + DLICON + '</span><span class="g-tx">' + esc(T.dl) + '</span><span class="g-pr">' + esc(T.free) + '</span></button>' +
        '<div class="dt-pick"><span class="kind k-' + esc(primary.inner || primary.kind) + '">' + esc((primary.inner || primary.kind).toUpperCase()) +
          (primary.inner ? '<i>' + esc(primary.kind) + '</i>' : '') + '</span><b>' + esc(primary.name) + '</b><small>' + esc(blocks(primary.size)) + '</small></div>'
        : '<div class="dt-none">' + esc(T.nofile) + '</div>') +
      '<div class="dt-scroll">' +
        '<div class="dt-desc">' + esc(x.long) + '</div>' +
        (others.length ? '<div class="dt-oth-h">' + esc(T.others) + '</div>' + others.map(function (f, i) { return dlRow(f, i + 1); }).join('') : '') +
        '<div class="dt-qr"><span class="qr"></span><span>' + esc(T.qr) + '</span></div>' +
      '</div>' +
      backBtn() +
      '<div class="dt-links">' + (x.page ? '<a href="' + esc(x.page) + '" target="_blank" rel="noopener">' + esc(T.author) + '</a>' : '') +
      (x.source ? '<a href="' + esc(x.source) + '" target="_blank" rel="noopener">' + esc(T.source) + '</a>' : '') + '</div></div>';
    bottom.innerHTML = h;
  }

  // ---------- download: a belt brings strips of 5 pearls and drops them into the app's cube ----------
  var COLS = ['#ff5a4e', '#ffc93c', '#52cf6a', '#3aa8ff', '#b46cff'];
  var GEO = { endX: 206, beltY: 74, sp: 13, gap: 34, startX: 420, mouthX: 172, mouthY: 104 };
  function startDownload(x, f) {
    var n = f.size ? nblocks(f.size) : 48, groups = Math.max(2, Math.min(10, Math.ceil(n / 24)));
    if (prefs.anim === 'short') groups = 2;
    var P = groups * 5, dur = prefs.anim === 'short' ? 1700 : Math.min(9000, Math.max(3200, 1600 + groups * 650));
    var dist = GEO.startX - GEO.endX + (groups - 1) * (5 * GEO.sp + GEO.gap) + 4 * GEO.sp;
    dl = { x: x, f: f, n: n, groups: groups, P: P, v: dist / dur, t0: performance.now(), done: false, got: 0, last: -1e9 };
    view = 'download'; render();
    requestAnimationFrame(tick);
  }
  function pearlX(i, t) { var g = Math.floor(i / 5), j = i % 5; return GEO.startX + g * (5 * GEO.sp + GEO.gap) + j * GEO.sp - dl.v * t; }
  function tick(now) {
    if (!dl || view !== 'download' || dl.done) return;
    var t = now - dl.t0, got = 0, i, el, x, y, u, pe = dl.pe, tr = dl.tr;
    for (i = 0; i < dl.P; i++) {
      x = pearlX(i, t); el = pe[i];
      if (x > GEO.endX) {                                   // riding the belt
        el.style.display = x > 412 ? 'none' : '';
        el.style.transform = 'translate(' + (x - 5).toFixed(1) + 'px,' + (GEO.beltY - 10) + 'px)'; el.style.opacity = 1;
      } else {                                              // dropping into the cube
        got++;
        u = (GEO.endX - x) / (dl.v * 320);
        if (u >= 1) { el.style.display = 'none'; continue; }
        var px = GEO.endX + (GEO.mouthX - GEO.endX) * u, py = GEO.beltY - 5 - 22 * u * (1 - u) * 2 + (GEO.mouthY - GEO.beltY + 5) * u * u;
        el.style.display = ''; el.style.transform = 'translate(' + (px - 5).toFixed(1) + 'px,' + (py - 5).toFixed(1) + 'px) scale(' + (1 - 0.45 * u).toFixed(2) + ')';
        el.style.opacity = (1 - u * 0.6).toFixed(2);
      }
    }
    for (i = 0; i < dl.groups; i++) {                       // the strips holding each group of 5
      x = pearlX(i * 5, t) - 4; var w = 5 * GEO.sp + 6, left = Math.max(x, GEO.endX - 2), vis = x + w - left;
      el = tr[i];
      if (vis <= 0 || x > 412) { el.style.display = 'none'; continue; }
      el.style.display = ''; el.style.transform = 'translateX(' + left.toFixed(1) + 'px)'; el.style.width = vis.toFixed(1) + 'px';
    }
    if (got > dl.got) dl.last = t;
    dl.got = got;
    var p = got / dl.P, e = Math.exp(-(t - dl.last) / 110);
    dl.cube.style.transform = 'scale(' + (1 + 0.07 * e).toFixed(3) + ',' + (1 - 0.06 * e).toFixed(3) + ')';
    dl.lit.style.clipPath = 'inset(' + ((1 - p) * 100).toFixed(1) + '% 0 0 0)';
    dl.belt.style.backgroundPosition = (-(dl.v * t) % 14).toFixed(1) + 'px 0';
    dl.rolls.forEach(function (r) { r.style.transform = 'rotate(' + (-(dl.v * t) * 9 % 360).toFixed(0) + 'deg)'; });
    var bar = document.getElementById('dlbar'), txt = document.getElementById('dlblk');
    if (bar) bar.style.width = (p * 100).toFixed(1) + '%';
    if (txt) txt.textContent = Math.round(p * dl.n) + ' / ' + dl.n + ' ' + (dl.n === 1 ? L().blocks1 : L().blocksN);
    if (got >= dl.P && t - dl.last > 380) {
      dl.done = true;
      prefs.hist = [{ s: dl.x.slug, f: dl.f.name, t: Date.now() }].concat(prefs.hist.filter(function (h) { return h.s !== dl.x.slug; })).slice(0, 50);
      savePrefs(); renderDownload(); return;
    }
    requestAnimationFrame(tick);
  }
  function renderDownload() {
    var x = dl.x, f = dl.f, s = '';
    if (!dl.done) {
      for (var i = 0; i < dl.groups; i++) s += '<i class="dl-strip" style="display:none"></i>';
      for (var j = 0; j < dl.P; j++) s += '<i class="dl-pearl" style="' + esc('display:none;--o:' + COLS[j % 5]) + '"></i>';
    }
    var face = 'background-image:' + cssUrl(x.icon) + ';--c:' + x.color;
    top.innerHTML = sbar() + '<div class="dl-top' + (dl.done ? ' done' : '') + '">' + head(L().dling) + '<div class="dl-floor"></div>' +
      '<div class="dl-shadow"></div><div class="dl-cube" id="dlcube"><div class="dl-lid"><i></i></div><div class="dl-face">' +
      '<i class="dim" style="' + esc(face) + '"></i><i class="lit" id="dllit" style="' + esc(face + (dl.done ? '' : ';clip-path:inset(100% 0 0 0)')) + '"></i></div></div>' +
      (dl.done ? '' : '<div class="dl-belt" id="dlbelt"><i class="roll a"></i><i class="roll b"></i></div>' + s) +
      '<div class="dl-name">' + esc(x.title) + '</div></div>';
    var n = dl.n + ' ' + (dl.n === 1 ? L().blocks1 : L().blocksN);
    bottom.innerHTML = '<div class="bt"><div class="dl-bottom panel"><div class="dl-dest">' + esc(L().dest) + '</div>' +
      (dl.done ?
        '<div class="dl-msg">' + esc(L().done) + '</div><div class="dl-blocks">' + esc(f.name + ' · ' + n) + '</div>' +
        '<div class="dl-act"><a class="pill go" href="' + esc(f.url) + '" download="' + esc(f.name) + '" rel="noopener" id="save">' + esc(L().save) + '</a>' +
        '<button class="pill" data-dlok="1">' + esc(L().ok) + '</button></div>' :
        '<div class="dl-msg">' + esc(L().downloading) + '</div><div class="dl-bar"><i id="dlbar"></i></div><div class="dl-blocks" id="dlblk">0 / ' + esc(n) + '</div>' +
        '<div class="dl-warn">' + esc(L().warn) + '</div><div class="dl-act"><button class="pill" data-dlok="1">' + esc(L().cancel) + '</button></div>') + '</div></div>';
    if (!dl.done) {
      dl.pe = top.querySelectorAll('.dl-pearl'); dl.tr = top.querySelectorAll('.dl-strip');
      dl.cube = document.getElementById('dlcube'); dl.lit = document.getElementById('dllit');
      dl.belt = document.getElementById('dlbelt'); dl.rolls = [].slice.call(top.querySelectorAll('.roll'));
    }
  }

  // ---------- input ----------
  var swiped = false;
  function onClick(e) {
    if (swiped) { swiped = false; return; }
    var b = e.target.closest('button,a'); if (!b) return;
    var d = b.dataset || {};
    if (d.hi != null) { var i = +d.hi; if (hrow === 0 && i === ha) homeAct(i); else { hrow = 0; ha = i; render(); } return; }
    if (d.ch != null) { if (+d.ch === rsel.choice) choiceAct(+d.ch); else { rsel.choice = +d.ch; render(); } return; }
    if (d.sc != null) { sCat = d.sc; render(); return; }
    if (d.sk != null) { sKind = d.sk; render(); return; }
    if (d.go) { runSearch(); return; }
    if (d.hb != null) { var k = +d.hb; if (hrow === 1 && k === hb) openDetail(fresh[k], 'home'); else { hrow = 1; hb = k; render(); } return; }
    if (d.menu) { note = ''; view = 'menu'; render(); return; }
    if (d.find) { openSearch(); return; }
    if (d.row != null) { var r = +d.row; if (r === rsel[view]) act(rowsFor(view)[r].id); else { rsel[view] = r; note = ''; render(); } return; }
    if (d.wish) { var w = prefs.wish.indexOf(cur.slug); if (w >= 0) prefs.wish.splice(w, 1); else prefs.wish.unshift(cur.slug); savePrefs(); render(); return; }
    if (d.qi != null) { if (+d.qi === qsel) openDetail(results[qsel], 'search'); else { qsel = +d.qi; render(); } return; }
    if (d.ci != null) { pickTile(+d.ci); return; }
    if (d.sort) { sortOpen = !sortOpen; ssel = ['stars', 'updated', 'name'].indexOf(sortBy); render(); return; }
    if (d.sortby) { setSort(d.sortby); return; }
    if (d.back) { back(); return; }
    if (d.dl != null) { startDownload(cur, filesOf(cur)[+d.dl]); return; }
    if (d.dlok) { dl = null; view = 'detail'; render(); return; }
  }
  function openBig(i, backTo) { var g = big[i]; openList(g.k, bigLabel(g), g.items.slice(), backTo); }
  function back() {
    if (view === 'download') { dl = null; view = 'detail'; }
    else if (sortOpen) sortOpen = false;
    else if (view === 'detail') view = from === 'search' ? 'search' : from === 'home' ? 'home' : 'list';
    else if (view === 'list') view = listBack;
    else if (view === 'cats' || view === 'settings') view = rowsBack;
    else if (view === 'choice') view = 'home';
    else if (view === 'about') view = 'settings';
    else if (view === 'menu' || view === 'search') view = 'home';
    note = '';
    if (view === 'search') bottom.innerHTML = '';
    render();
  }
  function onKey(e) {
    var k = e.key, inQ = e.target && e.target.id === 'q';
    if (inQ && k !== 'Enter' && k !== 'Escape' && k !== 'ArrowDown' && k !== 'ArrowUp') return;
    if (k === 'Escape' || (k === 'Backspace' && !inQ)) { back(); e.preventDefault(); return; }
    var lr = k === 'ArrowLeft' ? -1 : k === 'ArrowRight' ? 1 : 0, ud = k === 'ArrowUp' ? -1 : k === 'ArrowDown' ? 1 : 0;
    if (!lr && !ud && k !== 'Enter') return;
    e.preventDefault();
    if (view === 'home') {
      if (ud) hrow = ud > 0 ? 1 : 0;
      else if (lr && hrow === 0) ha = Math.max(0, Math.min(home.length - 1, ha + lr));
      else if (lr) hb = Math.max(0, Math.min(fresh.length - 1, hb + lr));
      else if (k === 'Enter') { if (hrow === 0) homeAct(ha); else openDetail(fresh[hb], 'home'); return; }
      render();
    } else if (view === 'list') {
      if (sortOpen) { if (ud) { ssel = Math.max(0, Math.min(2, ssel + ud)); render(); } else if (k === 'Enter') setSort(['stars', 'updated', 'name'][ssel]); return; }
      if (lr) moveList(lr); else if (k === 'Enter') pickTile(sel);
    } else if (rsel[view] !== undefined) {
      var rows = rowsFor(view);
      if (ud) { rsel[view] = Math.max(0, Math.min(rows.length - 1, rsel[view] + ud)); note = ''; render(); } else if (k === 'Enter') act(rows[rsel[view]].id);
    } else if (view === 'choice') {
      if (ud) { rsel.choice = Math.max(0, Math.min(choiceOpts().length - 1, rsel.choice + ud)); render(); } else if (k === 'Enter') choiceAct(rsel.choice);
    } else if (view === 'search' && k === 'Enter') runSearch();
  }
  function swipe(dx) {
    var n = (dx < 0 ? 1 : -1) * Math.max(1, Math.round(Math.abs(dx) / 55));
    if (view === 'list') moveList(n);
    else if (view === 'home') { if (hrow === 0) ha = Math.max(0, Math.min(home.length - 1, ha + n)); else hb = Math.max(0, Math.min(fresh.length - 1, hb + n)); render(); }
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
