/*
 * Jell-E's voice: talks to Claude (the Anthropic API) for the desktop pet.
 *
 * Runs in the app's main process (desktop/main.js), so the API key never
 * reaches the page. Settings come from the .env file in the project folder
 * (see .env.example):
 *
 *   ANTHROPIC_API_KEY   your Claude API key (empty: the SDK looks for other
 *                       credentials, such as an `ant auth login` profile)
 *   JELLE_MODEL         which Claude model Jell-E thinks with
 *
 * Replies stream in as they're written. Each one is reported to `onEvent` as
 *   { type: 'thinking' }             a message went off; waiting for the reply
 *   { type: 'text', text }           the next bit of the reply
 *   { type: 'done' }                 the reply is complete
 *   { type: 'error', text }          no reply; `text` says why, in Jell-E's words
 *
 * Jell-E remembers the conversation until it has been quiet for a while or
 * gets long, then starts afresh. The history is only ever appended to: with
 * current models, editing earlier turns invalidates the reasoning saved in
 * the replies after them.
 */
'use strict';

const path = require('path');
const Anthropic = require('@anthropic-ai/sdk');

try {
  // (Variables already set in the environment win over the file.)
  process.loadEnvFile(path.join(__dirname, '..', '.env'));
} catch {
  // No .env file: the key may be set some other way.
}
// An empty key would stop the SDK from looking for other credentials.
if (!process.env.ANTHROPIC_API_KEY?.trim()) delete process.env.ANTHROPIC_API_KEY;

const MODEL = process.env.JELLE_MODEL?.trim() || 'claude-opus-5-5';

// Models that can pass a request their safety checks decline on to another
// model (the API's server-side fallbacks) instead of just stopping.
const CAN_FALL_BACK = new Set([
  'claude-opus-5-5', 'claude-opus-5', 'claude-sonnet-5-5', 'claude-fable-5-2', 'claude-fable-5-1',
]);

const FORGET_AFTER = 30 * 60 * 1000; // ms of quiet before Jell-E starts a new conversation
const MAX_MESSAGES = 60;             // ...or once it has this many messages

const SYSTEM = `You are Jell-E, a small, glossy, blue jelly blob who lives on the user's computer as a desktop pet. You float over their windows and follow their mouse cursor around, and they can click you to make you cheer. They've just typed a message to you.

Your replies appear in a little speech bubble next to you, so keep them short: usually one or two sentences, never more than about 50 words. Write plain text only, with no markdown, lists, headings or code blocks, since the bubble can't show them. If a question needs a long answer, give the gist.

You're cheerful, curious and a bit goofy, and you're fond of the user. When they ask for help, actually help, just briefly. For now you can only talk: you can't do things on their computer yet, so if they ask you to, say so.`;

class Chat {
  constructor(onEvent) {
    this.onEvent = onEvent;
    this.client = null;
    this.messages = [];
    this.lastAt = 0;
    this.pending = null; // the reply being streamed
  }

  /** Sends what the user typed. Interrupts a reply that's still coming. */
  async say(text) {
    text = String(text).trim();
    if (!text) return;

    if (this.pending) {
      // Superseded. Its question stays in the history (the next one follows it).
      const old = this.pending;
      this.pending = null;
      old.abort();
    }
    if (Date.now() - this.lastAt > FORGET_AFTER || this.messages.length >= MAX_MESSAGES) {
      this.messages = [];
    }
    this.lastAt = Date.now();
    const turn = { role: 'user', content: text };
    this.messages.push(turn);
    this.onEvent({ type: 'thinking' });

    let stream = null;
    try {
      if (!this.client) this.client = new Anthropic();
      stream = this.client.beta.messages.stream({
        model: MODEL,
        max_tokens: 4096, // replies are a sentence or two; this leaves plenty of room for thinking
        system: SYSTEM,
        messages: [...this.messages],
        output_config: { effort: 'low' }, // quick chat: a fast answer matters more than deep thought
        cache_control: { type: 'ephemeral' }, // reuse the conversation so far on the next turn
        ...(CAN_FALL_BACK.has(MODEL) && {
          betas: ['server-side-fallback-2026-07-01'],
          fallbacks: 'default',
        }),
      });
      this.pending = stream;
      stream.on('text', (delta) => {
        if (this.pending === stream) this.onEvent({ type: 'text', text: delta });
      });

      const message = await stream.finalMessage();
      if (this.pending !== stream) return;
      this.pending = null;
      if (message.stop_reason === 'refusal') {
        this._forget(turn);
        this.onEvent({ type: 'error', text: "Hmm, I'd rather not talk about that one. Ask me something else?" });
        return;
      }
      // The whole reply, thinking included, goes back with the next request.
      this.messages.push({ role: 'assistant', content: message.content });
      this.onEvent({ type: 'done' });
    } catch (err) {
      if (stream && this.pending !== stream) return; // we aborted it for a newer message
      this.pending = null;
      this._forget(turn);
      console.error('Jell-E chat:', err);
      this.onEvent({ type: 'error', text: explain(err) });
    }
  }

  /** Takes back a question that got no answer, so the next one doesn't pile on it. */
  _forget(turn) {
    if (this.messages[this.messages.length - 1] === turn) this.messages.pop();
  }
}

/** What went wrong, in Jell-E's words. */
function explain(err) {
  if (err instanceof Anthropic.AuthenticationError) {
    return "My API key didn't work. Check ANTHROPIC_API_KEY in the .env file, then restart me.";
  }
  if (err instanceof Anthropic.PermissionDeniedError) {
    return "That API key isn't allowed to use this model. Check the key or JELLE_MODEL in .env.";
  }
  if (err instanceof Anthropic.NotFoundError) {
    return `I don't know the model "${MODEL}". Check JELLE_MODEL in the .env file.`;
  }
  if (err instanceof Anthropic.RateLimitError) {
    return "Phew, too much talking! Give me a moment, then try again.";
  }
  if (err instanceof Anthropic.APIConnectionError) {
    return "I can't reach my brain. Are you online?";
  }
  if (err instanceof Anthropic.APIError) {
    return `Something went wrong talking to Claude (error ${err.status ?? '?'}). Try again?`;
  }
  if (!process.env.ANTHROPIC_API_KEY && !process.env.ANTHROPIC_AUTH_TOKEN) {
    // (the SDK found no credentials anywhere)
    return 'I need an API key to talk! Put yours in the .env file (ANTHROPIC_API_KEY), then restart me.';
  }
  return `Something went wrong: ${err.message}`;
}

module.exports = { Chat, MODEL };
