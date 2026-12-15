/*
 * The sound of a game's board (desktop/game/board.js), all made on the spot
 * with Web Audio: no sound files.
 *
 * Playing for fun: little pops as the marks go down, a jingle at the end, and
 * (four in a row) a rattle as the discs tumble out for the next game.
 *
 * Jell-E's revenge: a horror score that never quite repeats.
 *   - a low drone, two detuned saws growling under a slowly breathing filter,
 *     and a sub that swells and sinks;
 *   - wind, like breath in a big empty room;
 *   - three high notes a semitone apart, barely there, louder as it gets tense;
 *   - a music box playing a lullaby, slow, out of tune, stuttering, far away
 *     in a big reverb, with long silences between phrases;
 *   - a heartbeat, faster and louder as your time runs out (setTension);
 *   - and sounds: claws scraping in your X's (scratch), its eyes opening
 *     with a wet squelch (squelch), thuds, a boom, static, distant knocks,
 *     whispers, glitches, and its scream; and for the jumpscares, its laugh
 *     (its own voice, recorded: setLaugh, laugh).
 * hush() fades the music to silence (the moment before a jumpscare);
 * unhush() brings it back.
 *
 * The evil desktop (desktop/infect/haunt.js) has a score of its own, made of
 * the same things but darker, slower and quieter, to go on behind whatever
 * you're doing: ambient().
 */
(function () {
  'use strict';

  const rand = (a, b) => a + Math.random() * (b - a);
  const midi = (n) => 440 * Math.pow(2, (n - 69) / 12);

  // The music box's lullaby: phrases of [note (MIDI), beats] (null: a rest).
  const LULLABY = [
    [[76, 1], [74, 1], [72, 1], [71, 1], [72, 1], [69, 2], [null, 1], [68, 1], [69, 1], [71, 1], [72, 1], [71, 1], [68, 1], [64, 3]],
    [[69, 1], [72, 1], [76, 1], [77, 2], [76, 1], [75, 1], [76, 2], [null, 1], [74, 1], [72, 1], [71, 1], [69, 1], [68, 1], [69, 3]],
    [[64, 1], [69, 1], [72, 1], [71, 1], [69, 1], [68, 2], [64, 1], [65, 1], [64, 1], [63, 1], [64, 3]],
  ];
  const BEAT = 0.72; // seconds a beat of the lullaby takes
  // You beat it (hope): the chords (MIDI, root first) and, over each, the music box's tune ([note, beats], 4 to a chord).
  const HOPE_BAR = 1.45; // seconds a chord lasts
  const HOPE_CHORDS = [
    [50, 57, 62, 66], [45, 57, 61, 64], [47, 54, 59, 62], [43, 55, 59, 62],
    [42, 57, 62, 66], [43, 55, 59, 62], [45, 57, 62, 64], [38, 57, 62, 66, 69],
  ];
  const HOPE_TUNE = [
    [[66, 1], [69, 1], [74, 2]], [[73, 1], [71, 1], [69, 2]], [[71, 1], [74, 1], [78, 2]], [[76, 1], [74, 1], [71, 2]],
    [[69, 1], [74, 1], [78, 1], [81, 1]], [[79, 2], [78, 1], [76, 1]], [[76, 2], [73, 2]], [[74, 4]],
  ];
  const LAUGH_SKIP = 0.55; // seconds of its laugh's recording skipped (a breath before its first "ha": in your face, it laughs at once)

  class Horror {
    constructor() {
      this.ctx = null;
      this.started = false;
      this.tension = 0;    // 0..1 (setTension)
      this.heart = 0;      // how loud the heartbeat is (0..1)
      this.nextBeat = 0;   // (AudioContext time of the next heartbeat)
      this.nextPhrase = 0; // ...and of the lullaby's next phrase
      this.timer = 0;
      this.hushed = false;
    }

    /** The audio graph, made the first time it's needed. */
    _ensure() {
      if (this.ctx) return this.ctx;
      const ctx = (this.ctx = new AudioContext());
      this.master = ctx.createGain();
      this.master.gain.value = 0.9;
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -14;
      comp.knee.value = 10;
      comp.ratio.value = 8;
      comp.attack.value = 0.003;
      comp.release.value = 0.25;
      this.master.connect(comp).connect(ctx.destination);
      // The music goes quiet for a jumpscare; the sound effects don't.
      this.music = ctx.createGain();
      this.music.connect(this.master);
      this.sfx = ctx.createGain();
      this.sfx.connect(this.master);
      this.reverb = ctx.createConvolver();
      this.reverb.buffer = this._impulse(3.8, 2.6);
      this.wet = ctx.createGain();
      this.wet.gain.value = 0.55;
      this.reverb.connect(this.wet).connect(this.master);
      this.noise = this._noiseBuffer(2.5);
      return ctx;
    }

    _impulse(seconds, decay) {
      const ctx = this.ctx;
      const n = Math.floor(ctx.sampleRate * seconds);
      const buf = ctx.createBuffer(2, n, ctx.sampleRate);
      for (let c = 0; c < 2; c++) {
        const d = buf.getChannelData(c);
        for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, decay);
      }
      return buf;
    }

    _noiseBuffer(seconds) {
      const ctx = this.ctx;
      const n = Math.floor(ctx.sampleRate * seconds);
      const buf = ctx.createBuffer(1, n, ctx.sampleRate);
      const d = buf.getChannelData(0);
      for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
      return buf;
    }

    _osc(type, freq) {
      const o = this.ctx.createOscillator();
      o.type = type;
      o.frequency.value = freq;
      return o;
    }

    _gain(v = 0) {
      const g = this.ctx.createGain();
      g.gain.value = v;
      return g;
    }

    _filter(type, freq, q = 1) {
      const f = this.ctx.createBiquadFilter();
      f.type = type;
      f.frequency.value = freq;
      f.Q.value = q;
      return f;
    }

    _noise() {
      const s = this.ctx.createBufferSource();
      s.buffer = this.noise;
      s.loop = true; // (stopped when it's done)
      return s;
    }

    /** A short burst: `node` (a source) through `chain` into `out`, enveloped by a gain from `peak` down over `len` s, at `t`. */
    _burst(src, chain, out, t, peak, attack, len) {
      const g = this._gain(0);
      let last = src;
      for (const node of chain) last = last.connect(node);
      last.connect(g).connect(out);
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(peak, t + attack);
      g.gain.exponentialRampToValueAtTime(0.0001, t + attack + len);
      if (src.buffer) src.start(t, rand(0, 2));
      else src.start(t);
      src.stop(t + attack + len + 0.05);
      return g;
    }

    get now() {
      return this.ctx.currentTime;
    }

    // ---- playing for fun ---------------------------------------------------------

    /** A mark going down: X a little blip, O a jelly bloop. */
    pop(mark) {
      const ctx = this._ensure();
      const t = ctx.currentTime + 0.01;
      const o = this._osc(mark === 'O' ? 'sine' : 'triangle', mark === 'O' ? 300 : 620);
      o.frequency.setValueAtTime(mark === 'O' ? 300 : 620, t);
      o.frequency.exponentialRampToValueAtTime(mark === 'O' ? 720 : 920, t + 0.09);
      this._burst(o, [], this.sfx, t, 0.22, 0.008, 0.18);
    }

    /** The end of a game: 'win' (you), 'lose' (Jell-E won), 'draw'. */
    jingle(how) {
      const ctx = this._ensure();
      const t = ctx.currentTime + 0.02;
      const notes = how === 'win' ? [72, 76, 79, 84] : how === 'lose' ? [79, 76, 72, 67] : [72, 72];
      notes.forEach((n, i) => {
        const o = this._osc('sine', midi(n));
        this._burst(o, [], this.sfx, t + i * 0.11, 0.16, 0.005, 0.5);
        const h = this._osc('triangle', midi(n + 12));
        this._burst(h, [], this.sfx, t + i * 0.11, 0.04, 0.005, 0.3);
      });
    }

    /** Discs tumbling out of a board (four in a row's, for the next game): `n` little clacks, quick, one after another. */
    rattle(n = 10) {
      const ctx = this._ensure();
      const t0 = ctx.currentTime + 0.02;
      for (let i = 0; i < Math.min(n, 24); i++) {
        const t = t0 + 0.05 + (i / Math.min(n, 24)) * 0.45 + rand(0, 0.03);
        const f = this._filter('bandpass', rand(1800, 3200), 5);
        this._burst(this._noise(), [f], this.sfx, t, 0.16, 0.002, 0.05);
        const o = this._osc('triangle', rand(900, 1300));
        this._burst(o, [], this.sfx, t, 0.03, 0.002, 0.04);
      }
    }

    /** A card flicked onto the table (crazy eights: desktop/game/cards-art.js), `loud` 0..1. */
    flick(loud = 0.7) {
      const ctx = this._ensure();
      const t = ctx.currentTime + 0.005;
      const f = this._filter('bandpass', rand(2600, 3600), 1.4);
      f.frequency.setValueAtTime(f.frequency.value, t);
      f.frequency.exponentialRampToValueAtTime(1400, t + 0.07);
      this._burst(this._noise(), [f], this.sfx, t, 0.2 * loud, 0.004, 0.07);
      this._burst(this._noise(), [this._filter('lowpass', 700, 1)], this.sfx, t + 0.03, 0.12 * loud, 0.002, 0.05);
    }

    // ---- cheating -------------------------------------------------------------------

    /** Jell-E whistling a little tune to itself, looking away (for `ms`): all innocent. */
    whistle(ms = 5000) {
      const ctx = this._ensure();
      this.whistleStop(true);
      const t0 = ctx.currentTime + 0.06;
      const end = t0 + ms / 1000;
      const out = this._gain(0);
      out.connect(this.sfx);
      out.connect(this._gain(0.3)).connect(this.reverb);
      const o = this._osc('sine', midi(79));
      const vib = this._osc('sine', 5.2);
      const depth = this._gain(9);
      vib.connect(depth).connect(o.frequency);
      o.connect(out);
      // (a breathy edge to it)
      const air = this._noise();
      const airBand = this._filter('bandpass', 2600, 1.4);
      const airGain = this._gain(0.012);
      air.connect(airBand).connect(airGain).connect(out);
      const TUNE = [[79, 1], [84, 1], [83, 0.5], [81, 0.5], [79, 1], [76, 1], [null, 0.5], [77, 0.5], [79, 0.5], [81, 0.5], [79, 1.5], [null, 1]];
      const beat = 0.26;
      let t = t0;
      let i = 0;
      while (t < end - 0.05) {
        const [n, beats] = TUNE[i++ % TUNE.length];
        const len = Math.min(beats * beat, end - t);
        if (n === null) out.gain.setTargetAtTime(0, t, 0.02);
        else {
          o.frequency.setTargetAtTime(midi(n), t, 0.012); // (a whistle slides from note to note)
          out.gain.setTargetAtTime(0.065, t, 0.015);
          out.gain.setTargetAtTime(0.03, t + len * 0.7, 0.03);
        }
        t += len;
      }
      out.gain.setTargetAtTime(0, end, 0.04);
      for (const s of [o, vib, air]) {
        s.start(t0);
        s.stop(end + 0.4);
      }
      this._whistling = { out, o, srcs: [o, vib, air] };
    }

    /** It stops whistling: trailing off, or (`die`) dying in its throat, the note falling away, at once (it has caught you). */
    whistleStop(die = false) {
      const w = this._whistling;
      if (!w || !this.ctx) return;
      this._whistling = null;
      const t = this.ctx.currentTime;
      w.out.gain.cancelScheduledValues(t);
      w.o.frequency.cancelScheduledValues(t);
      w.out.gain.setValueAtTime(w.out.gain.value, t);
      w.o.frequency.setValueAtTime(w.o.frequency.value, t);
      if (die) {
        w.o.frequency.exponentialRampToValueAtTime(w.o.frequency.value * 0.45, t + 0.16);
        w.out.gain.linearRampToValueAtTime(0, t + 0.17);
      } else w.out.gain.setTargetAtTime(0, t, 0.05);
      for (const s of w.srcs) s.stop(t + 0.4);
    }

    /** Your X going over its O, on the sly: a quick little swish. */
    swish() {
      const ctx = this._ensure();
      const t = ctx.currentTime + 0.01;
      const f = this._filter('bandpass', 4200, 2.2);
      f.frequency.setValueAtTime(4200, t);
      f.frequency.exponentialRampToValueAtTime(900, t + 0.16);
      this._burst(this._noise(), [f], this.sfx, t, 0.22, 0.02, 0.17);
      this.pop('X');
    }

    /**
     * Caught: the whistle dies, a tick like a clock stopping, and then for
     * `ms` a ringing in your ears, a low drone swelling and a tone bending
     * slowly up, a heartbeat or two; and, just before the end, nothing at
     * all, for a breath (it's about to snap: see snap()).
     */
    caught(ms = 2400) {
      const ctx = this._ensure();
      this.whistleStop(true);
      const t = ctx.currentTime + 0.01;
      const end = t + ms / 1000;
      const quiet = end - 0.3; // (silence from here)
      // the tick
      this._burst(this._noise(), [this._filter('bandpass', 3400, 5)], this.sfx, t + 0.12, 0.6, 0.001, 0.035);
      const swell = (g, peak, from) => {
        g.gain.setValueAtTime(0, t + from);
        g.gain.linearRampToValueAtTime(peak, quiet);
        g.gain.linearRampToValueAtTime(0, quiet + 0.03);
      };
      // ringing in your ears
      const ring = this._osc('sine', 3950);
      const ringGain = this._gain(0);
      ring.connect(ringGain).connect(this.sfx);
      swell(ringGain, 0.03, 0.3);
      // a low drone, opening up
      const drone = this._osc('sawtooth', 41);
      const lp = this._filter('lowpass', 90, 3);
      lp.frequency.setValueAtTime(90, t);
      lp.frequency.exponentialRampToValueAtTime(520, quiet);
      const droneGain = this._gain(0);
      drone.connect(lp).connect(droneGain).connect(this.sfx);
      swell(droneGain, 0.17, 0.35); // (well under its scream, which comes next: the jump is what's loud)
      // a tone bending slowly up, like something being stretched
      const bend = this._osc('triangle', 170);
      bend.frequency.setValueAtTime(170, t);
      bend.frequency.exponentialRampToValueAtTime(330, quiet);
      const bendGain = this._gain(0);
      bend.connect(bendGain).connect(this.sfx);
      swell(bendGain, 0.07, 0.7);
      for (const s of [ring, drone, bend]) {
        s.start(t);
        s.stop(end + 0.1);
      }
      // a heartbeat or two
      for (const at of [0.75, 1.15, 1.75]) if (t + at < quiet - 0.2) this._thump(t + at, 0.55);
    }

    /** It snaps: its scream, in your face, and the static of everything going bad. */
    snap(ms = 950) {
      this.scream(ms);
      this.staticBurst(Math.min(ms, 700));
    }

    // ---- its revenge: the music -----------------------------------------------------

    /** The horror score starts (fading in over `fade` s). */
    start(fade = 6) {
      const ctx = this._ensure();
      if (this.started) return;
      this.started = true;
      const t = ctx.currentTime;
      this.music.gain.setValueAtTime(0.0001, t);
      this.music.gain.exponentialRampToValueAtTime(1, t + fade);

      // the drone
      const drone = this._gain(0.2);
      const lp = this._filter('lowpass', 130, 6);
      drone.connect(lp).connect(this.music);
      lp.connect(this._gain(0.25)).connect(this.reverb);
      for (const [type, f] of [['sawtooth', 36.71], ['sawtooth', 36.71 * 1.007], ['sawtooth', 55 * 0.996], ['triangle', 73.4 * 1.003]]) {
        const o = this._osc(type, f);
        o.connect(drone);
        o.start(t);
      }
      const lfo = this._osc('sine', 0.07);
      const depth = this._gain(70);
      lfo.connect(depth).connect(lp.frequency);
      lfo.start(t);
      // a sub that swells and sinks
      const sub = this._osc('sine', 30);
      const subG = this._gain(0.15);
      const subL = this._osc('sine', 0.05);
      const subD = this._gain(0.13);
      subL.connect(subD).connect(subG.gain);
      sub.connect(subG).connect(this.music);
      sub.start(t);
      subL.start(t);

      // wind, breathing
      const wind = this._noise();
      const bp = this._filter('bandpass', 480, 0.8);
      const windG = this._gain(0.05);
      const wl = this._osc('sine', 0.11);
      const wd = this._gain(0.045);
      wl.connect(wd).connect(windG.gain);
      wind.connect(bp).connect(windG);
      windG.connect(this.music);
      windG.connect(this.reverb);
      wind.start(t);
      wl.start(t);

      // the high notes, a semitone apart
      this.cluster = this._gain(0.012);
      this.cluster.connect(this.music);
      this.cluster.connect(this.reverb);
      [1244.5, 1318.5, 1396.9].forEach((f, i) => {
        const o = this._osc('sine', f);
        const g = this._gain(0.5);
        const l = this._osc('sine', 0.03 + 0.025 * i);
        const ld = this._gain(0.45);
        l.connect(ld).connect(g.gain);
        o.connect(g).connect(this.cluster);
        o.start(t);
        l.start(t);
      });

      this.nextBeat = t + 1.5;
      this.nextPhrase = t + rand(3, 6);
      this.timer = setInterval(() => this._schedule(), 60);
    }

    /** How tense it is (0..1): the heartbeat (faster, louder) and the high notes. */
    setTension(x) {
      this.tension = Math.max(0, Math.min(1, x));
      if (this.cluster) this.cluster.gain.setTargetAtTime(0.012 + 0.05 * this.tension * this.tension, this.now, 0.4);
    }

    /** Fades the music out over `ms` (the dread before a jumpscare). */
    hush(ms = 1200) {
      if (!this.ctx) return;
      this.hushed = true;
      const t = this.now;
      this.music.gain.cancelScheduledValues(t);
      this.music.gain.setValueAtTime(Math.max(this.music.gain.value, 0.0001), t);
      this.music.gain.exponentialRampToValueAtTime(0.0001, t + ms / 1000);
    }

    /** ...and back in over `ms`. */
    unhush(ms = 2500) {
      if (!this.ctx) return;
      this.hushed = false;
      const t = this.now;
      this.music.gain.cancelScheduledValues(t);
      this.music.gain.setValueAtTime(Math.max(this.music.gain.value, 0.0001), t);
      this.music.gain.exponentialRampToValueAtTime(this.musicLevel || 1, t + ms / 1000); // (the evil desktop's score is quieter: ambient)
      this.nextBeat = Math.max(this.nextBeat, t + 0.3);
    }

    /** Everything fades away over `ms`, for good. */
    stop(ms = 800) {
      if (!this.ctx) return;
      clearInterval(this.timer);
      const t = this.now;
      this.master.gain.cancelScheduledValues(t);
      this.master.gain.setValueAtTime(this.master.gain.value, t);
      this.master.gain.linearRampToValueAtTime(0, t + ms / 1000);
    }

    // ---- the evil desktop: its music (desktop/infect/haunt.js) ----------------------------

    /**
     * The evil desktop's score: darker and slower than its revenge's, and
     * quieter (it's behind whatever you're doing; `level`, 0..1). A very low
     * drone that beats against itself, a growl breathing under it, a
     * tritone that comes and goes; wind in a big empty room, and a thin
     * whistle of it, wandering; far-off voices, not quite in tune with each
     * other. And now and then, with long silences between (_haunt): the
     * music box, further away and an octave down; a groan from somewhere
     * below; something heavy being dragged; knocks; whispers; a slow
     * heartbeat that fades in, and out again. Fades in over `fade` s.
     */
    ambient(fade = 8, level = 0.6) {
      const ctx = this._ensure();
      if (this.ambientOn) return;
      this.ambientOn = true;
      const t = ctx.currentTime;
      this.master.gain.cancelScheduledValues(t);
      this.master.gain.setValueAtTime(0.9, t);
      this.music.gain.cancelScheduledValues(t);
      this.music.gain.setValueAtTime(0.0001, t);
      this.music.gain.exponentialRampToValueAtTime(level, t + fade);
      this.musicLevel = level;
      this.sfx.gain.value = Math.min(1, level * 1.2);
      this.wet.gain.value = 0.7; // (a bigger, emptier room)
      const go = (node) => {
        node.start(t);
        return node;
      };
      // (something that swells and sinks by itself: `param` between about base - depth and base + depth, every 1 / hz s)
      const sway = (param, hz, depth) => go(this._osc('sine', hz)).connect(this._gain(depth)).connect(param);

      // the drone: two subs a fraction of a hertz apart, beating slowly, and their octave (for small speakers)
      for (const [f, g] of [[27.5, 0.14], [27.82, 0.14], [55, 0.085], [55.23, 0.085]]) go(this._osc('sine', f)).connect(this._gain(g)).connect(this.music);
      // the growl: detuned saws under a filter that breathes
      const growl = this._gain(0.14);
      const lp = this._filter('lowpass', 105, 5);
      growl.connect(lp).connect(this.music);
      lp.connect(this._gain(0.3)).connect(this.reverb);
      for (const [type, f] of [['sawtooth', 41.2], ['sawtooth', 41.2 * 1.006], ['sawtooth', 55 * 0.994], ['triangle', 82.4 * 1.004]]) go(this._osc(type, f)).connect(growl);
      sway(lp.frequency, 0.05, 50);
      // a tritone over the drone's root, coming and going
      const wrong = this._gain(0.035);
      go(this._osc('triangle', 77.78)).connect(wrong).connect(this._filter('lowpass', 320, 0.7)).connect(this.music);
      wrong.connect(this._gain(0.6)).connect(this.reverb);
      sway(wrong.gain, 0.021, 0.035);

      // wind, breathing
      const windG = this._gain(0.045);
      go(this._noise()).connect(this._filter('bandpass', 420, 0.8)).connect(windG);
      windG.connect(this.music);
      windG.connect(this.reverb);
      sway(windG.gain, 0.09, 0.04);
      // ...and a thin whistle of it, wandering
      const thin = this._filter('bandpass', 1900, 30);
      const thinG = this._gain(0.05);
      go(this._noise()).connect(thin).connect(thinG).connect(this.reverb);
      thinG.connect(this._gain(0.25)).connect(this.music);
      sway(thin.frequency, 0.031, 520);
      sway(thinG.gain, 0.047, 0.045);

      // far-off voices: semitones apart, each swelling in its own time, all of it in the room's echo
      const voices = this._gain(1);
      voices.connect(this._filter('lowpass', 1000, 0.5)).connect(this.reverb);
      voices.connect(this._gain(0.2)).connect(this.music);
      [[110, 0.016], [116.54, 0.013], [233.08, 0.008], [246.94, 0.007], [349.23, 0.0045], [369.99, 0.004]].forEach(([f, g], i) => {
        const v = this._gain(g);
        go(this._osc('sine', f * Math.pow(2, rand(-10, 10) / 1200))).connect(v).connect(voices);
        sway(v.gain, 0.017 + 0.011 * i, g * 0.95);
      });

      this.haunts = {
        phrase: t + rand(16, 30), groan: t + rand(22, 45), whisper: t + rand(28, 55), knock: t + rand(45, 90), drag: t + rand(60, 120),
        heartFrom: t + rand(30, 60), heartTo: 0, heartLen: 0,
      };
      this.hauntTimer = setInterval(() => this._haunt(), 120);
    }

    /** The evil desktop's score, over: it fades away over `ms`. */
    ambientStop(ms = 2000) {
      clearInterval(this.hauntTimer);
      this.ambientOn = false;
      this.stop(ms);
    }

    /** The evil desktop's score: what happens now and then. */
    _haunt() {
      const t = this.now;
      const h = this.haunts;
      if (this.hushed) return;
      // the music box: a phrase of its lullaby, slower, an octave down, far away
      if (t > h.phrase) {
        const phrase = LULLABY[Math.floor(Math.random() * LULLABY.length)];
        const slow = rand(1.45, 1.9);
        let at = t + 0.1;
        for (const [note, beats] of phrase) {
          if (note !== null) {
            let n = note - 12;
            if (Math.random() < 0.1) n += Math.random() < 0.5 ? -1 : 1; // (a wrong note)
            this._bell(midi(n) * Math.pow(2, rand(-22, 22) / 1200), at);
            if (Math.random() < 0.06) this._bell(midi(n), at + 0.14); // (it stutters)
          }
          at += beats * BEAT * slow * rand(0.9, 1.15);
          if (Math.random() < 0.07) break; // (it stops, mid-phrase)
        }
        h.phrase = at + rand(30, 75);
      }
      if (t > h.groan) {
        this._groan();
        h.groan = t + rand(45, 110);
      }
      if (t > h.whisper) {
        this.whisper();
        h.whisper = t + rand(30, 80);
      }
      if (t > h.knock) {
        this.knock();
        h.knock = t + rand(70, 150);
      }
      if (t > h.drag) {
        this._drag();
        h.drag = t + rand(90, 180);
      }
      // its heart, slow: it fades in for a while, and out again
      if (!h.heartTo && t > h.heartFrom) {
        h.heartLen = rand(14, 24);
        h.heartTo = t + h.heartLen;
        this.nextBeat = t + 0.4;
      }
      if (h.heartTo) {
        while (this.nextBeat < t + 0.3 && this.nextBeat < h.heartTo) {
          const level = 0.2 * Math.sin(Math.PI * (1 - (h.heartTo - this.nextBeat) / h.heartLen));
          this._thump(this.nextBeat, level);
          this._thump(this.nextBeat + 0.19, level * 0.7);
          this.nextBeat += 60 / 44;
        }
        if (t > h.heartTo) {
          h.heartTo = 0;
          h.heartFrom = t + rand(50, 120);
        }
      }
    }

    /** A groan from somewhere below: a low voice sinking, off to one side, in the room's echo. */
    _groan() {
      const ctx = this.ctx;
      const t = ctx.currentTime + 0.05;
      const len = rand(3.2, 5);
      const f = rand(82, 104);
      const pan = ctx.createStereoPanner();
      pan.pan.value = rand(-0.7, 0.7);
      const out = this._gain(1);
      out.connect(pan).connect(this.music);
      out.connect(this._gain(1.4)).connect(this.reverb);
      for (const k of [1, 1.009, 0.5]) {
        const o = this._osc('sawtooth', f * k);
        o.frequency.setValueAtTime(f * k * 1.04, t);
        o.frequency.linearRampToValueAtTime(f * k, t + 0.9);
        o.frequency.exponentialRampToValueAtTime(f * k * rand(0.66, 0.76), t + 1.1 + len);
        // (a throat: the mouth of it closing as it sinks)
        const mouth = this._filter('bandpass', 430, 2.5);
        mouth.frequency.setValueAtTime(480, t);
        mouth.frequency.exponentialRampToValueAtTime(230, t + 1.1 + len);
        this._burst(o, [mouth, this._filter('lowpass', 800, 0.7)], out, t, k === 0.5 ? 0.05 : 0.075, 1.1, len);
      }
    }

    /** Something heavy, dragged across a floor a long way off: scraping in fits and starts, and a bump. */
    _drag() {
      const ctx = this.ctx;
      let t = ctx.currentTime + 0.05;
      const pan = ctx.createStereoPanner();
      const from = Math.random() < 0.5 ? -1 : 1;
      pan.pan.setValueAtTime(from * 0.8, t);
      pan.pan.linearRampToValueAtTime(from * 0.2, t + 5);
      const out = this._gain(1);
      out.connect(pan).connect(this._gain(0.5)).connect(this.music);
      out.connect(this._gain(1.2)).connect(this.reverb);
      for (let i = 0, n = Math.round(rand(3, 5)); i < n; i++) {
        const len = rand(0.5, 1.3);
        this._burst(this._noise(), [this._filter('bandpass', rand(150, 260), 1.2), this._filter('lowpass', 600, 0.7)], out, t, rand(0.1, 0.18), 0.25, len);
        t += len + rand(0.25, 0.9);
      }
      const o = this._osc('sine', 62);
      o.frequency.setValueAtTime(62, t);
      o.frequency.exponentialRampToValueAtTime(34, t + 0.3);
      this._burst(o, [], out, t, 0.22, 0.005, 0.5);
    }

    // ---- the evil desktop's game, Blind Spot (desktop/infect/hunt.js) -----------------------

    /** One beat of your heart, `level` loud (0..1): it has seen you. (Heard over the music gone quiet.) */
    heartbeat(level = 0.5) {
      const ctx = this._ensure();
      const t = ctx.currentTime + 0.02;
      for (const [after, k] of [[0, 1], [0.17, 0.7]]) {
        const o = this._osc('sine', 70);
        o.frequency.setValueAtTime(70, t + after);
        o.frequency.exponentialRampToValueAtTime(36, t + after + 0.14);
        this._burst(o, [], this.sfx, t + after, 0.7 * level * k, 0.006, 0.22);
      }
    }

    /** One of its seals, broken: a bell struck sour, far off, and something breathing out. */
    sealBroken() {
      const ctx = this._ensure();
      const t = ctx.currentTime + 0.02;
      const out = this._gain(1);
      out.connect(this.sfx);
      out.connect(this._gain(0.9)).connect(this.reverb);
      for (const [n, after, peak] of [[69, 0, 0.11], [72.1, 0.09, 0.085], [77.94, 0.2, 0.06]]) {
        for (const [k, level, len] of [[1, 1, 2.2], [2, 0.26, 1.1], [2.76, 0.17, 0.6]]) this._burst(this._osc('sine', midi(n) * k), [], out, t + after, peak * level, 0.004, len);
      }
      const breath = this._filter('bandpass', 900, 1.2);
      breath.frequency.setValueAtTime(1400, t);
      breath.frequency.exponentialRampToValueAtTime(300, t + 1.2);
      this._burst(this._noise(), [breath], out, t + 0.05, 0.1, 0.08, 1.2);
    }

    /** It's about to look for you: everything stops, and a breath is drawn in, rising. */
    inhale(ms = 1500) {
      const ctx = this._ensure();
      const t = ctx.currentTime + 0.02;
      const len = ms / 1000;
      const bp = this._filter('bandpass', 300, 2.2);
      bp.frequency.setValueAtTime(260, t);
      bp.frequency.exponentialRampToValueAtTime(1700, t + len);
      const g = this._gain(0);
      bp.connect(g);
      g.connect(this.sfx);
      g.connect(this._gain(0.7)).connect(this.reverb);
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(0.16, t + len * 0.92);
      g.gain.linearRampToValueAtTime(0, t + len);
      // (the noise is a source that has to be started, and stopped)
      const src = this._noise();
      src.connect(bp);
      src.start(t, rand(0, 2));
      src.stop(t + len + 0.05);
    }

    /** Schedules what's coming in the next moment: heartbeats and the lullaby. */
    _schedule() {
      const t = this.now;
      const ahead = t + 0.25;
      // the heartbeat: 56 bpm calm, up to 150 as your time runs out
      while (this.nextBeat < ahead) {
        const k = this.tension;
        const level = 0.18 + 0.7 * k;
        if (!this.hushed) {
          this._thump(this.nextBeat, level);
          this._thump(this.nextBeat + 0.17 - 0.05 * k, level * 0.7);
        }
        this.nextBeat += 60 / (56 + 94 * k * k);
      }
      // the lullaby, a phrase now and then
      if (this.nextPhrase < ahead) {
        const phrase = LULLABY[Math.floor(Math.random() * LULLABY.length)];
        let at = this.nextPhrase;
        const slow = 1 + 0.25 * Math.random();
        for (const [note, beats] of phrase) {
          if (note !== null && !this.hushed) {
            let n = note;
            if (Math.random() < 0.08) n += Math.random() < 0.5 ? -1 : 1; // (a wrong note)
            this._bell(midi(n) * Math.pow(2, rand(-18, 18) / 1200), at);
            if (Math.random() < 0.05) this._bell(midi(n), at + 0.12); // (it stutters)
          }
          at += beats * BEAT * slow * rand(0.92, 1.12);
        }
        this.nextPhrase = at + rand(4, 10);
      }
    }

    _thump(t, level) {
      const o = this._osc('sine', 70);
      o.frequency.setValueAtTime(70, t);
      o.frequency.exponentialRampToValueAtTime(36, t + 0.14);
      this._burst(o, [], this.music, t, 0.55 * level, 0.006, 0.22);
    }

    _bell(f, t) {
      const lp = this._filter('lowpass', 3400, 0.5);
      lp.connect(this.music);
      const send = this._gain(0.9);
      lp.connect(send).connect(this.reverb);
      const parts = [['sine', 1, 0.07, 1.8], ['triangle', 2, 0.018, 0.9], ['sine', 2.76, 0.012, 0.5], ['sine', 5.4, 0.004, 0.25]];
      for (const [type, k, peak, len] of parts) this._burst(this._osc(type, f * k), [], lp, t, peak, 0.004, len);
    }

    // ---- its revenge: sounds ------------------------------------------------------------

    /** Claws scraping (your X going in, a board line). */
    scratch(len = 0.4, loud = 0.35) {
      const ctx = this._ensure();
      const t = ctx.currentTime + 0.01;
      const grains = Math.round(8 + len * 18);
      for (let i = 0; i < grains; i++) {
        const at = t + (i / grains) * len + rand(0, 0.015);
        const bp = this._filter('bandpass', rand(1600, 3600), rand(4, 9));
        this._burst(this._noise(), [bp], this.sfx, at, loud * rand(0.5, 1), 0.002, rand(0.015, 0.04));
      }
      const hum = this._osc('sawtooth', rand(90, 140));
      hum.frequency.setValueAtTime(hum.frequency.value, t);
      hum.frequency.linearRampToValueAtTime(rand(60, 90), t + len);
      this._burst(hum, [this._filter('lowpass', 500, 2)], this.sfx, t, loud * 0.25, 0.02, len);
    }

    /** Wet: one of its eyes opening (its O). */
    squelch() {
      const ctx = this._ensure();
      const t = ctx.currentTime + 0.01;
      this._burst(this._noise(), [this._filter('lowpass', 900, 3)], this.sfx, t, 0.3, 0.01, 0.25);
      const o = this._osc('sine', 260);
      o.frequency.setValueAtTime(260, t);
      o.frequency.exponentialRampToValueAtTime(55, t + 0.3);
      this._burst(o, [], this.sfx, t, 0.35, 0.01, 0.3);
      const send = this._gain(0.3);
      send.connect(this.reverb);
      this._burst(this._noise(), [this._filter('bandpass', 1500, 6)], send, t + 0.05, 0.2, 0.01, 0.15);
    }

    /** A heavy thud. */
    thud(loud = 0.7) {
      const ctx = this._ensure();
      const t = ctx.currentTime + 0.01;
      const o = this._osc('sine', 95);
      o.frequency.setValueAtTime(95, t);
      o.frequency.exponentialRampToValueAtTime(32, t + 0.4);
      this._burst(o, [], this.sfx, t, loud, 0.004, 0.45);
      this._burst(this._noise(), [this._filter('lowpass', 260, 1)], this.sfx, t, loud * 0.5, 0.003, 0.18);
    }

    /** A deep boom that rolls away. */
    boom() {
      const ctx = this._ensure();
      const t = ctx.currentTime + 0.01;
      const o = this._osc('sine', 58);
      o.frequency.setValueAtTime(58, t);
      o.frequency.exponentialRampToValueAtTime(20, t + 2.2);
      this._burst(o, [], this.sfx, t, 0.95, 0.005, 2.4);
      const send = this._gain(0.6);
      send.connect(this.reverb);
      this._burst(this._noise(), [this._filter('lowpass', 140, 1)], this.sfx, t, 0.5, 0.01, 2.0);
      this._burst(this._noise(), [this._filter('lowpass', 400, 1)], send, t, 0.4, 0.01, 1.2);
    }

    /** Static, choppy (the screens being taken over). */
    staticBurst(ms = 900) {
      const ctx = this._ensure();
      let t = ctx.currentTime + 0.01;
      const end = t + ms / 1000;
      while (t < end) {
        const len = rand(0.02, 0.08);
        this._burst(this._noise(), [this._filter('highpass', rand(500, 2500), 0.7)], this.sfx, t, rand(0.08, 0.3), 0.002, len);
        t += len + rand(0, 0.05);
      }
    }

    /** A digital glitch: stuttering bits. */
    glitch() {
      const ctx = this._ensure();
      let t = ctx.currentTime + 0.01;
      const n = Math.round(rand(5, 11));
      for (let i = 0; i < n; i++) {
        const len = rand(0.015, 0.05);
        const o = this._osc('square', rand(120, 1800));
        this._burst(o, [this._filter('bandpass', rand(400, 3000), 2)], this.sfx, t, rand(0.05, 0.16), 0.001, len);
        t += len + rand(0, 0.03);
      }
    }

    /** Three knocks, somewhere off to one side, far away. */
    knock() {
      const ctx = this._ensure();
      const t = ctx.currentTime + 0.05;
      const pan = ctx.createStereoPanner();
      pan.pan.value = Math.random() < 0.5 ? -0.85 : 0.85;
      const g = this._gain(1);
      g.connect(pan).connect(this.sfx);
      const send = this._gain(0.9);
      g.connect(send).connect(this.reverb);
      [0, 0.34, 0.66].forEach((d) => {
        this._burst(this._noise(), [this._filter('lowpass', 420, 2)], g, t + d, 0.4, 0.002, 0.08);
        const o = this._osc('sine', 150);
        o.frequency.setValueAtTime(150, t + d);
        o.frequency.exponentialRampToValueAtTime(85, t + d + 0.12);
        this._burst(o, [], g, t + d, 0.35, 0.002, 0.14);
      });
    }

    /** A whisper, moving across, too quiet to make out. */
    whisper() {
      const ctx = this._ensure();
      const t = ctx.currentTime + 0.02;
      const pan = ctx.createStereoPanner();
      const from = Math.random() < 0.5 ? -1 : 1;
      pan.pan.setValueAtTime(from * 0.9, t);
      pan.pan.linearRampToValueAtTime(-from * 0.4, t + 1.8);
      const g = this._gain(1);
      g.connect(pan).connect(this.sfx);
      const send = this._gain(0.5);
      g.connect(send).connect(this.reverb);
      let at = t;
      const syllables = Math.round(rand(5, 9));
      for (let i = 0; i < syllables; i++) {
        const len = rand(0.08, 0.22);
        const bp = this._filter('bandpass', rand(1500, 3800), rand(1.5, 3));
        this._burst(this._noise(), [bp], g, at, rand(0.05, 0.11), 0.03, len);
        at += len + rand(0.02, 0.1);
      }
    }

    /**
     * Its scream, in your face (a jumpscare): a shriek of detuned voices
     * sliding down, torn up by distortion, with a hit of sub under it.
     * `ms` long; `final`: the last one, longer and lower.
     */
    scream(ms = 1100, final = false) {
      const ctx = this._ensure();
      const t = ctx.currentTime + 0.005;
      const dur = ms / 1000 + 0.35;
      const shaper = ctx.createWaveShaper();
      const curve = new Float32Array(1024);
      for (let i = 0; i < 1024; i++) {
        const x = (i / 1023) * 2 - 1;
        curve[i] = ((1 + 30) * x) / (1 + 30 * Math.abs(x));
      }
      shaper.curve = curve;
      const out = this._gain(0);
      out.gain.setValueAtTime(0, t);
      out.gain.linearRampToValueAtTime(0.9, t + 0.012);
      out.gain.setValueAtTime(0.9, t + dur * 0.55);
      out.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      shaper.connect(out).connect(this.sfx);
      const send = this._gain(0.35);
      out.connect(send).connect(this.reverb);
      // the voices, through two formants (an "aaah")
      const f1 = this._filter('bandpass', 950, 2.5);
      const f2 = this._filter('bandpass', 2700, 4);
      const voices = this._gain(0.55);
      voices.connect(f1).connect(shaper);
      voices.connect(f2).connect(this._gain(0.7)).connect(shaper);
      const base = final ? 520 : 640;
      const vib = this._osc('sine', 9);
      const vibD = this._gain(28);
      vib.connect(vibD);
      vib.start(t);
      vib.stop(t + dur);
      for (let i = 0; i < 6; i++) {
        const f = base * (1 + (i - 2.5) * 0.02);
        const o = this._osc('sawtooth', f * 1.7);
        o.frequency.setValueAtTime(f * 1.7, t);
        o.frequency.exponentialRampToValueAtTime(f, t + 0.09);
        o.frequency.linearRampToValueAtTime(f * 0.78, t + dur * 0.7);
        o.frequency.exponentialRampToValueAtTime(f * 0.45, t + dur);
        vibD.connect(o.frequency);
        o.connect(voices);
        o.start(t);
        o.stop(t + dur);
      }
      // breath, torn
      this._burst(this._noise(), [this._filter('highpass', 1400, 0.7)], shaper, t, 0.6, 0.006, dur * 0.8);
      // a metallic shriek on top (ring-modulated)
      const shriek = this._osc('square', 2350);
      const ring = this._gain(0);
      const mod = this._osc('sine', 1730);
      mod.connect(ring.gain);
      const sg = this._gain(0);
      sg.gain.setValueAtTime(0.12, t);
      sg.gain.exponentialRampToValueAtTime(0.0001, t + 0.6);
      shriek.connect(ring).connect(sg).connect(shaper);
      shriek.start(t);
      shriek.stop(t + 0.65);
      mod.start(t);
      mod.stop(t + 0.65);
      // the hit
      const sub = this._osc('sine', 95);
      sub.frequency.setValueAtTime(95, t);
      sub.frequency.exponentialRampToValueAtTime(24, t + 0.9);
      this._burst(sub, [], this.sfx, t, 1, 0.004, 1.0);
      this._burst(this._noise(), [this._filter('lowpass', 300, 1)], this.sfx, t, 0.7, 0.003, 0.35);
    }

    /**
     * Its laugh, for its jumpscares (board.js: its grin in your face): the
     * recording of its own voice laughing (desktop/voice.js laughAudio),
     * corrupted like its evil voice (js/ui/corrupt.js, preset X5 as in
     * js/config.js voice.evil), made ready once, ahead of time. `rate`: how
     * fast it plays (slower: deeper, as its evil voice).
     */
    setLaugh(bytes, rate = 1) {
      const ctx = this._ensure();
      this.laughRate = rate;
      const mp3 = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
      this.laughReady = ctx.decodeAudioData(mp3).then((sound) => {
        const C = window.JellE && window.JellE.Corrupt;
        let out = sound;
        try {
          if (C) out = C.corrupt(ctx, sound, 'X5'); // (here: about a tenth of a second, once, while the screen's still black)
        } catch (err) {
          console.warn("Jell-E's laugh: couldn't corrupt it.", err);
        }
        this.laughBuf = out;
      }, (err) => console.warn("Jell-E's laugh: couldn't decode it.", err));
    }

    /** Resolves once its laugh is ready, or after `ms` whatever happens. */
    whenLaugh(ms = 800) {
      return Promise.race([this.laughReady || Promise.resolve(), new Promise((ok) => setTimeout(ok, ms))]);
    }

    /** Is its laugh ready? */
    get canLaugh() {
      return !!this.laughBuf;
    }

    /** Laughs in your face, `at` ms from now. laughLevel() says how loud it is from moment to moment (its jaw goes with it). */
    laugh(at = 0) {
      if (!this.laughBuf) return false;
      const ctx = this._ensure();
      if (ctx.state === 'suspended') ctx.resume();
      this.stopLaugh(0);
      if (!this.laughMeter) {
        this.laughMeter = ctx.createAnalyser();
        this.laughMeter.fftSize = 512;
        this.laughSamples = new Float32Array(this.laughMeter.fftSize);
      }
      const src = ctx.createBufferSource();
      src.buffer = this.laughBuf;
      src.playbackRate.value = this.laughRate;
      const out = this._gain(1.1);
      src.connect(out);
      out.connect(this.sfx);
      out.connect(this.laughMeter);
      out.connect(this._gain(0.4)).connect(this.reverb); // (ringing round the room)
      src.start(ctx.currentTime + at / 1000, Math.min(LAUGH_SKIP, this.laughBuf.duration / 2));
      this.laughing = { src, out };
      src.onended = () => {
        if (this.laughing && this.laughing.src === src) this.laughing = null;
      };
      return true;
    }

    /** How loud its laugh is right now, 0..1. */
    laughLevel() {
      if (!this.laughing || !this.laughMeter) return 0;
      this.laughMeter.getFloatTimeDomainData(this.laughSamples);
      let sum = 0;
      for (let i = 0; i < this.laughSamples.length; i++) sum += this.laughSamples[i] * this.laughSamples[i];
      return Math.min(Math.sqrt(sum / this.laughSamples.length) * 4, 1);
    }

    /**
     * You beat it, and that broke it (board.js: redeem): a hopeful tune, on
     * its own way out (the horror dying away under it: stop() doesn't touch
     * it). Light breaking through (a soft shimmer rising), then warm
     * strings, a bass, and the music box's lullaby again, but in a major key
     * and in tune, climbing: D A Bm G D/F# G A D, HOPE_BAR s a chord, the
     * last one ringing out. About 15 s.
     */
    hope() {
      const ctx = this._ensure();
      if (ctx.state === 'suspended') ctx.resume();
      const t0 = ctx.currentTime + 0.05;
      const out = this._gain(0.8);
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -18;
      comp.ratio.value = 4;
      out.connect(comp).connect(ctx.destination);
      const hall = ctx.createConvolver();
      hall.buffer = this._impulse(3.4, 2.4);
      hall.connect(this._gain(0.55)).connect(out);
      const send = (node, amount) => node.connect(this._gain(amount)).connect(hall);

      // the light breaking through: a soft shimmer of noise, rising and opening up
      const shimmer = this._noise();
      const hp = this._filter('bandpass', 900, 0.8);
      hp.frequency.setValueAtTime(900, t0);
      hp.frequency.exponentialRampToValueAtTime(7000, t0 + 2.6);
      const sg = this._gain(0);
      sg.gain.setValueAtTime(0, t0);
      sg.gain.linearRampToValueAtTime(0.09, t0 + 2.2);
      sg.gain.exponentialRampToValueAtTime(0.0001, t0 + 4.2);
      shimmer.connect(hp).connect(sg);
      sg.connect(out);
      send(sg, 0.8);
      shimmer.start(t0);
      shimmer.stop(t0 + 4.3);

      const B = HOPE_BAR;
      const start = t0 + 1.2; // (the tune comes in as the light does)
      // the strings: each chord swelling in, overlapping the next
      HOPE_CHORDS.forEach((notes, i) => {
        const at = start + i * B;
        const last = i === HOPE_CHORDS.length - 1;
        const len = last ? 4.5 : B * 1.35;
        const g = this._gain(0);
        g.gain.setValueAtTime(0, at);
        g.gain.linearRampToValueAtTime(i === 0 ? 0.05 : 0.06, at + (i === 0 ? 1.2 : 0.35));
        g.gain.setValueAtTime(i === 0 ? 0.05 : 0.06, at + len - (last ? 3.5 : 0.5));
        g.gain.exponentialRampToValueAtTime(0.0001, at + len);
        const lp = this._filter('lowpass', last ? 2600 : 1700, 0.5);
        g.connect(lp).connect(out);
        send(lp, 0.7);
        for (const n of notes) {
          for (const detune of [-6, 6]) {
            const o = this._osc('sawtooth', midi(n));
            o.detune.value = detune + rand(-2, 2);
            o.connect(g);
            o.start(at);
            o.stop(at + len + 0.05);
          }
        }
        // the bass: the chord's root, an octave down, soft
        const bass = this._osc('sine', midi(notes[0] - 12));
        const bg = this._gain(0);
        bg.gain.setValueAtTime(0, at);
        bg.gain.linearRampToValueAtTime(0.16, at + 0.25);
        bg.gain.exponentialRampToValueAtTime(0.0001, at + len);
        bass.connect(bg).connect(out);
        bass.start(at);
        bass.stop(at + len + 0.05);
      });
      // the music box: its lullaby, in a major key now, and in tune
      let at = start + 0.15;
      HOPE_TUNE.forEach((bar, i) => {
        let k = start + i * B;
        for (const [n, beats] of bar) {
          this._chime(n, k, out, hall, 0.2);
          k += (beats * B) / 4;
        }
        at = k;
      });
      // ...and a high chime to finish
      this._chime(86, at + 0.2, out, hall, 0.12);
      this._chime(90, at + 0.5, out, hall, 0.08);
    }

    /**
     * You've beaten it, and its hell is coming apart (board.js: the climax):
     * the ground rumbling, louder with `level` (0..4), and from level 1 a
     * roar that climbs and climbs for `rise` seconds (till the light takes
     * it all: whiteout).
     */
    rumble(level, rise = 10) {
      const ctx = this._ensure();
      if (ctx.state === 'suspended') ctx.resume();
      const t = ctx.currentTime;
      if (!this.quakeOut) {
        const out = (this.quakeOut = this._gain(0));
        out.connect(this.master);
        const noise = this._noise();
        noise.connect(this._filter('lowpass', 170, 0.9)).connect(this._gain(1.6)).connect(out);
        noise.start(t);
        const sub = this._osc('sine', 34);
        const wob = this._osc('sine', 5.5);
        const wobD = this._gain(5);
        wob.connect(wobD).connect(sub.frequency);
        sub.connect(this._gain(0.7)).connect(out);
        sub.start(t);
        wob.start(t);
        this.quakeNodes = [noise, sub, wob];
      }
      this.quakeOut.gain.cancelScheduledValues(t);
      this.quakeOut.gain.setValueAtTime(this.quakeOut.gain.value, t);
      this.quakeOut.gain.linearRampToValueAtTime(0.14 * Math.min(level, 4), t + 0.8);
      if (level >= 1 && !this.riser) {
        // the roar: detuned voices and air, climbing, a filter opening on them
        const g = (this.riser = this._gain(0));
        g.gain.setValueAtTime(0, t);
        g.gain.linearRampToValueAtTime(0.12, t + rise);
        const bp = this._filter('bandpass', 300, 1.2);
        bp.frequency.setValueAtTime(300, t);
        bp.frequency.exponentialRampToValueAtTime(3200, t + rise);
        bp.connect(g).connect(this.master);
        g.connect(this._gain(0.4)).connect(this.reverb);
        const nodes = [];
        for (let i = 0; i < 5; i++) {
          const o = this._osc('sawtooth', 55 * (1 + (i - 2) * 0.012));
          o.frequency.setValueAtTime(55 * (1 + (i - 2) * 0.012), t);
          o.frequency.exponentialRampToValueAtTime(330 * (1 + (i - 2) * 0.012), t + rise);
          o.connect(bp);
          o.start(t);
          nodes.push(o);
        }
        const air = this._noise();
        air.connect(this._filter('highpass', 1200, 0.7)).connect(this._gain(0.35)).connect(bp);
        air.start(t);
        nodes.push(air);
        this.riserNodes = nodes;
      }
    }

    /** ...and the light takes it all: the roar and the rumble cut, a huge hit, and a rush of air (then hope()). */
    whiteout() {
      const ctx = this._ensure();
      const t = ctx.currentTime + 0.01;
      for (const n of [...(this.quakeNodes || []), ...(this.riserNodes || [])]) {
        try {
          n.stop(t + 0.05);
        } catch (err) {
          // (not started: never mind)
        }
      }
      this.quakeNodes = this.riserNodes = null;
      // the hit: a deep boom and a crack, ringing out (straight out, not through the dying horror)
      const out = this._gain(0.9);
      out.connect(ctx.destination);
      const ring = ctx.createConvolver();
      ring.buffer = this._impulse(4, 2.2);
      out.connect(ring).connect(this._gain(0.5)).connect(ctx.destination);
      const sub = this._osc('sine', 70);
      sub.frequency.setValueAtTime(70, t);
      sub.frequency.exponentialRampToValueAtTime(22, t + 1.6);
      this._burst(sub, [], out, t, 0.9, 0.004, 1.8);
      this._burst(this._noise(), [this._filter('lowpass', 900, 0.7)], out, t, 0.6, 0.003, 0.7);
      // a rush of bright air, dying away
      this._burst(this._noise(), [this._filter('highpass', 2500, 0.5)], out, t + 0.02, 0.16, 0.05, 2.6);
      this.stop(250);
    }

    /** A music box note (MIDI `n`), clear and bell-like, at `t`. */
    _chime(n, t, out, hall, level) {
      const f = midi(n);
      const g = this._gain(0);
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(level, t + 0.006);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 2.2);
      g.connect(out);
      g.connect(this._gain(0.9)).connect(hall);
      for (const [mult, amp] of [[1, 1], [2, 0.32], [3.01, 0.12], [4.2, 0.05]]) {
        const o = this._osc('sine', f * mult);
        const a = this._gain(amp);
        o.connect(a).connect(g);
        o.start(t);
        o.stop(t + 2.3);
      }
    }

    /** Stops laughing, fading out over `ms` (its echo goes on a little). */
    stopLaugh(ms = 250) {
      const l = this.laughing;
      if (!l) return;
      this.laughing = null;
      const t = this.now;
      l.out.gain.cancelScheduledValues(t);
      l.out.gain.setValueAtTime(l.out.gain.value, t);
      l.out.gain.linearRampToValueAtTime(0, t + ms / 1000 + 0.01);
      l.src.stop(t + ms / 1000 + 0.02);
    }
  }

  window.Horror = Horror;
})();
