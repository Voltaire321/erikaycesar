// Constantes compartidas entre la página y el worker (traducidas de flores.py).
const STAGE_W = 1080, STAGE_H = 1920;
const CELL_FILL = 0.56;

const TOKENS = [
  [" ", " ", " "],
  ["(;)", "tulip()", "tulip{}bloom()"],
  ["|;", "stem|", "stem()"],
  [";,", "leaf;", "leaf()"],
  ["*", "*o", "@*"],
  [":;", "wrap=", "paper[]="],
  ["=-", "bow()", "ribbon[]"],
  ["~", "petal", "petal"],
];

const ATLAS_CHARS = [...new Set(TOKENS.flat().join(""))].sort();

// Tamaño de celda equivalente a Consolas Bold en pygame (9 -> 5x9 píxeles).
function cellSize(charSize) {
  const size = Math.max(8, Math.round(charSize));
  return { w: Math.round(size * 0.55), h: Math.max(1, Math.round(size * 0.95)) };
}
