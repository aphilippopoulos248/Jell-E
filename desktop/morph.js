/*
 * Jell-E changing shape (main process): the Morph tool, which Claude
 * (desktop/chat.js) calls to turn Jell-E into anything for a moment: "turn
 * into a heart", "morph into a cat"...
 *
 * Claude draws the shape as SVG path data. The page does the rest
 * (js/sim/morph.js): this hands it the drawing and passes back whether it
 * worked, or what's wrong with the drawing so Claude can fix it.
 */
'use strict';

const { ipcMain } = require('electron');

const DEFAULT_SECONDS = 4;
const MAX_SECONDS = 30;
const MAX_PATHS = 40;
const MAX_DRAWING = 20000;   // characters of path data, all paths together
const ANSWER_TIMEOUT = 5000; // ms for the page to say how it went

const MORPH_TOOL = {
  name: 'Morph',
  description: `Turn yourself into a shape for a moment: your jelly body squishes into the silhouette you draw, holds it, then wobbles back into your usual blob. Use it whenever they ask you to morph, turn or change into something.

There are no built-in shapes: you draw every one yourself, so you can turn into anything at all (animals, objects, letters, made-up things). For something unusual, think of the outline that makes it recognisable at a glance and draw that.

Draw the shape as SVG path data (the d attribute of an SVG <path>) in a 100 by 100 box: x goes right and y goes down, as in SVG. All path commands work, curves and arcs too. It's filled in solid, like a cookie cutter, so only the outline counts: draw a bold, simple silhouette that's recognisable from its outline alone, with no strokes, lines, inner details or text. Fill most of the box (it's resized to about your size anyway). Parts thinner than about 8 units melt away, so make legs, tails, ears and points chunky. All the paths are filled and joined into one shape, so you can build it from simple pieces (circles, ellipses, rounded rectangles). Use holes to cut holes out of it, like the middle of a donut. Your face goes on it automatically where there's most room, or where face says.`,
  input_schema: {
    type: 'object',
    properties: {
      paths: {
        type: 'array',
        items: { type: 'string' },
        description: 'SVG path data for the filled silhouette, in the 100 by 100 box, e.g. "M 50 88 C 20 68 6 50 6 32 C 6 16 18 8 30 8 C 40 8 46 14 50 22 C 54 14 60 8 70 8 C 82 8 94 16 94 32 C 94 50 80 68 50 88 Z" (a heart). Several paths are joined into one shape.',
      },
      holes: {
        type: 'array',
        items: { type: 'string' },
        description: 'Optional SVG path data for holes cut out of the shape.',
      },
      face: {
        type: 'object',
        properties: { x: { type: 'number' }, y: { type: 'number' } },
        required: ['x', 'y'],
        description: "Optional: where your face goes, in the box (e.g. on a cat's head rather than its body). By default it goes where the shape has most room.",
      },
      seconds: {
        type: 'number',
        description: `How long to hold the shape: 1 to ${MAX_SECONDS} seconds. Default ${DEFAULT_SECONDS}.`,
      },
    },
    required: ['paths'],
  },
};

class Morpher {
  /** `window()` returns the pet's window. */
  constructor(window) {
    this.window = window;
    this.waiting = new Map(); // request id -> its finish(answer)
    this.lastId = 0;
    ipcMain.on('jelle:morph-done', (_event, answer) => {
      const finish = answer && this.waiting.get(answer.id);
      if (finish) finish(answer);
    });
  }

  /** Runs a Morph call. Resolves with { ok, content } (tool_result content). */
  async run(input) {
    let request;
    try {
      request = checked(input || {});
    } catch (err) {
      return failed(err.message);
    }
    const win = this.window();
    if (!win || win.isDestroyed()) return failed("You can't change shape right now.");

    const id = ++this.lastId;
    const answer = await new Promise((resolve) => {
      const finish = (a) => {
        clearTimeout(timer);
        this.waiting.delete(id);
        resolve(a);
      };
      const timer = setTimeout(() => finish({ ok: false, error: "Your body didn't respond. Try again?" }), ANSWER_TIMEOUT);
      this.waiting.set(id, finish);
      win.webContents.send('jelle:morph', { id, ...request });
    });
    if (!answer.ok) return failed(answer.error || "That didn't work.");
    return {
      ok: true,
      content: [{ type: 'text', text: `Done: you're in that shape for ${request.seconds} seconds, then you'll wobble back into a blob.` }],
    };
  }
}

/** Claude's input, checked and tidied. Throws an Error saying what's wrong (for Claude). */
function checked({ paths, holes = [], face = null, seconds = DEFAULT_SECONDS }) {
  const list = (v) => (typeof v === 'string' ? [v] : Array.isArray(v) ? v : []).filter(
    (d) => typeof d === 'string' && d.trim(),
  );
  paths = list(paths);
  holes = list(holes);
  if (!paths.length) {
    throw new Error('Give paths: at least one string of SVG path data, like "M 20 80 L 50 20 L 80 80 Z".');
  }
  if (paths.length + holes.length > MAX_PATHS) {
    throw new Error(`That's too many paths (at most ${MAX_PATHS}). Keep it to a bold, simple silhouette.`);
  }
  if ([...paths, ...holes].reduce((n, d) => n + d.length, 0) > MAX_DRAWING) {
    throw new Error('That drawing is too detailed. Keep it to a bold, simple silhouette.');
  }
  face = face && Number.isFinite(face.x) && Number.isFinite(face.y) ? { x: face.x, y: face.y } : null;
  seconds = Number.isFinite(seconds) ? Math.min(Math.max(seconds, 1), MAX_SECONDS) : DEFAULT_SECONDS;
  return { paths, holes, face, seconds };
}

const failed = (text) => ({ ok: false, content: [{ type: 'text', text }] });

module.exports = { MORPH_TOOL, Morpher };
