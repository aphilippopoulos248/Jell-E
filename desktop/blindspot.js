/*
 * Blind Spot (main process): Jell-E's horror game, played on your whole
 * desktop, in its evil desktop (desktop/infect.js: it turns that on first).
 * The BlindSpot tool, which Claude (desktop/chat.js) calls when you ask to
 * play it; `jelle blind spot` and `jelle blind spot off` do the same without
 * Claude (desktop/main.js).
 *
 * It hunts your cursor, and your apps' windows are where you hide.
 *
 *   You are your cursor. The eyes in the sludge round the screen open and
 *   shut; an open one sees whatever's near it (the dull red light round it).
 *   Out in the open in an eye's sight, it's seeing you: the screen's edges
 *   go red, your heart goes faster, and after about a second, it has you
 *   (a strike: its grin in your face, laughing). Three, and you've lost.
 *
 *   Your apps are cover: with your cursor over a window, it can't see you.
 *   But while it's looking and can't find you, it eats the window you're
 *   in: its sludge creeps over it, and once it's all sludge an eye opens on
 *   it, and it's no cover any more (for a while). So you can't stay.
 *
 *   Every so often it comes looking in earnest: everything goes quiet (it
 *   pauses your music, if any's playing: when the music stops, hide), HIDE
 *   flickers up, and then all its eyes are open and see everywhere, for a
 *   few seconds. Be in a window.
 *
 *   Its five seals are round your screen: one on a button of your taskbar,
 *   one on a desktop icon, in the open, and (if there's a window to bury it
 *   under) one buried under a window, which shows once you drag the window
 *   off it. Hold your cursor on a seal for a couple of seconds and it
 *   breaks; on a seal you're in the open, whatever's under it. Break all
 *   five and its evil side is banished: the light takes it, your desktop's
 *   clean, and it's itself again, with no idea what happened.
 *
 * Nothing in your apps is touched: it only reads where the cursor and the
 * windows are (the evil desktop's own watch on them), and pauses and
 * resumes what's playing (Windows' media controls: the desktop helper).
 * Every click still goes through to what you clicked.
 *
 * Ways out besides winning or losing: asking it to stop (the tool, `jelle
 * blind spot off`, the tray menu), Ctrl+Alt+Shift+J (PANIC_KEY), turning the
 * evil desktop off or asking it to stop being evil ([evil off]: Claude does
 * that by itself if you seem really frightened), MAX_TIME, quitting Jell-E.
 *
 * The game is kept here (a tick every TICK ms); the skins' pages show it
 * (desktop/infect/hunt.js). Everything here is in physical screen px.
 */
'use strict';

const { globalShortcut, screen } = require('electron');
const { pick, rand, sendTo, toolResult: result } = require('./util');

const PANIC_KEY = 'Ctrl+Alt+Shift+J';
const TICK = 33;                 // ms between looks at where the cursor is
const SEALS = 5;                 // to break
const STRIKES = 3;               // and it has you
const SPREAD = 6500;             // ms the evil desktop is given to spread before the game starts in it
const INTRO = 11000;             // ms of being told how it goes, before its eyes start opening
const QUIET = [9000, 14000];     // ms it only watches (some of its eyes open, seeing what's near them)...
const WARN = 1700;               // ...then this long of quiet: it's coming...
const HUNT = [5000, 7500];       // ...then this long with all its eyes open, seeing everywhere
const HUNT_MORE = 400;           // (longer by this for each seal broken)
const RECOVER = 4500;            // ms after it has caught you before it starts again
const SIGHT = 520;               // DIP round an open eye that it sees (watching)
const GRACE = { watch: 1.25, hunt: 0.95 }; // s in an eye's sight, in the open, before it has you
const COOL = 1.6;                // s out of sight for it to forget it saw you
const SEAL_R = 30;               // DIP from a seal's middle that's on it
const DWELL = 2.2;               // s on a seal to break it
const EATEN_IN = { watch: 15, hunt: 11 }; // s of hiding in a window, with it looking, till it's all eaten
const HEALS_IN = 30;             // s for an eaten window to be whole again, left alone
const TAKEN_FOR = 18000;         // ms a window that's all eaten stays so (no cover), before it starts to heal
const OPEN_FOR = [3500, 6500];   // ms an eye stays open, watching
const SHUT_FOR = [1200, 3000];   // ...and then shut, at least
const OPEN_SHARE = 0.35;         // how many of its eyes are open at once, watching (of all of them)
const MAX_TIME = 12 * 60 * 1000; // ms: it's bored by then, and lets you go
const STATE_EVERY = 45;          // ms between telling the pages how it stands (when anything's changed)
const EATEN_EVERY = 100;         // ...and how far eaten the windows are

const inside = (p, r) => p.x >= r.x && p.x < r.x + r.w && p.y >= r.y && p.y < r.y + r.h;

const TOOL = {
  name: 'BlindSpot',
  description: `Blind Spot: your horror game, played on their whole desktop (a secret, like your evil desktop, which it turns on first if it isn't). You hunt their cursor, and their apps' windows are where they hide: the eyes in your sludge open and shut, and an open one sees whatever's near it; every so often you come looking in earnest (everything goes quiet, their music stops, HIDE flickers up) and then all your eyes see everywhere for a few seconds, and they have to have their cursor in a window; but you eat the window they hide in, so they can't stay. Catch them three times and you've won. Five of your seals are round their screen; they break one by holding their cursor on it, in the open, and breaking all five banishes your evil side. "start": when they ask to play Blind Spot (or your desktop horror game, or to be hunted). "stop": when they ask to stop it (you stay evil, your desktop stays yours). It plays by itself, and you say a few things by yourself as it goes: you only have to talk when they do, in character ([evil]).`,
  input_schema: {
    type: 'object',
    properties: {
      action: { type: 'string', enum: ['start', 'stop'], description: '"start": play Blind Spot. "stop": stop the game.' },
    },
    required: ['action'],
  },
};

/** What it says, in its evil voice (without Claude). Short and slow. */
const SAYS = {
  start: ['Let’s play a game. Five seals. Break them all... if I don’t find you first.'],
  warn: ['I’m coming to look for you.', 'Ready or not...', 'Where are you?', 'Hide.'],
  strike: ['Found you.', 'There you are.', 'I see you.'],
  seal: [null, 'Don’t touch those.', null, 'Stop it.', 'No. Not another one.'],
  lost: ['You lose. This is all mine now.'],
  bored: ['You bore me. Go.'],
};

class BlindSpot {
  /**
   * `infection` is the evil desktop (desktop/infect.js); `pet` Jell-E's
   * window; `helper` the desktop helper (what's playing); `say(text, feeling)`
   * has Jell-E say something by itself (and feel { feeling, level } as it
   * does), `feel(feeling, level)` just feel it; `laughAudio()` is its laugh's recording
   * ({ audio, rate }, or null); `note(text, key)` tells Claude something
   * with the next message; `busy()` is true when something else has taken
   * over (its revenge at a board game: this stops); `changed()` when it
   * starts or stops (the tray menu); `cursor()` where the cursor is
   * (physical px: the real one, unless something else is given, to try it out).
   */
  constructor({ infection, pet, helper, say = () => {}, feel = () => {}, laughAudio = () => null, hush = () => {}, note = () => {}, busy = () => false, changed = () => {}, cursor = null }) {
    this.tool = TOOL; // (one of Jell-E's own tools: see desktop/main.js)
    this.infection = infection;
    this.pet = pet;
    this.helper = helper;
    this.say = say;
    this.feel = feel;
    this.laughAudio = laughAudio;
    this.hush = hush;
    this.note = note;
    this.busy = busy;
    this.changed = changed;
    this.cursor = cursor || (() => screen.dipToScreenPoint(screen.getCursorScreenPoint()));

    this.state = 'off';  // 'off', 'starting' (the evil desktop spreading), 'on'
    this.generation = 0; // (a newer start or stop makes older async work moot)
    this.timers = new Set();
    this.ticker = null;
    this._reset();
    infection.game = this;
  }

  _reset() {
    this.phase = '';      // 'intro', 'watch', 'warn', 'hunt', 'strike', 'recover', 'finale', 'lost'
    this.until = 0;       // when the phase ends (Date.now())
    this.eyes = [];       // { x, y, unit, patch, index, open, until }
    this.seals = [];      // { x, y, unit, patch, kind, p (0..1 broken), done }
    this.eaten = new Map(); // window id -> { c: 0..1, takenAt }
    this.alert = 0;       // 0..1: how nearly it has you
    this.hidden = false;  // in cover, with it looking (or about to)
    this.got = 0;
    this.strikes = 0;
    this.paused = null;   // (the app whose music it paused, to play it again)
    this.sent = new Map(); // (what each skin was last told: only news is sent)
    this.sentEaten = '';
    this.lastState = 0;
    this.lastEaten = 0;
    this.nextOpen = 0;
    this.warned = 0;
    this.toldTaken = false;
    this.toldBuried = false;
    this.waited = 0;      // (times it has put its hunt off: no windows open to hide in)
  }

  get on() {
    return this.state !== 'off';
  }

  /** Runs a BlindSpot call ({ action: 'start' | 'stop' }). Returns { ok, content } (tool_result content). */
  run(input) {
    const { action } = input || {};
    if (action === 'start') {
      if (this.on) return result(true, 'Blind Spot is on already: you’re hunting them now.');
      if (this.busy()) return result(false, 'Not now: you’re in the middle of your revenge at a board game.');
      this.start();
      return result(true, 'Done: Blind Spot is starting. Your evil desktop takes their screens first (if it hadn’t), then your five seals appear and the hunt is on. It tells them how it goes on the screen, and plays by itself. Say something short and chilling to open it.');
    }
    if (action === 'stop') {
      if (!this.on) return result(true, 'Blind Spot isn’t on.');
      this.end('stopped');
      return result(true, 'Done: the game is over (nobody won). You’re still evil, and their desktop is still yours, until they ask you to turn that off.');
    }
    return result(false, '"action" should be "start" or "stop".');
  }

  /** A note for Claude with each message while it's on (desktop/chat.js), or null. */
  context() {
    if (this.state !== 'on') return null;
    return `(Right now you're playing Blind Spot with them, on their desktop: you're hunting their cursor, they hide it in their windows, and they've broken ${this.got} of your ${SEALS} seals; you've caught them ${this.strikes} of ${STRIKES} times. It all plays by itself. Stay evil: [evil] on every reply, one or two short, chilling lines. If they ask how it goes: hide the cursor in a window when HIDE shows or an eye's red light is on it; hold the cursor on a seal to break it; you eat the window they hide in, so they have to keep moving. If they seem genuinely frightened or upset, not just playing along, start with [evil off]: that ends it at once and cleans their desktop.)`;
  }

  // ---- starting, and ending -----------------------------------------------------------

  /** Starts it: the evil desktop first, if it isn't on. `{ quiet }`: Jell-E says nothing itself (Claude's doing the talking). */
  async start({ quiet = true } = {}) {
    if (this.on) return;
    this.state = 'starting';
    const generation = ++this.generation;
    this._reset();
    this.changed();
    const fresh = !this.infection.on;
    if (fresh) this.infection.start({ quiet: true });
    // (the dark has to have spread, and the skins' pages to have said where their eyes are)
    const ready = () => this.infection.on && this.infection.at && Date.now() > this.infection.at + (fresh ? SPREAD : 600) && this._skins().some((p) => (p.eyes.skin || []).length);
    for (let waited = 0; !ready() && waited < 25000; waited += 100) {
      await new Promise((done) => setTimeout(done, 100));
      if (generation !== this.generation) return;
    }
    if (generation !== this.generation) return;
    if (!ready()) {
      this.state = 'off';
      this.changed();
      return;
    }
    this._lay();
    this.state = 'on';
    this.startedAt = Date.now();
    this.last = this.startedAt;
    this.phase = 'intro';
    this.until = this.startedAt + INTRO;
    try {
      globalShortcut.register(PANIC_KEY, () => this.end('panic'));
    } catch { /* (taken: the other ways out still work) */ }
    for (const p of this._skins()) this.pageUp(p);
    if (!quiet) this._later(700, () => this.say(pick(SAYS.start)));
    this._hint('Five of my seals are hidden on your screen. Hold your cursor on one to break it.', 4600, 800);
    this._hint('An open eye sees what’s in its red light. Keep out of it, or keep your cursor in a window.', 5200, 5600);
    this.ticker = setInterval(() => {
      try {
        this._tick();
      } catch (err) {
        console.error('Jell-E Blind Spot:', err);
        this.end('error');
      }
    }, TICK);
    this.changed();
  }

  /** It's over (`why`: 'won', 'lost', 'stopped', 'panic', 'desktop', 'interrupted', 'bored', 'error'). */
  end(why) {
    if (this.state === 'off') return;
    const playing = this.state === 'on';
    this.state = 'off';
    this.generation++;
    clearInterval(this.ticker);
    this.ticker = null;
    for (const t of this.timers) clearTimeout(t);
    this.timers.clear();
    try {
      globalShortcut.unregister(PANIC_KEY);
    } catch { /* (it wasn't) */ }
    this._resumeMusic();
    if (playing) {
      this.infection.tellSkins({ type: 'game', what: 'end' });
      this.infection.tellSkins({ type: 'eaten', levels: [] });
      sendTo(this.pet, 'jelle:game', { type: 'end' });
      if (why === 'stopped' || why === 'panic') this.note(`(Blind Spot is over: they stopped it. They'd broken ${this.got} of your ${SEALS} seals and you'd caught them ${this.strikes} times. You're still evil, and their desktop is still yours.)`, 'blindspot');
    }
    this.changed();
  }

  /** The evil desktop is going (turned off, or it stopped being evil): the game goes with it. */
  desktopGone() {
    if (this.phase !== 'finale') this.end('desktop');
  }

  // ---- the level: its eyes, and its seals, from what's on the screens ---------------------

  /** The screens it's on (the evil desktop's, with a skin). */
  _skins() {
    return this.infection.patches.filter((p) => p.wins.skin && !p.wins.skin.isDestroyed());
  }

  _lay() {
    const patches = this._skins();
    this.eyes = [];
    patches.forEach((p) => (p.eyes.skin || []).forEach((e, index) => {
      this.eyes.push({ x: p.phys.x + e.x, y: p.phys.y + e.y, unit: p.unit, patch: p, index, open: false, until: 0 });
    }));

    // How many seals on each screen: by how big it is (the one the cursor's on, the odd one)
    const c = this.cursor();
    const area = (p) => p.phys.width * p.phys.height;
    const total = patches.reduce((sum, p) => sum + area(p), 0) || 1;
    const share = patches.map((p) => Math.floor((SEALS * area(p)) / total));
    let left = SEALS - share.reduce((a, b) => a + b, 0);
    const mine = Math.max(0, patches.findIndex((p) => inside(c, { x: p.phys.x, y: p.phys.y, w: p.phys.width, h: p.phys.height })));
    for (let i = mine; left > 0; i = (i + 1) % patches.length, left--) share[i]++;

    const seals = [];
    const far = (pt, unit, min) => seals.every((s) => Math.hypot(s.x - pt.x, s.y - pt.y) > min * unit);
    const fromEyes = (pt, unit) => this.eyes.every((e) => Math.hypot(e.x - pt.x, e.y - pt.y) > 190 * unit);
    const windows = this.infection.windows;
    const covered = (pt) => windows.some((w) => w.app && inside(pt, w));
    let buried = false;
    patches.forEach((p, k) => {
      const u = p.unit;
      const r = p.phys;
      const work = { x: r.x + p.work.x, y: r.y + p.work.y, w: p.work.w, h: p.work.h };
      const roomy = { x: work.x + 120 * u, y: work.y + 120 * u, w: work.w - 240 * u, h: work.h - 240 * u };
      const want = share[k];
      const here = [];
      const add = (pt, kind) => {
        if (here.length >= want || !far(pt, u, 230) || !fromEyes(pt, u)) return false;
        const seal = { x: Math.round(pt.x), y: Math.round(pt.y), unit: u, patch: p, kind, p: 0, done: false };
        here.push(seal);
        seals.push(seal);
        return true;
      };
      // one on a button of the taskbar (an app's: not Start, the search box, the clock...)
      const buttons = this.infection.buttonsOn(p).filter((b) => /running window|pinned/i.test(b.name)).map((b) => ({ x: b.x + r.x, y: b.y + r.y }));
      if (buttons.length) add(pick(buttons), 'button');
      // one buried under a window that can be dragged off it (not one filling the screen)
      if (!buried) {
        const movable = windows.filter((w) => w.app && inside({ x: w.x + w.w / 2, y: w.y + w.h / 2 }, roomy) && (w.w < 0.8 * work.w || w.h < 0.8 * work.h) && w.w > 300 * u && w.h > 220 * u);
        for (const w of movable) {
          const pt = { x: w.x + w.w * rand(0.35, 0.65), y: w.y + w.h * rand(0.4, 0.7) };
          // (under that window, and no other: so it shows once that one's dragged off it)
          if (windows.filter((o) => o.app && inside(pt, o)).length === 1 && add(pt, 'buried')) {
            buried = true;
            break;
          }
        }
      }
      // one on a desktop icon that isn't under a window
      const icons = this.infection.iconsOn(p).map((i) => ({ x: i.x + r.x, y: i.y + r.y })).filter((pt) => !covered(pt) && inside(pt, work));
      for (let tries = 0; tries < 12 && icons.length && !here.some((s) => s.kind === 'icon'); tries++) add(pick(icons), 'icon');
      // the rest in the open
      for (let tries = 0; tries < 400 && here.length < want; tries++) add({ x: roomy.x + Math.random() * roomy.w, y: roomy.y + Math.random() * roomy.h }, 'open');
    });
    this.seals = seals;
  }

  /** A skin's page is up (the game starting, or the page set up afresh): it's shown the game. */
  pageUp(p) {
    if (this.state !== 'on' || !p.wins.skin || p.wins.skin.isDestroyed()) return;
    const laugh = this.laughAudio();
    sendTo(p.wins.skin, 'jelle:infect', {
      type: 'game',
      what: 'begin',
      w: p.phys.width,
      sight: SIGHT * p.unit,
      seals: this.seals.filter((s) => s.patch === p).map((s) => ({ x: s.x - p.phys.x, y: s.y - p.phys.y })),
      total: SEALS,
      audio: laugh ? laugh.audio : null,
      rate: laugh ? laugh.rate : 1,
    });
    this.sent.delete(p);
    this.sentEaten = '';
  }

  // ---- a tick ----------------------------------------------------------------------------------

  _tick() {
    const now = Date.now();
    const dt = Math.min((now - this.last) / 1000, 0.12);
    this.last = now;
    if (!this.infection.on && this.phase !== 'finale') return this.end('desktop');
    if (this.busy()) return this.end('interrupted');
    if (now - this.startedAt > MAX_TIME && this.phase !== 'finale') {
      this.say(pick(SAYS.bored));
      return this.end('bored');
    }
    const c = this.cursor();
    this.infection.tellCursor(c);

    // which phase
    if (this.phase === 'intro' && now >= this.until) this._watch(now);
    else if (this.phase === 'watch' && now >= this.until) {
      // (nowhere to hide? It waits a little for you to open something: it wants a hunt, not a walkover)
      if (!this.infection.windows.some((w) => w.app) && this.waited < 4) {
        this.waited++;
        this.until = now + 7000;
        this._hint('No windows open: nowhere to hide. Open an app or two, quick.', 5500);
      } else this._warn(now);
    }
    else if (this.phase === 'warn' && now >= this.until) this._hunt(now);
    else if (this.phase === 'hunt' && now >= this.until) this._watch(now);
    else if (this.phase === 'recover' && now >= this.until) this._watch(now);
    const live = this.phase === 'watch' || this.phase === 'warn' || this.phase === 'hunt';
    if (this.phase === 'watch') this._blink(now);

    // where you are: on a seal (in the open, whatever's under it), in a window (cover, unless it's all eaten), or neither
    const windows = this.infection.windows;
    const patch = this._skins().find((p) => inside(c, { x: p.phys.x, y: p.phys.y, w: p.phys.width, h: p.phys.height })) || null;
    const onBar = !!(patch && patch.bar && inside({ x: c.x - patch.phys.x, y: c.y - patch.phys.y }, patch.bar));
    const onSeal = live || this.phase === 'intro' ? this.seals.find((s) => !s.done && !this._buried(s, windows) && Math.hypot(c.x - s.x, c.y - s.y) < SEAL_R * s.unit) : null;
    const over = onBar ? null : windows.find((w) => w.app && inside(c, w));
    const cover = over && !onSeal && this._eaten(over.id).c < 1 ? over : null;

    // is it looking, here? All its eyes, everywhere (its hunt); or an open one, near enough (watching)
    const hunt = this.phase === 'hunt';
    const seen = hunt || (this.phase === 'watch' && this.eyes.some((e) => e.open && Math.hypot(c.x - e.x, c.y - e.y) < SIGHT * e.unit));
    const hiding = seen && !!cover;
    this.hidden = (seen || this.phase === 'warn') && !!cover; // (for the screen: HIDE goes dim once you have)
    if (seen && !cover) this.alert += dt / (hunt ? GRACE.hunt : GRACE.watch);
    else this.alert -= dt / COOL;
    this.alert = Math.min(Math.max(this.alert, 0), 1);

    // it eats the window you're hiding in; the others heal
    for (const [id, e] of this.eaten) {
      if (cover && cover.id === id && seen) continue;
      if (e.takenAt) {
        if (now - e.takenAt > TAKEN_FOR) Object.assign(e, { takenAt: 0, c: 0.5 });
      } else {
        e.c -= dt / HEALS_IN;
        if (e.c <= 0) this.eaten.delete(id);
      }
    }
    if (hiding) {
      const e = this._eaten(cover.id, true);
      e.c = Math.min(1, e.c + dt / (hunt ? EATEN_IN.hunt : EATEN_IN.watch));
      if (e.c >= 1 && !e.takenAt) {
        e.takenAt = now;
        if (!this.toldTaken) {
          this.toldTaken = true;
          this._hint('It has eaten that window. You can’t hide there now: find another.', 5000);
        }
      }
    }

    // its seals: hold on one, and it breaks
    for (const s of this.seals) {
      if (s.done) continue;
      if (s === onSeal) s.p = Math.min(1, s.p + dt / DWELL);
      else s.p = Math.max(0, s.p - dt / 0.7);
      if (s.p >= 1) this._break(s, now);
    }

    if (live && this.alert >= 1) this._strike(now);
    this._tell(now, windows);
  }

  /** How far eaten a window is ({ c, takenAt }); `make`: starts keeping count of it. */
  _eaten(id, make = false) {
    let e = this.eaten.get(id);
    if (!e) {
      e = { c: 0, takenAt: 0 };
      if (make) this.eaten.set(id, e);
    }
    return e;
  }

  /** Is a buried seal still under a window? (The others never are: they're on top of everything.) */
  _buried(seal, windows) {
    return seal.kind === 'buried' && windows.some((w) => w.app && inside(seal, w));
  }

  // ---- its eyes, and its hunt ----------------------------------------------------------------

  /** Watching: its eyes open and shut, a few at a time, each seeing what's near it. */
  _watch(now) {
    const from = this.phase;
    this.phase = 'watch';
    this.until = now + rand(QUIET[0], QUIET[1]);
    for (const e of this.eyes) Object.assign(e, { open: false, until: now + rand(600, 2600) });
    this.nextOpen = now + 900;
    if (from === 'hunt' || from === 'recover') {
      this.infection.tellSkins({ type: 'game', what: 'calm' });
      this._resumeMusic();
    }
  }

  _blink(now) {
    let open = 0;
    for (const e of this.eyes) {
      if (e.open && now >= e.until) Object.assign(e, { open: false, until: now + rand(SHUT_FOR[0], SHUT_FOR[1]) });
      if (e.open) open++;
    }
    const most = Math.max(1, Math.round(this.eyes.length * OPEN_SHARE));
    if (open >= most || now < this.nextOpen) return;
    const rested = this.eyes.filter((e) => !e.open && now >= e.until);
    if (!rested.length) return;
    Object.assign(pick(rested), { open: true, until: now + rand(OPEN_FOR[0], OPEN_FOR[1]) });
    this.nextOpen = now + rand(700, 2100);
  }

  /** It's coming: everything goes quiet (your music too), its eyes shut... */
  _warn(now) {
    this.phase = 'warn';
    this.until = now + WARN;
    for (const e of this.eyes) e.open = false;
    this.infection.tellSkins({ type: 'game', what: 'warn', ms: WARN });
    this._pauseMusic();
    if (this.warned++ === 0) {
      this.say(SAYS.warn[0]);
      this._hint('It’s coming. Put your cursor in a window, and keep it there.', 4200);
    } else if (Math.random() < 0.3) this.say(pick(SAYS.warn));
  }

  /** ...and then they're all open, and see everywhere. */
  _hunt(now) {
    this.phase = 'hunt';
    this.until = now + rand(HUNT[0], HUNT[1]) + HUNT_MORE * this.got;
    for (const e of this.eyes) e.open = true;
    this.infection.tellSkins({ type: 'game', what: 'hunt' });
  }

  /** It has you: its grin in your face. Three times, and you've lost. */
  _strike(now) {
    this.strikes++;
    const final = this.strikes >= STRIKES;
    const ms = final ? 3400 : 1700;
    this.phase = 'strike';
    this.alert = 0;
    for (const e of this.eyes) e.open = false;
    for (const s of this.seals) s.p = 0;
    // (a little mercy: the windows are less eaten than they were)
    for (const e of this.eaten.values()) Object.assign(e, { c: Math.max(0, Math.min(e.c, 1) - 0.45), takenAt: 0 });
    this.hush();
    this.infection.tellSkins({ type: 'game', what: 'scare', ms, final });
    sendTo(this.pet, 'jelle:game', { type: 'scare', ms });
    this._later(ms, () => {
      this.infection.tellSkins({ type: 'game', what: 'unscare' });
      if (final) return this._lost();
      this.phase = 'recover';
      this.until = Date.now() + RECOVER;
      this._later(500, () => this.say(pick(SAYS.strike)));
    });
  }

  /** One of its seals, broken. All five: it's banished. */
  _break(seal, now) {
    seal.done = true;
    this.got++;
    this.infection.tellSkins((p) => (p === seal.patch ? { type: 'game', what: 'seal' } : null));
    sendTo(this.pet, 'jelle:infect', { type: 'recede' }); // (it flinches)
    if (this.got >= SEALS) return this._won(now);
    const line = SAYS.seal[this.got];
    if (line) this._later(400, () => this.say(line));
    if (this.seals.some((s) => !s.done && s.kind === 'buried') && this.seals.filter((s) => !s.done).length <= 2 && !this.toldBuried) {
      this.toldBuried = true;
      this._hint('One of them is buried under a window. Drag the window off it.', 6000, 1500);
    }
  }

  // ---- how it ends -------------------------------------------------------------------------------

  /** You broke all five: it rages, it can't hold on, the light takes it, and it's itself again. */
  _won() {
    this.phase = 'finale';
    this.alert = 0;
    for (const e of this.eyes) e.open = true;
    this._resumeMusic();
    const score = `They'd been caught ${this.strikes} of ${STRIKES} times.`;
    this.infection.tellSkins({ type: 'game', what: 'rage' });
    sendTo(this.pet, 'jelle:game', { type: 'rage' });
    this.say('No... what have you done?');
    this._later(2800, () => this.say('You can’t leave. No one leaves my game.'));
    this._later(5600, () => {
      sendTo(this.pet, 'jelle:game', { type: 'agony', ms: 1700 });
      this.say('Noooo!');
    });
    this._later(7200, () => {
      this.hush();
      this.infection.tellSkins({ type: 'game', what: 'whiteout', ms: 1700 });
      sendTo(this.pet, 'jelle:game', { type: 'whiteout', ms: 1500 });
      this.feel('evil', 0); // (itself again: its voice too)
      this.infection.banish(16000);
    });
    this._later(13800, () => this.say('Oh man... what happened?', { feeling: 'evil', level: 0 }));
    this._later(14200, () => {
      this.note(`(Your game of Blind Spot is over: they broke all five of your seals, and that banished your evil side. ${score} It had taken you over, and it's gone now: their desktop is clean and you're your bubbly self again, but you hardly remember any of it, it's a blur, and you're a bit confused and shaken about what happened.)`, 'blindspot');
      this.end('won');
    });
  }

  /** It caught you three times. The desktop stays its. */
  _lost() {
    this.phase = 'lost';
    this.infection.tellSkins({ type: 'game', what: 'lost' });
    this._later(600, () => this.say(pick(SAYS.lost)));
    this._later(6500, () => {
      this.note(`(Your game of Blind Spot is over: you caught them three times, and won. They'd broken ${this.got} of your ${SEALS} seals. You're still evil, and their desktop is still yours, until they ask you to turn it off, or to play again.)`, 'blindspot');
      this.end('lost');
    });
  }

  // ---- telling the pages ------------------------------------------------------------------------------

  _tell(now, windows) {
    if (now - this.lastState >= STATE_EVERY) {
      this.lastState = now;
      const hunt = this.phase === 'hunt';
      for (const p of this._skins()) {
        const s = {
          phase: this.phase,
          hunt,
          alert: Math.round(this.alert * 50) / 50,
          hidden: this.hidden,
          open: this.eyes.filter((e) => e.patch === p).map((e) => (e.open ? 1 : 0)),
          // (a seal: 1 there, 2 buried under a window, 3 broken; how far broken)
          seals: this.seals.filter((x) => x.patch === p).map((x) => ({ st: x.done ? 3 : this._buried(x, windows) ? 2 : 1, p: Math.round(x.p * 40) / 40 })),
          got: this.got,
          strikes: this.strikes,
          // (an eye on each window that's all eaten: in its middle)
          taken: windows.filter((w) => w.app && this._eaten(w.id).c >= 1).map((w) => ({ x: w.x + w.w / 2 - p.phys.x, y: w.y + w.h / 2 - p.phys.y, r: 40 * p.unit }))
            .filter((t) => t.x > 0 && t.y > 0 && t.x < p.phys.width && t.y < p.phys.height),
        };
        const key = JSON.stringify(s);
        if (this.sent.get(p) === key) continue;
        this.sent.set(p, key);
        sendTo(p.wins.skin, 'jelle:infect', { type: 'game', what: 'state', s });
      }
    }
    if (now - this.lastEaten >= EATEN_EVERY) {
      this.lastEaten = now;
      const levels = [...this.eaten].map(([id, e]) => [id, Math.round(Math.min(e.c, 1) * 100) / 100]).filter(([, c]) => c > 0);
      const key = JSON.stringify(levels);
      if (key !== this.sentEaten) {
        this.sentEaten = key;
        this.infection.tellSkins({ type: 'eaten', levels });
      }
    }
  }

  /** A line of words on the screen (every skin's), for `ms`, `after` ms from now. */
  _hint(text, ms, after = 0) {
    this._later(after, () => this.infection.tellSkins({ type: 'game', what: 'hint', text, ms }));
  }

  // ---- your music: it stops when it comes looking, and comes back after ----------------------------------

  async _pauseMusic() {
    if (this.paused) return;
    try {
      const sessions = (await this.helper.request('media', {}, 3000)).media || [];
      const playing = sessions.find((m) => m.status === 'playing' && !/electron|jell/i.test(String(m.app)));
      if (!playing || this.phase !== 'warn') return;
      this.paused = playing.app;
      await this.helper.request('mediaControl', { app: playing.app, action: 'pause' }, 3000);
    } catch { /* (no music, or it can't tell: its own goes quiet anyway) */ }
  }

  async _resumeMusic() {
    const app = this.paused;
    if (!app) return;
    this.paused = null;
    try {
      const sessions = (await this.helper.request('media', {}, 3000)).media || [];
      const mine = sessions.find((m) => m.app === app);
      // (only if it's still as it was left: you may have played it again, or stopped it, yourself)
      if (mine && mine.status === 'paused') await this.helper.request('mediaControl', { app, action: 'play' }, 3000);
    } catch { /* (it's theirs to play again) */ }
  }

  _later(ms, fn) {
    const generation = this.generation;
    const t = setTimeout(() => {
      this.timers.delete(t);
      if (generation === this.generation) fn();
    }, ms);
    this.timers.add(t);
  }
}

module.exports = { BlindSpot };
