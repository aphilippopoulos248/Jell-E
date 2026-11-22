/*
 * Desktop pet: Jell-E's sound effects, made on the spot with WebAudio (no
 * sound files):
 *
 * - Talking without its voice (its ElevenLabs voice is off, or not working):
 *   a little sound for every other letter of what it says, as it comes up
 *   in its bubble, at about the pace you'd read it, its mouth moving with
 *   each one (talk, update, mouth). Normally a soft, round "bloop" that
 *   drops a little in pitch (BLOOP); evil, a broken, bit-crushed buzz that
 *   stutters, with digital crackle (GLITCH).
 * - A made-up evil laugh (LAUGHS; config.sfx.laugh says which), only when
 *   its recorded one (sounds/evil-laugh.mp3, in its own voice: desktop/voice.js)
 *   can't be had. js/sim/feel.js times each "heh" and "ha" (LAUGH).
 *
 * target/blips/blips.html plays these and the others they were chosen from.
 */
(function (J) {
  'use strict';

  const clamp = (v, lo, hi) => Math.min(Math.max(v, lo), hi); // (its own: target/blips loads this file on its own)

  // The vowels' formants (Hz): what makes a "heh" a "heh" and a "ha" a "ha".
  const VOWEL = { a: [700, 1150, 2500], e: [500, 1700, 2450], i: [300, 2200, 2900], u: [350, 700, 2400] };

  // Talking without a voice: the notes its blips are on (a pentatonic
  // scale: it never sounds wrong), the pauses after punctuation (seconds),
  // and how long its mouth is open for each one.
  const PENTA = [0, 2, 4, 7, 9, 12];
  const PAUSE = { ',': 0.16, ';': 0.2, ':': 0.2, '.': 0.32, '!': 0.32, '?': 0.32, '\u2026': 0.45, '\n': 0.25 };
  const MOUTH = 0.09;
  const BEHIND = 80; // letters: further behind the words than this, and it talks faster to catch up (up to 3 times)

  const semi = (n) => 2 ** (n / 12);

  class Sfx {
    /** `cfg` is config.sfx. */
    constructor(cfg) {
      this.cfg = cfg;
      this.ctx = null;
      this.said = '';     // what it has still to "say" (talking without a voice)
      this.next = 0;      // ...the next letter, at this time (the sound's clock)
      this.letters = 0;
      this.blips = [];    // when its last few blips started (for its mouth)
      this.mouth = 0;     // 0..1: how far open its mouth is, blipping
      this.marks = [];    // [{ at, then, pause }]: `then()` when the blips get to letter `at`, and a pause after
      this.done = 0;      // letters "said" so far (for the marks)
    }

    /** When the blips get to where the words are up to now: `then()`, and `pause` seconds' quiet after (its laugh). */
    mark(then, pause = 0) {
      this.marks.push({ at: this.done + this.said.length, then, pause });
    }

    /** Talking without a voice: `text` is the next bit of what it says. */
    talk(text) {
      this.said += String(text || '');
    }

    /** Stops talking (something new was asked). */
    hush() {
      this.said = '';
      this.marks = [];
    }

    /** Is it talking (without a voice)? */
    get talking() {
      return this.said.length > 0 || this.blips.length > 0 || this.marks.length > 0; // (a blip still to come, or still sounding)
    }

    /**
     * Call every frame: plays the blips that are due (a moment ahead, so
     * they're on time), in its evil voice if `evil`, and works out its
     * mouth (`mouth`).
     */
    update(evil) {
      this.mouth = 0;
      if (!this.said && !this.blips.length && !this.marks.length) return;
      const ctx = this._out();
      const now = ctx.currentTime;
      const voice = evil ? GLITCH : BLOOP;
      if (this.next < now) this.next = now + 0.03;
      const hurry = clamp(this.said.length / BEHIND, 1, 3); // (falling behind the words: it catches up)
      while ((this.said || this.marks.length) && this.next < now + 0.12) {
        // (got to a mark: do it now, when its sound would be, and pause)
        const mark = this.marks.length && this.marks[0].at <= this.done ? this.marks.shift() : null;
        if (mark) {
          setTimeout(mark.then, Math.max(0, (this.next - now) * 1000));
          this.next += mark.pause;
          continue;
        }
        if (!this.said) break;
        const ch = this.said[0];
        this.said = this.said.slice(1);
        this.done++;
        if (/[a-z0-9']/i.test(ch)) {
          if (this.letters % voice.every === 0) {
            // (up at the end of a question)
            const ahead = this.said.slice(0, 8);
            const end = ahead.search(/[.!?]/);
            const rise = end >= 0 && ahead[end] === '?';
            const note = PENTA[(ch.toLowerCase().charCodeAt(0) * 7 + this.letters) % PENTA.length];
            voice.blip.call(this, this.next, note, rise);
            this.blips.push(this.next);
          }
          this.letters++;
        }
        this.next += (voice.speed + (PAUSE[ch] || 0)) / hurry;
      }
      // its mouth: open with each one
      this.blips = this.blips.filter((t) => now - t < MOUTH || t > now);
      for (const t of this.blips) {
        const u = (now - t) / MOUTH;
        if (u >= 0 && u <= 1) this.mouth = Math.max(this.mouth, Math.sin(Math.PI * u));
      }
    }

    /** The sound output (made the first time it's needed). */
    _out() {
      if (this.ctx) {
        if (this.ctx.state === 'suspended') this.ctx.resume();
        return this.ctx;
      }
      const ctx = (this.ctx = new AudioContext());
      const comp = ctx.createDynamicsCompressor(); // (loud ones never clip)
      comp.threshold.value = -14;
      comp.ratio.value = 4;
      this.out = ctx.createGain();
      this.out.gain.value = this.cfg.volume;
      this.out.connect(comp).connect(ctx.destination);
      this.noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
      const d = this.noise.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      // a dark, cavernous echo, for anything that wants one
      this.echo = ctx.createDelay(1);
      this.echo.delayTime.value = 0.19;
      const back = ctx.createGain();
      back.gain.value = 0.32;
      const dull = ctx.createBiquadFilter();
      dull.type = 'lowpass';
      dull.frequency.value = 1400;
      this.echo.connect(dull).connect(back).connect(this.echo);
      const wet = ctx.createGain();
      wet.gain.value = 0.45;
      dull.connect(wet).connect(this.out);
      return ctx;
    }

    /**
     * An evil laugh: `syllables` are [start (seconds from now), how loud
     * (0..1), how long (seconds), vowel ('a', 'e', ...)], as js/sim/feel.js
     * times them. `which`: one of LAUGHS (or config.sfx.laugh).
     */
    laugh(syllables, which = this.cfg.laugh) {
      const ctx = this._out();
      const kind = LAUGHS[which] || LAUGHS.L1;
      const t0 = ctx.currentTime + 0.06; // (room for the breath before the first one)
      syllables.forEach((s, i) => kind.call(this, t0 + s[0], s[1], s[2], s[3], i, syllables.length));
    }

    // ---- the makings of a voice ----------------------------------------------

    /** A voiced syllable: a buzz at `f` Hz (gliding to `f2`), shaped into `vowel` by its formants, with an "h" before it. */
    _syllable(t, len, f, f2, vowel, loud, { shift = 0.85, grit = 2, sub = 0.35, breath = 0.5, to = this.out, wave = 'sawtooth' } = {}) {
      const ctx = this.ctx;
      const formants = (VOWEL[vowel] || VOWEL.a).map((x) => x * shift);
      const voice = ctx.createGain();
      voice.gain.setValueAtTime(0.0001, t);
      voice.gain.exponentialRampToValueAtTime(loud, t + 0.035);
      voice.gain.setValueAtTime(loud, t + len * 0.45);
      voice.gain.exponentialRampToValueAtTime(0.0001, t + len);
      const crunch = ctx.createWaveShaper();
      const curve = new Float32Array(512);
      for (let i = 0; i < curve.length; i++) curve[i] = Math.tanh(grit * ((i / 511) * 2 - 1));
      crunch.curve = curve;
      // the buzz (and an octave below it, for weight)
      for (const [mul, level, type] of [[1, 1, wave], [0.5, sub, 'square']]) {
        if (level <= 0) continue;
        const o = ctx.createOscillator();
        o.type = type;
        o.frequency.setValueAtTime(f * mul, t);
        o.frequency.exponentialRampToValueAtTime(f2 * mul, t + len);
        const g = ctx.createGain();
        g.gain.value = level;
        o.connect(g).connect(crunch);
        o.start(t);
        o.stop(t + len + 0.05);
      }
      // shaped into the vowel
      formants.forEach((fq, n) => {
        const b = ctx.createBiquadFilter();
        b.type = 'bandpass';
        b.frequency.value = fq;
        b.Q.value = 6 + 3 * n;
        const g = ctx.createGain();
        g.gain.value = [1.6, 1.0, 0.45][n];
        crunch.connect(b).connect(g).connect(voice);
      });
      // the "h": breath, just before it
      if (breath > 0) {
        const h = ctx.createBufferSource();
        h.buffer = this.noise;
        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.value = formants[1];
        bp.Q.value = 1.5;
        const hg = ctx.createGain();
        hg.gain.setValueAtTime(0.0001, Math.max(t - 0.03, 0));
        hg.gain.exponentialRampToValueAtTime(loud * breath, t);
        hg.gain.exponentialRampToValueAtTime(0.0001, t + 0.07);
        h.connect(bp).connect(hg).connect(voice);
        h.start(Math.max(t - 0.03, 0), Math.random() * 0.5);
        h.stop(t + 0.1);
      }
      voice.connect(to);
      voice.connect(this.echo);
      return voice;
    }
  }

  // Its voices for talking without one: `every` how many letters to a
  // blip, `speed` seconds a letter, blip(t, note, rise) (`this` is the Sfx).
  const BLOOP = { // soft, round, dropping a little in pitch: squishy, like jelly
    every: 2,
    speed: 0.034,
    blip(t, note, rise) {
      const ctx = this.ctx;
      const f = 560 * semi(note) * (rise ? 1.3 : 1);
      const o = ctx.createOscillator();
      o.type = 'sine';
      o.frequency.setValueAtTime(f * 1.6, t);
      o.frequency.exponentialRampToValueAtTime(f, t + 0.05);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.5, t + 0.004);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.084);
      o.connect(g).connect(this.out);
      o.start(t);
      o.stop(t + 0.15);
    },
  };
  const GLITCH = { // evil: a broken, bit-crushed buzz that stutters and cuts out, with digital crackle
    every: 2,
    speed: 0.055,
    blip(t) {
      const ctx = this.ctx;
      const f = 80 * semi([0, 1, 3, 6][Math.floor(Math.random() * 4)]);
      if (!this.crushCurve) {
        // (bit-crushed: only a few levels)
        this.crushCurve = new Float32Array(1024);
        for (let i = 0; i < 1024; i++) this.crushCurve[i] = Math.round(((i / 1023) * 2 - 1) * 3) / 3;
      }
      const o = ctx.createOscillator();
      o.type = 'square';
      o.frequency.value = f;
      const crush = ctx.createWaveShaper();
      crush.curve = this.crushCurve;
      const g = ctx.createGain();
      g.gain.value = 0;
      o.connect(crush).connect(g).connect(this.out);
      // stuttering: on, off, on
      let at = t;
      for (let n = 0; n < 3; n++) {
        const on = 0.012 + Math.random() * 0.02;
        g.gain.setValueAtTime(0.11, at);
        g.gain.setValueAtTime(0, at + on);
        at += on + Math.random() * 0.015;
      }
      o.start(t);
      o.stop(at + 0.02);
      // (a crackle)
      const hiss = ctx.createBufferSource();
      hiss.buffer = this.noise;
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 2500;
      const hg = ctx.createGain();
      hg.gain.setValueAtTime(0.0001, t);
      hg.gain.exponentialRampToValueAtTime(0.14, t + 0.001);
      hg.gain.exponentialRampToValueAtTime(0.0001, t + 0.016);
      hiss.connect(hp).connect(hg).connect(this.out);
      hiss.start(t, Math.random() * 0.5);
      hiss.stop(t + 0.04);
    },
  };

  // The laughs: each makes one syllable (`this` is the Sfx). `at`: when,
  // `loud`: how loud (0..1), `len`: how long, `vowel`, `i` of `n`.
  const LAUGHS = {
    // a deep, slow villain's laugh, echoing
    L1(at, loud, len, vowel, i, n) {
      const f = vowel === 'e' ? 98 : 118 - 22 * (i / n);
      const last = i === n - 1;
      this._syllable(at, len, f, last ? f * 0.62 : f * 0.9, vowel, 0.55 * loud, { shift: 0.8, grit: 2.5, sub: 0.4 });
    },
    // the same, broken up: bit-crushed and stuttering, like a corrupted recording
    L2(at, loud, len, vowel, i, n) {
      const ctx = this.ctx;
      const crush = ctx.createWaveShaper();
      const curve = new Float32Array(256);
      for (let k = 0; k < curve.length; k++) curve[k] = Math.round(((k / 255) * 2 - 1) * 4) / 4;
      crush.curve = curve;
      const gate = ctx.createGain();
      gate.gain.value = 1;
      for (let s = at; s < at + len; s += 0.03) gate.gain.setValueAtTime(Math.random() < 0.25 ? 0 : 1, s);
      crush.connect(gate).connect(this.out);
      const f = vowel === 'e' ? 100 : 122 - 25 * (i / n);
      this._syllable(at, len, f, i === n - 1 ? f * 0.55 : f * 0.9, vowel, 0.6 * loud, { shift: 0.8, grit: 3, sub: 0.3, to: crush });
    },
    // a high, breathy, slow giggle, with a long echo: like a small thing in the dark
    L3(at, loud, len, vowel, i, n) {
      const f = 300 + 40 * Math.sin(i * 1.7);
      this._syllable(at, len * 0.85, f, f * (i === n - 1 ? 0.7 : 0.92), vowel === 'a' ? 'i' : 'e', 0.32 * loud, { shift: 1.15, grit: 1.2, sub: 0, breath: 1.4, wave: 'triangle' });
    },
    // a chorus of them, one an octave down, all a little out of tune: demonic
    L4(at, loud, len, vowel, i, n) {
      const f = vowel === 'e' ? 96 : 115 - 20 * (i / n);
      const end = i === n - 1 ? 0.6 : 0.9;
      this._syllable(at, len, f, f * end, vowel, 0.42 * loud, { shift: 0.78, grit: 3, sub: 0.5 });
      this._syllable(at + 0.012, len, f * 0.5 * 1.01, f * 0.5 * end, vowel, 0.5 * loud, { shift: 0.65, grit: 4, sub: 0, breath: 0 });
      this._syllable(at + 0.02, len, f * 1.98, f * 1.98 * end, vowel, 0.12 * loud, { shift: 0.95, grit: 1.5, sub: 0, breath: 1.2 });
    },
  };

  Sfx.LAUGHS = Object.keys(LAUGHS);
  J.Sfx = Sfx;
})(window.JellE = window.JellE || {});
