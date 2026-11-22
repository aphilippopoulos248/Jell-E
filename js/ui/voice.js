/*
 * Jell-E's voice (desktop pet only): plays what Jell-E says out loud.
 *
 * The app has each bit of a reply spoken (desktop/voice.js) and sends it here
 * as MP3 bytes, in order (window.jelleDesktop.onVoice). They play one after
 * another, however quickly they arrive, each at the speed it asks for (played
 * faster, a voice is higher and sounds smaller). js/main.js asks every frame
 * whether it's `speaking` (the speech bubble stays up meanwhile) and how loud
 * it is right now, `level`, which moves the mouth (js/sim/face.js).
 *
 * Evil (js/sim/feel.js), its voice is corrupted: each bit of it is broken
 * up, demonic and glitching, before it plays (`corrupt`, set by js/main.js:
 * js/ui/corrupt.js, in a worker, so the animation never waits on it).
 *
 * The sound output is only held open while there's something to say: an app
 * that keeps one open all day can keep the computer from going to sleep.
 */
(function (J) {
  'use strict';

  const { clamp } = J.math;

  const LEAD = 0.03; // seconds from having a bit of speech ready to starting it

  class Voice {
    constructor(cfg) {
      this.cfg = cfg;
      this.level = 0;        // how loud it is right now, 0..1
      this.ctx = null;       // the sound output (made when it first speaks)
      this.analyser = null;
      this.samples = null;
      this.sources = new Set(); // the bits that are playing or about to
      this.endsAt = 0;       // when the last of them ends (ctx time)
      this.waiting = 0;      // bits that have arrived but aren't ready to play yet
      this.turn = 0;         // goes up at each stop(): bits from before it are dropped
      this.ready = Promise.resolve(); // (they're made ready one at a time, to keep their order)
      this.corrupt = null;   // evil: how it's corrupted (one of js/ui/corrupt.js's PRESETS), or null
      this.corrupter = J.Corrupt ? new J.Corrupt.Corrupter() : null;
      this.onStart = null;   // (tone): a bit with that tone ('mock', 'evil', 'laugh', ...) starts playing now
    }

    /** An event from desktop/voice.js: { type: 'audio', audio, rate, tone } or { type: 'stop' }. */
    handle(event) {
      if (event.type === 'audio') this._add(event.audio, event.rate || 1, event.tone || null);
      else if (event.type === 'stop') this.stop();
    }

    /** Is it saying something (or about to)? */
    get speaking() {
      return this.waiting > 0 || this.sources.size > 0;
    }

    /** Call every frame: works out `level`. */
    update() {
      if (!this.sources.size) {
        this.level = 0;
        return;
      }
      this.analyser.getFloatTimeDomainData(this.samples);
      let sum = 0;
      for (let i = 0; i < this.samples.length; i++) sum += this.samples[i] * this.samples[i];
      this.level = clamp(Math.sqrt(sum / this.samples.length) * this.cfg.mouth, 0, 1);
    }

    /** Hush, now: what it's saying and what it was about to say. */
    stop() {
      this.turn++;
      this.waiting = 0;
      for (const source of this.sources) {
        source.onended = null;
        source.stop();
      }
      this.sources.clear();
      this.endsAt = 0;
      this.level = 0;
      if (this.ctx) this.ctx.suspend();
    }

    _add(bytes, rate, tone) {
      if (!this.ctx) {
        this.ctx = new AudioContext();
        this.analyser = this.ctx.createAnalyser();
        this.analyser.fftSize = 1024;
        this.samples = new Float32Array(this.analyser.fftSize);
        const volume = this.ctx.createGain();
        volume.gain.value = this.cfg.volume;
        this.analyser.connect(volume).connect(this.ctx.destination);
      }
      const turn = this.turn;
      // (evil: corrupted. Its tone says, if it has one: an evil bit, or its laugh, yes; mocking you sweetly, no)
      const evil = this.cfg.evil;
      const corrupt = this.corrupter && (tone === 'evil' || tone === 'laugh' ? evil : tone === 'mock' ? null : this.corrupt);
      const mp3 = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
      this.waiting++;
      this.ready = this.ready
        .then(() => this.ctx.decodeAudioData(mp3))
        .then((sound) => (corrupt && turn === this.turn ? this.corrupter.run(this.ctx, sound, corrupt) : sound))
        .then((sound) => {
          if (turn !== this.turn) return; // (hushed meanwhile)
          this.waiting--;
          this._play(sound, rate, tone);
        }, (err) => {
          if (turn === this.turn) this.waiting--;
          console.warn("Jell-E's voice: couldn't play that.", err);
        });
    }

    _play(sound, rate, tone) {
      const ctx = this.ctx;
      if (ctx.state === 'suspended') ctx.resume();
      const source = ctx.createBufferSource();
      source.buffer = sound;
      source.playbackRate.value = rate;
      source.connect(this.analyser);
      const at = Math.max(ctx.currentTime + LEAD, this.endsAt);
      source.start(at);
      this.endsAt = at + sound.duration / rate;
      if (tone && this.onStart) setTimeout(() => this.onStart(tone), Math.max(0, (at - ctx.currentTime) * 1000));
      this.sources.add(source);
      source.onended = () => {
        this.sources.delete(source);
        if (!this.speaking) ctx.suspend(); // (all said)
      };
    }
  }

  J.Voice = Voice;
})(window.JellE = window.JellE || {});
