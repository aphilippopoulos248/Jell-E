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
 *   - Typing: the helper gives the text field the keyboard ('focus'; or,
 *     where an app won't take it that way, its finger taps into the field),
 *     and then the text goes in as real key presses, a key at a time at a
 *     pace you can watch (desktop/keys.js; or, if that can't start, by way
 *     of Windows-MCP's Shortcut tool, see keysFor). So it works in every
 *     kind of text box, as typing does.
 *   - Scrolling: the helper scrolls what's at that point ('scroll').
 *
 * What can't be done that way (a right click, a double click or a click on
 * something that isn't really a button, a drag) Jell-E does with a finger
 * of its own: a touch on the screen, as if from a touchscreen
 * (JelleFinger in desktop/desktop-helper.ps1, 'finger'). Windows has one
 * mouse pointer, but a touch is another pointer altogether, so the user's
 * mouse stays theirs the whole time and Jell-E never has to ask for it. The
 * one thing a finger can't do is hover: then the answer says so, and Claude
 * tries another way.
 *
 * Everything is in physical screen pixels, like Windows-MCP's coordinates.
 */
'use strict';

const { screen } = require('electron');
const { clamp, point, sleep, toolResult: result } = require('./util');

// Windows-MCP's tools that use the mouse: the ones done here instead.
const MOUSE_TOOLS = new Set(['Click', 'Type', 'Scroll', 'Move', 'MultiSelect', 'MultiEdit']);

// Typing goes at a pace you can watch, so you see Jell-E type rather than
// the text appearing at once: short text (a search) about 10 keys a second,
// longer text (a note, a summary) about 20. (Any faster, and Windows 11's
// Notepad starts losing letters, more so the longer its text gets.) It
// goes to the keyboard (desktop/keys.js) a few keys at a time, so it can be
// stopped in between.
const PACE = [[60, 0.1, 4], [Infinity, 0.05, 12]]; // [up to this many characters, seconds between keys, keys per bit]
// ...and if that keyboard can't start, by way of Shortcut: a few keys per
// call, each call ending with a half-second wait of Windows-MCP's.
const KEYS_A_GO = [[60, 4], [400, 10], [Infinity, 16]]; // [up to this many characters, keys per call]
const PASTE_OVER = 3000; // longer text than this is pasted in instead
const TAP_SETTLES = 250; // ms for a tap into a text field to put the keyboard there
const WHEEL = 100;      // CSS px one turn of the mouse wheel scrolls

const OTHER_WAY = "Try another way (you can press buttons, links, tabs, check boxes and list items, click, double-click, right-click and drag with your own finger, type into text fields, scroll, and press keys with Shortcut). Don't ask the user for their mouse: it's theirs, and you don't need it.";
const cant = (what) => result(false, `Not done: ${what}. ${OTHER_WAY}`);
const needsLoc = () => result(false, "Not done: say where with loc ([x, y]: the element's coordinates from the Snapshot's UI Tree) rather than a label.");
const FINGER = "with your own finger (a touch on the screen); the user's mouse stayed where they have it";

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
  /**
   * `helper` is the DesktopHelper (it presses and scrolls); `mcp` the
   * WindowsMcp (it presses keys); `keys` the Keys (it types text at a pace
   * apps can keep up with: desktop/keys.js).
   */
  constructor(helper, mcp, keys = null) {
    this.helper = helper;
    this.mcp = mcp;
    this.keys = keys;
    this.over = null; // where its finger was last put (a Move, or a click), to drag from: [x, y]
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
      case 'Move': return this._move(input);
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
    this.over = [x, y];
    if (clicks === 0) return cant(`hovering over what's ${where}: a finger can't hover (the keyboard can often show the same thing: Shortcut "tab" to it)`);
    // A right click: its finger presses and holds there, which is a touch's right click.
    if (button === 'right') return this._finger('right', x, y, `Right-clicked ${where}`);
    if (button !== 'left') return cant(`a ${button} click ${where}`);
    if (!(clicks === 1 || clicks === 2)) return cant(`clicking ${clicks} times ${where}`);

    // A button, a link, a list item: asked to press itself. Anything else:
    // its finger taps it. (Adding to what's picked is only done the first way.)
    const answer = await this._ask('press', { x, y, how: how || (clicks === 2 ? 'open' : 'click') });
    const p = answer && answer.pressed;
    if (!p || !p.did) {
      if (how === 'add') return cant(`${p ? thing(p) : "what's"} ${where} can't be added to what's picked`);
      return this._finger(clicks === 2 ? 'double' : 'click', x, y, `${clicks === 2 ? 'Double-clicked' : 'Clicked'} ${p ? `${thing(p)} ` : ''}${where}`);
    }
    if (p.error) return result(false, `Failed: ${thing(p)} ${where} wouldn't be pressed (${squash(p.error)}). It may be switched off.`);
    return result(true, `${done(p, where)}, without the mouse.${p.slow ? " (It hasn't finished yet: it may have opened a dialog.)" : ''}`);
  }

  /**
   * Windows-MCP's Move: putting the pointer somewhere, or (drag) dragging
   * from where it was last put (or last clicked) to there. Jell-E's finger
   * can't hover, so being put somewhere only matters to a drag after it.
   */
  async _move(input) {
    const at = point(input.loc);
    if (!at) return needsLoc();
    const [x, y] = at;
    if (!yes(input.drag)) {
      this.over = [x, y];
      return result(true, `Your finger is over (${x},${y}), ready to drag from there (Move with drag). Nothing is touched yet, and nothing hovers: a finger can't hover.`);
    }
    if (!this.over) return cant('dragging: first say where from, with a Move there (no drag), then Move with drag to where it goes');
    const [fx, fy] = this.over;
    this.over = [x, y];
    return this._finger('drag', fx, fy, `Dragged from (${fx},${fy}) to (${x},${y})`, x, y);
  }

  /** Its own finger does it: a tap, two, a press and hold, or a drag ('finger' in desktop/desktop-helper.ps1). */
  async _finger(how, x, y, did, x2 = 0, y2 = 0) {
    const answer = await this._ask('finger', { how, x, y, x2, y2 });
    const f = answer && answer.finger;
    if (!f) return result(false, "Failed: your finger didn't answer. Try another way (the keyboard, with Shortcut).");
    if (f.error) return result(false, `Failed: your finger couldn't do that (${squash(f.error)}). Try another way (the keyboard, with Shortcut).`);
    return result(true, `${did} ${FINGER}.`);
  }

  async _type(input, signal) {
    const at = point(input.loc);
    if (!at) return needsLoc();
    const [x, y] = at;
    const where = `at (${x},${y})`;
    const text = String(input.text ?? '');

    // The text field there gets the keyboard, as a click into it would give it.
    const watching = await this._ask('watch', { x, y });
    if (!watching || !watching.caret) return cant(`there's nothing ${where} that can be typed into (a click there first may put the keyboard in it; then type with Shortcut)`);
    // Where what's there is a text field itself, it's asked to take the
    // keyboard. Where it isn't (the field is inside something UI Automation
    // only sees the whole of: a slide in PowerPoint, Spotify's window), or
    // won't take it that way, its finger taps there instead, as a click
    // would: that puts the text cursor right there, in the box that's there.
    const found = await this._ask('element', { x, y });
    const el = found && found.element;
    const field = !!el && ['edit', 'combo', 'document'].includes(el.kind);
    const given = field ? await this._ask('focus', {}) : null;
    if (!given || !given.field || !given.field.focused) {
      const tapped = await this._tapInto(x, y);
      if (!tapped) return result(false, `Not done: the text field ${where} couldn't be given the keyboard. If its window isn't in front, bring it there (App with mode "switch") and try again.`);
    }

    // Then keys: what a click and typing there would have pressed.
    const first = [];
    if (yes(input.clear)) first.push('ctrl', 'a', 'back');
    else if (input.caret_position === 'start') first.push('home');
    else if (input.caret_position === 'end') first.push('end');
    const typed = typable(text) && this.keys ? await this._typeOut(first, text, signal) : null;
    if (typed && !typed.ok) return typed;
    if (typed) {
      // (typed)
    } else if (typable(text)) {
      const keys = [...first, ...keysFor(text)];
      const perCall = KEYS_A_GO.find(([upTo]) => text.length <= upTo)[1];
      for (let i = 0; i < keys.length || i === 0; i += perCall) {
        if (stopped(signal)) return result(false, 'Not done: stopped.');
        const bit = keys.slice(i, i + perCall);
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
      return cant(`nothing at (${x},${y}) can be scrolled ${sideways ? 'sideways' : 'up and down'} (keys may do it: Shortcut "pagedown", "pageup", "down", "up", "end", "home")`);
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

  /**
   * Types text with the keyboard (desktop/keys.js), a few keys at a time, at
   * PACE, after pressing `first` (with Shortcut). Resolves with null if the
   * keyboard can't be used (then it's typed by way of Shortcut instead).
   */
  async _typeOut(first, text, signal) {
    const [, interval, per] = PACE.find(([upTo]) => text.length <= upTo);
    const chars = [...text].filter((c) => c !== '\r');
    let i = 0;
    try {
      await this.keys.type('', interval); // (started, before anything's pressed)
      if (first.length) {
        const pressed = await this._keys(first, signal);
        if (!pressed.ok) return pressed;
      }
      for (; i < chars.length; i += per) {
        if (stopped(signal)) return result(false, 'Not done: stopped.');
        await this.keys.type(chars.slice(i, i + per).join(''), interval);
      }
      return result(true, 'typed');
    } catch (err) {
      if (i === 0) {
        console.warn('Jell-E keyboard:', err.message);
        return null;
      }
      return result(false, `Failed: the typing stopped part way (${err.message}).`);
    }
  }

  /**
   * Its finger taps at (x, y), to put the text cursor there. True if it
   * did, and the window there is the one in front (where the keys will go).
   */
  async _tapInto(x, y) {
    const tap = await this._ask('finger', { how: 'click', x, y, x2: 0, y2: 0 });
    const f = tap && tap.finger;
    if (!f || f.error) return false;
    await sleep(TAP_SETTLES);
    const front = await this._ask('active', {});
    const w = front && front.window;
    return !!w && x >= w.x && y >= w.y && x < w.x + w.w && y < w.y + w.h;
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
