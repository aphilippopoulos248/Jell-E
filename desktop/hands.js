/*
 * Jell-E using the computer (main process): runs Claude's tool calls
 * (desktop/chat.js) on Windows-MCP (desktop/windows-mcp.js) and puts on the
 * show while it does.
 *
 * While Claude is at work (from its first tool call to the end of its reply):
 *   - before pressing a button (any click, typing into a field, scrolling or
 *     moving the mouse somewhere), Jell-E goes over to it and a bud of it
 *     hops onto the button; then the button is pressed and the bud comes
 *     home (desktop/tasks.js; the page: js/main.js, js/sim/buds.js). Opening
 *     an app does the same at the app's desktop icon, if you can see it, and
 *     closing a window with Alt+F4 at the window's close button. If that's
 *     on another screen, Jell-E travels over there first. Pressing other
 *     keys (shortcuts) just gives Jell-E a little squish ('jelle:agent');
 *   - Jell-E can't be clicked, so it never catches a click meant for an app;
 *   - Jell-E's windows are left out of screenshots, so they never hide what
 *     Claude needs to see (or confuse it).
 *
 * Stop it at any time with Alt+Shift+J or the tray menu (desktop/main.js),
 * or by saying something else.
 */
'use strict';

// Tools that act at a point on the screen (`loc`: [x, y], or the `label` of
// an element in the latest Snapshot): a bud goes and sits there first.
const POINTED = new Set(['Click', 'Type', 'Scroll', 'Move']);
// Shortcuts that close the window in front: a bud goes to its close button.
const CLOSE = /^\s*alt\s*\+\s*f4\s*$/i;
// Tools that do something (click, type, press keys): without a bud, Jell-E squishes.
const ACTS = new Set(['Click', 'Type', 'Scroll', 'Move', 'Shortcut', 'MultiSelect', 'MultiEdit']);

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
    let home = null; // (a bud is out: call this when the job's done)
    if (name === 'App' && (input.mode || 'launch') === 'launch' && input.name) {
      home = await this.tasks.visitIcon(input.name);
    } else if (name === 'Shortcut' && CLOSE.test(String(input.shortcut || ''))) {
      home = await this.tasks.visitClose(); // (closing the window in front: its close button)
    } else if (POINTED.has(name)) {
      const at = await this._where(input, signal);
      if (at && !(signal && signal.aborted)) home = await this.tasks.visitPoint(at[0], at[1]);
    }
    let ok = false;
    try {
      const result = await this.mcp.call(name, input, signal);
      ok = result.ok;
      if (!home && ACTS.has(name)) this._send({ act: name });
      return result;
    } finally {
      if (home) home(ok);
    }
  }

  /**
   * Where a tool acts: [x, y] in physical screen pixels, or null (where the
   * cursor is, or we can't tell). For an element's label, Windows-MCP says
   * where that is when asked to hover over it (a Click with no clicks): the
   * cursor goes there, which is where it's about to click anyway.
   */
  async _where(input, signal) {
    const loc = point(input.loc);
    if (loc) return loc;
    if (input.label === undefined || input.label === null) return null;
    try {
      const hover = await this.mcp.call('Click', { label: input.label, clicks: 0 }, signal);
      if (!hover.ok) return null;
      const text = hover.content.map((c) => c.text || '').join(' ');
      return point(/\((-?\d+)\s*,\s*(-?\d+)\)/.exec(text)?.slice(1));
    } catch {
      return null;
    }
  }

  /** Claude's reply is over: Jell-E is itself again (and goes back to its spot). */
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

module.exports = { Hands };
