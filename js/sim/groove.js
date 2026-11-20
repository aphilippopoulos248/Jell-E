/*
 * Listening to music (desktop pet): finds the beat and how the music feels
 * right now, for Jell-E to dance and sing along (js/sim/dance.js,
 * js/sim/sing.js). Pure arithmetic on the sound; js/ui/music.js feeds it.
 *
 * It gets the sound in one of two ways:
 *   - a whole song at once (setSong): one Jell-E is playing itself. It can
 *     then look ahead: it works out the beat from the music around the
 *     moment you're hearing, a little of it still to come, so Jell-E is on
 *     the beat from the first one. And it goes through the whole song before
 *     it starts (scan), so it knows the song's parts: where the beat drops
 *     out, where it's all there, and which parts are the big ones (below);
 *   - as it plays (feed): whatever the computer is playing (Spotify, a
 *     browser...), which it hears as it goes. Then the beat is worked out
 *     from the last few seconds and carried on from there, and how big a
 *     part is, from the last minute or so.
 *
 * Every 10 ms of sound becomes a frame: how much the sound just changed
 * (spectral flux, the classic onset detector: drums and new notes make it
 * jump), how loud the bass, the middle and the treble are, and how much of a
 * voice there seems to be (the middle frequencies that are in the centre of
 * the stereo mix and sound like notes rather than noise: that's where the
 * singer usually is).
 *
 * The tempo comes from how those onsets repeat (autocorrelation over the
 * last 10 seconds, preferring tempos near 120 BPM when it's unsure, and the
 * tempo of the song as a whole when it knows it), and the beat's phase from
 * where they line up best with a pulse at that tempo. A beat clock runs on
 * from there and is nudged a little each time, so beats come evenly even
 * through a quiet bar, and a passing drum fill doesn't throw it.
 *
 * How danceable a part is (`drive`, 0..1, and `level`, 0..3) is judged
 * against the rest of the song, not by how loud it is: most songs are about
 * as loud all the way through. What changes from part to part is what's
 * playing:
 *   - the bottom end (the kick drum and the bass): when it drops out, that's
 *     a break, and there's not much to dance to until it's back;
 *   - everything above it, and how wide it's spread across the stereo mix:
 *     the big parts (a chorus, a hook, a drop) have more going on up there
 *     than the rest of the song with the beat in.
 * So: level 0 is a break (or no music), 1 a light part (some of the bottom
 * end missing), 2 the song going along with its full beat, and 3 its biggest
 * parts. A whole song is cut into sections at the moments that changes, so
 * what's coming, and when, is known ahead.
 *
 * The music's parts (`parts`, eight of them, 0..1 each: PARTS below) are what
 * Jell-E's musical droplets move to when it DJs (js/sim/dj.js), like the
 * bars of a spectrum display, but by what's playing rather than by pitch
 * alone: the kick drum's thump, the bass, the warmth above it, the melody
 * (the middle of the sound out at the sides of the stereo mix, where the
 * instruments are), the singer's voice (the middle of it), the snare and
 * claps, the hi-hats, and the shimmer at the top. Each is judged against its
 * own loudest of the last little while, so every one of them moves, however
 * the song is mixed. The drums' ones jump on each hit and fall back; the
 * others follow how loud their part is.
 *
 * Times are in seconds on the clock of whatever the sound is coming from:
 * the song's own time for a song, the audio clock for what it hears.
 */
(function (J) {
  'use strict';

  const { clamp, smoothstep } = J.math;

  const FPS = 100;             // frames per second of sound (a frame every 10 ms)
  const WINDOW = 0.045;        // seconds of sound in each frame's spectrum (rounded to a power of two)
  const RING = 8192;           // frames kept (82 s), as it plays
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
  const SONG_TEMPO = 0.05;     // octaves: tempos this near the whole song's count in full...
  const OTHER_TEMPO = 0.4;     // ...others only this much (so a passing rhythm doesn't pull the beat away)
  const AHEAD = 4;             // seconds of a whole song past the moment heard that the beat is worked out from
  const STATS = 10;            // seconds over which loudness is judged (what counts as loud in this song)
  const SILENT = -55;          // dB: quieter than this is no music

  // A song's parts (see the top). A step is a tenth of a second.
  const HOP = 10;              // frames in a step
  const STEPS = 1024;          // steps kept as it plays (102 s)
  const DB = Math.LN10 / 20;   // a decibel, in the units the bands' levels are in (natural log of amplitude)
  const MEDIAN = 1.6;          // seconds: the levels are smoothed over this (a median: the edges of a part stay sharp)
  const KICK_GONE = 0.25;      // the drum's thump at this much of its usual: gone (a break)...
  const KICK_FULL = 0.6;       // ...and at this much: all there
  const LOW_LIGHT = -6 * DB;   // the bottom end this far under its usual: a light part...
  const LOW_FULL = -2 * DB;    // ...and this near it: all there
  const WIDE = 2;              // how much the stereo width counts toward how much is going on (per unit of the sides' share)
  const MIN_LIFT = 0.6 * DB;   // the big parts have at least this much more going on than the rest (else: it's all much the same)
  const LIGHT = 0.4;           // the drive of a light part (the drum without much of a bottom end under it)...
  const PLAIN = 0.6;           // ...of a part with its full beat and nothing more...
  const THIN = 0.05;           // ...or this much less, with less going on above than usual (it still has its beat)
  const RARE = [0.25, 0.5];    // a song with its full beat for only this share of it (or less): those parts are its big ones, all of them (up to this share: some)
  const EDGES = [0.2, 0.5, 0.8]; // the drive where one level becomes the next...
  const EDGE_STICK = 0.03;     // ...give or take this, so it doesn't flip back and forth
  const MIN_BREAK = 1.2;       // seconds: no break is shorter than this...
  const MIN_PART = 3;          // ...and no other section than this
  const LIVE_EVERY = 1;        // seconds between looks at what's usual, as it plays
  const LIVE_DWELL = 2;        // seconds a level lasts at least, as it plays

  // The music's parts (see the top), in the order of `state.parts`. `hit`: a
  // drum's (it jumps on each hit); the others follow their part's level.
  const PARTS = [
    { name: 'kick', hit: true },
    { name: 'bass' },
    { name: 'warm' },
    { name: 'tune' },
    { name: 'voice' },
    { name: 'snare', hit: true },
    { name: 'hat', hit: true },
    { name: 'shine' },
  ];
  const WARM_HI = 500;         // Hz: the warmth is from the bass up to here
  const TUNE = [350, 4000];    // Hz: where the melody mostly is
  const SNARE = [900, 3200];   // Hz: where a snare or a clap cracks...
  const HAT_LO = 3200;         // ...and the hi-hats tick above that
  const PART_RANGE = 12 * DB;  // a part this far under its loudest lately is at nothing
  const PART_MEMORY = 9;       // seconds over which a part's loudest fades from memory
  const PART_FALL = [9, 5];    // per second: how quickly a part falls back, a drum's and the others'
  const HIT_FLOOR = [1.2, 0.35]; // a hit under this isn't one (the kick's thump; the others' flux)

  const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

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

  // ---- a song's parts ---------------------------------------------------------

  /** The value `p` (0..1) of the way up the sorted `values`. */
  function quantile(values, p) {
    if (!values.length) return 0;
    const at = clamp(p, 0, 1) * (values.length - 1);
    const i = Math.floor(at);
    return values[i] + (values[Math.min(i + 1, values.length - 1)] - values[i]) * (at - i);
  }

  /** `a` averaged over `width` steps around each one. */
  function boxed(a, width) {
    const n = a.length;
    const out = new Float32Array(n);
    const half = Math.floor(width / 2);
    let sum = 0;
    let count = 0;
    for (let i = -half; i < n; i++) {
      const add = i + half;
      const drop = i - (width - half);
      if (add < n) { sum += a[add]; count++; }
      if (drop >= 0) { sum -= a[drop]; count--; }
      if (i >= 0) out[i] = sum / Math.max(count, 1);
    }
    return out;
  }

  /** The median of `a` over `width` steps around each one: smooths it, and keeps its steps up and down sharp. */
  function medianed(a, width) {
    const n = a.length;
    const out = new Float32Array(n);
    const half = Math.floor(width / 2);
    const win = [];
    for (let i = 0; i < n; i++) {
      win.length = 0;
      for (let k = Math.max(i - half, 0); k <= Math.min(i + half, n - 1); k++) win.push(a[k]);
      win.sort((x, y) => x - y);
      out[i] = win[win.length >> 1];
    }
    return out;
  }

  /**
   * What's usual for a song (or for what's been heard lately), from its
   * steps (`ok`: the ones with music in): how strong its bottom end and its
   * drum are when they're there, and how much goes on above them, usually
   * and in its big parts.
   */
  function usual(low, high, kick, ok) {
    const n = low.length;
    const pick = (a, keep) => {
      const out = [];
      for (let i = 0; i < n; i++) if (keep(i)) out.push(a[i]);
      return out.sort((x, y) => x - y);
    };
    const kickTop = quantile(pick(kick, (i) => ok[i]), 0.85);
    // (the bottom end as it usually is under the drum: a song that's mostly a
    // light groove isn't light, that's just how it goes)
    const drum = (i) => ok[i] && kick[i] > KICK_FULL * kickTop;
    let under = pick(low, drum);
    if (under.length < 20) under = pick(low, (i) => ok[i]);
    const lowTop = quantile(under, 0.5);
    // (how much goes on above, in the parts with the beat all there)
    const beat = (i) => drum(i) && low[i] - lowTop > LOW_FULL;
    let full = pick(high, beat);
    let music = 0;
    for (let i = 0; i < n; i++) music += ok[i];
    const share = full.length / Math.max(music, 1);
    if (full.length < 20) full = pick(high, (i) => ok[i]);
    return {
      lowTop, kickTop, highUsual: quantile(full, 0.35), highTop: quantile(full, 0.9),
      plain: PLAIN + (1 - PLAIN) * smoothstep(RARE[1], RARE[0], share),
    };
  }

  /**
   * How danceable a moment is, 0..1 (see the top), against what's usual
   * (`u`): nothing without the drum's thump; with it, more for a full
   * bottom end, and more again for how much goes on above.
   */
  function driveOf(low, high, kick, u) {
    const thump = smoothstep(KICK_GONE, KICK_FULL, kick / (u.kickTop + 1e-9));
    const bottom = smoothstep(LOW_LIGHT, LOW_FULL, low - u.lowTop);
    const lift = (high - u.highUsual) / Math.max(u.highTop - u.highUsual, MIN_LIFT);
    return thump * (LIGHT + bottom * (clamp(u.plain + (1 - u.plain) * lift, u.plain - THIN, 1) - LIGHT));
  }

  /** The level (0..3) for a drive, coming from level `was`: it changes once the drive is clearly past an edge. */
  function levelOf(drive, was) {
    let level = was;
    while (level < EDGES.length && drive > EDGES[level] + EDGE_STICK) level++;
    while (level > 0 && drive < EDGES[level - 1] - EDGE_STICK) level--;
    return level;
  }

  /**
   * A whole song, gone through from start to end before it plays: its tempo
   * and its sections ([{ t0, t1, level, drive }], in order, the whole song
   * covered). scan() does the work, a little at a time.
   */
  class SongMap {
    constructor(left, right, sampleRate) {
      // Its own listener, which keeps every frame of the song.
      const scout = (this.scout = Object.create(Groove.prototype));
      const frames = Math.max(Math.floor(((left.length - (1 << Math.round(Math.log2(sampleRate * WINDOW)))) * FPS) / sampleRate) + 1, 1);
      scout.reset(sampleRate, 0, frames + HOP);
      scout._load(left, right);
      this.total = frames;
      this.done = false;
      this.period = 0;      // the song's tempo: seconds a beat (0: it has none to speak of)
      this.sections = [];
      this.drive = null;    // step by step
      this.index = 0;       // (the section last asked for)
    }

    /** Goes on through the song for about `ms` milliseconds (all of it, if not given). True once it's done. */
    scan(ms = Infinity) {
      if (this.done) return true;
      const until = now() + ms;
      const scout = this.scout;
      while (scout.frames < this.total) {
        scout._analyse(scout._frameStart(Math.min(scout.frames + 100, this.total) - 1) + scout.n);
        if (now() >= until) return false;
      }
      this._finish();
      this.scout = null; // (lets go of the frames)
      this.done = true;
      return true;
    }

    /** The section playing at time `t` (and `next`, the one after, or null). */
    at(t) {
      const all = this.sections;
      let i = clamp(this.index, 0, all.length - 1);
      while (i > 0 && t < all[i].t0) i--;
      while (i < all.length - 1 && t >= all[i].t1) i++;
      this.index = i;
      return all[i];
    }

    /** How danceable the song is at time `t`, 0..1. */
    driveAt(t) {
      const at = clamp((t - this.first) * (FPS / HOP), 0, this.drive.length - 1);
      const i = Math.floor(at);
      return this.drive[i] + (this.drive[Math.min(i + 1, this.drive.length - 1)] - this.drive[i]) * (at - i);
    }

    _finish() {
      const scout = this.scout;
      const C = scout.coarse;
      const n = Math.floor(scout.frames / HOP);
      this.first = scout._frameTime(HOP / 2 - 0.5); // (the middle of the first step)
      this.period = scout._songTempo() / FPS;

      // The levels step by step, smoothed over a beat (so the drum's own up
      // and down is gone) and then with a median (so a part's edges stay sharp).
      const beat = clamp(Math.round(((this.period || 0.5) * FPS) / HOP), 3, 10);
      const median = Math.round((MEDIAN * FPS) / HOP) | 1;
      const smoothed = (a) => medianed(boxed(a.subarray(0, n), beat), median);
      const low = smoothed(C.low);
      const high = smoothed(C.high);
      const wide = smoothed(C.wide);
      const kick = smoothed(C.kick);
      for (let i = 0; i < n; i++) high[i] += WIDE * wide[i];
      const ok = new Uint8Array(n);
      for (let i = 0; i < n; i++) ok[i] = C.loud[i] > SILENT + 5 ? 1 : 0;
      const u = (this.usual = usual(low, high, kick, ok));

      const drive = (this.drive = new Float32Array(Math.max(n, 1)));
      const level = new Uint8Array(Math.max(n, 1));
      let was = 0;
      for (let i = 0; i < n; i++) {
        drive[i] = ok[i] ? driveOf(low[i], high[i], kick[i], u) : 0;
        level[i] = was = levelOf(drive[i], was);
      }

      // Sections: runs of the same level, the short ones joined to a neighbour.
      let parts = [];
      for (let i = 0; i < n; i++) {
        const last = parts[parts.length - 1];
        if (last && last.level === level[i]) last.to = i + 1;
        else parts.push({ from: i, to: i + 1, level: level[i] });
      }
      if (!parts.length) parts.push({ from: 0, to: 1, level: 0 });
      const mean = (p) => {
        let sum = 0;
        for (let i = p.from; i < p.to; i++) sum += drive[i];
        return sum / (p.to - p.from);
      };
      const short = (p) => p.to - p.from < Math.round(((p.level ? MIN_PART : MIN_BREAK) * FPS) / HOP);
      for (;;) {
        let k = -1;
        for (let i = 0; i < parts.length; i++) {
          if (short(parts[i]) && (k < 0 || parts[i].to - parts[i].from < parts[k].to - parts[k].from)) k = i;
        }
        if (k < 0 || parts.length === 1) break;
        // (joined to the neighbour it's most like)
        const d = mean(parts[k]);
        const before = k > 0 ? Math.abs(mean(parts[k - 1]) - d) : Infinity;
        const after = k < parts.length - 1 ? Math.abs(mean(parts[k + 1]) - d) : Infinity;
        if (before <= after) parts[k - 1].to = parts[k].to;
        else parts[k + 1].from = parts[k].from;
        parts.splice(k, 1);
      }
      parts = parts.filter((p, i) => {
        if (i === 0 || parts[i - 1].level !== p.level) return true;
        let j = i - 1;
        while (parts[j].gone) j--;
        parts[j].to = p.to;
        p.gone = true;
        return false;
      });

      // Where each one starts, to the frame: where the sound changes most.
      // (Told by the bottom end or by what's above it, whichever changes more there.)
      const F = scout.f;
      const around = (a, i, side) => {
        let sum = 0;
        let count = 0;
        for (let k = 1; k <= 10; k++) {
          const j = i + side * k - (side > 0 ? 1 : 0);
          if (j >= 0 && j < n) { sum += a[j]; count++; }
        }
        return count ? sum / count : 0;
      };
      const edge = (p, q) => {
        const f0 = p.to * HOP;
        const lowStep = (around(low, p.to, 1) - around(low, p.to, -1)) / (LOW_FULL - LOW_LIGHT);
        const highStep = (around(high, p.to, 1) - around(high, p.to, -1)) / Math.max(u.highTop - u.highUsual, MIN_LIFT);
        const bottom = Math.abs(lowStep) >= Math.abs(highStep);
        const a = bottom ? F.low : F.high;
        const up = (bottom ? lowStep : highStep) >= 0 ? 1 : -1;
        const span = 40;
        let best = -Infinity;
        let at = f0;
        for (let c = Math.max(f0 - 60, span); c <= Math.min(f0 + 60, scout.frames - span); c++) {
          let d = 0;
          for (let k = 0; k < span; k++) d += a[c + k] - a[c - 1 - k];
          if (d * up > best) {
            best = d * up;
            at = c;
          }
        }
        return scout._frameTime(at) - (0.5 * scout.n) / scout.sr; // (the start of that frame's sound)
      };
      const end = scout._frameTime(scout.frames - 1);
      this.sections = parts.map((p, i) => ({
        t0: i === 0 ? -Infinity : edge(parts[i - 1], p),
        t1: Infinity,
        level: p.level,
        drive: mean(p),
        next: null,
      }));
      this.sections.forEach((s, i, all) => {
        if (i < all.length - 1) {
          s.t1 = all[i + 1].t0;
          s.next = all[i + 1];
        }
      });
      this.end = end;
    }
  }

  class Groove {
    constructor() {
      this.reset(44100);
    }

    /**
     * Starts afresh with sound at `sampleRate` (Hz), its first sample at
     * time `t0`: then feed() it as it comes. (`keep`: how many frames it
     * keeps.)
     */
    reset(sampleRate, t0 = 0, keep = RING) {
      this.sr = sampleRate;
      this.t0 = t0;
      this.cap = keep;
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
      this.map = null;      // ...and its parts (SongMap)
      this.ring = null;     // ...or the sound as it comes (feed)
      this.samples = 0;     // samples there are so far
      this.frames = 0;      // frames worked out so far
      this.prevBands = new Float64Array(BANDS);
      this.bandLevels = new Float64Array(BANDS);
      this.fluxMean = 0;

      const f = () => new Float32Array(keep);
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
        low: f(),    // the bottom end's level (the bass bands', averaged)...
        high: f(),   // ...and the level of everything above it
        // the music's parts (see the top), the ones not already here:
        thump: f(),  // the kick: how much louder the bottom end just got
        warm: f(),   // the level just above the bass
        tune: f(),   // the level of the middle, out at the sides mostly
        snare: f(),  // how much the upper middle just jumped
        hat: f(),    // ...and the top
        shine: f(),  // the level of the top
      };
      // The same step by step (a tenth of a second each): what a song's parts are told by.
      const steps = keep === RING ? STEPS : Math.ceil(keep / HOP) + 1;
      const c = () => new Float32Array(steps);
      this.coarse = { cap: steps, low: c(), high: c(), wide: c(), kick: c(), loud: c() };
      this._step = { n: 0, low: 0, high: 0, wide: 0, kick: 0, power: 0 }; // (the step being added up)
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
      this.tempoScores = null;
      this.songPeriod = 0;  // a whole song's tempo, once it's known (frames a beat; 0: not known)

      // as it plays: what's usual lately, and the part it's in
      this.live = { usual: null, nextLook: -Infinity, level: 0, since: -Infinity, drive: 0 };
      // the music's parts: each one's loudest lately, and the last frame looked at
      this.partPeak = new Float32Array(PARTS.length);
      this.partFrame = -1;

      // what it's like now (update() fills it in)
      this.state = {
        t: 0, bpm: 0, beat: 0, phase: 0, confidence: 0, sure: false,
        onset: 0, loud: 0, energy: 0, bass: 0, mid: 0, treble: 0,
        voice: 0, voiceOnset: 0, bright: 0.5, silent: true,
        accent: 0, nextAccent: 0,
        // the part of the song it's in: how danceable (0..1), its level (0..3),
        // when it started and ends, and the level of the next (a whole song,
        // gone through: `mapped`; otherwise it ends who knows when)
        drive: 0, level: 0, mapped: false, partStart: -Infinity, partEnd: Infinity, nextLevel: 0,
        // the music's parts right now, 0..1 each (PARTS: kick, bass, warm, tune, voice, snare, hat, shine)
        parts: new Float32Array(PARTS.length),
      };
      this._voiceEnv = 0;
      this._energy = 0;
      this._loud = 0;
      this._lastT = undefined;
    }

    /**
     * A whole song (its left and right channels at `sampleRate`, starting at
     * time 0): it's worked through bit by bit as update() asks for it. Its
     * parts (see the top) are known once scan() has gone through it.
     */
    setSong(left, right, sampleRate) {
      this.reset(sampleRate, 0);
      this._load(left, right);
      this.map = new SongMap(left, this.song.right, sampleRate);
    }

    _load(left, right) {
      this.song = { left, right: right || left };
      this.samples = left.length;
    }

    /**
     * A whole song: goes through it to find its parts, for about `ms`
     * milliseconds (a few minutes of music take a tenth of a second or so).
     * True once that's done (or there's no song).
     */
    scan(ms) {
      const map = this.map;
      if (!map) return true;
      if (!map.done && map.scan(ms)) this.songPeriod = map.period * FPS;
      return map.done;
    }

    /** A whole song's sections, once it has been gone through ([{ t0, t1, level, drive }]), or null. */
    get sections() {
      return this.map && this.map.done ? this.map.sections : null;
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
      if (this.song) {
        this._analyse(Math.min(this.samples, Math.ceil((t + AHEAD + 1) * this.sr)));
        if (this.map && !this.map.done) this.scan(4); // (if nobody did before it started)
      }
      const s = this.state;
      s.t = t;
      if (this.frames < 2) return s;
      const f = clamp(this._frameAt(t), Math.max(0, this.frames - this.cap + 1), this.frames - 1);
      const i = f % this.cap;
      const F = this.f;
      const st = this.stats;

      // How it sounds right now, against what's usual for this song.
      s.loud = st.loud.judge(F.loud[i]);
      s.bass = st.bass.judge(F.bass[i]);
      s.mid = st.mid.judge(F.mid[i]);
      s.treble = st.treble.judge(F.treble[i]);
      s.onset = st.onset.judge(F.onset[i]);
      s.silent = F.loud[i] < SILENT;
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

      this._parts(f, dt, s);

      // The part of the song it's in.
      if (this.map && this.map.done) {
        const part = this.map.at(t);
        s.mapped = true;
        s.drive = s.silent ? 0 : this.map.driveAt(t);
        s.level = part.level;
        s.partStart = part.t0;
        s.partEnd = part.t1;
        s.nextLevel = part.next ? part.next.level : 0;
      } else {
        this._partNow(t, f, s);
      }
      return s;
    }

    /**
     * The music's parts at frame `f` (state.parts, see the top), from the
     * frames since the last look: each against its own loudest lately, the
     * drums' jumping on a hit and falling back, the others easing along.
     */
    _parts(f, dt, s) {
      const F = this.f;
      const out = s.parts;
      const peak = this.partPeak;
      const oldest = Math.max(this.frames - this.cap + 1, 0);
      // (the frames since the last look; a jump in time: just this one)
      let from = this.partFrame + 1;
      if (from > f || from < f - 20) from = f;
      from = Math.max(from, oldest);
      this.partFrame = f;
      const fade = Math.exp(-dt / PART_MEMORY);
      for (let c = 0; c < PARTS.length; c++) {
        const part = PARTS[c];
        let now = 0;
        if (part.name === 'voice') {
          now = s.voice; // (already against what's usual, and eased)
        } else if (!s.silent) {
          const a = part.name === 'kick' ? F.thump : part.name === 'bass' ? F.low : F[part.name];
          let v = 0;
          for (let k = from; k <= f; k++) v = Math.max(v, a[k % this.cap]);
          peak[c] = Math.max(peak[c] * fade, v);
          if (part.hit) {
            const floor = HIT_FLOOR[c === 0 ? 0 : 1];
            now = clamp((v - 0.15 * peak[c]) / (0.85 * Math.max(peak[c], floor)), 0, 1);
          } else {
            // (hardly there at all, the whole time: it's not playing)
            now = clamp(1 - (peak[c] - v) / PART_RANGE, 0, 1) * smoothstep(0.25, 0.7, peak[c]);
          }
        }
        // up at once, back down more slowly
        const fall = PART_FALL[part.hit ? 0 : 1];
        out[c] = now >= out[c] ? now : Math.max(now, out[c] * Math.exp(-fall * dt));
      }
    }

    /** The time of beat number `n` (on the current beat clock), or NaN. */
    beatTime(n) {
      const c = this.clock;
      return c ? c.anchorTime + (n - c.anchorBeat) * c.period : NaN;
    }

    /**
     * As it plays (nothing known ahead): how danceable the last second and a
     * half was, against what's been usual for the last minute or so, and the
     * level that makes.
     */
    _partNow(t, frame, s) {
      const L = this.live;
      const C = this.coarse;
      const last = Math.floor((frame + 1) / HOP) - 1; // the last whole step heard
      const first = Math.max(Math.floor(this.frames / HOP) - C.cap + 1, 0);
      s.mapped = false;
      s.partEnd = Infinity;
      if (last - first < 20) { // (a couple of seconds in: it goes by whether there's music)
        s.drive = s.silent ? 0 : PLAIN;
      } else {
        if (t >= L.nextLook || t < L.nextLook - 2 * LIVE_EVERY) {
          L.nextLook = t + LIVE_EVERY;
          const n = last - first + 1;
          const take = (a) => {
            const out = new Float32Array(n);
            for (let k = 0; k < n; k++) out[k] = a[(first + k) % C.cap];
            return boxed(out, 5);
          };
          const high = take(C.high);
          const wide = take(C.wide);
          const loud = take(C.loud);
          for (let k = 0; k < n; k++) high[k] += WIDE * wide[k];
          const ok = new Uint8Array(n);
          for (let k = 0; k < n; k++) ok[k] = loud[k] > SILENT + 5 ? 1 : 0;
          L.usual = usual(take(C.low), high, take(C.kick), ok);
        }
        const span = Math.min(15, last - first + 1);
        let low = 0, high = 0, kick = 0;
        for (let k = last - span + 1; k <= last; k++) {
          const j = k % C.cap;
          low += C.low[j];
          high += C.high[j] + WIDE * C.wide[j];
          kick += C.kick[j];
        }
        s.drive = s.silent ? 0 : driveOf(low / span, high / span, kick / span, L.usual);
      }
      const level = levelOf(s.drive, L.level);
      // (a level lasts a moment, except that the music stopping stops it at once)
      if (level !== L.level && (t - L.since >= LIVE_DWELL || t < L.since || s.silent)) {
        L.level = level;
        L.since = t;
      }
      s.level = L.level;
      s.partStart = L.since;
      s.nextLevel = L.level;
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
        this._frame(start, this.frames % this.cap);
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
        tune: [bin(TUNE[0]), bin(Math.min(TUNE[1], this.sr / 2 * 0.95))],
      };
      this.hz = hz;
      // The bands of the music's parts (see the top): [first, one past the last].
      const band = (f) => {
        let b = 0;
        while (b < BANDS && BAND_LO * Math.pow(top / BAND_LO, (b + 0.5) / BANDS) < f) b++;
        return b;
      };
      const some = ([a, b]) => (b > a ? [a, b] : [Math.max(Math.min(a, BANDS - 1), 0), Math.max(Math.min(a, BANDS - 1), 0) + 1]);
      this.partBands = {
        warm: some([this.bassBands, band(WARM_HI)]),
        snare: some([band(SNARE[0]), band(SNARE[1])]),
        hat: some([band(HAT_LO), BANDS]),
        shine: some([band(TREBLE_LO), BANDS]),
      };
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
      const PB = this.partBands;
      let flux = 0;
      let bassFlux = 0;
      let thump = 0; // (how much louder the bottom end just got, as it is, not on a log scale: a drum's thump, not a quiet note)
      let snare = 0; // (how much the upper middle just jumped, and the top: a snare or a clap, a hi-hat)
      let hat = 0;
      for (let b = 0; b < BANDS; b++) {
        const before = Math.max(prev[b], b > 0 ? prev[b - 1] : 0, b < BANDS - 1 ? prev[b + 1] : 0);
        const up = Math.max(lv[b] - before, 0);
        flux += up;
        if (b < this.bassBands) {
          bassFlux += up;
          thump += Math.max(Math.exp(lv[b]) - Math.exp(before), 0);
        }
        if (b >= PB.snare[0] && b < PB.snare[1]) snare += up;
        if (b >= PB.hat[0] && b < PB.hat[1]) hat += up;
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

      // What a song's parts are told by (see the top): the level of the
      // bottom end and of everything above it (each band counting the same,
      // so another layer up high counts as much as a louder bass), and how
      // much of what's above is out at the sides of the stereo mix.
      let low = 0;
      let high = 0;
      for (let b = 0; b < BANDS; b++) {
        if (b < this.bassBands) low += lv[b];
        else high += lv[b];
      }
      low /= this.bassBands || 1;
      high /= BANDS - this.bassBands || 1;
      F.low[i] = low;
      F.high[i] = high;
      // The music's parts (see the top) that aren't worked out yet.
      const level = ([a, b]) => {
        let s = 0;
        for (let k = a; k < b; k++) s += lv[k];
        return s / (b - a);
      };
      F.thump[i] = thump;
      F.snare[i] = snare / (PB.snare[1] - PB.snare[0]);
      F.hat[i] = hat / (PB.hat[1] - PB.hat[0]);
      F.warm[i] = level(PB.warm);
      F.shine[i] = level(PB.shine);
      // (the melody: what's out at the sides, and a little of the middle, so a mono song has one too)
      const [tlo, thi] = this.bins.tune;
      F.tune[i] = Math.log(1 + 300 * Math.sqrt((sum(ps, this.bins.tune) + 0.15 * sum(pm, this.bins.tune)) / Math.max(thi - tlo, 1)));
      const sides = sum(ps, this.bins.mid) + sum(ps, this.bins.treble);
      const step = this._step;
      step.n++;
      step.low += low;
      step.high += high;
      step.kick += thump;
      step.wide += sides / (mid + treble + 1e-9);
      step.power += bass + mid + treble;
      if ((this.frames + 1) % HOP === 0) {
        const C = this.coarse;
        const j = Math.floor(this.frames / HOP) % C.cap;
        C.low[j] = step.low / step.n;
        C.high[j] = step.high / step.n;
        C.kick[j] = step.kick / step.n;
        C.wide[j] = step.wide / step.n;
        C.loud[j] = dB(step.power / step.n);
        step.n = step.low = step.high = step.kick = step.wide = step.power = 0;
      }

      const st = this.stats;
      st.loud.add(F.loud[i]);
      st.bass.add(F.bass[i]);
      st.mid.add(F.mid[i]);
      st.treble.add(F.treble[i]);
      st.voice.add(F.voice[i]);
      st.onset.add(onset);
      if (F.loud[i] > -50) st.energy.add(F.loud[i]);
    }

    /** How strong beat number `n` is (or was), 0..1: the biggest onset right around it. */
    _accent(n) {
      const t = this.beatTime(n);
      if (!Number.isFinite(t)) return 0;
      const f = this._frameAt(t);
      if (f < Math.max(4, this.frames - this.cap + 4) || f + 4 > this.frames - 1) return 0.5;
      let m = 0;
      for (let k = f - 4; k <= f + 4; k++) m = Math.max(m, this.f.onset[k % this.cap]);
      return this.stats.onset.judge(m);
    }

    // ---- the beat -----------------------------------------------------------

    /**
     * How alike the `len` onsets in `x` are to themselves a lag later, out to
     * four of the slowest beats (`ac`, by lag). Returns the longest lag there is.
     */
    _autocorrelate(x, len, ac) {
      const lagMax = Math.ceil((60 * FPS) / BPM_MIN);
      const maxLag = Math.min(4 * lagMax + 2, Math.floor(len / 2));
      ac.fill(0);
      for (let lag = 0; lag <= maxLag; lag++) {
        let s = 0;
        for (let k = lag; k < len; k++) s += x[k] * x[k - lag];
        ac[lag] = s / (len - lag);
      }
      return maxLag;
    }

    /**
     * How well each tempo (a beat every `lag` frames) fits what `ac` says
     * (_autocorrelate), into `scores`. A tempo scores by its beat repeating
     * one, two, three and four beats later (BEAT_WEIGHTS): a real beat
     * repeats at all of them, while a rhythm that only happens to repeat now
     * and then (syncopation, a fill) doesn't. Tempos near BPM_LIKELY win a
     * close call, and so do ones near the whole song's tempo (`songLag`, if
     * it's known). `keep`: how much of the scores from before stays (so the
     * tempo doesn't jump around from one look to the next).
     */
    _scoreTempos(ac, maxLag, scores, keep, songLag = 0) {
      const lagMin = Math.floor((60 * FPS) / BPM_MAX);
      const lagMax = Math.ceil((60 * FPS) / BPM_MIN);
      // The likeness about `lag` frames later, allowing for a little slack
      // (swing, a tempo between whole frames).
      const near = (lag) => {
        const slack = 1 + 0.015 * lag;
        let m = 0;
        for (let l = Math.max(1, Math.floor(lag - slack)); l <= Math.min(maxLag, Math.ceil(lag + slack)); l++) m = Math.max(m, ac[l]);
        return m;
      };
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
        let prior = Math.exp(-0.5 * Math.pow(Math.log2(bpm / BPM_LIKELY) / BPM_SPREAD, 2));
        if (songLag) prior *= OTHER_TEMPO + (1 - OTHER_TEMPO) * Math.exp(-0.5 * Math.pow(Math.log2(lag / songLag) / SONG_TEMPO, 2));
        const score = n ? (s / n / (ac[0] + 1e-12)) * prior : 0;
        scores[lag] = scores[lag] * keep + score * (1 - keep);
        total += scores[lag];
        if (scores[lag] > best) {
          best = scores[lag];
          bestLag = lag;
        }
      }
      return { best, bestLag, mean: total / (lagMax - lagMin + 1) };
    }

    /** The lag between whole frames where the scores peak, near `lag`. */
    _between(scores, lag) {
      const y0 = scores[lag - 1] || 0, y1 = scores[lag], y2 = scores[lag + 1] || 0;
      const bend = y0 - 2 * y1 + y2;
      return lag + (bend < 0 ? clamp((0.5 * (y0 - y2)) / bend, -0.5, 0.5) : 0);
    }

    /**
     * The tempo of everything it has frames for (a whole song: SongMap), as
     * frames a beat, or 0 if the song has no beat to speak of.
     */
    _songTempo() {
      const len = Math.min(this.frames, this.cap);
      if (len < 3 * FPS) return 0;
      const lagMax = Math.ceil((60 * FPS) / BPM_MIN);
      const ac = new Float64Array(4 * lagMax + 3);
      const maxLag = this._autocorrelate(this.f.pulse, len, ac);
      const scores = new Float64Array(lagMax + 2);
      const { best, bestLag, mean } = this._scoreTempos(ac, maxLag, scores, 0);
      const clarity = best / (mean + 1e-12);
      if (clarity < 1.6 || best < BEAT_FAINT) return 0;
      return this._between(scores, bestLag);
    }

    /**
     * Has a look at the tempo and the beat's phase around time `t` (just
     * before it, as it plays; around it, for a whole song) and nudges the
     * beat clock toward what it finds.
     */
    _lookForBeat(t) {
      const W = TEMPO_WINDOW * FPS;
      let end = this.frames - 1;
      if (this.song) end = Math.min(end, this._frameAt(t + AHEAD));
      const start = Math.max(end - W + 1, this.frames - this.cap + 1, 0);
      const len = end - start + 1;
      if (len < 3 * FPS) return; // (not enough heard yet)

      const x = this.tmp;
      let energy = 0;
      for (let k = 0; k < len; k++) {
        x[k] = this.f.pulse[(start + k) % this.cap];
        energy += x[k] * x[k];
      }
      if (energy / len < 1e-4) { // (silence: nothing to dance to)
        this.confidence *= 0.8;
        if (this.tempoScores) this.tempoScores.fill(0);
        return;
      }

      const lagMin = Math.floor((60 * FPS) / BPM_MAX);
      const lagMax = Math.ceil((60 * FPS) / BPM_MIN);
      const ac = this._ac || (this._ac = new Float64Array(4 * lagMax + 3));
      const maxLag = this._autocorrelate(x, len, ac);
      // The scores build up from one look to the next.
      const scores = this.tempoScores || (this.tempoScores = new Float64Array(lagMax + 2));
      const found = this._scoreTempos(ac, maxLag, scores, this.clock ? 0.8 : 0, this.songPeriod);
      const best = found.best;
      let bestLag = found.bestLag;
      // How sure it is: the best tempo has to stand out from the rest, and the
      // onsets have to repeat strongly at all (a quiet intro, a riff on its
      // own, can make one tempo stand out a little while hardly having a beat).
      const clarity = best / (found.mean + 1e-12);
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
      const period = this._between(scores, bestLag);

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
  Groove.PARTS = PARTS.map((p) => p.name);
  J.Groove = Groove;
})(window.JellE = window.JellE || {});
