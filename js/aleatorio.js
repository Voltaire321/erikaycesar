// Reimplementación de numpy.random.default_rng (SeedSequence + PCG64) para que
// cada flor, hoja y pétalo salga igual que en el original.
const Aleatorio = (() => {
  const M64 = (1n << 64n) - 1n, M128 = (1n << 128n) - 1n;
  const PCG_MULT = 0x2360ed051fc65da44385df649fccf645n;

  function seedState(seed) {
    let hashConst = 0x43b0d7e5;
    const hashmix = (value) => {
      value = (value ^ hashConst) >>> 0;
      hashConst = Math.imul(hashConst, 0x931e8875) >>> 0;
      value = Math.imul(value, hashConst) >>> 0;
      return (value ^ (value >>> 16)) >>> 0;
    };
    const mixWords = (x, y) => {
      const r = (Math.imul(0xca01f9dd, x) - Math.imul(0x4973f715, y)) >>> 0;
      return (r ^ (r >>> 16)) >>> 0;
    };
    const pool = [0, 1, 2, 3].map((i) => hashmix(i === 0 ? seed >>> 0 : 0));
    for (let src = 0; src < 4; src++)
      for (let dst = 0; dst < 4; dst++)
        if (src !== dst) pool[dst] = mixWords(pool[dst], hashmix(pool[src]));

    let constB = 0x8b51f9dd;
    const words = [];
    for (let i = 0; i < 8; i++) {
      let v = (pool[i % 4] ^ constB) >>> 0;
      constB = Math.imul(constB, 0x58f38ded) >>> 0;
      v = Math.imul(v, constB) >>> 0;
      words.push((v ^ (v >>> 16)) >>> 0);
    }
    return [0, 1, 2, 3].map((i) => BigInt(words[2 * i]) | (BigInt(words[2 * i + 1]) << 32n));
  }

  // Tablas del método ziggurat (distribución normal).
  const ZIG_R = 3.6541528853610087963519472518;
  const ki = new Array(256), wi = new Float64Array(256), fi = new Float64Array(256);
  (() => {
    const m = 2 ** 52, v = 0.00492867323397465524494;
    let dn = ZIG_R, tn = ZIG_R;
    const q = v / Math.exp(-0.5 * dn * dn);
    ki[0] = Math.floor((dn / q) * m); ki[1] = 0;
    wi[0] = q / m; wi[255] = dn / m;
    fi[0] = 1; fi[255] = Math.exp(-0.5 * dn * dn);
    for (let i = 254; i >= 1; i--) {
      dn = Math.sqrt(-2 * Math.log(v / dn + Math.exp(-0.5 * dn * dn)));
      ki[i + 1] = Math.floor((dn / tn) * m);
      tn = dn;
      fi[i] = Math.exp(-0.5 * dn * dn);
      wi[i] = dn / m;
    }
  })();

  class Generator {
    constructor(seed) {
      const s = seedState(seed);
      const initState = (s[0] << 64n) | s[1], initSeq = (s[2] << 64n) | s[3];
      this.inc = ((initSeq << 1n) | 1n) & M128;
      this.state = 0n;
      this._step();
      this.state = (this.state + initState) & M128;
      this._step();
      this.half = null;
    }

    _step() { this.state = (this.state * PCG_MULT + this.inc) & M128; }

    next64() {
      this._step();
      const x = ((this.state >> 64n) ^ this.state) & M64;
      const rot = this.state >> 122n;
      return ((x >> rot) | (x << ((64n - rot) & 63n))) & M64;
    }

    next32() {
      if (this.half !== null) { const h = this.half; this.half = null; return h; }
      const r = this.next64();
      this.half = Number(r >> 32n);
      return Number(r & 0xffffffffn);
    }

    random() { return Number(this.next64() >> 11n) * 2 ** -53; }

    uniform(lo, hi) { return lo + (hi - lo) * this.random(); }

    normal() {
      for (;;) {
        let r = this.next64();
        const idx = Number(r & 0xffn);
        r >>= 8n;
        const sign = Number(r & 1n);
        const rabs = Number((r >> 1n) & 0x000fffffffffffffn);
        let x = rabs * wi[idx];
        if (sign) x = -x;
        if (rabs < ki[idx]) return x;
        if (idx === 0) {
          for (;;) {
            const xx = -(1 / ZIG_R) * Math.log1p(-this.random());
            const yy = -Math.log1p(-this.random());
            if (yy + yy > xx * xx) return (Math.floor(rabs / 256) & 1) ? -(ZIG_R + xx) : ZIG_R + xx;
          }
        }
        if ((fi[idx - 1] - fi[idx]) * this.random() + fi[idx] < Math.exp(-0.5 * x * x)) return x;
      }
    }

    // Entero en [0, n) como Generator.integers(n).
    integers(n) {
      let m = BigInt(this.next32()) * BigInt(n);
      let left = Number(m & 0xffffffffn);
      if (left < n) {
        const threshold = (0xffffffff - (n - 1)) % n;
        while (left < threshold) {
          m = BigInt(this.next32()) * BigInt(n);
          left = Number(m & 0xffffffffn);
        }
      }
      return Number(m >> 32n);
    }
  }

  return Generator;
})();
