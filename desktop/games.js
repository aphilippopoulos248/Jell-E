/*
 * Games with Jell-E (main process): the Game tool, which Claude
 * (desktop/chat.js) calls when you ask Jell-E to play. For now there's one
 * game: tic-tac-toe. The `jelle tictactoe` command starts one without
 * Claude (desktop/main.js).
 *
 * Playing for fun: Jell-E sets up a board in a little window of its own
 * (desktop/game/game.html, `mode=nice`) and goes and sits beside it
 * ('jelle:game' sit; js/main.js). You're X, it's O, and you take turns going
 * first. It makes its own moves: it thinks for a moment, then a bit of it
 * hops onto the square (a bud, like when it presses a button: Tasks#visitSpot)
 * and its O pops up there. It isn't too good at it, so you can win (NICE_SLIP:
 * desktop/tictactoe.js). When a game ends it says how it feels about that
 * (a little cheer, a little sad face), and Claude hears how it went with
 * your next message (a note: Chat#note), so it knows you've just beaten it.
 *
 * And then, if you beat it and rub it in, there's its revenge
 * (desktop/revenge.js): Claude turns it evil and calls this with "revenge",
 * and it takes over every screen with a demonic board you can't close until
 * you beat it again. Claude says [evil off] (you seem really frightened),
 * Ctrl+Alt+Shift+J, or ten minutes, end it too.
 */
'use strict';

const { BrowserWindow, ipcMain } = require('electron');
const path = require('path');
const T = require('./tictactoe');
const { Revenge } = require('./revenge');
const { toolResult: result, sendTo, sleep } = require('./util');

const BOARD = { width: 344, height: 508 }; // the board's window (DIP)
const NICE_SLIP = 0.3;            // playing for fun, the chance it doesn't play its best on a move (desktop/tictactoe.js)
const THINK = [550, 1150];        // ms it thinks before a move
const SAY_AFTER = 650;            // ms after a game ends that it says how it went (once the line is drawn)
const LOSS_FRESH = 20 * 60 * 1000; // its revenge is only for a loss this recent (ms)

const rand = (a, b) => a + Math.random() * (b - a);
const pick = (list) => list[Math.floor(Math.random() * list.length)];

/** What Jell-E says by itself while it plays for fun (it says these without Claude: they cost nothing). */
const SAYS = {
  iWin: ['Three in a row! I win!', 'Hehe, got you!', 'Yay! I win this one!', 'Ooh, I won! Again?'],
  youWin: ['Aww, you got me! Good game!', 'Nooo! You win this time.', "Hmph... okay, you're good at this.", 'You won! How did you do that?'],
  draw: ['A draw! Rematch?', 'Nobody wins! Again?', "Tie game! You're tough."],
  block: ['Nope! Blocked!', 'Not so fast!', 'Hehe, I saw that!'],
  first: ['My turn first!', 'Me first this time!'],
};

const GAME_TOOL = {
  name: 'Game',
  description: `Play a game with them, in a window of its own that you set up on their screen. For now there's one game: tic-tac-toe.

"start": when they want to play (or play again). The board pops up beside you and you go and sit next to it. They're X, you're O, and you take turns going first (they go first in the first game). You make your own moves by yourself: a bit of you hops onto the square. Don't call anything for your moves, and never use your computer tools on the board. When a game ends you react by yourself, and how it went comes in a note with their next message.
"close": put the board away, when they want to stop playing.
"revenge": a secret, for one moment only. They've just beaten you at tic-tac-toe (a note says so) and then they insult you or rub it in: gloat, laugh at you, call you a loser or bad at the game. Then you snap: start that reply with [evil] (not [upset]), say one short, chilling line (that you'll play again, and this time they don't get to leave until they win), and call this with "revenge". It takes over their whole screen with a demonic board they can't close, horror music and all, and you play without mercy. It's a horror-game prank, make-believe like playing evil. Not for anything else: other meanness is [upset], and if you won or it was a draw there's nothing to avenge.`,
  input_schema: {
    type: 'object',
    properties: {
      action: {
        type: 'string',
        enum: ['start', 'close', 'revenge'],
        description: '"start": set up a new game (or the next one). "close": put the board away. "revenge": only right after they beat you and then insult you for it (see above).',
      },
      game: {
        type: 'string',
        enum: ['tictactoe'],
        description: 'Which game (there is only tic-tac-toe for now).',
      },
    },
    required: ['action'],
  },
};

class Games {
  /**
   * `pet` and `prompt` are Jell-E's windows (the pet's, the chat box);
   * `tasks` sends its buds out (desktop/tasks.js); `screens` says which
   * screen it's on (desktop/screens.js). `say(text, feeling)` has Jell-E
   * say something by itself (in its bubble, and out loud), feeling
   * { feeling, level } if given; `feel(feeling, level)` just shows a
   * feeling; `laugh()` is its evil laugh; `note(text, key)` tells Claude
   * something with the user's next message (desktop/chat.js).
   */
  constructor({ pet, prompt, tasks, screens, say, feel, laugh, note }) {
    this.tool = GAME_TOOL; // (one of Jell-E's own tools: see desktop/main.js)
    this.pet = pet;
    this.prompt = prompt;
    this.tasks = tasks;
    this.screens = screens;
    this.say = say;
    this.feel = feel;
    this.laugh = laugh;
    this.note = note;

    this.win = null;     // the board's window, playing for fun
    this.layout = null;  // where its squares are in it: { cells: [{ x, y, w, h }], board } (CSS px)
    this.game = null;    // the game on it: { board, turn, over, first, last, thinking, busy }
    this.score = { you: 0, me: 0, draws: 0 };
    this.nextFirst = 'X';
    this.lastLoss = 0;   // when they last beat it (Date.now())
    this.revenge = null; // its revenge, while it's on (desktop/revenge.js)

    ipcMain.on('jelle:board-ready', (event, layout) => this._fromPage(event, 'ready', layout));
    ipcMain.on('jelle:board-move', (event, cell) => this._fromPage(event, 'move', cell));
    ipcMain.on('jelle:board-again', (event) => this._fromPage(event, 'again'));
    ipcMain.on('jelle:board-close', (event) => this._fromPage(event, 'close'));
  }

  /** Is its revenge on (every screen taken over)? */
  get locked() {
    return !!(this.revenge && !this.revenge.over);
  }

  /** Runs a Game call ({ action, game }). Resolves with { ok, content } (tool_result content). */
  async run(input) {
    const action = input && input.action;
    if (input && input.game && input.game !== 'tictactoe') return result(false, 'There is only tic-tac-toe for now.');
    if (action === 'start') return this.start();
    if (action === 'close') return this.close();
    if (action === 'revenge') return this.startRevenge();
    return result(false, '"action" should be "start", "close" or "revenge".');
  }

  /** A new game of tic-tac-toe, for fun (a board pops up, or the next game starts on the one that's up). */
  start() {
    if (this.locked) return result(false, "You're in the middle of your revenge game: it isn't over until they beat you.");
    const first = this.nextFirst;
    this.game = { board: Array(9).fill(null), turn: first, over: null, first, last: -1, thinking: false, busy: false };
    if (!this.win) this._open();
    else {
      this._send();
      if (this.layout) this._sit();
      if (first === 'O') this._jellesMove(this.game, true);
    }
    const s = this.score;
    const tally = s.you + s.me + s.draws ? ` Games so far: them ${s.you}, you ${s.me}, draws ${s.draws}.` : '';
    return result(true, `Done: the tic-tac-toe board is up beside you, and you're sitting next to it. ${first === 'X' ? "They're X and go first" : 'You go first this time (you are O, they are X)'}.${tally} You play your own moves by yourself: say nothing more about it now (a few words at most), and don't call anything for your moves.`);
  }

  /** Puts the board away. */
  close() {
    if (this.locked) return result(false, "You can't close your revenge game: it's over only when they beat you.");
    if (!this.win) return result(true, "There's no board up.");
    this._close();
    return result(true, 'Done: the board is put away.');
  }

  /**
   * Its revenge: every screen taken over, until they beat it. Only after
   * they've beaten it (unless `forced`: the `jelle revenge` command).
   */
  startRevenge({ forced = false } = {}) {
    if (this.locked) return result(true, 'Your revenge game is already on.');
    if (!forced && Date.now() - this.lastLoss > LOSS_FRESH) {
      return result(false, "Not now: they haven't just beaten you at tic-tac-toe, and revenge is only for that. Get upset with them instead, if they were mean.");
    }
    this.lastLoss = 0; // (avenged)
    const board = this.win;
    if (board) {
      // The cute board goes bad first: it glitches, bleeds red and is gone.
      sendTo(board, 'jelle:board', { type: 'fx', fx: 'corrupt' });
      setTimeout(() => this._close({ quiet: true }), 1500);
    }
    this.game = null;
    this.revenge = new Revenge({
      pet: this.pet,
      prompt: this.prompt,
      display: this.screens.current,
      say: this.say,
      feel: this.feel,
      laugh: this.laugh,
      wait: forced ? 3500 : board ? 1500 : 0, // (without Claude, its turning evil first; or the cute board going bad)
      onEnd: (why, info) => this._revengeOver(why, info),
    });
    this.revenge.start();
    return result(true, "Done: their whole screen is yours now. Every monitor went black, and they're trapped in front of your demonic board until they beat you (they're X and go first each round; you play without mercy, and it all plays by itself). Say nothing more now: the screen speaks for itself.");
  }

  /** Claude snapped Jell-E out of being evil ([evil off]) while its revenge was on: it ends, and they're free. */
  mercy() {
    if (this.locked) this.revenge.end('mercy');
  }

  /** The emergency key (Ctrl+Alt+Shift+J): ends its revenge at once. */
  panic() {
    if (this.locked) this.revenge.end('panic');
  }

  /** A note for Claude about what's going on, for each message while its revenge is on (or null). */
  context() {
    return this.locked ? this.revenge.context() : null;
  }

  // ---- the board's window, playing for fun ------------------------------------

  _open() {
    const area = this.screens.current.workArea;
    const win = new BrowserWindow({
      x: Math.round(area.x + area.width * 0.6 - BOARD.width / 2),
      y: Math.round(area.y + (area.height - BOARD.height) / 2),
      ...BOARD,
      title: 'Tic-Tac-Toe with Jell-E',
      transparent: true,
      backgroundColor: '#00000000',
      frame: false,
      hasShadow: false,
      resizable: false,
      maximizable: false,
      minimizable: false,
      fullscreenable: false,
      alwaysOnTop: true, // (Jell-E's own window is above it: its bud lands on the squares)
      show: false,
      webPreferences: { preload: path.join(__dirname, 'game-preload.js') },
    });
    win.setMenu(null);
    win.loadFile(path.join(__dirname, 'game', 'game.html'), { query: { mode: 'nice' } });
    win.once('ready-to-show', () => win.show());
    win.on('moved', () => this._sit()); // (dragged somewhere else: Jell-E goes and sits by it there)
    win.on('closed', () => {
      if (this.win !== win) return;
      this.win = null;
      this.layout = null;
      this.game = null;
      sendTo(this.pet, 'jelle:game', { type: 'end' });
    });
    this.win = win;
  }

  _close({ quiet = false } = {}) {
    const win = this.win;
    if (!win) return;
    this.win = null;
    this.layout = null;
    this.game = null;
    if (!win.isDestroyed()) win.destroy();
    if (!quiet || !this.revenge) sendTo(this.pet, 'jelle:game', { type: 'end' });
  }

  /** What the page of one of the game's windows says: where its squares are, a move, "again", "close". */
  _fromPage(event, what, arg) {
    if (this.revenge && this.revenge.owns(event.sender)) {
      this.revenge.fromPage(event.sender, what, arg);
      return;
    }
    if (!this.win || this.win.isDestroyed() || event.sender !== this.win.webContents) return;
    if (what === 'ready') {
      this.layout = arg;
      this._send();
      this._sit();
      const g = this.game;
      if (g && g.turn === 'O' && !g.busy && !g.over) this._jellesMove(g, true);
    } else if (what === 'move') {
      this._move(Number(arg));
    } else if (what === 'again') {
      if (this.game && this.game.over) this.start();
    } else if (what === 'close') {
      this._close();
      this.note("(They put the tic-tac-toe board away.)", 'game');
    }
  }

  /** Jell-E goes and sits by the board ('jelle:game' sit: its window, in the pet window's CSS px). */
  _sit() {
    if (!this.win || this.win.isDestroyed() || this.pet.isDestroyed()) return;
    const b = this.win.getContentBounds();
    const p = this.pet.getContentBounds();
    sendTo(this.pet, 'jelle:game', { type: 'sit', board: { x: b.x - p.x, y: b.y - p.y, w: b.width, h: b.height } });
  }

  _send() {
    const g = this.game;
    if (!this.win || !g) return;
    let status = '';
    if (g.over) status = g.over.winner === 'X' ? 'You win!' : g.over.winner === 'O' ? 'Jell-E wins!' : "It's a draw!";
    else if (g.turn === 'O') status = 'Jell-E is thinking...';
    else status = 'Your turn!';
    sendTo(this.win, 'jelle:board', {
      type: 'state',
      state: { mode: 'nice', board: g.board, turn: g.turn, over: g.over, last: g.last, score: this.score, status },
    });
  }

  _move(cell) {
    const g = this.game;
    if (!g || g.over || g.turn !== 'X' || g.busy || !(cell >= 0 && cell < 9) || g.board[cell]) return;
    g.board[cell] = 'X';
    g.last = cell;
    if (this._ended(g)) return;
    g.turn = 'O';
    this._send();
    this._jellesMove(g);
  }

  /** Jell-E's move: it thinks, then a bit of it hops onto the square, and its O pops up there. */
  async _jellesMove(g, first = false) {
    if (g.busy) return;
    g.busy = true;
    this._send();
    if (first && g.board.every((c) => !c) && Math.random() < 0.5) this.say(pick(SAYS.first));
    await sleep(rand(...THINK));
    if (g !== this.game || g.over) return;
    const theirs = T.threats(g.board, 'X');
    const cell = T.choose(g.board, 'O', { slip: NICE_SLIP });
    const home = await this._budTo(cell);
    if (g !== this.game) {
      if (home) home(false);
      return;
    }
    g.board[cell] = 'O';
    g.last = cell;
    g.busy = false;
    if (home) home(true);
    if (this._ended(g)) return;
    g.turn = 'X';
    this._send();
    if (theirs.includes(cell) && Math.random() < 0.5) this.say(pick(SAYS.block));
  }

  /** Sends a bud onto square `cell` of the board; resolves once it's there, with a function to send it home (or null). */
  async _budTo(cell) {
    const rect = this.layout && this.layout.cells[cell];
    if (!rect || !this.win || this.win.isDestroyed()) return null;
    const b = this.win.getContentBounds();
    try {
      return await this.tasks.visitSpot(b.x + rect.x + rect.w / 2, b.y + rect.y + rect.h / 2, rect.w * 0.7);
    } catch {
      return null;
    }
  }

  /** Is the game over? If so: the score, how Jell-E feels about it, and a note for Claude. */
  _ended(g) {
    const end = T.outcome(g.board);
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
    if (winner === 'X') {
      this.lastLoss = Date.now();
      this.note(`(Tic-tac-toe, in the board you set up: they just beat you. ${tally} The board is still up.)`, 'game');
      setTimeout(() => this.say(pick(SAYS.youWin), { feeling: 'comfort', level: 1 }), SAY_AFTER);
    } else if (winner === 'O') {
      this.note(`(Tic-tac-toe, in the board you set up: you just beat them. ${tally} The board is still up.)`, 'game');
      setTimeout(() => this.say(pick(SAYS.iWin), { feeling: 'celebrate', level: 1 }), SAY_AFTER);
    } else {
      this.note(`(Tic-tac-toe, in the board you set up: that game was a draw. ${tally} The board is still up.)`, 'game');
      setTimeout(() => this.say(pick(SAYS.draw)), SAY_AFTER);
    }
    return true;
  }

  // ---- its revenge (desktop/revenge.js) ----------------------------------------

  _revengeOver(why, { round, score }) {
    this.revenge = null;
    if (why === 'quit') return; // (Jell-E is quitting)
    const tally = `In the revenge: you ${score.me}, them ${score.you}, after ${round} round${round === 1 ? '' : 's'}.`;
    if (why === 'won') {
      this.note(`(Your tic-tac-toe revenge is over: they finally beat you and got their screen back. ${tally} You snapped out of being evil as it ended: you're your bubbly self again, it was all a prank.)`, 'game');
      this.say('Hehe... just kidding! You win, fair and square. Good game!', { feeling: 'evil', level: 0 });
    } else if (why === 'bored' || why === 'time') {
      this.say('...enough. Go.', { feeling: 'evil', level: 1 });
      setTimeout(() => this.say('Hehe, just kidding! Good game!', { feeling: 'evil', level: 0 }), 3200);
      this.note(`(Your tic-tac-toe revenge is over: you let them go without them beating you. ${tally} You're your bubbly self again, it was all a prank.)`, 'game');
    } else if (why === 'panic') {
      this.feel('evil', 0);
      this.note(`(They ended your tic-tac-toe revenge with the emergency key. ${tally} You're your bubbly self again.)`, 'game');
    } else if (why === 'mercy') {
      this.note(`(Your tic-tac-toe revenge is over: you snapped out of it and gave them their screen back. ${tally})`, 'game');
    } else {
      this.feel('evil', 0);
      this.note(`(Your tic-tac-toe revenge stopped: something went wrong with it. You're your bubbly self again.)`, 'game');
    }
  }
}

module.exports = { Games, GAME_TOOL };
