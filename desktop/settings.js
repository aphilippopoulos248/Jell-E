/*
 * Jell-E's settings (main process): the .env file in the project folder (see
 * .env.example), read once, here. Variables already set in the environment
 * win over the file.
 *
 *   ANTHROPIC_API_KEY   your Claude API key. It stays in the environment,
 *                       where the SDK looks for it (desktop/chat.js). Empty:
 *                       the SDK looks for other credentials, such as an
 *                       `ant auth login` profile.
 *   JELLE_AUTH          "subscription": Jell-E thinks with your Claude
 *                       subscription, through Claude Code, instead of the API
 *                       key (desktop/claude-code.js). `jelle sub` and
 *                       `jelle api` (or the tray menu) switch it, and save it
 *                       here.
 *   JELLE_MODEL         which Claude model Jell-E thinks with
 *   JELLE_TOOLS         which Windows-MCP tools Jell-E may use
 *                       (desktop/windows-mcp.js)
 *   JELLE_MOUSE         "always": Jell-E may use your mouse without being
 *                       told it may (desktop/mouse.js)
 *   ELEVENLABS_API_KEY  your ElevenLabs API key: with one, Jell-E says its
 *                       replies out loud (desktop/voice.js)
 *   JELLE_VOICE         which ElevenLabs voice it speaks with (a voice ID)
 *   JELLE_VOICE_MODEL   which ElevenLabs model does the speaking
 *   JELLE_SPEAK         "off": Jell-E keeps quiet (no ElevenLabs) even with a
 *                       key. `jelle voice on` / `jelle voice off` (or the
 *                       tray menu) switch it, and save it here.
 *   JELLE_VOICE_PITCH   how many notes higher (or lower) than the voice
 *                       really is Jell-E speaks
 *   JELLE_LISTEN        "off": Jell-E doesn't listen for "Hey Jell-E" (the
 *                       microphone stays off: desktop/ears.js). `jelle listen
 *                       on` / `jelle listen off` (or the tray menu) switch it,
 *                       and save it here.
 *
 * A new setting goes in .env.example (with a line saying what it's for), is
 * read here, and is used from here: nothing else reads process.env for it.
 */
'use strict';

const fs = require('fs');
const path = require('path');

const ENV_FILE = path.join(__dirname, '..', '.env');

try {
  process.loadEnvFile(ENV_FILE);
} catch {
  // No .env file: the key may be set some other way.
}
// An empty key would stop the SDK from looking for other credentials.
if (!process.env.ANTHROPIC_API_KEY?.trim()) delete process.env.ANTHROPIC_API_KEY;

const voice = process.env.JELLE_VOICE?.trim();
const pitch = process.env.JELLE_VOICE_PITCH?.trim();

const settings = {
  /**
   * What Jell-E thinks with: 'api' (the API key) or 'subscription' (your
   * Claude subscription, through Claude Code). It can change while Jell-E
   * runs: setAuth().
   */
  auth: /^sub/i.test(process.env.JELLE_AUTH?.trim() || '') ? 'subscription' : 'api',

  /**
   * Switches what Jell-E thinks with (from its next message on) and saves it
   * in .env (JELLE_AUTH), unless `save` is false.
   */
  setAuth(auth, { save = true } = {}) {
    settings.auth = auth === 'subscription' ? 'subscription' : 'api';
    if (save) saveSetting('JELLE_AUTH', settings.auth);
  },

  /** Does Jell-E say its replies out loud (when it has an ElevenLabs key)? It can change while Jell-E runs: setSpeak(). */
  speak: !/^(off|no|false|0)$/i.test(process.env.JELLE_SPEAK?.trim() || ''),

  /**
   * Turns speaking out loud on or off (desktop/voice.js does the turning;
   * this is the setting) and saves it in .env (JELLE_SPEAK), unless `save`
   * is false.
   */
  setSpeak(on, { save = true } = {}) {
    settings.speak = !!on;
    if (save) saveSetting('JELLE_SPEAK', settings.speak ? 'on' : 'off');
  },

  /** Does Jell-E listen for "Hey Jell-E" (desktop/ears.js)? It can change while Jell-E runs: setListen(). */
  listen: !/^(off|no|false|0)$/i.test(process.env.JELLE_LISTEN?.trim() || ''),

  /**
   * Turns listening for "Hey Jell-E" on or off (desktop/ears.js does the
   * listening; this is the setting) and saves it in .env (JELLE_LISTEN),
   * unless `save` is false.
   */
  setListen(on, { save = true } = {}) {
    settings.listen = !!on;
    if (save) saveSetting('JELLE_LISTEN', settings.listen ? 'on' : 'off');
  },

  /** Which Claude model Jell-E thinks with. */
  model: process.env.JELLE_MODEL?.trim() || 'claude-opus-5-5',

  /** The Windows-MCP tools Jell-E may use: names with commas between, "all", or '' for the usual ones. */
  tools: process.env.JELLE_TOOLS?.trim() || '',

  /** May Jell-E use the mouse without being told it may? (Otherwise only once the user says so.) */
  mouseAlways: process.env.JELLE_MOUSE?.trim().toLowerCase() === 'always',

  /**
   * Speaking out loud (desktop/voice.js): the ElevenLabs key ('' for none:
   * Jell-E keeps quiet), the voice's ID, the model, and the pitch: how many
   * semitones higher (or, below 0, lower) than the voice really is it speaks.
   * Jell-E's own voice is "Little Cody": Cody, from the Voice Library, 4
   * notes up. Another voice is spoken as it is, unless a pitch is set too.
   */
  voice: {
    key: process.env.ELEVENLABS_API_KEY?.trim() || '',
    voice: voice || '9XfYMbJVZqPHaQtYnTAO',
    model: process.env.JELLE_VOICE_MODEL?.trim() || 'eleven_flash_v2_5',
    pitch: pitch ? Number(pitch) || 0 : voice ? 0 : 4,
  },
};

/** Sets `name` to `value` in .env: its line, if it has one, or a new one at the end. */
function saveSetting(name, value) {
  let text = '';
  try {
    text = fs.readFileSync(ENV_FILE, 'utf8');
  } catch {
    // (no .env yet: this starts one)
  }
  const line = new RegExp(`^[ \\t]*${name}[ \\t]*=.*$`, 'm');
  text = line.test(text)
    ? text.replace(line, `${name}=${value}`)
    : `${text}${text && !text.endsWith('\n') ? '\n' : ''}${name}=${value}\n`;
  fs.writeFileSync(ENV_FILE, text);
}

module.exports = settings;
