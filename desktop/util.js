/*
 * Small things the main-process modules share.
 */
'use strict';

const clamp = (v, lo, hi) => Math.min(Math.max(v, lo), hi);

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

module.exports = { clamp, sleep, toolResult, point, sendTo };
