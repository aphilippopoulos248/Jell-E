/*
 * The tray icon: a little blue jelly with two eyes, drawn in code so the
 * project needs no image files.
 */
'use strict';

const { nativeImage } = require('electron');

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);

const TOP = [0.55, 0.88, 1.0];     // light cyan at the top...
const BOTTOM = [0.04, 0.3, 0.95];  // ...deep blue at the bottom
const RIM = [0.02, 0.1, 0.5];      // dark edge, so it reads on a light taskbar
const INK = [0.02, 0.03, 0.2];

/** One size of the icon as raw premultiplied BGRA pixels. */
function draw(size) {
  const buf = Buffer.alloc(size * size * 4);
  const c = size / 2;
  const R = size * 0.46;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const px = x + 0.5 - c;
      const py = y + 0.5 - c; // +y is down

      // body: a slightly squat circle (distance in pixels, roughly)
      const d = Math.hypot(px / 1.04, (py - 0.03 * R) / 0.94) - R;
      const a = clamp(0.5 - d, 0, 1);
      if (a <= 0) continue;

      let col = mix(TOP, BOTTOM, clamp((py / R + 1) / 2, 0, 1));
      col = mix(col, RIM, 0.75 * clamp((d + 1.6) / 1.6, 0, 1));

      // glossy highlight, upper left
      const hx = (px + 0.4 * R) / (0.26 * R);
      const hy = (py + 0.42 * R) / (0.15 * R);
      col = mix(col, [1, 1, 1], 0.9 * clamp(1.2 - Math.hypot(hx, hy), 0, 1));

      // eyes
      for (const s of [-1, 1]) {
        const ex = (px - s * 0.34 * R) / (0.13 * R);
        const ey = (py - 0.08 * R) / (0.19 * R);
        const e = clamp(0.5 - (Math.hypot(ex, ey) - 1) * 0.13 * R, 0, 1);
        col = mix(col, INK, e);
      }

      const i = (y * size + x) * 4;
      buf[i] = Math.round(col[2] * a * 255);
      buf[i + 1] = Math.round(col[1] * a * 255);
      buf[i + 2] = Math.round(col[0] * a * 255);
      buf[i + 3] = Math.round(a * 255);
    }
  }
  return buf;
}

/** The tray icon at every common display scaling. */
function trayIcon() {
  const image = nativeImage.createEmpty();
  for (const scaleFactor of [1, 1.25, 1.5, 2]) {
    const size = Math.round(16 * scaleFactor);
    image.addRepresentation({ scaleFactor, width: size, height: size, buffer: draw(size) });
  }
  return image;
}

module.exports = { trayIcon, draw };
