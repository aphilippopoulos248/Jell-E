/*
 * Jell-E dancing (desktop pet): what it does while music plays, beat by beat.
 * The beat and how the music feels come from js/sim/groove.js; js/main.js
 * passes them in every frame and applies what comes out.
 *
 * Three things go with the music:
 *   - where it is: it bounces, sways, steps from side to side, shimmies,
 *     wiggles, twirls and jumps around its spot (`offset`, added to where
 *     it's heading: js/sim/travel.js), and its jelly follows with all its
 *     usual wobble. Its jelly lags a little behind where it's heading, so
 *     the moves are worked out a moment ahead, to land on the beat;
 *   - its shape: it squashes as it lands on a beat and stretches up in
 *     between, and leans into a sway (`warp`, a squash, stretch and lean of
 *     the whole body as it's drawn: js/render/renderer.js). That is exactly
 *     on the beat;
 *   - its colour: it changes between the colours of a palette with the beat
 *     (every beat when the music is going full tilt, every bar when it's
 *     calm), flashes brighter on strong beats and glows with the bass
 *     (`tint`).
 * Its face goes along too (`face`: js/sim/face.js): it nods on the beat,
 * looks the way it sways, and squeezes its eyes shut on a big beat.
 *
 * It picks a new move every two bars, from the ones that suit the song's
 * mood and how lively the music is right now. When it's playing a whole song
 * itself it hears a big moment coming (js/sim/groove.js): it crouches and
 * shivers just before, then jumps with a splash and a cheer. Where there's
 * no clear beat (an intro, a ballad) it floats and sways with the music.
 */
(function (J) {
  'use strict';

  const { clamp, lerp, smooth, approach } = J.math;

  // The moods Claude can pick (desktop/music.js lists them for it), each
  // with its colours, its moves for quiet, middling and lively music, how
  // big it dances, whether it takes things at half the speed, and its eyes.
  const MOODS = {
    happy:  { colors: ['#ffd23f', '#ff7eb3', '#7afcff', '#9dff8a'], moves: [['sway', 'bob'], ['bounce', 'sway', 'stomp'], ['bounce', 'jump', 'twirl', 'shimmy']], size: 1 },
    hype:   { colors: ['#ff006e', '#8338ec', '#3a86ff', '#06d6a0', '#ffbe0b'], moves: [['bob', 'bounce'], ['bounce', 'stomp', 'shimmy'], ['jump', 'bounce', 'shimmy', 'twirl']], size: 1.25 },
    chill:  { colors: ['#4cc9f0', '#7b9cff', '#64dfdf', '#b8c0ff'], moves: [['sway', 'bob'], ['sway', 'bob', 'twirl'], ['sway', 'bounce']], size: 0.75, slow: true, eyes: 'calm' },
    tender: { colors: ['#ffafcc', '#cdb4db', '#ffc8dd', '#a2d2ff'], moves: [['sway'], ['sway', 'bob'], ['sway', 'twirl']], size: 0.6, slow: true, eyes: 'calm' },
    sad:    { colors: ['#4361ee', '#5e60ce', '#4ea8de', '#6930c3'], moves: [['sway'], ['sway', 'bob'], ['sway']], size: 0.5, slow: true, eyes: 'calm' },
    fierce: { colors: ['#ff0054', '#ff5400', '#9e0059', '#ffbd00'], moves: [['bob', 'stomp'], ['stomp', 'bounce', 'wiggle'], ['jump', 'stomp', 'shimmy']], size: 1.2, eyes: 'squint' },
    dreamy: { colors: ['#c77dff', '#80ffdb', '#ffafcc', '#a2d2ff'], moves: [['sway', 'twirl'], ['sway', 'twirl'], ['twirl', 'bounce']], size: 0.7, slow: true, eyes: 'calm' },
    groovy: { colors: ['#ff7b00', '#d100d1', '#00bbf9', '#f15bb5'], moves: [['bob', 'sway'], ['stomp', 'wiggle', 'sway'], ['shimmy', 'stomp', 'bounce']], size: 1 },
  };
  const MOVE_BEATS = 8;     // a move lasts this many beats (two bars)...
  const BLEND_BEATS = 1;    // ...and blends into the next over this many
  const BASE_HUE = 218;     // degrees: Jell-E's own blue (the colours are turns of hue from it)
  const DROP_COOLDOWN = 8;  // seconds between big moments

  const frac = (v) => v - Math.floor(v);
  /** 0 on the beat, up to 1 halfway to the next and back: the arc of a hop. */
  const arc = (p) => 4 * p * (1 - p);

  /** A colour ('#rrggbb') as a turn of Jell-E's hue, a saturation and a brightness. */
  function tintOf(hex) {
    const m = /^#?([0-9a-f]{6})$/i.exec(String(hex).trim());
    if (!m) return null;
    const n = parseInt(m[1], 16);
    const r = ((n >> 16) & 255) / 255, g = ((n >> 8) & 255) / 255, b = (n & 255) / 255;
    const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
    let hue = 0;
    if (d > 1e-6) {
      if (max === r) hue = ((g - b) / d) % 6;
      else if (max === g) hue = (b - r) / d + 2;
      else hue = (r - g) / d + 4;
      hue *= 60;
    }
    const sat = max > 0 ? d / max : 0;
    return {
      hue: (((hue - BASE_HUE) % 360) + 360) % 360 * (Math.PI / 180),
      sat: 0.3 + 0.9 * sat,
      gain: 0.7 + 0.4 * max,
    };
  }

  /** Turns `a` toward `b` (radians) the short way round, at `rate` per second. */
  function approachAngle(a, b, rate, dt) {
    let d = b - a;
    d -= Math.round(d / (2 * Math.PI)) * 2 * Math.PI;
    const turned = a + d * (1 - Math.exp(-rate * dt));
    return turned - Math.round(turned / (2 * Math.PI)) * 2 * Math.PI; // (kept between -pi and pi)
  }

  class Dance {
    constructor(cfg) {
      this.cfg = cfg; // config.dance
      this.on = 0;          // 0..1: how much it's dancing (it eases in and out)
      this.dancing = false; // should it be?
      this.setMood('happy');

      this.lastBeat = null; // the last whole beat it has counted
      this.move = 'sway';
      this.prevMove = 'sway';
      this.moveSince = 0;   // the beat the current move started on
      this.moveSide = 1;    // twirls and steps go the other way each time
      this.lastT = 0;
      this.intensity = 0;   // how big it dances, 0..1 (eased)
      this.colorIndex = 0;
      this.flash = 0;       // brightness of the last strong beat, fading
      this.squeeze = 0;     // eyes squeezed shut on a big beat, fading
      this.drop = null;     // a big moment coming: { at } (song time)
      this.lastDrop = -Infinity;
      this.quietFor = 0;    // seconds the music has been quiet (a sudden loud bit after it is a big moment)
      this.windup = 0;      // 0..1: crouching, a big moment about to come
      this.time = 0;

      // what comes out each frame (see the top)
      this.offset = { x: 0, y: 0 };
      this.warp = { sx: 1, sy: 1, lean: 0 };
      this.spin = 0;        // radians per second its body turns (twirling)
      this.tint = { hue: 0, sat: 1, gain: 1, glow: 1 };
      this.face = { eyes: 1, calm: 0, joy: 0, squint: 0, lookX: 0, lookY: 0, look: 0, tilt: 0, mouth: 0, wide: 0, round: 0 };
      this.poke = 0;        // a squish to give its body this frame (0: none)
      this.splash = 0;      // droplets to throw this frame
      this.cheer = false;   // a cheer this frame
    }

    /** The mood to dance in (one of MOODS; others count as happy) and, if given, its own colours ('#rrggbb'). */
    setMood(mood, colors) {
      this.mood = MOODS[mood] ? mood : 'happy';
      const style = MOODS[this.mood];
      const own = (Array.isArray(colors) ? colors : []).map(tintOf).filter(Boolean);
      this.palette = own.length >= 2 ? own : own.length ? [own[0], ...style.colors.map(tintOf)] : style.colors.map(tintOf);
      this.style = style;
    }

    /** Starts dancing (true) or winds down (false). */
    setDancing(on) {
      if (on && !this.dancing) {
        this.lastBeat = null;
        this.drop = null;
      }
      this.dancing = !!on;
    }

    /** Is it dancing at all (even just winding down)? */
    get active() {
      return this.on > 1e-3;
    }

    /**
     * Moves on by `dt`. `s` is how the music is now (Groove#update's state),
     * `t` the time on the music's clock; `free`: it may move around (not
     * while the chat box is under it, or it's busy).
     */
    update(dt, s, t, free) {
      const c = this.cfg;
      this.time += dt;
      this.poke = 0;
      this.splash = 0;
      this.cheer = false;
      this.windup = 0;
      this.on = approach(this.on, this.dancing ? 1 : 0, this.dancing ? 3 : 2, dt);
      if (!this.active) {
        this._rest();
        return;
      }
      const style = this.style;
      const sure = this.dancing && s && s.sure;
      // How big to dance: the song's energy now, more with a strong beat.
      const want = !this.dancing || !s || s.silent ? 0 : clamp(0.25 + 0.6 * s.energy + 0.25 * s.loud, 0, 1);
      this.intensity = approach(this.intensity, want, want > this.intensity ? 3 : 1, dt);
      const e = this.intensity;
      const period = s && s.bpm ? 60 / s.bpm : 0.5;
      const half = style.slow && period < 0.6; // (slow moods take fast songs at half speed)
      const H = c.hop * style.size;
      const S = c.sway * style.size;

      // ---- beats: a new move every so often, colours, squishes
      let pose;
      if (sure) {
        const beat = s.beat;
        const whole = Math.floor(beat);
        if (this.lastBeat === null) {
          this.lastBeat = whole;
          this.moveSince = whole;
          this.move = this._pickMove(e);
        }
        if (whole > this.lastBeat) {
          this.lastBeat = whole;
          this._onBeat(whole, s, e);
        }
        // the moves, a moment ahead for where it goes (its jelly lags behind)
        const ahead = c.lead / period;
        const b = half ? beat / 2 : beat;
        const bAhead = half ? (beat + ahead) / 2 : beat + ahead;
        const blend = smooth(clamp((beat - this.moveSince) / BLEND_BEATS, 0, 1));
        const now = this._pose(this.move, b, bAhead, period * (half ? 2 : 1), H, S);
        pose = blend < 1 ? mixPose(this._pose(this.prevMove, b, bAhead, period * (half ? 2 : 1), H, S), now, blend) : now;
      } else {
        // No clear beat: it floats and sways with the music.
        const tt = this.time;
        pose = {
          x: 0.6 * S * Math.sin(0.9 * tt), y: 0.35 * H * Math.sin(1.4 * tt),
          squash: -0.25 * (s ? s.loud : 0), lean: 0.35 * Math.sin(0.9 * tt + 0.6),
          lookX: 0.4 * Math.sin(0.9 * tt), lookY: 0.1 * Math.sin(1.4 * tt), tilt: 0.1 * Math.sin(0.9 * tt + 0.3), spin: 0,
        };
        this.lastBeat = null;
      }

      // ---- a big moment (a whole song: seen coming)
      if (this.dancing && s) this._bigMoment(s, t, pose, H, dt);

      // ---- what comes out
      const k = this.on * (0.35 + 0.65 * e);
      const move = free ? k : 0;
      this.offset.x = pose.x * move;
      this.offset.y = pose.y * move;
      this.spin = free ? pose.spin * this.on : 0;
      // (winding up for a big moment, it crouches right down, and shivers, however quiet it is)
      const squash = clamp(Math.max(pose.squash * k, 1.3 * this.windup), -1, 1.3);
      if (free) this.offset.x += 0.008 * this.windup * Math.sin(this.time * 75);
      this.warp.sy = 1 - c.squash * squash;
      this.warp.sx = 1 / this.warp.sy;
      this.warp.lean = c.lean * clamp(pose.lean, -1, 1) * k;

      this._colour(dt, s, e);

      const f = this.face;
      f.look = this.on * 0.8;
      f.lookX = clamp(pose.lookX, -1, 1);
      f.lookY = clamp(pose.lookY, -1, 1);
      f.tilt = pose.tilt * k;
      this.squeeze = Math.max(this.squeeze - dt * 3, 0);
      const calm = style.eyes === 'calm';
      // Calm moods: eyes closed, feeling it, opening now and then.
      const closed = calm ? 0.5 + 0.5 * Math.sin(this.time * 0.7) > 0.35 : false;
      f.eyes = this.squeeze > 0 || closed ? 0 : 1;
      f.calm = calm && this.squeeze === 0 ? 1 : 0;
      f.squint = style.eyes === 'squint' ? 0.6 * this.on : 0;
      f.joy = (e > 0.78 && sure && !style.slow) || this.squeeze > 0.5 ? 1 : 0; // (calm songs: no sparkles just for being loud)
      f.mouth = this.squeeze > 0.6 && e > 0.7 ? 0.45 : 0;
      f.wide = 0.6;
      f.round = 0;
    }

    /** Back to plain Jell-E: nothing moves with the music. */
    _rest() {
      this.offset.x = this.offset.y = 0;
      this.warp.sx = this.warp.sy = 1;
      this.warp.lean = 0;
      this.spin = 0;
      this.windup = 0;
      this.tint.hue = 0;
      this.tint.sat = this.tint.gain = this.tint.glow = 1;
      this.face.look = 0;
      this.intensity = 0;
    }

    /** A new beat (number `n`): maybe a new move, maybe a new colour, a squish. */
    _onBeat(n, s, e) {
      const style = this.style;
      if (n - this.moveSince >= MOVE_BEATS && n % 4 === 0) {
        this.prevMove = this.move;
        this.move = this._pickMove(e);
        this.moveSince = n;
        if (this.move === 'twirl' || this.move === 'stomp') this.moveSide = -this.moveSide;
      }
      const every = e > 0.7 ? 1 : e > 0.4 ? 2 : 4;
      if (n % every === 0) this.colorIndex = (this.colorIndex + 1) % this.palette.length;
      const accent = Number.isFinite(s.accent) ? clamp(s.accent, 0, 1) : 0.5;
      this.flash = Math.max(this.flash, (0.2 + 0.6 * accent) * e);
      const slow = style.slow ? 0.5 : 1;
      this.poke = (0.05 + 0.14 * accent * e) * slow;
      if (e > 0.72 && accent > 0.75 && n % 4 === 0 && !style.slow) this.squeeze = 1;
      // big jumps land with a splash
      if (this.move === 'jump' && n % 2 === 0 && e > 0.6) this.splash = 3;
    }

    _pickMove(e) {
      const pools = this.style.moves;
      const pool = pools[e > 0.66 ? 2 : e > 0.38 ? 1 : 0];
      const others = pool.filter((m) => m !== this.move);
      const from = others.length ? others : pool;
      return from[Math.floor(Math.random() * from.length)];
    }

    /**
     * Where a move puts Jell-E: beat `b` (`ahead`: a moment later, for where
     * it goes), `period` seconds a beat, `H` and `S` how high it hops and
     * how far it sways.
     */
    _pose(move, b, ahead, period, H, S) {
      const p = frac(b);
      const q = frac(ahead);
      // squashed for a moment as it lands on each beat
      const land = Math.exp((-p * period) / 0.09);
      const side = this.moveSide;
      const pose = { x: 0, y: 0, squash: 0, lean: 0, lookX: 0, lookY: 0, tilt: 0, spin: 0 };
      switch (move) {
        case 'bounce': // little hops, landing on each beat
          pose.y = H * arc(q);
          pose.squash = land - 0.45 * arc(p);
          pose.lookY = -0.2 * land;
          pose.tilt = 0.06 * (Math.floor(b) % 2 ? 1 : -1);
          break;
        case 'sway': { // from side to side over two beats, dipping on each
          const sw = Math.sin(Math.PI * ahead);
          pose.x = S * sw;
          pose.y = -0.3 * H * Math.exp((-q * period) / 0.15);
          pose.squash = 0.45 * land;
          pose.lean = 0.7 * Math.sin(Math.PI * b);
          pose.lookX = 0.55 * sw;
          pose.tilt = -0.12 * Math.sin(Math.PI * b);
          break;
        }
        case 'bob': // nodding along
          pose.y = -0.35 * H * Math.exp((-q * period) / 0.12);
          pose.squash = 0.5 * land;
          pose.lookY = -0.45 * land + 0.1;
          pose.tilt = 0.05 * Math.sin(Math.PI * b);
          break;
        case 'stomp': { // a step to one side every two beats, a hop on each
          const step = Math.floor(ahead / 2);
          const u = smooth(clamp(frac(ahead / 2) * 3, 0, 1));
          const from = step % 2 ? side : -side;
          pose.x = S * 0.8 * lerp(-from, from, u);
          pose.y = 0.6 * H * arc(q);
          pose.squash = 0.9 * land - 0.3 * arc(p);
          pose.lean = 0.6 * from * (1 - u) + 0.3 * from;
          pose.lookX = 0.6 * from;
          break;
        }
        case 'shimmy': // a quick shake, twice a beat
          pose.x = 0.22 * S * Math.sin(4 * Math.PI * ahead);
          pose.lean = 0.55 * Math.sin(4 * Math.PI * b);
          pose.squash = 0.35 * land;
          pose.y = 0.15 * H * arc(q);
          pose.tilt = 0.08 * Math.sin(4 * Math.PI * b);
          break;
        case 'wiggle': { // leaning one way, then the other, snapping on each beat
          const way = Math.floor(b) % 2 ? 1 : -1;
          const snap = 1 - Math.exp((-p * period) / 0.07);
          pose.lean = way * (0.2 + 0.8 * snap);
          pose.x = 0.25 * S * way * snap;
          pose.squash = 0.5 * land;
          pose.tilt = 0.14 * way * snap;
          pose.lookX = 0.4 * way;
          break;
        }
        case 'twirl': { // round in a little circle over a bar, spinning as it goes
          const a = (Math.PI / 2) * ahead * side;
          pose.x = 0.75 * S * Math.cos(a);
          pose.y = 0.5 * S * Math.sin(a);
          pose.spin = (2 * Math.PI * side) / (4 * period);
          pose.squash = 0.4 * land;
          pose.lookX = 0.5 * Math.cos(a + Math.PI / 2);
          break;
        }
        case 'jump': { // big jumps, landing every other beat
          const q2 = frac(ahead / 2);
          const p2 = frac(b / 2);
          pose.y = 2.2 * H * arc(q2);
          pose.squash = 1.2 * Math.exp((-p2 * 2 * period) / 0.1) - 0.6 * arc(p2);
          pose.lookY = 0.3 * arc(p2) - 0.2;
          break;
        }
      }
      return pose;
    }

    /**
     * Big moments: on a whole song, it sees one coming (a lot louder in a
     * second or two) and crouches, shivering, until it comes; then it jumps.
     * As it hears music, it just jumps when the music suddenly gets loud.
     */
    _bigMoment(s, t, pose, H, dt) {
      if (t - this.lastDrop < DROP_COOLDOWN) return;
      if (!this.drop && s.riseIn < 1.6 && s.rise >= 0.4) this.drop = { at: t + s.riseIn };
      const live = !Number.isFinite(s.riseIn) && s.energy > 0.8 && s.loud > 0.85 && this.quietFor > 2;
      this.quietFor = s.energy < 0.4 ? this.quietFor + dt : 0;
      if (this.drop && t < this.drop.at) {
        // winding up: crouching lower and shivering as it gets nearer
        const k = smooth(clamp(1 - (this.drop.at - t) / 1.6, 0, 1));
        this.windup = k;
        pose.y = lerp(pose.y, -0.4 * H, k);
        pose.lookY = lerp(pose.lookY, -0.3, k);
        this.squeeze = Math.max(this.squeeze, k);
        return;
      }
      if ((this.drop && t >= this.drop.at) || live) {
        this.drop = null;
        this.lastDrop = t;
        const slow = this.style.slow; // (gentler, for a slow song)
        this.splash = slow ? 3 : 10;
        this.cheer = !slow;
        this.poke = slow ? 0.3 : 0.6;
        this.flash = 1.4;
        this.prevMove = this.move;
        this.move = this.style.slow ? 'twirl' : 'jump';
        this.moveSince = this.lastBeat ?? 0;
        this.colorIndex = (this.colorIndex + 1) % this.palette.length;
      }
    }

    /** The colour: the palette's colour of the moment, with a flash on strong beats and a glow with the bass. */
    _colour(dt, s, e) {
      const T = this.tint;
      const to = this.palette[this.colorIndex % this.palette.length];
      const rate = 4 + 10 * e;
      const on = this.on;
      T.hue = approachAngle(T.hue, this.dancing ? to.hue : 0, this.dancing ? rate : 3, dt);
      this.flash *= Math.exp(-dt / 0.13);
      const white = clamp(this.flash - 1, 0, 0.4) * 2; // (a big moment flashes nearly white)
      T.sat = approach(T.sat, lerp(1, to.sat * (1 - 0.7 * white), on), rate, dt);
      T.gain = lerp(1, to.gain * (1 + 0.4 * Math.min(this.flash, 1) + 0.3 * white), on);
      T.glow = lerp(1, 1 + 1.3 * (s ? s.bass : 0) * e + 1.1 * Math.min(this.flash, 1), on);
    }
  }

  /** Blends two poses: `k` of the way from a to b. */
  function mixPose(a, b, k) {
    const out = {};
    for (const key in b) out[key] = lerp(a[key], b[key], k);
    return out;
  }

  Dance.MOODS = Object.keys(MOODS);
  J.Dance = Dance;
})(window.JellE = window.JellE || {});
