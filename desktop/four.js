/*
 * Four in a row with Jell-E (main process): its board's window, the game on
 * it, Jell-E's moves and what it says as it plays. desktop/games.js (the
 * Game tool) starts and closes it; the rules and how Jell-E picks its moves
 * are desktop/fourinarow.js; the board's page is desktop/game/four.html.
 *
 * Like tic-tac-toe (desktop/games.js): the board pops up in a little window
 * of its own and Jell-E goes and sits beside it ('jelle:game' sit). You're
 * pink, it's blue, and you take turns going first (you first in the first
 * game). Click a column and your disc drops in. For its move it thinks a
 * moment, a bit of it hops onto the top of a column (a bud: Tasks#visitSpot),
 * lets go, and its jelly disc drops. It looks a few moves ahead but slips now
 * and then (NICE), so you can beat it. It reacts as it plays, by itself
 * (SAYS: blocking you, setting up a win you can't stop), and when a game ends
 * it says how it feels, and Claude hears how it went with your next message.
 *
 * And you can cheat, as at tic-tac-toe: press Cheat on your turn and it
 * looks away for a few seconds, whistling, and you can click one of its
 * discs to turn it into yours (that's your move). Whether it catches you at
 * it, and what happens then, is desktop/games.js (`cheating`: _spotted,
 * _catch): the same odds as tic-tac-toe, and the same revenge, at four in a
 * row (desktop/revenge.js).
 */
'use strict';

const { BrowserWindow } = require('electron');
const path = require('path');
const F = require('./fourinarow');
const { toolResult: result, sendTo, sleep } = require('./util');

const BOARD = { width: 402, height: 590 }; // the board's window (DIP)
const NICE = { depth: 5, slip: 0.15 };     // how well it plays (desktop/fourinarow.js): you win about half the time if you think ahead
const THINK = [600, 1200];                 // ms it thinks before a move
const DROP_MS = 420;                       // about how long a disc takes to fall and settle (the page's drop)
const SAY_AFTER = 750;                     // ms after a game ends that it says how it went (once the four light up)

const rand = (a, b) => a + Math.random() * (b - a);
const pick = (list) => list[Math.floor(Math.random() * list.length)];

/** What Jell-E says by itself while it plays (without Claude). */
const SAYS = {
  iWin: ['Four in a row! I win!', 'Plop, plop, plop, plop! I win!', 'Hehe, got you!', 'Yay! I won! Again?'],
  youWin: ['Aww, you got four! Good game!', "Nooo! I didn't see that coming.", "Hmph... you're good at this.", 'You win! Rematch?'],
  draw: ['The board is full! A draw!', 'Nobody wins! That was close.', 'A draw! Again?'],
  block: ['Nope! Blocked!', 'Not so fast!', 'Hehe, I saw that one!', 'Ah-ah-ah! Not there.'],
  trap: ['Hehe... uh oh. For you!', 'Ooh, two ways to win...', 'Hmm hmm hmm...'],
  first: ['My turn first!', 'Me first this time!'],
  away: ['Ooh, what was that?', 'Hm? Did you hear something?', 'Ooh, a butterfly!', 'Is that a cookie over there?', 'La la la...'],
  hmm: ['Hmm...?', 'Wait... was that one pink before?', 'Something feels different...', 'Huh. I could have sworn...'],
  huh: ['Wait... huh? You got four?', 'Hey... how did that happen?', 'Huh?! Where did that one come from?'],
};

class FourInARow {
  /**
   * `pet` is Jell-E's window; `tasks` sends its buds out (desktop/tasks.js);
   * `screens` says which screen it's on; `say(text, feeling)` has it say
   * something by itself; `note(text, key)` tells Claude something with the
   * user's next message; `hush()` stops it talking; `raise()` brings Jell-E
   * back in front of the board (as in desktop/games.js: _raisePet).
   * `cheating` is desktop/games.js's side of cheating: { awayMs, awayBack,
   * suspect, cheats(), caught(), spotted(), catch(cell) }.
   */
  constructor({ pet, tasks, screens, say, note, hush = () => {}, raise = () => {}, cheating }) {
    this.pet = pet;
    this.raise = raise;
    this.tasks = tasks;
    this.screens = screens;
    this.say = say;
    this.note = note;
    this.hush = hush;
    this.cheating = cheating;
    this.win = null;    // the board's window
    this.layout = null; // where the tops of its columns are in it: { cells: [{ x, y, w, h }] (one per column), board } (CSS px)
    this.game = null;   // { board, turn, over, first, last, busy, away: it's looking away ({ until, timer }) or null, cheated: this turn }
    this.score = { you: 0, me: 0, draws: 0 };
    this.nextFirst = 'X';
  }

  /** Is the board up? */
  get up() {
    return !!(this.win && !this.win.isDestroyed());
  }

  /** Has it just caught you cheating (at either game)? */
  get caught() {
    return !!(this.cheating && this.cheating.caught());
  }

  /** Is `contents` the board's page? */
  owns(contents) {
    return this.up && contents === this.win.webContents;
  }

  /** Something for the board's page to act out ('corrupt': its revenge is starting). */
  fx(fx, extra = {}) {
    sendTo(this.win, 'jelle:board', { type: 'fx', fx, ...extra });
  }

  /** A new game (the board pops up, or the next game starts on the one that's up). */
  start() {
    const first = this.nextFirst;
    if (this.game) this._lookBack(this.game, { quiet: true }); // (it was looking away: not any more)
    this.game = { board: F.fresh(), turn: first, over: null, first, last: -1, busy: false, away: null, cheated: false };
    if (!this.up) this._open();
    else {
      this._send();
      if (this.layout) this._sit();
      if (first === 'O') this._jellesMove(this.game, true);
    }
    const s = this.score;
    const tally = s.you + s.me + s.draws ? ` Games so far: them ${s.you}, you ${s.me}, draws ${s.draws}.` : '';
    return result(true, `Done: the four-in-a-row board is up beside you, and you're sitting next to it. ${first === 'X' ? "They're pink and go first" : 'You go first this time (you are blue, they are pink)'}.${tally} You play your own moves by yourself: say nothing more about it now (a few words at most), and don't call anything for your moves.`);
  }

  /** Puts the board away. `quiet`: without Jell-E going back to its spot (something else is taking over). */
  close({ quiet = false } = {}) {
    const win = this.win;
    if (!win) return;
    if (this.game) this._lookBack(this.game, { quiet: true });
    this.win = null;
    this.layout = null;
    this.game = null;
    if (!win.isDestroyed()) win.destroy();
    if (!quiet) sendTo(this.pet, 'jelle:game', { type: 'end' });
  }

  /** What the board's page says: where its columns are, a move (a column), a swap (a cell: cheating), "cheat", "again", "close". */
  fromPage(what, arg) {
    if (what === 'ready') {
      this.layout = arg;
      this._send();
      this._sit();
      const g = this.game;
      if (g && g.turn === 'O' && !g.busy && !g.over && !g.away) this._jellesMove(g, true);
    } else if (what === 'move') {
      this._move(Number(arg));
    } else if (what === 'swap') {
      this._swap(Number(arg));
    } else if (what === 'cheat') {
      this._cheat();
    } else if (what === 'again') {
      if (this.game && this.game.over && !this.caught) this.start();
    } else if (what === 'close') {
      if (this.caught) return; // (too late)
      this.close();
      this.note('(They put the four-in-a-row board away.)', 'game');
    }
  }

  // ---- the board's window ----------------------------------------------------------

  _open() {
    const area = this.screens.current.workArea;
    const win = new BrowserWindow({
      x: Math.round(area.x + area.width * 0.6 - BOARD.width / 2),
      y: Math.round(area.y + Math.max((area.height - BOARD.height) / 2, 0)),
      ...BOARD,
      title: 'Four in a Row with Jell-E',
      transparent: true,
      backgroundColor: '#00000000',
      frame: false,
      hasShadow: false,
      resizable: false,
      maximizable: false,
      minimizable: false,
      fullscreenable: false,
      alwaysOnTop: true, // (Jell-E's own window is above it: its bud lands on the columns)
      show: false,
      webPreferences: { preload: path.join(__dirname, 'game-preload.js') },
    });
    win.setMenu(null);
    win.loadFile(path.join(__dirname, 'game', 'four.html'));
    win.once('ready-to-show', () => win.show());
    win.on('moved', () => this._sit()); // (dragged somewhere else: Jell-E goes and sits by it there)
    win.on('focus', () => this.raise()); // (clicked: it came to the front, over Jell-E)
    win.on('closed', () => {
      if (this.win !== win) return;
      if (this.game) this._lookBack(this.game, { quiet: true });
      this.win = null;
      this.layout = null;
      this.game = null;
      sendTo(this.pet, 'jelle:game', { type: 'end' });
    });
    this.win = win;
  }

  /** Jell-E goes and sits by the board. */
  _sit() {
    if (!this.up || this.pet.isDestroyed()) return;
    const b = this.win.getContentBounds();
    const p = this.pet.getContentBounds();
    sendTo(this.pet, 'jelle:game', { type: 'sit', board: { x: b.x - p.x, y: b.y - p.y, w: b.width, h: b.height } });
  }

  _send() {
    const g = this.game;
    if (!this.up || !g || this.caught) return;
    let status;
    if (g.over) status = g.over.winner === 'X' ? 'You win!' : g.over.winner === 'O' ? 'Jell-E wins!' : "It's a draw!";
    else if (g.away && g.turn === 'X') status = "Psst... it's not looking!";
    else if (g.away) status = 'Shh... act natural.';
    else if (g.turn === 'O') status = 'Jell-E is thinking...';
    else status = 'Your turn!';
    const canCheat = !!this.cheating && g.turn === 'X' && !g.over && !g.busy && !g.away && !g.cheated && g.board.includes('O');
    const away = g.away ? { ms: Math.max(g.away.until - Date.now(), 0), total: this.cheating.awayMs } : null;
    sendTo(this.win, 'jelle:board', {
      type: 'state',
      state: { mode: 'four', board: g.board, turn: g.turn, over: g.over, last: g.last, score: this.score, status, busy: g.busy, away, canCheat },
    });
  }

  // ---- the game ----------------------------------------------------------------------

  /** You dropped a disc into column `col`. */
  _move(col) {
    const g = this.game;
    if (!g || g.over || g.turn !== 'X' || g.busy || this.caught || !(col >= 0 && col < F.COLS)) return;
    const cell = F.drop(g.board, col, 'X');
    if (cell < 0) return; // (full)
    g.last = cell;
    this._yoursDone(g);
  }

  /** After your move: the game's over, or it's Jell-E's turn (once it has looked back, if it was looking away). */
  _yoursDone(g, { swapped = false } = {}) {
    if (g.away && !F.outcome(g.board)) {
      // (it keeps looking away a moment: it didn't see a thing)
      g.turn = 'O';
      clearTimeout(g.away.timer);
      const left = g.away.until - Date.now();
      const [chance, more] = this.cheating.suspect;
      const suspicious = swapped && Math.random() < chance + more * this.cheating.cheats();
      g.away.timer = setTimeout(() => this._lookBack(g, { suspicious, then: true }), Math.max(Math.min(left, rand(...this.cheating.awayBack)), 300));
      this._send();
      return;
    }
    if (g.away) this._lookBack(g, { quiet: true }); // (the game's over: it looks back at once)
    if (this._ended(g, { swapped })) return;
    g.turn = 'O';
    this._send();
    this._jellesMove(g);
  }

  /** Jell-E's move: it thinks, a bit of it hops onto the top of a column, and its disc drops in. */
  async _jellesMove(g, first = false) {
    if (g.busy || g.away) return;
    g.busy = true;
    this._send();
    if (first && g.board.every((c) => !c) && Math.random() < 0.5) this.say(pick(SAYS.first));
    const thought = sleep(rand(...THINK) + (g.last >= 0 ? DROP_MS : 0)); // (your disc lands first)
    const mustBlock = F.winningCols(g.board, 'X');
    const col = F.choose(g.board, 'O', NICE);
    await thought;
    if (g !== this.game || g.over || this.caught) return;
    const home = await this._budTo(col);
    if (g !== this.game || this.caught) {
      if (home) home(false);
      return;
    }
    const cell = F.drop(g.board, col, 'O');
    g.last = cell;
    g.busy = false;
    if (home) home(true);
    if (this._ended(g)) return;
    g.turn = 'X';
    g.cheated = false; // (a new turn: you may cheat again)
    this._send();
    // (how it feels about that move: it blocked you, or it has you trapped)
    const traps = F.winningCols(g.board, 'O').length;
    if (traps >= 2 && Math.random() < 0.6) setTimeout(() => g === this.game && !g.over && !g.away && this.say(pick(SAYS.trap)), DROP_MS);
    else if (mustBlock.includes(col) && Math.random() < 0.5) setTimeout(() => g === this.game && !g.away && this.say(pick(SAYS.block)), DROP_MS);
  }

  /** Sends a bud onto the top of column `col`; resolves once it's there, with a function to send it home (or null). */
  async _budTo(col) {
    const rect = this.layout && this.layout.cells[col];
    if (!rect || !this.up) return null;
    const b = this.win.getContentBounds();
    try {
      return await this.tasks.visitSpot(b.x + rect.x + rect.w / 2, b.y + rect.y + rect.h / 2, rect.w * 0.8);
    } catch {
      return null;
    }
  }

  // ---- cheating -------------------------------------------------------------------

  /** You pressed Cheat: it looks away for a few seconds, and you can turn one of its discs into yours. */
  _cheat() {
    const g = this.game;
    if (!this.cheating || !g || g.over || g.turn !== 'X' || g.busy || g.away || g.cheated || this.caught || !g.board.includes('O')) return;
    const ms = this.cheating.awayMs;
    g.cheated = true; // (once a turn)
    g.away = { until: Date.now() + ms, timer: null };
    g.away.timer = setTimeout(() => this._lookBack(g), ms);
    sendTo(this.pet, 'jelle:game', { type: 'away', ms });
    this.fx('away', { ms });
    if (Math.random() < 0.6) setTimeout(() => g === this.game && g.away && this.say(pick(SAYS.away)), 250);
    this._send();
  }

  /**
   * It looks back (it was looking away). `suspicious`: it squints at the
   * board, "hmm?"; `then`: it's its turn now, so it plays; `quiet`: just
   * that (the game is over, or going away).
   */
  _lookBack(g, { suspicious = false, then = false, quiet = false } = {}) {
    if (!g.away) return;
    clearTimeout(g.away.timer);
    g.away = null;
    sendTo(this.pet, 'jelle:game', { type: 'back', suspicious });
    this.fx('back');
    if (quiet || g !== this.game) return;
    if (suspicious) setTimeout(() => g === this.game && this.say(pick(SAYS.hmm)), 300);
    if (then && !g.over) {
      this._send();
      setTimeout(() => g === this.game && this._jellesMove(g), suspicious ? 1400 : 350);
      return;
    }
    this._send();
  }

  /** You turn its disc in `cell` into yours, while it isn't looking. Most of the time it doesn't see. */
  _swap(cell) {
    const g = this.game;
    if (!g || !g.away || g.over || g.turn !== 'X' || g.busy || this.caught || g.board[cell] !== 'O') return;
    if (this.cheating.spotted()) {
      // caught, in the act: everything stops (desktop/games.js takes it from here)
      clearTimeout(g.away.timer);
      g.away = null;
      g.turn = null;
      g.busy = true;
      this.cheating.catch(cell);
      return;
    }
    g.board[cell] = 'X';
    g.last = cell;
    this._yoursDone(g, { swapped: true });
  }

  /** Is the game over? If so: the score, how Jell-E feels about it, and a note for Claude. (`swapped`: you just cheated, and it didn't see.) */
  _ended(g, { swapped = false } = {}) {
    const end = F.outcome(g.board);
    if (!end) return false;
    const winner = end === 'draw' ? 'draw' : end.mark;
    g.over = { winner, line: end === 'draw' ? null : end.line };
    g.turn = null;
    g.busy = false;
    const s = this.score;
    if (winner === 'X') s.you++;
    else if (winner === 'O') s.me++;
    else s.draws++;
    this.nextFirst = g.first === 'X' ? 'O' : 'X';
    this._send();
    const tally = `Games so far: them ${s.you}, you ${s.me}, draws ${s.draws}.`;
    const after = SAY_AFTER + DROP_MS;
    if (winner === 'X') {
      this.note(`(Four in a row, on the board you set up: they just beat you. ${tally} The board is still up.)`, 'game');
      setTimeout(() => this.say(pick(swapped ? SAYS.huh : SAYS.youWin), { feeling: 'comfort', level: 1 }), after);
    } else if (winner === 'O') {
      this.note(`(Four in a row, on the board you set up: you just beat them. ${tally} The board is still up.)`, 'game');
      setTimeout(() => this.say(pick(SAYS.iWin), { feeling: 'celebrate', level: 1 }), after);
    } else {
      this.note(`(Four in a row, on the board you set up: that game was a draw, the board filled up. ${tally} The board is still up.)`, 'game');
      setTimeout(() => this.say(pick(SAYS.draw)), after);
    }
    return true;
  }
}

module.exports = { FourInARow };
