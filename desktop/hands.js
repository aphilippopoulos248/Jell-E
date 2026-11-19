/*
 * Jell-E using the computer (main process): runs Claude's tool calls
 * (desktop/chat.js) on Windows-MCP (desktop/windows-mcp.js) and puts on the
 * show while it does.
 *
 * While Claude is at work (from its first tool call to the end of its reply):
 *   - Jell-E goes over near the cursor, which Windows-MCP moves around, and
 *     a bud of it splits off to ride on the cursor and tap with every click,
 *     keystroke and scroll (the page: js/main.js, js/sim/buds.js, 'jelle:agent');
 *   - Jell-E can't be clicked, so it never catches a click meant for an app;
 *   - Jell-E's windows are left out of screenshots, so they never hide what
 *     Claude needs to see (or confuse it).
 * Opening an app also sends a bud to the app's desktop icon, if you can see
 * it (desktop/tasks.js).
 *
 * Stop it at any time with Alt+Shift+J or the tray menu (desktop/main.js),
 * or by saying something else.
 */
'use strict';

// Tools that act where the cursor is: the bud taps when they're done.
const TAPS = new Set(['Click', 'Type', 'Scroll', 'Move', 'Shortcut', 'MultiSelect', 'MultiEdit']);

class Hands {
  /**
   * `mcp` is the WindowsMcp, `tasks` the Tasks (buds on the desktop),
   * `windows()` returns Jell-E's windows (the pet's and the chat box).
   */
  constructor(mcp, tasks, windows) {
    this.mcp = mcp;
    this.tasks = tasks;
    this.windows = windows;
    this.working = false;
  }

  /** Starts Windows-MCP ahead of time. */
  warm() {
    this.mcp.warm();
  }

  /** The tools for Claude ([] if Windows-MCP isn't available: see `problem`). */
  tools() {
    return this.mcp.tools();
  }

  /** Why Jell-E can't use the computer right now, or null. */
  get problem() {
    return this.mcp.problem;
  }

  /** Runs one tool call. Resolves with { ok, content } (tool_result content). */
  async run(name, input = {}, signal) {
    this._begin();
    const opening = name === 'App' && (input.mode || 'launch') === 'launch' && input.name;
    const home = opening ? await this.tasks.visitIcon(input.name) : null;
    let ok = false;
    try {
      const result = await this.mcp.call(name, input, signal);
      ok = result.ok;
      if (TAPS.has(name)) this._send({ act: name });
      return result;
    } finally {
      if (home) home(ok);
    }
  }

  /** Claude's reply is over: the bud comes home and Jell-E is itself again. */
  end() {
    if (!this.working) return;
    this.working = false;
    this._protect(false);
    this._send({ active: false });
  }

  _begin() {
    if (this.working) return;
    this.working = true;
    this._protect(true);
    const [pet] = this.windows();
    if (pet && !pet.isDestroyed()) pet.setIgnoreMouseEvents(true); // (see 'jelle:clickable' in main.js)
    this._send({ active: true });
  }

  /** Leaves Jell-E's windows out of screenshots (or puts them back). */
  _protect(on) {
    for (const w of this.windows()) {
      if (w && !w.isDestroyed()) w.setContentProtection(on);
    }
  }

  _send(state) {
    const [pet] = this.windows();
    if (pet && !pet.isDestroyed()) pet.webContents.send('jelle:agent', state);
  }
}

module.exports = { Hands };
