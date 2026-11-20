/*
 * Jell-E's music (desktop pet): plays a song, or listens to whatever the
 * computer is playing, and works out how it sounds (js/sim/groove.js) so that
 * Jell-E can dance (js/sim/dance.js) and sing along (js/sim/sing.js).
 *
 * The app (desktop/music.js) says what to do (window.jelleDesktop.onMusic):
 *   { type: 'play', id, audio, mime, title, artist, duration, lyrics, sing, dj, mood, colors, volume }
 *       play a song itself: `audio` is its sound file's bytes (from YouTube).
 *       It plays in an <audio> element. A copy decoded at a low sample rate
 *       (light on memory: a few MB a minute) is gone through once before the
 *       song starts, for its parts (the big ones, the breaks), and then
 *       worked through a little ahead of what you hear, so Jell-E knows the
 *       beat from the very start.
 *   { type: 'listen', id, sing, dj, mood, colors }
 *       listen to the computer's sound (Spotify, a browser, anything) and
 *       dance to it. Chromium captures what goes to the speakers ("loopback")
 *       and an audio worklet hands it over as it comes. It's only measured,
 *       here: nothing is kept or sent anywhere.
 *   { type: 'track', title, artist, duration, position, at, playing, lyrics }
 *       listening: what's playing (from Windows' media controls) and where
 *       in it (`position` seconds, as of `at`, ms since 1970), for singing along.
 *   { type: 'lyrics', id, lyrics }
 *       a song's words, which came after it started.
 *   { type: 'sing', on }   { type: 'mood', mood, colors }   { type: 'pause' }
 *   { type: 'resume' }     { type: 'volume', volume }       { type: 'stop' }
 *   { type: 'dj', on }
 *       DJ it (or stop): its eight musical droplets split off and circle
 *       around it, each moving to its part of the music (js/sim/dj.js).
 *       (`dj` with a song or with listening: from the start.)
 * It tells the app how it's going with musicState({ id, state, error, duration }):
 * state 'playing', 'listening', 'paused', 'ended', 'stopped' or 'error'.
 *
 * The sound output is only held open while a song plays (an open one can keep
 * the computer awake), and the capture only while it listens.
 */
(function (J) {
  'use strict';

  const { clamp, approach } = J.math;

  const ANALYSIS_RATE = 11025;   // Hz: the copy of a song it works through (plenty for beats and voices)
  const QUIET_PAUSE = 1.5;       // seconds of silence before it stops dancing (it starts again with the music)
  const QUIET_STOP = 5 * 60;     // seconds of silence before it stops listening altogether
  const DUCK = 0.35;             // how loud its own music is while it's talking
  const SCAN_SLICE = 10;         // ms at a time it spends going through a song before playing it

  // Hands the sound it hears over to the page, 1024 frames at a time, with
  // the audio clock's frame number of the first.
  const TAP = `
class JelleTap extends AudioWorkletProcessor {
  constructor() {
    super();
    this.size = 1024;
    this.fresh();
  }
  fresh() {
    this.left = new Float32Array(this.size);
    this.right = new Float32Array(this.size);
    this.n = 0;
  }
  process(inputs) {
    const input = inputs[0];
    if (!input || !input.length) return true;
    const l = input[0];
    const r = input[1] || input[0];
    if (this.n === 0) this.at = currentFrame;
    this.left.set(l, this.n);
    this.right.set(r, this.n);
    this.n += l.length;
    if (this.n >= this.size) {
      this.port.postMessage({ left: this.left, right: this.right, at: this.at }, [this.left.buffer, this.right.buffer]);
      this.fresh();
    }
    return true;
  }
}
registerProcessor('jelle-tap', JelleTap);
`;
  let tapUrl = null;

  class Music {
    /** `cfg` is config.music; `report(state)` tells the app how it's going (musicState). */
    constructor(cfg, report = () => {}) {
      this.cfg = cfg;
      this.report = report;
      this.groove = new J.Groove();
      this.mode = null;      // 'song' (playing one itself), 'listen' (the computer's sound) or null
      this.id = 0;           // the app's id for what it's doing
      this.info = null;      // { title, artist, duration, lyrics, sing, dj, mood, colors }
      this.audio = null;     // the <audio> element playing a song
      this.url = null;
      this.listening = null; // { ctx, stream, node }
      this.turn = 0;         // goes up whenever it stops: anything still loading for before is dropped
      this.volume = cfg.volume;
      this.duck = 1;
      this.paused = false;
      this.pos = 0;          // the song's time, smoothed (seconds)...
      this.posAt = 0;        // ...as of then (performance.now(), ms)
      this.track = null;     // listening: where the song is, { position, at, playing }
      this.quiet = QUIET_PAUSE; // seconds it has been quiet (it starts out quiet: it dances once it hears music)
      this.lastNow = 0;
      /** A new song, or new details for it (mood, colours, words, singing on or off): (info) => {}. */
      this.onSong = () => {};
      this.out = { active: false, dancing: false, t: 0, songTime: null, state: this.groove.state };
    }

    /** An event from desktop/music.js (see the top). */
    handle(event) {
      switch (event.type) {
        case 'play':
          this._play(event);
          break;
        case 'listen':
          this._listen(event);
          break;
        case 'track':
          this._track(event);
          break;
        case 'lyrics':
          if (!this.info || event.id !== this.id) break;
          this.info.lyrics = event.lyrics || null;
          this.onSong(this.info);
          break;
        case 'sing':
        case 'dj':
        case 'mood':
          if (!this.info) break;
          if (event.type === 'sing') this.info.sing = !!event.on;
          else if (event.type === 'dj') this.info.dj = !!event.on;
          else Object.assign(this.info, { mood: event.mood || this.info.mood, colors: event.colors || this.info.colors });
          this.onSong(this.info);
          break;
        case 'pause':
          this.paused = true;
          if (this.audio) this.audio.pause();
          this._say('paused');
          break;
        case 'resume':
          this.paused = false;
          if (this.audio) this.audio.play().catch(() => {});
          this._say(this.mode === 'listen' ? 'listening' : 'playing');
          break;
        case 'volume':
          if (Number.isFinite(event.volume)) this.volume = clamp(event.volume, 0, 1);
          break;
        case 'stop':
          if (this.mode) this._say('stopped');
          this._stop();
          break;
      }
    }

    /** Is it playing or listening to music (even if paused)? */
    get active() {
      return !!this.mode;
    }

    /**
     * Is there music to be heard right now? A song it's playing (not paused),
     * or, listening to the computer, sound coming out of it (not a pause in
     * Spotify, say). The microphone hears that too (js/ui/ears.js).
     */
    get sounding() {
      if (this.mode === 'song') return !!this.audio && !this.paused;
      return this.out.dancing; // (listening: there's music, as of the last update)
    }

    /**
     * Call every frame: `now` is performance.now(), `speaking` whether Jell-E
     * is talking (its own music goes quieter). Returns { active, dancing, t,
     * songTime, state }: `state` is how the music sounds at time `t` on its
     * clock (Groove's state), `songTime` where in the song it is (for the
     * words; null if that's not known), `dancing` whether there's music
     * to dance to right now.
     */
    update(now, speaking) {
      const out = this.out;
      const dt = clamp((now - (this.lastNow || now)) / 1000, 0, 0.1);
      this.lastNow = now;
      out.active = !!this.mode;
      if (!this.mode) {
        out.dancing = false;
        return out;
      }
      let t = 0;
      if (this.mode === 'song' && this.audio) {
        this.duck = approach(this.duck, speaking ? DUCK : 1, 5, dt);
        this.audio.volume = clamp(this.volume * this.duck, 0, 1);
        t = this._songTime(now);
        out.songTime = t;
      } else if (this.listening) {
        t = this.listening.ctx.currentTime;
        const k = this.track;
        out.songTime = k && Number.isFinite(k.position) ? k.position + (k.playing ? (Date.now() - k.at) / 1000 : 0) : null;
      }
      out.t = t;
      out.state = this.groove.update(t + this.cfg.latency);
      this.quiet = out.state.silent ? this.quiet + dt : 0;
      out.dancing = !this.paused && this.quiet < QUIET_PAUSE && (this.mode === 'listen' ? !!this.listening : !!this.audio);
      if (this.mode === 'listen' && this.quiet > QUIET_STOP) {
        this._say('stopped', { error: 'quiet' });
        this._stop();
      }
      return out;
    }

    // ---- playing a song --------------------------------------------------------

    async _play(ev) {
      this._stop();
      const turn = this.turn;
      this.mode = 'song';
      this.id = ev.id;
      this.info = { title: ev.title, artist: ev.artist, duration: ev.duration, lyrics: ev.lyrics || null, sing: !!ev.sing, dj: !!ev.dj, mood: ev.mood, colors: ev.colors };
      if (Number.isFinite(ev.volume)) this.volume = clamp(ev.volume, 0, 1);
      this.onSong(this.info);

      const bytes = ev.audio;
      const audio = new Audio();
      this.url = URL.createObjectURL(new Blob([bytes], { type: ev.mime || 'audio/mp4' }));
      audio.src = this.url;
      audio.volume = clamp(this.volume, 0, 1);
      this.audio = audio;
      audio.addEventListener('ended', () => {
        if (turn !== this.turn) return;
        this._say('ended');
        this._stop();
      });

      // The copy it works through: decoded at a low sample rate.
      try {
        const copy = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
        const sound = await new OfflineAudioContext(2, 1, ANALYSIS_RATE).decodeAudioData(copy);
        if (turn !== this.turn) return;
        this.groove.setSong(sound.getChannelData(0), sound.numberOfChannels > 1 ? sound.getChannelData(1) : null, sound.sampleRate);
      } catch (err) {
        if (turn !== this.turn) return;
        this._fail(`I couldn't read that song's sound (${err.message}).`);
        return;
      }
      // It goes through the whole song before it starts, for its parts (which
      // are the big ones, where the beat drops out): half a second or so of
      // work, a little at a time, so Jell-E doesn't freeze meanwhile.
      while (!this.groove.scan(SCAN_SLICE)) {
        await new Promise((resolve) => setTimeout(resolve));
        if (turn !== this.turn) return;
      }
      try {
        await audio.play();
      } catch (err) {
        if (turn !== this.turn) return;
        this._fail(`I couldn't play that song (${err.message}).`);
        return;
      }
      if (turn !== this.turn) return;
      this.pos = 0;
      this.posAt = 0;
      this._say('playing', { duration: audio.duration });
    }

    /** Where the song is, smoothed (an <audio>'s clock moves in small jumps). */
    _songTime(now) {
      const a = this.audio;
      const raw = a.currentTime;
      if (a.paused || !this.posAt) {
        this.pos = raw;
        this.posAt = now;
        return raw;
      }
      const guess = this.pos + ((now - this.posAt) / 1000) * a.playbackRate;
      this.pos = Math.abs(raw - guess) > 0.12 ? raw : guess + (raw - guess) * 0.08;
      this.posAt = now;
      return this.pos;
    }

    // ---- listening to the computer ---------------------------------------------

    async _listen(ev) {
      this._stop();
      const turn = this.turn;
      this.mode = 'listen';
      this.id = ev.id;
      this.info = { title: '', artist: '', duration: NaN, lyrics: null, sing: !!ev.sing, dj: !!ev.dj, mood: ev.mood, colors: ev.colors };
      this.onSong(this.info);
      let stream = null;
      let ctx = null;
      try {
        // What goes to the speakers. (Chromium wants a picture of the screen
        // along with it; that's stopped straight away.)
        stream = await navigator.mediaDevices.getUserMedia({
          audio: { mandatory: { chromeMediaSource: 'desktop' } },
          video: { mandatory: { chromeMediaSource: 'desktop', maxWidth: 32, maxHeight: 32, maxFrameRate: 1 } },
        });
        stream.getVideoTracks().forEach((track) => track.stop());
        if (turn !== this.turn) throw new Error('stopped');
        ctx = new AudioContext();
        if (!tapUrl) tapUrl = URL.createObjectURL(new Blob([TAP], { type: 'application/javascript' }));
        await ctx.audioWorklet.addModule(tapUrl);
        if (turn !== this.turn) throw new Error('stopped');
        const node = new AudioWorkletNode(ctx, 'jelle-tap', { channelCount: 2, channelCountMode: 'explicit' });
        let first = true;
        node.port.onmessage = (e) => {
          if (turn !== this.turn) return;
          if (first) {
            this.groove.reset(ctx.sampleRate, e.data.at / ctx.sampleRate);
            first = false;
          }
          this.groove.feed(e.data.left, e.data.right);
        };
        ctx.createMediaStreamSource(stream).connect(node);
        this.listening = { ctx, stream, node };
      } catch (err) {
        if (stream) stream.getTracks().forEach((track) => track.stop());
        if (ctx) ctx.close().catch(() => {});
        if (turn !== this.turn) return;
        this._fail(`I couldn't listen to the computer's sound (${err.message}).`);
        return;
      }
      this._say('listening');
    }

    /** Listening: what's playing now, and where in it. */
    _track(ev) {
      if (this.mode !== 'listen' || !this.info) return;
      const changed = ev.title !== this.info.title || ev.artist !== this.info.artist || ('lyrics' in ev && ev.lyrics !== this.info.lyrics);
      if (Number.isFinite(ev.position)) this.track = { position: ev.position, at: ev.at || Date.now(), playing: ev.playing !== false };
      else this.track = null;
      if (!changed) return;
      Object.assign(this.info, { title: ev.title || '', artist: ev.artist || '', duration: ev.duration });
      if ('lyrics' in ev) this.info.lyrics = ev.lyrics || null;
      this.onSong(this.info);
    }

    // ---- stopping ----------------------------------------------------------------

    _stop() {
      this.turn++;
      if (this.audio) {
        this.audio.pause();
        this.audio.removeAttribute('src');
        this.audio.load(); // (lets go of the sound output)
        this.audio = null;
      }
      if (this.url) {
        URL.revokeObjectURL(this.url);
        this.url = null;
      }
      if (this.listening) {
        this.listening.stream.getTracks().forEach((track) => track.stop());
        this.listening.ctx.close().catch(() => {});
        this.listening = null;
      }
      this.mode = null;
      this.info = null;
      this.track = null;
      this.paused = false;
      this.quiet = QUIET_PAUSE;
      this.groove.reset(ANALYSIS_RATE); // (lets go of the song's copy)
      this.out.state = this.groove.state;
    }

    _fail(error) {
      this._say('error', { error });
      this._stop();
    }

    _say(state, extra = {}) {
      this.report({ id: this.id, state, ...extra });
    }
  }

  J.Music = Music;
})(window.JellE = window.JellE || {});
