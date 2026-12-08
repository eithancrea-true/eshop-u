(function () {
  var body = document.body;
  var redirectForWiiU = body.getAttribute('data-wiiu-redirect') === '1';
  // Clean page URLs (index.html only): eshop-u.surge.sh/title/<id> shows the shop at #title/<id>.
  // Surge serves this page (as 200.html) for any path that is not a file.
  var usePaths = body.getAttribute('data-paths') === '1';
  // The folder the store lives in ('/store'): its pages are /store/title/<id>, /store/search...
  var base = body.getAttribute('data-base') || '';

  function pathToHash() {
    var p = location.pathname || '/';
    if (base && p.indexOf(base) === 0) p = p.substr(base.length) || '/';
    p = p.replace(/\/(index|200|store)\.html$/, '/');
    if (p === '/') return location.hash || '';
    var m = p.match(/^\/([a-z][a-z0-9_-]*)(?:\/(.*))?$/i);
    return m ? '#' + m[1] + (m[2] ? '/' + m[2] : '') : '';
  }
  function hashToPath(h) {
    h = (h || '').replace(/^#/, '');
    return base + (h && h !== 'home' ? '/' + h : '/');
  }

  var ua = navigator.userAgent || '';
  if (redirectForWiiU && /Nintendo\s*WiiU|Nintendo Wii U/i.test(ua)) {
    location.replace('/ninja/wood_index.html' + (location.search || '') + (usePaths ? pathToHash() : (location.hash || '')));
    return;
  }

  var shop = document.getElementById('shop-frame');
  if (shop && !shop.getAttribute('src')) {
    shop.src = '/ninja/wood_index.html?preview=1' + (usePaths ? pathToHash() : '');
  }
  if (usePaths && shop && window.history && history.replaceState) {
    // The shop's own page changes are part of the browser history, so Back/Forward already work;
    // only the address bar is kept in step with the page shown.
    var sync = function () {
      var h;
      try { h = shop.contentWindow.location.hash; } catch (e) { return; }
      var url = hashToPath(h);
      if (location.pathname + location.hash !== url) history.replaceState(null, '', url);
    };
    // Old-style links (/#title/<id>) opened while this page is already open.
    window.addEventListener('hashchange', function () {
      var h = location.hash;
      if (!h || h === '#') return;
      try { shop.contentWindow.location.hash = h; } catch (e) {}
      history.replaceState(null, '', hashToPath(h));
    });
    shop.addEventListener('load', function () {
      try { shop.contentWindow.addEventListener('hashchange', sync); } catch (e) {}
      sync();
    });
  }

  var frame = document.getElementById('frame-wrap');
  function fit() {
    var scale = Math.min(window.innerWidth / 1280, window.innerHeight / 720);
    frame.style.transform = 'translate(-50%, -50%) scale(' + scale + ')';
  }
  window.addEventListener('resize', fit);
  window.addEventListener('orientationchange', fit);
  fit();
}());
