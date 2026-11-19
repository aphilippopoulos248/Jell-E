/*
 * Jell-E's own touch (main process): clicking, typing and scrolling without
 * the user's mouse. Windows-MCP's Click, Type and Scroll move the real
 * cursor, and the user's mouse is theirs (desktop/mouse.js), so unless they
 * have said Jell-E may use it, those calls come here instead of going to
 * Windows-MCP (desktop/hands.js decides, call by call).
 *
 *   - A click: the desktop helper presses what's at that point through UI
 *     Automation (desktop/desktop-helper.ps1, 'press'): it asks the app to
 *     press its button, tick its box or pick its list item, the way a screen
 *     reader does for someone who can't use a mouse. The cursor doesn't move.
 *   - Typing: the helper gives the text field the keyboard ('focus'), and
 *     then the text goes in as real key presses, by way of Windows-MCP's
 *     Shortcut tool (see keysFor). So it works in every kind of text box,
 *     as typing does.
 *   - Scrolling: the helper scrolls what's at that point ('scroll').
 *
 * What can't be done this way (a right click, a drag, hovering, something
 * that isn't really a button) is not done: the answer says it needs the
 * user's mouse, and Claude tries another way or asks them.
 *
 * Everything is in physical screen pixels, like Windows-MCP's coordinates.
 */
'use strict';

const { screen } = require('electron');
const { clamp, point, sleep, toolResult: result } = require('./util');

// Windows-MCP's tools that use the mouse: the ones done here instead.
const MOUSE_TOOLS = new Set(['Click', 'Type', 'Scroll', 'Move', 'MultiSelect', 'MultiEdit']);

const KEYS_A_GO = 30;  // characters typed per Shortcut call (each call ends with a half-second wait of Windows-MCP's)
const PASTE_OVER = 150; // longer text than this is pasted in instead, as Windows-MCP does itself
const WHEEL = 100;      // CSS px one turn of the mouse wheel scrolls

const ASK = "That needs the user's mouse, and they haven't said you may use it. Try another way without it (you can press buttons, links, tabs, check boxes and list items, type into text fields, scroll, and press keys with Shortcut), or ask them whether you may use their mouse, and call Mouse once they've said yes.";
const needsMouse = (what) => result(false, `Not done: ${what}. ${ASK}`);
const needsLoc = () => result(false, "Not done: without the user's mouse, say where with loc ([x, y]: the element's coordinates from the Snapshot's UI Tree) rather than a label.");

const stopped = (signal) => !!(signal && signal.aborted);
const yes = (v) => v === true || String(v).toLowerCase() === 'true';
const squash = (s) => String(s).replace(/\s+/g, ' ').trim();

/** What was pressed, in words: the button "Search". */
const thing = (p) => `the ${p.kind || 'thing'}${p.name ? ` "${p.name}"` : ''}`;

/** What pressing it came to, in words (see 'press' in desktop/desktop-helper.ps1). */
function done(p, where) {
  const what = `${thing(p)} ${where}`;
  switch (p.did) {
    case 'toggle': return `Switched ${what}`;
    case 'select': return `Picked ${what}`;
    case 'add': return `Added ${what} to what's picked (or took it out, if it was)`;
    case 'expand': return `Opened ${what}`;
    case 'collapse': return `Closed ${what}`;
    case 'focus': return `Put the keyboard in ${what}`;
    default: return `Pressed ${what}`;
  }
}

/**
 * Text as keys for Windows-MCP's Shortcut tool, which presses the keys it's
 * given with + between them. A key longer than one character goes to its key
 * sender in braces, and there "{x 1}" means: type the character x, once. So
 * every character goes as "x 1", which types it as it is, whatever it is.
 * (Space, + and the control characters go by their key names; Shortcut
 * splits on + and trims spaces.)
 */
function keysFor(text) {
  const keys = [];
  for (const c of text) {
    if (c === '\r') continue;
    if (c === '\n') keys.push('enter');
    else if (c === '\t') keys.push('tab');
    else if (c === '+') keys.push('add');
    else if (/\s/.test(c)) keys.push('space');
    else keys.push(`${c} 1`);
  }
  return keys;
}

/** Can this text go in as keys? (Not emoji and the like: the key sender types one 16-bit character at a time.) */
const typable = (text) => text.length <= PASTE_OVER && ![...text].some((c) => c.codePointAt(0) > 0xffff);

class Touch {
  /** `helper` is the DesktopHelper (it presses and scrolls); `mcp` the WindowsMcp (it presses keys). */
  constructor(helper, mcp) {
    this.helper = helper;
    this.mcp = mcp;
  }

  /**
   * Does one of Windows-MCP's mouse tools (MOUSE_TOOLS) without the mouse.
   * Resolves with { ok, content } (tool_result content), as WindowsMcp#call does.
   */
  async call(name, input, signal) {
    switch (name) {
      case 'Click': return this._click(input, signal);
      case 'Type': return this._type(input, signal);
      case 'Scroll': return this._scroll(input, signal);
      case 'MultiSelect': return this._each(input, signal, (loc) => this._click({ loc }, signal, yes(input.press_ctrl ?? true) ? 'add' : 'click'));
      case 'MultiEdit': return this._each(input, signal, ([x, y, text]) => this._type({ loc: [x, y], text, clear: true }, signal));
      case 'Move': return needsMouse(yes(input.drag) ? 'dragging something' : 'moving the mouse pointer');
      default: return result(false, `Failed: ${name} isn't something done without the mouse.`);
    }
  }

  async _click(input, _signal, how = null) {
    const at = point(input.loc);
    if (!at) return needsLoc();
    const [x, y] = at;
    const where = `at (${x},${y})`;
    const button = input.button || 'left';
    const clicks = input.clicks === undefined || input.clicks === null ? 1 : Number(input.clicks);
    if (button !== 'left') {
      return needsMouse(`a ${button} click ${where}` + (button === 'right' ? ' (for its menu you could pick the thing with a click, then press Shortcut "shift+f10")' : ''));
    }
    if (clicks === 0) return needsMouse(`hovering over what's ${where}`);
    if (!(clicks === 1 || clicks === 2)) return needsMouse(`clicking ${clicks} times ${where}`);

    const answer = await this._ask('press', { x, y, how: how || (clicks === 2 ? 'open' : 'click') });
    const p = answer && answer.pressed;
    if (!p) return needsMouse(`what's ${where} doesn't say what it is, so it can't be pressed without the mouse`);
    if (!p.did) return needsMouse(`${thing(p)} ${where} can't be ${clicks === 2 ? 'opened' : 'pressed'} without the mouse`);
    if (p.error) return result(false, `Failed: ${thing(p)} ${where} wouldn't be pressed (${squash(p.error)}). It may be switched off.`);
    return result(true, `${done(p, where)}, without the mouse.${p.slow ? " (It hasn't finished yet: it may have opened a dialog.)" : ''}`);
  }

  async _type(input, signal) {
    const at = point(input.loc);
    if (!at) return needsLoc();
    const [x, y] = at;
    const where = `at (${x},${y})`;
    const text = String(input.text ?? '');

    // The text field there gets the keyboard, as a click into it would give it.
    const watching = await this._ask('watch', { x, y });
    if (!watching || !watching.caret) return needsMouse(`there's nothing ${where} that can be typed into without the mouse`);
    const given = await this._ask('focus', {});
    if (!given || !given.field || !given.field.focused) {
      return result(false, `Not done: the text field ${where} couldn't be given the keyboard without the mouse. If its window isn't in front, bring it there (App with mode "switch") and try again, or ask the user whether you may use their mouse.`);
    }

    // Then keys: what a click and typing there would have pressed.
    const first = [];
    if (yes(input.clear)) first.push('ctrl', 'a', 'back');
    else if (input.caret_position === 'start') first.push('home');
    else if (input.caret_position === 'end') first.push('end');
    if (typable(text)) {
      const keys = [...first, ...keysFor(text)];
      for (let i = 0; i < keys.length || i === 0; i += KEYS_A_GO) {
        if (stopped(signal)) return result(false, 'Not done: stopped.');
        const bit = keys.slice(i, i + KEYS_A_GO);
        if (!bit.length) break;
        const pressed = await this._keys(bit, signal);
        if (!pressed.ok) return pressed;
      }
    } else {
      if (first.length) {
        const pressed = await this._keys(first, signal);
        if (!pressed.ok) return pressed;
      }
      const pasted = await this._paste(text, signal);
      if (!pasted.ok) return pasted;
    }

    // Did it go in? (Where the field says what's in it: a password field doesn't.)
    let note = '';
    const now = await this._ask('focus', { give: false });
    const reads = now && now.field && typeof now.field.value === 'string' ? squash(now.field.value) : '';
    if (text.trim() && reads && !reads.includes(squash(text))) {
      note = ` (The field now reads "${reads.slice(-120)}": check that's what you meant.)`;
    }
    if (yes(input.press_enter)) {
      const pressed = await this._keys(['enter'], signal);
      if (!pressed.ok) return pressed;
    }
    return result(true, `Typed ${text} ${where}, without the mouse.${note}`);
  }

  async _scroll(input, _signal) {
    let at = point(input.loc);
    if (!at && input.label !== undefined && input.label !== null) return needsLoc();
    if (!at) {
      // (nowhere said: the middle of the window in front, where Windows-MCP would use wherever the mouse is)
      const answer = await this._ask('active', {});
      const w = answer && answer.window;
      if (!w) return needsLoc();
      at = [Math.round(w.x + w.w / 2), Math.round(w.y + w.h / 2)];
    }
    const [x, y] = at;
    const sideways = input.type === 'horizontal';
    const direction = input.direction || (sideways ? 'right' : 'down');
    if (sideways ? !['left', 'right'].includes(direction) : !['up', 'down'].includes(direction)) {
      return result(false, sideways ? 'Invalid direction. Use "left" or "right".' : 'Invalid direction. Use "up" or "down".');
    }
    const turns = clamp(Math.round(Number(input.wheel_times) || 1), 1, 50) * (direction === 'up' || direction === 'left' ? -1 : 1);
    const scale = screen.getDisplayNearestPoint(screen.screenToDipPoint({ x, y })).scaleFactor;
    const answer = await this._ask('scroll', { x, y, dx: sideways ? turns : 0, dy: sideways ? 0 : turns, notch: Math.round(WHEEL * scale) });
    const s = answer && answer.scrolled;
    if (!s) {
      return needsMouse(`nothing at (${x},${y}) can be scrolled ${sideways ? 'sideways' : 'up and down'} without the mouse (keys may do it: Shortcut "pagedown", "pageup", "down", "up", "end", "home")`);
    }
    return result(true, `Scrolled ${thing(s)} ${direction} by ${Math.abs(turns)} at (${x},${y}), without the mouse.${s.moved ? '' : " (It didn't move: it's at the end.)"}`);
  }

  /** MultiSelect and MultiEdit: one after the other. (`locs` only: labels need the mouse to find.) */
  async _each(input, signal, one) {
    let locs = input.locs;
    if (typeof locs === 'string') {
      try {
        locs = JSON.parse(locs);
      } catch {
        locs = null;
      }
    }
    if (!Array.isArray(locs) || !locs.length) return needsLoc();
    const said = [];
    for (const loc of locs) {
      if (stopped(signal)) return result(false, `Not done: stopped. ${said.join(' ')}`.trim());
      const outcome = await one(loc);
      said.push(outcome.content.map((c) => c.text || '').join(' '));
      if (!outcome.ok) return result(false, said.join(' '));
    }
    return result(true, said.join(' '));
  }

  /** Presses keys, one after the other (Windows-MCP's Shortcut: see keysFor). */
  async _keys(keys, signal) {
    try {
      const outcome = await this.mcp.call('Shortcut', { shortcut: keys.join('+') }, signal);
      return outcome.ok ? outcome : result(false, `Failed: the keys couldn't be pressed (${outcome.content.map((c) => c.text || '').join(' ').trim() || 'no Shortcut tool?'}).`);
    } catch (err) {
      return result(false, `Failed: the keys couldn't be pressed (${err.message}).`);
    }
  }

  /** Pastes text where the keyboard is, and puts back what was on the clipboard (if that was text). */
  async _paste(text, signal) {
    try {
      const had = await this.mcp.call('Clipboard', { mode: 'get' }, signal);
      const was = had.ok ? /^Clipboard content:\n([\s\S]*)$/.exec(had.content.map((c) => c.text || '').join('')) : null;
      const set = await this.mcp.call('Clipboard', { mode: 'set', text }, signal);
      if (!set.ok) return result(false, "Failed: that's too long (or has characters) to type a key at a time, and it couldn't be put on the clipboard to paste.");
      const pasted = await this._keys(['ctrl', 'v'], signal);
      await sleep(150);
      if (was) await this.mcp.call('Clipboard', { mode: 'set', text: was[1] }, signal);
      return pasted;
    } catch (err) {
      return result(false, `Failed: it couldn't be pasted in (${err.message}).`);
    }
  }

  /** Asks the desktop helper (Jell-E's own windows don't count); resolves with null if it can't answer. */
  async _ask(op, args) {
    try {
      return await this.helper.request(op, { ...args, ignorePid: process.pid });
    } catch (err) {
      console.warn(`Jell-E desktop helper (${op}):`, err.message);
      return null;
    }
  }
}

module.exports = { Touch, MOUSE_TOOLS, keysFor };
