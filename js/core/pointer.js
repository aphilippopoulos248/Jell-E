/*
 * Tracks the mouse / touch position in world units
 * (1.0 = canvas height / zoom, origin at the canvas centre, +y up; the desktop
 * pet measures against the whole window instead, see `box`).
 *
 * Positions are measured against the canvas's actual on-screen box rather
 * than window.innerWidth/innerHeight, which can disagree with it (mobile URL
 * bars, zoom, some embedded views).
 *
 * The desktop pet's window never sees the mouse (clicks go straight through
 * it), so there main.js feeds in the cursor position itself via setClient().
 */
(function (J) {
  'use strict';

  class Pointer {
    constructor(canvas) {
      this.box = canvas;       // the element whose box defines world coordinates
      this.x = 0;
      this.y = 0;
      this.zoom = 1;           // world units per canvas height (the desktop pet draws Jell-E smaller)
      this.hasMoved = false;   // false until the user first moves the mouse
      this.onTap = null;       // (x, y) => void

      window.addEventListener('pointermove', (e) => this.setClient(e.clientX, e.clientY), { passive: true });
      window.addEventListener('pointerdown', (e) => {
        this.setClient(e.clientX, e.clientY);
        if (e.button === 0 && this.onTap) this.onTap(this.x, this.y); // (not right-clicks)
      });
    }

    /** Moves the pointer to a position in CSS pixels from the page's top-left corner. */
    setClient(clientX, clientY) {
      const r = this.box.getBoundingClientRect();
      if (!r.height) return;
      this.x = ((clientX - r.left - r.width * 0.5) / r.height) * this.zoom;
      this.y = ((r.top + r.height * 0.5 - clientY) / r.height) * this.zoom;
      this.hasMoved = true;
    }
  }

  J.Pointer = Pointer;
})(window.JellE = window.JellE || {});
