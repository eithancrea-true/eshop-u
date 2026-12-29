// eShop-U card codes: makes a 16-digit code the store accepts as an eShop Card for the chosen amount.
// The store (shop/ninja/js/eshop.js, prepaidCode) hashes the 16 digits and picks the amount from the
// hash, so this page draws random codes until one lands on the amount picked. Balance is simulated.
(function () {
  // Index 0-3 follow the store's hash (h % 4); index 4 is $5: the store gives $5 for codes that start with 0.
  var AMOUNTS = [10, 20, 35, 50, 5];
  var COLORS = [               // band colour, darker shade, logo glow
    ['#ffc61a', '#f0a000', '#fff3a6'],   // $10 yellow
    ['#2f8cff', '#1557d6', '#a9d4ff'],   // $20 blue
    ['#25b866', '#11864a', '#b4f5cf'],   // $35 green
    ['#ef2b2b', '#b5141b', '#ffb3b3'],   // $50 red
    ['#f0706b', '#d0504c', '#ffd0ce']    // $5 paler red
  ];

  // Spanish text for this page; portal.js swaps the [data-t] texts.
  window.PORTAL_ES = {
    nav_home: 'Inicio',
    cg_title: 'Códigos de tarjeta eShop-U',
    cg_lead: 'Elige un monto, voltea la tarjeta y rasca el código. Escríbelo en tu Wii U o en tu 3DS en Añadir fondos > Tarjeta Nintendo eShop. El mismo código sirve en las dos consolas.',
    cg_kind: 'Tarjeta de la tienda',
    cg_for: 'Para la tienda eShop-U de Wii U y 3DS',
    cg_sim: 'Saldo simulado · no es dinero real',
    cg_back_t: 'Cómo usarla',
    cg_b1: 'Abre eShop-U en tu Wii U o 3DS.',
    cg_b2: 'Ve a Añadir fondos > Tarjeta Nintendo eShop.',
    cg_b3: 'Escribe el código de 16 dígitos.',
    cg_scratch: 'Rasca aquí',
    cg_fine: 'Proyecto de fans, sin relación con Nintendo. Wii U y Nintendo 3DS son marcas de Nintendo.',
    cg_tagline: 'Homebrew • Descarga • Juega',
    cg_sys: 'Válida en ambas consolas:',
    cg_f1: 'Añade fondos simulados a tu saldo de eShop-U',
    cg_f2: 'Úsala en homebrew y en tu propio contenido',
    cg_terms_t: 'Condiciones',
    cg_terms: 'Esta tarjeta tiene un saldo simulado solo para la tienda eShop-U. No tiene valor en efectivo, no se puede vender, cambiar ni reembolsar, y no funciona en la Nintendo eShop. Cada código sirve una vez en cada consola.',
    cg_drag: 'Arrastra la tarjeta para girarla.',
    cg_flip: 'Voltear',
    cg_copy: 'Copiar código',
    cg_new: 'Otra tarjeta',
    nav_codes: 'Códigos de tarjeta'
  };
  var MSG = {
    en: { copied: 'Code copied.', nocopy: 'Select the code and copy it by hand.' },
    es: { copied: 'Código copiado.', nocopy: 'Selecciona el código y cópialo a mano.' }
  };
  function msg(k) { return (MSG[document.documentElement.lang] || MSG.en)[k]; }

  // Same hash as the store.
  function amountIndex(code) {
    var h = 5381;
    for (var i = 0; i < code.length; i++) h = ((h * 33) ^ code.charCodeAt(i)) >>> 0;
    return h % 4;
  }
  function randomDigits(n) {
    var out = '', buf = new Uint32Array(n);
    if (window.crypto && crypto.getRandomValues) crypto.getRandomValues(buf);
    else for (var i = 0; i < n; i++) buf[i] = Math.floor(Math.random() * 4294967296);
    for (var j = 0; j < n; j++) out += String(buf[j] % 10);
    return out;
  }
  // Could the number be a real bank card's? The 3DS store refuses those, so such a code is never given.
  function bankLike(c) {
    for (var i = 0, sum = 0; i < 16; i++) { var d = +c.charAt(i) * (i % 2 ? 1 : 2); sum += d > 9 ? d - 9 : d; }
    return sum % 10 === 0;
  }
  function makeCode(idx) {
    for (var tries = 0; tries < 2000; tries++) {
      var c = idx === 4 ? '0' + randomDigits(15) : randomDigits(16);
      if (!bankLike(c) && (idx === 4 || c.charAt(0) !== '0' && amountIndex(c) === idx)) return c;
    }
    return null;
  }
  function pretty(c) { return c.replace(/(\d{4})(?=\d)/g, '$1-'); }

  document.addEventListener('DOMContentLoaded', function () {
    var card = document.getElementById('card'), stage = document.getElementById('stage');
    var front = document.getElementById('front'), value = document.getElementById('value');
    var codeEl = document.getElementById('code'), foil = document.getElementById('foil'), hint = document.getElementById('hint');
    var copyBtn = document.getElementById('copy'), status = document.getElementById('status');
    var amtBtns = document.querySelectorAll('.cg-amt');
    var cur = 1, code = '', revealed = false;

    // ---- turning: drag, or the button; it settles on the nearest side when let go
    var rotY = -18, rotX = 8, dragging = false, lastX = 0, lastY = 0, moved = 0, scratching = false, lastP = null;
    function paint(anim) {
      card.style.transition = anim ? 'transform .6s cubic-bezier(.2,.8,.2,1)' : 'none';
      card.style.transform = 'rotateX(' + rotX + 'deg) rotateY(' + rotY + 'deg)';
    }
    function showingBack() { var a = ((rotY % 360) + 360) % 360; return a > 90 && a < 270; }
    function settle() {
      rotY = Math.round(rotY / 180) * 180;
      rotX = 0;
      paint(true);
    }
    // One set of pointer handlers: on the back, a press on the silver strip scratches; anywhere else turns.
    // (The hidden front face still gets the clicks in some browsers, so the strip is found by position.)
    function onFoil(e) {
      if (!showingBack()) return false;
      var r = foil.getBoundingClientRect();
      return e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
    }
    stage.addEventListener('pointerdown', function (e) {
      try { stage.setPointerCapture(e.pointerId); } catch (err) {}
      if (onFoil(e) && revealed) return;   // the code is out: let the text be selected, don't turn
      if (onFoil(e)) { scratching = true; lastP = null; hint.style.opacity = '0'; scratchTo(point(e)); return; }
      dragging = true; moved = 0; lastX = e.clientX; lastY = e.clientY;
    });
    stage.addEventListener('pointermove', function (e) {
      if (scratching) { scratchTo(point(e)); return; }
      if (!dragging) return;
      var dx = e.clientX - lastX, dy = e.clientY - lastY;
      lastX = e.clientX; lastY = e.clientY; moved += Math.abs(dx) + Math.abs(dy);
      rotY += dx * 0.6;
      rotX = Math.max(-25, Math.min(25, rotX - dy * 0.3));
      paint(false);
    });
    function endDrag() {
      if (scratching) { endScratch(); return; }
      if (!dragging) return; dragging = false; settle();
    }
    stage.addEventListener('pointerup', endDrag);
    stage.addEventListener('pointercancel', endDrag);
    document.getElementById('flip').addEventListener('click', function () {
      rotY = Math.round(rotY / 180) * 180 + 180; rotX = 0; paint(true);
    });

    // ---- scratch-off foil
    var fx = foil.getContext('2d');
    function drawFoil() {
      fx.globalCompositeOperation = 'source-over';
      var g = fx.createLinearGradient(0, 0, foil.width, foil.height);
      g.addColorStop(0, '#c9ccd3'); g.addColorStop(.45, '#eef0f4'); g.addColorStop(.55, '#b9bdc6'); g.addColorStop(1, '#d9dce2');
      fx.fillStyle = g; fx.fillRect(0, 0, foil.width, foil.height);
      fx.fillStyle = 'rgba(255,255,255,.35)';
      for (var i = 0; i < 260; i++) fx.fillRect(Math.random() * foil.width, Math.random() * foil.height, 2, 2);
      foil.style.opacity = '1';
      foil.style.pointerEvents = 'auto';
      hint.style.opacity = '1';
    }
    function point(e) {
      var r = foil.getBoundingClientRect();
      // the back face is mirrored while the card turns; use the canvas box as drawn
      return { x: (e.clientX - r.left) / r.width * foil.width, y: (e.clientY - r.top) / r.height * foil.height };
    }
    function scratchTo(p) {
      fx.globalCompositeOperation = 'destination-out';
      fx.lineWidth = 34; fx.lineCap = 'round'; fx.lineJoin = 'round';
      fx.beginPath();
      fx.moveTo(lastP ? lastP.x : p.x, lastP ? lastP.y : p.y);
      fx.lineTo(p.x, p.y);
      fx.stroke();
      lastP = p;
    }
    function cleared() {
      var d = fx.getImageData(0, 0, foil.width, foil.height).data, clear = 0, n = 0;
      for (var i = 3; i < d.length; i += 64) { n++; if (d[i] < 40) clear++; }
      return clear / n;
    }
    function reveal() {
      if (revealed) return;
      revealed = true;
      foil.style.opacity = '0';
      foil.style.pointerEvents = 'none';
      hint.style.opacity = '0';
      copyBtn.disabled = false;
    }
    function endScratch() { scratching = false; lastP = null; if (cleared() > 0.55) reveal(); }

    copyBtn.addEventListener('click', function () {
      if (!revealed) return;
      function done(ok) { status.textContent = msg(ok ? 'copied' : 'nocopy'); }
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(code).then(function () { done(true); }, function () { done(false); });
      else {
        try {
          var t = document.createElement('textarea'); t.value = code; document.body.appendChild(t); t.select();
          done(document.execCommand('copy')); document.body.removeChild(t);
        } catch (err) { done(false); }
      }
    });

    // ---- a new card for the chosen amount
    function newCard(idx) {
      cur = idx;
      for (var i = 0; i < amtBtns.length; i++) {
        var on = +amtBtns[i].getAttribute('data-i') === idx;
        amtBtns[i].className = 'cg-amt' + (on ? ' on' : '');
        amtBtns[i].setAttribute('aria-checked', on ? 'true' : 'false');
      }
      code = makeCode(idx) || '';
      codeEl.textContent = pretty(code);
      document.getElementById('serial').textContent = 'No. ' + randomDigits(7);
      var bn = randomDigits(12), bars = '', w;
      for (var b = 0; b < 46; b++) { w = 1 + (+bn.charAt(b % 12) + b) % 3; bars += '<i style="width:' + w + 'px;margin-right:' + (1 + (b * 7) % 3) + 'px"></i>'; }
      document.getElementById('bars').innerHTML = bars;
      document.getElementById('barnum').textContent = bn.charAt(0) + ' ' + bn.substr(1, 5) + ' ' + bn.substr(6, 5) + ' ' + bn.charAt(11);
      value.textContent = '$' + AMOUNTS[idx];
      card.style.setProperty('--cg-a', COLORS[idx][0]);
      card.style.setProperty('--cg-edge', COLORS[idx][1]);
      card.style.setProperty('--cg-glow', COLORS[idx][2]);
      // the bag starts small on $5 and grows a little with each amount, up to $50
      card.style.setProperty('--cg-s', ({5: .62, 10: .72, 20: .82, 35: .92, 50: 1})[AMOUNTS[idx]]);
      revealed = false; copyBtn.disabled = true; status.textContent = '';
      drawFoil();
      rotY = -18; rotX = 8; paint(true);
    }
    for (var k = 0; k < amtBtns.length; k++) amtBtns[k].addEventListener('click', function () { newCard(+this.getAttribute('data-i')); });
    document.getElementById('again').addEventListener('click', function () { newCard(cur); });
    newCard(1);

    // ---- left alone, the card turns slowly by itself (not while the pointer is over it or just after use)
    var lastUse = performance.now(), hovering = false, lastT = 0;
    var calm = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
    function used() { lastUse = performance.now(); }
    stage.addEventListener('pointerenter', function (e) { if (e.pointerType === 'mouse') hovering = true; });
    stage.addEventListener('pointerleave', function () { hovering = false; used(); });
    ['pointerdown', 'pointermove'].forEach(function (t) { stage.addEventListener(t, function () { if (dragging || scratching) used(); }); });
    document.querySelector('.cg-actions').addEventListener('click', used);
    document.querySelector('.cg-amounts').addEventListener('click', used);
    function spin(t) {
      var dt = lastT ? Math.min(t - lastT, 250) : 0; lastT = t;
      if (!calm && !dragging && !scratching && !hovering && t - lastUse > 3000) {
        rotY += dt * 0.02;                      // 20 degrees a second
        rotX += (0 - rotX) * Math.min(1, dt * 0.004);
        rotY %= 360;
        paint(false);
      }
      requestAnimationFrame(spin);
    }
    requestAnimationFrame(spin);
  });
}());
