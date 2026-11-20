/*
 * Jell-E dancing (desktop pet): what it does while music plays, beat by beat.
 * The beat and how the music feels come from js/sim/groove.js; js/main.js
 * passes them in every frame and applies what comes out.
 *
 * Three things go with the music:
 *   - where it is: it bounces, sways, steps from side to side, shimmies,
 *     wiggles and twirls on its spot, and in a song's big parts it jumps
 *     around: big jumps, leaps from side to side, skipping across and back,
 *     hopping round in a ring, somersaults (`offset`, added to where it's
 *     heading: js/sim/travel.js), and its jelly follows with all its usual
 *     wobble. Its jelly lags a little behind where it's heading, so the
 *     moves are worked out a moment ahead, to land on the beat;
 *   - its shape: it squashes as it lands on a beat, stretches as it flies,
 *     and leans into a sway or a leap (`warp`, a squash, stretch and lean of
 *     the whole body as it's drawn: js/render/renderer.js). That is exactly
 *     on the beat;
 *   - its colour: it changes between the colours of a palette with the beat
 *     (every beat in a big part, every bar in a quiet one), flashes brighter
 *     on strong beats and glows with the bass (`tint`).
 * Its face goes along too (`face`: js/sim/face.js): it nods on the beat,
 * looks the way it sways, squeezes its eyes shut on a big beat, and turns
 * right round with a somersault (`roll`).
 *
 * How it dances follows the song's parts (js/sim/groove.js: `level`, 0..3,
 * and `drive`): through a break it only sways and bobs, in a light part it
 * grooves, with the full beat it dances, and in the song's biggest parts it
 * jumps around. A move lasts a phrase of eight beats, counted from where the
 * part began, so the moves change with the music. Now and then it throws a
 * jump into a part that just goes along, and takes a breather on the spot in
 * a long big one.
 *
 * When it's playing a whole song itself it knows what's coming: just before
 * a bigger part it crouches and shivers, then launches into it with a splash
 * (and a cheer, for the biggest ones). Dancing to what the computer plays,
 * it hears a part change a moment after it has, and jumps then.
 *
 * Jumping around takes room: `room` says how far it can go each way from
 * where it's sitting, and it moves its dancing over (its `stage`) so that it
 * fits: in from the edge of the screen, down from the top. DJing
 * (js/sim/dj.js), it dances inside its ring of musical droplets, and it's
 * the ring that has to fit (`room.ring`); how hard it's dancing (`vigour`)
 * is how fast the ring turns.
 *
 * Where there's no clear beat (an intro, a ballad) it floats and sways with
 * the music.
 */
(function (J) {
  'use strict';

  const { clamp, lerp, smooth, approach, approachAngle } = J.math;

  // The moods Claude can pick (desktop/music.js lists them for it), each
  // with its colours, its moves for each level of the music (0: a break, 1:
  // a light part, 2: the full beat, 3: the big parts), how big it dances,
  // whether it takes things at half the speed, and its eyes.
  const MOODS = {
    happy:  { colors: ['#ffd23f', '#ff7eb3', '#7afcff', '#9dff8a'], moves: [['sway', 'bob'], ['sway', 'bob', 'step'], ['bounce', 'step', 'shimmy', 'wiggle', 'twirl'], ['leap', 'jump', 'skip', 'flip', 'ring']], size: 1 },
    hype:   { colors: ['#ff006e', '#8338ec', '#3a86ff', '#06d6a0', '#ffbe0b'], moves: [['bob', 'sway'], ['bob', 'bounce', 'step'], ['bounce', 'step', 'shimmy', 'wiggle'], ['jump', 'leap', 'skip', 'flip', 'ring']], size: 1.2 },
    chill:  { colors: ['#4cc9f0', '#7b9cff', '#64dfdf', '#b8c0ff'], moves: [['sway'], ['sway', 'bob'], ['sway', 'bob', 'twirl'], ['bounce', 'twirl', 'step']], size: 0.75, slow: true, eyes: 'calm' },
    tender: { colors: ['#ffafcc', '#cdb4db', '#ffc8dd', '#a2d2ff'], moves: [['sway'], ['sway'], ['sway', 'bob'], ['sway', 'twirl']], size: 0.6, slow: true, eyes: 'calm' },
    sad:    { colors: ['#4361ee', '#5e60ce', '#4ea8de', '#6930c3'], moves: [['sway'], ['sway'], ['sway', 'bob'], ['sway', 'bob']], size: 0.5, slow: true, eyes: 'calm' },
    fierce: { colors: ['#ff0054', '#ff5400', '#9e0059', '#ffbd00'], moves: [['bob'], ['bob', 'step'], ['step', 'bounce', 'wiggle', 'shimmy'], ['jump', 'leap', 'skip', 'flip']], size: 1.15, eyes: 'squint' },
    dreamy: { colors: ['#c77dff', '#80ffdb', '#ffafcc', '#a2d2ff'], moves: [['sway'], ['sway', 'twirl'], ['sway', 'twirl', 'bob'], ['twirl', 'bounce', 'ring']], size: 0.7, slow: true, eyes: 'calm' },
    groovy: { colors: ['#ff7b00', '#d100d1', '#00bbf9', '#f15bb5'], moves: [['bob', 'sway'], ['bob', 'sway', 'wiggle'], ['step', 'wiggle', 'shimmy', 'bounce', 'twirl'], ['leap', 'skip', 'flip', 'jump', 'ring']], size: 1 },
  };
  // The moves that leave the ground properly (the rest stay on its spot):
  // how far each reaches to the sides (of `roam`) and up (of `jump`), and how
  // often it lands (beats).
  const AIR = {
    jump: { wide: 0, high: 1, lands: 2 },
    leap: { wide: 1, high: 0.85, lands: 2 },
    flip: { wide: 0.35, high: 1, lands: 2 },
    skip: { wide: 1, high: 0.5, lands: 1 },
    ring: { wide: 1, high: 1.35, lands: 1 },
  };
  const OPENERS = ['jump', 'leap']; // what it launches into a big part with, if the mood has them
  const PHRASE = 8;         // a move lasts this many beats (two bars)...
  const BLEND_BEATS = 1;    // ...and blends into the next over this many
  const BASE_HUE = 218;     // degrees: Jell-E's own blue (the colours are turns of hue from it)
  const WINDUP = 1.5;       // seconds before a bigger part that it crouches (or three beats, if that's less)
  const CHEER_EVERY = 8;    // seconds between cheers, at least
  const THROW_IN = 4;       // going along with the full beat, every this many phrases is a jump thrown in...
  const THROWN = 0.8;       // ...this big
  const BREATHER = 5;       // in a long big part, every this many phrases is a breather on the spot
  const STAGE_RATE = 2.5;   // per second: how quickly it moves its dancing over to where there's room...
  const STAGE_AHEAD = 2.5;  // ...which it does this many seconds before a bigger part it knows is coming
  const VIGOUR_UP = 2.2;    // per second: how quickly it gets going (how hard it's dancing: `vigour`)...
  const VIGOUR_DOWN = 0.6;  // ...and calms down

  const frac = (v) => v - Math.floor(v);
  /** 0 on the beat, up to 1 halfway to the next and back: the arc of a little hop. */
  const arc = (p) => 4 * p * (1 - p);
  const even = (n) => ((n % 2) + 2) % 2 === 0;

  /**
   * A jump, `phase` (0..1) of the way through: it lands at 0, stays down for
   * the first `contact` of it, squashed, pushes off and flies. Gives how
   * high it is (0..1), how far through its flight (`fly`, 0..1: 0 on the
   * ground), and its squash (1 as it lands; stretched as it takes off and
   * comes down, round at the top).
   */
  function hop(phase, contact, out) {
    if (phase < contact) {
      const k = phase / contact;
      out.y = 0;
      out.fly = 0;
      out.squash = 1 - 1.75 * k * k;
    } else {
      const v = (phase - contact) / (1 - contact);
      out.y = 4 * v * (1 - v);
      out.fly = v;
      out.squash = -0.75 * Math.pow(Math.abs(1 - 2 * v), 1.2);
    }
    return out;
  }
  const hopA = { y: 0, fly: 0, squash: 0 }; // (where it's going: a moment ahead)
  const hopB = { y: 0, fly: 0, squash: 0 }; // (how it looks: now)

  // skipping across and back: where it lands on each beat of the phrase (-1..1)
  const SKIP = [-1, -1 / 3, 1 / 3, 1, 1, 1 / 3, -1 / 3, -1];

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

  const newPose = () => ({ x: 0, y: 0, squash: 0, lean: 0, lookX: 0, lookY: 0, tilt: 0, spin: 0, roll: 0 });
  const NO_ROOM = { left: Infinity, right: Infinity, down: Infinity, up: Infinity };

  class Dance {
    constructor(cfg) {
      this.cfg = cfg; // config.dance
      this.on = 0;          // 0..1: how much it's dancing (it eases in and out)
      this.dancing = false; // should it be?
      this.setMood('happy');

      this.lastBeat = null; // the last whole beat it has counted
      this.level = 0;       // the level of the part it's dancing to (0..3)
      this.partStart = null; // ...and when that part began (the music's clock)
      this.anchor = 0;      // the beat its phrases count from (where the part began)
      // the move it's doing, and the one before (it blends from that): its
      // name, the beat it started on, which way it goes and how big it is
      this.now = { name: 'sway', start: 0, side: 1, size: 1 };
      this.before = { name: 'sway', start: 0, side: 1, size: 1 };
      this.move = 'sway';   // (the move's name, for whoever's watching)
      this.side = 1;        // (the next move goes the other way)
      this.phrases = 0;     // phrases danced in this part...
      this.sinceThrow = 0;  // ...and since the last jump thrown in
      this.lastT = 0;
      this.intensity = 0;   // how big it dances, 0..1 (eased)
      this.colorIndex = 0;
      this.flash = 0;       // brightness of the last strong beat, fading
      this.squeeze = 0;     // eyes squeezed shut on a big beat, fading
      this.lastCheer = -Infinity;
      this.windup = 0;      // 0..1: crouching, a bigger part about to come
      this.air = 0;         // 0..1: how far off the ground it is (of its highest jump)
      this.time = 0;
      this.stage = { x: 0, y: 0, fit: 1 }; // where it dances, from where it's sitting, and how much smaller for lack of room
      this.reach = { wide: 0, high: 0 };   // how far its moves go just now, to each side and up (before `stage.fit`)
      this.vigour = 0;      // 0..1: how hard it's dancing (taking it easy .. jumping around), eased

      // what comes out each frame (see the top)
      this.offset = { x: 0, y: 0 };
      this.warp = { sx: 1, sy: 1, lean: 0 };
      this.spin = 0;        // radians per second its body turns (twirling)
      this.tint = { hue: 0, sat: 1, gain: 1, glow: 1 };
      this.face = { eyes: 1, calm: 0, joy: 0, squint: 0, lookX: 0, lookY: 0, look: 0, tilt: 0, roll: 0, mouth: 0, wide: 0, round: 0 };
      this.poke = 0;        // a squish to give its body this frame (0: none)
      this.splash = 0;      // droplets to throw this frame
      this.cheer = false;   // a cheer this frame
      this._a = newPose();
      this._b = newPose();
      this._z = { H: 0, S: 0, J: 0, R: 0, period: 0.5 }; // (how big its moves are: see _pose)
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
        this.partStart = null;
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
     * while the chat box is under it, or it's busy); `room`: how far it can
     * go from where it's sitting, { left, right, down, up } (world units).
     * DJing, `room.ring` is its ring of droplets: { inside, wide, up, down },
     * how far its moves can go inside it (from the middle of them), and how
     * far the ring itself reaches from where it dances.
     */
    update(dt, s, t, free, room = NO_ROOM) {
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
      const period = s && s.bpm ? 60 / s.bpm : 0.5;
      const half = style.slow && period < 0.6; // (slow moods take fast songs at half speed)
      const beatTime = period * (half ? 2 : 1);
      const sizes = this._z;
      sizes.H = c.hop * style.size;
      sizes.S = c.sway * style.size;
      sizes.J = c.jump * style.size;
      sizes.R = c.roam * style.size;
      sizes.period = beatTime;

      // How big to dance: by how danceable the part is, a little more when it's loud.
      let want = 0;
      if (this.dancing && s && !s.silent) want = sure ? (0.3 + 0.7 * s.drive) * (0.88 + 0.12 * s.loud) : 0.25 + 0.4 * s.energy;
      this.intensity = approach(this.intensity, clamp(want, 0, 1), want > this.intensity ? 5 : 1.5, dt);
      const e = this.intensity;

      // ---- beats: the part of the song, a new move every phrase, colours, squishes
      let pose;
      if (sure) {
        const beat = half ? s.beat / 2 : s.beat;
        const whole = Math.floor(beat);
        // (the beat count has gone back: other music, or the same from further back. It starts afresh.)
        if (this.lastBeat !== null && whole < this.lastBeat - 1) this.lastBeat = null;
        if (this.lastBeat === null) {
          this.lastBeat = whole;
          this.partStart = s.partStart;
          this.level = s.level;
          this.anchor = whole;
          this.phrases = this.sinceThrow = 0;
          this._newMove(whole, this._pick(false), 1);
          this.before = this.now;
        } else if (s.partStart !== this.partStart) {
          this._newPart(s, t, beat, beatTime, e);
        }
        if (whole > this.lastBeat) {
          this.lastBeat = whole;
          this._onBeat(whole, s, e);
        }
        // the moves, a moment ahead for where it goes (its jelly lags behind)
        const ahead = beat + c.lead / beatTime;
        const blend = smooth(clamp((beat - this.now.start) / BLEND_BEATS, 0, 1));
        pose = Dance.pose(this.now, beat, ahead, sizes, this._a);
        if (blend < 1 && this.before !== this.now) pose = mixPose(Dance.pose(this.before, beat, ahead, sizes, this._b), pose, blend);
        this._windUp(s, t, beatTime, pose, sizes);
      } else {
        // No clear beat: it floats and sways with the music.
        const tt = this.time;
        pose = this._a;
        pose.x = 0.6 * sizes.S * Math.sin(0.9 * tt);
        pose.y = 0.35 * sizes.H * Math.sin(1.4 * tt);
        pose.squash = -0.25 * (s ? s.loud : 0);
        pose.lean = 0.35 * Math.sin(0.9 * tt + 0.6);
        pose.lookX = 0.4 * Math.sin(0.9 * tt);
        pose.lookY = 0.1 * Math.sin(1.4 * tt);
        pose.tilt = 0.1 * Math.sin(0.9 * tt + 0.3);
        pose.spin = pose.roll = 0;
        this.lastBeat = null;
      }

      // ---- what comes out
      // (Its moves are never tiny: a quiet part has small moves, done properly.)
      const k = this.on * (0.45 + 0.55 * e);
      // (a bigger part coming up, in a song it knows: it takes its place for that one already)
      const coming = sure && s.mapped && s.nextLevel > this.level && s.partEnd - t < STAGE_AHEAD ? s.nextLevel : this.level;
      this._stage(dt, sure ? coming : -1, sizes, k, free ? room : null);
      const move = free ? k * this.stage.fit : 0;
      this.offset.x = (pose.x * move + this.stage.x) * (free ? 1 : 0);
      this.offset.y = (pose.y * move + this.stage.y) * (free ? 1 : 0);
      // (never further than there's room for, even while it's still moving over)
      if (room.left + room.right > 0) this.offset.x = clamp(this.offset.x, -room.left, room.right);
      if (room.down + room.up > 0) this.offset.y = clamp(this.offset.y, -room.down, room.up);
      this.air = sizes.J > 0 ? clamp((pose.y * move) / sizes.J, 0, 1) : 0;
      this.spin = free ? pose.spin * this.on : 0;
      // (winding up for a bigger part, it crouches right down, and shivers, however quiet it is)
      const squash = clamp(Math.max(pose.squash * k, 1.5 * this.windup), -1.6, 2.2);
      if (free) this.offset.x += 0.008 * this.windup * Math.sin(this.time * 75);
      this.warp.sy = 1 - c.squash * squash;
      this.warp.sx = 1 / this.warp.sy;
      this.warp.lean = c.lean * clamp(pose.lean, -1.2, 1.2) * k;

      this._colour(dt, s, e);

      // How hard it's dancing: jumping around most of all, on its spot less,
      // just swaying hardly at all. (It takes a moment to get going, and
      // longer to calm down.)
      let hard = 0;
      if (sure && free) hard = AIR[this.now.name] ? 0.7 + 0.3 * clamp((e - 0.7) / 0.25, 0, 1) : 0.5 * clamp((e - 0.45) / 0.45, 0, 1);
      this.vigour = approach(this.vigour, hard, hard > this.vigour ? VIGOUR_UP : VIGOUR_DOWN, dt);

      const f = this.face;
      f.look = this.on * 0.8;
      f.lookX = clamp(pose.lookX, -1, 1);
      f.lookY = clamp(pose.lookY, -1, 1);
      f.tilt = pose.tilt * k;
      f.roll = free ? pose.roll * this.on : 0;
      this.squeeze = Math.max(this.squeeze - dt * 3, 0);
      const calm = style.eyes === 'calm';
      // Calm moods: eyes closed, feeling it, opening now and then.
      const closed = calm ? 0.5 + 0.5 * Math.sin(this.time * 0.7) > 0.35 : false;
      f.eyes = this.squeeze > 0 || closed ? 0 : 1;
      f.calm = calm && this.squeeze === 0 ? 1 : 0;
      f.squint = style.eyes === 'squint' ? 0.6 * this.on : 0;
      // (sparkles in the big parts; calm songs: none just for being loud)
      f.joy = (sure && this.level >= 3 && e > 0.7 && !style.slow) || this.squeeze > 0.5 ? 1 : 0;
      f.mouth = (this.squeeze > 0.6 && e > 0.7) || (this.air > 0.5 && this.level >= 3 && !style.slow) ? 0.45 : 0;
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
      this.air = 0;
      this.tint.hue = 0;
      this.tint.sat = this.tint.gain = this.tint.glow = 1;
      this.face.look = 0;
      this.face.roll = 0;
      this.intensity = 0;
      this.stage.x = this.stage.y = 0;
      this.stage.fit = 1;
      this.reach.wide = this.reach.high = 0;
      this.vigour = 0;
    }

    // ---- the song's parts, phrases and moves ------------------------------------

    /**
     * The music has gone into another part (js/sim/groove.js): phrases count
     * from where it began, with a new move, and into a bigger part it
     * launches with a splash.
     */
    _newPart(s, t, beat, beatTime, e) {
      const was = this.level;
      this.partStart = s.partStart;
      this.level = s.level;
      // (the beat the part began on: it may only just have been heard)
      const since = Number.isFinite(s.partStart) ? clamp((t - s.partStart) / beatTime, 0, 4) : 0;
      this.anchor = Math.round(beat - since);
      this.phrases = 0;
      this.sinceThrow = 1;
      const bigger = this.level > was && this.level >= 2;
      const opener = bigger && this.level === 2 && !this.style.slow && this.style.moves[3].filter((m) => OPENERS.includes(m));
      if (opener && opener.length) {
        // (into the full beat: it opens with a jump)
        this.sinceThrow = 0;
        this._newMove(this.anchor, opener[Math.floor(Math.random() * opener.length)], THROWN);
      } else {
        this._newMove(this.anchor, this._pick(bigger), 1);
      }
      if (!bigger) return;
      // Into a bigger part: straight from its crouch into the first jump.
      this.before = this.now;
      const far = this.level - was;
      const strong = this.level >= 3 ? 1 : 0.5;
      const slow = this.style.slow; // (gentler, for a slow song)
      this.splash = Math.round((slow ? 3 : 5 + 5 * strong) * (far > 1 ? 1 : 0.7));
      this.poke = slow ? 0.3 : 0.35 + 0.25 * strong;
      this.flash = 1 + 0.4 * strong;
      this.squeeze = 0;
      this.colorIndex = (this.colorIndex + 1) % this.palette.length;
      if (strong === 1 && !slow && t - this.lastCheer > CHEER_EVERY) {
        this.cheer = true;
        this.lastCheer = t;
      } else if (t < this.lastCheer) {
        this.lastCheer = -Infinity; // (the clock has gone back: another song)
      }
    }

    /** Starts move `name` on beat `start`, `size` as big as it can be. */
    _newMove(start, name, size) {
      this.before = this.now;
      this.side = -this.side;
      this.now = { name, start, side: this.side, size };
      this.move = name;
    }

    /**
     * The move for a new phrase, from the mood's moves for this part of the
     * song. (`opening`: the first of a bigger part.)
     */
    _pick(opening) {
      const pools = this.style.moves;
      let pool = pools[this.level];
      if (opening && this.level >= 3) {
        const openers = pool.filter((m) => OPENERS.includes(m));
        if (openers.length) pool = openers;
      }
      const others = pool.filter((m) => m !== this.now.name);
      const from = others.length ? others : pool;
      return from[Math.floor(Math.random() * from.length)];
    }

    /** A new beat (number `n`): maybe a new phrase and move, maybe a new colour, a squish. */
    _onBeat(n, s, e) {
      const style = this.style;
      const m = this.now;
      if (n - m.start >= PHRASE) this._newPhrase(n, s);
      const every = this.level >= 3 ? 1 : this.level === 2 ? 2 : 4;
      if (n % every === 0) this.colorIndex = (this.colorIndex + 1) % this.palette.length;
      const accent = Number.isFinite(s.accent) ? clamp(s.accent, 0, 1) : 0.5;
      this.flash = Math.max(this.flash, (0.2 + 0.6 * accent) * e);
      const slow = style.slow ? 0.5 : 1;
      this.poke = Math.max(this.poke, (0.05 + 0.14 * accent * e) * slow);
      if (e > 0.72 && accent > 0.75 && (n - this.anchor) % 4 === 0 && !style.slow) this.squeeze = 1;
      // jumps land with a squish, the big ones with a splash
      const air = AIR[this.now.name];
      if (air && (n - this.now.start) % air.lands === 0 && n > this.now.start) {
        const big = air.lands > 1 ? 1 : 0.4;
        this.poke = Math.max(this.poke, 0.22 * big * e * this.now.size);
        if (air.lands > 1 && e > 0.6) this.splash = Math.max(this.splash, 3);
      }
    }

    /** A new phrase, on beat `n`: a new move for it. */
    _newPhrase(n, s) {
      // (nearly at the end of this part: it sees its move out)
      if (s.mapped && Number.isFinite(s.partEnd) && s.bpm && (s.partEnd - s.t) * (s.bpm / 60) < 3) return;
      const start = n - ((((n - this.anchor) % PHRASE) + PHRASE) % PHRASE);
      this.phrases++;
      this.sinceThrow++;
      const pools = this.style.moves;
      // Going along with the full beat: a jump thrown in now and then.
      if (this.level === 2 && this.sinceThrow >= THROW_IN && !this.style.slow) {
        const jumps = pools[3].filter((name) => AIR[name]);
        if (jumps.length) {
          this.sinceThrow = 0;
          this._newMove(start, jumps[Math.floor(Math.random() * jumps.length)], THROWN);
          return;
        }
      }
      // A long big part: a breather on the spot now and then.
      if (this.level >= 3 && this.phrases % BREATHER === BREATHER - 1) {
        const calmer = pools[2].filter((name) => !AIR[name] && name !== this.now.name);
        if (calmer.length) {
          this._newMove(start, calmer[Math.floor(Math.random() * calmer.length)], 1);
          return;
        }
      }
      this._newMove(start, this._pick(false), 1);
    }

    /**
     * A whole song: a bigger part is about to come. It crouches lower and
     * shivers as it gets nearer (and then launches into it: _newPart).
     */
    _windUp(s, t, beatTime, pose, sizes) {
      if (!s.mapped || !(s.nextLevel > s.level) || s.nextLevel < 2 || !Number.isFinite(s.partEnd)) return;
      const left = s.partEnd - t;
      const span = Math.min(WINDUP, 3 * beatTime);
      if (left > span || left < 0) return;
      const strong = s.nextLevel >= 3 ? 1 : 0.6;
      const k = smooth(clamp(1 - left / span, 0, 1)) * strong;
      this.windup = k;
      pose.x = lerp(pose.x, 0, k);
      pose.y = lerp(pose.y, -0.4 * sizes.H, k);
      pose.lean = lerp(pose.lean, 0, k);
      pose.lookY = lerp(pose.lookY, -0.3, k);
      pose.roll = lerp(pose.roll, 0, k);
      if (strong === 1) this.squeeze = Math.max(this.squeeze, k);
    }

    /**
     * Where it dances (`stage`): moved over from where it's sitting, so the
     * moves for a part of the song at `level` (the widest and highest of
     * them: it doesn't shuffle back and forth between moves; -1: no beat,
     * it just sways) fit in the `room` there is (null: it's staying put),
     * and made smaller if even that's not enough.
     */
    _stage(dt, level, sizes, k, room) {
      const st = this.stage;
      let x = 0, y = 0, fit = 1;
      this.reach.wide = this.reach.high = 0;
      if (room) {
        let wide = 1.3 * sizes.S;
        let high = 2 * sizes.H;
        const count = (names, size) => {
          for (const name of names) {
            const air = AIR[name];
            if (!air) continue;
            wide = Math.max(wide, air.wide * sizes.R * size);
            high = Math.max(high, air.high * sizes.J * size);
          }
        };
        if (level >= 0) {
          count(this.style.moves[level], 1);
          if (level === 2 && !this.style.slow) count(this.style.moves[3], THROWN);
        }
        wide *= k;
        high *= k;
        let deep = 0.5 * sizes.H * k;
        this.reach.wide = wide;
        this.reach.high = high;
        // DJing: its moves keep inside its ring of droplets (smaller, if the
        // ring can't be wide enough), and it's the ring that has to fit on
        // the screen.
        const ring = room.ring;
        if (ring) {
          // (its moves go `wide` to each side and `high` up: from the middle of them, this far)
          fit = Math.min(fit, Math.max(ring.inside, 0) / (Math.hypot(wide, high / 2) + 1e-6));
          wide = Math.max(wide * fit, ring.wide);
          high = Math.max(high * fit, ring.up);
          deep = Math.max(deep, ring.down);
        }
        // side to side: in from the nearer edge, or smaller if there's no room either way
        const lo = wide - room.left, hi = room.right - wide;
        if (lo > hi) {
          x = (lo + hi) / 2;
          fit = Math.min(fit, Math.max(room.left + room.right, 0) / (2 * wide + 1e-6));
        } else {
          x = clamp(0, lo, hi);
        }
        // up and down: down from the top, or smaller
        const lo2 = deep - room.down, hi2 = room.up - high;
        if (lo2 > hi2) {
          const fits = Math.max(room.down + room.up, 0) / (high + deep + 1e-6);
          y = deep * fits - room.down;
          fit = Math.min(fit, fits);
        } else {
          y = clamp(0, lo2, hi2);
        }
      }
      st.x = approach(st.x, x * this.on, STAGE_RATE, dt);
      st.y = approach(st.y, y * this.on, STAGE_RATE, dt);
      st.fit = approach(st.fit, clamp(fit, 0, 1), fit < st.fit ? 12 : STAGE_RATE, dt);
    }

    /**
     * Where a move puts Jell-E. `m` is the move ({ name, start, side, size }:
     * which one, the beat it started on, which way it goes and how big it
     * is); `beat` is the beat now (how it looks) and `ahead` a moment later
     * (where it goes); `z` has how high it hops, how far it sways, how high
     * it jumps and how far it roams (H, S, J, R), and the seconds a beat
     * takes. (Its celebrating, js/sim/feel.js, is made of the same moves.)
     */
    static pose(m, beat, ahead, z, pose) {
      const b = beat - m.start;      // beats into the move
      const a = ahead - m.start;
      const p = frac(b);
      const q = frac(a);
      const period = z.period;
      const side = m.side;
      // squashed for a moment as it lands on each beat
      const land = Math.exp((-p * period) / 0.09);
      pose.x = pose.y = pose.squash = pose.lean = pose.lookX = pose.lookY = pose.tilt = pose.spin = pose.roll = 0;
      switch (m.name) {
        case 'bounce': { // hops, landing on each beat
          const g = hop(q, 0.22, hopA);
          const now = hop(p, 0.22, hopB);
          pose.y = 2 * z.H * g.y;
          pose.squash = now.squash;
          pose.lookY = 0.25 * now.y - 0.15;
          pose.tilt = 0.06 * (even(Math.floor(b)) ? -1 : 1);
          break;
        }
        case 'sway': { // from side to side over two beats, dipping on each
          const sw = Math.sin(Math.PI * a) * side;
          pose.x = z.S * sw;
          pose.y = -0.3 * z.H * Math.exp((-q * period) / 0.15);
          pose.squash = 0.45 * land;
          pose.lean = 0.7 * Math.sin(Math.PI * b) * side;
          pose.lookX = 0.55 * sw;
          pose.tilt = -0.12 * Math.sin(Math.PI * b) * side;
          break;
        }
        case 'bob': // nodding along
          pose.y = -0.35 * z.H * Math.exp((-q * period) / 0.12);
          pose.squash = 0.5 * land;
          pose.lookY = -0.45 * land + 0.1;
          pose.tilt = 0.05 * Math.sin(Math.PI * b);
          break;
        case 'step': { // a step to one side every two beats, a hop on each
          const u = smooth(clamp(frac(a / 2) * 3, 0, 1));
          const to = even(Math.floor(a / 2)) ? side : -side;
          const g = hop(q, 0.25, hopA);
          const now = hop(p, 0.25, hopB);
          pose.x = z.S * 1.3 * lerp(-to, to, u);
          pose.y = 1.2 * z.H * g.y;
          pose.squash = 0.8 * now.squash;
          pose.lean = 0.6 * to * (1 - u) + 0.3 * to;
          pose.lookX = 0.6 * to;
          break;
        }
        case 'shimmy': // a quick shake, twice a beat
          pose.x = 0.4 * z.S * Math.sin(4 * Math.PI * a);
          pose.lean = 0.7 * Math.sin(4 * Math.PI * b);
          pose.squash = 0.5 * land;
          pose.y = 0.5 * z.H * arc(q);
          pose.tilt = 0.08 * Math.sin(4 * Math.PI * b);
          break;
        case 'wiggle': { // leaning one way, then the other, snapping on each beat
          const way = even(Math.floor(b)) ? -side : side;
          const snap = 1 - Math.exp((-p * period) / 0.07);
          pose.lean = way * (0.2 + 0.8 * snap);
          pose.x = 0.55 * z.S * way * snap;
          pose.y = 0.6 * z.H * arc(q);
          pose.squash = 0.55 * land;
          pose.tilt = 0.14 * way * snap;
          pose.lookX = 0.4 * way;
          break;
        }
        case 'twirl': { // round in a little circle over a bar, spinning as it goes
          const angle = (Math.PI / 2) * a * side;
          pose.x = 0.9 * z.S * Math.sin(angle);
          pose.y = 0.6 * z.S * (1 - Math.cos(angle));
          pose.spin = (2 * Math.PI * side) / (4 * period);
          pose.squash = 0.4 * land;
          pose.lookX = 0.5 * Math.cos(angle) * side;
          break;
        }
        case 'jump': { // big jumps on the spot, landing every other beat
          const g = hop(frac(a / 2), 0.16, hopA);
          const now = hop(frac(b / 2), 0.16, hopB);
          pose.y = z.J * g.y;
          pose.squash = 1.6 * now.squash;
          pose.lookY = 0.5 * now.y - 0.2;
          break;
        }
        case 'leap': { // from one side to the other, landing every other beat
          const g = hop(frac(a / 2), 0.18, hopA);
          const now = hop(frac(b / 2), 0.18, hopB);
          const from = even(Math.floor(a / 2)) ? -side : side; // (where this jump takes off from)
          const going = even(Math.floor(b / 2)) ? side : -side;
          pose.x = z.R * from * (1 - 2 * g.fly);
          pose.y = 0.85 * z.J * g.y;
          pose.squash = 1.5 * now.squash;
          pose.lean = 0.9 * going * Math.sin(Math.PI * now.fly);
          pose.lookX = 0.8 * going * (now.fly > 0 ? 1 : 0.4);
          pose.lookY = 0.3 * now.y;
          pose.tilt = 0.18 * going * Math.sin(Math.PI * now.fly);
          break;
        }
        case 'flip': { // a jump with a somersault, drifting to one side and back
          const g = hop(frac(a / 2), 0.2, hopA);
          const now = hop(frac(b / 2), 0.2, hopB);
          const from = even(Math.floor(a / 2)) ? -side : side;
          const way = even(Math.floor(b / 2)) ? side : -side;
          pose.x = 0.35 * z.R * from * (1 - 2 * g.fly);
          pose.y = z.J * g.y;
          pose.squash = 1.4 * now.squash;
          pose.roll = -2 * Math.PI * way * smooth(now.fly);
          pose.spin = now.fly > 0 ? (-2 * Math.PI * way) / (2 * period * 0.8) : 0;
          pose.lookY = 0.2;
          break;
        }
        case 'skip': { // hops across and back, one on each beat
          const i = ((Math.floor(a) % PHRASE) + PHRASE) % PHRASE;
          const j = ((Math.floor(b) % PHRASE) + PHRASE) % PHRASE;
          const g = hop(q, 0.22, hopA);
          const now = hop(p, 0.22, hopB);
          const going = Math.sign(SKIP[(j + 1) % PHRASE] - SKIP[j]) * side;
          pose.x = z.R * side * lerp(SKIP[i], SKIP[(i + 1) % PHRASE], g.fly);
          pose.y = 0.5 * z.J * g.y;
          pose.squash = 1.1 * now.squash;
          pose.lean = 0.7 * going * Math.sin(Math.PI * now.fly);
          pose.lookX = 0.7 * going;
          pose.tilt = 0.1 * going;
          break;
        }
        case 'ring': { // hopping round in a ring, a hop on each beat, once round in a phrase
          const turn = (2 * Math.PI) / PHRASE;
          const i = Math.floor(a);
          const g = hop(q, 0.22, hopA);
          const now = hop(p, 0.22, hopB);
          const angle = turn * (i + g.fly) * side;
          pose.x = z.R * Math.sin(angle);
          pose.y = 0.35 * z.R * (1 - Math.cos(angle)) + 0.4 * z.J * g.y;
          pose.squash = 1.1 * now.squash;
          const facing = turn * (Math.floor(b) + now.fly) * side;
          pose.lean = 0.6 * Math.cos(facing) * side * Math.sin(Math.PI * now.fly);
          pose.lookX = 0.7 * Math.cos(facing) * side;
          pose.lookY = 0.4 * Math.sin(facing);
          break;
        }
      }
      if (m.size !== 1) {
        pose.x *= m.size;
        pose.y *= m.size;
      }
      return pose;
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

  /** Blends two poses: `k` of the way from a to b (into b). */
  function mixPose(a, b, k) {
    for (const key in b) b[key] = lerp(a[key], b[key], k);
    return b;
  }

  Dance.MOODS = Object.keys(MOODS);
  Dance.tintOf = tintOf; // (the musical droplets' colours are worked out the same way: js/sim/dj.js)
  // Its moves, for celebrating with (js/sim/feel.js): the same jumps, leaps and somersaults, without the music.
  Dance.AIR = AIR;
  Dance.newPose = newPose;
  Dance.mixPose = mixPose;
  J.Dance = Dance;
})(window.JellE = window.JellE || {});
