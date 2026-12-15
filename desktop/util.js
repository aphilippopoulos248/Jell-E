/*
 * Small things the main-process modules share.
 */
'use strict';

const clamp = (v, lo, hi) => Math.min(Math.max(v, lo), hi);

/** A random number from a to b. */
const rand = (a, b) => a + Math.random() * (b - a);

/** One of a list, at random. */
const pick = (list) => list[Math.floor(Math.random() * list.length)];

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * What a tool call came to, in words: { ok, content }, `content` being
 * tool_result content for Claude (desktop/chat.js). Every tool, Jell-E's
 * own and Windows-MCP's, answers in this form.
 */
const toolResult = (ok, text) => ({ ok, content: [{ type: 'text', text }] });

/** A point [x, y] from a tool's `loc` (a list, or a list written as text), or null. */
function point(loc) {
  if (typeof loc === 'string') {
    try {
      loc = JSON.parse(loc);
    } catch {
      return null;
    }
  }
  if (!Array.isArray(loc) || loc.length !== 2) return null;
  const [x, y] = loc.map(Number);
  return Number.isFinite(x) && Number.isFinite(y) ? [x, y] : null;
}

/** Sends a message to a window's page (see desktop/preload.js), unless the window has gone. */
function sendTo(win, channel, message) {
  if (win && !win.isDestroyed()) win.webContents.send(channel, message);
}

/**
 * The BrowserWindow options every one of Jell-E's windows has: see-through,
 * with no frame, its size its own, and shown once it's ready. Each window
 * adds where it goes, its page's bridge (a ...-preload.js) and the rest.
 */
const SEE_THROUGH = {
  transparent: true,
  backgroundColor: '#00000000',
  frame: false,
  hasShadow: false,
  resizable: false,
  minimizable: false,
  maximizable: false,
  fullscreenable: false,
  show: false,
};

module.exports = { clamp, rand, pick, sleep, toolResult, point, sendTo, SEE_THROUGH };
