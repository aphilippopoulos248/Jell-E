/*
 * Desktop pet: its evil voice, corrupted: what ElevenLabs says, broken up
 * like a digital horror voice before it's played (js/ui/voice.js). Each bit
 * of speech (an AudioBuffer, a sentence or so) is worked over once, in plain
 * JavaScript, as it comes in: in a worker (Corrupter), so Jell-E's
 * animation never waits on it (about 25 ms for each second of speech), and
 * nothing on the GPU.
 *
 * Under all of them, it's demonic: its voice a few notes lower, a growling
 * voice an octave below it, another further down still, gritty, with its
 * own crisp highs on top so every word is still clear (demon). The presets (PRESETS) mix these on top:
 *   glitches   bits of it stutter (repeat), cut out, play backwards, jump in
 *              pitch or crush down to a few bits
 *   double     a second voice an octave below it, as if something else is
 *              speaking with it
 *   radio      squeezed through a broken speaker: thin, crackling, warbling
 *   ghost      faint echoes of each word before it's said, and a metallic ring
 *   crush      fewer bits, and fewer samples: digital grit
 *   metal      sounding through a metal frame: ringing, hollow (comb filters)
 *   hall       the echo of a big, empty building
 *   static     a hiss and crackle under it, and now and then the whir of a servo
 *
 * target/voices/evil/glitch.html plays them all on a few voices, to choose from.
 */
(function (J) {
  'use strict';

  // Everything that does the work: it runs here, and (from its source) in a
  // worker (Corrupter), so it mustn't use anything from outside it.
  function build() {
    const PRESETS = {
      XD: { name: 'Demonic', demon: 1 },
      X1: { name: 'Corrupted', demon: 1, glitches: 0.32, crush: 0.35 },
      X2: { name: 'Deeper demon', demon: 1.5, glitches: 0.08, drive: 0.5 },
      X3: { name: 'Broken radio', demon: 1, radio: 1, glitches: 0.2 },
      X4: { name: 'Ghost in the machine', demon: 1, ghost: 1, glitches: 0.18, crush: 0.2 },
      X5: { name: 'Full horror', demon: 1.2, glitches: 0.3, crush: 0.3, ghost: 0.5, drive: 0.4 },
      X6: { name: 'Animatronic nightmare', demon: 1.3, drop: -7, glitches: 0.1, metal: 1, drive: 0.85, hall: 1, static: 1 },
    };

    /** A small seeded random number generator (mulberry32): the same glitches on every channel. */
    function rng(seed) {
      let a = seed >>> 0;
      return () => {
        a = (a + 0x6d2b79f5) >>> 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
      };
    }

    /** x at a fractional position (0 outside it). */
    function at(x, p) {
      const i = Math.floor(p);
      if (i < 0 || i + 1 >= x.length) return 0;
      const f = p - i;
      return x[i] * (1 - f) + x[i + 1] * f;
    }

    /** Lower (or higher) by `semitones`, as long as it was: two read heads sweeping through a short window, crossfaded. */
    function pitchShift(x, semitones, sr) {
      const ratio = 2 ** (semitones / 12);
      const W = Math.round(0.06 * sr); // (the window: 60 ms)
      const y = new Float32Array(x.length);
      const step = (1 - ratio) / W;
      let ph = 0;
      for (let n = 0; n < x.length; n++) {
        ph = (ph + step + 1) % 1;
        let s = 0;
        for (let k = 0; k < 2; k++) {
          const p = (ph + k * 0.5) % 1;
          s += at(x, n - p * W) * Math.sin(Math.PI * p) ** 2;
        }
        y[n] = s;
      }
      return y;
    }

    /** A biquad filter (RBJ): 'lowpass', 'highpass' or 'bandpass' at `f` Hz. */
    function biquad(x, type, f, q, sr) {
      const w = (2 * Math.PI * f) / sr;
      const al = Math.sin(w) / (2 * q);
      const cw = Math.cos(w);
      let b0, b1, b2;
      if (type === 'lowpass') [b0, b1, b2] = [(1 - cw) / 2, 1 - cw, (1 - cw) / 2];
      else if (type === 'highpass') [b0, b1, b2] = [(1 + cw) / 2, -(1 + cw), (1 + cw) / 2];
      else [b0, b1, b2] = [al, 0, -al];
      const a0 = 1 + al, a1 = -2 * cw, a2 = 1 - al;
      const y = new Float32Array(x.length);
      let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
      for (let n = 0; n < x.length; n++) {
        const v = (b0 * x[n] + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2) / a0;
        x2 = x1; x1 = x[n]; y2 = y1; y1 = v;
        y[n] = v;
      }
      return y;
    }

    /** Bits of it broken up (`amount`: how many): stutters, cut-outs, backwards, pitch jumps, crushed. */
    function glitch(x, amount, sr, rand) {
      const out = [];
      let i = 0;
      while (i < x.length) {
        const len = Math.min(Math.round(sr * (0.04 + 0.1 * rand())), x.length - i);
        const chunk = x.subarray(i, i + len);
        const r = rand();
        if (r < amount) {
          const kind = rand();
          if (kind < 0.35) {
            // stutter: a sliver of it, over and over
            const s = chunk.subarray(0, Math.max(1, Math.round(len * (0.3 + 0.3 * rand()))));
            for (let k = 0, n = 2 + Math.floor(rand() * 4); k < n; k++) out.push(Float32Array.from(s));
          } else if (kind < 0.5) {
            out.push(new Float32Array(Math.round(len * (0.4 + 0.6 * rand())))); // (cut out)
          } else if (kind < 0.68) {
            out.push(Float32Array.from(chunk).reverse()); // (backwards)
          } else if (kind < 0.86) {
            // a jump in pitch: faster and higher, or slower and lower
            const rate = rand() < 0.5 ? 0.6 : 1.6;
            const n = Math.max(1, Math.round(len / rate));
            const c = new Float32Array(n);
            for (let k = 0; k < n; k++) c[k] = at(chunk, k * rate);
            out.push(c);
          } else {
            const levels = 3 + Math.floor(rand() * 3); // (crushed to a few levels)
            out.push(Float32Array.from(chunk, (v) => Math.round(v * levels) / levels));
          }
        } else {
          out.push(Float32Array.from(chunk));
        }
        i += len;
      }
      // joined up again, with the joins faded over a millisecond or two (it's meant to click, a little)
      const total = out.reduce((n, c) => n + c.length, 0);
      const y = new Float32Array(total);
      let o = 0;
      const fade = Math.round(sr * 0.0015);
      for (const c of out) {
        for (let k = 0; k < c.length; k++) {
          const e = Math.min(1, k / fade, (c.length - 1 - k) / fade);
          y[o + k] = c[k] * e;
        }
        o += c.length;
      }
      return y;
    }

    /** Works over channel data `x` (Float32Array, `sr` Hz) with preset `p`; `rand` its randomness. */
    function corruptChannel(x, p, sr, rand) {
      let y = Float32Array.from(x);
      // demonic: its voice a few notes lower, a growling voice an octave below
      // it (roughened by a low, wavering buzz), another an octave and a fifth
      // down, faintly; gritty, and the highs dulled
      if (p.demon) {
        const lower = pitchShift(x, p.drop || -3, sr);
        const octave = pitchShift(x, -12, sr);
        const deep = pitchShift(x, -19, sr);
        for (let n = 0; n < y.length; n++) {
          const t = n / sr;
          const growl = 0.5 + 0.5 * Math.sin(2 * Math.PI * 41 * t + 1.2 * Math.sin(2 * Math.PI * 6.3 * t));
          y[n] = 0.6 * lower[n] + p.demon * (0.95 * octave[n] * (0.45 + 0.55 * growl) + 0.4 * deep[n]);
        }
        y = biquad(y, 'lowpass', 6500, 0.7, sr);
        for (let n = 0; n < y.length; n++) y[n] = Math.tanh(2.2 * y[n]);
        // (its own crisp highs, its consonants, back on top: every word still clear, not muffled)
        const crisp = biquad(x, 'highpass', 1800, 0.7, sr);
        for (let n = 0; n < y.length; n++) y[n] += 0.45 * crisp[n];
      }
      // a second voice, an octave down, under it (and a fifth down, faintly)
      if (p.double) {
        const low = pitchShift(x, -12, sr);
        const fifth = pitchShift(x, -7, sr);
        for (let n = 0; n < y.length; n++) y[n] = 0.6 * y[n] + 0.95 * p.double * low[n] + 0.25 * p.double * fifth[n];
      }
      // ghosts: each word faintly before it's said, and a metallic ring through it
      if (p.ghost) {
        const ahead = Math.round(0.28 * sr);
        const g = new Float32Array(y.length + ahead);
        for (let n = 0; n < y.length; n++) {
          const ring = Math.sin((2 * Math.PI * 53 * n) / sr);
          g[n + ahead] += y[n] * (1 - 0.45 * p.ghost + 0.45 * p.ghost * ring);
          g[n] += 0.22 * p.ghost * y[n] * (0.6 + 0.4 * ring); // (said before it's said)
        }
        y = g;
      }
      if (p.glitches) y = glitch(y, p.glitches, sr, rand);
      // a broken speaker: thin, warbling, crackling, overdriven
      if (p.radio) {
        y = biquad(biquad(y, 'highpass', 420, 0.7, sr), 'lowpass', 2900, 0.9, sr);
        const w = new Float32Array(y.length);
        for (let n = 0; n < y.length; n++) w[n] = at(y, n + 0.0025 * sr * Math.sin((2 * Math.PI * 4.5 * n) / sr)); // (wow and flutter)
        y = w;
        for (let n = 0; n < y.length; n++) {
          y[n] = Math.tanh(3.5 * y[n]) / Math.tanh(3.5);
          if (rand() < 0.0009) for (let k = 0; k < 40 && n + k < y.length; k++) y[n + k] += (rand() * 2 - 1) * 0.35 * (1 - k / 40); // (crackle)
        }
      }
      // digital grit: fewer bits, held samples
      if (p.crush) {
        const levels = Math.round(48 - 40 * p.crush);
        const hold = 1 + Math.round(4 * p.crush);
        let h = 0;
        for (let n = 0; n < y.length; n++) {
          if (n % hold === 0) h = Math.round(y[n] * levels) / levels;
          y[n] = h;
        }
        y = biquad(y, 'lowpass', 9000, 0.7, sr);
      }
      // through a metal frame: two short combs, ringing (and hollow)
      if (p.metal) {
        const m = new Float32Array(y.length);
        for (const [ms, g] of [[7.3, 0.62], [11.1, 0.55]]) {
          const D = Math.round((ms / 1000) * sr);
          const c = new Float32Array(y.length);
          for (let n = 0; n < y.length; n++) c[n] = y[n] + (n >= D ? g * c[n - D] : 0);
          for (let n = 0; n < y.length; n++) m[n] += 0.5 * c[n];
        }
        for (let n = 0; n < y.length; n++) y[n] = (1 - 0.6 * p.metal) * y[n] + 0.6 * p.metal * m[n] * 0.45;
      }
      if (p.drive) for (let n = 0; n < y.length; n++) y[n] = Math.tanh((1 + 3 * p.drive) * y[n]) / Math.tanh(1 + 3 * p.drive);
      // the echo of a big, empty building (and dark: its highs gone)
      if (p.hall) {
        y = biquad(biquad(y, 'highpass', 90, 0.7, sr), 'lowpass', 2600, 0.8, sr);
        const taps = [[0.11, 0.34], [0.19, 0.27], [0.29, 0.2], [0.43, 0.14], [0.62, 0.09], [0.85, 0.05]];
        const tail = Math.round(1.1 * sr);
        const h = new Float32Array(y.length + tail);
        const dull = biquad(y, 'lowpass', 1400, 0.7, sr);
        for (let n = 0; n < y.length; n++) h[n] += y[n];
        for (const [t, g] of taps) {
          const D = Math.round(t * sr);
          for (let n = 0; n < y.length; n++) h[n + D] += g * p.hall * dull[n];
        }
        y = h;
      }
      // a hiss and crackle under it, and the whir of a servo now and then
      if (p.static) {
        const env = biquad(Float32Array.from(y, Math.abs), 'lowpass', 8, 0.7, sr);
        for (let n = 0; n < y.length; n++) {
          y[n] += (rand() * 2 - 1) * 0.012 * p.static * (0.4 + 3 * env[n]);
          if (rand() < 0.0006) for (let k = 0; k < 60 && n + k < y.length; k++) y[n + k] += (rand() * 2 - 1) * 0.3 * p.static * (1 - k / 60);
        }
        for (let w = 0, count = 1 + Math.floor(rand() * 2); w < count; w++) {
          const start = Math.floor(rand() * Math.max(1, y.length - 0.4 * sr));
          const len = Math.round((0.18 + 0.15 * rand()) * sr);
          const f0 = 180 + 120 * rand(), f1 = f0 * (rand() < 0.5 ? 1.8 : 0.6);
          let ph = 0;
          const whir = new Float32Array(len);
          for (let k = 0; k < len; k++) {
            const u = k / len;
            ph += (f0 + (f1 - f0) * u) / sr;
            whir[k] = (2 * (ph % 1) - 1) * Math.sin(Math.PI * u) * 0.05 * p.static;
          }
          const band = biquad(whir, 'bandpass', 900, 1.2, sr);
          for (let k = 0; k < len && start + k < y.length; k++) y[start + k] += band[k] * 2.2;
        }
      }
      // about as loud as it came in (on average), its peaks softly held down
      let sumIn = 0, sumOut = 0;
      for (let n = 0; n < x.length; n++) sumIn += x[n] * x[n];
      for (let n = 0; n < y.length; n++) sumOut += y[n] * y[n];
      const k = sumOut > 0 ? Math.min(Math.max(Math.sqrt(sumIn / x.length / (sumOut / y.length)), 0.25), 4) : 1;
      for (let n = 0; n < y.length; n++) y[n] = 0.95 * Math.tanh((k * y[n]) / 0.95);
      return y;
    }

    /** Channels (Float32Arrays at `sr` Hz), corrupted with preset `which`: new ones. The same `seed`, the same glitches. */
    function corruptChannels(channels, sr, which, seed) {
      const p = PRESETS[which] || PRESETS.XD;
      return channels.map((ch) => corruptChannel(ch, p, sr, rng(seed)));
    }

    return { PRESETS, corruptChannels };
  }

  const { PRESETS, corruptChannels } = build();

  /** Channels (Float32Arrays at `sr` Hz) as an AudioBuffer of `ctx`'s. */
  function toBuffer(ctx, channels, sr) {
    const out = ctx.createBuffer(channels.length, Math.max(...channels.map((ch) => ch.length)), sr);
    channels.forEach((ch, c) => out.copyToChannel(ch, c));
    return out;
  }

  /**
   * `buffer` (an AudioBuffer from `ctx`), corrupted with preset `which`
   * (one of PRESETS): a new AudioBuffer, here and now. The same `seed`, the
   * same glitches.
   */
  function corrupt(ctx, buffer, which, seed = Math.floor(Math.random() * 1e9)) {
    const channels = Array.from({ length: buffer.numberOfChannels }, (_, c) => buffer.getChannelData(c));
    return toBuffer(ctx, corruptChannels(channels, buffer.sampleRate, which, seed), buffer.sampleRate);
  }

  /**
   * Corrupts speech off the page's thread, in a worker (made from build's
   * own source), so Jell-E's animation never waits on it: run(ctx, buffer,
   * which) resolves with the new AudioBuffer. (No worker: it does it here.)
   */
  class Corrupter {
    constructor() {
      this.worker = null; // (false: there can't be one)
      this.jobs = new Map();
      this.next = 0;
    }

    _worker() {
      if (this.worker === null) {
        try {
          const src = "'use strict';\nconst { corruptChannels } = (" + build.toString() + ')();\n' +
            'onmessage = (e) => {\n  const { id, channels, sr, which, seed } = e.data;\n' +
            '  const out = corruptChannels(channels, sr, which, seed);\n  postMessage({ id, channels: out }, out.map((c) => c.buffer));\n};\n';
          this.worker = new Worker(URL.createObjectURL(new Blob([src], { type: 'text/javascript' })));
          this.worker.onmessage = (e) => {
            const done = this.jobs.get(e.data.id);
            this.jobs.delete(e.data.id);
            if (done) done(e.data.channels);
          };
          this.worker.onerror = () => {
            this.worker = false;
            for (const done of this.jobs.values()) done(null);
            this.jobs.clear();
          };
        } catch (err) {
          this.worker = false;
        }
      }
      return this.worker || null;
    }

    run(ctx, buffer, which) {
      const seed = Math.floor(Math.random() * 1e9);
      const worker = this._worker();
      if (!worker) return Promise.resolve(corrupt(ctx, buffer, which, seed));
      const sr = buffer.sampleRate;
      const channels = Array.from({ length: buffer.numberOfChannels }, (_, c) => buffer.getChannelData(c).slice());
      const id = ++this.next;
      return new Promise((resolve) => {
        this.jobs.set(id, (out) => resolve(out ? toBuffer(ctx, out, sr) : corrupt(ctx, buffer, which, seed)));
        worker.postMessage({ id, channels, sr, which, seed }, channels.map((c) => c.buffer));
      });
    }
  }

  J.Corrupt = { corrupt, PRESETS, Corrupter };
})(window.JellE = window.JellE || {});
