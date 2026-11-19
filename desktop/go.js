/*
 * Where Jell-E goes (main process): the Go tool, which Claude
 * (desktop/chat.js) calls when you ask Jell-E to follow you, to stay, to come
 * over or to go somewhere on the screen.
 *
 * Jell-E sits in its spot (the bottom-right corner to begin with) and watches
 * the cursor. It only follows the cursor around when asked to: by this tool,
 * or "Follow the cursor" in the tray menu (desktop/main.js). The page moves
 * it (js/main.js); this tells the page what was asked ('jelle:go').
 */
'use strict';

// Places on the screen, as [x, y]: -1..1 from the left / bottom edge to the right / top edge.
const SPOTS = {
  'top-left': [-1, 1], top: [0, 1], 'top-right': [1, 1],
  left: [-1, 0], middle: [0, 0], right: [1, 0],
  'bottom-left': [-1, -1], bottom: [0, -1], 'bottom-right': [1, -1],
};

const GO_TOOL = {
  name: 'Go',
  description: `Move yourself (Jell-E) around the screen. Normally you sit in your spot and just watch the cursor. Use this when they ask you to follow them or their mouse ("follow me"), to stop following and stay ("stay there", "stop following me"), to come to them ("come here": you go over to the mouse cursor), or to go to a place on the screen ("go to the top left corner"). Wherever you go becomes your new spot. This only moves you, not the mouse. (When you open an app or use the computer, you go over to it by yourself and come back to your spot afterwards, so you don't need this for that.)`,
  input_schema: {
    type: 'object',
    properties: {
      to: {
        type: 'string',
        enum: ['cursor', ...Object.keys(SPOTS)],
        description: 'Where to go: "cursor" (come over to the mouse cursor) or a place on the screen. You stay there afterwards.',
      },
      follow: {
        type: 'boolean',
        description: 'true: follow the mouse cursor around from now on. false: stop following and stay where you are (or where "to" says).',
      },
    },
  },
};

class Go {
  /**
   * `window()` returns the pet's window; `toCursorScreen()` takes Jell-E to
   * the screen the cursor is on (and makes that its spot's screen);
   * `settled()` says its spot is on the screen it's on now; `changed()` is
   * called when following turns on or off.
   */
  constructor(window, { toCursorScreen = () => {}, settled = () => {}, changed = () => {} } = {}) {
    this.window = window;
    this.toCursorScreen = toCursorScreen;
    this.settled = settled;
    this.changed = changed;
    this.following = false;
  }

  /** Follow the cursor around, or stop and stay put (the tray menu). */
  setFollowing(on) {
    this.following = !!on;
    if (!this.following) this.settled();
    this._send({ follow: this.following });
    this.changed();
  }

  /** Runs a Go call. Returns { ok, content } (tool_result content). */
  run(input) {
    const { to, follow } = input || {};
    if (to !== undefined && to !== 'cursor' && !SPOTS[to]) {
      return result(false, `"to" should be "cursor" or one of: ${Object.keys(SPOTS).join(', ')}.`);
    }
    if (!to && typeof follow !== 'boolean') {
      return result(false, 'Say where to go ("to"), or whether to follow the cursor ("follow").');
    }

    const order = {};
    const done = [];
    if (typeof follow === 'boolean') {
      order.follow = follow;
      done.push(follow ? "you're following the cursor around now" : "you've stopped following the cursor");
    }
    if (to === 'cursor') {
      this.toCursorScreen();
      order.cursor = true;
      done.push("you're going over to the cursor, and you'll stay there");
    } else if (to) {
      this.settled();
      order.spot = SPOTS[to];
      done.push(`you're going to the ${to.replace('-', ' ')} of the screen, and you'll stay there`);
    } else if (follow === false) {
      this.settled();
    }
    if (follow === true && to) done.push('(while you follow the cursor, you go wherever it goes)');
    if (typeof follow === 'boolean' && follow !== this.following) {
      this.following = follow;
      this.changed();
    }
    this._send(order);
    return result(true, `Done: ${done.join('; ')}.`);
  }

  _send(order) {
    const win = this.window();
    if (win && !win.isDestroyed()) win.webContents.send('jelle:go', order);
  }
}

const result = (ok, text) => ({ ok, content: [{ type: 'text', text }] });

module.exports = { GO_TOOL, Go };
