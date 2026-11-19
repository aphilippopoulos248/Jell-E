/*
 * Desktop pet: the small canvases for buds that are away from Jell-E
 * (js/sim/buds.js). Each is drawn by a Renderer of its own, fitted around
 * that one bud just like Jell-E's own canvas, so a bud across the screen
 * doesn't need a canvas across the screen. (A transparent canvas costs GPU
 * time for every pixel it covers, even empty ones.)
 *
 * A bud away from Jell-E lives on the desktop: it's hidden wherever a window
 * is in front of the desktop, and over an app's icon it shows the desktop
 * (the icon) through itself, from a picture of it the app took.
 *
 * The renderers are kept for reuse and hidden while not needed. Making one
 * compiles the shaders, which takes a moment, so warm() makes the first one
 * ahead of time (when the chat box opens). If a bud can't get a canvas, it's
 * drawn with Jell-E instead (whose canvas then stretches to reach it).
 */
(function (J) {
  'use strict';

  const MAX_VIEWS = 4;
  const PATCH = 0.6; // world units of swirl each one refracts (a bud is small)

  class BudViews {
    /** New canvases go right after `anchor` (Jell-E's own canvas). */
    constructor(cfg, zoom, anchor) {
      this.cfg = cfg;
      this.zoom = zoom;
      this.anchor = anchor;
      this.views = [];     // { canvas, renderer, bud }
      this.broken = false; // no more WebGL contexts to be had
      this.extra = { hide: null, hideCount: 0, backdrop: null, see: 0, clear: 0 }; // (see Renderer#render)
    }

    warm() {
      if (!this.views.length) this._make();
    }

    resize() {
      for (const v of this.views) v.renderer.resize();
    }

    render(time, buds) {
      const far = buds.far();
      for (const v of this.views) {
        if (v.bud && !far.includes(v.bud)) {
          v.bud = null;
          v.canvas.style.display = 'none';
        }
      }
      for (const bud of far) {
        const v = this.views.find((w) => w.bud === bud) || this.views.find((w) => !w.bud) || this._make();
        if (!v) {
          bud.noView = true;
          continue;
        }
        if (v.bud !== bud) {
          v.bud = bud;
          v.renderer.resetSwirl();
          v.canvas.style.display = '';
        }
        // On its way to an icon it's on the desktop: hidden behind windows,
        // and the desktop shows through it. (A bud on a button in an app is
        // in front of them.)
        const extra = this.extra;
        extra.hide = buds.hideData;
        extra.hideCount = bud.onDesktop ? buds.hideCount : 0;
        extra.backdrop = bud.target && bud.target.backdrop;
        extra.see = bud.see;
        extra.clear = bud.clear; // (on a text field: clear, so the text shows through)
        v.renderer.render(time, bud.scene, bud.scene, null, extra);
      }
    }

    _make() {
      if (this.broken || this.views.length >= MAX_VIEWS) return null;
      const canvas = document.createElement('canvas');
      canvas.className = 'bud';
      canvas.setAttribute('aria-hidden', 'true');
      (this.views.length ? this.views[this.views.length - 1].canvas : this.anchor).after(canvas);
      let renderer;
      try {
        renderer = new J.Renderer(canvas, this.cfg, { pet: true, zoom: this.zoom, patch: PATCH });
      } catch (err) {
        console.warn("Jell-E: couldn't make a canvas for a bud:", err);
        canvas.remove();
        this.broken = true;
        return null;
      }
      canvas.style.display = 'none';
      const view = { canvas, renderer, bud: null };
      this.views.push(view);
      return view;
    }
  }

  J.BudViews = BudViews;
})(window.JellE = window.JellE || {});
