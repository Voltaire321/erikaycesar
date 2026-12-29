// La experiencia: toque, terminal, vuelo de letras, ramo vivo, mensaje y música.
(() => {
  const C = CONFIG;
  const $ = (id) => document.getElementById(id);
  const canvas = $("lienzo"), stage = $("escena"), terminal = $("terminal"), corner = $("esquina");
  const message = $("mensaje"), startButton = $("inicio"), muteButton = $("silencio"), audio = $("cancion");
  const nextFrame = () => new Promise(requestAnimationFrame);
  const FPS = 30;
  const isLocal = ["localhost", "127.0.0.1"].includes(location.hostname);
  const song = (isLocal && C.CANCION_LOCAL) || C.CANCION;

  let painter = null, ready = false, failed = false;
  let startTime = null, pausedTotal = 0, hiddenAt = null;
  let flightStart = null, nextDraw = 0, lastCount = 0, lastPhase = 0;
  let songStarted = false;

  // ---------- preparación (ocurre mientras se ve la pantalla inicial) ----------
  function buildGeometry() {
    return new Promise((resolve, reject) => {
      const worker = new Worker("js/trabajador.js");
      worker.onmessage = ({ data }) => { worker.terminate(); resolve(data); };
      worker.onerror = (e) => { worker.terminate(); reject(new Error(e.message)); };
      worker.postMessage(C);
    });
  }

  async function prepare() {
    ready = false;
    const fonts = [document.fonts.load("700 10px Inconsolata"), document.fonts.load("400 26px Inconsolata")];
    const [geometry] = await Promise.all([buildGeometry(), ...fonts]);
    painter = new Pintor(canvas, C);
    layout();
    painter.clear();
    painter.loadGeometry(geometry);
    await painter.cull(nextFrame);
    painter.compute(0);
    const grid = painter.readGrid();
    painter.letters = painter.countLetters(grid);
    painter.prepareFlight(grid, C.FORMAR);
    ready = true;
  }

  function fail(error) {
    console.error(error);
    failed = true;
    startButton.hidden = false;
    $("inicio-texto").textContent = "No se pudo dibujar el ramo. Abre el enlace en Chrome o Safari actualizado.";
  }

  // ---------- encuadre ----------
  function layout() {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    const scale = Math.min(w / STAGE_W, h / STAGE_H);
    stage.style.transform = `translate(${(w - STAGE_W * scale) / 2}px, ${(h - STAGE_H * scale) / 2}px) scale(${scale})`;
    if (!painter) return;
    painter.resize(w, h);
    if (ready) {
      painter.compute(lastPhase);
      nextDraw = 0;
    }
  }

  // ---------- textos ----------
  const setText = (el, text) => { if (el.textContent !== text) el.textContent = text; };

  function typeTerminal(t, waiting) {
    const full = C.LINEAS_TERMINAL.join("\n");
    const speed = full.length / Math.max(0.1, C.TERMINAL - 0.5);
    let text = full.slice(0, Math.floor(t * speed));
    if (waiting) text = `${full}\ncompilando${".".repeat(1 + (Math.floor(t * 3) % 3))}`;
    setText(terminal, text + (Math.floor(t * 2.5) % 2 ? " " : "█"));
  }

  function updateCorner(letters) {
    const bloom = `${Math.round(painter.bloom * 100)}%`.padStart(4);
    const lines = [`tulips ${C.TULIPS.length}   bloom ${bloom}`, `letters ${letters.toLocaleString("en-US")}`];
    if (C.TEXTO_ESQUINA) lines.unshift(C.TEXTO_ESQUINA);
    const key = lines.join("\n");
    if (corner.dataset.text === key) return;
    corner.dataset.text = key;
    corner.style.top = `${STAGE_H - 56 - 38 * lines.length}px`;
    corner.textContent = "";
    lines.forEach((line, i) => {
      const span = document.createElement("span");
      span.textContent = line;
      if (C.TEXTO_ESQUINA && i === 0) span.className = "nombre";
      corner.append(span, i < lines.length - 1 ? "\n" : "");
    });
  }

  // Coloca el mensaje debajo del ramo, sin chocar con el texto de la esquina.
  function placeMessage() {
    message.textContent = "";
    for (const ch of Array.from(C.MENSAJE)) {
      const span = document.createElement("span");
      span.textContent = ch;
      message.append(span);
    }
    const left = 56 + corner.offsetWidth + 40;
    message.style.fontSize = "84px";
    message.style.whiteSpace = "pre";
    const short = message.scrollWidth <= 2 * (540 - left);
    message.style.whiteSpace = "pre-wrap";
    message.style.left = short ? `${left}px` : `${left - 16}px`;
    message.style.width = short ? `${2 * (540 - left)}px` : `${STAGE_W - left - 8}px`;
    for (let size = 84; size > 36 && message.scrollHeight > message.clientHeight; size -= 4)
      message.style.fontSize = `${size - 4}px`;
    message.dataset.placed = "1";
  }

  function typeMessage(t) {
    if (!message.dataset.placed) placeMessage();
    const count = Math.floor(t * C.LETRAS_POR_SEGUNDO) + 1;
    Array.from(message.children).forEach((span, i) => span.classList.toggle("visible", i < count));
  }

  // ---------- música ----------
  function playSong() {
    songStarted = true;
    audio.play().catch(() => {});
  }

  function setupSong() {
    if (!song) return;
    audio.addEventListener("error", () => { muteButton.hidden = true; audio.dataset.missing = "1"; });
    audio.src = song;
  }

  muteButton.addEventListener("click", () => {
    audio.muted = !audio.muted;
    muteButton.setAttribute("aria-pressed", String(audio.muted));
    muteButton.setAttribute("aria-label", audio.muted ? "Activar música" : "Silenciar música");
  });

  // ---------- línea de tiempo ----------
  function frame(now) {
    requestAnimationFrame(frame);
    if (startTime === null) return;
    const t = (now - startTime - pausedTotal) / 1000;
    if (!songStarted && t >= C.INICIO_CANCION && song) playSong();

    if (flightStart === null) {
      typeTerminal(Math.max(0, t), t >= C.TERMINAL && !ready);
      if (!ready || t < C.TERMINAL) return;
      flightStart = t;
      terminal.classList.add("fuera");
      corner.classList.add("visible");
    }
    if (!ready) return;

    const elapsed = t - flightStart;
    if (elapsed < C.FORMAR) {
      const letters = painter.drawFlight(elapsed);
      updateCorner(Math.min(letters, painter.letters));
    } else if (now >= nextDraw - 4) {
      // Reloj acumulado: mantiene 30 fps aunque los cuadros del navegador lleguen con variaciones.
      nextDraw = Math.max(nextDraw + 1000 / FPS, now + 1000 / FPS / 2);
      lastPhase = TAU * (((elapsed - C.FORMAR) / C.CICLO) % 1);
      painter.drawLive(lastPhase);
      if (now - lastCount > 200) {
        lastCount = now;
        painter.updateLetters();
      }
      updateCorner(painter.letters);
    }

    // Si la preparación tardó, el mensaje se retrasa lo mismo que el ramo.
    const messageStart = C.MENSAJE_EN + Math.max(0, flightStart - C.TERMINAL);
    if (t >= messageStart) typeMessage(t - messageStart);
  }

  function start() {
    if (startTime !== null || failed) return;
    startTime = performance.now();
    startButton.hidden = true;
    if (song && !audio.dataset.missing) {
      muteButton.hidden = false;
      if (C.INICIO_CANCION <= 0) playSong();
      else audio.play().then(() => { if (!songStarted) audio.pause(); }).catch(() => {}); // habilita el audio en iPhone
    }
  }

  // ---------- arranque ----------
  $("inicio-texto").textContent = C.TEXTO_TOCAR;
  startButton.addEventListener("click", start);
  document.addEventListener("visibilitychange", () => {
    if (startTime === null) return;
    if (document.hidden) {
      hiddenAt = performance.now();
      audio.pause();
    } else if (hiddenAt !== null) {
      pausedTotal += performance.now() - hiddenAt;
      hiddenAt = null;
      if (songStarted) audio.play().catch(() => {});
    }
  });
  window.addEventListener("resize", layout);
  canvas.addEventListener("webglcontextlost", (e) => { e.preventDefault(); ready = false; });
  canvas.addEventListener("webglcontextrestored", () => prepare().catch(fail));

  setupSong();
  layout();
  prepare().catch(fail);
  requestAnimationFrame(frame);
})();
