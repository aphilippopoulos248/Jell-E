/*
 * Four in a row (main process): the board, the rules and how Jell-E picks
 * its moves. No windows or Electron here (desktop/four.js puts it on the
 * screen), so it can be tried under plain Node.
 *
 * The board stands up: 7 columns of 6, and a disc dropped into a column
 * falls to the lowest empty cell in it. Four of yours in a line (across,
 * up and down, or slanting) wins. A board is 42 cells, row by row from the
 * top, left to right: 'X' (you), 'O' (Jell-E) or null.
 *
 * Jell-E looks a few moves ahead (`depth`: alpha-beta search, scoring the
 * boards it ends up at by the lines each side is building), so it never
 * misses a win in one and it sees most of your traps. And now and then it
 * slips (`slip`, like tic-tac-toe: desktop/tictactoe.js): it plays some
 * other move than its best, so you can beat it. It slips less when it
 * really has to block you.
 */
'use strict';

const COLS = 7;
const ROWS = 6;
const at = (row, col) => row * COLS + col;
const other = (mark) => (mark === 'X' ? 'O' : 'X');

// Every four cells in a line (69 of them): across, down, and both slants.
const WINDOWS = [];
for (let r = 0; r < ROWS; r++) {
  for (let c = 0; c < COLS; c++) {
    for (const [dr, dc] of [[0, 1], [1, 0], [1, 1], [1, -1]]) {
      const end = [r + 3 * dr, c + 3 * dc];
      if (end[0] < 0 || end[0] >= ROWS || end[1] < 0 || end[1] >= COLS) continue;
      WINDOWS.push([0, 1, 2, 3].map((k) => at(r + k * dr, c + k * dc)));
    }
  }
}
const ORDER = [3, 2, 4, 1, 5, 0, 6]; // the middle first: the best moves are usually there (and the search prunes more)
const WIN = 100000;

/** An empty board. */
const fresh = () => Array(ROWS * COLS).fill(null);

/** The row a disc dropped into `col` lands in, or -1 (the column is full). */
function landing(board, col) {
  for (let r = ROWS - 1; r >= 0; r--) if (!board[at(r, col)]) return r;
  return -1;
}

/** The columns that aren't full yet. */
const open = (board) => ORDER.filter((c) => !board[c]).sort((a, b) => a - b);

/** Drops `mark` into `col`: the cell it lands in, or -1 (full). Changes `board`. */
function drop(board, col, mark) {
  const row = landing(board, col);
  if (row < 0) return -1;
  board[at(row, col)] = mark;
  return at(row, col);
}

/** Who has won: { mark, line } (line: the four cells), 'draw', or null (still going). */
function outcome(board) {
  for (const line of WINDOWS) {
    const m = board[line[0]];
    if (m && m === board[line[1]] && m === board[line[2]] && m === board[line[3]]) return { mark: m, line };
  }
  return board.every(Boolean) ? 'draw' : null;
}

// Does the disc at `cell` make four in a line (through it)?
function fourAt(board, cell) {
  const m = board[cell];
  const r = Math.floor(cell / COLS), c = cell % COLS;
  for (const [dr, dc] of [[0, 1], [1, 0], [1, 1], [1, -1]]) {
    let n = 1;
    for (const s of [1, -1]) {
      for (let k = 1; k < 4; k++) {
        const rr = r + s * k * dr, cc = c + s * k * dc;
        if (rr < 0 || rr >= ROWS || cc < 0 || cc >= COLS || board[at(rr, cc)] !== m) break;
        n++;
      }
    }
    if (n >= 4) return true;
  }
  return false;
}

/** The columns where `mark` would win right now. */
function winningCols(board, mark) {
  const cols = [];
  for (const col of open(board)) {
    const cell = drop(board, col, mark);
    if (fourAt(board, cell)) cols.push(col);
    board[cell] = null;
  }
  return cols;
}

// How good a board looks for `me`, without looking any further: the lines
// each side is building (three with room for the fourth, two with room for
// two more) and the discs in the middle column (in more lines than any other).
function looks(board, me) {
  const them = other(me);
  let score = 0;
  for (let r = 0; r < ROWS; r++) {
    const m = board[at(r, 3)];
    if (m === me) score += 3;
    else if (m === them) score -= 3;
  }
  for (const line of WINDOWS) {
    let mine = 0, theirs = 0;
    for (const cell of line) {
      const m = board[cell];
      if (m === me) mine++;
      else if (m === them) theirs++;
    }
    if (mine && theirs) continue; // (nobody can win this line any more)
    if (mine === 3) score += 6;
    else if (mine === 2) score += 2;
    else if (theirs === 3) score -= 8;
    else if (theirs === 2) score -= 2;
  }
  return score;
}

// The best `turn` can do from here, looking `depth` moves ahead (alpha-beta
// negamax): from `turn`'s side, a win is WIN + how soon, a loss the same
// below 0, otherwise how the board looks then.
function search(board, turn, depth, alpha, beta) {
  let any = false;
  for (const col of ORDER) {
    if (board[col]) continue;
    any = true;
    const cell = drop(board, col, turn);
    const won = fourAt(board, cell);
    board[cell] = null;
    if (won) return WIN + depth; // (sooner is better)
  }
  if (!any) return 0; // (full: a draw)
  if (depth === 0) return looks(board, turn);
  let best = -Infinity;
  for (const col of ORDER) {
    if (board[col]) continue;
    const cell = drop(board, col, turn);
    const v = -search(board, other(turn), depth - 1, -beta, -alpha);
    board[cell] = null;
    if (v > best) best = v;
    if (v > alpha) alpha = v;
    if (alpha >= beta) break;
  }
  return best;
}

/** How good each open column is for `mark` to play, looking `depth` moves ahead: [{ col, score }]. */
function scores(board, mark, depth = 5) {
  const b = board.slice();
  return open(b).map((col) => {
    const cell = drop(b, col, mark);
    const score = fourAt(b, cell) ? WIN + depth + 1 : -search(b, other(mark), depth - 1, -Infinity, Infinity);
    b[cell] = null;
    return { col, score };
  });
}

const pick = (list, random) => list[Math.floor(random() * list.length) % list.length];

/**
 * Jell-E's move (a column) as `mark` ('O'), looking `depth` moves ahead.
 * `slip` (0..1) is the chance it plays some other move than its best (half
 * that when it has to block you): a slip never passes up a win in one, and
 * never drops a disc right under where you'd win (unless every move does).
 * `random` is Math.random (or a stand-in for tests).
 */
function choose(board, mark, { depth = 5, slip = 0, random = Math.random } = {}) {
  const cols = open(board);
  if (!cols.length) return -1;
  const wins = winningCols(board, mark);
  if (wins.length) return pick(wins, random);
  const ranked = scores(board, mark, depth);
  const top = Math.max(...ranked.map((r) => r.score));
  const mustBlock = winningCols(board, other(mark)).length > 0;
  if (random() < (mustBlock ? slip / 2 : slip)) {
    // A slip: anything but its best, if it doesn't hand you the cell above.
    const b = board.slice();
    const gifts = (col) => {
      const cell = drop(b, col, mark);
      const above = cell - COLS;
      let gift = false;
      if (above >= 0) {
        b[above] = other(mark);
        gift = fourAt(b, above);
        b[above] = null;
      }
      b[cell] = null;
      return gift;
    };
    const worse = ranked.filter((r) => r.score < top && !gifts(r.col)).map((r) => r.col);
    if (worse.length) return pick(worse, random);
  }
  // Its best (one of them, if several are as good: so it isn't the same game every time).
  return pick(ranked.filter((r) => r.score === top).map((r) => r.col), random);
}

module.exports = { COLS, ROWS, WINDOWS, at, other, fresh, landing, open, drop, outcome, winningCols, scores, choose };
