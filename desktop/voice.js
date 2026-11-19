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
 * When ElevenLabs says no for good (a bad key, no credits left, a voice it
 * doesn't know), Jell-E says why once, in its bubble (`told`), and keeps
 * quiet until it's restarted. Voices from the Voice Library need a paid
 * ElevenLabs plan: without one, it carries on with STAND_IN instead.
 */
'use strict';

const { clamp, sendTo } = require('./util');

const API = 'https://api.elevenlabs.io/v1/text-to-speech';
const FORMAT = 'mp3_44100_128';           // (every plan may have this one)
const STAND_IN = 'cgSgspJ2msm6clMCkdW9';  // "Jessica", one of ElevenLabs' own voices: every plan may use it
const CONTEXT = 300;                      // this much of what it just said goes along, so the next bit follows on naturally
const TIMEOUT = 20000;                    // ms before giving up on a request
const PITCH = [-3, 6];                    // semitones: as far as ElevenLabs can slow down or speed up to make up for it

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

  /** Stops talking, now: what it's saying and what it was about to say. */
  hush() {
    this.run.abort();
    this.run = new AbortController();
    this.queue = [];
    this.pending = '';
    this.said = '';
    sendTo(this.win, 'jelle:voice', { type: 'stop' });
  }

  _say(text) {
    text = speakable(text);
    if (!text) return;
    this.queue.push(text);
    const run = this.run;
    this.work = this.work.then(() => this._speak(run));
  }

  /** Speaks everything that's waiting, as one request. */
  async _speak(run) {
    if (run !== this.run || !this.queue.length || !this.speaking) return; // hushed, or it went along with an earlier bit
    const text = this.queue.splice(0).join(' ');
    try {
      let audio;
      try {
        audio = await this._fetch(text, run.signal);
      } catch (err) {
        // A Voice Library voice on a free plan: on with the stand-in.
        if (!needsPlan(err) || this.voice === STAND_IN || run !== this.run) throw err;
        this.told("The voice I'm set to needs a paid ElevenLabs plan, so I'm using a stand-in. JELLE_VOICE in .env picks another.");
        this.voice = STAND_IN;
        audio = await this._fetch(text, run.signal);
      }
      if (run !== this.run) return;
      this.said = `${this.said} ${text}`.trim().slice(-CONTEXT);
      sendTo(this.win, 'jelle:voice', { type: 'audio', audio, rate: this.rate });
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

  /** Resolves with `text` spoken, as MP3 bytes. */
  async _fetch(text, signal) {
    const res = await fetch(`${API}/${encodeURIComponent(this.voice)}?output_format=${FORMAT}`, {
      method: 'POST',
      headers: { 'xi-api-key': this.key, 'content-type': 'application/json' },
      body: JSON.stringify({
        text,
        model_id: this.model,
        ...(this.said && { previous_text: this.said }),
        ...(this.rate !== 1 && { voice_settings: { speed: +(1 / this.rate).toFixed(3) } }),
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
