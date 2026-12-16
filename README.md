# Serpentine

**[Play in your browser](https://schani.github.io/serpentine/)**

Shoot glass marbles into a moving chain. Match three to shatter them, then slip a shot through the gap before it closes. Play nine levels each in Sun Temple and Glacier Cathedral.

![A shot in flight in Sun Temple](gameplay.webp)

Move the mouse to aim, click to shoot, and press **X** to swap. **Esc** pauses and releases the mouse. On touchscreens, drag to aim, release to shoot, and tap the hearts to pause.

## Run locally

With Node.js 22.12+ installed, run `npm ci` and `npm run dev`.

Append `?perf` to the URL to see p99 frame times during blasts and cascades. Sampling ends two seconds after the last blast or cascade.

`npm run build` creates a static site in `dist/`. For a single offline file, run `npm run build:standalone` and open `standalone/index.html`.
