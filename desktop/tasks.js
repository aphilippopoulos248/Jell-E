/*
 * Jell-E doing things for you (main process). For now: opening apps.
 *
 * Claude asks for a task with the open_app tool (desktop/chat.js), which
 * lands in run(). Opening an app goes:
 *
 *   1. Find the app's desktop icon and whether you can see it (no window in
 *      front of it), via the desktop helper (desktop/desktop-helper.js). If
 *      you can, take a picture of the desktop around it, so the bud can show
 *      the icon through itself, like a glass bead.
 *   2. Tell the page ('jelle:task' start): Jell-E splits off a bud that flies
 *      to the icon and covers it (js/sim/buds.js). If the icon can't be seen,
 *      the bud stays at Jell-E's side instead.
 *   3. When the bud has landed ('jelle:task-arrived'), start the app. Explorer
 *      starts it, exactly as if you'd double-clicked the icon.
 *   4. Wait for the app's window, and bring it up if the app doesn't (some
 *      start minimized, or just sit in the tray when they're already
 *      running). Then tell the page ('jelle:task' done): the bud comes home
 *      and melts back into Jell-E.
 *   5. Tell Claude how it went (the tool result), so Jell-E can say so.
 *
 * Buds away from Jell-E live on the desktop: they're hidden wherever a window
 * is in front of it. While tasks are going on, the page is kept up to date
 * with where those windows are ('jelle:covers').
 *
 * Several tasks can run at once (Claude asks for them in one reply); each
 * gets its own bud. If Jell-E is hidden, the app just opens, without the show.
 */
'use strict';

const { screen } = require('electron');
const apps = require('./apps');

const { APPS } = apps;

const ARRIVE_TIMEOUT = 2500; // ms to wait for the bud to land before starting the app anyway
const OPEN_TIMEOUT = 25000;  // ms to wait for the app's window
const POLL = 250;            // ms between looks for the window
const BRING_UP_AFTER = 2500; // ms before Jell-E brings up the app's window itself, if nothing showed up
const FOLLOW_UP = 12000;     // ms after it's open to keep an eye out for its main window starting minimized
const BACKDROP = 3;          // the picture of the desktop around an icon is this many icons wide
const COVERS_POLL = 200;     // ms between looks at where the windows are, while buds are out
const COVERS_LINGER = 4000;  // ...and for this long after the last task (the bud is on its way home)
const MAX_COVERS = 16;       // (see MAX_HIDE in js/shaders/fullscreen.js)

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const IDS = Object.keys(APPS);

/** The open_app tool, for Claude. */
const TOOL = {
  name: 'open_app',
  description:
    "Opens an app on the user's computer. Use it whenever the user asks you to open, start, launch or " +
    `bring up one of these apps: ${IDS.map((id) => APPS[id].name).join(', ')}. ` +
    'It returns once the app\'s window is up (or says what went wrong). To open several apps, call it once ' +
    'per app in the same reply: they open at the same time.',
  strict: true,
  input_schema: {
    type: 'object',
    properties: {
      app: {
        type: 'string',
        enum: IDS,
        description: `Which app: ${IDS.map((id) => `"${id}" = ${APPS[id].name}`).join(', ')}.`,
      },
    },
    required: ['app'],
    additionalProperties: false,
  },
};

/** Command-line arguments as one string, quoted where needed. */
const joinArgs = (args) => (args || []).map((a) => (/[\s"]/.test(a) ? `"${a.replace(/"/g, '\\"')}"` : a)).join(' ');

class Tasks {
  /** `helper` is a DesktopHelper; `win` the pet's window. */
  constructor(helper, win) {
    this.helper = helper;
    this.win = win;
    this.lastId = 0;
    this.landing = new Map(); // task id -> resolve, while its bud is on its way
    this.active = 0;          // tasks with a bud out
    this.coversTimer = null;
    this.coversUntil = 0;
    this.coversSent = '';
  }

  get tools() {
    return [TOOL];
  }

  /** Runs a tool call from Claude. Resolves with { ok, text } for the tool result. */
  async run(name, input) {
    const id = input && input.app;
    if (name !== TOOL.name || !Object.prototype.hasOwnProperty.call(APPS, id)) {
      return { ok: false, text: `I can only open these apps: ${IDS.join(', ')}.` };
    }
    try {
      return await this._openApp(APPS[id]);
    } catch (err) {
      console.error('Jell-E task:', err);
      return { ok: false, text: `Something went wrong opening ${APPS[id].name}: ${err.message}` };
    }
  }

  /** The page says a task's bud has landed (on the icon, or at Jell-E's side). */
  arrived(id) {
    const resolve = this.landing.get(id);
    if (resolve) resolve();
  }

  async _openApp(entry) {
    const id = ++this.lastId;
    const icon = await this._ask('icon', { names: entry.labels, ignorePid: process.pid }).then((a) => a && a.icon);
    const how = (icon && icon.path && { file: icon.path }) || apps.findLaunch(entry);
    if (!how) {
      return { ok: false, text: `${entry.name} doesn't seem to be installed: there's no shortcut or program for it.` };
    }

    // What's open already, to spot the new window.
    const before = await this._ask('windows', { procs: entry.processes });

    const showing = this.win.isVisible();
    let ok = false;
    if (showing) {
      this.active++;
      this._watchCovers();
    }
    try {
      if (showing) {
        const landed = new Promise((resolve) => this.landing.set(id, resolve));
        this._send({ type: 'start', id, target: await this._target(icon) });
        await Promise.race([landed, sleep(ARRIVE_TIMEOUT)]);
        this.landing.delete(id);
      }

      const error = await this._launch(how);
      if (error) return { ok: false, text: `${entry.name} wouldn't start: ${error}` };
      const result = await this._waitForWindow(entry, before);
      ok = result.ok;
      return result;
    } finally {
      if (showing) {
        this._send({ type: 'done', id, ok });
        this.active--;
        this.coversUntil = Date.now() + COVERS_LINGER;
      }
    }
  }

  /** Starts it through Explorer, like double-clicking it. Resolves with '' or what went wrong. */
  async _launch(how) {
    try {
      await this.helper.request('open', { file: how.file, args: joinArgs(how.args) });
      return '';
    } catch (err) {
      console.warn('Jell-E task (open):', err.message);
      return apps.launch(how);
    }
  }

  /**
   * Watches for the app's window: a new one, or one of its windows coming to
   * the front. If nothing shows up (or only something minimized, down in the
   * taskbar), Jell-E brings its window up itself.
   */
  async _waitForWindow(entry, before) {
    if (!before) {
      // (no helper: we can't see windows, so just give it a moment)
      await sleep(1500);
      return { ok: true, text: `Started ${entry.name}.` };
    }
    const known = new Set(before.windows.map((w) => w.hwnd));
    const start = Date.now();
    while (Date.now() - start < OPEN_TIMEOUT) {
      await sleep(POLL);
      const now = await this._ask('windows', { procs: entry.processes });
      if (!now) continue;
      const fresh = now.windows.filter((w) => !known.has(w.hwnd));
      if (fresh.length) {
        if (fresh.every((w) => w.minimized)) await this._bringUp(fresh[0]);
        else this._followUp(entry, known); // (in case its main window comes up minimized after a splash screen)
        return { ok: true, text: `${entry.name} is open.` };
      }
      const front = now.windows.some((w) => w.hwnd === now.foreground);
      if (front && now.foreground !== before.foreground) {
        return { ok: true, text: `${entry.name} was already open; it's in front now.` };
      }
      if (Date.now() - start > BRING_UP_AFTER && now.windows.length && !front) {
        // It's running, but its window didn't come up by itself.
        await this._bringUp(now.windows.find((w) => w.minimized) || now.windows[0]);
        return { ok: true, text: `${entry.name} was already open; it's in front now.` };
      }
      if (front && Date.now() - start > 4000) return { ok: true, text: `${entry.name} is open.` };
    }
    return { ok: true, text: `Started ${entry.name}, but its window hasn't shown up yet. It may still be loading.` };
  }

  /** For a while after it's open, brings up the app's main window if it appears minimized. */
  async _followUp(entry, known) {
    const until = Date.now() + FOLLOW_UP;
    while (Date.now() < until) {
      await sleep(500);
      const now = await this._ask('windows', { procs: entry.processes });
      if (!now) continue;
      const fresh = now.windows.filter((w) => !known.has(w.hwnd));
      if (fresh.length && fresh.every((w) => w.minimized)) {
        await this._bringUp(fresh[0]);
        return;
      }
      for (const w of fresh) known.add(w.hwnd);
    }
  }

  _bringUp(window) {
    return this._ask('show', { hwnd: window.hwnd });
  }

  /** Asks the desktop helper; resolves with null if it can't answer. */
  async _ask(op, args) {
    try {
      return await this.helper.request(op, args);
    } catch (err) {
      console.warn(`Jell-E task (${op}):`, err.message);
      return null;
    }
  }

  /**
   * Where the bud should go: { x, y, size } (the icon, in the pet window's
   * CSS pixels) and a picture of the desktop around it ({ url, x, y, w, h }),
   * or null.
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
