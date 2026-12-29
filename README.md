# Ramo de tulipanes en ASCII, en vivo

Página web que dibuja un ramo con letras directamente en el navegador (sin video ni imágenes
pregrabadas): al tocar, una terminal escribe unas líneas, las letras vuelan y forman el ramo, y
este queda vivo en un ciclo de 12 segundos.

## Créditos

- **Ramo ASCII original: [diamondart.dev](https://diamondart.dev).** Esta página es una adaptación
  a JavaScript de su programa en Python: geometría, cámara, colores, sombreado y tabla de
  caracteres.
- Tipografía [Inconsolata](https://github.com/googlefonts/Inconsolata), licencia SIL OFL
  (ver `fuentes/LICENCIA-OFL.txt`).

## Personalizar

Edita `config.js` (está comentado en español): textos, mensaje, tiempos, colores, gotas de rocío,
giro, posición de los tulipanes y tamaño de letra.

## Música

La página reproduce el archivo indicado en `CANCION`. Si no existe, funciona en silencio.
Para pruebas en tu computadora (127.0.0.1 o localhost) se usa `CANCION_LOCAL`, que la página
publicada ignora.

Publica solo música que tengas derecho a compartir (propia, CC0 o CC BY con su atribución, por
ejemplo de [incompetech.com](https://incompetech.com) o
[freemusicarchive.org](https://freemusicarchive.org); revisa la licencia de cada pista).
`cancion.mp3` está en `.gitignore` para que no se suba por accidente. Para publicar otra canción:

1. Copia el archivo a esta carpeta, por ejemplo como `musica.mp3`.
2. En `config.js` pon `CANCION: "musica.mp3"`.
3. `git add musica.mp3 config.js`, luego `git commit -m "Agregar música"` y `git push`.

## Probar en la computadora

No abras `index.html` con doble clic (el navegador bloquea parte del programa). En esta carpeta:

```
python -m http.server 8000 --bind 127.0.0.1
```

y abre <http://127.0.0.1:8000>.

## Publicar en GitHub Pages

1. En <https://github.com/new> crea un repositorio **público**, sin README ni otros archivos.
2. En esta carpeta: `git remote add origin https://github.com/USUARIO/REPO.git` y
   `git push -u origin main`.
3. En el repositorio: **Settings → Pages → Build and deployment**. En *Source* elige
   **Deploy from a branch**, rama `main`, carpeta `/ (root)`, y pulsa **Save**.
4. Espera 1–2 minutos. El enlace será `https://USUARIO.github.io/REPO/`.

Para cambiar algo después: edita, `git commit -am "Cambios"`, `git push`. Los cambios pueden
tardar hasta 10 minutos en verse.

## Probar antes de enviarlo

Usa el enlace publicado, en un Android con Chrome y en un iPhone con Safari:

- [ ] Aparece la pantalla oscura con `[toca para ejecutar]`.
- [ ] Al tocar, se escribe la terminal; a los 3 s vuelan las letras y a los 8 s está el ramo.
- [ ] La música suena desde el toque (si publicaste una) y el botón de arriba la silencia.
- [ ] El ramo se balancea, caen pétalos y se mueve la luz, sin tirones.
- [ ] A los 12 s se escribe el mensaje, sin tapar las flores.
- [ ] Salir a otra app y volver no rompe la animación.
- [ ] Ábrelo también desde la app por la que lo enviarás (WhatsApp, Instagram…). Si su navegador
      interno falla, pide que lo abran en Chrome o Safari.

## Cómo funciona

`js/geometria.js` calcula el ramo una sola vez (en un Web Worker). `js/pintor.js` usa la GPU
(WebGL2 sobre `<canvas>`) para mover, proyectar, sombrear y elegir la letra de cada celda en cada
cuadro, a 30 fps. Requiere Chrome para Android actual o Safari de iOS 15 o posterior.
