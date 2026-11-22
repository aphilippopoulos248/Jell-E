/*
 * Buds (main process): when Jell-E opens an app (desktop/hands.js), a bud of
 * it goes and sits on the app's desktop icon. And when it presses a button
 * in an app (clicks, types or scrolls somewhere), a bud goes and sits on the
 * button: visitPoint, the same steps but with a picture of the screen. To
 * type, the bud sits just after the text in the field instead, and follows
 * each character as it's typed (followTyping), going by what UI Automation
 * says is in the field. (And visitClose: the close button of the window in
 * front, for Alt+F4; and for an app with no icon on the desktop to go to,
 * its button on the taskbar. And visitRead: reading a web page, the bud goes
 * to the page in front and turns into a magnifying glass, gliding along its
 * lines, with a picture of the page to magnify.) If it's on another screen, Jell-E first travels over
 * there (desktop/screens.js).
 *
 *   1. Find the icon and whether you can see it (no window in front of it),
 *      via the desktop helper (desktop/desktop-helper.js), and take a picture
 *      of the desktop around it, so the bud can show the icon through itself
 *      like a glass bead.
 *   2. Tell the page ('jelle:task' start): Jell-E goes over to the icon, and
 *      splits off a bud that hops onto it and covers it (js/main.js,
 *      js/sim/buds.js).
 *   3. Once it has landed ('jelle:task-arrived'), the app is started.
 *   4. When that's done, tell the page ('jelle:task' done): the bud comes
 *      home and melts back into Jell-E.
 *
 * A bud on the desktop is hidden wherever a window is in front of the
 * desktop, so while buds are out the page is kept up to date with where those
 * windows are ('jelle:covers').
 */
'use strict';

const { ipcMain, nativeImage, screen } = require('electron');
const { clamp, sleep, sendTo } = require('./util');

const ARRIVE_TIMEOUT = 8000; // ms to wait for Jell-E to get there and the bud to land before going ahead anyway
const BACKDROP = 3;          // the picture around an icon or button is this many of them wide
const BUTTON = 28;           // how big a button's bud is (CSS px across; it spreads out a bit wider)
const COVERS_POLL = 200;     // ms between looks at where the windows are, while buds are out
const COVERS_LINGER = 4000;  // ...and for this long after the last one is done (it's on its way home)
const MAX_COVERS = 16;       // (see MAX_HIDE in js/shaders/fullscreen.js)

const FOLLOW_POLL = 40;       // ms between looks at what's been typed so far, while it types (a key goes in every 50 to 100 ms; looking much more often slows some apps down: Notepad then loses keys)
const SINGLE_LINE = 72;       // a text field this tall or less (CSS px) holds one line
// Where UI Automation can't say where the text ends (Spotify, say), the bud
// goes by what it sees instead: a strip of the screen along the field, where
// the new letters show up (see TextWatch).
const SEE_POLL = 90;          // ms between looks at the strip
const SEE_WIDE = 460;         // the strip reaches this far each side of where it types (CSS px)...
const SEE_TALL = 11;          // ...and this far above and below
const SEE_CHANGE = 80;        // a pixel this much different (summed over red, green and blue) has changed
const SEE_GAP = 28;           // changes further apart than this (CSS px) aren't the same bit of text
const READ_MIN = 150;         // a page to read is at least this big each way (physical px)
const READ_TOP = 0.14;        // ...and if UI Automation can't say where it is in its window, it's below this much of the window (the title and tool bars)

/**
 * Where a typing bud sits ({ x, y, size }, physical px), from what's in the
 * text field (the helper's 'watch' / 'caret'): by its last character (the
 * page puts it just past it), or where its text starts if it's empty, or at
 * (px, py) if that's not known (null, if px is null too). `scale` is
 * physical px per CSS px there. (Whether it's known where the text ends is
 * told by the last character's height, `h`: x and y are negative on a screen
 * left of or above the main one.)
 */
function caretSpot(caret, px, py, scale) {
  const size = clamp((caret && caret.h > 0 ? caret.h : 18 * scale) * 1.1, 14 * scale, 34 * scale);
  if (caret && caret.h > 0) return { x: caret.x, y: caret.y, size };
  if (caret && caret.length === 0 && caret.fw > 0 && caret.fh <= SINGLE_LINE * scale) {
    return { x: caret.fx + Math.min(caret.fh * 0.4, 20 * scale), y: caret.fy + caret.fh / 2, size };
  }
  return px === null ? null : { x: px, y: py, size };
}

class Tasks {
  /**
   * `helper` is a DesktopHelper; `win` the pet's window; `crossTo(display,
   * toward)` takes Jell-E over to another screen (desktop/screens.js) and
   * resolves once it's there.
   */
  constructor(helper, win, { crossTo = async () => {} } = {}) {
    this.helper = helper;
    this.win = win;
    this.crossTo = crossTo;
    this.lastId = 0;
    this.landing = new Map(); // task id -> resolve, while its bud is on its way
    this.active = 0;          // buds out on the desktop
    this.coversTimer = null;
    this.coversUntil = 0;
    this.coversSent = '';
    ipcMain.on('jelle:task-arrived', (_event, id) => this.arrived(id)); // a bud has landed
  }

  /**
   * Sends a bud to the desktop icon called `name` (roughly: "chrome" finds
   * "Google Chrome"), if there's one you can see, and resolves once it has
   * landed, with a function to call when the job is done (the bud comes
   * home). No icon to see: the app's button on the taskbar instead, if it's
   * pinned there or running. Resolves with null if there's neither.
   */
  async visitIcon(name) {
    if (!this.win.isVisible()) return null;
    const answer = await this._ask('icon', { names: [name], ignorePid: process.pid });
    const icon = answer && answer.icon;
    if (icon && icon.visible) {
      const target = await this._target(icon.x, icon.y, icon.size, 'capture');
      return target && this._visit({ ...target, onDesktop: true });
    }
    const found = await this._ask('taskbutton', { names: [name] });
    const button = found && found.button;
    if (!button) return null;
    const target = await this._target(button.x, button.y, Math.min(button.w, button.h), 'screen');
    return target && this._visit({ ...target, onDesktop: false });
  }

  /**
   * Sends a bud to the button (or whatever's there) at (x, y), in physical
   * screen pixels like Windows-MCP's, and resolves once it has landed, with
   * a function to call when the job is done. Resolves with null if it can't
   * get there.
   *
   * On a text field (a search bar, say) the bud is clear jelly, so any text
   * in it shows through. About to type there (`typing`): it sits just after
   * the field's text instead, and follows the text as it's typed
   * (followTyping); the function it resolves with then also says how the
   * field is: `field` ({ length, singleLine }).
   */
  async visitPoint(x, y, { typing = false } = {}) {
    if (!this.win.isVisible()) return null;
    const scale = screen.getDisplayNearestPoint(screen.screenToDipPoint({ x, y })).scaleFactor;
    if (typing) {
      const answer = await this._ask('watch', { x, y, ignorePid: process.pid });
      const caret = answer && answer.caret;
      const spot = caretSpot(caret, x, y, scale);
      const target = await this._target(spot.x, spot.y, spot.size, null);
      if (!target) return null;
      const home = await this._visit({ ...target, onDesktop: false, typing: true });
      if (home) {
        home.at = { x, y };
        home.scale = scale;
        home.field = caret && { length: caret.length, singleLine: caret.fh > 0 && caret.fh <= SINGLE_LINE * scale };
      }
      return home;
    }
    const answer = await this._ask('element', { x, y, ignorePid: process.pid });
    const element = answer && answer.element;
    const clear = !!element && (element.kind === 'edit' || element.kind === 'combo');
    const target = await this._target(x, y, BUTTON * scale, clear ? null : 'screen');
    return target && this._visit({ ...target, onDesktop: false, clear });
  }

  /**
   * While it types into the field a typing bud is on (`home`, from
   * visitPoint), the bud follows the text: it hops along to just after each
   * new character as it appears. (It looks for the field afresh first:
   * whatever was clicked before may have changed what's there, or brought
   * its window to the front.) Resolves, once it's watching, with a function
   * to call (and wait for) when the typing is done.
   */
  async followTyping(home) {
    if (!home || !home.bud) return async () => {};
    await this._ask('watch', { x: home.at.x, y: home.at.y, ignorePid: process.pid });
    let on = true;
    let last = '';
    const look = async (asked = null) => {
      const answer = asked || await this._ask('caret', {});
      const caret = answer && answer.caret;
      const spot = caret && caretSpot(caret, null, null, home.scale);
      if (!spot) return; // (it can't tell where the text ends: it stays put)
      const key = `${caret.length}:${Math.round(spot.x)}:${Math.round(spot.y)}`;
      if (key === last) return;
      last = key;
      const at = this._local(spot.x, spot.y);
      if (at) this._send({ type: 'move', id: home.bud, x: at.x, y: at.y });
    };
    // (or, where it can't say, by what it sees: TextWatch)
    const seeing = new TextWatch(this, home.at.x, home.at.y, home.scale);
    let seenAt = 0;
    const lookOrSee = async () => {
      const answer = await this._ask('caret', {});
      const caret = answer && answer.caret;
      if (caret && caretSpot(caret, null, null, home.scale)) return look(answer);
      if (Date.now() - seenAt < SEE_POLL) return;
      seenAt = Date.now();
      const x = await seeing.end();
      const at = x === null ? null : this._local(x, home.at.y);
      if (at) this._send({ type: 'move', id: home.bud, x: at.x, y: at.y });
    };
    const watching = (async () => {
      while (on) {
        await lookOrSee();
        await sleep(FOLLOW_POLL);
      }
    })();
    return async () => {
      on = false;
      await watching;
      await lookOrSee(); // (where it ended up)
    };
  }

  /**
   * Reading (a web page, say): sends a bud to the page in the window in
   * front, where it turns into a magnifying glass and glides along its
   * lines, magnifying them, until the reading's done (js/sim/buds.js). Resolves once it has landed, with a
   * function to call when the reading's done, like visitPoint; null if
   * there's no window in front to read.
   */
  async visitRead() {
    if (!this.win.isVisible()) return null;
    const answer = await this._ask('active', { ignorePid: process.pid });
    const w = answer && answer.window;
    if (!w || w.w < READ_MIN || w.h < READ_MIN) return null;
    // The page in it: the web page itself if UI Automation says where that
    // is, or else the window less its title and tool bars.
    let area = { x: w.x, y: w.y + Math.round(w.h * READ_TOP), w: w.w, h: Math.round(w.h * (1 - READ_TOP)) };
    const found = await this._ask('element', { x: Math.round(w.x + w.w / 2), y: Math.round(w.y + w.h * 0.6), ignorePid: process.pid });
    const e = found && found.element;
    if (e && e.kind === 'document' && e.w >= READ_MIN && e.h >= READ_MIN) area = { x: e.x, y: e.y, w: e.w, h: e.h };
    // (only the part on the screen the window's mostly on)
    const mid = screen.screenToDipPoint({ x: area.x + area.w / 2, y: area.y + area.h / 2 });
    const display = screen.getDisplayNearestPoint(mid);
    const s = screen.dipToScreenRect(null, display.bounds);
    const x0 = Math.max(area.x, s.x);
    const y0 = Math.max(area.y, s.y);
    const x1 = Math.min(area.x + area.w, s.x + s.width);
    const y1 = Math.min(area.y + area.h, s.y + s.height);
    if (x1 - x0 < READ_MIN || y1 - y0 < READ_MIN) return null;
    area = { x: x0, y: y0, width: x1 - x0, height: y1 - y0 };

    await this.crossTo(display, mid);
    const b = this.win.getContentBounds();
    const d = screen.screenToDipRect(null, area);
    const lens = { x: d.x - b.x, y: d.y - b.y, w: d.width, h: d.height };
    const shot = await this._ask('screen', { x: area.x, y: area.y, w: area.width, h: area.height });
    const backdrop = shot && { url: `data:image/png;base64,${shot.png}`, x: lens.x, y: lens.y, w: lens.w, h: lens.h };
    // (it sets off for the start of the first line: js/sim/buds.js puts it there)
    return this._visit({ x: lens.x + lens.w * 0.1, y: lens.y + lens.h * 0.1, size: 40, backdrop, lens, onDesktop: false });
  }

  /** Sends a bud to the close button of the window in front (for Alt+F4), like visitPoint. */
  /**
   * Sends a bud to a spot in one of Jell-E's own windows (a square of a
   * game's board: desktop/games.js): (x, y) its middle and `size` across, in
   * screen DIP. Jell-E stays where it is and the bud hops all the way.
   * Resolves once it has landed, with a function to call when it's done
   * (the bud comes home), or null if the spot isn't on Jell-E's screen.
   */
  async visitSpot(x, y, size) {
    if (!this.win.isVisible()) return null;
    const b = this.win.getContentBounds();
    const lx = x - b.x;
    const ly = y - b.y;
    if (lx < 0 || ly < 0 || lx > b.width || ly > b.height) return null;
    return this._visit({ x: lx, y: ly, size, onDesktop: false, stay: true, backdrop: null });
  }

  async visitClose() {
    if (!this.win.isVisible()) return null;
    const answer = await this._ask('active', { ignorePid: process.pid });
    const w = answer && answer.window;
    return w ? this.visitPoint(w.closeX, w.closeY) : null;
  }

  async _visit(target) {
    const id = ++this.lastId;
    if (target.onDesktop) {
      this.active++;
      this._watchCovers();
    }
    const landed = new Promise((resolve) => this.landing.set(id, resolve));
    this._send({ type: 'start', id, target });
    await Promise.race([landed, sleep(ARRIVE_TIMEOUT)]);
    this.landing.delete(id);

    let done = false;
    const home = (ok) => {
      if (done) return;
      done = true;
      this._send({ type: 'done', id, ok: !!ok });
      if (target.onDesktop) {
        this.active--;
        this.coversUntil = Date.now() + COVERS_LINGER;
      }
    };
    home.bud = id; // (which bud: see followTyping)
    return home;
  }

  /** A point on the screen (physical px) -> the pet window's CSS px, or null if it isn't in the window. */
  _local(px, py) {
    const b = this.win.getContentBounds();
    const d = screen.screenToDipPoint({ x: px, y: py });
    const x = d.x - b.x;
    const y = d.y - b.y;
    return x < 0 || y < 0 || x > b.width || y > b.height ? null : { x, y };
  }

  /** The page says a bud has landed. */
  arrived(id) {
    const resolve = this.landing.get(id);
    if (resolve) resolve();
  }

  /** Asks the desktop helper; resolves with null if it can't answer. */
  async _ask(op, args) {
    try {
      return await this.helper.request(op, args);
    } catch (err) {
      console.warn(`Jell-E desktop helper (${op}):`, err.message);
      return null;
    }
  }

  /**
   * Where the bud should go, from the thing's centre (x, y) and width in
   * physical screen pixels: { x, y, size } in the pet window's CSS pixels,
   * and a picture of what's around it ({ url, x, y, w, h }) from the
   * helper's `picture` op ('capture': just the desktop; 'screen': windows
   * and all; null: no picture). If it's on another screen, Jell-E goes over
   * there first. Null if it's somewhere Jell-E's window doesn't reach.
   */
  async _target(cx, cy, size, picture) {
    const dip = screen.screenToDipPoint({ x: cx, y: cy });
    const display = screen.getDisplayNearestPoint(dip);
    await this.crossTo(display, dip);
    const b = this.win.getContentBounds();
    const local = (r) => {
      const d = screen.screenToDipRect(null, r);
      return { x: d.x - b.x, y: d.y - b.y, w: d.width, h: d.height };
    };
    const half = size / 2;
    const at = local({ x: cx - half, y: cy - half, width: size, height: size });
    const x = at.x + at.w / 2;
    const y = at.y + at.h / 2;
    if (x < 0 || y < 0 || x > b.width || y > b.height) return null; // (off this screen)

    if (!picture) return { x, y, size: at.w, backdrop: null };
    const side = Math.round(size * BACKDROP);
    const area = { x: Math.round(cx - side / 2), y: Math.round(cy - side / 2), width: side, height: side };
    const shot = await this._ask(picture, { x: area.x, y: area.y, w: side, h: side });
    const backdrop = shot && { url: `data:image/png;base64,${shot.png}`, ...local(area) };
    return { x, y, size: at.w, backdrop };
  }

  /** Keeps the page up to date with where the windows in front of the desktop are, while buds are out. */
  _watchCovers() {
    if (this.coversTimer) return;
    const tick = async () => {
      if (!this.active && Date.now() > this.coversUntil) {
        this.coversTimer = null;
        return;
      }
      const answer = await this._ask('covers', { ignorePid: process.pid, max: 40 });
      if (answer && !this.win.isDestroyed()) this._sendCovers(answer.rects);
      this.coversTimer = setTimeout(tick, COVERS_POLL);
    };
    this.coversTimer = setTimeout(tick, 0);
  }

  _sendCovers(rects) {
    const b = this.win.getContentBounds();
    const covers = [];
    for (const r of rects) {
      const d = screen.screenToDipRect(null, { x: r.x, y: r.y, width: r.w, height: r.h });
      const c = { x: d.x - b.x, y: d.y - b.y, w: d.width, h: d.height };
      if (c.x + c.w <= 0 || c.y + c.h <= 0 || c.x >= b.width || c.y >= b.height) continue; // (not on this screen)
      covers.push(c);
      if (covers.length >= MAX_COVERS) break;
    }
    const json = JSON.stringify(covers);
    if (json === this.coversSent) return;
    this.coversSent = json;
    sendTo(this.win, 'jelle:covers', covers);
  }

  _send(task) {
    sendTo(this.win, 'jelle:task', task);
  }
}

/**
 * Where the text being typed ends, by looking: for a text field UI
 * Automation can't see into. Every look takes a picture of a strip of the
 * screen along the line being typed on (at x, y: physical px) and compares
 * it with the one before: the letters just typed are where it has changed
 * (and the blinking caret, just after them). Changes close together make up
 * a bit of text; the text being typed is the leftmost bit at first, and
 * then the bit that reaches on from where it ended last time (so a clear
 * button that pops up at the end of the field doesn't count, nor a search
 * icon before the text that turns into a spinner).
 */
class TextWatch {
  constructor(tasks, x, y, scale) {
    this.tasks = tasks;
    this.scale = scale;
    this.strip = {
      x: Math.round(x - SEE_WIDE * scale),
      y: Math.round(y - SEE_TALL * scale),
      w: Math.round(2 * SEE_WIDE * scale),
      h: Math.round(2 * SEE_TALL * scale),
    };
    this.before = null; // the last picture's pixels (BGRA)
    this.last = null;   // where the text ended last time (x in the strip), if it's been seen...
    this.start = 0;     // ...and where it started
  }

  /** Where the text ends now (physical px), or null if it can't tell (yet). */
  async end() {
    const shot = await this.tasks._ask('screen', this.strip);
    if (!shot) return null;
    const image = nativeImage.createFromBuffer(Buffer.from(shot.png, 'base64'));
    const { width, height } = image.getSize();
    const now = image.toBitmap();
    const before = this.before;
    this.before = now;
    if (!before || before.length !== now.length || !width) return null;

    // which columns have changed...
    const changed = new Uint8Array(width);
    for (let x = 0; x < width; x++) {
      for (let y = 0; y < height; y++) {
        const i = (y * width + x) * 4;
        if (Math.abs(now[i] - before[i]) + Math.abs(now[i + 1] - before[i + 1]) + Math.abs(now[i + 2] - before[i + 2]) > SEE_CHANGE) {
          changed[x] = 1;
          break;
        }
      }
    }
    // ...in bits of text
    const gap = SEE_GAP * this.scale;
    const bits = [];
    for (let x = 0; x < width; x++) {
      if (!changed[x]) continue;
      const bit = bits[bits.length - 1];
      if (bit && x - bit.to <= gap) bit.to = x;
      else bits.push({ from: x, to: x });
    }
    if (!bits.length) return null;
    let pick = bits[0];
    if (this.last === null) {
      this.start = pick.from;
    } else {
      const on = bits.filter((b) => b.from <= this.last + gap * 2 && b.to >= this.start);
      if (!on.length) return null;
      pick = on[on.length - 1];
    }
    this.last = pick.to + 1;
    return this.strip.x + this.last;
  }
}

module.exports = { Tasks };
