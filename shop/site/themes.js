// eShop-U's Theme Shop on the web: the same free themes as the 3DS HOME Menu's shop, each with its download code.
// eShop-U's own are in themes/themes.json (plugin3ds/tools/site_themes.py and the global panel); Theme Plaza's come from its
// API through API, a page at a time, and their pictures and files straight from themeplaza.art.
(function () {
  var API = /^(localhost|127\.0\.0\.1)$/.test(location.hostname) ? 'http://' + location.hostname + ':8681/eshopu/plaza/web' : 'https://eshop-u-reviews.mirnuvikiara.workers.dev/themes';
  var PLAZA = 'https://themeplaza.art/';
  var TX = {
    en: { shop: 'Theme Shop', wel: 'Welcome to the Theme Shop', sub: function (n) { return n === 1 ? '1 free theme' : n.toLocaleString('en') + ' free themes'; }, find: 'Search by name or author',
      none: 'No themes found.', free: 'Free', back: 'Back', home: 'eShop-U', get: 'Get code', down: 'Download', sort: 'Order', sorts: { 'most-downloaded': 'Popular', newest: 'Newest', 'most-liked': 'Most liked', oldest: 'Oldest' }, err: 'Theme Plaza\'s themes could not be loaded. Try again later.', again: 'Try again', from: 'Theme from Theme Plaza', info: 'Details', view: 'Preview', code: 'Download code',
      copy: 'Copy code', copied: 'Copied', by: 'By ', music: 'Has its own music.', nomusic: 'No music of its own.', src: "Author's page", load: 'Loading...',
      how: 'On your Nintendo 3DS', steps: ['Open the HOME Menu settings and choose Change Theme.', 'Open the Theme Shop.', 'Choose to enter a download code.', 'Type this code and confirm.'],
      note: 'It works on a 3DS set up with eShop-U. It never expires and costs nothing.' },
    es: { shop: 'Tienda de Temas', wel: 'Te damos la bienvenida', sub: function (n) { return n === 1 ? '1 tema gratis' : n.toLocaleString('es-MX') + ' temas gratis'; }, find: 'Buscar por nombre o autor',
      none: 'No se encontró ningún tema.', free: 'Gratis', back: 'Atrás', home: 'eShop-U', get: 'Obtener código', down: 'Descargar', sort: 'Orden', sorts: { 'most-downloaded': 'Populares', newest: 'Recientes', 'most-liked': 'Más gustados', oldest: 'Antiguos' }, err: 'No se pudieron cargar los temas de Theme Plaza. Prueba más tarde.', again: 'Reintentar', from: 'Tema de Theme Plaza', info: 'Detalles', view: 'Vista previa', code: 'Código de descarga',
      copy: 'Copiar código', copied: 'Copiado', by: 'De ', music: 'Tiene música propia.', nomusic: 'Sin música propia.', src: 'Página del autor', load: 'Cargando...',
      how: 'En tu Nintendo 3DS', steps: ['Abre los ajustes del menú HOME y elige Cambiar tema.', 'Entra en la Tienda de Temas.', 'Elige introducir un código de descarga.', 'Escribe este código y confirma.'],
      note: 'Funciona en una 3DS configurada con eShop-U. No caduca y no cuesta nada.' }
  };
  var all = null, query = '', sort = 'most-downloaded', cur = null, timer = 0, asked = 0,
    found = { themes: [], page: 0, pages: 1, total: 0, busy: false, failed: false }, grand = 0, view = 'list', sel = 0, top, bot;
  function T() { return TX[document.documentElement.lang] || TX.en; }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return '&#' + c.charCodeAt(0) + ';'; }); }
  function tx(t, k) { return document.documentElement.lang !== 'es' && t[k + '_en'] || t[k]; }
  function pic(t, k) { return t.plaza ? PLAZA + 'download/' + t.id + '/preview/' + k : '/themes/i/' + encodeURIComponent(t.pic.replace('%s', k)); }
  function plain(s) { return String(s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, ''); }
  function ours() { var q = plain(query.trim()); return (all || []).filter(function (t) { return plain(t.name + ' ' + (t.name_en || '') + ' ' + t.author).indexOf(q) >= 0; }); }
  function hits() { return ours().concat(found.themes); }
  function key(t) { return (t.plaza ? 'p' : '') + t.id; }
  function ask(what) { return fetch(API + '?' + new URLSearchParams(what)).then(function (r) { if (!r.ok) throw 0; return r.json(); }); }
  function mine(t) { t.plaza = true; return t; }
  function more(fresh) {          // the next page of Theme Plaza's list; fresh: from the first one
    if (fresh) found = { themes: [], page: 0, pages: 1, total: 0, busy: false, failed: false };
    if (found.busy || found.page >= found.pages) return;
    var now = ++asked, to = found; to.busy = true; to.failed = false;
    ask({ q: query.trim(), sort: sort, page: to.page + 1 }).then(function (d) {
      if (now !== asked) return;
      var have = {}; to.themes.forEach(function (t) { have[t.id] = 1; });
      to.themes = to.themes.concat(d.themes.map(mine).filter(function (t) { return !have[t.id]; }));
      to.page++; to.pages = d.pages; to.total = d.total; to.busy = false; if (!query.trim()) grand = d.total;
      if (view === 'list') { if (to.page === 1) render(); else fill(); }
    }).catch(function () { if (now === asked) { to.busy = false; to.failed = true; if (view === 'list') fill(); } });
  }
  function fill() { var r = document.getElementById('rows'); if (r) r.innerHTML = rows(); near(); }
  function near() { var r = document.getElementById('rows'); if (r && !found.failed && r.scrollTop + r.clientHeight > r.scrollHeight - 300) more(); }
  function bar(title, isHome) {
    return '<div class="bar">' + (isHome ? '' : '<button data-a="back">' + esc(T().back) + '</button>') + '<span>' + esc(title) + '</span>' +
      (isHome ? '<button data-a="home">' + esc(T().home) + '</button>' : '') + '<button data-a="lang" aria-label="Language">' + (document.documentElement.lang === 'es' ? 'EN' : 'ES') + '</button></div>';
  }

  function rows() {
    var h = hits();
    var tail = found.failed ? '<div class="none">' + esc(T().err) + '<br><br><button class="btn" data-a="again">' + esc(T().again) + '</button></div>' : found.busy ? '<div class="more">' + esc(T().load) + '</div>' : '';
    return h.length ? h.map(function (t, i) {
      return '<button class="row' + (i === sel ? ' on' : '') + '" data-id="' + key(t) + '"><img src="' + pic(t, 'icon') + '" alt="" loading="lazy"><div><b>' + esc(tx(t, 'name')) + '</b><small>' + esc(t.author) +
        '</small></div><span class="free">' + esc(T().free) + '</span></button>';
    }).join('') + tail : tail || '<div class="none">' + esc(T().none) + '</div>';
  }
  function render() {
    var x = T(), t = cur;
    document.title = (t ? tx(t, 'name') + ' - ' : '') + 'eShop-U ' + x.shop;
    if (!all) {
      top.innerHTML = '<div class="msg">' + esc(x.load) + '</div>'; bot.innerHTML = bar(x.shop, true); return;
    }
    if (view === 'list') {
      var h = hits(), put = document.activeElement && document.activeElement.id === 'q' ? document.activeElement.selectionStart : -1;
      top.innerHTML = '<div class="wel"><h1>' + esc(x.wel) + '</h1><p>' + (grand ? esc(x.sub(all.length + grand)) : '&nbsp;') + '</p><div class="fan">' +
        [1, 2, 0].filter(function (i) { return h[i]; }).map(function (i) { return '<img src="' + pic(h[i], 'top') + '" alt="">'; }).join('') + '</div></div>';
      bot.innerHTML = bar(x.shop, true) + '<input class="find" id="q" type="search" maxlength="40" placeholder="' + esc(x.find) + '" aria-label="' + esc(x.find) + '" value="' + esc(query) + '"><select class="sort" id="s" aria-label="' + esc(x.sort) + '">' +
        Object.keys(x.sorts).map(function (k) { return '<option value="' + k + '"' + (k === sort ? ' selected' : '') + '>' + esc(x.sorts[k]) + '</option>'; }).join('') + '</select><div class="rows" id="rows">' + rows() + '</div>';
      if (put >= 0) { var q = document.getElementById('q'); q.focus(); q.setSelectionRange(put, put); }
      document.getElementById('rows').addEventListener('scroll', near);
      show(); near(); return;
    }
    if (view === 'code') {
      top.innerHTML = '<div class="steps"><h2>' + esc(x.how) + '</h2><ol>' + x.steps.map(function (s) { return '<li>' + esc(s) + '</li>'; }).join('') + '</ol></div>';
      bot.innerHTML = bar(x.code) + '<div class="sheet"><p><b>' + esc(tx(t, 'name')) + '</b></p><div class="code" id="code">' + esc(t.code) + '</div><p class="sm">' + esc(x.note) + '</p></div>' +
        '<div class="acts"><button class="btn go" data-a="copy">' + esc(x.copy) + '</button></div>';
      return;
    }
    top.innerHTML = '<img class="full" src="' + pic(t, 'top') + '" alt=""><div class="plate"><b>' + esc(tx(t, 'name')) + '</b><span>' + esc(x.by + t.author) + '</span></div>';
    bot.innerHTML = '<img class="full" src="' + pic(t, 'bottom') + '" alt="">' + bar(tx(t, 'name')) + (view === 'info' ? '<div class="sheet"><p>' + esc(tx(t, 'description')) + '</p><p>' + esc(t.music ? x.music : x.nomusic) + '</p>' + (t.plaza ? '<p><a href="' + PLAZA + 'item/' + t.id + '" target="_blank" rel="noopener">' + esc(x.from) + '</a></p>' : '') +
      (/^https:\/\//.test(t.source) ? '<p><a href="' + esc(t.source) + '" target="_blank" rel="noopener">' + esc(x.src) + '</a></p>' : '') + '</div>' : '') +
      '<div class="acts"><button class="btn" data-a="info">' + esc(view === 'info' ? x.view : x.info) + '</button>' + (t.plaza ? '<a class="btn" href="' + PLAZA + 'download/' + t.id + '" target="_blank" rel="noopener">' + esc(x.down) + '</a>' : /^\/files\//.test(t.file) ? '<a class="btn" href="' + esc(t.file) + '" download>' + esc(x.down) + '</a>' : '') + '<button class="btn go" data-a="code">' + esc(x.get) + '</button></div>';
  }
  function show() { var r = document.querySelector('.row.on'); if (r && r.scrollIntoView) r.scrollIntoView({ block: 'nearest' }); }

  function route() {          // #/9000001 a theme of ours, #/p123 one of Theme Plaza's, .../code its code
    var m = /^#\/(p?\d+)(\/code)?$/.exec(location.hash), t = m && (all || []).concat(found.themes, cur || []).filter(function (y) { return key(y) === m[1]; })[0];
    if (m && !t && m[1][0] === 'p') {
      var at = location.hash;
      ask({ id: m[1].slice(1) }).then(function (d) { if (location.hash === at && d.themes[0]) { cur = mine(d.themes[0]); route(); } }).catch(function () { if (location.hash === at) go('#/'); });
      top.innerHTML = '<div class="msg">' + esc(T().load) + '</div>'; bot.innerHTML = bar(T().shop, true); return;
    }
    cur = t || null; view = t ? (m[2] ? 'code' : 'theme') : 'list'; render();
  }
  function go(h) { location.hash = h; }
  function act(a) {
    if (a === 'back') { if (view === 'info') { view = 'theme'; render(); } else go(view === 'code' ? '#/' + key(cur) : '#/'); }
    else if (a === 'home') location.href = '/';
    else if (a === 'info') { view = view === 'info' ? 'theme' : 'info'; render(); }
    else if (a === 'code') go('#/' + key(cur) + '/code');
    else if (a === 'again') { more(!found.page); fill(); }
    else if (a === 'lang') {
      document.documentElement.lang = document.documentElement.lang === 'es' ? 'en' : 'es';
      try { localStorage.setItem('eshopu.site_lang', document.documentElement.lang); } catch (e) {}
      render();
    } else if (a === 'copy') copy();
  }
  function copy() {
    var b = document.querySelector('[data-a=copy]'), done = function () { b.textContent = T().copied; };
    function old() {          // plain http pages have no clipboard API
      var r = document.createRange(), s = getSelection(); r.selectNodeContents(document.getElementById('code'));
      s.removeAllRanges(); s.addRange(r); try { if (document.execCommand('copy')) done(); } catch (e) {}
    }
    if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(cur.code).then(done, old); else old();
  }
  function fit() { document.getElementById('con').style.setProperty('--k', Math.max(0.5, Math.min(innerWidth / 400, (innerHeight - 8) / 486)).toFixed(3)); }

  top = document.getElementById('top'); bot = document.getElementById('bot');
  bot.addEventListener('click', function (e) {
    var b = e.target.closest('button'); if (!b) return;
    if (b.dataset.id) { sel = hits().map(key).indexOf(b.dataset.id); go('#/' + b.dataset.id); } else act(b.dataset.a);
  });
  bot.addEventListener('input', function (e) { if (e.target.id === 'q') {
    query = e.target.value; sel = 0; clearTimeout(timer); timer = setTimeout(function () { more(true); fill(); }, 350);
  } });
  bot.addEventListener('change', function (e) { if (e.target.id === 's') { sort = e.target.value; sel = 0; more(true); fill(); } });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && view !== 'list') return act('back');
    if (view !== 'list' || e.target.id === 's' || (e.key !== 'ArrowDown' && e.key !== 'ArrowUp' && e.key !== 'Enter')) return;
    if (/^(BUTTON|A)$/.test(e.target.tagName) && e.key === 'Enter') return;
    var h = hits(); if (!h.length) return;
    e.preventDefault();
    if (e.key === 'Enter') return go('#/' + key(h[sel]));
    sel = Math.max(0, Math.min(h.length - 1, sel + (e.key === 'ArrowDown' ? 1 : -1)));
    var r = document.getElementById('rows'), y = r.scrollTop; r.innerHTML = rows(); r.scrollTop = y; show();
  });
  window.addEventListener('hashchange', route); window.addEventListener('resize', fit);
  fit(); render();
  fetch('/themes/themes.json', { cache: 'no-cache' }).then(function (r) { if (!r.ok) throw 0; return r.json(); })
    .then(function (d) { all = d.themes; }).catch(function () { all = []; }).then(function () { more(true); route(); });
}());
