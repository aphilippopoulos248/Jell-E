/*
 * The blob's soft body.
 *
 *  Core — a short chain of spine nodes.
 *  - Node 0 is the front ("head"). It is pulled toward the cursor by a damped
 *    spring, so it lags, overshoots and wobbles a little like real jelly. It
 *    aims ahead of the cursor by its distance from the blob's visual centre,
 *    so at rest the whole blob is centred on the cursor.
 *  - The faster the head moves, the longer the chain is allowed to be, so the
 *    blob stretches into a teardrop in the direction it travels. The stretch is
 *    itself a bouncy spring: when the blob stops it snaps back and squashes.
 *  - The other nodes use Verlet integration (they keep their momentum) and are
 *    tied together by soft distance constraints plus smoothing, so when the
 *    blob turns its body curves behind the head.
 *
 *  Lobes — soft sub-blobs stuck to the sides and back of the core.
 *  - Each is a separate little mass on an underdamped spring, anchored at a
 *    point along the body. They have inertia, so they trail behind when the
 *    blob moves, slide around when it turns and slosh back and forth when it
 *    stops: that's what makes it move like liquid rather than a rigid ball.
 *  - Their anchor points and sizes slowly drift on their own, so the outline
 *    is lumpy and never stops changing, even at rest.
 */
(function (J) {
  'use strict';

  const STEP = 1 / 120;      // fixed physics step, independent of frame rate
  const MAX_STEPS = 12;

  const { clamp, smooth } = J.math;

  function sampleProfile(profile, t) {
    for (let i = 0; i < profile.length - 1; i++) {
      const [t0, r0] = profile[i];
      const [t1, r1] = profile[i + 1];
      if (t <= t1) return r0 + (r1 - r0) * smooth(clamp((t - t0) / (t1 - t0), 0, 1));
    }
    return profile[profile.length - 1][1];
  }

  class Creature {
    constructor(cfg) {
      this.cfg = cfg;
      const n = (this.count = cfg.segments);

      this.x = new Float32Array(n);
      this.y = new Float32Array(n);
      this.ox = new Float32Array(n);     // previous positions (Verlet)
      this.oy = new Float32Array(n);
      this.vx = new Float32Array(n);     // velocity of each node, world units / s
      this.vy = new Float32Array(n);
      this.speed = new Float32Array(n);
      this.base = new Float32Array(n);   // resting radius
      this.radius = new Float32Array(n); // animated radius sent to the shader

      this.headVx = 0;
      this.headVy = 0;
      this.heading = 0;        // which way the blob faces (radians); turns slowly
      this.svx = 0;            // smoothed velocity of the whole body
      this.svy = 0;
      this.cx = 0;             // visual centre of the whole blob (core + lobes)
      this.cy = 0;
      this.offX = cfg.restLength * 0.5; // smoothed (head - visual centre)
      this.offY = 0;
      this.stretch = 0;        // 0 = relaxed, 1 = fully stretched, < 0 = squashed
      this.stretchVel = 0;
      this.jiggle = 0;
      this.size = 1;           // 1 = whole; smaller while pieces of it are out (js/sim/buds.js)...
      this.sizeTarget = 1;     // ...and this is what it's heading for
      this.morph = null;       // desktop pet: turning into a shape for a moment (js/sim/morph.js)
      this.steady = 0;         // 0..1: how much it keeps facing the way it is instead of turning as it moves (dancing)
      this.spin = 0;           // radians per second it turns round on its own (twirling: js/sim/dance.js)
      this.time = 0;
      this.accumulator = 0;
      this.rest = cfg.restLength / (n - 1);

      for (let i = 0; i < n; i++) {
        this.base[i] = sampleProfile(cfg.profile, i / (n - 1)) * cfg.thickness;
        this.radius[i] = this.base[i];
        this.x[i] = this.ox[i] = cfg.restLength * 0.5 - i * this.rest;
        this.y[i] = this.oy[i] = 0;
      }

      // Each lobe drifts at its own pace so the outline never repeats.
      this.lobes = cfg.lobes.map((l, i) => ({
        t: l.t,
        side: l.side,
        along: l.along,
        size: l.size,
        f1: 0.45 + 0.21 * ((i * 7) % 5),
        f2: 0.83 + 0.17 * ((i * 3) % 4),
        seed: i * 2.39,
        x: 0,
        y: 0,
        vx: 0,
        vy: 0,
        r: l.size * cfg.thickness,
      }));
      this._anchor = { x: 0, y: 0, r: 0 };
      for (const L of this.lobes) {
        this._lobeAnchor(L, this._anchor);
        L.x = L.ax = this._anchor.x;
        L.y = L.ay = this._anchor.y;
      }
      this._updateCenter(1);
    }

    /** Makes the whole body wobble (used for the click splash). */
    poke(strength = 1) {
      this.jiggle = Math.min(1.6, this.jiggle + strength);
      this.stretchVel -= 4 * strength; // a quick squash
      for (const L of this.lobes) {
        const a = Math.random() * Math.PI * 2;
        L.vx += Math.cos(a) * 0.7 * strength;
        L.vy += Math.sin(a) * 0.7 * strength;
      }
      if (this.morph) this.morph.poke(strength); // (a shape it's turned into jiggles too)
    }

    /** Moves the whole blob by (dx, dy) at once, keeping its motion (desktop pet: onto another screen). */
    shift(dx, dy) {
      for (let i = 0; i < this.count; i++) {
        this.x[i] += dx;
        this.y[i] += dy;
        this.ox[i] += dx;
        this.oy[i] += dy;
      }
      for (const L of this.lobes) {
        L.x += dx;
        L.y += dy;
        L.ax += dx;
        L.ay += dy;
      }
      this.cx += dx;
      this.cy += dy;
    }

    update(dt, targetX, targetY) {
      this.accumulator += dt;
      let steps = 0;
      while (this.accumulator >= STEP && steps < MAX_STEPS) {
        this._step(STEP, targetX, targetY);
        this.accumulator -= STEP;
        steps++;
      }
      if (steps === MAX_STEPS) this.accumulator = 0;

      this.time += dt;
      this._animateRadii(dt);
      this._updateCenter(dt);
    }

    /** Where lobe L wants to sit right now (writes x, y and the local core radius into out). */
    _lobeAnchor(L, out) {
      const c = this.cfg;
      const n = this.count;
      const X = this.x, Y = this.y;

      const f = L.t * (n - 1);
      const i0 = Math.min(Math.floor(f), n - 2);
      const k = f - i0;
      const r = this.radius[i0] + (this.radius[i0 + 1] - this.radius[i0]) * k;

      // Lobes live entirely in the blob's slowly turning heading frame, laid
      // out along its current length, rather than on the spine itself: the
      // spine is short at rest and can flip round with the tiniest mouse
      // movement, which made the whole blob spin.
      let mx = 0, my = 0;
      for (let i = 0; i < n; i++) { mx += X[i]; my += Y[i]; }
      mx /= n;
      my /= n;
      const tx = Math.cos(this.heading);
      const ty = Math.sin(this.heading);
      const along0 = (0.5 - L.t) * this.rest * (n - 1);
      const px = mx + tx * along0;
      const py = my + ty * along0;

      // When it moves fast the lobes tuck in toward the axis, so the blob
      // streams into a smooth teardrop; when it stops they spread back out.
      const tuck = 1 - c.lobeTuck * clamp(this.stretch, 0, 1);
      const w = c.lobeWander;
      const side = (L.side + w * Math.sin(this.time * L.f1 + L.seed)) * tuck;
      const along = L.along + w * 0.7 * Math.sin(this.time * L.f2 + L.seed * 1.7);
      out.x = px + (-ty * side + tx * along) * r;
      out.y = py + (tx * side + ty * along) * r;
      out.r = r;
      return out;
    }

    _step(dt, tx, ty) {
      const c = this.cfg;
      const n = this.count;
      const X = this.x, Y = this.y, OX = this.ox, OY = this.oy;

      // ---- head: damped spring toward the cursor -------------------------
      // The head aims at the cursor plus its own offset from the blob's
      // visual centre, so at rest the middle of the blob sits on the cursor,
      // while moving the front leads the way and the body trails behind.
      const gx = tx + this.offX;
      const gy = ty + this.offY;

      this.headVx += ((gx - X[0]) * c.headStiffness - this.headVx * c.headDamping) * dt;
      this.headVy += ((gy - Y[0]) * c.headStiffness - this.headVy * c.headDamping) * dt;
      const sp = Math.hypot(this.headVx, this.headVy);
      if (sp > c.maxHeadSpeed) {
        this.headVx *= c.maxHeadSpeed / sp;
        this.headVy *= c.maxHeadSpeed / sp;
      }
      OX[0] = X[0];
      OY[0] = Y[0];
      X[0] += this.headVx * dt;
      Y[0] += this.headVy * dt;

      // ---- stretch: a bouncy spring driven by how fast the head moves -----
      const want = clamp(Math.hypot(this.headVx, this.headVy) / c.stretchSpeed, 0, 1);
      this.stretchVel += ((want - this.stretch) * c.stretchStiffness - this.stretchVel * c.stretchDamping) * dt;
      this.stretch = clamp(this.stretch + this.stretchVel * dt, -0.4, 1.3);
      const length = Math.max(c.restLength + c.stretchLength * this.stretch, c.restLength * 0.3);
      const rest = (this.rest = length / (n - 1));

      // ---- body: Verlet integration (keeps momentum) ---------------------
      const damp = Math.pow(c.bodyDamping, dt * 60);
      for (let i = 1; i < n; i++) {
        const vx = (X[i] - OX[i]) * damp;
        const vy = (Y[i] - OY[i]) * damp;
        OX[i] = X[i];
        OY[i] = Y[i];
        X[i] += vx;
        Y[i] += vy;
      }

      // ---- constraints ---------------------------------------------------
      for (let it = 0; it < c.iterations; it++) {
        // Soft "rope": each node is pulled toward its rest distance from the
        // node in front of it.
        for (let i = 1; i < n; i++) {
          const dx = X[i] - X[i - 1];
          const dy = Y[i] - Y[i - 1];
          const d = Math.hypot(dx, dy) || 1e-6;
          const len = clamp(d + (rest - d) * c.stiffness, rest * 0.7, rest * c.maxStretch);
          X[i] = X[i - 1] + (dx / d) * len;
          Y[i] = Y[i - 1] + (dy / d) * len;
        }
        // Bending stiffness as Laplacian smoothing: pull every inner node
        // toward the midpoint of its two neighbours. This only ever removes
        // curvature, so it can't amplify a small wiggle at the head into a
        // whip at the tail.
        for (let i = 1; i < n - 1; i++) {
          X[i] += ((X[i - 1] + X[i + 1]) * 0.5 - X[i]) * c.bend;
          Y[i] += ((Y[i - 1] + Y[i + 1]) * 0.5 - Y[i]) * c.bend;
        }
      }

      let bvx = 0, bvy = 0;
      for (let i = 0; i < n; i++) {
        this.vx[i] = (X[i] - OX[i]) / dt;
        this.vy[i] = (Y[i] - OY[i]) / dt;
        this.speed[i] = Math.hypot(this.vx[i], this.vy[i]);
        bvx += this.vx[i];
        bvy += this.vy[i];
      }

      // ---- heading: turns toward the direction of travel, but only when
      // really moving and never faster than turnRate, so it can't spin.
      const kv = 1 - Math.exp(-6 * dt);
      this.svx += (bvx / n - this.svx) * kv;
      this.svy += (bvy / n - this.svy) * kv;
      const travel = Math.hypot(this.svx, this.svy);
      if (travel > c.turnMinSpeed && this.steady < 1) {
        let diff = Math.atan2(this.svy, this.svx) - this.heading;
        diff -= Math.round(diff / (2 * Math.PI)) * 2 * Math.PI; // wrap to [-pi, pi]
        const maxStep = Math.min(c.turnRate, (travel - c.turnMinSpeed) * c.turnGain) * dt * (1 - this.steady);
        this.heading += clamp(diff, -maxStep, maxStep);
      }
      this.heading += this.spin * dt;

      // ---- lobes: masses on springs, so they trail, slosh and jiggle -----
      const lobeDamp = Math.exp(-c.lobeDamping * dt);
      const a = this._anchor;
      for (const L of this.lobes) {
        this._lobeAnchor(L, a);
        L.ax = a.x;
        L.ay = a.y;
        L.vx =(L.vx + (a.x - L.x) * c.lobeStiffness * dt) * lobeDamp;
        L.vy = (L.vy + (a.y - L.y) * c.lobeStiffness * dt) * lobeDamp;
        L.x += L.vx * dt;
        L.y += L.vy * dt;

        // Never let a lobe get torn off completely.
        const dx = L.x - a.x;
        const dy = L.y - a.y;
        const d = Math.hypot(dx, dy);
        const maxD = c.lobeMaxLag * a.r;
        if (d > maxD) {
          L.x = a.x + (dx / d) * maxD;
          L.y = a.y + (dy / d) * maxD;
        }
      }
    }

    /**
     * Bounding box of the blob's silhouette (core spheres + lobes, no
     * droplets, and any shape it's turning into): [x0, y0, x1, y1].
     */
    silhouetteBounds(out = [0, 0, 0, 0]) {
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      if (this.morph && this.morph.mix > 0.02) {
        [x0, y0, x1, y1] = this.morph.bounds(out);
      }
      for (let i = 0; i < this.count; i++) {
        const r = this.radius[i];
        x0 = Math.min(x0, this.x[i] - r);
        y0 = Math.min(y0, this.y[i] - r);
        x1 = Math.max(x1, this.x[i] + r);
        y1 = Math.max(y1, this.y[i] + r);
      }
      for (const L of this.lobes) {
        x0 = Math.min(x0, L.x - L.r);
        y0 = Math.min(y0, L.y - L.r);
        x1 = Math.max(x1, L.x + L.r);
        y1 = Math.max(y1, L.y + L.r);
      }
      out[0] = x0;
      out[1] = y0;
      out[2] = x1;
      out[3] = y1;
      return out;
    }

    /**
     * Is (px, py) at least `margin` inside the blob's silhouette (core
     * spheres + lobes; or the shape it's turned into, while it's that)?
     */
    contains(px, py, margin = 0) {
      if (this.morph && this.morph.solid) return this.morph.contains(px, py, margin);
      for (let i = 0; i < this.count; i++) {
        const r = this.radius[i] - margin;
        const dx = px - this.x[i], dy = py - this.y[i];
        if (r > 0 && dx * dx + dy * dy < r * r) return true;
      }
      for (const L of this.lobes) {
        const r = L.r - margin;
        const dx = px - L.x, dy = py - L.y;
        if (r > 0 && dx * dx + dy * dy < r * r) return true;
      }
      return false;
    }

    /**
     * Centre of area of the blob's silhouette (core spheres + lobes), found by
     * sampling a small grid over its bounding box. With useAnchors the lobes
     * are taken where they *want* to be instead of where they are.
     */
    _areaCentroid(useAnchors, out) {
      const n = this.count;
      const lobes = this.lobes;
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (let i = 0; i < n; i++) {
        const r = this.radius[i];
        x0 = Math.min(x0, this.x[i] - r); x1 = Math.max(x1, this.x[i] + r);
        y0 = Math.min(y0, this.y[i] - r); y1 = Math.max(y1, this.y[i] + r);
      }
      for (const L of lobes) {
        const lx = useAnchors ? L.ax : L.x, ly = useAnchors ? L.ay : L.y;
        x0 = Math.min(x0, lx - L.r); x1 = Math.max(x1, lx + L.r);
        y0 = Math.min(y0, ly - L.r); y1 = Math.max(y1, ly + L.r);
      }

      const G = 28;
      const sx = (x1 - x0) / G, sy = (y1 - y0) / G;
      let cx = 0, cy = 0, count = 0;
      for (let gy = 0; gy < G; gy++) {
        const py = y0 + (gy + 0.5) * sy;
        for (let gx = 0; gx < G; gx++) {
          const px = x0 + (gx + 0.5) * sx;
          let inside = false;
          for (let i = 0; i < n && !inside; i++) {
            const dx = px - this.x[i], dy = py - this.y[i], r = this.radius[i];
            inside = dx * dx + dy * dy < r * r;
          }
          for (let j = 0; j < lobes.length && !inside; j++) {
            const L = lobes[j];
            const dx = px - (useAnchors ? L.ax : L.x), dy = py - (useAnchors ? L.ay : L.y);
            inside = dx * dx + dy * dy < L.r * L.r;
          }
          if (inside) { cx += px; cy += py; count++; }
        }
      }
      out.x = count ? cx / count : this.x[0];
      out.y = count ? cy / count : this.y[0];
      return out;
    }

    /**
     * Visual centre of the blob (cx, cy), used to place the face.
     *
     * Also works out where the head must aim so that the blob's *resting*
     * shape is centred on the cursor. That offset deliberately ignores the
     * current stretch and the lobes' sloshing (it uses the rest length and
     * where the lobes want to be), otherwise moving would push the target
     * further ahead and the blob would overshoot every stop.
     */
    _updateCenter(dt) {
      const n = this.count;
      const c = this._centroid || (this._centroid = { x: 0, y: 0 });

      this._areaCentroid(false, c);
      this.cx = c.x;
      this.cy = c.y;

      let sx = 0, sy = 0;
      for (let i = 0; i < n; i++) {
        sx += this.x[i];
        sy += this.y[i];
      }
      sx /= n;
      sy /= n;
      this._areaCentroid(true, c);

      // Head relative to the middle of the spine, capped at its resting
      // length so that stretching can't push the target further ahead.
      const half = this.cfg.restLength * 0.5;
      let vx = this.x[0] - sx;
      let vy = this.y[0] - sy;
      const vl = Math.hypot(vx, vy);
      if (vl > half) {
        vx *= half / vl;
        vy *= half / vl;
      }
      const tx = vx + (sx - c.x);
      const ty = vy + (sy - c.y);

      const k = 1 - Math.exp(-this.cfg.centerFollow * dt);
      this.offX += (tx - this.offX) * k;
      this.offY += (ty - this.offY) * k;
    }

    _animateRadii(dt) {
      const c = this.cfg;
      const n = this.count;
      const time = this.time;

      // Pieces of it going out or coming back: it shrinks or grows to match.
      this.size += (this.sizeTarget - this.size) * (1 - Math.exp(-7 * dt));

      // Volume preservation: stretched out it gets thinner, squashed it gets fatter.
      const volume = this.size * clamp(1 / Math.sqrt(1 + c.stretchThinning * this.stretch), 0.7, 1.2);

      for (let i = 0; i < n; i++) {
        const t = i / (n - 1);

        // Slow swelling wave that travels from front to back.
        const breathe = 1 + c.breathe * Math.sin(time * 2.2 - t * 4.0);

        // Fast jelly wobble after a click.
        const wobble = 1 + this.jiggle * 0.12 * Math.sin(time * 21 - t * 6);

        this.radius[i] = this.base[i] * volume * breathe * wobble;
      }

      // Lobes swell and shrink a little on their own.
      for (const L of this.lobes) {
        const swell = 1 + 0.14 * Math.sin(time * L.f2 * 1.3 + L.seed * 3.1);
        const wobble = 1 + this.jiggle * 0.15 * Math.sin(time * 19 + L.seed);
        L.r = L.size * c.thickness * volume * swell * wobble;
      }

      this.jiggle *= Math.exp(-dt * 3.2);
    }
  }

  J.Creature = Creature;
})(window.JellE = window.JellE || {});
