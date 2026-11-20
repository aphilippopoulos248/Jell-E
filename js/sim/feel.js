/*
 * Jell-E's feelings (desktop pet): it's happy for you when something good
 * has happened to you, it feels for you when something bad has, and it gets
 * upset with you when you're mean to it, until you say sorry.
 *
 * Claude says which, and how much, with a tag at the start of its reply
 * (desktop/feel.js): 'celebrate', 'comfort' or 'upset', from 1 (a little) to
 * 3 (a lot), or 'forgive'. js/main.js passes that in (start) and applies what
 * comes out every frame, the way it does for dancing (js/sim/dance.js): where
 * it is (`offset`, added to where it's heading), its shape (`warp`), how big
 * it is (`size`), its colour (`tint`), its face (`face`: js/sim/face.js), and
 * its squishes, splashes and cheers (`poke`, `splash`, `cheer`, `giggle`).
 *
 * Celebrating: it gasps, eyes wide and shining, crouches, and jumps for joy.
 * What it does is made of its dance moves (js/sim/dance.js), without the
 * music, at a beat of its own: a happy hop or two for a little win; big
 * jumps for something you worked for; and for the big ones a whole routine,
 * leaping from side to side and turning a somersault, a different one each
 * time. It changes colour as it lands, and at the top of its jumps it sets
 * off jelly fireworks: colourful droplets that fly out and fall (pack,
 * packTints: drawn with it, like its musical droplets). It ends on a
 * "ta-da!", stretched up tall, and stays bubbly for a while after (`glee`):
 * it glows a little, giggles, and can't help a hop now and then.
 * Already dancing to music, or busy with something, it keeps to that, and
 * celebrates with its face, a flash and the fireworks.
 *
 * Feeling for you: an "oh!" (eyes wide), then its face falls: worried
 * brows, drooping eyes, a little frown (`sad`). It sags and spreads, its
 * colour drains and its glow dims, its head tilts, and it comes a little
 * closer to your cursor. It looks down, and up at you. When it's something
 * that really hurts its eyes go wet (`shine`), and for the heavy things
 * tears well up, one eye and then the other, roll down its cheeks and melt
 * back in (`tears`), its lip trembling. Now and then it sighs: a breath in,
 * then it sinks, eyes closed.
 *
 * Upset with you: a start (eyes wide: "what?!"), then it bristles. Its brows
 * come down, its eyes narrow and glare at your cursor, its mouth sets in a
 * pout (`cross`), an anger mark throbs by its head (`mark`). It puffs
 * itself up (`size`), flushes from blue through purple to red, the more
 * upset the redder, and leans back from you; when it's really cross it
 * stamps, and fumes: little puffs of steam off the top of its head. Then
 * it sulks: it turns away with a "hmph!", eyes shut and nose in the air,
 * and looks back to glare at you. It backs off from your cursor when that
 * comes close, puffing up some more, and a click on it gets a huff. It
 * stays like that until you say sorry (or, after a good while, it simmers
 * down by itself). Forgiving you, it lets its breath out and deflates, its
 * colour comes back, it looks at you with soft eyes, and then it's glad
 * again: a little hop and a giggle.
 *
 * Sad or upset, it doesn't dance (`hush`), and a click on it isn't a cheer
 * (`soft`: sad, it leans into it; `guarded`: upset, it huffs).
 *
 * A feeling doesn't switch off: it stays for a while (longer the bigger the
 * news), then wears off slowly, and it perks up with a little wobble once
 * it's itself again. And the latest one wins: good news cuts sadness short,
 * bad news a celebration.
 *
 * Everything here is in world units, in its dance's measure (js/main.js:
 * danceReach, roomToDance).
 */
(function (J) {
  'use strict';

  const { clamp, lerp, smooth, smoothstep, rand, approach, approachAngle } = J.math;
  const Dance = J.Dance;

  // What it does to celebrate, by how big the news is: a few routines each
  // (it picks one), a routine being dance moves, each with how many beats it
  // lasts and how big it is (of that level's size: config.feel.size).
  const ROUTINES = [
    [ // a little win: a happy hop or two
      [['bounce', 3, 1.5]],
      [['bounce', 2, 1.5], ['wiggle', 2, 1]],
      [['jump', 2, 0.6], ['shimmy', 2, 1]],
    ],
    [ // something you worked for: jumping for joy
      [['jump', 4, 0.95], ['wiggle', 2, 1]],
      [['jump', 2, 0.95], ['leap', 4, 0.75], ['shimmy', 2, 1]],
      [['jump', 2, 0.95], ['flip', 2, 0.9], ['wiggle', 2, 1]],
    ],
    [ // the big ones: a whole celebration
      [['jump', 2, 1], ['leap', 4, 1], ['flip', 2, 1], ['jump', 2, 1.1], ['shimmy', 2, 1]],
      [['jump', 2, 1], ['flip', 2, 1], ['leap', 4, 1], ['jump', 2, 1.1], ['wiggle', 2, 1]],
      [['jump', 4, 1], ['ring', 8, 0.8], ['flip', 2, 1], ['jump', 2, 1.1]],
    ],
  ];
  const HOP = [['bounce', 1, 1.4]];  // still bubbly afterwards: a little hop now and then
  const BLEND = 1;                   // beats: one move blends into the next over this many
  const PRE = [0.3, 0.5, 0.62];      // seconds of gasp and crouch before it jumps, by level
  const TADA = 1.3;                  // beats: the "ta-da!" at the end, stretched up tall...
  const OUTRO = 2.4;                 // ...and by this many beats after its last move, it's over
  const BURSTS = [1, 2, 9];          // how many times it sets off fireworks, at most...
  const BURST = [5, 7, 9];           // ...and how many droplets each time
  const SPLASH = [3, 6, 10];         // droplets it splashes as it jumps off
  const STAGE_RATE = 6;              // per second: how quickly it moves over to where there's room to celebrate...
  const STAGE_BACK = 2.5;            // ...and back afterwards
  const HOP_EVERY = [2.2, 4.6];      // seconds between its little hops afterwards
  // The colours it turns as it celebrates (and its fireworks' colours).
  const PARTY = ['#ffd23f', '#ff5d8f', '#7afcff', '#9dff8a', '#ff9f1c', '#c77dff'].map(Dance.tintOf);

  // Feeling for you
  const OH = 0.32;                   // seconds of "oh!" before its face falls (or, upset, hardens)
  const SIGH = 2.6;                  // seconds a sigh takes: a breath in (the first third), then it sinks, eyes closed
  const SIGH_EVERY = [5, 9];         // seconds between sighs
  const WELL = 0.9;                  // seconds a tear takes to well up...
  const ROLL = 1.5;                  // ...and to roll down its cheek
  const TEARS = 5;                   // tears it sheds for one piece of news, at most
  const TEAR_EVERY = [2.6, 5.5];     // seconds from one tear to the next (longer and longer)
  const NEAR_FROM = 0.45;            // it only comes closer to a cursor that's further away than this (it never crowds it)

  // Upset with you
  const HOT = { hue: 2.12, sat: 1.08, gain: 1.05 }; // the red it goes when it's as upset as it gets: this turn of its blue (less upset: on the way there, through purple and pink)
  const STAMP = [['bounce', 3, 0.9]];  // really cross: it stamps
  const STAMP_BEAT = 0.27;             // ...this many seconds a stamp
  const HMPH = [1.5, 2.3];             // seconds it turns away for, eyes shut, nose in the air...
  const GLARE = [2.6, 5];              // ...and glares at you for, in between
  const STEAM = PARTY.length;          // (its puffs of steam are droplets too, like its fireworks: this is their colour's number)
  const STEAM_TINT = { hue: 0, sat: 0.18, gain: 1.5 };
  const BACK_FROM = 0.7;               // it backs off from a cursor nearer than this
  const RELIEF = 1.3;                  // seconds, forgiving you, from letting its breath out to being glad again

  const frac = (v) => v - Math.floor(v);

  class Feel {
    /** `cfg` is config.feel, `moves` config.dance (how big its moves are). */
    constructor(cfg, moves) {
      this.cfg = cfg;
      this.moves = moves;
      this.time = 0;

      // celebrating
      this.act = null;       // what it's doing: { level, moves, total, pre, t, ... } (see _routine), or null
      this.on = 0;           // 0..1: how much of its moves shows (it eases in and out)
      this.flash = 0;        // brightness of its last landing, fading
      this.colorIndex = 0;
      this.glee = 0;         // 0..1: still bubbly after celebrating
      this.gleeTime = 1;     // ...for this many seconds, from 1
      this.nextHop = 0;      // seconds until its next little hop
      this.stage = { x: 0, y: 0, fit: 1, toX: 0, toY: 0 }; // where it celebrates, from where it's sitting (and where that's heading: it moves over), and how much smaller for lack of room
      this.box = null;       // the box around all of a celebration, fireworks included ([x0, y0, x1, y1], world units: for its canvas), or null
      this._box = [0, 0, 0, 0];

      // how it feels about you just now: sad for you, or cross with you
      this.mood = null;      // { kind: 'sad' | 'cross', level, depth, hold, ease, t }, or null
      this.sad = 0;          // 0..1: how sad it is for you right now
      this.cross = 0;        // 0..1: how upset it is with you right now
      this.sigh = -1;        // seconds into a sigh (-1: it isn't)
      this.nextSigh = 0;
      this.tearsLeft = 0;
      this.nextTear = 0;
      this.tearSide = 0;     // which eye the next tear is from (0 left, 1 right)
      this.drops = [{ size: 0, roll: 0, t: -1 }, { size: 0, roll: 0, t: -1 }]; // the tear under each eye
      this.near = { x: 0, y: 0 }; // how far it has come toward your cursor (or backed off from it)
      this.side = 1;         // which side your cursor is on: it leans and tilts its head that way (or, cross, the other)
      this._sag = 0;         // how far it sags (of config.feel.droop): how sad it is, with its sighs
      this._bristle = 0;     // 0..1: bristling as its face hardens (it shakes)
      this._bristled = false; // ...which it has done, for this upset
      this._exhale = 0;      // 0..1: letting its breath out as it forgives you
      this._wasCross = 0;    // how upset it was when you said sorry
      this.huff = 0;         // a huff, fading: it puffs up some more for a moment
      this.hmph = -1;        // seconds left of turning away from you (-1: it's glaring at you)
      this.nextHmph = 0;
      this.steam = 0;        // puffs of steam still to come...
      this.nextSteam = 0;    // ...the next one in this many seconds
      this.guard = 0;        // 0..1: your cursor is close, and it doesn't like it
      this.relief = -1;      // seconds since it forgave you (-1: it hasn't just)

      // flattered: you said something nice about it, and it blushes
      this.flattered = 0;    // 0..1: how pink its cheeks are
      this.flatterT = 0;     // seconds it stays that pink...
      this.flatterDepth = 0; // ...and how pink that is
      this._shy = false;     // a bashful giggle to come, next frame

      // what comes out each frame (see the top)
      this.offset = { x: 0, y: 0 };
      this.warp = { sx: 1, sy: 1, lean: 0 };
      this.size = 1;         // how big it is, of its usual size (it puffs itself up)
      this.spin = 0;         // radians per second its body turns (a somersault, a twirl)
      this.tint = { hue: 0, sat: 1, gain: 1, glow: 1 };
      // (like the dance's face, plus: `act` how much of its face this takes
      // over, `sad`, `shine`, `tremble`, `tears`: the size of the tear under
      // each eye and how far down the cheek it is, `cross`, `mark`: its
      // anger mark, and `glee`)
      this.face = {
        act: 0, eyes: 1, calm: 0, joy: 0, squint: 0, blush: 0, lookX: 0, lookY: 0, look: 0, tilt: 0, roll: 0, mouth: 0, wide: 0, round: 0,
        sad: 0, shine: 0, tremble: 0, tears: [0, 0, 0, 0], cross: 0, mark: 0, glee: 0,
      };
      this.poke = 0;         // a squish to give its body this frame (0: none)
      this.splash = 0;       // droplets to throw this frame
      this.cheer = false;    // a cheer this frame
      this.giggle = false;   // a giggle this frame

      // its fireworks (and its steam): droplets with colours of their own
      const n = (this.max = cfg.sparks);
      this.sx = new Float32Array(n);
      this.sy = new Float32Array(n);
      this.svx = new Float32Array(n);
      this.svy = new Float32Array(n);
      this.sr = new Float32Array(n);
      this.sage = new Float32Array(n);
      this.slife = new Float32Array(n); // (0: none)
      this.scolor = new Uint8Array(n);
      this.sparkCount = 0;
      this._packed = [];

      this._a = Dance.newPose();
      this._b = Dance.newPose();
      this._z = { H: 0, S: 0, J: 0, R: 0, period: cfg.beat };
    }

    // ---- what's asked of it -----------------------------------------------------

    /**
     * Claude's reply says how it feels: `feeling` is 'celebrate', 'comfort',
     * 'upset' or 'blush', with `level` 1 (a little) to 3 (a lot), or 'forgive'.
     */
    start(feeling, level) {
      level = clamp(Math.round(Number(level) || 2), 1, 3);
      if (feeling === 'celebrate') this._celebrate(level);
      else if (feeling === 'comfort') this._moody('sad', level);
      else if (feeling === 'upset') this._moody('cross', level);
      else if (feeling === 'forgive') this._forgive();
      else if (feeling === 'blush') this._blush(level);
    }

    /** You complimented it: it blushes (pinker and longer for a bigger compliment), with a bashful giggle. */
    _blush(level) {
      const c = this.cfg;
      this.flatterDepth = Math.max(c.blush[level - 1], this.flatterT > 0 ? this.flatterDepth : 0);
      this.flatterT = Math.max(this.flatterT, c.blushHold[level - 1]);
      this._shy = true;
    }

    /** Clicked while it's sad for you: a gentle one. It leans into it (and doesn't sigh for a bit). */
    touched() {
      this.nextSigh = Math.max(this.nextSigh, 3);
    }

    /** Clicked while it's upset with you: it huffs, and turns away. */
    prodded() {
      this.huff = 1;
      this.hmph = rand(HMPH[0], HMPH[1]);
      if (this.mood && this.mood.level >= 3) this.steam = Math.max(this.steam, 1);
    }

    /** Is it too sad for you, or too cross with you, to dance? */
    get hush() {
      return this.sad > 0.3 || this.cross > 0.3;
    }

    /** Sad for you: a click on it should be a gentle one. */
    get soft() {
      return this.sad > 0.2;
    }

    /** Upset with you: a click on it gets a huff. */
    get guarded() {
      return this.cross > 0.2;
    }

    /** Is it jumping about (so its speech bubble shouldn't jump with it)? */
    get jumping() {
      return this.on > 0.05;
    }

    /** Does any of it show (its shape, its colour)? */
    get shows() {
      return this.on > 1e-3 || this.sad > 1e-3 || this.cross > 1e-3 || this.glee > 1e-3 || this.flash > 0.01 ||
        this.relief >= 0 || Math.abs(this.tint.hue) > 1e-3 || Math.abs(this.tint.sat - 1) > 1e-3;
    }

    /** Is something going on that should be drawn at the full frame rate? */
    get lively() {
      if (this.act || this.on > 1e-3 || this.sparkCount > 0 || this.flash > 0.01 || this.sigh >= 0) return true;
      if (this.drops[0].t >= 0 || this.drops[1].t >= 0) return true;
      if (this.huff > 0.02 || this.steam > 0 || this.relief >= 0 || this.guard > 0.02) return true;
      return !!this.mood && this.mood.t < 2.5; // (its face falling, or hardening)
    }

    /** Moves its fireworks by (dx, dy) at once (onto another screen, with Jell-E). */
    shift(dx, dy) {
      for (let i = 0; i < this.max; i++) {
        this.sx[i] += dx;
        this.sy[i] += dy;
      }
    }

    _celebrate(level) {
      // Good news: no more sadness, or sulking (it's gone in a moment).
      this._clearMood();
      const a = this.act;
      if (a && a.level >= level && !a.hop) return; // (it's at it already)
      this.act = this._routine(ROUTINES[level - 1][Math.floor(Math.random() * 3)], level, PRE[level - 1]);
      this.glee = 0;
    }

    /** Bad news ('sad': it feels for you), or you were mean to it ('cross': it's upset with you). */
    _moody(kind, level) {
      const c = this.cfg;
      // No more celebrating.
      this.act = null;
      this.glee = 0;
      this.relief = -1;
      const was = this.mood && this.mood.kind === kind ? this.mood : null;
      if (!was) this._clearMood();
      const i = (was ? Math.max(level, was.level) : level) - 1;
      const feeling = kind === 'sad' ? this.sad : this.cross;
      // (already feeling it: no "oh!", it just goes on, or gets worse)
      this.mood = {
        kind, level: i + 1, depth: c.depth[i], t: was && feeling > 0.2 ? OH : 0,
        hold: (kind === 'sad' ? c.hold : c.grudge)[i], ease: (kind === 'sad' ? c.ease : c.cool)[i],
      };
      if (kind === 'sad') {
        this.nextSigh = rand(3.5, 5.5);
        if (i + 1 >= 3) {
          this.tearsLeft = TEARS;
          this.nextTear = this.mood.t + rand(1.3, 1.8);
          this.tearSide = Math.random() < 0.5 ? 0 : 1;
        }
      } else {
        this.hmph = -1;
        this.nextHmph = rand(2.2, 3.2);
        this.steam = i + 1 >= 3 ? 3 : 0;
        this.nextSteam = OH + 0.35;
        this._bristled = false;
      }
    }

    /** You said sorry: it isn't upset with you any more. */
    _forgive() {
      const was = this.cross;
      if (this.mood && this.mood.kind === 'cross') this._clearMood();
      this.relief = 0;
      this._wasCross = was;
    }

    _clearMood() {
      this.mood = null;
      this.sigh = -1;
      this.tearsLeft = 0;
      this.hmph = -1;
      this.steam = 0;
    }

    /**
     * A routine to do: `list` is its moves ([name, beats, size]), after
     * `pre` seconds of gasp and crouch. `kind`: 'party' (a celebration),
     * 'hop' (a little hop) or 'stamp'; `beat`: the seconds a beat takes.
     */
    _routine(list, level, pre, kind = 'party', beat = this.cfg.beat) {
      let start = 0;
      let side = Math.random() < 0.5 ? -1 : 1;
      let wide = 0, high = 0;
      const k = this.cfg.size[level - 1];
      const d = this.moves;
      const moves = list.map(([name, beats, size]) => {
        const m = { name, start, side, size, beats };
        const air = Dance.AIR[name];
        wide = Math.max(wide, (air ? air.wide * d.roam * size : 1.3 * d.sway) * k);
        high = Math.max(high, (air ? air.high * d.jump * size : 2 * d.hop * size) * k);
        start += beats;
        side = -side;
        return m;
      });
      if (kind === 'stamp') wide = 0;
      return {
        level, moves, total: start, pre, kind, hop: kind !== 'party', beat, t: 0, wide, high,
        lastWhole: -1, bursts: 0, burstKey: '', launched: false, done: false,
      };
    }

    // ---- every frame ------------------------------------------------------------

    /**
     * Moves on by `dt`. `free`: it may move around (it isn't using the
     * computer, or off somewhere); `dancing`: it's dancing to music, which
     * says where it goes; `room`: how far it can go from where it's
     * sitting, { left, right, down, up }; `reach`: how far its moves take it
     * of what's said here, and `scale` how much bigger it's drawn (zoomed
     * in: js/main.js); `at`: where it's sitting, `cr` the creature and
     * `cursor` where your cursor is ({ x, y }, world units).
     */
    update(dt, { free = true, dancing = false, room, reach = 1, scale = 1, at, cr, cursor }) {
      this.time += dt;
      this.poke = 0;
      this.splash = 0;
      this.cheer = false;
      this.giggle = false;
      if (this._shy) {
        this._shy = false;
        this.giggle = true;
      }
      this.flash *= Math.exp(-dt / 0.16);
      this.huff *= Math.exp(-dt / 0.35);
      const move = free && !dancing; // (its own moves; otherwise its face, a flash and the fireworks)

      const pose = this._a;
      pose.x = pose.y = pose.squash = pose.lean = pose.lookX = pose.lookY = pose.tilt = pose.spin = pose.roll = 0;
      const f = this.face;
      f.act = 0;
      f.eyes = 1;
      f.calm = f.joy = f.squint = f.blush = f.lookX = f.lookY = f.look = f.tilt = f.roll = f.mouth = f.wide = f.round = 0;
      f.shine = f.tremble = f.mark = 0;

      this._bubbly(dt, move);
      this._moodOn(dt, cr, cursor, at, reach, move, scale);
      const a = this.act;
      if (a) this._perform(dt, a, pose, move, cr, scale);
      this.on = approach(this.on, a && move && !a.done ? 1 : 0, a && !a.done ? 14 : 5, dt);

      // ---- what comes out
      const c = this.moves;
      const on = this.on;
      const sad = this.sad;
      const cross = this.cross;
      this._stage(dt, a && move ? a : null, room);
      const k = on * this.stage.fit;
      // (bristling: it shakes)
      const shake = 0.005 * this._bristle * Math.sin(this.time * 70) * (move ? 1 : 0);
      this.offset.x = (pose.x * k + this.stage.x) + this.near.x + shake;
      this.offset.y = (pose.y * k + this.stage.y) + this.near.y;
      if (room) {
        // (never further than there's room for)
        if (room.left + room.right > 0) this.offset.x = clamp(this.offset.x, -room.left, room.right);
        if (room.down + room.up > 0) this.offset.y = clamp(this.offset.y, -room.down, room.up);
      }
      this.spin = pose.spin * on;
      const squash = clamp(pose.squash * on, -1.6, 2.2);
      // sad, it sags; cross, it draws itself up; forgiving you, it lets its breath out
      const stand = (1 - this.cfg.droop * this._sag) * (1 + 0.05 * cross) * (1 - 0.07 * this._exhale);
      this.warp.sy = (1 - c.squash * squash) * stand;
      this.warp.sx = 1 / this.warp.sy;
      this.warp.lean = c.lean * clamp(pose.lean, -1.2, 1.2) * on + (0.09 * sad - (0.07 + 0.07 * this.guard) * cross) * this.side;
      this.size = 1 + this.cfg.puff * cross * (1 + 0.35 * this.huff + 0.3 * this.guard);

      this._colour(dt, a, move);

      // its face: celebrating, sad for you, upset with you, or forgiving you
      if (a && a.kind === 'party' && !a.done) {
        if (move) {
          f.look = 0.8 * Math.max(on, a.t < a.pre ? 1 : 0);
          f.lookX = clamp(pose.lookX, -1, 1);
          f.lookY = clamp(f.lookY + pose.lookY, -1, 1);
          f.tilt = pose.tilt * on;
          f.roll = pose.roll * on;
        }
      } else if (this.relief >= 0) {
        this._reliefFace(f);
      } else if (this.mood ? this.mood.kind === 'cross' : cross > sad) {
        this._crossFace(f, cross);
      } else if (sad > 0 || this.mood) {
        this._sadFace(f, sad);
      }
      // (dancing to music, or busy: its face stays as it is, and cheers)
      if (a && a.kind === 'party' && !move) f.act = 0;
      f.sad = sad;
      f.cross = cross;
      f.glee = this.glee;
      // its blush: only when you've complimented it (in quickly, out slowly)
      this.flatterT = Math.max(0, this.flatterT - dt);
      const pink = this.flatterT > 0 ? this.flatterDepth : 0;
      this.flattered = approach(this.flattered, pink, pink > this.flattered ? 4 : 0.6, dt);
      f.blush = this.flattered;
      const [left, right] = this.drops;
      f.tears[0] = left.size;
      f.tears[1] = left.roll;
      f.tears[2] = right.size;
      f.tears[3] = right.roll;

      this._sparks(dt);
      this._keep(a && move ? a : null, at, reach, scale);
    }

    // ---- celebrating ------------------------------------------------------------

    /** A celebration (or a little hop, or stamping), `dt` further on: where its moves put it (`pose`), its face, and what happens on the way. */
    _perform(dt, a, pose, move, cr, scale) {
      const c = this.cfg;
      const d = this.moves;
      const f = this.face;
      const level = a.level;
      const big = a.kind === 'party';
      const stamp = a.kind === 'stamp';
      a.t += dt;
      const beat = (a.t - a.pre) / a.beat;

      if (!a.launched && big) {
        // "oh!!": a gasp, eyes wide and shining, then a crouch, shivering, eyes squeezed shut
        const u = clamp(a.t / a.pre, 0, 1);
        const gasp = 1 - smoothstep(0.4, 0.62, u);
        const crouch = smoothstep(0.45, 1, u);
        f.act = 1;
        f.eyes = crouch > 0.5 ? 0 : 1;
        f.shine = gasp;
        f.mouth = 0.34 * gasp;
        f.round = 0.9;
        f.wide = -0.3;
        f.lookY = 0.25 * gasp - 0.3 * crouch;
        if (move) {
          pose.squash = -0.45 * gasp * (1 - crouch) + 1.4 * crouch;
          pose.y = 0.6 * d.hop * gasp * (1 - crouch) - 0.4 * d.hop * crouch;
          pose.x = 0.007 * crouch * Math.sin(this.time * 75);
        }
        if (beat < 0) {
          if (move) this.on = Math.max(this.on, smoothstep(0, 0.3, u)); // (the gasp and the crouch show at once)
          return;
        }
      }
      if (!a.launched) {
        // off it goes
        a.launched = true;
        if (big) {
          this.cheer = true;
          this.poke = 0.3 + 0.1 * level;
          this.splash = SPLASH[level - 1];
          this.flash = 1.3;
          this.colorIndex = Math.floor(Math.random() * PARTY.length);
        } else if (!stamp) {
          this.giggle = true;
        }
      }
      const last = a.moves[a.moves.length - 1];
      const whole = Math.floor(beat);

      if (!move && big) {
        // Dancing already, or busy: its face, a flash and the fireworks, about as often as it'd jump.
        if (whole > a.lastWhole) {
          a.lastWhole = whole;
          if (whole % 2 === 0 && whole > 0 && whole < a.total) {
            this.flash = Math.max(this.flash, 0.8);
            this.cheer = true;
          }
        }
        if (beat < a.total && frac(beat / 2) > 0.3) this._burst(a, `d:${Math.floor(beat / 2)}`, cr, scale);
      }

      if (beat < a.total) {
        // the move it's on (blending in from the one before)
        let i = 0;
        while (i < a.moves.length - 1 && beat >= a.moves[i + 1].start) i++;
        const m = a.moves[i];
        const z = this._z;
        const size = c.size[level - 1];
        z.H = d.hop * size;
        z.S = d.sway * size;
        z.J = d.jump * size;
        z.R = d.roam * size;
        z.period = a.beat;
        const ahead = beat + d.lead / a.beat; // (its jelly trails where it's heading: js/sim/dance.js)
        Dance.pose(m, beat, ahead, z, pose);
        const blend = smooth(clamp((beat - m.start) / BLEND, 0, 1));
        if (i > 0 && blend < 1) Dance.mixPose(Dance.pose(a.moves[i - 1], beat, ahead, z, this._b), pose, blend);
        if (stamp) pose.squash *= 1.5; // (down hard)

        const air = Dance.AIR[m.name];
        const lands = air ? air.lands : 1;
        const into = beat - m.start;
        if (move && whole > a.lastWhole) {
          a.lastWhole = whole;
          const n = whole - m.start;
          if (whole > 0 && n % lands === 0) {
            // it lands: a squish, a new colour, and a splash for the big jumps
            const hard = air && lands > 1 ? 1 : 0.4;
            this.poke = Math.max(this.poke, stamp ? 0.3 : (big ? 0.24 : 0.14) * hard * m.size);
            this.flash = Math.max(this.flash, big ? 0.5 + 0.4 * hard : 0);
            if (big) this.colorIndex = (this.colorIndex + 1) % PARTY.length;
            if (big && hard === 1 && level >= 2) this.splash = Math.max(this.splash, 3);
            if (stamp) this.huff = Math.max(this.huff, 0.7);
          }
        }
        // fireworks at the top of a jump
        if (move && big && (air ? lands > 1 : m.name === 'bounce') && frac(into / lands) > (air ? 0.5 : 0.55)) {
          this._burst(a, `${i}:${Math.floor(into / lands)}`, cr, scale);
        }
        if (big) {
          const up = z.J > 0 ? clamp(pose.y / z.J, 0, 1) : 0;
          f.act = 1;
          f.eyes = m.name === 'flip' && up > 0.25 ? 1 : 0; // (happy ^ ^ eyes; wide open, going head over heels)
          f.shine = f.eyes;
          f.joy = 1;
          f.mouth = 0.5 + 0.3 * up;
          f.wide = 0.6;
        }
        return;
      }

      // "Ta-da!": it lands its last move and stretches up tall, beaming. Then it's over.
      const u = beat - a.total;
      if (whole > a.lastWhole) {
        a.lastWhole = whole;
        if (whole === a.total && move) {
          this.poke = Math.max(this.poke, stamp ? 0.3 : big ? 0.3 : 0.14);
          if (big) {
            this.cheer = true;
            this.flash = Math.max(this.flash, 1.1);
            if (level >= 2) this.splash = Math.max(this.splash, 4);
          }
        }
      }
      if (big) {
        const tada = Math.sin(Math.PI * clamp(u / TADA, 0, 1));
        if (move) {
          Dance.pose(last, a.total, a.total, this._z, pose); // (where its last move left it: on the ground)
          pose.squash = pose.squash * Math.exp(-4 * u) * (1 - tada) - 0.75 * tada;
          pose.y = 0;
          pose.x *= 1 - smoothstep(0, 0.6, u);
          pose.lean = pose.tilt = pose.spin = pose.roll = 0;
        }
        if (level >= 3 && u > 0.35) this._burst(a, 'tada', cr, scale);
        f.act = u < TADA + 0.5 ? 1 : 0;
        f.eyes = 0;
        f.joy = 1;
        f.mouth = 0.75 * (1 - smoothstep(TADA * 0.6, TADA + 0.4, u));
        f.wide = 0.6;
        f.lookY = 0.3 * tada;
      }
      if (u >= (big ? TADA * 0.75 : 0)) a.done = true; // (it eases back to itself)
      if (u >= (big ? OUTRO : 0.8)) {
        this.act = null;
        if (big) {
          // still bubbly for a while
          this.glee = 1;
          this.gleeTime = c.glow[level - 1];
          this.nextHop = rand(1.4, 2.4);
        }
      }
    }

    /** Still bubbly after celebrating: that fades, and meanwhile a little hop and a giggle now and then. */
    _bubbly(dt, move) {
      if (this.glee <= 0) return;
      this.glee = Math.max(0, this.glee - dt / this.gleeTime);
      if (this.act || this.glee < 0.3 || this.relief >= 0) return;
      this.nextHop -= dt;
      if (this.nextHop > 0) return;
      this.nextHop = rand(HOP_EVERY[0], HOP_EVERY[1]) / (0.5 + 0.5 * this.glee);
      if (move) this.act = this._routine(HOP, 1, 0, 'hop');
      else this.giggle = true;
    }

    /**
     * Where it celebrates (`stage`): moved over from where it's sitting, so
     * that routine `a`'s moves fit in the `room` there is (in from the edge
     * of the screen, down from the top), and made smaller if even that's
     * not enough.
     */
    _stage(dt, a, room) {
      const st = this.stage;
      let x = 0, y = 0, fit = 1;
      if (a && room && !a.done) {
        const wide = a.wide;
        const high = a.high;
        const lo = wide - room.left, hi = room.right - wide;
        if (lo > hi) {
          x = (lo + hi) / 2;
          fit = Math.min(fit, Math.max(room.left + room.right, 0) / (2 * wide + 1e-6));
        } else {
          x = clamp(0, lo, hi);
        }
        if (high > room.up + room.down) fit = Math.min(fit, Math.max(room.up + room.down, 0) / (high + 1e-6));
        y = clamp(0, -room.down, room.up - high * fit);
      }
      const rate = a && !a.done ? STAGE_RATE : STAGE_BACK;
      st.toX = x;
      st.toY = y;
      st.x = approach(st.x, x, rate, dt);
      st.y = approach(st.y, y, rate, dt);
      st.fit = approach(st.fit, clamp(fit, 0, 1), fit < st.fit ? 12 : STAGE_BACK, dt);
    }

    /**
     * Its colour: celebrating, the colour of the moment, flashing as it
     * lands; sad, drained and dim; cross, flushed toward red, and seething.
     */
    _colour(dt, a, move) {
      const T = this.tint;
      const party = a && a.kind === 'party' && a.launched && move ? this.on : 0; // (from when it jumps off; dancing to music, it keeps the music's colours)
      const to = PARTY[this.colorIndex % PARTY.length];
      const flash = Math.min(this.flash, 1);
      const white = clamp(this.flash - 1, 0, 0.4) * 2; // (jumping off, it flashes nearly white)
      const sad = this.sad;
      const cross = this.cross;
      const dim = this.cfg.dim;
      const hue = party > 0.5 ? to.hue : HOT.hue * cross + 0.05 * sad;
      T.hue = approachAngle(T.hue, hue, party > 0.5 ? 11 : cross > 0 ? 6 : 3.5, dt);
      T.sat = approach(T.sat, lerp(1, to.sat * (1 - 0.6 * white), party) * (1 - dim * sad) * lerp(1, HOT.sat * 1.1, cross), 10, dt);
      T.gain = lerp(1, to.gain, party) * (1 + 0.35 * flash + 0.25 * white) * (1 - 0.5 * dim * sad) * (1 + 0.12 * cross * this.huff);
      // (seething: its glow throbs)
      const seethe = cross * (0.45 + 0.25 * Math.sin(this.time * 5.5) + 0.6 * this.huff);
      T.glow = (lerp(1, 1.35, party) + 1.1 * flash + 0.3 * this.glee + seethe) * (1 - 0.65 * sad);
    }

    // ---- its fireworks ----------------------------------------------------------

    /** A free slot for a droplet, or -1 if they're all out. */
    _slot() {
      for (let s = 0; s < this.max; s++) if (this.slife[s] === 0) return s;
      return -1;
    }

    /** Sets off fireworks from the middle of creature `cr`, once for each `key` (a jump of routine `a`). */
    _burst(a, key, cr, scale) {
      if (a.burstKey === key) return;
      a.burstKey = key;
      if (a.bursts >= BURSTS[a.level - 1] || !cr) return;
      a.bursts++;
      const c = this.cfg;
      // (zoomed in, they're drawn that much bigger and fly that much further: fewer, slower)
      const count = Math.max(2, Math.round(BURST[a.level - 1] / scale));
      const turn = rand(0, Math.PI * 2);
      const j = cr.count >> 1;
      for (let n = 0; n < count; n++) {
        const i = this._slot();
        if (i < 0) return;
        // all around, more of them upward
        const angle = turn + ((n + rand(-0.3, 0.3)) / count) * Math.PI * 2;
        const speed = (c.sparkSpeed * rand(0.55, 1.1)) / Math.sqrt(scale);
        this.sx[i] = cr.cx;
        this.sy[i] = cr.cy;
        this.svx[i] = Math.cos(angle) * speed + cr.vx[j] * 0.25;
        this.svy[i] = Math.sin(angle) * speed * 0.85 + 0.3 * speed + cr.vy[j] * 0.25;
        this.sr[i] = c.sparkSize * rand(0.7, 1.25);
        this.sage[i] = 0;
        this.slife[i] = rand(0.95, 1.5);
        this.scolor[i] = Math.floor(Math.random() * PARTY.length);
      }
      this.flash = Math.max(this.flash, 0.9);
    }

    /** Fuming: a puff of steam off the top of creature `cr`'s head, to both sides. */
    _puff(cr, scale) {
      if (!cr) return;
      const top = cr.radius[cr.count >> 1] * 0.8;
      for (const side of [-1, 1]) {
        for (let n = 0; n < 3; n++) {
          const i = this._slot();
          if (i < 0) return;
          const speed = rand(0.4, 0.62) / Math.sqrt(scale);
          this.sx[i] = cr.cx + side * top * 0.5;
          this.sy[i] = cr.cy + top * 0.7;
          this.svx[i] = side * speed * rand(0.45, 0.95);
          this.svy[i] = speed * rand(0.8, 1.1);
          this.sr[i] = this.cfg.sparkSize * rand(0.6, 0.95);
          this.sage[i] = 0;
          this.slife[i] = rand(0.7, 1.0);
          this.scolor[i] = STEAM;
        }
      }
      this.huff = Math.max(this.huff, 0.8);
    }

    _sparks(dt) {
      const drag = Math.exp(-2.4 * dt);
      let count = 0;
      for (let i = 0; i < this.max; i++) {
        if (this.slife[i] === 0) continue;
        this.sage[i] += dt;
        if (this.sage[i] >= this.slife[i]) {
          this.slife[i] = 0;
          continue;
        }
        this.svy[i] += (this.scolor[i] === STEAM ? 0.12 : -0.55) * dt; // (fireworks fall; steam rises)
        this.svx[i] *= drag;
        this.svy[i] *= drag;
        this.sx[i] += this.svx[i] * dt;
        this.sy[i] += this.svy[i] * dt;
        count++;
      }
      this.sparkCount = count;
    }

    /**
     * Writes its fireworks into `out` as vec4s (x, y, radius, blend radius),
     * from slot `k` on and stopping before slot `limit`. Returns the next
     * free slot.
     */
    pack(out, k = 0, limit = Infinity) {
      this._packed.length = 0;
      for (let i = 0; i < this.max && k < limit; i++) {
        if (this.slife[i] === 0) continue;
        const u = this.sage[i] / this.slife[i];
        const r = this.sr[i] * Math.min(1, this.sage[i] / 0.08) * (1 - smoothstep(0.55, 1, u));
        if (r < 0.0015) continue;
        out[k * 4] = this.sx[i];
        out[k * 4 + 1] = this.sy[i];
        out[k * 4 + 2] = r;
        out[k * 4 + 3] = clamp(r * 2.2, 0.012, 0.04); // (a gooey strand as it leaves, then it's on its own)
        this._packed.push(i);
        k++;
      }
      return k;
    }

    /** Writes the colours of the fireworks pack() just wrote into `out`, as vec4s (turn of hue, saturation, brightness, glow), from slot `k` on. */
    packTints(out, k = 0) {
      for (const i of this._packed) {
        const steam = this.scolor[i] === STEAM;
        const t = steam ? STEAM_TINT : PARTY[this.scolor[i]];
        out[k * 4] = t.hue;
        out[k * 4 + 1] = t.sat;
        out[k * 4 + 2] = t.gain * (steam ? 1 : 1.2);
        out[k * 4 + 3] = steam ? 1.2 : 2.4;
        k++;
      }
      return k;
    }

    /**
     * The box its canvas should cover for the whole of celebration `a`
     * (`box`), around where it's sitting (`at`): where its moves take it, and
     * its fireworks. So the canvas is made once, as it gasps, not over and
     * over as it jumps and the fireworks fly (each new one is a stutter).
     */
    _keep(a, at, reach, scale) {
      const party = a && a.kind === 'party';
      if (!at || !(party || (this.box && this.sparkCount > 0))) {
        this.box = null;
        return;
      }
      if (!party) return; // (over, but for the last of the fireworks: as it was)
      const far = (0.4 * this.cfg.sparkSpeed) / 0.75 / Math.sqrt(scale) + this.cfg.sparkSize * 1.3 + 0.12; // (as far as its fireworks fly, with their glow)
      const body = 0.3; // (from its middle to its edge, with its glow and shadow, and a bit: its jelly overshoots)
      if (a.done) return; // (its last move is done: as it was, while it goes back)
      // (around where it celebrates, even while it's still on its way over there)
      const x = at.x + this.stage.toX * reach;
      const y = at.y + this.stage.toY * reach;
      const b = this._box;
      // (...and where it's sitting, which it sets off from and comes back to)
      const from = Math.min(x, at.x), to = Math.max(x, at.x);
      b[0] = from - a.wide * reach - Math.max(far, body);
      b[2] = to + a.wide * reach + Math.max(far, body);
      b[1] = Math.min(y, at.y) - body - 0.1;
      b[3] = Math.max(y, at.y) + a.high * reach + Math.max(far + 0.1, body);
      this.box = b;
    }

    // ---- sad for you, or upset with you -------------------------------------------

    /**
     * How it feels about you, `dt` further on: sad for you, or cross with
     * you, for a while, and then that wears off (`sad`, `cross`). With what
     * goes with each: its sighs and tears, its huffs, stamping and steam,
     * and how far it has come toward your `cursor`, or backed off from it
     * (`near`).
     */
    _moodOn(dt, cr, cursor, at, reach, move, scale) {
      const m = this.mood;
      let want = 0;
      if (m) {
        m.t += dt;
        const late = m.t - OH - m.hold;
        want = m.t < OH ? 0 : late < 0 ? m.depth : m.depth * Math.max(0, 1 - late / m.ease);
        if (late > m.ease) {
          // itself again: it perks up
          this._clearMood();
          this.poke = Math.max(this.poke, 0.22);
        }
      }
      const kind = this.mood ? this.mood.kind : null;
      const fresh = this.sad === 0 && this.cross === 0;
      this.sad = this._ease(this.sad, kind === 'sad' ? want : 0, dt);
      this.cross = this._ease(this.cross, kind === 'cross' ? want : 0, dt);
      const sad = this.sad;
      const cross = this.cross;
      // Which side your cursor is on (it leans toward it, or back from it).
      if (cursor && cr && fresh && (sad > 0 || cross > 0)) this.side = cursor.x < cr.cx ? -1 : 1;

      this._sag = sad;
      this._bristle = 0;
      if (m && m.t < OH) {
        const start = Math.sin((Math.PI * m.t) / OH);
        this._sag = -0.3 * start; // ("oh!": it starts up)
      }
      this._sighs(dt, sad);
      this._tears(dt, sad);
      this._sulk(dt, cross, cr, cursor, move, scale);
      this._forgiving(dt, move);

      // A little closer to you when it's sad for you: toward your cursor, if
      // that's a way off. Cross with you, it backs off from a cursor that's close.
      let nx = 0, ny = 0;
      if (move && cursor && at && reach > 0) {
        const dx = cursor.x - at.x, dy = cursor.y - at.y;
        const far = Math.hypot(dx, dy);
        let go = 0;
        if (kind === 'sad' && m.level >= 2) go = (this.cfg.near * (m.level - 1) / 2) * sad * smoothstep(NEAR_FROM, NEAR_FROM + 0.3, far);
        if (cross > 0) go = -this.cfg.near * cross * this.guard;
        if (far > 1e-3) {
          nx = ((dx / far) * go) / reach;
          ny = ((dy / far) * go * 0.5) / reach; // (mostly sideways: it's sitting down)
        }
      }
      this.near.x = approach(this.near.x, nx, cross > 0 ? 3 : 1.6, dt);
      this.near.y = approach(this.near.y, ny, cross > 0 ? 3 : 1.6, dt);
    }

    /** A feeling (0..1) on its way to `want`: up quickly, down slowly, and gone in a moment once it's over. */
    _ease(v, want, dt) {
      v = approach(v, want, want > v ? 4.5 : this.mood ? 2.5 : 3.2, dt);
      return v < 1e-3 && want === 0 ? 0 : v;
    }

    /** Sad: now and then a sigh, a breath in, then it sinks, eyes closed. */
    _sighs(dt, sad) {
      if (this.sigh >= 0) {
        this.sigh += dt;
        const u = this.sigh / SIGH;
        const breath = u < 0.33 ? -0.35 * Math.sin((Math.PI * u) / 0.33) : 0.3 * Math.sin((Math.PI * (u - 0.33)) / 0.67);
        this._sag += breath * sad;
        if (u >= 1) this.sigh = -1;
      } else if (this.mood && sad > 0.45 && this.drops[0].t < 0 && this.drops[1].t < 0) {
        this.nextSigh -= dt;
        if (this.nextSigh <= 0) {
          this.sigh = 0;
          this.nextSigh = rand(SIGH_EVERY[0], SIGH_EVERY[1]);
        }
      }
    }

    /** Very sad: tears. One wells up under an eye, rolls down the cheek and melts back in. */
    _tears(dt, sad) {
      const m = this.mood;
      if (m && this.tearsLeft > 0 && sad > 0.7 && m.t >= this.nextTear) {
        const drop = this.drops[this.tearSide];
        if (drop.t < 0) {
          drop.t = 0;
          this.tearsLeft--;
          this.tearSide = 1 - this.tearSide;
          const shed = TEARS - this.tearsLeft;
          this.nextTear = m.t + rand(TEAR_EVERY[0], TEAR_EVERY[1]) * (0.6 + 0.5 * shed);
        }
      }
      for (const drop of this.drops) {
        if (drop.t < 0) continue;
        drop.t += dt;
        drop.size = smooth(clamp(drop.t / WELL, 0, 1));
        const r = clamp((drop.t - WELL) / ROLL, 0, 1);
        drop.roll = r * r * (3 - 2 * r);
        if (drop.t >= WELL + ROLL || sad < 0.25) {
          drop.t = -1;
          drop.size = drop.roll = 0;
        }
      }
    }

    /**
     * Cross: it bristles as its face hardens (and, really cross, stamps and
     * fumes), then sulks, turning away with a "hmph!" and back to glare, and
     * minds your `cursor` coming close.
     */
    _sulk(dt, cross, cr, cursor, move, scale) {
      const m = this.mood && this.mood.kind === 'cross' ? this.mood : null;
      // (your cursor close to it: it doesn't like that)
      let close = 0;
      if (cross > 0 && cursor && cr) close = smoothstep(BACK_FROM, 0.25, Math.hypot(cursor.x - cr.cx, cursor.y - cr.cy));
      this.guard = approach(this.guard, close * (cross > 0.2 ? 1 : 0), 5, dt);
      if (!m) {
        this.hmph = -1;
        return;
      }
      const since = m.t - OH;
      if (since < 0) return;
      this._bristle = m.level >= 2 ? Math.exp(-since / 0.4) : 0.5 * Math.exp(-since / 0.25);
      if (!this._bristled) {
        // its face hardens: it puffs up with a huff, and stamps if it's really cross
        this._bristled = true;
        this.huff = 1;
        this.poke = Math.max(this.poke, 0.25 + 0.1 * m.level);
        if (m.level >= 2 && move && !this.act) this.act = this._routine(STAMP, m.level, 0, 'stamp', STAMP_BEAT);
      }
      // fuming
      if (this.steam > 0 && cross > 0.5) {
        this.nextSteam -= dt;
        if (this.nextSteam <= 0) {
          this.steam--;
          this.nextSteam = rand(0.45, 0.7);
          this._puff(cr, scale);
        }
      }
      // sulking: "hmph!", and back to glaring
      if (this.hmph >= 0) {
        this.hmph -= dt;
        if (this.hmph < 0) this.nextHmph = rand(GLARE[0], GLARE[1]);
      } else if (m.level >= 2 && cross > 0.5 && !this.act) {
        this.nextHmph -= dt;
        if (this.nextHmph <= 0) {
          this.hmph = rand(HMPH[0], HMPH[1]);
          this.huff = Math.max(this.huff, 0.8);
          this.poke = Math.max(this.poke, 0.16);
        }
      }
    }

    /** Forgiving you: it lets its breath out (`_exhale`), and then it's glad again: a little hop and a giggle. */
    _forgiving(dt, move) {
      this._exhale = 0;
      if (this.relief < 0) return;
      const was = this.relief;
      this.relief += dt;
      const u = this.relief / RELIEF;
      this._exhale = Math.sin(Math.PI * clamp(u, 0, 1)) * (0.4 + 0.6 * clamp(this._wasCross * 2, 0, 1));
      if (was < RELIEF * 0.8 && this.relief >= RELIEF * 0.8) {
        // glad again
        if (move && !this.act) this.act = this._routine(HOP, 1, 0, 'hop');
        else this.giggle = true;
        this.glee = Math.max(this.glee, 0.6);
        this.gleeTime = 9;
        this.nextHop = rand(2.5, 4);
      }
      if (this.relief >= RELIEF + 0.5) this.relief = -1;
    }

    /** Its face while it's sad for you (`sad`: how sad), into `f`. */
    _sadFace(f, sad) {
      const m = this.mood;
      const level = m ? m.level : 1;
      const t = m ? m.t : 10;
      const welling = Math.max(this.drops[0].t >= 0 ? 1 - this.drops[0].roll : 0, this.drops[1].t >= 0 ? 1 - this.drops[1].roll : 0);
      // (from here on its face is its feeling's; before that, coming round, it's nearly itself again)
      f.act = m && t < OH ? 1 : smoothstep(0.16, 0.24, sad);
      f.eyes = 1;
      f.calm = 1;
      f.tilt = 0.13 * sad * this.side;
      // It looks down, and up at you: back and forth, slowly.
      const up = smoothstep(0.35, 0.65, 0.5 + 0.5 * Math.sin(this.time * 0.8 + 1));
      f.look = lerp(0.6, 0.12, up) * sad;
      f.lookY = -0.45;
      f.lookX = 0.2 * this.side;
      if (level >= 2) f.shine = (level >= 3 ? 1 : 0.7) * smoothstep(0.7, 1.8, t) * smoothstep(0.3, 0.6, sad);
      f.tremble = Math.max(welling, level >= 2 ? 0.5 * Math.exp(-Math.max(t - OH, 0) / 1.5) : 0);
      if (this.sigh >= 0) {
        // sighing: its eyes close as it sinks
        const u = this.sigh / SIGH;
        if (u > 0.3 && u < 0.86) f.eyes = 0;
        f.look = 0.7;
        f.lookY = -0.6;
      }
      if (m && t < OH) {
        // "oh!": eyes wide, looking right at you
        f.look = 0;
        f.mouth = 0.2;
        f.round = 1;
        f.wide = -0.4;
      }
    }

    /** Its face while it's upset with you (`cross`: how upset), into `f`. */
    _crossFace(f, cross) {
      const m = this.mood;
      const t = m ? m.t : 10;
      f.act = m && t < OH ? 1 : smoothstep(0.16, 0.24, cross);
      f.eyes = 1;
      f.calm = 1;
      f.squint = 0.3 * cross;
      f.mark = cross * (1 + 0.5 * this.huff);
      // glaring at you: where your cursor is (js/sim/face.js looks there by itself), head down a touch
      f.look = 0.25 * cross;
      f.lookY = -0.2;
      f.lookX = 0.3 * this.side;
      f.tilt = -0.05 * cross * this.side;
      if (this.hmph >= 0) {
        // "hmph!": turned away from you, eyes shut, nose in the air
        f.eyes = 0;
        f.look = 0.95;
        f.lookX = -0.85 * this.side;
        f.lookY = 0.3;
        f.tilt = -0.16 * this.side;
      }
      if (m && t < OH) {
        // "what?!": eyes wide, right at you
        f.squint = 0;
        f.mark = 0;
        f.look = 0;
        f.mouth = 0.22;
        f.round = 1;
        f.wide = -0.4;
      }
    }

    /** Its face as it forgives you: soft eyes on you, shining a little, then glad. */
    _reliefFace(f) {
      const u = this.relief / RELIEF;
      f.act = u < 0.85 ? 1 : 0;
      f.eyes = 1;
      f.shine = 0.6 * Math.sin(Math.PI * clamp(u, 0, 1));
      f.look = 0.3;
      f.lookY = -0.15 * (1 - u);
      f.tilt = 0.08 * this.side;
    }
  }

  J.Feel = Feel;
})(window.JellE = window.JellE || {});
