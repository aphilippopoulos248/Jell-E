/*
 * Jell-E speaking out loud: what it says in its speech bubble, read out in
 * its own voice by ElevenLabs (text to speech).
 *
 * Runs in the app's main process, so the ElevenLabs key never reaches the
 * page. The key, the voice and the model come from .env (desktop/settings.js).
 * No key: Jell-E keeps quiet, and nothing here does anything.
 *
 * It listens to the same events the speech bubble gets (desktop/chat.js) and
 * speaks a reply sentence by sentence as it's written, so it starts talking
 * before the reply is finished. Each bit of speech goes to the page as MP3
 * bytes on 'jelle:voice' ({ type: 'audio', audio }), in order, and the page
 * plays them one after another (js/ui/voice.js); { type: 'stop' } hushes it.
 *
 * A higher voice (JELLE_VOICE_PITCH) is the same voice played faster, which
 * is what makes it sound small: ElevenLabs is asked to say it that much more
 * slowly, and the page plays it back that much faster (`rate`, sent along
 * with each bit), so it ends up higher at its usual pace.
 * Only one request is out at a time: sentences that arrive while it's busy
 * go together in the next one (and the lowest ElevenLabs plans allow very
 * few requests at once anyway).
 *
 * How Jell-E feels about what it was told (desktop/feel.js) is in its voice
 * too, for that reply: happy for you, it talks a little faster and higher;
 * sad for you, slower and lower; upset with you, brisker and lower; excited
 * or scared, faster and higher still; evil, slow and deep (TONES).
 * That's done the same way: the pace asked of ElevenLabs, and how fast the
 * page plays it.
 *
 * When ElevenLabs says no for good (a bad key, no credits left, a voice it
 * doesn't know), Jell-E says why once, in its bubble (`told`), and keeps
 * quiet until it's restarted. Voices from the Voice Library need a paid
 * ElevenLabs plan: without one, it carries on with STAND_IN instead.
 */
'use strict';

const fs = require('fs');
const path = require('path');
const { clamp, sendTo } = require('./util');

const API = 'https://api.elevenlabs.io/v1/text-to-speech';
const LAUGH = path.join(__dirname, '..', 'sounds', 'evil-laugh.mp3'); // its evil laugh: its own voice, recorded once (ElevenLabs v3)
const FORMAT = 'mp3_44100_128';           // (every plan may have this one)
const STAND_IN = 'cgSgspJ2msm6clMCkdW9';  // "Jessica", one of ElevenLabs' own voices: every plan may use it
const CONTEXT = 300;                      // this much of what it just said goes along, so the next bit follows on naturally
const TIMEOUT = 20000;                    // ms before giving up on a request
const PITCH = [-3, 6];                    // semitones: as far as ElevenLabs can slow down or speed up to make up for it
const SPEED = [0.7, 1.2];                 // how slow and how fast ElevenLabs can be asked to speak

// How a feeling sounds, for a little, a real and a huge one: how much faster
// it talks (`pace`, 1: as usual) and how many notes higher (`pitch`).
const TONES = {
  celebrate: { pace: [1.03, 1.06, 1.08], pitch: [0.3, 0.6, 0.9] },
  comfort: { pace: [0.95, 0.9, 0.86], pitch: [-0.3, -0.6, -0.9] },
  upset: { pace: [1.02, 1.05, 1.08], pitch: [-0.2, -0.4, -0.6] },
  blush: { pace: [0.99, 0.98, 0.97], pitch: [0.2, 0.4, 0.6] },
  forgive: { pace: [0.97, 0.97, 0.97], pitch: [0, 0, 0] },
  excited: { pace: [1.05, 1.08, 1.12], pitch: [0.5, 0.9, 1.3] },
  scared: { pace: [1.04, 1.07, 1.1], pitch: [0.4, 0.8, 1.2] },
  disgusted: { pace: [0.98, 0.97, 0.96], pitch: [-0.1, -0.2, -0.3] },
  evil: { pace: [0.8, 0.8, 0.8], pitch: [-5, -5, -5] }, // (slow, and a lot deeper: the page plays it back slower)
  mock: { pace: [1.02, 1.02, 1.02], pitch: [1.5, 1.5, 1.5] }, // (evil, mocking you with its cute old self: sickly sweet)
};

// Everything written so far that's whole sentences (the rest waits for its end).
const SENTENCES = /^[\s\S]*[.!?…]["')\]]*\s+/;
// Things there's no saying: emoji and the marks that glue them together.
const UNSPOKEN = /[\p{Extended_Pictographic}\u{FE0F}\u{200D}\u{1F3FB}-\u{1F3FF}]/gu;

/** `text` as it's sent to be spoken, or '' if there's nothing in it to say. */
function speakable(text) {
  text = text.replace(UNSPOKEN, '').replace(/\s+/g, ' ').trim();
  return /[\p{L}\p{N}]/u.test(text) ? text : '';
}

class Voice {
  /**
   * `win` is the pet's window; `key`, `voice`, `model` and `pitch` (semitones
   * higher than the voice really is) are the settings, and `on` whether it
   * starts out speaking (JELLE_SPEAK).
   * `told(text)` gets what's wrong with the voice, in Jell-E's words, when
   * something is; `changed()` is called when the voice turns on or off.
   */
  constructor(win, { key, voice, model, pitch = 0, on = true }, { told = () => {}, changed = () => {} } = {}) {
    this.win = win;
    this.key = key;
    this.voice = voice;
    this.model = model;
    this.rate = 2 ** (clamp(pitch, ...PITCH) / 12); // how much faster the page plays it (1: as it comes)
    this.told = told;
    this.changed = changed;
    this.on = !!on;       // (`jelle voice on/off` and the tray menu turn it off and on)
    this.broken = false;  // ElevenLabs said no for good: quiet until restarted
    this.tone = null;     // how it feels in this reply: { pace, pitch } (see TONES), or null...
    this.toneName = null; // ...and which feeling that is ('evil', 'mock', ...)
    this.pending = '';    // the sentence that's still being written
    this.said = '';       // the end of what it has said so far in this reply
    this.queue = [];      // sentences waiting to be spoken
    this.work = Promise.resolve(); // the requests, one after another
    this.run = new AbortController(); // what it's saying now: hush() ends it
  }

  /** Can Jell-E speak at all? (There's a key, and ElevenLabs hasn't said no.) */
  get available() {
    return !!this.key && !this.broken;
  }

  /** Is Jell-E speaking its replies? */
  get speaking() {
    return this.available && this.on;
  }

  /** Turns the voice on or off (the tray menu, `jelle voice on/off`). Off, nothing goes to ElevenLabs. */
  set(on) {
    this.on = !!on;
    if (!this.on) this.hush();
    this.changed();
  }

  /** An event from desktop/chat.js, as the speech bubble gets it. */
  hear(event) {
    if (!this.speaking) return;
    switch (event.type) {
      case 'thinking': // a new message: it stops what it was saying
        this.hush();
        break;
      case 'feel': { // how it feels about what it was told: its tone from here on
        const name = event.level === 0 ? null : event.feeling; // ("evil off": its own voice again)
        const tone = name ? TONES[name] : null;
        if (name === 'evil' && this.toneName === 'mock') {
          // (evil again, part-way through mocking you: what it said sweetly goes first, then its laugh)
          this._say(this.pending);
          this.pending = '';
          this.queue.push({ laugh: true });
          this._next();
        }
        const i = clamp(Math.round(event.level) || 1, 1, 3) - 1;
        this.tone = tone ? { pace: tone.pace[i], pitch: tone.pitch[i] } : null;
        this.toneName = tone ? name : null;
        break;
      }
      case 'text': {
        this.pending += event.text;
        const whole = SENTENCES.exec(this.pending);
        if (whole) {
          this.pending = this.pending.slice(whole[0].length);
          this._say(whole[0]);
        }
        break;
      }
      case 'pause': // (it's off to do something: say what it has so far)
      case 'done':
        this._say(this.pending);
        this.pending = '';
        break;
      case 'error': // no reply: it says why instead
        this.hush();
        this._say(event.text);
        break;
    }
  }

  /**
   * Its evil laugh, as it turns evil (js/sim/feel.js says when): a
   * recording of its own voice laughing (LAUGH), lowered like its evil voice
   * (TONES.evil), for the page to play like the rest of what it says (and
   * corrupt, like its evil voice: js/ui/voice.js). It's a file: it plays
   * with its voice off too, and costs nothing.
   */
  laugh() {
    const audio = this._laughBytes();
    if (audio) sendTo(this.win, 'jelle:voice', { type: 'audio', audio, rate: this.rate * 2 ** (TONES.evil.pitch[0] / 12), tone: 'laugh' });
  }

  /**
   * Its laugh for another page to play (its revenge's jumpscare: desktop/game/board.js
   * laughs in your face itself, so its jaw goes with it): { audio, rate }, or null.
   */
  laughAudio() {
    const audio = this._laughBytes();
    return audio ? { audio, rate: this.rate * 2 ** (TONES.evil.pitch[0] / 12) } : null;
  }

  /** Its laugh's MP3 bytes (read once), or null. */
  _laughBytes() {
    if (this.laughBytes === undefined) {
      try {
        this.laughBytes = fs.readFileSync(LAUGH);
      } catch (err) {
        this.laughBytes = null;
        console.warn("Jell-E: couldn't read its laugh:", err.message);
      }
    }
    return this.laughBytes;
  }

  /** Stops talking, now: what it's saying and what it was about to say. */
  hush() {
    this.run.abort();
    this.run = new AbortController();
    this.queue = [];
    this.pending = '';
    this.said = '';
    this.tone = null;
    this.toneName = null;
    sendTo(this.win, 'jelle:voice', { type: 'stop' });
  }

  /**
   * How the next bit is spoken: `speed` is the pace asked of ElevenLabs and
   * `rate` how fast the page plays it back (which makes it that much
   * higher). Together they give its usual pitch at its usual pace, or, with
   * a feeling in its voice, a little off both.
   */
  _delivery(tone = this.tone) {
    const rate = this.rate * (tone ? 2 ** (tone.pitch / 12) : 1);
    const speed = clamp((tone ? tone.pace : 1) / rate, ...SPEED);
    return { rate, speed: +speed.toFixed(3) };
  }

  _say(text) {
    text = speakable(text);
    if (!text) return;
    this.queue.push({ text, tone: this.tone, name: this.toneName || null });
    this._next();
  }

  /** One more go at what's waiting (in turn: they keep their order). */
  _next() {
    const run = this.run;
    this.work = this.work.then(() => this._speak(run));
  }

  /** Speaks what's waiting in the same tone, as one request (or plays its laugh, if that's next). */
  async _speak(run) {
    if (run !== this.run || !this.queue.length || !this.speaking) return; // hushed, or it went along with an earlier bit
    if (this.queue[0].laugh) {
      this.queue.shift();
      this.laugh();
      return;
    }
    const first = this.queue[0];
    let n = 1;
    while (n < this.queue.length && !this.queue[n].laugh && this.queue[n].name === first.name) n++;
    const text = this.queue.splice(0, n).map((q) => q.text).join(' ');
    const { rate, speed } = this._delivery(first.tone);
    try {
      let audio;
      try {
        audio = await this._fetch(text, run.signal, speed);
      } catch (err) {
        // A Voice Library voice on a free plan: on with the stand-in.
        if (!needsPlan(err) || this.voice === STAND_IN || run !== this.run) throw err;
        this.told("The voice I'm set to needs a paid ElevenLabs plan, so I'm using a stand-in. JELLE_VOICE in .env picks another.");
        this.voice = STAND_IN;
        audio = await this._fetch(text, run.signal, speed);
      }
      if (run !== this.run) return;
      this.said = `${this.said} ${text}`.trim().slice(-CONTEXT);
      sendTo(this.win, 'jelle:voice', { type: 'audio', audio, rate, tone: first.name }); // (its tone: the page corrupts an evil one)
    } catch (err) {
      if (run !== this.run) return; // (hushed: we stopped it ourselves)
      console.error('Jell-E voice:', err.message);
      // The key, the plan, the voice or the model: asking again won't help.
      // Anything else (offline, too busy, their end) may be fine next time.
      if (err.status >= 400 && err.status < 500 && err.status !== 408 && err.status !== 429) {
        this.broken = true;
        this.queue = [];
        this.told(explain(err, this));
        this.changed();
      }
    }
  }

  /** Resolves with `text` spoken at pace `speed` (1: the voice's own), as MP3 bytes. */
  async _fetch(text, signal, speed = 1) {
    const res = await fetch(`${API}/${encodeURIComponent(this.voice)}?output_format=${FORMAT}`, {
      method: 'POST',
      headers: { 'xi-api-key': this.key, 'content-type': 'application/json' },
      body: JSON.stringify({
        text,
        model_id: this.model,
        ...(this.said && { previous_text: this.said }),
        ...(speed !== 1 && { voice_settings: { speed } }),
      }),
      signal: AbortSignal.any([signal, AbortSignal.timeout(TIMEOUT)]),
    });
    if (!res.ok) {
      // ElevenLabs says what's wrong as { detail: { code, status, message } }
      // (which of `code` and `status` names the exact problem varies).
      const detail = (await res.json().catch(() => null))?.detail;
      const err = new Error(`ElevenLabs error ${res.status}: ${detail?.message || detail?.code || res.statusText}`);
      err.status = res.status;
      err.codes = [detail?.code, detail?.status].filter((code) => typeof code === 'string');
      err.detail = typeof detail?.message === 'string' ? detail.message : '';
      throw err;
    }
    return Buffer.from(await res.arrayBuffer());
  }
}

/** Is `err` one of these ElevenLabs problems? (Never, for an error that isn't theirs.) */
const has = (err, ...codes) => codes.some((code) => err.codes?.includes(code));
const noCredits = (err) => has(err, 'insufficient_credits', 'quota_exceeded');
const needsPlan = (err) => !noCredits(err) &&
  (err.status === 402 || has(err, 'paid_plan_required', 'subscription_required', 'voice_access_denied'));

/** Why the voice won't work, in Jell-E's words. */
function explain(err, { voice, model }) {
  if (noCredits(err)) {
    return "I've used up my ElevenLabs credits, so I'll keep quiet for now.";
  }
  if (has(err, 'missing_permissions', 'insufficient_permissions')) {
    return "My ElevenLabs key isn't allowed to speak. Give it Text to Speech access, then restart me.";
  }
  if (err.status === 401) {
    return "My voice key didn't work. Check ELEVENLABS_API_KEY in the .env file, then restart me.";
  }
  if (needsPlan(err)) {
    return "My voice needs a paid ElevenLabs plan, so I'll keep quiet for now.";
  }
  if (has(err, 'model_not_found', 'unsupported_model', 'model_access_denied')) {
    return `I can't speak with the model "${model}". Check JELLE_VOICE_MODEL in the .env file, then restart me.`;
  }
  if (err.status === 404 || has(err, 'invalid_voice_id')) {
    return `I can't find my voice "${voice}". Check JELLE_VOICE in the .env file, then restart me.`;
  }
  return `My voice isn't working (ElevenLabs error ${err.status}${err.detail ? `: ${err.detail}` : ''}), so I'll keep quiet for now.`;
}

module.exports = { Voice, speakable };
