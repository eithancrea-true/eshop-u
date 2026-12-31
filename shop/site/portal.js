(function () {
  var root = document.documentElement;
  function store(k, v) { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch (e) {} return null; }

  // ---- light / dark: follows the system until the button is pressed
  var themeBtn = document.getElementById('theme');
  function isDark() {
    var t = root.getAttribute('data-theme');
    if (t) return t === 'dark';
    return !!(window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches);
  }
  function paintMeta() {
    var m = document.querySelector('meta[name="theme-color"]');
    if (m) m.setAttribute('content', isDark() ? '#131419' : '#fbf7f4');
  }
  themeBtn.addEventListener('click', function () {
    var next = isDark() ? 'light' : 'dark';
    root.setAttribute('data-theme', next);
    store('eshopu.site_theme', next);
    paintMeta();
  });
  paintMeta();

  // ---- English / Spanish: the browser's language until one is picked
  var ES = {
    nav_faq: 'Preguntas',
    hero_title: 'La eShop de Wii U y 3DS, de vuelta con homebrew.',
    hero_lead: 'eShop-U vuelve a abrir la Nintendo eShop de tu consola con homebrew gratis, noticias y reseñas. En la 3DS también vuelven la Tienda de Temas y más.',
    open_store: 'Abrir la tienda',
    join_discord: 'Únete al Discord',
    view_repo: 'Ver en GitHub',
    unofficial: 'Proyecto no oficial, sin relación con Nintendo. Solo homebrew.',
    steps_title: 'Cómo instalarlo',
    s1_t: 'Prepara tu Wii U',
    s1_p: 'Necesitas Aroma, Mocha e Inkay (Pretendo Network).',
    s2_t: 'Agrega el plugin',
    s2_p: 'Descarga eshop-u.wps de Releases y cópialo a',
    s3_t: 'Abre la eShop',
    s3_p: 'Reinicia la consola y abre la eShop. La tienda carga sin configurar nada.',
    download: 'Descargar la última versión',
    faq_title: 'Preguntas',
    q1: '¿Qué es eShop-U?',
    a1: 'Un proyecto de fans que vuelve a abrir la Nintendo eShop de la Wii U y de la Nintendo 3DS como tienda homebrew. En la Wii U es un plugin de Aroma; en la 3DS, un plugin de Luma3DS con una app que lo instala. La tienda que abres es la de la propia consola.',
    q2: '¿Puedo conseguir juegos de pago?',
    a2: 'No. eShop-U solo instala homebrew. Los títulos comerciales se rechazan, y el saldo es una simulación: nunca se cobra dinero real.',
    q3: '¿Necesito una PC o un servidor?',
    a3: 'No. Las dos consolas usan la tienda por defecto sin configurar nada. Solo necesitas una PC si quieres montar tu propia tienda con tus apps y usuarios.',
    q4: '¿Puedo ver la tienda desde mi PC?',
    a4: 'Sí, las dos. En la tienda de Wii U, pulsa "Enviar a Wii U" en cualquier app: la consola en la misma red te ofrecerá abrirla.',
    q5: '¿Dónde pido ayuda o reporto un error?',
    a5: 'Únete al Discord y abre un ticket en #help, o abre un issue en GitHub.',
    w1: 'Apps homebrew y plugins de Aroma, instalados desde la eShop',
    w2: 'Reseñas y valoraciones compartidas entre todas las consolas',
    w3: 'Videos clásicos de la eShop, noticias y lista de deseos',
    see_wiiu: 'Ver la tienda de Wii U',
    d1: 'Homebrew por categorías, instalado en el menú HOME',
    d2: 'La Tienda de Temas del menú HOME, con temas gratis',
    d3: 'Badge Arcade y Nintendo Zone (América), y Miis especiales',
    see_3ds: 'Ver la tienda de 3DS',
    t1_t: 'Prepara tu 3DS',
    t1_p: 'Necesitas Luma3DS y Nimbus (Pretendo Network), con Pretendo elegido en Nimbus. En los ajustes de Luma (mantén SELECT al encender), activa:',
    t2_t: 'Instala eShop-U Config',
    t2_p: 'En FBI, abre Remote Install, elige Scan QR Code y apunta la cámara a este código. O instala eshopu-config.cia desde Releases.',
    t3_t: 'Instala todo',
    t3_p: 'Abre eShop-U Config, elige Instalar todo y arregla lo que te muestre. Sal con START, que reinicia la consola, y abre la Nintendo eShop.',
    download2: 'Descargar la última versión',
    guide3ds: 'Guía de 3DS y soluciones',
    q6: '¿Funciona en mi 3DS?',
    a6: 'La versión de 3DS está en beta. Está confirmada en consolas de América y en New 3DS XL y New 2DS XL de Europa; las de Japón aún no están confirmadas. Las consolas con la región cambiada pueden no funcionar.',
    q7: '¿Puedo volver a la eShop de Nintendo?',
    a7: 'Sí. En la 3DS, cambia Tienda en eShop-U Config. En la Wii U, desactiva eShop-U en el menú de plugins (L + Abajo + SELECT).',
    support_title: '¿Te gusta eShop-U?',
    support_p: 'Es gratis y lo hago en mi tiempo libre. Si quieres ayudar a que siga creciendo, puedes invitarme un café.',
    buy_coffee: 'Invítame un café',
    foot_store: 'Tienda',
    nav_codes: 'Códigos de tarjeta',
    nav_themes: 'Temas de 3DS',
    nav_3ds: '3DS',
    choose_title: 'Elige tu tienda',
    choose_lead: '¿De qué consola quieres ver homebrew?',
    choose_wiiu: 'Apps y plugins de Aroma en la eShop de Wii U',
    choose_3ds: 'Homebrew en una tienda de dos pantallas',
    choose_photos: 'Fotos de Wikimedia Commons:',
    choose_pd: 'dominio público'
  };
  // Extra Spanish text from the page's own script (codes.js).
  if (window.PORTAL_ES) for (var ek in window.PORTAL_ES) ES[ek] = window.PORTAL_ES[ek];
  var nodes = document.querySelectorAll('[data-t]'), EN = {};
  for (var i = 0; i < nodes.length; i++) EN[nodes[i].getAttribute('data-t')] = nodes[i].textContent;
  var langBtn = document.getElementById('lang');
  function setLang(l) {
    var dict = l === 'es' ? ES : EN;
    for (var i = 0; i < nodes.length; i++) {
      var k = nodes[i].getAttribute('data-t');
      if (dict[k]) nodes[i].textContent = dict[k];
    }
    root.lang = l;
    langBtn.textContent = l === 'es' ? 'EN' : 'ES';
    langBtn.setAttribute('data-l', l);
  }
  function browserLang() {
    var list = [].concat(navigator.languages || [], navigator.language || '');
    for (var i = 0; i < list.length; i++) {
      var p = String(list[i]).toLowerCase().split(/[-_]/)[0];
      if (p === 'es' || p === 'en') return p;
    }
    return 'en';
  }
  langBtn.addEventListener('click', function () {
    var next = langBtn.getAttribute('data-l') === 'es' ? 'en' : 'es';
    store('eshopu.site_lang', next);
    setLang(next);
  });
  setLang(store('eshopu.site_lang') || browserLang());

  // ---- how to install it: one console at a time (without this script both are shown)
  var tabs = document.querySelectorAll('.tabs [role=tab]');
  function showTab(n, focus) {
    for (var i = 0; i < tabs.length; i++) {
      tabs[i].setAttribute('aria-selected', i === n ? 'true' : 'false');
      tabs[i].tabIndex = i === n ? 0 : -1;
      document.getElementById(tabs[i].getAttribute('aria-controls')).hidden = i !== n;
    }
    if (focus) tabs[n].focus();
  }
  if (tabs.length) {
    tabs[0].parentNode.hidden = false;
    document.getElementById('install').className += ' tabbed';
    for (var ti = 0; ti < tabs.length; ti++) (function (n) {
      tabs[n].addEventListener('click', function () { showTab(n); });
      tabs[n].addEventListener('keydown', function (e) { if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { e.preventDefault(); showTab(1 - n, true); } });
    }(ti));
    showTab(/3ds/i.test(location.hash) || /Nintendo 3DS/i.test(navigator.userAgent) ? 1 : 0);
  }

  // ---- "Open the store": choose the Wii U or the 3DS store
  var chooser = document.getElementById('chooser'), lastFocus = null;
  function closeChooser() { if (!chooser || chooser.hidden) return; chooser.hidden = true; document.body.classList.remove('no-scroll'); if (lastFocus) lastFocus.focus(); }
  if (chooser) {
    document.addEventListener('click', function (e) {
      var opener = e.target.closest && e.target.closest('[data-choose]');
      if (opener && !(e.ctrlKey || e.metaKey || e.shiftKey || e.button)) {
        e.preventDefault(); lastFocus = opener;
        chooser.hidden = false; document.body.classList.add('no-scroll');
        var first = chooser.querySelector('.pick'); if (first) first.focus();
        return;
      }
      if (e.target === chooser || (e.target.closest && e.target.closest('[data-close]'))) closeChooser();
    });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') closeChooser(); });
  }
}());
