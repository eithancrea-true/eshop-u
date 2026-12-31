/*
 * eShop-U front-end. Layout and flow modeled on the Wii U eShop.
 * ES5 only (the applet is NX 3.0 / old WebKit): var, function, no arrow functions, no fetch.
 *
 * Navigation: the applet's NATIVE cursor (all buttons are <a href>, A/taps arrive as clicks).
 * Pages use the URL hash so the native B button (history back) works.
 * Texts: js/i18n.js (8 languages, chosen in Settings).
 * Catalog: catalog.json (this store) + the Homebrew App Store list (hb-app.store), read through /__hbas__/.
 */
(function () {
  var VERSION = '1.7.3'; // kept equal to the plugin's ESHOPU_VERSION by scripts/update_plugin_update_static.py

  // ------------------------------------------------------------------ utils
  function $(id) { return document.getElementById(id); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function initials(name) {
    var p = String(name || '?').split(' ');
    return (p[0] ? p[0].charAt(0) : '?') + (p[1] ? p[1].charAt(0) : '');
  }
  function shade(hex, pct) {
    var m = /^#?([0-9a-f]{6})$/i.exec(hex || '');
    if (!m) return hex;
    var n = parseInt(m[1], 16), r = n >> 16, g = (n >> 8) & 255, b = n & 255;
    function f(c) { c = Math.round(c + (pct > 0 ? (255 - c) : c) * pct); return Math.max(0, Math.min(255, c)); }
    return 'rgb(' + f(r) + ',' + f(g) + ',' + f(b) + ')';
  }
  function hasClass(el, c) { return (' ' + el.className + ' ').indexOf(' ' + c + ' ') >= 0; }
  function addClass(el, c) { if (!hasClass(el, c)) el.className = (el.className + ' ' + c).replace(/^\s+/, ''); }
  function delClass(el, c) { el.className = (' ' + el.className + ' ').replace(' ' + c + ' ', ' ').replace(/^\s+|\s+$/g, ''); }

  var PC_WEB = /(^|\.)eshop-u\.surge\.sh$/i.test(location.hostname) || /(?:^|[?&])preview=1(?:&|$)/.test(location.search || '');
  var ARCHIVE_PROXY = false, ARCHIVE_PROXY_PROBED = PC_WEB;
  function probeArchiveProxy() {
    if (PC_WEB) return;
    var x = new XMLHttpRequest();
    x.onreadystatechange = function () {
      if (x.readyState !== 4) return;
      ARCHIVE_PROXY = x.status === 200 && x.responseText === 'archive-proxy-v1';
      ARCHIVE_PROXY_PROBED = true;
      if (parseHash().view === 'archive-video') route();
    };
    try { x.open('GET', '/__plugin__/archive-proxy', true); x.send(null); }
    catch (e) { ARCHIVE_PROXY_PROBED = true; }
  }
  probeArchiveProxy();
  var HBAS_MEDIA = PC_WEB ? 'https://wiiu.cdn.fortheusers.org' : '/__hbas__';
  var PC_GUEST = '';
  if (PC_WEB) {
    try {
      PC_GUEST = localStorage.getItem('eshopu.pc_guest') || '';
      if (!/^guest_[a-f0-9]{10}$/.test(PC_GUEST)) {
        PC_GUEST = 'guest_' + (Math.random().toString(16) + '00000').substr(2, 5) + (Math.random().toString(16) + '00000').substr(2, 5);
        localStorage.setItem('eshopu.pc_guest', PC_GUEST);
      }
    } catch (e) { PC_GUEST = 'guest_' + (Math.random().toString(16) + '00000').substr(2, 5) + (Math.random().toString(16) + '00000').substr(2, 5); }
  }

  // Beacon to the PC server log (/__eshopu__/event?e=...)
  var reported = {};
  function report(ev, once) {
    if (once) { if (reported[ev]) return; reported[ev] = 1; }
    try { new Image().src = '/__eshopu__/event?e=' + encodeURIComponent(ev) + '&t=' + new Date().getTime(); } catch (e) {}
    if (PC_WEB && PC_GUEST) {
      var what = '', item = '';
      if (/^ui-start:/.test(ev)) what = 'store-open';
      else if (/^buy:/.test(ev)) { what = 'buy'; item = ev.split(':')[1] || ''; }
      else if (/^guest-credit:/.test(ev)) what = 'guest-credit';
      else if (/^pc-download:/.test(ev)) { what = 'download'; item = ev.split(':')[1] || ''; }
      if (what) try {
        var last = parseInt(localStorage.getItem('eshopu.pc_event_' + what) || '0', 10) || 0;
        var now = new Date().getTime();
        if (now - last > 4000) {
          localStorage.setItem('eshopu.pc_event_' + what, String(now));
          new Image().src = 'https://api.nshop-u.com/event?user=' + encodeURIComponent(PC_GUEST) +
            '&name=PC%20Guest&what=' + encodeURIComponent(what) + '&id=' + encodeURIComponent(item) + '&t=' + now;
        }
      } catch (e) {}
    }
  }
  window.onerror = function (msg, url, line) { report('js-error:' + msg + '@' + line); };
  report('ui-start:' + VERSION);

  // ------------------------------------------------------------------ storage
  var WLS = null;
  try { WLS = window.wiiuLocalStorage || null; } catch (e) {}
  function load(key, def) {
    var v = null;
    try { if (WLS) v = WLS.getItem('eshopu.' + key); } catch (e) {}
    if (v == null || v === '') { try { v = window.localStorage.getItem('eshopu.' + key); } catch (e) {} }
    if (v != null && v !== '') { try { return JSON.parse(v); } catch (e) {} }
    return def;
  }
  function save(key, val) {
    var s = JSON.stringify(val);
    try { if (WLS) { WLS.setItem('eshopu.' + key, s); if (WLS.write) WLS.write(); } } catch (e) { report('wls-error:' + e, true); }
    try { window.localStorage.setItem('eshopu.' + key, s); } catch (e) {}
  }

  // User-selectable accent palette. Injected rules also work on older WebKit versions
  // that cannot be assumed to support CSS custom properties.
  var ACCENT_COLORS = {
    orange: { main: '#f07a1a', bright: '#ff8a00', hot: '#ff7d00', light: '#f39a1e', deep: '#c75d0c', soft: '#ffb347', text: '#e05a00', iconHue: 0 },
    blue: { main: '#2877cf', bright: '#2588e5', hot: '#1768bd', light: '#3b91df', deep: '#124e91', soft: '#66b0f4', text: '#185a9e', iconHue: 182 },
    green: { main: '#238b4c', bright: '#2aa55b', hot: '#237c43', light: '#43ae65', deep: '#166333', soft: '#72cf8d', text: '#18763d', iconHue: 90 },
    pretendo: { main: '#7650b8', bright: '#8d63d2', hot: '#633d9e', light: '#9268cc', deep: '#512f83', soft: '#b08be3', text: '#644093', iconHue: 242 },
    protarium: { main: '#c44756', bright: '#d95863', hot: '#a93243', light: '#d04d58', deep: '#942b3a', soft: '#ed7e88', text: '#a92d3f', iconHue: 322 }
  };
  var ACCENTS = [
    { id: 'orange', label: 'accent_orange' }, { id: 'blue', label: 'accent_blue' }, { id: 'green', label: 'accent_green' },
    { id: 'pretendo', label: 'accent_pretendo' }, { id: 'protarium', label: 'accent_protarium' }
  ];
  var ACCENT = load('accent', 'orange');
  if (!ACCENT_COLORS[ACCENT]) ACCENT = 'orange';
  var DARK_MODE = !!load('dark_mode', false);
  var SHOW3DS = load('show3ds', true) !== false;   // Settings > Appearance: Nintendo 3DS software in the lists
  // PC portal, dark mode: the side-menu and top-bar sheets are made dark in the browser from the original
  // sheets, with the same method the plugin uses on the console (src/flim.cpp dark_icon_sheet): neutral
  // grey/white pixels get their lightness inverted, and accent pixels blended into white details lose
  // the white part. Nothing derived from Nintendo's images is published; each browser makes its own.
  var PC_DARK = { menu: null, top: null, busy: false };
  function darkGrey(lum, o, i) {
    var v = 46 + Math.floor((255 - lum) * (226 - 46) / 255);
    o[i] = v > 4 ? v - 4 : 0; o[i + 1] = v; o[i + 2] = v + 6 > 255 ? 255 : v + 6;
  }
  function darkIconSheet(px, w, h, firstRow) {
    var n = w * h, src = new Uint8ClampedArray(px), flag = new Uint8Array(n), stack = new Uint32Array(n), sp = 0;
    var hist = [new Uint32Array(256), new Uint32Array(256), new Uint32Array(256)], nAcc = 0, x, y, i, j, k;
    for (y = firstRow; y < h; y++)
      for (x = 0; x < w; x++) {
        i = (y * w + x) * 4;
        if (!src[i + 3]) continue;
        var hi = Math.max(src[i], src[i + 1], src[i + 2]), lo = Math.min(src[i], src[i + 1], src[i + 2]);
        if (hi - lo <= 40) {
          flag[y * w + x] = 3;
          stack[sp++] = y * w + x;
          darkGrey(Math.floor((src[i] * 30 + src[i + 1] * 59 + src[i + 2] * 11) / 100), px, i);
        } else if (src[i + 3] === 255 && hi - lo > 100) {
          hist[0][src[i]]++; hist[1][src[i + 1]]++; hist[2][src[i + 2]]++; nAcc++;
        }
      }
    if (!nAcc) return;
    var acc = [0, 0, 0], dark = [0, 0, 0], span = 0;
    for (k = 0; k < 3; k++) {
      var c = 0, v = 0;
      while (v < 255 && c + hist[k][v] <= nAcc / 2) c += hist[k][v++];
      acc[k] = v;
    }
    darkGrey(255, dark, 0);
    for (k = 0; k < 3; k++) span += (255 - acc[k]) * (255 - acc[k]);
    if (span < 1) span = 1;
    function whiteness(i) {
      var t = 0;
      for (var k = 0; k < 3; k++) t += (src[i + k] - acc[k]) * (255 - acc[k]);
      t /= span;
      return t < 0 ? 0 : (t > 1 ? 1 : t);
    }
    while (sp) {
      var m = stack[--sp], my = Math.floor(m / w), mx = m % w, yy, xx;
      for (yy = my > firstRow ? my - 1 : my; yy <= my + 1 && yy < h; yy++)
        for (xx = mx ? mx - 1 : 0; xx <= mx + 1 && xx < w; xx++) {
          j = yy * w + xx;
          if (!(flag[j] & 2) && src[j * 4 + 3] && whiteness(j * 4) > 0.2) { flag[j] |= 2; stack[sp++] = j; }
        }
    }
    for (y = firstRow; y < h; y++)
      for (x = 0; x < w; x++) {
        j = y * w + x; i = j * 4;
        if (!src[i + 3] || (flag[j] & 1)) continue;
        var near = (flag[j] & 2) !== 0;
        for (var y2 = y >= firstRow + 2 ? y - 2 : firstRow; !near && y2 <= y + 2 && y2 < h; y2++)
          for (var x2 = x >= 2 ? x - 2 : 0; !near && x2 <= x + 2 && x2 < w; x2++) near = (flag[y2 * w + x2] & 2) !== 0;
        if (!near) continue;
        var t = whiteness(i);
        if (t <= 0) continue;
        for (k = 0; k < 3; k++) px[i + k] = Math.round(src[i + k] - t * (255 - dark[k]));
      }
  }
  function makeDarkSheet(url, firstRow, done) {
    var im = new Image();
    im.crossOrigin = 'anonymous';
    im.onload = function () {
      try {
        var cv = document.createElement('canvas');
        cv.width = im.width; cv.height = im.height;
        var cx = cv.getContext('2d');
        cx.drawImage(im, 0, 0);
        var d = cx.getImageData(0, 0, cv.width, cv.height);
        darkIconSheet(d.data, cv.width, cv.height, firstRow);
        cx.putImageData(d, 0, 0);
        done(cv.toDataURL('image/png'));
      } catch (e) { done(null); }
    };
    im.onerror = function () { done(null); };
    im.src = url;
  }
  function pcDarkSheets(menuUrl, topUrl) {
    if (PC_DARK.busy || (PC_DARK.menu && PC_DARK.top)) return;
    PC_DARK.busy = true;
    makeDarkSheet(menuUrl, 386, function (m) {
      makeDarkSheet(topUrl, 0, function (t) {
        PC_DARK.menu = m; PC_DARK.top = t;
        if (m || t) applyAccent();
      });
    });
  }
  function applyAccent() {
    var c = ACCENT_COLORS[ACCENT] || ACCENT_COLORS.orange;
    var sprite = ACCENT === 'orange' ? '' : '-' + ACCENT;
    var spriteSet = 'menu' + sprite + (DARK_MODE ? '-dark' : '');
    var topSet = 'top' + sprite + (DARK_MODE ? '-dark' : '');
    var pageSet = 'pagination' + sprite + (DARK_MODE ? '-dark' : '');
    // Nintendo's legacy CDN now rejects direct browser requests; load the archived originals directly
    // from their existing public asset source instead of publishing copied Nintendo images here.
    var nativeUi = 'https://raw.githubusercontent.com/Greeeeen-lol/Greeeeen-lol.github.io/main/geisha_wup.cdn.nintendo.net/geisha-wup.cdn.nintendo.net/geisha/image/';
    var menuSprite = 'url(' + nativeUi + 'menu-s86d7c3ff7b.png)';
    var topSprite = 'url(' + nativeUi + 'top-sf60fceedc4.png)';
    var pcDark = PC_WEB && DARK_MODE;
    if (pcDark) {
      pcDarkSheets(nativeUi + 'menu-s86d7c3ff7b.png', nativeUi + 'top-sf60fceedc4.png');
      if (PC_DARK.menu) menuSprite = 'url(' + PC_DARK.menu + ')';
      if (PC_DARK.top) topSprite = 'url(' + PC_DARK.top + ')';
    }
    var pageSprite = 'url(' + nativeUi + 'pagination-s043213fe99.png)';
    var iconFilter = 'hue-rotate(' + (c.iconHue || 0) + 'deg)' + (DARK_MODE && !(pcDark && PC_DARK.menu) ? ' brightness(1.32)' : '');
    var pcIcons = PC_WEB ?
      '#side .hint{background-image:' + menuSprite + '!important;background-repeat:no-repeat!important;background-size:auto!important;color:transparent!important;}' +
      '#side-home .hint{background-position:0 -430px!important;}#side-mymenu .hint{background-position:0 -474px!important;}' +
      '#side-balance .hint{background-position:0 -880px!important;}#side-search .hint{background-position:0 -674px!important;}#side-back .hint{background-position:0 -386px!important;}' +
      '#side-balance .side-ico{width:64px!important;height:54px!important;background-image:' + menuSprite + '!important;background-repeat:no-repeat!important;background-position:0 -718px!important;background-size:auto!important;}' +
      '#side-balance:focus .side-ico,#side-balance.pressed .side-ico,#side-balance:active .side-ico{background-position:0 -826px!important;}' +
      '#side-search .side-ico{width:52px!important;height:52px!important;background-image:' + menuSprite + '!important;background-repeat:no-repeat!important;background-position:0 -924px!important;background-size:auto!important;}' +
      '#side-search:focus .side-ico,#side-search.pressed .side-ico,#side-search:active .side-ico{background-position:0 -1028px!important;}' +
      '#side-back .ico-back{width:50px!important;height:56px!important;background-image:' + menuSprite + '!important;background-repeat:no-repeat!important;background-position:0 -518px!important;background-size:auto!important;}' +
      '#side-back:focus .ico-back,#side-back.pressed .ico-back,#side-back:active .ico-back{background-position:0 -574px!important;}' +
      '#side-back .ico-close{width:42px!important;height:44px!important;background-image:' + menuSprite + '!important;background-repeat:no-repeat!important;background-position:0 -630px!important;background-size:auto!important;}' +
      // body.pc-web prefix: outranks eshop.css's dark-mode 'filter:none' for these icons
      'body.pc-web #side .hint,body.pc-web #side-balance .side-ico,body.pc-web #side-search .side-ico,body.pc-web #side-back .side-ico,body.pc-web #topbar .top-ico,body.pc-web .pg-arrow{-webkit-filter:' + iconFilter + '!important;filter:' + iconFilter + '!important;}' +
      // the News dot sits inside the News icon, which is already tinted: don't tint it twice
      'body.pc-web #topbar .news-dot{-webkit-filter:none!important;filter:none!important;}' +
      /* Keep the original eShop sprite sheet on the PC portal too. The PC rule in
         eshop.css must keep its native pixel size or the sheet gets squeezed into
         each icon box after the page switches to PC layout. */
      '#topbar .top-ico{background-image:' + topSprite + '!important;background-repeat:no-repeat!important;background-size:auto!important;}' +
      '#topbar .ico-pencil{background-position:0 0!important;}#topbar .ico-charts{background-position:0 -123px!important;}#topbar .ico-news{background-position:0 -38px!important;}' +
      '#topbar .top-search .ico-search-o{background-position:0 -165px!important;}' +
      '.pg-arrow{background-image:' + pageSprite + '!important;background-repeat:no-repeat!important;background-size:auto!important;position:static!important;}' +
      '.pg-prev{background-position:0 -122px!important;}.pg-next{background-position:0 -184px!important;}' +
      '.pg-prev:focus,.pg-prev.pressed{background-position:0 -246px!important;}.pg-next:focus,.pg-next.pressed{background-position:0 -308px!important;}' :
      '#side .hint,#side-balance .side-ico,#side-search .side-ico,#side-back .side-ico.ico-back,#side-back .side-ico.ico-close,.vw-close{' +
      'background-image:url(/ninja/img/geisha/' + spriteSet + '.png?v=162)!important;}' +
      (DARK_MODE ? 'body.dark-mode #side-back .side-ico.ico-back,body.dark-mode #side-back:focus .side-ico.ico-back,' +
        'body.dark-mode #side-back.pressed .side-ico.ico-back,body.dark-mode #side-back:active .side-ico.ico-back{' +
        'background-image:url(/ninja/img/geisha/' + spriteSet + '.png?v=162)!important;}' : '') +
      '#topbar .top-ico{background-image:url(/ninja/img/geisha/' + topSet + '.png?v=162)!important;}' +
      '.pg-arrow{background-image:url(/ninja/img/geisha/' + pageSet + '.png?v=134)!important;}';
    // Search page button: the side menu's highlighted Search icon from the original sprite.
    var sfGoIco = '.sf-go .sf-go-ico{background-image:' + (PC_WEB ? menuSprite : 'url(/ninja/img/geisha/' + spriteSet + '.png?v=162)') +
      '!important;background-repeat:no-repeat!important;background-position:0 -1028px!important;background-size:auto!important;' +
      '-webkit-filter:' + (PC_WEB ? iconFilter : 'none') + '!important;filter:' + (PC_WEB ? iconFilter : 'none') + '!important;}';
    var css = '#top-search,.top-search{border-color:' + c.main + '!important;}' + pcIcons + sfGoIco +
      (DARK_MODE ? 'body.dark-mode #side .hint{background-image:url(/ninja/img/geisha/menu' + sprite + '.png?v=136)!important;}' : '') +
      '.badge{color:' + c.text + '!important;}.tp-stars{color:' + c.light + '!important;}' +
      '.lrow .rank{color:' + c.main + '!important;}.lrow.sel{border-color:' + c.main + '!important;}' +
      '.tab.on{background:' + c.main + '!important;background:-webkit-linear-gradient(top,' + c.soft + ' 0%,' + c.main + ' 100%)!important;border-color:' + c.deep + '!important;}' +
      '.pill-tab.on{background:' + c.light + '!important;background:-webkit-linear-gradient(top,' + c.soft + ' 0%,' + c.main + ' 100%)!important;}' +
      '.spinner{border-top-color:' + c.main + '!important;}.sec{border-left-color:' + c.light + '!important;}' +
      '.tsec:before{background-color:' + c.bright + '!important;}' +
      '.pg.on{background:' + c.main + '!important;background:-webkit-linear-gradient(top,' + c.soft + ' 0%,' + c.bright + ' 100%)!important;}' +
      '.side-item:focus .side-label,.side-item.pressed .side-label,.side-item:active .side-label,.side-item.cur .side-label,' +
      '.side-bottom.light:focus .side-label,.side-bottom.light.pressed .side-label,.side-bottom.light:active .side-label,' +
      'body.dark-mode #side-back.side-bottom.light:focus .side-label,body.dark-mode #side-back.side-bottom.light.pressed .side-label,' +
      'body.dark-mode #side-back.side-bottom.light:active .side-label,' +
      '.dlg-small,.sim-note,.rvopt.sel{color:' + c.hot + '!important;}' +
      '.sw-waves i{border-right-color:' + c.bright + '!important;}.sw-btn-ico:before,.sw-btn-ico:after{border-top-color:' + c.bright + '!important;}' +
      '.sw-recv .sw-padscreen,.sw-done .sw-padscreen{background:' + c.main + '!important;' +
      'background:-webkit-linear-gradient(top,' + c.soft + ' 0%,' + c.main + ' 100%)!important;background:linear-gradient(' + c.soft + ',' + c.main + ')!important;}' +
      '.side-bottom.light:focus,.side-bottom.light.pressed,.side-bottom.light:active{color:' + c.hot + '!important;}' +
      '.selbox:focus,.selbox.pressed,.selbox.focus,.erow-main:focus,.erow-main.pressed,.ncard:focus,.ncard.pressed,' +
      '.portrait:focus .pt-art,.portrait.pressed .pt-art,.shot3:focus,.shot3.pressed,.rvopt.sel,.cc-tbtn.sel,' +
      '.rel-btn:focus,.rel-btn.pressed{border-color:' + c.bright + '!important;}' +
      '.erow-buy:focus,.erow-buy.pressed,.erow-wish:focus,.erow-wish.pressed{box-shadow:inset 0 0 0 3px ' + c.bright + '!important;}' +
      '.pg:focus,.pg.pressed{box-shadow:0 0 0 3px ' + c.bright + ',0 3px 10px 0 rgba(0,0,0,.6)!important;}' +
      '.selbox:focus,.selbox.pressed,.selbox.focus{box-shadow:0 0 0 2px ' + c.bright + '!important;}' +
      '.chev{border-right-color:' + c.bright + '!important;border-bottom-color:' + c.bright + '!important;}' +
      '.rel-btn:focus .rel-arr,.rel-btn.pressed .rel-arr{border-color:' + c.bright + '!important;}' +
      '.ico-home,.ico-pencil,.ico-charts,.ico-news,.ico-check,.ico-list,.ico-download,.ico-gear,.ico-funds,.ico-music,.ico-dpad{' +
      '-webkit-filter:hue-rotate(' + c.iconHue + 'deg);filter:hue-rotate(' + c.iconHue + 'deg);}' +
      '.fi-prepaid,.fi-credit{-webkit-filter:hue-rotate(' + c.iconHue + 'deg);filter:hue-rotate(' + c.iconHue + 'deg);}' +
      // The console's plugin serves ready-tinted sheets, so no filter there; the PC tints the originals (iconFilter above).
      (PC_WEB ? '' : '#topbar .top-ico,#side-balance .side-ico,#side-search .side-ico,#side-back .side-ico{-webkit-filter:none!important;filter:none!important;}') +
      '.upd-bar,#ticker-txt{color:' + c.text + '!important;}.dl-badge{background:' + c.bright + '!important;}' +
      '.accent-btn.sel{border-color:' + c.bright + '!important;}' +
      '.rd-row.on .rd,.cb-row.on .cb-d{background:' + c.bright + '!important;border-color:' + c.main + '!important;}' +
      '.set-ico{color:' + c.bright + '!important;}' + '.nd-url{color:' + c.bright + ';}' + '.selbox-btn .tri{border-top-color:' + c.main + '!important;}' +
      '.dl-tab.on{background:' + c.main + '!important;background:-webkit-linear-gradient(top,' + c.soft + ' 0%,' + c.bright + ' 100%)!important;background:linear-gradient(' + c.soft + ',' + c.bright + ')!important;}' +
      '.sf-h{border-left-color:' + c.light + '!important;}.fund-warn{color:' + (DARK_MODE ? c.soft : c.hot) + '!important;}' +
      (PC_WEB && c.iconHue ? '.gi.gt img{-webkit-filter:hue-rotate(' + c.iconHue + 'deg);filter:hue-rotate(' + c.iconHue + 'deg);}' : '') +
      '.dark-mode .tick.ico-check:after,.dark-mode .chk.ico-check:after{border-color:' + c.bright + '!important;}';
    var iconNames = ['home','pencil','charts','news','check','list','download','gear','activity','funds','music','dpad','search-o'];
    var iconCss = '', ii;
    for (ii = 0; ii < iconNames.length; ii++)
      iconCss += '.ico-' + iconNames[ii] + '{background-image:url(/ninja/img/' + iconNames[ii] + sprite + (DARK_MODE ? '-dark' : '') + '.svg?v=156)!important;-webkit-filter:none!important;filter:none!important;}';
    // The console gets the money icons (themed) from its plugin; the PC store loads the archived originals
    // and tints them, and draws the screenshot viewer with the archived dialog background and arrows.
    if (PC_WEB) {
      var arch = 'https://raw.githubusercontent.com/Greeeeen-lol/Greeeeen-lol.github.io/main/geisha_wup.cdn.nintendo.net/geisha-wup.cdn.nintendo.net/geisha/image/';
      var hue = c.iconHue ? '-webkit-filter:hue-rotate(' + c.iconHue + 'deg)!important;filter:hue-rotate(' + c.iconHue + 'deg)!important;' : '-webkit-filter:none!important;filter:none!important;';
      iconCss += '.fi-prepaid{background-image:url(' + arch + 'money/ico_money06_prepaid.png)!important;' + hue + '}' +
        '.fi-credit{background-image:url(' + arch + 'buy/ico_money06_credit.png)!important;' + hue + '}' +
        '#viewer{background-image:url(' + arch + 'bg_dialog_01.png)!important;}' +
        '.vw-pager{background-image:url(' + arch + 'data01_01/btn_data01_01_back.png)!important;}';
    } else {
      iconCss += '.fi-prepaid{background-image:url(/ninja/img/geisha/ico_money06_prepaid' + sprite + '.png?v=134)!important;-webkit-filter:none!important;filter:none!important;}' +
        '.fi-credit{background-image:url(/ninja/img/geisha/ico_money06_credit' + sprite + '.png?v=134)!important;-webkit-filter:none!important;filter:none!important;}';
    }
    css += iconCss;
    var style = document.getElementById('eshopu-accent-style');
    if (!style) { style = document.createElement('style'); style.id = 'eshopu-accent-style'; document.head.appendChild(style); }
    style.textContent = css;
  }
  applyAccent();

  function applyDarkMode() {
    if (DARK_MODE) {
      addClass(document.documentElement, 'dark-mode');
      addClass(document.body, 'dark-mode');
    } else {
      delClass(document.documentElement, 'dark-mode');
      delClass(document.body, 'dark-mode');
    }
    applyAccent();
  }
  applyDarkMode();

  // ------------------------------------------------------------------ language
  var LANGS = window.ESHOPU_LANGS || [{ id: 'en', name: 'English' }];
  var TEXT = window.ESHOPU_TEXT || {};
  // The texts (i18n.js) did not arrive (a failed or cut request through the console's proxy):
  // load them again and redraw, instead of showing every text as its key.
  if (!window.ESHOPU_TEXT) {
    (function retryTexts(n) {
      var sc = document.createElement('script');
      sc.onload = function () {
        if (!window.ESHOPU_TEXT) { if (n < 3) setTimeout(function () { retryTexts(n + 1); }, 1500); return; }
        TEXT = window.ESHOPU_TEXT;
        try { report('i18n-error:recovered-' + n, true); } catch (e) {}
        try { route(); } catch (e) {}
      };
      sc.onerror = function () { if (n < 3) setTimeout(function () { retryTexts(n + 1); }, 1500); };
      var orig = 'js/i18n.js', ss = document.getElementsByTagName('script');
      for (var si = 0; si < ss.length; si++) if (/i18n\.js/.test(ss[si].src || '')) orig = ss[si].src;
      sc.src = orig + (orig.indexOf('?') < 0 ? '?' : '&') + 'r=' + n + '-' + new Date().getTime();
      document.getElementsByTagName('head')[0].appendChild(sc);
    })(1);
  }
  var LANG = 1; // English default
  function hasLang(id) {
    for (var i = 0; i < LANGS.length; i++) if (LANGS[i].id === id) return true;
    return false;
  }
  function setLang(id) {
    for (var i = 0; i < LANGS.length; i++) if (LANGS[i].id === id) { LANG = i; return; }
    for (i = 0; i < LANGS.length; i++) if (LANGS[i].id === 'en') { LANG = i; return; }
    LANG = 0;
  }
  var SYS_LANG_NUM = { 0: 'ja', 1: 'en', 2: 'fr', 3: 'de', 4: 'it', 5: 'es', 8: 'nl', 9: 'pt' };
  function normLang(v) {
    if (v == null) return null;
    if (typeof v === 'number' || /^\d+$/.test(String(v))) return SYS_LANG_NUM[parseInt(v, 10)] || 'en';
    var s = String(v).toLowerCase().replace(/^\s+|\s+$/g, '').replace(/_/g, '-');
    if (!s) return null;
    var names = { japanese: 'ja', english: 'en', french: 'fr', german: 'de', italian: 'it', spanish: 'es', dutch: 'nl', portuguese: 'pt' };
    if (names[s]) return names[s];
    var p = s.split('-')[0];
    return hasLang(p) ? p : 'en';
  }
  // The first of the browser's preferred languages that the store has; English otherwise.
  function detectBrowserLang() {
    var list = [];
    try { if (navigator.languages && navigator.languages.length) list = list.concat(navigator.languages); } catch (e) {}
    try { list.push(navigator.language || navigator.userLanguage || ''); } catch (e) {}
    for (var i = 0; i < list.length; i++) {
      var p = String(list[i] || '').toLowerCase().replace(/_/g, '-').split('-')[0];
      if (p && hasLang(p)) return p;
    }
    return 'en';
  }
  function detectConsoleLang() {
    try {
      var ss = window.wiiuSystemSetting;
      if (ss && typeof ss.getLanguage === 'function') {
        var l = normLang(ss.getLanguage());
        if (l) return l;
      }
    } catch (e) {}
    return detectBrowserLang();
  }
  var LANG_MIGRATION_VER = '1.4.2';
  var savedLang = load('lang', null);
  var langMigVer = load('lang_v', '');
  if (PC_WEB) {
    // PC web: follow the browser's language until a language is picked by hand.
    setLang(load('lang_pick', 0) ? (savedLang || 'en') : detectBrowserLang());
  } else if (langMigVer !== LANG_MIGRATION_VER) {
    setLang(detectConsoleLang());
    save('lang', LANGS[LANG].id);
    save('lang_v', LANG_MIGRATION_VER);
  } else {
    setLang(savedLang || 'en');
  }
  // T('key') or T('key', arg): text in the chosen language (HTML-safe keys only contain <br>).
  function T(k, a, b) {
    var e = TEXT[k], s = e ? (e[LANG] || e[1] || e[0]) : k;
    if (a != null) s = s.replace('{0}', a);
    return b != null ? s.replace('{1}', b) : s;
  }

  // ------------------------------------------------------------------ native APIs
  var B = null;
  try { B = window.wiiuBrowser || null; } catch (e) {}
  if (B) {
    try { B.endStartUp(true); report('startup-ok'); } catch (e) { report('startup-error:' + e); }
    try { B.lockHomeButtonMenu(false); } catch (e) {}
  } else report('browser-missing');

  // Discovery: list what each native object offers (sent once to the PC log).
  (function () {
    var names = ['wiiuSound', 'wiiuBrowser', 'wiiuDevice', 'wiiuSystemSetting', 'wiiuEC', 'wiiuDialog', 'wiiu'];
    for (var i = 0; i < names.length; i++) {
      try {
        var o = window[names[i]], k = [];
        if (!o) continue;
        for (var p in o) k.push(p);
        report('api:' + names[i] + ':' + k.join(','), true);
      } catch (e) {}
    }
  })();

  function closeApp() {
    try { if (B) { B.closeApplication(); return; } } catch (e) {}
    // PC web: leave the store (/store) for the project site's home page.
    if (PC_WEB) {
      try { (window.top || window).location.href = '/'; return; } catch (e) {}
      try { location.href = '/'; return; } catch (e) {}
    }
    dialog(T('not_console'), [{ label: T('ok'), primary: true }]);
  }

  // System sounds (names from the applet's own sound archive, wiiu_sounddata.bfsar)
  var SND = {
    decide: 'SE_WOOD_DECIDE', back: 'SE_WOOD_BACK', cursor: 'SE_CMN_CURSOR_SELECT', dialog: 'SE_WOOD_OPEN_MENU',
    check: 'SE_WOOD_CHECKBUTTON_CHECK', uncheck: 'SE_WOOD_CHECKBUTTON_UNCHECK', tab: 'SE_WOOD_SELECT_TAB',
    banner: 'SE_WOOD_SELECT_BANNER', error: 'SE_WOOD_INVALID', top: 'SE_WOOD_TOP', ok: 'SE_WOOD_OK', radio: 'SE_WOOD_RADIOBUTTON_CHECK'
  };
  function sound(n) {
    var name = SND[n] || n;
    try { if (window.wiiuSound) wiiuSound.playSoundByName(name, 1); } catch (e) { report('snd-error:' + name + ':' + e, true); }
  }

  // Background music. The original eShop pages change songs with wiiuSound.playSoundByName(<BGM>, 3)
  // (3 = TV and GamePad); the BGM player plays one song at a time, so a new one replaces the current one.
  // The applet's default music is not one of its BGM_WOOD_* streams, so a chosen song is started here:
  // BGM_WOOD_MAIN opens its stream file, and the plugin swaps that file for the user's .bfstm on the SD.
  var bgmNow = '';
  function playBgm(name) {
    if (!name || name === bgmNow) return;
    try {
      if (!window.wiiuSound) return;
      wiiuSound.playSoundByName(name, 3);
      bgmNow = name;
      report('bgm-play:' + name, true);
    } catch (e) { report('bgm-play-error:' + name + ':' + e, true); }
  }
  function bgmSelected() { return (PLUG && PLUG.bgm) || load('bgm', 'auto'); }
  // The song to start for a setting, or '' to keep the applet's default music.
  function bgmStartName(sel) {
    if (/^sd:/.test(sel)) return 'BGM_WOOD_MAIN';
    if (sel === 'auto') return PLUG && PLUG.nmusic > 0 ? 'BGM_WOOD_MAIN' : '';
    if (sel === 'BGM_WOOD_MAIN' || sel === 'BGM_WOOD_SETTING' || sel === 'BGM_WOOD_BOOT_0') return sel;
    return '';
  }
  function startBgm() {
    if (!PLUG) return; // only on the console, with the plugin (it does the SD swap)
    playBgm(bgmStartName(bgmSelected()));
  }
  function bgmFor(view) {
    // Auto mode follows the original eShop: the Settings music on the download screens.
    if (bgmSelected() !== 'auto' || !PLUG) return;
    if (view === 'dl' || view === 'dlc' || view === 'dlp') playBgm('BGM_WOOD_SETTING');
    else if (bgmNow) playBgm(bgmStartName('auto') || 'BGM_WOOD_MAIN');
  }

  // ------------------------------------------------------------------ eShop-U plugin
  // The plugin serves this page through 127.0.0.1 inside the eShop; its own endpoints are under /__plugin__/.
  var LOCAL = 'http://127.0.0.1:8571';
  var PLUG = null; // /ping answer once the plugin answered
  var lastApiError = '';
  function api(path, done, timeoutMs, base) {
    var x = new XMLHttpRequest(), finished = false;
    var t = setTimeout(function () { if (finished) return; finished = true; lastApiError = 'timeout'; try { x.abort(); } catch (e) {} done(null); }, timeoutMs || 5000);
    x.onreadystatechange = function () {
      if (x.readyState !== 4 || finished) return;
      finished = true; clearTimeout(t);
      var j = null;
      if (x.status === 200) { try { j = JSON.parse(x.responseText); } catch (e) { lastApiError = 'json'; } }
      else lastApiError = 'status ' + x.status;
      done(j);
    };
    try { x.open('GET', (base || LOCAL) + path + (path.indexOf('?') < 0 ? '?' : '&') + 't=' + new Date().getTime(), true); x.send(null); }
    catch (e) { finished = true; clearTimeout(t); lastApiError = 'exception ' + e; done(null); }
  }

  function findPlugin(done) {
    var bases = ['/__plugin__', 'http://127.0.0.1:8571', 'http://localhost:8571'], i = 0;
    function next() {
      if (i >= bases.length) { done(null); return; }
      var b = bases[i++];
      api('/ping', function (j) {
        if (!findPlugin.quiet || (j && j.v)) report('ping ' + b + ': ' + (j && j.v ? 'ok' : lastApiError));
        if (j && j.v) { LOCAL = b; done(j); return; }
        if (i === bases.length && bases.length === 3) {
          var x = new XMLHttpRequest();
          x.onreadystatechange = function () {
            if (x.readyState !== 4) return;
            if (x.status === 200 && /^[0-9.]+$/.test(x.responseText)) bases.push('http://' + x.responseText + ':8571');
            next();
          };
          try { x.open('GET', '/__eshopu__/whoami?t=' + new Date().getTime(), true); x.send(null); } catch (e) { next(); }
          return;
        }
        next();
      }, 2500, b);
    }
    next();
  }

  // Background music. "Automatic" = the user's own seasonal files on the SD (wiiu/eshop-u/music/<season>.bfstm).
  var SEASON_KEYS = ['christmas', 'halloween', 'winter', 'spring', 'summer', 'autumn'];
  var SEASON_OLD = { navidad: 'christmas', invierno: 'winter', primavera: 'spring', verano: 'summer', otono: 'autumn' };
  function seasonName(s) {
    s = SEASON_OLD[s] || s;
    for (var i = 0; i < SEASON_KEYS.length; i++) if (SEASON_KEYS[i] === s) return T('s_' + s);
    return s;
  }
  function bgmList() {
    var l = [
      { id: 'auto', name: T('bgm_auto'), sub: T('bgm_auto_sub') },
      { id: 'BGM_WOOD_MAIN', name: T('bgm_main'), sub: T('bgm_main_sub') },
      { id: 'BGM_WOOD_SETTING', name: T('bgm_setting'), sub: T('bgm_setting_sub') },
      { id: 'BGM_WOOD_BOOT_0', name: T('bgm_boot'), sub: T('bgm_boot_sub') }
    ], m = (PLUG && PLUG.music) || [];
    for (var i = 0; i < m.length; i++) l.push({ id: 'sd:' + m[i], name: seasonName(m[i]), sub: T('your_file', 'wiiu/eshop-u/music/' + m[i] + '.bfstm') });
    return l;
  }
  function saveBgm(id, done) {
    if (PLUG) {
      api('/bgm?id=' + encodeURIComponent(id), function (j) { report('bgm-save-local:' + id + ':' + (j && j.ok)); done(!!(j && j.ok)); });
      return;
    }
    var x = new XMLHttpRequest();
    x.open('GET', '/__eshopu__/bgm?id=' + encodeURIComponent(id) + '&t=' + new Date().getTime(), true);
    x.onreadystatechange = function () {
      if (x.readyState !== 4) return;
      done(x.status === 204);
    };
    x.send(null);
  }

  // The user's Mii: from the plugin (console account), else the PC server's copy.
  function getPid() {
    try {
      var n = window.wiiuNNA;
      if (!n) return null;
      var p = n.principalId;
      if (typeof p === 'function') p = n.principalId();
      p = parseInt(p, 10);
      return p > 0 ? p : null;
    } catch (e) { return null; }
  }
  var PID = getPid();
  var MII = '';
  function miiImg(className, src) {
    return '<img class="' + className + '"' + (src ? ' src="' + esc(src) + '"' : '') +
      ' onerror="this.onerror=null;this.removeAttribute(\'src\')" alt="">';
  }
  function loadMii() {
    var list = [];
    if (PLUG) list.push(LOCAL + '/mii.bmp?t=' + new Date().getTime());
    if (PID) list.push('/mii/' + PID + '.png');
    var im = new Image(), i = 0;
    function next() {
      if (i < list.length) { im.src = list[i++]; return; }
      var side = $('mii-side'); if (side) side.removeAttribute('src');
      var all = document.getElementsByTagName('img');
      for (var k = 0; k < all.length; k++) if (hasClass(all[k], 'mm2-mii')) all[k].removeAttribute('src');
    }
    im.onload = function () {
      MII = im.src;
      uploadMii(MII);
      var side = $('mii-side'); if (side) side.src = MII;
      var all = document.getElementsByTagName('img');
      for (var k = 0; k < all.length; k++) if (hasClass(all[k], 'mm2-mii')) all[k].src = MII;
    };
    im.onerror = next;
    next();
  }

  // Global reviews show each writer's Mii. The eShop's browser only reaches 127.0.0.1, so the plugin
  // sends this console's Mii to the reviews server (/grev/mii_up), at most once a week,
  // and the pictures come back through the plugin at /__rev__/mii/<pid>.png.
  function uploadMii(src) {
    if (!PLUG || !LOCAL || src.indexOf(LOCAL) !== 0) return; // the plugin adds the account itself
    var pid = PID || PLUG.pid || PLUG.user || 'me';
    var last = load('miiUp', null), now = new Date().getTime();
    if (last && last.pid === pid && now - last.t < 7 * 864e5) return;
    api('/grev/mii_up', function (j) {
      if (j && j.ok) save('miiUp', { pid: pid, t: now });
      report('mii-up:' + (j ? (j.ok ? 'ok' : j.err) : lastApiError));
    }, 20000);
  }


  // ------------------------------------------------------------------ state
  var data = { title: 'eShop-U', balance: '$0.00', items: [], news: [], sections: [] };
  var byId = {};
  var HB = [];          // Homebrew App Store items
  var ARCHIVE_DATA = null, ARCHIVE_LOADING = false, ARCHIVE_ERROR = false, ARCHIVE_QUALITY = {};
  var ARCHIVE_QUERY = '', ARCHIVE_SEARCH_PAGE = 1;
  var HB_OK = false;
  var HB_CATS = ['aroma', 'game', 'emu', 'tool', 'advanced', 'legacy', 'concept', '3ds', '_misc'];
  var wish = load('wish', {});
  var dialogOpen = false;
  var dialogButtons = [];
  var scrollPos = {};

  // ------------------------------------------------------------------ Homebrew App Store
  var HBAS = '/__hbas__';
  function hbItem(p) {
    var n = p.name, b = String(p.binary || '').toLowerCase();
    var shots = [];
    for (var i = 1; i <= (p.screens || 0) && i <= 6; i++) shots.push(HBAS_MEDIA + '/packages/' + n + '/screen' + i + '.png');
    return {
      id: 'hb:' + n, hb: true, name: p.title || n, publisher: p.author || '', category: p.category || '_misc',
      genre: T('cat_' + (p.category || '_misc')), version: p.version, release: p.updated, license: p.license,
      downloads: p.app_dls || 0, kind: /\.wps$/.test(b) || (p.category === 'aroma' && !/\.(rpx|wuhb)$/.test(b)) ? 'plugin' :
        (/\.rpx$/.test(b) || (p.category === 'legacy' && !/\.wuhb$/.test(b)) ? 'legacy' : 'app'),
      size: (p.extracted || p.filesize) ? (((p.extracted || p.filesize) / 1024).toFixed(1) + ' MB') : '',
      description: String(p.details || p.description || '').replace(/\\n/g, '\n'),
      url: /^https?:\/\/[^\s"<>]+$/.test(p.url || '') ? p.url : '',
      icon: HBAS_MEDIA + '/packages/' + n + '/icon.png', banner: HBAS_MEDIA + '/packages/' + n + '/screen.png', screens: shots,
      binary: p.binary || '',
      download: { pkg: n, binary: p.binary || '', md5: p.md5 || '', ver: p.version || '', size: (p.filesize || 0) * 1024 }
    };
  }
  // Square vs. rectangular Homebrew App Store icons, measured from the image itself.
  // Results are remembered per icon URL (ICON_SHAPES), so later visits show the right shape at once;
  // a new measurement updates the elements already on screen without redrawing the page.
  var ICON_SHAPES = load('iconShapes', {});
  var iconShapesDirty = false;
  function knownIconShape(it) {
    var v = ICON_SHAPES[it.icon];
    if (v === 's' || v === 'r') it.icon_shape = v === 's' ? 'square' : 'rectangular';
  }
  function applyIconShape(it) {
    // A static copy: the live list from getElementsByClassName is safe here, but copy for older WebKit.
    var live = document.getElementsByClassName('ish-' + it.id), els = [], i;
    for (i = 0; i < live.length; i++) els.push(live[i]);
    for (i = 0; i < els.length; i++) (it.icon_shape === 'square' ? addClass : delClass)(els[i], 'icon-square');
  }
  function isSquareImage(w, h) {
    // Allow a little slack: some square icons are 256x240 or have a 1-2 px border.
    return w > 0 && h > 0 && Math.max(w, h) / Math.min(w, h) <= 1.15;
  }
  // The site already knows the shape of the App Store's icons (global.json, hbas_icons: {s: [names], r: [names]}), so
  // a first visit does not download two hundred icons just to measure them. Only the ones it does not list are measured.
  var globalTried = false, shapesStarted = false;
  function giveIconShapes(l) {
    var kinds = ['s', 'r'], k, i, names;
    for (k = 0; k < 2; k++) {
      names = (l && l[kinds[k]]) || [];
      for (i = 0; i < names.length; i++) {
        var u = HBAS_MEDIA + '/packages/' + names[i] + '/icon.png';
        if (ICON_SHAPES[u] !== kinds[k]) { ICON_SHAPES[u] = kinds[k]; iconShapesDirty = true; }
      }
    }
    for (i = 0; i < HB.length; i++) knownIconShape(HB[i]);
  }
  function startIconShapes() {            // once both lists, the App Store's and the site's, have arrived (or failed)
    if (shapesStarted || !globalTried || !HB_OK) return;
    shapesStarted = true;
    for (var i = 0; i < HB.length; i++) if (HB[i].icon_shape) applyIconShape(HB[i]);
    detectHbasIconShapes();
  }
  function detectHbasIconShapes() {
    // Only icons not measured before; the ones on screen first. Two at a time, with a short
    // pause between images, so the Wii U browser never gets hundreds of requests at once.
    var onScreen = {}, first = [], rest = [], i;
    var links = document.getElementsByTagName('a');
    for (i = 0; i < links.length; i++) { var a = links[i].getAttribute('data-arg'); if (a) onScreen[a] = 1; }
    for (i = 0; i < HB.length; i++) {
      if (ICON_SHAPES[HB[i].icon]) continue;
      (onScreen[HB[i].id] ? first : rest).push(HB[i]);
    }
    var queue = first.concat(rest), next = 0, active = 0;
    function save1() {
      if (!iconShapesDirty) return;
      iconShapesDirty = false;
      save('iconShapes', ICON_SHAPES);
    }
    function pump() {
      while (active < 2 && next < queue.length) {
        (function (it) {
          var im = new Image(), done = false;
          active++;
          function setShape(square, known) {
            if (done) return;
            done = true;
            im.onload = im.onerror = null;
            im = null;                          // let the browser drop the picture
            var shape = square ? 'square' : 'rectangular';
            if (known) { ICON_SHAPES[it.icon] = square ? 's' : 'r'; iconShapesDirty = true; }
            if (it.icon_shape !== shape) { it.icon_shape = shape; applyIconShape(it); }
            active--;
            if (next >= queue.length && active === 0) save1();
            else setTimeout(pump, 40);
          }
          im.onload = function () { setShape(isSquareImage(im.naturalWidth || im.width, im.naturalHeight || im.height), true); };
          im.onerror = function () { setShape(false, false); }; // not remembered: retried next time
          setTimeout(function () { setShape(it.icon_shape === 'square', false); }, 15000);
          im.src = it.icon;
        }(queue[next++]));
      }
    }
    save1();
    if (!queue.length) return;
    var saver = setInterval(function () { save1(); if (next >= queue.length && active === 0) clearInterval(saver); }, 5000);
    setTimeout(pump, 900);
  }
  function loadHbas(done) {
    var x = new XMLHttpRequest();
    x.onreadystatechange = function () {
      if (x.readyState !== 4) return;
      var j = null;
      if (x.status === 200) { try { j = JSON.parse(x.responseText); } catch (e) { report('hbas-json:' + e.message); } }
      else report('hbas-http:' + x.status);
      var pk = (j && j.packages) || [];
      for (var i = 0; i < pk.length; i++) {
        if (!pk[i].name || !/^[A-Za-z0-9_.+-]{1,64}$/.test(pk[i].name)) continue;
        var it = hbItem(pk[i]);
        knownIconShape(it);
        HB.push(it);
        byId[it.id] = it;
        data.items.push(it);
      }
      HB_OK = HB.length > 0;
      computeInstalled();
      fetchManifests();
      report('hbas:' + HB.length, true);
      startIconShapes();
      done();
    };
    try { x.open('GET', HBAS + '/repo.json', true); x.send(null); } catch (e) { done(); }
  }
  // Popularity that mixes both consoles: Wii U software is ranked by downloads and 3DS software by GitHub
  // stars (Universal-DB has no download counts), then they alternate (the top Wii U title, the top 3DS
  // title, the second of each...) instead of every 3DS title coming after the last Wii U one.
  function popSort(list) {
    var wu = [], n3 = [], out = [], i;
    for (i = 0; i < list.length; i++) (list[i].n3ds ? n3 : wu).push(list[i]);
    wu.sort(function (a, b) { return (b.downloads || 0) - (a.downloads || 0); });
    n3.sort(function (a, b) { return (b.stars || 0) - (a.stars || 0); });
    for (i = 0; i < wu.length || i < n3.length; i++) {
      if (i < wu.length) out.push(wu[i]);
      if (i < n3.length) out.push(n3[i]);
    }
    return out;
  }
  function byDownloads(list) { return popSort(list); }
  function hbCat(c) {
    var l = [], i;
    for (i = 0; i < HB.length; i++) if (HB[i].category === c) l.push(HB[i]);
    var n = n3();
    for (i = 0; i < n.length; i++) if (n[i].cats.indexOf(c) >= 0) l.push(n[i]);
    return byDownloads(l);
  }

  // ------------------------------------------------------------------ Nintendo 3DS software
  // Universal-DB's 3DS homebrew (the eShop-U 3DS store's catalogue). Here it can only be acquired and
  // reviewed; it's downloaded on the 3DS. Ids are the 3DS store's own ('3ds:<slug>'), so what you
  // acquire here is the same title there. The console reads a trimmed copy from the global site
  // (scripts/build_3ds_catalog.py, through the plugin); PCs read Universal-DB live.
  var N3 = [], n3Tried = false;
  function n3() { return SHOW3DS ? N3 : []; }      // the 3DS titles the lists show (none when hidden)
  var N3_CAT = { game: 'game', emulator: 'emu', utility: 'tool', 'save-tool': 'tool' };
  var N3_FILE = /\.(cia|3dsx|3gx|zip|7z|ips|firm|nds|gz|tar|rar|bin)$/i, N3_OTHER = /(windows|win32|win64|linux|macos|osx|vita|switch|psp|android|wii)/i;
  function n3Size(x) {             // Universal-DB entry: biggest 3DS file, or 0 if it has none
    var best = -1, other = -1, srcs = [x.downloads, (x.prerelease || {}).downloads, (x.nightly || {}).downloads], i, k;
    for (i = 0; i < srcs.length; i++) for (k in (srcs[i] || {})) {
      var f = srcs[i][k];
      if (!N3_FILE.test(k) || !f || !/^https:\/\//.test(f.url || '')) continue;
      if (N3_OTHER.test(k)) other = Math.max(other, f.size || 0); else best = Math.max(best, f.size || 0);
    }
    return best >= 0 ? best : other;
  }
  // The file a PC downloads (like the 3DS store's first choice): stable before pre-release/nightly,
  // then .cia, .3dsx and the rest; builds for other systems only when there is nothing else.
  var N3_KINDS = ['cia', '3dsx', '3gx', 'zip', '7z', 'ips', 'firm', 'nds', 'gz', 'tar', 'rar', 'bin'];
  function n3File(x) {
    var best = null, br = 1e9, srcs = [[x.downloads, 0], [(x.prerelease || {}).downloads, 100], [(x.nightly || {}).downloads, 100]], i, k;
    for (i = 0; i < srcs.length; i++) for (k in (srcs[i][0] || {})) {
      var f = srcs[i][0][k], m = N3_FILE.exec(k);
      if (!m || !f || !/^https:\/\/[^\s"'<>]+$/.test(f.url || '')) continue;
      var r = srcs[i][1] + N3_KINDS.indexOf(m[1].toLowerCase()) + (N3_OTHER.test(k) ? 1000 : 0);
      if (r < br) { br = r; best = { name: k, url: f.url, size: f.size || 0 }; }
    }
    return best;
  }
  function n3Item(x, live) {
    var slug = String(x.slug || '').replace(/[^A-Za-z0-9_.+-]/g, '-').substr(0, 76), cats = [], i;
    for (i = 0; i < (x.categories || []).length; i++) { var c = N3_CAT[x.categories[i]]; if (c && cats.indexOf(c) < 0) cats.push(c); }
    cats.push('3ds');
    var size = live ? n3Size(x) : (x.size || 0), shots = [];
    // PCs load the pictures from where Universal-DB lists them; the console through the plugin and the
    // reviews server (/__rev__/n3img, plugin 1.5.7 or later), which pass on only Universal-DB's own pictures
    var https = function (u) {
      if (!/^https:\/\/[^\s"'<>()]+$/.test(u || '')) return '';
      return live ? u : 'n3img:' + u;     // pic() turns it into the plugin's address when it's drawn
    };
    for (i = 0; i < (x.screenshots || []).length && shots.length < 6; i++) {
      var sh = https(typeof x.screenshots[i] === 'string' ? x.screenshots[i] : (x.screenshots[i] || {}).url);
      if (sh) shots.push(sh);
    }
    return {
      id: '3ds:' + slug, hb: true, n3ds: true, icon_shape: 'square', slug: x.slug, name: x.title || x.slug, publisher: x.author || '',
      category: cats[0], cats: cats, genre: T('cat_' + cats[0]), kind: '3ds', color: /^#[0-9a-f]{6}$/i.test(x.color || '') ? x.color : '#d0312d',
      version: x.version || '', release: String(x.updated || '').substr(0, 10), license: x.license_name || '', stars: x.stars || 0, downloads: 0,
      size: size > 0 ? (size / 1048576).toFixed(1) + ' MB' : '',
      description: String((live ? x.long_description || x.description : x.description) || '').substr(0, 1500),
      url: /^https?:\/\/[^\s"<>]+$/.test(x.source || '') ? x.source : '',
      icon: https(x.icon) || https(x.avatar), banner: https(x.image), screens: shots,
      n3file: live ? n3File(x) : null     // only PCs download 3DS software; the Wii U only acquires it
    };
  }
  function loadN3(done) {
    // PCs: Universal-DB itself (it allows other pages); the console: the trimmed copy on the global site
    var x = new XMLHttpRequest(), live = PC_WEB;
    x.onreadystatechange = function () {
      if (x.readyState !== 4) return;
      var j = null, list = [], i;
      if (x.status === 200) { try { j = JSON.parse(x.responseText); } catch (e) { report('n3ds-json:' + e.message); } }
      if (live && j && j.length) {
        for (i = 0; i < j.length; i++) {
          var sys = j[i].systems || [], s3 = false, skip = false, k;
          for (k = 0; k < sys.length; k++) if (String(sys[k]).toLowerCase() === '3ds') s3 = true;
          for (k = 0; k < (j[i].categories || []).length; k++) if (j[i].categories[k] === 'firm' || j[i].categories[k] === 'exploit') skip = true;
          if (s3 && !skip && j[i].slug && n3Size(j[i]) >= 0) list.push(j[i]);
        }
      } else if (j && j.items) list = j.items;
      for (i = 0; i < list.length; i++) {
        var it = n3Item(list[i], live);
        if (byId[it.id]) continue;
        N3.push(it); byId[it.id] = it; data.items.push(it);
      }
      n3Tried = true;
      report('n3ds:' + N3.length, true);
      done();
    };
    try { x.open('GET', live ? 'https://db.universal-team.net/data/full.json' : '/__global__/n3ds.json', true); x.send(null); } catch (e) { n3Tried = true; done(); }
  }
  function acquire3(id) {
    var it = byId[id];
    if (!it || !it.n3ds) return;
    if (acquire(id)) report('acquire3ds:' + id);
    route();
    sound('ok');
    if (it.n3file) dialog(T('acq_done', '<b>' + esc(it.name) + '</b>'), [
      { label: T('dl_later') }, { label: T('dl_now'), primary: true, fn: function () { n3Download(id); } }]);
    else dialog(T('acq3_done', '<b>' + esc(it.name) + '</b>'), [{ label: T('ok'), primary: true }]);
  }
  function n3Download(id) {            // PC only: the author's file, straight from where Universal-DB lists it
    var it = byId[id], f = it && it.n3file;
    if (!f || !PC_WEB) return;
    if (!ACQ[id]) acquire(id);
    report('download3ds:' + id);
    var a = document.createElement('a');
    a.href = f.url; a.setAttribute('download', f.name); a.setAttribute('rel', 'noopener'); a.style.display = 'none';
    document.body.appendChild(a);
    try { a.click(); } catch (e) { window.location.href = f.url; }
    setTimeout(function () { if (a.parentNode) a.parentNode.removeChild(a); }, 0);
  }

  // ------------------------------------------------------------------ art
  function genArt(it, kind) {
    var c = it.color || '#7a7a7a';
    var bg = 'background:' + c + ';background:-webkit-linear-gradient(-45deg,' + shade(c, 0.25) + ' 0%,' + c + ' 55%,' + shade(c, -0.25) + ' 100%)';
    if (kind === 'icon') return '<span class="gen" style="' + bg + '"><span class="big">' + esc(initials(it.name)) + '</span></span>';
    return '<span class="gen" style="' + bg + '"><span class="big">' + esc(it.name) + '</span><span class="sub">' + esc(it.publisher || '') + '</span></span>';
  }
  function art(it, kind) {
    // The console gets the small copies made when the site is published (icon_s, tile_s, banner_s): its browser
    // has little memory for pictures, and full-size ones (1024x1024 for a 150 px icon) froze the whole eShop.
    var f = kind === 'icon' || (kind === 'tile' && !it.tile) ? 'icon' : (kind === 'tile' ? 'tile' : 'banner');
    var src = (!PC_WEB && kind !== 'banner' && it[f + '_s']) || it[f];     // 'banner' = the title page, at full size
    if (src) return pic(src);
    return genArt(it, kind === 'tile' ? 'icon' : (kind === 'feat' ? 'banner' : kind));
  }
  // 'ish-<id>' lets a later measurement find this item's elements (applyIconShape).
  function iconShapeClass(it) { return it ? ' ish-' + it.id + (it.icon_shape === 'square' ? ' icon-square' : '') + (it.n3ds ? ' n3' : '') : ''; }
  // Image proportions are stored with each app: Homebrew App Store icons are wide, custom stores can use square icons.
  function pic(src) {
    if (/^n3img:/.test(src)) src = (LOCAL && LOCAL !== '/__plugin__' ? LOCAL : '') + '/__rev__/n3img?u=' + encodeURIComponent(src.substr(6));
    var mat = DARK_MODE ? '#252c38' : '#ffffff';
    return '<span class="pic" style="background-image:url(\'' + esc(src).replace(/'/g, '%27') + '\');background-color:' + mat + '"></span>';
  }
  // This store's own texts (catalog.json) may carry translations: "i18n": {"en": {"description": "..."}}
  function loc(o, f) {
    var t = o && o.i18n && o.i18n[LANGS[LANG].id];
    return t && t[f] != null ? t[f] : (o ? o[f] : '');
  }
  function price(it) { var cents = priceCents(it); return cents ? money(cents) : T('free'); }
  function link(cls, act, arg, inner, extra) {
    return '<a href="#" class="' + cls + ' f" data-act="' + act + '"' + (arg != null ? ' data-arg="' + esc(arg) + '"' : '') + (extra || '') + '>' + inner + '</a>';
  }
  function nl2br(s) { return esc(s).replace(/\r?\n/g, '<br>'); }

  // ------------------------------------------------------------------ views
  var views = {};

  function row4(list, max) {
    var h = '<div class="row4">';
    for (var i = 0; i < list.length && (!max || i < max); i++) h += tileHtml(list[i]);
    return h + '</div>';
  }
  function seeAll(key, n, sort) { return '<div class="see-all">' + link('btn-white small', 'list', key + '|' + (sort || 'dl') + '|1', esc(T('seeall', n))) + '</div>'; }

  // ---- Lists (categories, charts, search, wish list). key: 'top' | 'new' | 'cat:<c>' | 'wish' | 'q:<text>'
  var CAT_COLOR = { '3ds': '#d0312d', top: '#e8862a', 'new': '#2fa3d6', aroma: '#7b4fc9', game: '#e0532f', tool: '#2a8fd6', legacy: '#4a9a3a', emu: '#d6a21a',
    advanced: '#5a5a5a', concept: '#1aa39a', _misc: '#8a8a8a', wish: '#e0457b' };
  var PER_PAGE = 10;
  function dateNum(s) {
    var m = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/.exec(s || '');
    if (m) return +m[1] * 10000 + +m[2] * 100 + +m[3];
    m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(s || '');
    return m ? +m[3] * 10000 + +m[2] * 100 + +m[1] : 0;
  }
  function sortList(l, how) {
    l = l.slice(0);
    if (how === 'name') l.sort(function (a, b) { return a.name.toLowerCase() < b.name.toLowerCase() ? -1 : 1; });
    else if (how === 'new') l.sort(function (a, b) { return dateNum(b.release) - dateNum(a.release); });
    else l = popSort(l);
    return l;
  }
  function listTitle(key) {
    if (key === 'top') return T('popular');
    if (key === 'new') return T('chart_new');
    if (key === 'own') return T('mine');
    if (key === 'wish') return T('wish_sec');
    if (key.indexOf('cat:') === 0) return T('cat_' + key.substr(4));
    if (key.indexOf('own:') === 0) return ownCatName(key.substr(4));
    if (key === 'updates') return T('upd_title');
    if (key.indexOf('q:') === 0) return T('search') + ': ' + key.substr(2);
    return key;
  }
  function listItems(key) {
    var l = [], i;
    if (key === 'top') l = HB.slice(0);
    else if (key === 'new') l = HB.concat(n3());     // recently updated: both consoles
    else if (key === 'own') { for (i = 0; i < data.items.length; i++) if (!data.items[i].hb) l.push(data.items[i]); }
    else if (key === 'wish') { for (i = 0; i < data.items.length; i++) if (wish[data.items[i].id]) l.push(data.items[i]); }
    else if (key.indexOf('cat:') === 0) l = hbCat(key.substr(4));
    else if (key.indexOf('own:') === 0) { for (i = 0; i < data.items.length; i++) if (!data.items[i].hb && data.items[i].category === key.substr(4)) l.push(data.items[i]); }
    else if (key === 'updates') l = updList();
    else if (key.indexOf('q:') === 0) {
      var q = key.substr(2).toLowerCase();
      for (i = 0; i < data.items.length; i++) {
        var it = data.items[i];
        if (it.n3ds && !SHOW3DS) continue;
        if ((it.name + ' ' + (it.publisher || '') + ' ' + (it.genre || '') + ' ' + (it.description || '').substr(0, 300)).toLowerCase().indexOf(q) >= 0) l.push(it);
      }
    }
    return l;
  }
  function platform(it) {
    var k = kindOf(it);
    return T(k === '3ds' ? (it.n3file ? 'plat_3ds_pc' : 'plat_3ds') : k === 'plugin' ? 'plat_plugin' : (k === 'legacy' ? 'plat_legacy' : 'plat_app'));
  }

  // One row like the eShop's lists: the title on the left, purchase + wish list on the right.
  function eRow(it, rank) {
    var owned = !!ACQ[it.id], inst = INST[it.id];
    return '<div class="erow">' +
      link('erow-main' + iconShapeClass(it), 'title', it.id,
        '<span class="erow-icon' + iconShapeClass(it) + '">' + art(it, 'icon') + (rank ? '<span class="rank-badge">' + rank + '</span>' : '') + '</span>' +
        '<span class="erow-name">' + esc(it.name) + '</span>' +
        '<span class="erow-dl">' + rateLine(it.id) + '<span class="rate-dl">' + esc(it.downloads ? T('dl_count', it.downloads) : '') + '</span></span>' +
        '<span class="erow-plat">' + esc(platform(it)) + '</span>' +
        '<span class="erow-pub">' + esc(it.publisher || '') + '</span>' +
        (inst ? '<span class="erow-inst" title=""></span>' : '') +
        '<span class="erow-price">' + esc(price(it)) + '</span>') +
      '<div class="erow-side">' +
        (owned ? '<div class="erow-owned">' + esc(T('purchased')) + '</div>' :
          it.n3ds ? link('erow-buy', 'acq3', it.id, esc(T('acq3_btn'))) : (it.download ? link('erow-buy', 'download', it.id, esc(T('goto_buy'))) : '<div class="erow-owned">' + esc(T('soon')) + '</div>')) +
        link('erow-wish' + (wish[it.id] ? ' on' : ''), 'wish', it.id, wishInner(!!wish[it.id])) +
      '</div>' +
    '</div>';
  }
  function pager(base, page, pages) {
    if (pages < 2) return '';
    var h = '<div class="pager">';
    if (page > 1) h += link('pg pg-arrow pg-prev', 'list', base + '|' + (page - 1), '');
    var from = Math.max(1, Math.min(page - 2, pages - 5)), to = Math.min(pages, from + 5);
    if (from > 1) h += link('pg', 'list', base + '|1', '1') + (from > 2 ? '<span class="pg-dots">…</span>' : '');
    for (var p = from; p <= to; p++) h += link('pg' + (p === page ? ' on' : ''), 'list', base + '|' + p, String(p));
    if (to < pages) h += (to < pages - 1 ? '<span class="pg-dots">…</span>' : '') + link('pg', 'list', base + '|' + pages, String(pages));
    if (page < pages) h += link('pg pg-arrow pg-next', 'list', base + '|' + (page + 1), '');
    return h + '</div>';
  }
  var SORTS = ['dl', 'name', 'new'];
  // #list/<key>|<sort>|<page>
  // Drop-down box like the original eShop: a real <select>, so the console opens its native list.
  // opts: [[value, label], ...]; value is the full hash argument of the view to show.
  function selBox(view, opts, cur) {
    var h = '<div class="selbox"><select class="selbox-sel f" data-act="select" data-view="' + view + '">', lbl = '';
    for (var i = 0; i < opts.length; i++) {
      var on = opts[i][0] === cur;
      if (on) lbl = opts[i][1];
      h += '<option value="' + esc(opts[i][0]) + '"' + (on ? ' selected' : '') + '>' + esc(opts[i][1]) + '</option>';
    }
    return h + '</select><span class="selbox-txt">' + esc(lbl) + '</span><span class="selbox-btn"><span class="tri"></span></span></div>';
  }
  views.list = function (arg) {
    var p = String(arg || 'top').split('|'), key = p[0], sort = p[1] || (key === 'new' ? 'new' : 'dl'), page = parseInt(p[2], 10) || 1;
    if (!hbTried && key !== 'wish') return '<div class="empty">' + esc(T('loading')) + '</div>';
    var l = sortList(listItems(key), sort), pages = Math.max(1, Math.ceil(l.length / PER_PAGE));
    if (page > pages) page = pages;
    var h = '<div class="lhead"><div class="lhead-box"><div class="lhead-title">' + esc(listTitle(key)) + '</div>' +
        '<div class="lhead-n">' + esc(T('items_n', l.length)) + '</div></div>' +
        '<div class="lhead-sort"><div class="lhead-lbl">' + esc(T('sort_by')) + '</div>' +
        selBox('list', [[key + '|dl|1', T('sort_dl')], [key + '|name|1', T('sort_name')], [key + '|new|1', T('sort_new')]], key + '|' + sort + '|1') + '</div></div>';
    h += pager(key + '|' + sort, page, pages);
    if (!l.length) return h + '<div class="empty">' + esc(T(key.indexOf('q:') === 0 ? 'no_results' : 'acq_none')) + '</div>';
    for (var i = (page - 1) * PER_PAGE; i < l.length && i < page * PER_PAGE; i++) h += eRow(l[i]);
    return h;
  };
  views.cat = function (c) { return views.list('cat:' + c); };

  // Charts: chart type + filter, ranked rows. #charts/<type>|<filter>|<page>
  var CHART_TYPES = ['dl', 'new'];
  views.charts = function (arg) {
    var p = String(arg || '').split('|'), type = p[0] || 'dl', filter = p[1] || 'all', page = parseInt(p[2], 10) || 1;
    var filters = ['all'].concat(HB_CATS);
    if (!SHOW3DS) filters.splice(filters.indexOf('3ds'), 1);
    var h = '<div class="chead"><div class="chead-title">' + esc(T('charts')) + '</div>' +
      '<div class="chead-col"><div class="lhead-lbl">' + esc(T('chart_type')) + '</div>' +
        selBox('charts', [['dl|' + filter + '|1', T('chart_dl')], ['new|' + filter + '|1', T('chart_new')]], type + '|' + filter + '|1') + '</div>' +
      '<div class="chead-col"><div class="lhead-lbl">' + esc(T('filter_by')) + '</div>' +
        selBox('charts', (function () { var o = []; for (var f = 0; f < filters.length; f++) o.push([type + '|' + filters[f] + '|1', filters[f] === 'all' ? T('all') : T('cat_' + filters[f])]); return o; })(), type + '|' + filter + '|1') + '</div></div>';
    if (!hbTried) return h + '<div class="empty">' + esc(T('loading')) + '</div>';
    var l = sortList(filter === 'all' ? (type === 'new' ? HB.concat(n3()) : HB) : hbCat(filter), type === 'new' ? 'new' : 'dl').slice(0, 50);
    var pages = Math.max(1, Math.ceil(l.length / PER_PAGE));
    if (pages > 1) {
      h += '<div class="pager">';
      for (var q = 1; q <= pages; q++) h += link('pg' + (q === page ? ' on' : ''), 'charts', type + '|' + filter + '|' + q, String(q));
      h += '</div>';
    }
    for (var i = (page - 1) * PER_PAGE; i < l.length && i < page * PER_PAGE; i++) h += eRow(l[i], i + 1);
    return h;
  };

  // ---- Home
  // Categories of this store's own catalog: catalog.json "categories": [{ "id", "name" | "i18n" }],
  // or just the "category" text of each item.
  function ownCatName(c) {
    var cs = data.categories || [];
    for (var i = 0; i < cs.length; i++) if (cs[i].id === c) return loc(cs[i], 'name') || c;
    return c;
  }
  function ownCats() {
    var seen = {}, l = [], i, cs = data.categories || [];
    for (i = 0; i < cs.length; i++) if (cs[i].id && !seen[cs[i].id]) { seen[cs[i].id] = 1; l.push(cs[i].id); }
    for (i = 0; i < data.items.length; i++) {
      var c = data.items[i].category;
      if (!data.items[i].hb && c && !seen[c]) { seen[c] = 1; l.push(c); }
    }
    return l;
  }
  function updList() {
    var l = [];
    for (var i = 0; i < data.items.length; i++) if (isUpdate(data.items[i])) l.push(data.items[i]);
    return l;
  }
  function portrait(key, title, list) {
    var c = CAT_COLOR[key.replace('cat:', '')] || '#888';
    var bg = 'background:' + c + ';background:-webkit-linear-gradient(-60deg,' + shade(c, 0.3) + ' 0%,' + c + ' 50%,' + shade(c, -0.25) + ' 100%)';
    var count = Math.min(list.length, 4), icons = '', i, it, slot;
    for (i = 0; i < count; i++) {
      it = list[i]; slot = i + 1;
      icons += '<span class="pt-ic pt-ic' + slot + (count === 1 ? ' single' : '') + iconShapeClass(it) + '">' + art(it, 'icon') + '</span>';
    }
    return link('portrait', 'list', key,
      '<span class="pt-art" style="' + bg + '">' +
        '<span class="pt-dots"></span>' +
        icons +
      '</span><span class="pt-cap">' + esc(title) + '</span>');
  }
  views.home = function () {
    var h = '', i, it;
    // Featured: this store's picks, then the most downloaded Aroma apps.
    if (GNOTICE) {
      var logos = GNOTICE_LOGO ? '<img src="img/eshop-u-logo' + (DARK_MODE ? '-dark' : '') + '.svg?v=134" alt="eShop-U">' : '';
      h += '<div class="ticker"><span id="ticker-txt" style="color:' + esc(GNOTICE_COLOR) + ' !important">' + logos + esc(GNOTICE) + logos + '</span></div>'; ticker();
    }
    var feat = [];
    for (i = 0; i < (data.featured || []).length; i++) if (byId[data.featured[i]]) feat.push(byId[data.featured[i]]);
    var ar = hbCat('aroma');
    for (i = 0; feat.length < 2 && i < ar.length; i++) feat.push(ar[i]);
    if (feat.length) {
      h += '<div class="ribbon"><span>' + esc(T('featured')) + '</span></div>';
      h += '<div class="row2">';
      for (i = 0; i < feat.length && i < 2; i++) {
        it = feat[i];
        h += link('feat', 'title', it.id, '<span class="art" style="display:block">' + art(it, 'feat') + '</span><span class="cap" style="display:block">' + esc(it.name) + '</span>');
      }
      h += '</div>';
    }
    var upd = updList();
    if (upd.length) h += link('upd-bar', 'list', 'updates', '<span class="lico ico-download"></span>' + esc(upd.length === 1 ? T('upd_bar1') : T('upd_bar', upd.length)) + '<span class="arrow">&rsaquo;</span>');
    var own = [];
    for (i = 0; i < data.items.length; i++) if (!data.items[i].hb) own.push(data.items[i]);
    if (own.length) {
      h += '<div class="ribbon"><span>' + esc(T('mine')) + '</span></div>' + row4(own, 4);
      if (own.length > 4) h += seeAll('own', own.length);
    }
    var oc = ownCats();
    if (oc.length) {
      h += '<div class="ribbon"><span>' + esc(T('own_cats')) + '</span></div><div class="pgrid">';
      for (i = 0; i < oc.length; i++) h += portrait('own:' + oc[i], ownCatName(oc[i]), listItems('own:' + oc[i]));
      h += '</div>';
    }
    if (!HB_OK && !n3().length) return h + (hbTried ? '' : '<div class="empty">' + esc(T('loading')) + '</div>') + archivedShelf();
    var top = byDownloads(HB), news = sortList(HB.concat(n3()), 'new');
    h += '<div class="ribbon"><span>' + esc(T('popular')) + '</span></div>' + row4(top, 4);
    if (top.length > 4) h += seeAll('top', top.length);
    h += '<div class="ribbon"><span>' + esc(T('chart_new')) + '</span></div>' + row4(news, 4);
    if (news.length > 4) h += seeAll('new', news.length, 'new');
    // Categories: a ribbon, then vertical banners that open a list.
    h += '<div class="ribbon"><span>' + esc(T('cat_title')) + '</span></div><div class="pgrid">';
    h += portrait('top', T('popular'), top) + portrait('new', T('chart_new'), news);
    for (var c = 0; c < HB_CATS.length; c++) {
      var l = hbCat(HB_CATS[c]);
      if (l.length) h += portrait('cat:' + HB_CATS[c], T('cat_' + HB_CATS[c]), l);
    }
    h += '</div><div class="credit">' + esc(T('hbas_credit')) + (n3().length ? '<br>' + esc(T('n3ds_credit')) : '') + '</div>' + archivedShelf();
    return h;
  };
  var hbTried = false;

  function archivedShelf() {
    return '<div class="ribbon"><span>' + esc(T('archived_videos')) + '</span></div><div class="pgrid archive-home">' +
      link('portrait', 'archive', '', '<span class="pt-art archive-art"><span class="pt-dots"></span><span class="archive-glyph">&#9654;</span></span><span class="pt-cap">' + esc(T('archive_browse')) + '</span>') +
      '</div>';
  }

  function archiveImage(url) {
    var m = /^https:\/\/kanzashi-wup\.cdn\.nintendo\.net\/i\/([0-9a-f]{64}\.jpg)$/i.exec(url || '');
    if (!m) return '';
    // Keep thumbnails same-origin so the legacy Wii U browser needs no external
    // CDN certificate, Wayback replay, CORS permission, or image proxy route.
    return '/archive-thumbs/' + m[1].toLowerCase();
  }
  function archiveStreamUrl(name) {
    if (!/^[0-9a-f]{64}\.mp4$/i.test(name || '')) return '';
    var capture = ARCHIVE_DATA && ARCHIVE_DATA.captures && ARCHIVE_DATA.captures[name.toLowerCase()];
    if (capture && /^\d{14}$/.test(capture.timestamp || '')) {
      var streamPath = '/' + capture.timestamp + '/' + name.toLowerCase();
      // Wii U uses its same-origin local server; the plugin relays byte ranges to the Worker.
      if (!PC_WEB && ARCHIVE_PROXY) return '/__archive__' + streamPath;
      var mediaScheme = location.protocol === 'https:' ? 'https:' : 'http:';
      return mediaScheme + '//api.nshop-u.com' + streamPath;
    }
    return 'https://kanzashi-movie-wup.cdn.nintendo.net/m/' + name.toLowerCase();
  }
  function archiveCount(genre) {
    var n = 0, vs = ARCHIVE_DATA ? ARCHIVE_DATA.videos : [];
    for (var i = 0; i < vs.length; i++) if (!genre || vs[i].genres.indexOf(genre) >= 0) n++;
    return n;
  }
  function archiveFilterMatches(video, filter) {
    var text = (video.name + ' ' + video.title).toLowerCase();
    if (filter === 'switch') return /\bswitch\b/.test(text);
    if (filter === 'reviews') return /\breviews?\b/.test(text);
    return /^nintendo/i.test(video.publisher || '') || /\bnintendo\s+(direct|minute|switch|3ds|wii|presents?)\b/i.test(text);
  }
  function archiveFilterCount(filter) {
    var n = 0, vs = ARCHIVE_DATA ? ARCHIVE_DATA.videos : [];
    for (var i = 0; i < vs.length; i++) if (archiveFilterMatches(vs[i], filter)) n++;
    return n;
  }
  function archiveFilterTile(filter, label) {
    var count = archiveFilterCount(filter);
    var representative = null, videos = ARCHIVE_DATA ? ARCHIVE_DATA.videos : [];
    for (var i = 0; i < videos.length; i++) if (archiveFilterMatches(videos[i], filter)) { representative = videos[i]; break; }
    var image = representative ? archiveImage(representative.icon || representative.banner) : '';
    var art = '<span class="pt-art archive-art"' + (image ? ' style="background-image:url(\'' + esc(image) + '\')"' : '') + '>' +
      (image ? '' : '<span class="pt-dots"></span>') + '<span class="archive-glyph">&#9654;</span></span>';
    return link('portrait', 'archive-filter', filter,
      art +
      '<span class="pt-cap">' + esc(label) + '<small>' + esc(count) + '</small></span>');
  }
  function archiveSearchResults() {
    var q = String(ARCHIVE_QUERY || '').toLowerCase().replace(/^\s+|\s+$/g, ''), list = [];
    if (!q) return '';
    var vs = ARCHIVE_DATA.videos;
    for (var i = 0; i < vs.length; i++) {
      var haystack = (vs[i].name + ' ' + vs[i].title + ' ' + vs[i].publisher + ' ' + vs[i].genres.join(' ')).toLowerCase();
      if (haystack.indexOf(q) >= 0) list.push(vs[i]);
    }
    if (!list.length) return '<div class="empty">' + esc(T('no_results')) + '</div>';
    var pageSize = 12, pages = Math.ceil(list.length / pageSize);
    ARCHIVE_SEARCH_PAGE = Math.max(1, Math.min(ARCHIVE_SEARCH_PAGE, pages));
    var h = '<div class="archive-total">' + esc(T('items_n', list.length)) + '</div>';
    if (pages > 1) {
      h += '<div class="archive-pager">';
      if (ARCHIVE_SEARCH_PAGE > 1) h += link('pg', 'archive-search-page', String(ARCHIVE_SEARCH_PAGE - 1), '‹');
      h += '<span>' + esc(ARCHIVE_SEARCH_PAGE + ' / ' + pages) + '</span>';
      if (ARCHIVE_SEARCH_PAGE < pages) h += link('pg', 'archive-search-page', String(ARCHIVE_SEARCH_PAGE + 1), '›');
      h += '</div>';
    }
    for (i = (ARCHIVE_SEARCH_PAGE - 1) * pageSize; i < list.length && i < ARCHIVE_SEARCH_PAGE * pageSize; i++) h += archiveVideoRow(list[i]);
    return h;
  }
  function updateArchiveSearch() {
    var results = $('archive-search-results'), browse = $('archive-browse');
    if (results) results.innerHTML = archiveSearchResults();
    if (browse) browse.style.display = ARCHIVE_QUERY.replace(/^\s+|\s+$/g, '') ? 'none' : '';
  }
  function archiveGenreTile(genre) {
    var first = null, vs = ARCHIVE_DATA.videos;
    for (var i = 0; i < vs.length; i++) if (vs[i].genres.indexOf(genre) >= 0) { first = vs[i]; break; }
    var image = first ? archiveImage(first.banner || first.icon) : '';
    var art = image ? '<span class="pt-art archive-art" style="background-image:url(\'' + esc(image) + '\')"></span>' :
      '<span class="pt-art archive-art"><span class="pt-dots"></span><span class="archive-glyph">&#9654;</span></span>';
    return link('portrait', 'archive-category', genre,
      art + '<span class="pt-cap">' + esc(genre) + '<small>' + esc(archiveCount(genre)) + '</small></span>');
  }
  function archiveVideoRow(video) {
    var image = archiveImage(video.icon || video.banner);
    return link('archive-row', 'archive-video', video.id,
      '<span class="archive-thumb">' + (image ? '<img src="' + esc(image) + '" alt="">' : '') + '<span class="archive-thumb-play">&#9654;</span></span>' +
      '<span class="archive-row-copy"><b>' + esc(video.name) + '</b><small>' + esc(video.title || video.genres.join(' · ')) + (video.duration ? ' · ' + esc(formatDuration(video.duration)) : '') + '</small></span><span class="archive-chevron">›</span>');
  }
  function formatDuration(seconds) {
    seconds = parseInt(seconds, 10) || 0;
    return Math.floor(seconds / 60) + ':' + ('0' + (seconds % 60)).slice(-2);
  }
  function archiveFind(id) {
    if (!ARCHIVE_DATA) return null;
    for (var i = 0; i < ARCHIVE_DATA.videos.length; i++) if (ARCHIVE_DATA.videos[i].id === id) return ARCHIVE_DATA.videos[i];
    return null;
  }
  views.archive = function () {
    var h = crumb(T('archived_videos')) + '<div class="archive-search-wrap"><input class="field f" id="archive-search" data-act="input" keyboard="full" maxlength="50" placeholder="' + esc(T('archive_search')) + '" value="' + esc(ARCHIVE_QUERY) + '" autocomplete="off"></div>' +
      '<div id="archive-search-results">' + archiveSearchResults() + '</div><div id="archive-browse"' + (ARCHIVE_QUERY.replace(/^\s+|\s+$/g, '') ? ' style="display:none"' : '') + '>' +
      '<div class="section-title">' + esc(T('archive_specials')) + '</div><div class="pgrid archive-genres archive-specials">' +
      archiveFilterTile('nintendo', T('archive_nintendo')) + archiveFilterTile('switch', T('archive_switch')) + archiveFilterTile('reviews', T('archive_reviews')) +
      '</div><div class="section-title">' + esc(T('archive_genres')) + '</div><div class="pgrid archive-genres">';
    for (var i = 0; i < ARCHIVE_DATA.genres.length; i++) h += archiveGenreTile(ARCHIVE_DATA.genres[i]);
    h += '</div><div class="archive-total">' + esc(T('archive_video_count', ARCHIVE_DATA.videos.length)) + '</div></div>' +
      '<div class="note archive-notice">' + esc(T('archive_notice')) + '</div>';
    return h;
  };
  views['archive-filter'] = function (arg) {
    var parts = String(arg || '').split('|'), filter = parts[0], page = Math.max(1, parseInt(parts[1], 10) || 1), list = [];
    for (var i = 0; i < ARCHIVE_DATA.videos.length; i++) if (archiveFilterMatches(ARCHIVE_DATA.videos[i], filter)) list.push(ARCHIVE_DATA.videos[i]);
    var pageSize = 12, pages = Math.max(1, Math.ceil(list.length / pageSize));
    if (page > pages) page = pages;
    var label = filter === 'switch' ? T('archive_switch') : filter === 'reviews' ? T('archive_reviews') : T('archive_nintendo');
    var h = crumb(T('archived_videos')) + '<div class="section-title">' + esc(label) + '</div><div class="archive-total">' + esc(T('items_n', list.length)) + '</div>';
    if (pages > 1) {
      h += '<div class="archive-pager">';
      if (page > 1) h += link('pg', 'archive-filter', filter + '|' + (page - 1), '‹');
      h += '<span>' + esc(page + ' / ' + pages) + '</span>';
      if (page < pages) h += link('pg', 'archive-filter', filter + '|' + (page + 1), '›');
      h += '</div>';
    }
    for (i = (page - 1) * pageSize; i < list.length && i < page * pageSize; i++) h += archiveVideoRow(list[i]);
    return h;
  };
  views['archive-category'] = function (arg) {
    var parts = String(arg || '').split('|'), genre = parts[0], page = Math.max(1, parseInt(parts[1], 10) || 1);
    var matching = [], pageSize = 12;
    for (var i = 0; i < ARCHIVE_DATA.videos.length; i++) if (ARCHIVE_DATA.videos[i].genres.indexOf(genre) >= 0) matching.push(ARCHIVE_DATA.videos[i]);
    var pages = Math.max(1, Math.ceil(matching.length / pageSize));
    if (page > pages) page = pages;
    var h = crumb(T('archived_videos')) + '<div class="section-title">' + esc(genre || T('archive_other')) + '</div>';
    if (pages > 1) {
      h += '<div class="archive-pager">';
      if (page > 1) h += link('pg', 'archive-category', genre + '|' + (page - 1), '‹');
      h += '<span>' + esc(page + ' / ' + pages) + '</span>';
      if (page < pages) h += link('pg', 'archive-category', genre + '|' + (page + 1), '›');
      h += '</div>';
    }
    if (!matching.length) return h + '<div class="empty">' + esc(T('no_results')) + '</div>';
    for (i = (page - 1) * pageSize; i < matching.length && i < page * pageSize; i++) h += archiveVideoRow(matching[i]);
    return h;
  };
  views['archive-video'] = function (id) {
    var video = archiveFind(id);
    if (!video) return crumb(T('archived_videos')) + '<div class="empty">' + esc(T('not_exist')) + '</div>';
    if (!ARCHIVE_PROXY_PROBED) return crumb(T('archived_videos')) + '<div class="empty">' + esc(T('loading')) + '</div>';
    var quality = ARCHIVE_QUALITY[id] || 'hq', hash = video.streams[quality] || video.streams.hq || video.streams.lq;
    var streamUrl = archiveStreamUrl(hash);
    var poster = archiveImage(video.banner || video.icon);
    var h = crumb(T('archived_videos')) + '<div class="archive-detail"><h1>' + esc(video.name) + '</h1>' +
      link('btn-blue archive-play', 'archive-play', id, '<span class="archive-play-content"><span class="archive-play-icon">&#9654;</span><span class="archive-play-label">' + esc(T('archive_play')) + '</span></span>', ' id="archive-play-button"') +
      '<div id="archive-player-status" class="archive-player-status" aria-live="polite"></div>' +
      '<div class="archive-video-box"><video id="archive-player" controls preload="none" playsinline' + (poster ? ' poster="' + esc(poster) + '"' : '') + '><source src="' + esc(streamUrl) + '" type="video/mp4"></video></div>' +
      '<div class="archive-quality">' + esc(T('archive_quality')) + ': ' +
      link('btn-white' + (quality === 'hq' ? ' on' : ''), 'archive-quality', id + '|hq', esc(T('archive_hq'))) +
      link('btn-white' + (quality === 'lq' ? ' on' : ''), 'archive-quality', id + '|lq', esc(T('archive_lq'))) + '</div>' +
      '<p>' + esc(video.title) + (video.duration ? ' · ' + esc(formatDuration(video.duration)) : '') + '</p><p>' + esc(video.genres.join(' · ')) + '</p></div>';
    return h;
  };
  function loadArchiveData() {
    if (ARCHIVE_LOADING || ARCHIVE_DATA) return;
    ARCHIVE_LOADING = true;
    var x = new XMLHttpRequest();
    x.onreadystatechange = function () {
      if (x.readyState !== 4) return;
      ARCHIVE_LOADING = false;
      try { if (x.status === 200) ARCHIVE_DATA = JSON.parse(x.responseText); else ARCHIVE_ERROR = true; }
      catch (e) { ARCHIVE_ERROR = true; }
      var v = parseHash().view;
      if (v === 'archive' || v === 'archive-category' || v === 'archive-filter' || v === 'archive-video') route();
    };
    try { x.open('GET', '/archived-videos.json', true); x.send(null); }
    catch (e) { ARCHIVE_LOADING = false; ARCHIVE_ERROR = true; }
  }

  function tileHtml(it) {
    return link('tile' + iconShapeClass(it), 'title', it.id, '<span class="art" style="display:block">' + art(it, 'tile') +
      (it.badge ? '<span class="badge">' + esc(loc(it, 'badge')) + '</span>' : '') +
      '</span><span class="cap" style="display:block">' + esc(it.name) + '</span>');
  }

  // ---- Title page
  views.title = function (id) {
    var it = byId[id];
    if (!it) return '<div class="empty">' + esc(T(hbTried && (n3Tried || !/^3ds:/.test(id)) ? 'not_exist' : 'loading')) + '</div>';
    var i, inst = INST[it.id], owned = !!ACQ[it.id], upd = isUpdate(it);
    loadVersion(it);
    loadReviews(it.id);
    var rows = [
      [T('t_title'), it.name], [T('t_updated'), it.release], [T('t_author'), it.publisher], [T('t_genre'), it.hb ? T('cat_' + it.category) : loc(it, 'genre')],
      [T('t_size'), it.size], [T('t_version'), it.version], [T('t_license'), it.license],
      [T('t_downloads'), it.hb && it.downloads ? String(it.downloads) : '']
    ];
    var t = '';
    for (i = 0; i < rows.length; i++) if (rows[i][1]) t += '<tr><td class="k">' + esc(rows[i][0]) + '</td><td>' + esc(rows[i][1]) + '</td></tr>';
    var shots = '';
    if (it.screens && it.screens.length) {
      shots = '<div class="shots3">';
      for (i = 0; i < it.screens.length; i++) shots += link('shot3', 'shot', it.id + '|' + i, pic(it.screens[i]) + '<span class="zoom"><span class="zoom-h"></span></span>');
      shots += '</div>';
    }
    var main;
    if (it.n3ds) main = !owned ? link('btn-blue', 'acq3', it.id, esc(T('acq3_btn'))) :
      it.n3file ? link('btn-blue', 'n3dl', it.id, esc(T('download'))) : link('btn-blue off', 'none', null, esc(T('purchased')));
    else if (!it.download) main = link('btn-blue off', 'none', null, esc(T('soon')));
    else if (inst) main = link('btn-blue', 'download', it.id, esc(T(upd ? 'update_btn' : 'redownload_s')));
    else if (owned) main = link('btn-blue', 'dlnow', it.id, esc(T('download')));
    else main = link('btn-blue', 'download', it.id, esc(T('goto_buy')));
    var desc = loc(it, 'description') || '';
    var long = desc.length > 260 || (desc.match(/\n/g) || []).length > 3;
    return '<div class="hero">' + art(it, 'banner') + '</div>' +
      '<div class="tp2">' +
        '<div class="tp2-side">' + main +
          link('btn-white' + (wish[it.id] ? ' on' : ''), 'wish', it.id, wishInner(!!wish[it.id])) +
          (inst ? link('btn-white', 'dlremove', it.id, esc(T('del'))) : '') +
          (PC_WEB && !it.n3ds ? link('btn-white', 'sendwiiu', it.id, '<span class="sw-btn-ico"></span>' + esc(T('send_wiiu'))) : '') +
        '</div>' +
        '<div class="tp2-head' + iconShapeClass(it) + '">' +
          '<div class="tp2-icon">' + art(it, 'icon') + '</div>' +
          '<div class="tp2-name">' + esc(it.name) + '</div>' +
          '<div class="tp2-dl">' + rateLine(it.id) + '<span class="rate-dl">' + esc(it.downloads ? T('dl_count', it.downloads) : '') + '</span></div>' +
          '<div class="tp2-price">' + esc(owned ? T('purchased') : price(it)) + '</div>' +
        '</div>' +
        '<div class="tp2-plat' + (it.n3ds ? ' n3' : '') + '">' + esc(platform(it)) + '</div>' +
        (inst ? '<div class="tp-inst">' + esc(T(instHow(inst))) + (inst.ver ? ' &middot; v' + esc(inst.ver) : '') +
          (upd ? ' &middot; ' + esc(T('update_av')) : '') + '</div>' : '') +
        (it.n3ds ? '<div class="tp-inst">' + esc(T(it.n3file ? 'acq3_note_pc' : 'acq3_note')) + (it.n3file ? ' (' + esc(it.n3file.name) + ')' : '') + '</div>' : '') +
        '<table class="tp-table">' + t + '</table>' +
        shots +
        (desc ? '<div class="tsec">' + esc(T('desc_sec')) + '</div>' +
          '<div class="tdesc' + (long ? ' clamp' : '') + '" id="tdesc">' + nl2br(desc) + '</div>' +
          (long ? '<div class="tsec-btn">' + link('btn-white small expand', 'expand', null, '<span class="chev"></span>' + esc(T('view_all'))) + '</div>' : '') : '') +
        (it.url ? '<div class="tsec">' + esc(T('more_info')) + '</div><div class="tdesc">' + esc(T('website')) + ': ' + esc(it.url) + '</div>' : '') +
        '<div id="space-box">' + spaceHtml(it) + '</div>' +
        '<div id="rv-box">' + reviewsHtml(it.id) + '</div>' +
        relatedHtml(it) +
      '</div>';
  };

  // ---- Space requirements: size of the program and free space where it goes
  var SPACE = null, spaceAt = 0;
  function loadSpace() {
    if (!PLUG || (SPACE && new Date().getTime() - spaceAt < 30000)) return;
    spaceAt = new Date().getTime();
    api('/space', function (j) {
      if (j && !j.busy) report('space:' + JSON.stringify(j), true);
      if (!j || !j.ok) { spaceAt = 0; setTimeout(loadSpace, 3000); return; } // try again
      if (j.busy) { spaceAt = 0; setTimeout(loadSpace, 2000); } // still measuring: ask again
      SPACE = j.busy && !(j.sd >= 0 || j.mlc >= 0 || j.usb >= 0) ? null : j;
      var v = parseHash();
      if (v.view === 'title' && byId[v.arg] && $('space-box')) $('space-box').innerHTML = spaceHtml(byId[v.arg]);
    });
  }
  function needBytes(it) {
    var d = it.download || {};
    if (d.size) return +d.size;
    var m = /([0-9.]+)\s*(KB|MB|GB)/i.exec(it.size || '');
    if (!m) return 0;
    return parseFloat(m[1]) * { KB: 1024, MB: 1048576, GB: 1073741824 }[m[2].toUpperCase()];
  }
  function sizeParts(b) {
    if (b >= 1073741824) return [(b / 1073741824).toFixed(1), 'GB'];
    if (b >= 1048576) return [(b / 1048576).toFixed(1), 'MB'];
    return [Math.max(0.1, b / 1024).toFixed(1), 'KB'];
  }
  function sizeHtml(b) { var p = sizeParts(b); return esc(p[0]) + ' <span class="unit unit-' + p[1].toLowerCase() + '">' + p[1] + '</span>'; }
  // Free space is only measured for WUP channels (console memory or USB): measuring the SD card
  // takes close to a minute on the console and blocks the file system meanwhile.
  function spaceHtml(it) {
    if (!it.download) return '';
    var need = needBytes(it), d = it.download, wup = d.dest === 'wup', where = 'sd', free = -1;
    if (wup) {
      loadSpace();
      if (SPACE) { if (SPACE.usb >= 0) { where = 'usb'; free = SPACE.usb; } else { where = 'mlc'; free = SPACE.mlc; } }
    }
    var known = free >= 0 && SPACE, ok = known && free >= need;
    var h = '<div class="tsec">' + esc(T('space_sec')) + '</div><div class="space">';
    if (known) h += '<div class="space-ok' + (ok ? '' : ' low') + '"><span class="' + (ok ? 'space-chk' : 'space-x') + '"></span>' + esc(T(ok ? 'space_ok' : 'space_low')) + '</div>';
    h += '<table class="space-t"><tr><td class="k">' + esc(T('space_need')) + '</td><td>' + (need ? sizeHtml(need) : '-') + '</td></tr>' +
      (wup ? '<tr><td class="k">' + esc(T('space_free')) + '</td><td>' + (known ? sizeHtml(free) + ' <span class="space-dev">(' + esc(T('dest_' + where)) + ')</span>' : esc(T('loading'))) + '</td></tr>' : '') +
      '</table></div>';
    return h;
  }

  // ---- Related software: buttons with the program's categories
  function relatedHtml(it) {
    var keys = [], i;
    if (it.hb) { if (it.category) keys.push('cat:' + it.category); }
    else if (it.category) keys.push('own:' + it.category);
    for (i = 0; i < HB_CATS.length && keys.length < 3; i++) {
      var k = 'cat:' + HB_CATS[i];
      if (HB_CATS[i] !== '_misc' && k !== keys[0] && hbCat(HB_CATS[i]).length) keys.push(k);
    }
    if (!keys.length) return '';
    var h = '<div class="tsec">' + esc(T('related_sec')) + '</div><div class="related">', shown = {};
    for (i = 0; i < keys.length; i++) {
      var lt = listTitle(keys[i]);
      if (shown[lt]) continue;
      shown[lt] = 1;
      h += link('rel-btn raised', 'list', keys[i], '<span class="rel-t">' + esc(lt) + '</span><span class="rel-arr"></span>');
    }
    return h + '</div>';
  }
  function wishInner(on) {
    return '<span class="chk ico-check"></span>' + (on ? esc(T('wish_on')) : T('wish_add'));
  }

  function listRow(it, extra, right) {
    return link('lrow raised', 'title', it.id, (extra || '') +
      '<span class="licon">' + art(it, 'icon') + '</span>' +
      '<span class="ltext"><span class="lname" style="display:block">' + esc(it.name) + '</span><span class="lsub" style="display:block">' +
      esc(it.publisher || '') + ' &middot; ' + esc(price(it)) + '</span></span>' + (right || '') + '<span class="arrow">&rsaquo;</span>');
  }
  function menuRow(act, arg, ico, name, sub, selected) {
    return link('lrow raised' + (selected ? ' sel' : ''), act, arg,
      '<span class="lico ' + ico + '"></span><span class="ltext"><span class="lname" style="display:block">' + esc(name) +
      '</span><span class="lsub" style="display:block">' + esc(sub) + '</span></span>' +
      (selected != null ? '<span class="tick ico-check"></span>' : '<span class="arrow">&rsaquo;</span>'));
  }

  // An image from the archived eShop (img/geisha, kept local); when it is missing the drawn fallback shows instead.
  // Original eShop images of the newer pages. The console's plugin downloads them to the SD card and
  // serves them with themed and dark copies; the PC site loads them from the public archive, tints them
  // by filter and makes the dark copies in a canvas.
  var GEISHA_SRC = {
    'ico_help.png': 'image/always01_01/ico_help.png', 'btn_menu_05.png': 'image/always01_01/btn_menu_05.png',
    'btn_about_eShop.png': 'image/always01_01/btn_about_eShop.png', 'btn_recommend.png': 'image/always01_01/btn_recommend.png',
    'btn_set_more.png': 'image/always01_01/btn_set_more.png', 'icon_checked.png': 'image/always02_01/icon_checked.png',
    'icon_checked_on.png': 'image/always02_01/icon_checked_on.png', 'icon_lamp.png': 'image/icon_lamp.png',
    'icon_lamp_on.png': 'image/icon_lamp_on.png', 'bg_manual_close.png': 'manual/image/bg_manual_close.png',
    'bg_mba_l.png': 'manual/image/bg_mba_l.png', 'bg_mba_r.png': 'manual/image/bg_mba_r.png',
    'loading_i.png': 'manual/image/ja/loading_i.png'
  };
  var GEISHA_TINT = { 'ico_help.png': 1, 'btn_menu_05.png': 1, 'btn_about_eShop.png': 1, 'btn_recommend.png': 1,
    'btn_set_more.png': 1, 'icon_checked_on.png': 1, 'icon_lamp_on.png': 1 };
  // Dark mode: 7 = drop the light outline drawn for the white page, 8 = darken a white control.
  var GEISHA_DARK = { 'ico_help.png': 7, 'btn_recommend.png': 7, 'btn_set_more.png': 7, 'btn_menu_05.png': 7, 'btn_about_eShop.png': 7, 'icon_checked_on.png': 7, 'icon_lamp_on.png': 7, 'icon_checked.png': 8, 'icon_lamp.png': 8 };
  var GEISHA_ARCHIVE = 'https://raw.githubusercontent.com/Greeeeen-lol/Greeeeen-lol.github.io/main/geisha_wup.cdn.nintendo.net/geisha-wup.cdn.nintendo.net/geisha/';
  var PC_DARK_ICON = {};
  function darkIconPixels(d, w, h, kind) {
    var n = w * h, i, k, hi, lo, seen, st, idx, x, y;
    if (kind === 8) {
      for (i = 0; i < n * 4; i += 4) {
        hi = Math.max(d[i], d[i + 1], d[i + 2]); lo = Math.min(d[i], d[i + 1], d[i + 2]);
        if (!d[i + 3] || hi - lo > 40) continue;
        // White fill -> dark panel, grey border -> dim border; no light halo is left.
        var sh = Math.min(0x60, 0x22 + Math.floor((255 - Math.floor((d[i] * 299 + d[i + 1] * 587 + d[i + 2] * 114) / 1000)) * 51 / 141));
        d[i] = sh; d[i + 1] = sh + 5; d[i + 2] = sh + 14;
      }
      return;
    }
    // Breadth-first from the transparent pixels, at most 2 pixels deep, so only the outline goes.
    seen = new Uint8Array(n); st = [];
    for (i = 0; i < n; i++) seen[i] = 255;
    for (i = 0; i < n; i++) if (d[i * 4 + 3] < 100) { seen[i] = 0; st.push(i); }
    // The image border counts as transparent: light pixels on it are outline too.
    for (i = 0; i < n; i++) {
      x = i % w; y = (i - x) / w;
      if ((x && y && x + 1 < w && y + 1 < h) || seen[i] !== 255) continue;
      hi = Math.max(d[i * 4], d[i * 4 + 1], d[i * 4 + 2]); lo = Math.min(d[i * 4], d[i * 4 + 1], d[i * 4 + 2]);
      if (hi > 178 && (hi - lo) * 10 < hi * 3) { seen[i] = 1; st.push(i); }
    }
    for (k = 0; k < st.length; k++) {
      idx = st[k];
      if (seen[idx] >= 2) continue;
      x = idx % w; y = (idx - x) / w;
      var nb = [], j, m;
      if (x > 0) nb.push(idx - 1);
      if (x + 1 < w) nb.push(idx + 1);
      if (y > 0) nb.push(idx - w);
      if (y + 1 < h) nb.push(idx + w);
      for (j = 0; j < nb.length; j++) {
        m = nb[j]; i = m * 4;
        if (seen[m] !== 255) continue;
        hi = Math.max(d[i], d[i + 1], d[i + 2]); lo = Math.min(d[i], d[i + 1], d[i + 2]);
        if (!(hi > 178 && (hi - lo) * 10 < hi * 3)) continue;
        seen[m] = seen[idx] + 1; st.push(m);
      }
    }
    for (i = 0; i < n; i++) if (seen[i] !== 255) d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = d[i * 4 + 3] = 0;
    // Pale highlights up to 3 pixels from a transparent area: grey ones go, tinted ones get their full colour.
    st = [];
    for (i = 0; i < n; i++) { seen[i] = 255; if (d[i * 4 + 3] < 100) { seen[i] = 0; st.push(i); } }
    for (i = 0; i < n; i++) {
      x = i % w; y = (i - x) / w;
      if (seen[i] === 255 && (!x || !y || x + 1 === w || y + 1 === h)) { seen[i] = 1; st.push(i); }
    }
    for (k = 0; k < st.length; k++) {
      idx = st[k];
      if (seen[idx] >= 3) continue;
      x = idx % w; y = (idx - x) / w;
      if (x > 0 && seen[idx - 1] === 255) { seen[idx - 1] = seen[idx] + 1; st.push(idx - 1); }
      if (x + 1 < w && seen[idx + 1] === 255) { seen[idx + 1] = seen[idx] + 1; st.push(idx + 1); }
      if (y > 0 && seen[idx - w] === 255) { seen[idx - w] = seen[idx] + 1; st.push(idx - w); }
      if (y + 1 < h && seen[idx + w] === 255) { seen[idx + w] = seen[idx] + 1; st.push(idx + w); }
    }
    for (i = 0; i < n; i++) {
      if (seen[i] === 255 || seen[i] === 0) continue;
      var p = i * 4, r = d[p], g = d[p + 1], b = d[p + 2];
      hi = Math.max(r, g, b); lo = Math.min(r, g, b);
      if (lo <= 110) continue;
      if ((hi - lo) * 10 < hi * 3) { d[p] = d[p + 1] = d[p + 2] = d[p + 3] = 0; continue; }
      // Same hue and brightness, saturation 0.95.
      var nl = hi * 0.05;
      d[p] = Math.round(nl + (r - lo) * (hi - nl) / (hi - lo));
      d[p + 1] = Math.round(nl + (g - lo) * (hi - nl) / (hi - lo));
      d[p + 2] = Math.round(nl + (b - lo) * (hi - nl) / (hi - lo));
    }
  }
  function pcDarkIcon(name) {
    if (PC_DARK_ICON[name] !== undefined) return PC_DARK_ICON[name];
    PC_DARK_ICON[name] = null;
    var im = new Image();
    im.crossOrigin = 'anonymous';
    im.onload = function () {
      try {
        var cv = document.createElement('canvas'), cx, data;
        cv.width = im.width; cv.height = im.height;
        cx = cv.getContext('2d'); cx.drawImage(im, 0, 0);
        data = cx.getImageData(0, 0, cv.width, cv.height);
        darkIconPixels(data.data, cv.width, cv.height, GEISHA_DARK[name]);
        cx.putImageData(data, 0, 0);
        PC_DARK_ICON[name] = cv.toDataURL('image/png');
        if (DARK_MODE) keepScroll();
      } catch (e) {}
    };
    im.src = GEISHA_ARCHIVE + GEISHA_SRC[name];
    return null;
  }
  function gimg(name, cls, fallback) {
    var tint = GEISHA_TINT[name] && ACCENT !== 'orange', dark = DARK_MODE && GEISHA_DARK[name], src, base;
    if (PC_WEB && GEISHA_SRC[name]) src = (dark && pcDarkIcon(name)) || GEISHA_ARCHIVE + GEISHA_SRC[name];
    else {
      base = name.replace(/\.png$/, '');
      src = 'img/geisha/' + base + (tint ? '-' + ACCENT : '') + (dark ? '-dark' : '') + '.png';
    }
    return '<span class="gi ' + (GEISHA_TINT[name] ? 'gt ' : '') + (cls || '') + '"><img src="' + src + '" alt="" onerror="this.parentNode.className+=\' nog\'">' +
      '<span class="gfb">' + (fallback || '') + '</span></span>';
  }
  function rdLamp(on) { return gimg(on ? 'icon_lamp_on.png' : 'icon_lamp.png', 'rdi', '<span class="rd"></span>'); }
  function crumb(t) { return '<div class="crumb">' + esc(t) + '</div>'; }
  function sec(t) { return '<div class="sec">' + esc(t) + '</div>'; }
  function bigBtn(act, arg, label, extra) { return '<div class="bb-wrap">' + link('bigbtn raised', act, arg, label, extra) + '</div>'; }
  function userName() { return (PLUG && PLUG.user) ? PLUG.user : (PC_WEB ? 'Guest' : T('mymenu')); }
  // CSS arrow (the console's font has no arrow glyphs)
  var ARROW = '<span class="arr"></span>';

  views.mymenu = function () {
    var h = crumb(T('mymenu')) + link('help-tab', 'help', null, gimg('ico_help.png', 'help-q', '?') + '<span class="help-lbl">' + esc(T('help')) + '</span>') +
      '<div class="mm2-head">' +
        miiImg('mm2-mii', MII) +
        '<div class="mm2-name">' + esc(userName()) + '</div>' +
        '<div class="mm2-bal">' + esc(T('balance')) + ' <b>' + esc(money(WALLET.bal)) + '</b></div>' +
        '<div class="mm2-btns">' + link('bigbtn raised', 'funds', null, esc(T('add_funds'))) +
          link('bigbtn raised mm2-cc', 'cards', null, esc(T('cc_view'))) + '</div>' +
      '</div>';
    h += sec(T('offers_sec')) + '<div class="bb-wrap">' + link('bigbtn raised mm2-small', 'offers', null, esc(T('offers_btn'))) + '</div>';
    h += sec(T('wish_sec'));
    var wl = listItems('wish');
    if (!wl.length) h += '<div class="mm2-text">' + esc(T('wish_empty')) + '</div>';
    else {
      h += '<div class="mm2-wl">';
      for (var i = 0; i < wl.length && i < 5; i++) h += link('mm2-wl-ico' + iconShapeClass(wl[i]), 'title', wl[i].id, art(wl[i], 'icon'));
      h += link('pill-btn raised', 'list', 'wish', '<span class="chev r"></span>' + esc(T('view_list'))) + '</div>';
    }
    if (LINK3DS && wishCan()) h += bigBtn('link3ds', null, esc(T('l3_btn')));
    h += sec(T('rv_submit_t')) + '<div class="bb-wrap">' + link('bigbtn raised rv-ask', 'rate', null, gimg('btn_recommend.png', 'rv-ask-ico', '<img src="img/review.svg" alt="">') + esc(T('rv_ask'))) + '</div>';
    h += sec(T('history')) + bigBtn('downloads', null, esc(T('your_dl'))) + bigBtn('queue', null, esc(T('dl_status'))) + bigBtn('activity', null, esc(T('activity')));
    h += sec(T('settings_sec'));
    if (MM_SET_OPEN) h += settingsButtons();
    h += '<div class="bb-wrap">' + link('pill-btn raised pill-wide', 'mmset', null, moreChev(MM_SET_OPEN) + esc(T(MM_SET_OPEN ? 'view_less' : 'view_all'))) + '</div>';
    return h;
  };

  var MM_SET_OPEN = false;
  // The orange chevron of "View All": down to expand, up to fold back.
  function moreChev(open) { return gimg('btn_set_more.png', 'more-chev' + (open ? ' up' : ''), '<span class="chev' + (open ? ' up' : '') + '"></span>'); }

  // ------------------------------------------------------------------ eShop-U account: wish list + linked 3DS
  // On a console the wish list lives on the eShop-U server under the console's account (the plugin adds
  // the account), so a linked Nintendo 3DS shares it. This page keeps a copy ('wish') for when the
  // server can't be reached. Titles wished here before the list moved to the server are sent once.
  var WISH_SYNCED = false;
  var LINK3DS = false; // "Link a Nintendo 3DS" in My Menu: off until the 3DS side is released
  function wishCan() { return !PC_WEB && !!PLUG && !!LOCAL; }
  function wishApply(j) {
    if (!j || !j.ok || !j.ids) return false;
    var w = {};
    for (var i = 0; i < j.ids.length; i++) w[j.ids[i]] = true;
    wish = w;
    save('wish', wish);
    return true;
  }
  function wishRedraw() {
    var v = parseHash().view;
    if (v === 'mymenu' || v === 'list' || v === 'title') keepScroll();
  }
  function wishSync() {
    if (!wishCan() || WISH_SYNCED) return;
    revApi('wish', '', function (j) {
      if (!j || !j.ok || !j.ids) return;
      WISH_SYNCED = true;
      var up = [];
      if (!load('wish_up', false)) {
        for (var id in wish) if (wish[id] && j.ids.indexOf(id) < 0) up.push(id);
        save('wish_up', true);
      }
      wishApply(j);
      (function next() {
        if (!up.length) { wishRedraw(); return; }
        revApi('wish_put', 'id=' + encodeURIComponent(up.shift()), function (r) { wishApply(r); next(); }, true);
      })();
    }, true);
  }

  var L3 = null; // this account's linked consoles (from the server)
  views.link3ds = function () {
    var h = crumb(T('l3_btn')) + '<div class="panel">' + esc(T('l3_text')) + '</div>';
    if (!wishCan()) return h + '<div class="empty">' + esc(T('l3_noplug')) + '</div>';
    h += '<div class="field-wrap"><input class="field f" id="l3-in" data-act="input" maxlength="6" keyboard="nnid" capslock="true" autocapitalize="characters" placeholder="' + esc(T('l3_ph')) + '" autocomplete="off"></div>' +
      '<div style="width:300px;margin:0 auto">' + link('btn-blue', 'l3go', null, esc(T('ok'))) + '</div>' +
      sec(T('l3_linked')) + '<div id="l3-list">' + l3ListHtml() + '</div>';
    setTimeout(l3Load, 0);
    return h;
  };
  function l3ListHtml() {
    if (!L3) return '<div class="mm2-text">' + esc(T('loading')) + '</div>';
    if (!L3.length) return '<div class="mm2-text">' + esc(T('l3_none')) + '</div>';
    var h = '';
    for (var i = 0; i < L3.length; i++) {
      h += '<div class="mm2-text">' + esc(L3[i].name || 'Nintendo 3DS') + (L3.length > 1 ? ' ' + (i + 1) : '') + '</div>' +
        '<div class="bb-wrap">' + link('pill-btn raised', 'l3del', L3[i].d, esc(T('l3_unlink'))) + '</div>';
    }
    return h;
  }
  function l3Load() {
    revApi('link_list', '', function (j) {
      L3 = j && j.ok && j.devices ? j.devices : [];
      var b = $('l3-list');
      if (b) b.innerHTML = l3ListHtml();
    }, true);
  }
  function l3Go() {
    var v = ($('l3-in') && $('l3-in').value || '').replace(/[\s-]/g, '').toUpperCase();
    if (!/^[A-Z0-9]{6}$/.test(v)) { sound('error'); dialog(esc(T('l3_bad')), [{ label: T('ok'), primary: true }]); return; }
    sound('decide');
    revApi('link_confirm', 'code=' + v, function (j) {
      if (j && j.ok) {
        sound('ok');
        if ($('l3-in')) $('l3-in').value = '';
        dialog('<b>' + esc(T('l3_done')) + '</b><br>' + esc(T('l3_done2')), [{ label: T('ok'), primary: true }]);
        l3Load();
        return;
      }
      sound('error');
      dialog(esc(T(j && j.err === 'code' ? 'l3_bad' : 'l3_net')), [{ label: T('ok'), primary: true }]);
    }, true);
  }
  function l3Del(d) {
    dialog(esc(T('l3_unlink_q')), [{ label: T('cancel') }, { label: T('l3_unlink'), primary: true, fn: function () {
      revApi('link_del', 'd=' + encodeURIComponent(d), function () { l3Load(); }, true);
    } }]);
  }

  // ------------------------------------------------------------------ Help (the corner tab of My Menu)
  views.help = function () {
    return '<div class="help-menu">' +
      link('help-btn raised', 'manual', null, gimg('btn_menu_05.png', 'help-ico', '<span class="hi-box">?</span>') + esc(T('manual'))) +
      link('help-btn raised', 'about', null, gimg('btn_about_eShop.png', 'help-ico', '<span class="hi-box hi-about"><i></i><i></i><i></i></span>') + esc(T('about_eshopu'))) +
      '</div>';
  };
  // Manual and About: full screen like the eShop's electronic manual (no side bar), with its own Close tab.
  // Chapters replace each other in the history, so B / Close always go back to the Help menu.
  function manData() { var m = window.ESHOPU_MANUAL || {}; return m[LANGS[LANG].id] || m.en || { secs: [], ch: [] }; }
  function manHead(small, big, num) {
    return '<div class="man-head"><div class="man-h1">' + esc(small) + '</div><div class="man-h2">' +
      (num ? '<span class="man-num">' + num + '</span>' : '') + esc(big) + '</div></div>';
  }
  function manClose(sub) {
    return '<div class="man-close">' + link('man-x' + (sub ? ' has-toc' : ''), 'back', null, gimg('bg_manual_close.png', 'man-x-ico', '&#10006;') + esc(T('man_close'))) +
      (sub ? link('man-toc', 'mantoc', null, esc(T('man_toc_btn'))) : '') + '</div>';
  }
  // A chapter number at the end of a text becomes a link to that chapter, like the eShop manual's page icons.
  function manText(t, n) {
    return esc(t).replace(/ (\d{1,2})(?=(?: \d{1,2})*(?:[,.;)]|$))/g, function (all, d) {
      var c = parseInt(d, 10);
      return c >= 1 && c <= n ? ' ' + link('man-ref', 'manpage', String(c), String(c)) : all;
    });
  }
  function manBlocks(b, n) {
    var h = '';
    for (var i = 0; i < b.length; i++) {
      var x = b[i];
      if (x[0] === 'h') h += '<div class="man-sh">' + manText(x[1], n) + '</div>';
      else if (x[0] === 'i') h += '<div class="man-it"><div class="man-it-l">&#9679; ' + esc(x[1]) + '</div><div class="man-it-t">' + manText(x[2], n) + '</div></div>';
      else if (x[0] === 'n') h += '<div class="man-note">&#8251;' + manText(x[1], n) + '</div>';
      else if (x[0] === 'q') h += '<div class="man-qa"><div class="man-q"><b>Q</b>' + esc(x[1]) + '</div><div class="man-a"><b>A</b>' + manText(x[2], n) + '</div></div>';
      else h += '<p>' + manText(x[1], n) + '</p>';
    }
    return h;
  }
  views.manual = function (arg) {
    var md = manData(), chs = md.ch, n = parseInt(arg, 10) || 0, h, i, k;
    if (n >= 1 && n <= chs.length) {
      var ch = chs[n - 1];
      return manHead(T('manual'), ch.t, n).replace('class="man-head"', 'class="man-head man-c' + (ch.s + 1) + '"') +
        '<div class="man-body">' + manBlocks(ch.b, chs.length) + '</div>' + manClose(true) +
        '<div class="man-arrows">' + (n > 1 ? link('man-l', 'manpage', String(n - 1), gimg('bg_mba_l.png', 'man-ar', '&#8592;')) : '<span class="man-l off"></span>') +
        (n < chs.length ? link('man-r', 'manpage', String(n + 1), gimg('bg_mba_r.png', 'man-ar', '&#8594;')) : '<span class="man-r off"></span>') + '</div>';
    }
    h = manHead(T('manual'), T('man_toc')) + '<div class="man-toc-list">';
    for (i = 0; i < md.secs.length; i++) {
      h += '<div class="man-sec man-c' + (i + 1) + '"><div class="man-sec-h">' + esc(md.secs[i]) + '</div>';
      for (k = 0; k < chs.length; k++) if (chs[k].s === i)
        h += link('man-row', 'manpage', String(k + 1), '<span class="man-rn">' + (k + 1) + '</span><span class="man-rt">' + esc(chs[k].t) + '</span>');
      h += '</div>';
    }
    return h + '</div>' + manClose(false);
  };
  views.about = function () {
    return manHead(T('help'), T('about_eshopu')) + '<div class="man-body about-body">' +
      '<div class="group-title">' + esc(T('info')) + '</div><div class="panel">' +
      '<b>eShop-U</b> v' + VERSION + ' &middot; ' + (PLUG ? 'plugin v' + esc(PLUG.v) : 'plugin: -') + '<br>' +
      esc(T('hbas_credit')) + (HB_OK ? ' (' + HB.length + ')' : '') + '</div>' +
      '<div class="group-title">' + esc(T('credits')) + '</div><div class="panel credits">' +
      '<b>eShop-U</b> &middot; ' + esc(T('license_line')) + '<br>' +
      '<b>Pretendo Network</b> &middot; Inkay<br>' +
      '<b>Aroma</b> &middot; Wii U Plugin System, libmocha, NotificationModule (Maschell, wiiu-env)<br>' +
      '<b>wut</b> &middot; devkitPro<br>' +
      '<b>Homebrew App Store</b> &middot; fortheusers.org<br>' +
      esc(T('credits_logos')) + '<br>' +
      '<span class="credits-note">' + esc(T('credits_note')) + '</span></div></div>' +
      '<div class="man-close">' + link('man-x', 'back', null, gimg('bg_manual_close.png', 'man-x-ico', '&#10006;') + esc(T('close'))) + '</div>';
  };

  // ------------------------------------------------------------------ downloads ("Your Downloads")
  // What is installed on the SD card, whoever installed it:
  //   store    = downloaded with eShop-U (record in wiiu/eshop-u/installed/<pkg>.txt, removable by the plugin)
  //   appstore = installed with the Homebrew App Store app (wiiu/apps/appstore/.get/packages/<pkg>/)
  //   sd       = found on the SD card (its files match the package's manifest.install)
  var mine = load('mine', {});
  function rememberDownload(id) { mine[id] = new Date().getTime(); save('mine', mine); }

  // Acquired software: like the eShop, a free title is first added to your account ("acquired"),
  // then downloaded. Kept on the console (applet storage). id -> time acquired.
  var ACQ = load('acq', {});
  (function () { var ch = false; for (var k in mine) if (!ACQ[k]) { ACQ[k] = mine[k]; ch = true; } if (ch) save('acq', ACQ); })();
  function acquire(id) {
    if (ACQ[id]) return false;
    ACQ[id] = new Date().getTime();
    save('acq', ACQ);
    report('acquire:' + id);
    return true;
  }
  function acqList() {
    var l = [];
    for (var id in ACQ) if (byId[id]) l.push(byId[id]);
    l.sort(function (a, b) { return ACQ[b.id] - ACQ[a.id]; });
    return l;
  }
  function fmtDay(t) {
    var d = new Date(t);
    function two(n) { return (n < 10 ? '0' : '') + n; }
    return two(d.getDate()) + '/' + two(d.getMonth() + 1) + '/' + d.getFullYear();
  }
  function dlKey(it) { var d = it.download; return d.pkg ? 'pkg=' + encodeURIComponent(d.pkg) : 'dest=' + encodeURIComponent(d.dest) + '&file=' + encodeURIComponent(d.file); }

  var INST = {};          // item id -> { how, ver, files }
  var SDFILES = null;     // lower-case paths on the SD (from the plugin's /sdscan)
  var MF = load('mf', {}); // cached manifests: pkg -> { v: version, f: [files written with "U:"] }
  var scanBusy = false, mfBusy = false;
  function instHow(i) { return i.how === 'appstore' ? 'inst_appstore' : (i.how === 'sd' ? 'inst_sd' : 'inst_store'); }
  function isUpdate(it) {
    var i = INST[it.id];
    return !!(i && i.ver && it.download && it.download.ver && i.ver !== it.download.ver);
  }
  function keyFiles(files) {
    var k = [];
    for (var i = 0; i < files.length; i++) if (/\.(wps|wuhb|rpx|wms|elf)$/i.test(files[i])) k.push(files[i]);
    return k.length ? k : files;
  }
  function hasFile(p) { return !!(SDFILES && SDFILES[String(p).replace(/^\/+/, '').toLowerCase()]); }

  var SVER = load('sver', {});   // this store's items: version last downloaded
  var PLUGIN_UPDATE_ID = 'eshop-u-plugin-update';
  var PLUGIN_UPDATE = { state: 'idle', info: null, checkedAt: 0 };
  function versionCompare(a, b) {
    var aa = String(a || '').match(/\d+/g) || [], bb = String(b || '').match(/\d+/g) || [];
    for (var i = 0; i < Math.max(aa.length, bb.length); i++) {
      var av = parseInt(aa[i] || '0', 10), bv = parseInt(bb[i] || '0', 10);
      if (av !== bv) return av > bv ? 1 : -1;
    }
    return 0;
  }
  function checkPluginUpdate(force, done) {
    if (PLUGIN_UPDATE.state === 'checking' || (!force && PLUGIN_UPDATE.checkedAt && new Date().getTime() - PLUGIN_UPDATE.checkedAt < 900000)) return;
    PLUGIN_UPDATE.state = 'checking';
    var x = new XMLHttpRequest();
    x.onreadystatechange = function () {
      if (x.readyState !== 4) return;
      PLUGIN_UPDATE.checkedAt = new Date().getTime();
      if (x.status === 200) {
        try {
          var j = JSON.parse(x.responseText);
          if (j && j.ok && j.version && j.url && /^[0-9a-f]{64}$/i.test(j.sha256 || '') && /^[0-9a-f]{16,150}$/i.test(j.sig || '') && +j.size > 0) {
            PLUGIN_UPDATE.info = j;
            PLUGIN_UPDATE.state = PLUGIN_UPDATE.state === 'downloaded' ? 'downloaded' :
              (versionCompare(j.version, PLUG && PLUG.v) > 0 ? 'available' : 'current');
          } else PLUGIN_UPDATE.state = 'error';
        } catch (e) { PLUGIN_UPDATE.state = 'error'; }
      } else PLUGIN_UPDATE.state = 'error';
      refreshIf(['settings']);
      if (done) done();
    };
    try { x.open('GET', '/__eshopu__/plugin-update/?t=' + new Date().getTime(), true); x.send(null); }
    catch (e) { PLUGIN_UPDATE.checkedAt = new Date().getTime(); PLUGIN_UPDATE.state = 'error'; refreshIf(['settings']); }
  }
  function pluginUpdateSection() {
    if (PLUGIN_UPDATE.state === 'idle') setTimeout(function () { checkPluginUpdate(false); }, 0);
    var h = '<div class="group-title">' + esc(T('plugin_update_title')) + '</div><div class="panel">';
    if (PLUGIN_UPDATE.state === 'checking' || PLUGIN_UPDATE.state === 'idle') h += esc(T('plugin_update_checking'));
    else if (PLUGIN_UPDATE.state === 'error') h += esc(T('plugin_update_unavailable'));
    else if (PLUGIN_UPDATE.state === 'downloaded') h += esc(T('plugin_update_restart'));
    else if (PLUGIN_UPDATE.state === 'available') h += esc(T('plugin_update_available', PLUGIN_UPDATE.info.version, PLUG && PLUG.v || '?'));
    else h += esc(T('plugin_update_current', PLUG && PLUG.v || VERSION));
    h += '</div>';
    if (PLUGIN_UPDATE.state === 'available' && PLUG)
      h += '<div style="width:390px;margin:10px auto">' + link('btn-blue', 'pluginupdate', null, esc(T('plugin_update_download'))) + '</div>';
    else if (PLUGIN_UPDATE.state === 'error' || PLUGIN_UPDATE.state === 'current')
      h += '<div style="width:300px;margin:10px auto">' + link('btn-white small', 'pluginupdatecheck', null, esc(T('plugin_update_check'))) + '</div>';
    if (!PLUG) h += '<div class="note">' + esc(T('plugin_update_need')) + '</div>';
    return h;
  }
  // Every time the store opens: offer a newer plugin, unless that version is already downloaded
  // and only waits for a restart.
  function offerPluginUpdate() {
    if (!PLUG) return;
    checkPluginUpdate(true, function () {
      var info = PLUGIN_UPDATE.info;
      if (PLUGIN_UPDATE.state !== 'available' || !info) return;
      if (load('pluginStaged', '') === info.version) { PLUGIN_UPDATE.state = 'downloaded'; refreshIf(['settings']); return; }
      var tryShow = function (n) {
        if (dialogOpen || CUR) { if (n < 20) setTimeout(function () { tryShow(n + 1); }, 1500); return; }
        dialog('<b>' + esc(T('plugin_update_title')) + '</b><br>' + esc(T('plugin_update_available', info.version, PLUG.v || '?')),
          [{ label: T('plugin_update_later') }, { label: T('plugin_update_download'), primary: true, fn: function () { setTimeout(startPluginUpdate, 50); } }]);
      };
      setTimeout(function () { tryShow(0); }, 1200);
    });
  }
  function startPluginUpdate() {
    var info = PLUGIN_UPDATE.info;
    if (!PLUG || PLUGIN_UPDATE.state !== 'available' || !info) {
      sound('error'); dialog(esc(T('plugin_update_unavailable')), [{ label: T('ok'), primary: true }]); return;
    }
    // Older installed plugins know how to replace a .wps in Aroma's folder but do not know the
    // staged-update destination. Use the safe staging path only once that support exists.
    var staged = versionCompare(PLUG.v, '1.4.2') >= 0;
    var it = { id: PLUGIN_UPDATE_ID, name: 'eShop-U', icon: 'img/eshop-u-icon.svg', icon_shape: 'square', kind: 'plugin',
      download: { url: info.url, dest: staged ? 'plugin-update' : 'plugins', file: 'eshop-u.wps', sha256: info.sha256, sig: info.sig, size: info.size, ver: info.version } };
    byId[PLUGIN_UPDATE_ID] = it;
    startDownload(PLUGIN_UPDATE_ID);
  }
  // Work out INST from the SD listing, the records and the cached manifests.
  function computeInstalled() {
    if (!SDFILES) return;
    var recs = {}, gets = {}, p, m, i;
    for (p in SDFILES) {
      if ((m = /^wiiu\/eshop-u\/installed\/(.+)\.txt$/.exec(p))) recs[m[1]] = 1;
      else if ((m = /^wiiu\/apps\/appstore\/\.get\/packages\/([^\/]+)\/$/.exec(p))) gets[m[1]] = 1;
    }
    var old = INST;
    INST = {};
    for (i = 0; i < HB.length; i++) {
      var it = HB[i], n = it.download.pkg, ln = n.toLowerCase(), mf = MF[n], how = null;
      if (recs[ln]) how = 'store';
      else if (gets[ln]) how = 'appstore';
      else if (mf && mf.f && mf.f.length) {
        var kf = keyFiles(mf.f);
        for (var k = 0; k < kf.length; k++) if (hasFile(kf[k])) { how = 'sd'; break; }
      }
      if (how) INST[it.id] = { how: how, ver: old[it.id] && old[it.id].ver || '', files: mf && mf.f };
    }
    // this store's own items: their single file
    for (i = 0; i < data.items.length; i++) {
      var o = data.items[i], d = o.download;
      if (o.hb || !d || !d.file) continue;
      var dir = d.dest === 'plugins' ? 'wiiu/environments/aroma/plugins/' : 'wiiu/apps/';
      if (d.dest === 'wup') { if (TITLES && d.title_id && titleById[String(d.title_id).toLowerCase()]) INST[o.id] = { how: 'wup', ver: SVER[o.id] || '' }; continue; }
      if (hasFile(dir + d.file)) INST[o.id] = { how: 'store', ver: SVER[o.id] || '' };
    }
  }

  // Ask the plugin what is on the SD, then fetch the manifests we still need (once; cached).
  function scanSd(done) {
    if (scanBusy) return; // the scan already running will refresh the page
    if (!PLUG) { if (done) setTimeout(done, 0); return; }
    scanBusy = true;
    api('/sdscan', function (j) {
      scanBusy = false;
      if (j && j.files) {
        SDFILES = {};
        for (var i = 0; i < j.files.length; i++) SDFILES[String(j.files[i]).toLowerCase()] = 1;
        report('sdscan:' + j.files.length, true);
      }
      computeInstalled();
      if (done) done();
      fetchManifests();
    }, 15000);
  }
  function fetchManifests() {
    if (mfBusy || !HB_OK || !SDFILES) return;
    var todo = [];
    for (var i = 0; i < HB.length; i++) {
      var d = HB[i].download, c = MF[d.pkg];
      if (!c || c.v !== d.ver) todo.push(d);
    }
    if (!todo.length) return;
    mfBusy = true;
    var k = 0, running = 0, changed = 0;
    function one() {
      if (k >= todo.length) { if (!running) finish(); return; }
      var d = todo[k++];
      running++;
      var x = new XMLHttpRequest();
      x.onreadystatechange = function () {
        if (x.readyState !== 4) return;
        running--;
        if (x.status === 200) {
          var f = [], lines = x.responseText.split(/\r?\n/);
          for (var l = 0; l < lines.length; l++) {
            var m = /^U:\s*(\S.*)$/.exec(lines[l]);
            if (m) f.push(m[1].replace(/^\/+/, ''));
          }
          MF[d.pkg] = { v: d.ver, f: keyFiles(f).slice(0, 4) }; // only what detection needs (storage is small)
          changed++;
        }
        one();
      };
      try { x.open('GET', HBAS + '/packages/' + d.pkg + '/manifest.install', true); x.send(null); } catch (e) { running--; one(); }
    }
    function finish() {
      mfBusy = false;
      save('mf', MF);
      report('manifests:' + changed, true);
      computeInstalled();
      refreshIf(['downloads', 'title', 'dlc']);
    }
    for (var n = 0; n < 3; n++) one();
  }
  function refreshIf(list) {
    var v = parseHash().view;
    for (var i = 0; i < list.length; i++) if (v === list[i] && !dialogOpen) { route(); return; }
  }

  views.downloads = function (tab) {
    if (!tab) {
      return crumb(T('your_dl')) + '<div class="sel-text">' + esc(T('select')) + '</div>' +
        bigBtn('dsel', 'sw', esc(T('dl_sw')), ' style="height:84px"') +
        bigBtn('queue', null, esc(T('dl_status')), ' style="height:84px"');
    }
    var all = tab === 'all';
    // Laid out like the eShop's Titles You've Downloaded: a grey band with a two-part tab, a notch under
    // the open one, and a white Loading box while the list is not ready.
    var h = crumb(T('dl_sw')).replace('class="crumb"', 'class="crumb crumb-s"') + '<div class="dl-band"><div class="dl-tabs">' +
      link('dl-tab' + (all ? '' : ' on'), 'tab', 'sw', esc(T('tab_dl'))) +
      link('dl-tab' + (all ? ' on' : ''), 'tab', 'all', esc(T('tab_console'))) + '</div></div>';
    var i, it, ins;
    if (PLUG && !SDFILES) scanSd(function () { refreshIf(['downloads']); });
    if (!all) {
      // Everything acquired with this account, ready to download again.
      if (!hbTried) return h + dlLoadBox();
      var acq = acqList();
      if (!acq.length) return h + '<div class="dl-load dl-msg">' + esc(T('acq_none')) + '</div>';
      for (i = 0; i < acq.length; i++) {
        it = acq[i]; ins = INST[it.id];
        var upd = isUpdate(it);
        h += '<div class="srow">' +
          '<div class="srow-icon">' + art(it, 'icon') + '</div>' +
          '<div class="srow-name">' + esc(it.name) + '</div>' +
          '<div class="srow-sub">' + esc(T('acq_on', fmtDay(ACQ[it.id]))) + ' &middot; ' +
            (it.n3ds ? esc(T('cat_3ds')) : ins ? '<span class="ok">' + esc(T(upd ? 'update_av' : 'on_console')) + '</span>' : esc(T('not_on_console_s'))) + '</div>' +
          '<div class="srow-btns">' + link('btn-white', 'title', it.id, esc(T('more'))) +
            (it.n3ds ? (it.n3file ? link('btn-white', 'n3dl', it.id, esc(T('download'))) : '') : link('btn-white', 'dlnow', it.id, esc(T(ins ? (upd ? 'update_btn' : 'redownload_s') : 'download')))) + '</div>' +
        '</div>';
      }
      return h;
    }
    // What is on this console now: homebrew on the SD card, then Wii U software.
    if (!PLUG) return h + '<div class="empty">' + esc(T('no_plugin')) + ' (' + esc(lastApiError || '-') + ')</div>';
    if (!SDFILES) return h + dlLoadBox();
    h += sec(T('sec_homebrew'));
    {
      var list = [];
      for (i = 0; i < data.items.length; i++) if (INST[data.items[i].id]) list.push(data.items[i]);
      list.sort(function (a, b) { return a.name.toLowerCase() < b.name.toLowerCase() ? -1 : 1; });
      if (mfBusy) h += '<div class="note center">' + esc(T('scanning')) + '</div>';
      if (!list.length) h += '<div class="mm2-text">' + esc(T('no_hb')) + '</div>';
      for (i = 0; i < list.length; i++) {
        it = list[i]; ins = INST[it.id];
        var up = isUpdate(it);
        h += '<div class="srow">' +
          '<div class="srow-icon">' + art(it, 'icon') + '</div>' +
          '<div class="srow-name">' + esc(it.name) + '</div>' +
          '<div class="srow-sub">' + esc(T(instHow(ins))) + (ins.ver ? ' &middot; v' + esc(ins.ver) : '') +
            (up ? ' &middot; <span class="ok">' + esc(T('update_av')) + '</span>' : '') + '</div>' +
          '<div class="srow-btns">' + link('btn-white', 'title', it.id, esc(T('more'))) +
            link('btn-white', 'dlremove', it.id, esc(T('del'))) +
            (up ? link('btn-white', 'download', it.id, esc(T('update_btn'))) : '') + '</div>' +
        '</div>';
      }
    }
    h += sec(T('wiiu_sw'));
    if (!TITLES) { setTimeout(loadTitles, 30); return h + '<div class="empty">' + esc(T('loading')) + '</div>'; }
    if (!TITLES.length) return h + '<div class="empty">' + esc(T(TITLES_NOCACHE ? 'cache_wait' : 'no_sw')) + '</div>';
    for (var t = 0; t < TITLES.length; t++) h += gameRow(TITLES[t]);
    return h;
  };
  function dlLoadBox() { return '<div class="dl-load">' + esc(T('loading')) + '</div>'; }
  // Version of what eShop-U installed (from its record), shown on the title page.
  function loadVersion(it) {
    var i = INST[it.id];
    if (!PLUG || !i || i.how !== 'store' || i.ver || !it.download.pkg) return;
    api('/installed?' + dlKey(it), function (j) {
      if (j && j.ver && INST[it.id]) { INST[it.id].ver = j.ver; refreshIf(['title', 'downloads']); }
    });
  }

  // ------------------------------------------------------------------ console software (plugin)
  var TITLES = null, titleById = {}, TITLES_NOCACHE = false;
  function loadTitles() {
    api('/titles', function (j) {
      TITLES = (j && j.titles) || [];
      TITLES_NOCACHE = !!(j && j.nocache);
      titleById = {};
      for (var i = 0; i < TITLES.length; i++) {
        if (!TITLES[i].name) TITLES[i].name = TITLES[i].id.toUpperCase();
        titleById[TITLES[i].id] = TITLES[i];
      }
      TITLES.sort(function (a, b) { return a.name.toLowerCase() < b.name.toLowerCase() ? -1 : 1; });
      report('titles:' + TITLES.length + (j ? '' : ':' + lastApiError), true);
      computeInstalled();
      if (JUMP) { jumpTitle(); return; }
      var r = parseHash();
      if ((r.view === 'downloads' && r.arg === 'all') || r.view === 'game') route();
    }, 30000);
  }
  function gameIcon(t) { return LOCAL + '/icon?id=' + t.id; }
  function devName(d) { return T(/usb/i.test(d || '') ? 'usb' : 'nand'); }
  function gameRow(t) {
    return '<div class="srow">' +
      '<div class="srow-icon">' + pic(gameIcon(t)) + '</div>' +
      '<div class="srow-name">' + esc(t.name) + '</div>' +
      '<div class="srow-sub">' + esc(t.pub || 'Wii U') + ' &middot; ' + esc(devName(t.dev)) + (SIZES[t.id] ? ' &middot; ' + esc(gb(SIZES[t.id])) : '') + '</div>' +
      '<div class="srow-btns">' + link('btn-white', 'game', t.id, esc(T('more'))) + '</div>' +
    '</div>';
  }
  // Sizes measured by the plugin in the Wii U Menu (cache/sizes.txt: "id ver bytes").
  var SIZES = {}, sizesAsked = false;
  function gb(n) { return n >= 1073741824 ? (n / 1073741824).toFixed(2) + ' GB' : (n / 1048576).toFixed(n < 10485760 ? 1 : 0) + ' MB'; }
  function loadSizes() {
    if (sizesAsked || !PLUG) return;
    sizesAsked = true;
    var x = new XMLHttpRequest();
    x.onreadystatechange = function () {
      if (x.readyState !== 4 || x.status !== 200) return;
      var l = String(x.responseText || '').split('\n');
      for (var i = 0; i < l.length; i++) {
        var p = l[i].split(' ');
        if (p.length >= 3 && /^[0-9a-f]{16}$/.test(p[0])) SIZES[p[0]] = parseFloat(p[2]) || 0;
      }
      refreshIf(['game', 'downloads']);
    };
    try { x.open('GET', LOCAL + '/sizes?t=' + new Date().getTime(), true); x.send(null); } catch (e) {}
  }
  views.game = function (id) {
    loadSizes();
    if (!TITLES) { setTimeout(loadTitles, 30); return '<div class="empty">' + esc(T('loading')) + '</div>'; }
    var t = titleById[id];
    if (!t) return '<div class="empty">' + esc(T('not_on_console')) + '</div>';
    var tid = t.id.toUpperCase();
    return '<div class="tp" style="margin-top:10px"><div class="tp-head">' +
        '<div class="tp-icon">' + pic(gameIcon(t)) + '</div>' +
        '<div class="tp-name">' + esc(t.name) + '</div>' +
        '<div class="tp-price">' + esc(T('installed')) + '</div>' +
      '</div>' +
      '<div class="tp-cat">' + esc(T('wiiu_sw')) + '</div>' +
      '<table class="tp-table">' +
        '<tr><td class="k">' + esc(T('t_title')) + '</td><td>' + esc(t.name) + '</td></tr>' +
        '<tr><td class="k">' + esc(T('t_author')) + '</td><td>' + esc(t.pub || '-') + '</td></tr>' +
        '<tr><td class="k">' + esc(T('location')) + '</td><td>' + esc(devName(t.dev)) + '</td></tr>' +
        (t.ver != null ? '<tr><td class="k">' + esc(T('g_version')) + '</td><td>v' + esc(t.ver) + '</td></tr>' : '') +
        (t.upd != null ? '<tr><td class="k">' + esc(T('g_update')) + '</td><td>' + esc(t.upd >= 0 ? 'v' + t.upd : T('g_none')) + '</td></tr>' : '') +
        (t.dlc != null ? '<tr><td class="k">' + esc(T('g_dlc')) + '</td><td>' + esc(T(t.dlc ? 'g_dlc_yes' : 'g_none')) + '</td></tr>' : '') +
        '<tr><td class="k">' + esc(T('g_size')) + '</td><td>' + esc(SIZES[t.id] ? gb(SIZES[t.id]) : T('g_size_wait')) + '</td></tr>' +
        '<tr><td class="k">' + esc(T('title_id')) + '</td><td>' + esc(tid.substr(0, 8) + '-' + tid.substr(8)) + '</td></tr>' +
      '</table>' +
      '<div class="tp-desc">' + esc(T('game_desc')) + '</div>' +
      '</div>';
  };

  // ------------------------------------------------------------------ download screens
  function mb(n) { return (n / 1048576).toFixed(n < 10485760 ? 1 : 0) + ' MB'; }
  function kindOf(it) { return it.kind || (it.download && it.download.dest === 'plugins' ? 'plugin' : 'app'); }

  // Step 1: "Please Review the Following Information" — the program's own icon and name.
  views.dl = function (id) {
    var it = byId[id];
    if (!it || !it.download) return '<div class="empty">' + esc(T(hbTried ? 'not_exist' : 'loading')) + '</div>';
    var k = kindOf(it);
    return crumb(T('review')) +
      '<div class="rv-top">' + link('btn-blue rv-next', 'dlnext', it.id, esc(T('next')) + ARROW) + '</div>' +
      '<div class="rv-box">' +
        '<div class="rv-icon">' + art(it, 'icon') + '</div>' +
        '<div class="rv-name">' + esc(it.name) + '</div>' +
        '<div class="rv-sub">' + esc(it.publisher ? T('rv_by', it.publisher) : '') + (it.version ? ' &middot; v' + esc(it.version) : '') + '</div>' +
      '</div>' +
      '<div class="rv-notes">' +
        '<p>' + esc(T('rv_sd')) + '</p>' +
        '<p>' + esc(T(k === 'plugin' ? 'rv_plugin' : (k === 'legacy' ? 'rv_legacy' : 'rv_app'))) + '</p>' +
        '<p>' + esc(T('rv_notnin')) + '</p>' +
      '</div>';
  };

  // Step 2: "Final Confirmation"
  views.dlc = function (id) {
    var it = byId[id];
    if (!it || !it.download) return '<div class="empty">' + esc(T(hbTried ? 'not_exist' : 'loading')) + '</div>';
    var d = it.download, inst = INST[it.id];
    return crumb(T('final')) +
      '<div class="rv-top">' + link('btn-blue rv-next', PC_WEB ? 'pcdownload' : 'dlgo', it.id, esc(PC_WEB ? (!ACQ[it.id] && priceCents(it) ? T('buy_btn') + ' (' + money(priceCents(it)) + ')' : T('free_dl')) : (inst || ACQ[it.id] || !priceCents(it) ? T(inst ? (isUpdate(it) ? 'update_btn' : 'redownload_s') : 'free_dl') : T('buy_btn') + ' (' + money(priceCents(it)) + ')')), ' id="dl-go"') + '</div>' +
      '<div class="fc-box">' +
        '<div class="fc-head"><div class="fc-icon">' + art(it, 'icon') + '</div><div class="fc-name">' + esc(it.name) + '</div></div>' +
        '<div class="fc-row"><div class="fc-cell">' + esc(T('free_dl')) + '</div><div class="fc-cell fc-size">' + esc(T('size')) + '<b>' + esc(it.size || (d.size ? mb(d.size) : '-')) + '</b></div></div>' +
      '</div>' +
      '<div class="dl-state" id="dl-state">' + (PC_WEB ? esc(T('pc_download_note')) : (PLUG ? (inst ? esc(T('already')) + '<br>' + esc(T(instHow(inst))) : '') : esc(T('no_plugin')))) + '</div>' +
      (inst ? '<div style="width:360px">' + link('btn-white small', 'dlremove', it.id, esc(T('remove_sd'))) + '</div>' : '');
  };

  // ---- Downloads run one at a time in the plugin; this page keeps a queue and a history.
  var QUEUE = [];               // item ids waiting
  var CUR = null;               // { id, state, got, total }
  var HIST = load('hist', []);  // [{ id, name, ok, err, t }] newest first
  var monitorOn = false;

  function queueAdd(id) {
    if (CUR && CUR.id === id) return false;
    for (var i = 0; i < QUEUE.length; i++) if (QUEUE[i] === id) return false;
    QUEUE.push(id);
    return true;
  }
  function busy() { return !!CUR; }

  function pcDownload(id) {
    var it = byId[id], d = it && it.download;
    if (!PC_WEB || !d) return;
    if (!ACQ[id]) {
      if (priceCents(it) > 0) { buy(id); return; }
      acquire(id);
    }
    var url = '', file = '';
    if (d.pkg) {
      url = 'https://wiiu.cdn.fortheusers.org/zips/' + encodeURIComponent(d.pkg) + '.zip';
      file = d.binary ? d.binary.substring(d.binary.lastIndexOf('/') + 1) : d.pkg + '.zip';
      function saveBlob(blob, name) {
        var objectUrl = URL.createObjectURL(blob), a = document.createElement('a');
        a.href = objectUrl; a.setAttribute('download', name || file); a.style.display = 'none';
        document.body.appendChild(a);
        try { a.click(); } catch (e) { window.location.href = objectUrl; }
        setTimeout(function () { if (a.parentNode) a.parentNode.removeChild(a); URL.revokeObjectURL(objectUrl); }, 60000);
      }
      function extractPackage() {
        if (window.fflate && window.fflate.unzipSync) { fetchPackage(); return; }
        var s = document.createElement('script');
        s.src = '/ninja/js/fflate.min.js?v=1';
        s.onload = fetchPackage;
        s.onerror = function () { window.location.href = url; };
        document.head.appendChild(s);
      }
      function fetchPackage() {
        var x = new XMLHttpRequest();
        x.open('GET', url, true); x.responseType = 'arraybuffer';
        x.onload = function () {
          if (x.status !== 200 || !x.response || !window.fflate) { window.location.href = url; return; }
          try {
            var files = window.fflate.unzipSync(new Uint8Array(x.response)), target = '', wanted = (d.binary || '').split('/').pop().toLowerCase(), k;
            for (k in files) if (files.hasOwnProperty(k) && k.split('/').pop().toLowerCase() === wanted && wanted) { target = k; break; }
            if (!target) for (k in files) if (files.hasOwnProperty(k) && /\.(wps|wuhb|rpx|elf)$/i.test(k) && k.indexOf('__MACOSX') < 0) { target = k; break; }
            if (target) saveBlob(new Blob([files[target]], { type: 'application/octet-stream' }), target.split('/').pop());
            else saveBlob(new Blob([x.response], { type: 'application/zip' }), d.pkg + '.zip');
          } catch (e) { window.location.href = url; }
        };
        x.onerror = function () { window.location.href = url; };
        x.send(null);
      }
      report('pc-download:' + id);
      extractPackage();
      return;
    } else {
      url = d.url || ((d.base || '/files/') + (d.file || ''));
      file = d.file || url.substring(url.lastIndexOf('/') + 1).split('?')[0] || it.name;
      if (!/^https?:\/\//i.test(url)) url = location.protocol + '//' + location.host + (url.charAt(0) === '/' ? '' : '/') + url;
    }
    if (!/^https?:\/\/[A-Za-z0-9._:-]+\//i.test(url)) { dialog(esc(T('start_fail'))); return; }
    report('pc-download:' + id);
    var a = document.createElement('a');
    a.href = url;
    a.setAttribute('download', file);
    a.style.display = 'none';
    document.body.appendChild(a);
    try { a.click(); } catch (e) { window.location.href = url; }
    setTimeout(function () { if (a.parentNode) a.parentNode.removeChild(a); }, 1000);
  }

  // Ask the plugin to start one download.
  function begin(it, done) {
    var d = it.download, q;
    if (d.pkg) {
      q = '/dl?pkg=' + encodeURIComponent(d.pkg) + '&md5=' + encodeURIComponent(d.md5 || '') + '&ver=' + encodeURIComponent(d.ver || '');
    } else {
      var url = /^http:\/\//.test(d.url) || LOCAL === '/__plugin__' ? d.url : 'http://' + location.host + d.url;
      q = '/dl?url=' + encodeURIComponent(url) + '&dest=' + encodeURIComponent(d.dest) + '&file=' + encodeURIComponent(d.file) +
        '&sha=' + encodeURIComponent(d.sha256 || '') + '&size=' + (d.size || 0) + (d.sig ? '&sig=' + encodeURIComponent(d.sig) : '');
    }
    api(q, function (j) {
      if (j && j.ok) { CUR = { id: it.id, state: 'connect', got: 0, total: 0, cancelRequested: false }; monitor(); }
      done(j);
    });
  }

  // A WUP package: catalog download { dest: "wup", dir, base, files: [...], title_id }. The files go to
  // sd:/install/<dir>/ one by one, then the plugin installs them (homebrew title ids only).
  function wupHomebrew(tid) {
    tid = String(tid || '').toLowerCase();
    if (!/^00050000[0-9a-f]{8}$/.test(tid)) return false;
    return !(tid.charAt(8) === '1' && tid.substr(14) === '00');
  }
  function wupStart(it) {
    var d = it.download;
    if (!wupHomebrew(d.title_id) || !/^[A-Za-z0-9._-]{1,32}$/.test(d.dir || '') || !d.files || !d.files.length) {
      sound('error');
      dialog(esc(T('wup_not_hb')));
      return;
    }
    dialog(T('wup_where', '<b>' + esc(it.name) + '</b>'), [
      { label: T('cancel') },
      { label: T('nand'), fn: function () { setTimeout(function () { wupRun(it, 'mlc'); }, 50); } },
      { label: T('usb'), primary: true, fn: function () { setTimeout(function () { wupRun(it, 'usb'); }, 50); } }]);
  }
  function wupMsg(html, cancellable) {
    if (cancellable === true) {
      dialog(html, [{ label: T('cancel'), fn: function () {
        api('/cancel', function (j) {
          if (j && j.ok) wupMsg(esc(T('cancelling_download')), false);
          else wupMsg(esc(T('e_not_cancellable')), false);
        });
      } }]);
    } else if (cancellable === false) dialog(html, []);
    else $('dlg-text').innerHTML = html;
  }
  function wupRun(it, to) {
    var d = it.download, i = 0, base = String(d.base || '/files/' + d.dir + '/');
    dialog(esc(T('wup_dl', 1, d.files.length)), []);
    function fail(e) {
      sound('error');
      dialog(esc(T('wup_fail')) + '<br>' + esc(T('wup_err_' + e) !== 'wup_err_' + e ? T('wup_err_' + e) : errText(e)));
    }
    function nextFile() {
      if (i >= d.files.length) { install(); return; }
      var f = d.files[i];
      wupMsg(esc(T('wup_dl', i + 1, d.files.length)) + '<br>' + esc(f), true);
      api('/dl?url=' + encodeURIComponent(base + f) + '&dest=wup&dir=' + encodeURIComponent(d.dir) + '&file=' + encodeURIComponent(f) +
          '&sha=' + encodeURIComponent((d.sha256 && d.sha256[f]) || ''), function (j) {
        if (!j || !j.ok) { fail(j ? j.err : 'connect'); return; }
        (function poll() {
          api('/status', function (st) {
            if (!st) { setTimeout(poll, 1000); return; }
            if (st.state === 'done') { i++; nextFile(); return; }
            if (st.state === 'cancelled') { dialog(esc(T('e_cancelled')), [{ label: T('ok'), primary: true }]); return; }
            if (st.state === 'error') { fail(st.err); return; }
            if (st.total) wupMsg(esc(T('wup_dl', i + 1, d.files.length)) + '<br>' + esc(f) + ' &middot; ' + Math.floor(st.got * 100 / st.total) + '%');
            setTimeout(poll, 700);
          });
        })();
      }, 15000);
    }
    function install() {
      wupMsg(esc(T('wup_installing')), false);
      api('/wup?dir=' + encodeURIComponent(d.dir) + '&to=' + to, function (j) {
        if (!j || !j.ok) { fail(j ? j.err : 'connect'); return; }
        (function poll() {
          api('/wupstatus', function (st) {
            if (!st) { setTimeout(poll, 1000); return; }
            if (st.state === 'done') {
              sound('ok');
              SVER[it.id] = d.ver || '';
              save('sver', SVER);
              TITLES = null;
              loadTitles();
              dialog(T('wup_done', '<b>' + esc(it.name) + '</b>', esc(T(to === 'usb' ? 'usb' : 'nand'))));
              return;
            }
            if (st.state === 'error') { fail(st.err); return; }
            wupMsg(esc(T('wup_installing')) + (st.total ? '<br>' + Math.floor(st.got * 100 / st.total) + '%' : ''));
            setTimeout(poll, 1000);
          });
        })();
      }, 15000);
    }
    nextFile();
  }

  function startDownload(id) {
    var it = byId[id];
    if (!it || !it.download) return;
    if (it.download.dest === 'wup') {
      if (!PLUG) { sound('error'); dialog(esc(T('no_plugin'))); return; }
      if (busy()) { sound('error'); dialog(esc(T('wup_busy'))); return; }
      wupStart(it);
      return;
    }
    if (!PLUG) { sound('error'); dialog(esc(T('no_plugin')) + '<br>(' + esc(lastApiError || '-') + ')', [{ label: T('ok'), primary: true }]); return; }
    if (busy()) {
      queueAdd(id);
      sound('decide');
      dialog(T('queued', '<b>' + esc(it.name) + '</b>'), [{ label: T('dl_status'), fn: function () { replaceCurrent('queue'); } }, { label: T('ok'), primary: true, fn: function () { back(); } }]);
      return;
    }
    $('loading').style.display = 'block';
    begin(it, function (j) {
      $('loading').style.display = 'none';
      if (j && j.ok) { sound('decide'); replaceCurrent('queue'); return; }
      if (j && j.err === 'busy') { queueAdd(id); CUR = CUR || { id: '', state: 'download', got: 0, total: 0 }; monitor(); replaceCurrent('queue'); return; }
      sound('error');
      dialog(esc(T('start_fail')) + '<br>' + esc(j ? errText(j.err) : T('no_answer')), [{ label: T('ok'), primary: true }]);
    });
  }

  // Polls the plugin while something is downloading, whatever page is open.
  function monitor() {
    if (monitorOn) return;
    monitorOn = true;
    (function tick() {
      api('/status', function (j) {
        if (!j) { monitorOn = false; paintQueue(T('lost')); return; }
        var wasCancelable = CUR && (CUR.state === 'connect' || CUR.state === 'download');
        if (CUR) {
          CUR.state = CUR.cancelRequested && j.state !== 'cancelled' && j.state !== 'error' ? 'canceling' : j.state;
          CUR.got = j.got || 0; CUR.total = j.total || 0;
        }
        var isCancelable = CUR && (CUR.state === 'connect' || CUR.state === 'download');
        if (wasCancelable !== isCancelable && parseHash().view === 'queue') route();
        else paintQueue();
        if (j.state === 'done' || j.state === 'error' || j.state === 'cancelled' || j.state === 'idle') {
          monitorOn = false;
          finished(j);
          return;
        }
        setTimeout(tick, 500);
      }, 4000);
    })();
  }

  var ERRS = { busy: 'e_busy', sd: 'e_sd', 'sd-open': 'e_sd', write: 'e_sd', sha: 'e_check', md5: 'e_check', connect: 'e_net', dns: 'e_net', host: 'e_net', cancelled: 'e_cancelled' };
  function errText(e) {
    if (ERRS[e]) return T(ERRS[e]);
    if (/^zip|^extract|^empty/.test(e || '')) return T('e_zip') + ' (' + e + ')';
    return 'Error: ' + (e || '?');
  }

  function finished(j) {
    var it = CUR && byId[CUR.id];
    var isPluginUpdate = !!(it && it.id === PLUGIN_UPDATE_ID);
    CUR = null;
    report('dl-end:' + j.state + ':' + j.file + ':' + (j.err || ''));
    if (it && (j.state === 'done' || j.state === 'error' || j.state === 'cancelled')) {
      var ok = j.state === 'done';
      var cancelled = j.state === 'cancelled';
      HIST.unshift({ id: it.id, name: it.name, ok: ok, err: ok ? '' : (cancelled ? 'cancelled' : (j.err || '')), t: new Date().getTime() });
      if (HIST.length > 30) HIST.length = 30;
      save('hist', HIST);
      if (ok) {
        rememberDownload(it.id);
        INST[it.id] = { how: 'store', ver: it.download.ver || '' };
        if (!it.hb) { SVER[it.id] = it.download.ver || ''; save('sver', SVER); }
        sound('ok');
      } else if (!cancelled) sound('error');
      if (isPluginUpdate) {
        PLUGIN_UPDATE.state = ok ? 'downloaded' : 'available';
        if (ok) save('pluginStaged', it.download.ver || '');
      }
      var v = parseHash().view;
      if (v === 'queue' && !dialogOpen) route(); // show the finished state and the history
      if (v === 'queue' && !QUEUE.length && !cancelled) {
        var k = kindOf(it);
        dialog(ok ? T('dl_ok', '<b>' + esc(it.name) + '</b>') + '<br>' + esc(T(isPluginUpdate ? 'plugin_update_restart' : (k === 'plugin' ? 'rv_plugin' : (k === 'legacy' ? 'rv_legacy' : 'rv_app'))))
                  : esc(T('dl_fail')) + '<br>' + esc(errText(j.err)), [{ label: T('ok'), primary: true }]);
      }
    }
    SDFILES = null; // the SD changed: scan again when needed
    scanSd(function () { refreshIf(['downloads', 'title', 'dlc']); });
    next();
  }
  function next() {
    paintQueue();
    if (!QUEUE.length || busy()) return;
    var it = byId[QUEUE.shift()];
    if (!it) { next(); return; }
    begin(it, function (j) {
      if (!(j && j.ok)) {
        HIST.unshift({ id: it.id, name: it.name, ok: false, err: j ? j.err : 'plugin', t: new Date().getTime() });
        save('hist', HIST);
        next();
      }
      paintQueue();
    });
  }

  // "Download status" page: current download, queue and history.
  function fmtDate(t) {
    var d = new Date(t);
    function two(n) { return (n < 10 ? '0' : '') + n; }
    return two(d.getDate()) + '/' + two(d.getMonth() + 1) + ' ' + two(d.getHours()) + ':' + two(d.getMinutes());
  }
  function curText() {
    if (!CUR) return '';
    var pct = CUR.total ? Math.min(100, Math.round(CUR.got * 100 / CUR.total)) : 0;
    if (CUR.state === 'canceling') return T('cancelling_download');
    if (CUR.state === 'download') return mb(CUR.got) + (CUR.total ? ' ' + T('of') + ' ' + mb(CUR.total) + ' (' + pct + '%)' : '');
    if (CUR.state === 'verify') return T('verifying');
    if (CUR.state === 'extract') return T('installing') + (CUR.total ? ' (' + pct + '%)' : '');
    return T('connecting');
  }
  function cancelCurrentDownload() {
    if (!CUR || (CUR.state !== 'connect' && CUR.state !== 'download')) return;
    CUR.state = 'canceling';
    CUR.cancelRequested = true;
    paintQueue(T('cancelling_download'));
    api('/cancel', function (j) {
      if (j && j.ok) {
        if (CUR) CUR.state = 'canceling';
        if (parseHash().view === 'queue') route();
        else paintQueue(T('cancelling_download'));
      } else {
        sound('error');
        api('/status', function (st) {
          if (CUR) {
            CUR.cancelRequested = false;
            if (st) { CUR.state = st.state; CUR.got = st.got || 0; CUR.total = st.total || 0; }
          }
          if (parseHash().view === 'queue') route();
          else paintQueue(T('e_not_cancellable'));
        });
      }
    });
  }
  function qRow(it, right, sub) {
    return '<div class="srow qrow">' +
      '<div class="srow-icon">' + art(it, 'icon') + '</div>' +
      '<div class="srow-name">' + esc(it.name) + '</div>' +
      '<div class="srow-sub">' + sub + '</div>' +
      (right ? '<div class="srow-btns">' + right + '</div>' : '') +
    '</div>';
  }
  views.queue = function () {
    var h = crumb(T('dl_status')), i, it;
    h += sec(T('q_now'));
    if (CUR && byId[CUR.id]) {
      var pct = CUR.total ? Math.min(100, Math.round(CUR.got * 100 / CUR.total)) : 0;
      h += '<div class="dl-box"><div class="dl-icon">' + art(byId[CUR.id], 'icon') + '</div>' +
        '<div class="dl-info"><div class="dl-name">' + esc(byId[CUR.id].name) + '</div>' +
        '<div class="bar"><div class="bar-fill" id="bar-fill" style="width:' + pct + '%"></div></div>' +
        '<div class="dl-state" id="dl-prog">' + esc(curText()) + '</div></div></div>' +
        ((CUR.state === 'connect' || CUR.state === 'download') ? '<div class="see-all">' + link('btn-white small', 'cancel-current', null, esc(T('cancel'))) + '</div>' : '') +
        '<div class="note center">' + esc(T('keep_open')) + '</div>';
    } else h += '<div class="mm2-text">' + esc(T('q_none')) + '</div>';
    h += sec(T('q_waiting'));
    if (!QUEUE.length) h += '<div class="mm2-text">' + esc(T('q_empty')) + '</div>';
    for (i = 0; i < QUEUE.length; i++) {
      it = byId[QUEUE[i]];
      if (it) h += qRow(it, link('btn-white', 'unqueue', it.id, esc(T('cancel'))), esc(T('q_wait_n', i + 1)));
    }
    h += sec(T('q_history'));
    if (!HIST.length) h += '<div class="mm2-text">' + esc(T('q_nohist')) + '</div>';
    for (i = 0; i < HIST.length && i < 15; i++) {
      var e = HIST[i];
      it = byId[e.id] || { name: e.name, id: e.id };
      h += qRow(it, byId[e.id] ? link('btn-white', 'title', e.id, esc(T('more'))) : '',
        fmtDate(e.t) + ' &middot; ' + (e.ok ? '<span class="ok">' + esc(T('q_ok')) + '</span>' : '<span class="bad">' + esc(errText(e.err)) + '</span>'));
    }
    if (HIST.length) h += '<div class="see-all">' + link('btn-white small', 'clearhist', null, esc(T('q_clear'))) + '</div>';
    return h;
  };
  // Update the progress bar in place (no full redraw while the cursor is on the page).
  function paintQueue(msg) {
    if (parseHash().view !== 'queue') return;
    var fill = $('bar-fill'), txt = $('dl-prog');
    if (!CUR || !fill) { if (!dialogOpen) route(); return; }
    var pct = CUR.total ? Math.min(100, Math.round(CUR.got * 100 / CUR.total)) : 0;
    fill.style.width = pct + '%';
    if (txt) txt.innerHTML = esc(msg || curText());
  }
  // Small badge on "My Menu" while something is downloading.
  setInterval(function () {
    var b = $('dl-badge');
    if (b) b.style.display = CUR || QUEUE.length ? 'block' : 'none';
  }, 1000);

  // Delete: through eShop-U's record when it has one, else the package's own file list.
  function removeDownload(id) {
    var it = byId[id], inst = INST[id];
    if (!it || !it.download || !PLUG) return;
    dialog(T('remove_q', '<b>' + esc(it.name) + '</b>'), [{ label: T('cancel') }, { label: T('del'), primary: true, fn: function () {
      $('loading').style.display = 'block';
      removeFiles(it, inst, function (ok) {
        $('loading').style.display = 'none';
        if (ok) {
          sound('ok');
          delete INST[id];
          delete mine[id]; save('mine', mine);
          SDFILES = null;
          scanSd(function () { route(); });
        } else { sound('error'); dialog(esc(T('remove_fail')), [{ label: T('ok'), primary: true }]); }
      });
    } }]);
  }
  function removeFiles(it, inst, done) {
    var d = it.download;
    if (!d.pkg) { api('/remove?' + dlKey(it), function (j) { done(!!(j && j.ok)); }); return; }
    // the package's full file list, read fresh from the App Store
    var x = new XMLHttpRequest();
    x.onreadystatechange = function () {
      if (x.readyState !== 4) return;
      var files = [];
      if (x.status === 200) {
        var lines = x.responseText.split(/\r?\n/);
        for (var l = 0; l < lines.length; l++) { var m = /^U:\s*(\S.*)$/.exec(lines[l]); if (m) files.push(m[1].replace(/^\/+/, '')); }
      } else if (MF[d.pkg]) files = MF[d.pkg].f.slice(0);
      removeList(d, inst, files, done);
    };
    try { x.open('GET', HBAS + '/packages/' + d.pkg + '/manifest.install', true); x.send(null); } catch (e) { removeList(d, inst, [], done); }
  }
  function removeList(d, inst, files, done) {
    if (inst && inst.how === 'appstore') {
      files.push('wiiu/apps/appstore/.get/packages/' + d.pkg + '/manifest.install');
      files.push('wiiu/apps/appstore/.get/packages/' + d.pkg + '/info.json');
    }
    // eShop-U's record first (removes what it installed and the record itself)
    api('/remove?pkg=' + encodeURIComponent(d.pkg), function (r) {
      var k = 0, bad = 0, recOk = !!(r && r.ok);
      (function one() {
        if (k >= files.length) { done(recOk || (files.length > 0 && bad < files.length)); return; }
        api('/rmfile?path=' + encodeURIComponent(files[k++]), function (j) { if (!(j && j.ok)) bad++; one(); });
      })();
    });
  }

  // ------------------------------------------------------------------ other pages
  views.dlp = function () { return views.queue(); };

  // Account activity: every title acquired with this account, newest first.
  views.activity = function () {
    var h = crumb(T('activity')), l = [];
    for (var id in ACQ) l.push({ id: id, t: ACQ[id] });
    for (var fi = 0; fi < WALLET.hist.length; fi++) l.push({ fund: WALLET.hist[fi], t: WALLET.hist[fi].t });
    l.sort(function (a, b) { return b.t - a.t; });
    if (!l.length) return h + '<div class="empty">' + esc(T('no_activity')) + '</div>';
    h += '<div class="act-sum">' + esc(T('bal_now')) + ' <b>' + esc(money(WALLET.bal)) + '</b> &middot; ' + esc(T('act_total', l.length)) + ' &middot; ' + esc(T('act_spent')) + ' <b>' + esc(money(0)) + '</b></div>';
    h += '<table class="act-table"><tr><th>' + esc(T('act_date')) + '</th><th>' + esc(T('act_item')) + '</th><th>' + esc(T('act_type')) + '</th><th>' + esc(T('act_amount')) + '</th></tr>';
    for (var i = 0; i < l.length; i++) {
      var fu = l[i].fund;
      if (fu) {
        if (fu.amt < 0) h += '<tr><td>' + esc(fmtDay(fu.t)) + '</td><td>' + esc(fu.label) + '</td><td>' +
          esc(T('act_buy')) + '</td><td>-' + esc(money(-fu.amt)) + '</td></tr>';
        else h += '<tr><td>' + esc(fmtDay(fu.t)) + '</td><td>' + esc(T('act_funds')) + (fu.label ? ' (' + esc(fu.label) + ')' : '') + '</td><td>' +
          esc(T('act_add')) + '</td><td>+' + esc(money(fu.amt)) + '</td></tr>';
        continue;
      }
      var it = byId[l[i].id];
      h += '<tr><td>' + esc(fmtDay(l[i].t)) + '</td><td>' +
        (it ? link('act-link', 'title', it.id, '<span class="act-ico' + iconShapeClass(it) + '">' + art(it, 'icon') + '</span>' + esc(it.name)) : esc(l[i].id.replace(/^hb:/, ''))) +
        '</td><td>' + esc(T('act_acq')) + '</td><td>' + esc(money(0)) + '</td></tr>';
    }
    return h + '</table>';
  };

  // Full-screen screenshots: #shot/<id>|<n>, like the original eShop: the whole picture,
  // a Close tab (B) and left/right buttons that hide after 1 s and come back on any input.
  views.shot = function (arg) {
    var p = String(arg || '').split('|'), it = byId[p[0]], n = parseInt(p[1], 10) || 0;
    if (!it || !it.screens || !it.screens.length) return '<div class="empty">' + esc(T('loading')) + '</div>';
    var c = it.screens.length;
    n = (n % c + c) % c;
    var h = '<div id="viewer">' + '<div class="vw-img">' + pic(it.screens[n]) + '</div>';
    if (c > 1) {
      if (n > 0) h += link('vw-pager vw-prev', 'shotgo', it.id + '|' + (n - 1), '');
      if (n < c - 1) h += link('vw-pager vw-next', 'shotgo', it.id + '|' + (n + 1), '');
    }
    h += link('vw-close', 'back', null, '<span>' + esc(T('close')) + '</span>') + '</div>';
    return h;
  };
  // Diagnostics: tell the PC log whether the console can load a program's screenshots.
  var probed = {};
  function probeShots(view, arg) {
    var it = byId[String(arg || '').split('|')[0]];
    if (!it) return;
    var n = it.screens ? it.screens.length : 0;
    if (probed[it.id]) return;
    probed[it.id] = 1;
    report('shots:' + view + ':' + it.id + ':' + n + ':' + (it.screens && n ? it.screens[0] : '-'), true);
    if (!n || it.n3ds) return;
    var im = new Image(), t0 = new Date().getTime();
    im.onload = function () { report('shot-ok:' + it.id + ':' + im.width + 'x' + im.height + ':' + (new Date().getTime() - t0) + 'ms', true); };
    im.onerror = function () { report('shot-err:' + it.id + ':' + (new Date().getTime() - t0) + 'ms', true); };
    im.src = it.screens[0];
  }
  var shotTimer = null, shotKeepHidden = false;
  function shotWake() {
    var v = $('viewer');
    if (!v) return;
    v.className = '';
    clearTimeout(shotTimer);
    shotTimer = setTimeout(function () { var w = $('viewer'); if (w) w.className = 'vw-hide'; }, 3000);
  }

  var SETTINGS_PAGES = [['language', 'language'], ['notif', 'notif_t'], ['look', 'appearance'], ['currency', 'currency_title'],
    ['server', 'srv_title'], ['update', 'plugin_update_title'], ['about', 'about_eshopu']];
  // Settings & Other: a glyph per button, flat and filled in the theme colour like the eShop's own icons.
  var SET_ICO = {
    language: '<circle cx="20" cy="20" r="15" fill="none" stroke="currentColor" stroke-width="3.5"/><ellipse cx="20" cy="20" rx="6.5" ry="15" fill="none" stroke="currentColor" stroke-width="3"/><path d="M5 20h30M8 12h24M8 28h24" stroke="currentColor" stroke-width="3"/>',
    notif: '<path d="M20 4c-1.7 0-3 1.3-3 3v1.2C11.8 9.6 9 14 9 19v7l-3.5 4.5V32h29v-1.5L31 26v-7c0-5-2.8-9.4-8-10.8V7c0-1.7-1.3-3-3-3z" fill="currentColor"/><path d="M15.5 34.5a4.5 4.5 0 0 0 9 0z" fill="currentColor"/>',
    look: '<path fill-rule="evenodd" d="M20 4C11 4 4 10.6 4 19c0 8 6.4 15 14 15 2.4 0 3.6-1.4 3.6-3.2 0-2.4-2-2.8-2-5 0-1.8 1.4-3 3.4-3H27c5 0 9-3.4 9-8.4C36 8.6 28.8 4 20 4zM9 18a3 3 0 1 0 6 0a3 3 0 1 0 -6 0M13.5 10.5a3 3 0 1 0 6 0a3 3 0 1 0 -6 0M22 10.5a3 3 0 1 0 6 0a3 3 0 1 0 -6 0M27.4 17a2.6 2.6 0 1 0 5.2 0a2.6 2.6 0 1 0 -5.2 0" fill="currentColor"/>',
    currency: '<mask id="sm-cur"><rect width="40" height="40" fill="#fff"/><path d="M25.5 13.5c-1.2-1.4-3.2-2.2-5.5-2.2-3.4 0-5.8 1.8-5.8 4.4 0 6 11.4 3 11.4 8.6 0 2.7-2.5 4.4-5.8 4.4-2.6 0-4.8-1-6-2.7M20 8v24" fill="none" stroke="#000" stroke-width="3.2" stroke-linecap="round"/></mask><circle cx="20" cy="20" r="16" fill="currentColor" mask="url(#sm-cur)"/>',
    server: '<path fill-rule="evenodd" d="M8 5h24a3 3 0 0 1 3 3v6a3 3 0 0 1 -3 3h-24a3 3 0 0 1 -3 -3v-6a3 3 0 0 1 3 -3zM8.8 11a2.2 2.2 0 1 0 4.4 0a2.2 2.2 0 1 0 -4.4 0zM18.3 9.7h10.4a1.3 1.3 0 0 1 1.3 1.3v0a1.3 1.3 0 0 1 -1.3 1.3h-10.4a1.3 1.3 0 0 1 -1.3 -1.3v-0a1.3 1.3 0 0 1 1.3 -1.3zM8 23h24a3 3 0 0 1 3 3v6a3 3 0 0 1 -3 3h-24a3 3 0 0 1 -3 -3v-6a3 3 0 0 1 3 -3zM8.8 29a2.2 2.2 0 1 0 4.4 0a2.2 2.2 0 1 0 -4.4 0zM18.3 27.7h10.4a1.3 1.3 0 0 1 1.3 1.3v0a1.3 1.3 0 0 1 -1.3 1.3h-10.4a1.3 1.3 0 0 1 -1.3 -1.3v-0a1.3 1.3 0 0 1 1.3 -1.3z" fill="currentColor"/>',
    update: '<path d="M33 20A13 13 0 1 1 28.5 10.2" fill="none" stroke="currentColor" stroke-width="4" stroke-linecap="round"/><path d="M24 4l10 2.5-4 9.5z" fill="currentColor"/><path d="M20 13v10M15.5 19l4.5 4.5 4.5-4.5" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/>',
    about: '<mask id="sm-about"><rect width="40" height="40" fill="#fff"/><circle cx="20" cy="12" r="2.6" fill="#000"/><path d="M20 18v12" stroke="#000" stroke-width="4" stroke-linecap="round"/></mask><circle cx="20" cy="20" r="16" fill="currentColor" mask="url(#sm-about)"/>'
  };
  function setIco(id) {
    return SET_ICO[id] ? '<svg class="set-ico" viewBox="0 0 40 40" width="40" height="40" xmlns="http://www.w3.org/2000/svg">' + SET_ICO[id] + '</svg>' : '';
  }
  function settingsButtons() {
    var h = '';
    for (var i = 0; i < SETTINGS_PAGES.length; i++) {
      var pg = SETTINGS_PAGES[i];
      if (PC_WEB && (pg[0] === 'server' || pg[0] === 'update')) continue;
      h += '<div class="bb-wrap">' + link('bigbtn raised set-btn', pg[0] === 'language' || pg[0] === 'notif' || pg[0] === 'about' ? pg[0] : 'sset', pg[0], setIco(pg[0]) + esc(T(pg[1]))) + '</div>';
    }
    return h;
  }
  views.settings = function (arg) {
    var h, i;
    if (!arg) return crumb(T('settings_btn')) + settingsButtons();
    if (arg === 'look') {
      h = crumb(T('appearance'));
    h += link('accent-btn dark-toggle' + (DARK_MODE ? ' sel' : ''), 'darkmode', null,
      '<span class="accent-swatch" style="background:' + (DARK_MODE ? '#252b38' : '#eef0f4') + '"></span>' +
      '<span class="accent-label">' + esc(T('dark_mode')) + '</span><span class="dark-state">' + esc(T(DARK_MODE ? 'on' : 'off')) + '</span>');
    h += link('accent-btn dark-toggle show3ds' + (SHOW3DS ? ' sel' : ''), 'show3ds', null,
      '<span class="accent-swatch" style="background:' + (SHOW3DS ? '#d0312d' : '#eef0f4') + '"></span>' +
      '<span class="accent-label">' + esc(T('show3ds')) + '</span><span class="dark-state">' + esc(T(SHOW3DS ? 'on' : 'off')) + '</span>');
    h += '<div class="note">' + esc(T('show3ds_note')) + '</div>';
    h += '<div class="group-title">' + esc(T('accent_title')) + '</div><div class="accent-grid">';
    for (i = 0; i < ACCENTS.length; i++) {
      var ac = ACCENTS[i], selected = ac.id === ACCENT;
      h += link('accent-btn raised' + (selected ? ' sel' : ''), 'accent', ac.id,
        '<span class="accent-swatch" style="background:' + ACCENT_COLORS[ac.id].main + '"></span>' +
        '<span class="accent-label">' + esc(T(ac.label)) + '</span>' + (selected ? '<span class="tick ico-check"></span>' : ''));
    }
    h += '</div>';
      return h;
    }
    if (arg === 'currency') {
      h = crumb(T('currency_title'));
    h += '<div class="currency-control"><div class="selbox"><select id="currency-select" class="selbox-sel f" data-act="currency">';
    var currencyLabel = '';
    for (i = 0; i < CURRENCIES.length; i++) {
      var cu = CURRENCIES[i];
      if (cu.code === CURRENCY) currencyLabel = cu.code + ' — ' + cu.name;
      h += '<option value="' + cu.code + '"' + (cu.code === CURRENCY ? ' selected' : '') + '>' + esc(cu.code + ' — ' + cu.name) + '</option>';
    }
    h += '</select><span class="selbox-txt">' + esc(currencyLabel) + '</span><span class="selbox-btn"><span class="tri"></span></span></div></div>';
    if (CURRENCY !== 'USD' && currencyRate(CURRENCY))
      h += '<div class="note currency-rate">' + esc(T('currency_rate', formatCurrency(100, CURRENCY), FX_CACHE.updated || '')) + '</div>';
    else if (CURRENCY !== 'USD' || !FX_CACHE || !FX_CACHE.rates)
      h += '<div class="note currency-rate">' + esc(T('currency_wait')) + '</div>';
    h += '<div class="note currency-credit">' + esc(T('currency_server')) + '</div>';
      return h;
    }
    if (arg === 'server') return crumb(T('srv_title')) + serverSection();
    if (arg === 'update') return crumb(T('upd_title')) + pluginUpdateSection();
    return views.settings();
  };

  views.language = function () {
    var h = crumb(T('language')) + '<div class="set-text">' + esc(T('lang_t1')) + '<br>' + esc(T('lang_t2')) + '</div>' +
      '<div class="set-note">' + esc(T('lang_note')) + '</div><div class="radio-list">';
    for (var i = 0; i < LANGS.length; i++) h += link('rd-row' + (i === LANG ? ' on' : ''), 'lang', LANGS[i].id, rdLamp(i === LANG) + esc(LANGS[i].name));
    return h + '</div>';
  };

  // Notifications: the dot on the News button when this store has news you have not read.
  var NOTIF = load('notif', 1), NOTIF_PICK = null;
  views.notif = function () {
    if (NOTIF_PICK === null) NOTIF_PICK = NOTIF;
    return crumb(T('notif_t')) + '<div class="set-text notif-text">' + esc(T('notif_q')) + '<br><br>' + esc(T('notif_q2')) + '</div>' +
      '<div class="rd-pair">' +
        link('rd-row' + (NOTIF_PICK ? '' : ' on'), 'notifpick', '0', rdLamp(!NOTIF_PICK) + esc(T('opt_out'))) +
        link('rd-row' + (NOTIF_PICK ? ' on' : ''), 'notifpick', '1', rdLamp(NOTIF_PICK) + esc(T('opt_in'))) +
      '</div><div class="cc-next wide">' + link('btn-white', 'notifok', null, esc(T('confirm'))) + '</div>';
  };

  // Store server (Settings): the plugin fetches the page, catalog, files and reviews from it.
  // Anyone can run server/shop_server.py with their own catalog.json and files.
  var SERVERS = load('servers', []);   // [{ host, port }]
  function srvKey(h, p) { return h + (p && p !== 80 ? ':' + p : ''); }
  function curServer(sv) { return PLUG && sv.host === PLUG.server && sv.port === (PLUG.port || 80); }
  function rememberServer(h, p) {
    for (var i = 0; i < SERVERS.length; i++) if (SERVERS[i].host === h && SERVERS[i].port === p) return;
    SERVERS.push({ host: h, port: p });
    save('servers', SERVERS);
  }
  function serverSection() {
    var h = '<div class="group-title">' + esc(T('srv_title')) + '</div>';
    if (!PLUG || !PLUG.server) return h + '<div class="note">' + esc(T('srv_need_plugin')) + '</div>';
    rememberServer(PLUG.server, PLUG.port || 80);
    h += '<div class="note">' + esc(T('srv_note')) + '</div>';
    for (var i = 0; i < SERVERS.length; i++) {
      var sv = SERVERS[i], on = curServer(sv);
      h += menuRow('srvuse', String(i), 'ico-home', srvKey(sv.host, sv.port), on ? T('srv_current') : T('srv_tap'), on);
    }
    h += '<div class="srv-add">' +
      '<input class="field f srv-host" id="srv-host" data-act="input" keyboard="full" maxlength="63" placeholder="' + esc(T('srv_host_ph')) + '" autocomplete="off">' +
      '<input class="field f srv-port" id="srv-port" data-act="input" data-digits="5" type="text" inputmode="numeric" keyboard="tenkey" inputform="monospace" maxlength="5" pattern="[0-9]*" value="80" autocomplete="off">' +
      link('btn-blue srv-go', 'srvadd', null, esc(T('srv_connect'))) + '</div>';
    if (SERVERS.length > 1) h += '<div style="width:300px;margin:10px auto 0">' + link('btn-white', 'srvforget', null, esc(T('srv_forget'))) + '</div>';
    return h;
  }
  function switchServer(host, port) {
    host = String(host || '').replace(/^\s+|\s+$/g, '').replace(/^https?:\/\//i, '').replace(/\/.*$/, '');
    var m = host.match(/^(.*):(\d+)$/);
    if (m) { host = m[1]; port = m[2]; }
    port = parseInt(port, 10) || 80;
    if (!/^[A-Za-z0-9.-]{1,63}$/.test(host) || port < 1 || port > 65535) { dialog(esc(T('srv_bad'))); return; }
    $('loading').style.display = 'block';
    api('/server?host=' + encodeURIComponent(host) + '&port=' + port, function (j) {
      $('loading').style.display = 'none';
      if (!j || !j.ok) {
        var e = j && j.err ? j.err : 'connect';
        dialog(esc(T('srv_fail', srvKey(host, port))) + '<br>' + esc(T('srv_err_' + (e === 'dns' || e === 'nocatalog' ? e : 'connect'))));
        return;
      }
      rememberServer(host, port);
      sound('ok');
      dialog(esc(T('srv_ok', srvKey(host, port))) + (j.saved === 0 ? '<br>' + esc(T('srv_nosave')) : ''), [{ label: T('ok'), primary: true, fn: function () {
        location.href = location.pathname + '?scene=top';
      } }]);
    }, 30000);
  }

  // News the user has not seen yet: the News button shows the glowing dot of the original
  // top bar until the list is opened; the "new" tag stays on those items while it is shown.
  function newsKey(n) { return String(n.title || '') + '|' + String(n.date || ''); }
  function newsUnread() {
    var read = load('news_read', {}), n = data.news || [], c = 0;
    for (var i = 0; i < n.length; i++) if (n[i] && !read[newsKey(n[i])]) c++;
    return c;
  }
  function newsBadge() {
    var b = $('news-dot');
    if (b) b.style.display = NOTIF && newsUnread() ? 'block' : 'none';
  }
  views.news = function () {
    var n = data.news || [], h = crumb(T('news'));
    if (!n.length) return h + '<div class="empty">' + esc(T('no_news')) + '</div>';
    var read = load('news_read', {}), now = {};
    for (var i = 0; i < n.length; i++) {
      var k = newsKey(n[i]);
      now[k] = 1;
      h += link('ncard' + (read[k] ? ' nread' : ''), 'newsopen', String(i),
        (read[k] ? '' : '<span class="ntag">' + esc(T('new_tag')) + '</span>') + '<span class="ntitle">' + esc(loc(n[i], 'title')) + '</span>');
    }
    save('news_read', now); // only the current ones, so the list does not grow forever
    return h;
  };

  // One news item on its own page: date, title, then the text split into paragraphs; web addresses are highlighted.
  function newsText(t) {
    var ps = String(t || '').replace(/\r/g, '').split(/\n\s*\n/), h = '';
    for (var i = 0; i < ps.length; i++) {
      if (!ps[i].replace(/\s/g, '')) continue;
      h += '<p>' + esc(ps[i]).replace(/\n/g, '<br>').replace(/(https?:\/\/[^\s<]+)/g, '<span class="nd-url">$1</span>') + '</p>';
    }
    return h;
  }
  views.newsitem = function (arg) {
    var nw = (data.news || [])[parseInt(arg, 10)], h = crumb(T('news'));
    if (!nw) return h + '<div class="empty">' + esc(T('no_news')) + '</div>';
    return h + '<div class="nd-box">' + (nw.date ? '<div class="nd-date">' + esc(nw.date) + '</div>' : '') +
      '<div class="nd-title">' + esc(loc(nw, 'title')) + '</div><div class="nd-body">' + newsText(loc(nw, 'body')) + '</div></div>';
  };

  views.code = function () {
    return crumb(T('code_title')) +
      '<div class="panel">' + esc(T('code_text')) + '</div>' +
      '<div class="field-wrap"><input class="field f" id="code-in" data-act="input" maxlength="20" keyboard="nnid" capslock="true" autocapitalize="characters" placeholder="' + esc(T('code_ph')) + '" autocomplete="off"></div>' +
      '<div style="width:300px;margin:0 auto">' + link('btn-blue', 'redeem', null, esc(T('ok'))) + '</div>';
  };

  // ------------------------------------------------------------------ Send to Wii U
  // The PC portal sends an app to the reviews server, which pairs it with a console on the same home
  // network by the public IP. A console with eShop-U open asks for it every few seconds (through its
  // plugin) and offers to open the app's page. A PC on IPv6 adds its public IPv4 (the console has only IPv4).
  function sendXhr(url, done) {
    var x = new XMLHttpRequest();
    try { x.open('GET', url, true); } catch (e) { done(null); return; }
    x.timeout = 10000;
    x.onreadystatechange = function () {
      if (x.readyState !== 4) return;
      var j = null;
      try { j = JSON.parse(x.responseText); } catch (e) {}
      done(j);
    };
    x.send(null);
  }
  // A PC sending signals to a Wii U GamePad (CSS only, so the console's browser draws it too).
  // mode: 'send' (waves going out), 'done' (sent), 'recv' (the GamePad receiving).
  function swScene(mode) {
    return '<div class="sw-scene sw-' + mode + '">' +
      '<div class="sw-pc"><div class="sw-screen"></div><div class="sw-stand"></div></div>' +
      '<div class="sw-waves"><i></i><i></i><i></i></div>' +
      '<div class="sw-wiiu"><div class="sw-pad"><div class="sw-padscreen"></div></div></div>' +
      '</div>';
  }
  function sendToWiiU(id) {
    var it = byId[id];
    if (!it) return;
    var base = REVIEWS_API + '/send?id=' + encodeURIComponent(id) + '&name=' + encodeURIComponent(it.name || '');
    var shown = new Date().getTime(), result = null;
    dialog(swScene('send') + '<b>' + esc(T('send_wiiu_sending')) + '</b><br>' + esc(it.name), [{ label: T('cancel') }]);
    var finish = function (ok) {
      // let the waves run for a moment, so the send can be seen
      var wait = 1400 - (new Date().getTime() - shown);
      if (wait > 0) { setTimeout(function () { finish(ok); }, wait); return; }
      if (!dialogOpen) return; // closed while sending: the send still happened, nothing to show
      if (!ok) { sound('error'); dialog(esc(T('send_wiiu_fail')), [{ label: T('ok'), primary: true }]); return; }
      sound('ok');
      report('send-wiiu:' + id);
      dialog(swScene('done') + '<b>' + esc(T('send_wiiu_done')) + '</b><br>' + esc(it.name) +
        '<div class="send-hint">' + esc(T('send_wiiu_text')) + '</div>', [{ label: T('ok'), primary: true }]);
    };
    sendXhr(base + '&t=' + new Date().getTime(), function (j) {
      if (j && j.ok) { finish(true); return; }
      if (!j || j.err !== 'v6') { finish(false); return; }
      sendXhr('https://api.ipify.org?format=json', function (ipj) {
        if (!ipj || !ipj.ip) { finish(false); return; }
        sendXhr(base + '&v4=' + encodeURIComponent(ipj.ip) + '&t=' + new Date().getTime(), function (j2) {
          finish(!!(j2 && j2.ok));
        });
      });
    });
  }
  // Console: look for an app sent from a PC on the same network.
  var inboxBusy = false;
  function checkInbox() {
    if (PC_WEB || !PLUG || !LOCAL || inboxBusy || dialogOpen) return;
    inboxBusy = true;
    api('/grev/inbox?t=' + new Date().getTime(), function (j) {
      inboxBusy = false;
      if (!j || !j.ok || !j.item || dialogOpen) return;
      var id = j.item, it = byId[id], name = (it && it.name) || j.name || id;
      report('inbox:' + id, true);
      sound('ok');
      dialog(swScene('recv') + '<b>' + esc(T('inbox_title')) + '</b><br>' +
        '<div class="sw-item">' + (it ? '<span class="sw-item-ico' + iconShapeClass(it) + '">' + art(it, 'icon') + '</span>' : '') +
        '<span class="sw-item-name">' + esc(name) + '</span></div>', [
        { label: T('cancel') },
        { label: T('inbox_open'), primary: true, fn: function () { go('title', id); } }
      ]);
    }, 12000);
  }
  if (!PC_WEB) setInterval(checkInbox, 8000);

  // Search with filters, like the eShop: what to look for, software type, genre, publisher and price.
  var SF_ALL_TYPES = ['app', 'plugin', 'legacy', '3ds', 'own'];
  function sfTypes() { var l = [], i; for (i = 0; i < SF_ALL_TYPES.length; i++) if (SF_ALL_TYPES[i] !== '3ds' || SHOW3DS) l.push(SF_ALL_TYPES[i]); return l; }
  var SF_MIN = [0, 100, 500, 1000, 2000], SF_MAX = [-1, 0, 100, 500, 1000, 2000];
  function sfNew() { return { q: '', what: 'sw', types: {}, genres: {}, pubs: {}, pmin: 0, pmax: -1 }; }
  var SF = sfNew(), SF_OPEN = { g: false, p: false };
  function sfCount(o) { var n = 0; for (var k in o) if (o[k]) n++; return n; }
  function sfRead() {
    var q = $('search-in'), a = $('sf-pmin'), b = $('sf-pmax');
    if (q) SF.q = q.value;
    if (a) SF.pmin = parseInt(a.value, 10) || 0;
    if (b) SF.pmax = parseInt(b.value, 10);
    if (isNaN(SF.pmax)) SF.pmax = -1;
  }
  function sfType(it) { return !it.hb ? 'own' : kindOf(it); }
  function sfGenre(it) { return it.category || '_misc'; }
  function sfGenreName(g) { return TEXT['cat_' + g] ? T('cat_' + g) : g; }
  function sfAll(which) {
    var seen = {}, l = [];
    for (var i = 0; i < data.items.length; i++) {
      var v = which === 'g' ? sfGenre(data.items[i]) : String(data.items[i].publisher || '');
      if (v && !seen[v]) { seen[v] = 1; l.push(v); }
    }
    l.sort(function (a, b) {
      a = which === 'g' ? sfGenreName(a) : a; b = which === 'g' ? sfGenreName(b) : b;
      return a.toLowerCase() < b.toLowerCase() ? -1 : 1;
    });
    return l;
  }
  function cbx(act, arg, on, label) {
    return link('cb-row' + (on ? ' on' : ''), act, arg, gimg(on ? 'icon_checked_on.png' : 'icon_checked.png', 'cb', '<span class="cb-d"></span>') + esc(label));
  }
  function sfList(which) {
    var g = which === 'g', o = g ? SF.genres : SF.pubs, l = sfAll(which);
    var h = '<div class="sf-open">' + cbx('sfpick', which + '|*', !sfCount(o), T(g ? 'sf_all_genres' : 'sf_all_pubs')) + '<div class="sf-grid">';
    for (var i = 0; i < l.length; i++) h += cbx('sfpick', which + '|' + l[i], !!o[l[i]], g ? sfGenreName(l[i]) : l[i]);
    return h + '</div></div>';
  }
  function rdo(act, arg, on, label) { return link('rd-row' + (on ? ' on' : ''), act, arg, rdLamp(on) + esc(label)); }
  function sfPicked(o, name, allKey) {
    var l = [];
    for (var k in o) if (o[k]) l.push(name ? name(k) : k);
    return l.length ? l.join(', ') : T(allKey);
  }
  function priceOpts(list, anyKey) {
    var o = [];
    for (var i = 0; i < list.length; i++) o.push([String(list[i]), list[i] < 0 ? T(anyKey) : (list[i] === 0 ? T('free') : money(list[i]))]);
    return o;
  }

  views.search = function (q) {
    if (q) { SF.q = q; return views.sresults(); }
    var i, allT = !sfCount(SF.types);
    var h = '<div class="sf-top"><input class="field f" id="search-in" data-act="input" keyboard="full" maxlength="50" placeholder="' + esc(T('search_ph')) + '" value="' + esc(SF.q) + '" autocomplete="off">' +
      link('sf-go raised', 'sfgo', null, '<span class="sf-go-ico"></span>' + esc(T('search_with'))) + '</div>';
    h += '<div class="sf-box"><div class="sf-h">' + esc(T('sf_what')) + '</div><div class="sf-rd3">' +
      rdo('sfwhat', 'sw', SF.what === 'sw', T('sf_sw')) + rdo('sfwhat', 'vid', SF.what === 'vid', T('sf_vid')) + rdo('sfwhat', 'both', SF.what === 'both', T('sf_both')) + '</div></div>';
    if (SF.what !== 'vid') {
      h += '<div class="sf-box"><div class="sf-h">' + esc(T('sf_type')) + '</div>' + cbx('sftype', '*', allT, T('sf_all_types')) + '<div class="sf-dash"></div><div class="sf-grid">';
      var sft = sfTypes();
      for (i = 0; i < sft.length; i++) h += cbx('sftype', sft[i], !!SF.types[sft[i]], T(sft[i] === 'own' ? 'mine' : 'kind_' + sft[i]));
      h += '</div></div>';
      h += '<div class="sf-box"><div class="sf-h">' + esc(T('sf_genre')) + '</div>' + link('pill-btn raised sf-sel', 'sfpage', 'g', moreChev(SF_OPEN.g) + esc(T('sf_sel_genre'))) + (SF_OPEN.g ? sfList('g') : '') +
        '<div class="sf-dash"></div><div class="sf-picked-l">' + esc(T('sf_genres_sel')) + '</div><div class="sf-picked">' + esc(sfPicked(SF.genres, sfGenreName, 'sf_all_genres')) + '</div></div>';
      h += '<div class="sf-box"><div class="sf-h">' + esc(T('sf_pub')) + '</div>' + link('pill-btn raised sf-sel', 'sfpage', 'p', moreChev(SF_OPEN.p) + esc(T('sf_sel_pub'))) + (SF_OPEN.p ? sfList('p') : '') +
        '<div class="sf-dash"></div><div class="sf-picked-l">' + esc(T('sf_pubs_sel')) + '</div><div class="sf-picked">' + esc(sfPicked(SF.pubs, null, 'sf_all_pubs')) + '</div></div>';
      h += '<div class="sf-box"><div class="sf-h">' + esc(T('sf_price')) + '</div><div class="sf-price">' +
        formSel('sf-pmin', priceOpts(SF_MIN), String(SF.pmin)) + '<span class="sf-dashc">-</span>' + formSel('sf-pmax', priceOpts(SF_MAX, 'sf_any'), String(SF.pmax)) +
        link('pill-btn raised sf-rp', 'sfresetprice', null, esc(T('sf_reset_price'))) + '</div></div>';
    }
    h += '<div class="sf-foot">' + link('pill-btn raised sf-reset', 'sfreset', null, esc(T('sf_reset_all'))) + '</div>' +
      '<div class="sf-bottom">' + link('sf-go raised', 'sfgo', null, '<span class="sf-go-ico"></span>' + esc(T('search_with'))) + '</div>';
    return h;
  };


  function sfMatch(it) {
    if (it.n3ds && !SHOW3DS) return false;
    var q = String(SF.q || '').replace(/^\s+|\s+$/g, '').toLowerCase();
    if (q && (it.name + ' ' + (it.publisher || '') + ' ' + (it.genre || '') + ' ' + (it.description || '').substr(0, 300)).toLowerCase().indexOf(q) < 0) return false;
    if (sfCount(SF.types) && !SF.types[sfType(it)]) return false;
    if (sfCount(SF.genres) && !SF.genres[sfGenre(it)]) return false;
    if (sfCount(SF.pubs) && !SF.pubs[String(it.publisher || '')]) return false;
    var p = priceCents(it);
    return p >= SF.pmin && (SF.pmax < 0 || p <= SF.pmax);
  }
  views.sresults = function () {
    var l = [], q = String(SF.q || '').replace(/^\s+|\s+$/g, '');
    for (var i = 0; i < data.items.length; i++) if (sfMatch(data.items[i])) l.push(data.items[i]);
    l = sortList(l, 'dl');
    var h = crumb(q ? T('search') + ': ' + q : T('search')) + '<div class="lhead-n" style="margin:0 0 10px">' + esc(T('items_n', l.length)) + '</div>';
    if (SF.what === 'both' && q) h += '<div class="bb-wrap">' + link('bigbtn raised', 'sfvideos', null, esc(T('sf_vid_go', q))) + '</div>';
    if (!l.length) return h + '<div class="empty">' + esc(T('no_results')) + '</div>';
    for (i = 0; i < l.length && i < 60; i++) h += eRow(l[i]);
    return h;
  };

  // ------------------------------------------------------------------ routing (URL hash = native back works)
  function parseHash() {
    var h = (location.hash || '').replace(/^#/, '');
    if (!h) return { view: 'home' };
    var i = h.indexOf('/');
    if (i < 0) return { view: h };
    var arg = h.substr(i + 1);
    try { arg = decodeURIComponent(arg); } catch (e) {}
    return { view: h.substr(0, i), arg: arg };
  }
  function hashOf(v, a) { return '#' + v + (a != null && a !== '' ? '/' + encodeURIComponent(a) : ''); }
  function curKey() { return location.hash || '#home'; }
  var NAV_HISTORY = ['#home'], NAV_INDEX = 0, initialHash = curKey();
  if (initialHash !== '#home') { NAV_HISTORY.push(initialHash); NAV_INDEX = 1; }

  function rememberNavigation(h, replace) {
    if (replace) {
      NAV_HISTORY[NAV_INDEX] = h;
      if (NAV_INDEX > 0 && NAV_HISTORY[NAV_INDEX - 1] === h) {
        NAV_HISTORY.splice(NAV_INDEX, 1);
        NAV_INDEX--;
      }
      return;
    }
    if (NAV_HISTORY[NAV_INDEX] === h) return;
    NAV_HISTORY.length = NAV_INDEX + 1;
    NAV_HISTORY.push(h);
    NAV_INDEX++;
  }
  function replaceCurrentHash(h) {
    rememberNavigation(h, true);
    if (location.hash === h) route(); else location.replace(h);
  }
  function replaceCurrent(view, arg) { replaceCurrentHash(hashOf(view, arg)); }
  function syncNavigation() {
    var h = curKey(), i;
    if (NAV_HISTORY[NAV_INDEX] === h) return;
    for (i = NAV_INDEX - 1; i >= 0; i--) if (NAV_HISTORY[i] === h) { NAV_INDEX = i; return; }
    for (i = NAV_INDEX + 1; i < NAV_HISTORY.length; i++) if (NAV_HISTORY[i] === h) { NAV_INDEX = i; return; }
    NAV_HISTORY.length = NAV_INDEX + 1;
    NAV_HISTORY.push(h);
    NAV_INDEX++;
  }

  function go(view, arg) {
    fadeInThen(view, function () {
      scrollPos[curKey()] = window.pageYOffset;
      var h = hashOf(view, arg);
      if (location.hash === h) route(); else { rememberNavigation(h, false); location.hash = h; }
    });
  }
  var lastShotHash = null, shotBArmed = false;
  function route() {
    if (dialogOpen) closeDialog();
    var r = parseHash();
    // B (native back) in the screenshot viewer: the first press only shows the buttons, the second closes it
    // (only once: after B has shown them, the next B always closes, even if they hid again)
    if (lastShotHash && r.view !== 'shot' && !shotBArmed && $('viewer') && $('viewer').className === 'vw-hide') {
      var sh = lastShotHash;
      lastShotHash = null;
      shotBArmed = true;
      location.hash = sh.replace(/^#/, '');
      return;
    }
    if (r.view !== 'shot') shotBArmed = false;
    lastShotHash = r.view === 'shot' ? location.hash : null;
    pageFade(r.view);
    render(r.view, r.arg);
    var y = scrollPos[curKey()];
    if (y) window.scrollTo(0, y);
  }
  // Like the eShop's own page loads: moving to another screen blanks the whole screen (white, or dark in
  // dark mode) with the loading ring in the corner, then the new screen fades in. Tabs and pages of the
  // same screen (charts filters, manual chapters, download tabs) change in place.
  // On the console the loading screen fades in from the button press, the new screen is drawn under it,
  // and it fades out again: about 1 s in all.
  var FADE_VIEW = null, fadeTimer = null, fadeHeld = false, fadeBusy = false, NO_FADE = { shot: 1 };
  // Opening or leaving an app, Charts, News, a category or Enter Download Code: no loading screen.
  var NO_FADE_OPEN = { title: 1, charts: 1, news: 1, newsitem: 1, list: 1, cat: 1, archive: 1, code: 1 };
  function fadeWanted(view) {
    return !PC_WEB && !!FADE_VIEW && view !== FADE_VIEW && !NO_FADE[view] && !NO_FADE[FADE_VIEW] && !NO_FADE_OPEN[view] && !NO_FADE_OPEN[FADE_VIEW];
  }
  function fadeEl() {
    var f = $('pgfade');
    if (!f) {
      f = document.createElement('div');
      f.id = 'pgfade';
      f.innerHTML = gimg('loading_i.png', 'pg-spin', '<span class="pg-ring"></span>');
      document.body.appendChild(f);
    }
    return f;
  }
  function fadeInThen(view, fn) {
    if (fadeBusy) return;               // a second press while the screen is fading in
    if (!fadeWanted(view)) { fn(); return; }
    var f = fadeEl();
    if (fadeTimer) { clearTimeout(fadeTimer); fadeTimer = null; }
    fadeBusy = true;
    f.className = 'on pre';
    void f.offsetWidth;                 // start the transition from transparent
    f.className = 'on in';
    setTimeout(function () { fadeBusy = false; fadeHeld = true; fn(); }, 220);
  }
  function pageFade(view) {
    var prev = FADE_VIEW, held = fadeHeld;
    FADE_VIEW = view;
    fadeHeld = false;
    if (!held && (PC_WEB || !prev || prev === view || NO_FADE[view] || NO_FADE[prev] || NO_FADE_OPEN[view] || NO_FADE_OPEN[prev])) return; // console only
    var f = fadeEl();
    if (fadeTimer) clearTimeout(fadeTimer);
    f.className = 'on';
    fadeTimer = setTimeout(function () {
      f.className = 'on out';
      fadeTimer = setTimeout(function () { f.className = ''; fadeTimer = null; }, 260);
    }, held ? 520 : 750);
  }
  window.onhashchange = function () { syncNavigation(); route(); };

  function back() {
    if (dialogOpen) { closeDialog(); return; }
    if (parseHash().view === 'home') { closeApp(); return; } // like the original: no confirmation (and no button shortcut)
    sound('back');
    if (NAV_INDEX > 0) {
      var target = NAV_HISTORY[NAV_INDEX - 1];
      NAV_INDEX--;
      NAV_HISTORY.length = NAV_INDEX + 1;
      fadeInThen(String(target).replace(/^#/, '').split('/')[0] || 'home', function () { replaceCurrentHash(target); });
    } else fadeInThen('home', function () { replaceCurrent('home'); });
  }

  // Static labels of the side menu and the top bar.
  function applyLang() {
    var set = { 'lbl-home': esc(T('home')), 'lbl-mymenu': esc(T('mymenu')), 'lbl-balance': esc(T('balance')), 'lbl-search': esc(T('search')),
      'top-code': T('code'), 'top-charts': esc(T('charts')), 'top-news': esc(T('news')), 'top-search': esc(T('search')) };
    for (var k in set) { var el = $(k); if (el) el.innerHTML = set[k]; }
    try { document.documentElement.lang = LANGS[LANG].id; } catch (e) {}
  }

  // The side button of the section being shown stays highlighted (orange label and icon).
  var SIDE_OF = { home: 'side-home', mymenu: 'side-mymenu', downloads: 'side-mymenu', queue: 'side-mymenu', dlp: 'side-mymenu',
    activity: 'side-mymenu', settings: 'side-mymenu', cards: 'side-mymenu', game: 'side-mymenu', dl: 'side-mymenu', dlc: 'side-mymenu',
    help: 'side-mymenu', link3ds: 'side-mymenu', manual: 'side-mymenu', about: 'side-mymenu', language: 'side-mymenu', notif: 'side-mymenu', myrev: 'side-mymenu', rate: 'side-mymenu', rvform: 'side-mymenu',
    sresults: 'side-search', ccdone: 'side-balance',
    funds: 'side-balance', ccamt: 'side-balance', ccpay: 'side-balance', ccform: 'side-balance', ccok: 'side-balance', search: 'side-search' };
  function sideCur(view, arg) {
    var cur = SIDE_OF[view] || (view === 'list' && String(arg || '').indexOf('wish') === 0 ? 'side-mymenu' : '');
    var ids = ['side-home', 'side-mymenu', 'side-balance', 'side-search'];
    for (var i = 0; i < ids.length; i++) { var el = $(ids[i]); if (el) { if (ids[i] === cur) addClass(el, 'cur'); else delClass(el, 'cur'); } }
  }
  function render(view, arg) {
    if (GMAINTENANCE && !BANNED && !isMaintenanceOwner()) {
      document.body.className = (PC_WEB ? 'pc-web ' : '') + 'maintenance-page';
      $('side').style.display = 'none';
      $('topbar').style.display = 'none';
      $('main').innerHTML = maintenancePage();
      return;
    }
    if ((view === 'archive' || view === 'archive-category' || view === 'archive-filter' || view === 'archive-video') && !ARCHIVE_DATA) {
      $('side').style.display = '';
      $('topbar').style.display = '';
      document.body.className = (PC_WEB ? 'pc-web ' : '') + 'no-top v-archive';
      applyDarkMode();
      sideCur(view, arg);
      $('main').innerHTML = crumb(T('archived_videos')) + '<div class="empty">' + esc(T(ARCHIVE_ERROR ? 'archive_unavailable' : 'loading')) + '</div>';
      $('side-back').className = 'side-item side-bottom light f';
      $('back-ico').className = 'side-ico ico-back';
      $('back-label').innerHTML = esc(T('back'));
      if (!ARCHIVE_ERROR) loadArchiveData();
      bindInputs();
      return;
    }
    $('side').style.display = '';
    $('topbar').style.display = '';
    if (!views[view]) view = 'home';
    document.body.className = (PC_WEB ? 'pc-web ' : '') + (view === 'home' ? '' : (view === 'shot' ? 'no-top viewing' : 'no-top v-' + view));
    applyDarkMode();
    sideCur(view, arg);
    newsBadge();
    $('main').innerHTML = views[view](arg);
    if (view === 'archive-video') {
      var archivePlayer = $('archive-player'), archiveStatus = $('archive-player-status');
      if (archivePlayer) {
        archivePlayer.onerror = function () { if (archiveStatus) archiveStatus.innerHTML = esc(T('archive_play_failed')); };
        archivePlayer.oncanplay = function () { if (archiveStatus) archiveStatus.innerHTML = ''; };
      }
    }
    var home = view === 'home' || view === 'help';
    $('side-back').className = 'side-item side-bottom' + (home ? '' : ' light') + ' f';
    $('back-ico').className = 'side-ico ' + (home ? 'ico-close' : 'ico-back');
    $('back-label').innerHTML = esc(T(home ? 'close' : 'back'));
    if (view === 'help') $('side-back').className = 'side-item side-bottom help-close f';
    window.scrollTo(0, 0);
    if (view === 'shot') {
      if (shotKeepHidden) { var vw = $('viewer'); if (vw) vw.className = 'vw-hide'; }
      else shotWake();
    }
    shotKeepHidden = false;
    if (view === 'title' || view === 'shot') probeShots(view, arg);
    bindInputs();
    var first = (view === 'archive-video' && $('archive-play-button')) || firstContentFocusable() || $('side-home');
    try { first.focus(); } catch (e) {}
  }

  function maintenancePage() {
    var until = GMAINTENANCE_UNTIL ? new Date(GMAINTENANCE_UNTIL * 1000).toLocaleString('en-US') : '';
    return '<div class="maintenance-stripe"></div><section class="maintenance-content">' +
      '<h1>The store is currently on maintenance</h1>' +
      '<img class="maintenance-banner" src="img/maintenance-banner.png" alt="eShop-U">' +
      (until ? '<p>Please check again at</p><strong class="maintenance-time">' + esc(until) + '</strong>' : '') +
      '</section><div class="maintenance-stripe"></div>';
  }

  function isMaintenanceOwner() {
    // The Wii U owner is identified by /ping. The same owner may preview locally
    // through the dedicated portal while maintenance is enabled.
    if (PLUG && typeof PLUG.user === 'string' && PLUG.user.toLowerCase() === 'eithancrea') return true;
    try {
      return /(?:^|[?&])preview=1(?:&|$)/.test(window.location.search || '') &&
        window.top !== window && /^(?:\/|\/index\.html|\/preview\.html)$/.test(window.top.location.pathname || '');
    } catch (e) { return false; }
  }

  function visible(el) { return el.offsetWidth > 0 && el.offsetHeight > 0; }
  function firstContentFocusable() {
    var all = $('main').getElementsByTagName('*');
    for (var i = 0; i < all.length; i++) if (hasClass(all[i], 'f') && visible(all[i])) return all[i];
    return null;
  }

  // ------------------------------------------------------------------ balance (simulated)
  // Add Funds like the original eShop (money01_01 / money03_01 / set04_01), but nothing is charged:
  // the balance only lives in this console's storage. A card number is never saved or sent
  // anywhere (only the type and the last 4 digits), and numbers that look like a real card
  // (they pass the Luhn check every real card number passes) are refused.
  var WALLET = load('wallet', null) || {};
  if (typeof WALLET.bal !== 'number') WALLET.bal = 0;
  if (!WALLET.hist) WALLET.hist = [];
  if (!WALLET.used) WALLET.used = [];
  if (WALLET.card === undefined) WALLET.card = null;
  var MAX_BAL = 10000000; // $100,000.00 USD, simulated balance ceiling
  WALLET.bal = Math.max(0, Math.min(MAX_BAL, Math.round(WALLET.bal)));
  var CURRENCIES = [
    { code: 'USD', name: 'US Dollar', prefix: '$', decimals: 2 },
    { code: 'MXN', name: 'Mexican Peso', prefix: 'MX$ ', decimals: 2 },
    { code: 'COP', name: 'Colombian Peso', prefix: 'COP $ ', decimals: 2 },
    { code: 'EUR', name: 'Euro', prefix: '', suffix: ' €', decimals: 2 },
    { code: 'GBP', name: 'British Pound', prefix: '£', decimals: 2 },
    { code: 'CAD', name: 'Canadian Dollar', prefix: 'CA$ ', decimals: 2 },
    { code: 'BRL', name: 'Brazilian Real', prefix: 'R$ ', decimals: 2 },
    { code: 'JPY', name: 'Japanese Yen', prefix: '¥', decimals: 0 },
    { code: 'CNY', name: 'Chinese Yuan', prefix: 'CN¥ ', decimals: 2 },
    { code: 'KRW', name: 'South Korean Won', prefix: '₩', decimals: 0 },
    { code: 'INR', name: 'Indian Rupee', prefix: '₹', decimals: 2 },
    { code: 'AUD', name: 'Australian Dollar', prefix: 'A$ ', decimals: 2 },
    { code: 'CHF', name: 'Swiss Franc', prefix: 'CHF ', decimals: 2 },
    { code: 'RUB', name: 'Russian Ruble', prefix: '₽', decimals: 2 },
    { code: 'CLP', name: 'Chilean Peso', prefix: 'CLP$ ', decimals: 0 },
    { code: 'ARS', name: 'Argentine Peso', prefix: 'AR$ ', decimals: 2 },
    { code: 'PEN', name: 'Peruvian Sol', prefix: 'S/ ', decimals: 2 },
    { code: 'CRC', name: 'Costa Rican Colon', prefix: '₡', decimals: 2 },
    { code: 'SEK', name: 'Swedish Krona', prefix: '', suffix: ' kr', decimals: 2 },
    { code: 'NOK', name: 'Norwegian Krone', prefix: '', suffix: ' kr', decimals: 2 },
    { code: 'DKK', name: 'Danish Krone', prefix: '', suffix: ' kr', decimals: 2 },
    { code: 'PLN', name: 'Polish Zloty', prefix: '', suffix: ' zł', decimals: 2 },
    { code: 'TRY', name: 'Turkish Lira', prefix: '₺', decimals: 2 },
    { code: 'NZD', name: 'New Zealand Dollar', prefix: 'NZ$ ', decimals: 2 },
    { code: 'HKD', name: 'Hong Kong Dollar', prefix: 'HK$ ', decimals: 2 },
    { code: 'SGD', name: 'Singapore Dollar', prefix: 'S$ ', decimals: 2 },
    { code: 'TWD', name: 'New Taiwan Dollar', prefix: 'NT$ ', decimals: 2 },
    { code: 'IDR', name: 'Indonesian Rupiah', prefix: 'Rp ', decimals: 0 },
    { code: 'PHP', name: 'Philippine Peso', prefix: '₱', decimals: 2 },
    { code: 'THB', name: 'Thai Baht', prefix: '฿', decimals: 2 },
    { code: 'VND', name: 'Vietnamese Dong', prefix: '', suffix: ' ₫', decimals: 0 },
    { code: 'ZAR', name: 'South African Rand', prefix: 'R ', decimals: 2 },
    { code: 'AED', name: 'UAE Dirham', prefix: 'AED ', decimals: 2 },
    { code: 'SAR', name: 'Saudi Riyal', prefix: 'SAR ', decimals: 2 },
    { code: 'ILS', name: 'Israeli New Shekel', prefix: '₪', decimals: 2 },
    { code: 'CZK', name: 'Czech Koruna', prefix: '', suffix: ' Kč', decimals: 2 },
    { code: 'HUF', name: 'Hungarian Forint', prefix: '', suffix: ' Ft', decimals: 0 },
    { code: 'MYR', name: 'Malaysian Ringgit', prefix: 'RM ', decimals: 2 }
  ];
  // Regional separators and compact-number forms follow Unicode CLDR conventions.
  // Keep this table local because the Wii U browser cannot rely on Intl.NumberFormat.
  var NUMBER_FORMATS = {
    en: { group: ',', decimal: '.', primary: 3, secondary: 3, units: [[1e3,1e3,'K'],[1e6,1e6,'M'],[1e9,1e9,'B'],[1e12,1e12,'T']] },
    enGB: { group: ',', decimal: '.', primary: 3, secondary: 3, units: [[1e3,1e3,'k'],[1e6,1e6,'m'],[1e9,1e9,'bn'],[1e12,1e12,'tn']] },
    esMX: { group: ',', decimal: '.', primary: 3, secondary: 3, units: [[1e3,1e3,'\u00a0k'],[1e6,1e6,'\u00a0M'],[1e9,1e6,'\u00a0M'],[1e10,1e9,'\u00a0mil\u00a0M'],[1e12,1e12,'\u00a0B']] },
    esLat: { group: '.', decimal: ',', primary: 3, secondary: 3, units: [[1e3,1e3,'\u00a0K'],[1e6,1e6,'\u00a0M'],[1e9,1e6,'\u00a0M'],[1e10,1e9,'\u00a0mil\u00a0M'],[1e12,1e12,'\u00a0B']] },
    esPE: { group: ',', decimal: '.', primary: 3, secondary: 3, units: [[1e3,1e3,'\u00a0K'],[1e6,1e6,'\u00a0M'],[1e9,1e6,'\u00a0M'],[1e10,1e9,'\u00a0mil\u00a0M'],[1e12,1e12,'\u00a0B']] },
    esCR: { group: '\u00a0', decimal: ',', primary: 3, secondary: 3, units: [[1e3,1e3,'\u00a0K'],[1e6,1e6,'\u00a0M'],[1e9,1e6,'\u00a0M'],[1e10,1e9,'\u00a0mil\u00a0M'],[1e12,1e12,'\u00a0B']] },
    de: { group: '.', decimal: ',', primary: 3, secondary: 3, units: [[1e6,1e6,'\u00a0Mio.'],[1e9,1e9,'\u00a0Mrd.'],[1e12,1e12,'\u00a0Bio.']] },
    deCH: { group: "'", decimal: '.', primary: 3, secondary: 3, units: [[1e6,1e6,'\u00a0Mio.'],[1e9,1e9,'\u00a0Mrd.'],[1e12,1e12,'\u00a0Bio.']] },
    ptBR: { group: '.', decimal: ',', primary: 3, secondary: 3, units: [[1e3,1e3,'\u00a0mil'],[1e6,1e6,'\u00a0mi'],[1e9,1e9,'\u00a0bi'],[1e12,1e12,'\u00a0tri']] },
    ja: { group: ',', decimal: '.', primary: 3, secondary: 3, units: [[1e4,1e4,'万'],[1e8,1e8,'億'],[1e12,1e12,'兆']] },
    zh: { group: ',', decimal: '.', primary: 3, secondary: 3, units: [[1e4,1e4,'万'],[1e8,1e8,'亿'],[1e12,1e12,'万亿']] },
    zhHant: { group: ',', decimal: '.', primary: 3, secondary: 3, units: [[1e4,1e4,'萬'],[1e8,1e8,'億'],[1e12,1e12,'兆']] },
    ko: { group: ',', decimal: '.', primary: 3, secondary: 3, units: [[1e3,1e3,'천'],[1e4,1e4,'만'],[1e8,1e8,'억'],[1e12,1e12,'조']] },
    hi: { group: ',', decimal: '.', primary: 3, secondary: 2, units: [[1e3,1e3,'\u00a0हज़ार'],[1e5,1e5,'\u00a0लाख'],[1e7,1e7,'\u00a0करोड़'],[1e9,1e9,'\u00a0अरब'],[1e11,1e11,'\u00a0खरब']] },
    ru: { group: '\u00a0', decimal: ',', primary: 3, secondary: 3, units: [[1e3,1e3,'\u00a0тыс.'],[1e6,1e6,'\u00a0млн'],[1e9,1e9,'\u00a0млрд'],[1e12,1e12,'\u00a0трлн']] },
    sv: { group: '\u00a0', decimal: ',', primary: 3, secondary: 3, units: [[1e3,1e3,'\u00a0tn'],[1e6,1e6,'\u00a0mn'],[1e9,1e9,'\u00a0md'],[1e12,1e12,'\u00a0bn']] },
    nb: { group: '\u00a0', decimal: ',', primary: 3, secondary: 3, units: [[1e3,1e3,'k'],[1e6,1e6,'\u00a0mill.'],[1e9,1e9,'\u00a0mrd.'],[1e12,1e12,'\u00a0bill.']] },
    da: { group: '.', decimal: ',', primary: 3, secondary: 3, units: [[1e3,1e3,'\u00a0t'],[1e6,1e6,'\u00a0mio.'],[1e9,1e9,'\u00a0mia.'],[1e12,1e12,'\u00a0bio.']] },
    pl: { group: '\u00a0', decimal: ',', primary: 3, secondary: 3, units: [[1e3,1e3,'\u00a0tys.'],[1e6,1e6,'\u00a0mln'],[1e9,1e9,'\u00a0mld'],[1e12,1e12,'\u00a0bln']] },
    tr: { group: '.', decimal: ',', primary: 3, secondary: 3, units: [[1e3,1e3,'\u00a0B'],[1e6,1e6,'\u00a0Mn'],[1e9,1e9,'\u00a0Mr'],[1e12,1e12,'\u00a0Tn']] },
    id: { group: '.', decimal: ',', primary: 3, secondary: 3, units: [[1e3,1e3,'\u00a0rb'],[1e6,1e6,'\u00a0jt'],[1e9,1e9,'\u00a0M'],[1e12,1e12,'\u00a0T']] },
    vi: { group: '.', decimal: ',', primary: 3, secondary: 3, units: [[1e3,1e3,'\u00a0N'],[1e6,1e6,'\u00a0Tr'],[1e9,1e9,'\u00a0T'],[1e12,1e12,'\u00a0NT']] },
    ar: { group: ',', decimal: '.', primary: 3, secondary: 3, units: [[1e3,1e3,'\u00a0ألف'],[1e6,1e6,'\u00a0مليون'],[1e9,1e9,'\u00a0مليار'],[1e12,1e12,'\u00a0ترليون']] },
    he: { group: ',', decimal: '.', primary: 3, secondary: 3, units: [[1e3,1e3,'K'],[1e6,1e6,'M'],[1e9,1e9,'B'],[1e12,1e12,'T']] },
    cs: { group: '\u00a0', decimal: ',', primary: 3, secondary: 3, units: [[1e3,1e3,'\u00a0tis.'],[1e6,1e6,'\u00a0mil.'],[1e9,1e9,'\u00a0mld.'],[1e12,1e12,'\u00a0bil.']] },
    hu: { group: '\u00a0', decimal: ',', primary: 3, secondary: 3, units: [[1e3,1e3,'\u00a0E'],[1e6,1e6,'\u00a0M'],[1e9,1e9,'\u00a0Mrd'],[1e12,1e12,'\u00a0B']] },
    ms: { group: ',', decimal: '.', primary: 3, secondary: 3, units: [[1e3,1e3,'K'],[1e6,1e6,'J'],[1e9,1e9,'B'],[1e12,1e12,'T']] },
    enZA: { group: '\u00a0', decimal: ',', primary: 3, secondary: 3, units: [[1e3,1e3,'K'],[1e6,1e6,'M'],[1e9,1e9,'B'],[1e12,1e12,'T']] }
  };
  var CURRENCY_NUMBER_FORMAT = {
    USD:'en', MXN:'esMX', COP:'esLat', EUR:'de', GBP:'enGB', CAD:'en', BRL:'ptBR', JPY:'ja',
    CNY:'zh', KRW:'ko', INR:'hi', AUD:'en', CHF:'deCH', RUB:'ru', CLP:'esLat', ARS:'esLat',
    PEN:'esPE', CRC:'esCR', SEK:'sv', NOK:'nb', DKK:'da', PLN:'pl', TRY:'tr', NZD:'en',
    HKD:'en', SGD:'en', TWD:'zhHant', IDR:'id', PHP:'en', THB:'en', VND:'vi', ZAR:'enZA',
    AED:'ar', SAR:'ar', ILS:'he', CZK:'cs', HUF:'hu', MYR:'ms'
  };
  var CURRENCY = load('currency', 'USD');
  if (!CURRENCIES.some(function (c) { return c.code === CURRENCY; })) CURRENCY = 'USD';
  // Rates arrive with global.json from the store server. The Wii U never contacts a rate API.
  var FX_CACHE = null;
  var CC_PENDING = null, CC_BUSY = false;
  var CC_TYPES = [['visa', 'Visa'], ['mc', 'MasterCard'], ['amex', 'American Express'], ['disc', 'Discover'], ['jcb', 'JCB']];
  function currencyOption(code) {
    for (var i = 0; i < CURRENCIES.length; i++) if (CURRENCIES[i].code === code) return CURRENCIES[i];
    return CURRENCIES[0];
  }
  function currencyRate(code) {
    if (code === 'USD') return 1;
    var n = FX_CACHE && FX_CACHE.rates ? Number(FX_CACHE.rates[code]) : 0;
    return n > 0 && isFinite(n) ? n : 0;
  }
  function groupInteger(digits, fmt) {
    var parts = [], size = fmt.primary || 3, next = fmt.secondary || size;
    while (digits.length > size) {
      parts.unshift(digits.substr(digits.length - size));
      digits = digits.substr(0, digits.length - size);
      size = next;
    }
    parts.unshift(digits);
    return parts.join(fmt.group);
  }
  function formatCurrency(cents, code) {
    var opt = currencyOption(code || CURRENCY), rate = currencyRate(opt.code);
    var fmt = NUMBER_FORMATS[CURRENCY_NUMBER_FORMAT[opt.code]] || NUMBER_FORMATS.en;
    if (!rate) return null;
    cents = Number(cents);
    if (!isFinite(cents)) return null;
    var value = Math.abs(cents / 100 * rate), digits = opt.decimals, unit = '', scale = 1, units = fmt.units || [];
    if (!isFinite(value) || value >= 1e21) return null;
    for (var ui = 0; ui < units.length; ui++) if (value >= units[ui][0]) {
      scale = units[ui][1]; unit = units[ui][2];
    }
    if (unit) {
      value /= scale;
      digits = value >= 100 ? 0 : (value >= 10 ? 1 : 2);
    }
    var fixed = value.toFixed(digits).split('.');
    if (unit) {
      if (fixed.length > 1) {
        fixed[1] = fixed[1].replace(/0+$/, '');
        if (!fixed[1]) fixed.pop();
      }
    } else fixed[0] = groupInteger(fixed[0], fmt);
    var number = fixed[0] + (fixed[1] ? fmt.decimal + fixed[1] : '') + unit;
    var prefix = opt.prefix || '';
    if (unit) prefix = prefix.replace(/\s+$/, '');
    return (cents < 0 ? '-' : '') + prefix + number + (opt.suffix || '');
  }
  function money(c) { return formatCurrency(c, CURRENCY) || formatCurrency(c, 'USD'); }
  function ccName(t) { for (var i = 0; i < CC_TYPES.length; i++) if (CC_TYPES[i][0] === t) return CC_TYPES[i][1]; return t; }
  function ccLabel(c) { return c ? ccName(c.type) + ' ****' + c.last4 : ''; }
  function setBalance() {
    data.balance = money(WALLET.bal);
    var b = $('balance'); if (b) b.innerHTML = esc(data.balance);
  }
  function saveWallet() { save('wallet', WALLET); setBalance(); }
  function luhn(num) {
    var sum = 0, dbl = false;
    for (var i = num.length - 1; i >= 0; i--) {
      var d = num.charCodeAt(i) - 48;
      if (dbl) { d *= 2; if (d > 9) d -= 9; }
      sum += d; dbl = !dbl;
    }
    return sum % 10 === 0;
  }
  function addFunds(amt, how, label) {
    WALLET.bal += amt;
    WALLET.hist.unshift({ t: new Date().getTime(), amt: amt, how: how, label: label || '' });
    if (WALLET.hist.length > 50) WALLET.hist.length = 50;
    saveWallet();
  }
  // Price in cents: catalog "price_cents", or the number in "price" ("$4.99", "4,99 EUR"). 0 = free.
  function priceCents(it) {
    if (!it) return 0;
    if (typeof it.price_cents === 'number') return Math.max(0, Math.round(it.price_cents));
    var m = String(it.price || '').replace(',', '.').match(/(\d+(\.\d{1,2})?)/);
    return m ? Math.round(parseFloat(m[1]) * 100) : 0;
  }
  function acquiredDialog(id) {
    sound('ok');
    dialog(T('acq_done', '<b>' + esc(byId[id].name) + '</b>'), [
      { label: T('dl_later'), fn: function () { back(); } },
      { label: T('dl_now'), primary: true, fn: function () { if (PC_WEB) pcDownload(id); else startDownload(id); } }]);
  }
  function buy(id) {
    var it = byId[id], p = priceCents(it);
    if (WALLET.bal < p) {
      dialog(esc(T('buy_short', money(p), money(WALLET.bal))), [
        { label: T('cancel') }, { label: T('act_add'), primary: true, fn: function () { go('funds'); } }]);
      return;
    }
    dialog(T('buy_q', '<b>' + esc(it.name) + '</b>', esc(money(p))) + '<br>' + esc(T('bal_after_buy')) + ' ' + esc(money(WALLET.bal - p)), [
      { label: T('cancel') },
      { label: T('buy_btn'), primary: true, fn: function () {
        WALLET.bal -= p;
        WALLET.hist.unshift({ t: new Date().getTime(), amt: -p, how: 'buy', label: it.name });
        if (WALLET.hist.length > 50) WALLET.hist.length = 50;
        saveWallet();
        setBalance();
        acquire(id);
        report('buy:' + id + ':' + p);
        setTimeout(function () { acquiredDialog(id); }, 50);
      } }]);
  }
  function simNote() { return '<div class="sim-note">' + esc(T('sim_note')) + '</div>'; }
  function balRow(label, val, cls) { return '<tr' + (cls ? ' class="' + cls + '"' : '') + '><td class="k">' + esc(label) + '</td><td>' + esc(val) + '</td></tr>'; }
  // <select> for forms: the console opens its native list; the text beside it follows the choice.
  function formSel(id, opts, cur) {
    var h = '<div class="selbox"><select class="selbox-sel f" id="' + id + '">', lbl = opts[0][1];
    for (var i = 0; i < opts.length; i++) {
      var on = opts[i][0] === cur;
      if (on) lbl = opts[i][1];
      h += '<option value="' + esc(opts[i][0]) + '"' + (on ? ' selected' : '') + '>' + esc(opts[i][1]) + '</option>';
    }
    return h + '</select><span class="selbox-txt">' + esc(lbl) + '</span><span class="selbox-btn"><span class="tri"></span></span></div>';
  }

  views.funds = function () {
    var h = crumb(T('add_funds')) +
      '<div class="fund-h2 fund-sure">' + esc(T('funds_sure')) + '</div>' +
      '<div class="fund-warn">' + esc(T('sim_note')) + '</div>' +
      '<div class="fund-sel">' +
        link('fund-btn raised', 'prepaid', null, '<span class="fund-ico fi-prepaid"></span><span class="fund-txt">' + esc(T('pay_prepaid')) + '</span>') +
        '<div class="fund-cc">' +
          link('fund-btn raised', 'ccard', null, '<span class="fund-ico fi-credit"></span><span class="fund-txt">' + esc(T('pay_credit')) + '</span>') +
          link('fund-info', 'cards', null, esc(T('cc_view'))) +
        '</div>' +
      '</div>';
    return h;
  };

  views.ccamt = function () {
    var h = crumb(T('cc_funds_t')) + '<div class="fund-h2 amt-h">' + esc(T('cc_pick_amt')) + '</div>' +
      '<div class="amt-sub">' + esc(T('cc_max_note', money(MAX_BAL))) + '</div><div class="amt-grid">';
    var amts = [1000, 2000, 5000, 10000];
    for (var i = 0; i < amts.length; i++) {
      var over = WALLET.bal + amts[i] > MAX_BAL;
      h += link('amt-cell raised' + (over ? ' off' : ''), over ? 'none' : 'ccamtgo', String(amts[i]), esc(money(amts[i])));
    }
    return h + '</div>';
  };

  views.ccpay = function (amt) {
    if (!WALLET.card) return views.ccform(amt);
    return crumb(T('cc_funds_t')) +
      '<table class="fund-table cc-card-t">' + balRow(T('cc_num'), ccName(WALLET.card.type) + ' **' + WALLET.card.last4) + balRow(T('cc_exp'), WALLET.card.exp) + '</table>' +
      '<div class="fund-h2 cc-use-q">' + esc(T('cc_use_this_q')) + '</div>' +
      '<div class="cc-two">' + link('amt-cell raised', 'ccnew', amt, esc(T('cc_use_other'))) + link('amt-cell raised', 'ccsaved', amt, esc(T('cc_use_this'))) + '</div>';
  };

  views.ccdone = function (arg) {
    var amt = parseInt(arg, 10) || 0;
    return crumb(T('cc_funds_t')) + '<div class="fund-h2 cc-done-h">' + esc(T('cc_added', money(amt))) + '</div>' +
      '<table class="fund-table cc-card-t">' + balRow(T('funds_added_l'), money(amt)) + balRow(T('balance'), money(WALLET.bal)) + '</table>' +
      '<div class="cc-next wide">' + link('btn-white', 'fundsok', null, esc(T('ok'))) + '</div>';
  };

  views.ccform = function (amt) {
    CC_SAVE = false;
    var months = [], years = [], y0 = new Date().getFullYear(), i;
    for (i = 1; i <= 12; i++) { var m = (i < 10 ? '0' : '') + i; months.push([m, m]); }
    for (i = 0; i < 15; i++) years.push([String(y0 + i), String(y0 + i)]);
    return crumb(T('cc_title')) + simNote() +
      '<table class="cc-form">' +
        '<tr><td class="k">' + esc(T('cc_type')) + '</td><td><input type="hidden" id="cc-type" value="visa"><div class="cc-logos">' + ccLogoBtns('visa') + '</div></td></tr>' +
        '<tr><td class="k">' + esc(T('cc_num')) + '</td><td><input class="field f" id="cc-num" type="text" inputmode="numeric" keyboard="tenkey" inputform="monospace" maxlength="16" pattern="[0-9]*" data-act="input" data-digits="16" autocomplete="off" placeholder="0000000000000000"></td></tr>' +
        '<tr><td class="k">' + esc(T('cc_exp')) + '</td><td><span class="cc-exp">' + formSel('cc-mm', months, '01') + '<span class="cc-slash">/</span>' + formSel('cc-yy', years, String(y0 + 3)) + '</span></td></tr>' +
        '<tr><td class="k">' + esc(T('cc_cvv')) + '</td><td><input class="field f cc-cvv" id="cc-cvv" type="text" inputmode="numeric" keyboard="tenkey" inputform="monospace" maxlength="4" pattern="[0-9]*" data-act="input" data-digits="3" autocomplete="off" placeholder="000"></td></tr>' +
      '</table>' +
      '<div class="cc-save-wrap">' + link('btn-white cc-save', 'ccsave', null, wishInnerTxt(false, T('cc_save'))) + '</div>' +
      '<div class="cc-next">' + link('btn-blue', 'ccnext', amt, esc(T('next'))) + '</div>';
  };
  // Digits per card type: number and security code (American Express: 15 and 4).
  function ccDigits(t) { return t === 'amex' ? [15, 4] : [16, 3]; }
  function ccLogo(t, cls) { return '<span class="cc-logo ' + (cls || '') + '" style="background-image:url(img/geisha/cc_' + esc(t) + (DARK_MODE && t === 'disc' ? '-dark' : '') + '.png?v=3)"></span>'; }
  function ccLogoBtns(cur) {
    var h = '';
    for (var i = 0; i < CC_TYPES.length; i++) {
      var t = CC_TYPES[i][0];
      h += link('cc-tbtn' + (t === cur ? ' sel' : ''), 'cctype', t, ccLogo(t) + '<span class="cc-tname">' + esc(CC_TYPES[i][1]) + '</span>');
    }
    return h;
  }
  function ccSetType(t) {
    $('cc-type').value = t;
    var a = document.getElementsByTagName('a');
    for (var i = 0; i < a.length; i++) if (a[i].getAttribute('data-act') === 'cctype') {
      if (a[i].getAttribute('data-arg') === t) addClass(a[i], 'sel'); else delClass(a[i], 'sel');
    }
    var d = ccDigits(t), n = $('cc-num'), c = $('cc-cvv');
    n.setAttribute('data-digits', d[0]);
    c.setAttribute('data-digits', d[1]);
    n.setAttribute('maxlength', d[0]); c.setAttribute('maxlength', d[1]);
    n.placeholder = new Array(d[0] + 1).join('0');
    c.placeholder = new Array(d[1] + 1).join('0');
    digitsOnly(n);
    digitsOnly(c);
  }
  // Fields with data-digits: only numbers, never more than that many.
  function digitsOnly(el) {
    var max = +el.getAttribute('data-digits') || 99, v = String(el.value || '').replace(/[^0-9]/g, '');
    if (v.length > max) v = v.substr(0, max);
    if (el.value !== v) el.value = v;
  }
  function wishInnerTxt(on, txt) { return '<span class="chk ico-check"></span>' + esc(txt); }

  views.ccok = function (arg) {
    var p = String(arg || '').split('|'), amt = parseInt(p[0], 10) || 0;
    var card = p[1] === 'saved' ? WALLET.card : CC_PENDING;
    if (!card || !amt) return crumb(T('add_funds')) + '<div class="empty">' + esc(T('cc_again')) + '</div>';
    return crumb(T('cc_confirm')) + '<div class="fund-h2">' + esc(T('cc_confirm_q')) + '</div>' +
      '<table class="fund-table">' +
        balRow(T('cc_card'), ccLabel(card)) +
        balRow(T('funds_add'), money(amt), 'hl') +
        balRow(T('bal_now'), money(WALLET.bal)) +
        balRow(T('bal_after'), money(WALLET.bal + amt), 'hl') +
      '</table>' +
      '<div class="cc-next">' + link('btn-blue', 'ccdo', arg, esc(T('add_funds'))) + '</div>' + simNote();
  };

  views.cards = function () {
    var c = WALLET.card, h = crumb(T('cc_info'));
    if (!c) return h + '<div class="empty">' + esc(T('cc_none')) + '</div>';
    return h + '<div class="cc-saved">' + ccLogo(c.type, 'cc-logo-big') + '</div><table class="fund-table">' + balRow(T('cc_type'), ccName(c.type)) + balRow(T('cc_num'), '**** **** **** ' + c.last4) +
      balRow(T('cc_exp'), c.exp) + '</table>' +
      '<div class="cc-next">' + link('btn-white', 'ccdel', null, esc(T('cc_delete'))) + '</div>';
  };

  function ccNext(amt) {
    var tEl = $('cc-type'), nEl = $('cc-num'), cEl = $('cc-cvv');
    var num = (nEl && nEl.value || '').replace(/[\s-]/g, ''), cvv = (cEl && cEl.value || '').replace(/\s/g, '');
    var type = tEl ? tEl.value : 'visa', mm = $('cc-mm').value, yy = $('cc-yy').value;
    function fail(k, clear) {
      if (clear) { if (nEl) nEl.value = ''; if (cEl) cEl.value = ''; }
      sound('error');
      dialog(esc(T(k)), [{ label: T('ok'), primary: true }]);
    }
    var dg = ccDigits(type);
    if (num.length !== dg[0] || !/^[0-9]+$/.test(num)) return fail('cc_bad_num');
    if (luhn(num)) { report('cc-refused-luhn', true); return fail('cc_real', true); }
    if (cvv.length !== dg[1] || !/^[0-9]+$/.test(cvv)) return fail('cc_bad_cvv');
    var now = new Date();
    if (+yy < now.getFullYear() || (+yy === now.getFullYear() && +mm < now.getMonth() + 1)) return fail('cc_expired');
    CC_PENDING = { type: type, last4: num.substr(num.length - 4), exp: mm + '/' + yy.substr(2), save: CC_SAVE };
    // forget the number and code right away
    nEl.value = ''; cEl.value = ''; num = cvv = '';
    sound('decide');
    go('ccok', amt + '|new');
  }
  var CC_SAVE = false;

  function ccDo(arg) {
    if (CC_BUSY) return;
    var p = String(arg || '').split('|'), amt = parseInt(p[0], 10) || 0;
    var card = p[1] === 'saved' ? WALLET.card : CC_PENDING;
    if (!card || !amt) return;
    if (WALLET.bal + amt > MAX_BAL) { sound('error'); dialog(esc(T('funds_max', money(MAX_BAL))), [{ label: T('ok'), primary: true }]); return; }
    CC_BUSY = true;
    $('loading').style.display = 'block';
    setTimeout(function () {
      $('loading').style.display = 'none';
      CC_BUSY = false;
      if (p[1] !== 'saved' && card.save) WALLET.card = { type: card.type, last4: card.last4, exp: card.exp };
      addFunds(amt, 'card', ccLabel(card));
      if (PC_WEB) report('guest-credit:' + amt);
      CC_PENDING = null;
      sound('ok');
      replaceCurrent('ccdone', String(amt));
    }, 1500);
  }

  // Nintendo eShop Card codes (simulated): any 16-digit code that is not a download code of this
  // store gives a fixed amount once. Only a hash of the code is kept, to refuse it a second time.
  function prepaidCode(v) {
    if (!/^[0-9]{16}$/.test(v)) return false;
    var h = 5381;
    for (var i = 0; i < v.length; i++) h = ((h * 33) ^ v.charCodeAt(i)) >>> 0;
    var key = 'c' + h.toString(36), amt = [1000, 2000, 3500, 5000][h % 4];
    if (v.charAt(0) === '0') amt = 500;   // $5 cards from the project site start with 0
    for (i = 0; i < WALLET.used.length; i++) if (WALLET.used[i] === key) {
      sound('error'); dialog(esc(T('code_used')), [{ label: T('ok'), primary: true }]); return true;
    }
    if (WALLET.bal + amt > MAX_BAL) { sound('error'); dialog(esc(T('funds_max', money(MAX_BAL))), [{ label: T('ok'), primary: true }]); return true; }
    sound('ok');
    dialog(esc(T('prepaid_q', money(amt))) + '<br><span class="dlg-small">' + esc(T('sim_note')) + '</span>', [
      { label: T('cancel') },
      { label: T('add_funds'), primary: true, fn: function () {
        WALLET.used.push(key);
        addFunds(amt, 'prepaid', T('pay_prepaid'));
        var ci = $('code-in'); if (ci) ci.value = '';
        dialog(esc(T('funds_done', money(amt))) + '<br>' + esc(T('bal_now')) + ' <b>' + esc(money(WALLET.bal)) + '</b>',
          [{ label: T('ok'), primary: true, fn: function () { go('funds'); } }]);
      } }]);
    return true;
  }

  // ------------------------------------------------------------------ ratings and reviews
  // Stars 1-5, the two questions of the original eShop ("who is it for", "how do you play it") and a
  // short comment, shown with the writer's Mii. The Homebrew App Store has no reviews, so:
  //  - Homebrew App Store apps and the default store's apps: global reviews, shared by every console
  //    (the plugin forwards them to the eShop-U reviews server).
  //  - A store on someone's own server: its own programs' reviews stay on that server.
  var GLOBAL_SITE = /^(nshop-u\.com|eshop-u\.surge\.sh)$/;      // the second one: its copy, for older plugins
  var REVIEWS_API = 'https://api.nshop-u.com';
  var REV = {};          // item id -> server answer { me, reviews }
  var RVF = null;        // review form state
  function ident() { return '&pid=' + (PID || '') + '&user=' + encodeURIComponent((PLUG && PLUG.user) || ''); }
  function revGlobal(id) {
    var it = byId[id];
    return GLOBAL_SITE.test(data.site) || /^hb:/.test(id) || !!(it && (it.hb || it.global));
  }
  function revApi(what, q, done, global) {
    var x = new XMLHttpRequest(), url;
    if (PC_WEB && what !== 'reviews' && what !== 'ratings') { done(null); return; }
    if (global) {
      if (PC_WEB) url = REVIEWS_API + '/' + what + '?' + q + '&t=' + new Date().getTime();
      else {
        if (!PLUG || !LOCAL) { done(null); return; } // the console reaches the global reviews through its plugin
        url = LOCAL + '/grev/' + what + '?' + q + '&t=' + new Date().getTime();
      }
    } else {
      url = '/__eshopu__/' + what + '?' + q + ident() + '&t=' + new Date().getTime();
    }
    try { x.open('GET', url, true); } catch (e) { done(null); return; }
    x.onreadystatechange = function () {
      if (x.readyState !== 4) return;
      var r = null;
      try { r = JSON.parse(x.responseText); } catch (e) {}
      done(r);
    };
    try { x.send(null); } catch (e) { done(null); }
  }
  function loadReviews(id) {
    revApi('reviews', 'id=' + encodeURIComponent(id), function (r) {
      REV[id] = r && r.ok ? r : { reviews: [], err: 1 };
      var box = $('rv-box'), ph = parseHash();
      if (box && ph.view === 'title' && ph.arg === id) box.innerHTML = reviewsHtml(id);
    }, revGlobal(id));
  }
  function starsHtml(size, v) {
    var w = Math.max(0, Math.min(100, Math.round(v * 2) / 2 / 5 * 100));
    return '<span class="stars stars-' + size + '"><span class="stars-on" style="width:' + w + '%"></span></span>';
  }
  // Other people's Mii pictures: from the global reviews server, or a store's own server (copied from its consoles).
  function miiSrc(r, global) {
    if (r.mine && MII) return MII;
    if (!r.pid) return '';
    if (global && PC_WEB) return REVIEWS_API + '/mii/' + r.pid + '.png';
    return global ? (LOCAL && LOCAL !== '/__plugin__' ? LOCAL : '') + '/__rev__/mii/' + r.pid + '.png' : '/mii/' + r.pid + '.png'; // global: uploaded by each console
  }
  function pct(a, b) { return a + b ? Math.round(a * 100 / (a + b)) : 50; }
  function barHtml(l, r, lt, rt) {
    var p = pct(l, r);
    return '<dd><div class="ur-bar-lbl"><span class="ur-l">' + esc(lt) + '</span><span class="ur-r">' + esc(rt) + '</span></div>' +
      '<div class="ur-bar-row"><span class="ur-pct ur-l">' + (l + r ? p + '%' : '-') + '</span>' +
      '<div class="ur-bar"><span class="ur-bar-on" style="width:' + p + '%"></span></div>' +
      '<span class="ur-pct ur-r">' + (l + r ? (100 - p) + '%' : '-') + '</span></div></dd>';
  }
  function reviewsHtml(id) {
    var r = REV[id], it = byId[id];
    var h = '<div class="tsec">' + esc(T('rv_sec')) + '</div>';
    if (!r) return h + '<div class="ur-msg">' + esc(T('loading')) + '</div>';
    var l = r.reviews || [], n = l.length, sum = 0, c = [0, 0, 0, 0, 0, 0], who = [0, 0], sty = [0, 0], mine = null, i;
    for (i = 0; i < n; i++) {
      sum += l[i].stars; c[l[i].stars]++;
      if (l[i].who === 'everyone') who[0]++; else if (l[i].who === 'gamers') who[1]++;
      if (l[i].style === 'casual') sty[0]++; else if (l[i].style === 'intense') sty[1]++;
      if (l[i].mine) mine = l[i];
    }
    h += '<div class="ur-cover"><div class="ur-sum">' + starsHtml('l', n ? sum / n : 0) + '<span class="ur-total">(' + n + ')</span></div>' +
      '<div class="ur-detail"><ul>';
    for (i = 5; i >= 1; i--) h += '<li><img src="img/geisha/eval_b' + i + (DARK_MODE ? '_dark' : '') + '.png?v=134" width="159" height="26" alt=""> <span>(' + c[i] + ')</span></li>';
    h += '</ul></div></div>';
    h += '<dl class="ur-inq"><dt>' + esc(T('rv_who_q')) + '</dt>' + barHtml(who[0], who[1], T('rv_everyone'), T('rv_gamers')) +
      '<dt>' + esc(T('rv_style_q')) + '</dt>' + barHtml(sty[0], sty[1], T('rv_casual'), T('rv_intense')) + '</dl>';
    h += PC_WEB ? '<div class="ur-msg rv-readonly">' + esc(T('rv_readonly')) + '</div>' :
      '<div class="ur-write">' + link('btn-white rv-wbtn', 'rvwrite', id, esc(T(mine ? 'rv_edit' : 'rv_write'))) + '</div>';
    h += '<div class="tsec">' + esc(T('rv_list', n)) + '</div>';
    if (r.err) h += '<div class="ur-msg">' + esc(T('rv_offline')) + '</div>';
    else if (!n) h += '<div class="ur-msg">' + esc(T('rv_none')) + '</div>';
    for (i = 0; i < n; i++) {
      var v = l[i], tags = [];
      if (v.who) tags.push(T(v.who === 'everyone' ? 'rv_everyone' : 'rv_gamers'));
      if (v.style) tags.push(T(v.style === 'casual' ? 'rv_casual' : 'rv_intense'));
      h += '<div class="ur-item' + (v.mine ? ' mine' : '') + '">' +
        miiImg('ur-mii', miiSrc(v, revGlobal(id))) +
        '<div class="ur-body"><div class="ur-top"><span class="ur-name">' + esc(v.name) + '</span>' + starsHtml('s', v.stars) +
        '<span class="ur-date">' + esc(fmtDay(v.time * 1000)) + '</span></div>' +
        (v.text ? '<div class="ur-text">' + nl2br(v.text) + '</div>' : '') +
        (tags.length ? '<div class="ur-tags">' + esc(tags.join(' · ')) + '</div>' : '') +
        '</div></div>';
    }
    return h;
  }
  // Stars + number of votes for every title (lists and title header), like the original eShop.
  var RATES = {}, GRATES = {};   // this store's / global: item id -> [sum of stars, votes]
  function rateHtml(id) {
    var global = revGlobal(id), rates = global ? GRATES : RATES, r = rates[id], n;
    // Global apps were previously exposed without the "g:" prefix. Keep their existing
    // ratings visible after they are imported into another store with that prefix.
    if (!r && global && id.indexOf('g:') === 0) r = rates[id.substr(2)];
    n = r ? r[1] : 0;
    return starsHtml('s', n ? r[0] / n : 0) + '<span class="rate-n">(' + n + ')</span>';
  }
  function rateLine(id) { return '<span class="rate-line" data-rate="' + esc(id) + '">' + rateHtml(id) + '</span>'; }
  function showRates() {
    // Snapshot the matches first: replacing innerHTML adds spans and mutates a live
    // getElementsByTagName collection, which can make later ratings get skipped.
    var all = document.getElementsByTagName('span'), lines = [], i, id;
    for (i = 0; i < all.length; i++) if (all[i].getAttribute('data-rate')) lines.push(all[i]);
    for (i = 0; i < lines.length; i++) {
      id = lines[i].getAttribute('data-rate');
      lines[i].innerHTML = rateHtml(id);
    }
  }
  function loadRates() {
    if (!GLOBAL_SITE.test(data.site)) revApi('ratings', 'x=1', function (r) { if (r && r.ok) { RATES = r.r || {}; showRates(); } });
    // This request needs the plugin bridge; boot() runs before findPlugin() completes.
    revApi('ratings', 'x=1', function (r) { if (r && r.ok) { GRATES = r.r || {}; showRates(); } }, true);
  }
  function canRate(id) { return !!(ACQ[id] || INST[id]); }

  views.rvform = function (id) {
    if (PC_WEB) return crumb(T('rv_write_t')) + '<div class="ur-msg rv-readonly">' + esc(T('rv_readonly')) + '</div>';
    var it = byId[id];
    if (!it) return '<div class="empty">' + esc(T('loading')) + '</div>';
    var r = REV[id], mine = null, i;
    if (r && r.reviews) for (i = 0; i < r.reviews.length; i++) if (r.reviews[i].mine) mine = r.reviews[i];
    if (!RVF || RVF.id !== id) RVF = { id: id, stars: mine ? mine.stars : 0, who: mine ? mine.who : '', style: mine ? mine.style : '' };
    var name = (r && r.me && r.me.name) || userName();
    var h = crumb(T('rv_write_t')) +
      '<div class="rvf-head"><span class="rvf-icon">' + art(it, 'icon') + '</span><span class="rvf-name">' + esc(it.name) + '</span></div>' +
      '<div class="rvf-me">' + miiImg('ur-mii', MII) + '<span class="ur-name">' + esc(name) + '</span></div>' +
      '<div class="rvf-q">' + esc(T('rv_stars_q')) + '</div><div class="rvf-stars" id="rvf-stars">';
    for (i = 1; i <= 5; i++) h += link('rvstar' + (i <= RVF.stars ? ' on' : ''), 'rvstar', String(i), '<span class="rvstar-i" style="background-position:-' + ((i - 1) * 60) + 'px 0"></span>');
    h += '</div>' +
      '<div class="rvf-q">' + esc(T('rv_who_q')) + '</div><div class="rvf-opts">' +
        link('rvopt' + (RVF.who === 'everyone' ? ' sel' : ''), 'rvopt', 'who|everyone', esc(T('rv_everyone'))) +
        link('rvopt' + (RVF.who === 'gamers' ? ' sel' : ''), 'rvopt', 'who|gamers', esc(T('rv_gamers'))) + '</div>' +
      '<div class="rvf-q">' + esc(T('rv_style_q')) + '</div><div class="rvf-opts">' +
        link('rvopt' + (RVF.style === 'casual' ? ' sel' : ''), 'rvopt', 'style|casual', esc(T('rv_casual'))) +
        link('rvopt' + (RVF.style === 'intense' ? ' sel' : ''), 'rvopt', 'style|intense', esc(T('rv_intense'))) + '</div>' +
      '<div class="rvf-q">' + esc(T('rv_text_q')) + '</div>' +
      '<textarea class="field f rvf-text" id="ur-text" data-act="input" maxlength="200">' + esc(mine ? mine.text : '') + '</textarea>' +
      '<div class="rvf-btns">' + (mine ? link('btn-white', 'rvdel', id, esc(T('rv_delete'))) : '') + link('btn-blue', 'rvsend', id, esc(T('rv_send'))) + '</div>';
    return h;
  };

  var MYREV = load('myrev', {});   // id -> time this console last sent a review for it
  views.rate = function () {
    if (PC_WEB) return crumb(T('rate_btn')) + '<div class="ur-msg rv-readonly">' + esc(T('rv_readonly')) + '</div>';
    if (PLUG && !SDFILES) scanSd(function () { refreshIf(['rate']); });
    var h = crumb(T('rv_submit_t')) + '<div class="rv-band">' + link('pill-btn raised', 'myrev', null, esc(T('rv_yours'))) + '</div>', any = false;
    for (var i = 0; i < data.items.length; i++) {
      var it = data.items[i];
      if (!canRate(it.id)) continue;
      h += listRow(it).replace('data-act="title"', 'data-act="rvwrite"');
      any = true;
    }
    if (!any) h += '<div class="rv-none">' + esc(T('rv_none_now')) + '<br><br>' + esc(T('rv_need_dl')) + '</div>';
    return h;
  };
  // Reviews sent before this list existed, or from another console with the same user, are found by asking the
  // review server about each title this console can review; the answer marks this user's own review "mine".
  var MYREV_CHECKED = {}, myrevBusy = false;
  function myrevScan() {
    if (myrevBusy || PC_WEB) return;
    var todo = [];
    for (var i = 0; i < data.items.length; i++) {
      var id = data.items[i].id;
      if (!MYREV_CHECKED[id] && !MYREV[id] && canRate(id)) todo.push(id);
    }
    if (!todo.length) return;
    myrevBusy = true;
    (function next() {
      var id = todo.shift();
      if (!id) { myrevBusy = false; refreshIf(['myrev']); return; }
      MYREV_CHECKED[id] = 1;
      revApi('reviews', 'id=' + encodeURIComponent(id), function (r) {
        if (r && r.ok !== 0 && r.reviews) {
          REV[id] = r;
          for (var k = 0; k < r.reviews.length; k++) if (r.reviews[k].mine) {
            MYREV[id] = r.reviews[k].time || new Date().getTime();
            save('myrev', MYREV);
            refreshIf(['myrev']);
          }
        }
        next();
      }, revGlobal(id));
    })();
  }
  views.myrev = function () {
    if (PLUG && !SDFILES) scanSd(function () { myrevScan(); refreshIf(['myrev']); });
    myrevScan();
    var h = crumb(T('rv_yours')), any = false;
    for (var i = 0; i < data.items.length; i++) if (MYREV[data.items[i].id]) {
      h += listRow(data.items[i]).replace('data-act="title"', 'data-act="rvwrite"');
      any = true;
    }
    if (any) return h;
    if (myrevBusy || !hbTried) return h + dlLoadBox();
    return h + '<div class="rv-none">' + esc(T('rv_yours_none')) + '</div>';
  };

  function rvSend(id, del) {
    if (PC_WEB) return;
    var ta = $('ur-text'), text = ta ? ta.value : '';
    if (!del && !RVF.stars) { sound('error'); dialog(esc(T('rv_need_stars')), [{ label: T('ok'), primary: true }]); return; }
    if (text.length > 200) text = text.substr(0, 200);
    $('loading').style.display = 'block';
    var q = 'id=' + encodeURIComponent(id) + (del ? '' : '&stars=' + RVF.stars + '&who=' + RVF.who + '&style=' + RVF.style +
      '&text=' + encodeURIComponent(text));
    revApi(del ? 'review_del' : 'review', q, function (r) {
      $('loading').style.display = 'none';
      if (!r || !r.ok) {
        sound('error');
        dialog(esc(T(r && r.err === 'user' ? 'rv_no_user' : 'rv_offline')), [{ label: T('ok'), primary: true }]);
        return;
      }
      REV[id] = r;
      if (del) delete MYREV[id]; else MYREV[id] = new Date().getTime();
      save('myrev', MYREV);
      RVF = null;
      loadRates();
      sound('ok');
      dialog(esc(T(del ? 'rv_deleted' : 'rv_thanks')), [{ label: T('ok'), primary: true, fn: function () { back(); } }]);
    }, revGlobal(id));
  }

  // ------------------------------------------------------------------ actions
  function pressAnim(el, fn) {
    addClass(el, 'pressed');
    setTimeout(function () { delClass(el, 'pressed'); fn(); }, 110);
  }

  function activate(el) {
    if (!el) return;
    if (el.getAttribute('data-btn') !== null) { pressDialogButton(parseInt(el.getAttribute('data-btn'), 10)); return; }
    var act = el.getAttribute('data-act'), arg = el.getAttribute('data-arg');
    if (act === 'input') { try { el.focus(); } catch (e) {} return; }
    if (act === 'none') return;
    // Keep the trusted click/A gesture for HTML5 media play().
    if (act === 'archive-play') { run(act, arg, el); return; }
    pressAnim(el, function () { run(act, arg, el); });
  }

  function run(act, arg, el) {
    if (PC_WEB && (act === 'rvwrite' || act === 'rvstar' || act === 'rvopt' || act === 'rvsend' || act === 'rvdel')) return;
    switch (act) {
      case 'home': sound('top'); go('home'); break;
      case 'sendwiiu': sound('decide'); sendToWiiU(arg); break;
      case 'back': back(); break;
      case 'mymenu': case 'downloads': case 'activity': case 'settings': case 'news': case 'code':
        sound('decide'); go(act); break;
      case 'charts':
        if (arg && parseHash().view === 'charts') { sound('tab'); replaceCurrent('charts', arg); }
        else { sound('decide'); go('charts', arg); }
        break;
      case 'search': sound('decide'); go('search', ''); break;
      case 'title': sound('banner'); go('title', arg); break;
      case 'archive': sound('decide'); go('archive'); break;
      case 'archive-category': sound('banner'); go('archive-category', arg); break;
      case 'archive-filter': sound('banner'); go('archive-filter', arg); break;
      case 'archive-video': sound('banner'); go('archive-video', arg); break;
      case 'archive-search-page': ARCHIVE_SEARCH_PAGE = Math.max(1, parseInt(arg, 10) || 1); route(); break;
      case 'archive-play':
        var av = $('archive-player'), avs = $('archive-player-status');
        if (!av) break;
        sound('decide');
        try {
          var playback = av.play();
          if (playback && playback.catch) playback.catch(function () { if (avs) avs.innerHTML = esc(T('archive_play_failed')); });
        } catch (e) { if (avs) avs.innerHTML = esc(T('archive_play_failed')); }
        break;
      case 'archive-quality':
        var aq = String(arg || '').split('|');
        if (aq.length === 2 && archiveFind(aq[0])) { ARCHIVE_QUALITY[aq[0]] = aq[1] === 'lq' ? 'lq' : 'hq'; route(); }
        break;
      case 'cat': sound('decide'); go('list', 'cat:' + arg); break;
      case 'list':
        sound(parseHash().view === 'list' ? 'tab' : 'decide');
        if (parseHash().view === 'list') replaceCurrent('list', arg); else go('list', arg);
        break;
      case 'newsopen':
        var nw = (data.news || [])[parseInt(arg, 10)];
        if (nw) { sound('decide'); go('newsitem', arg); }
        break;
      case 'expand':
        var td = $('tdesc');
        if (td) { var cl = hasClass(td, 'clamp'); if (cl) delClass(td, 'clamp'); else addClass(td, 'clamp');
          el.innerHTML = '<span class="chev' + (cl ? ' up' : '') + '"></span>' + esc(T(cl ? 'view_less' : 'view_all')); }
        sound('decide');
        break;
      case 'game': sound('banner'); go('game', arg); break;
      case 'tab': sound('tab'); replaceCurrent('downloads', arg); break;
      case 'balance': case 'funds': sound('decide'); go('funds'); break;
      case 'prepaid': sound('decide'); go('code'); break;
      case 'ccard': sound('decide'); go('ccamt'); break;
      case 'cards': sound('decide'); go('cards'); break;
      case 'ccamtgo': sound('decide'); go('ccpay', arg); break;
      case 'ccsaved': sound('decide'); go('ccok', arg + '|saved'); break;
      case 'ccnew': sound('decide'); go('ccform', arg); break;
      case 'ccsave':
        CC_SAVE = !CC_SAVE;
        sound(CC_SAVE ? 'check' : 'uncheck');
        if (CC_SAVE) addClass(el, 'on'); else delClass(el, 'on');
        break;
      case 'ccnext': ccNext(arg); break;
      case 'ccdo': ccDo(arg); break;
      case 'ccdel':
        dialog(esc(T('cc_del_q')), [{ label: T('cancel') }, { label: T('cc_delete'), primary: true, fn: function () {
          WALLET.card = null; saveWallet(); replaceCurrent('funds'); } }]);
        break;
      case 'rvwrite':
        if (!canRate(arg)) { sound('error'); dialog(esc(T('rv_need_dl')), [{ label: T('ok'), primary: true }]); break; }
        sound('decide');
        RVF = null;
        if (!REV[arg]) revApi('reviews', 'id=' + encodeURIComponent(arg), function (r) { if (r && r.ok) REV[arg] = r; go('rvform', arg); }, revGlobal(arg));
        else go('rvform', arg);
        break;
      case 'rvstar':
        if (!RVF) break;
        RVF.stars = parseInt(arg, 10) || 0;
        sound('radio');
        var rs = $('rvf-stars') ? $('rvf-stars').getElementsByTagName('a') : [];
        for (var ri = 0; ri < rs.length; ri++) { if (ri < RVF.stars) addClass(rs[ri], 'on'); else delClass(rs[ri], 'on'); }
        break;
      case 'rvopt':
        if (!RVF) break;
        var ro = String(arg).split('|');
        RVF[ro[0]] = RVF[ro[0]] === ro[1] ? '' : ro[1];
        sound('radio');
        var ra = $('main').getElementsByTagName('a');
        for (var rj = 0; rj < ra.length; rj++) {
          var rg = ra[rj].getAttribute('data-arg') || '';
          if (ra[rj].getAttribute('data-act') === 'rvopt' && rg.indexOf(ro[0] + '|') === 0) {
            if (rg === ro[0] + '|' + RVF[ro[0]]) addClass(ra[rj], 'sel'); else delClass(ra[rj], 'sel');
          }
        }
        break;
      case 'rvsend': rvSend(arg); break;
      case 'rvdel':
        dialog(esc(T('rv_del_q')), [{ label: T('cancel') }, { label: T('rv_delete'), primary: true, fn: function () { rvSend(arg, true); } }]);
        break;
      case 'wish': toggleWish(arg, el); break;
      case 'link3ds': sound('decide'); go('link3ds'); break;
      case 'l3go': l3Go(); break;
      case 'l3del': sound('decide'); l3Del(arg); break;
      case 'download': sound('decide'); go('dl', arg); break;
      case 'pcdownload': sound('decide'); pcDownload(arg); break;
      case 'dlnext': sound('decide'); go('dlc', arg); break;
      case 'dsel': sound('decide'); go('downloads', arg); break;
      case 'offers': dialog(esc(T('no_offers')) + '<br>' + esc(T('all_free')), [{ label: T('ok'), primary: true }]); break;
      case 'rate': sound('decide'); go('rate'); break;
      case 'srvuse':
        if (SERVERS[+arg] && !curServer(SERVERS[+arg])) switchServer(SERVERS[+arg].host, SERVERS[+arg].port);
        break;
      case 'cctype': sound('radio'); ccSetType(arg); break;
      case 'srvadd': switchServer($('srv-host').value, $('srv-port').value); break;
      case 'srvforget':
        SERVERS = [];
        save('servers', SERVERS);
        sound('back');
        route();
        break;
      case 'pluginupdatecheck':
        sound('cursor');
        PLUGIN_UPDATE.checkedAt = 0;
        checkPluginUpdate(true);
        route();
        break;
      case 'pluginupdate':
        sound('decide');
        startPluginUpdate();
        break;
      case 'dlgo':
        if (byId[arg] && byId[arg].download && byId[arg].download.dest === 'wup' && !wupHomebrew(byId[arg].download.title_id)) {
          sound('error');
          dialog(esc(T('wup_not_hb')));
          break;
        }
        if (!ACQ[arg] && byId[arg]) {
          if (priceCents(byId[arg]) > 0) { buy(arg); break; }
          acquire(arg);
          acquiredDialog(arg);
        } else startDownload(arg);
        break;
      case 'acq3': acquire3(arg); break;
      case 'n3dl': sound('decide'); n3Download(arg); break;
      case 'dlnow': if (PC_WEB) pcDownload(arg); else startDownload(arg); break;
      case 'shot': sound('banner'); go('shot', arg); break;
      case 'shotgo': sound('cursor'); replaceCurrent('shot', arg); break;
      case 'dlremove': removeDownload(arg); break;
      case 'queue': sound('decide'); go('queue'); break;
      case 'cancel-current': cancelCurrentDownload(); break;
      case 'unqueue':
        for (var qi = 0; qi < QUEUE.length; qi++) if (QUEUE[qi] === arg) { QUEUE.splice(qi, 1); break; }
        sound('back'); route(); break;
      case 'clearhist': HIST = []; save('hist', HIST); sound('back'); route(); break;
      case 'redeem': redeem(); break;
      case 'lang':
        sound('radio');
        setLang(arg);
        save('lang', arg);
        save('plug_lang', arg);
        save('lang_pick', 1);
        if (PLUG) api('/lang?id=' + encodeURIComponent(arg), function () {});
        applyLang();
        route();
        break;
      case 'accent':
        if (ACCENT_COLORS[arg]) { sound('radio'); ACCENT = arg; save('accent', ACCENT); applyAccent(); route(); }
        break;
      case 'show3ds':
        sound('radio'); SHOW3DS = !SHOW3DS; save('show3ds', SHOW3DS); SF.types = {}; route(); break;
      case 'darkmode':
        sound('radio'); DARK_MODE = !DARK_MODE; save('dark_mode', DARK_MODE); applyDarkMode(); route();
        break;
      case 'bgm':
        sound('radio');
        $('loading').style.display = 'block';
        saveBgm(arg, function (ok) {
          $('loading').style.display = 'none';
          if (ok) {
            save('bgm', arg);
            if (PLUG) PLUG.bgm = arg;
            markSelected(el);
            dialog(esc(T('music_saved')), [{ label: T('ok'), primary: true }]);
          } else {
            sound('error');
            dialog(esc(T('music_fail')), [{ label: T('ok'), primary: true }]);
          }
        });
        break;
      case 'help': sound('decide'); go('help'); break;
      case 'manpage': sound('decide'); replaceCurrent('manual', arg); break;
      case 'mantoc': sound('back'); replaceCurrent('manual'); break;
      case 'manual': case 'about': case 'language': case 'myrev': sound('decide'); go(act); break;
      case 'notif': NOTIF_PICK = null; sound('decide'); go('notif'); break;
      case 'sset': sound('decide'); go('settings', arg); break;
      case 'notifpick': sound('radio'); NOTIF_PICK = arg === '1' ? 1 : 0; route(); break;
      case 'notifok':
        NOTIF = NOTIF_PICK === null ? NOTIF : NOTIF_PICK; save('notif', NOTIF); newsBadge(); sound('ok');
        dialog(esc(T('saved_ok')), [{ label: T('ok'), primary: true, fn: function () { back(); } }]);
        break;
      case 'fundsok': sound('decide'); replaceCurrent('funds'); break;
      case 'sfwhat': sfRead(); sound('radio'); SF.what = arg; keepScroll(); break;
      case 'sftype':
        sfRead(); sound('radio');
        if (arg === '*') SF.types = {}; else { SF.types[arg] = !SF.types[arg]; if (sfCount(SF.types) === sfTypes().length) SF.types = {}; }
        keepScroll(); break;
      case 'sfpage': sfRead(); sound('decide'); SF_OPEN[arg] = !SF_OPEN[arg]; keepScroll(); break;
      case 'sfpick':
        sfRead();
        var sfw = String(arg).charAt(0), sfv = String(arg).substr(2), sfo = sfw === 'g' ? 'genres' : 'pubs';
        sound('radio');
        if (sfv === '*') SF[sfo] = {}; else { SF[sfo][sfv] = !SF[sfo][sfv]; if (!SF[sfo][sfv]) delete SF[sfo][sfv]; }
        keepScroll(); break;
      case 'mmset': sound('decide'); MM_SET_OPEN = !MM_SET_OPEN; keepScroll(); break;
      case 'sfresetprice': sfRead(); sound('back'); SF.pmin = 0; SF.pmax = -1; keepScroll(); break;
      case 'sfreset': sound('back'); SF = sfNew(); route(); break;
      case 'sfgo': sfRead(); sfGo(); break;
      case 'sfvideos': sound('decide'); ARCHIVE_QUERY = SF.q; ARCHIVE_SEARCH_PAGE = 1; go('archive'); break;
      default: break;
    }
  }
  // Redraw the page where it is (expanding a list must not jump to the top).
  function keepScroll() { scrollPos[curKey()] = window.pageYOffset; route(); }
  function sfGo() {
    sound('decide');
    if (SF.what === 'vid') { ARCHIVE_QUERY = SF.q; ARCHIVE_SEARCH_PAGE = 1; go('archive'); return; }
    go('sresults');
  }

  function markSelected(el) {
    var act = el.getAttribute('data-act'), all = $('main').getElementsByTagName('a');
    for (var i = 0; i < all.length; i++) if (all[i].getAttribute('data-act') === act) delClass(all[i], 'sel');
    addClass(el, 'sel');
  }

  function toggleWish(id, el) {
    wish[id] = !wish[id];
    if (!wish[id]) delete wish[id];
    save('wish', wish);
    var on = !!wish[id];
    if (wishCan()) revApi(on ? 'wish_put' : 'wish_del', 'id=' + encodeURIComponent(id), function (j) { wishApply(j); }, true);
    sound(on ? 'check' : 'uncheck');
    if (on) addClass(el, 'on'); else delClass(el, 'on');
    el.innerHTML = wishInner(on);
  }

  function redeem() {
    var v = ($('code-in') && $('code-in').value || '').replace(/[\s-]/g, '').toUpperCase();
    for (var i = 0; i < data.items.length; i++) {
      var c = String(data.items[i].code || '').replace(/[\s-]/g, '').toUpperCase();
      if (c && c === v) { sound('ok'); go('title', data.items[i].id); return; }
    }
    if (prepaidCode(v)) return;
    sound('error');
    dialog(esc(T('code_bad')), [{ label: T('ok'), primary: true }]);
  }

  function bindInputs() {
    var ins = document.getElementsByTagName('input');
    for (var ii = 0; ii < ins.length; ii++) {
      if (!ins[ii].getAttribute('data-digits')) continue;
      ins[ii].oninput = ins[ii].onkeyup = ins[ii].onchange = ins[ii].onblur = function () { digitsOnly(this); };
    }
    var sels = document.getElementsByTagName('select');
    for (var si = 0; si < sels.length; si++) {
      sels[si].onchange = function () {
        if (this.getAttribute('data-act') === 'currency') {
          var code = this.value;
          CURRENCY = code;
          save('currency', CURRENCY);
          setBalance();
          sound('decide');
          route();
          return;
        }
        var v = this.getAttribute('data-view');
        if (!v) {
          var tx = this.parentNode && this.parentNode.getElementsByTagName('span')[0];
          if (tx && this.selectedIndex >= 0) tx.innerHTML = esc(this.options[this.selectedIndex].text);
          sound('decide');
          return;
        }
        sound('decide');
        replaceCurrent(v, this.value);
      };
    }
    var archiveSearch = $('archive-search');
    if (archiveSearch) {
      var archiveTimer = null, archiveLast = archiveSearch.value;
      function updateArchiveInput() {
        clearTimeout(archiveTimer);
        archiveTimer = setTimeout(function () {
          if (archiveSearch.value === archiveLast) return;
          archiveLast = archiveSearch.value;
          ARCHIVE_QUERY = archiveLast;
          ARCHIVE_SEARCH_PAGE = 1;
          updateArchiveSearch();
        }, 200);
      }
      archiveSearch.oninput = archiveSearch.onkeyup = archiveSearch.onchange = archiveSearch.onblur = updateArchiveInput;
    }
    var s = $('search-in');
    if (!s) return;
    // the console's keyboard only fills the field when it closes: a changed, non-empty field runs the search
    s.oninput = function () { SF.q = s.value; };
    s.onchange = function () { SF.q = s.value; if (/\S/.test(s.value)) sfGo(); };
    s.onkeyup = function (e) { SF.q = s.value; if ((e || window.event).keyCode === 13 && /\S/.test(s.value)) sfGo(); };
  }

  // ------------------------------------------------------------------ dialog
  function dialog(html, buttons) {
    dialogButtons = buttons || [{ label: T('ok'), primary: true }];
    $('dlg-text').innerHTML = html;
    var h = '';
    for (var i = 0; i < dialogButtons.length; i++) {
      h += '<a href="#" class="dbtn f' + (dialogButtons[i].primary ? ' primary' : '') + '" data-btn="' + i + '">' + esc(dialogButtons[i].label) + '</a>';
    }
    $('dlg-btns').innerHTML = h;
    $('dlg-back').style.display = 'block';
    $('dlg').style.display = 'block';
    dialogOpen = true;
    dialog.prevFocus = document.activeElement;
    var btns = $('dlg-btns').getElementsByTagName('a'), last = btns[btns.length - 1];
    try { last.focus(); } catch (e) {}
    sound('dialog');
  }
  var BANNED = false;
  function closeDialog() {
    if (BANNED) return;
    $('dlg-back').style.display = 'none';
    $('dlg').style.display = 'none';
    dialogOpen = false;
    var p = dialog.prevFocus;
    if (p && p.focus && visible(p)) { try { p.focus(); } catch (e) {} }
  }
  function pressDialogButton(n) {
    var b = dialogButtons[n];
    closeDialog();
    sound(b && b.primary ? 'decide' : 'back');
    if (b && b.fn) b.fn();
  }

  // ------------------------------------------------------------------ input
  document.onclick = function (e) {
    e = e || window.event;
    var el = e.target || e.srcElement;
    while (el && el !== document.body && !(el.className && hasClass(el, 'f'))) el = el.parentNode;
    if (!el || el === document.body) return true;
    if (el.tagName === 'INPUT' || el.tagName === 'SELECT') return true;
    if (dialogOpen && !isInDialog(el)) return false;
    // The buttons are <a href="#">: if an action fails, the click must still not follow the link
    // (that would jump back to eShop Home). The error goes to the log instead.
    try { activate(el); } catch (err) { report('js-error:activate:' + (el.getAttribute('data-act') || '') + ':' + err); }
    return false;
  };
  function isInDialog(el) { while (el) { if (el.id === 'dlg') return true; el = el.parentNode; } return false; }
  function inInput(e) {
    var t = e.target || e.srcElement;
    return t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT');
  }

  // Controller shortcuts, like the original eShop: X = eShop Home, Y = My Menu, + = Balance, - = Search.
  function shortcut(name) {
    if (dialogOpen) return false;
    var id = { x: 'side-home', y: 'side-mymenu', plus: 'side-balance', minus: 'side-search' }[name];
    var el = id && $(id);
    if (!el) return false;
    report('shortcut:' + name, true);
    activate(el);
    return true;
  }
  // Key codes the console's browser may send for the GamePad buttons (and a PC keyboard for testing).
  var KEYS = { 88: 'x', 89: 'y', 80: 'plus', 77: 'minus', 187: 'plus', 107: 'plus', 189: 'minus', 109: 'minus', 171: 'plus', 173: 'minus' };
  var NAV_KEYS = { 13: 1, 37: 1, 38: 1, 39: 1, 40: 1, 8: 1, 27: 1, 9: 1, 16: 1, 17: 1, 18: 1 };
  document.onmousemove = document.ontouchstart = function () { if (parseHash().view === 'shot') shotWake(); };
  document.onkeydown = function (e) {
    e = e || window.event;
    var k = e.keyCode;
    if (inInput(e)) {
      if (k === 13 && (e.target || e.srcElement).tagName === 'SELECT') return true;
      if (k === 13) { (e.target || e.srcElement).blur(); if (parseHash().view === 'code') redeem(); return false; }
      return true;
    }
    if (parseHash().view === 'shot') {
      var hidden = $('viewer') && $('viewer').className === 'vw-hide';
      // D-pad left/right: with the buttons hidden it changes the picture (and they stay hidden);
      // with them shown it only moves the cursor, so you press the arrow buttons with A.
      if ((k === 37 || k === 39) && hidden) {
        var sp = String(parseHash().arg || '').split('|'), sn = (parseInt(sp[1], 10) || 0) + (k === 39 ? 1 : -1), si = byId[sp[0]];
        if (!si || !si.screens || sn < 0 || sn >= si.screens.length) return false;
        shotKeepHidden = true;
        replaceCurrent('shot', sp[0] + '|' + sn);
        sound('cursor');
        return false;
      }
      // Buttons shown: move between them ourselves (the applet's cursor does not jump the
      // whole screen width from the left arrow to the right one).
      if (k >= 37 && k <= 40) {
        shotWake();
        var vp = document.querySelector('#viewer .vw-prev'), vn = document.querySelector('#viewer .vw-next'),
            vc = document.querySelector('#viewer .vw-close'), cur = document.activeElement, to = null;
        if (cur === vp) to = k === 39 ? vn : k === 40 ? vc : null;
        else if (cur === vn) to = k === 37 ? (vp || vc) : k === 40 ? vc : null;
        else if (cur === vc) to = k === 39 ? (vn || vp) : k === 38 ? (vp || vn) : null;
        else to = vc || vp || vn;
        if (to) { try { to.focus(); } catch (e2) {} sound('cursor'); }
        return false;
      }
      if (k !== 8 && k !== 27) shotWake();
      if (k === 8 || k === 27) {
        shotWake(); // B: the first press (buttons hidden) shows them, the next one closes
        if (hidden && !shotBArmed) { shotBArmed = true; return false; }
        shotBArmed = true;
        sound('back');
        back();
        return false;
      }
      return true; // A and the rest keep working (Close, arrows)
    }
    if (KEYS[k] && shortcut(KEYS[k])) return false;
    // B (27) with nothing selected: press the side menu's Back button (not Close: closing has no shortcut)
    if (k === 27 && !dialogOpen && parseHash().view !== 'home') {
      var ae = document.activeElement;
      if (!ae || ae === document.body || !visible(ae)) {
        var sb = $('side-back');
        pressAnim(sb, back);
        return false;
      }
    }
    if (!NAV_KEYS[k]) report('key:' + k, true); // discover the console's codes
    return true;
  };
  // Internet Browser style GamePad object (window.wiiu.gamepad), if the applet has it.
  (function () {
    var gp = null;
    try { gp = window.wiiu && window.wiiu.gamepad; } catch (e) {}
    if (!gp || typeof gp.update !== 'function') return;
    report('gamepad-api', true);
    var BITS = { x: 0x2000, y: 0x1000, plus: 0x08, minus: 0x04 }, prev = 0;
    setInterval(function () {
      try {
        gp.update();
        var h = gp.hold || 0;
        var sx = gp.lStickX || 0, sy = gp.lStickY || 0, rx = gp.rStickX || 0, ry = gp.rStickY || 0;
        if ((sx * sx + sy * sy > 0.09 || rx * rx + ry * ry > 0.09) && parseHash().view === 'shot') shotWake();
        for (var n in BITS) if ((h & BITS[n]) && !(prev & BITS[n])) shortcut(n);
        prev = h;
      } catch (e) {}
    }, 80);
  })();

  // ------------------------------------------------------------------ boot
  function fit() {
    var w = window.innerWidth || 1280;
    if (w < 1270) document.documentElement.style.zoom = (w / 1280).toFixed(4);
  }

  // Opened for one program (Wara Wara Plaza / Miiverse "Nintendo eShop" button, or a game's
  // eShop link): ?scene=detail&dst_title_id=0005000010xxxx00. Like the original StartPageDispatcher:
  // demos map to the full game, system titles just open the top page.
  var JUMP = (function () {
    var q = {}, m = (location.search || '').replace(/^\?/, '').split('&');
    for (var i = 0; i < m.length; i++) {
      var k = m[i].indexOf('=');
      if (k > 0) q[m[i].substr(0, k)] = decodeURIComponent(m[i].substr(k + 1));
    }
    if (q.scene !== 'detail' || !q.dst_title_id) return null;
    var t = String(q.dst_title_id).toLowerCase();
    if (t.indexOf('00050002') === 0) t = '000500001' + t.substring(9, 14) + '00';
    return /^00050000[0-9a-f]{8}$/.test(t) ? t : null;
  })();
  var jumpGiveUp = null;
  function jumpTitle() {
    if (!JUMP) return;
    var id = JUMP, t = TITLES ? titleById[id] : null, i, it;
    if (!t && TITLES === null && !jumpGiveUp) return; // console titles not known yet
    JUMP = null;
    if (t) {
      // a homebrew from the catalog with the same name: its store page (reviews, screenshots...)
      var nm = String(t.name || '').toLowerCase();
      for (i = 0; i < data.items.length; i++) {
        it = data.items[i];
        if (nm && String(it.name || '').toLowerCase() === nm) { go('title', it.id); return; }
      }
      go('game', id);
      return;
    }
    go('home');
    // after the hash change has re-drawn the page (that closes open dialogs)
    setTimeout(function () { dialog(esc(T('jump_none')), [{ label: T('ok'), primary: true }]); }, 300);
  }

  // Global eShop-U content (apps, news and a notice for everyone, whatever store they use), read
  // through the plugin at /__global__/. Skipped when this store is the global site itself.
  function gpath(u) { return typeof u === 'string' && u.charAt(0) === '/' && u.indexOf('/__') !== 0 ? '/__global__' + u : u; }
  var GREV = '', GNOTICE = '', GNOTICE_COLOR = '#e05a00', GNOTICE_LOGO = false, GMAINTENANCE = false, GMAINTENANCE_UNTIL = 0;

  // Ticker of the global notice: the text crosses the bar from left to right in steps
  // (not a smooth scroll), forever.
  var tickX = null, tickTimer = null;
  function ticker() {
    if (tickTimer) return;
    tickTimer = setInterval(function () {
      var t = $('ticker-txt');
      if (!t) { tickX = null; return; }
      var w = t.offsetWidth, box = t.parentNode.offsetWidth;
      if (tickX === null || tickX > box) tickX = -w;
      t.style.left = tickX + 'px';
      tickX += 24;
    }, 220);
  }
  function newsSeen() {
    if (PLUG && GREV) api('/newsseen?rev=' + encodeURIComponent(GREV), function () {});
  }
  function loadGlobal() {
    var x = new XMLHttpRequest();
    try { x.open('GET', '/__global__/global.json?t=' + new Date().getTime(), true); } catch (e) { globalTried = true; startIconShapes(); return; }
    x.onreadystatechange = function () {
      if (x.readyState !== 4) return;
      var g = null;
      if (x.status === 200) { try { g = JSON.parse(x.responseText); } catch (e) {} }
      if (g) giveIconShapes(g.hbas_icons);
      globalTried = true;
      startIconShapes();
      report('global:' + (g ? 'ok' : 'http-' + x.status), true);
      if (g && g.news_rev) { GREV = g.news_rev; newsSeen(); }
      if (g) {
        if (g.exchange_rates && g.exchange_rates.base_code === 'USD' &&
            g.exchange_rates.rates && typeof g.exchange_rates.rates === 'object') {
          FX_CACHE = { rates: g.exchange_rates.rates, updated: String(g.exchange_rates.updated || '') };
          setBalance();
        }
        GNOTICE_COLOR = /^#[0-9a-f]{6}$/i.test(g.notice_color || '') ? g.notice_color : '#e05a00';
        GNOTICE_LOGO = !!g.notice_logo_scroll;
        GMAINTENANCE = !!g.maintenance;
        GMAINTENANCE_UNTIL = Number(g.maintenance_until) || 0;
        route();
      }
      if (g && g.notice && !BANNED) {
        GNOTICE = String(g.notice).replace(/\s*\n\s*/g, '   \u00b7   ');
        if (parseHash().view === 'home') route();
      }
      if (!g || (g.site && data.site === g.site)) return;
      var i, n = 0, items = g.items || [];
      for (i = 0; i < items.length; i++) {
        var src = items[i];
        if (!src || !src.id || byId['g:' + src.id] || byId[src.id]) continue; // the store already has it
        var it = {}, k;
        for (k in src) if (src.hasOwnProperty(k)) it[k] = src[k];
        it.id = 'g:' + src.id;
        it.global = true;
        it.icon = gpath(it.icon); it.banner = gpath(it.banner); it.tile = gpath(it.tile);
        it.icon_s = gpath(it.icon_s); it.banner_s = gpath(it.banner_s); it.tile_s = gpath(it.tile_s);
        if (it.screens) { var sc = []; for (k = 0; k < it.screens.length; k++) sc.push(gpath(it.screens[k])); it.screens = sc; }
        if (it.download) {
          var d = {};
          for (k in it.download) if (it.download.hasOwnProperty(k)) d[k] = it.download[k];
          d.url = gpath(d.url);
          if (d.base) d.base = gpath(d.base);
          it.download = d;
        }
        data.items.push(it);
        byId[it.id] = it;
        n++;
      }
      var gf = g.featured || [];
      data.featured = data.featured || [];
      for (i = gf.length - 1; i >= 0; i--) if (byId['g:' + gf[i]]) data.featured.unshift('g:' + gf[i]);
      var gn = forWiiU(g.news);
      data.news = data.news || [];
      var seenNews = {};
      for (i = 0; i < data.news.length; i++) if (data.news[i]) seenNews[data.news[i].title + '|' + data.news[i].date] = 1;
      for (i = gn.length - 1; i >= 0; i--) { if (gn[i] && !seenNews[gn[i].title + '|' + gn[i].date]) { gn[i].global = true; data.news.unshift(gn[i]); } }
      var v = parseHash().view;
      if ((n || gn.length) && (v === 'home' || v === 'news' || v === 'newsitem' || v === 'title' || v === 'list')) route();
    };
    x.send(null);
  }

  // news can be for 'wiiu' (no field: every older item), '3ds' or 'all'; this store shows Wii U and global ones
  function forWiiU(n) { var o = []; for (var i = 0; n && i < n.length; i++) if (n[i] && n[i].target !== '3ds') o.push(n[i]); return o; }
  function boot(json) {
    data = json || data;
    data.news = forWiiU(data.news);
    data.items = data.items || [];
    for (var i = 0; i < data.items.length; i++) {
      var it = data.items[i];
      if (!it.id) it.id = 'item' + i;
      byId[it.id] = it;
    }
    if (data.title) document.title = data.title;
    setBalance();
    loadRates();
    applyLang();
    route();
    report('render-ok:' + data.items.length);
    loadHbas(function () {
      hbTried = true;
      loadN3(function () {
        var v3 = parseHash().view;
        if (v3 === 'home' || v3 === 'list' || v3 === 'title' || v3 === 'cat' || v3 === 'search' || v3 === 'charts' || v3 === 'mymenu' || v3 === 'downloads') route();
      });
      var v = parseHash().view;
      if (v === 'home' || v === 'list' || v === 'queue' || v === 'title' || v === 'cat' || v === 'dl' || v === 'dlc' || v === 'downloads' || v === 'search' || v === 'charts') route();
    });
    loadGlobal();
    var helloSent = false;
    function hello() {
      if (helloSent) return;
      helloSent = true;
      var x = new XMLHttpRequest();
      try { x.open('GET', '/__eshopu__/hello?v=' + VERSION + '&lang=' + LANGS[LANG].id + ident() + '&t=' + new Date().getTime(), true); } catch (e) { return; }
      x.onreadystatechange = function () {
        if (x.readyState !== 4 || x.status !== 200) return;
        var j = null;
        try { j = JSON.parse(x.responseText); } catch (e) { return; }
        if (!j) return;
        if (j.banned) {
          BANNED = true;
          dialog('<b>' + esc(T('banned_title')) + '</b><br>' + esc(j.reason ? T('banned_reason', j.reason) : T('banned_text')), []);
          return;
        }
        if (j.notice && load('notice_seen', '') !== j.notice && !dialogOpen) {
          save('notice_seen', j.notice);
          dialog('<b>' + esc(T('notice_title')) + '</b><br>' + esc(j.notice).replace(/\n/g, '<br>'));
        }
      };
      x.send(null);
    }
    var tries = 0;
    function lookForPlugin() {
      tries++;
      findPlugin(function (j) {
        PLUG = j && j.v ? j : null;
        if (PLUG) route(); // Re-check the maintenance exception once the console account is known.
        if (PLUG) wishSync();
        var langSynced = false;
        if (!PC_WEB && PLUG && PLUG.lang && hasLang(PLUG.lang)) {
          var prevPlugLang = load('plug_lang', '');
          if (langMigVer !== LANG_MIGRATION_VER || prevPlugLang !== PLUG.lang) {
            langMigVer = LANG_MIGRATION_VER;
            save('plug_lang', PLUG.lang);
            if (LANGS[LANG].id !== PLUG.lang) {
              setLang(PLUG.lang);
              save('lang', PLUG.lang);
              applyLang();
              langSynced = true;
            }
          }
        }
        if (PLUG) newsSeen();
        if (PLUG) loadRates();
        if (PLUG) offerPluginUpdate();
        if (PLUG || tries === 1) report('plugin:' + (PLUG ? JSON.stringify(PLUG) : 'none') + ':try' + tries);
        if (tries === 1 || PLUG) loadMii();
        if (PLUG || tries >= 3) hello();
        findPlugin.quiet = true;
        if (!PLUG) {
          if (tries < 40) setTimeout(lookForPlugin, 3000);
          return;
        }
        TITLES = null;
        var wupItems = false;
        for (var wi = 0; wi < data.items.length; wi++) if (data.items[wi].download && data.items[wi].download.dest === 'wup') wupItems = true;
        if (JUMP || wupItems) loadTitles();
        // a download that was already running (page reloaded)
        api('/status', function (st) {
          if (st && (st.state === 'connect' || st.state === 'download' || st.state === 'verify' || st.state === 'extract')) {
            var id = '';
            for (var k = 0; k < data.items.length; k++) { var dd = data.items[k].download; if (dd && (dd.pkg === st.file || dd.file === st.file)) id = data.items[k].id; }
            CUR = { id: id, state: st.state, got: st.got, total: st.total };
            monitor();
          }
        });
        var v = parseHash().view;
        // Scanning the SD can take several seconds and is only needed by pages
        // that display installed titles or storage/download state.
        if (v === 'downloads' || v === 'dl' || v === 'dlc' || v === 'game' || v === 'mymenu' || v === 'queue' || v === 'dlp') {
          scanSd(function () { refreshIf(['downloads', 'title', 'dlc']); });
        }
        if (langSynced || v === 'settings' || v === 'downloads' || v === 'dl' || v === 'dlc' || v === 'game' || v === 'mymenu' || v === 'queue' || v === 'dlp') route();
      });
    }
    lookForPlugin();
    // no plugin answering after 8 s: the program can't be checked, show the top page + notice
    if (JUMP) setTimeout(function () { if (JUMP && !PLUG) { jumpGiveUp = 1; jumpTitle(); } }, 8000);
  }

  applyLang();
  fit();
  $('loading').style.display = 'block';
  function loadCatalog(attempt) {
    var xhr = new XMLHttpRequest(), settled = false, timer;
    function finish(json, error) {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (!json && attempt < 2) {
        setTimeout(function () { loadCatalog(attempt + 1); }, 700 * (attempt + 1));
        return;
      }
      $('loading').style.display = 'none';
      boot(json);
      if (!json) dialog(esc(T('catalog_fail')), [{ label: T('ok'), primary: true }]);
    }
    timer = setTimeout(function () {
      if (settled) return;
      report('catalog-timeout:try' + (attempt + 1));
      finish(null, 'timeout');
      try { xhr.abort(); } catch (e) {}
    }, 12000);
    xhr.onreadystatechange = function () {
      if (xhr.readyState !== 4 || settled) return;
      if (xhr.status !== 200) {
        report('catalog-http:' + xhr.status + ':try' + (attempt + 1));
        finish(null, 'http');
        return;
      }
      var json = null;
      try { json = JSON.parse(xhr.responseText); } catch (e) { report('catalog-invalid:' + e.message); }
      finish(json, json ? '' : 'invalid');
    };
    try { xhr.open('GET', '/catalog.json?t=' + new Date().getTime(), true); xhr.send(null); }
    catch (e) { report('catalog-request:' + e); finish(null, 'request'); }
  }
  loadCatalog(0);
})();
