/*
 * Crazy eights with Jell-E (main process): its window, the game on it,
 * Jell-E's moves and what it says as it plays. desktop/games.js (the Game
 * tool) starts and closes it; the rules and how Jell-E picks its moves are
 * desktop/crazyeights.js; the window's page is desktop/game/cards.html.
 *
 * Like the other games (desktop/games.js, desktop/four.js): the table pops
 * up in a little window of its own and Jell-E goes and sits beside it
 * ('jelle:game' sit). You each get 7 cards; its hand is face down at the
 * top, yours face up at the bottom, the deck and the pile in the middle. You
 * take turns going first (you first in the first game). Click a card that
 * fits to play it (an 8: pick the suit), or the deck to draw. For its move it
 * thinks a moment and a bit of it hops onto the pile (a bud: Tasks#visitSpot)
 * and puts its card down, or onto the deck to draw. It plays well but slips
 * now and then (NICE), so you can beat it. It says things as it plays, by
 * itself (SAYS: an 8 and the suit it picks, its last card), and when a game
 * ends it says how it feels, and Claude hears how it went with your next
 * message.
 *
 * And you can cheat, as at the other games: press Cheat on your turn and it
 * looks away for a few seconds, whistling. Its cards turn face up (have a
 * peek), and you can slip one of yours into its hand (click it): that's
 * your move. Whether it catches you at it, and what happens then, is
 * desktop/games.js (`cheating`: _spotted, _catch): the same odds as the
 * other games, and its revenge, at crazy eights with a deck of its own
 * (desktop/revenge.js).
 */
'use strict';

const { BrowserWindow } = require('electron');
const path = require('path');
const C = require('./crazyeights');
const { toolResult: result, sendTo, sleep } = require('./util');

const TABLE = { width: 470, height: 620 }; // the window (DIP)
const NICE = { slip: 0.2 };                // how well it plays (desktop/crazyeights.js): a careful player wins about half the time
const THINK = [650, 1250];                 // ms it thinks before a move
const DRAW_MS = [380, 520];                // ms between the cards it draws, one after another
const SAY_AFTER = 700;                     // ms after a game ends that it says how it went
const PASS_MS = 1100;                      // ms before you pass by yourself (nothing fits, nothing to draw)

const rand = (a, b) => a + Math.random() * (b - a);
const pick = (list) => list[Math.floor(Math.random() * list.length)];
const SUIT = ['hearts', 'diamonds', 'clubs', 'spades'];

/** What Jell-E says by itself while it plays (without Claude). */
const SAYS = {
  iWin: ['Out of cards! I win!', 'Hehe, that was my last one! I win!', 'Yay! I won! Again?', 'All gone! I win!'],
  youWin: ['Aww, you got rid of them all! Good game!', 'Nooo! You went out!', "Hmph... you're good at this.", 'You win! Rematch?'],
  draw: ["We're stuck! Nobody can play... a draw!", 'No more cards! A draw?'],
  eight: ['Crazy eight! Now it’s {suit}!', 'Eight! Let’s do {suit}.', 'Wild card! {Suit}!', 'Hehe, an eight. {Suit}!'],
  last: ['Last card!', 'One left! Hehe.', 'Ooh, just one card left...'],
  drew: ['Hmm, nothing fits...', 'Draw, draw, draw...', 'Come on, cards...', 'Ugh, so many cards!'],
  pass: ['I pass.', 'Nothing! I pass.'],
  first: ['My turn first!', 'Me first this time!'],
  away: ['Ooh, what was that?', 'Hm? Did you hear something?', 'Ooh, a butterfly!', 'Is that a cookie over there?', 'La la la...'],
  hmm: ['Hmm...?', 'Wait... did I have that card before?', 'My hand feels... bigger?', 'Huh. I could have sworn...'],
  huh: ['Wait... huh? You ran out?', 'Hey... where did all your cards go?', 'Huh?! I had fewer cards than that!'],
};
const sayWithSuit = (line, suit) => line.replace('{suit}', SUIT[suit]).replace('{Suit}', SUIT[suit][0].toUpperCase() + SUIT[suit].slice(1));

class CrazyEights {
  /**
   * As desktop/four.js: `pet` is Jell-E's window; `tasks` sends its buds
   * out; `screens` says which screen it's on; `say(text, feeling)` has it
   * say something by itself; `note(text, key)` tells Claude something with
   * the user's next message; `hush()` stops it talking; `raise()` brings
   * Jell-E back in front of the table. `cheating` is desktop/games.js's side
   * of cheating: { awayMs, awayBack, suspect, cheats(), caught(), spotted(),
   * catch(card) }.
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
    this.win = null;    // the window
    this.layout = null; // where the pile and the deck are in it: { cells: [pile, deck] ({ x, y, w, h }), board } (CSS px)
    this.game = null;   // { cards (desktop/crazyeights.js), turn, over, first, last, busy, away, cheated }
    this.score = { you: 0, me: 0, draws: 0 };
    this.nextFirst = 'X';
  }

  /** Is the table up? */
  get up() {
    return !!(this.win && !this.win.isDestroyed());
  }

  /** Has it just caught you cheating (at any game)? */
  get caught() {
    return !!(this.cheating && this.cheating.caught());
  }

  /** Is `contents` the table's page? */
  owns(contents) {
    return this.up && contents === this.win.webContents;
  }

  /** Something for the page to act out ('corrupt': its revenge is starting). */
  fx(fx, extra = {}) {
    sendTo(this.win, 'jelle:board', { type: 'fx', fx, ...extra });
  }

  /** A new game (the table pops up, or the next game is dealt on the one that's up). */
  start() {
    const first = this.nextFirst;
    if (this.game) this._lookBack(this.game, { quiet: true }); // (it was looking away: not any more)
    this.game = { cards: C.fresh(), turn: first, over: null, first, last: null, busy: false, away: null, cheated: false, deal: Date.now() };
    if (!this.up) this._open();
    else {
      this._send();
      if (this.layout) this._sit();
      this._turnStarts(this.game, true);
    }
    const s = this.score;
    const tally = s.you + s.me + s.draws ? ` Games so far: them ${s.you}, you ${s.me}, draws ${s.draws}.` : '';
    return result(true, `Done: the crazy eights table is up beside you (7 cards each), and you're sitting next to it. ${first === 'X' ? 'They go first' : 'You go first this time'}.${tally} You play your own cards by yourself: say nothing more about it now (a few words at most), and don't call anything for your moves.`);
  }

  /** Puts the table away. `quiet`: without Jell-E going back to its spot (something else is taking over). */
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

  /** What the page says: where the pile and deck are, a move, a swap (a card: cheating), "cheat", "again", "close". */
  fromPage(what, arg) {
    if (what === 'ready') {
      this.layout = arg;
      this._send();
      this._sit();
      if (this.game) this._turnStarts(this.game, true);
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
      this.note('(They put the crazy eights cards away.)', 'game');
    }
  }

  // ---- the window ------------------------------------------------------------------

  _open() {
    const area = this.screens.current.workArea;
    const win = new BrowserWindow({
      x: Math.round(area.x + area.width * 0.6 - TABLE.width / 2),
      y: Math.round(area.y + Math.max((area.height - TABLE.height) / 2, 0)),
      ...TABLE,
      title: 'Crazy Eights with Jell-E',
      transparent: true,
      backgroundColor: '#00000000',
      frame: false,
      hasShadow: false,
      resizable: false,
      maximizable: false,
      minimizable: false,
      fullscreenable: false,
      alwaysOnTop: true, // (Jell-E's own window is above it: its bud lands on the pile)
      show: false,
      webPreferences: { preload: path.join(__dirname, 'game-preload.js') },
    });
    win.setMenu(null);
    win.loadFile(path.join(__dirname, 'game', 'cards.html'));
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

  /** Jell-E goes and sits by the table. */
  _sit() {
    if (!this.up || this.pet.isDestroyed()) return;
    const b = this.win.getContentBounds();
    const p = this.pet.getContentBounds();
    sendTo(this.pet, 'jelle:game', { type: 'sit', board: { x: b.x - p.x, y: b.y - p.y, w: b.width, h: b.height } });
  }

  _send() {
    const g = this.game;
    if (!this.up || !g || this.caught) return;
    const c = g.cards;
    const mine = C.moves(c, 'X');
    let status;
    if (g.over) status = g.over.winner === 'X' ? 'You win!' : g.over.winner === 'O' ? 'Jell-E wins!' : "It's a draw!";
    else if (g.away && g.turn === 'X') status = "Psst... slip it one of yours!";
    else if (g.away) status = 'Shh... act natural.';
    else if (g.turn === 'O') status = 'Jell-E is thinking...';
    else if (mine[0] === C.PASS) status = 'Nothing fits... you pass.';
    else if (mine.every((m) => m < 0)) status = 'Nothing fits: draw a card!';
    else status = 'Your turn!';
    const canCheat = !!this.cheating && g.turn === 'X' && !g.over && !g.busy && !g.away && !g.cheated && c.hands.O.length > 0;
    const away = g.away ? { ms: Math.max(g.away.until - Date.now(), 0), total: this.cheating.awayMs } : null;
    const yours = g.turn === 'X' && !g.over && !g.busy;
    sendTo(this.win, 'jelle:board', {
      type: 'state',
      state: {
        mode: 'cards',
        deal: g.deal,                   // (a new game: a new deal)
        you: c.hands.X,
        me: c.hands.O.length,
        peek: g.away ? c.hands.O : null, // (it's looking away: its cards are face up)
        top: C.top(c),
        suit: c.suit,
        deck: c.deck.length,
        playable: yours ? c.hands.X.filter((card) => C.fits(c, card)) : [],
        canDraw: yours && C.canDraw(c),
        last: g.last,                   // { by, card } or { by, drew } or { by, passed }
        turn: g.turn, over: g.over, score: this.score, status, busy: g.busy, away, canCheat,
      },
    });
  }

  // ---- the game ----------------------------------------------------------------------

  /** Your move (a card, an 8 with its suit, DRAW). */
  _move(move) {
    const g = this.game;
    if (!g || g.over || g.turn !== 'X' || g.busy || this.caught || !Number.isFinite(move)) return;
    if (move === C.PASS || !C.moves(g.cards, 'X').includes(move)) return;
    const did = C.play(g.cards, move, 'X');
    if (!did) return;
    g.last = { by: 'X', ...did };
    if (C.again(move)) {
      this._send(); // (still your turn: play it, or draw again)
      this._maybePass(g);
      return;
    }
    this._yoursDone(g);
  }

  /** Nothing fits and nothing to draw: you pass, by yourself, after a moment. */
  _maybePass(g) {
    if (C.moves(g.cards, 'X')[0] !== C.PASS) return;
    setTimeout(() => {
      if (g !== this.game || g.over || g.turn !== 'X' || g.busy || g.away || this.caught) return;
      if (C.moves(g.cards, 'X')[0] !== C.PASS) return;
      C.play(g.cards, C.PASS, 'X');
      g.last = { by: 'X', passed: true };
      this._yoursDone(g);
    }, PASS_MS);
  }

  /** It's someone's turn: Jell-E's (it plays), or yours (if you can't do a thing, you pass). */
  _turnStarts(g, first = false) {
    if (g.over || g.busy || g.away) return;
    if (g.turn === 'O') this._jellesMove(g, first);
    else this._maybePass(g);
  }

  /** After your move: the game's over, or it's Jell-E's turn (once it has looked back, if it was looking away). */
  _yoursDone(g, { swapped = false } = {}) {
    if (g.away && !C.outcome(g.cards)) {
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

  /** Jell-E's move: it thinks, then draws till something fits (a bit of it on the deck), and puts a card down (on the pile). */
  async _jellesMove(g, first = false) {
    if (g.busy || g.away || g.over || g.turn !== 'O') return;
    g.busy = true;
    this._send();
    if (first && g.cards.pile.length === 1 && Math.random() < 0.5) this.say(pick(SAYS.first));
    await sleep(rand(...THINK));
    const gone = () => g !== this.game || g.over || this.caught;
    if (gone()) return;
    const c = g.cards;
    let move = C.choose(c, 'O', NICE);
    if (move === C.DRAW) {
      // (nothing fits: it draws, one card after another, till something does)
      const home = await this._budTo(1);
      let drew = 0;
      while (move === C.DRAW && !gone()) {
        const did = C.play(c, C.DRAW, 'O');
        g.last = { by: 'O', ...did };
        drew++;
        this._send();
        await sleep(rand(...DRAW_MS));
        if (gone()) break;
        move = C.choose(c, 'O', NICE);
      }
      if (home) home(!gone());
      if (gone()) return;
      if (drew >= 3 && Math.random() < 0.7) this.say(pick(SAYS.drew));
      if (move !== C.PASS) await sleep(250);
      if (gone()) return;
    }
    if (move === C.PASS) {
      C.play(c, C.PASS, 'O');
      g.last = { by: 'O', passed: true };
      g.busy = false;
      if (this._ended(g)) return;
      this.say(pick(SAYS.pass));
      this._yourTurn(g);
      return;
    }
    const home = await this._budTo(0);
    if (gone()) {
      if (home) home(false);
      return;
    }
    const did = C.play(c, move, 'O');
    g.last = { by: 'O', ...did };
    g.busy = false;
    if (home) home(true);
    if (this._ended(g)) return;
    this._yourTurn(g);
    // (how it feels about that card: an 8 (and the suit it wants), its last card)
    if (C.isEight(did.card)) setTimeout(() => g === this.game && !g.away && this.say(sayWithSuit(pick(SAYS.eight), c.suit)), 300);
    else if (c.hands.O.length === 1 && Math.random() < 0.8) setTimeout(() => g === this.game && !g.away && this.say(pick(SAYS.last)), 300);
  }

  /** It's your turn now. */
  _yourTurn(g) {
    g.turn = 'X';
    g.cheated = false; // (a new turn: you may cheat again)
    this._send();
    this._maybePass(g);
  }

  /** Sends a bud onto the pile (0) or the deck (1); resolves once it's there, with a function to send it home (or null). */
  async _budTo(spot) {
    const rect = this.layout && this.layout.cells[spot];
    if (!rect || !this.up) return null;
    const b = this.win.getContentBounds();
    try {
      return await this.tasks.visitSpot(b.x + rect.x + rect.w / 2, b.y + rect.y + rect.h / 2, rect.w * 0.8);
    } catch {
      return null;
    }
  }

  // ---- cheating -------------------------------------------------------------------

  /** You pressed Cheat: it looks away for a few seconds; its cards are face up, and you can slip one of yours into its hand. */
  _cheat() {
    const g = this.game;
    if (!this.cheating || !g || g.over || g.turn !== 'X' || g.busy || g.away || g.cheated || this.caught || !g.cards.hands.O.length) return;
    const ms = this.cheating.awayMs;
    g.cheated = true; // (once a turn)
    g.away = { until: Date.now() + ms, timer: null };
    g.away.timer = setTimeout(() => this._lookBack(g), ms);
    sendTo(this.pet, 'jelle:game', { type: 'away', ms });
    this.fx('away', { ms });
    if (Math.random() < 0.6) setTimeout(() => g === this.game && g.away && this.say(pick(SAYS.away)), 250);
    this._send();
  }

  /** It looks back (it was looking away). As desktop/four.js. */
  _lookBack(g, { suspicious = false, then = false, quiet = false } = {}) {
    if (!g.away) return;
    clearTimeout(g.away.timer);
    g.away = null;
    sendTo(this.pet, 'jelle:game', { type: 'back', suspicious });
    if (g === this.game) this.fx('back');
    if (quiet || g !== this.game) return;
    if (suspicious) setTimeout(() => g === this.game && this.say(pick(SAYS.hmm)), 300);
    if (then && !g.over) {
      this._send();
      setTimeout(() => g === this.game && this._jellesMove(g), suspicious ? 1400 : 350);
      return;
    }
    this._send();
    this._maybePass(g);
  }

  /** You slip `card` into its hand, while it isn't looking (that's your move). Most of the time it doesn't see. */
  _swap(card) {
    const g = this.game;
    if (!g || !g.away || g.over || g.turn !== 'X' || g.busy || this.caught) return;
    const hand = g.cards.hands.X;
    const at = hand.indexOf(card);
    if (at < 0) return;
    if (this.cheating.spotted()) {
      // caught, in the act: everything stops (desktop/games.js takes it from here)
      clearTimeout(g.away.timer);
      g.away = null;
      g.turn = null;
      g.busy = true;
      this.cheating.catch(card);
      return;
    }
    hand.splice(at, 1);
    g.cards.hands.O.push(card);
    g.cards.passes = 0;
    g.last = { by: 'X', slipped: card };
    this._yoursDone(g, { swapped: true });
  }

  /** Is the game over? If so: the score, how Jell-E feels about it, and a note for Claude. (`swapped`: you just cheated, and it didn't see.) */
  _ended(g, { swapped = false } = {}) {
    const end = C.outcome(g.cards);
    if (!end) return false;
    const winner = end === 'draw' ? 'draw' : end.mark;
    g.over = { winner, line: null, left: { you: g.cards.hands.X.length, me: g.cards.hands.O.length } };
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
      this.note(`(Crazy eights, at the table you set up: they just beat you, they got rid of all their cards. ${tally} The cards are still out.)`, 'game');
      setTimeout(() => this.say(pick(swapped ? SAYS.huh : SAYS.youWin), { feeling: 'comfort', level: 1 }), SAY_AFTER);
    } else if (winner === 'O') {
      this.note(`(Crazy eights, at the table you set up: you just beat them, you got rid of all your cards. ${tally} The cards are still out.)`, 'game');
      setTimeout(() => this.say(pick(SAYS.iWin), { feeling: 'celebrate', level: 1 }), SAY_AFTER);
    } else {
      this.note(`(Crazy eights, at the table you set up: that game got stuck, nobody could play, and you had as many cards as each other: a draw. ${tally} The cards are still out.)`, 'game');
      setTimeout(() => this.say(pick(SAYS.draw)), SAY_AFTER);
    }
    return true;
  }
}

module.exports = { CrazyEights };
