/*
 * Jell-E's revenge (main process): it caught you cheating at tic-tac-toe,
 * four in a row or crazy eights, so it turned evil (desktop/games.js), and
 * now it takes over your computer. Every screen goes black. On the one it's
 * on, a demonic board of the same game fills the screen
 * (desktop/game/game.html, `mode=evil`, `game=four` for four in a row,
 * `game=cards` for crazy eights: its own deck, rotten, the backs of its
 * cards all eyes, and rigged: RULES.crazyeights): claw marks for lines, your
 * moves scratched in, its eyes that open (or drop into the columns) and
 * watch your cursor, a sigil turning slowly behind it all, creepy music made on the
 * spot (desktop/game/horror.js). The others are just dark (`mode=curtain`).
 * Jell-E looms beside the board, big, staring at you (js/main.js: 'jelle:game'
 * loom), and lunges at the board with each move.
 *
 * You can't leave until you beat it. The windows can't be closed, moved or
 * minimized, they stay on top of everything and take the keyboard back if
 * it goes elsewhere (_guard). Each round you go first, against the clock
 * (TURN_TIME: run out and it plays your move for you, badly). It plays
 * nearly perfectly, but slips now and then (SLIP: a little more each
 * round), and a slip is your only way out. (Each game's rules, and how
 * hard it plays it round by round: RULES.) Every so often, rarely, it
 * jumpscares you: the music stops, nothing happens for a moment, and then
 * its grin is in your face, filling the screen, laughing at you (the board's
 * page draws it: desktop/game/grin.js; Jell-E itself keeps out of sight
 * meanwhile: 'jelle:game' scare; _scare). Beat it and that breaks it: evil
 * is beaten (_finale). It can't believe it, shocked and scared, its grin
 * turned into a gaping frown ("What's happening?!"); light breaks through
 * the crack in its eyes and floods the screen, the dark lifts, a hopeful
 * tune plays, and it's itself again, dazed, with no idea what came over it
 * ("Oh man... what happened?").
 *
 * Ways out besides winning (so a prank never really traps anyone):
 * Ctrl+Alt+Shift+J (PANIC_KEY) ends it at once; Claude can end it by
 * snapping Jell-E out of being evil ([evil off]: told to, if they seem
 * really frightened); after MAX_ROUNDS rounds it lets you go, bored; after
 * MAX_TIME it's over whatever happens; anything going wrong in here ends it;
 * and quitting Jell-E (or Ctrl+Alt+Del, sign out) takes it all away.
 */
'use strict';

const { app, BrowserWindow, globalShortcut, screen } = require('electron');
const path = require('path');
const T = require('./tictactoe');
const F = require('./fourinarow');
const C = require('./crazyeights');
const { sendTo } = require('./util');

const PANIC_KEY = 'Ctrl+Alt+Shift+J';
const MAX_TIME = 10 * 60 * 1000;   // ms: it's over by then, whatever happens
const MAX_ROUNDS = 8;              // ...or after this many rounds: it lets you go
const SLIP = [0.04, 0.07, 0.12, 0.18, 0.28, 0.4, 0.6, 1]; // (against someone who plays it straight: about 1 in 10 get out in round 1, half by round 3 or 4, nearly all by 6) // the chance it slips on a move, round by round (desktop/tictactoe.js)
const TURN_TIME = [10000, 9000, 8000, 7500, 7000, 6500, 6000, 6000]; // ms you have for a move, round by round
const THINK = [900, 2100];         // ms it takes over its move...
const THINK_LONG = [3000, 4200];   // ...or, now and then (LONG), unnervingly long
const LONG = 0.15;
const INTRO = 9500;                // ms from the screens going black to your first move
const NEXT_ROUND = { win: 4600, draw: 3400 }; // ms after a round ends that the next starts (it won; a draw)
const SCARE_FIRST = [30000, 50000]; // ms into the game for the first jumpscare...
const SCARE_EVERY = [70000, 120000]; // ...and between the next ones
const MAX_SCARES = 3;              // (and one more as you win)
const SCARE_MS = 1700;             // how long its grin's in your face (its laugh's first few "ha"s: horror.js laugh)
// You beat it (_finale): ms from your winning move to each beat of the climax (its
// lines, the cracks of light, its hell fighting back, its lunges, its "Noooo!",
// the white-out and how long it's out of sight in it), the screen being yours
// again (click-through), its "what happened?", and the end (its tune over).
const FINALE = {
  cry1: 700, rift1: 2300, cry2: 3500, rift2: 4500, rage: 5600, lunge1: 7400, rift3: 8900, lunge2: 9700,
  agony: 11400, whiteout: 13000, white: 1200, free: 15000, confused: 20600, end: 29000,
};
const SNAP_LATE = 3500;            // ms: caught you cheating, its grin's in your face by then, whether the page has said so or not (snap)
const SNAP_AFTER = 400;            // ms from its grin going (caught you: the snap) to the intro going on, in the dark
const HUSH = [1600, 3200];         // ms of silence before it jumps out at you
const FAKE_EVERY = [45000, 80000]; // ms between moments of dread when nothing jumps out after all
const GUARD = 400;                 // ms between checks that the windows are still on top, in front, with the keyboard
const KEEP_EVIL = 45000;           // ms between reminders to the page to stay evil (it'd snap out of it by itself after a while)
const TAUNT = { move: 0.4, block: 0.7, almost: 0.6 }; // how often it says something after its move

const rand = (a, b) => a + Math.random() * (b - a);
const pick = (list) => list[Math.floor(Math.random() * list.length)];

/**
 * The games it can take its revenge with. A move is a square (tic-tac-toe),
 * a column (four in a row) or a card (crazy eights: desktop/crazyeights.js):
 * `fresh(round)` a new board, `moves` the ones you can make, `play` makes
 * one (and says which cell it took, or the card), `wins(board, mark)` the
 * moves that would win for `mark` right now, `choose` its move. How hard it
 * plays, round by round: `slip`, the chance it slips on a move; `turnTime`,
 * ms you have for a move; and after `maxRounds` it lets you go. `query` goes
 * to the board's page (which board to draw). Crazy eights has more: `again`
 * (a card drawn: the same player goes on), `view` (what the page is shown:
 * not its hand) and `says` (something it says as a round starts).
 */
const RULES = {
  tictactoe: {
    name: 'tic-tac-toe',
    query: {},
    fresh: () => Array(9).fill(null),
    moves: (b) => T.empty(b),
    play: (b, cell, mark) => {
      b[cell] = mark;
      return cell;
    },
    outcome: T.outcome,
    wins: (b, mark) => T.threats(b, mark),
    choose: (b, slip) => T.choose(b, 'O', { slip }),
    slip: SLIP,
    turnTime: TURN_TIME,
    maxRounds: MAX_ROUNDS,
  },
  fourinarow: {
    name: 'four in a row',
    query: { game: 'four' },
    fresh: F.fresh,
    moves: F.open,
    play: (b, col, mark) => F.drop(b, col, mark),
    outcome: F.outcome,
    wins: (b, mark) => F.winningCols(b, mark),
    choose: (b, slip) => F.choose(b, 'O', { depth: 6, slip }),
    // (a round takes longer, and a careful player can beat it without a slip: fewer rounds, more time for a move)
    slip: [0.03, 0.06, 0.1, 0.16, 0.25, 0.4],
    turnTime: [15000, 14000, 13000, 12000, 11000, 10000],
    maxRounds: 6,
  },
  crazyeights: {
    name: 'crazy eights',
    query: { game: 'cards' },
    // Its deck, its rules: you're dealt more cards than it is, and it gets the
    // 8s; less so round by round (RIG). It sees your hand, too (`peek`).
    // (Simulated against a careful player: about 1 in 5 get out in round 1,
    // half by round 3, 9 in 10 by round 6; RIG and slip below.)
    fresh: (round = 1) => C.fresh(rigged(round)),
    moves: (b) => C.moves(b, 'X'),
    play: (b, move, mark) => {
      const did = C.play(b, move, mark);
      return did && did.card !== undefined ? did.card : -1;
    },
    again: C.again,
    outcome: C.outcome,
    wins: (b, mark) => C.winning(b, mark),
    choose: (b, slip) => C.choose(b, 'O', { slip, peek: true }),
    view: (b) => ({
      you: b.hands.X, me: b.hands.O.length, top: C.top(b), suit: b.suit, deck: b.deck.length,
      playable: b.hands.X.filter((card) => C.fits(b, card)), canDraw: C.canDraw(b),
    }),
    says: ['My deck. My rules.', 'Count your cards.', null, 'Still here?', null, 'Last chance.'],
    slip: [0, 0, 0.05, 0.1, 0.15, 0.25],
    turnTime: [12000, 11000, 10000, 9500, 9000, 8500],
    maxRounds: 6,
  },
};

// Crazy eights, its revenge: how many cards you each get, and how many of the 8s it does, round by round.
const RIG = [
  { X: 10, O: 5, eights: 2 },
  { X: 9, O: 5, eights: 2 },
  { X: 9, O: 6, eights: 1 },
  { X: 8, O: 6, eights: 1 },
  { X: 8, O: 7, eights: 0 },
  { X: 7, O: 7, eights: 0 },
];
function rigged(round) {
  const r = RIG[Math.min(Math.max(round, 1) - 1, RIG.length - 1)];
  return {
    hand: { X: r.X, O: r.O },
    // (its 8s go where its hand is dealt from: just under yours, at the top of the deck)
    deal: (deck) => {
      for (let k = 0; k < r.eights; k++) {
        const at = deck.findIndex((c, i) => C.isEight(c) && i < deck.length - r.X - r.O);
        if (at < 0) break;
        const [eight] = deck.splice(at, 1);
        deck.splice(deck.length - r.X, 0, eight);
      }
    },
  };
}

/** What it says, in its evil voice (without Claude). Short and slow: it's a horror villain. */
const SAYS = {
  move: ['There.', 'Your move.', 'Tick... tock...', 'Hurry.', 'I can wait forever.', 'I see you thinking.', 'Careful...', 'Look at me.', "I'm not looking away this time.", 'Eyes on you.'],
  block: ['No.', 'I saw that.', 'Not like that.', 'Nice try.', 'No cheating now.'],
  almost: ['Almost...', 'One more...', 'Can you see it?'],
  win: ['Again.', 'You lose.', 'Mine.', "You're never leaving.", 'One more time.'],
  draw: ['Again.', 'Nobody leaves on a draw.', 'Not good enough.'],
  slow: ['Too slow.', "I'll play for you, then.", "Time's up."],
};

// Quitting Jell-E (jelle off, the tray menu) ends it first: its windows
// close then, and only then. (They are not made closable: false: in
// Electron that would stop Jell-E from quitting at all.)
let quitting = false;
let current = null; // (the revenge that's on)
let watching = false;
function watchQuit() {
  if (watching) return;
  watching = true;
  app.on('before-quit', () => {
    quitting = true;
    if (current && !current.over) current.end('quit');
  });
}

class Revenge {
  /**
   * `pet` and `prompt` are Jell-E's windows, `display` the screen it's on
   * (the board goes there). `say`, `feel` and `laugh` are as for
   * desktop/games.js (`laughAudio()`: its laugh's recording, { audio, rate },
   * for the board's page to laugh in your face with); `wait` is ms to give its turning evil before the
   * screens go black; `game` which game ('tictactoe' or 'fourinarow');
   * `snap`: it caught you cheating, and it starts with it snapping, `snap.lead`
   * ms from now (its windows come up meanwhile, unseen), its grin in your
   * face, laughing, for `snap.ms` (the board's page: it says when: 'scared');
   * Jell-E turns evil then, out of sight, and `snap.onSnap()` is called (the
   * cute board's put away, behind it). Its other screens go dark then too.
   * `onEnd(why, { round, score, game })` is called once it's over ('won',
   * 'bored', 'time', 'panic', 'mercy', 'quit' or 'error'; `game` its name).
   */
  constructor({ pet, prompt, display, say, feel, laugh, laughAudio = () => null, hush = () => {}, snap = null, wait = 0, game = 'tictactoe', onEnd }) {
    this.rules = RULES[game] || RULES.tictactoe;
    this.pet = pet;
    this.prompt = prompt;
    this.display = display;
    this.say = say;
    this.feel = feel;
    this.laugh = laugh;
    this.laughAudio = laughAudio;
    this.hush = hush; // (stops it talking, now: as the light takes it, whatever it was still saying)
    this.snap = snap ? { lead: 0, ...snap, at: Date.now() + (snap.lead || 0), done: false } : null;
    this.held = [];       // (pages waiting for it to snap before their screens go dark)
    this.wait = wait;
    this.onEnd = onEnd;

    this.over = false;
    this.windows = [];    // { win, display, mode }
    this.boardWin = null; // (the one with the board)
    this.introduced = new Set(); // (pages that have had their intro)
    this.layout = null;   // where the board is in it (CSS px)
    this.phase = 'intro'; // 'intro', 'play', 'finale'
    this.round = 0;
    this.board = this.rules.fresh();
    this.turn = null;     // 'X' (yours), 'O' (its), or null between rounds
    this.last = -1;
    this.score = { you: 0, me: 0, draws: 0 };
    this.deadline = 0;    // your move's time is up then (Date.now())
    this.turnTotal = 0;
    this.turnFrom = 0;
    this.scaring = false;
    this.scares = 0;
    this.scareAt = Infinity;
    this.fakeAt = Infinity;
    this.startedAt = Date.now();
    this.timers = new Set();
    this.turnTimer = null;
    this.ticker = null;
  }

  // ---- starting, and ending --------------------------------------------------

  start() {
    watchQuit();
    current = this;
    if (!this.snap) this.feel('evil', 1); // (if Claude didn't say so already; caught you cheating: as it snaps)
    this._safely(() => globalShortcut.register(PANIC_KEY, () => this.end('panic')));
    this._later(MAX_TIME, () => this.end('time'));
    this._later(this.wait, () => {
      const displays = screen.getAllDisplays();
      const main = displays.find((d) => d.id === this.display.id) || screen.getPrimaryDisplay();
      this.display = main;
      this._open(main, 'evil');
      for (const d of displays) if (d.id !== main.id) this._open(d, 'curtain');
      this.ticker = setInterval(() => this._safely(() => this._tick()), GUARD);
      this._later(KEEP_EVIL, () => this._keepEvil());
      this._later(INTRO + (this.snap ? this.snap.lead + this.snap.ms + SNAP_AFTER : 0), () => this._newRound());
      if (this.snap) this._later(this.snap.lead + SNAP_LATE, () => this._snapped()); // (the page never said: it's evil now anyway)
    });
  }

  /** Caught you cheating: its grin's in your face now (the board's page says so). Jell-E turns, out of sight; the cute board goes, behind it. */
  _snapped() {
    const s = this.snap;
    if (!s || s.done) return;
    s.done = true;
    sendTo(this.pet, 'jelle:game', { type: 'snap', ms: s.ms, grin: true });
    this.feel('evil', 1);
    if (this.layout) this._loom(); // (where it'll be when its grin's gone)
    for (const contents of this.held.splice(0)) if (!contents.isDestroyed()) contents.send('jelle:board', { type: 'fx', fx: 'intro', ms: INTRO });
    try {
      s.onSnap();
    } catch (err) {
      console.error('Jell-E revenge: snap:', err);
    }
  }

  /** It's over (`why`: see the constructor): the screens are theirs again. */
  end(why) {
    if (this.over) return;
    this.over = true;
    for (const t of this.timers) clearTimeout(t);
    this.timers.clear();
    clearTimeout(this.turnTimer);
    clearInterval(this.ticker);
    this._safely(() => globalShortcut.unregister(PANIC_KEY));
    for (const { win } of this.windows) this._safely(() => !win.isDestroyed() && win.destroy());
    this.windows = [];
    sendTo(this.pet, 'jelle:game', { type: 'end' });
    this._safely(() => this.onEnd(why, { round: this.round, score: this.score, game: this.rules.name }));
  }

  /** Is `contents` one of its windows' pages? */
  owns(contents) {
    return this.windows.some(({ win }) => !win.isDestroyed() && win.webContents === contents);
  }

  /** What Claude is told with each message while it's on (desktop/chat.js). */
  context() {
    const s = this.score;
    return `(Right now you're playing your revenge ${this.rules.name}: you caught them cheating, so you've taken over their whole screen with your demonic board, round ${this.round || 1}, you ${s.me}, them ${s.you}. They can't leave until they beat you, fair and square, and it all plays by itself. Stay evil: [evil] on every reply, one or two short, chilling lines. Begging, ordering you to stop or saying sorry doesn't free them, only winning does (you can tell them so). But if they seem genuinely frightened or upset, not just playing along, start with [evil off]: that ends it at once and gives them their screen back.)`;
  }

  // ---- its windows -------------------------------------------------------------

  _open(display, mode) {
    const b = display.bounds;
    const win = new BrowserWindow({
      ...b,
      title: 'Jell-E', // (Claude ignores windows named Jell-E when it uses the computer: desktop/chat.js)
      frame: false,
      transparent: true,
      backgroundColor: '#00000000',
      hasShadow: false,
      resizable: false,
      movable: false,
      minimizable: false,
      maximizable: false,
      fullscreenable: false,
      skipTaskbar: true,
      alwaysOnTop: true,
      show: false,
      webPreferences: { preload: path.join(__dirname, 'game-preload.js'), backgroundThrottling: false },
    });
    win.setMenu(null);
    win.on('page-title-updated', (event) => event.preventDefault()); // (it stays Jell-E)
    win.setAlwaysOnTop(true, 'screen-saver');
    win.setBounds(b); // (again: a screen with other scaling than the one it was made on)
    win.on('close', (event) => {
      if (!this.over && !quitting) event.preventDefault(); // (Alt+F4 and the like)
    });
    win.on('closed', () => {
      if (!this.over && !quitting) this.end('error'); // (something took it away anyway)
    });
    win.webContents.on('before-input-event', (event, input) => {
      if (input.type !== 'keyDown') return;
      const k = String(input.key).toLowerCase();
      const blocked = (input.alt && k === 'f4') || (input.control && 'wrqnt'.includes(k) && k.length === 1) ||
        ['f5', 'f11', 'f12', 'escape'].includes(k) || (input.control && input.shift && k === 'i');
      if (blocked) event.preventDefault();
    });
    win.webContents.on('render-process-gone', () => this.end('error'));
    // (Windows shutting down or signing out: it never stands in the way)
    win.on('query-session-end', () => this.end('quit'));
    win.on('session-end', () => this.end('quit'));
    win.on('blur', () => this._later(80, () => this._guard()));
    win.on('minimize', () => this._safely(() => win.restore()));
    win.loadFile(path.join(__dirname, 'game', 'game.html'), { query: { mode, ...this.rules.query } });
    win.once('ready-to-show', () => {
      if (this.over) return;
      win.setBounds(b);
      if (mode === 'evil') win.show();
      else win.showInactive();
      this._raise();
    });
    this.windows.push({ win, display, mode });
    if (mode === 'evil') this.boardWin = win;
  }

  /** Keeps its windows on top of everything (Jell-E itself above the board, the chat box above that), and the keyboard. */
  _guard() {
    if (this.over || this.freed) return;
    for (const { win, display } of this.windows) {
      if (win.isDestroyed()) continue;
      if (win.isMinimized()) win.restore();
      if (!win.isVisible()) win.showInactive();
      if (!win.isAlwaysOnTop()) win.setAlwaysOnTop(true, 'screen-saver');
      const now = win.getBounds();
      const b = display.bounds;
      if (now.x !== b.x || now.y !== b.y || now.width !== b.width || now.height !== b.height) win.setBounds(b);
    }
    // (the keyboard: back to the board, unless it's in one of Jell-E's windows, like the chat box)
    if (!BrowserWindow.getFocusedWindow() && this.boardWin && !this.boardWin.isDestroyed() && this.boardWin.isVisible()) this.boardWin.focus();
    this._raise();
  }

  _raise() {
    for (const { win } of this.windows) if (!win.isDestroyed()) win.moveTop();
    if (!this.pet.isDestroyed()) this.pet.moveTop();
    if (!this.prompt.isDestroyed() && this.prompt.isVisible()) this.prompt.moveTop();
  }

  /** Tells all its windows' pages something ('jelle:board'). */
  _fx(fx, extra = {}) {
    for (const { win } of this.windows) sendTo(win, 'jelle:board', { type: 'fx', fx, ...extra });
  }

  _send() {
    const timer = this.turn === 'X' && this.deadline ? { deadline: this.deadline, total: this.turnTotal } : null;
    const state = {
      mode: 'evil', board: this.rules.view ? this.rules.view(this.board) : this.board, turn: this.turn, last: this.last, score: this.score, round: this.round,
      timer, threat: this.rules.wins(this.board, 'O').length > 0, phase: this.phase,
    };
    for (const { win } of this.windows) sendTo(win, 'jelle:board', { type: 'state', state });
  }

  /** What a page says: where the board is, and your moves. */
  fromPage(contents, what, arg) {
    if (this.over) return;
    if (what === 'ready') {
      // (a page is up, or its window changed size: where the board is now)
      if (this.boardWin && contents === this.boardWin.webContents) {
        this.layout = arg;
        this._send();
        // (Jell-E goes and looms beside it straight away: out of the way of the words in the middle as it all goes black.
        // Caught you cheating: not till it has snapped, it's still grinning at you)
        if (!this.snap || this.snap.done) this._loom();
      }
      // Its screen glitches to black (once).
      if (!this.introduced.has(contents.id)) {
        this.introduced.add(contents.id);
        // (the board's page laughs in your face itself, its grin's jaw going with it: its laugh, ready to go)
        const main = this.boardWin && contents === this.boardWin.webContents;
        if (main) {
          let laugh = null;
          try {
            laugh = this.laughAudio();
          } catch (err) {
            console.warn("Jell-E revenge: couldn't get its laugh:", err.message);
          }
          if (laugh) contents.send('jelle:board', { type: 'fx', fx: 'laugh-audio', ...laugh });
        }
        // (caught you cheating: it starts with its grin in your face, when it's time: snap. Its other screens wait for that)
        const snapping = this.snap && !this.snap.done;
        if (snapping && !main) this.held.push(contents);
        else contents.send('jelle:board', { type: 'fx', fx: 'intro', ms: INTRO, snap: snapping ? this.snap.ms : 0, snapIn: snapping ? Math.max(this.snap.at - Date.now(), 0) : 0 });
      }
      this._raise();
    } else if (what === 'scared') {
      this._safely(() => this._snapped());
    } else if (what === 'move') {
      this._safely(() => this._yours(Number(arg)));
    }
  }

  // ---- the rounds ----------------------------------------------------------------

  _newRound() {
    if (this.over) return;
    if (this.round >= this.rules.maxRounds) {
      this.end('bored');
      return;
    }
    if (this.phase === 'intro') {
      this.phase = 'play';
      this.scareAt = Date.now() + rand(...SCARE_FIRST);
      this.fakeAt = Date.now() + rand(...FAKE_EVERY);
    }
    this.round++;
    this.board = this.rules.fresh(this.round);
    this.last = -1;
    this.turn = null;
    this._fx('round', { round: this.round });
    this._send();
    const says = this.rules.says && this.rules.says[this.round - 1];
    if (says) this._later(900, () => this.say(says, { feeling: 'evil', level: 1 }));
    this._later(1500, () => this._yourTurn());
  }

  _loom() {
    if (!this.layout || !this.boardWin || this.boardWin.isDestroyed() || this.pet.isDestroyed()) return;
    const b = this.boardWin.getContentBounds();
    const p = this.pet.getContentBounds();
    const r = this.layout.board;
    sendTo(this.pet, 'jelle:game', { type: 'loom', board: { x: b.x - p.x + r.x, y: b.y - p.y + r.y, w: r.w, h: r.h } });
  }

  _yourTurn(ms) {
    if (this.over) return;
    this.turn = 'X';
    const times = this.rules.turnTime;
    const total = ms || times[Math.min(this.round - 1, times.length - 1)];
    this.turnTotal = total;
    this.turnFrom = Date.now();
    this.deadline = this.turnFrom + total;
    clearTimeout(this.turnTimer);
    this.turnTimer = setTimeout(() => this._safely(() => this._tooSlow()), total);
    this._send();
    this._stuck();
  }

  /** Crazy eights: nothing fits and there's nothing to draw: you pass, by yourself, after a moment. */
  _stuck() {
    const moves = this.rules.moves(this.board);
    if (moves.length !== 1 || moves[0] !== C.PASS || !this.rules.again) return;
    this._later(1100, () => {
      if (this.turn !== 'X' || this.scaring || this.phase !== 'play') return;
      if (this.rules.moves(this.board)[0] !== C.PASS) return;
      this._place(C.PASS, 'X');
      this._afterYours(C.PASS);
    });
  }

  _yours(move) {
    if (this.phase !== 'play' || this.turn !== 'X' || this.scaring || !this.rules.moves(this.board).includes(move)) return;
    this._place(move, 'X');
    this._afterYours(move);
  }

  /** Your time's up: it plays your move for you, wherever it likes. */
  _tooSlow() {
    if (this.over || this.turn !== 'X' || this.scaring) return;
    const open = this.rules.moves(this.board);
    const wins = this.rules.wins(this.board, 'X');
    const others = open.filter((c) => !wins.includes(c)); // (never where you'd win: running out of time can't set you free)
    this._fx('slow');
    this.laugh();
    if (!others.length) {
      // (every square left would win it for you: it takes your turn instead)
      this.say('Too slow. My turn.', { feeling: 'evil', level: 1 });
      clearTimeout(this.turnTimer);
      this.deadline = 0;
      this.turn = 'O';
      this._send();
      this._later(rand(...THINK), () => this._mine());
      return;
    }
    this.say(pick(SAYS.slow), { feeling: 'evil', level: 1 });
    const move = pick(others);
    this._place(move, 'X');
    this._afterYours(move);
  }

  _place(move, mark) {
    const cell = this.rules.play(this.board, move, mark);
    this.last = cell;
    this._fx('place', { cell, mark, move });
  }

  _afterYours(move) {
    if (this.rules.again && this.rules.again(move)) {
      // (crazy eights: you drew a card, and it's still your turn; if it was your time running out, a fresh clock)
      if (!this.deadline || Date.now() >= this.deadline - 50) this._yourTurn();
      else {
        this._send();
        this._stuck();
      }
      return;
    }
    clearTimeout(this.turnTimer);
    this.deadline = 0;
    if (this._roundOver()) return;
    this.turn = 'O';
    this._send();
    const think = Math.random() < LONG ? rand(...THINK_LONG) : rand(...THINK);
    this._later(think, () => this._mine());
  }

  _mine() {
    if (this.over || this.turn !== 'O') return;
    if (this.scaring) {
      this._later(400, () => this._mine()); // (after it has jumped out at you)
      return;
    }
    const slips = this.rules.slip;
    const slip = slips[Math.min(this.round - 1, slips.length - 1)];
    const theirs = this.rules.wins(this.board, 'X');
    const move = this.rules.choose(this.board, slip);
    this._place(move, 'O');
    if (this.rules.again && this.rules.again(move)) {
      // (crazy eights: it drew a card; it goes on)
      this._send();
      this._later(rand(420, 640), () => this._mine());
      return;
    }
    sendTo(this.pet, 'jelle:game', { type: 'lunge' });
    if (this._roundOver()) return;
    if (theirs.includes(move)) this._taunt('block');
    else if (this.rules.wins(this.board, 'O').length) this._taunt('almost');
    else this._taunt('move');
    this._yourTurn();
  }

  _taunt(kind) {
    if (Math.random() < TAUNT[kind]) this.say(pick(SAYS[kind]), { feeling: 'evil', level: 1 });
  }

  /** Is the round over? Its win, a draw (again!), or yours (you're free). */
  _roundOver() {
    const end = this.rules.outcome(this.board);
    if (!end) return false;
    this.turn = null;
    this.deadline = 0;
    clearTimeout(this.turnTimer);
    if (end === 'draw') {
      this.score.draws++;
      this._send();
      this._fx('draw');
      this.say(pick(SAYS.draw), { feeling: 'evil', level: 1 });
      this._later(NEXT_ROUND.draw, () => this._newRound());
    } else if (end.mark === 'O') {
      this.score.me++;
      this._send();
      this._fx('lose', { line: end.line });
      sendTo(this.pet, 'jelle:game', { type: 'lunge' });
      this.laugh();
      this._later(1800, () => this.say(pick(SAYS.win), { feeling: 'evil', level: 1 }));
      this._later(NEXT_ROUND.win, () => this._newRound());
    } else {
      this.score.you++;
      this._send();
      this._finale(end.line);
    }
    return true;
  }

  /**
   * You beat it, and that breaks it: the climax, the villain beaten, and
   * you getting out of its hell. A crack of white light through its eyes,
   * the music cut, the ground starting to rumble; it can't believe it,
   * shocked, scared, its grin turned into a gaping frown ("What? How did you
   * beat me?!"). Cracks of light split the dark, a roar climbing ("What's
   * happening?!"); its hell fights back, the red surging, the sigil
   * flaring, its grin back, looming bigger, lunging at you ("No, no! You
   * can't leave. No one leaves my game. No one."); the light tears through
   * everything and it screams ("Noooo!!!!"); white-out, a huge hit, and out
   * of the white it's your own screen, in a warm light, a hopeful tune, and
   * Jell-E's itself again, back at its spot, coming to, dazed: "Oh man...
   * what happened?" (desktop/game/board.js: rift, fight, slam, whiteout;
   * FINALE: about 28 s.)
   */
  _finale(line) {
    this.phase = 'finale';
    clearTimeout(this.turnTimer);
    this.deadline = 0;
    this._fx('win', { line });
    this._fx('hush', { ms: 400 });
    const F = FINALE;
    const pet = (type, extra = {}) => sendTo(this.pet, 'jelle:game', { type, ...extra });
    const evil = { feeling: 'evil', level: 1 };
    pet('defeated');
    this._later(F.cry1, () => this.say('What? How did you beat me?!', evil));
    this._later(F.rift1, () => this._fx('rift', { level: 1 }));
    this._later(F.cry2, () => this.say("What's happening?!", evil));
    this._later(F.rift2, () => this._fx('rift', { level: 2 }));
    this._later(F.rage, () => {
      this._fx('fight');
      pet('rage');
      this.say("No, no! You can't leave. No one leaves my game. No one.", evil);
    });
    for (const at of [F.lunge1, F.lunge2]) {
      this._later(at, () => {
        this._fx('slam');
        pet('lunge');
      });
    }
    this._later(F.rift3, () => this._fx('rift', { level: 3 }));
    this._later(F.agony, () => {
      this._fx('rift', { level: 4 });
      pet('agony', { ms: F.whiteout - F.agony });
      this.say('Noooo!!!!', evil);
    });
    this._later(F.whiteout, () => {
      this._fx('whiteout');
      try {
        this.hush();
      } catch (err) {
        console.warn('Jell-E revenge: hush:', err.message);
      }
      pet('whiteout', { ms: F.white });
      this.feel('evil', 0);
    });
    this._later(FINALE.free, () => this._free());
    this._later(FINALE.confused, () => this.say('Oh man... what happened?', { feeling: 'evil', level: 0 }));
    this._later(FINALE.end, () => this.end('won'));
  }

  /** You beat it, and the dark has lifted: the screens are yours again (its windows let your clicks and keys through, till its tune's over). */
  _free() {
    this.freed = true;
    for (const { win } of this.windows) {
      if (win.isDestroyed()) continue;
      win.setIgnoreMouseEvents(true);
      win.setFocusable(false);
      win.blur();
    }
  }

  // ---- now and then ------------------------------------------------------------------

  _tick() {
    if (this.over) return;
    this._guard();
    if (this.phase !== 'play' || this.scaring || this.turn !== 'X') return;
    const now = Date.now();
    const settled = now - this.turnFrom > 1300 && this.deadline - now > 2500; // (a quiet moment: not just as your turn starts, nor as it runs out)
    if (!settled) return;
    if (now >= this.scareAt && this.scares < MAX_SCARES) this._scare();
    else if (now >= this.fakeAt) this._fake();
  }

  /** A jumpscare: the music stops, nothing happens for a moment... then it's in your face. */
  _scare() {
    this.scaring = true;
    clearTimeout(this.turnTimer);
    this.deadline = 0;
    this._send();
    const hush = rand(...HUSH);
    this._fx('hush', { ms: 1200 });
    this._later(hush, () => {
      this._fx('scare', { ms: SCARE_MS });
      sendTo(this.pet, 'jelle:game', { type: 'scare', ms: SCARE_MS });
    });
    this._later(hush + SCARE_MS, () => this._fx('unscare'));
    this._later(hush + SCARE_MS + 900, () => {
      this.scaring = false;
      this.scares++;
      this.scareAt = Date.now() + rand(...SCARE_EVERY);
      this.fakeAt = Math.max(this.fakeAt, Date.now() + rand(...FAKE_EVERY) / 2);
      if (this.turn === 'X') this._yourTurn(); // (a fresh clock)
    });
  }

  /** Dread: the music stops, a knock somewhere... and the music comes back. Nothing jumps out. This time. */
  _fake() {
    this.fakeAt = Date.now() + rand(...FAKE_EVERY);
    if (this.scareAt - Date.now() < 15000) this.scareAt += 15000; // (not one right after the other)
    this._fx('fake');
  }

  _keepEvil() {
    if (this.over || this.phase === 'finale') return;
    sendTo(this.pet, 'jelle:feel', { feeling: 'evil', level: 1, voiced: false });
    this._later(KEEP_EVIL, () => this._keepEvil());
  }

  // ---- plumbing --------------------------------------------------------------------

  /** Runs `fn` after `ms` (unless it's over by then), safely. */
  _later(ms, fn) {
    const t = setTimeout(() => {
      this.timers.delete(t);
      if (!this.over) this._safely(fn);
    }, ms);
    this.timers.add(t);
    return t;
  }

  /** Runs `fn`; anything going wrong ends the revenge (nobody stays trapped behind a broken game). */
  _safely(fn) {
    try {
      return fn();
    } catch (err) {
      console.error('Jell-E revenge:', err);
      if (!this.over) this.end('error');
      return undefined;
    }
  }
}

module.exports = { Revenge, PANIC_KEY, RULES };
