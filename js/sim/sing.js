/*
 * Jell-E singing along (desktop pet): lip-syncing a song's words as it plays,
 * with feeling. js/main.js passes in the song's time and how the music sounds
 * (js/sim/groove.js) every frame, and puts what comes out on the face
 * (js/sim/face.js) and, line by line, in the speech bubble.
 *
 * With the song's words, timed line by line (synced lyrics: desktop/music.js
 * gets them from LRCLIB), it splits each line into syllables, spreads them
 * over the time the line takes to sing, and shapes its mouth for each one's
 * vowel: wide open for "ah", round for "oh" and "oo", a wide smile for "ee",
 * lips together for an "m", "b" or "p". How wide it opens goes with how
 * loud the singer is (Groove's `voice`), so it closes when they take a
 * breath. Without the words, its mouth just follows the singer's voice,
 * changing shape with each new note.
 *
 * And with feeling: it closes its eyes on long held notes (its mouth
 * trembling a little, like vibrato), throws its head back with its eyes
 * squeezed shut on loud high ones, nods into each new line, blushes at
 * words of love and pops its eyes wide at an "oh!" or a "hey!".
 */
(function (J) {
  'use strict';

  const { clamp, smooth, smoothstep, approach } = J.math;

  // Mouth shapes for the vowels: how open, how wide (-1 narrow .. 1 wide)
  // and how round (an "o").
  const SHAPES = {
    A: { open: 1.0, wide: 0.15, round: 0 },
    E: { open: 0.62, wide: 0.55, round: 0 },
    I: { open: 0.38, wide: 1.0, round: 0 },
    O: { open: 0.8, wide: -0.45, round: 0.85 },
    U: { open: 0.48, wide: -0.85, round: 1 },
    M: { open: 0, wide: 0, round: 0 },
  };
  const LOVE = /\b(love|loving|lovin'?|heart|kiss|baby|babe|darling|honey|sweetheart|beautiful|hold me)\b/i;
  const SHOUT = /^(oh|ohh+|oo+h|yeah|yea|hey|whoa|woah|woo+|wow|ah)$/i;
  const SYLLABLE = 0.27;     // seconds a syllable usually takes...
  const LINE_TAIL = 0.45;    // ...plus this for the last one of a line, which is often held
  const HELD = 0.55;         // a syllable longer than this is a held note

  /** The letters of a word, plain (no accents, no punctuation), lower case. */
  const plain = (word) => word.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z]/g, '');

  // Common words English spelling gets wrong ("love" isn't said like "move").
  const SAID = {
    love: 'A', above: 'A', of: 'A', from: 'A', come: 'A', some: 'A', one: 'A', done: 'A', does: 'A', was: 'A',
    none: 'A', won: 'A', son: 'A', what: 'A', heart: 'A', are: 'A', im: 'A', ive: 'A', ill: 'A', id: 'A',
    to: 'U', do: 'U', who: 'U', two: 'U', too: 'U', could: 'U', would: 'U', should: 'U', good: 'U', look: 'U',
    break: 'E', great: 'E', yeah: 'E', said: 'E', again: 'E', any: 'E', many: 'E',
  };

  /** Which mouth shape a vowel (or group of vowels) in word `w` gets. */
  function shapeOf(v, w, end, after) {
    if (/^(oo|ew|ue|ui)$/.test(v) || (v === 'ou' && /^(you|youll|youre|youve|through)$/.test(w))) return 'U';
    if (v === 'u') return /^[^aeiouy]{2}/.test(after) || (end && /^[^aeiouy]$/.test(after)) ? 'A' : 'U'; // "sun", "but" (an "uh"); "you", "rule"
    if (/^(o|oa|oe|ow|oi|oy|ou|au|aw|oo)$/.test(v)) return 'O';
    if (/^(ee|ea|ie|ei|ey|eo)$/.test(v)) return 'I';
    if (v === 'i') return w === 'i' || /igh/.test(w) || /i[^aeiou]e$/.test(w) ? 'A' : 'I'; // "I", "night", "time": an open "ai"
    if (v === 'y') return end && w.length <= 3 ? 'A' : 'I'; // "my", "fly"; "happy"
    if (v === 'e') return w.length <= 3 && end ? 'I' : 'E'; // "me", "be", "the"
    if (/^(a|ai|ay|ah)$/.test(v)) return 'A';
    return v[0] === 'e' ? 'E' : v[0] === 'i' ? 'I' : v[0] === 'o' ? 'O' : v[0] === 'u' ? 'U' : 'A';
  }

  /** A word's syllables, roughly, the way it'd be sung: [{ shape, closed, shout }]. */
  function syllablesOf(word) {
    const w = plain(word);
    if (!w) return [];
    const groups = [];
    const re = /[aeiouy]+/g;
    let m;
    while ((m = re.exec(w))) {
      let at = m.index;
      let v = m[0];
      if (at === 0 && v[0] === 'y' && v.length > 1) { // "you", "yeah": the y is a consonant
        at = 1;
        v = v.slice(1);
      }
      groups.push({ v, at, end: m.index + m[0].length });
    }
    if (groups.length > 1) {
      const last = groups[groups.length - 1];
      // a silent e at the end ("love", "time"), but not "-le" ("little")
      if (last.v === 'e' && last.end === w.length && !/[^aeiou]le$/.test(w)) groups.pop();
      // "-ed" and "-es" that add no syllable ("loved", "times")
      else if (last.v === 'e' && last.end === w.length - 1 &&
               ((/ed$/.test(w) && !/[td]ed$/.test(w)) || (/es$/.test(w) && !/(s|z|x|ch|sh|g|c)es$/.test(w)))) groups.pop();
    }
    if (!groups.length) return [{ shape: 'M', closed: true, shout: false }]; // "mm", "hmm": a hum
    const shout = SHOUT.test(w);
    return groups.map((g, i) => {
      const before = w.slice(i ? groups[i - 1].end : 0, g.at);
      const onset = i ? before.slice(-1) : before;
      const said = groups.length === 1 && (SAID[w] || SAID[w.replace(/(ed|es|d|s|ing)$/, '')] || SAID[w.replace(/(d|s)$/, '')]);
      const shape = said || shapeOf(g.v, w, g.end === w.length || i === groups.length - 1, w.slice(g.end, g.end + 2));
      return { shape, closed: /[mbp]/.test(onset), shout };
    });
  }

  class Singer {
    constructor() {
      this.on = false;     // singing along?
      this.lines = null;   // the song's words, timed: [{ t, text, syllables, love, timed }] (null: none)
      this.line = '';      // the line being sung now ('' between lines), for the speech bubble
      this.lineIndex = -1;
      this.time = 0;
      this.shape = 'A';    // without words: the shape of the note being sung
      this.open = 0;       // how open the mouth is (eased)
      this.face = { eyes: 1, calm: 0, joy: 0, squint: 0, lookX: 0, lookY: 0, look: 0, tilt: 0, mouth: 0, wide: 0, round: 0, blush: 0 };
    }

    /**
     * The song's words: [{ t, text }], `t` the second each line starts, in
     * order (or null: it doesn't know them). `duration` is the song's length
     * in seconds, if known.
     */
    setLyrics(lines, duration = Infinity) {
      this.lineIndex = -1;
      this.line = '';
      if (!Array.isArray(lines) || !lines.length) {
        this.lines = null;
        return;
      }
      this.lines = lines
        .filter((l) => Number.isFinite(l.t))
        .map((l, i, all) => {
          const text = String(l.text || '').replace(/[♪♫♬]/g, '').trim();
          const words = text.split(/[\s\-–—]+/).filter(Boolean);
          const syllables = [];
          for (const word of words) syllablesOf(word).forEach((s, k, list) => syllables.push({ ...s, wordEnd: k === list.length - 1 }));
          const next = i + 1 < all.length ? all[i + 1].t : Math.min(l.t + 8, duration);
          return { t: l.t, next, text, syllables, love: LOVE.test(text), timed: false };
        });
    }

    /**
     * Moves on to song time `t` (null: it doesn't know where in the song it
     * is). `s` is how the music sounds (Groove's state), `base` the face
     * dancing gives it (js/sim/dance.js), `calm` whether the mood is a calm
     * one. Fills in `face` (the base with the singing on top) and `line`.
     */
    update(dt, t, s, base, calm) {
      this.time += dt;
      const f = this.face;
      Object.assign(f, base);
      f.blush = 0;
      if (!this.on) {
        this.line = '';
        this.open = 0;
        return f;
      }
      const voice = s ? s.voice : 0;
      let shape = null;   // the mouth's shape now (null: closed)
      let open = 0;       // ...and how open
      let held = false;   // holding a long note
      let fresh = 1;      // 0 at the start of a line, 1 a moment in
      let shout = false;

      const line = this.lines && Number.isFinite(t) ? this._lineAt(t) : null;
      if (line && line.syllables.length && !line.timed) this._time(line, s);
      if (this.lines && Number.isFinite(t)) {
        // (the line stays up until the next, or a little while after it's sung)
        this.line = line && line.syllables.length && t < Math.max(line.end + 1.5, Math.min(line.next, line.end + 4)) ? line.text : '';
        if (line && line.syllables.length && t < line.end) {
          const syl = line.syllables;
          let k = 0;
          while (k < syl.length - 1 && t >= syl[k].end) k++;
          const y = syl[k];
          const u = clamp((t - y.start) / (y.end - y.start), 0, 1);
          shape = SHAPES[y.shape];
          // from the consonant into the vowel, holding it, easing off toward
          // the next (and closing right up if the next starts with closed lips)
          open = shape.open * (y.closed ? smooth(clamp(u / 0.3, 0, 1)) : 0.55 + 0.45 * smooth(clamp(u / 0.15, 0, 1)));
          open *= 1 - 0.3 * smooth(clamp((u - 0.75) / 0.25, 0, 1));
          const next = syl[k + 1];
          if (next && next.closed) open *= 1 - smooth(clamp((u - 0.8) / 0.2, 0, 1));
          if (k === syl.length - 1) open *= 1 - smooth(clamp((u - 0.85) / 0.15, 0, 1));
          held = y.end - y.start > HELD && u > 0.3;
          fresh = clamp((t - line.t) / 0.35, 0, 1);
          shout = y.shout;
          // louder singing, wider open (but never shut while the words say it's singing)
          open *= 0.45 + 0.55 * smoothstep(0.05, 0.5, voice);
        }
      } else if (s) {
        // No words: the mouth follows the singer's voice, a new shape for each new note.
        this.line = '';
        if (s.voiceOnset > 0.35 && this.open < 0.5) this.shape = 'AOEAIU'[Math.floor(Math.random() * 6)];
        shape = SHAPES[this.shape];
        open = smoothstep(0.12, 0.7, voice) * shape.open;
      }
      if (held) open *= 1 + 0.08 * Math.sin(this.time * 2 * Math.PI * 5.5); // (vibrato)
      this.open = approach(this.open, open, open > this.open ? 28 : 16, dt);

      f.mouth = this.open;
      if (shape) {
        f.wide = shape.wide;
        f.round = shape.round;
      }
      // Feeling it.
      const loudHigh = voice > 0.75 && s && s.bright > 0.6;
      if (held || loudHigh) {
        f.eyes = 0;
        f.calm = calm || !loudHigh ? 1 : 0;
        f.lookY = loudHigh ? 0.45 : 0.15;
        f.look = Math.max(f.look, 0.8);
        f.tilt += 0.12 * Math.sin(this.time * 1.3);
        if (loudHigh && s.energy > 0.6) f.joy = 1;
      }
      if (shout) {
        f.eyes = 1;
        f.joy = 1;
      }
      if (fresh < 1) { // a little nod into each new line
        f.lookY -= 0.35 * (1 - fresh);
        f.look = Math.max(f.look, 0.6);
      }
      if (line && line.love) f.blush = 1;
      return f;
    }

    /** The line being (or last) sung at time t, or null. */
    _lineAt(t) {
      const lines = this.lines;
      let i = this.lineIndex;
      if (i < 0 || i >= lines.length || lines[i].t > t || (i + 1 < lines.length && lines[i + 1].t <= t)) {
        i = -1;
        for (let k = 0; k < lines.length && lines[k].t <= t; k++) i = k;
        this.lineIndex = i;
      }
      return i >= 0 ? lines[i] : null;
    }

    /**
     * Spreads a line's syllables over the time it takes to sing: a beat's
     * worth or so each (half a beat at a fast tempo), the last held a little
     * longer, all of it ending a moment before the next line starts.
     */
    _time(line, s) {
      const syl = line.syllables;
      const span = line.next - line.t;
      let each = SYLLABLE;
      if (s && s.sure && s.bpm) {
        const beat = 60 / s.bpm;
        each = clamp(beat > 0.45 ? beat / 2 : beat, 0.16, 0.4);
      }
      const weights = syl.map((y, k) => 1 + (y.wordEnd ? 0.35 : 0) + (k === syl.length - 1 ? LINE_TAIL / each : 0));
      const total = weights.reduce((a, b) => a + b, 0);
      const length = clamp(total * each, syl.length * 0.12, Math.max(span - Math.min(0.35, span * 0.12), 0.2));
      let at = line.t;
      syl.forEach((y, k) => {
        y.start = at;
        at += (length * weights[k]) / total;
        y.end = at;
      });
      line.end = at;
      line.timed = true;
    }
  }

  J.Singer = Singer;
  J.Singer.syllablesOf = syllablesOf; // (for trying it out)
})(window.JellE = window.JellE || {});
