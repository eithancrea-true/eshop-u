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
    hero_title: 'La eShop de Wii U, de vuelta con homebrew.',
    hero_lead: 'eShop-U es un plugin de Aroma que vuelve a abrir la eShop de tu consola con apps homebrew, plugins, noticias y reseñas, con el mismo aspecto que la tienda original.',
    open_store: 'Abrir la tienda',
    join_discord: 'Únete al Discord',
    view_repo: 'Ver en GitHub',
    unofficial: 'Proyecto no oficial, sin relación con Nintendo. Solo homebrew.',
    steps_title: 'Tres pasos',
    s1_t: 'Prepara tu Wii U',
    s1_p: 'Necesitas Aroma, Mocha e Inkay (Pretendo Network).',
    s2_t: 'Agrega el plugin',
    s2_p: 'Descarga eshop-u.wps de Releases y cópialo a',
    s3_t: 'Abre la eShop',
    s3_p: 'Reinicia la consola y abre la eShop. La tienda carga sin configurar nada.',
    download: 'Descargar la última versión',
    shot_cap: 'eShop-U en el GamePad de Wii U.',
    faq_title: 'Preguntas',
    q1: '¿Qué es eShop-U?',
    a1: 'Un plugin para el entorno Aroma que abre la eShop de la propia Wii U y muestra en ella una tienda homebrew: apps, plugins de Aroma, tus juegos instalados, videos archivados de la eShop, noticias, reseñas y lista de deseos.',
    q2: '¿Puedo conseguir juegos de pago?',
    a2: 'No. eShop-U solo instala homebrew. Los títulos comerciales se rechazan, y el saldo es una simulación: nunca se cobra dinero real.',
    q3: '¿Necesito una PC o un servidor?',
    a3: 'No. El plugin ya trae una tienda por defecto. Solo necesitas una PC si quieres montar tu propia tienda con tus apps y usuarios.',
    q4: '¿Puedo ver la tienda desde mi PC?',
    a4: 'Sí. Abre la tienda aquí y en cualquier app pulsa "Enviar a Wii U": la consola en la misma red te ofrecerá abrirla.',
    q5: '¿Dónde pido ayuda o reporto un error?',
    a5: 'Únete al Discord o abre un issue en GitHub.',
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
