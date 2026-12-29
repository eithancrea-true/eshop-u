// QR codes for the 3DS eShop: "ESHOP://<14 digits>" opens that program's page there (menu > Settings/Other > Scan QR Code).
// Small encoder for that one use: version 2 (25x25), level M, capital letters/digits and " $%*+-./:", up to 38 characters.
(function () {
  var AL = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ $%*+-./:', N = 25, DATA = 28, ECC = 16;
  var EXP = [], LOG = [];
  for (var i = 0, v = 1; i < 255; i++) { EXP[i] = v; LOG[v] = i; v = v & 128 ? (v << 1) ^ 0x11d : v << 1; }
  function mul(a, b) { return a && b ? EXP[(LOG[a] + LOG[b]) % 255] : 0; }

  function codewords(s) {
    var bits = '', i, out = [];
    function put(n, len) { for (var b = len - 1; b >= 0; b--) bits += (n >> b) & 1; }
    put(2, 4); put(s.length, 9);
    for (i = 0; i < s.length; i += 2) {
      if (i + 1 < s.length) put(AL.indexOf(s[i]) * 45 + AL.indexOf(s[i + 1]), 11); else put(AL.indexOf(s[i]), 6);
    }
    bits += '0000'.slice(0, Math.min(4, DATA * 8 - bits.length));
    while (bits.length % 8) bits += '0';
    for (i = 0; i < bits.length; i += 8) out.push(parseInt(bits.substr(i, 8), 2));
    for (i = 0; out.length < DATA; i++) out.push(i % 2 ? 0x11 : 0xec);
    // Reed-Solomon
    var gen = [1], j, rest;
    for (i = 0; i < ECC; i++) {
      var g = gen.concat(0);
      for (j = 0; j < gen.length; j++) g[j + 1] ^= mul(gen[j], EXP[i]);
      gen = g;
    }
    rest = out.concat(Array(ECC).fill(0));
    for (i = 0; i < DATA; i++) { var f = rest[i]; if (f) for (j = 0; j < gen.length; j++) rest[i + j] ^= mul(gen[j], f); }
    return out.concat(rest.slice(DATA));
  }

  var MASK = [
    function (r, c) { return (r + c) % 2 === 0; }, function (r) { return r % 2 === 0; }, function (r, c) { return c % 3 === 0; },
    function (r, c) { return (r + c) % 3 === 0; }, function (r, c) { return ((r >> 1) + Math.floor(c / 3)) % 2 === 0; },
    function (r, c) { return (r * c) % 2 + (r * c) % 3 === 0; }, function (r, c) { return ((r * c) % 2 + (r * c) % 3) % 2 === 0; },
    function (r, c) { return ((r + c) % 2 + (r * c) % 3) % 2 === 0; }];

  function draw(words, mask) {
    var m = [], fixed = [], r, c, i;
    for (r = 0; r < N; r++) { m.push(Array(N).fill(0)); fixed.push(Array(N).fill(0)); }
    function set(r, c, v) { if (r >= 0 && c >= 0 && r < N && c < N) { m[r][c] = v ? 1 : 0; fixed[r][c] = 1; } }
    [[0, 0], [0, N - 7], [N - 7, 0]].forEach(function (p) {          // the three corners
      for (r = -1; r < 8; r++) for (c = -1; c < 8; c++) {
        var d = Math.max(Math.abs(r - 3), Math.abs(c - 3)); set(p[0] + r, p[1] + c, d !== 2 && d < 4);
      }
    });
    for (r = -2; r < 3; r++) for (c = -2; c < 3; c++) set(18 + r, 18 + c, Math.max(Math.abs(r), Math.abs(c)) !== 1);
    for (i = 8; i < N - 8; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); }
    var f = mask, rem = f << 10;                                      // format: level M (00) and the mask
    for (i = 14; i >= 10; i--) if ((rem >> i) & 1) rem ^= 0x537 << (i - 10);
    f = ((f << 10) | rem) ^ 0x5412;
    function bit(i) { return (f >> i) & 1; }
    for (i = 0; i < 6; i++) { set(i, 8, bit(i)); set(8, 5 - i, bit(9 + i)); }
    set(7, 8, bit(6)); set(8, 8, bit(7)); set(8, 7, bit(8));
    for (i = 0; i < 8; i++) set(8, N - 1 - i, bit(i));
    for (i = 8; i < 15; i++) set(N - 15 + i, 8, bit(i));
    set(N - 8, 8, 1);
    var n = 0, up = true;
    for (var col = N - 1; col > 0; col -= 2) {
      if (col === 6) col--;
      for (i = 0; i < N; i++) for (var k = 0; k < 2; k++) {
        r = up ? N - 1 - i : i; c = col - k;
        if (fixed[r][c]) continue;
        var b = n < words.length * 8 ? (words[n >> 3] >> (7 - (n & 7))) & 1 : 0; n++;
        m[r][c] = b ^ (MASK[mask](r, c) ? 1 : 0);
      }
      up = !up;
    }
    return m;
  }

  function penalty(m) {
    var p = 0, dark = 0, r, c;
    for (r = 0; r < N; r++) {
      var row = m[r].join(''), colm = m.map(function (x) { return x[r]; }).join('');
      [row, colm].forEach(function (s) {
        (s.match(/0{5,}|1{5,}/g) || []).forEach(function (x) { p += x.length - 2; });
        for (var at = 0; at < N - 10; at++) { var w = s.substr(at, 11); if (w === '10111010000' || w === '00001011101') p += 40; }
      });
      for (c = 0; c < N; c++) { dark += m[r][c]; if (r && c && m[r][c] === m[r - 1][c] && m[r][c] === m[r][c - 1] && m[r][c] === m[r - 1][c - 1]) p += 3; }
    }
    return p + Math.floor(Math.abs(dark * 20 / (N * N) - 10)) * 10;
  }

  // Rows of 0/1 without the white margin, or null when the text does not fit
  function qr(text) {
    if (text.length > 38 || /[^0-9A-Z $%*+\-./:]/.test(text)) return null;
    var words = codewords(text), best = null, low = Infinity;
    for (var k = 0; k < 8; k++) { var m = draw(words, k), p = penalty(m); if (p < low) { low = p; best = m; } }
    return best;
  }
  function svg(text) {
    var m = qr(text), d = '';
    if (!m) return '';
    m.forEach(function (row, r) { row.forEach(function (v, c) { if (v) d += 'M' + (c + 4) + ' ' + (r + 4) + 'h1v1h-1z'; }); });
    return '<svg viewBox="0 0 33 33" shape-rendering="crispEdges" role="img"><path fill="#fff" d="M0 0h33v33H0z"/><path fill="#000" d="' + d + '"/></svg>';
  }
  var api = { rows: qr, svg: svg };
  if (typeof module === 'object' && module.exports) module.exports = api; else window.EshopQR = api;
}());
