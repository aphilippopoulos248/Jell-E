/*
 * Tracks the mouse / touch position in world units
 * (1.0 = canvas height, origin at the canvas centre, +y up).
 *
 * Positions are measured against the canvas's actual on-screen box rather
 * than window.innerWidth/innerHeight, which can disagree with it (mobile URL
 * bars, zoom, some embedded views).
 */
(function (J) {
  'use strict';

  class Pointer {
    constructor(canvas) {
      this.canvas = canvas;
      this.x = 0;
      this.y = 0;
      this.hasMoved = false;   // false until the user first moves the mouse
      this.onTap = null;       // (x, y) => void

      window.addEventListener('pointermove', (e) => this._update(e), { passive: true });
      window.addEventListener('pointerdown', (e) => {
        this._update(e);
        if (this.onTap) this.onTap(this.x, this.y);
      });
    }

    _update(e) {
      const r = this.canvas.getBoundingClientRect();
      if (!r.height) return;
      this.x = (e.clientX - r.left - r.width * 0.5) / r.height;
      this.y = (r.top + r.height * 0.5 - e.clientY) / r.height;
      this.hasMoved = true;
    }
  }

  J.Pointer = Pointer;
})(window.JellE = window.JellE || {});
