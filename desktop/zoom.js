/*
 * Zooming in (main process): the Zoom tool, which Claude (desktop/chat.js)
 * calls when you ask Jell-E to zoom in, or to zoom out (or back). The
 * `jelle zoom` and `jelle zoom out` commands do the same without Claude
 * (desktop/main.js).
 *
 * Zoomed in, Jell-E comes up close to the screen: it glides to the middle
 * of the screen and grows big as it goes, and stays there until it's asked
 * to zoom out. Then it shrinks back to its usual size and goes back to its
 * spot. The page does all that (js/sim/close-up.js); this tells it what was
 * asked ('jelle:zoom').
 */
'use strict';

const { toolResult: result, sendTo } = require('./util');

const ZOOM_TOOL = {
  name: 'Zoom',
  description: `Zoom in on yourself (Jell-E), or back out. Zooming in, you come up close to the screen: you glide to the middle of it and grow big, as if you'd come right up to the glass, and you stay there, big, until they ask you to zoom out. Zooming out (or "zoom back"), you shrink back to your usual size and go back to your spot. Use this when they ask you to zoom (in, out or back), or to come up close and back. Up close you can still do everything else: you shrink back for a moment to use the computer, then come back up close. Going somewhere with your Go tool, or following the cursor, zooms you out.`,
  input_schema: {
    type: 'object',
    properties: {
      action: {
        type: 'string',
        enum: ['in', 'out'],
        description: '"in": come up close, big, in the middle of the screen. "out": back to your usual size, in your spot.',
      },
    },
    required: ['action'],
  },
};

class Zoom {
  /**
   * `win` is the pet's window; `beforeIn()` gets Jell-E ready to zoom in
   * (it stops following the cursor, and heads back to the screen its spot
   * is on: it zooms in where it lives).
   */
  constructor(win, { beforeIn = () => {} } = {}) {
    this.tool = ZOOM_TOOL; // (one of Jell-E's own tools: see desktop/main.js)
    this.win = win;
    this.beforeIn = beforeIn;
  }

  /** Runs a Zoom call ({ action: 'in' | 'out' }). Returns { ok, content } (tool_result content). */
  run(input) {
    const { action } = input || {};
    if (action !== 'in' && action !== 'out') return result(false, '"action" should be "in" or "out".');
    if (action === 'in') this.beforeIn();
    sendTo(this.win, 'jelle:zoom', { on: action === 'in' });
    return result(true, action === 'in'
      ? "Done: you're gliding to the middle of the screen and coming up close, big. You'll stay there until they ask you to zoom out."
      : "Done: you're shrinking back to your usual size and going back to your spot.");
  }
}

module.exports = { Zoom };
