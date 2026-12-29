// Ajustes del ramo. Cambia un valor, guarda y recarga la página.
const CONFIG = {
  // ---------- Textos ----------
  // Texto de la pantalla inicial.
  TEXTO_TOCAR: "[toca para ejecutar]",
  // Líneas que se escriben como en una terminal antes de formar el ramo.
  LINEAS_TERMINAL: [
    "$ python flores.py",
    "import bouquet",
    "bouquet.plant(tulips=12)",
    "bouquet.wrap(paper, ribbon)",
    "bouquet.bloom()",
  ],
  // Mensaje que aparece letra por letra debajo del ramo.
  MENSAJE: "Te amo",
  // Texto de la esquina inferior izquierda. Déjalo en "" para quitarlo.
  // Los contadores (tulips, bloom, letters) se muestran siempre.
  TEXTO_ESQUINA: "diamondart.dev",

  // ---------- Música ----------
  // Archivo de la canción (en la misma carpeta que index.html).
  // Si el archivo no existe, la página funciona sin sonido.
  CANCION: "musica.mp3",
  // Canción solo para pruebas en tu computadora (127.0.0.1 o localhost).
  // La página publicada no la usa.
  CANCION_LOCAL: "",

  // ---------- Tiempos, en segundos contados desde el toque ----------
  INICIO_CANCION: 0,   // cuándo empieza la canción
  TERMINAL: 5,         // cuánto dura la escritura tipo terminal
  FORMAR: 10,           // cuánto tardan las letras en formar el ramo
  MENSAJE_EN: 12,      // cuándo empieza a escribirse el mensaje
  CICLO: 12,           // duración del ciclo del ramo vivo (se repite sin saltos)
  LETRAS_POR_SEGUNDO: 8, // velocidad de escritura del mensaje

  // ---------- Ramo ----------
  PETAL_PINK: [230, 40, 60], // color principal de los tulipanes (rojo, verde, azul: 0-255)
  PETAL_DEEP: [150, 0, 30],   // color profundo del centro de los pétalos
  DEW_PER_PETAL: 3,            // gotas de rocío por pétalo exterior
  TURN_ANGLE: -22.77,          // giro del ramo respecto a la cámara, en grados
  // Posición [x, z] de cada tulipán visto desde arriba. Puedes quitar o agregar.
  TULIPS: [
    [0.05, -1.05], [-1.00, -0.85], [0.98, -0.72], [-1.60, -0.15], [1.55, -0.15], [-0.52, -0.20],
    [0.55, -0.15], [-1.12, 0.62], [1.08, 0.66], [0.08, 0.62], [-0.45, 1.25], [0.62, 1.30],
  ],
  // Tamaño de las letras (mínimo 8). Más grande = menos letras y más fluido en celulares lentos.
  CHAR_SIZE: 9,
};
