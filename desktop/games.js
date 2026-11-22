/*
 * Games with Jell-E (main process): the Game tool, which Claude
 * (desktop/chat.js) calls when you ask Jell-E to play. There are two games:
 * tic-tac-toe (here) and four in a row (desktop/four.js), one board up at a
 * time. The `jelle tictactoe` and `jelle four` commands start one without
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
 * And you can cheat. The board has a Cheat button: press it on your turn
 * and Jell-E looks away for a few seconds (AWAY_MS), whistling ('jelle:game'
 * away), and you can put your X over one of its O's. Mostly it doesn't
 * notice (now and then it squints at the board, "hmm?"). But the more you
 * cheat, the likelier it is to turn round right as you do it (CATCH). Then
 * it has caught you in the act: everything stops, it stares at you, and a
 * grin spreads over its cute face, far too wide (CREEP_MS: 'jelle:game'
 * caught)... until, all at once, it's evil, in your face, screaming
 * ('jelle:game' snap), and it takes its revenge (desktop/revenge.js): it
 * takes over every screen with a demonic board you can't close until you
 * beat it, fair and square. Claude says [evil off] (you seem really
 * frightened), Ctrl+Alt+Shift+J, or ten minutes, end it too.
 *
 * Four in a row (desktop/four.js) has the same Cheat button (you turn one
 * of its discs into yours), the same odds of getting caught (_spotted: the
 * count goes across all the games) and the same catch (_catch), and its
 * revenge is a demonic four in a row. So does crazy eights (desktop/cards.js:
 * its cards turn face up, and you slip one of yours into its hand), and its
 * revenge is crazy eights with a deck of its own, rigged.
 */
'use strict';

const { BrowserWindow, ipcMain } = require('electron');
const path = require('path');
const T = require('./tictactoe');
const { FourInARow } = require('./four');
const { CrazyEights } = require('./cards');
const { Revenge } = require('./revenge');
const { toolResult: result, sendTo, sleep } = require('./util');

const BOARD = { width: 344, height: 508 }; // the board's window (DIP)
const NICE_SLIP = 0.3;            // playing for fun, the chance it doesn't play its best on a move (desktop/tictactoe.js)
const THINK = [550, 1150];        // ms it thinks before a move
const SAY_AFTER = 650;            // ms after a game ends that it says how it went (once the line is drawn)
const AWAY_MS = 5000;              // ms it looks away for, when you press Cheat
const AWAY_BACK = [900, 1700];    // ms it keeps looking away for after your move (it didn't see a thing)...
const SUSPECT = [0.3, 0.1];       // ...and the chance it squints at the board as it looks back, "hmm?" (and more each time you've cheated)
const CATCH = [0.1, 0.22, 0.36, 0.5, 0.65, 0.8, 0.9]; // the chance it turns round right as you cheat, by how many times you've got away with it
const CREEP_MS = 2400;            // ms it stares at you, caught, its grin spreading, before it snaps...
const SNAP_MS = 1800;             // ...and its grin is in your face, filling the screen, laughing, before its revenge takes over (desktop/revenge.js: snap)
const SNAP_LEAD = 1300;           // (its revenge's windows open this long before it snaps: they take a moment to come up, unseen)

const rand = (a, b) => a + Math.random() * (b - a);
const pick = (list) => list[Math.floor(Math.random() * list.length)];

/** What Jell-E says by itself while it plays for fun (it says these without Claude: they cost nothing). */
const SAYS = {
  iWin: ['Three in a row! I win!', 'Hehe, got you!', 'Yay! I win this one!', 'Ooh, I won! Again?'],
  youWin: ['Aww, you got me! Good game!', 'Nooo! You win this time.', "Hmph... okay, you're good at this.", 'You won! How did you do that?'],
  draw: ['A draw! Rematch?', 'Nobody wins! Again?', "Tie game! You're tough."],
  block: ['Nope! Blocked!', 'Not so fast!', 'Hehe, I saw that!'],
  first: ['My turn first!', 'Me first this time!'],
  away: ['Ooh, what was that?', 'Hm? Did you hear something?', 'Ooh, a butterfly!', 'Is that a cookie over there?', 'La la la...'],
  hmm: ['Hmm...?', 'Wait... was that there before?', 'Something feels different...', 'Huh. I could have sworn...'],
  huh: ['Wait... huh? You won?', 'Hey... how did that happen?', 'Huh?! When did you get three?'],
};

const GAME_TOOL = {
  name: 'Game',
  description: `Play a game with them, in a window of its own that you set up on their screen. Three games: "tictactoe" (tic-tac-toe), "fourinarow" (four in a row: drop discs into a standing board of 7 columns, four in a line wins) and "crazyeights" (crazy eights, the card game: 7 cards each, match the suit or the rank of the top card of the pile, 8s are wild and name the next suit, draw when nothing fits, first to get rid of all their cards wins). One game is up at a time: starting another swaps it.

"start": when they want to play (or play again). The board pops up beside you and you go and sit next to it. In tic-tac-toe they're X and you're O; in four in a row they're pink and you're blue; at crazy eights your hand is face down at the top, theirs at the bottom. You take turns going first (they go first in the first game). You make your own moves by yourself: a bit of you hops onto the square (or the top of the column). Don't call anything for your moves, and never use your computer tools on the board. When a game ends you react by yourself, and how it went comes in a note with their next message.
"close": put the board away, when they want to stop playing.

A secret: every game has a Cheat button. When they press it you look away for a few seconds, all by yourself, and they can sneak their X over one of your O's (in four in a row: turn one of your discs into theirs; at crazy eights: peek at your cards and slip one of theirs into your hand). Now and then you turn round right as they do it, and catch them: then you turn evil and take your revenge, all by yourself too (a note tells you while it's on). Don't give the catch away: if they ask, the button is just a cheeky little cheat. Being insulted or beaten doesn't turn you evil: that's [upset] or [comfort] as usual.`,
  input_schema: {
    type: 'object',
    properties: {
      action: {
        type: 'string',
        enum: ['start', 'close'],
        description: '"start": set up a new game (or the next one). "close": put the board away.',
      },
      game: {
        type: 'string',
        enum: ['tictactoe', 'fourinarow', 'crazyeights'],
        description: 'Which game, for "start" (if left out: the one whose board is up, or tic-tac-toe).',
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
   * feeling; `laugh()` is its evil laugh (`laughAudio()` its recording, for
   * its revenge's jumpscares: desktop/voice.js); `hush()` stops it talking, now;
   * `note(text, key)` tells Claude something with the user's next message
   * (desktop/chat.js).
   */
  constructor({ pet, prompt, tasks, screens, say, feel, laugh, laughAudio = () => null, hush = () => {}, note }) {
    this.tool = GAME_TOOL; // (one of Jell-E's own tools: see desktop/main.js)
    this.pet = pet;
    this.prompt = prompt;
    this.tasks = tasks;
    this.screens = screens;
    this.say = say;
    this.feel = feel;
    this.laugh = laugh;
    this.laughAudio = laughAudio;
    this.hush = hush;
    this.note = note;

    this.win = null;     // the board's window, playing for fun
    this.layout = null;  // where its squares are in it: { cells: [{ x, y, w, h }], board } (CSS px)
    this.game = null;    // the game on it: { board, turn, over, first, last, busy, away: it's looking away ({ until, timer }) or null, cheated: this turn }
    this.score = { you: 0, me: 0, draws: 0 };
    this.nextFirst = 'X';
    this.cheats = 0;     // times you've cheated and got away with it (CATCH)
    this.forceCatch = false; // (the next cheat is caught, whatever the chance: for trying it out)
    this.catching = null; // it has caught you cheating: { timers }, until its revenge takes over
    this.revenge = null; // its revenge, while it's on (desktop/revenge.js)
    // four in a row (desktop/four.js) and crazy eights (desktop/cards.js): cheating at them goes through here too (_spotted, _catch)
    const cheating = (game, win) => ({
      awayMs: AWAY_MS,
      awayBack: AWAY_BACK,
      suspect: SUSPECT,
      cheats: () => this.cheats,
      caught: () => this.caught,
      spotted: () => this._spotted(),
      catch: (cell) => this._catch(win(), cell, game),
    });
    this.four = new FourInARow({ pet, tasks, screens, say, note, hush, raise: () => this._raisePet(), cheating: cheating('fourinarow', () => this.four.win) });
    this.cards = new CrazyEights({ pet, tasks, screens, say, note, hush, raise: () => this._raisePet(), cheating: cheating('crazyeights', () => this.cards.win) });

    ipcMain.on('jelle:board-ready', (event, layout) => this._fromPage(event, 'ready', layout));
    ipcMain.on('jelle:board-move', (event, cell) => this._fromPage(event, 'move', cell));
    ipcMain.on('jelle:board-again', (event) => this._fromPage(event, 'again'));
    ipcMain.on('jelle:board-scared', (event) => this._fromPage(event, 'scared'));
    ipcMain.on('jelle:board-close', (event) => this._fromPage(event, 'close'));
    ipcMain.on('jelle:board-cheat', (event) => this._fromPage(event, 'cheat'));
    ipcMain.on('jelle:board-swap', (event, cell) => this._fromPage(event, 'swap', cell));
  }

  /** Is its revenge on (every screen taken over)? */
  get locked() {
    return !!(this.revenge && !this.revenge.over);
  }

  /** Has it just caught you cheating (staring, grinning: its revenge is coming)? */
  get caught() {
    return !!this.catching;
  }

  /** Runs a Game call ({ action, game }). Resolves with { ok, content } (tool_result content). */
  async run(input) {
    const action = input && input.action;
    const which = input && input.game;
    if (which && !['tictactoe', 'fourinarow', 'crazyeights'].includes(which)) return result(false, 'The games are "tictactoe", "fourinarow" and "crazyeights".');
    if (action === 'start') {
      if (which === 'fourinarow' || (!which && this.four.up)) return this.startFour();
      if (which === 'crazyeights' || (!which && this.cards.up)) return this.startCards();
      return this.start();
    }
    if (action === 'close') return this.close();
    return result(false, '"action" should be "start" or "close".');
  }

  /** A new game of tic-tac-toe, for fun (a board pops up, or the next game starts on the one that's up). */
  start() {
    if (this.locked || this.caught) return result(false, "You're in the middle of your revenge game: it isn't over until they beat you.");
    if (this.four.up) this.four.close({ quiet: true }); // (one board at a time: Jell-E goes straight over to this one)
    if (this.cards.up) this.cards.close({ quiet: true });
    const first = this.nextFirst;
    if (this.game) this._lookBack(this.game, { quiet: true }); // (it was looking away: not any more)
    this.game = { board: Array(9).fill(null), turn: first, over: null, first, last: -1, busy: false, away: null, cheated: false };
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

  /** A new game of four in a row (desktop/four.js): its board pops up instead of tic-tac-toe's, or the next game starts on it. */
  startFour() {
    if (this.locked || this.caught) return result(false, "You're in the middle of your revenge game: it isn't over until they beat you.");
    if (this.win) this._close({ quiet: true }); // (one board at a time: Jell-E goes straight over to this one)
    if (this.cards.up) this.cards.close({ quiet: true });
    return this.four.start();
  }

  /** A new game of crazy eights (desktop/cards.js): its table pops up instead of the board that's up, or the next game is dealt on it. */
  startCards() {
    if (this.locked || this.caught) return result(false, "You're in the middle of your revenge game: it isn't over until they beat you.");
    if (this.win) this._close({ quiet: true });
    if (this.four.up) this.four.close({ quiet: true });
    return this.cards.start();
  }

  /** Puts the board away (whichever is up). */
  close() {
    if (this.locked || this.caught) return result(false, "You can't close your revenge game: it's over only when they beat you.");
    if (this.four.up) {
      this.four.close();
      return result(true, 'Done: the board is put away.');
    }
    if (this.cards.up) {
      this.cards.close();
      return result(true, 'Done: the cards are put away.');
    }
    if (!this.win) return result(true, "There's no board up.");
    this._close();
    return result(true, 'Done: the board is put away.');
  }

  /**
   * Its revenge: every screen taken over, until they beat it. It caught
   * them cheating (`caught`: it's grinning at them, and it starts with it
   * snapping, its grin in their face: SNAP_MS), or it's the `jelle
   * revenge` command (it turns evil first).
   * `game`: 'tictactoe', 'fourinarow' or 'crazyeights' (if not said: the
   * one whose board is up, or tic-tac-toe).
   */
  startRevenge({ caught = false, game } = {}) {
    if (this.locked) return result(true, 'Your revenge game is already on.');
    this.catching = null;
    if (!game) game = this.four.up ? 'fourinarow' : this.cards.up ? 'crazyeights' : 'tictactoe';
    // The cute boards go bad first: they glitch, bleed red and are gone (caught cheating: gone behind its grin, as it snaps).
    const putAway = () => {
      for (const other of [this.four, this.cards]) {
        if (!other.up) continue;
        if (!caught) other.fx('corrupt');
        const win = other.win;
        setTimeout(() => win === other.win && other.close({ quiet: true }), caught ? 300 : 1500);
      }
      const board = this.win;
      if (board) {
        if (!caught) sendTo(board, 'jelle:board', { type: 'fx', fx: 'corrupt' });
        setTimeout(() => board === this.win && this._close({ quiet: true }), caught ? 300 : 1500);
      }
    };
    if (!caught) putAway();
    if (this.game) this._lookBack(this.game, { quiet: true });
    this.game = null;
    this.revenge = new Revenge({
      pet: this.pet,
      prompt: this.prompt,
      display: this.screens.current,
      say: this.say,
      feel: this.feel,
      laugh: this.laugh,
      laughAudio: this.laughAudio,
      hush: this.hush,
      wait: caught ? 0 : 3500, // (the command: its turning evil first)
      snap: caught ? { ms: SNAP_MS, lead: SNAP_LEAD, onSnap: putAway } : null,
      game,
      onEnd: (why, info) => this._revengeOver(why, info),
    });
    this.revenge.start();
    return result(true, 'Done: their whole screen is yours now.');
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
    win.on('focus', () => this._raisePet()); // (clicked: it came to the front, over Jell-E)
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
    if (this.game) this._lookBack(this.game, { quiet: true });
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
    if (this.four.owns(event.sender)) {
      this.four.fromPage(what, arg);
      return;
    }
    if (this.cards.owns(event.sender)) {
      this.cards.fromPage(what, arg);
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
      if (this.caught) return; // (too late)
      this._close();
      this.note("(They put the tic-tac-toe board away.)", 'game');
    } else if (what === 'cheat') {
      this._cheat();
    }
  }

  /**
   * Jell-E (and the chat box, if it's up) back in front of the boards. They're
   * all on top of other windows, and on Windows the one clicked last is in
   * front of the rest: clicking a board puts it over Jell-E (its window
   * never takes the focus), hiding its buds on the squares and its jumpscare
   * when it catches you.
   */
  _raisePet() {
    if (!this.pet.isDestroyed()) this.pet.moveTop();
    if (this.prompt && !this.prompt.isDestroyed() && this.prompt.isVisible()) this.prompt.moveTop();
  }

  // ---- getting caught (both games) ---------------------------------------------------

  /** You've just cheated, while it wasn't looking: does it turn round right as you do it? (The more you've got away with, the likelier: CATCH.) */
  _spotted() {
    const chance = CATCH[Math.min(this.cheats, CATCH.length - 1)];
    if (this.forceCatch || Math.random() < chance) {
      this.forceCatch = false;
      this.cheats = 0;
      return true;
    }
    this.cheats++;
    return false;
  }

  /**
   * It turned round right as you did it, on `board` (a board's window), at
   * `cell`: caught, in the act. Everything stops; it stares at you, and its
   * grin spreads, far too wide (CREEP_MS); then its revenge (at `game`)
   * takes over, and it starts with it snapping: all at once it's evil, its
   * grin in your face, filling the screen, laughing (SNAP_MS: the revenge's
   * page draws it, desktop/game/grin.js; Jell-E turns, out of sight, then).
   */
  _catch(board, cell, game) {
    this.hush(); // (not a word)
    this._raisePet(); // (you've just clicked the board: it's in front of Jell-E now, and Jell-E has to be in your face)
    const timers = [];
    this.catching = { timers };
    sendTo(board, 'jelle:board', { type: 'fx', fx: 'caught', cell, ms: CREEP_MS });
    sendTo(this.pet, 'jelle:game', { type: 'caught', ms: CREEP_MS });
    timers.push(setTimeout(() => {
      try {
        this.startRevenge({ caught: true, game });
      } catch (err) {
        console.error('Jell-E caught you:', err);
        this.catching = null;
        this.feel('evil', 0);
      }
    }, CREEP_MS - SNAP_LEAD));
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
    if (!this.win || !g || this.caught) return;
    let status = '';
    if (g.over) status = g.over.winner === 'X' ? 'You win!' : g.over.winner === 'O' ? 'Jell-E wins!' : "It's a draw!";
    else if (g.away && g.turn === 'X') status = "Psst... it's not looking!";
    else if (g.away) status = 'Shh... act natural.';
    else if (g.turn === 'O') status = 'Jell-E is thinking...';
    else status = 'Your turn!';
    const canCheat = g.turn === 'X' && !g.over && !g.busy && !g.away && !g.cheated && g.board.includes('O');
    const away = g.away ? { ms: Math.max(g.away.until - Date.now(), 0), total: AWAY_MS } : null;
    sendTo(this.win, 'jelle:board', {
      type: 'state',
      state: { mode: 'nice', board: g.board, turn: g.turn, over: g.over, last: g.last, score: this.score, status, away, canCheat },
    });
  }

  _move(cell) {
    const g = this.game;
    if (!g || g.over || g.turn !== 'X' || g.busy || this.caught || !(cell >= 0 && cell < 9)) return;
    if (g.board[cell] === 'O') {
      if (g.away) this._swap(g, cell); // (cheating!)
      return;
    }
    if (g.board[cell]) return;
    g.board[cell] = 'X';
    g.last = cell;
    this._yoursDone(g);
  }

  /** After your move: the game's over, or it's Jell-E's turn (once it has looked back, if it was looking away). */
  _yoursDone(g, { swapped = false } = {}) {
    if (g.away && !T.outcome(g.board)) {
      // (it keeps looking away a moment: it didn't see a thing)
      g.turn = 'O';
      clearTimeout(g.away.timer);
      const left = g.away.until - Date.now();
      const suspicious = swapped && Math.random() < SUSPECT[0] + SUSPECT[1] * this.cheats;
      g.away.timer = setTimeout(() => this._lookBack(g, { suspicious, then: true }), Math.max(Math.min(left, rand(...AWAY_BACK)), 300));
      this._send();
      return;
    }
    if (g.away) this._lookBack(g, { quiet: true }); // (the game's over: it looks back at once)
    if (this._ended(g, { swapped })) return;
    g.turn = 'O';
    this._send();
    this._jellesMove(g);
  }

  // ---- cheating -------------------------------------------------------------------

  /** You pressed Cheat: it looks away for a few seconds, and you can put your X over one of its O's. */
  _cheat() {
    const g = this.game;
    if (!g || g.over || g.turn !== 'X' || g.busy || g.away || g.cheated || this.caught || !g.board.includes('O')) return;
    g.cheated = true; // (once a turn)
    g.away = { until: Date.now() + AWAY_MS, timer: null };
    g.away.timer = setTimeout(() => this._lookBack(g), AWAY_MS);
    sendTo(this.pet, 'jelle:game', { type: 'away', ms: AWAY_MS });
    sendTo(this.win, 'jelle:board', { type: 'fx', fx: 'away', ms: AWAY_MS });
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
    sendTo(this.win, 'jelle:board', { type: 'fx', fx: 'back' });
    if (quiet || g !== this.game) return;
    if (suspicious) setTimeout(() => g === this.game && this.say(pick(SAYS.hmm)), 300);
    if (then && !g.over) {
      this._send();
      setTimeout(() => g === this.game && this._jellesMove(g), suspicious ? 1400 : 350);
      return;
    }
    this._send();
  }

  /** Your X over one of its O's, while it isn't looking. Most of the time it doesn't see. */
  _swap(g, cell) {
    if (this._spotted()) {
      this._caught(g, cell);
      return;
    }
    g.board[cell] = 'X';
    g.last = cell;
    this._yoursDone(g, { swapped: true });
  }

  /** It turned round right as you did it (_catch). */
  _caught(g, cell) {
    clearTimeout(g.away && g.away.timer);
    g.away = null;
    g.turn = null;
    g.busy = true;
    this._catch(this.win, cell, 'tictactoe');
  }

  /** Jell-E's move: it thinks, then a bit of it hops onto the square, and its O pops up there. */
  async _jellesMove(g, first = false) {
    if (g.busy || g.away) return;
    g.busy = true;
    this._send();
    if (first && g.board.every((c) => !c) && Math.random() < 0.5) this.say(pick(SAYS.first));
    await sleep(rand(...THINK));
    if (g !== this.game || g.over || this.caught) return;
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
    g.cheated = false; // (a new turn: you may cheat again)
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

  /** Is the game over? If so: the score, how Jell-E feels about it, and a note for Claude. (`swapped`: you just cheated, and it didn't see.) */
  _ended(g, { swapped = false } = {}) {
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
      this.note(`(Tic-tac-toe, in the board you set up: they just beat you. ${tally} The board is still up.)`, 'game');
      setTimeout(() => this.say(pick(swapped ? SAYS.huh : SAYS.youWin), { feeling: 'comfort', level: 1 }), SAY_AFTER);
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

  _revengeOver(why, { round, score, game = 'tic-tac-toe' }) {
    this.revenge = null;
    this.catching = null;
    if (why === 'quit') return; // (Jell-E is quitting)
    const tally = `In the revenge: you ${score.me}, them ${score.you}, after ${round} round${round === 1 ? '' : 's'}.`;
    if (why === 'won') {
      // (it has said its piece already: desktop/revenge.js _finale)
      this.note(`(Your ${game} revenge is over: they beat you, and that broke it. Your evil side had taken over this time, and it's gone now: you're your bubbly self again, but you hardly remember any of it, it's a blur, and you're a bit confused and shaken about what happened. ${tally})`, 'game');
    } else if (why === 'bored' || why === 'time') {
      this.say('...enough. Go.', { feeling: 'evil', level: 1 });
      setTimeout(() => this.say('Hehe, just kidding! Good game!', { feeling: 'evil', level: 0 }), 3200);
      this.note(`(Your ${game} revenge is over: you let them go without them beating you. ${tally} You're your bubbly self again, it was all a prank.)`, 'game');
    } else if (why === 'panic') {
      this.feel('evil', 0);
      this.note(`(They ended your ${game} revenge with the emergency key. ${tally} You're your bubbly self again.)`, 'game');
    } else if (why === 'mercy') {
      this.note(`(Your ${game} revenge is over: you snapped out of it and gave them their screen back. ${tally})`, 'game');
    } else {
      this.feel('evil', 0);
      this.note(`(Your ${game} revenge stopped: something went wrong with it. You're your bubbly self again.)`, 'game');
    }
  }
}

module.exports = { Games, GAME_TOOL };
