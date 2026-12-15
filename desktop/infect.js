/*
 * The evil desktop (main process): Jell-E infects your computer with its
 * sludge, the dark, wet, wine-red flesh its evil body is made of, and
 * haunts it, in the look of its revenge's board (desktop/revenge.js). The EvilDesktop tool,
 * which Claude (desktop/chat.js) calls when you tell Jell-E to turn on (or
 * off) the evil desktop; `jelle evil desktop` and `jelle evil desktop off`
 * do the same without Claude (desktop/main.js).
 *
 * Turning it on turns Jell-E evil, and the dark spreads out from it over
 * every screen: the desktop goes black, a dull red glow in the middle of it,
 * flesh growing in from its edges, a sigil turning slowly, claw marks torn
 * across it, puddles of sludge with eyes in them that open and watch your
 * cursor. Sludge oozes over some of the desktop's icons, runs down from the
 * top of the screen, clings to its sides, pools on the taskbar (over some of
 * the apps' buttons there), and grows over every app's window, new ones as
 * they open, and goes about with them. Now and then the light fails for a
 * moment, or a word flickers by. And there's music: dark, slow, far away.
 * Then it's still, apart from a few slow drips and whatever's watching.
 * Your computer works as before: every click goes through it.
 *
 * It's three layers on each screen, each a window with the same page
 * (desktop/infect/infect.html: sludge.js draws the sludge, haunt.js the rest):
 *   under   inside the desktop itself, under its icons (over the wallpaper):
 *           the dark, the flesh, the sigil, claw marks, puddles and their
 *           eyes. Your wallpaper isn't touched.
 *   over    inside the desktop too, over the icons: sludge on some of them.
 *           Both are behind every window, like the wallpaper (the desktop
 *           helper puts them there: desktop-helper.ps1 'embed').
 *   skin    on top of everything, clicks going through it: sludge round the
 *           edges of the screen, on the taskbar and on the apps' windows;
 *           the light failing, the words; and the music (one screen's).
 *
 * What's where is read from the computer, whoever's it is: the desktop's
 * icons from the Shell (the desktop helper's 'icons'), the taskbar's buttons
 * (whichever apps are pinned or running there) from Windows-MCP's Snapshot,
 * the windows that are open, where, and which is in front of which, from
 * the desktop helper ('windows': it says so the moment one moves, every step
 * of a drag, so its sludge goes with it), the taskbars and screens from
 * Electron. It looks
 * again now and then, so the sludge follows icons that move and apps that
 * come and go.
 *
 * It stays until it's turned off, or Jell-E stops being evil ([evil off],
 * `jelle evil off`), or the tray menu's "Clean up the evil desktop": then
 * the sludge draws back into Jell-E and is gone. Quitting Jell-E takes it all
 * away at once, and so does Explorer restarting (the desktop layers come back
 * by themselves a moment later), or Jell-E crashing (its windows go with it).
 */
'use strict';

const { app, BrowserWindow, ipcMain, screen } = require('electron');
const path = require('path');
const { SEE_THROUGH, pick, sendTo, toolResult: result } = require('./util');

const KEEP_EVIL = 45000;      // ms between reminders to the page to stay evil (it'd snap out of it by itself after a while)
const ICONS_EVERY = 4000;     // ms between looks at where the desktop's icons are
const BUTTONS_EVERY = 45000;  // ms between looks at the taskbar's buttons (Windows-MCP's Snapshot takes a few seconds)
const READY_WAIT = 6000;      // ms it waits for all its windows to be up before the sludge starts spreading anyway
const START_IN = 150;         // ms from sending the pages what to draw to the start of the spread
const RECEDE_MS = 2400;       // ms the sludge takes to draw back (the pages: sludge.js RECEDE)
const RAISE_EVERY = 1500;     // ms between checks that Jell-E itself is above its sludge
// The windows: the desktop helper tells of every move as it happens (its 'windows' watch). It's asked
// as well, now and then, in case it isn't telling (restarted; or it can't watch): then, often while they move.
const WINDOWS_STILL = 400;    // ms between asking, when they're all still (or it's telling)...
const WINDOWS_MOVING = 60;    // ...and while one's moving and it isn't telling
const MOVING_FOR = 1500;      // ms after the windows last changed that they still count as moving
const TOLD_FOR = 2500;        // ms after it last told that it still counts as telling
const MAX_WINDOWS = 40;       // (the ones nearest the front)
const CURSOR_EVERY = 100;     // ms between telling the pages where the cursor is (its eyes follow it)
const QUIET_EVERY = 1000;     // ms between checks that its music still has the floor
const SOUNDS = ['squelch', 'scratch', 'whisper', 'glitch', 'staticBurst', 'knock']; // the sounds its pages may ask for (desktop/game/horror.js)
const REOPEN_IN = 3000;       // ms after Explorer took a desktop layer away (restarting) to put it back
const MAX_REOPEN = 6;

const LAYERS = ['under', 'over', 'skin'];
const IN_DESKTOP = new Set(['under', 'over']);

const TOOL = {
  name: 'EvilDesktop',
  description: `Your evil desktop (a secret, like playing evil): you infect their computer with your sludge, the dark wet flesh your evil body is made of, and haunt it. "on": you turn evil, and the dark spreads out from you over every screen: the desktop goes black with a dull red glow, your sigil turning slowly in it, claw marks across it, puddles of your sludge with eyes in them that watch their cursor; your sludge oozes over some of their desktop icons, runs down from the top of the screen, pools on the taskbar and grows over every app window they have open or open next; the light fails now and then, and there's your music, dark and far away. Everything still works: their clicks go through it. It stays until they ask you to turn it off. "off": your sludge draws back into you and their desktop is clean again (you stay evil, unless they also ask you to stop being evil). Use this only when they ask for the evil desktop (turn on evil desktop, infect my computer/desktop/screen with your sludge), or to turn it off. Turning it on, start your reply with [evil] and stay in character; [evil off] cleans it up too.`,
  input_schema: {
    type: 'object',
    properties: {
      action: {
        type: 'string',
        enum: ['on', 'off'],
        description: '"on": infect their desktop with your sludge. "off": draw it back, clean.',
      },
    },
    required: ['action'],
  },
};

const ON_SAYS = ['Your computer is mine now.', "Don't mind the mess.", 'Everything you have... is mine.', 'It spreads...', 'Feel at home. I do.'];
const OFF_SAYS = ['Fine. For now.', "I'll be back.", 'Clean... for now.'];

class Infection {
  /**
   * `pet` and `prompt` are Jell-E's windows; `helper` its eyes on the
   * desktop (desktop/desktop-helper.js); `mcp` Windows-MCP
   * (desktop/windows-mcp.js: the taskbar's buttons); `feel(feeling, level)`
   * shows a feeling, `say(text)` says something by itself (without Claude),
   * `busy()` is true while it mustn't nag the page (its revenge game: that
   * keeps it evil itself); `quiet()` while its music should keep out of the
   * way (a song Jell-E put on, its revenge's own score); `changed()` when it
   * goes on or off (the tray menu).
   */
  constructor({ pet, prompt, helper, mcp = null, feel, say = () => {}, busy = () => false, quiet = () => false, changed = () => {} }) {
    this.tool = TOOL; // (one of Jell-E's own tools: see desktop/main.js)
    this.pet = pet;
    this.prompt = prompt;
    this.helper = helper;
    this.mcp = mcp;
    this.feel = feel;
    this.say = say;
    this.busy = busy;
    this.quiet = quiet;
    this.changed = changed;

    this.state = 'off';   // 'off', 'on' (spreading or spread), 'receding'
    this.patches = [];    // one for each screen: { display, phys, unit, bar, wins: { under, over, skin }, ready: Set }
    this.jelle = null;    // where Jell-E was when it started (physical px)
    this.icons = [];      // the desktop's icons (physical px)
    this.buttons = [];    // the taskbar's buttons (physical px)
    this.windows = [];    // the windows in front of the desktop, topmost first: { id, x, y, w, h, app } (physical px)
    this.windowsRaw = ''; // (as the helper said it: to see if anything changed)
    this.windowsMoved = 0; // when they last changed (Date.now())
    this.windowsAt = 0;   // (the helper's clock at the newest look it has had: an older one, arriving late, is left out)
    this.windowsTold = 0; // when the helper last told of them unasked (Date.now())
    this.cursor = null;   // where the cursor was last (physical px)
    this.hushed = false;  // its music is keeping out of the way
    this.at = 0;          // when the spread started (Date.now()), 0: not yet
    this.timers = new Set();
    this.intervals = [];
    this.reopened = 0;
    this.generation = 0;  // (a newer start or stop makes older async work moot)
    this.game = null;     // its game, Blind Spot (desktop/blindspot.js), if there is one: told when a skin's page is set up, and when it all goes

    ipcMain.on('jelle:infect-page', (event, what) => this._fromPage(event.sender, what));
    app.on('before-quit', () => this._close());
  }

  get on() {
    return this.state === 'on';
  }

  /** Runs an EvilDesktop call ({ action: 'on' | 'off' }). Returns { ok, content } (tool_result content). */
  run(input) {
    const { action } = input || {};
    if (action === 'on') {
      if (this.on) return result(true, 'Your evil desktop is on already: your sludge is all over their screens.');
      this.start();
      return result(true, "Done: you've turned evil and the dark is spreading out from you over their whole desktop: it goes black and red, your sigil turning in it, eyes opening in your sludge to watch them, sludge oozing over their icons, their windows, the screen's edges and the taskbar, your music playing. Everything still works underneath. It stays until they ask you to turn it off.");
    }
    if (action === 'off') {
      if (!this.on) return result(true, "Your evil desktop isn't on: their desktop is clean.");
      this.stop();
      return result(true, 'Done: your sludge is drawing back into you, and their desktop is clean again.');
    }
    return result(false, '"action" should be "on" or "off".');
  }

  /** A note for Claude with each message while it's on (desktop/chat.js), or null. */
  context() {
    if (!this.on) return null;
    return "(Your evil desktop is on: their desktop is dark and yours, your sludge on its icons, their windows, the screen's edges and the taskbar, your eyes in it watching them, your music playing. Stay evil: [evil] on every reply. It stays until they ask you to turn it off (EvilDesktop off), or to stop being evil ([evil off], which cleans it up too).)";
  }

  // ---- turning it on and off ------------------------------------------------------

  /** Infects every screen, spreading out from Jell-E. `{ quiet }`: says nothing (Claude's doing the talking). */
  async start({ quiet = true } = {}) {
    if (this.state === 'on') return;
    this._close(); // (still drawing back from last time: gone at once)
    this.state = 'on';
    const generation = ++this.generation;
    this.changed();
    this.feel('evil', 1);
    sendTo(this.pet, 'jelle:infect', { type: 'spread' });
    if (!quiet) this._later(900, () => this.say(pick(ON_SAYS)));
    this.helper.warm();

    const [jelle, icons, windows] = await Promise.all([this._whereIsJellE(), this._readIcons(), this._readWindows()]);
    if (generation !== this.generation) return;
    this.jelle = jelle;
    this.icons = icons;
    if (windows) Object.assign(this, { windows: windows.list, windowsRaw: windows.raw, windowsAt: windows.at });
    this.hushed = !!this.quiet();
    this._open({ instant: false });
    this._watchWindows();
    this._every(CURSOR_EVERY, () => this._tellCursor());
    this._every(QUIET_EVERY, () => this._keepQuiet());
    this._readButtons(); // (Windows-MCP takes a few seconds, the first time longer: they're sent to the pages once known)

    this._every(KEEP_EVIL, () => {
      if (!this.busy()) this.feel('evil', 1);
    });
    this._every(ICONS_EVERY, () => this._refreshIcons());
    this._every(BUTTONS_EVERY, () => this._readButtons());
    this._every(RAISE_EVERY, () => this._raise());
  }

  /** Draws the sludge back into Jell-E, then it's gone. */
  stop() {
    if (this.state !== 'on') return;
    if (this.game) this.game.desktopGone(); // (its game can't go on without it)
    this.state = 'receding';
    const generation = ++this.generation;
    this.changed();
    this._stopTimers();
    sendTo(this.pet, 'jelle:infect', { type: 'recede' });
    const at = Date.now() + 50;
    for (const p of this.patches) for (const layer of LAYERS) sendTo(p.wins[layer], 'jelle:infect', { type: 'recede', at });
    this._later(RECEDE_MS + 400, () => {
      if (generation === this.generation) this._close();
    });
  }

  /** The screens changed (resolution, scaling, taskbar, a monitor came or went): everything again, already spread. */
  refit() {
    if (!this.on) return;
    clearTimeout(this._refitTimer);
    this._refitTimer = setTimeout(() => {
      if (!this.on) return;
      this._closeWindows();
      this._open({ instant: true });
    }, 800);
  }

  // ---- its windows ------------------------------------------------------------------

  _open({ instant }) {
    this.at = 0;
    this.patches = screen.getAllDisplays().map((display) => this._patch(display));
    for (const p of this.patches) for (const layer of LAYERS) this._openLayer(p, layer);
    this._later(READY_WAIT, () => this._go(instant)); // (if some never says it's ready)
    this._instant = instant;
  }

  /** What one screen needs: where it is (physical px), how big its pixels are, its taskbar. */
  _patch(display) {
    const phys = screen.dipToScreenRect(null, display.bounds);
    const b = display.bounds;
    const wa = display.workArea;
    let bar = null; // (the taskbar: whatever of the screen isn't its work area)
    if (wa.y + wa.height < b.y + b.height) bar = { side: 'bottom', x: b.x, y: wa.y + wa.height, width: b.width, height: b.y + b.height - wa.y - wa.height };
    else if (wa.y > b.y) bar = { side: 'top', x: b.x, y: b.y, width: b.width, height: wa.y - b.y };
    else if (wa.x > b.x) bar = { side: 'left', x: b.x, y: b.y, width: wa.x - b.x, height: b.height };
    else if (wa.x + wa.width < b.x + b.width) bar = { side: 'right', x: wa.x + wa.width, y: b.y, width: b.x + b.width - wa.x - wa.width, height: b.height };
    const local = (r) => {
      const q = screen.dipToScreenRect(null, r);
      return { x: q.x - phys.x, y: q.y - phys.y, w: q.width, h: q.height };
    };
    return {
      display,
      phys,
      unit: phys.width / b.width, // (physical px per DIP)
      bar: bar && { side: bar.side, ...local(bar) },
      work: local(wa),
      wins: {},
      eyes: {},             // (where each layer's page says its eyes are: { skin: [{ x, y, r }], under: [...] })
      ready: new Set(),
      embedded: new Set(),
    };
  }

  _openLayer(p, layer, { instant = false } = {}) {
    const desk = IN_DESKTOP.has(layer);
    const win = new BrowserWindow({
      ...SEE_THROUGH,
      ...p.display.bounds,
      title: 'Jell-E', // (Claude ignores windows named Jell-E when it uses the computer)
      movable: false,
      focusable: false,
      skipTaskbar: true,
      alwaysOnTop: !desk,
      webPreferences: { preload: path.join(__dirname, 'infect-preload.js'), backgroundThrottling: false },
    });
    win.setMenu(null);
    win.setIgnoreMouseEvents(true);
    if (!desk) win.setAlwaysOnTop(true, 'screen-saver');
    win.setBounds(p.display.bounds); // (again: a screen with other scaling than the one it was made on)
    win.on('page-title-updated', (event) => event.preventDefault());
    win.on('closed', () => {
      if (p.wins[layer] === win) delete p.wins[layer];
      // (Explorer restarting takes the desktop with it, and these with it: put them back)
      if (desk && this.on && this.patches.includes(p) && !this._closing && this.reopened < MAX_REOPEN) {
        this.reopened++;
        this._later(REOPEN_IN, () => {
          if (this.on && this.patches.includes(p) && !p.wins[layer]) this._openLayer(p, layer, { instant: true });
        });
      }
    });
    // (its page's errors, where they can be seen: a shader that won't compile, say)
    win.webContents.on('console-message', (event) => {
      const level = event.level;
      if (level === 'warning' || level === 'error' || level === 2 || level === 3) console.warn(`Jell-E evil desktop (${layer}):`, event.message);
    });
    win.webContents.on('render-process-gone', () => {
      if (!win.isDestroyed()) win.destroy();
    });
    win.loadFile(path.join(__dirname, 'infect', 'infect.html'), { query: { layer } });
    win.once('ready-to-show', () => {
      if (win.isDestroyed()) return;
      // (shown first, transparent with nothing drawn yet: then into the desktop, behind everything)
      win.showInactive();
      if (desk) this._embed(p, layer, win, instant);
      else {
        p.embedded.add(layer);
        this._raise();
        this._maybeGo(p, layer, instant);
      }
    });
    p.wins[layer] = win;
  }

  /** Puts a desktop layer's window inside the desktop (desktop-helper.ps1 'embed'). */
  _embed(p, layer, win, instant) {
    const handle = win.getNativeWindowHandle();
    const hwnd = handle.length >= 8 ? Number(handle.readBigUInt64LE(0)) : handle.readUInt32LE(0);
    const r = p.phys;
    this.helper.request('embed', { hwnd, x: r.x, y: r.y, w: r.width, h: r.height, layer }).then(() => {
      if (win.isDestroyed()) return;
      p.embedded.add(layer);
      this._maybeGo(p, layer, instant);
    }, (err) => {
      // (it can't go in the desktop: it mustn't stay in front of everything, so it goes)
      console.warn(`Jell-E evil desktop: couldn't put the ${layer} layer in the desktop:`, err.message);
      if (!win.isDestroyed()) win.destroy();
    });
  }

  /** A layer is in place, or its page is up: once both, and all the others too, the sludge spreads. */
  _maybeGo(p, layer, instant) {
    if (!p.ready.has(layer) || !p.embedded.has(layer)) return;
    if (this.at) {
      this._setup(p, layer, instant); // (one coming back: already spread)
      return;
    }
    const all = this.patches.every((q) => LAYERS.every((l) => !q.wins[l] || (q.ready.has(l) && q.embedded.has(l))));
    if (all) this._go(this._instant);
  }

  /** Everything's ready (or it's waited long enough): the spread starts, on every screen together. */
  _go(instant) {
    if (!this.on || this.at) return;
    this.at = Date.now() + START_IN;
    for (const p of this.patches) {
      for (const layer of LAYERS) if (p.ready.has(layer) && p.embedded.has(layer)) this._setup(p, layer, instant);
    }
  }

  /** Tells a layer's page what to draw. */
  _setup(p, layer, instant) {
    const r = p.phys;
    const j = this.jelle || { x: r.x + r.width / 2, y: r.y + r.height / 2 };
    sendTo(p.wins[layer], 'jelle:infect', {
      type: 'setup',
      layer,
      at: instant ? 0 : this.at,
      w: r.width,
      h: r.height,
      unit: p.unit,
      // (where Jell-E is: the spread starts there; on another screen, from the side nearest it, a moment later)
      origin: { x: j.x - r.x, y: j.y - r.y },
      here: j.x >= r.x && j.x < r.x + r.width && j.y >= r.y && j.y < r.y + r.height,
      bar: p.bar,
      work: p.work,
      icons: this.iconsOn(p),
      buttons: this.buttonsOn(p),
      windows: layer === 'skin' ? this._windowsOn(p) : null,
      // (its music: one screen's skin plays it, and the sounds the other pages ask for)
      music: layer === 'skin' && p === this._musicPatch(),
      quiet: this.hushed,
      seed: (p.display.id >>> 0) % 100000,
    });
    if (layer === 'skin' && this.game) setTimeout(() => this.game && this.game.pageUp(p), 400); // (its game, if it's on: shown there too)
  }

  // ---- for its game (desktop/blindspot.js) --------------------------------------------------

  /** Tells every screen's skin something ('jelle:infect'; `each(p)` makes the message for a screen, or null for none). */
  tellSkins(each) {
    for (const p of this.patches) {
      const message = typeof each === 'function' ? each(p) : each;
      if (message) sendTo(p.wins.skin, 'jelle:infect', message);
    }
  }

  /** Where the cursor is (physical px), told to the pages now (its eyes follow it): its game does that more often. */
  tellCursor(at) {
    this.cursor = at;
    for (const p of this.patches) {
      const message = { type: 'cursor', at: { x: at.x - p.phys.x, y: at.y - p.phys.y }, w: p.phys.width };
      sendTo(p.wins.under, 'jelle:infect', message);
      sendTo(p.wins.skin, 'jelle:infect', message);
    }
  }

  /**
   * Banished (its game, won): the desktop's own layers go at once (the
   * skins are white just now: nobody sees), the skins' sludge is drawn
   * back under the white, and they stay `ms` more (the white fading, the
   * tune of it playing), then it's all gone.
   */
  banish(ms) {
    if (this.state !== 'on') return;
    this.state = 'receding';
    const generation = ++this.generation;
    this.changed();
    this._stopTimers();
    this._closing = true;
    for (const p of this.patches) {
      for (const layer of LAYERS) {
        const win = p.wins[layer];
        if (win && !win.isDestroyed() && IN_DESKTOP.has(layer)) win.destroy();
      }
    }
    this._closing = false;
    const at = Date.now() + 50;
    for (const p of this.patches) sendTo(p.wins.skin, 'jelle:infect', { type: 'recede', at, keepSound: true });
    this._later(ms, () => {
      if (generation === this.generation) this._close();
    });
  }

  _fromPage(contents, what) {
    for (const p of this.patches) {
      for (const layer of LAYERS) {
        const win = p.wins[layer];
        if (!win || win.isDestroyed() || win.webContents !== contents) continue;
        if (what === 'ready') {
          p.ready.add(layer);
          this._maybeGo(p, layer, this._instant || !!this.at);
        } else if (what && what.report && Array.isArray(what.report.eyes)) {
          // (where this page's eyes are, in its window's physical px: its game needs to know what each can see)
          p.eyes[layer] = what.report.eyes.filter((e) => e && Number.isFinite(e.x) && Number.isFinite(e.y)).map((e) => ({ x: e.x, y: e.y, r: Number(e.r) || 0 }));
        } else if (what && SOUNDS.includes(what.sfx)) {
          // (a sound: the page with the music plays it)
          const music = this._musicPatch();
          const args = (Array.isArray(what.args) ? what.args : []).filter((a) => typeof a === 'number').slice(0, 3);
          if (music && !this.hushed) sendTo(music.wins.skin, 'jelle:infect', { type: 'sfx', name: what.sfx, args });
        }
        return;
      }
    }
  }

  /** Jell-E (and the chat box) above its sludge. */
  _raise() {
    if (!this.pet.isDestroyed() && this.pet.isVisible()) this.pet.moveTop();
    if (!this.prompt.isDestroyed() && this.prompt.isVisible()) this.prompt.moveTop();
  }

  _closeWindows() {
    this._closing = true;
    for (const p of this.patches) {
      for (const layer of LAYERS) {
        const win = p.wins[layer];
        if (win && !win.isDestroyed()) win.destroy();
      }
    }
    this.patches = [];
    this._closing = false;
  }

  /** Gone, at once. */
  _close() {
    if (this.game && this.state === 'on') this.game.desktopGone();
    this._stopTimers();
    this._closeWindows();
    this.reopened = 0;
    this.at = 0;
    if (this.state !== 'off') {
      this.state = 'off';
      this.changed();
    }
  }

  // ---- what's on the computer -----------------------------------------------------------

  /** Where Jell-E is (physical px): its page says (js/main.js), or the middle of its window. */
  _whereIsJellE() {
    return new Promise((resolve) => {
      const toPhys = (x, y) => screen.dipToScreenPoint({ x: Math.round(x), y: Math.round(y) });
      const fallback = () => {
        if (this.pet.isDestroyed()) return toPhys(0, 0);
        const b = this.pet.getContentBounds();
        return toPhys(b.x + b.width / 2, b.y + b.height / 2);
      };
      if (this.pet.isDestroyed()) return resolve(fallback());
      const done = (point) => {
        clearTimeout(timer);
        ipcMain.removeListener('jelle:infect-where', heard);
        resolve(point);
      };
      const heard = (event, at) => {
        if (event.sender !== this.pet.webContents) return;
        const b = this.pet.getContentBounds();
        done(at && Number.isFinite(at.x) && Number.isFinite(at.y) ? toPhys(b.x + at.x, b.y + at.y) : fallback());
      };
      const timer = setTimeout(() => done(fallback()), 500);
      ipcMain.on('jelle:infect-where', heard);
      sendTo(this.pet, 'jelle:infect', { type: 'where' });
    });
  }

  /** The desktop's icons (physical px), from the Shell; [] if it can't tell. */
  async _readIcons() {
    try {
      const answer = await this.helper.request('icons', {}, 8000);
      return (answer.icons || []).filter((i) => Number.isFinite(i.x) && Number.isFinite(i.y) && i.size > 0)
        .map((i) => ({ name: String(i.name || ''), x: i.x, y: i.y, size: i.size }));
    } catch (err) {
      console.warn("Jell-E evil desktop: couldn't see the desktop's icons:", err.message);
      return [];
    }
  }

  async _refreshIcons() {
    const generation = this.generation;
    const icons = await this._readIcons();
    if (generation !== this.generation || !this.on) return;
    const key = (list) => list.map((i) => `${i.name}@${i.x},${i.y},${i.size}`).join('|');
    if (key(icons) === key(this.icons)) return;
    this.icons = icons;
    for (const p of this.patches) {
      const message = { type: 'icons', icons: this.iconsOn(p) };
      sendTo(p.wins.under, 'jelle:infect', message);
      sendTo(p.wins.over, 'jelle:infect', message);
    }
  }

  /**
   * The taskbar's buttons (physical px), whichever apps are pinned or running
   * there, on every taskbar: from Windows-MCP's Snapshot (its lines like
   * `(1185,1564) button "Google Chrome - 1 running window pinned"`). Sent to
   * the skins once known. Nothing if Windows-MCP isn't there.
   */
  async _readButtons() {
    if (!this.mcp) return;
    const generation = this.generation;
    let text = '';
    try {
      const answer = await this.mcp.call('Snapshot', { use_vision: false });
      if (!answer.ok) return;
      text = answer.content.filter((c) => c.type === 'text').map((c) => unlist(c.text)).join('\n');
    } catch (err) {
      console.warn("Jell-E evil desktop: couldn't see the taskbar's buttons:", err.message);
      return;
    }
    if (generation !== this.generation || !this.on) return;
    this.buttons = parseButtons(text);
    for (const p of this.patches) sendTo(p.wins.skin, 'jelle:infect', { type: 'buttons', buttons: this.buttonsOn(p) });
  }

  /**
   * The windows in front of the desktop now ({ list, raw, at }), or null if
   * it can't tell. (Asking also asks the helper to go on telling of them,
   * unasked, as they move: _watchWindows.)
   */
  async _readWindows() {
    try {
      const answer = await this.helper.request('windows', { ignorePid: process.pid, max: MAX_WINDOWS, watch: true }, 4000);
      const raw = String(answer.windows || '');
      return { raw, list: parseWindows(raw), at: Number(answer.at) || 0 };
    } catch {
      return null; // (the helper's busy, or gone: next time)
    }
  }

  /**
   * Keeps up with the windows: the helper tells of every move the moment it
   * happens (a window being dragged: every step of the way), and their
   * sludge goes with them (_sawWindows). It's asked as well, now and then.
   */
  _watchWindows() {
    const generation = this.generation;
    this.helper.on('windows', (message) => {
      if (generation !== this.generation || !this.on) return;
      this.windowsTold = Date.now();
      this._sawWindows(String(message.windows || ''), Number(message.at) || 0);
    });
    const look = async () => {
      if (generation !== this.generation || !this.on) return;
      const now = await this._readWindows();
      if (generation !== this.generation || !this.on) return;
      if (now) this._sawWindows(now.raw, now.at);
      const told = Date.now() - this.windowsTold < TOLD_FOR;
      this._later(!told && Date.now() - this.windowsMoved < MOVING_FOR ? WINDOWS_MOVING : WINDOWS_STILL, look);
    };
    look();
  }

  /** The windows as the helper saw them at `at` (its clock): if that's news, the skins hear of it. */
  _sawWindows(raw, at) {
    // (an older look arriving after a newer one: left out. Its clock gone back a long way: it was restarted)
    if (at < this.windowsAt && this.windowsAt - at < 5000) return;
    this.windowsAt = at;
    if (raw === this.windowsRaw) return;
    this.windowsRaw = raw;
    this.windows = parseWindows(raw);
    this.windowsMoved = Date.now();
    for (const p of this.patches) {
      const mine = this._windowsOn(p);
      const key = JSON.stringify(mine);
      if (key === p.windowsKey) continue; // (nothing changed on this screen)
      p.windowsKey = key;
      sendTo(p.wins.skin, 'jelle:infect', { type: 'windows', windows: mine });
    }
  }

  /** The windows on a screen (any part of them), in its window's physical px, topmost first. */
  _windowsOn(p) {
    const r = p.phys;
    return this.windows
      .filter((w) => w.x < r.x + r.width && w.x + w.w > r.x && w.y < r.y + r.height && w.y + w.h > r.y)
      .map((w) => ({ id: w.id, x: w.x - r.x, y: w.y - r.y, w: w.w, h: w.h, app: w.app }));
  }

  /** Where the cursor is, for its eyes (under and skin): when it has moved. */
  _tellCursor() {
    if (this.game && this.game.on) return; // (its game is telling them, more often)
    const at = screen.dipToScreenPoint(screen.getCursorScreenPoint());
    if (this.cursor && Math.abs(at.x - this.cursor.x) < 3 && Math.abs(at.y - this.cursor.y) < 3) return;
    this.cursor = at;
    for (const p of this.patches) {
      const message = { type: 'cursor', at: { x: at.x - p.phys.x, y: at.y - p.phys.y }, w: p.phys.width };
      sendTo(p.wins.under, 'jelle:infect', message);
      sendTo(p.wins.skin, 'jelle:infect', message);
    }
  }

  /** The screen whose skin plays its music: the one Jell-E was on, or the first. */
  _musicPatch() {
    const j = this.jelle;
    const on = (p) => j && j.x >= p.phys.x && j.x < p.phys.x + p.phys.width && j.y >= p.phys.y && j.y < p.phys.y + p.phys.height;
    return this.patches.find(on) || this.patches[0] || null;
  }

  /** Its music keeps out of the way of a song Jell-E put on (or its revenge's score), and comes back after. */
  _keepQuiet() {
    const hush = !!this.quiet();
    if (hush === this.hushed) return;
    this.hushed = hush;
    const music = this._musicPatch();
    if (music) sendTo(music.wins.skin, 'jelle:infect', { type: 'music', on: !hush });
  }

  /** The icons on a screen, in its window's physical px. */
  iconsOn(p) {
    const r = p.phys;
    return this.icons
      .filter((i) => i.x >= r.x && i.x < r.x + r.width && i.y >= r.y && i.y < r.y + r.height)
      .map((i) => ({ name: i.name, x: i.x - r.x, y: i.y - r.y, size: i.size }));
  }

  /** The taskbar buttons on a screen's taskbar, in its window's physical px. */
  buttonsOn(p) {
    if (!p.bar) return [];
    const r = p.phys;
    const bar = p.bar;
    return this.buttons
      .map((b) => ({ name: b.name, x: b.x - r.x, y: b.y - r.y }))
      .filter((b) => b.x >= bar.x && b.x < bar.x + bar.w && b.y >= bar.y - 4 && b.y < bar.y + bar.h + 4);
  }

  // ---- timers -------------------------------------------------------------------------------

  _later(ms, fn) {
    const t = setTimeout(() => {
      this.timers.delete(t);
      fn();
    }, ms);
    this.timers.add(t);
  }

  _every(ms, fn) {
    this.intervals.push(setInterval(fn, ms));
  }

  _stopTimers() {
    // (the helper needn't go on telling of the windows: if it's running)
    this.helper.on('windows', null);
    if (this.helper.proc && this.windowsTold) this.helper.request('windows', { ignorePid: process.pid, max: 1, watch: false }).catch(() => {});
    this.windowsTold = 0;
    for (const t of this.timers) clearTimeout(t);
    this.timers.clear();
    for (const t of this.intervals) clearInterval(t);
    this.intervals = [];
    clearTimeout(this._refitTimer);
  }
}

/** Windows-MCP's Snapshot text can come as a JSON list of strings: the strings, joined. */
function unlist(text) {
  const s = String(text || '');
  if (!s.trimStart().startsWith('[')) return s;
  try {
    const list = JSON.parse(s);
    return Array.isArray(list) ? list.map(String).join('\n') : s;
  } catch {
    return s;
  }
}

/**
 * Taskbar buttons from a Windows-MCP Snapshot: [{ name, x, y }] (x, y: their
 * centres, physical px), the ones under a "Taskbar" window or with a
 * taskbar-ish label ("... running window", "... pinned"), other than "Show Desktop".
 */
function parseButtons(text) {
  const buttons = [];
  let inTaskbar = false;
  let depth = -1;
  for (const line of String(text).split(/\r?\n/)) {
    const indent = line.search(/[^\s│├└─]/);
    const win = /window "([^"]*)"/.exec(line);
    if (win) {
      inTaskbar = /taskbar/i.test(win[1]) || win[1] === '';
      depth = indent;
      continue;
    }
    const m = /\((-?\d+),\s*(-?\d+)\)\s+button "([^"]*)"/.exec(line);
    if (!m) continue;
    const name = m[3];
    if (/^show desktop$/i.test(name)) continue;
    const taskbarish = /running window|pinned/i.test(name);
    if (!taskbarish && !(inTaskbar && indent > depth)) continue;
    buttons.push({ name, x: Number(m[1]), y: Number(m[2]) });
  }
  return buttons;
}

/** The desktop helper's 'windows' answer ("id,x,y,w,h,app;...") -> [{ id, x, y, w, h, app }]. */
function parseWindows(raw) {
  const list = [];
  for (const part of String(raw || '').split(';')) {
    const n = part.split(',').map(Number);
    if (n.length !== 6 || n.some((v) => !Number.isFinite(v)) || n[3] <= 0 || n[4] <= 0) continue;
    list.push({ id: n[0] % 2147483647, x: n[1], y: n[2], w: n[3], h: n[4], app: n[5] === 1 });
  }
  return list;
}

module.exports = { Infection, parseButtons, parseWindows };
