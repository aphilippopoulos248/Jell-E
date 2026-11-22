/*
 * Crazy eights (main process): the cards, the rules and how Jell-E picks
 * its moves. No windows or Electron here (desktop/cards.js puts it on the
 * screen), so it can be tried under plain Node.
 *
 * A 52-card deck. Each of you gets 7 cards, and one card is turned up to
 * start the pile (never an 8: an 8 goes back in the deck). On your turn you
 * play a card onto the pile that matches its suit or its rank; or an 8, any
 * time: 8s are wild, and you say which suit comes next. If you can't play
 * (or don't want to), draw a card from the deck: you can play it if it fits,
 * or draw again. When the deck runs out, the pile (all but its top card) is
 * shuffled into a new one. If you can't play and there's nothing to draw,
 * you pass. First to get rid of all their cards wins. (If neither of you can
 * play or draw, the game is stuck: fewest cards wins.)
 *
 * A card is a number 0..51: suit * 13 + rank (rank 0 the ace ... 12 the
 * king; suits SUITS). A game is { deck, pile, hands: { X: [...], O: [...] },
 * suit (the suit to follow), passes (passes in a row) }: 'X' is you, 'O' is
 * Jell-E. A move is a number too: a card (0..51) plays it; an 8 is played as
 * card + 52 * (1 + the suit it names); DRAW draws a card; PASS passes.
 */
'use strict';

const SUITS = ['hearts', 'diamonds', 'clubs', 'spades'];
const RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
const EIGHT = 7;
const HAND = 7;
const DRAW = -1;
const PASS = -2;

const suitOf = (card) => Math.floor(card / 13);
const rankOf = (card) => card % 13;
const isEight = (card) => rankOf(card) === EIGHT;
const other = (mark) => (mark === 'X' ? 'O' : 'X');
const name = (card) => `${RANKS[rankOf(card)]} of ${SUITS[suitOf(card)]}`;

/** The card a move plays (or -1: drawing, passing). */
const cardOf = (move) => (move >= 0 ? move % 52 : -1);
/** The suit a move names (an 8's), or -1. */
const namedOf = (move) => (move >= 52 ? Math.floor(move / 52) - 1 : -1);
/** The move that plays `card` (an 8: naming `suit`). */
const moveOf = (card, suit = -1) => (isEight(card) ? card + 52 * (1 + Math.max(suit, 0)) : card);

function shuffle(list, random = Math.random) {
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
}

/** The top of the pile. */
const top = (g) => g.pile[g.pile.length - 1];

/** Can `card` go on the pile now? */
const fits = (g, card) => isEight(card) || suitOf(card) === g.suit || rankOf(card) === rankOf(top(g));

/** Is there anything to draw (the deck, or the pile under its top card to shuffle into one)? */
const canDraw = (g) => g.deck.length > 0 || g.pile.length > 1;

/**
 * A new game. `deal(deck)` can stack the deck first (its revenge does:
 * desktop/revenge.js); `hand` is how many cards each gets ({ X, O }, or a
 * number for both).
 */
function fresh({ random = Math.random, hand = HAND, deal = null } = {}) {
  const deck = shuffle([...Array(52).keys()], random);
  if (deal) deal(deck);
  const sizes = typeof hand === 'number' ? { X: hand, O: hand } : hand;
  // (dealt from the end of the deck: that's the top)
  const hands = { X: deck.splice(deck.length - sizes.X, sizes.X), O: deck.splice(deck.length - sizes.O, sizes.O) };
  // The first card up: never an 8 (it goes back into the deck, somewhere in the middle)
  let first = deck.pop();
  while (isEight(first)) {
    deck.splice(Math.floor(random() * deck.length * 0.8), 0, first);
    first = deck.pop();
  }
  return { deck, pile: [first], hands, suit: suitOf(first), passes: 0 };
}

/** A copy of a game (to try moves on). */
const clone = (g) => ({ deck: g.deck.slice(), pile: g.pile.slice(), hands: { X: g.hands.X.slice(), O: g.hands.O.slice() }, suit: g.suit, passes: g.passes });

/** The moves `mark` can make: its cards that fit (an 8 four ways), DRAW, or PASS (nothing else). */
function moves(g, mark) {
  const list = [];
  for (const card of g.hands[mark]) {
    if (!fits(g, card)) continue;
    if (isEight(card)) for (let s = 0; s < 4; s++) list.push(moveOf(card, s));
    else list.push(card);
  }
  if (canDraw(g)) list.push(DRAW);
  if (!list.length) list.push(PASS);
  return list;
}

/** Turns the pile (all but its top) into a new deck, shuffled. */
function reshuffle(g, random = Math.random) {
  const keep = g.pile.pop();
  g.deck = shuffle(g.pile, random);
  g.pile = [keep];
}

/**
 * `mark` makes `move` (changes `g`): what happened, { card } (played),
 * { drew: card } or { passed: true }, or null (it can't).
 */
function play(g, move, mark, random = Math.random) {
  if (move === DRAW) {
    if (!canDraw(g)) return null;
    if (!g.deck.length) reshuffle(g, random);
    const card = g.deck.pop();
    g.hands[mark].push(card);
    return { drew: card };
  }
  if (move === PASS) {
    g.passes++;
    return { passed: true };
  }
  const card = cardOf(move);
  const hand = g.hands[mark];
  const at = hand.indexOf(card);
  if (at < 0 || !fits(g, card)) return null;
  hand.splice(at, 1);
  g.pile.push(card);
  g.suit = isEight(card) ? Math.max(namedOf(move), 0) : suitOf(card);
  g.passes = 0;
  return { card };
}

/** Does `move` leave it `mark`'s turn still (a card drawn: play it, or draw again)? */
const again = (move) => move === DRAW;

/** Who has won: { mark, line: null }, 'draw' (stuck, the same number of cards), or null (still going). */
function outcome(g) {
  if (!g.hands.X.length) return { mark: 'X', line: null };
  if (!g.hands.O.length) return { mark: 'O', line: null };
  if (g.passes >= 2) {
    const x = g.hands.X.length, o = g.hands.O.length;
    return x === o ? 'draw' : { mark: x < o ? 'X' : 'O', line: null };
  }
  return null;
}

/** The moves that would win it for `mark` right now (its last card, if it fits). */
function winning(g, mark) {
  const hand = g.hands[mark];
  if (hand.length !== 1 || !fits(g, hand[0])) return [];
  return isEight(hand[0]) ? [0, 1, 2, 3].map((s) => moveOf(hand[0], s)) : [hand[0]];
}

/** The suit `mark` holds most of, 8s left out (ties: the first; none: hearts). */
function bestSuit(hand) {
  const n = [0, 0, 0, 0];
  for (const c of hand) if (!isEight(c)) n[suitOf(c)]++;
  let best = 0;
  for (let s = 1; s < 4; s++) if (n[s] > n[best]) best = s;
  return best;
}

const pick = (list, random) => list[Math.floor(random() * list.length) % list.length];

/**
 * Jell-E's move as `mark` ('O'). It plays like a careful player: never an 8
 * when something else fits (unless it's its last card or you're about to go
 * out), naming the suit it holds most of; of the cards that fit, the one that
 * leaves it the most of one suit, getting its high cards out first; and if
 * you've got one card left, it changes the suit if it can. `slip` (0..1) is
 * the chance it doesn't: it plays any card that fits, wastes an 8, or names
 * the wrong suit. `peek`: it can see your hand (its revenge cheats): it
 * plays to leave you without a card that fits.
 */
function choose(g, mark, { slip = 0, random = Math.random, peek = false } = {}) {
  const hand = g.hands[mark];
  const theirs = g.hands[other(mark)];
  const playable = hand.filter((c) => fits(g, c));
  if (!playable.length) return canDraw(g) ? DRAW : PASS;
  if (hand.length === 1) return moveOf(hand[0], bestSuit(hand)); // (its last card: out!)
  const plain = playable.filter((c) => !isEight(c));
  const eights = playable.filter(isEight);
  const slipped = random() < slip;
  if (slipped) {
    const card = pick(playable, random);
    return moveOf(card, Math.floor(random() * 4));
  }
  const danger = theirs.length <= 1;
  // How good it is to play `card` (naming `suit`, for an 8): what's left, and what it leaves you.
  const value = (card, suit) => {
    const left = hand.filter((c) => c !== card);
    const nextSuit = isEight(card) ? suit : suitOf(card);
    let v = 0;
    v += left.filter((c) => !isEight(c) && suitOf(c) === nextSuit).length * 3; // (it can follow itself)
    v += left.filter((c) => !isEight(c) && rankOf(c) === rankOf(card)).length; // (or change suit later)
    v += Math.min(rankOf(card), 9) * 0.15; // (high cards first: they score against you in the real game)
    if (isEight(card)) v -= danger ? 0 : 6; // (an 8 is worth keeping)
    if (peek || danger) {
      // (what you could play on it)
      const yours = theirs.filter((c) => isEight(c) || suitOf(c) === nextSuit || rankOf(c) === rankOf(card));
      if (peek) v -= yours.length * 2.5;
      if (danger && theirs.length === 1 && yours.length) v -= 20;
    }
    return v + random() * 0.01;
  };
  let best = null;
  const consider = (card, suit) => {
    const v = value(card, suit);
    if (!best || v > best.v) best = { card, suit, v };
  };
  for (const c of plain) consider(c, -1);
  if (!plain.length || danger || peek) {
    for (const c of eights) {
      // (an 8: the suit it holds most of, or, with your one card in sight, one you can't follow)
      for (let s = 0; s < 4; s++) consider(c, s);
    }
  }
  if (!best) {
    const c = eights[0];
    return moveOf(c, bestSuit(hand.filter((x) => x !== c)));
  }
  return moveOf(best.card, best.suit);
}

module.exports = {
  SUITS, RANKS, EIGHT, HAND, DRAW, PASS,
  suitOf, rankOf, isEight, name, cardOf, namedOf, moveOf, other, shuffle,
  top, fits, canDraw, fresh, clone, moves, play, again, outcome, winning, bestSuit, choose,
};
