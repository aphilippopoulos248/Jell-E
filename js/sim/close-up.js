/*
 * Zooming in (desktop pet): asked to zoom (the Zoom tool, desktop/zoom.js),
 * Jell-E comes up close to the screen. It glides to the middle of the screen
 * and grows big as it goes, as if it were coming right up to the glass, and
 * stays there until it's asked to zoom out (or back): then it shrinks back
 * to its usual size and goes back to its spot.
 *
 * It's a close-up, like a camera closing in on it: Jell-E moves and wobbles
 * in world units just as always, and the renderer draws all of it (body,
 * face, droplets, glow and shadow) `scale` times as big around its middle,
 * `pivot` (js/render/renderer.js; uCloseUp in js/shaders/jelly.js). What
 * goes by how big it looks on the screen asks here: its canvas, the speech
 * bubble and caption beside it, and whether the cursor is on it (bounds,
 * magnify, unmagnify).
 *
 * How close up it is (`level`, 0 its usual size .. 1 close up) is a spring,
 * so it eases in and out and ends with a little jelly boing. Zooming in, it
 * grows as it nears the middle, so it's never too big for where it is on the
 * way; zooming out, it shrinks first and heads home as it does (where it
 * heads is js/sim/travel.js's business: it asks hold()). To use the computer
 * it shrinks back to its usual size (its buds go out at theirs), and once
 * the job is done it comes back up close.
 */
(function (J) {
  'use strict';

  const { lerp, smoothstep, approach } = J.math;

  const MIN_TRIP = 0.3;  // world units: closer to the middle than this, it grows as if it set off from this far
  const EASE = 5;        // per second: how quickly it goes from one mind to the other (softens the start)
  const PIVOT_FOLLOW = 3; // per second (see _pivot)
  const HOLD = [0.25, 0.95]; // shrinking, it starts to head off once its level is below 0.95, and is free to go by 0.25

  class CloseUp {
    /** `cfg` is config.closeUp. */
    constructor(cfg) {
      this.cfg = cfg;
      this.on = false;      // zoomed in (until it's zoomed out)
      this.wanted = false;  // ...and nothing else to do: it's up close (or on its way)
      this.from = MIN_TRIP; // how far from the middle it set off, on its way in
      this.target = 0;      // how close up it wants to be (0..1)...
      this.goal = 0;        // ...eased...
      this.level = 0;       // ...and how close up it is: a spring that follows it (it overshoots a touch)
      this.vel = 0;
      this.scale = 1;       // how much bigger it's drawn
      this.pivot = { x: 0, y: 0 }; // ...around here (world units): its middle
      this.offX = null;     // (see _pivot)
      this.offY = 0;
      this.arrived = false; // it has come up close (onArrive has been called)
      this.view = { x: 0, y: 0, scale: 1 }; // for the renderer (js/main.js)
      this.onArrive = null; // called as it gets up close, for a happy wiggle
    }

    /** Zoom in (true) or out (false). Going somewhere else (js/sim/travel.js) zooms it out too. */
    set(on) {
      this.on = !!on;
    }

    /** Drawn bigger than usual (or, settling back, a hair smaller)? */
    get active() {
      return this.level !== 0;
    }

    /** Still zooming in or out (rather than settled up close, or at its usual size)? */
    get busy() {
      return Math.abs(this.target - this.goal) > 1e-3 || Math.abs(this.goal - this.level) > 1e-3 || Math.abs(this.vel) > 1e-3;
    }

    /** About its usual size, so its buds can go out (they're drawn at their usual size once they're away). */
    get small() {
      return Math.abs(this.level) < 0.03;
    }

    /**
     * Where Jell-E heads for (`goal`, { x, y }), with `middle` the middle of
     * the screen: while it's still big, it holds back there (where it got
     * big), shrinking, before it sets off. (Zoomed in, the middle is where
     * it's heading anyway.)
     */
    hold(goal, middle) {
      const k = smoothstep(HOLD[0], HOLD[1], this.level);
      if (k <= 0) return goal;
      return { x: lerp(goal.x, middle.x, k), y: lerp(goal.y, middle.y, k) };
    }

    /**
     * Moves the zoom on by `dt` seconds, for creature `cr`. `free`: nothing
     * else to do (not using the computer, no buds out, not off to another
     * screen); `lead` is where it's heading right now, `middle` the middle
     * of the screen (js/sim/travel.js).
     */
    update(dt, cr, { free, lead, middle }) {
      const c = this.cfg;
      // Up close, or on its way: it grows as it nears the middle.
      const wanted = this.on && free;
      const d = Math.hypot(lead.x - middle.x, lead.y - middle.y);
      if (wanted && !this.wanted) this.from = Math.max(d, MIN_TRIP); // (setting off from here)
      if (!wanted) this.arrived = false;
      this.wanted = wanted;
      if (wanted) this.from = Math.max(this.from, d);
      this.target = wanted ? smoothstep(0, 1, 1 - d / this.from) : 0;

      this.goal = approach(this.goal, this.target, EASE, dt);
      this.vel += ((this.goal - this.level) * c.stiffness - this.vel * c.damping) * dt;
      this.level += this.vel * dt;
      if (!wanted && Math.abs(this.level) < 1e-4 && Math.abs(this.vel) < 1e-3) this.level = this.vel = this.goal = 0;
      this.scale = Math.pow(c.scale, this.level); // (each bit closer looks as much bigger as the last)

      if (wanted && !this.arrived && this.level > 0.9) {
        this.arrived = true;
        if (this.onArrive) this.onArrive();
      }

      this._pivot(dt, cr);
      this.view.x = this.pivot.x;
      this.view.y = this.pivot.y;
      this.view.scale = this.scale;
    }

    /** Where (x, y) in world units shows up on the screen: further out from the middle of it (`out` gets the answer). */
    magnify(x, y, out = {}) {
      out.x = this.active ? this.pivot.x + (x - this.pivot.x) * this.scale : x;
      out.y = this.active ? this.pivot.y + (y - this.pivot.y) * this.scale : y;
      return out;
    }

    /** The other way: what of Jell-E is at (x, y) on the screen, in world units (where the cursor is on it, say). */
    unmagnify(x, y, out = {}) {
      out.x = this.active ? this.pivot.x + (x - this.pivot.x) / this.scale : x;
      out.y = this.active ? this.pivot.y + (y - this.pivot.y) / this.scale : y;
      return out;
    }

    /** A box [x0, y0, x1, y1] around something of Jell-E's, made the size it shows up on the screen (in place). */
    bounds(b) {
      if (!this.active) return b;
      const { x, y } = this.pivot;
      const s = this.scale;
      b[0] = x + (b[0] - x) * s;
      b[1] = y + (b[1] - y) * s;
      b[2] = x + (b[2] - x) * s;
      b[3] = y + (b[3] - y) * s;
      return b;
    }

    /**
     * Its middle, to grow around. The middle of its silhouette (cr.cx,
     * cr.cy), which it's placed by, is found on a grid and so jitters a
     * hair as it wobbles: drawn 3 times bigger, the whole of it would shake.
     * So this is the middle of its spheres, weighted by their size, which
     * moves smoothly with it, plus how far that is from the silhouette's
     * middle (smoothed: that only changes with its shape).
     */
    _pivot(dt, cr) {
      let sx = 0, sy = 0, sw = 0;
      for (let i = 0; i < cr.count; i++) {
        const w = cr.radius[i] * cr.radius[i];
        sx += cr.x[i] * w;
        sy += cr.y[i] * w;
        sw += w;
      }
      for (const L of cr.lobes) {
        const w = L.r * L.r;
        sx += L.x * w;
        sy += L.y * w;
        sw += w;
      }
      sx /= sw;
      sy /= sw;
      if (this.offX === null) {
        this.offX = cr.cx - sx;
        this.offY = cr.cy - sy;
      }
      this.offX = approach(this.offX, cr.cx - sx, PIVOT_FOLLOW, dt);
      this.offY = approach(this.offY, cr.cy - sy, PIVOT_FOLLOW, dt);
      this.pivot.x = sx + this.offX;
      this.pivot.y = sy + this.offY;
    }
  }

  J.CloseUp = CloseUp;
})(window.JellE = window.JellE || {});
