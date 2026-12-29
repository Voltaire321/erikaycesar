// Dibujo en la GPU (WebGL2). Traducción de Scene y Painter de flores.py.
// Por cuadro: 1) z-buffer por celda, 2) sombreado y promedio de los puntos visibles,
// 3) oclusión de contacto, 4) elección de letra y color, 5) dibujo de los caracteres.
const Pintor = (() => {
  const STRIDE = 18;
  const MAX_ITEMS = 200;
  const EXTRA_MAX = 60; // celdas extra alrededor del encuadre para pétalos en pantallas largas
  const CULL_PHASES = 24;
  const SUN_SHIFT = -0.891, DUST_COUNT = 70;
  const DUST_COLOR = [255, 206, 130];
  const DUST_CELL = { w: 13, h: 24 };
  const FLAT_TOKENS = TOKENS.flat();
  const TOKEN_MAX = Math.max(...FLAT_TOKENS.map((t) => t.length));
  const IDENTITY = new Float32Array([1, 0, 0, 0, 1, 0, 0, 0, 1]);

  const HEADER = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
`;

  // ---------- puntos: proyección común ----------
  const POINT_COMMON = `
layout(location=0) in vec3 aBase;
layout(location=1) in vec3 aOpening;
layout(location=2) in vec3 aNormal;
layout(location=3) in vec3 aDelta;
layout(location=4) in vec3 aColor;
layout(location=5) in vec3 aInfo; // material, parte, doblez
uniform mat3 uTurn;
uniform vec3 uItem[${MAX_ITEMS}]; // apertura, viento x, viento z
uniform vec2 uCenter, uCell, uGrid;
uniform float uFocal;
vec3 worldPos(vec3 item) {
  vec3 p = aBase + aOpening * item.x;
  p.x += item.y * aInfo.z;
  p.z += item.z * aInfo.z;
  return uTurn * p;
}
ivec2 cellOf(vec3 p, out float depth) {
  depth = ${CAMERA_DISTANCE.toFixed(1)} - p.z;
  float s = uFocal / depth;
  return ivec2(floor(vec2(uCenter.x + s * p.x, uCenter.y - s * (p.y - (${CENTER_HEIGHT}))) / uCell));
}
bool inside(ivec2 c) { return c.x >= 0 && c.y >= 0 && c.x < int(uGrid.x) && c.y < int(uGrid.y); }
vec4 cellPosition(ivec2 c, float z) { return vec4((vec2(c) + 0.5) / uGrid * 2.0 - 1.0, z, 1.0); }
`;

  const NEAR_VS = HEADER + POINT_COMMON + `
out vec2 vData;
void main() {
  float depth;
  ivec2 c = cellOf(worldPos(uItem[int(aInfo.y)]), depth);
  vData = vec2(depth, aInfo.x);
  gl_PointSize = 1.0;
  gl_Position = inside(c) ? cellPosition(c, clamp((depth - 5.0) / 30.0, 0.0, 1.0) * 2.0 - 1.0) : vec4(2.0, 2.0, 2.0, 1.0);
}`;

  const NEAR_FS = HEADER + `
in vec2 vData;
out vec4 color;
void main() { color = vec4(vData, 0.0, 1.0); }`;

  const SHADE_VS = HEADER + POINT_COMMON + `
uniform sampler2D uNear;
uniform float uSunShift;
out vec3 vColor;
const float SHINE[8] = float[8](0.0, 0.10, 0.08, 0.12, 0.05, 0.08, 0.40, 0.10);
const float AMBIENT[8] = float[8](0.0, 0.50, 0.42, 0.36, 0.66, 0.42, 0.50, 0.60);
void main() {
  vec3 item = uItem[int(aInfo.y)];
  vec3 p = worldPos(item);
  float depth;
  ivec2 c = cellOf(p, depth);
  gl_PointSize = 1.0;
  if (!inside(c) || depth > texelFetch(uNear, c, 0).r + 0.045) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  int material = int(aInfo.x + 0.5);
  vec3 key = normalize(vec3(-0.62, 0.55, 0.56));
  vec3 n = normalize(uTurn * (aNormal + aDelta * item.x));
  vec3 view = normalize(vec3(0.0, 0.0, ${CAMERA_DISTANCE.toFixed(1)}) - p);
  if (dot(n, view) < 0.0) n = -n;
  float nl = dot(n, key);
  float diffuse = max((nl + 0.30) / 1.30, 0.0);
  float mirror = max(dot(n, normalize(key + view)), 0.0);
  float across = p.x * 0.80 + p.y * 0.60 - p.z * 0.25 + uSunShift;
  float sun = smoothstep(-0.35, 0.35, sin(across * 1.55 + 0.9) + 0.45);
  float through = (material == ${TULIP_M} || material == ${PETAL_M} || material == ${LEAF_M}) ? max(-nl, 0.0) : 0.0;
  float light = (AMBIENT[material] + (1.12 - AMBIENT[material]) * diffuse + 0.42 * through) * (1.0 - 0.30 * (1.0 - sun));
  vColor = aColor * light * mix(vec3(228.0, 184.0, 170.0), vec3(255.0, 232.0, 198.0), sun) / 255.0
         + 255.0 * SHINE[material] * sun * pow(mirror, 20.0);
  gl_Position = cellPosition(c, 0.0);
}`;

  const SHADE_FS = HEADER + `
in vec3 vColor;
out vec4 color;
void main() { color = vec4(vColor, 1.0); }`;

  // Marca (transform feedback) los puntos que alguna vez quedan al frente.
  const CULL_VS = HEADER + POINT_COMMON + `
uniform sampler2D uNear;
layout(location=6) in float aSeen;
out float vSeen;
void main() {
  float depth;
  ivec2 c = cellOf(worldPos(uItem[int(aInfo.y)]), depth);
  vSeen = (inside(c) && depth <= texelFetch(uNear, c, 0).r + 0.08) ? 1.0 : aSeen;
  gl_Position = vec4(0.0);
}`;

  const EMPTY_FS = HEADER + `
out vec4 color;
void main() { color = vec4(0.0); }`;

  const QUAD_VS = HEADER + `
void main() {
  vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;

  const FILLED = `
uniform sampler2D uNear;
float filledAt(ivec2 c) {
  ivec2 size = textureSize(uNear, 0);
  if (c.x < 0 || c.y < 0 || c.x >= size.x || c.y >= size.y) return 99.0;
  vec2 d = texelFetch(uNear, c, 0).rg;
  return (d.r < 98.0 && int(d.g + 0.5) != ${PETAL_M}) ? d.r : 99.0;
}`;

  // Desenfoque de caja separable del campo de profundidad.
  const BLUR_FS = HEADER + FILLED + `
uniform sampler2D uSrc;
uniform int uRadius, uVertical;
out vec4 color;
void main() {
  ivec2 c = ivec2(gl_FragCoord.xy), size = textureSize(uNear, 0);
  float sum = 0.0;
  for (int k = -uRadius; k <= uRadius; k++) {
    if (uVertical == 0) sum += min(filledAt(ivec2(clamp(c.x + k, 0, size.x - 1), c.y)), ${(CAMERA_DISTANCE + 3).toFixed(1)});
    else sum += texelFetch(uSrc, ivec2(c.x, clamp(c.y + k, 0, size.y - 1)), 0).r;
  }
  color = vec4(sum / float(2 * uRadius + 1), 0.0, 0.0, 1.0);
}`;

  const COMPOSE_FS = HEADER + FILLED + `
uniform sampler2D uSum, uAround;
uniform highp usampler2D uTokens;
uniform int uLength[${FLAT_TOKENS.length}];
uniform ivec2 uExtra;
out vec4 color;
void main() {
  ivec2 c = ivec2(gl_FragCoord.xy);
  int material = int(texelFetch(uNear, c, 0).g + 0.5);
  vec4 sum = texelFetch(uSum, c, 0);
  vec3 col = sum.rgb / max(sum.a, 1.0);
  if (material != ${PETAL_M}) {
    float filled = filledAt(c);
    float field = min(filled, ${(CAMERA_DISTANCE + 3).toFixed(1)});
    float closest = min(min(filledAt(c + ivec2(0, -1)), filledAt(c + ivec2(0, 1))),
                        min(filledAt(c + ivec2(-1, 0)), filledAt(c + ivec2(1, 0))));
    col *= (1.0 - 0.62 * smoothstep(0.02, 0.85, field - texelFetch(uAround, c, 0).r))
         * (1.0 - 0.52 * smoothstep(0.06, 0.35, filled - closest));
  }
  col *= 1.55;
  col *= 255.0 / max(max(col.r, max(col.g, col.b)), 255.0);
  float light = dot(col, vec3(0.30, 0.59, 0.11));
  int glyph = ${ATLAS_CHARS.indexOf(" ")};
  if (light >= 6.0) {
    int token = material * 3 + (light > 52.0 ? 1 : 0) + (light > 118.0 ? 1 : 0);
    int len = uLength[token];
    int k = (c.x - uExtra.x + 5 * (c.y - uExtra.y)) % len;
    if (k < 0) k += len;
    glyph = int(texelFetch(uTokens, ivec2(k, token), 0).r);
  }
  color = vec4(floor(clamp(col, 0.0, 255.0)) / 255.0, float(glyph) / 255.0);
}`;

  // Fondo con rayos de luz y, encima, la rejilla de caracteres (mezcla por máximo).
  const SCREEN_FS = HEADER + `
uniform sampler2D uCompose, uAtlas;
uniform vec2 uRes, uOffset, uCell;
uniform ivec2 uExtra;
uniform float uPhase, uRayAlpha;
uniform int uShowGrid;
out vec4 color;
float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
void main() {
  vec2 px = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y);
  vec2 st = floor(px - uOffset) + 0.5;
  float x = st.x / 1080.0, y = st.y / 1080.0;
  float angle = atan(y + 0.20, x + 0.25), dist = length(vec2(x + 0.25, y + 0.20));
  float t = clamp((dist - 2.0) / (0.25 - 2.0), 0.0, 1.0);
  float fade = t * t * (3.0 - 2.0 * t) * smoothstep(0.0, 0.30, dist);
  float halo = exp(-((x - 0.5) * (x - 0.5) / 0.16 + (y - 0.72) * (y - 0.72) / 0.30));
  float shafts = 0.5 + 0.28 * sin(angle * 23.0 - 0.891 + uPhase) + 0.22 * sin(angle * 41.0 + 0.851 - uPhase);
  float beams = pow(clamp(shafts, 0.0, 1.0), 2.0) * fade;
  float glow = 0.30 * (0.75 * beams + 0.55 * halo) * uRayAlpha;
  vec3 bg = max(glow * vec3(255.0, 176.0, 104.0), vec3(5.0)) / 255.0 + hash(floor(px / 3.0)) / 255.0;
  if (uShowGrid == 1) {
    ivec2 g = ivec2(floor(st)) + uExtra * ivec2(uCell);
    ivec2 size = textureSize(uCompose, 0), cellPx = ivec2(uCell);
    if (g.x >= 0 && g.y >= 0 && g.x < size.x * cellPx.x && g.y < size.y * cellPx.y) {
      ivec2 c = g / cellPx;
      vec4 v = texelFetch(uCompose, c, 0);
      int glyph = int(v.a * 255.0 + 0.5);
      ivec2 local = g - c * cellPx;
      float mask = texelFetch(uAtlas, ivec2(glyph * cellPx.x + local.x, local.y), 0).r;
      bg = max(bg, v.rgb * mask);
    }
  }
  color = vec4(bg, 1.0);
}`;

  // Letras volando hacia su lugar.
  const FLY_VS = HEADER + `
layout(location=0) in vec4 aPath;  // inicio xy, destino xy
layout(location=1) in vec2 aMeta;  // retraso, letra
layout(location=2) in vec3 aColor;
uniform vec2 uRes, uOffset, uCell;
uniform float uTime, uDuration;
out vec2 vLocal;
out vec3 vColor;
out float vFill, vAlpha;
flat out int vGlyph;
void main() {
  vec2 corner = vec2(gl_VertexID & 1, (gl_VertexID >> 1) & 1);
  float p = clamp((uTime - aMeta.x) / (uDuration - aMeta.x), 0.0, 1.0);
  float ease = 1.0 - pow(1.0 - p, 3.0);
  vec2 from = aPath.xy, to = aPath.zw, d = to - from;
  vec2 pos = mix(from, to, ease) + vec2(-d.y, d.x) * sin(ease * 3.14159265) * 0.18;
  if (p >= 1.0) pos = to;
  vec2 screen = floor(pos + 0.5) + corner * uCell + uOffset;
  gl_Position = vec4(screen.x / uRes.x * 2.0 - 1.0, 1.0 - screen.y / uRes.y * 2.0, 0.0, 1.0);
  vLocal = corner * uCell;
  vColor = aColor;
  vGlyph = int(aMeta.y + 0.5);
  vFill = ${CELL_FILL} * smoothstep(0.75, 1.0, p);
  vAlpha = smoothstep(0.0, 0.12, p);
}`;

  const FLY_FS = HEADER + `
uniform sampler2D uAtlas;
uniform vec2 uCell;
in vec2 vLocal;
in vec3 vColor;
in float vFill, vAlpha;
flat in int vGlyph;
out vec4 color;
void main() {
  ivec2 local = ivec2(vLocal);
  float mask = texelFetch(uAtlas, ivec2(vGlyph * int(uCell.x) + local.x, local.y), 0).r;
  float ink = clamp((mask - ${CELL_FILL}) / ${(1 - CELL_FILL).toFixed(2)}, 0.0, 1.0);
  color = vec4(vColor * (vFill + (1.0 - vFill) * ink) * vAlpha, 1.0);
}`;

  const DUST_VS = HEADER + `
layout(location=0) in vec4 aDust; // x, y, brillo base, letra
uniform sampler2D uNear;
uniform vec2 uRes, uOffset, uCell;
uniform ivec2 uExtra;
uniform float uPhase, uFade;
out vec2 vLocal;
out float vShine;
flat out int vGlyph;
void main() {
  vec2 corner = vec2(gl_VertexID & 1, (gl_VertexID >> 1) & 1);
  vec2 p = aDust.xy * vec2(1080.0, 1920.0);
  int material = int(texelFetch(uNear, ivec2(floor(p / uCell)) + uExtra, 0).g + 0.5);
  float turns = float(1 + gl_InstanceID % 3);
  float wave = 0.5 + 0.5 * sin(6.2831853 * aDust.z + uPhase * turns);
  vShine = material == 0 ? wave * wave * sin(3.14159265 * aDust.y) * uFade : 0.0;
  vec2 size = vec2(${DUST_CELL.w}.0, ${DUST_CELL.h}.0);
  vec2 screen = floor(p - size * 0.5 + 0.5) + corner * size + uOffset;
  gl_Position = vec4(screen.x / uRes.x * 2.0 - 1.0, 1.0 - screen.y / uRes.y * 2.0, 0.0, 1.0);
  vLocal = corner * size;
  vGlyph = int(aDust.w);
}`;

  const DUST_FS = HEADER + `
uniform sampler2D uDustAtlas;
in vec2 vLocal;
in float vShine;
flat in int vGlyph;
out vec4 color;
void main() {
  ivec2 local = ivec2(vLocal);
  float a = texelFetch(uDustAtlas, ivec2(vGlyph * ${DUST_CELL.w} + local.x, local.y), 0).r;
  color = vec4(vec3(${DUST_COLOR.join(".0, ")}.0) / 255.0, a * vShine);
}`;

  // A 5 px de ancho las llaves de la fuente parecen paréntesis: se trazan a mano.
  function drawBrace(ctx, ch, left, width, height) {
    const shape = [[4, 1.5], [2.5, 1.5], [2.5, 4], [1, 4.5], [2.5, 5], [2.5, 7.5], [4, 7.5]];
    ctx.strokeStyle = "#fff";
    ctx.lineWidth = width / 5;
    ctx.beginPath();
    shape.forEach(([x, y], i) => {
      const px = left + ((ch === "{" ? x : 5 - x) * width) / 5, py = (y * height) / 9;
      if (i) ctx.lineTo(px, py);
      else ctx.moveTo(px, py);
    });
    ctx.stroke();
  }

  // Dibuja los caracteres a 4x y los reduce, para un suavizado parejo en todos los celulares.
  function glyphStrip(chars, cellW, cellH, font, baseline) {
    const k = 4, canvas = document.createElement("canvas");
    canvas.width = cellW * k * chars.length;
    canvas.height = cellH * k;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    ctx.fillStyle = "#fff";
    ctx.textBaseline = "alphabetic";
    ctx.textAlign = "center";
    ctx.font = font(k);
    chars.forEach((ch, i) => {
      ctx.save();
      ctx.beginPath();
      ctx.rect(i * cellW * k, 0, cellW * k, cellH * k);
      ctx.clip();
      if (ch === "{" || ch === "}") drawBrace(ctx, ch, i * cellW * k, cellW * k, cellH * k);
      else ctx.fillText(ch, (i + 0.5) * cellW * k, baseline * k);
      ctx.restore();
    });
    const src = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
    const w = cellW * chars.length, out = new Float32Array(w * cellH);
    for (let y = 0; y < canvas.height; y++)
      for (let x = 0; x < canvas.width; x++)
        out[((y / k) | 0) * w + ((x / k) | 0)] += src[(y * canvas.width + x) * 4 + 3] / (255 * k * k);
    return { data: out, width: w, height: cellH };
  }

  return class Pintor {
    constructor(canvas, cfg) {
      this.canvas = canvas;
      this.cfg = cfg;
      const cell = cellSize(cfg.CHAR_SIZE);
      this.cellW = cell.w;
      this.cellH = cell.h;
      this.stageCols = Math.ceil(STAGE_W / cell.w);
      this.stageRows = Math.ceil(STAGE_H / cell.h);
      const gl = canvas.getContext("webgl2", { antialias: false, alpha: false, depth: false, powerPreference: "high-performance" });
      if (!gl || !gl.getExtension("EXT_color_buffer_float")) throw new Error("WebGL2 no disponible");
      this.gl = gl;

      const yaw = (cfg.TURN_ANGLE * Math.PI) / 180, tilt = (CAMERA_TILT * Math.PI) / 180;
      const cy = Math.cos(yaw), sy = Math.sin(yaw), cx = Math.cos(tilt), sx = Math.sin(tilt);
      // Matriz (pitch @ yaw) por columnas, como la espera WebGL.
      this.turn = new Float32Array([cy, sx * sy, -cx * sy, 0, cx, sx, sy, -sx * cy, cx * cy]);

      this.petals = new Petals(cfg);
      this.petalData = new Float32Array(this.petals.count * this.petals.verts * STRIDE);
      this.petalPos = new Float32Array(this.petals.count * this.petals.verts * 3);
      this.petalNrm = new Float32Array(this.petalPos.length);
      this.petalIds = new Int32Array(this.petals.count * this.petals.verts);
      this.itemValues = new Float32Array(MAX_ITEMS * 3);
      this.letters = 0;
      this.pending = null;

      const prog = (vs, fs, feedback) => this._program(vs, fs, feedback);
      this.programs = {
        near: prog(NEAR_VS, NEAR_FS),
        shade: prog(SHADE_VS, SHADE_FS),
        cull: prog(CULL_VS, EMPTY_FS, ["vSeen"]),
        blur: prog(QUAD_VS, BLUR_FS),
        compose: prog(QUAD_VS, COMPOSE_FS),
        screen: prog(QUAD_VS, SCREEN_FS),
        fly: prog(FLY_VS, FLY_FS),
        dust: prog(DUST_VS, DUST_FS),
      };
      this.emptyVao = gl.createVertexArray();
      this.petalBuffer = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, this.petalBuffer);
      gl.bufferData(gl.ARRAY_BUFFER, this.petalData.byteLength, gl.DYNAMIC_DRAW);
      this.petalVao = this._pointVao(this.petalBuffer);
      this._textures();
      this._dust();
      this.readBuffer = gl.createBuffer();
    }

    _program(vsSource, fsSource, feedback) {
      const gl = this.gl;
      const program = gl.createProgram();
      for (const [type, source] of [[gl.VERTEX_SHADER, vsSource], [gl.FRAGMENT_SHADER, fsSource]]) {
        const shader = gl.createShader(type);
        gl.shaderSource(shader, source);
        gl.compileShader(shader);
        if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader));
        gl.attachShader(program, shader);
      }
      if (feedback) gl.transformFeedbackVaryings(program, feedback, gl.SEPARATE_ATTRIBS);
      gl.linkProgram(program);
      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
      const uniforms = {};
      const count = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS);
      for (let i = 0; i < count; i++) {
        const name = gl.getActiveUniform(program, i).name.replace("[0]", "");
        uniforms[name] = gl.getUniformLocation(program, name);
      }
      return { program, u: uniforms };
    }

    _pointVao(buffer) {
      const gl = this.gl;
      const vao = gl.createVertexArray();
      gl.bindVertexArray(vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      for (let i = 0; i < 6; i++) {
        gl.enableVertexAttribArray(i);
        gl.vertexAttribPointer(i, 3, gl.FLOAT, false, STRIDE * 4, i * 12);
      }
      gl.bindVertexArray(null);
      return vao;
    }

    _texture(internal, width, height, format, type, data = null) {
      const gl = this.gl;
      const t = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
      gl.texImage2D(gl.TEXTURE_2D, 0, internal, width, height, 0, format, type, data);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      return t;
    }

    _textures() {
      const gl = this.gl;
      const { cellW: w, cellH: h } = this;
      // Misma base de texto que pygame: línea base en 7 de 9 píxeles.
      const strip = glyphStrip(ATLAS_CHARS, w, h, (k) => `700 ${w * 2 * k}px Inconsolata, monospace`, (h * 7) / 9);
      const atlas = Uint8Array.from(strip.data, (ink) => Math.round(255 * (CELL_FILL + (1 - CELL_FILL) * Math.min(1, ink))));
      this.atlas = this._texture(gl.R8, strip.width, strip.height, gl.RED, gl.UNSIGNED_BYTE, atlas);

      const tokens = new Uint8Array(TOKEN_MAX * FLAT_TOKENS.length);
      FLAT_TOKENS.forEach((t, i) => Array.from(t).forEach((c, k) => { tokens[i * TOKEN_MAX + k] = ATLAS_CHARS.indexOf(c); }));
      this.tokens = this._texture(gl.R8UI, TOKEN_MAX, FLAT_TOKENS.length, gl.RED_INTEGER, gl.UNSIGNED_BYTE, tokens);

      const dust = glyphStrip([".", "+", "*"], DUST_CELL.w, DUST_CELL.h, (k) => `400 ${26 * k}px Inconsolata, monospace`, 18);
      this.dustAtlas = this._texture(gl.R8, dust.width, dust.height, gl.RED, gl.UNSIGNED_BYTE,
        Uint8Array.from(dust.data, (v) => Math.round(255 * Math.min(1, v))));
    }

    _dust() {
      const gl = this.gl;
      const rng = new Aleatorio(SEED + 1);
      for (let i = 0; i < 108 * 192; i++) rng.random(); // el grano del original consume estos números
      const data = new Float32Array(DUST_COUNT * 4);
      for (let i = 0; i < DUST_COUNT; i++) {
        data[i * 4] = rng.random();
        data[i * 4 + 1] = rng.random();
        data[i * 4 + 2] = rng.random();
        data[i * 4 + 3] = Math.floor(rng.random() * 3);
      }
      this.dustVao = this._instanceVao(data, [[4, 0]], 16);
    }

    _instanceVao(data, layout, stride) {
      const gl = this.gl;
      const vao = gl.createVertexArray();
      gl.bindVertexArray(vao);
      const buffer = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
      layout.forEach(([size, offset], i) => {
        gl.enableVertexAttribArray(i);
        gl.vertexAttribPointer(i, size, gl.FLOAT, false, stride, offset);
        gl.vertexAttribDivisor(i, 1);
      });
      gl.bindVertexArray(null);
      return vao;
    }

    _target(width, height, internal, format, type, withDepth) {
      const gl = this.gl;
      const texture = this._texture(internal, width, height, format, type);
      const fbo = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
      let depth = null;
      if (withDepth) {
        depth = gl.createRenderbuffer();
        gl.bindRenderbuffer(gl.RENDERBUFFER, depth);
        gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, width, height);
        gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depth);
      }
      if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) throw new Error("La GPU no admite estos búferes");
      return { fbo, texture, depth, width, height };
    }

    _allocate(extraCols, extraRows) {
      const gl = this.gl;
      if (this.targets) {
        for (const t of Object.values(this.targets)) {
          gl.deleteFramebuffer(t.fbo);
          gl.deleteTexture(t.texture);
          if (t.depth) gl.deleteRenderbuffer(t.depth);
        }
      }
      this.extraCols = extraCols;
      this.extraRows = extraRows;
      const w = this.stageCols + 2 * extraCols, h = this.stageRows + 2 * extraRows;
      this.targets = {
        near: this._target(w, h, gl.RG32F, gl.RG, gl.FLOAT, true),
        sum: this._target(w, h, gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT, false),
        blurX: this._target(w, h, gl.R32F, gl.RED, gl.FLOAT, false),
        blurY: this._target(w, h, gl.R32F, gl.RED, gl.FLOAT, false),
        compose: this._target(w, h, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, false),
      };
      this.pending = null;
    }

    // Ajusta el lienzo a la pantalla sin deformar el encuadre de 1080x1920.
    resize(viewW, viewH) {
      const scale = Math.min(viewW / STAGE_W, viewH / STAGE_H);
      const width = Math.round(viewW / scale), height = Math.round(viewH / scale);
      this.canvas.width = width;
      this.canvas.height = height;
      this.offset = [Math.floor((width - STAGE_W) / 2), Math.floor((height - STAGE_H) / 2)];
      const extraCols = Math.min(EXTRA_MAX, Math.ceil(this.offset[0] / this.cellW));
      const extraRows = Math.min(EXTRA_MAX, Math.ceil(this.offset[1] / this.cellH));
      if (!this.targets || extraCols !== this.extraCols || extraRows !== this.extraRows)
        this._allocate(extraCols, extraRows);
    }

    loadGeometry({ points, angles, kinds }) {
      const gl = this.gl;
      if (kinds.length > MAX_ITEMS) throw new Error("Demasiados tulipanes en config.js");
      this.angles = angles;
      this.kinds = kinds;
      this.points = points;
      this.count = points.length / STRIDE;
      this.buffer = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
      gl.bufferData(gl.ARRAY_BUFFER, points, gl.STATIC_DRAW);
      this.vao = this._pointVao(this.buffer);
    }

    // Recorre el ciclo y conserva solo los puntos que alguna vez se ven.
    async cull(nextFrame) {
      const gl = this.gl;
      const flags = [gl.createBuffer(), gl.createBuffer()];
      const vaos = flags.map((flag) => {
        const vao = this._pointVao(this.buffer);
        gl.bindVertexArray(vao);
        gl.bindBuffer(gl.ARRAY_BUFFER, flag);
        gl.bufferData(gl.ARRAY_BUFFER, this.count * 4, gl.DYNAMIC_COPY);
        gl.enableVertexAttribArray(6);
        gl.vertexAttribPointer(6, 1, gl.FLOAT, false, 0, 0);
        gl.bindVertexArray(null);
        return vao;
      });
      const feedback = gl.createTransformFeedback();
      for (let p = 0; p < CULL_PHASES; p++) {
        if (p % 3 === 0) await nextFrame();
        this._pose((TAU * p) / CULL_PHASES);
        this._nearPass(false);
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        const cull = this.programs.cull;
        this._usePoints(cull);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, this.targets.near.texture);
        gl.uniform1i(cull.u.uNear, 0);
        gl.bindVertexArray(vaos[p % 2]);
        gl.bindBuffer(gl.ARRAY_BUFFER, null);
        gl.bindTransformFeedback(gl.TRANSFORM_FEEDBACK, feedback);
        gl.bindBufferBase(gl.TRANSFORM_FEEDBACK_BUFFER, 0, flags[(p + 1) % 2]);
        gl.enable(gl.RASTERIZER_DISCARD);
        gl.beginTransformFeedback(gl.POINTS);
        gl.drawArrays(gl.POINTS, 0, this.count);
        gl.endTransformFeedback();
        gl.disable(gl.RASTERIZER_DISCARD);
        gl.bindBufferBase(gl.TRANSFORM_FEEDBACK_BUFFER, 0, null);
        gl.bindTransformFeedback(gl.TRANSFORM_FEEDBACK, null);
        gl.bindVertexArray(null);
      }
      await nextFrame();
      const seen = new Float32Array(this.count);
      gl.bindBuffer(gl.ARRAY_BUFFER, flags[CULL_PHASES % 2]);
      gl.getBufferSubData(gl.ARRAY_BUFFER, 0, seen);
      let n = 0;
      for (let i = 0; i < this.count; i++) if (seen[i] > 0.5) n++;
      const kept = new Float32Array(n * STRIDE);
      for (let i = 0, o = 0; i < this.count; i++) {
        if (seen[i] <= 0.5) continue;
        kept.set(this.points.subarray(i * STRIDE, (i + 1) * STRIDE), o);
        o += STRIDE;
      }
      gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
      gl.bufferData(gl.ARRAY_BUFFER, kept, gl.STATIC_DRAW);
      this.count = n;
      this.points = null;
      flags.forEach((f) => gl.deleteBuffer(f));
      vaos.forEach((v) => gl.deleteVertexArray(v));
      gl.deleteTransformFeedback(feedback);
    }

    // Mismo balanceo y apertura que el original, con LEAN = 4.570 + fase.
    _pose(phase) {
      const lean = LEAN + phase, v = this.itemValues;
      let bloom = 0, tulips = 0;
      this.angles.forEach((a, i) => {
        v[i * 3] = 1.0 - BREATH * (0.5 - 0.5 * Math.cos(lean + a * 0.3));
        v[i * 3 + 1] = SWAY * Math.sin(2 * lean + a);
        v[i * 3 + 2] = SWAY * Math.cos(lean + a);
        if (this.kinds[i] === TULIP_M) { bloom += v[i * 3]; tulips++; }
      });
      this.bloom = tulips ? bloom / tulips : 0;
    }

    _petals(cycle) {
      const count = this.petals.points(cycle, this.petalPos, this.petalNrm, this.petalIds);
      const data = this.petalData, color = this.petals.color;
      for (let i = 0, o = 0; i < count; i++, o += STRIDE) {
        for (let k = 0; k < 3; k++) {
          data[o + k] = this.petalPos[i * 3 + k];
          data[o + 6 + k] = this.petalNrm[i * 3 + k];
          data[o + 12 + k] = color[this.petalIds[i] * 3 + k];
        }
        data[o + 15] = PETAL_M;
      }
      const gl = this.gl;
      gl.bindBuffer(gl.ARRAY_BUFFER, this.petalBuffer);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, data, 0, count * STRIDE);
      return count;
    }

    _usePoints({ program, u }) {
      const gl = this.gl;
      gl.useProgram(program);
      gl.uniformMatrix3fv(u.uTurn, false, this.turn);
      gl.uniform3fv(u.uItem, this.itemValues);
      gl.uniform2f(u.uCenter, STAGE_W / 2 + this.extraCols * this.cellW, STAGE_H / 2 + this.extraRows * this.cellH);
      gl.uniform2f(u.uCell, this.cellW, this.cellH);
      gl.uniform2f(u.uGrid, this.targets.near.width, this.targets.near.height);
      gl.uniform1f(u.uFocal, (STAGE_W * CAMERA_DISTANCE) / VIEW_WIDTH);
    }

    // Dibuja el ramo (girado) y los pétalos (sin girar) con el programa dado.
    _drawPoints(prog, petals) {
      const gl = this.gl;
      this._usePoints(prog);
      gl.bindVertexArray(this.vao);
      gl.drawArrays(gl.POINTS, 0, this.count);
      if (petals) {
        gl.uniformMatrix3fv(prog.u.uTurn, false, IDENTITY);
        gl.bindVertexArray(this.petalVao);
        gl.drawArrays(gl.POINTS, 0, petals);
      }
      gl.bindVertexArray(null);
    }

    _bindTarget(target) {
      const gl = this.gl;
      gl.bindFramebuffer(gl.FRAMEBUFFER, target.fbo);
      gl.viewport(0, 0, target.width, target.height);
    }

    _nearPass(petals) {
      const gl = this.gl;
      this._bindTarget(this.targets.near);
      gl.disable(gl.BLEND);
      gl.enable(gl.DEPTH_TEST);
      gl.depthFunc(gl.LESS);
      gl.depthMask(true);
      gl.clearBufferfv(gl.COLOR, 0, [99, 0, 0, 0]);
      gl.clearBufferfv(gl.DEPTH, 0, [1]);
      this._drawPoints(this.programs.near, petals);
      gl.disable(gl.DEPTH_TEST);
    }

    _bindTextures(prog, textures) {
      const gl = this.gl;
      Object.entries(textures).forEach(([name, texture], i) => {
        gl.activeTexture(gl.TEXTURE0 + i);
        gl.bindTexture(gl.TEXTURE_2D, texture);
        gl.uniform1i(prog.u[name], i);
      });
      gl.activeTexture(gl.TEXTURE0);
    }

    _quad() {
      const gl = this.gl;
      gl.bindVertexArray(this.emptyVao);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.bindVertexArray(null);
    }

    // Calcula la rejilla de caracteres para una fase del ciclo.
    compute(phase) {
      const gl = this.gl, { targets: t, programs: p } = this;
      this._pose(phase);
      const petals = this._petals(phase / TAU);
      this._nearPass(petals);

      this._bindTarget(t.sum);
      gl.clearBufferfv(gl.COLOR, 0, [0, 0, 0, 0]);
      gl.enable(gl.BLEND);
      gl.blendEquation(gl.FUNC_ADD);
      gl.blendFunc(gl.ONE, gl.ONE);
      gl.useProgram(p.shade.program);
      this._bindTextures(p.shade, { uNear: t.near.texture });
      gl.uniform1f(p.shade.u.uSunShift, SUN_SHIFT + (TAU / 1.55) * (phase / TAU));
      this._drawPoints(p.shade, petals);
      gl.disable(gl.BLEND);

      const radius = Math.max(2, Math.round((0.16 / VIEW_WIDTH) * this.stageCols));
      const vertical = Math.max(1, Math.round((radius * this.cellW) / this.cellH));
      gl.useProgram(p.blur.program);
      for (const [target, src, r, v] of [[t.blurX, t.blurY, radius, 0], [t.blurY, t.blurX, vertical, 1]]) {
        this._bindTarget(target);
        this._bindTextures(p.blur, { uNear: t.near.texture, uSrc: src.texture });
        gl.uniform1i(p.blur.u.uRadius, r);
        gl.uniform1i(p.blur.u.uVertical, v);
        this._quad();
      }

      this._bindTarget(t.compose);
      gl.useProgram(p.compose.program);
      this._bindTextures(p.compose, { uNear: t.near.texture, uSum: t.sum.texture, uAround: t.blurY.texture, uTokens: this.tokens });
      gl.uniform1iv(p.compose.u.uLength, FLAT_TOKENS.map((s) => s.length));
      gl.uniform2i(p.compose.u.uExtra, this.extraCols, this.extraRows);
      this._quad();
    }

    // Lee la rejilla calculada: RGB = color, A = índice de letra.
    readGrid() {
      const gl = this.gl, t = this.targets.compose;
      const data = new Uint8Array(t.width * t.height * 4);
      gl.bindFramebuffer(gl.FRAMEBUFFER, t.fbo);
      gl.readPixels(0, 0, t.width, t.height, gl.RGBA, gl.UNSIGNED_BYTE, data);
      return { data, width: t.width, height: t.height };
    }

    countLetters({ data, width }) {
      const blank = ATLAS_CHARS.indexOf(" ");
      let n = 0;
      for (let row = this.extraRows; row < this.extraRows + this.stageRows; row++)
        for (let col = this.extraCols; col < this.extraCols + this.stageCols; col++)
          if (data[(row * width + col) * 4 + 3] !== blank) n++;
      return n;
    }

    // Cuenta letras sin detener la GPU (lectura asíncrona).
    updateLetters() {
      const gl = this.gl;
      if (this.pending) {
        const status = gl.clientWaitSync(this.pending.sync, 0, 0);
        if (status === gl.TIMEOUT_EXPIRED) return;
        const data = new Uint8Array(this.pending.width * this.pending.height * 4);
        gl.bindBuffer(gl.PIXEL_PACK_BUFFER, this.readBuffer);
        gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, data);
        gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
        gl.deleteSync(this.pending.sync);
        this.letters = this.countLetters({ data, width: this.pending.width });
        this.pending = null;
        return;
      }
      const t = this.targets.compose;
      gl.bindFramebuffer(gl.FRAMEBUFFER, t.fbo);
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, this.readBuffer);
      gl.bufferData(gl.PIXEL_PACK_BUFFER, t.width * t.height * 4, gl.STREAM_READ);
      gl.readPixels(0, 0, t.width, t.height, gl.RGBA, gl.UNSIGNED_BYTE, 0);
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
      this.pending = { sync: gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0), width: t.width, height: t.height };
      gl.flush();
    }

    // Prepara las letras que vuelan desde posiciones dispersas hasta la rejilla dada.
    prepareFlight(grid, duration) {
      const blank = ATLAS_CHARS.indexOf(" ");
      const { data, width, height } = grid;
      const items = [];
      let seed = 1;
      const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
      for (let row = 0; row < height; row++) {
        for (let col = 0; col < width; col++) {
          const o = (row * width + col) * 4;
          if (data[o + 3] === blank && data[o] + data[o + 1] + data[o + 2] < 8) continue;
          const x = (col - this.extraCols) * this.cellW, y = (row - this.extraRows) * this.cellH;
          const angle = random() * TAU, reach = 500 + random() * 900;
          items.push(x + Math.cos(angle) * reach, y + Math.sin(angle) * reach * 1.3, x, y,
            random() * duration * 0.35, data[o + 3], data[o] / 255, data[o + 1] / 255, data[o + 2] / 255);
        }
      }
      this.flight = {
        vao: this._instanceVao(new Float32Array(items), [[4, 0], [2, 16], [3, 24]], 36),
        count: items.length / 9,
        duration,
      };
    }

    _screen(showGrid, phase, rayAlpha) {
      const gl = this.gl, p = this.programs.screen;
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, this.canvas.width, this.canvas.height);
      gl.disable(gl.BLEND);
      gl.useProgram(p.program);
      this._bindTextures(p, { uCompose: this.targets.compose.texture, uAtlas: this.atlas });
      gl.uniform2f(p.u.uRes, this.canvas.width, this.canvas.height);
      gl.uniform2f(p.u.uOffset, ...this.offset);
      gl.uniform2f(p.u.uCell, this.cellW, this.cellH);
      gl.uniform2i(p.u.uExtra, this.extraCols, this.extraRows);
      gl.uniform1f(p.u.uPhase, phase);
      gl.uniform1f(p.u.uRayAlpha, rayAlpha);
      gl.uniform1i(p.u.uShowGrid, showGrid ? 1 : 0);
      this._quad();
    }

    _dustPass(phase, fade) {
      const gl = this.gl, p = this.programs.dust;
      gl.enable(gl.BLEND);
      gl.blendEquation(gl.FUNC_ADD);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.useProgram(p.program);
      this._bindTextures(p, { uNear: this.targets.near.texture, uDustAtlas: this.dustAtlas });
      gl.uniform2f(p.u.uRes, this.canvas.width, this.canvas.height);
      gl.uniform2f(p.u.uOffset, ...this.offset);
      gl.uniform2f(p.u.uCell, this.cellW, this.cellH);
      gl.uniform2i(p.u.uExtra, this.extraCols, this.extraRows);
      gl.uniform1f(p.u.uPhase, phase);
      gl.uniform1f(p.u.uFade, fade);
      gl.bindVertexArray(this.dustVao);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, DUST_COUNT);
      gl.bindVertexArray(null);
      gl.disable(gl.BLEND);
    }

    // Cuadro del ramo vivo.
    drawLive(phase) {
      this.compute(phase);
      this._screen(true, phase, 1);
      this._dustPass(phase, 1);
    }

    // Cuadro del vuelo de letras; time en segundos desde que empieza.
    drawFlight(time) {
      const gl = this.gl, p = this.programs.fly;
      const progress = Math.min(1, time / this.flight.duration);
      this._screen(false, 0, progress);
      gl.enable(gl.BLEND);
      gl.blendEquation(gl.MAX);
      gl.blendFunc(gl.ONE, gl.ONE);
      gl.useProgram(p.program);
      this._bindTextures(p, { uAtlas: this.atlas });
      gl.uniform2f(p.u.uRes, this.canvas.width, this.canvas.height);
      gl.uniform2f(p.u.uOffset, ...this.offset);
      gl.uniform2f(p.u.uCell, this.cellW, this.cellH);
      gl.uniform1f(p.u.uTime, time);
      gl.uniform1f(p.u.uDuration, this.flight.duration);
      gl.bindVertexArray(this.flight.vao);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, this.flight.count);
      gl.bindVertexArray(null);
      gl.disable(gl.BLEND);
      this._dustPass(0, progress * progress);
      return Math.round(this.flight.count * progress);
    }

    clear() {
      const gl = this.gl;
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.clearColor(5 / 255, 5 / 255, 5 / 255, 1);
      gl.clear(gl.COLOR_BUFFER_BIT);
    }
  };
})();
