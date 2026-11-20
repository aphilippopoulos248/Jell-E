/*
 * Jell-E DJing (desktop pet): asked to DJ a song (the Music tool,
 * desktop/music.js), Jell-E splits off eight musical droplets, one for each
 * part of the music (js/sim/groove.js: the kick drum, the bass, the warmth
 * above it, the melody, the singer's voice, the snare, the hi-hats and the
 * shimmer at the top). They're like the bars of a spectrum display, as
 * droplets: each has its own colour, and swells, glows and pops outward with
 * its part of the music, so you see the kick thump, the voice come in and
 * the hi-hats tick.
 *
 * They circle around Jell-E in a ring, like a record turning, while it
 * dances on in the middle (js/sim/dance.js): slowly while it takes it easy,
 * faster the harder it dances, round and round when it's jumping about, and
 * slowing down again once it has calmed down (its `vigour`). The ring is as
 * wide as its dancing needs: close around it in a quiet part, opening up
 * before it jumps around. They keep to their ring: they don't bounce along
 * with it.
 *
 * When it stops DJing (or the music stops) they fly home, one after the
 * other, and melt back in. Jell-E is a little smaller while they're out.
 * They're Jell-E's own colour until the song starts (and while they split
 * off), and turn back to it just before they're home.
 *
 * They're drawn with Jell-E, as droplets with colours of their own
 * (js/render/renderer.js, js/shaders/jelly.js: pack and packTints), so
 * while they leave and come home there's a gooey strand between them and
 * it. Everything here is in world units (js/config.js).
 */
(function (J) {
  'use strict';

  const { clamp, lerp, smooth, approach } = J.math;

  // Each droplet's colour, from the bottom of the sound to the top (in the
  // order of the music's parts, Groove.PARTS), and whether its part is a
  // drum's (it pops on each hit as it is; the others' swells are made a
  // little more marked: config.dj.curve).
  const DROPS = [
    { color: '#ff3355', hit: true },  // the kick
    { color: '#ff8a1f' },             // the bass
    { color: '#ffd60a' },             // the warmth above it
    { color: '#58e06a' },             // the melody
    { color: '#19d3e6' },             // the voice
    { color: '#4d8bff', hit: true },  // the snare
    { color: '#a56bff', hit: true },  // the hi-hats
    { color: '#ff6bd6' },             // the shimmer
  ];
  const TAU = Math.PI * 2;
  const STAGGER = 0.08;  // seconds between one droplet leaving (or heading home) and the next
  const LEAVE = 0.6;     // seconds for one to get out to the ring...
  const HOME = 0.45;     // ...and to come home
  const INSIDE = 0.07;   // how far from Jell-E's middle it starts out (and ends up)
  const PINCH = 0.2;     // how far out (0..1) it pinches off, with a little squish for Jell-E
  const TINY = 0.002;    // smaller than this, it isn't drawn
  const OWN = [0.45, 0.85]; // how far out (0..1) it is when it starts taking on its colour, and when it has all of it (and back, going home)
  const COLOUR_IN = 2.5;  // per second: how quickly they take on their colours once the song starts

  /**
   * The colour `u` of the way from tint `a` ({ hue, sat, gain }) to the one
   * with hue, sat and gain, written into out[i..i+2] as a hue, saturation and
   * brightness. (A tint is a colour matrix of one shape, js/shaders/jelly.js:
   * tintOf; mixing the matrices gives one of the same shape. That's a fade,
   * not a sweep through the colours in between.)
   */
  function mix(a, hue, sat, gain, u, out, i) {
    const parts = (h, s, g) => {
      const A = s * Math.cos(h), B = s * Math.sin(h) / Math.sqrt(3);
      return [g * (A + (1 - A) / 3), g * B]; // its diagonal and its turn (each row adds up to g)
    };
    const [d0, b0] = parts(a.hue, a.sat, a.gain);
    const [d1, b1] = parts(hue, sat, gain);
    const g = lerp(a.gain, gain, u);
    const dg = lerp(d0, d1, u) / Math.max(g, 1e-6), bg = lerp(b0, b1, u) / Math.max(g, 1e-6);
    const A = (3 * dg - 1) / 2, S3 = bg * Math.sqrt(3);
    out[i] = Math.atan2(S3, A);
    out[i + 1] = Math.hypot(A, S3);
    out[i + 2] = g;
  }

  /** Eases out to 1, a touch past it and back (a droplet springing out to the ring). */
  const backOut = (t) => 1 + 2.2 * Math.pow(t - 1, 3) + 1.2 * Math.pow(t - 1, 2);

  class Deck {
    /** `cfg` is config.dj. */
    constructor(cfg) {
      this.cfg = cfg;
      this.on = false;       // DJing (the droplets are out, or on their way)
      this.out = 0;          // 0..1: how much of them is out
      this.clock = 0;        // seconds since it started or stopped
      this.angle = Math.PI / 2; // where on the ring the first droplet is (radians; the ring turns clockwise)
      this.speed = cfg.slow; // radians per second it turns
      this.radius = cfg.near; // the ring's radius...
      this.cap = cfg.far;    // ...and the widest it gets
      this.centre = { x: 0, y: 0 }; // its middle
      this.placed = false;
      // the droplets: how far out (0 inside Jell-E .. 1 on the ring), how loud its part is, where it is and how big
      this.drops = DROPS.map((d) => ({
        t: 0, level: 0, x: 0, y: 0, r: 0, blend: 0.02, gain: 1, glow: 1, own: 0,
        hit: !!d.hit, tint: J.Dance.tintOf(d.color),
      }));
      this.pops = 0;         // squishes to give Jell-E this frame (droplets pinching off, or home)
      this.box = [0, 0, 0, 0]; // the box around the ring at its widest (for its canvas: js/main.js)
      this._packed = [];
      this.home = { hue: 0, sat: 1, gain: 1, glow: 1 }; // Jell-E's colour just now (its dance's tint)
    }

    /** Starts DJing (the droplets split off) or stops (they come home). */
    set(on) {
      on = !!on;
      if (on === this.on) return;
      this.on = on;
      this.clock = 0;
    }

    /** Are any of them out (or coming, or going)? */
    get active() {
      return this.on || this.out > 0;
    }

    /** How big Jell-E is with them out (1: all of it). */
    bodySize() {
      return 1 - this.cfg.shrink * this.out;
    }

    /** Moves all of it by (dx, dy) at once (onto another screen, with Jell-E). */
    shift(dx, dy) {
      this.centre.x += dx;
      this.centre.y += dy;
      for (const d of this.drops) {
        d.x += dx;
        d.y += dy;
      }
    }

    /**
     * Moves on by `dt`, around creature `cr`. `centre` is the middle of where
     * Jell-E is dancing ({ x, y }), `radius` how wide a ring that takes and
     * `cap` the widest there's room for; `vigour` is how hard it's dancing
     * (0..1) and `parts` how loud each part of the music is (Groove's
     * state.parts, or null). `live`: is the song playing yet (until then
     * they're Jell-E's colour, `home`: its dance's tint)?
     */
    update(dt, cr, { centre, radius, cap, vigour, parts, live, home }) {
      const c = this.cfg;
      this.pops = 0;
      if (!this.active) {
        this.placed = false;
        return;
      }
      this.clock += dt;
      if (home) this.home = home;
      if (!this.placed) {
        this.centre.x = cr.cx;
        this.centre.y = cr.cy;
        this.radius = Math.min(c.near, cap);
        this.speed = c.slow;
        this.placed = true;
      }
      // The ring: around where Jell-E is dancing, as wide as that takes, and
      // turning faster the harder it dances (it takes a moment to get going,
      // and longer to slow down).
      this.centre.x = approach(this.centre.x, centre.x, c.follow, dt);
      this.centre.y = approach(this.centre.y, centre.y, c.follow, dt);
      this.cap = cap;
      this.radius = approach(this.radius, clamp(radius, Math.min(c.near, cap), cap), c.widen, dt);
      const want = lerp(c.slow, c.fast, Math.pow(clamp(vigour, 0, 1), 1.3));
      this.speed = approach(this.speed, want, want > this.speed ? c.spinUp : c.spinDown, dt);
      this.angle = (this.angle - this.speed * dt) % TAU;

      let out = 0;
      for (let i = 0; i < this.drops.length; i++) {
        const d = this.drops[i];
        const was = d.t;
        // out to the ring, or home, one after the other
        if (this.clock >= i * STAGGER) d.t = this.on ? Math.min(d.t + dt / LEAVE, 1) : Math.max(d.t - dt / HOME, 0);
        if ((was < PINCH && d.t >= PINCH) || (was > 0 && d.t === 0)) this.pops++;
        out += d.t;
        // its own colour: once the song is playing, and not while it's close to Jell-E
        d.own = Math.min(approach(d.own, this.on && live ? 1 : 0, COLOUR_IN, dt), smooth(clamp((d.t - OWN[0]) / (OWN[1] - OWN[0]), 0, 1)));
        if (d.t <= 0) {
          d.r = d.level = d.own = 0;
          continue;
        }
        // its part of the music: up at once, back down a little more slowly
        const raw = parts ? clamp(parts[i], 0, 1) : 0;
        const to = d.hit ? raw : Math.pow(raw, c.curve);
        d.level = approach(d.level, to, to > d.level ? 40 : 12, dt);
        // where it is: on the ring, or between Jell-E and the ring
        const a = this.angle + (i * TAU) / this.drops.length;
        const u = smooth(d.t);
        const reach = lerp(INSIDE, this.radius + c.pop * d.level, this.on ? backOut(d.t) : u);
        d.x = lerp(cr.cx, this.centre.x, u) + Math.cos(a) * reach;
        d.y = lerp(cr.cy, this.centre.y, u) + Math.sin(a) * reach;
        d.r = c.size * (0.62 + 0.7 * d.level) * smooth(clamp(d.t * 3, 0, 1));
        d.blend = lerp(0.06, 0.016, u); // (gooey while it's leaving or coming home)
        d.gain = 0.9 + 0.5 * d.level;
        d.glow = 1 + 2.4 * d.level;
      }
      this.out = out / this.drops.length;

      const m = cap + c.pop + 1.4 * c.size + 0.12; // (with room for their glow and shadow)
      this.box[0] = this.centre.x - m;
      this.box[1] = this.centre.y - m;
      this.box[2] = this.centre.x + m;
      this.box[3] = this.centre.y + m;
    }

    /**
     * Writes the droplets into `out` as vec4s (x, y, radius, blend radius),
     * from slot `k` on and stopping before slot `limit`. Returns the next
     * free slot.
     */
    pack(out, k = 0, limit = Infinity) {
      this._packed.length = 0;
      for (const d of this.drops) {
        if (d.r < TINY || k >= limit) continue;
        out[k * 4] = d.x;
        out[k * 4 + 1] = d.y;
        out[k * 4 + 2] = d.r;
        out[k * 4 + 3] = d.blend;
        this._packed.push(d);
        k++;
      }
      return k;
    }

    /**
     * Writes the colours of the droplets pack() just wrote into `out`, as
     * vec4s (turn of hue, saturation, brightness, glow), from slot `k` on:
     * each its own colour, or Jell-E's, or (`own`) some of the way between.
     */
    packTints(out, k = 0) {
      const h = this.home;
      for (const d of this._packed) {
        mix(h, d.tint.hue, d.tint.sat, d.tint.gain * d.gain, d.own, out, k * 4);
        out[k * 4 + 3] = lerp(h.glow, d.glow, d.own);
        k++;
      }
      return k;
    }
  }

  J.Deck = Deck;
})(window.JellE = window.JellE || {});
