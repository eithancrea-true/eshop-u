// eShop-U's Theme Shop on the web: the same free themes as the 3DS HOME Menu's shop, each with its download code.
// The catalogue is themes/themes.json, written by plugin3ds/tools/site_themes.py.
(function () {
  var TX = {
    en: { shop: 'Theme Shop', wel: 'Welcome to the Theme Shop', sub: function (n) { return n === 1 ? '1 free theme' : n + ' free themes'; }, find: 'Search by name or author',
      none: 'No themes found.', free: 'Free', back: 'Back', home: 'eShop-U', get: 'Get download code', info: 'Details', view: 'Preview', code: 'Download code',
      copy: 'Copy code', copied: 'Copied', by: 'By ', music: 'Has its own music.', nomusic: 'No music of its own.', src: "Author's page", fail: 'The themes could not be loaded. Try again later.', load: 'Loading...',
      how: 'On your Nintendo 3DS', steps: ['Open the HOME Menu settings and choose Change Theme.', 'Open the Theme Shop.', 'Choose to enter a download code.', 'Type this code and confirm.'],
      note: 'It works on a 3DS set up with eShop-U. It never expires and costs nothing.' },
    es: { shop: 'Tienda de Temas', wel: 'Te damos la bienvenida', sub: function (n) { return n === 1 ? '1 tema gratis' : n + ' temas gratis'; }, find: 'Buscar por nombre o autor',
      none: 'No se encontró ningún tema.', free: 'Gratis', back: 'Atrás', home: 'eShop-U', get: 'Obtener código', info: 'Detalles', view: 'Vista previa', code: 'Código de descarga',
      copy: 'Copiar código', copied: 'Copiado', by: 'De ', music: 'Tiene música propia.', nomusic: 'Sin música propia.', src: 'Página del autor', fail: 'No se pudieron cargar los temas. Prueba más tarde.', load: 'Cargando...',
      how: 'En tu Nintendo 3DS', steps: ['Abre los ajustes del menú HOME y elige Cambiar tema.', 'Entra en la Tienda de Temas.', 'Elige introducir un código de descarga.', 'Escribe este código y confirma.'],
      note: 'Funciona en una 3DS configurada con eShop-U. No caduca y no cuesta nada.' }
  };
  var all = null, failed = false, query = '', cur = null, view = 'list', sel = 0, top, bot;
  function T() { return TX[document.documentElement.lang] || TX.en; }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return '&#' + c.charCodeAt(0) + ';'; }); }
  function tx(t, k) { return document.documentElement.lang !== 'es' && t[k + '_en'] || t[k]; }
  function pic(t, k) { return '/themes/i/' + encodeURIComponent(t.pic.replace('%s', k)); }
  function plain(s) { return String(s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, ''); }
  function hits() { var q = plain(query.trim()); return (all || []).filter(function (t) { return plain(t.name + ' ' + (t.name_en || '') + ' ' + t.author).indexOf(q) >= 0; }); }
  function bar(title, isHome) {
    return '<div class="bar">' + (isHome ? '' : '<button data-a="back">' + esc(T().back) + '</button>') + '<span>' + esc(title) + '</span>' +
      (isHome ? '<button data-a="home">' + esc(T().home) + '</button>' : '') + '<button data-a="lang" aria-label="Language">' + (document.documentElement.lang === 'es' ? 'EN' : 'ES') + '</button></div>';
  }

  function rows() {
    var h = hits();
    return h.length ? h.map(function (t, i) {
      return '<button class="row' + (i === sel ? ' on' : '') + '" data-id="' + t.id + '"><img src="' + pic(t, 'icon') + '" alt=""><div><b>' + esc(tx(t, 'name')) + '</b><small>' + esc(t.author) +
        '</small></div><span class="free">' + esc(T().free) + '</span></button>';
    }).join('') : '<div class="none">' + esc(T().none) + '</div>';
  }
  function render() {
    var x = T(), t = cur;
    document.title = (t ? tx(t, 'name') + ' - ' : '') + 'eShop-U ' + x.shop;
    if (!all) {
      top.innerHTML = '<div class="msg">' + esc(failed ? x.fail : x.load) + '</div>'; bot.innerHTML = bar(x.shop, true); return;
    }
    if (view === 'list') {
      top.innerHTML = '<div class="wel"><h1>' + esc(x.wel) + '</h1><p>' + esc(x.sub(all.length)) + '</p><div class="fan">' +
        [1, 2, 0].filter(function (i) { return all[i]; }).map(function (i) { return '<img src="' + pic(all[i], 'top') + '" alt="">'; }).join('') + '</div></div>';
      bot.innerHTML = bar(x.shop, true) + '<input class="find" id="q" type="search" maxlength="40" placeholder="' + esc(x.find) + '" aria-label="' + esc(x.find) + '" value="' + esc(query) + '"><div class="rows" id="rows">' + rows() + '</div>';
      show(); return;
    }
    if (view === 'code') {
      top.innerHTML = '<div class="steps"><h2>' + esc(x.how) + '</h2><ol>' + x.steps.map(function (s) { return '<li>' + esc(s) + '</li>'; }).join('') + '</ol></div>';
      bot.innerHTML = bar(x.code) + '<div class="sheet"><p><b>' + esc(tx(t, 'name')) + '</b></p><div class="code" id="code">' + esc(t.code) + '</div><p class="sm">' + esc(x.note) + '</p></div>' +
        '<div class="acts"><button class="btn go" data-a="copy">' + esc(x.copy) + '</button></div>';
      return;
    }
    top.innerHTML = '<img class="full" src="' + pic(t, 'top') + '" alt=""><div class="plate"><b>' + esc(tx(t, 'name')) + '</b><span>' + esc(x.by + t.author) + '</span></div>';
    bot.innerHTML = '<img class="full" src="' + pic(t, 'bottom') + '" alt="">' + bar(tx(t, 'name')) + (view === 'info' ? '<div class="sheet"><p>' + esc(tx(t, 'description')) + '</p><p>' + esc(t.music ? x.music : x.nomusic) + '</p>' +
      (/^https:\/\//.test(t.source) ? '<p><a href="' + esc(t.source) + '" target="_blank" rel="noopener">' + esc(x.src) + '</a></p>' : '') + '</div>' : '') +
      '<div class="acts"><button class="btn" data-a="info">' + esc(view === 'info' ? x.view : x.info) + '</button><button class="btn go" data-a="code">' + esc(x.get) + '</button></div>';
  }
  function show() { var r = document.querySelector('.row.on'); if (r && r.scrollIntoView) r.scrollIntoView({ block: 'nearest' }); }

  function route() {          // #/9000001 a theme, #/9000001/code its code
    var m = /^#\/(\d+)(\/code)?$/.exec(location.hash), t = m && (all || []).filter(function (y) { return y.id === +m[1]; })[0];
    cur = t || null; view = t ? (m[2] ? 'code' : 'theme') : 'list'; render();
  }
  function go(h) { location.hash = h; }
  function act(a) {
    if (a === 'back') { if (view === 'info') { view = 'theme'; render(); } else go(view === 'code' ? '#/' + cur.id : '#/'); }
    else if (a === 'home') location.href = '/';
    else if (a === 'info') { view = view === 'info' ? 'theme' : 'info'; render(); }
    else if (a === 'code') go('#/' + cur.id + '/code');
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
    if (b.dataset.id) { sel = hits().map(function (t) { return t.id; }).indexOf(+b.dataset.id); go('#/' + b.dataset.id); } else act(b.dataset.a);
  });
  bot.addEventListener('input', function (e) { if (e.target.id === 'q') { query = e.target.value; sel = 0; document.getElementById('rows').innerHTML = rows(); } });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && view !== 'list') return act('back');
    if (view !== 'list' || (e.key !== 'ArrowDown' && e.key !== 'ArrowUp' && e.key !== 'Enter')) return;
    if (e.target.tagName === 'BUTTON' && e.key === 'Enter') return;
    var h = hits(); if (!h.length) return;
    e.preventDefault();
    if (e.key === 'Enter') return go('#/' + h[sel].id);
    sel = Math.max(0, Math.min(h.length - 1, sel + (e.key === 'ArrowDown' ? 1 : -1)));
    document.getElementById('rows').innerHTML = rows(); show();
  });
  window.addEventListener('hashchange', route); window.addEventListener('resize', fit);
  fit(); render();
  fetch('/themes/themes.json', { cache: 'no-cache' }).then(function (r) { if (!r.ok) throw 0; return r.json(); })
    .then(function (d) { all = d.themes; route(); }).catch(function () { failed = true; render(); });
}());
