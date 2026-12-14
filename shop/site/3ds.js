// eShop-U for 3DS (web): a two-screen store for 3DS homebrew.
// Catalogue: Universal-DB (https://db.universal-team.net), read live; every download links to the author's file.
// Everything on the screens is drawn here or in 3ds.css: no Nintendo images are used.
(function () {
  var DB = 'https://db.universal-team.net/data/full.json';
  var BLOCK = 131072;                       // 1 block = 128 KB, as the 3DS counts space
  var SKIP = { firm: 1, exploit: 1 };       // system-level entries are left out of the store

  window.PORTAL_ES = {
    nav_home: 'Inicio', nav_codes: 'Códigos de tarjeta',
    t3_title: 'eShop-U para 3DS',
    t3_lead: 'Homebrew de 3DS en una tienda de dos pantallas. Elige un programa en la pantalla de abajo para verlo arriba y descárgalo a tu tarjeta SD.',
    t3_keys: 'Consejo: usa las flechas, Enter para abrir y Esc para volver.',
    t3_credit: 'Catálogo de', t3_credit2: 'Cada descarga viene de la página de su autor.'
  };
  var TX = {
    en: { home: 'Popular', recent: 'Recently updated', cats: 'Categories', search: 'Search', open: 'Open', back: 'Back',
      free: 'Free', by: 'by', stars: 'stars', loading: 'Loading the catalogue…', fail: 'The catalogue could not be loaded. Try again later.',
      of: 'of', find: 'Name, author or kind…', none: 'Nothing found.', all: 'All',
      blocks1: 'block', blocksN: 'blocks', dl: 'Download', nofile: 'This one has no direct download yet.',
      page: 'Author page', source: 'Source code', qr: 'QR to open it in the eShop on your 3DS: coming with the eShop-U plugin.',
      dling: 'Downloading Software', dest: 'Destination: SD Card', downloading: 'Downloading…', done: 'Download complete!',
      warn: 'Keep this page open.', save: 'Save file', ok: 'OK', cancel: 'Cancel',
      c: { game: 'Games', utility: 'Utilities', app: 'Apps', emulator: 'Emulators', media: 'Media', 'save-tool': 'Save tools', plugin: 'Plugins' } },
    es: { home: 'Populares', recent: 'Actualizados', cats: 'Categorías', search: 'Buscar', open: 'Abrir', back: 'Volver',
      free: 'Gratis', by: 'de', stars: 'estrellas', loading: 'Cargando el catálogo…', fail: 'No se pudo cargar el catálogo. Prueba más tarde.',
      of: 'de', find: 'Nombre, autor o tipo…', none: 'No se encontró nada.', all: 'Todo',
      blocks1: 'bloque', blocksN: 'bloques', dl: 'Descargar', nofile: 'Este todavía no tiene descarga directa.',
      page: 'Página del autor', source: 'Código fuente', qr: 'QR para abrirlo en la eShop de tu 3DS: llegará con el plugin eShop-U.',
      dling: 'Descargando programa', dest: 'Destino: tarjeta SD', downloading: 'Descargando…', done: '¡Descarga completada!',
      warn: 'No cierres esta página.', save: 'Guardar archivo', ok: 'Aceptar', cancel: 'Cancelar',
      c: { game: 'Juegos', utility: 'Utilidades', app: 'Aplicaciones', emulator: 'Emuladores', media: 'Multimedia', 'save-tool': 'Partidas guardadas', plugin: 'Plugins' } }
  };
  function L() { return TX[document.documentElement.lang] || TX.en; }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function blocks(bytes) { var n = Math.max(1, Math.ceil((bytes || 0) / BLOCK)); return n + ' ' + (n === 1 ? L().blocks1 : L().blocksN); }
  function nblocks(bytes) { return Math.max(1, Math.ceil((bytes || 0) / BLOCK)); }
  function cssUrl(u) { return u ? 'url("' + String(u).replace(/["\\\n]/g, '') + '")' : 'none'; }
  function safeUrl(u) { return /^https:\/\//i.test(u || '') ? u : ''; }
  function stars(n) { n = n || 0; return n >= 1000 ? (n / 1000).toFixed(n >= 10000 ? 0 : 1) + 'k' : String(n); }

  var all = [], list = [], sel = 0, view = 'loading', mode = 'home', cat = null, query = '', dsel = 0, dl = null, failed = false;
  var top, bottom;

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
      setMode('home');
    }).catch(function () { failed = true; render(); });
  }
  function setMode(m, c) {
    mode = m; cat = c || null; sel = 0;
    list = all.slice();
    if (m === 'cat' && cat) list = list.filter(function (x) { return x.cats.indexOf(cat) >= 0; });
    if (m === 'recent') list.sort(function (a, b) { return a.updated < b.updated ? 1 : -1; });
    else list.sort(function (a, b) { return b.stars - a.stars; });
    view = m === 'cats' ? 'cats' : m === 'search' ? 'search' : 'home';
    render();
  }

  // ---------- drawing ----------
  var ICONS = {
    home: '<svg viewBox="0 0 16 16"><path d="M8 2 1.5 7.5h2V14h3.5v-4h2v4h3.5V7.5h2z" fill="#f08a16"/></svg>',
    recent: '<svg viewBox="0 0 16 16"><circle cx="8" cy="8" r="6" fill="none" stroke="#f08a16" stroke-width="2"/><path d="M8 4.5V8l2.5 1.5" stroke="#f08a16" stroke-width="2" fill="none" stroke-linecap="round"/></svg>',
    cats: '<svg viewBox="0 0 16 16"><g fill="#f08a16"><rect x="2" y="2" width="5" height="5" rx="1"/><rect x="9" y="2" width="5" height="5" rx="1"/><rect x="2" y="9" width="5" height="5" rx="1"/><rect x="9" y="9" width="5" height="5" rx="1"/></g></svg>',
    search: '<svg viewBox="0 0 16 16"><circle cx="7" cy="7" r="4.3" fill="none" stroke="#f08a16" stroke-width="2.2"/><path d="m10.2 10.2 3.6 3.6" stroke="#f08a16" stroke-width="2.4" stroke-linecap="round"/></svg>'
  };
  function sbar() {
    var d = new Date(), t = ('0' + d.getHours()).slice(-2) + ':' + ('0' + d.getMinutes()).slice(-2);
    return '<div class="s-bar"><span class="net">eShop-U</span><span class="bal">' + esc(L().free) + '</span><span class="clock">' + t + '</span></div>';
  }
  function tools() {
    var on = mode === 'cat' ? 'cats' : mode;
    return '<div class="tools">' + ['home', 'recent', 'cats', 'search'].map(function (k) {
      return '<button class="tool' + (on === k ? ' on' : '') + '" data-tool="' + k + '" title="' + esc(L()[k]) + '" aria-label="' + esc(L()[k]) + '">' + ICONS[k] + '</button>';
    }).join('') + '</div>';
  }
  function tileIco(x, near) {
    var s = '--c:' + x.color + ';' + (near && x.icon ? 'background-image:' + cssUrl(x.icon) : '');
    return '<i style="' + esc(s) + '">' + (x.icon ? '' : esc((x.title || '?').charAt(0).toUpperCase())) + '</i>';
  }
  function topFor(x) {
    if (!x) return sbar() + '<div class="tp-loading">' + esc(failed ? L().fail : L().loading) + '</div>';
    var hero = '<div class="tp-hero" style="' + esc('--c:' + x.color) + '">' + (x.image ? '<img src="' + esc(x.image) + '" alt="" draggable="false">' : '') + '</div>';
    var cats = x.cats.map(function (c) { return L().c[c] || c; }).join(' · ');
    var size = x.files.length ? blocks(x.files[0].size) : '';
    var card = view === 'detail' ?
      '<div class="tp-long panel">' + esc(x.long) + '</div>' :
      '<div class="tp-card panel"><div class="tp-ico" style="' + esc('--c:' + x.color + ';background-image:' + cssUrl(x.icon)) + '"></div><div class="tp-info">' +
        '<div class="tp-name">' + esc(x.title) + '</div><div class="tp-by">' + esc(L().by + ' ' + x.author) + '</div>' +
        '<div class="tp-meta"><span class="tp-stars">★ ' + stars(x.stars) + '</span><span>' + esc(cats) + '</span>' + (size ? '<span>' + esc(size) + '</span>' : '') +
        '<span class="tp-free">' + esc(L().free) + '</span></div><div class="tp-desc">' + esc(x.desc) + '</div></div></div>';
    return sbar() + '<div class="tp">' + hero + card + '</div>';
  }
  function render() {
    if (!top) return;
    var x = list[sel];
    if (view === 'download') return renderDownload();
    if (view === 'loading' || !all.length) { top.innerHTML = topFor(null); bottom.innerHTML = '<div class="bt">' + tools() + '</div>'; return; }
    top.innerHTML = topFor(view === 'cats' ? null : x);
    if (view === 'cats') top.innerHTML = sbar() + '<div class="tp-loading">' + esc(L().cats) + '</div>';
    var b = '<div class="bt">' + tools();
    if (view === 'home') {
      var label = mode === 'cat' ? (L().c[cat] || cat) : L()[mode];
      b += '<div class="b-label">' + esc(label) + '</div><div class="car"><div class="car-track" id="track">';
      for (var i = 0; i < list.length; i++) b += '<button class="tile' + (i === sel ? ' sel' : '') + '" data-i="' + i + '" aria-label="' + esc(list[i].title) + '">' + tileIco(list[i], Math.abs(i - sel) < 8) + '</button>';
      b += '</div><button class="arrow l" data-step="-1" aria-label="&lt;"></button><button class="arrow r" data-step="1" aria-label="&gt;"></button>' +
        '<div class="car-name">' + esc(x ? x.title : '') + '</div></div><div class="count">' + (list.length ? (sel + 1) + ' ' + esc(L().of) + ' ' + list.length : '') + '</div>' +
        '<div class="bbar"><span class="tiny" style="color:#8a7d66;font-size:10px">' + esc(x ? '★ ' + stars(x.stars) : '') + '</span><button class="bbtn go" data-open="1"' + (x ? '' : ' disabled') + '>' + esc(L().open) + '</button></div>';
    } else if (view === 'cats') {
      var counts = {}; all.forEach(function (y) { y.cats.forEach(function (c) { counts[c] = (counts[c] || 0) + 1; }); });
      b += '<div class="list">' + Object.keys(L().c).filter(function (c) { return counts[c]; }).map(function (c, i) {
        return '<button class="row' + (i === dsel ? ' sel' : '') + '" data-cat="' + esc(c) + '"><b>' + esc(L().c[c]) + '</b><small>' + counts[c] + '</small></button>';
      }).join('') + '</div><div class="bbar"><button class="bbtn" data-tool="home">' + esc(L().back) + '</button></div>';
    } else if (view === 'search') {
      var q = query.toLowerCase(), res = q ? all.filter(function (y) {
        return (y.title + ' ' + y.author + ' ' + y.cats.join(' ') + ' ' + y.desc).toLowerCase().indexOf(q) >= 0;
      }).sort(function (a, c) { return c.stars - a.stars; }).slice(0, 60) : [];
      list = res; if (sel >= list.length) sel = 0;
      b += '<div class="search"><input id="q" type="search" autocomplete="off" placeholder="' + esc(L().find) + '" value="' + esc(query) + '"></div><div class="list">' +
        (q && !res.length ? '<div class="empty">' + esc(L().none) + '</div>' : '') +
        res.map(function (y, i) { return '<button class="row' + (i === sel ? ' sel' : '') + '" data-pick="' + i + '"><i style="' + esc('--c:' + y.color + ';background-image:' + cssUrl(y.icon)) + '"></i><b>' + esc(y.title) + '</b><small>★ ' + stars(y.stars) + '</small></button>'; }).join('') +
        '</div><div class="bbar"><button class="bbtn" data-tool="home">' + esc(L().back) + '</button><button class="bbtn go" data-open="1"' + (list[sel] ? '' : ' disabled') + '>' + esc(L().open) + '</button></div>';
      top.innerHTML = topFor(list[sel] || null);
      if (!list[sel]) top.innerHTML = sbar() + '<div class="tp-loading">' + esc(L().search) + '</div>';
    } else if (view === 'detail') {
      b += '<div class="dt">' + (x.files.length ? x.files.map(function (f, i) {
        return '<button class="dt-dl panel" data-dl="' + i + '"><span class="kind' + (f.kind === '3dsx' ? ' x' : '') + '">.' + esc(f.kind) + '</span><b>' + esc(L().dl + ' ' + f.name) + '</b><small>' + esc(blocks(f.size)) + '</small></button>';
      }).join('') : '<div class="empty panel">' + esc(L().nofile) + '</div>') +
        '<div class="dt-qr panel"><span class="qr"></span><span>' + esc(L().qr) + '</span></div>' +
        '<div class="dt-links">' + (x.page ? '<a href="' + esc(x.page) + '" target="_blank" rel="noopener">' + esc(L().page) + '</a>' : '') +
        (x.source ? '<a href="' + esc(x.source) + '" target="_blank" rel="noopener">' + esc(L().source) + '</a>' : '') + '</div></div>' +
        '<div class="bbar"><button class="bbtn" data-back="1">' + esc(L().back) + '</button><span style="margin-left:auto;font-size:10px;color:#8a7d66">' + esc([x.version, x.license].filter(Boolean).join(' · ')) + '</span></div>';
    }
    bottom.innerHTML = b + '</div>';
    if (view === 'home') place();
    if (view === 'search') { var qi = document.getElementById('q'); if (qi && document.activeElement !== qi && !qi._f) { qi._f = 1; qi.focus(); qi.setSelectionRange(query.length, query.length); } }
  }
  function place() {
    var t = document.getElementById('track'); if (!t) return;
    t.style.transform = 'translateX(' + (160 - (sel * 74 + 32)) + 'px)';
  }
  function move(step) {
    if (!list.length) return;
    sel = Math.max(0, Math.min(list.length - 1, sel + step));
    if (view === 'home') {
      // light update: selection, names, nearby icons
      var tiles = bottom.querySelectorAll('.tile');
      for (var i = 0; i < tiles.length; i++) {
        tiles[i].className = 'tile' + (i === sel ? ' sel' : '');
        if (Math.abs(i - sel) < 8 && list[i].icon) tiles[i].firstChild.style.backgroundImage = cssUrl(list[i].icon);
      }
      bottom.querySelector('.car-name').textContent = list[sel].title;
      bottom.querySelector('.count').textContent = (sel + 1) + ' ' + L().of + ' ' + list.length;
      bottom.querySelector('.bbar .tiny').textContent = '★ ' + stars(list[sel].stars);
      top.innerHTML = topFor(list[sel]);
      place();
    } else render();
  }

  // ---------- download screen ----------
  function startDownload(x, f) {
    var n = nblocks(f.size), dur = Math.min(7000, Math.max(2600, 1800 + n * 25));
    dl = { x: x, f: f, n: n, t0: performance.now(), dur: dur, done: false };
    view = 'download';
    render();
    (function tick(t) {
      if (!dl || view !== 'download') return;
      var p = Math.min(1, (t - dl.t0) / dl.dur);
      var bar = document.getElementById('dlbar'), txt = document.getElementById('dlblk');
      if (bar) bar.style.width = (p * 100).toFixed(1) + '%';
      if (txt) txt.textContent = Math.round(p * dl.n) + ' / ' + dl.n + ' ' + (dl.n === 1 ? L().blocks1 : L().blocksN);
      if (p < 1) requestAnimationFrame(tick); else { dl.done = true; renderDownload(); }
    })(performance.now());
  }
  function renderDownload() {
    var x = dl.x, f = dl.f, orbs = '', cols = ['#ff6a3d', '#ffd23d', '#5ad36b', '#3db7ff', '#b06bff'];
    for (var i = 0; i < 9; i++) orbs += '<span class="dl-orb" style="' + esc('--o:' + cols[i % 5] + ';--d:' + (i * 0.18).toFixed(2) + 's;--y:' + ((i * 37) % 50 - 25) + 'px;top:' + (20 + (i * 13) % 30) + 'px') + '"></span>';
    top.innerHTML = sbar() + '<div class="dl-top' + (dl.done ? ' done' : '') + '"><div class="dl-head">' + esc(L().dling) + '</div><div class="dl-floor"></div><div class="dl-stream">' + orbs + '</div>' +
      '<div class="dl-cube" style="' + esc('--c:' + x.color + ';--c2:' + x.color + ';' + (x.icon ? '' : '')) + '"><b class="t"></b><b class="r"></b><b class="f" style="' + esc('background-image:' + cssUrl(x.icon)) + '"></b></div>' +
      '<div class="dl-name">' + esc(x.title) + '</div></div>';
    var n = dl.n + ' ' + (dl.n === 1 ? L().blocks1 : L().blocksN);
    bottom.innerHTML = '<div class="dl-bottom"><div class="dl-dest">' + esc(L().dest) + '</div>' +
      (dl.done ?
        '<div class="dl-msg">' + esc(L().done) + '</div><div class="dl-blocks">' + esc(f.name + ' · ' + n) + '</div>' +
        '<div style="display:flex;gap:8px"><a class="bbtn go" style="display:inline-flex;align-items:center;text-decoration:none" href="' + esc(f.url) + '" download="' + esc(f.name) + '" rel="noopener" id="save">' + esc(L().save) + '</a>' +
        '<button class="bbtn" data-dlok="1">' + esc(L().ok) + '</button></div>' :
        '<div class="dl-msg">' + esc(L().downloading) + '</div><div class="dl-bar"><i id="dlbar"></i></div><div class="dl-blocks" id="dlblk">0 / ' + esc(n) + '</div>' +
        '<div class="dl-warn">' + esc(L().warn) + '</div><button class="bbtn" data-dlok="1">' + esc(L().cancel) + '</button>') + '</div>';
  }

  // ---------- input ----------
  function onClick(e) {
    var b = e.target.closest('button,a'); if (!b) return;
    var d = b.dataset || {};
    if (d.tool) { query = ''; setMode(d.tool === 'cats' ? 'cats' : d.tool); dsel = 0; return; }
    if (d.cat) { setMode('cat', d.cat); return; }
    if (d.i != null) { var i = +d.i; if (i === sel) openDetail(); else move(i - sel); return; }
    if (d.step) { move(+d.step); return; }
    if (d.pick != null) { if (+d.pick === sel) openDetail(); else { sel = +d.pick; render(); } return; }
    if (d.open) { openDetail(); return; }
    if (d.back) { back(); return; }
    if (d.dl != null) { startDownload(list[sel], list[sel].files[+d.dl]); return; }
    if (d.dlok) { dl = null; view = 'detail'; render(); return; }
  }
  var lastView = 'home';
  function openDetail() { if (!list[sel]) return; lastView = view; view = 'detail'; render(); }
  function back() {
    if (view === 'download') { dl = null; view = 'detail'; }
    else if (view === 'detail') view = lastView === 'search' ? 'search' : 'home';
    else if (view === 'search' || view === 'cats' || mode === 'cat') { setMode('home'); return; }
    render();
  }
  function onKey(e) {
    if (e.target && e.target.id === 'q' && e.key !== 'Enter' && e.key !== 'Escape' && e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    var k = e.key;
    if (k === 'Escape' || k === 'Backspace' && e.target.tagName !== 'INPUT') { back(); e.preventDefault(); return; }
    if (view === 'home' && (k === 'ArrowLeft' || k === 'ArrowRight')) { move(k === 'ArrowLeft' ? -1 : 1); e.preventDefault(); }
    else if (view === 'search' && (k === 'ArrowUp' || k === 'ArrowDown')) { sel = Math.max(0, Math.min(list.length - 1, sel + (k === 'ArrowUp' ? -1 : 1))); render(); e.preventDefault(); }
    else if (view === 'cats' && (k === 'ArrowUp' || k === 'ArrowDown' || k === 'Enter')) {
      var rows = bottom.querySelectorAll('[data-cat]');
      if (k === 'Enter' && rows[dsel]) { setMode('cat', rows[dsel].getAttribute('data-cat')); dsel = 0; }
      else { dsel = Math.max(0, Math.min(rows.length - 1, dsel + (k === 'ArrowUp' ? -1 : 1))); render(); }
      e.preventDefault();
    } else if (k === 'Enter' && (view === 'home' || view === 'search')) { openDetail(); e.preventDefault(); }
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
    bottom.addEventListener('input', function (e) { if (e.target.id === 'q') { query = e.target.value; sel = 0; render(); } });
    bottom.addEventListener('wheel', function (e) { if (view === 'home') { e.preventDefault(); move((e.deltaY || e.deltaX) > 0 ? 1 : -1); } }, { passive: false });
    document.addEventListener('keydown', onKey);
    // touch: swipe the carousel left or right
    var sx = null;
    bottom.addEventListener('pointerdown', function (e) { if (view === 'home' && e.target.closest('.car')) sx = e.clientX; });
    bottom.addEventListener('pointerup', function (e) {
      if (sx === null) return;
      var dx = e.clientX - sx; sx = null;
      if (Math.abs(dx) > 24) move(dx < 0 ? Math.max(1, Math.round(-dx / 60)) : -Math.max(1, Math.round(dx / 60)));
    });
    window.addEventListener('resize', fit);
    new MutationObserver(function () { render(); }).observe(document.documentElement, { attributes: true, attributeFilter: ['lang'] });
    fit(); render(); load();
    setInterval(function () { var c = top.querySelector('.clock'); if (c) { var d = new Date(); c.textContent = ('0' + d.getHours()).slice(-2) + ':' + ('0' + d.getMinutes()).slice(-2); } }, 20000);
  });
}());
