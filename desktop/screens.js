/*
 * Jell-E's screens (main process). The pet's window covers one screen
 * (taskbar and all, so its buds can go and press things there; Jell-E
 * itself keeps to the work area: `inset`), so Jell-E can't just walk onto
 * the next one. To get there, it travels to the edge between the two screens and
 * slips off it ('jelle:cross'); then the window moves over and Jell-E comes
 * in from the matching edge on the other side ('jelle:enter'). The page does
 * the travelling (js/main.js). So it never jumps from one screen to another.
 *
 * It crosses when it's following the cursor onto another screen, coming
 * over to the cursor ("come here"), doing a task on another screen, and
 * going home to its spot afterwards. `home` is the screen its spot is on.
 */
'use strict';

const { ipcMain, screen } = require('electron');
const { clamp, sendTo } = require('./util');

const CROSS_TIMEOUT = 8000; // ms for Jell-E to get off the screen before the window moves anyway
const MIN_SHARED = 60;      // px of edge two screens must share to cross there (otherwise: anywhere on that side)
const OPPOSITE = { left: 'right', right: 'left', top: 'bottom', bottom: 'top' };

const find = (id) => screen.getAllDisplays().find((d) => d.id === id) || null;

class Screens {
  /** `win` is the pet's window; `beforeMove()` is called as Jell-E sets off for another screen. */
  constructor(win, { beforeMove = () => {} } = {}) {
    this.win = win;
    this.beforeMove = beforeMove;
    this.displayId = null; // the screen the window is on
    this.homeId = null;    // the screen Jell-E's spot is on
    this.crossing = null;  // { id, display, edge, done, finish, timer }
    // How far in from the window's edges the screen's work area starts (px:
    // the taskbar's side). The page keeps Jell-E inside it (js/sim/travel.js).
    this.inset = { left: 0, top: 0, right: 0, bottom: 0 };
    this.lastId = 0;
    ipcMain.on('jelle:crossed', (_event, answer) => answer && this._crossed(answer.id, answer.exit));
  }

  /** The screen the window is on. */
  get current() {
    return find(this.displayId) || screen.getPrimaryDisplay();
  }

  /** The screen Jell-E's spot is on. */
  get home() {
    return find(this.homeId) || this.current;
  }

  /** Is Jell-E on its way to another screen? */
  get busy() {
    return !!this.crossing;
  }

  /** Puts the window on `display` straight away (starting up, or the screens changed). */
  fit(display) {
    this.displayId = display.id;
    if (!find(this.homeId)) this.homeId = display.id;
    const bounds = windowBounds(display);
    const area = display.workArea;
    this.win.setBounds(bounds);
    notQuiteRectangular(this.win, bounds);
    this.inset = {
      left: Math.max(area.x - bounds.x, 0),
      top: Math.max(area.y - bounds.y, 0),
      right: Math.max(bounds.x + bounds.width - (area.x + area.width), 0),
      bottom: Math.max(bounds.y + bounds.height - (area.y + area.height), 0),
    };
  }

  /** The screens changed: stay on the same one if it's still there. */
  refit() {
    if (this.crossing) this._crossed(this.crossing.id, null);
    this.fit(find(this.displayId) || screen.getDisplayNearestPoint(screen.getCursorScreenPoint()));
  }

  /** Jell-E's spot is on the screen it's on now. */
  settle() {
    this.homeId = this.displayId;
  }

  /**
   * Takes Jell-E over to `display`, if it isn't there, heading for `toward`
   * (a point on the screen, DIP). Resolves once it's there (coming in from
   * the edge). One crossing at a time.
   */
  crossTo(display, toward) {
    if (this.crossing) return this.crossing.done.then(() => this.crossTo(display, toward));
    if (!display || display.id === this.displayId || !find(display.id)) return Promise.resolve();
    if (!this.win.isVisible()) {
      this.fit(display); // (no one to see it go)
      return Promise.resolve();
    }
    this.beforeMove();
    const from = this.win.getContentBounds();
    const edge = facingEdge(from, display.workArea);
    const id = ++this.lastId;
    let finish;
    const done = new Promise((resolve) => (finish = resolve));
    this.crossing = { id, display, edge, done, finish, timer: setTimeout(() => this._crossed(id, null), CROSS_TIMEOUT) };
    const local = (x, y) => ({ x: x - from.x, y: y - from.y });
    this._send('jelle:cross', {
      id,
      side: edge.side,
      from: local(edge.x0, edge.y0),
      to: local(edge.x1, edge.y1),
      toward: local(toward.x, toward.y),
    });
    return done;
  }

  /** Jell-E is off the screen (at `exit`, a point on the edge, CSS px): the window moves over and it comes in. */
  _crossed(id, exit) {
    const c = this.crossing;
    if (!c || c.id !== id) return;
    clearTimeout(c.timer);
    this.crossing = null;
    const from = this.win.getContentBounds();
    const e = c.edge;
    const p = exit ? { x: from.x + exit.x, y: from.y + exit.y } : { x: (e.x0 + e.x1) / 2, y: (e.y0 + e.y1) / 2 };
    if (find(c.display.id)) this.fit(c.display);
    const to = this.win.getContentBounds();
    // It comes in at the same place, or as near to it as this screen goes.
    this._send('jelle:enter', {
      id,
      side: OPPOSITE[e.side],
      at: { x: clamp(p.x, to.x, to.x + to.width) - to.x, y: clamp(p.y, to.y, to.y + to.height) - to.y },
      size: { w: to.width, h: to.height },
    });
    c.finish();
  }

  _send(channel, message) {
    sendTo(this.win, channel, message);
  }
}

/**
 * The edge of rectangle `a` that faces rectangle `b` (screen DIP):
 * { side, x0, y0, x1, y1 }, the part of that side the two share, or all of
 * it if they don't share one (they only meet at a corner, say).
 */
function facingEdge(a, b) {
  const dx = b.x + b.width / 2 - (a.x + a.width / 2);
  const dy = b.y + b.height / 2 - (a.y + a.height / 2);
  if (Math.abs(dx) / a.width >= Math.abs(dy) / a.height) {
    const side = dx < 0 ? 'left' : 'right';
    const x = side === 'left' ? a.x : a.x + a.width;
    let y0 = Math.max(a.y, b.y), y1 = Math.min(a.y + a.height, b.y + b.height);
    if (y1 - y0 < MIN_SHARED) { y0 = a.y; y1 = a.y + a.height; }
    return { side, x0: x, y0, x1: x, y1 };
  }
  const side = dy < 0 ? 'top' : 'bottom';
  const y = side === 'top' ? a.y : a.y + a.height;
  let x0 = Math.max(a.x, b.x), x1 = Math.min(a.x + a.width, b.x + b.width);
  if (x1 - x0 < MIN_SHARED) { x0 = a.x; x1 = a.x + a.width; }
  return { side, x0, y0: y, x1, y1: y };
}

/**
 * Where the pet's window goes on a screen: over all of it, taskbar
 * included, but for one row of pixels on the side away from the taskbar.
 * (A window that covers a screen exactly counts as a full-screen app to
 * Windows, which then holds back notifications and lets the taskbar drop
 * behind other windows.)
 */
function windowBounds({ bounds, workArea }) {
  const taskbarOnTop = workArea.y > bounds.y;
  return { x: bounds.x, y: bounds.y + (taskbarOnTop ? 0 : 1), width: bounds.width, height: bounds.height - 1 };
}

/**
 * Chrome (and apps built on it) stop drawing a window they think is hidden
 * behind other windows. While the cursor is over Jell-E, the pet's window
 * takes clicks, so to them it looks like a solid window covering the whole
 * screen: a window that opens then stays black until you move it. They
 * ignore windows that aren't plain rectangles, so this one leaves out the
 * single pixel in its bottom-right corner.
 */
function notQuiteRectangular(win, { width, height }) {
  win.setShape([
    { x: 0, y: 0, width, height: height - 1 },
    { x: 0, y: height - 1, width: width - 1, height: 1 },
  ]);
}

module.exports = { Screens, facingEdge };
