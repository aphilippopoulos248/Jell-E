/*
 * Jell-E using the computer (main process): runs Claude's tool calls
 * (desktop/chat.js) on Windows-MCP (desktop/windows-mcp.js) and puts on the
 * show while it does.
 *
 * While Claude is at work (from its first tool call to the end of its reply):
 *   - before pressing a button (any click, typing into a field, scrolling or
 *     moving the mouse somewhere), Jell-E goes over to it and a bud of it
 *     hops onto the button; then the button is pressed and the bud comes
 *     home (desktop/tasks.js; the page: js/main.js, js/sim/buds.js). Typing,
 *     the bud follows the text, hopping along after each character as it's
 *     typed (_type, Tasks#followTyping). Opening an app does the same at the app's desktop
 *     icon, if you can see it, and closing a window with Alt+F4 at the
 *     window's close button. If that's on another screen, Jell-E travels
 *     over there first. Pressing other keys (shortcuts) just gives Jell-E a
 *     little squish ('jelle:agent');
 *   - reading a web page (Scrape), a bud goes over to the page in front and
 *     turns into a magnifying glass, gliding along its lines as Jell-E reads
 *     (Tasks#visitRead): for a few seconds at least, more for a long page,
 *     so you see it read rather than the page vanishing into it at once;
 *   - several things at once (one reply's tool calls): all the buds go out
 *     together, and each thing happens as soon as its bud is there (runAll);
 *   - the user's mouse is theirs: unless they've said Jell-E may use it
 *     (desktop/mouse.js), the button is pressed, the text typed and the
 *     page scrolled without it (desktop/touch.js), and their cursor
 *     doesn't move. Once they've said so, Windows-MCP does it with real
 *     mouse clicks;
 *   - Jell-E can't be clicked, so it never catches a click meant for an app;
 *   - Jell-E's windows are left out of screenshots, so they never hide what
 *     Claude needs to see (or confuse it).
 *
 * Stop it at any time with Alt+Shift+J or the tray menu (desktop/main.js),
 * or by saying something else.
 */
'use strict';

const { MOUSE_TOOLS } = require('./touch');
const { point, sleep, toolResult: result, sendTo } = require('./util');

// Tools that act at a point on the screen (`loc`: [x, y], or the `label` of
// an element in the latest Snapshot): a bud goes and sits there first...
const POINTED = new Set(['Click', 'Type', 'Scroll', 'Move']);
// ...and for the ones that type, it follows the text as it's typed.
const TYPING = new Set(['Type']);
// Windows-MCP pastes this many characters or more in one go (and types fewer
// a key at a time, 40 ms apart), so a bud couldn't follow them: they're typed
// in shorter bits instead (see _type).
const PASTE_AT = 20;
// Shortcuts that close the window in front: a bud goes to its close button.
const CLOSE = /^\s*alt\s*\+\s*f4\s*$/i;
// Tools that read a page: a bud goes and reads it with a magnifying glass.
const READING = new Set(['Scrape']);
const READ_TIME = 6;       // seconds it reads a page for, at least...
const READ_MORE = 5;       // ...plus up to this many more for a long one...
const READ_CHARS = 1500;   // ...one more for each this many characters of it
// Tools that do something (click, type, press keys): without a bud, Jell-E squishes.
const ACTS = new Set(['Click', 'Type', 'Scroll', 'Move', 'Shortcut', 'MultiSelect', 'MultiEdit']);

// Apps open in the background (see _launch); anything else on the screen
// waits for them first, but no longer than this (ms).
const LAUNCH_WAIT = 12000;

const launching = (call) => call.name === 'App' && (call.input.mode || 'launch') === 'launch' && !!call.input.name;
const closing = (call) => call.name === 'Shortcut' && CLOSE.test(String(call.input.shortcut || ''));
const stopped = (signal) => !!(signal && signal.aborted);
const aborted = (signal) => new Promise((resolve) => signal && signal.addEventListener('abort', resolve, { once: true }));

class Hands {
  /**
   * `mcp` is the WindowsMcp, `tasks` the Tasks (buds on the desktop),
   * `windows` Jell-E's own windows: the pet's first, then the chat box.
   * `mouse` (a Mouse) says whether it may use the user's mouse; while it
   * may not, `touch` (a Touch) does what needs one.
   */
  constructor(mcp, tasks, windows, { mouse, touch }) {
    this.mcp = mcp;
    this.tasks = tasks;
    this.mouse = mouse;
    this.touch = touch;
    this.windows = windows;
    this.pet = windows[0];
    this.working = false;
    this.launches = new Set(); // apps still opening in the background (_launch)
    this.news = [];            // how those went, for Claude's next results
  }

  /** Starts Windows-MCP ahead of time. */
  warm() {
    this.mcp.warm();
  }

  /**
   * The tools for Claude ([] if Windows-MCP isn't available: see `problem`),
   * waiting up to `wait` ms for it to start (or the usual while, if not given).
   */
  tools(wait) {
    return this.mcp.tools(wait);
  }

  /** Why Jell-E can't use the computer right now, or null. */
  get problem() {
    return this.mcp.problem;
  }

  /**
   * Runs the tool calls from one of Claude's replies ([{ name, input }]) and
   * resolves with { ok, content } (tool_result content) for each, in order.
   * `own` has Jell-E's own tools (Morph, Go: see desktop/main.js) by name,
   * each a function of the call's input that resolves the same way.
   *
   * Things on the screen happen one at a time and in order: there's one
   * mouse and one keyboard. But Jell-E doesn't wait for one to be finished
   * before getting the next ones going: it splits off buds for all of them
   * at once, and each goes ahead the moment its bud has landed (and the one
   * before it is done). Apps open in the background (_launch), side by side
   * with each other, even ones asked for in later replies; anything else on
   * the screen waits for them first, since a window popping up takes the
   * keyboard and mouse.
   */
  async runAll(calls, signal, own = {}) {
    const mine = (call) => !!own[call.name];
    if (calls.some((call) => !mine(call))) this._begin();

    // Where each one acts. (One at a time: finding where a label is moves the mouse.)
    const spots = [];
    for (const call of calls) {
      spots.push(!mine(call) && POINTED.has(call.name) && !stopped(signal) ? await this._where(call.input, signal) : null);
    }

    // All the buds set off now: one for each app being opened, and one for
    // each place it acts (clicking into a search box and typing there share
    // one, which covers the box for both). An Alt+F4's waits for its turn, to
    // see which window is in front by then.
    const visits = calls.map(() => null);
    calls.forEach((call, k) => {
      if (visits[k] || stopped(signal)) return;
      if (launching(call)) {
        visits[k] = { home: this.tasks.visitIcon(call.input.name) };
        return;
      }
      if (READING.has(call.name)) {
        visits[k] = { home: this._settle().then(() => this.tasks.visitRead()) }; // (the page that's in front once apps are open)
        return;
      }
      const at = spots[k];
      if (!at) return;
      const group = [];
      for (let j = k; j < calls.length; j++) {
        if (spots[j] && Math.abs(spots[j][0] - at[0]) <= 8 && Math.abs(spots[j][1] - at[1]) <= 8) group.push(j);
      }
      const typing = group.some((j) => TYPING.has(calls[j].name));
      const home = sharedHome(this.tasks.visitPoint(at[0], at[1], { typing }), group.length);
      for (const j of group) visits[j] = { home };
    });

    const outcomes = new Array(calls.length).fill(null);
    for (let i = 0; i < calls.length && !stopped(signal);) {
      let j = i + 1;
      if (launching(calls[i])) while (j < calls.length && launching(calls[j])) j++; // (these open side by side)
      const batch = [];
      for (let k = i; k < j; k++) {
        const call = calls[k];
        batch.push((async () => {
          if (mine(call)) {
            outcomes[k] = await this._own(own[call.name], call.input);
          } else if (launching(call)) {
            outcomes[k] = await this._launch(call, visits[k], signal);
          } else {
            await this._settle(); // (apps still opening first)
            const visit = visits[k] || (closing(call) ? { home: this.tasks.visitClose() } : null);
            outcomes[k] = await this._do(call, visit, signal);
          }
        })());
      }
      await Promise.all(batch);
      i = j;
    }

    // (Any that didn't happen: stopped. Their buds come home.)
    for (let k = 0; k < calls.length; k++) {
      if (outcomes[k]) continue;
      outcomes[k] = result(false, 'Not done: stopped.');
      if (visits[k]) visits[k].home.then((home) => home && home(false), () => {});
    }

    // Apps that have finished opening since Claude last heard: it hears now.
    if (this.news.length && outcomes.length) {
      const last = outcomes[outcomes.length - 1];
      const blocks = typeof last.content === 'string' ? [{ type: 'text', text: last.content }] : last.content;
      outcomes[outcomes.length - 1] = { ...last, content: [...blocks, { type: 'text', text: `Meanwhile: ${this.news.join(' ')}` }] };
      this.news = [];
    }
    return outcomes;
  }

  /**
   * Opens an app (an App launch) once its bud has landed on the icon, but
   * doesn't wait for it to finish opening, which can take a while: Claude
   * can get on with other things meanwhile. The bud stays on the icon till
   * the app is up, and Claude hears how it went with its next results.
   */
  async _launch(call, visit, signal) {
    const home = visit ? await visit.home.catch(() => null) : null;
    if (stopped(signal)) {
      if (home) home(false);
      return result(false, 'Not done: stopped.');
    }
    const name = call.input.name;
    const opening = this.mcp.call('App', call.input, signal)
      .catch((err) => result(false, `Failed: ${err.message}`))
      .then((outcome) => {
        if (home) home(outcome.ok);
        const said = outcome.content.map((c) => c.text || '').join(' ').trim();
        if (this.working) this.news.push(said || `${name} ${outcome.ok ? 'opened' : "didn't open"}.`);
      });
    this.launches.add(opening);
    opening.finally(() => this.launches.delete(opening));
    return result(true,
      `Opening ${name}: it's starting up now, which can take a few seconds. You can get on with other things meanwhile ` +
      '(anything you do on the screen waits for it to finish opening first), and you\'ll hear when it\'s open.');
  }

  /** Waits for apps still opening (_launch): a window popping up would take the keyboard and mouse from what's next. */
  async _settle() {
    if (!this.launches.size) return;
    await Promise.race([Promise.all([...this.launches]), sleep(LAUNCH_WAIT)]);
  }

  /** Does one call on the screen, once its bud (`visit`: { home }, see runAll) has landed. */
  async _do(call, visit, signal) {
    let home = null;
    let ok = false;
    try {
      home = visit ? await visit.home.catch(() => null) : null;
      if (stopped(signal)) return result(false, 'Not done: stopped.');
      // Their mouse is theirs: unless they've said it may use it, Jell-E
      // presses, types and scrolls by itself (desktop/touch.js).
      const byTouch = MOUSE_TOOLS.has(call.name) && !this.mouse.allowed;
      let outcome;
      if (TYPING.has(call.name)) {
        const stopFollowing = await this.tasks.followTyping(home); // (the bud follows the text as it goes in)
        try {
          outcome = byTouch
            ? await this.touch.call(call.name, call.input, signal)
            : await this._type(call.input, home && home.field, signal);
        } finally {
          await stopFollowing();
        }
      } else if (byTouch) {
        outcome = await this.touch.call(call.name, call.input, signal);
      } else if (READING.has(call.name) && home) {
        outcome = await this._read(call, signal);
      } else {
        outcome = await this.mcp.call(call.name, call.input, signal);
      }
      ok = outcome.ok;
      if (!home && ACTS.has(call.name)) this._send({ act: call.name });
      return outcome;
    } catch (err) {
      return result(false, `Failed: ${err.message}`);
    } finally {
      if (home) home(ok);
    }
  }

  /**
   * Types (a Type call). Windows-MCP pastes long text in one go, so in a
   * one-line text field (`field`, from Tasks#visitPoint) it goes in in
   * shorter bits instead, a key at a time, for the bud to follow. (Only
   * where that's sure to add on at the end: the field was empty, or is
   * cleared first, or it types at the end anyway.)
   */
  async _type(input, field, signal) {
    const text = String(input.text ?? '');
    const atEnd = input.clear === true || String(input.clear).toLowerCase() === 'true' ||
      input.caret_position === 'end' || (field && field.length === 0);
    if (!field || !field.singleLine || !atEnd || text.length < PASTE_AT || /[\n\t{}]/.test(text)) {
      return this.mcp.call('Type', input, signal);
    }
    const pieces = bits(text);
    for (let i = 0; i < pieces.length; i++) {
      const first = i === 0;
      const last = i === pieces.length - 1;
      const outcome = await this.mcp.call('Type', {
        ...input,
        text: pieces[i],
        clear: first ? input.clear : false,
        caret_position: first ? input.caret_position : 'end',
        press_enter: last ? input.press_enter : false,
      }, signal);
      if (!outcome.ok) return outcome;
    }
    return result(true, `Typed ${text}.`);
  }

  /**
   * Reads a page (Scrape) while the magnifying glass glides along its lines:
   * for READ_TIME seconds at least, more for a long page, so there's time
   * to see it read.
   */
  async _read(call, signal) {
    const started = Date.now();
    const outcome = await this.mcp.call(call.name, call.input, signal);
    const chars = outcome.content.reduce((n, c) => n + (c.text ? c.text.length : 0), 0);
    const time = READ_TIME + Math.min(READ_MORE, chars / READ_CHARS);
    const left = started + time * 1000 - Date.now();
    if (left > 0 && !stopped(signal)) await Promise.race([sleep(left), aborted(signal)]);
    return outcome;
  }

  async _own(run, input) {
    try {
      return await run(input);
    } catch (err) {
      return result(false, `Failed: ${err.message}`);
    }
  }

  /**
   * Where a tool acts: [x, y] in physical screen pixels, or null (where the
   * cursor is, or we can't tell). For an element's label, Windows-MCP says
   * where that is when asked to hover over it (a Click with no clicks): the
   * cursor goes there, which is where it's about to click anyway. (So only
   * if it may use the mouse: otherwise a label can't be found.)
   */
  async _where(input, signal) {
    const loc = point(input.loc);
    if (loc) return loc;
    if (input.label === undefined || input.label === null || !this.mouse.allowed) return null;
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
    this.news = []; // (apps still opening open anyway; their buds come home when they're up)
    this._protect(false);
    this._send({ active: false });
  }

  _begin() {
    if (this.working) return;
    this.working = true;
    this._protect(true);
    if (!this.pet.isDestroyed()) this.pet.setIgnoreMouseEvents(true); // (see 'jelle:clickable' in main.js)
    this._send({ active: true });
  }

  /** Leaves Jell-E's windows out of screenshots (or puts them back). */
  _protect(on) {
    for (const w of this.windows) {
      if (!w.isDestroyed()) w.setContentProtection(on);
    }
  }

  /** Tells the page what it's up to ('jelle:agent': see onAgent in desktop/preload.js). */
  _send(state) {
    sendTo(this.pet, 'jelle:agent', state);
  }
}

/**
 * A bud shared by `users` calls: `home` is the promise of the function that
 * brings it home (from Tasks#visitPoint); each call calls the one this
 * resolves with when it's done, and the bud goes home after the last.
 */
function sharedHome(home, users) {
  let left = users;
  let allOk = true;
  return home.then((goHome) => goHome && Object.assign((ok) => {
    allOk = allOk && !!ok;
    if (--left === 0) goHome(allOk);
  }, goHome)); // (and what else it says: which bud, the text field)
}

/**
 * Text split into bits shorter than Windows-MCP's PASTE_AT characters (at
 * spaces where it can), so each bit is typed a key at a time.
 */
function bits(text) {
  const out = [];
  let rest = text;
  while (rest.length >= PASTE_AT) {
    let cut = rest.lastIndexOf(' ', PASTE_AT - 2) + 1; // (the space goes with the bit before it)
    if (cut < PASTE_AT / 2) cut = PASTE_AT - 1;
    out.push(rest.slice(0, cut));
    rest = rest.slice(cut);
  }
  if (rest) out.push(rest);
  return out;
}

module.exports = { Hands };
