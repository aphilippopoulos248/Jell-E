/*
 * Buds on the desktop (main process): when Jell-E opens an app
 * (desktop/hands.js), a bud of it goes and sits on the app's desktop icon.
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

const { screen } = require('electron');

const ARRIVE_TIMEOUT = 8000; // ms to wait for Jell-E to get there and the bud to land before going ahead anyway
const BACKDROP = 3;          // the picture of the desktop around an icon is this many icons wide
const COVERS_POLL = 200;     // ms between looks at where the windows are, while buds are out
const COVERS_LINGER = 4000;  // ...and for this long after the last one is done (it's on its way home)
const MAX_COVERS = 16;       // (see MAX_HIDE in js/shaders/fullscreen.js)

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

class Tasks {
  /** `helper` is a DesktopHelper; `win` the pet's window. */
  constructor(helper, win) {
    this.helper = helper;
    this.win = win;
    this.lastId = 0;
    this.landing = new Map(); // task id -> resolve, while its bud is on its way
    this.active = 0;          // buds out on the desktop
    this.coversTimer = null;
    this.coversUntil = 0;
    this.coversSent = '';
  }

  /**
   * Sends a bud to the desktop icon called `name` (roughly: "chrome" finds
   * "Google Chrome"), if there's one you can see, and resolves once it has
   * landed, with a function to call when the job is done (the bud comes
   * home). Resolves with null if there's no icon to go to.
   */
  async visitIcon(name) {
    if (!this.win.isVisible()) return null;
    const answer = await this._ask('icon', { names: [name], ignorePid: process.pid });
    const target = await this._target(answer && answer.icon);
    if (!target) return null;

    const id = ++this.lastId;
    this.active++;
    this._watchCovers();
    const landed = new Promise((resolve) => this.landing.set(id, resolve));
    this._send({ type: 'start', id, target });
    await Promise.race([landed, sleep(ARRIVE_TIMEOUT)]);
    this.landing.delete(id);

    let done = false;
    return (ok) => {
      if (done) return;
      done = true;
      this._send({ type: 'done', id, ok: !!ok });
      this.active--;
      this.coversUntil = Date.now() + COVERS_LINGER;
    };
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
   * Where the bud should go: { x, y, size } (the icon, in the pet window's
   * CSS pixels) and a picture of the desktop around it ({ url, x, y, w, h }),
   * or null if the icon isn't there to see.
   */
  async _target(icon) {
    if (!icon || !icon.visible) return null;
    const b = this.win.getContentBounds();
    const local = (r) => {
      const d = screen.screenToDipRect(null, r);
      return { x: d.x - b.x, y: d.y - b.y, w: d.width, h: d.height };
    };
    const half = icon.size / 2;
    const at = local({ x: icon.x - half, y: icon.y - half, width: icon.size, height: icon.size });
    const x = at.x + at.w / 2;
    const y = at.y + at.h / 2;
    if (x < 0 || y < 0 || x > b.width || y > b.height) return null; // on another screen (or under the taskbar)

    const side = Math.round(icon.size * BACKDROP);
    const area = { x: Math.round(icon.x - side / 2), y: Math.round(icon.y - side / 2), width: side, height: side };
    const picture = await this._ask('capture', { x: area.x, y: area.y, w: side, h: side });
    const backdrop = picture && { url: `data:image/png;base64,${picture.png}`, ...local(area) };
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
    this.win.webContents.send('jelle:covers', covers);
  }

  _send(task) {
    if (!this.win.isDestroyed()) this.win.webContents.send('jelle:task', task);
  }
}

module.exports = { Tasks };
