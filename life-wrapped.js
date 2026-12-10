/* Tota Wrapped — the year-ahead reading as a vertical, snap-scrolling feed of cards.
 *
 *   var feed = TotaWrapped.mount(rootEl, data, { mode: 'full' | 'preview', onUnlock: fn, appendix: [nodes] });
 *   feed.setActive(true | false); feed.openMonth(5); feed.destroy();
 *
 * `data` is `wrapped` (full) or `wrapped_preview` (preview) from contract v1. Cards whose data is
 * missing are skipped. Cards are designed on a 400 × 711 canvas and scale with container units
 * (life-wrapped.css). The real solar system comes from TotaSky (life-wrapped-sky.js). Sprites in
 * assets/wrapped/<id>.webp are used when present; until then each one draws a placeholder.
 */
(function () {
  'use strict';

  var INK = '#161513', CREAM = '#F5F1E6', MATCHA = '#9CE68A', PERSIMMON = '#FF4D24';
  var LIME = MATCHA;
  var MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  var WORDS = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];
  var VERDICT = {
    good: { label: 'Good', bg: '#DDF4D4', bar: MATCHA, h: 100, tile: 'Good. Move.' },
    careful: { label: 'Careful', bg: '#FCE0D7', bar: PERSIMMON, h: 39, tile: 'Careful. Wait.' },
    steady: { label: 'Steady', bg: '#EFEADF', bar: '#FFFFFF', h: 67, tile: 'Steady. Carry on.' },
  };
  var PLAY_URL = 'https://play.google.com/store/apps/details?id=app.asktota';
  var BASE = (function () {
    var src = document.currentScript && document.currentScript.src;
    return src ? src.replace(/[^/]*$/, '') : '';
  }());
  var REDUCED = Boolean(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  var DAY = 86400000;
  // Highlight, body and shadow tones for the placeholder spheres (and the canvas fallback).
  var BODY = {
    sun: ['#FFF1C2', '#FFB347', '#E8541C'],
    mercury: ['#EFE9DD', '#A9A193', '#5A544A'],
    venus: ['#FFF4D8', '#E9CB8E', '#A57A3F'],
    earth: ['#E2F1FF', '#7FA6E6', '#2B3F7E'],
    moon: ['#FBF7EE', '#CFC8B8', '#77715F'],
    mars: ['#FFC2A3', '#FF6A2E', '#8E2A0A'],
    jupiter: ['#FFF0D6', '#DDB487', '#8F6140'],
    saturn: ['#FFF4D6', '#E6CA8C', '#9C7C47'],
    uranus: ['#EBFFFC', '#9CD9D2', '#46807B'],
    neptune: ['#E1E6FF', '#7B8BEF', '#2F3A86'],
  };
  var SIZE = { Sun: 15, Mercury: 3.2, Venus: 4.8, Earth: 5, Mars: 4, Jupiter: 10.5, Saturn: 9, Moon: 1.8 };
  var PERIOD = { Mercury: 87.969, Venus: 224.701, Earth: 365.256, Mars: 686.98, Jupiter: 4332.59, Saturn: 10759.22 };
  var SYSTEM = ['Mercury', 'Venus', 'Earth', 'Mars', 'Jupiter', 'Saturn'];
  var HABIT_SPRITE = { saturday: 'diya', thursday: 'habit-thursday', mercury: 'habit-mercury', eclipse: 'habit-eclipse' };

  /* ── Small helpers ──────────────────────────────────────────────────────── */
  function esc(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, function (c) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c];
    });
  }
  function list(value) { return Array.isArray(value) ? value.filter(Boolean) : []; }
  function parts(iso) {
    var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || ''));
    return m ? { y: Number(m[1]), m: Number(m[2]), d: Number(m[3]) } : null;
  }
  function utc(iso) { var p = parts(iso); return p ? new Date(Date.UTC(p.y, p.m - 1, p.d, 12)) : null; }
  function mon(m) { return MONTHS[m - 1].slice(0, 3); }
  function shortDate(iso) { var p = parts(iso); return p ? p.d + ' ' + mon(p.m) : ''; }
  function longDate(iso, withYear) { var p = parts(iso); return p ? p.d + ' ' + MONTHS[p.m - 1] + (withYear ? ' ' + p.y : '') : ''; }
  function rangeShort(a, b) {
    var p = parts(a), q = parts(b);
    if (!p) return '';
    if (!q) return shortDate(a);
    return p.m === q.m && p.y === q.y ? p.d + ' → ' + shortDate(b) : shortDate(a) + ' → ' + shortDate(b);
  }
  function rangeLong(a, b) {
    var p = parts(a), q = parts(b);
    if (!p) return '';
    if (!q) return longDate(a);
    return p.m === q.m && p.y === q.y ? p.d + ' to ' + longDate(b) : longDate(a) + ' to ' + longDate(b);
  }
  function word(n) { return WORDS[n] || String(n); }
  function cap(s) { s = String(s || ''); return s.charAt(0).toUpperCase() + s.slice(1); }
  function verdictOf(v) { return VERDICT[v] ? v : 'steady'; }
  function yearFraction(iso, year) {
    var d = utc(iso); if (!d) return null;
    var start = Date.UTC(year, 0, 1), end = Date.UTC(year + 1, 0, 1);
    return Math.max(0, Math.min(1, (d.getTime() - start) / (end - start)));
  }
  var uidCount = 0;
  function uid(prefix) { uidCount += 1; return prefix + uidCount; }
  function mulberry(seed) {
    return function () {
      seed |= 0; seed = seed + 0x6D2B79F5 | 0;
      var t = Math.imul(seed ^ seed >>> 15, 1 | seed);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }

  /* ── Sprites: use assets/wrapped/<id>.webp when it exists, else a drawn placeholder ── */
  var spriteCache = {};
  function loadSprite(id) {
    if (!spriteCache[id]) {
      spriteCache[id] = new Promise(function (resolve) {
        var img = new Image();
        img.decoding = 'async';
        img.onload = function () { resolve(img.naturalWidth ? img : null); };
        img.onerror = function () { resolve(null); };
        img.src = BASE + 'assets/wrapped/' + id + '.webp';
      });
    }
    return spriteCache[id];
  }
  function sphereStyle(id) {
    var c = BODY[id] || BODY.moon;
    return '--c1:' + c[0] + ';--c2:' + c[1] + ';--c3:' + c[2];
  }
  function saturnSvg() {
    var g = uid('twsat'), cb = uid('twsb'), cf = uid('twsf');
    var rings = function (clip) {
      return '<g clip-path="url(#' + clip + ')" fill="none">' +
        '<ellipse cx="100" cy="100" rx="94" ry="25" stroke="#E9D7A6" stroke-width="9" opacity=".95"/>' +
        '<ellipse cx="100" cy="100" rx="80" ry="21" stroke="#C7A467" stroke-width="7"/>' +
        '<ellipse cx="100" cy="100" rx="69" ry="18" stroke="#F3E5C2" stroke-width="3" opacity=".8"/></g>';
    };
    return '<svg class="tw-ph-svg" viewBox="0 0 200 200" aria-hidden="true">' +
      '<defs><radialGradient id="' + g + '" cx="36%" cy="32%" r="75%"><stop offset="0" stop-color="#FFF4D6"/><stop offset=".55" stop-color="#E6CA8C"/><stop offset="1" stop-color="#8E6E3C"/></radialGradient>' +
      '<clipPath id="' + cb + '"><rect x="0" y="0" width="200" height="100"/></clipPath><clipPath id="' + cf + '"><rect x="0" y="100" width="200" height="100"/></clipPath></defs>' +
      '<g transform="rotate(-16 100 100)">' + rings(cb) +
      '<circle cx="100" cy="100" r="47" fill="url(#' + g + ')"/>' +
      '<path d="M57 88 Q100 80 143 88 M55 104 Q100 97 145 104 M60 118 Q100 112 140 118" stroke="#B08A52" stroke-width="3" fill="none" opacity=".45"/>' +
      rings(cf) + '</g></svg>';
  }
  function wheelSvg() {
    var s = '<svg class="tw-ph-svg" viewBox="0 0 200 200" aria-hidden="true" fill="none" stroke="currentColor">';
    s += '<circle cx="100" cy="100" r="96" stroke-width="3"/><circle cx="100" cy="100" r="88" stroke-width="1.5"/><circle cx="100" cy="100" r="80" stroke-width="3"/>';
    for (var i = 0; i < 48; i++) {
      var a = i * Math.PI / 24;
      s += '<circle cx="' + (100 + 92 * Math.cos(a)).toFixed(1) + '" cy="' + (100 + 92 * Math.sin(a)).toFixed(1) + '" r="1.3" fill="currentColor" stroke="none"/>';
    }
    for (var k = 0; k < 16; k++) {
      var b = k * Math.PI / 8, thick = k % 2 === 0;
      var x1 = 100 + 20 * Math.cos(b), y1 = 100 + 20 * Math.sin(b), x2 = 100 + 80 * Math.cos(b), y2 = 100 + 80 * Math.sin(b);
      s += '<line x1="' + x1.toFixed(1) + '" y1="' + y1.toFixed(1) + '" x2="' + x2.toFixed(1) + '" y2="' + y2.toFixed(1) + '" stroke-width="' + (thick ? 5 : 1.6) + '"/>';
      if (thick) s += '<circle cx="' + (100 + 52 * Math.cos(b)).toFixed(1) + '" cy="' + (100 + 52 * Math.sin(b)).toFixed(1) + '" r="7" stroke-width="2"/>';
    }
    s += '<circle cx="100" cy="100" r="20" stroke-width="3"/><circle cx="100" cy="100" r="12" stroke-width="1.5"/>';
    for (var p = 0; p < 8; p++) {
      var c = p * Math.PI / 4 + Math.PI / 8;
      s += '<ellipse cx="' + (100 + 15.5 * Math.cos(c)).toFixed(1) + '" cy="' + (100 + 15.5 * Math.sin(c)).toFixed(1) + '" rx="3.2" ry="1.6" transform="rotate(' + (c * 180 / Math.PI).toFixed(0) + ' ' + (100 + 15.5 * Math.cos(c)).toFixed(1) + ' ' + (100 + 15.5 * Math.sin(c)).toFixed(1) + ')" stroke-width="1.2"/>';
    }
    return s + '<circle cx="100" cy="100" r="4" fill="currentColor" stroke="none"/></svg>';
  }
  var OBJECTS = {
    diya: '<path d="M10 56c8 22 72 22 80 0z" fill="#D49A3A"/><path d="M10 56c8 22 72 22 80 0" fill="none" stroke="#15120E" stroke-width="2.4"/><ellipse cx="50" cy="56" rx="40" ry="8" fill="#F0C060" stroke="#15120E" stroke-width="2.4"/><ellipse cx="50" cy="56" rx="31" ry="4.6" fill="#7A5220"/><path d="M38 84h24l4 6H34z" fill="#D49A3A" stroke="#15120E" stroke-width="2.4" stroke-linejoin="round"/><path d="M50 51c-7-9-4-19 1-31 6 11 9 22 0 31z" fill="#FF5A1F" stroke="#15120E" stroke-width="2"/><path d="M50 47c-3-5-2-10 1-16 3 6 3 11-1 16z" fill="#FFE27A"/>',
    'habit-thursday': '<rect x="12" y="44" width="76" height="44" rx="4" fill="#F5C842" stroke="#15120E" stroke-width="2.4" transform="rotate(-6 50 66)"/><path d="M18 60l66-7M20 72l66-7" stroke="#C9971C" stroke-width="2" transform="rotate(-6 50 66)"/><g transform="translate(50 40)"><g fill="#FF8A1F" stroke="#15120E" stroke-width="1.8">' +
      (function () { var s = ''; for (var i = 0; i < 12; i++) s += '<ellipse cx="0" cy="-17" rx="7" ry="11" transform="rotate(' + i * 30 + ')"/>'; return s; }()) +
      '</g><g fill="#FFB23E">' + (function () { var s = ''; for (var i = 0; i < 10; i++) s += '<ellipse cx="0" cy="-9" rx="5" ry="8" transform="rotate(' + (i * 36 + 18) + ')"/>'; return s; }()) + '</g><circle r="6" fill="#C8461A" stroke="#15120E" stroke-width="1.8"/></g>',
    'habit-mercury': '<rect x="12" y="22" width="48" height="62" rx="4" fill="#F2EDE0" stroke="#15120E" stroke-width="2.4" transform="rotate(-8 36 53)"/><path d="M22 38h28M22 48h28M22 58h20" stroke="#15120E" stroke-width="2" transform="rotate(-8 36 53)"/><rect x="58" y="30" width="30" height="56" rx="6" fill="#15120E"/><rect x="62" y="37" width="22" height="40" rx="2" fill="#C8F53C"/><path d="M66 47h14M66 54h10M66 61h12" stroke="#15120E" stroke-width="2"/>',
    'habit-eclipse': '<rect x="24" y="10" width="52" height="82" rx="3" fill="#6B5A8E" stroke="#15120E" stroke-width="2.4"/><rect x="31" y="18" width="38" height="30" rx="2" fill="none" stroke="#15120E" stroke-width="2"/><rect x="31" y="54" width="38" height="30" rx="2" fill="none" stroke="#15120E" stroke-width="2"/><circle cx="65" cy="52" r="3.4" fill="#F0C060" stroke="#15120E" stroke-width="1.6"/><path d="M12 92h76" stroke="#15120E" stroke-width="2.4"/><circle cx="84" cy="18" r="8" fill="#15120E"/><circle cx="87" cy="16" r="7" fill="#B7A4FF"/>',
    'area-work': '<rect x="12" y="32" width="76" height="52" rx="8" fill="#F2EDE0"/><path d="M36 32v-8a5 5 0 0 1 5-5h18a5 5 0 0 1 5 5v8" fill="none" stroke="#F2EDE0" stroke-width="5"/><rect x="12" y="50" width="76" height="8" fill="#C8F53C"/><rect x="44" y="46" width="12" height="16" rx="2" fill="#15120E"/>',
    'area-money': '<ellipse cx="38" cy="78" rx="26" ry="9" fill="#C8F53C"/><rect x="12" y="62" width="52" height="16" fill="#C8F53C"/><ellipse cx="38" cy="62" rx="26" ry="9" fill="#E6FF8A" stroke="#15120E" stroke-width="2"/><ellipse cx="62" cy="52" rx="26" ry="9" fill="#F2EDE0"/><rect x="36" y="30" width="52" height="22" fill="#F2EDE0"/><ellipse cx="62" cy="30" rx="26" ry="9" fill="#FFFFFF" stroke="#15120E" stroke-width="2"/><path d="M36 41h52" stroke="#15120E" stroke-width="2" opacity=".35"/>',
    'area-love': '<path d="M50 86C22 66 10 52 10 36a18 18 0 0 1 40-6 18 18 0 0 1 40 6c0 16-12 30-40 50z" fill="#FF5A1F"/><path d="M28 34a9 9 0 0 1 12-4" stroke="#F2EDE0" stroke-width="4" fill="none" stroke-linecap="round"/>',
    'area-home': '<path d="M14 50 50 18l36 32" fill="none" stroke="#F2EDE0" stroke-width="6" stroke-linejoin="round" stroke-linecap="round"/><path d="M24 46v40h52V46L50 24z" fill="#F2EDE0"/><rect x="42" y="60" width="16" height="26" rx="2" fill="#C8F53C"/><rect x="62" y="22" width="9" height="16" fill="#F2EDE0"/>',
    'area-energy': '<rect x="10" y="32" width="72" height="40" rx="8" fill="none" stroke="#F2EDE0" stroke-width="5"/><rect x="84" y="44" width="7" height="16" rx="2" fill="#F2EDE0"/><rect x="18" y="40" width="22" height="24" rx="3" fill="#FF5A1F"/><path d="M58 36 47 54h11l-6 14 16-20H57l6-12z" fill="#C8F53C"/>',
    'eclipse-solar': '', 'eclipse-lunar': '',
  };
  function placeholder(id) {
    if (id === 'saturn') return saturnSvg();
    if (id === 'wheel') return wheelSvg();
    if (BODY[id]) return '<span class="tw-ph-sphere tw-ph-' + id + '" style="' + sphereStyle(id) + '"></span>';
    if (OBJECTS[id]) return '<svg class="tw-ph-svg" viewBox="0 0 100 100" aria-hidden="true">' + OBJECTS[id] + '</svg>';
    return '';
  }
  function sprite(id, extra) {
    return '<span class="tw-sprite tw-sp-' + esc(id) + (extra ? ' ' + extra : '') + '" data-sprite="' + esc(id) + '" aria-hidden="true">' + placeholder(id) + '</span>';
  }
  function hydrateSprites(scope) {
    Array.prototype.forEach.call(scope.querySelectorAll('[data-sprite]:not([data-hydrated])'), function (node) {
      node.setAttribute('data-hydrated', '1');
      var id = node.getAttribute('data-sprite');
      loadSprite(id).then(function (img) {
        if (!img || !node.isConnected) return;
        var el = document.createElement('img');
        el.src = img.src; el.alt = ''; el.decoding = 'async'; el.className = 'tw-sprite-img';
        node.appendChild(el);
        node.classList.add('has-img');
      });
    });
  }

  /* ── The real solar system: log-scaled radii, true angles, tilted plane ──── */
  var LOG_A = 0.3, LOG_MAX = Math.log(1 + 9.6 / LOG_A);
  function radial(r) { return Math.log(1 + r / LOG_A) / LOG_MAX; }
  function project(x, y, v) {
    var a = Math.atan2(y, x) + v.phi, rr = radial(Math.sqrt(x * x + y * y)) * v.R, sy = -Math.sin(a);
    return { x: v.cx + rr * Math.cos(a), y: v.cy + rr * sy * v.squash, depth: sy };
  }
  function orbitSamples(name, center) {
    var points = [], period = PERIOD[name], n = name === 'Mercury' ? 72 : 120;
    for (var k = 0; k <= n; k++) {
      var h = window.TotaSky.helio(name, new Date(center.getTime() + (k / n - 0.5) * period * DAY));
      points.push([h.x, h.y]);
    }
    return points;
  }
  function bodyPositions(date) {
    var out = {}, Sky = window.TotaSky;
    SYSTEM.forEach(function (name) { var h = Sky.helio(name, date); out[name] = [h.x, h.y]; });
    var moon = Sky.moonLon(date) * Math.PI / 180, earth = out.Earth;
    out.Moon = { earth: earth, angle: moon };
    return out;
  }

  function SkyScene(card, opts) {
    this.card = card;
    this.opts = opts;
    this.base = opts.date;
    this.date = new Date(opts.date.getTime());
    this.phi = opts.phi;
    this.px = 0; this.py = 0; this.tx = 0; this.ty = 0;
    this.running = false; this.visible = false; this.active = false;
    this.sprites = {};
    this.orbits = {};
    var self = this;
    SYSTEM.forEach(function (name) { self.orbits[name] = orbitSamples(name, opts.date); });
    var rand = mulberry(opts.seed || 7);
    this.stars = [];
    for (var i = 0; i < 110; i++) this.stars.push([rand(), rand(), 0.3 + rand() * 0.9, 0.12 + rand() * 0.5]);
    ['sun', 'mercury', 'venus', 'earth', 'moon', 'mars', 'jupiter', 'saturn'].forEach(function (id) {
      loadSprite(id).then(function (img) { if (img) { self.sprites[id] = img; self.draw(); } });
    });
    this.back = card.querySelector('.tw-sky-back');
    this.front = card.querySelector('.tw-sky-front');
    this.label = card.querySelector('[data-sky-date]');
    this.frame = 0; this.last = 0;
    this.loop = this.loop.bind(this);
    this.resize = this.resize.bind(this);
    if (window.ResizeObserver) { this.ro = new ResizeObserver(this.resize); this.ro.observe(card); }
    this.onMove = function (event) {
      var r = card.getBoundingClientRect();
      self.px = ((event.clientX - r.left) / r.width - 0.5) * 2;
      self.py = ((event.clientY - r.top) / r.height - 0.5) * 2;
      if (!self.running) self.draw();
    };
    this.onLeave = function () { self.px = 0; self.py = 0; };
    if (!REDUCED) { card.addEventListener('pointermove', this.onMove); card.addEventListener('pointerleave', this.onLeave); }
    this.resize();
  }
  SkyScene.prototype.view = function (scope, w, h) {
    var opts = this.opts, anchor = scope.querySelector('.tw-sky-anchor');
    var host = scope.getBoundingClientRect(), a = anchor ? anchor.getBoundingClientRect() : null;
    var ax = a ? a.left - host.left : 0, ay = a ? a.top - host.top : 0, aw = a ? a.width : w, ah = a ? a.height : h;
    var u = Math.min(w / 400, h / 711), squash = opts.squash + this.ty * 0.05, cx, cy, R;
    if (opts.below) {
      // Cover: the far edge of the plane rises behind the numeral; the near edge stops above the note.
      var b = scope.querySelector(opts.below), bt = b ? b.getBoundingClientRect().top - host.top : h;
      var top = ay + ah - opts.overlap * u, bottom = bt - opts.gap * u, half = (bottom - top) / 2;
      R = Math.max(70 * u, Math.min(opts.maxR * u, half / squash));
      // On tall screens there is room to tip the plane toward the reader instead of leaving a gap.
      if (R >= opts.maxR * u) squash = Math.min(opts.maxSquash || squash, half / R);
      cx = w / 2;
      cy = top + R * squash;
    } else {
      R = Math.min(aw * opts.r, (ah / 2 - 16 * u) / squash);
      cx = ax + aw / 2;
      cy = ay + ah * opts.cy;
    }
    return { cx: cx + this.tx * 8 * u, cy: cy + this.ty * 5 * u, R: R, phi: this.phi + this.tx * 0.12, squash: squash, u: u * (opts.scale || 1),
      block: opts.below && a ? { x: ax, y: ay, w: aw, h: ah } : null };
  };
  SkyScene.prototype.resize = function () {
    var w = this.card.clientWidth, h = this.card.clientHeight;
    if (!w || !h) return;
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    [this.back, this.front].forEach(function (canvas) {
      canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
    });
    this.dpr = dpr;
    this.draw();
  };
  SkyScene.prototype.draw = function () {
    var w = this.card.clientWidth, h = this.card.clientHeight;
    if (!w || !h || !this.dpr) return;
    this.paint(this.back, this.front, this.card, w, h, this.dpr);
  };
  SkyScene.prototype.paint = function (backCanvas, frontCanvas, scope, w, h, dpr) {
    var v = this.view(scope, w, h), opts = this.opts, self = this;
    var back = backCanvas.getContext('2d'), front = frontCanvas.getContext('2d');
    [back, front].forEach(function (ctx) { ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, w, h); });
    // Stars: static, seeded, drawn only on the back layer.
    this.stars.forEach(function (s) {
      back.globalAlpha = s[3];
      back.fillStyle = CREAM;
      back.beginPath(); back.arc(s[0] * w, s[1] * h, s[2] * v.u, 0, Math.PI * 2); back.fill();
    });
    back.globalAlpha = 1;
    var highlight = opts.highlight || [];
    var dim = highlight.length ? 0.42 : 1;
    // Orbits, split into far (behind the numeral) and near (in front) halves.
    SYSTEM.forEach(function (name) {
      var pts = self.orbits[name].map(function (p) { return project(p[0], p[1], v); });
      var lit = highlight.indexOf(name) !== -1;
      for (var i = 1; i < pts.length; i++) {
        var a = pts[i - 1], b = pts[i], near = a.depth + b.depth > 0;
        var ctx = near ? front : back;
        ctx.strokeStyle = lit ? 'rgba(156,230,138,.6)' : 'rgba(245,241,230,' + (near ? 0.3 : 0.17) * (highlight.length && !lit ? 0.8 : 1) + ')';
        ctx.lineWidth = (lit ? 1.4 : 1) * Math.max(0.75, v.u);
        ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
      }
    });
    var pos = bodyPositions(this.date);
    var bodies = [];
    SYSTEM.forEach(function (name) {
      var p = project(pos[name][0], pos[name][1], v);
      bodies.push({ name: name, x: p.x, y: p.y, depth: p.depth });
    });
    var earth = bodies[2];
    var ma = pos.Moon.angle + v.phi, mr = SIZE.Earth * v.u * 3.2;
    bodies.push({ name: 'Moon', x: earth.x + Math.cos(ma) * mr, y: earth.y - Math.sin(ma) * mr * v.squash * 1.6, depth: earth.depth - Math.sin(ma) * 0.01 });
    bodies.push({ name: 'Sun', x: v.cx, y: v.cy, depth: 0.0001 });
    bodies.sort(function (a, b) { return a.depth - b.depth; });
    var placed = bodies.map(function (b) {
      var r = SIZE[b.name] * v.u * (b.name === 'Saturn' ? 2.2 : 1.15) * (highlight.indexOf(b.name) !== -1 ? 1.55 : 1) * (1 + 0.16 * b.depth);
      return { x: b.x - r, y: b.y - r * (b.name === 'Saturn' ? 0.6 : 1), w: r * 2, h: r * (b.name === 'Saturn' ? 1.2 : 2) };
    });
    if (v.block) placed.push(v.block);
    function free(r) {
      return r.x > 2 && r.x + r.w < w - 2 && placed.every(function (p) { return r.x > p.x + p.w || r.x + r.w < p.x || r.y > p.y + p.h || r.y + r.h < p.y; });
    }
    bodies.forEach(function (b) {
      var ctx = b.depth > 0 ? front : back;
      var lit = highlight.indexOf(b.name) !== -1;
      var scale = (1 + 0.16 * b.depth) * v.u * (lit ? 1.55 : 1);
      ctx.globalAlpha = lit || b.name === 'Sun' ? 1 : dim;
      self.body(ctx, b.name, b.x, b.y, SIZE[b.name] * scale, v);
      ctx.globalAlpha = 1;
      if (opts.labels && b.name !== 'Moon' && b.name !== 'Sun' && (lit || !highlight.length)) {
        var fs = (lit ? 10 : 8.4) * v.u;
        ctx.font = '500 ' + fs.toFixed(2) + 'px "DM Mono", ui-monospace, monospace';
        ctx.fillStyle = lit ? LIME : 'rgba(242,237,224,.66)';
        ctx.textBaseline = 'middle';
        var text = (b.name === 'Earth' && opts.earthLabel ? opts.earthLabel : b.name).toUpperCase();
        if ('letterSpacing' in ctx) ctx.letterSpacing = (0.08 * fs).toFixed(2) + 'px';
        var tw = ctx.measureText(text).width, off = SIZE[b.name] * scale + 4 * v.u;
        var right = { x: b.x + off, y: b.y - fs * 0.6, w: tw, h: fs * 1.2 }, left = { x: b.x - off - tw, y: right.y, w: tw, h: right.h };
        var mine = placed.filter(function (p) { return Math.abs(p.x + p.w / 2 - b.x) < 0.5 && Math.abs(p.y + p.h / 2 - b.y) < 0.5; })[0];
        if (mine) placed.splice(placed.indexOf(mine), 1);
        var spot = free(right) ? right : free(left) ? left : null;
        if (mine) placed.push(mine);
        if (spot) {
          placed.push(spot);
          front.font = ctx.font; front.fillStyle = ctx.fillStyle; front.textBaseline = 'middle';
          if ('letterSpacing' in front) front.letterSpacing = ctx.letterSpacing;
          front.fillText(text, spot.x, b.y + 0.5);
          if ('letterSpacing' in front) front.letterSpacing = '0px';
        }
        if ('letterSpacing' in ctx) ctx.letterSpacing = '0px';
      }
    });
    if (opts.handover) {
      var from = bodies.filter(function (b) { return b.name === opts.handover[0]; })[0];
      var to = bodies.filter(function (b) { return b.name === opts.handover[1]; })[0];
      if (from && to) this.arrow(front, from, to, v);
    }
    if (opts.caption) {
      var d0 = this.date, cy0 = v.cy + v.R * v.squash + 20 * v.u, cfs = Math.max(8.5, 9 * v.u);
      front.font = '400 ' + cfs.toFixed(2) + 'px "DM Mono", ui-monospace, monospace';
      front.fillStyle = 'rgba(242,237,224,.55)';
      front.textBaseline = 'alphabetic';
      if ('letterSpacing' in front) front.letterSpacing = (0.1 * cfs).toFixed(2) + 'px';
      var pad = Math.max(22, 22 * v.u);
      var leftText = ('The sky · ' + d0.getUTCDate() + ' ' + mon(d0.getUTCMonth() + 1) + ' ' + d0.getUTCFullYear()).toUpperCase();
      var rightText = opts.caption.toUpperCase(), x0 = Math.max(22 * v.u / (opts.scale || 1), 18);
      var lw = front.measureText(leftText + '00').width, rw = front.measureText(rightText).width;
      front.textAlign = 'left';
      front.fillText(leftText, x0, cy0);
      // Narrow cards: the second half drops under the first instead of colliding with it.
      if (x0 + lw + rw <= w - pad) { front.textAlign = 'right'; front.fillText(rightText, w - pad, cy0); }
      else front.fillText(rightText, x0, cy0 + cfs * 1.6);
      front.textAlign = 'left';
      if ('letterSpacing' in front) front.letterSpacing = '0px';
    }
    if (this.label) {
      var d = this.date;
      var text = 'The sky · ' + d.getUTCDate() + ' ' + mon(d.getUTCMonth() + 1) + ' ' + d.getUTCFullYear();
      if (this.label.textContent !== text) this.label.textContent = text;
    }
  };
  SkyScene.prototype.arrow = function (ctx, a, b, v) {
    var mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2 - Math.max(30 * v.u, Math.abs(a.x - b.x) * 0.28);
    var gap = 14 * v.u;
    var t0 = 0.08, t1 = 0.9;
    function q(t) { var s = 1 - t; return { x: s * s * a.x + 2 * s * t * mx + t * t * b.x, y: s * s * a.y + 2 * s * t * my + t * t * b.y }; }
    var p0 = q(t0), p1 = q(t1), p2 = q(t1 - 0.03);
    ctx.save();
    ctx.strokeStyle = LIME; ctx.fillStyle = LIME; ctx.lineWidth = 1.4 * v.u;
    ctx.setLineDash([4 * v.u, 4 * v.u]);
    ctx.beginPath(); ctx.moveTo(p0.x, p0.y);
    for (var t = t0; t <= t1; t += 0.02) { var p = q(t); ctx.lineTo(p.x, p.y); }
    ctx.stroke(); ctx.setLineDash([]);
    var ang = Math.atan2(p1.y - p2.y, p1.x - p2.x);
    ctx.beginPath(); ctx.moveTo(p1.x + Math.cos(ang) * gap * 0.45, p1.y + Math.sin(ang) * gap * 0.45);
    ctx.lineTo(p1.x + Math.cos(ang + 2.5) * gap * 0.45, p1.y + Math.sin(ang + 2.5) * gap * 0.45);
    ctx.lineTo(p1.x + Math.cos(ang - 2.5) * gap * 0.45, p1.y + Math.sin(ang - 2.5) * gap * 0.45);
    ctx.closePath(); ctx.fill();
    ctx.restore();
  };
  SkyScene.prototype.body = function (ctx, name, x, y, r, v) {
    var id = name.toLowerCase(), img = this.sprites[id], c = BODY[id];
    if (name === 'Sun') {
      var glow = ctx.createRadialGradient(x, y, r * 0.4, x, y, r * 4.2);
      glow.addColorStop(0, 'rgba(255,200,110,.5)'); glow.addColorStop(0.3, 'rgba(255,130,50,.16)'); glow.addColorStop(1, 'rgba(255,90,31,0)');
      ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(x, y, r * 4.2, 0, Math.PI * 2); ctx.fill();
    }
    if (name === 'Saturn' && !img) this.rings(ctx, x, y, r, v, true);
    if (img) {
      var aspect = img.naturalWidth / img.naturalHeight, hh = r * 2 * (name === 'Saturn' ? 1.15 : name === 'Sun' ? 1.45 : 1.08);
      ctx.drawImage(img, x - hh * aspect / 2, y - hh / 2, hh * aspect, hh);
      return;
    }
    var g = ctx.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.1, x, y, r * 1.05);
    g.addColorStop(0, c[0]); g.addColorStop(0.55, c[1]); g.addColorStop(1, c[2]);
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
    if (name === 'Jupiter') {
      ctx.save(); ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.clip();
      ctx.fillStyle = 'rgba(150,90,50,.38)';
      [-0.42, -0.12, 0.22, 0.5].forEach(function (k, i) { ctx.fillRect(x - r, y + k * r, r * 2, r * (i % 2 ? 0.12 : 0.18)); });
      ctx.restore();
    }
    if (name === 'Saturn') this.rings(ctx, x, y, r, v, false);
  };
  SkyScene.prototype.rings = function (ctx, x, y, r, v, backHalf) {
    ctx.save();
    ctx.strokeStyle = 'rgba(233,215,166,.85)'; ctx.lineWidth = Math.max(1, r * 0.28);
    ctx.beginPath();
    ctx.ellipse(x, y, r * 2.05, r * 2.05 * Math.max(0.28, v.squash * 0.9), -0.28, backHalf ? Math.PI : 0, backHalf ? Math.PI * 2 : Math.PI);
    ctx.stroke();
    ctx.restore();
  };
  SkyScene.prototype.loop = function (ts) {
    this.frame = 0;
    if (!this.running) return;
    var dt = this.last ? Math.min(80, ts - this.last) / 1000 : 0;
    this.last = ts;
    this.tx += (this.px - this.tx) * 0.06; this.ty += (this.py - this.ty) * 0.06;
    if (this.opts.drift) {
      this.date = new Date(this.date.getTime() + this.opts.drift * dt * DAY);
      if (this.opts.until && this.date > this.opts.until) this.date = new Date(this.base.getTime());
    }
    if (this.opts.spin) this.phi += this.opts.spin * dt * Math.PI / 180;
    this.draw();
    this.frame = window.requestAnimationFrame(this.loop);
  };
  SkyScene.prototype.update = function () {
    var should = this.visible && this.active && !REDUCED && !document.hidden;
    if (should === this.running) return;
    this.running = should;
    if (should) { this.last = 0; this.frame = window.requestAnimationFrame(this.loop); }
    else if (this.frame) { window.cancelAnimationFrame(this.frame); this.frame = 0; }
  };
  SkyScene.prototype.setVisible = function (on) { this.visible = on; if (on) this.resize(); this.update(); };
  SkyScene.prototype.setActive = function (on) { this.active = on; this.update(); };
  SkyScene.prototype.renderInto = function (clone, ratio) {
    var back = clone.querySelector('.tw-sky-back'), front = clone.querySelector('.tw-sky-front');
    if (!back || !front) return;
    var w = clone.clientWidth, h = clone.clientHeight;
    back.width = front.width = Math.round(w * ratio); back.height = front.height = Math.round(h * ratio);
    var label = this.label; this.label = null;
    this.paint(back, front, clone, w, h, ratio);
    this.label = label;
  };
  SkyScene.prototype.destroy = function () {
    this.running = false;
    if (this.frame) window.cancelAnimationFrame(this.frame);
    if (this.ro) this.ro.disconnect();
    this.card.removeEventListener('pointermove', this.onMove);
    this.card.removeEventListener('pointerleave', this.onLeave);
  };

  /* Static SVG system for one month: the planets the month's sky note talks about are lit. */
  function monthSkySvg(date, lit) {
    var W = 356, H = 124, v = { cx: W / 2, cy: H / 2 + 4, R: 168, phi: -1.2, squash: 0.3 };
    var s = '<svg class="tw-msky-svg" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + esc('The solar system on 15 ' + MONTHS[date.getUTCMonth()] + (lit.length ? ', with ' + lit.join(', ') + ' marked' : '')) + '">';
    SYSTEM.forEach(function (name) {
      var pts = orbitSamples(name, date).map(function (p) { var q = project(p[0], p[1], v); return q.x.toFixed(1) + ' ' + q.y.toFixed(1); });
      s += '<path d="M' + pts.join(' L') + 'Z" fill="none" stroke="currentColor" stroke-opacity="' + (lit.indexOf(name) !== -1 ? 0.75 : 0.28) + '" stroke-width="' + (lit.indexOf(name) !== -1 ? 1.3 : 0.9) + '"/>';
    });
    s += '<circle cx="' + v.cx + '" cy="' + v.cy + '" r="7" fill="currentColor"/>';
    if (lit.indexOf('Sun') !== -1) s += '<circle cx="' + v.cx + '" cy="' + v.cy + '" r="11" fill="none" stroke="currentColor" stroke-width="1.2"/>';
    var pos = bodyPositions(date);
    SYSTEM.forEach(function (name) {
      var p = project(pos[name][0], pos[name][1], v), on = lit.indexOf(name) !== -1;
      var r = (on ? 1.5 : 1) * Math.max(2.2, SIZE[name] * 0.75);
      s += '<circle cx="' + p.x.toFixed(1) + '" cy="' + p.y.toFixed(1) + '" r="' + r.toFixed(1) + '" fill="' + (on ? 'currentColor' : 'none') + '" stroke="currentColor" stroke-width="1.2"/>';
      if (on || name === 'Earth') {
        var right = p.x < W - 70;
        s += '<text x="' + (p.x + (right ? r + 4 : -r - 4)).toFixed(1) + '" y="' + (p.y + 3).toFixed(1) + '" text-anchor="' + (right ? 'start' : 'end') + '" class="tw-msky-label' + (on ? ' is-lit' : '') + '">' + esc(name === 'Earth' && !on ? 'You' : name) + '</text>';
      }
    });
    return s + '</svg>';
  }

  /* Mercury as seen from Earth: the real geocentric loop around each retrograde. */
  function loopPath(period) {
    var start = utc(period.start), end = utc(period.end);
    if (!start || !end || !window.TotaSky) return null;
    var pad = 16;
    var pts = window.TotaSky.geoPath('Mercury', new Date(start.getTime() - pad * DAY), new Date(end.getTime() + pad * DAY), 1);
    var lon0 = pts[0].lon, unwrapped = pts.map(function (p) { var d = ((p.lon - lon0 + 540) % 360) - 180; return { lon: d, lat: p.lat, date: p.date }; });
    var minLon = Infinity, maxLon = -Infinity, minLat = Infinity, maxLat = -Infinity;
    unwrapped.forEach(function (p) { minLon = Math.min(minLon, p.lon); maxLon = Math.max(maxLon, p.lon); minLat = Math.min(minLat, p.lat); maxLat = Math.max(maxLat, p.lat); });
    var W = 356, H = 132, px = 24, py = 30;
    var sx = (W - 2 * px) / (maxLon - minLon || 1), sy = Math.min(sx * 4, (H - 2 * py) / (maxLat - minLat || 1));
    var midLat = (minLat + maxLat) / 2;
    // East is to the left, as when you face the sky; north is up.
    var xy = unwrapped.map(function (p) { return [W - px - (p.lon - minLon) * sx, H / 2 - (p.lat - midLat) * sy]; });
    var d = 'M' + xy.map(function (q) { return q[0].toFixed(1) + ' ' + q[1].toFixed(1); }).join(' L');
    var i0 = pad, i1 = Math.min(xy.length - 1, pad + Math.round((end - start) / DAY));
    var ticks = xy.filter(function (q, k) { return k % 7 === 0; });
    return { d: d, a: xy[i0], b: xy[i1], ticks: ticks, W: W, H: H };
  }

  /* ── Packaging helpers & Card builders ─────────────────────────────────── */
  function assetUrl(file) { return BASE + 'assets/wrapped/' + file; }
  function barcodeSvg(seed, cls) {
    var rand = mulberry(seed || 2027);
    var x = 0, rects = '';
    while (x < 156) {
      var w = rand() > 0.62 ? (rand() > 0.5 ? 3.2 : 2.1) : 1.1;
      if (x + w > 156) break;
      rects += '<rect x="' + x.toFixed(1) + '" y="0" width="' + w.toFixed(1) + '" height="34" fill="currentColor"/>';
      x += w + (rand() > 0.55 ? 2.4 : 1.3);
    }
    return '<svg class="tw-barcode' + (cls ? ' ' + cls : '') + '" viewBox="0 0 156 34" preserveAspectRatio="none" aria-hidden="true">' + rects + '</svg>';
  }
  function reg() { return '<span class="tw-reg" aria-hidden="true"></span>'; }
  function header(ctx, code, tag) {
    var left = code ? esc(code) + (tag ? ' · ' + esc(tag) : '') : '';
    if (!left) return '';
    return '<div class="tw-head"><div class="tw-subhead">' + reg() + '<span>' + left + '</span></div></div>';
  }
  function card(key, tone, title, inner, extra, classes) {
    return '<section class="tw-card tw-c-' + key + (classes ? ' ' + classes : '') + '" id="tw-c-' + key + '" data-key="' + key + '" data-tone="' + tone + '" aria-label="' + esc(title) + '"' + (extra || '') + '>' + inner + '</section>';
  }
  function teaserHtml(code, setup, punchHtml, theme) {
    return '<div class="tw-teaser" data-teaser-theme="' + esc(theme) + '" data-act="skip-teaser" data-noshare role="button" tabindex="-1" aria-label="Skip intro">' +
      '<div class="tw-t-bar" aria-hidden="true"><span></span></div>' +
      '<div class="tw-t-top">' + reg() + '<span>' + esc(code) + ' · UP NEXT</span></div>' +
      '<div class="tw-t-body">' +
      '<p class="tw-t-b1">' + esc(setup) + '</p>' +
      '<p class="tw-t-b2">' + punchHtml + '</p>' +
      '</div>' +
      '<p class="tw-t-skip">Tap anywhere to skip</p>' +
      '</div>';
  }
  function carefulIcon(text) {
    var t = String(text || '').toLowerCase();
    if (/eclipse|cash|money/.test(t)) {
      return '<svg class="tw-careful-ico" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.5"><circle cx="9.5" cy="12" r="5.5" fill="currentColor"/><circle cx="14.5" cy="12" r="5.5"/></svg>';
    }
    if (/sign|paper|deal|contract/.test(t)) {
      return '<svg class="tw-careful-ico" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="4" y="3" width="13" height="18" rx="1.5"/><path d="M7.5 8h6M7.5 12h6M7.5 16h3.5M14.5 14.5l5-5 1.5 1.5-5 5-2 .5z"/></svg>';
    }
    return '<svg class="tw-careful-ico" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M12 3.5 21 19.5H3z"/><path d="M12 9.5v5M12 17.2v.4"/></svg>';
  }
  function reel(items, finalIndex, delay) {
    var cells = items.map(function (t) { return '<span>' + esc(t) + '</span>'; }).join('');
    return '<span class="tw-reelbox"><span class="tw-reel-size">' + esc(items[finalIndex]) + '</span><span class="tw-reel" style="--n:' + finalIndex + ';--d:' + delay + '">' + cells + '</span></span>';
  }
  function rollDate(iso, delay) {
    var p = parts(iso); if (!p) return '';
    var html = '', digits = String(p.d);
    for (var i = 0; i < digits.length; i++) {
      var target = Number(digits[i]), items = [];
      for (var k = 0; k < 10 + target + 1 + i * 10; k++) items.push(String(k % 10));
      html += reel(items, items.length - 1, (delay + i * 0.08).toFixed(2));
    }
    var months = [];
    for (var m = 6; m >= 0; m--) months.push(mon(((p.m - 1 - m + 12) % 12) + 1));
    html += '<span class="tw-reel-gap"> </span>' + reel(months, months.length - 1, (delay + 0.12).toFixed(2));
    return '<span class="tw-roll" aria-hidden="true">' + html + '</span><span class="tw-roll-final" aria-hidden="true">' + esc(shortDate(iso)) + '</span><span class="tw-sr">' + esc(longDate(iso)) + '</span>';
  }

  function coverCard(ctx) {
    var c = ctx.data.cover;
    if (!c || !c.headline) return null;
    var pouchImg = '<img class="tw-pouch-img" src="' + esc(assetUrl('foil-pouch.webp')) + '" alt="" aria-hidden="true" decoding="async">';
    var isPrev = ctx.mode === 'preview';
    var hasName = Boolean(ctx.name && ctx.name.toLowerCase() !== 'you');
    var displayName = hasName ? ctx.name : 'You';
    var topMon = ctx.data.top_month && ctx.data.top_month.month && MONTHS[ctx.data.top_month.month - 1] ? mon(ctx.data.top_month.month).toUpperCase() : 'BEST';
    var tableCards = isPrev
      ? [
          { key: 'summary', num: '02', name: 'SUMMARY', cls: 'tw-tc-summary', tx: -92, ty: -10, rot: -11, z: 1, art: '<span class="tw-tc-wave"></span>' },
          { key: 'year', num: '03', name: 'YEAR MAP', cls: 'tw-tc-year', tx: 0, ty: -26, rot: 1.5, z: 2, art: '<span class="tw-tc-dots"><i></i><i></i><i class="g"></i><i class="g"></i><i></i><i class="o"></i></span>' },
          { key: 'lock', num: '04', name: 'SEALED', cls: 'tw-tc-lock', tx: 92, ty: -8, rot: 12, z: 3, art: '<span class="tw-tc-seal-ring">🔒</span>' },
        ]
      : [
          { key: 'summary', num: '02', name: 'SUMMARY', cls: 'tw-tc-summary', tx: -98, ty: -76, rot: -13, z: 1, art: '<span class="tw-tc-wave"></span>' },
          { key: 'good', num: '04', name: 'LUCKY', cls: 'tw-tc-good', tx: 2, ty: -90, rot: 2.5, z: 2, art: '<span class="tw-tc-slip"></span>' },
          { key: 'careful', num: '05', name: 'CAREFUL', cls: 'tw-tc-careful', tx: 100, ty: -72, rot: 13, z: 3, art: '<span class="tw-tc-hazard"></span>' },
          { key: 'year', num: '03', name: 'BUBBLES', cls: 'tw-tc-year', tx: -110, ty: 48, rot: -11, z: 4, art: '<span class="tw-tc-dots"><i></i><i class="o"></i><i class="g"></i><i class="g"></i><i></i><i class="o"></i></span>' },
          { key: 'top', num: '07', name: topMon, cls: 'tw-tc-top', tx: -34, ty: 64, rot: -3.5, z: 5, art: '<span class="tw-tc-gold">✦</span>' },
          { key: 'mercury', num: '09', name: 'MERCURY', cls: 'tw-tc-mercury', tx: 40, ty: 60, rot: 5, z: 6, art: '<span class="tw-tc-loop"></span>' },
          { key: 'verse', num: '14', name: 'FORTUNE', cls: 'tw-tc-verse', tx: 112, ty: 44, rot: 14, z: 7, art: '<span class="tw-tc-cookie"></span>' },
        ];
    var tableHtml = '<div class="tw-table" data-noshare aria-hidden="true">' +
      '<div class="tw-table-mat"></div>' +
      tableCards.map(function (tc, idx) {
        return '<button type="button" class="tw-tcard ' + tc.cls + '" data-act="jump-card" data-key="' + tc.key + '" style="--i:' + idx + ';--tx:' + tc.tx + ';--ty:' + tc.ty + ';--rot:' + tc.rot + 'deg;--z:' + tc.z + '" tabindex="-1">' +
          '<span class="tw-tc-num">' + esc(tc.num) + '</span>' + tc.art + '<span class="tw-tc-lbl">' + esc(tc.name) + '</span></button>';
      }).join('') + '</div>';
    var sealedLine = hasName
      ? esc(ctx.name) + ', your <em class="tw-serif">' + esc(ctx.year) + '</em> is sealed inside.'
      : 'Your <em class="tw-serif">' + esc(ctx.year) + '</em> is sealed inside.';
    var inner = '<div class="tw-in">' +
      header(ctx, '__CARD_NUM__', 'YOUR ' + ctx.year + ' PACK') +
      '<div class="tw-pouch-stage">' +
      tableHtml +
      '<div class="tw-pouch tw-p" style="--d:.08">' +
      '<div class="tw-pouch-peek" aria-hidden="true"><span class="tw-pouch-peek-k">UNSEALED · ' + esc(ctx.year) + '</span><span class="tw-pouch-peek-t">Your year map is inside</span></div>' +
      '<div class="tw-pouch-body"><div class="tw-pouch-bg" aria-hidden="true"></div>' + pouchImg + '</div>' +
      '<div class="tw-pouch-lid" aria-hidden="true">' + pouchImg + '</div>' +
      '<button type="button" class="tw-tear-zone" data-act="tear" data-noshare aria-label="Slide or tap to tear open your pack">' +
      '<span class="tw-tear-line" aria-hidden="true"></span><span class="tw-tear-fill" aria-hidden="true"></span>' +
      '<span class="tw-tear-tab">✂ Slide or scroll to tear →</span></button>' +
      '<div class="tw-pouch-print">' +
      '<p class="tw-pouch-kicker">PERSONAL EDITION</p>' +
      '<h1 class="tw-cover-title" id="tw-t-cover"><span class="tw-sr">The Life Edition ' + esc(ctx.year) + ' for ' + esc(displayName) + '</span><span class="tw-year">' + esc(ctx.year) + '</span></h1>' +
      '<div class="tw-pouch-for">' +
      '<span class="tw-pouch-for-k">MADE FOR</span>' +
      '<p class="tw-pouch-name tw-serif" data-fit>' + esc(displayName) + '</p>' +
      '<span class="tw-pouch-by">BY TOTA</span>' +
      '</div>' +
      '<div class="tw-pouch-bot">' + barcodeSvg(ctx.year + 17, 'tw-pouch-bar') +
      '<span class="tw-vinyl-sticker"><small>EDITION</small>1 OF 1</span>' +
      '</div></div></div></div>' +
      '<div class="tw-cover-note">' +
      '<div class="tw-cover-sealed-copy">' +
      '<p class="tw-cover-hook tw-a" style="--d:.22">' + sealedLine + '</p>' +
      '<button type="button" class="tw-cue tw-a" style="--d:.34" data-act="tear" data-noshare><b data-tear-cta>Tear open</b> <span aria-hidden="true">↓</span></button>' +
      '</div>' +
      '<div class="tw-cover-open-copy" data-noshare>' +
      '<p class="tw-cover-open-k">PACK UNSEALED · ' + (isPrev ? 'PREVIEW READY' : '14 CARDS ON THE TABLE') + '</p>' +
      '<p class="tw-cover-head">Your ' + esc(ctx.year) + ' is <em class="tw-serif">on the table.</em></p>' +
      '<p class="tw-cover-intro">Scroll down to see each card one by one — or tap any card above.</p>' +
      '<button type="button" class="tw-cue tw-cue-scroll" data-act="next"><b>Scroll down to begin</b> <span class="tw-cue-arrow" aria-hidden="true">↓</span></button>' +
      '</div></div></div>';
    return { key: 'cover', tone: 'dark', title: 'Cover', html: card('cover', 'dark', 'Cover', inner),
      caption: function () { return (hasName ? ctx.name + '’s ' : 'My ') + ctx.year + ' edition, read by Tota.'; } };
  }

  function summaryCard(ctx) {
    var c = ctx.data.cover;
    if (!c || !c.headline) return null;
    var months = ctx.months.slice();
    var count = { good: 0, steady: 0, careful: 0 };
    var firstGood = null;
    months.forEach(function (m) {
      var v = verdictOf(m.verdict);
      count[v] += 1;
      if (v === 'good' && !firstGood) firstGood = m;
    });
    // Build smooth 12-month momentum waveform SVG (Catmull-Rom cubic bezier)
    var W = 340, H = 136, padX = 16, yMap = { good: 28, steady: 68, careful: 106 };
    var pts = [];
    for (var mIdx = 0; mIdx < 12; mIdx++) {
      var mObj = months[mIdx] || { month: mIdx + 1, verdict: 'steady' };
      var v = verdictOf(mObj.verdict);
      // Slight organic modulation so consecutive same-verdict months feel alive
      var jitter = (mIdx % 2 === 0 ? -3 : 3) * (v === 'steady' ? 1 : 0.6);
      var x = padX + (mIdx / 11) * (W - padX * 2);
      var y = yMap[v] + jitter;
      pts.push({ x: x, y: y, m: mObj.month || (mIdx + 1), v: v });
    }
    var lineD = 'M' + pts[0].x.toFixed(1) + ',' + pts[0].y.toFixed(1);
    for (var k = 0; k < pts.length - 1; k++) {
      var p0 = pts[Math.max(0, k - 1)], p1 = pts[k], p2 = pts[k + 1], p3 = pts[Math.min(pts.length - 1, k + 2)];
      var cp1x = p1.x + (p2.x - p0.x) / 6, cp1y = p1.y + (p2.y - p0.y) / 6;
      var cp2x = p2.x - (p3.x - p1.x) / 6, cp2y = p2.y - (p3.y - p1.y) / 6;
      lineD += ' C' + cp1x.toFixed(1) + ',' + cp1y.toFixed(1) + ' ' + cp2x.toFixed(1) + ',' + cp2y.toFixed(1) + ' ' + p2.x.toFixed(1) + ',' + p2.y.toFixed(1);
    }
    var areaD = lineD + ' L' + pts[pts.length - 1].x.toFixed(1) + ',' + (H - 8) + ' L' + pts[0].x.toFixed(1) + ',' + (H - 8) + ' Z';
    var gradId = uid('twwg');
    var liftIdx = firstGood ? Math.max(0, Math.min(11, (firstGood.month || 1) - 1)) : 3;
    var liftPt = pts[liftIdx];
    var VERDICT_NOTE = { good: 'STRONG MOMENTUM', steady: 'STEADY PACE', careful: 'GO SLOW · CAREFUL' };
    var dotsSvg = pts.map(function (pt, idx) {
      var isLift = idx === liftIdx;
      return '<g class="tw-wnode' + (isLift ? ' is-active' : '') + '" data-v="' + pt.v + '" data-wi="' + idx + '" data-wlabel="' + esc(MONTHS[pt.m - 1].toUpperCase() + ' · ' + VERDICT_NOTE[pt.v]) + '" style="--i:' + idx + '">' +
        '<line class="tw-wgrid" x1="' + pt.x.toFixed(1) + '" y1="14" x2="' + pt.x.toFixed(1) + '" y2="' + (H - 12) + '"/>' +
        '<circle class="tw-wring" cx="' + pt.x.toFixed(1) + '" cy="' + pt.y.toFixed(1) + '" r="8"/>' +
        '<circle class="tw-wdot" cx="' + pt.x.toFixed(1) + '" cy="' + pt.y.toFixed(1) + '" r="' + (isLift ? '4.8' : '3.6') + '"/>' +
        '<rect class="tw-whit" x="' + (pt.x - 13).toFixed(1) + '" y="0" width="26" height="' + H + '" fill="transparent"/>' +
        '</g>';
    }).join('');
    var labelsHtml = pts.map(function (pt, idx) {
      return '<button type="button" class="tw-wm' + (idx === liftIdx ? ' is-active' : '') + '" data-v="' + pt.v + '" data-act="wave-pick" data-wi="' + idx + '" aria-label="' + esc(MONTHS[pt.m - 1] + ': ' + VERDICT[pt.v].label) + '">' + mon(pt.m).charAt(0) + '</button>';
    }).join('');
    var defaultReadout = MONTHS[liftPt.m - 1].toUpperCase() + ' · ' + (firstGood ? 'MOMENTUM OPENS' : VERDICT_NOTE[liftPt.v]);
    var inner = teaserHtml('__CARD_NUM__', 'First, zoom all the way out.', 'The whole shape of your <em class="tw-serif tw-t-acc">' + esc(ctx.year) + '.</em>', 'matcha') +
      '<div class="tw-in">' + header(ctx, '__CARD_NUM__', 'THE YEAR IN BRIEF') +
      '<div class="tw-sum-hero">' +
      '<p class="tw-kicker tw-matcha tw-a" style="--d:.04">YOUR ' + esc(ctx.year) + ' ARC</p>' +
      '<h2 class="tw-sum-head tw-a" style="--d:.1">' + esc(c.headline) + (c.accent ? ' <em class="tw-serif">' + esc(c.accent) + '</em>' : '') + '</h2>' +
      '</div>' +
      '<div class="tw-wave-card tw-p" style="--d:.2">' +
      '<div class="tw-wave-top"><span class="tw-wave-k">12-MONTH PULSE</span><span class="tw-wave-read" data-wave-read data-v="' + liftPt.v + '">' + esc(defaultReadout) + '</span></div>' +
      '<div class="tw-wave-wrap">' +
      '<svg class="tw-wave-svg" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="12-month momentum waveform for ' + esc(ctx.year) + '">' +
      '<defs><linearGradient id="' + gradId + '" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#9CE68A" stop-opacity=".34"/><stop offset="68%" stop-color="#9CE68A" stop-opacity=".05"/><stop offset="100%" stop-color="#9CE68A" stop-opacity="0"/></linearGradient></defs>' +
      '<line class="tw-wmid" x1="' + padX + '" y1="68" x2="' + (W - padX) + '" y2="68"/>' +
      '<path class="tw-warea" d="' + areaD + '" fill="url(#' + gradId + ')"/>' +
      '<path class="tw-wline" d="' + lineD + '" pathLength="1"/>' +
      dotsSvg +
      '</svg>' +
      (firstGood ? '<span class="tw-wtag" style="--lx:' + ((liftPt.x / W) * 100).toFixed(1) + '%">▲ LIFTOFF · ' + esc(mon(firstGood.month).toUpperCase()) + '</span>' : '') +
      '</div>' +
      '<div class="tw-wave-months">' + labelsHtml + '</div>' +
      '</div>' +
      '<div class="tw-sum-stats tw-a" style="--d:.3">' +
      '<span class="tw-sstat"><i class="tw-sdot g"></i><b>' + count.good + '</b> Strong</span>' +
      '<span class="tw-sstat"><i class="tw-sdot s"></i><b>' + count.steady + '</b> Steady</span>' +
      '<span class="tw-sstat"><i class="tw-sdot o"></i><b>' + count.careful + '</b> Careful</span>' +
      '</div>' +
      (c.intro ? '<p class="tw-sum-intro tw-a" style="--d:.38">' + esc(c.intro) + '</p>' : '') +
      '<div class="tw-sum-foot tw-a" style="--d:.44" data-noshare>' +
      '<span>TAP ANY MONTH ON THE CURVE</span>' +
      '<button type="button" class="tw-sum-next" data-act="next">Unwrap the months <span aria-hidden="true">↓</span></button>' +
      '</div></div>';
    return { key: 'summary', tone: 'dark', title: 'Year in summary', html: card('summary', 'dark', 'Year in summary', inner),
      caption: function () { return c.headline + (c.accent ? ' ' + c.accent : ''); } };
  }

  function yearCard(ctx) {
    var months = list(ctx.data.months).slice().sort(function (a, b) { return a.month - b.month; });
    if (!months.length) return null;
    var count = { good: 0, careful: 0, steady: 0 };
    months.forEach(function (m) { count[verdictOf(m.verdict)] += 1; });
    var TAG = { good: 'GO', careful: 'SLOW', steady: 'STEADY' };
    var locked = ctx.mode === 'preview';
    var domeUrl = esc(assetUrl('bubble-full.webp?v=3'));
    var flatUrl = esc(assetUrl('bubble-popped.webp?v=3'));
    var sheetUrl = esc(assetUrl('bwrap-sheet.webp?v=3'));
    var bars = months.map(function (m, i) {
      var v = verdictOf(m.verdict), name = MONTHS[m.month - 1];
      var label = name + ': ' + VERDICT[v].label.toLowerCase() + (locked ? '. Opens with the full edition' : '. Pop or open this month');
      return '<button type="button" class="tw-bar" data-v="' + v + '" data-act="' + (locked ? 'to-lock' : 'bubble') + '" data-m="' + m.month + '" style="--i:' + i + '" aria-label="' + esc(label) + '">' +
        '<span class="tw-bub-core"><span class="tw-bub-m">' + mon(m.month) + '</span><span class="tw-bub-tag">' + TAG[v] + '</span></span>' +
        '<img class="tw-bub-flat" src="' + flatUrl + '" alt="" aria-hidden="true" decoding="async">' +
        '<img class="tw-bub-dome" src="' + domeUrl + '" alt="" aria-hidden="true" decoding="async">' +
        '<span class="tw-bub-ring" aria-hidden="true"></span>' +
        '<span class="tw-bub-nudge" aria-hidden="true"><i></i>POP</span></button>';
    }).join('');
    var captionPhrase = [
      [count.good, count.good === 1 ? 'strong month' : 'strong months'],
      [count.careful, count.careful === 1 ? 'careful one' : 'careful ones'],
      [count.steady, 'steady'],
    ].filter(function (x) { return x[0] > 0; }).map(function (x) { return word(x[0]) + ' ' + x[1]; }).join(', ');
    var firstMonth = months[0];
    var initialVerdict = firstMonth ? verdictOf(firstMonth.verdict) : 'steady';
    var inner = teaserHtml('__CARD_NUM__', 'Twelve months. Very different speeds.', 'We bubble-wrapped your entire <em class="tw-serif tw-t-acc">' + esc(ctx.year) + '.</em>', 'ink') +
      '<div class="tw-in">' + header(ctx, '__CARD_NUM__', 'YEAR AT A GLANCE') +
      '<h2 class="tw-sr">Your year at a glance</h2>' +
      '<div class="tw-year-stage tw-a" style="--d:.06" data-v="' + (REDUCED && !locked ? initialVerdict : 'idle') + '" aria-live="polite">' +
      '<div class="tw-ys-row">' +
      '<p class="tw-ys-month tw-serif" data-year-month>' + (locked ? esc(ctx.year) + '.' : (REDUCED && firstMonth ? esc(MONTHS[firstMonth.month - 1]) + '.' : 'Pop a bubble.')) + '</p>' +
      '<span class="tw-ys-pill" data-year-badge data-v="' + (REDUCED && !locked ? initialVerdict : 'idle') + '"><i></i><span>' + (locked ? 'SEALED' : (REDUCED && firstMonth ? esc(VERDICT[initialVerdict].label.toUpperCase()) : '0 / ' + months.length)) + '</span></span>' +
      '</div>' +
      '<p class="tw-ys-text" data-year-line>' + (locked
        ? 'Every month’s pace is sealed under bubble wrap. Open the full edition to pop all ' + months.length + '.'
        : (REDUCED && firstMonth ? esc(firstMonth.headline || VERDICT[initialVerdict].tile) : 'Tap or swipe any bubble below to reveal what that month holds.')) + '</p>' +
      '</div>' +
      '<div class="tw-bwrap-sheet tw-p" style="--d:.14">' +
      '<img class="tw-bwrap-film" src="' + sheetUrl + '" alt="" aria-hidden="true" decoding="async">' +
      '<div class="tw-bwrap-stamp"><span>PROTECTIVE WRAP · ' + esc(ctx.year) + '</span><span data-pop-count>' + (REDUCED || locked ? months.length + ' / ' + months.length : '0 / ' + months.length + ' POPPED') + '</span></div>' +
      '<div class="tw-bars' + (locked ? ' is-locked' : '') + '">' + bars + '</div></div>' +
      '<div class="tw-year-bar" data-noshare>' +
      (locked
        ? '<button type="button" class="tw-hint-line" data-act="to-lock">' + lockIcon() + ' Open any month with the full edition ↓</button>'
        : '<p class="tw-year-foot-hint" data-year-hint>Swipe across to pop a whole row</p>' +
          '<button type="button" class="tw-year-cta" data-act="pop-all" data-year-cta>Pop all ' + months.length + '</button>') +
      '</div></div>';
    return { key: 'year', tone: 'light', title: 'Your year', html: card('year', 'light', 'Your year', inner, '', 'tw-grid-bg'),
      caption: function () { return 'My ' + ctx.year + ': ' + captionPhrase + '.'; } };
  }
  function lockIcon() {
    return '<svg class="tw-lock" viewBox="0 0 16 16" aria-hidden="true"><rect x="2.5" y="7" width="11" height="8" rx="1.5" fill="currentColor"/><path d="M5 7V5a3 3 0 0 1 6 0v2" fill="none" stroke="currentColor" stroke-width="1.6"/></svg>';
  }

  function goodCard(ctx) {
    var items = list(ctx.data.good).slice(0, 4);
    if (!items.length) return null;
    var rows = items.map(function (g, i) {
      var d = (0.28 + i * 0.2).toFixed(2);
      var big = g.date ? '<div class="tw-good-big">' + rollDate(g.date, Number(d)) + '</div>' : '<div class="tw-good-big">' + esc(g.label || '') + '</div>';
      return '<li class="tw-good-row"><div class="tw-good-top">' + big + '<span class="tw-good-stars" aria-hidden="true">★★★</span></div><p class="tw-good-text">' + esc(g.text) + '</p></li>';
    }).join('');
    var inner = teaserHtml('__CARD_NUM__', 'First, the good news.', esc(cap(word(items.length))) + ' lucky windows — <em class="tw-serif tw-t-acc">printing your receipt.</em>', 'cream') +
      '<div class="tw-in">' + header(ctx, '__CARD_NUM__', 'YOUR BEST WINDOWS') +
      '<div class="tw-printer-stage">' +
      '<div class="tw-printer-slot" aria-hidden="true"><span class="tw-printer-mouth"></span><span class="tw-printer-led"></span></div>' +
      '<div class="tw-receipt-clip"><div class="tw-receipt" data-act="print-receipt">' +
      '<div class="tw-receipt-head"><h2 class="tw-receipt-title">ASK TOTA · ' + esc(ctx.year) + ' HIGHLIGHTS</h2>' +
      '<p class="tw-receipt-sub">YOUR BEST DATES · MADE FOR ' + esc(ctx.name) + '</p></div>' +
      '<div class="tw-receipt-feed"><ol class="tw-good-list" style="--rows:' + items.length + '">' + rows + '</ol>' +
      '<div class="tw-receipt-foot">' + barcodeSvg(ctx.year + 303, 'tw-receipt-bar') +
      '<span class="tw-verified-sticker" aria-hidden="true">VERIFIED</span></div></div>' +
      '<button type="button" class="tw-receipt-handle" data-act="print-receipt" data-noshare aria-label="Pull or tap to print your best dates"><span aria-hidden="true">↓</span> Pull receipt out</button>' +
      '</div></div></div></div>';
    return { key: 'good', tone: 'dark', title: 'What is good', html: card('good', 'dark', 'What is good', inner),
      caption: function () {
        return 'What is good in my ' + ctx.year + ': ' + items.map(function (g) { return g.text; }).join(' ');
      } };
  }

  function carefulCard(ctx) {
    var items = list(ctx.data.careful).slice(0, 3);
    if (!items.length) return null;
    var countWord = cap(word(items.length)).toUpperCase();
    var stretchWord = items.length === 1 ? 'STRETCH' : 'STRETCHES';
    var rows = items.map(function (c, i) {
      var p = parts(c.start), q = parts(c.end);
      var big = q && p && !(p.m === q.m && p.d === q.d) ? esc(shortDate(c.start)) + ' → ' + esc(shortDate(c.end)) : esc(shortDate(c.start));
      var num = '0' + (i + 1);
      return '<li class="tw-careful-row tw-a" style="--d:' + (0.12 + i * 0.14).toFixed(2) + ';--tilt:' + (i % 2 ? '0.9deg' : '-1.1deg') + '">' +
        '<button type="button" class="tw-tape" data-act="peel" data-noshare aria-label="Peel caution tape ' + (i + 1) + ' to reveal dates">' +
        '<span class="tw-tape-haz" aria-hidden="true"></span>' +
        '<span class="tw-tape-mid"><span class="tw-tape-tag">SEAL ' + num + '</span><span class="tw-tape-cta">PULL OR TAP TO RIP</span></span>' +
        '<span class="tw-tape-tab" aria-hidden="true"><span>PEEL</span><i>↗</i></span>' +
        '</button>' +
        '<div class="tw-careful-top">' +
        '<span class="tw-careful-badge">WINDOW ' + num + '</span>' +
        '<p class="tw-careful-big" aria-label="' + esc(rangeLong(c.start, c.end)) + '">' + big + '</p>' +
        carefulIcon(c.text) +
        '</div>' +
        '<p class="tw-careful-text">' + esc(c.text) + '</p>' +
        '</li>';
    }).join('');
    var marqueeText = 'CAUTION · ' + countWord + ' ' + stretchWord + ' TO GO SLOW · HOLD BIG BETS · READ FINE PRINT · ';
    var inner = teaserHtml('__CARD_NUM__', 'Now, the speed bumps.', esc(cap(word(items.length))) + ' stretches where patience saves <em class="tw-serif tw-t-acc">everything.</em>', 'caution') +
      '<div class="tw-in">' + header(ctx, '__CARD_NUM__', 'HANDLE WITH CARE') +
      '<div class="tw-caution-marquee" aria-hidden="true"><div class="tw-caution-track"><span>' + esc(marqueeText) + '</span><span>' + esc(marqueeText) + '</span></div></div>' +
      '<div class="tw-careful-hero tw-a" style="--d:.05">' +
      '<div class="tw-careful-hero-copy">' +
      '<h2 class="tw-careful-title">Watch your <em class="tw-serif">step.</em></h2>' +
      '<p class="tw-careful-sub">Rip off each caution strip to see when to pause big bets and guard your cash.</p>' +
      '</div>' +
      '<div class="tw-fragile-stamp" aria-hidden="true"><small>FRAGILE</small><b>' + String(items.length).padStart(2, '0') + '</b><span>WINDOWS</span></div>' +
      '</div>' +
      '<ol class="tw-careful-list' + (items.length > 2 ? ' is-three' : '') + '">' + rows + '</ol>' +
      '<div class="tw-careful-bar" data-noshare>' +
      '<div class="tw-careful-status"><span class="tw-careful-dot" aria-hidden="true"></span><span data-peel-count>' + (REDUCED ? items.length + ' / ' + items.length + ' UNSEALED' : '0 / ' + items.length + ' UNSEALED') + '</span></div>' +
      '<button type="button" class="tw-careful-btn" data-act="peel-all" data-peel-cta>Rip all ' + items.length + '</button>' +
      '</div></div>';
    return { key: 'careful', tone: 'light', title: 'Where to be careful', html: card('careful', 'light', 'Where to be careful', inner),
      caption: function () {
        return 'Where I am being careful in ' + ctx.year + ': ' + items.map(function (c) { return rangeShort(c.start, c.end).replace(' → ', ' to '); }).join(', and ') + '.';
      } };
  }

  function questionCard(ctx) {
    var q = ctx.data.question;
    if (!q || !q.ask || !q.answer) return null;
    var conf = '';
    for (var i = 0; i < 14; i++) {
      var a = (i / 14) * 360 + (i % 2 ? 12 : 0), dist = 64 + (i % 4) * 26;
      conf += '<span class="tw-conf" style="--a:' + a + 'deg;--r:' + dist + ';--i:' + i + '"></span>';
    }
    var inner = teaserHtml('__CARD_NUM__', 'You asked the big question.', 'Your answer is sealed inside the <em class="tw-serif tw-t-acc">capsule.</em>', 'cobalt') +
      '<div class="tw-in">' + header(ctx, '__CARD_NUM__', 'YOUR BIG QUESTION') +
      '<h2 class="tw-ask tw-a" style="--d:.08">' + esc(q.ask) + '</h2>' +
      '<div class="tw-answer-stage">' +
      '<div class="tw-gacha-wrap">' +
      '<span class="tw-gacha-shadow" aria-hidden="true"></span>' +
      '<span class="tw-confetti" aria-hidden="true">' + conf + '</span>' +
      '<img class="tw-gacha-bottom" src="' + esc(assetUrl('gachapon-bottom.webp')) + '" alt="" aria-hidden="true" decoding="async">' +
      '<span class="tw-gacha-scroll" aria-hidden="true"></span>' +
      '<img class="tw-gacha-top" src="' + esc(assetUrl('gachapon-top.webp')) + '" alt="" aria-hidden="true" decoding="async">' +
      '<button type="button" class="tw-orb tw-a" style="--d:.24" data-act="reveal" aria-expanded="false" aria-controls="tw-answer">' +
      '<span class="tw-orb-label">Twist or tap to crack open</span></button>' +
      '</div>' +
      '<div class="tw-answer" id="tw-answer" hidden tabindex="-1"><p class="tw-answer-big" data-fit>' + esc(q.answer) + '</p>' +
      (q.detail ? '<p class="tw-answer-detail">' + esc(q.detail) + '</p>' : '') + '</div>' +
      '</div></div>';
    return { key: 'question', tone: 'light', title: 'You asked', html: card('question', 'light', 'You asked', inner, '', 'tw-grid-bg'),
      caption: function () {
        var ask = q.ask.charAt(0).toLowerCase() + q.ask.slice(1);
        return ctx.state.revealed ? 'I asked: ' + ask + ' ' + q.answer : 'I asked: ' + ask;
      } };
  }

  function topCard(ctx) {
    var t = ctx.data.top_month;
    if (!t || !t.month || !MONTHS[t.month - 1]) return null;
    var inner = teaserHtml('__CARD_NUM__', 'Every year has one main-character month.', 'Yours is sealed under <em class="tw-serif tw-t-acc">gold foil.</em>', 'gold') +
      '<div class="tw-in">' + header(ctx, '__CARD_NUM__', 'YOUR BEST MONTH') +
      '<div class="tw-seal-frame">' +
      '<div class="tw-seal-stage">' +
      '<div class="tw-seal">' +
      '<img class="tw-seal-img" src="' + esc(assetUrl('gold-seal.webp')) + '" alt="" aria-hidden="true" decoding="async">' +
      '<div class="tw-seal-copy"><span class="tw-seal-k">BEST MONTH</span>' +
      '<h2 class="tw-top-name" data-fit>' + esc(MONTHS[t.month - 1]) + '</h2>' +
      '<span class="tw-seal-yr">' + esc(ctx.year) + '</span></div>' +
      '<canvas class="tw-scratch" width="220" height="220" aria-hidden="true" data-noshare></canvas>' +
      '</div>' +
      '<button type="button" class="tw-scratch-hint" data-act="scratch-reveal" data-noshare>✦ Rub gold seal (or tap) to reveal</button>' +
      '</div>' +
      '<div class="tw-top-copy">' +
      (t.line ? '<p class="tw-top-line tw-a" style="--d:.22">' + esc(t.line) + '</p>' : '') +
      (t.body ? '<p class="tw-top-body tw-a" style="--d:.32">' + esc(t.body) + '</p>' : '') +
      (t.do ? '<div class="tw-box tw-box-ink tw-a" style="--d:.42"><p class="tw-box-k">WHAT TO DO IN ' + esc(MONTHS[t.month - 1].toUpperCase()) + '</p><p class="tw-box-t">' + esc(t.do) + '</p></div>' : '') +
      '</div></div></div>';
    return { key: 'top', tone: 'dark', title: 'Your top month', html: card('top', 'dark', 'Your top month', inner),
      caption: function () { return 'My top month of ' + ctx.year + ' is ' + MONTHS[t.month - 1] + '.'; } };
  }

  function monthCard(ctx) {
    var months = ctx.months.filter(function (m) { return m.headline; });
    if (!months.length) return null;
    ctx.monthList = months;
    var chips = months.map(function (m, i) {
      var v = verdictOf(m.verdict);
      return '<button type="button" class="tw-chip" data-v="' + v + '" data-act="pick-month" data-i="' + i + '" aria-pressed="false" aria-label="' + esc(MONTHS[m.month - 1]) + '"><i></i>' + mon(m.month) + '</button>';
    }).join('');
    var inner = teaserHtml('__CARD_NUM__', 'Now zoom all the way in.', 'All twelve months, <em class="tw-serif tw-t-acc">one page at a time.</em>', 'ink') +
      '<div class="tw-in">' + header(ctx, '__CARD_NUM__', 'MONTH BY MONTH') +
      '<div class="tw-m-deck"><div class="tw-m-card">' +
      '<div class="tw-m-bind"><p class="tw-m-num" data-m-num></p><span class="tw-pill" data-m-verdict></span></div>' +
      '<div class="tw-m-sheet">' +
      '<div class="tw-m-live" aria-live="polite">' +
      '<h2 class="tw-m-name tw-serif" data-fit data-m-name></h2>' +
      '<p class="tw-m-head" data-m-head></p></div>' +
      '<div class="tw-m-body">' +
      '<div class="tw-m-do">' +
      '<div class="tw-m-block tw-m-block-do"><span class="tw-m-tag">✓ DO</span><p class="tw-row-t" data-m-do></p></div>' +
      '<div class="tw-m-block tw-m-block-avoid"><span class="tw-m-tag">✕ AVOID</span><p class="tw-row-t" data-m-avoid></p></div>' +
      '</div>' +
      '<div class="tw-m-sky" hidden><div class="tw-msky" data-m-svg></div><div class="tw-m-block tw-m-block-why"><span class="tw-m-tag">✦ THE SKY</span><p class="tw-row-t" data-m-sky></p></div></div>' +
      '</div>' +
      '<div class="tw-m-foot" data-noshare>' +
      '<button type="button" class="tw-m-flip" data-act="toggle-why" aria-expanded="false">Why? See the sky</button>' +
      '<div class="tw-m-arrows"><button type="button" class="tw-m-arr" data-act="month-prev" aria-label="Previous month">←</button><button type="button" class="tw-m-arr" data-act="month-next" aria-label="Next month">→</button></div>' +
      '</div></div></div></div>' +
      '<div class="tw-chips" role="group" aria-label="Choose a month">' + chips + '</div>' +
      '</div>';
    return { key: 'month', tone: 'light', title: 'Month by month', html: card('month', 'light', 'Month by month', inner),
      caption: function () { var m = months[ctx.state.m] || months[0]; return MONTHS[m.month - 1] + ' ' + ctx.year + '. ' + m.headline; } };
  }

  function mercuryCard(ctx) {
    var mr = ctx.data.mercury_retrograde;
    var periods = mr ? list(mr.periods).filter(function (p) { return parts(p.start) && parts(p.end); }) : [];
    if (!periods.length) return null;
    var loops = periods.map(function (p, i) {
      var path = loopPath(p);
      if (!path) return '';
      function label(pt, textValue, top) {
        var anchor = pt[0] < path.W / 2 ? 'start' : 'end';
        var x = anchor === 'start' ? Math.max(6, pt[0] - 8) : Math.min(path.W - 6, pt[0] + 8);
        var y = top ? 11 : path.H - 4;
        return '<line class="tw-loop-lead" x1="' + pt[0].toFixed(1) + '" y1="' + (top ? 15 : path.H - 14) + '" x2="' + pt[0].toFixed(1) + '" y2="' + (top ? pt[1] - 5 : pt[1] + 5).toFixed(1) + '"/>' +
          '<text class="tw-loop-l" x="' + x.toFixed(1) + '" y="' + y + '" text-anchor="' + anchor + '">' + esc(textValue) + '</text>';
      }
      return '<g class="tw-loop" data-loop="' + i + '"' + (i ? '' : ' data-on') + '>' +
        '<path class="tw-loop-ghost" d="' + path.d + '"/>' +
        path.ticks.map(function (q) { return '<circle class="tw-loop-tick" cx="' + q[0].toFixed(1) + '" cy="' + q[1].toFixed(1) + '" r="1.5"/>'; }).join('') +
        '<path class="tw-loop-path" d="' + path.d + '" pathLength="1"/>' +
        label(path.a, 'slows down ' + shortDate(p.start), true) + label(path.b, 'clears up ' + shortDate(p.end), false) +
        '<circle class="tw-loop-stop" cx="' + path.a[0].toFixed(1) + '" cy="' + path.a[1].toFixed(1) + '" r="3.6"/>' +
        '<circle class="tw-loop-stop" cx="' + path.b[0].toFixed(1) + '" cy="' + path.b[1].toFixed(1) + '" r="3.6"/>' +
        '</g>';
    }).join('');
    var g = uid('twmg');
    var rows = periods.map(function (p, i) {
      return '<li><button type="button" class="tw-mr-row tw-a" style="--d:' + (0.22 + i * 0.08).toFixed(2) + '" data-act="loop" data-i="' + i + '" aria-pressed="' + (i ? 'false' : 'true') + '" aria-label="' + esc(rangeLong(p.start, p.end) + ': trace this stretch') + '"><span class="tw-mr-n">0' + (i + 1) + '</span><span class="tw-mr-d">' + esc(rangeShort(p.start, p.end)) + '</span><span class="tw-mr-tag" aria-hidden="true">LOOP</span></button></li>';
    }).join('');
    var n = periods.length;
    var inner = teaserHtml('__CARD_NUM__', esc(cap(word(n))) + ' times this year, wires cross.', 'Mercury loops <em class="tw-serif tw-t-acc">backward.</em>', 'plum') +
      '<div class="tw-in">' + header(ctx, '__CARD_NUM__', 'MIX-UP WEEKS') +
      '<div class="tw-mr-hero tw-a" style="--d:.05">' +
      '<h2 class="tw-mr-title">Mix-up <em class="tw-serif">weeks.</em></h2>' +
      '<span class="tw-mr-count">×' + n + ' IN ' + esc(ctx.year) + '</span>' +
      '</div>' +
      (mr.intro ? '<p class="tw-mr-intro tw-a" style="--d:.11">' + esc(mr.intro) + '</p>' : '') +
      '<div class="tw-mr-deck tw-p" style="--d:.16">' +
      '<figure class="tw-loopbox"><svg viewBox="0 0 356 132" role="img" aria-label="Mercury’s real apparent loop across the sky during each three-week mix-up stretch">' +
      '<defs><radialGradient id="' + g + '" cx="35%" cy="30%" r="75%"><stop offset="0" stop-color="#FFFFFF"/><stop offset=".55" stop-color="#E8E1D5"/><stop offset="1" stop-color="#7B746A"/></radialGradient></defs>' +
      loops + '<g class="tw-rider"><circle r="6.8" fill="url(#' + g + ')" stroke="#161513" stroke-width="1.4"/></g></svg>' +
      '<figcaption><span>MERCURY’S BACKWARD ORBIT</span><span>1 DOT = 1 WEEK</span></figcaption></figure>' +
      '<div class="tw-mr-scrub" data-noshare><span class="tw-mr-scrub-lbl">⏪ REWIND</span>' +
      '<input type="range" class="tw-range tw-range-mr tw-mr-range" min="0" max="100" value="0" aria-label="Slide to trace Mercury’s backward loop"></div>' +
      '</div>' +
      '<ol class="tw-mr-rows">' + rows + '</ol>' +
      '<div class="tw-mr-foot tw-a" style="--d:.34"><span class="tw-stamp" aria-hidden="true">SLOW DOWN · READ TWICE</span>' +
      (mr.advice ? '<p class="tw-mr-advice">' + esc(mr.advice) + '</p>' : '') +
      '</div></div>';
    return { key: 'mercury', tone: 'light', title: 'Mix-up weeks', html: card('mercury', 'light', 'Mix-up weeks', inner),
      caption: function () {
        return 'Mercury backward, ' + word(n) + ' times in ' + ctx.year + ': ' + periods.map(function (p) { return rangeShort(p.start, p.end).replace(' → ', ' to '); }).join(', ') + '.';
      } };
  }

  function eclipseCard(ctx) {
    var e = ctx.data.eclipse_season;
    var eclipses = e ? list(e.eclipses).filter(function (x) { return parts(x.date); }) : [];
    if (!e || !eclipses.length) return null;
    var steps = eclipses.slice(0, 4).map(function (x, i) {
      var solar = /solar/i.test(x.kind || '');
      var visual = solar
        ? '<span class="tw-ecl tw-ecl-solar">' + sprite('eclipse-solar', 'tw-ecl-corona') + '<span class="tw-ecl-glow"></span><span class="tw-ecl-sun"></span><span class="tw-ecl-moon"></span></span>'
        : '<span class="tw-ecl tw-ecl-lunar"><span class="tw-ecl-full"></span><span class="tw-ecl-copper"></span>' + sprite('eclipse-lunar', 'tw-ecl-blood') + '</span>';
      return '<li class="tw-ecl-step tw-p" style="--d:' + (0.2 + i * 0.12).toFixed(2) + ';--i:' + i + '">' + visual +
        '<p class="tw-ecl-date">' + esc(shortDate(x.date)) + '</p><p class="tw-ecl-kind">' + (solar ? 'Solar' : 'Lunar') + '</p></li>';
    }).join('');
    var inner = teaserHtml('__CARD_NUM__', 'Now… turn the lights down.', esc(cap(word(eclipses.length))) + ' eclipses in 30 days. <em class="tw-serif tw-t-acc">Developing the film.</em>', 'safelight') +
      '<div class="tw-in">' + header(ctx, '__CARD_NUM__', 'LOW-CLARITY MONTH') +
      '<div class="tw-ecl-frame">' +
      '<div class="tw-ecl-badge-row"><span class="tw-kicker tw-persimmon">' + esc(rangeLong(e.start, e.end)) + '</span><span class="tw-ecl-tag">WAIT IT OUT</span></div>' +
      '<h2 class="tw-ecl-title tw-a" style="--d:.08">' + esc(e.headline || 'Eclipse month.') + (e.accent ? ' <em class="tw-serif">' + esc(e.accent) + '</em>' : '') + '</h2>' +
      '<ol class="tw-ecl-steps" style="--n:' + Math.min(4, eclipses.length) + '">' + steps + '</ol>' +
      '<div class="tw-ecl-fader" data-noshare><button type="button" class="tw-ecl-fader-btn" data-act="expose-eclipse">● Slide to eclipse</button>' +
      '<input type="range" class="tw-range tw-range-dark tw-ecl-range" min="0" max="100" value="0" aria-label="Slide to reveal the eclipses"></div>' +
      (e.body ? '<p class="tw-ecl-body tw-a" style="--d:.35">' + esc(e.body) + '</p>' : '') +
      (e.avoid ? '<div class="tw-box tw-box-persimmon tw-a" style="--d:.45"><p class="tw-box-k">WHAT TO PAUSE</p><p class="tw-box-t">' + esc(e.avoid) + '</p></div>' : '') +
      '</div></div>';
    return { key: 'eclipse', tone: 'dark', title: 'Eclipse month', html: card('eclipse', 'dark', 'Eclipse month', inner),
      caption: function () { return (e.headline || '') + (e.accent ? ' ' + e.accent : '') + ' ' + rangeLong(e.start, e.end) + '.'; } };
  }

  function decisionsCard(ctx) {
    var items = list(ctx.data.decisions).filter(function (d) { return d.chip && d.title; });
    if (!items.length) return null;
    var chips = items.map(function (d, i) {
      return '<button type="button" class="tw-dchip" data-act="decision" data-i="' + i + '" aria-pressed="' + (i ? 'false' : 'true') + '">' + esc(d.chip) + '</button>';
    }).join('');
    var ticks = MONTHS.map(function (m) { return '<span>' + m.charAt(0) + '</span>'; }).join('');
    var inner = teaserHtml('__CARD_NUM__', 'Big moves aren’t just what — they’re when.', esc(cap(word(items.length))) + ' calls, mapped to the <em class="tw-serif tw-t-acc">exact week.</em>', 'ink') +
      '<div class="tw-in">' + header(ctx, '__CARD_NUM__', 'MAKE YOUR MOVE') +
      '<h2 class="tw-dec-title tw-a" style="--d:.05">' + esc(cap(word(items.length))) + ' big call' + (items.length === 1 ? '' : 's') + ', timed to the <em class="tw-serif">week.</em></h2>' +
      '<div class="tw-dchips tw-a" style="--d:.12" role="group" aria-label="Choose a decision">' + chips + '</div>' +
      '<div class="tw-dec-live tw-p" style="--d:.18" aria-live="polite">' +
      '<div class="tw-dec-head"><span class="tw-dec-code" data-d-code>CALL 01 / 0' + items.length + '</span><span class="tw-dec-yr">' + esc(ctx.year) + '</span></div>' +
      '<h3 class="tw-dec-name" data-d-title></h3>' +
      '<div class="tw-strip" aria-hidden="true"><div class="tw-strip-bar" data-d-strip></div><div class="tw-strip-ticks">' + ticks + '</div></div>' +
      '<div class="tw-dec-boxes">' +
      '<div class="tw-dec-block tw-dec-best"><span class="tw-dec-tag">✓ BEST WINDOW</span><p class="tw-dec-copy" data-d-best></p></div>' +
      '<div class="tw-dec-block tw-dec-wait"><span class="tw-dec-tag">✕ BETTER TO WAIT</span><p class="tw-dec-copy" data-d-wait></p></div>' +
      '</div></div></div>';
    return { key: 'decisions', tone: 'dark', title: 'Decisions', html: card('decisions', 'dark', 'Decisions', inner),
      caption: function () { var d = items[ctx.state.d] || items[0]; return d.title + '. Best: ' + (d.best || ''); },
      items: items };
  }

  function areasCard(ctx) {
    var items = list(ctx.data.areas).filter(function (a) { return a.tab && a.headline; });
    if (!items.length) return null;
    var tabs = items.map(function (a, i) {
      return '<button type="button" class="tw-tab" role="tab" id="tw-tab-' + i + '" data-akey="' + esc(String(a.key || '').toLowerCase()) + '" data-act="area" data-i="' + i + '" aria-selected="' + (i ? 'false' : 'true') + '" aria-controls="tw-area-panel" tabindex="' + (i ? '-1' : '0') + '">' + esc(a.tab) + '</button>';
    }).join('');
    var inner = teaserHtml('__CARD_NUM__', 'Work. Money. Love. Home. Energy.', esc(cap(word(items.length))) + ' chapters of your <em class="tw-serif tw-t-acc">' + esc(ctx.year) + '.</em>', 'warm') +
      '<div class="tw-in">' + header(ctx, '__CARD_NUM__', 'LIFE AREAS') +
      '<div class="tw-tabs tw-a" style="--d:.08" role="tablist" aria-label="Areas of life">' + tabs + '</div>' +
      '<div class="tw-area tw-p" style="--d:.14" id="tw-area-panel" role="tabpanel" aria-labelledby="tw-tab-0">' +
      '<div class="tw-area-top">' +
      '<div class="tw-area-meta"><span class="tw-area-idx" data-a-idx>01 / 0' + items.length + '</span><p class="tw-area-label" data-a-label></p></div>' +
      '<span class="tw-area-icon" data-a-icon></span>' +
      '</div>' +
      '<div class="tw-area-main">' +
      '<h3 class="tw-area-head" data-a-head></h3>' +
      '<p class="tw-area-body" data-a-body></p>' +
      '</div>' +
      '<div class="tw-area-foot" data-noshare>' +
      '<span>EDITION BRIEF · ' + esc(ctx.year) + '</span>' +
      '<button type="button" class="tw-area-next" data-act="area-next" data-a-next>Next chapter →</button>' +
      '</div></div></div>';
    return { key: 'areas', tone: 'dark', title: 'What you care about', html: card('areas', 'dark', 'What you care about', inner),
      caption: function () { var a = items[ctx.state.a] || items[0]; return (a.label || a.tab) + ' in ' + ctx.year + '. ' + a.headline; },
      items: items };
  }

  function eldersCard(ctx) {
    var items = list(ctx.data.habits).filter(function (h) { return h.when && h.text; });
    if (!items.length) return null;
    var rows = items.map(function (h, i) {
      var id = HABIT_SPRITE[h.key] || 'diya';
      return '<li class="tw-habit' + (i ? '' : ' is-open') + '"><button type="button" class="tw-habit-btn" data-act="habit" data-i="' + i + '" aria-expanded="' + (i ? 'false' : 'true') + '" aria-controls="tw-habit-' + i + '">' +
        '<span class="tw-habit-ico-wrap">' + sprite(id, 'tw-habit-icon') + '</span>' +
        '<span class="tw-habit-day">' + esc(h.when) + '</span>' +
        '<span class="tw-habit-mark" aria-hidden="true"></span></button>' +
        '<div class="tw-habit-text" id="tw-habit-' + i + '"' + (i ? ' hidden' : '') + '><p>' + esc(h.text) + '</p></div></li>';
    }).join('');
    var inner = teaserHtml('__CARD_NUM__', 'Not everything needs a calendar alert.', esc(cap(word(items.length))) + ' quiet rituals that <em class="tw-serif tw-t-acc">cost nothing.</em>', 'saffron') +
      '<div class="tw-in">' + header(ctx, '__CARD_NUM__', 'GROUNDING HABITS') +
      '<div class="tw-elders-hero tw-a" style="--d:.05">' +
      '<h2 class="tw-elders-title">Small rituals to stay <em class="tw-serif">grounded.</em></h2>' +
      '<p class="tw-elders-sub">OLD FAMILY WISDOM · NONE OF IT COSTS MONEY</p>' +
      '</div>' +
      '<ul class="tw-habits tw-a" style="--d:.16">' + rows + '</ul>' +
      '<p class="tw-elders-foot"><span>GENTLE RITUALS · NOT RULES</span><span>KEEP WHAT FITS</span></p></div>';
    return { key: 'elders', tone: 'light', title: 'What the elders do', html: card('elders', 'light', 'What the elders do', inner),
      caption: function () { var h = items[ctx.state.h] || items[0]; return h.when + '. ' + h.text; } };
  }

  function verseCard(ctx) {
    var v = ctx.data.verse;
    var lines = v ? list(v.lines) : [];
    if (!lines.length) return null;
    var n = 0;
    var html = lines.map(function (line) {
      var words = String(line).split(/\s+/).filter(Boolean).map(function (w) {
        n += 1;
        return '<span class="tw-w" style="--i:' + n + '">' + esc(w) + '</span>';
      });
      n += 2;
      return '<span class="tw-verse-line">' + words.join(' ') + '</span>';
    }).join('');
    var crumbs = '';
    for (var i = 0; i < 12; i++) {
      var a = (i / 12) * 360 + (i % 2 ? 15 : 0), dist = 54 + (i % 4) * 24;
      crumbs += '<span class="tw-crumb" style="--a:' + a + 'deg;--r:' + dist + ';--i:' + i + '"></span>';
    }
    var luckyNums = [];
    ctx.months.forEach(function (m) { if (verdictOf(m.verdict) === 'good') luckyNums.push(String(m.month).padStart(2, '0')); });
    if (luckyNums.length < 4) luckyNums = ['01', '04', '05', '12', String(ctx.year).slice(-2)];
    else luckyNums.push(String(ctx.year).slice(-2));
    var inner = teaserHtml('__CARD_NUM__', 'One last thing before ' + esc(ctx.year + 1) + '.', 'Your whole year, folded into <em class="tw-serif tw-t-acc">a single line.</em>', 'safelight') +
      '<div class="tw-in">' + header(ctx, '__CARD_NUM__', 'YOUR FORTUNE COOKIE') +
      '<div class="tw-cookie-stage">' +
      '<button type="button" class="tw-cookie-btn" data-act="crack" aria-label="Tap to crack open your fortune cookie">' +
      '<span class="tw-cookie-shadow" aria-hidden="true"></span>' +
      '<span class="tw-crumbs" aria-hidden="true">' + crumbs + '</span>' +
      '<span class="tw-cookie-tip" aria-hidden="true"></span>' +
      '<img class="tw-cookie-whole" src="' + esc(assetUrl('fortune-cookie-whole.webp?v=2')) + '" alt="" aria-hidden="true" decoding="async">' +
      '<img class="tw-cookie-half tw-cookie-left" src="' + esc(assetUrl('fortune-cookie-left.webp?v=2')) + '" alt="" aria-hidden="true" decoding="async">' +
      '<img class="tw-cookie-half tw-cookie-right" src="' + esc(assetUrl('fortune-cookie-right.webp?v=2')) + '" alt="" aria-hidden="true" decoding="async">' +
      '</button>' +
      '<button type="button" class="tw-tease-pill tw-cookie-cta" data-act="crack" data-noshare>Tap to crack open</button>' +
      '<div class="tw-fortune-slip">' +
      '<div class="tw-verse-box"><h2 class="tw-verse" data-fit-h>' + html + '</h2></div>' +
      '<p class="tw-fortune-nums" aria-hidden="true">LUCKY NOS · ' + esc(luckyNums.join(' · ')) + '</p>' +
      '</div></div>' +
      '<div class="tw-verse-foot">' +
      (v.source ? '<p class="tw-box-k">' + esc(v.source) + '</p>' : '') +
      (v.note ? '<p class="tw-verse-note">' + esc(v.note) + '</p>' : '') + '</div></div>';
    return { key: 'verse', tone: 'light', title: 'Your fortune cookie', html: card('verse', 'light', 'Your fortune cookie', inner, '', 'tw-grid-bg'),
      caption: function () { return lines.join(' ') + (v.source ? ' ' + v.source + '.' : ''); } };
  }

  function closingCard(ctx) {
    var nc = ctx.data.next_chapter || null;
    var hasDate = nc && parts(nc.date);
    var inner = teaserHtml('__CARD_NUM__', esc(ctx.year) + ' is only one chapter.', 'Look ahead to your <em class="tw-serif tw-t-acc">next big shift.</em>', 'gold') +
      (hasDate ? '<div class="tw-sky" aria-hidden="true"><canvas class="tw-sky-back"></canvas><canvas class="tw-sky-front"></canvas></div>' : '') +
      '<div class="tw-in">' + header(ctx, '__CARD_NUM__', 'WHAT COMES NEXT') +
      (hasDate ? '<div class="tw-close-sky tw-sky-anchor"><p class="tw-skydate tw-close-skydate"><span data-sky-date></span><span>' + esc('YOUR NEXT BIG SHIFT') + '</span></p></div>' : '') +
      '<div class="tw-close-copy">' +
      (hasDate ? '<button type="button" class="tw-close-seal-cover" data-act="claim-pass" data-noshare><span class="tw-close-seal-k">NEXT EDITION PASS</span><span class="tw-close-seal-t">See when your next big life chapter begins</span><span class="tw-tease-pill">Tap to stamp pass →</span></button>' : '') +
      (hasDate
        ? '<div class="tw-close-top-row"><p class="tw-kicker tw-matcha">Next big shift</p><span class="tw-pass-stamp" aria-hidden="true">PASS ISSUED</span></div><h2 class="tw-close-date tw-a" style="--d:.1">' + esc(longDate(nc.date, true)) + '</h2>'
        : '<h2 class="tw-close-date tw-a" style="--d:.1">That was your ' + esc(ctx.year) + '.</h2>') +
      (nc && nc.body ? '<p class="tw-close-body tw-a" style="--d:.22">' + esc(nc.body) + '</p>' : '') +
      '<p class="tw-sign tw-serif tw-a" style="--d:.34">Tota</p>' +
      '<div class="tw-close-actions" data-noshare>' +
      '<a class="tw-btn tw-btn-matcha" href="' + PLAY_URL + '" target="_blank" rel="noopener">Ask Tota about any line <span aria-hidden="true">↗</span></a>' +
      '<div class="tw-btn-row"><button type="button" class="tw-btn tw-btn-line" data-act="share">Send to someone</button><button type="button" class="tw-btn tw-btn-line" data-act="replay">Replay &amp; re-wrap</button></div>' +
      (list(ctx.data.dates).length ? '<button type="button" class="tw-link tw-link-cream" data-act="dates">Every date, and the sky behind it</button>' : '') +
      '</div><p class="tw-close-fine">For reflection and perspective. Not medical, financial, or legal advice.</p></div></div>';
    return { key: 'closing', tone: 'dark', title: 'Next chapter', html: card('closing', 'dark', 'Next chapter', inner),
      caption: function () { return 'My ' + ctx.year + ', read by Tota.'; } };
  }

  function lockCard(ctx) {
    var sealed = ['Lucky receipt', 'Fragile windows', 'Capsule oracle', 'Gold-seal month', 'Month by month', 'Mercury recall', 'Eclipse darkroom', 'Six decisions', 'Pack contents', 'Care instructions', 'Fortune cookie', 'Next edition pass'];
    var listHtml = sealed.map(function (t, i) { return '<li><span>' + String(i + 4).padStart(2, '0') + '</span>' + esc(t) + '</li>'; }).join('');
    var inner = '<div class="tw-in">' + header(ctx, '__CARD_NUM__', 'SEALED PACK') +
      '<h2 class="tw-lock-title tw-a" style="--d:.05">Twelve more cards are <em class="tw-serif">sealed.</em></h2>' +
      '<div class="tw-peek tw-a" style="--d:.18" aria-hidden="true">' +
      '<div class="tw-peek-card tw-peek-good"><span class="tw-peek-k">03 · Lucky Receipt</span><span class="tw-peek-blur"><b>25 JAN</b><i></i><i></i><b>03 JUN</b><i></i></span></div>' +
      '<div class="tw-peek-card tw-peek-careful"><span class="tw-peek-k">04 · Fragile</span><span class="tw-peek-blur"><b>06 FEB →</b><b>22 MAR</b><i></i><i></i></span></div>' +
      '<span class="tw-peek-tape">' + lockIcon() + ' SEALED EDITION</span></div>' +
      '<ol class="tw-sealed tw-a" style="--d:.3">' + listHtml + '</ol>' +
      '<button type="button" class="tw-btn tw-btn-matcha tw-unlock tw-a" style="--d:.24" data-act="unlock" data-noshare>Open my full ' + esc(ctx.year) + ' for <b>₹99</b> <span aria-hidden="true">→</span></button>' +
      '<p class="tw-lock-note tw-a" style="--d:.34">Every month, every date, and the sky behind it. Yours to keep, with a PDF on WhatsApp.</p>' +
      '</div>';
    return { key: 'lock', tone: 'dark', title: 'Open the full edition', html: card('lock', 'dark', 'Open the full edition', inner), noshare: true,
      caption: function () { return 'My ' + ctx.year + ', read by Tota.'; } };
  }

  function datesHtml(ctx, headingTag, headingId) {
    var dates = list(ctx.data.dates);
    var rows = dates.map(function (d) {
      var when = d.end ? esc(shortDate(d.start)) + '<br>→ ' + esc(shortDate(d.end)) : esc(shortDate(d.start));
      return '<li><span class="tw-date-d">' + when + '</span><span class="tw-date-m"><b>' + esc(d.meaning) + '</b><span>' + esc(d.sky) + '</span></span></li>';
    }).join('');
    var fine = list(ctx.data.fine_print).map(function (f) { return '<p><b>' + esc(f.label) + '</b> ' + esc(f.body) + '</p>'; }).join('');
    return (rows ? '<ol class="tw-dates">' + rows + '</ol>' : '') +
      (fine ? '<' + headingTag + ' class="tw-fine-title tw-serif"' + (headingId ? ' id="' + headingId + '"' : '') + '>The fine print</' + headingTag + '><div class="tw-fine">' + fine + '</div>' : '');
  }

  /* ── Mount ──────────────────────────────────────────────────────────────── */
  function mount(root, data, options) {
    options = options || {};
    data = data || {};
    var mode = options.mode === 'preview' ? 'preview' : 'full';
    var ctx = {
      data: data, mode: mode,
      year: data.year || new Date().getFullYear(),
      name: data.name || options.name || 'you',
      months: list(data.months).slice().sort(function (a, b) { return a.month - b.month; }),
      state: { m: 0, d: 0, a: 0, h: 0, revealed: false, why: false, loop: 0 },
    };
    var builders = mode === 'preview'
      ? [coverCard, summaryCard, yearCard, lockCard]
      : [coverCard, summaryCard, yearCard, goodCard, carefulCard, questionCard, topCard, monthCard, mercuryCard, eclipseCard, decisionsCard, areasCard, eldersCard, verseCard, closingCard];
    var cards = builders.map(function (build) { return build(ctx); }).filter(Boolean);
    var totalStr = String(cards.length).padStart(2, '0');
    cards.forEach(function (c, idx) {
      var numStr = String(idx + 1).padStart(2, '0') + ' / ' + totalStr;
      c.html = c.html.replace(/__CARD_NUM__/g, numStr);
    });
    var byKey = {};
    cards.forEach(function (c) { byKey[c.key] = c; });
    var hasAppendix = mode === 'full';

    root.innerHTML = '<div class="tw tw--' + mode + (REDUCED ? '' : ' tw-motion') + '" data-chrome="dark">' +
      '<p class="tw-hint tw-hint-brand" aria-hidden="true">ask tota</p>' +
      '<p class="tw-hint tw-hint-keys" aria-hidden="true">↑ ↓ to move<br>S to share a card</p>' +
      '<div class="tw-col">' + cards.map(function (c) { return c.html; }).join('') +
      (hasAppendix ? '<section class="tw-appendix" aria-labelledby="tw-appendix-title">' +
        '<h2 class="tw-appendix-title" id="tw-appendix-title">Every date in this report, and the sky behind it.</h2>' +
        '<p class="tw-appendix-sub">Check any of them against a Panchang or another chart. They should match.</p>' +
        datesHtml(ctx, 'h3') +
        '<div class="tw-appendix-slot" data-tw-slot></div>' +
        '<footer class="tw-appendix-foot"><span class="tw-brand">ask tota</span><nav aria-label="Legal"><a href="privacy.html">Privacy</a><a href="terms.html">Terms</a></nav></footer>' +
        '</section>' : '') +
      '</div>' +
      '<nav class="tw-rail" aria-label="Cards">' + cards.map(function (c, i) {
        return '<button type="button" class="tw-rail-b" data-act="rail" data-i="' + i + '" aria-label="' + esc((i + 1) + '. ' + c.title) + '"><span></span></button>';
      }).join('') + '</nav>' +
      '<button type="button" class="tw-share" data-act="share" aria-haspopup="dialog">Share <span aria-hidden="true">↗</span></button>' +
      '<div class="tw-sheet-wrap" data-sheet="share" hidden><div class="tw-scrim" data-act="close"></div>' +
      '<div class="tw-sheet" role="dialog" aria-modal="true" aria-labelledby="tw-share-title" tabindex="-1">' +
      '<div class="tw-sheet-head"><h2 id="tw-share-title" class="tw-serif">Share this card</h2><button type="button" class="tw-x" data-act="close" aria-label="Close">×</button></div>' +
      '<div class="tw-share-body"><div class="tw-share-thumb"><img alt="" hidden></div><p class="tw-share-caption"></p></div>' +
      '<div class="tw-share-actions"><button type="button" class="tw-btn tw-btn-ink" data-act="share-native" hidden>Share to story</button>' +
      '<div class="tw-btn-row"><button type="button" class="tw-btn tw-btn-out" data-act="save">Save image</button><button type="button" class="tw-btn tw-btn-out" data-act="copy">Copy caption</button></div></div>' +
      '<p class="tw-share-status" role="status" aria-live="polite"></p></div></div>' +
      (list(data.dates).length || list(data.fine_print).length ? '<div class="tw-sheet-wrap tw-sheet-full" data-sheet="dates" hidden>' +
        '<div class="tw-sheet tw-dates-sheet" role="dialog" aria-modal="true" aria-labelledby="tw-dates-title" tabindex="-1">' +
        '<div class="tw-sheet-head tw-dates-head"><div><h2 id="tw-dates-title">Every date in this report, and the sky behind it.</h2><p>Check any of them against a Panchang or another chart. They should match.</p></div><button type="button" class="tw-x tw-x-ring" data-act="close" aria-label="Close">×</button></div>' +
        '<div class="tw-dates-scroll">' + datesHtml(ctx, 'h3') + '</div></div></div>' : '') +
      '</div>';

    var tw = root.firstChild;
    var col = tw.querySelector('.tw-col');
    var cardEls = Array.prototype.slice.call(col.querySelectorAll('.tw-card'));
    var railButtons = Array.prototype.slice.call(tw.querySelectorAll('.tw-rail-b'));
    var shareButton = tw.querySelector('.tw-share');
    var appendix = tw.querySelector('.tw-appendix');
    var current = 0, active = false, sheetOpen = null, sheetReturn = null, destroyed = false;
    var scenes = [];
    var moved = [];
    var observers = [];
    var timers = [];
    var loopTimer = null, loopUserPicked = false, riderFrame = 0;

    if (hasAppendix && options.appendix) {
      var slot = tw.querySelector('[data-tw-slot]');
      (Array.isArray(options.appendix) ? options.appendix : [options.appendix]).forEach(function (node) {
        if (!node) return;
        moved.push({ node: node, parent: node.parentNode, next: node.nextSibling });
        slot.appendChild(node);
      });
    }

    function cardIndex(key) {
      for (var i = 0; i < cards.length; i++) if (cards[i].key === key) return i;
      return -1;
    }
    function cardEl(key) { var i = cardIndex(key); return i < 0 ? null : cardEls[i]; }

    /* Fit single-line display type to the card width, and verse blocks to their box. */
    function fitAll(scope) {
      Array.prototype.forEach.call(scope.querySelectorAll('[data-fit]'), function (el) {
        el.style.removeProperty('--fit');
        var box = el.clientWidth;
        if (!box) return;
        if (el.scrollWidth > box + 1) el.style.setProperty('--fit', (box / el.scrollWidth * 0.98).toFixed(3));
      });
      Array.prototype.forEach.call(scope.querySelectorAll('[data-fit-h]'), function (el) {
        el.style.removeProperty('--fit');
        var box = el.parentNode;
        if (!box.clientHeight) return;
        var fit = 1;
        for (var i = 0; i < 10 && (el.scrollHeight > box.clientHeight + 1 || el.scrollWidth > box.clientWidth + 1); i++) {
          fit *= 0.9; el.style.setProperty('--fit', fit.toFixed(3));
        }
      });
    }

    /* Chrome: rail, share pill, current card, desktop backdrop color, Style A teasers. */
    var themeMeta = document.querySelector('meta[name="theme-color"]');
    var themeBefore = themeMeta ? themeMeta.getAttribute('content') : null;
    var teaserTimers = {};
    var TEASER_DURATION = 2400;
    function teaserTone(teaser) {
      var t = teaser && teaser.getAttribute('data-teaser-theme');
      return (t === 'cream' || t === 'matcha' || t === 'warm') ? 'light' : 'dark';
    }
    function syncBackdrop(el) {
      if (!el) return;
      var teaser = el.classList.contains('is-teasing') ? el.querySelector('.tw-teaser') : null;
      var bg = teaser
        ? (window.getComputedStyle(teaser).getPropertyValue('--t-bg').trim() || window.getComputedStyle(el).getPropertyValue('--bg').trim() || CREAM)
        : (window.getComputedStyle(el).getPropertyValue('--bg').trim() || CREAM);
      tw.style.setProperty('--tw-page-bg', bg);
      if (active) {
        document.documentElement.style.setProperty('--tw-page-bg', bg);
        document.body.style.setProperty('--tw-page-bg', bg);
        if (themeMeta) themeMeta.setAttribute('content', bg);
      }
    }
    function applyCardChrome(i) {
      var c = cards[i], el = cardEls[i];
      var teasing = Boolean(el && el.classList.contains('is-teasing'));
      var teaser = teasing ? el.querySelector('.tw-teaser') : null;
      tw.setAttribute('data-chrome', teasing ? teaserTone(teaser) : (c ? c.tone : 'light'));
      tw.classList.toggle('is-noshare', Boolean(c && c.noshare) || teasing);
      syncBackdrop(el);
    }
    function hasPendingTeaser(el) {
      return Boolean(!REDUCED && el && el.querySelector('.tw-teaser') && el.dataset.teased !== '1');
    }
    function clearTeaserTimer(el) {
      var key = el && el.getAttribute('data-key');
      if (key && teaserTimers[key]) { window.clearTimeout(teaserTimers[key]); delete teaserTimers[key]; }
    }
    function finishTeaser(el) {
      if (!el || !el.querySelector('.tw-teaser')) return;
      clearTeaserTimer(el);
      el.dataset.teased = '1';
      el.classList.remove('is-teasing');
      el.classList.add('is-teased');
      markIn(el);
      var idx = cardEls.indexOf(el);
      if (idx === current) applyCardChrome(idx);
      if (el === yearEl && idx === current) resetYearIdle();
    }
    function startTeaser(el) {
      if (!hasPendingTeaser(el) || el.classList.contains('is-teasing')) return;
      clearTeaserTimer(el);
      el.classList.remove('is-teased');
      el.classList.add('is-teasing');
      var idx = cardEls.indexOf(el);
      if (idx === current) applyCardChrome(idx);
      var key = el.getAttribute('data-key');
      teaserTimers[key] = window.setTimeout(function () { finishTeaser(el); }, TEASER_DURATION);
    }
    function cancelTeaser(el) {
      if (!el || !el.classList.contains('is-teasing')) return;
      clearTeaserTimer(el);
      el.classList.remove('is-teasing');
    }
    function setCurrent(i) {
      current = i;
      railButtons.forEach(function (b, k) {
        if (k === i) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current');
      });
      if (hasPendingTeaser(cardEls[i])) startTeaser(cardEls[i]);
      applyCardChrome(i);
      if (cardEls[i] === yearEl && !yearEl.classList.contains('is-teasing')) resetYearIdle();
      else stopYearIdle();
    }
    function nearestIndex() {
      var best = 0, bestDist = Infinity;
      cardEls.forEach(function (el, i) {
        var d = Math.abs(el.getBoundingClientRect().top);
        if (d < bestDist) { bestDist = d; best = i; }
      });
      return best;
    }
    function inAppendix() {
      return Boolean(appendix) && appendix.getBoundingClientRect().top < window.innerHeight * 0.5;
    }
    function scrollToEl(el) {
      if (!el) return;
      var top = window.pageYOffset + el.getBoundingClientRect().top;
      window.scrollTo({ top: top, behavior: REDUCED ? 'instant' : 'smooth' });
    }
    function go(i) {
      i = Math.max(0, Math.min(cardEls.length - 1, i));
      scrollToEl(cardEls[i]);
    }

    function markIn(el) {
      if (el.classList.contains('is-in')) return;
      el.classList.add('is-in');
      var key = el.getAttribute('data-key');
      if (key === 'mercury') startLoops();
      if (key === 'good' && REDUCED) el.classList.add('is-printed', 'is-rolled');
    }
    var io = null;
    if ('IntersectionObserver' in window) {
      io = new IntersectionObserver(function (entries) {
        entries.forEach(function (entry) {
          var i = cardEls.indexOf(entry.target);
          if (entry.isIntersecting && entry.intersectionRatio >= 0.3 && !hasPendingTeaser(entry.target)) markIn(entry.target);
          if (entry.isIntersecting && entry.intersectionRatio >= 0.5) setCurrent(i);
          if (!entry.isIntersecting && entry.target.classList.contains('is-teasing')) cancelTeaser(entry.target);
          scenes.forEach(function (s) { if (s.card === entry.target) s.setVisible(entry.isIntersecting); });
          if (entry.target.getAttribute('data-key') === 'mercury') setRider(entry.isIntersecting);
        });
      }, { threshold: [0, 0.3, 0.5, 0.8] });
      cardEls.forEach(function (el) { io.observe(el); });
      observers.push(io);
      var near = new IntersectionObserver(function (entries) {
        entries.forEach(function (entry) { if (entry.isIntersecting) hydrateSprites(entry.target); });
      }, { rootMargin: '120% 0px' });
      cardEls.forEach(function (el) { near.observe(el); });
      observers.push(near);
      if (appendix) {
        var appIo = new IntersectionObserver(function (entries) {
          entries.forEach(function (entry) {
            var inside = entry.isIntersecting && entry.boundingClientRect.top < window.innerHeight * 0.5;
            tw.classList.toggle('is-appendix', inside);
            if (inside) { railButtons.forEach(function (b) { b.removeAttribute('aria-current'); }); tw.setAttribute('data-chrome', 'light'); syncBackdrop(appendix); }
            else setCurrent(nearestIndex());
          });
        }, { threshold: [0, 0.25, 0.5, 0.75, 1] });
        appIo.observe(appendix);
        observers.push(appIo);
      }
    } else {
      cardEls.forEach(function (el) { markIn(el); hydrateSprites(el); });
      scenes.forEach(function (s) { s.setVisible(true); });
    }
    setCurrent(0);

    function vibe(pattern) {
      if (navigator.vibrate) { try { navigator.vibrate(pattern); } catch (e) { /* blocked */ } }
    }
    var audioCtx = null;
    function getAudio() {
      if (REDUCED) return null;
      try {
        var AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return null;
        if (!audioCtx) audioCtx = new AC();
        if (audioCtx.state === 'suspended') audioCtx.resume();
        return audioCtx;
      } catch (e) { return null; }
    }
    function playPackTearSound(cardCount) {
      var ac = getAudio();
      if (!ac) return;
      try {
        var now = ac.currentTime;
        // 1. Metallic mylar foil tear: crinkled high-bandpass noise + sharp separation snap
        var tearDur = 0.27;
        var len = Math.floor(ac.sampleRate * tearDur);
        var buf = ac.createBuffer(1, len, ac.sampleRate);
        var ch = buf.getChannelData(0);
        for (var i = 0; i < len; i++) {
          var t = i / len;
          // Micro-rip crackle texture (periodic high-rate fiber-tearing bursts)
          var crackle = 0.45 + 0.55 * Math.pow(Math.abs(Math.sin(t * 58 + Math.sin(t * 17) * 2.4)), 1.6);
          var env = Math.sin(Math.min(1, t * 7) * Math.PI * 0.5) * Math.pow(1 - t, 0.55);
          ch[i] = (Math.random() * 2 - 1) * crackle * env;
        }
        var src = ac.createBufferSource();
        src.buffer = buf;
        var bp = ac.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.setValueAtTime(2400, now);
        bp.frequency.exponentialRampToValueAtTime(5600, now + 0.16);
        bp.frequency.exponentialRampToValueAtTime(3200, now + tearDur);
        bp.Q.value = 1.6;
        var shelf = ac.createBiquadFilter();
        shelf.type = 'highshelf';
        shelf.frequency.value = 4200;
        shelf.gain.value = 7;
        var g = ac.createGain();
        g.gain.setValueAtTime(0.19, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + tearDur);
        src.connect(bp); bp.connect(shelf); shelf.connect(g); g.connect(ac.destination);
        src.start(now);

        // Quick crisp foil-lid pop transient near the end of the rip
        var snapOsc = ac.createOscillator();
        var snapGain = ac.createGain();
        snapOsc.type = 'triangle';
        snapOsc.frequency.setValueAtTime(680, now + 0.17);
        snapOsc.frequency.exponentialRampToValueAtTime(190, now + 0.22);
        snapGain.gain.setValueAtTime(0.001, now + 0.17);
        snapGain.gain.linearRampToValueAtTime(0.075, now + 0.178);
        snapGain.gain.exponentialRampToValueAtTime(0.0008, now + 0.23);
        snapOsc.connect(snapGain); snapGain.connect(ac.destination);
        snapOsc.start(now + 0.17); snapOsc.stop(now + 0.24);

        // 2. Soft velvety paper card-deal flicks synchronized with cards spreading on the table
        var count = Math.min(7, cardCount || 7);
        var flickDur = 0.036, flickLen = Math.floor(ac.sampleRate * flickDur);
        var fBuf = ac.createBuffer(1, flickLen, ac.sampleRate);
        var fCh = fBuf.getChannelData(0);
        for (var j = 0; j < flickLen; j++) {
          var ft = j / flickLen;
          fCh[j] = (Math.random() * 2 - 1) * Math.sin(ft * Math.PI) * Math.pow(1 - ft, 1.3);
        }
        for (var cIdx = 0; cIdx < count; cIdx++) {
          var startT = now + 0.28 + cIdx * 0.065;
          var fSrc = ac.createBufferSource();
          fSrc.buffer = fBuf;
          var fBp = ac.createBiquadFilter();
          fBp.type = 'bandpass';
          fBp.frequency.value = 1050 + cIdx * 95;
          fBp.Q.value = 1.2;
          var fG = ac.createGain();
          fG.gain.setValueAtTime(0.065, startT);
          fG.gain.exponentialRampToValueAtTime(0.001, startT + flickDur);
          fSrc.connect(fBp); fBp.connect(fG); fG.connect(ac.destination);
          fSrc.start(startT);
        }
      } catch (e) { /* audio optional */ }
    }

    /* 01 Cover: scroll-driven + drag-to-tear foil pouch + subtle tilt. */
    var coverEl = cardEl('cover');
    var pouchEl = coverEl && coverEl.querySelector('.tw-pouch');
    var tearZone = coverEl && coverEl.querySelector('.tw-tear-zone');
    var onPouchMove = null, onPouchLeave = null, onScrollTear = null, scrollFrame = 0;
    function setTear(v) {
      if (!coverEl) return;
      v = Math.max(0, Math.min(1, v));
      coverEl.style.setProperty('--tear', v.toFixed(3));
    }
    function setTableInteractive(on) {
      if (!coverEl) return;
      var tbl = coverEl.querySelector('.tw-table');
      if (!tbl) return;
      tbl.setAttribute('aria-hidden', on ? 'false' : 'true');
      Array.prototype.forEach.call(tbl.querySelectorAll('.tw-tcard'), function (btn) {
        btn.tabIndex = on ? 0 : -1;
      });
    }
    function tearCover(goNext) {
      if (!coverEl) return;
      var already = coverEl.classList.contains('is-torn');
      if (!already) {
        coverEl.classList.remove('is-dragging', 'is-scrolling');
        coverEl.classList.add('is-torn');
        setTear(1);
        setTableInteractive(true);
        if (pouchEl) pouchEl.style.transform = '';
        playPackTearSound(coverEl.querySelectorAll('.tw-tcard').length);
        vibe([16, 45, 10, 35, 10]);
      }
      if (goNext && already) go(1);
    }
    if (coverEl && pouchEl && !REDUCED) {
      onPouchMove = function (event) {
        if (coverEl.classList.contains('is-dragging') || coverEl.classList.contains('is-torn')) return;
        var r = coverEl.getBoundingClientRect();
        var px = ((event.clientX - r.left) / r.width - 0.5) * 2;
        var py = ((event.clientY - r.top) / r.height - 0.5) * 2;
        pouchEl.style.transform = 'perspective(900px) rotateY(' + (px * 5.5).toFixed(2) + 'deg) rotateX(' + (-py * 4.5).toFixed(2) + 'deg)';
      };
      onPouchLeave = function () { pouchEl.style.transform = ''; };
      coverEl.addEventListener('pointermove', onPouchMove);
      coverEl.addEventListener('pointerleave', onPouchLeave);

      /* Real-time scroll-driven tear as you scroll away from Cover! */
      onScrollTear = function () {
        if (scrollFrame || !active || destroyed || coverEl.classList.contains('is-torn') || coverEl.classList.contains('is-dragging')) return;
        scrollFrame = window.requestAnimationFrame(function () {
          scrollFrame = 0;
          if (!active || destroyed || coverEl.classList.contains('is-torn')) return;
          var top = coverEl.getBoundingClientRect().top;
          if (top < -4) {
            coverEl.classList.add('is-scrolling');
            var p = Math.min(1, -top / (window.innerHeight * 0.42));
            setTear(p);
            if (p >= 0.9) tearCover(false);
          } else {
            coverEl.classList.remove('is-scrolling');
            setTear(0);
          }
        });
      };
      window.addEventListener('scroll', onScrollTear, { passive: true });
    }
    if (tearZone && !REDUCED) {
      var tearDrag = null, tearSwallow = false;
      tearZone.addEventListener('pointerdown', function (event) {
        if (event.pointerType === 'mouse' && event.button !== 0) return;
        if (coverEl.classList.contains('is-torn')) return;
        tearDrag = { x: event.clientX, y: event.clientY, w: tearZone.clientWidth || 200, active: false, id: event.pointerId };
      });
      tearZone.addEventListener('pointermove', function (event) {
        if (!tearDrag || event.pointerId !== tearDrag.id) return;
        var dx = event.clientX - tearDrag.x, dy = event.clientY - tearDrag.y;
        if (!tearDrag.active && Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(dy)) {
          tearDrag.active = true;
          coverEl.classList.add('is-dragging');
          try { tearZone.setPointerCapture(event.pointerId); } catch (e) {}
        }
        if (tearDrag.active) {
          var p = Math.max(0, Math.min(1, Math.abs(dx) / (tearDrag.w * 0.62)));
          setTear(p);
        }
      });
      var endTear = function (event) {
        if (!tearDrag || event.pointerId !== tearDrag.id) return;
        var dx = Math.abs(event.clientX - tearDrag.x);
        var wasActive = tearDrag.active;
        var p = Math.max(0, Math.min(1, dx / (tearDrag.w * 0.62)));
        tearDrag = null;
        coverEl.classList.remove('is-dragging');
        if (wasActive) {
          tearSwallow = true;
          window.setTimeout(function () { tearSwallow = false; }, 60);
          if (p >= 0.38) tearCover(false);
          else setTear(0);
        }
      };
      tearZone.addEventListener('pointerup', endTear);
      tearZone.addEventListener('pointercancel', endTear);
      tearZone.addEventListener('click', function (event) { if (tearSwallow) { event.stopPropagation(); event.preventDefault(); } }, true);
    }

    /* 02 Summary: interactive 12-month momentum waveform hover/tap inspection. */
    var sumEl = cardEl('summary');
    function pickWave(idx) {
      if (!sumEl) return;
      idx = Math.max(0, Math.min(11, Number(idx)));
      var read = sumEl.querySelector('[data-wave-read]');
      Array.prototype.forEach.call(sumEl.querySelectorAll('.tw-wnode'), function (node) {
        var on = Number(node.getAttribute('data-wi')) === idx;
        node.classList.toggle('is-active', on);
        var dot = node.querySelector('.tw-wdot');
        if (dot) dot.setAttribute('r', on ? '5' : '3.6');
        if (on && read) {
          read.textContent = node.getAttribute('data-wlabel') || '';
          read.setAttribute('data-v', node.getAttribute('data-v') || 'steady');
        }
      });
      Array.prototype.forEach.call(sumEl.querySelectorAll('.tw-wm'), function (btn) {
        btn.classList.toggle('is-active', Number(btn.getAttribute('data-wi')) === idx);
      });
    }
    if (sumEl) {
      var waveSvg = sumEl.querySelector('.tw-wave-svg');
      if (waveSvg) {
        var handleWavePoint = function (e) {
          var node = e.target.closest && e.target.closest('.tw-wnode');
          if (node) pickWave(node.getAttribute('data-wi'));
        };
        waveSvg.addEventListener('pointerover', handleWavePoint);
        waveSvg.addEventListener('click', handleWavePoint);
      }
    }

    /* 03 Year: interactive studio bubble wrap (tap, swipe-across, or pop all 12!). */
    var yearEl = cardEl('year');
    function playPopSound(pitchOffset) {
      var ac = getAudio();
      if (!ac) return;
      try {
        var now = ac.currentTime;
        var osc = ac.createOscillator();
        var gain = ac.createGain();
        var base = 420 + (pitchOffset || 0) * 28 + Math.random() * 65;
        osc.type = 'sine';
        osc.frequency.setValueAtTime(base, now);
        osc.frequency.exponentialRampToValueAtTime(115, now + 0.036);
        gain.gain.setValueAtTime(0.001, now);
        gain.gain.linearRampToValueAtTime(0.11, now + 0.005);
        gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.042);
        osc.connect(gain); gain.connect(ac.destination);
        osc.start(now); osc.stop(now + 0.048);
      } catch (e) { /* audio optional */ }
    }
    var yearPickedMonth = null;
    var yearIdleTimer = 0, yearCycleTimer = 0, yearNudgeCursor = 0;
    var YEAR_IDLE_MS = 3500;
    var VERDICT_PILL = { good: 'STRONG', careful: 'CAREFUL', steady: 'STEADY' };
    function clearYearNudge() {
      if (!yearEl) return;
      yearEl.classList.remove('is-idle-nudge');
      Array.prototype.forEach.call(yearEl.querySelectorAll('.tw-bar.is-nudge'), function (b) { b.classList.remove('is-nudge'); });
    }
    function stopYearIdle() {
      if (yearIdleTimer) { window.clearTimeout(yearIdleTimer); yearIdleTimer = 0; }
      if (yearCycleTimer) { window.clearInterval(yearCycleTimer); yearCycleTimer = 0; }
      clearYearNudge();
    }
    function showNextYearNudge() {
      if (!yearEl || !active || destroyed || REDUCED || ctx.mode === 'preview') { stopYearIdle(); return; }
      if (cardEls[current] !== yearEl || yearEl.classList.contains('is-teasing')) { stopYearIdle(); return; }
      var unpopped = Array.prototype.filter.call(yearEl.querySelectorAll('.tw-bar'), function (b) { return !b.classList.contains('is-popped'); });
      if (!unpopped.length) { stopYearIdle(); return; }
      clearYearNudge();
      var pick = unpopped[yearNudgeCursor % unpopped.length];
      yearNudgeCursor = (yearNudgeCursor + 1) % unpopped.length;
      pick.classList.add('is-nudge');
      yearEl.classList.add('is-idle-nudge');
    }
    function resetYearIdle() {
      stopYearIdle();
      if (!yearEl || !active || destroyed || REDUCED || ctx.mode === 'preview') return;
      if (cardEls[current] !== yearEl || yearEl.classList.contains('is-teasing')) return;
      var hasUnpopped = Boolean(yearEl.querySelector('.tw-bar:not(.is-popped)'));
      if (!hasUnpopped) return;
      yearIdleTimer = window.setTimeout(function () {
        yearIdleTimer = 0;
        showNextYearNudge();
        if (yearEl.classList.contains('is-idle-nudge')) {
          yearCycleTimer = window.setInterval(showNextYearNudge, 2600);
        }
      }, YEAR_IDLE_MS);
    }
    function updateYearBar(mNum) {
      if (!yearEl) return;
      var allBubbles = Array.prototype.slice.call(yearEl.querySelectorAll('.tw-bar'));
      var popped = allBubbles.filter(function (b) { return b.classList.contains('is-popped'); }).length;
      var countEl = yearEl.querySelector('[data-pop-count]');
      if (countEl && ctx.mode !== 'preview') countEl.textContent = popped + ' / ' + allBubbles.length + ' POPPED';
      var readout = yearEl.querySelector('.tw-year-stage');
      var mEl = yearEl.querySelector('[data-year-month]');
      var badge = yearEl.querySelector('[data-year-badge]');
      var line = yearEl.querySelector('[data-year-line]');
      if (mNum) {
        yearPickedMonth = Number(mNum);
        allBubbles.forEach(function (b) { b.classList.toggle('is-active', Number(b.getAttribute('data-m')) === yearPickedMonth); });
        var info = ctx.months.filter(function (x) { return x.month === yearPickedMonth; })[0];
        if (info && readout && mEl && badge && line) {
          var v = verdictOf(info.verdict);
          readout.setAttribute('data-v', v);
          mEl.textContent = MONTHS[info.month - 1] + '.';
          badge.setAttribute('data-v', v);
          badge.querySelector('span').textContent = VERDICT_PILL[v];
          line.textContent = info.headline || VERDICT[v].tile;
          if (!REDUCED) {
            line.classList.remove('tw-yr-swap');
            void line.offsetWidth;
            line.classList.add('tw-yr-swap');
          }
        }
      } else if (readout && mEl && badge && line && ctx.mode !== 'preview') {
        readout.setAttribute('data-v', 'idle');
        mEl.textContent = 'Pop a bubble.';
        badge.setAttribute('data-v', 'idle');
        badge.querySelector('span').textContent = '0 / ' + allBubbles.length;
        line.textContent = 'Tap or swipe any bubble below to reveal what that month holds.';
      }
      var hint = yearEl.querySelector('[data-year-hint]');
      if (hint) {
        if (popped >= allBubbles.length) hint.textContent = 'Tap any month to preview · tap again to open';
        else if (popped > 0) hint.textContent = (allBubbles.length - popped) + ' left to pop · or swipe across';
        else hint.textContent = 'Swipe across to pop a whole row';
      }
      var cta = yearEl.querySelector('[data-year-cta]');
      if (cta) {
        if (popped >= allBubbles.length) {
          cta.textContent = 'Next card ↓';
          cta.setAttribute('data-act', 'next');
        } else {
          cta.textContent = popped > 0 ? 'Pop rest (' + (allBubbles.length - popped) + ')' : 'Pop all ' + allBubbles.length;
          cta.setAttribute('data-act', 'pop-all');
        }
      }
      if (popped >= allBubbles.length) stopYearIdle();
    }
    function popBubble(btn, withSound) {
      if (!btn || btn.classList.contains('is-popped')) return false;
      btn.classList.remove('is-nudge');
      btn.classList.add('is-popped', 'is-just-popped');
      timers.push(window.setTimeout(function () { btn.classList.remove('is-just-popped'); }, 460));
      var mNum = Number(btn.getAttribute('data-m'));
      updateYearBar(mNum);
      resetYearIdle();
      if (withSound) { vibe(12); playPopSound(mNum % 5); }
      return true;
    }
    function popAllBubbles() {
      if (!yearEl) return;
      stopYearIdle();
      var remaining = Array.prototype.filter.call(yearEl.querySelectorAll('.tw-bar'), function (b) { return !b.classList.contains('is-popped'); });
      if (!remaining.length) return;
      remaining.forEach(function (b, idx) {
        timers.push(window.setTimeout(function () { popBubble(b, idx < 6); }, REDUCED ? 0 : idx * 42));
      });
    }
    if (yearEl && ctx.mode !== 'preview' && !REDUCED) {
      var bSheet = yearEl.querySelector('.tw-bwrap-sheet');
      if (bSheet) {
        var popDragging = false, popSwipedAny = false, popDownTarget = null;
        bSheet.addEventListener('pointerdown', function (e) {
          if (e.pointerType === 'mouse' && e.button !== 0) return;
          resetYearIdle();
          var b = e.target.closest('.tw-bar');
          if (!b) return;
          popDragging = true; popSwipedAny = false; popDownTarget = b;
        });
        bSheet.addEventListener('pointermove', function (e) {
          if (!popDragging) return;
          var hit = document.elementFromPoint(e.clientX, e.clientY);
          var b = hit && hit.closest && hit.closest('.tw-bar');
          if (b && b !== popDownTarget && yearEl.contains(b)) {
            if (popDownTarget && !popDownTarget.classList.contains('is-popped')) popBubble(popDownTarget, true);
            if (popBubble(b, true)) popSwipedAny = true;
          }
        });
        var endPopDrag = function () {
          popDragging = false; popDownTarget = null;
          if (popSwipedAny) window.setTimeout(function () { popSwipedAny = false; }, 60);
        };
        window.addEventListener('pointerup', endPopDrag);
        window.addEventListener('pointercancel', endPopDrag);
        bSheet.addEventListener('click', function (e) {
          if (popSwipedAny) { e.stopPropagation(); e.preventDefault(); }
        }, true);
        // Clean up window pointerup/cancel on destroy
        var prevEndPopDrag = endPopDrag;
        timers.push({ cleanup: function () { window.removeEventListener('pointerup', prevEndPopDrag); window.removeEventListener('pointercancel', prevEndPopDrag); } });
      }
    }

    /* 03 Good: pull-to-print thermal receipt. */
    var goodEl = cardEl('good');
    function printReceipt() {
      if (!goodEl || goodEl.classList.contains('is-printed')) return;
      goodEl.classList.remove('is-dragging');
      goodEl.style.setProperty('--feed', '1');
      goodEl.classList.add('is-printed');
      vibe([10, 26, 14]);
      timers.push(window.setTimeout(function () { goodEl.classList.add('is-rolled'); }, 1750));
    }
    if (goodEl && !REDUCED) {
      var rHandle = goodEl.querySelector('.tw-receipt-handle');
      if (rHandle) {
        var rDrag = null, rSwallow = false;
        rHandle.addEventListener('pointerdown', function (e) {
          if (e.pointerType === 'mouse' && e.button !== 0) return;
          if (goodEl.classList.contains('is-printed')) return;
          rDrag = { y: e.clientY, id: e.pointerId, moved: false };
          goodEl.classList.add('is-dragging');
          try { rHandle.setPointerCapture(e.pointerId); } catch (err) {}
        });
        rHandle.addEventListener('pointermove', function (e) {
          if (!rDrag || e.pointerId !== rDrag.id) return;
          var dy = e.clientY - rDrag.y;
          if (dy > 8) rDrag.moved = true;
          var p = Math.max(0, Math.min(1, dy / 145));
          goodEl.style.setProperty('--feed', p.toFixed(3));
        });
        var endReceipt = function (e) {
          if (!rDrag || e.pointerId !== rDrag.id) return;
          var p = Math.max(0, Math.min(1, (e.clientY - rDrag.y) / 145));
          var moved = rDrag.moved;
          rDrag = null;
          goodEl.classList.remove('is-dragging');
          if (moved) {
            rSwallow = true;
            window.setTimeout(function () { rSwallow = false; }, 60);
            if (p >= 0.36) printReceipt();
            else goodEl.style.setProperty('--feed', '0');
          }
        };
        rHandle.addEventListener('pointerup', endReceipt);
        rHandle.addEventListener('pointercancel', endReceipt);
        rHandle.addEventListener('click', function (e) { if (rSwallow) { e.stopPropagation(); e.preventDefault(); } }, true);
      }
    }

    /* 04 Careful: interactive drag-to-rip hazard tape strips with subtle audio & progress bar. */
    var carefulEl = cardEl('careful');
    function playRipSound() {
      var ac = getAudio();
      if (!ac) return;
      try {
        var dur = 0.14, len = Math.floor(ac.sampleRate * dur);
        var buf = ac.createBuffer(1, len, ac.sampleRate);
        var ch = buf.getChannelData(0);
        for (var k = 0; k < len; k++) ch[k] = (Math.random() * 2 - 1) * Math.pow(1 - k / len, 0.7);
        var src = ac.createBufferSource();
        src.buffer = buf;
        var bp = ac.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.setValueAtTime(1400, ac.currentTime);
        bp.frequency.exponentialRampToValueAtTime(3400, ac.currentTime + dur);
        bp.Q.value = 1.4;
        var gain = ac.createGain();
        gain.gain.setValueAtTime(0.11, ac.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.001, ac.currentTime + dur);
        src.connect(bp); bp.connect(gain); gain.connect(ac.destination);
        src.start();
      } catch (e) {}
    }
    function updateCarefulBar() {
      if (!carefulEl) return;
      var rows = carefulEl.querySelectorAll('.tw-careful-row');
      var peeled = carefulEl.querySelectorAll('.tw-careful-row.is-peeled').length;
      var all = peeled >= rows.length;
      carefulEl.classList.toggle('is-all-peeled', all);
      var cnt = carefulEl.querySelector('[data-peel-count]');
      if (cnt) cnt.textContent = all ? 'ALL UNSEALED · DATES LOGGED' : (peeled + ' / ' + rows.length + ' UNSEALED');
      var btn = carefulEl.querySelector('[data-peel-cta]');
      if (btn) {
        btn.textContent = all ? 'Next card ↓' : 'Rip all ' + rows.length;
        btn.setAttribute('data-act', all ? 'next' : 'peel-all');
      }
    }
    function peelTape(btn, silent) {
      var row = btn && btn.closest('.tw-careful-row');
      if (!row || row.classList.contains('is-peeled')) return;
      row.classList.remove('is-pulling');
      row.style.removeProperty('--peel');
      row.classList.add('is-peeled');
      if (!silent) { playRipSound(); vibe(14); }
      updateCarefulBar();
    }
    function peelAllTapes() {
      if (!carefulEl) return;
      var unpeeled = Array.prototype.filter.call(carefulEl.querySelectorAll('.tw-careful-row'), function (r) { return !r.classList.contains('is-peeled'); });
      unpeeled.forEach(function (row, idx) {
        if (REDUCED) peelTape(row.querySelector('.tw-tape'), true);
        else timers.push(window.setTimeout(function () { peelTape(row.querySelector('.tw-tape'), idx > 0); }, idx * 140));
      });
    }
    if (carefulEl && !REDUCED) {
      Array.prototype.forEach.call(carefulEl.querySelectorAll('.tw-tape'), function (tape) {
        var row = tape.closest('.tw-careful-row');
        var tDrag = null, tSwallow = false;
        tape.addEventListener('pointerdown', function (e) {
          if (e.pointerType === 'mouse' && e.button !== 0) return;
          if (!row || row.classList.contains('is-peeled')) return;
          tDrag = { x: e.clientX, y: e.clientY, w: tape.clientWidth || 260, active: false, id: e.pointerId };
        });
        tape.addEventListener('pointermove', function (e) {
          if (!tDrag || e.pointerId !== tDrag.id) return;
          var dx = e.clientX - tDrag.x, dy = e.clientY - tDrag.y;
          if (!tDrag.active && Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(dy)) {
            tDrag.active = true;
            row.classList.add('is-pulling');
            try { tape.setPointerCapture(e.pointerId); } catch (err) {}
          }
          if (tDrag.active) {
            var p = Math.max(0, Math.min(1, Math.abs(dx) / (tDrag.w * 0.55)));
            row.style.setProperty('--peel', p.toFixed(3));
          }
        });
        var endPull = function (e) {
          if (!tDrag || e.pointerId !== tDrag.id) return;
          var dx = Math.abs(e.clientX - tDrag.x);
          var wasActive = tDrag.active;
          var p = Math.max(0, Math.min(1, dx / (tDrag.w * 0.55)));
          tDrag = null;
          row.classList.remove('is-pulling');
          if (wasActive) {
            tSwallow = true;
            window.setTimeout(function () { tSwallow = false; }, 60);
            if (p >= 0.34) peelTape(tape);
            else row.style.removeProperty('--peel');
          }
        };
        tape.addEventListener('pointerup', endPull);
        tape.addEventListener('pointercancel', endPull);
        tape.addEventListener('click', function (e) { if (tSwallow) { e.stopPropagation(); e.preventDefault(); } }, true);
      });
    }

    /* 06 Top month: real HTML5 canvas scratch-off gold foil seal! */
    var topEl = cardEl('top');
    var scratchCanvas = topEl && topEl.querySelector('.tw-scratch');
    var scratchCells = {}, scratchCount = 0;
    function paintScratch() {
      if (!scratchCanvas) return;
      scratchCells = {}; scratchCount = 0;
      var sctx = scratchCanvas.getContext('2d');
      var w = scratchCanvas.width, h = scratchCanvas.height;
      sctx.globalCompositeOperation = 'source-over';
      sctx.clearRect(0, 0, w, h);
      var grad = sctx.createLinearGradient(0, 0, w, h);
      grad.addColorStop(0, '#C8A352');
      grad.addColorStop(0.32, '#E9D089');
      grad.addColorStop(0.55, '#AD8635');
      grad.addColorStop(0.82, '#E6C876');
      grad.addColorStop(1, '#987228');
      sctx.fillStyle = grad;
      sctx.beginPath(); sctx.arc(w / 2, h / 2, w / 2, 0, Math.PI * 2); sctx.fill();
      // Subtle brushed diagonal metallic glint lines
      sctx.strokeStyle = 'rgba(255,248,220,.22)';
      sctx.lineWidth = 2;
      for (var i = -w; i < w * 2; i += 14) {
        sctx.beginPath(); sctx.moveTo(i, 0); sctx.lineTo(i + h, h); sctx.stroke();
      }
      // Matte embossed prompt
      sctx.fillStyle = 'rgba(58,42,10,.78)';
      sctx.textAlign = 'center';
      sctx.textBaseline = 'middle';
      sctx.font = '600 13px "DM Mono", ui-monospace, monospace';
      sctx.fillText('RUB TO', w / 2, h / 2 - 11);
      sctx.fillText('SCRATCH', w / 2, h / 2 + 10);
    }
    function scratchTop() {
      if (!topEl || topEl.classList.contains('is-scratched')) return;
      topEl.classList.add('is-scratched');
      vibe(16);
    }
    if (scratchCanvas && !REDUCED) {
      paintScratch();
      var scDown = null;
      var scratchAt = function (event) {
        var r = scratchCanvas.getBoundingClientRect();
        var x = (event.clientX - r.left) / r.width * scratchCanvas.width;
        var y = (event.clientY - r.top) / r.height * scratchCanvas.height;
        var sctx = scratchCanvas.getContext('2d');
        sctx.globalCompositeOperation = 'destination-out';
        sctx.beginPath(); sctx.arc(x, y, 25, 0, Math.PI * 2); sctx.fill();
        var gx = Math.floor(x / 18), gy = Math.floor(y / 18);
        for (var ox = -1; ox <= 1; ox++) {
          for (var oy = -1; oy <= 1; oy++) {
            var key = (gx + ox) + ',' + (gy + oy);
            if (!scratchCells[key]) { scratchCells[key] = 1; scratchCount += 1; }
          }
        }
        if (scratchCount >= 34) scratchTop();
      };
      scratchCanvas.addEventListener('pointerdown', function (e) {
        if (topEl.classList.contains('is-scratched')) return;
        scDown = { x: e.clientX, y: e.clientY, dist: 0, id: e.pointerId };
        try { scratchCanvas.setPointerCapture(e.pointerId); } catch (err) {}
        scratchAt(e);
      });
      scratchCanvas.addEventListener('pointermove', function (e) {
        if (!scDown || e.pointerId !== scDown.id) return;
        scDown.dist += Math.hypot(e.clientX - scDown.x, e.clientY - scDown.y);
        scDown.x = e.clientX; scDown.y = e.clientY;
        scratchAt(e);
      });
      var endScratch = function (e) {
        if (!scDown || e.pointerId !== scDown.id) return;
        var dist = scDown.dist;
        scDown = null;
        if (dist < 10) scratchTop();
      };
      scratchCanvas.addEventListener('pointerup', endScratch);
      scratchCanvas.addEventListener('pointercancel', endScratch);
    }

    /* 09 Eclipse: darkroom safelight exposure fader. */
    var eclipseEl = cardEl('eclipse');
    var eclRange = eclipseEl && eclipseEl.querySelector('.tw-ecl-range');
    function exposeEclipse(val, lock) {
      if (!eclipseEl) return;
      var p = Math.max(0, Math.min(1, val));
      eclipseEl.style.setProperty('--exp', p.toFixed(3));
      if (eclRange) eclRange.value = String(Math.round(p * 100));
      if (lock || p >= 0.82) {
        if (!eclipseEl.classList.contains('is-exposed')) {
          eclipseEl.classList.add('is-exposed');
          eclipseEl.style.setProperty('--exp', '1');
          if (eclRange) eclRange.value = '100';
          vibe(14);
        }
      }
    }
    if (eclRange) {
      eclRange.addEventListener('input', function () { exposeEclipse(Number(eclRange.value) / 100, false); });
    }

    /* 13 Verse: sealed baked golden fortune cookie → crack open! */
    var verseEl = cardEl('verse');
    function crackCookie() {
      if (!verseEl) return;
      if (verseEl.classList.contains('is-cracked')) {
        // Playful re-crack bounce if already open
        verseEl.classList.remove('is-cracked'); void verseEl.offsetWidth; verseEl.classList.add('is-cracked');
        vibe(10);
        return;
      }
      vibe([12, 24, 16]);
      if (REDUCED) { verseEl.classList.add('is-cracked'); fitAll(verseEl); return; }
      verseEl.classList.add('is-shaking');
      timers.push(window.setTimeout(function () {
        verseEl.classList.remove('is-shaking');
        verseEl.classList.add('is-cracked');
        fitAll(verseEl);
      }, 190));
    }
    if (verseEl && !REDUCED) {
      var cBtn = verseEl.querySelector('.tw-cookie-btn');
      if (cBtn) {
        var cDrag = null;
        cBtn.addEventListener('pointerdown', function (e) { cDrag = { x: e.clientX, y: e.clientY }; });
        cBtn.addEventListener('pointermove', function (e) {
          if (!cDrag) return;
          if (Math.abs(e.clientX - cDrag.x) > 24) { cDrag = null; crackCookie(); }
        });
        cBtn.addEventListener('pointerup', function () { cDrag = null; });
        cBtn.addEventListener('pointercancel', function () { cDrag = null; });
      }
    }

    /* 14 Closing: stamp collector pass + live handover sky. */
    var closeEl = cardEl('closing');
    function claimPass() {
      if (!closeEl || closeEl.classList.contains('is-claimed')) return;
      closeEl.classList.add('is-claimed');
      vibe(14);
    }
    if (window.TotaSky) {
      var nc = data.next_chapter;
      if (closeEl && nc && utc(nc.date)) {
        var lords = [nc.from_lord, nc.to_lord].filter(function (n) { return n && (SYSTEM.indexOf(n) !== -1 || n === 'Sun' || n === 'Moon'); });
        scenes.push(new SkyScene(closeEl, { date: utc(nc.date), spin: 1.2, cy: 0.46, r: 0.5, squash: 0.36, phi: 0.6, labels: true, highlight: lords, handover: lords.length === 2 ? lords : null, seed: 29 }));
      }
    }

    /* Month by month. */
    var monthEl = cardEl('month');
    function renderMonth(i, dir) {
      if (!monthEl || !ctx.monthList) return;
      var months = ctx.monthList;
      i = (i + months.length) % months.length;
      ctx.state.m = i;
      var m = months[i], v = verdictOf(m.verdict);
      monthEl.style.setProperty('--m-bg', VERDICT[v].bg);
      monthEl.setAttribute('data-v', v);
      if (cards[current] && cards[current].key === 'month') syncBackdrop(monthEl);
      monthEl.querySelector('[data-m-num]').textContent = 'Month ' + String(m.month).padStart(2, '0') + ' / 12';
      monthEl.querySelector('[data-m-verdict]').textContent = VERDICT[v].label;
      var name = monthEl.querySelector('[data-m-name]');
      name.textContent = MONTHS[m.month - 1];
      monthEl.querySelector('[data-m-head]').textContent = m.headline || '';
      monthEl.querySelector('[data-m-do]').textContent = m.do || '';
      monthEl.querySelector('[data-m-avoid]').textContent = m.avoid || '';
      monthEl.querySelector('[data-m-sky]').textContent = m.sky || '';
      var lit = ['Sun', 'Mercury', 'Venus', 'Mars', 'Jupiter', 'Saturn'].filter(function (p) { return new RegExp('\\b' + p + '\\b').test(m.sky || ''); });
      if (window.TotaSky) monthEl.querySelector('[data-m-svg]').innerHTML = monthSkySvg(new Date(Date.UTC(ctx.year, m.month - 1, 15, 12)), lit);
      Array.prototype.forEach.call(monthEl.querySelectorAll('.tw-chip'), function (chip, k) { chip.setAttribute('aria-pressed', String(k === i)); });
      fitAll(monthEl);
      if (dir && !REDUCED) {
        var live = monthEl.querySelector('.tw-m-live'), body = monthEl.querySelector('.tw-m-body');
        [live, body].forEach(function (node) {
          node.classList.remove('tw-swap-next', 'tw-swap-prev');
          void node.offsetWidth;
          node.classList.add(dir > 0 ? 'tw-swap-next' : 'tw-swap-prev');
        });
      }
    }
    function setWhy(on) {
      if (!monthEl) return;
      ctx.state.why = on;
      monthEl.querySelector('.tw-m-do').hidden = on;
      monthEl.querySelector('.tw-m-sky').hidden = !on;
      var btn = monthEl.querySelector('[data-act="toggle-why"]');
      btn.textContent = on ? '← Do and avoid' : 'Why? See the sky';
      btn.setAttribute('aria-expanded', String(on));
      if (!REDUCED) {
        var body = monthEl.querySelector('.tw-m-body');
        body.classList.remove('tw-flip'); void body.offsetWidth; body.classList.add('tw-flip');
      }
    }
    function openMonth(monthNumber) {
      if (!ctx.monthList) return;
      var i = -1;
      ctx.monthList.forEach(function (m, k) { if (m.month === Number(monthNumber)) i = k; });
      if (i < 0) return;
      setWhy(false);
      renderMonth(i);
      scrollToEl(monthEl);
    }
    if (monthEl) {
      renderMonth(0);
      var mCardEl = monthEl.querySelector('.tw-m-card');
      var swipe = null, swallowClick = false;
      monthEl.addEventListener('pointerdown', function (event) {
        if (event.pointerType === 'mouse' && event.button !== 0) return;
        swipe = { x: event.clientX, y: event.clientY, t: Date.now(), dragging: false };
      });
      monthEl.addEventListener('pointermove', function (event) {
        if (!swipe || REDUCED || !mCardEl) return;
        var dx = event.clientX - swipe.x, dy = event.clientY - swipe.y;
        if (!swipe.dragging && Math.abs(dx) > 12 && Math.abs(dx) > Math.abs(dy) * 1.3) {
          swipe.dragging = true;
          monthEl.classList.add('is-dragging');
        }
        if (swipe.dragging) {
          mCardEl.style.transform = 'translateX(' + (dx * 0.4).toFixed(1) + 'px) rotate(' + (dx * 0.025).toFixed(2) + 'deg)';
        }
      });
      var resetMonthCard = function () {
        monthEl.classList.remove('is-dragging');
        if (mCardEl) mCardEl.style.transform = '';
      };
      monthEl.addEventListener('pointerup', function (event) {
        if (!swipe) return;
        var dx = event.clientX - swipe.x, dy = event.clientY - swipe.y;
        swipe = null;
        resetMonthCard();
        if (Math.abs(dx) > 44 && Math.abs(dx) > Math.abs(dy) * 1.4) {
          swallowClick = true;
          window.setTimeout(function () { swallowClick = false; }, 60);
          renderMonth(ctx.state.m + (dx < 0 ? 1 : -1), dx < 0 ? 1 : -1);
          vibe(8);
        }
      });
      monthEl.addEventListener('pointercancel', function () { swipe = null; resetMonthCard(); });
      monthEl.addEventListener('click', function (event) { if (swallowClick) { event.stopPropagation(); event.preventDefault(); } }, true);
    }

    /* 08 Mercury: interactive backwards loop scrubber + rubber-stamp slam. */
    var mercEl = cardEl('mercury');
    var mrRange = mercEl && mercEl.querySelector('.tw-mr-range');
    var riderOn = false, riderStart = 0, mrManual = false;
    function setLoopProgress(t, fromUser) {
      t = Math.max(0, Math.min(1, t));
      var activePath = mercEl && mercEl.querySelector('.tw-loop[data-on] .tw-loop-path');
      if (activePath) activePath.style.strokeDashoffset = (1 - t).toFixed(4);
      placeRider(t);
      if (mrRange && !fromUser) mrRange.value = String(Math.round(t * 100));
      if (t >= 0.85 && mercEl && !mercEl.classList.contains('is-stamped')) {
        mercEl.classList.add('is-stamped');
        if (fromUser) vibe(14);
      }
    }
    function showLoop(i, user) {
      if (!mercEl) return;
      ctx.state.loop = i;
      if (user) { loopUserPicked = true; mrManual = false; window.clearInterval(loopTimer); }
      Array.prototype.forEach.call(mercEl.querySelectorAll('.tw-loop'), function (g, k) {
        if (k === i) g.setAttribute('data-on', '');
        else g.removeAttribute('data-on');
      });
      Array.prototype.forEach.call(mercEl.querySelectorAll('.tw-mr-row'), function (b, k) { b.setAttribute('aria-pressed', String(k === i)); });
      riderStart = 0;
      setLoopProgress(REDUCED ? 1 : 0, false);
      if (user && !REDUCED) setRider(true);
    }
    function activeLoopPath() { return mercEl && mercEl.querySelector('.tw-loop[data-on] .tw-loop-ghost'); }
    function placeRider(t) {
      var path = activeLoopPath(), rider = mercEl && mercEl.querySelector('.tw-rider');
      if (!path || !rider || !path.getTotalLength) return;
      var len = path.getTotalLength(), p = path.getPointAtLength(len * t);
      rider.setAttribute('transform', 'translate(' + p.x.toFixed(1) + ' ' + p.y.toFixed(1) + ')');
    }
    function riderTick(ts) {
      riderFrame = 0;
      if (!riderOn || mrManual) return;
      if (!riderStart) riderStart = ts;
      var t = Math.min(1, (ts - riderStart) / 2800);
      setLoopProgress(t, false);
      if (t < 1) riderFrame = window.requestAnimationFrame(riderTick);
    }
    function setRider(on) {
      riderOn = on && active && !REDUCED && !mrManual;
      if (riderOn && !riderFrame) riderFrame = window.requestAnimationFrame(riderTick);
      if (!riderOn && riderFrame) { window.cancelAnimationFrame(riderFrame); riderFrame = 0; }
      if (!on) { window.clearInterval(loopTimer); loopTimer = null; }
      else if (mercEl && mercEl.classList.contains('is-in')) startLoops();
    }
    function startLoops() {
      if (!mercEl || REDUCED || loopUserPicked || mrManual || loopTimer) return;
      var n = mercEl.querySelectorAll('.tw-loop').length;
      if (n < 2) return;
      loopTimer = window.setInterval(function () { showLoop((ctx.state.loop + 1) % n, false); }, 4600);
    }
    if (mrRange) {
      mrRange.addEventListener('input', function () {
        mrManual = true; loopUserPicked = true;
        window.clearInterval(loopTimer); loopTimer = null;
        setLoopProgress(Number(mrRange.value) / 100, true);
      });
    }
    if (mercEl) showLoop(0, false);

    /* Decisions. */
    var decEl = cardEl('decisions');
    function renderDecision(i) {
      if (!decEl) return;
      var items = byKey.decisions.items, d = items[i] || items[0];
      ctx.state.d = i;
      decEl.querySelector('[data-d-title]').textContent = d.title;
      var codeEl = decEl.querySelector('[data-d-code]');
      if (codeEl) codeEl.textContent = 'CALL ' + String(i + 1).padStart(2, '0') + ' / ' + String(items.length).padStart(2, '0');
      decEl.querySelector('[data-d-best]').textContent = d.best || '';
      decEl.querySelector('[data-d-wait]').textContent = d.wait || '';
      decEl.querySelector('[data-d-best]').parentNode.hidden = !d.best;
      decEl.querySelector('[data-d-wait]').parentNode.hidden = !d.wait;
      var segs = '';
      [['best', list(d.best_ranges)], ['wait', list(d.wait_ranges)]].forEach(function (pair) {
        pair[1].forEach(function (r, k) {
          var a = yearFraction(r.start, ctx.year), b = yearFraction(r.end || r.start, ctx.year);
          if (a === null || b === null) return;
          segs += '<span class="tw-seg tw-seg-' + pair[0] + '" style="left:' + (a * 100).toFixed(2) + '%;width:' + Math.max(0.8, (b - a) * 100).toFixed(2) + '%;--k:' + k + '"></span>';
        });
      });
      var strip = decEl.querySelector('[data-d-strip]');
      strip.innerHTML = segs;
      strip.parentNode.hidden = !segs;
      Array.prototype.forEach.call(decEl.querySelectorAll('.tw-dchip'), function (b, k) { b.setAttribute('aria-pressed', String(k === i)); });
    }
    if (decEl) renderDecision(0);

    /* Areas. */
    var areaEl = cardEl('areas');
    var AREA_ACCENT = { work: '#9CE68A', money: '#F5D547', love: '#FF8A75', home: '#8DC6FF', energy: '#C9BFFF' };
    function renderArea(i, focus) {
      if (!areaEl) return;
      var items = byKey.areas.items, a = items[i] || items[0];
      ctx.state.a = i;
      var aKey = String(a.key || '').toLowerCase().replace(/[^a-z]/g, '');
      areaEl.style.setProperty('--a-acc', AREA_ACCENT[aKey] || '#9CE68A');
      var idxEl = areaEl.querySelector('[data-a-idx]');
      if (idxEl) idxEl.textContent = String(i + 1).padStart(2, '0') + ' / ' + String(items.length).padStart(2, '0');
      var nextBtn = areaEl.querySelector('[data-a-next]');
      if (nextBtn) {
        var nextItem = items[(i + 1) % items.length];
        nextBtn.textContent = 'Next: ' + (nextItem ? nextItem.tab : 'Next') + ' →';
      }
      areaEl.querySelector('[data-a-label]').textContent = a.label || a.tab;
      areaEl.querySelector('[data-a-head]').textContent = a.headline;
      areaEl.querySelector('[data-a-body]').textContent = a.body || '';
      var icon = areaEl.querySelector('[data-a-icon]');
      icon.innerHTML = sprite('area-' + aKey);
      hydrateSprites(icon);
      var panel = areaEl.querySelector('[role="tabpanel"]');
      Array.prototype.forEach.call(areaEl.querySelectorAll('.tw-tab'), function (t, k) {
        t.setAttribute('aria-selected', String(k === i));
        t.tabIndex = k === i ? 0 : -1;
        if (k === i) { panel.setAttribute('aria-labelledby', t.id); if (focus) t.focus(); }
      });
      if (!REDUCED) { panel.classList.remove('tw-swap-next'); void panel.offsetWidth; panel.classList.add('tw-swap-next'); }
    }
    if (areaEl) {
      renderArea(0);
      areaEl.querySelector('.tw-tabs').addEventListener('keydown', function (event) {
        var n = byKey.areas.items.length, i = ctx.state.a;
        var next = event.key === 'ArrowRight' ? i + 1 : event.key === 'ArrowLeft' ? i - 1 : event.key === 'Home' ? 0 : event.key === 'End' ? n - 1 : null;
        if (next === null) return;
        event.preventDefault(); event.stopPropagation();
        renderArea((next + n) % n, true);
      });
    }

    /* Elders. */
    var eldersEl = cardEl('elders');
    function openHabit(i) {
      if (!eldersEl) return;
      ctx.state.h = i;
      Array.prototype.forEach.call(eldersEl.querySelectorAll('.tw-habit'), function (li, k) {
        var on = k === i;
        li.classList.toggle('is-open', on);
        li.querySelector('.tw-habit-btn').setAttribute('aria-expanded', String(on));
        li.querySelector('.tw-habit-text').hidden = !on;
      });
    }

    /* 05 Question: shake, twist & pop studio gachapon capsule. */
    var questionEl = cardEl('question');
    function reveal() {
      if (!questionEl || ctx.state.revealed) return;
      ctx.state.revealed = true;
      vibe([10, 22, 16]);
      var orb = questionEl.querySelector('.tw-orb'), answer = questionEl.querySelector('.tw-answer');
      orb.setAttribute('aria-expanded', 'true');
      var pop = function () {
        questionEl.classList.remove('is-shaking');
        questionEl.classList.add('is-revealed');
        answer.hidden = false;
        fitAll(questionEl);
        var done = function () { orb.hidden = true; answer.focus({ preventScroll: true }); };
        if (REDUCED) done(); else window.setTimeout(done, 340);
      };
      if (REDUCED) pop();
      else {
        questionEl.classList.add('is-shaking');
        timers.push(window.setTimeout(pop, 220));
      }
    }
    if (questionEl && !REDUCED) {
      var qOrb = questionEl.querySelector('.tw-orb');
      if (qOrb) {
        var qDrag = null;
        qOrb.addEventListener('pointerdown', function (e) { qDrag = { x: e.clientX, y: e.clientY }; });
        qOrb.addEventListener('pointermove', function (e) {
          if (!qDrag) return;
          if (Math.abs(e.clientX - qDrag.x) > 24) { qDrag = null; reveal(); }
        });
        qOrb.addEventListener('pointerup', function () { qDrag = null; });
        qOrb.addEventListener('pointercancel', function () { qDrag = null; });
      }
    }

    /* Sheets. */
    function focusables(scope) {
      return Array.prototype.filter.call(scope.querySelectorAll('button, a[href], [tabindex]:not([tabindex="-1"])'), function (n) { return !n.disabled && !n.hidden && n.getClientRects().length; });
    }
    function openSheet(name, opener) {
      var wrap = tw.querySelector('[data-sheet="' + name + '"]');
      if (!wrap) return;
      if (sheetOpen) closeSheet(true);
      sheetOpen = wrap;
      sheetReturn = opener || document.activeElement;
      wrap.hidden = false;
      col.inert = true;
      tw.querySelector('.tw-rail').inert = true;
      shareButton.inert = true;
      document.documentElement.classList.add('tw-sheet-open');
      var sheet = wrap.querySelector('.tw-sheet');
      window.setTimeout(function () { var f = focusables(sheet)[0] || sheet; f.focus({ preventScroll: true }); }, 30);
    }
    function closeSheet(silent) {
      if (!sheetOpen) return;
      sheetOpen.hidden = true;
      sheetOpen = null;
      col.inert = false;
      tw.querySelector('.tw-rail').inert = false;
      shareButton.inert = false;
      document.documentElement.classList.remove('tw-sheet-open');
      if (!silent && sheetReturn && sheetReturn.focus && sheetReturn.isConnected) sheetReturn.focus({ preventScroll: true });
      sheetReturn = null;
    }

    /* Share to story. */
    var shareJob = 0, shareBlob = null, shareUrl = '', fontCss = null;
    var libPromise = null;
    function loadLib() {
      if (window.htmlToImage) return Promise.resolve(window.htmlToImage);
      if (!libPromise) {
        libPromise = new Promise(function (resolve, reject) {
          var s = document.createElement('script');
          s.src = BASE + 'assets/vendor/html-to-image.js';
          s.onload = function () { if (window.htmlToImage) resolve(window.htmlToImage); else reject(new Error('missing')); };
          s.onerror = function () { libPromise = null; reject(new Error('Could not load the image maker.')); };
          document.head.appendChild(s);
        });
      }
      return libPromise;
    }
    function cardBlob(el) {
      return Promise.all([loadLib(), document.fonts && document.fonts.ready]).then(function (r) {
        var lib = r[0];
        var stage = document.createElement('div');
        stage.className = 'tw tw-shot';
        stage.setAttribute('aria-hidden', 'true');
        var clone = el.cloneNode(true);
        clone.classList.add('is-in', 'is-rolled');
        stage.appendChild(clone);
        document.body.appendChild(stage);
        fitAll(clone);
        var scene = scenes.filter(function (s) { return s.card === el; })[0];
        if (scene) scene.renderInto(clone, 2.7);
        var opts = {
          // 400 × 711.11 at 2.7× is exactly 1080 × 1920, story size.
          pixelRatio: 2.7, width: 400, height: 711, canvasWidth: 400, canvasHeight: 711.112, skipAutoScale: true, cacheBust: false,
          filter: function (node) { return !(node.hasAttribute && node.hasAttribute('data-noshare')); },
        };
        var fonts = fontCss !== null ? Promise.resolve(fontCss) : lib.getFontEmbedCSS(clone).catch(function () { return ''; }).then(function (css) { fontCss = css; return css; });
        return fonts.then(function (css) {
          opts.fontEmbedCSS = css;
          return lib.toBlob(clone, opts);
        }).then(function (blob) { stage.remove(); return blob; }, function (error) { stage.remove(); throw error; });
      });
    }
    function setStatus(msg, state) {
      var wrap = tw.querySelector('[data-sheet="share"]');
      wrap.querySelector('.tw-share-status').textContent = msg;
      if (state) wrap.setAttribute('data-state', state);
    }
    function currentCaption() {
      var c = cards[current];
      return (c && c.caption ? c.caption() : 'My ' + ctx.year + ', read by Tota.') + ' via ask tota';
    }
    function openShare(opener) {
      if (inAppendix()) setCurrent(cardEls.length - 1);
      var index = current, c = cards[index];
      if (!c || c.noshare) return;
      var wrap = tw.querySelector('[data-sheet="share"]');
      wrap.querySelector('.tw-share-caption').textContent = currentCaption();
      var thumb = wrap.querySelector('.tw-share-thumb img');
      thumb.hidden = true;
      if (shareUrl) { URL.revokeObjectURL(shareUrl); shareUrl = ''; }
      shareBlob = null;
      wrap.querySelector('[data-act="share-native"]').hidden = true;
      setStatus('Making your card…', 'busy');
      wrap.setAttribute('data-card', c.key);
      openSheet('share', opener);
      var job = ++shareJob;
      cardBlob(cardEls[index]).then(function (blob) {
        if (job !== shareJob || destroyed) return;
        if (!blob) throw new Error('empty');
        shareBlob = blob;
        shareUrl = URL.createObjectURL(blob);
        thumb.src = shareUrl; thumb.alt = 'The card as an image'; thumb.hidden = false;
        var file = new File([blob], 'tota-' + ctx.year + '.png', { type: 'image/png' });
        var canShare = false;
        try { canShare = Boolean(navigator.canShare && navigator.canShare({ files: [file] })); } catch (e) { canShare = false; }
        wrap.querySelector('[data-act="share-native"]').hidden = !canShare;
        var img = new Image();
        img.onload = function () {
          if (job !== shareJob) return;
          wrap.setAttribute('data-png', img.naturalWidth + 'x' + img.naturalHeight);
          setStatus('Ready. ' + img.naturalWidth + ' × ' + img.naturalHeight + ', story size.', 'ready');
        };
        img.src = shareUrl;
      }).catch(function () {
        if (job !== shareJob) return;
        setStatus('Could not make the image. Copy the caption, or take a screenshot.', 'error');
      });
    }
    function download(blob) {
      var a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'tota-' + ctx.year + '-card-' + String(current + 1).padStart(2, '0') + '.png';
      document.body.appendChild(a); a.click(); a.remove();
      window.setTimeout(function () { URL.revokeObjectURL(a.href); }, 4000);
    }
    function shareNative() {
      if (!shareBlob) return;
      var file = new File([shareBlob], 'tota-' + ctx.year + '.png', { type: 'image/png' });
      navigator.share({ files: [file], text: currentCaption() }).then(function () { setStatus('Shared.'); }).catch(function (error) {
        setStatus(error && error.name === 'AbortError' ? '' : 'Could not share. Try Save image.');
      });
    }
    function saveImage() {
      if (!shareBlob) { setStatus('Still making your card…'); return; }
      download(shareBlob);
      setStatus('Saved. 1080 × 1920, story size.');
    }
    function copyCaption() {
      var textValue = currentCaption();
      var fallback = function () {
        var area = document.createElement('textarea');
        area.value = textValue; area.setAttribute('readonly', ''); area.style.position = 'fixed'; area.style.opacity = '0';
        document.body.appendChild(area); area.select();
        var ok = false; try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
        area.remove();
        setStatus(ok ? 'Caption copied.' : 'Could not copy.');
      };
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(textValue).then(function () { setStatus('Caption copied.'); }, fallback);
      else fallback();
    }

    function replay() {
      cardEls.forEach(function (el) {
        clearTeaserTimer(el);
        delete el.dataset.teased;
        el.classList.remove('is-in', 'is-rolled', 'is-torn', 'is-teasing', 'is-teased', 'is-unsealed', 'is-printed', 'is-scratched', 'is-stamped', 'is-exposed', 'is-cracked', 'is-claimed', 'is-shaking', 'is-dragging', 'is-scrolling');
      });
      if (coverEl) {
        setTear(0);
        setTableInteractive(false);
        var cta = coverEl.querySelector('[data-tear-cta]');
        if (cta) cta.textContent = 'Tear open';
      }
      if (yearEl) {
        stopYearIdle();
        yearNudgeCursor = 0;
        yearPickedMonth = null;
        Array.prototype.forEach.call(yearEl.querySelectorAll('.tw-bar'), function (b) { b.classList.remove('is-popped', 'is-just-popped', 'is-active', 'is-nudge'); });
        updateYearBar(null);
      }
      if (goodEl) goodEl.style.setProperty('--feed', '0');
      if (carefulEl) {
        carefulEl.classList.remove('is-all-peeled');
        Array.prototype.forEach.call(carefulEl.querySelectorAll('.tw-careful-row'), function (r) {
          r.classList.remove('is-peeled', 'is-pulling');
          r.style.removeProperty('--peel');
        });
        updateCarefulBar();
      }
      if (scratchCanvas && !REDUCED) paintScratch();
      if (eclipseEl) { eclipseEl.style.setProperty('--exp', '0'); if (eclRange) eclRange.value = '0'; }
      if (questionEl && ctx.state.revealed) {
        ctx.state.revealed = false;
        questionEl.classList.remove('is-revealed');
        questionEl.querySelector('.tw-orb').hidden = false;
        questionEl.querySelector('.tw-orb').setAttribute('aria-expanded', 'false');
        questionEl.querySelector('.tw-answer').hidden = true;
      }
      loopUserPicked = false;
      mrManual = false;
      if (mercEl) showLoop(0, false);
      go(0);
      window.setTimeout(function () { var f = cardEls[0].querySelector('h1, h2'); if (f) { f.tabIndex = -1; f.focus({ preventScroll: true }); } }, REDUCED ? 0 : 500);
    }

    /* Events. */
    function onClick(event) {
      var target = event.target.closest('[data-act]');
      if (!target || !tw.contains(target)) return;
      var act = target.getAttribute('data-act'), i = Number(target.getAttribute('data-i'));
      if (act === 'skip-teaser') { event.stopPropagation(); finishTeaser(target.closest('.tw-card')); return; }
      if (act === 'next') go(cardEls.indexOf(target.closest('.tw-card')) + 1);
      else if (act === 'jump-card') scrollToEl(cardEl(target.getAttribute('data-key')));
      else if (act === 'tear') tearCover(false);
      else if (act === 'tear-next') tearCover(true);
      else if (act === 'wave-pick') pickWave(target.getAttribute('data-wi'));
      else if (act === 'bubble') {
        var mNum = target.getAttribute('data-m');
        if (REDUCED) openMonth(mNum);
        else if (!target.classList.contains('is-popped')) popBubble(target, true);
        else if (target.classList.contains('is-active')) openMonth(mNum);
        else { updateYearBar(mNum); resetYearIdle(); }
      }
      else if (act === 'pop-all') popAllBubbles();
      else if (act === 'open-picked') openMonth(yearPickedMonth || 1);
      else if (act === 'print-receipt') printReceipt();
      else if (act === 'peel') peelTape(target);
      else if (act === 'peel-all') peelAllTapes();
      else if (act === 'scratch-reveal') scratchTop();
      else if (act === 'expose-eclipse') exposeEclipse(1, true);
      else if (act === 'claim-pass') claimPass();
      else if (act === 'rail') go(i);
      else if (act === 'open-month') openMonth(target.getAttribute('data-m'));
      else if (act === 'to-lock') scrollToEl(cardEl('lock'));
      else if (act === 'reveal') reveal();
      else if (act === 'crack') crackCookie();
      else if (act === 'pick-month') renderMonth(i, i > ctx.state.m ? 1 : -1);
      else if (act === 'month-prev') renderMonth(ctx.state.m - 1, -1);
      else if (act === 'month-next') renderMonth(ctx.state.m + 1, 1);
      else if (act === 'toggle-why') setWhy(!ctx.state.why);
      else if (act === 'loop') showLoop(i, true);
      else if (act === 'decision') renderDecision(i);
      else if (act === 'area') renderArea(i);
      else if (act === 'area-next') renderArea((ctx.state.a + 1) % byKey.areas.items.length);
      else if (act === 'habit') openHabit(i);
      else if (act === 'share') openShare(target);
      else if (act === 'dates') openSheet('dates', target);
      else if (act === 'replay') replay();
      else if (act === 'unlock') { if (typeof options.onUnlock === 'function') options.onUnlock(); }
      else if (act === 'close') closeSheet();
      else if (act === 'share-native') shareNative();
      else if (act === 'save') saveImage();
      else if (act === 'copy') copyCaption();
    }
    tw.addEventListener('click', onClick);

    function onKey(event) {
      if (!active || destroyed) return;
      if (sheetOpen) {
        if (event.key === 'Escape') { event.preventDefault(); closeSheet(); return; }
        if (event.key === 'Tab') {
          var nodes = focusables(sheetOpen.querySelector('.tw-sheet'));
          if (!nodes.length) return;
          var first = nodes[0], last = nodes[nodes.length - 1];
          if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
          else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
        }
        return;
      }
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      var tag = (event.target && event.target.tagName) || '';
      if (/^(INPUT|TEXTAREA|SELECT)$/.test(tag) || (event.target && event.target.isContentEditable)) return;
      var key = event.key;
      if (key === 's' || key === 'S') { event.preventDefault(); openShare(shareButton); return; }
      var inApp = inAppendix();
      if (key === 'ArrowDown' || key === 'PageDown' || (key === ' ' && !event.shiftKey)) {
        if (key === ' ' && /^(BUTTON|A)$/.test(tag)) return;
        if (inApp) return;
        var idx = nearestIndex();
        if (idx === cardEls.length - 1 && appendix) { event.preventDefault(); scrollToEl(appendix); return; }
        event.preventDefault(); go(idx + 1);
      } else if (key === 'ArrowUp' || key === 'PageUp' || (key === ' ' && event.shiftKey)) {
        if (key === ' ' && /^(BUTTON|A)$/.test(tag)) return;
        if (inApp) {
          if (appendix.getBoundingClientRect().top > -8) { event.preventDefault(); go(cardEls.length - 1); }
          return;
        }
        event.preventDefault(); go(nearestIndex() - 1);
      } else if (key === 'Home' && !/^(BUTTON|A)$/.test(tag)) { event.preventDefault(); go(0); }
    }
    document.addEventListener('keydown', onKey);

    var resizeTimer = null;
    function onResize() {
      window.clearTimeout(resizeTimer);
      resizeTimer = window.setTimeout(function () { if (active) fitAll(tw); }, 120);
    }
    window.addEventListener('resize', onResize);
    function onVisibility() { scenes.forEach(function (s) { s.update(); }); }
    document.addEventListener('visibilitychange', onVisibility);
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(function () { if (!destroyed && active) { fitAll(tw); scenes.forEach(function (s) { s.draw(); }); } });

    function setActive(on) {
      on = Boolean(on);
      if (destroyed) return;
      active = on;
      document.documentElement.classList.toggle('tw-snap', on);
      document.body.classList.toggle('tw-on', on);
      if (on) {
        syncBackdrop(inAppendix() ? appendix : cardEls[current]);
        fitAll(tw);
        hydrateSprites(cardEls[0]);
        if (!io) cardEls.forEach(markIn);
      } else {
        document.documentElement.style.removeProperty('--tw-page-bg');
        document.body.style.removeProperty('--tw-page-bg');
        if (themeMeta) themeMeta.setAttribute('content', themeBefore);
        stopYearIdle();
        closeSheet(true);
      }
      scenes.forEach(function (s) { s.setActive(on); if (on) s.resize(); });
      setRider(on && mercEl && mercEl.getBoundingClientRect().bottom > 0 && mercEl.getBoundingClientRect().top < window.innerHeight);
    }

    function destroy() {
      if (destroyed) return;
      setActive(false);
      destroyed = true;
      observers.forEach(function (o) { o.disconnect(); });
      stopYearIdle();
      cardEls.forEach(clearTeaserTimer);
      scenes.forEach(function (s) { s.destroy(); });
      window.clearInterval(loopTimer);
      if (riderFrame) window.cancelAnimationFrame(riderFrame);
      timers.forEach(function (t) { if (t && typeof t.cleanup === 'function') t.cleanup(); else window.clearTimeout(t); });
      if (onScrollTear) window.removeEventListener('scroll', onScrollTear);
      if (scrollFrame) window.cancelAnimationFrame(scrollFrame);
      if (coverEl && onPouchMove) {
        coverEl.removeEventListener('pointermove', onPouchMove);
        coverEl.removeEventListener('pointerleave', onPouchLeave);
      }
      tw.removeEventListener('click', onClick);
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('resize', onResize);
      document.removeEventListener('visibilitychange', onVisibility);
      if (shareUrl) URL.revokeObjectURL(shareUrl);
      moved.reverse().forEach(function (m) {
        if (m.parent) m.parent.insertBefore(m.node, m.next && m.next.parentNode === m.parent ? m.next : null);
      });
      root.innerHTML = '';
    }

    return { el: tw, setActive: setActive, openMonth: openMonth, destroy: destroy, cards: cards.map(function (c) { return c.key; }) };
  }

  window.TotaWrapped = { mount: mount, version: 1 };
}());
