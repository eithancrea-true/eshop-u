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
    en: { home: 'Popular', recent: 'Recently Updated', menu: 'Menu', search: 'Search', back: 'Back', isnew: 'New',
      free: 'Free', by: 'by', loading: 'Loading…', fail: 'The catalogue could not be loaded. Try again later.',
      find: 'Name, author or kind', none: 'Nothing found.', bal: function (n) { return 'Everything is free · ' + n + ' apps'; },
      avail: 'Available now in eShop-U', authorOnly: 'Download from the author’s page', gh: 'on GitHub',
      sort: 'Sort By…', sortT: 'Sort by', sorts: { stars: 'Popularity', updated: 'Latest updates', name: 'Name' },
      prev: 'Previous', next: 'Next', page: function (a, b) { return 'Go to Page ' + a + ' / ' + b; },
      pageOf: function (a, b) { return 'Page ' + a + ' / ' + b; },
      tip: 'Did you know?\nTouch Sort By… to order this list by popularity, latest updates or name.',
      ticker: 'Every title here is free homebrew from Universal-DB · Sizes are shown in blocks (1 block = 128 KB) · Soon: scan a title’s QR code with your 3DS to open it in the eShop · ',
      blocks1: 'block', blocksN: 'blocks', dl: 'Download', nofile: 'This one has no direct download yet.',
      author: 'Author page', source: 'Source code', qr: 'QR to open it in the eShop on your 3DS: coming with the eShop-U plugin.',
      dling: 'Downloading Software', dest: 'Destination: SD Card', downloading: 'Downloading…', done: 'Download complete!',
      warn: 'Keep this page open.', save: 'Save file', ok: 'OK', cancel: 'Cancel', online: 'Internet', offline: 'Offline',
      days: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'], date: function (d) { return (d.getMonth() + 1) + '/' + d.getDate(); },
      c: { game: 'Games', utility: 'Utilities', app: 'Apps', emulator: 'Emulators', media: 'Media', 'save-tool': 'Save Tools', plugin: 'Plugins' },
      c1: { game: 'Game', utility: 'Utility', app: 'App', emulator: 'Emulator', media: 'Media', 'save-tool': 'Save tool', plugin: 'Plugin' } },
    es: { home: 'Populares', recent: 'Actualizados', menu: 'Menú', search: 'Buscar', back: 'Volver', isnew: 'Nuevo',
      free: 'Gratis', by: 'de', loading: 'Cargando…', fail: 'No se pudo cargar el catálogo. Prueba más tarde.',
      find: 'Nombre, autor o tipo', none: 'No se encontró nada.', bal: function (n) { return 'Todo es gratis · ' + n + ' programas'; },
      avail: 'Disponible ya en eShop-U', authorOnly: 'Descarga en la página del autor', gh: 'en GitHub',
      sort: 'Ordenar por…', sortT: 'Ordenar por', sorts: { stars: 'Popularidad', updated: 'Últimas actualizaciones', name: 'Nombre' },
      prev: 'Anterior', next: 'Siguiente', page: function (a, b) { return 'Ir a la página ' + a + ' / ' + b; },
      pageOf: function (a, b) { return 'Página ' + a + ' / ' + b; },
      tip: '¿Sabías que…?\nToca Ordenar por… para ordenar esta lista por popularidad, últimas actualizaciones o nombre.',
      ticker: 'Todo lo que ves aquí es homebrew gratis de Universal-DB · Los tamaños se miden en bloques (1 bloque = 128 KB) · Pronto: escanea el QR de un programa con tu 3DS para abrirlo en la eShop · ',
      blocks1: 'bloque', blocksN: 'bloques', dl: 'Descargar', nofile: 'Este todavía no tiene descarga directa.',
      author: 'Página del autor', source: 'Código fuente', qr: 'QR para abrirlo en la eShop de tu 3DS: llegará con el plugin eShop-U.',
      dling: 'Descargando programa', dest: 'Destino: tarjeta SD', downloading: 'Descargando…', done: '¡Descarga completada!',
      warn: 'No cierres esta página.', save: 'Guardar archivo', ok: 'Aceptar', cancel: 'Cancelar', online: 'Internet', offline: 'Sin conexión',
      days: ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'], date: function (d) { return d.getDate() + '/' + (d.getMonth() + 1); },
      c: { game: 'Juegos', utility: 'Utilidades', app: 'Aplicaciones', emulator: 'Emuladores', media: 'Multimedia', 'save-tool': 'Partidas guardadas', plugin: 'Plugins' },
      c1: { game: 'Juego', utility: 'Utilidad', app: 'Aplicación', emulator: 'Emulador', media: 'Multimedia', 'save-tool': 'Partidas guardadas', plugin: 'Plugin' } }
  };
  function L() { return TX[document.documentElement.lang] || TX.en; }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function nblocks(bytes) { return Math.max(1, Math.ceil((bytes || 0) / BLOCK)); }
  function blocks(bytes) { var n = nblocks(bytes); return n + ' ' + (n === 1 ? L().blocks1 : L().blocksN); }
  function cssUrl(u) { return u ? 'url("' + String(u).replace(/["\\\n]/g, '') + '")' : 'none'; }
  function safeUrl(u) { return /^https:\/\//i.test(u || '') ? u : ''; }
  function stars(n) { n = n || 0; return n >= 1000 ? (n / 1000).toFixed(n >= 10000 ? 0 : 1) + 'k' : String(n); }
  function spr(k, size, cls) {
    var s = SPR[k], f = size / Math.max(s[4], s[5]);
    return '<i class="spr' + (cls ? ' ' + cls : '') + '" style="' + esc('background-image:url(' + s[0] + ');background-size:' + (s[1] * f).toFixed(1) + 'px ' + (s[2] * f).toFixed(1) +
      'px;background-position:0 ' + (-s[3] * f).toFixed(1) + 'px;width:' + (s[4] * f).toFixed(1) + 'px;height:' + (s[5] * f).toFixed(1) + 'px') + '"></i>';
  }

  var all = [], fresh = [], big = [], failed = false;
  var view = 'loading', hrow = 0, ha = 0, hb = 0;                 // home: focused row, selection in each row
  var list = [], ltitle = '', lkey = '', sortBy = 'stars', page = 0, sel = 0, sortOpen = false, ssel = 0;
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
        for (var name in (x.downloads || {})) {
          var f = x.downloads[name], low = name.toLowerCase();
          if (!safeUrl(f.url)) continue;
          if (/\.(cia|3dsx)$/.test(low)) files.push({ name: name, url: f.url, size: f.size || 0, kind: low.slice(low.lastIndexOf('.') + 1) });
        }
        files.sort(function (a, b) { return a.kind === b.kind ? 0 : a.kind === 'cia' ? -1 : 1; });
        return { title: x.title || x.slug, author: x.author || '', icon: safeUrl(x.icon) || safeUrl(x.avatar), image: safeUrl(x.image),
          color: /^#[0-9a-f]{6}$/i.test(x.color || '') ? x.color : '#e98a2b', desc: x.description || '', long: x.long_description || x.description || '',
          cats: x.categories || [], stars: x.stars || 0, updated: x.updated || '', version: x.version || '', license: x.license_name || '',
          files: files, page: safeUrl(x.download_page), source: safeUrl(x.source), slug: x.slug };
      });
      var byStars = sorted(all, 'stars');
      fresh = sorted(all, 'updated').slice(0, 12);
      big = [{ k: 'stars', spr: 'charts', items: byStars }, { k: 'updated', spr: 'news', items: sorted(all, 'updated') }];
      CATS.forEach(function (c) {
        var items = byStars.filter(function (x) { return x.cats.indexOf(c) >= 0; });
        if (items.length) big.push({ k: c, items: items });
      });
      view = 'home'; render();
    }).catch(function () { failed = true; render(); });
  }
  function sorted(src, by) {
    var a = src.slice();
    if (by === 'updated') a.sort(function (x, y) { return x.updated < y.updated ? 1 : x.updated > y.updated ? -1 : 0; });
    else if (by === 'name') a.sort(function (x, y) { return x.title.toLowerCase() < y.title.toLowerCase() ? -1 : 1; });
    else a.sort(function (x, y) { return y.stars - x.stars; });
    return a;
  }
  function bigLabel(b) { return b.k === 'stars' ? L().home : b.k === 'updated' ? L().recent : L().c[b.k] || b.k; }

  // ---------- status bar (signal, connection, date, time, battery) ----------
  function sbar() { return '<div class="s-bar" id="sbar">' + sbarInner() + '</div>'; }
  function sbarInner() {
    var d = new Date(), t = ('0' + d.getHours()).slice(-2) + ':' + ('0' + d.getMinutes()).slice(-2), b = '';
    for (var i = 1; i <= 4; i++) b += '<b class="' + (net.on && i <= net.bars ? 'on' : '') + '" style="height:' + (2 + i * 2) + 'px"></b>';
    var segs = '', lit = Math.max(1, Math.ceil(bat.level * 4));
    for (var j = 0; j < 4; j++) segs += '<b class="' + (j < lit ? 'on' : '') + '"></b>';
    return '<i class="sig">' + b + '</i><span class="net' + (net.on ? '' : ' off') + '">' + esc(net.on ? L().online : L().offline) + '</span>' +
      '<span class="when">' + esc(L().date(d) + ' (' + L().days[d.getDay()] + ') ' + t) + '</span>' +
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
  function infoCard(x, pageMsg) {
    if (pageMsg) return '<div class="card"><span class="card-tab"><i></i></span><div class="card-page">' + esc(pageMsg) + '</div></div>';
    var kinds = x.files.map(function (f) { return f.kind.toUpperCase(); }).filter(function (k, i, a) { return a.indexOf(k) === i; }).join(' / ');
    var cat = x.cats.map(function (c) { return L().c1[c] || c; }).slice(0, 2).join(' · ');
    return '<div class="card"><span class="card-tab"><i></i></span><div class="card-h">' + esc([cat, kinds].filter(Boolean).join(' · ') || 'Homebrew') + '</div>' +
      '<div class="card-r"><span class="st">★</span> ' + esc(stars(x.stars)) + ' <small>' + esc(L().gh) + '</small></div>' +
      '<div class="card-t">' + esc(x.title) + '</div>' +
      '<div class="card-p">' + esc(x.files.length ? blocks(x.files[0].size) + ' · ' : '') + '<b>' + esc(L().free) + '</b></div>' +
      '<div class="card-a">' + esc(x.files.length ? L().avail : L().authorOnly) + '</div></div>';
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
    if (view === 'menu') return renderMenu();
    if (view === 'search') return renderSearch();
    if (view === 'detail') return renderDetail();
  }

  function renderHome() {
    var b = big[ha], x = hrow === 0 ? b.items[0] : fresh[hb];
    top.innerHTML = sbar() + '<div class="t-body home">' + banner(x, hrow === 0 ? bigLabel(b) : L().isnew) +
      '<div class="ticker"><span>' + esc(L().ticker + L().ticker) + '</span></div>' + balance() + '</div>';
    var h = '<div class="bt home">' +
      '<div class="h-bar"><button class="h-menu" data-menu="1"><i></i>' + esc(L().menu) + '</button>' +
      '<button class="h-find" data-find="1">' + esc(L().search) + '</button><button class="h-go" data-find="1" aria-label="' + esc(L().search) + '">' + spr('find', 18) + '</button></div>' +
      '<div class="row-a' + (hrow === 0 ? ' focus' : '') + '"><div class="trk" id="ra">';
    big.forEach(function (g, i) {
      var face = g.spr ? '<span class="ph">' + spr(g.spr, 30) + '</span>' : icon(g.items[0]);
      h += '<button class="bt-tile' + (i === ha ? ' sel' : '') + '" data-ha="' + i + '" aria-label="' + esc(bigLabel(g)) + '">' + face + '</button>';
    });
    h += '</div><div class="lbl">' + esc(bigLabel(b)) + '</div></div><div class="row-b' + (hrow === 1 ? ' focus' : '') + '"><div class="trk" id="rb">';
    fresh.forEach(function (y, i) {
      h += '<button class="sm-tile' + (i === hb ? ' sel' : '') + '" data-hb="' + i + '" aria-label="' + esc(y.title) + '"><span class="new">' + esc(L().isnew) + '</span>' + icon(y) + '</button>';
    });
    bottom.innerHTML = h + '</div></div></div>';
    placeHome();
  }
  function placeHome() {
    var a = document.getElementById('ra'), b = document.getElementById('rb');
    if (a) a.style.transform = 'translateX(' + (160 - (ha * 60 + 26 + 14)) + 'px)';
    if (b) b.style.transform = 'translateX(' + (160 - (hb * 50 + 20 + 8)) + 'px)';
  }

  function pages() { return Math.max(1, Math.ceil(list.length / PAGE)); }
  function tiles() {           // the tiles of the current page: [prev?] titles [next?]
    var t = [];
    if (page > 0) t.push({ nav: -1 });
    list.slice(page * PAGE, page * PAGE + PAGE).forEach(function (x) { t.push({ x: x }); });
    if (page < pages() - 1) t.push({ nav: 1 });
    return t;
  }
  function openList(key, title, items) {
    lkey = key; ltitle = title; list = items; page = 0; sel = 0; sortOpen = false;
    if (key !== 'stars' && key !== 'updated') { sortBy = 'stars'; }
    else sortBy = key;
    view = 'list'; render();
  }
  function renderList() {
    var t = tiles(), cs = t[sel] || {}, n = pages();
    var topInner = turning ? '<div class="t-wait">' + ring() + '</div>' :
      cs.nav ? '<div class="t-tip panel">' + esc(L().tip) + '</div>' : banner(cs.x, null);
    top.innerHTML = sbar() + '<div class="t-body">' + head(ltitle) + topInner + balance() + '</div>';
    var h = '<div class="bt">' + infoCard(cs.x, cs.nav ? L().page(page + 1 + cs.nav, n) : '') +
      '<div class="car"><div class="trk" id="trk">';
    t.forEach(function (it, i) {
      h += '<button class="c-tile' + (i === sel ? ' sel' : '') + (it.nav ? ' nav' : '') + '" data-ci="' + i + '" aria-label="' + esc(it.nav ? (it.nav < 0 ? L().prev : L().next) : it.x.title) + '">' +
        (it.nav ? '<span>' + esc(it.nav < 0 ? L().prev : L().next) + '</span>' : icon(it.x)) + '</button>';
    });
    h += '</div></div>' + backBtn() + '<span class="b-page">' + esc(L().pageOf(page + 1, n)) + '</span>' +
      '<button class="b-sort" data-sort="1">' + esc(L().sort) + '</button>';
    if (sortOpen) {
      h += '<div class="pop"><div class="pop-box panel"><div class="pop-h">' + esc(L().sortT) + '</div>' + ['stars', 'updated', 'name'].map(function (k, i) {
        return '<button class="pop-row' + (i === ssel ? ' sel' : '') + (k === sortBy ? ' cur' : '') + '" data-sortby="' + k + '">' + esc(L().sorts[k]) + '</button>';
      }).join('') + '</div></div>';
    }
    bottom.innerHTML = h + '</div>';
    var trk = document.getElementById('trk');
    if (trk) trk.style.transform = 'translateX(' + (160 - (sel * 54 + 23 + 12)) + 'px)';
  }
  function moveList(step) {
    var t = tiles(); sel = Math.max(0, Math.min(t.length - 1, sel + step)); render();
  }
  function turnPage(dir) {
    page += dir; sel = dir > 0 ? (page > 0 ? 1 : 0) : tiles().length - 2;
    turning = 1; render();
    setTimeout(function () { turning = 0; if (view === 'list') render(); }, 450);
  }
  function pickTile(i) {
    var t = tiles(), it = t[i]; if (!it) return;
    if (i !== sel) { sel = i; render(); return; }
    if (it.nav) turnPage(it.nav); else openDetail(it.x, 'list');
  }
  function setSort(k) {
    sortBy = k; sortOpen = false;
    var src = lkey === 'search' ? list : (big.filter(function (b) { return b.k === lkey; })[0] || { items: all }).items;
    list = sorted(src, k); page = 0; sel = 0; render();
  }

  function renderMenu() {
    top.innerHTML = sbar() + '<div class="t-body">' + head(L().menu) + banner((big[msel] || big[0]).items[0], bigLabel(big[msel] || big[0])) + balance() + '</div>';
    bottom.innerHTML = '<div class="bt"><div class="list">' + big.map(function (g, i) {
      return '<button class="row' + (i === msel ? ' sel' : '') + '" data-mi="' + i + '">' + (g.spr ? '<span class="ph s">' + spr(g.spr, 18) + '</span>' : icon(g.items[0], 's')) +
        '<b>' + esc(bigLabel(g)) + '</b><small>' + g.items.length + '</small></button>';
    }).join('') + '</div>' + backBtn() + '</div>';
  }

  function renderSearch() {
    var q = query.toLowerCase();
    results = q ? sorted(all.filter(function (y) { return (y.title + ' ' + y.author + ' ' + y.cats.join(' ') + ' ' + y.desc).toLowerCase().indexOf(q) >= 0; }), 'stars').slice(0, 60) : [];
    if (qsel >= results.length) qsel = 0;
    var x = results[qsel];
    top.innerHTML = sbar() + '<div class="t-body">' + head(L().search) + (x ? banner(x, null) : '<div class="t-banner empty"></div>') + balance() + '</div>';
    var had = document.getElementById('q'), focused = had && document.activeElement === had;
    if (!had) {
      bottom.innerHTML = '<div class="bt"><div class="h-bar"><input id="q" type="search" autocomplete="off" placeholder="' + esc(L().find) + '">' +
        '<span class="h-go">' + spr('find', 18) + '</span></div><div class="list s" id="res"></div>' + backBtn() + '</div>';
      had = document.getElementById('q'); had.value = query;
    }
    document.getElementById('res').innerHTML = (q && !results.length ? '<div class="empty">' + esc(L().none) + '</div>' : '') +
      results.map(function (y, i) { return '<button class="row' + (i === qsel ? ' sel' : '') + '" data-qi="' + i + '">' + icon(y, 's') + '<b>' + esc(y.title) + '</b><small>★ ' + stars(y.stars) + '</small></button>'; }).join('');
    if (!focused) { had.focus(); had.setSelectionRange(query.length, query.length); }
  }

  function openDetail(x, origin) { if (!x) return; cur = x; from = origin; view = 'detail'; render(); }
  function renderDetail() {
    var x = cur;
    top.innerHTML = sbar() + '<div class="t-body">' + head(x.title) + '<div class="t-detail">' + banner(x, null) +
      '<div class="t-long panel">' + esc(x.long) + '</div></div>' + balance() + '</div>';
    var h = '<div class="bt">' + infoCard(x) + '<div class="dt">' + (x.files.length ? x.files.map(function (f, i) {
      return '<button class="dt-dl" data-dl="' + i + '"><span class="kind' + (f.kind === '3dsx' ? ' x' : '') + '">' + esc(f.kind.toUpperCase()) + '</span><b>' + esc(L().dl) + '</b><small>' + esc(blocks(f.size)) + '</small></button>';
    }).join('') : '<div class="empty">' + esc(L().nofile) + '</div>') +
      '<div class="dt-qr"><span class="qr"></span><span>' + esc(L().qr) + '</span></div></div>' + backBtn() +
      '<div class="dt-links">' + (x.page ? '<a href="' + esc(x.page) + '" target="_blank" rel="noopener">' + esc(L().author) + '</a>' : '') +
      (x.source ? '<a href="' + esc(x.source) + '" target="_blank" rel="noopener">' + esc(L().source) + '</a>' : '') + '</div></div>';
    bottom.innerHTML = h;
  }

  // ---------- download: a belt brings strips of 5 pearls and drops them into the app's cube ----------
  var COLS = ['#ff5a4e', '#ffc93c', '#52cf6a', '#3aa8ff', '#b46cff'];
  var GEO = { endX: 206, beltY: 74, sp: 13, gap: 34, startX: 420, mouthX: 172, mouthY: 104 };
  function startDownload(x, f) {
    var n = nblocks(f.size), groups = Math.max(2, Math.min(10, Math.ceil(n / 24)));
    var P = groups * 5, dur = Math.min(9000, Math.max(3200, 1600 + groups * 650));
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
    if (got >= dl.P && t - dl.last > 380) { dl.done = true; renderDownload(); return; }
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
    if (d.ha != null) { var i = +d.ha; if (hrow === 0 && i === ha) openBig(i); else { hrow = 0; ha = i; render(); } return; }
    if (d.hb != null) { var k = +d.hb; if (hrow === 1 && k === hb) openDetail(fresh[k], 'home'); else { hrow = 1; hb = k; render(); } return; }
    if (d.menu) { msel = 0; view = 'menu'; render(); return; }
    if (d.find) { query = ''; qsel = 0; view = 'search'; bottom.innerHTML = ''; render(); return; }
    if (d.mi != null) { if (+d.mi === msel) openBig(+d.mi); else { msel = +d.mi; render(); } return; }
    if (d.qi != null) { if (+d.qi === qsel) openDetail(results[qsel], 'search'); else { qsel = +d.qi; render(); } return; }
    if (d.ci != null) { pickTile(+d.ci); return; }
    if (d.sort) { sortOpen = !sortOpen; ssel = ['stars', 'updated', 'name'].indexOf(sortBy); render(); return; }
    if (d.sortby) { setSort(d.sortby); return; }
    if (d.back) { back(); return; }
    if (d.dl != null) { startDownload(cur, cur.files[+d.dl]); return; }
    if (d.dlok) { dl = null; view = 'detail'; render(); return; }
  }
  function openBig(i) { var g = big[i]; openList(g.k, bigLabel(g), g.k === 'stars' || g.k === 'updated' ? g.items.slice() : g.items.slice()); }
  function back() {
    if (view === 'download') { dl = null; view = 'detail'; }
    else if (sortOpen) sortOpen = false;
    else if (view === 'detail') view = from === 'search' ? 'search' : from === 'home' ? 'home' : 'list';
    else if (view === 'list' || view === 'menu' || view === 'search') view = 'home';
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
      else if (lr && hrow === 0) ha = Math.max(0, Math.min(big.length - 1, ha + lr));
      else if (lr) hb = Math.max(0, Math.min(fresh.length - 1, hb + lr));
      else if (k === 'Enter') { if (hrow === 0) openBig(ha); else openDetail(fresh[hb], 'home'); return; }
      render();
    } else if (view === 'list') {
      if (sortOpen) { if (ud) { ssel = Math.max(0, Math.min(2, ssel + ud)); render(); } else if (k === 'Enter') setSort(['stars', 'updated', 'name'][ssel]); return; }
      if (lr) moveList(lr); else if (k === 'Enter') pickTile(sel);
    } else if (view === 'menu') {
      if (ud) { msel = Math.max(0, Math.min(big.length - 1, msel + ud)); render(); } else if (k === 'Enter') openBig(msel);
    } else if (view === 'search') {
      if (ud) { qsel = Math.max(0, Math.min(results.length - 1, qsel + ud)); render(); } else if (k === 'Enter') openDetail(results[qsel], 'search');
    }
  }
  function swipe(dx) {
    var n = (dx < 0 ? 1 : -1) * Math.max(1, Math.round(Math.abs(dx) / 55));
    if (view === 'list') moveList(n);
    else if (view === 'home') { if (hrow === 0) ha = Math.max(0, Math.min(big.length - 1, ha + n)); else hb = Math.max(0, Math.min(fresh.length - 1, hb + n)); render(); }
  }

  // ---------- sizing: the console fits the window ----------
  function fit() {
    var box = document.getElementById('fit'), con = document.getElementById('console');
    var w = Math.min(box.clientWidth, 900), h = window.innerHeight - 90;
    var k = Math.max(0.6, Math.min(2, w / 440, h / con.offsetHeight));
    con.style.setProperty('--k', k.toFixed(3));
    box.style.height = Math.ceil(con.offsetHeight * k) + 'px';
  }

  document.addEventListener('DOMContentLoaded', function () {
    top = document.getElementById('top'); bottom = document.getElementById('bottom');
    bottom.addEventListener('click', onClick);
    bottom.addEventListener('input', function (e) { if (e.target.id === 'q') { query = e.target.value; qsel = 0; render(); } });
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
    new MutationObserver(function () { if (view === 'search') bottom.innerHTML = ''; if (view !== 'download') render(); else refreshBar(); })
      .observe(document.documentElement, { attributes: true, attributeFilter: ['lang'] });
    fit(); render(); watchStatus(); load();
  });
}());
