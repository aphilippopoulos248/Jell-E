/*
 * Tic-tac-toe (main process): the board, the rules and how Jell-E picks its
 * moves. No windows or Electron here (desktop/games.js puts it on the
 * screen), so it can be tried under plain Node.
 *
 * A board is 9 cells, left to right and top to bottom: 'X' (you), 'O'
 * (Jell-E) or null.
 *
 * How well Jell-E plays is `slip`: the chance, on each of its moves, that it
 * doesn't play its best move but some other one. Playing for fun it slips
 * now and then (you can beat it); playing for revenge it barely slips at all
 * (perfect play can't be beaten at tic-tac-toe, so a slip is your only way
 * out), and a little more each round.
 */
'use strict';

const LINES = [
  [0, 1, 2], [3, 4, 5], [6, 7, 8], // rows
  [0, 3, 6], [1, 4, 7], [2, 5, 8], // columns
  [0, 4, 8], [2, 4, 6],            // diagonals
];

const other = (mark) => (mark === 'X' ? 'O' : 'X');
const empty = (board) => board.reduce((list, cell, i) => (cell ? list : [...list, i]), []);

/** Who has won: { mark, line } (line: the three cells), 'draw', or null (still going). */
function outcome(board) {
  for (const line of LINES) {
    const [a, b, c] = line;
    if (board[a] && board[a] === board[b] && board[a] === board[c]) return { mark: board[a], line };
  }
  return board.every(Boolean) ? 'draw' : null;
}

/**
 * How good each empty cell is for `mark` to play, with best play after it
 * from both sides: +10 a win (sooner is better), 0 a draw, -10 a loss.
 * Returns [{ cell, score }].
 */
function scores(board, mark) {
  const b = board.slice();
  return empty(b).map((cell) => {
    b[cell] = mark;
    const score = value(b, other(mark), mark);
    b[cell] = null;
    return { cell, score };
  });
}

// How good board `b` is for `mark`, `turn` to play, with best play from
// both sides: a win is 10 + the empty cells left (sooner is better), a
// loss the same below 0, a draw 0. Kept for every board ever looked at
// (there are only a few thousand), so a move takes no time after the first.
const VALUES = new Map();
function value(b, turn, mark) {
  const key = b.map((c) => c || '-').join('') + turn + mark;
  let v = VALUES.get(key);
  if (v !== undefined) return v;
  const end = outcome(b);
  if (end === 'draw') v = 0;
  else if (end) v = (end.mark === mark ? 1 : -1) * (10 + empty(b).length);
  else {
    const next = empty(b).map((i) => {
      b[i] = turn;
      const s = value(b, other(turn), mark);
      b[i] = null;
      return s;
    });
    v = turn === mark ? Math.max(...next) : Math.min(...next);
  }
  VALUES.set(key, v);
  return v;
}

/** A cell that would finish a line of `mark`'s right now, or -1. */
function winningCell(board, mark) {
  for (const cell of empty(board)) {
    const b = board.slice();
    b[cell] = mark;
    const end = outcome(b);
    if (end && end !== 'draw') return cell;
  }
  return -1;
}

const pick = (list, random) => list[Math.floor(random() * list.length) % list.length];

/**
 * Jell-E's move (a cell) as `mark` ('O'). `slip` (0..1) is the chance it
 * plays some other move than its best: a slip never passes up a win in one,
 * unless `blind` (then even that can go). `random` is Math.random (or a
 * stand-in for tests).
 */
function choose(board, mark, { slip = 0, blind = false, random = Math.random } = {}) {
  const open = empty(board);
  if (!open.length) return -1;
  const win = winningCell(board, mark);
  if (random() < slip) {
    // A slip: anything but its best (but it doesn't miss a win in front of it unless it's blind to it).
    if (win >= 0 && !blind) return win;
    const ranked = scores(board, mark);
    const top = Math.max(...ranked.map((r) => r.score));
    const worse = ranked.filter((r) => r.score < top).map((r) => r.cell);
    return pick(worse.length ? worse : open, random);
  }
  // Its best (one of them, if several are as good: so it isn't the same game every time).
  const ranked = scores(board, mark);
  const top = Math.max(...ranked.map((r) => r.score));
  return pick(ranked.filter((r) => r.score === top).map((r) => r.cell), random);
}

/** Is `mark` one move from winning (two in a line, the third cell empty)? The cells it would win at. */
function threats(board, mark) {
  const cells = new Set();
  for (const line of LINES) {
    const marks = line.map((i) => board[i]);
    if (marks.filter((m) => m === mark).length === 2 && marks.includes(null)) cells.add(line[marks.indexOf(null)]);
  }
  return [...cells];
}

module.exports = { LINES, outcome, choose, threats, empty, scores, other };
