/*
 * Jell-E's settings (main process): the .env file in the project folder (see
 * .env.example), read once, here. Variables already set in the environment
 * win over the file.
 *
 *   ANTHROPIC_API_KEY   your Claude API key. It stays in the environment,
 *                       where the SDK looks for it (desktop/chat.js). Empty:
 *                       the SDK looks for other credentials, such as an
 *                       `ant auth login` profile.
 *   JELLE_MODEL         which Claude model Jell-E thinks with
 *   JELLE_TOOLS         which Windows-MCP tools Jell-E may use
 *                       (desktop/windows-mcp.js)
 *   JELLE_MOUSE         "always": Jell-E may use your mouse without being
 *                       told it may (desktop/mouse.js)
 *   ELEVENLABS_API_KEY  your ElevenLabs API key: with one, Jell-E says its
 *                       replies out loud (desktop/voice.js)
 *   JELLE_VOICE         which ElevenLabs voice it speaks with (a voice ID)
 *   JELLE_VOICE_MODEL   which ElevenLabs model does the speaking
 *   JELLE_VOICE_PITCH   how many notes higher (or lower) than the voice
 *                       really is Jell-E speaks
 *
 * A new setting goes in .env.example (with a line saying what it's for), is
 * read here, and is used from here: nothing else reads process.env for it.
 */
'use strict';

const path = require('path');

try {
  process.loadEnvFile(path.join(__dirname, '..', '.env'));
} catch {
  // No .env file: the key may be set some other way.
}
// An empty key would stop the SDK from looking for other credentials.
if (!process.env.ANTHROPIC_API_KEY?.trim()) delete process.env.ANTHROPIC_API_KEY;

const voice = process.env.JELLE_VOICE?.trim();
const pitch = process.env.JELLE_VOICE_PITCH?.trim();

module.exports = {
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
