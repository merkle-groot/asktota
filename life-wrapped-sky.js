/* Tota Wrapped — the real solar system.
 *
 * Planet positions come from JPL's "Keplerian Elements for Approximate Positions of the Major
 * Planets" (Standish, table 1, valid 1800–2050). Accuracy is well under a degree, which is plenty
 * for drawing the sky and for finding the day Mercury turns. Positions are the same for every
 * reader, so the cover needs nothing from the API.
 */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.TotaSky = api;
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var RAD = Math.PI / 180;
  // a (au), e, I, L, long. perihelion, long. ascending node (deg) at J2000, then rates per century.
  var ELEMENTS = {
    Mercury: [0.38709927, 0.20563593, 7.00497902, 252.25032350, 77.45779628, 48.33076593,
      0.00000037, 0.00001906, -0.00594749, 149472.67411175, 0.16047689, -0.12534081],
    Venus: [0.72333566, 0.00677672, 3.39467605, 181.97909950, 131.60246718, 76.67984255,
      0.00000390, -0.00004107, -0.00078890, 58517.81538729, 0.00268329, -0.27769418],
    Earth: [1.00000261, 0.01671123, -0.00001531, 100.46457166, 102.93768193, 0.0,
      0.00000562, -0.00004392, -0.01294668, 35999.37244981, 0.32327364, 0.0],
    Mars: [1.52371034, 0.09339410, 1.84969142, -4.55343205, -23.94362959, 49.55953891,
      0.00001847, 0.00007882, -0.00813131, 19140.30268499, 0.44441088, -0.29257343],
    Jupiter: [5.20288700, 0.04838624, 1.30439695, 34.39644051, 14.72847983, 100.47390909,
      -0.00011607, -0.00013253, -0.00183714, 3034.74612775, 0.21252668, 0.20469106],
    Saturn: [9.53667594, 0.05386179, 2.48599187, 49.95424423, 92.59887831, 113.66242448,
      -0.00125060, -0.00050991, 0.00193609, 1222.49362201, -0.41897216, -0.28867794],
    Uranus: [19.18916464, 0.04725744, 0.77263783, 313.23810451, 170.95427630, 74.01692503,
      -0.00196176, -0.00004397, -0.00242939, 428.48202785, 0.40805281, 0.04240589],
    Neptune: [30.06992276, 0.00859048, 1.77004347, -55.12002969, 44.96476227, 131.78422574,
      0.00026291, 0.00005105, 0.00035372, 218.45945325, -0.32241464, -0.00508664],
  };
  var PLANETS = Object.keys(ELEMENTS);

  function norm360(deg) { return ((deg % 360) + 360) % 360; }
  function centuries(date) { return (date.getTime() / 86400000 + 2440587.5 - 2451545.0) / 36525; }

  function solveKepler(M, e) {
    var E = M + e * Math.sin(M);
    for (var i = 0; i < 8; i++) E -= (E - e * Math.sin(E) - M) / (1 - e * Math.cos(E));
    return E;
  }

  /** Heliocentric ecliptic coordinates (J2000 frame, au) of a planet at a JS Date. */
  function helio(name, date) {
    var el = ELEMENTS[name];
    if (!el) throw new Error('Unknown planet ' + name);
    var T = centuries(date);
    var a = el[0] + el[6] * T, e = el[1] + el[7] * T, I = (el[2] + el[8] * T) * RAD;
    var L = el[3] + el[9] * T, peri = el[4] + el[10] * T, node = el[5] + el[11] * T;
    var w = (peri - node) * RAD, O = node * RAD;
    var M = norm360(L - peri) * RAD;
    var E = solveKepler(M, e);
    var xp = a * (Math.cos(E) - e), yp = a * Math.sqrt(1 - e * e) * Math.sin(E);
    var cw = Math.cos(w), sw = Math.sin(w), cO = Math.cos(O), sO = Math.sin(O), cI = Math.cos(I), sI = Math.sin(I);
    var x = (cw * cO - sw * sO * cI) * xp + (-sw * cO - cw * sO * cI) * yp;
    var y = (cw * sO + sw * cO * cI) * xp + (-sw * sO + cw * cO * cI) * yp;
    var z = (sw * sI) * xp + (cw * sI) * yp;
    return { x: x, y: y, z: z, lon: norm360(Math.atan2(y, x) / RAD), r: Math.sqrt(x * x + y * y + z * z) };
  }

  /** Geocentric ecliptic longitude (tropical, degrees). The Sun is the reverse of Earth. */
  function geoLon(name, date) {
    var earth = helio('Earth', date);
    if (name === 'Sun') return norm360(Math.atan2(-earth.y, -earth.x) / RAD);
    var p = helio(name, date);
    return norm360(Math.atan2(p.y - earth.y, p.x - earth.x) / RAD);
  }

  /** Mean lunar orbit, good to a few degrees — used only to place the Moon beside Earth. */
  function moonLon(date) {
    var d = date.getTime() / 86400000 + 2440587.5 - 2451545.0;
    var L = 218.316 + 13.176396 * d, M = (134.963 + 13.064993 * d) * RAD;
    return norm360(L + 6.289 * Math.sin(M));
  }

  function signedDelta(a, b) { return ((b - a + 540) % 360) - 180; }
  function dayAfter(date, days) { return new Date(date.getTime() + days * 86400000); }

  /** Retrograde periods of a planet that overlap [from, to), as {start, end} Dates (UTC noon days). */
  function retrogrades(name, from, to) {
    var periods = [], open = null;
    var prev = geoLon(name, dayAfter(from, -1));
    for (var t = new Date(from.getTime()); t < to; t = dayAfter(t, 1)) {
      var lon = geoLon(name, t);
      var backward = signedDelta(prev, lon) < 0;
      if (backward && !open) open = { start: t };
      if (!backward && open) { periods.push({ start: open.start, end: dayAfter(t, -1) }); open = null; }
      prev = lon;
    }
    if (open) periods.push({ start: open.start, end: dayAfter(to, -1) });
    return periods;
  }

  /** Geocentric path of a planet (longitude + distance) — feeds the retrograde-loop drawing. */
  function geoPath(name, from, to, stepDays) {
    var points = [];
    for (var t = new Date(from.getTime()); t <= to; t = dayAfter(t, stepDays || 1)) {
      var earth = helio('Earth', t), p = helio(name, t);
      var dx = p.x - earth.x, dy = p.y - earth.y, dz = p.z - earth.z;
      points.push({ date: t, lon: norm360(Math.atan2(dy, dx) / RAD), lat: Math.atan2(dz, Math.sqrt(dx * dx + dy * dy)) / RAD, dist: Math.sqrt(dx * dx + dy * dy + dz * dz) });
    }
    return points;
  }

  return { PLANETS: PLANETS, helio: helio, geoLon: geoLon, moonLon: moonLon, retrogrades: retrogrades, geoPath: geoPath, norm360: norm360 };
}));
