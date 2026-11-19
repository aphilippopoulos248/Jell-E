/*
 * Jell-E's ears (desktop pet only): the microphone. The app says when to
 * listen (desktop/ears.js, window.jelleDesktop.onEars), and this captures
 * what the microphone hears, at 16 kHz (what the speech recogniser wants),
 * and hands it to the app a tenth of a second at a time. Each bit is marked
 * `own` when Jell-E's own sound (its voice, its music) was playing, since the
 * microphone hears that too: Chromium's echo cancelling takes most of it out,
 * and its noise suppression the hum of the room.
 *
 * It also says how loud you are right now (`level`), for the little meter in
 * the caption (js/ui/caption.js) and Jell-E's nodding (js/sim/face.js), and
 * chimes when a conversation starts and when it ends.
 *
 * The capture's sound graph has no way out to the speakers (sinkId 'none'),
 * so listening doesn't hold the sound output open as well.
 */
(function (J) {
  'use strict';

  const { clamp, approach } = J.math;

  const RATE = 16000;  // Hz: what the speech recogniser wants
  const CHUNK = 1600;  // samples in each bit handed over (0.1 s)
  const ECHO = 400;    // ms after Jell-E's own sound stops that the microphone may still hear it
  const RETRY = 1500;  // ms before opening the microphone again after it went away (unplugged, swapped)

  // Hands the microphone's sound over, CHUNK samples at a time.
  const TAP = `
class JelleEar extends AudioWorkletProcessor {
  constructor() {
    super();
    this.bit = new Float32Array(${CHUNK});
    this.n = 0;
  }
  process(inputs) {
    const input = inputs[0];
    if (!input || !input.length) return true;
    const sound = input[0];
    let i = 0;
    while (i < sound.length) {
      const k = Math.min(sound.length - i, this.bit.length - this.n);
      this.bit.set(sound.subarray(i, i + k), this.n);
      this.n += k;
      i += k;
      if (this.n === this.bit.length) {
        this.port.postMessage(this.bit, [this.bit.buffer]);
        this.bit = new Float32Array(${CHUNK});
        this.n = 0;
      }
    }
    return true;
  }
}
registerProcessor('jelle-ear', JelleEar);
`;
  let tapUrl = null;

  class Ears {
    /**
     * `cfg` is config.ears. `send(samples, own)` hands a bit of sound to the
     * app; `report(state)` says how the microphone is: { on: true }, or
     * { on: false, error, message } when it couldn't be opened.
     */
    constructor(cfg, { send = () => {}, report = () => {} } = {}) {
      this.cfg = cfg;
      this.send = send;
      this.report = report;
      this.wanted = false;  // the app wants it listening
      this.mic = null;      // { stream, ctx, node } while it listens
      this.opening = false;
      this.turn = 0;        // goes up whenever it closes: an opening under way gives up
      this.ownUntil = 0;    // until when (performance.now()) what it hears may be Jell-E's own sound
      this.loud = 0;        // how loud the last bit was, 0..1
      this.level = 0;       // ...smoothed
      this.lastNow = 0;
      this.retry = null;
      // (a microphone plugged in or out: listen with the new default one)
      navigator.mediaDevices.addEventListener('devicechange', () => this._again());
    }

    /** An event from desktop/ears.js: { type: 'mic', on } opens or closes the microphone; a conversation's start and end chime. */
    handle(event) {
      if (event.type === 'mic') {
        this.wanted = !!event.on;
        if (this.wanted) this._open();
        else this._close();
      } else if (event.type === 'mode') {
        this.chime(event.talking ? 'start' : 'stop');
      }
    }

    /** Call every frame: `own` is whether Jell-E is making sound itself right now (talking, music). */
    update(now, own) {
      const dt = clamp((now - (this.lastNow || now)) / 1000, 0, 0.1);
      this.lastNow = now;
      if (own) this.ownUntil = Math.max(this.ownUntil, now + ECHO);
      if (!this.mic) this.loud = 0;
      this.level = approach(this.level, this.loud, this.loud > this.level ? 25 : 5, dt);
    }

    /** Is what it hears right now maybe Jell-E's own sound? */
    get hearsItself() {
      return performance.now() < this.ownUntil;
    }

    /**
     * A little chime: rising when it starts listening to you ('start'),
     * falling when it stops ('stop'). It plays briefly, then lets go of
     * the sound output.
     */
    chime(kind) {
      const volume = this.cfg.chime;
      if (!volume) return;
      let ctx;
      try {
        ctx = new AudioContext();
      } catch {
        return;
      }
      const rising = kind === 'start';
      const t = ctx.currentTime + 0.03;
      // two quick drops of jelly: "bl-oop" (up) or "oop-bl" (down)
      const notes = rising ? [[392, 587], [587, 880]] : [[659, 440], [440, 294]];
      notes.forEach(([from, to], i) => {
        const at = t + i * 0.09;
        const tone = ctx.createOscillator();
        tone.type = 'sine';
        tone.frequency.setValueAtTime(from, at);
        tone.frequency.exponentialRampToValueAtTime(to, at + 0.07);
        const gain = ctx.createGain();
        gain.gain.setValueAtTime(0.0001, at);
        gain.gain.exponentialRampToValueAtTime(volume, at + 0.012);
        gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.16);
        tone.connect(gain).connect(ctx.destination);
        tone.start(at);
        tone.stop(at + 0.18);
        if (i === notes.length - 1) tone.onended = () => ctx.close().catch(() => {});
      });
      // (the microphone hears the chime too)
      this.ownUntil = Math.max(this.ownUntil, performance.now() + 300 + ECHO);
    }

    async _open() {
      if (this.mic || this.opening) return;
      this.opening = true;
      clearTimeout(this.retry);
      const turn = this.turn;
      let stream = null;
      let ctx = null;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 },
        });
        if (turn !== this.turn) throw new Error('closed');
        ctx = quietContext();
        if (!tapUrl) tapUrl = URL.createObjectURL(new Blob([TAP], { type: 'application/javascript' }));
        await ctx.audioWorklet.addModule(tapUrl);
        if (turn !== this.turn) throw new Error('closed');
        const node = new AudioWorkletNode(ctx, 'jelle-ear', {
          numberOfInputs: 1, numberOfOutputs: 0, channelCount: 1, channelCountMode: 'explicit',
        });
        node.port.onmessage = (e) => this._heard(e.data);
        ctx.createMediaStreamSource(stream).connect(node);
        for (const track of stream.getAudioTracks()) track.addEventListener('ended', () => this._lost(turn));
        this.mic = { stream, ctx, node };
        this.report({ on: true });
      } catch (err) {
        if (stream) stream.getTracks().forEach((track) => track.stop());
        if (ctx) ctx.close().catch(() => {});
        if (turn === this.turn) this.report({ on: false, error: err.name || 'Error', message: err.message });
      } finally {
        this.opening = false;
      }
      if (turn !== this.turn && this.wanted) this._open(); // (closed and wanted again meanwhile)
    }

    _close() {
      this.turn++;
      clearTimeout(this.retry);
      const mic = this.mic;
      this.mic = null;
      this.loud = 0;
      if (!mic) return;
      mic.node.port.onmessage = null;
      mic.stream.getTracks().forEach((track) => track.stop());
      mic.ctx.close().catch(() => {});
    }

    /** A bit of what the microphone heard. */
    _heard(samples) {
      let sum = 0;
      for (let i = 0; i < samples.length; i++) sum += samples[i] * samples[i];
      this.loud = clamp(Math.sqrt(sum / samples.length) * this.cfg.meter, 0, 1);
      this.send(samples, this.hearsItself);
    }

    /** The microphone went away (unplugged, turned off): try again in a moment. */
    _lost(turn) {
      if (turn !== this.turn) return;
      this._close();
      if (this.wanted) this.retry = setTimeout(() => this._open(), RETRY);
    }

    /** The microphones changed: listen with whichever is the default now. */
    _again() {
      if (!this.wanted) return;
      clearTimeout(this.retry);
      this.retry = setTimeout(() => {
        this._close();
        this._open();
      }, RETRY);
    }
  }

  /** A sound graph at RATE that plays nowhere. */
  function quietContext() {
    try {
      return new AudioContext({ sampleRate: RATE, sinkId: { type: 'none' } });
    } catch {
      return new AudioContext({ sampleRate: RATE });
    }
  }

  J.Ears = Ears;
})(window.JellE = window.JellE || {});
