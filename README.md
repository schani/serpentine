# Serpentine

**[Play in your browser](https://schani.github.io/serpentine/)**

Shoot glass marbles into a moving chain. Match three to shatter them, then slip a shot through the gap before it closes. Play nine levels each in Sun Temple and Glacier Cathedral.

![A shot in flight in Sun Temple](gameplay.webp)

Move the mouse to aim, click to shoot, and press **X** to swap. **Esc** pauses and releases the mouse. On touchscreens, drag to aim, release to shoot, and tap the hearts to pause.

## Run locally

With Node.js 22.12+ installed, run `npm ci` and `npm run dev`.

HDR starts automatically on supported displays. Press **H** to switch between automatic HDR and SDR. Press **E** or click the sliders to compare effects on a frozen frame. Settings are saved in this browser.

Append `?perf` to see draw calls, triangles, and GPU time for reflections, the board, and postprocessing. Browsers without GPU timers show CPU submission time. The p99 frame time covers blasts and cascades through two seconds after the last one.

`npm run build` creates a static site in `dist/`. For a single offline file, run `npm run build:standalone` and open `standalone/index.html`.
