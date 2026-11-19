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

/** Sends a message to a window's page (see desktop/preload.js), unless the window has gone. */
function sendTo(win, channel, message) {
  if (win && !win.isDestroyed()) win.webContents.send(channel, message);
}

module.exports = { clamp, sleep, toolResult, sendTo };
