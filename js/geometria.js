// Geometría del ramo, traducción de flores.py. Se calcula una sola vez.
const TAU = Math.PI * 2;
const SEED = 7;
const TULIP_HEIGHT = 1.24, TULIP_WIDTH = 1.16;
const LEAF_COUNT = 20, SPRAY_COUNT = 40, BLOSSOMS_PER_SPRAY = 11;
const SWAY = 0.05, LEAN = 4.570, BREATH = 0.22;
const CAMERA_TILT = 20.0, CAMERA_DISTANCE = 17.0, VIEW_WIDTH = 5.7, CENTER_HEIGHT = -0.55;
const PETAL_COUNT = 30, PETAL_SIZE = [0.17, 0.30];

const PETAL_PALE = [255, 230, 226], PETAL_BASE = [244, 226, 170];
const STEM_COLOR = [112, 150, 70];
const LEAF_LIGHT = [116, 160, 66], LEAF_DARK = [22, 56, 26];
const TWIG_COLOR = [116, 136, 60];
const BLOSSOM_COLORS = [[255, 246, 224], [255, 246, 224], [236, 150, 168], [188, 196, 134]];
const PAPER_LIGHT = [250, 228, 196], PAPER_DARK = [150, 108, 76];
const RIBBON_LIGHT = [255, 176, 180], RIBBON_DARK = [176, 78, 92];
const ANTHER_COLOR = [92, 62, 40], PISTIL_COLOR = [222, 218, 132];

const EMPTY_M = 0, TULIP_M = 1, STEM_M = 2, LEAF_M = 3, BLOSSOM_M = 4, PAPER_M = 5, RIBBON_M = 6, PETAL_M = 7;
const KNOT = [0.0, -2.30, 0.0];

// ---------- utilidades equivalentes a numpy ----------
const clip = (x, lo, hi) => (x < lo ? lo : x > hi ? hi : x);
function smoothstep(lo, hi, x) {
  const t = clip((x - lo) / (hi - lo), 0, 1);
  return t * t * (3 - 2 * t);
}
function linspace(a, b, n, endpoint = true) {
  const out = new Float64Array(Math.max(0, n));
  const step = (b - a) / (endpoint ? Math.max(1, n - 1) : n);
  for (let i = 0; i < n; i++) out[i] = a + step * i;
  return out;
}
const add3 = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub3 = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const scale3 = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
const mul3 = (a, b) => [a[0] * b[0], a[1] * b[1], a[2] * b[2]];
const cross3 = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
function norm3(a) {
  const l = Math.max(Math.hypot(a[0], a[1], a[2]), 1e-9);
  return [a[0] / l, a[1] / l, a[2] / l];
}
const mix3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

// Rejilla de rows x cols vectores.
function makeGrid(rows, cols, fn) {
  const d = new Float64Array(rows * cols * 3);
  for (let i = 0, k = 0; i < rows; i++)
    for (let j = 0; j < cols; j++, k += 3) {
      const v = fn(i, j);
      d[k] = v[0]; d[k + 1] = v[1]; d[k + 2] = v[2];
    }
  return { rows, cols, d };
}

// Normales de una superficie (np.gradient en ambos ejes y producto cruz).
function sheetNormals({ rows, cols, d }) {
  const out = new Float64Array(d.length);
  for (let i = 0, k = 0; i < rows; i++) {
    const i0 = i === 0 ? 0 : i - 1, i1 = i === rows - 1 ? i : i + 1, di = i1 - i0 || 1;
    for (let j = 0; j < cols; j++, k += 3) {
      const j0 = j === 0 ? 0 : j - 1, j1 = j === cols - 1 ? j : j + 1, dj = j1 - j0 || 1;
      const a = (i1 * cols + j) * 3, b = (i0 * cols + j) * 3, c = (i * cols + j1) * 3, e = (i * cols + j0) * 3;
      const ux = (d[a] - d[b]) / di, uy = (d[a + 1] - d[b + 1]) / di, uz = (d[a + 2] - d[b + 2]) / di;
      const vx = (d[c] - d[e]) / dj, vy = (d[c + 1] - d[e + 1]) / dj, vz = (d[c + 2] - d[e + 2]) / dj;
      let x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx;
      const l = Math.max(Math.sqrt(x * x + y * y + z * z), 1e-9);
      out[k] = x / l; out[k + 1] = y / l; out[k + 2] = z / l;
    }
  }
  return out;
}

function bezier(p, n) {
  return Array.from(linspace(0, 1, n), (t) => {
    const a = (1 - t) ** 3, b = 3 * t * (1 - t) ** 2, c = 3 * t ** 2 * (1 - t), e = t ** 3;
    return [0, 1, 2].map((k) => a * p[0][k] + b * p[1][k] + c * p[2][k] + e * p[3][k]);
  });
}

// Interpolación lineal de una lista repartida uniformemente en [0, 1].
function sampleAt(list, t) {
  const x = t * (list.length - 1);
  const i = Math.min(Math.floor(x), list.length - 2);
  return [i < 0 ? 0 : i, i < 0 ? 0 : x - i];
}
function resample(path, n) {
  return Array.from(linspace(0, 1, n), (t) => {
    const [i, f] = sampleAt(path, t);
    return mix3(path[i], path[Math.min(i + 1, path.length - 1)], f);
  });
}
function pathLength(path) {
  let s = 0;
  for (let i = 1; i < path.length; i++) s += Math.hypot(...sub3(path[i], path[i - 1]));
  return s;
}
function gradientPath(p) {
  const n = p.length;
  return p.map((_, i) => {
    const a = i === 0 ? 0 : i - 1, b = i === n - 1 ? i : i + 1;
    return scale3(sub3(p[b], p[a]), 1 / (b - a || 1));
  });
}

function tube(path, radius, spacing) {
  const n = Math.max(3, Math.trunc(pathLength(path) / spacing));
  const center = resample(path, n);
  const profile = Array.isArray(radius) ? radius : [radius];
  const r = Array.from(linspace(0, 1, n), (t) => {
    const [i, f] = sampleAt(profile, t);
    const a = profile[i], b = profile[Math.min(i + 1, profile.length - 1)];
    return a + (b - a) * f;
  });
  const m = Math.max(6, Math.trunc((TAU * Math.max(...r)) / spacing));
  const side = gradientPath(center).map((t) => norm3(cross3(norm3(t), [0.31, 0.22, 0.92])));
  const up = gradientPath(center).map((t, i) => cross3(side[i], norm3(t)));
  const a = linspace(0, TAU, m, false);
  const nrm = makeGrid(n, m, (i, j) => add3(scale3(side[i], Math.cos(a[j])), scale3(up[i], Math.sin(a[j]))));
  const pos = makeGrid(n, m, (i, j) => {
    const k = (i * m + j) * 3;
    return [center[i][0] + nrm.d[k] * r[i], center[i][1] + nrm.d[k + 1] * r[i], center[i][2] + nrm.d[k + 2] * r[i]];
  });
  return { pos, nrm: nrm.d };
}

// Polinomio de grado 4 por 5 puntos (np.polyfit exacto).
function polyfit4(xs, ys) {
  const A = xs.map((x, i) => [x ** 4, x ** 3, x ** 2, x, 1, ys[i]]);
  for (let c = 0; c < 5; c++) {
    let p = c;
    for (let r = c + 1; r < 5; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
    [A[c], A[p]] = [A[p], A[c]];
    for (let r = 0; r < 5; r++) {
      if (r === c) continue;
      const f = A[r][c] / A[c][c];
      for (let k = c; k < 6; k++) A[r][k] -= f * A[c][k];
    }
  }
  return A.map((row, i) => row[5] / row[i]);
}
const polyval = (c, x) => c.reduce((s, v) => s * x + v, 0);

function flowerFrame(axis, spin) {
  const ref = Math.abs(axis[1]) > 0.9 ? [0, 0, 1] : [0, 1, 0];
  const side = norm3(cross3(ref, axis));
  const other = cross3(side, axis);
  const c = Math.cos(spin), s = Math.sin(spin);
  return [add3(scale3(side, c), scale3(other, s)), axis, sub3(scale3(other, c), scale3(side, s))];
}
const toFrame = (x, y, z, f) => [
  x * f[0][0] + y * f[1][0] + z * f[2][0],
  x * f[0][1] + y * f[1][1] + z * f[2][1],
  x * f[0][2] + y * f[1][2] + z * f[2][2],
];

const domeHeight = (x, z) => 1.55 - 0.24 * x * x - 0.62 * z;

// ---------- el ramo ----------
class Bouquet {
  constructor(spacing, cfg) {
    this.spacing = spacing;
    this.cfg = cfg;
    this.rng = new Aleatorio(SEED);
    this.grain = new Aleatorio(SEED + 2);
    this.parts = [];
    this.kinds = [];
    this._paper();
    this._ribbon();
    for (const [x, z] of cfg.TULIPS) this._tulip([x, domeHeight(x, z), z]);
    for (let k = 0; k < LEAF_COUNT; k++) this._leaf(k);
    for (let k = 0; k < SPRAY_COUNT; k++) this._spray(k);
    this._concat();
    // Cada parte tiene su propio desfase: la apertura y el viento varían un poco.
    this.angle = Float64Array.from(this.kinds, () => this.rng.uniform(0, TAU));
  }

  _item(kind) { this.kinds.push(kind); }

  // offset/local/color: Float64Array(n*3) o un vector [x,y,z] para todos.
  _add(offset, local, nrm, color, material, opened = null, nrmOpen = null, keep = null) {
    const n = nrm.length / 3;
    let count = n;
    if (keep) { count = 0; for (let i = 0; i < n; i++) if (keep[i]) count++; }
    const part = {
      offset: new Float32Array(count * 3), local: new Float32Array(count * 3), opening: new Float32Array(count * 3),
      nrm: new Float32Array(count * 3), nrmOpen: new Float32Array(count * 3), color: new Float32Array(count * 3),
      material, item: this.kinds.length - 1, count,
    };
    const get = (a, i, k) => (a.length === 3 ? a[k] : a[i * 3 + k]);
    for (let i = 0, o = 0; i < n; i++) {
      if (keep && !keep[i]) continue;
      for (let k = 0; k < 3; k++, o++) {
        part.offset[o] = get(offset, i, k);
        part.local[o] = get(local, i, k);
        part.color[o] = get(color, i, k);
        part.nrm[o] = nrm[i * 3 + k];
        part.nrmOpen[o] = nrmOpen ? nrmOpen[i * 3 + k] : part.nrm[o];
        part.opening[o] = opened ? Math.fround(opened[i * 3 + k]) - part.local[o] : 0;
      }
    }
    this.parts.push(part);
  }

  _concat() {
    const n = this.parts.reduce((s, p) => s + p.count, 0);
    for (const k of ["offset", "local", "opening", "nrm", "nrmOpen", "color"]) this[k] = new Float32Array(n * 3);
    this.material = new Uint8Array(n);
    this.item = new Uint16Array(n);
    let at = 0;
    for (const p of this.parts) {
      for (const k of ["offset", "local", "opening", "nrm", "nrmOpen", "color"]) this[k].set(p[k], at * 3);
      this.material.fill(p.material, at, at + p.count);
      this.item.fill(p.item, at, at + p.count);
      at += p.count;
    }
    this.count = n;
    this.parts = null;
  }

  _colors(grid, fn) { return makeGrid(grid.rows, grid.cols, fn).d; }

  _paper() {
    this._item(PAPER_M);
    const sp = this.spacing;
    [[5, 0.5], [7, 0.1]].forEach(([corners, turn], layer) => {
      const a = linspace(-Math.PI, Math.PI, Math.trunc((TAU * 2.6) / sp), false);
      const s = linspace(0, 1, Math.trunc(5.8 / sp));
      const tones = new Float64Array(s.length * a.length);
      const keep = new Uint8Array(tones.length);
      const grid = makeGrid(s.length, a.length, (i, j) => {
        const aj = a[j], si = s[i];
        const side = Math.abs(aj) / Math.PI;
        const m = ((aj / TAU) * corners + turn) % 1.0;
        const wedge = Math.abs((m < 0 ? m + 1 : m) * 2 - 1);
        const limit = 0.35 + 0.50 * smoothstep(0.0, 0.55, side) + 0.10 * smoothstep(0.5, 1.0, side);
        const q = si * (limit + 0.12 * wedge * smoothstep(0.05, 0.3, side) - 0.05 * layer);
        const fold = Math.sin(aj * 9 + 1.4 * layer) + 0.5 * Math.sin(aj * 16 + 2.0);
        const lip = smoothstep(0.80, 1.0, si) * (1.0 - smoothstep(0.35, 0.75, side));
        let r = 0.30 + 2.35 * q ** 0.80 + 0.10 * layer * smoothstep(0.1, 0.5, q) + 0.14 * lip;
        r = r + 0.055 * fold * smoothstep(0.0, 0.2, q) * (1 - 0.6 * q);
        const y = 5.0 * q - 0.16 * lip ** 2;
        const t = i * a.length + j;
        tones[t] = 0.66 + 0.16 * fold * (1 - 0.6 * q) + 0.10 * si - 0.35 * Math.exp(-((q / 0.07) ** 2));
        keep[t] = layer === 1 && side > 0.62 && si < 0.80 ? 0 : 1;
        return [r * Math.sin(aj), y, r * Math.cos(aj)];
      });
      const color = this._colors(grid, (i, j) =>
        mix3(mix3(PAPER_DARK, PAPER_LIGHT, clip(tones[i * a.length + j], 0, 1)), [255, 244, 216], 0.8 * smoothstep(0.975, 0.99, s[i])));
      this._add(grid.d, [0, 0, 0], sheetNormals(grid), color, PAPER_M, null, null, keep);
    });

    const a = linspace(0, TAU, Math.trunc((TAU * 1.4) / sp), false);
    const s = linspace(0, 1, Math.trunc(2.5 / sp));
    const fold = Array.from(a, (aj) => Math.sin(aj * 7) + 0.5 * Math.sin(aj * 12 + 1.0));
    const grid = makeGrid(s.length, a.length, (i, j) => {
      const r = (0.30 + 0.72 * Math.sin((Math.PI / 2) * s[i] ** 0.8)) * (1 + 0.10 * fold[j] * (1 - 0.4 * s[i]));
      return [r * Math.sin(a[j]), -1.75 * s[i] + 0.05 * fold[j] * s[i], r * Math.cos(a[j])];
    });
    const color = this._colors(grid, (i, j) => mix3(PAPER_DARK, PAPER_LIGHT, clip(0.55 + 0.26 * fold[j] + 0.15 * s[i], 0, 1)));
    const keep = new Uint8Array(s.length * a.length);
    for (let t = 0; t < keep.length; t++) keep[t] = Math.cos(a[t % a.length]) > -0.55 ? 1 : 0;
    this._add(grid.d, [0, 0, 0], sheetNormals(grid), color, PAPER_M, null, null, keep);
  }

  _ribbon() {
    this._item(RIBBON_M);
    const sp = this.spacing;
    const a = linspace(0, TAU, Math.trunc((TAU * 0.5) / sp), false);
    const h = linspace(-1, 1, Math.max(6, Math.trunc(0.30 / sp)));
    const band = makeGrid(h.length, a.length, (i, j) => [0.40 * Math.sin(a[j]), 0.13 * h[i], 0.40 * Math.cos(a[j])]);
    this._add([0, 0, 0], band.d, sheetNormals(band),
      this._colors(band, (i) => mix3(RIBBON_DARK, RIBBON_LIGHT, 0.6 + 0.3 * Math.cos(h[i] * 7))), RIBBON_M);

    const front = [0.0, 0.02, 0.46];
    for (const sign of [-1, 1]) {
      const loop = bezier([[0, 0, 0], [sign * 1.25, 0.95, 0.20], [sign * 1.75, -0.70, 0.34], [0, 0, 0.10]], 80);
      const tail = bezier([[0, 0, 0.05], [sign * 0.35, -0.50, 0.42], [sign * 0.50, -1.15, 0.75],
        [sign * 1.05, -2.05, 0.80]], 60);
      for (const [path, width] of [[loop, 0.14], [tail, 0.15]]) {
        const n = Math.trunc((pathLength(path) / sp) * 1.2);
        const t = linspace(0, 1, n);
        const center = resample(path, n);
        const across = gradientPath(center).map((g) => {
          const flat = norm3(cross3(g, [0, 0, 1]));
          return norm3(add3(scale3(flat, 0.8), [0, 0, 0.5]));
        });
        const v = linspace(-1, 1, Math.max(7, Math.trunc(((2 * width) / sp) * 1.2)));
        const grid = makeGrid(n, v.length, (i, j) => {
          const w = width * (0.35 + 0.65 * smoothstep(0, 0.2, t[i]));
          return add3(add3(front, center[i]), scale3(across[i], w * v[j]));
        });
        const color = this._colors(grid, (i, j) =>
          mix3(RIBBON_DARK, RIBBON_LIGHT, clip(0.55 + 0.35 * Math.sin(9 * t[i] + sign) + 0.25 * Math.abs(v[j]) ** 4, 0, 1)));
        this._add([0, 0, 0], grid.d, sheetNormals(grid), color, RIBBON_M);
      }
    }
    const ball = this._ball(900);
    const local = new Float64Array(ball.length);
    for (let i = 0; i < ball.length; i += 3) {
      local[i] = front[0] + ball[i] * 0.15;
      local[i + 1] = front[1] + ball[i + 1] * 0.14;
      local[i + 2] = front[2] + 0.08 + ball[i + 2] * 0.10;
    }
    this._add([0, 0, 0], local, ball, RIBBON_LIGHT, RIBBON_M);
  }

  _ball(n) {
    const out = new Float64Array(n * 3);
    for (let i = 0; i < n; i++) {
      const v = norm3([this.grain.normal(), this.grain.normal(), this.grain.normal()]);
      out.set(v, i * 3);
    }
    return out;
  }

  _stem(end, radius, color, material) {
    end = sub3(end, KNOT);
    const path = bezier([[0, 0, 0], mul3(end, [0.15, 0.35, 0.15]), mul3(end, [0.75, 0.68, 0.75]), end], 40);
    const { pos, nrm } = tube(path, radius, this.spacing);
    this._add(pos.d, [0, 0, 0], nrm, color, material);
    return path;
  }

  _tulip(base) {
    this._item(TULIP_M);
    const rng = this.rng, sp = this.spacing;
    const { PETAL_PINK, PETAL_DEEP, DEW_PER_PETAL } = this.cfg;
    const size = rng.uniform(0.88, 1.10), deep = rng.uniform(0.0, 0.55), loose = rng.uniform(0.35, 1.0);
    const path = this._stem(base, 0.055, STEM_COLOR, STEM_M);
    const top = path[path.length - 1];
    const jitter = [rng.uniform(-0.20, 0.20), rng.uniform(-0.20, 0.20), rng.uniform(-0.20, 0.20)];
    const axis = norm3(add3(add3(norm3(sub3(top, path[path.length - 6])), jitter), [0, 0, 0.12]));
    const frame = flowerFrame(axis, rng.uniform(0, TAU));
    const knots = [0.0, 0.14, 0.42, 0.75, 1.0];
    const closed = [0.04, 0.25, 0.35, 0.27, 0.08];
    const wide = [0.04, 0.29, 0.43, 0.41, 0.35];
    const opened = closed.map((c, i) => c + loose * (wide[i] - c));
    const s = linspace(0, 1, Math.trunc((1.25 * TULIP_HEIGHT) / sp));
    const u = linspace(-1, 1, Math.trunc(1.15 / sp));
    const outline = Array.from(s, (v) => Math.sin(Math.PI * (0.15 + 0.62 * v)) ** 0.65 * (1 - v ** 6) ** 0.55);

    for (let petal = 0; petal < 6; petal++) {
      const outer = petal % 2 === 0;
      const turn = rng.uniform(-0.10, 0.10), tall = rng.uniform(0.93, 1.06);
      const lean = rng.uniform(-0.03, 0.05), wave = rng.uniform(0, TAU);
      const grids = [[closed, 0.0], [opened, loose]].map(([profile, flare]) => {
        const poly = polyfit4(knots, profile);
        return makeGrid(s.length, u.length, (i, j) => {
          const si = s[i], uj = u[j];
          const angle = (TAU * petal) / 6 + turn + ((62 * Math.PI) / 180) * outline[i] * uj;
          let r = polyval(poly, si) * TULIP_WIDTH;
          r = r * ((outer ? 1.07 : 0.90) + 0.060 * uj - 0.07 * uj ** 2);
          r = r + lean * flare * si ** 2 + 0.020 * Math.exp(-((uj / 0.10) ** 2)) * Math.sin(Math.PI * si);
          r = r + 0.010 * Math.cos(uj * 11) * Math.sin(Math.PI * si);
          r = r + (0.012 * Math.sin(5 * uj + wave) * Math.abs(uj) + 0.05 * flare * (1 - uj ** 2)) * si ** 5;
          const height = TULIP_HEIGHT * tall * si * (outer ? 1.0 : 1.04) - 0.035 * flare * si ** 6;
          return toFrame(r * Math.cos(angle) * size, height * size, r * Math.sin(angle) * size, frame);
        });
      });
      const drops = [];
      for (let d = 0; d < (outer ? DEW_PER_PETAL : 0); d++)
        drops.push([rng.uniform(0.25, 0.85), rng.uniform(-0.7, 0.7), rng.uniform(0.026, 0.040)]);

      const color = makeGrid(s.length, u.length, (i, j) => {
        const si = s[i], uj = u[j];
        const border = 0.70 + 0.07 * Math.sin(17 * si + wave) + 0.05 * Math.sin(31 * si + 2 * wave * Math.sign(uj))
          - 0.30 * smoothstep(0.55, 1.0, si);
        const flame = smoothstep(border + 0.20, border - 0.22, Math.abs(uj));
        let c = mix3(PETAL_PALE, PETAL_PINK, flame * (0.55 + 0.45 * smoothstep(1.0, 0.6, si)));
        const heart = Math.exp(-((uj / (0.48 - 0.22 * si)) ** 2)) * smoothstep(0.98, 0.40, si);
        c = mix3(c, PETAL_DEEP, clip(0.72 * heart + deep * 0.45 * flame, 0, 1));
        const vein = (0.5 + 0.5 * Math.cos(uj * 14 * (1 - 0.2 * si) + 0.5 * Math.sin(5 * si + wave))) ** 3;
        c = mix3(c, PETAL_DEEP, 0.30 * vein * flame);
        c = mix3(c, PETAL_PALE, 0.35 * Math.exp(-((uj / 0.07) ** 2)) * smoothstep(0.95, 0.5, si) * smoothstep(0.1, 0.3, si));
        c = mix3(c, PETAL_BASE, 0.85 * smoothstep(0.22, 0.02, si));
        if (!outer) c = scale3(c, 0.92 - 0.34 * smoothstep(0.35, 0.95, Math.abs(uj)) * smoothstep(0.98, 0.70, si));
        for (const [ds0, du0, drop] of drops) {
          const ds = (si - ds0) * TULIP_HEIGHT, du = (uj - du0) * 0.42;
          c = scale3(c, 1.0 - 0.30 * Math.exp(-((ds + 0.9 * drop) ** 2 + du ** 2) / drop ** 2));
          c = mix3(c, [255, 255, 255], 0.92 * Math.exp(-(ds ** 2 + du ** 2) / (0.75 * drop) ** 2));
        }
        return c;
      });
      this._add(top, grids[0].d, sheetNormals(grids[0]), color.d, TULIP_M, grids[1].d, sheetNormals(grids[1]));
    }

    for (let j = 0; j < 7; j++) {
      const out = scale3([Math.cos((TAU * j) / 6), 0.0, Math.sin((TAU * j) / 6)], j === 6 ? 0.0 : 0.13);
      const tall = j === 6 ? 0.46 : 0.50;
      const line = [scale3(out, 0.4), add3(out, [0, tall * 0.5, 0]), add3(scale3(out, 1.15), [0, tall, 0])]
        .map((p) => toFrame(p[0] * size, p[1] * size, p[2] * size, frame));
      const { pos, nrm } = tube(line, j === 6 ? [0.05, 0.05, 0.07] : [0.014, 0.018, 0.036], sp);
      const along = linspace(0, 1, pos.rows);
      const tint = makeGrid(pos.rows, pos.cols, (i) => (j !== 6 && along[i] > 0.45 ? ANTHER_COLOR : PISTIL_COLOR));
      this._add(top, pos.d, nrm, tint.d, STEM_M);
    }
  }

  _leaf(k) {
    const rng = this.rng, sp = this.spacing;
    const azimuth = TAU * k * 0.618;
    const reach = rng.uniform(0.7, 1.75);
    const x = reach * Math.sin(azimuth), z = reach * Math.cos(azimuth) * 0.8;
    const end = sub3([x, domeHeight(x, z) - rng.uniform(0.0, 0.55), z], KNOT);
    this._item(LEAF_M);
    const path = resample(bezier([[0, 0, 0], mul3(end, [0.2, 0.35, 0.2]), mul3(end, [0.6, 0.75, 0.6]), end], 60),
      Math.trunc(5.0 / sp));
    const t = linspace(0, 1, path.length);
    const v = linspace(-1, 1, Math.trunc(0.55 / sp));
    const out = norm3([x + 1e-6, 1e-6, z + 1e-6]);
    const side = norm3(add3(cross3([0, 1, 0], out), scale3(out, rng.uniform(-0.5, 0.5))));
    const spread = rng.uniform(0.17, 0.25);
    const grid = makeGrid(path.length, v.length, (i, j) => {
      const width = spread * Math.sin(Math.PI * clip(t[i], 0, 1) ** 1.5) ** 0.8;
      return add3(add3(path[i], scale3(side, width * v[j])), scale3(out, 0.10 * v[j] ** 2));
    });
    const color = this._colors(grid, (i, j) =>
      mix3(LEAF_DARK, LEAF_LIGHT, clip(0.20 + 0.60 * t[i] - 0.30 * Math.exp(-((v[j] / 0.16) ** 2)) + 0.12 * Math.cos(v[j] * 16), 0, 1)));
    this._add(grid.d, [0, 0, 0], sheetNormals(grid), color, LEAF_M);
  }

  _spray(k) {
    const rng = this.rng, sp = this.spacing;
    const azimuth = TAU * k * 0.618, reach = 1.85 * Math.sqrt((k + 0.5) / SPRAY_COUNT);
    let x = reach * Math.sin(azimuth);
    const z = reach * Math.cos(azimuth) * (Math.cos(azimuth) > 0 ? 0.55 : 0.85);
    x *= z > 0 ? 0.82 : 1.0;
    const lift = z < -0.3 ? 0.75 + 0.35 * rng.random() : 0.30 * rng.random() + 0.42;
    this._item(BLOSSOM_M);
    const path = this._stem([x, domeHeight(x, z) + lift, z], 0.014, TWIG_COLOR, STEM_M);
    const color = BLOSSOM_COLORS[rng.integers(BLOSSOM_COLORS.length)];
    const ball = this._ball(Math.max(30, Math.trunc(0.10 / sp ** 2)));
    const steps = linspace(0, 1, Math.max(4, Math.trunc(0.5 / sp)));
    for (let j = 0; j < BLOSSOMS_PER_SPRAY; j++) {
      const root = path[Math.trunc(path.length * rng.uniform(0.80, 0.99))];
      const dir = norm3([rng.normal(), rng.normal() + 0.9, rng.normal()]);
      const end = add3(root, scale3(dir, rng.uniform(0.16, 0.44)));
      const twig = new Float64Array(steps.length * 3), up = new Float64Array(steps.length * 3);
      steps.forEach((t, i) => {
        twig.set(mix3(root, end, t), i * 3);
        up.set([0.0, 0.5, 0.8], i * 3);
      });
      this._add(twig, [0, 0, 0], up, scale3(TWIG_COLOR, 0.9), STEM_M);
      const radius = rng.uniform(0.032, 0.054);
      this._add(end, ball.map((b) => b * radius), ball, scale3(color, rng.uniform(0.85, 1.05)), BLOSSOM_M);
    }
  }
}

// ---------- pétalos que caen ----------
class Petals {
  constructor(cfg) {
    const rng = new Aleatorio(SEED + 3);
    const n = PETAL_COUNT, ROWS = 13, COLS = 10;
    const s = linspace(0, 1, ROWS), u = linspace(-1, 1, COLS);
    const grid = makeGrid(ROWS, COLS, (i, j) => {
      const width = 0.40 * Math.sin(Math.PI * (0.10 + 0.82 * s[i])) ** 0.7;
      return [width * u[j], 0.16 * u[j] ** 2 + 0.22 * (s[i] - 0.5) ** 2, s[i] - 0.5];
    });
    this.verts = ROWS * COLS;
    this.shape = Float32Array.from(grid.d);
    this.normal = Float32Array.from(sheetNormals(grid));
    const tone = makeGrid(ROWS, COLS, (i, j) =>
      mix3(mix3(PETAL_BASE, cfg.PETAL_PINK, smoothstep(0.0, 0.35, s[i])), PETAL_PALE, 0.7 * Math.abs(u[j]) ** 2)).d;
    this.color = new Float32Array(n * tone.length);
    for (let p = 0; p < n; p++) {
      const f = rng.uniform(0.82, 1.05);
      tone.forEach((c, i) => { this.color[p * tone.length + i] = c * f; });
    }
    const draw = (lo, hi) => Array.from({ length: n }, () => rng.uniform(lo, hi));
    this.size = draw(...PETAL_SIZE);
    this.axis = Array.from({ length: n }, () => norm3([rng.normal(), rng.normal(), rng.normal()]));
    this.angle = draw(0, TAU);
    this.level = Array.from({ length: n }, (_, i) => (i * 0.618) % 1.0);
    this.home = draw(0.2, 1.0).map((v, i) => (i % 2 === 0 ? 1 : -1) * v ** 0.6 * VIEW_WIDTH * 0.52);
    this.depth = Array.from({ length: n }, (_, i) => (i % 4 === 0 ? 2.7 : -3.2));
    this.count = n;
  }

  // cycle en [0, 1): la caída y el giro completan vueltas enteras, así el ciclo no salta.
  points(cycle, pos, nrm, ids) {
    let count = 0;
    for (let p = 0; p < this.count; p++) {
      const level = (this.level[p] + cycle) % 1.0;
      const px = this.home[p], py = 5.7 - 11.6 * level, pz = this.depth[p];
      let size = this.size[p] * smoothstep(0.0, 0.03, level) * smoothstep(1.0, 0.97, level);
      size *= 1.0 - smoothstep(0.2, -0.5, px) * smoothstep(-4.0, -4.7, py);
      if (size <= 0.01) continue;
      const [ax, ay, az] = this.axis[p];
      const turns = (p % 2 === 0 ? 1 : -1) * (p % 3 === 0 ? 2 : 1);
      const angle = this.angle[p] + TAU * cycle * turns;
      const c = Math.cos(angle), s = Math.sin(angle), t = 1 - c;
      const m0 = c + ax * ax * t, m1 = -az * s + ax * ay * t, m2 = ay * s + ax * az * t;
      const m3 = az * s + ay * ax * t, m4 = c + ay * ay * t, m5 = -ax * s + ay * az * t;
      const m6 = -ay * s + az * ax * t, m7 = ax * s + az * ay * t, m8 = c + az * az * t;
      for (let v = 0; v < this.verts; v++, count++) {
        const x = this.shape[v * 3], y = this.shape[v * 3 + 1], z = this.shape[v * 3 + 2];
        const a = this.normal[v * 3], b = this.normal[v * 3 + 1], d = this.normal[v * 3 + 2];
        pos[count * 3] = (m0 * x + m1 * y + m2 * z) * size + px;
        pos[count * 3 + 1] = (m3 * x + m4 * y + m5 * z) * size + py;
        pos[count * 3 + 2] = (m6 * x + m7 * y + m8 * z) * size + pz;
        nrm[count * 3] = m0 * a + m1 * b + m2 * d;
        nrm[count * 3 + 1] = m3 * a + m4 * b + m5 * d;
        nrm[count * 3 + 2] = m6 * a + m7 * b + m8 * d;
        ids[count] = p * this.verts + v;
      }
    }
    return count;
  }
}
