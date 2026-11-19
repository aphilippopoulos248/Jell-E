/*
 * Listening to music (desktop pet): finds the beat and how the music feels
 * right now, for Jell-E to dance and sing along (js/sim/dance.js,
 * js/sim/sing.js). Pure arithmetic on the sound; js/ui/music.js feeds it.
 *
 * It gets the sound in one of two ways:
 *   - a whole song at once (setSong): one Jell-E is playing itself. It can
 *     then look ahead: it works out the beat from the music around the
 *     moment you're hearing, a little of it still to come, so Jell-E is on
 *     the beat from the first one, and it knows a big moment is coming
 *     before it does;
 *   - as it plays (feed): whatever the computer is playing (Spotify, a
 *     browser...), which it hears as it goes. Then the beat is worked out
 *     from the last few seconds and carried on from there.
 *
 * Every 10 ms of sound becomes a frame: how much the sound just changed
 * (spectral flux, the classic onset detector: drums and new notes make it
 * jump), how loud the bass, the middle and the treble are, and how much of a
 * voice there seems to be (the middle frequencies that are in the centre of
 * the stereo mix and sound like notes rather than noise: that's where the
 * singer usually is).
 *
 * The tempo comes from how those onsets repeat (autocorrelation over the
 * last 10 seconds, preferring tempos near 120 BPM when it's unsure), and the
 * beat's phase from where they line up best with a pulse at that tempo. A
 * beat clock runs on from there and is nudged a little each time, so beats
 * come evenly even through a quiet bar, and a passing drum fill doesn't
 * throw it.
 *
 * Times are in seconds on the clock of whatever the sound is coming from:
 * the song's own time for a song, the audio clock for what it hears.
 */
(function (J) {
  'use strict';

  const { clamp } = J.math;

  const FPS = 100;             // frames per second of sound (a frame every 10 ms)
  const WINDOW = 0.045;        // seconds of sound in each frame's spectrum (rounded to a power of two)
  const RING = 8192;           // frames kept (82 s)
  const BAND_LO = 40;          // Hz: the onset detector's bands go from here...
  const BAND_HI = 8000;        // ...to here (fewer if the sound doesn't reach that high)
  const BANDS = 24;
  const BASS_HI = 160;         // Hz: bass is below this...
  const TREBLE_LO = 2500;      // ...treble above this, the middle in between
  const VOICE_LO = 250;        // Hz: where a singing voice mostly is
  const VOICE_HI = 3500;
  const TEMPO_WINDOW = 10;     // seconds of onsets the tempo is found from
  const TEMPO_EVERY = 0.25;    // seconds between looks at the tempo
  const BPM_MIN = 60;
  const BPM_MAX = 200;
  const BPM_LIKELY = 120;      // when it could be either, tempos near this win...
  const BPM_SPREAD = 0.9;      // ...by this much (octaves)
  // How much a tempo's beat repeating 1, 2, 3 and 4 beats later counts:
  // most of all a bar of four later, which tells a steady beat from a riff
  // that happens to repeat every beat and a half.
  const BEAT_WEIGHTS = [0, 1, 1, 0.75, 1.5];
  const BEAT_FAINT = 0.06;     // a tempo scoring under this (how strongly its onsets repeat) is hardly a beat
  const AHEAD = 4;             // seconds of a whole song past the moment heard that the beat is worked out from
  const STATS = 10;            // seconds over which loudness is judged (what counts as loud in this song)

  // Running statistics: what's usual for this song, to judge a frame against.
  class Stat {
    constructor(seconds) {
      this.k = 1 / (seconds * FPS);
      this.n = 0;
      this.mean = 0;
      this.vary = 1;
    }
    add(x) {
      if (this.n++ === 0) {
        this.mean = x;
        this.vary = 1;
        return;
      }
      const k = Math.max(this.k, 1 / this.n); // (quick to settle at first)
      const d = x - this.mean;
      this.mean += k * d;
      this.vary += k * (d * d - this.vary);
    }
    /** `x` against the usual: 0.5 is usual, 0 well below, 1 well above. */
    judge(x) {
      return clamp(0.5 + (x - this.mean) / (3 * Math.sqrt(this.vary) + 1e-6), 0, 1);
    }
  }

  class Groove {
    constructor() {
      this.reset(44100);
    }

    /**
     * Starts afresh with sound at `sampleRate` (Hz), its first sample at
     * time `t0`: then feed() it as it comes.
     */
    reset(sampleRate, t0 = 0) {
      this.sr = sampleRate;
      this.t0 = t0;
      this.n = 1 << Math.round(Math.log2(sampleRate * WINDOW));
      if (!this.fft || this.fft.n !== this.n) {
        this.fft = new J.FFT(this.n);
        this.re = new Float64Array(this.n);
        this.im = new Float64Array(this.n);
        this.window = new Float64Array(this.n);
        for (let i = 0; i < this.n; i++) this.window[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / this.n);
        this.pm = new Float64Array(this.n / 2 + 1); // power, middle (left + right)
        this.ps = new Float64Array(this.n / 2 + 1); // power, sides (left - right)
      }
      this._bands();

      this.song = null;     // { left, right }: a whole song (setSong)
      this.ring = null;     // ...or the sound as it comes (feed)
      this.samples = 0;     // samples there are so far
      this.frames = 0;      // frames worked out so far
      this.prevBands = new Float64Array(BANDS);
      this.bandLevels = new Float64Array(BANDS);
      this.fluxMean = 0;

      const f = () => new Float32Array(RING);
      this.f = {
        onset: f(),  // how much the sound just changed (with the bass counted twice)
        pulse: f(),  // the onset with its recent average taken off: what the beat is found from
        loud: f(),   // dB, all of it
        bass: f(),   // dB
        mid: f(),
        treble: f(),
        voice: f(),  // dB, of what sounds like a voice
        voiced: f(), // 0..1: how much of the middle frequencies sound like a voice
        bright: f(), // 0..1: how high the voice's sound is
      };
      this.stats = {
        loud: new Stat(STATS), bass: new Stat(STATS), mid: new Stat(STATS), treble: new Stat(STATS),
        voice: new Stat(STATS), onset: new Stat(STATS), energy: new Stat(30),
      };

      // the beat clock: beat(t) = anchorBeat + (t - anchorTime) / period
      this.clock = null;    // { anchorTime, anchorBeat, period }
      this.pending = null;  // a different tempo it's hearing, not yet taken up: { period, since }
      this.confidence = 0;
      this.nextLook = -Infinity; // time of the next look at the tempo
      this.tmp = new Float64Array(TEMPO_WINDOW * FPS + 8);

      // what it's like now (update() fills it in)
      this.state = {
        t: 0, bpm: 0, beat: 0, phase: 0, confidence: 0, sure: false,
        onset: 0, loud: 0, energy: 0, bass: 0, mid: 0, treble: 0,
        voice: 0, voiceOnset: 0, bright: 0.5, silent: true,
        accent: 0, nextAccent: 0, rise: 0, riseIn: Infinity,
      };
      this._voiceEnv = 0;
      this._energy = 0;
      this._loud = 0;
    }

    /**
     * A whole song (its left and right channels at `sampleRate`, starting at
     * time 0): it's worked through bit by bit as update() asks for it.
     */
    setSong(left, right, sampleRate) {
      this.reset(sampleRate, 0);
      this.song = { left, right: right || left };
      this.samples = left.length;
    }

    /** More sound as it comes (left and right, the same length): it works through what it can. */
    feed(left, right) {
      if (!this.ring) {
        const size = 1 << Math.ceil(Math.log2(this.n * 2 + this.sr)); // (a second and more)
        this.ring = { mid: new Float32Array(size), side: new Float32Array(size), mask: size - 1 };
      }
      const r = this.ring;
      right = right || left;
      for (let i = 0; i < left.length; i++) {
        const j = (this.samples + i) & r.mask;
        r.mid[j] = 0.5 * (left[i] + right[i]);
        r.side[j] = 0.5 * (left[i] - right[i]);
      }
      this.samples += left.length;
      this._analyse(this.samples);
    }

    /** Up to what time there are frames. */
    get heardUntil() {
      return this._frameTime(this.frames - 1);
    }

    /**
     * Brings `state` up to time `t` (the moment being heard) and returns it.
     * For a whole song this works through the sound up to a little past `t`
     * first.
     */
    update(t) {
      if (this.song) this._analyse(Math.min(this.samples, Math.ceil((t + AHEAD + 1) * this.sr)));
      const s = this.state;
      s.t = t;
      if (this.frames < 2) return s;
      const f = clamp(this._frameAt(t), Math.max(0, this.frames - RING + 1), this.frames - 1);
      const i = f % RING;
      const F = this.f;
      const st = this.stats;

      // How it sounds right now, against what's usual for this song.
      s.loud = st.loud.judge(F.loud[i]);
      s.bass = st.bass.judge(F.bass[i]);
      s.mid = st.mid.judge(F.mid[i]);
      s.treble = st.treble.judge(F.treble[i]);
      s.onset = st.onset.judge(F.onset[i]);
      s.silent = F.loud[i] < -55;
      // energy: how loud it's been over the last couple of seconds, against the whole song
      const dt = Math.min(Math.max(t - (this._lastT ?? t), 0), 0.1);
      this._lastT = t;
      this._loud += (F.loud[i] - this._loud) * (1 - Math.exp(-dt / 1.5));
      s.energy = s.silent ? 0 : st.energy.judge(this._loud);

      // The voice: an envelope that opens quickly and closes a little more slowly.
      const voice = s.silent ? 0 : clamp(st.voice.judge(F.voice[i]) * 1.6 - 0.45, 0, 1) * F.voiced[i];
      const rate = voice > this._voiceEnv ? 40 : 14;
      this._voiceEnv += (voice - this._voiceEnv) * (1 - Math.exp(-rate * dt));
      s.voiceOnset = clamp((voice - this._voiceEnv) * 4, 0, 1);
      s.voice = clamp(this._voiceEnv * 1.25, 0, 1);
      s.bright = F.bright[i];

      // The beat.
      if (t >= this.nextLook || t < this.nextLook - 2 * TEMPO_EVERY) {
        this.nextLook = t + TEMPO_EVERY;
        this._lookForBeat(t);
      }
      const c = this.clock;
      if (c) {
        s.beat = c.anchorBeat + (t - c.anchorTime) / c.period;
        s.phase = s.beat - Math.floor(s.beat);
        s.bpm = 60 / c.period;
        s.accent = this._accent(Math.floor(s.beat));
        s.nextAccent = this.song ? this._accent(Math.floor(s.beat) + 1) : s.accent;
      }
      s.confidence = this.confidence;
      s.sure = !!c && this.confidence > 0.25 && !s.silent;

      // Whole songs: is a big moment coming? (After a quiet stretch, quiet for
      // this song, it's about to get a lot louder: a drop, the band coming back
      // in. Not the song starting.)
      s.rise = 0;
      s.riseIn = Infinity;
      if (this.song && t > 6) {
        const before = this._mean(F.loud, t - 3, t);
        if (st.energy.judge(before) < 0.32) {
          for (let ahead = 0.25; ahead <= 2; ahead += 0.25) {
            const after = this._mean(F.loud, t + ahead, t + ahead + 1.5);
            if (after - before > 6 && st.energy.judge(after) > 0.5) {
              s.rise = clamp((after - before - 6) / 6, 0.3, 1);
              s.riseIn = ahead;
              break;
            }
          }
        }
      }
      return s;
    }

    /** The time of beat number `n` (on the current beat clock), or NaN. */
    beatTime(n) {
      const c = this.clock;
      return c ? c.anchorTime + (n - c.anchorBeat) * c.period : NaN;
    }

    // ---- frames -------------------------------------------------------------

    _frameStart(f) {
      return Math.round((f * this.sr) / FPS);
    }

    _frameTime(f) {
      return this.t0 + (this._frameStart(f) + this.n / 2) / this.sr;
    }

    /** The frame (fractional) heard at time t. */
    _frameAt(t) {
      return Math.round((((t - this.t0) * this.sr - this.n / 2) * FPS) / this.sr);
    }

    /** Works out the frames whose sound has all arrived, up to sample `upTo`. */
    _analyse(upTo) {
      for (;;) {
        const start = this._frameStart(this.frames);
        if (start + this.n > upTo) break;
        if (this.ring && start < this.samples - this.ring.mask) { // (too far behind: skip ahead)
          this.frames++;
          continue;
        }
        this._frame(start, this.frames % RING);
        this.frames++;
      }
    }

    /** Splits the spectrum into bands spaced evenly in pitch, and finds the bins of each range. */
    _bands() {
      const n = this.n;
      const hz = this.sr / n;
      const top = Math.min(BAND_HI, this.sr / 2 * 0.95);
      this.bandEdges = new Int32Array(BANDS + 1);
      for (let b = 0; b <= BANDS; b++) {
        const f = BAND_LO * Math.pow(top / BAND_LO, b / BANDS);
        this.bandEdges[b] = Math.max(1, Math.round(f / hz));
      }
      for (let b = 1; b <= BANDS; b++) this.bandEdges[b] = Math.max(this.bandEdges[b], this.bandEdges[b - 1] + 1);
      this.bassBands = 0;
      while (this.bassBands < BANDS && BAND_LO * Math.pow(top / BAND_LO, (this.bassBands + 1) / BANDS) <= BASS_HI * 1.3) this.bassBands++;
      const bin = (f) => clamp(Math.round(f / hz), 1, n / 2);
      this.bins = {
        bass: [bin(30), bin(BASS_HI)], mid: [bin(BASS_HI), bin(TREBLE_LO)], treble: [bin(TREBLE_LO), n / 2],
        voice: [bin(VOICE_LO), bin(Math.min(VOICE_HI, this.sr / 2 * 0.95))],
      };
      this.hz = hz;
    }

    /** One frame: the spectrum of the sound from sample `start`, and what it says. */
    _frame(start, i) {
      const n = this.n;
      const re = this.re;
      const im = this.im;
      const w = this.window;
      // The middle (left + right) and the sides (left - right) in one go: one
      // goes in as the real part and one as the imaginary part, and they're
      // pulled apart again after the transform.
      if (this.song) {
        const L = this.song.left;
        const R = this.song.right;
        for (let k = 0; k < n; k++) {
          const l = L[start + k];
          const r = R[start + k];
          re[k] = 0.5 * (l + r) * w[k];
          im[k] = 0.5 * (l - r) * w[k];
        }
      } else {
        const { mid, side, mask } = this.ring;
        for (let k = 0; k < n; k++) {
          const j = (start + k) & mask;
          re[k] = mid[j] * w[k];
          im[k] = side[j] * w[k];
        }
      }
      this.fft.transform(re, im);
      const half = n / 2;
      const scale = 16 / (n * n); // (a full-scale sine comes out as power 1)
      const pm = this.pm;
      const ps = this.ps;
      for (let k = 0; k <= half; k++) {
        const xr = re[k], xi = im[k];
        const yr = re[(n - k) & (n - 1)], yi = im[(n - k) & (n - 1)];
        const mr = 0.5 * (xr + yr), mi = 0.5 * (xi - yi);
        const sr = 0.5 * (xi + yi), si = 0.5 * (yr - xr);
        pm[k] = (mr * mr + mi * mi) * scale;
        ps[k] = (sr * sr + si * si) * scale;
      }

      // Onsets: how much louder each band just got (log scale, so quiet and
      // loud parts count alike), compared with the bands either side of it
      // in the frame before (so a wavering note doesn't count).
      const E = this.bandEdges;
      const lv = this.bandLevels;
      for (let b = 0; b < BANDS; b++) {
        let p = 0;
        for (let k = E[b]; k < E[b + 1]; k++) p += pm[k] + ps[k];
        lv[b] = Math.log(1 + 300 * Math.sqrt(p / (E[b + 1] - E[b])));
      }
      const prev = this.prevBands;
      let flux = 0;
      let bassFlux = 0;
      for (let b = 0; b < BANDS; b++) {
        const before = Math.max(prev[b], b > 0 ? prev[b - 1] : 0, b < BANDS - 1 ? prev[b + 1] : 0);
        const up = Math.max(lv[b] - before, 0);
        flux += up;
        if (b < this.bassBands) bassFlux += up;
      }
      prev.set(lv);
      const onset = flux + 1.5 * bassFlux;
      this.fluxMean += (onset - this.fluxMean) * 0.1; // (the last tenth of a second or so)

      const F = this.f;
      F.onset[i] = onset;
      F.pulse[i] = Math.max(onset - this.fluxMean, 0);

      // Loudness, overall and in each range.
      const sum = (a, [lo, hi], b) => {
        let s = 0;
        for (let k = lo; k < hi; k++) s += a[k] + (b ? b[k] : 0);
        return s;
      };
      const dB = (p) => 10 * Math.log10(p + 1e-10);
      const bass = sum(pm, this.bins.bass, ps);
      const mid = sum(pm, this.bins.mid, ps);
      const treble = sum(pm, this.bins.treble, ps);
      F.loud[i] = dB(bass + mid + treble);
      F.bass[i] = dB(bass);
      F.mid[i] = dB(mid);
      F.treble[i] = dB(treble);

      // A voice: the part of the middle frequencies that's in the centre of
      // the mix, and sounds like notes (peaky) rather than noise (flat).
      const [vlo, vhi] = this.bins.voice;
      let centre = 0;
      let all = 0;
      let logSum = 0;
      let moment = 0;
      for (let k = vlo; k < vhi; k++) {
        const c = Math.max(pm[k] - ps[k], 0);
        centre += c;
        all += pm[k] + ps[k];
        logSum += Math.log(c + 1e-12);
        moment += c * k;
      }
      const bins = vhi - vlo;
      const flatness = centre > 0 ? Math.exp(logSum / bins) / (centre / bins) : 1;
      F.voice[i] = dB(centre);
      F.voiced[i] = clamp((centre / (all + 1e-12)) * 1.6 - 0.25, 0, 1) * clamp(1.15 - 1.6 * flatness, 0, 1);
      const centroid = centre > 0 ? (moment / centre) * this.hz : 0;
      F.bright[i] = clamp((Math.log2(Math.max(centroid, 200) / 500)) / 2, 0, 1);

      const st = this.stats;
      st.loud.add(F.loud[i]);
      st.bass.add(F.bass[i]);
      st.mid.add(F.mid[i]);
      st.treble.add(F.treble[i]);
      st.voice.add(F.voice[i]);
      st.onset.add(onset);
      if (F.loud[i] > -50) st.energy.add(F.loud[i]);
    }

    /** The average of `a` over times t0..t1 (frames there are), or -Infinity. */
    _mean(a, t0, t1) {
      const lo = Math.max(this._frameAt(t0), this.frames - RING + 1, 0);
      const hi = Math.min(this._frameAt(t1), this.frames - 1);
      if (hi < lo) return -Infinity;
      let s = 0;
      for (let f = lo; f <= hi; f++) s += a[f % RING];
      return s / (hi - lo + 1);
    }

    /** How strong beat number `n` is (or was), 0..1: the biggest onset right around it. */
    _accent(n) {
      const t = this.beatTime(n);
      if (!Number.isFinite(t)) return 0;
      const f = this._frameAt(t);
      if (f < Math.max(4, this.frames - RING + 4) || f + 4 > this.frames - 1) return 0.5;
      let m = 0;
      for (let k = f - 4; k <= f + 4; k++) m = Math.max(m, this.f.onset[k % RING]);
      return this.stats.onset.judge(m);
    }

    // ---- the beat -----------------------------------------------------------

    /**
     * Has a look at the tempo and the beat's phase around time `t` (just
     * before it, as it plays; around it, for a whole song) and nudges the
     * beat clock toward what it finds.
     */
    _lookForBeat(t) {
      const W = TEMPO_WINDOW * FPS;
      let end = this.frames - 1;
      if (this.song) end = Math.min(end, this._frameAt(t + AHEAD));
      const start = Math.max(end - W + 1, this.frames - RING + 1, 0);
      const len = end - start + 1;
      if (len < 3 * FPS) return; // (not enough heard yet)

      const x = this.tmp;
      let energy = 0;
      for (let k = 0; k < len; k++) {
        x[k] = this.f.pulse[(start + k) % RING];
        energy += x[k] * x[k];
      }
      if (energy / len < 1e-4) { // (silence: nothing to dance to)
        this.confidence *= 0.8;
        if (this.tempoScores) this.tempoScores.fill(0);
        return;
      }

      // Autocorrelation: how alike the onsets are to themselves a lag later,
      // out to four of the slowest beats.
      const lagMin = Math.floor((60 * FPS) / BPM_MAX);
      const lagMax = Math.ceil((60 * FPS) / BPM_MIN);
      const maxLag = Math.min(4 * lagMax + 2, Math.floor(len / 2));
      const ac = this._ac || (this._ac = new Float64Array(4 * lagMax + 3));
      ac.fill(0);
      for (let lag = 0; lag <= maxLag; lag++) {
        let s = 0;
        for (let k = lag; k < len; k++) s += x[k] * x[k - lag];
        ac[lag] = s / (len - lag);
      }
      // The likeness about `lag` frames later, allowing for a little slack
      // (swing, a tempo between whole frames).
      const near = (lag) => {
        const slack = 1 + 0.015 * lag;
        let m = 0;
        for (let l = Math.max(1, Math.floor(lag - slack)); l <= Math.min(maxLag, Math.ceil(lag + slack)); l++) m = Math.max(m, ac[l]);
        return m;
      };
      // A tempo scores by its beat repeating one, two, three and four beats
      // later (BEAT_WEIGHTS): a real beat repeats at all of them, while a
      // rhythm that only happens to repeat now and then (syncopation, a
      // fill) doesn't. Tempos
      // near BPM_LIKELY win a close call. The scores build up from one look
      // to the next, so the tempo doesn't jump around.
      const scores = this.tempoScores || (this.tempoScores = new Float64Array(lagMax + 2));
      const fresh = !this.clock;
      let best = -1;
      let bestLag = lagMin;
      let total = 0;
      for (let lag = lagMin; lag <= lagMax; lag++) {
        let s = 0;
        let n = 0;
        for (let k = 1; k <= 4 && k * lag <= maxLag; k++) {
          s += BEAT_WEIGHTS[k] * near(k * lag);
          n += BEAT_WEIGHTS[k];
        }
        const bpm = (60 * FPS) / lag;
        const prior = Math.exp(-0.5 * Math.pow(Math.log2(bpm / BPM_LIKELY) / BPM_SPREAD, 2));
        const score = n ? (s / n / (ac[0] + 1e-12)) * prior : 0;
        scores[lag] = fresh ? score : scores[lag] * 0.8 + score * 0.2;
        total += scores[lag];
        if (scores[lag] > best) {
          best = scores[lag];
          bestLag = lag;
        }
      }
      // How sure it is: the best tempo has to stand out from the rest, and the
      // onsets have to repeat strongly at all (a quiet intro, a riff on its
      // own, can make one tempo stand out a little while hardly having a beat).
      const clarity = best / (total / (lagMax - lagMin + 1) + 1e-12);
      const sure = clamp((clarity - 1.2) / 0.8, 0, 1) * clamp((best - BEAT_FAINT) / BEAT_FAINT, 0, 1);
      // The tempo it has already got (once it's sure of it) keeps going unless
      // another one is clearly better: otherwise it could flip between a tempo
      // and twice it (both fit) from one part of a song to the next.
      if (this.clock && this.confidence > 0.5) {
        const now = this.clock.period * FPS;
        let kept = -1;
        for (let lag = Math.max(lagMin, Math.floor(now) - 1); lag <= Math.min(lagMax, Math.ceil(now) + 1); lag++) {
          if (kept < 0 || scores[lag] > scores[kept]) kept = lag;
        }
        if (kept >= 0 && scores[kept] * 1.3 >= best) bestLag = kept;
      }
      // (between whole frames)
      const y0 = scores[bestLag - 1] || 0, y1 = scores[bestLag], y2 = scores[bestLag + 1] || 0;
      const bend = y0 - 2 * y1 + y2;
      const period = bestLag + (bend < 0 ? clamp((0.5 * (y0 - y2)) / bend, -0.5, 0.5) : 0);

      // The phase: where a pulse at that tempo lines up best with the onsets,
      // the latest ones counting most (or, for a whole song, the ones nearest
      // the moment heard).
      const middle = this.song ? clamp(this._frameAt(t) - start, 0, len - 1) : len - 1;
      let bestFit = -1;
      let beatAt = end;
      for (let s = 0; s < Math.ceil(period); s++) {
        let fit = 0;
        for (let pos = len - 1 - s; pos >= 1; pos -= period) {
          const a = Math.floor(pos);
          const v = x[a] + (x[Math.min(a + 1, len - 1)] - x[a]) * (pos - a);
          // (a beat a frame either side still counts, a little less)
          const here = Math.max(v, 0.6 * x[a - 1], 0.6 * x[Math.min(a + 2, len - 1)]);
          fit += here * Math.pow(0.92, Math.abs(pos - middle) / period);
        }
        if (fit > bestFit) {
          bestFit = fit;
          beatAt = start + len - 1 - s;
        }
      }
      this._adopt(this._frameTime(beatAt), period / FPS, sure, t);
    }

    /**
     * Brings the beat clock into line with what it just found: a beat at
     * time `beatAt`, every `period` seconds, this sure of it (0..1).
     */
    _adopt(beatAt, period, sure, now) {
      this.confidence += (sure - this.confidence) * 0.3;
      let c = this.clock;
      if (!c) {
        if (sure < 0.15) return;
        // (counting from the beat it found)
        this.clock = { anchorTime: beatAt, anchorBeat: 0, period };
        return;
      }
      // Re-anchored now, so the beat count carries on smoothly.
      c.anchorBeat += (now - c.anchorTime) / c.period;
      c.anchorTime = now;
      let snap = false;
      const ratio = period / c.period;
      if (Math.abs(ratio - 1) < 0.05) {
        this.pending = null;
        c.period += (period - c.period) * (0.1 + 0.2 * sure);
      } else {
        // Another tempo: taken up once it has stuck for a while (longer when
        // it's the same tempo counted twice as fast or slow).
        const octave = Math.abs(ratio - 2) < 0.1 || Math.abs(ratio - 0.5) < 0.05;
        if (this.pending && Math.abs(period / this.pending.period - 1) < 0.05) {
          this.pending.period = period;
          if (now - this.pending.since >= (octave ? 8 : 2)) {
            c.period = period;
            this.pending = null;
            snap = true;
          }
        } else {
          this.pending = { period, since: now };
        }
        if (!snap) return; // (keeps its beat meanwhile)
      }
      // The beat it found should fall on a whole beat: nudge the clock that
      // way, a little at a time (all at once when the tempo has just changed).
      const found = c.anchorBeat + (beatAt - c.anchorTime) / c.period;
      const off = found - Math.round(found);
      c.anchorBeat -= snap ? off : clamp(off * (0.15 + 0.25 * sure), -0.06, 0.06);
    }
  }

  Groove.FPS = FPS;
  J.Groove = Groove;
})(window.JellE = window.JellE || {});
