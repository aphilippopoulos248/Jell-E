/*
 * Little jelly droplets that splash off the tail when the creature moves fast
 * (and off the head when you click).
 *
 * In the shader the droplets are smooth-blended into the body, so a droplet
 * that has just left stays attached by a stretchy strand that pinches off as
 * it flies away. Droplets that stay close are pulled back and re-absorbed;
 * the rest drift, slow down and evaporate.
 *
 * A droplet never just vanishes: one that's re-absorbed, or that has to make
 * room for a new one, first shrinks away to nothing (SHRINK_TIME).
 */
(function (J) {
  'use strict';

  const SHRINK_TIME = 0.2; // seconds for a droplet that's going away early to shrink to nothing

  const { clamp, rand, smoothstep } = J.math;

  class Droplets {
    constructor(cfg) {
      this.cfg = cfg;
      const m = (this.max = cfg.max);
      this.x = new Float32Array(m);
      this.y = new Float32Array(m);
      this.vx = new Float32Array(m);
      this.vy = new Float32Array(m);
      this.r = new Float32Array(m);
      this.age = new Float32Array(m);
      this.life = new Float32Array(m);
      this.alive = new Uint8Array(m);
      this.shrink = new Float32Array(m); // 1 = full size; counts down to 0 once it's going away
      this.going = new Uint8Array(m);    // 1 = shrinking away
      this.carry = 0;
      // How many it throws, 0..1 of the usual. (Desktop pet, zoomed in: drawn
      // bigger, they'd fly across the screen, so it throws fewer, and none
      // while it zooms: js/main.js.)
      this.rate = 1;
    }

    spawn(x, y, vx, vy, r, life) {
      let slot = -1;
      let oldest = -1;
      let oldestAge = 0.5; // only make room by retiring drops at least half way through their life
      for (let i = 0; i < this.max; i++) {
        if (!this.alive[i]) { slot = i; break; }
        if (this.going[i]) continue;
        const a = this.age[i] / this.life[i];
        if (a > oldestAge) { oldestAge = a; oldest = i; }
      }
      if (slot < 0) {
        // All in use: rather than make a drop vanish, skip this one and let
        // the oldest shrink away to free up its slot.
        if (oldest >= 0) this.going[oldest] = 1;
        return;
      }

      this.x[slot] = x;
      this.y[slot] = y;
      this.vx[slot] = vx;
      this.vy[slot] = vy;
      this.r[slot] = r;
      this.age[slot] = 0;
      this.life[slot] = life;
      this.alive[slot] = 1;
      this.shrink[slot] = 1;
      this.going[slot] = 0;
    }

    _randomSize() {
      const c = this.cfg;
      return c.sizeMin + (c.sizeMax - c.sizeMin) * Math.pow(Math.random(), 1.8);
    }

    /** Throws a drop off one of the last few nodes of the tail. */
    _fromTail(cr) {
      const c = this.cfg;
      const n = cr.count;
      const j = n - 1 - Math.floor(Math.random() * 3);

      // "back" points from the node in front toward this node (out of the tail).
      let bx = cr.x[j] - cr.x[j - 1];
      let by = cr.y[j] - cr.y[j - 1];
      const bl = Math.hypot(bx, by) || 1;
      bx /= bl;
      by /= bl;
      const side = Math.random() < 0.5 ? -1 : 1;
      const spread = rand(0.2, 1.0);
      let dx = bx * (1 - spread * 0.6) - by * side * spread;
      let dy = by * (1 - spread * 0.6) + bx * side * spread;
      const dl = Math.hypot(dx, dy) || 1;
      dx /= dl;
      dy /= dl;

      // Drops keep a good part of the tail's momentum, so they peel away
      // slowly and stay tied to it by a stretchy strand for a moment.
      const size = this._randomSize();
      const reach = cr.radius[j] - size * 0.5;
      const kick = rand(0.05, 0.26);
      this.spawn(
        cr.x[j] + dx * reach,
        cr.y[j] + dy * reach,
        cr.vx[j] * 0.45 + dx * kick,
        cr.vy[j] * 0.45 + dy * kick,
        size,
        rand(c.lifeMin, c.lifeMax)
      );
    }

    /** Moves every drop by (dx, dy) (they come along when the blob is moved: Creature#shift). */
    shift(dx, dy) {
      for (let i = 0; i < this.max; i++) {
        this.x[i] += dx;
        this.y[i] += dy;
      }
    }

    /** Burst of drops from all around the blob (on click). */
    splash(cr, count) {
      const c = this.cfg;
      count = Math.round(count * this.rate);
      const j = cr.count >> 1; // the middle of the body
      for (let k = 0; k < count; k++) {
        const a = rand(0, Math.PI * 2);
        const dx = Math.cos(a);
        const dy = Math.sin(a);
        const size = this._randomSize() * 1.15;
        const reach = cr.radius[j] * 0.85;
        const kick = rand(0.3, 0.75);
        this.spawn(
          cr.x[j] + dx * reach,
          cr.y[j] + dy * reach,
          cr.vx[j] * 0.3 + dx * kick,
          cr.vy[j] * 0.3 + dy * kick,
          size,
          rand(c.lifeMin, c.lifeMax)
        );
      }
    }

    update(dt, cr) {
      const c = this.cfg;

      // Emit from the tail in proportion to how fast it is moving.
      const tailSpeed = (cr.speed[cr.count - 1] + cr.speed[cr.count - 2]) * 0.5;
      this.carry += clamp((tailSpeed - c.emitSpeed) * c.emitRate, 0, c.maxRate) * this.rate * dt;
      while (this.carry >= 1) {
        this.carry -= 1;
        this._fromTail(cr);
      }

      const drag = Math.exp(-c.drag * dt);
      for (let i = 0; i < this.max; i++) {
        if (!this.alive[i]) continue;

        this.age[i] += dt;
        if (this.going[i]) this.shrink[i] -= dt / SHRINK_TIME;
        if (this.age[i] >= this.life[i] || this.shrink[i] <= 0) {
          this.alive[i] = 0;
          continue;
        }

        // Closest point of the body surface.
        let best = Infinity;
        let bj = 0;
        for (let j = 0; j < cr.count; j++) {
          const d = Math.hypot(this.x[i] - cr.x[j], this.y[i] - cr.y[j]) - cr.radius[j];
          if (d < best) { best = d; bj = j; }
        }

        // Cohesion: drops near the body get sucked back in.
        if (best < c.cohesionRange && this.age[i] > 0.12) {
          const ax = cr.x[bj] - this.x[i];
          const ay = cr.y[bj] - this.y[i];
          const al = Math.hypot(ax, ay) || 1;
          const pull = c.cohesion * (1 - best / c.cohesionRange);
          this.vx[i] += (ax / al) * pull * dt;
          this.vy[i] += (ay / al) * pull * dt;
        }
        if (best < -this.r[i] * 0.6 && this.age[i] > 0.25) {
          this.going[i] = 1; // re-absorbed: melts into the body
        }

        this.vy[i] -= c.gravity * dt;
        this.vx[i] *= drag;
        this.vy[i] *= drag;
        this.x[i] += this.vx[i] * dt;
        this.y[i] += this.vy[i] * dt;
      }
    }

    /**
     * Writes live drops into `out` as vec4s (x, y, radius, blend radius),
     * from slot `start` on and stopping before slot `limit`, and returns the
     * next free slot (with the defaults: how many were written).
     */
    pack(out, start = 0, limit = start + this.max) {
      let k = start;
      for (let i = 0; i < this.max && k < limit; i++) {
        if (!this.alive[i]) continue;
        const a = this.age[i] / this.life[i];
        const grow = Math.min(1, this.age[i] / 0.06);
        const fade = 1 - smoothstep(0.6, 1.0, a);       // evaporate at the end
        const away = smoothstep(0, 1, this.shrink[i]);   // shrinking away early
        const r = this.r[i] * fade * away * (0.5 + 0.5 * grow);
        if (r < 0.0012) continue;
        out[k * 4] = this.x[i];
        out[k * 4 + 1] = this.y[i];
        out[k * 4 + 2] = r;
        out[k * 4 + 3] = Math.max(clamp(r * 4.0, 0.014, 0.06) * away, 1e-4); // how gooey the strand is
        k++;
      }
      return k;
    }
  }

  J.Droplets = Droplets;
})(window.JellE = window.JellE || {});
