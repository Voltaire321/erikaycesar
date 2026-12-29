// Calcula la geometría una sola vez, fuera del hilo de la interfaz.
importScripts("comun.js", "aleatorio.js", "geometria.js");

// Punto: base(3) opening(3) normal(3) cambioNormal(3) color(3) material parte doblez
const STRIDE = 18;

self.onmessage = ({ data: cfg }) => {
  const cell = cellSize(cfg.CHAR_SIZE);
  const focal = (STAGE_W * CAMERA_DISTANCE) / VIEW_WIDTH;
  const b = new Bouquet((0.97 * cell.w / focal) * CAMERA_DISTANCE, cfg);
  const points = new Float32Array(b.count * STRIDE);
  for (let i = 0; i < b.count; i++) {
    const o = i * STRIDE, m = b.material[i];
    for (let k = 0; k < 3; k++) {
      const j = i * 3 + k;
      points[o + k] = KNOT[k] + b.offset[j] + b.local[j];
      points[o + 3 + k] = b.opening[j];
      points[o + 6 + k] = b.nrm[j];
      points[o + 9 + k] = b.nrmOpen[j] - b.nrm[j];
      points[o + 12 + k] = b.color[j];
    }
    points[o + 15] = m;
    points[o + 16] = b.item[i];
    if (m === TULIP_M || m === STEM_M || m === LEAF_M || m === BLOSSOM_M)
      points[o + 17] = clip(b.offset[i * 3 + 1] / 4.0, 0, 1.3) ** 2;
  }
  self.postMessage({ points, angles: b.angle, kinds: b.kinds }, [points.buffer]);
};
