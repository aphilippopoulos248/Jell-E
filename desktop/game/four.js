/*
 * Four in a row's window (desktop/game/four.html). The app (desktop/four.js)
 * keeps the game; this page shows it, says where the tops of its columns are
 * (jelleGame.ready: Jell-E's bud hops onto them) and passes your clicks on
 * (jelleGame.move, with the column).
 *
 * The same little glassy card as tic-tac-toe's, with a standing board in it:
 * a pale frame with 7 x 6 holes, the discs behind it. Your discs are pink,
 * Jell-E's are blue jelly. On your turn a pink disc hovers over the column
 * you point at; click and it drops, falls behind the frame and bounces to a
 * stop (Jell-E's squish). When someone has four in a row, a line goes
 * through them and they glow; for the next game the discs tumble out of the
 * bottom of the board.
 *
 * And a Cheat button, as on tic-tac-toe's board (board.js): Jell-E looks
 * away, whistling, its discs fidget, and clicking one turns it pink
 * (jelleGame.swap). If it catches you at it, the disc stops half-turned, the
 * colour drains out of the board as Jell-E grins at you ('caught'), then the
 * lights go out, it screams, and the board shreds ('snap'). ('corrupt': the
 * board goes bad as its revenge starts, for `jelle revenge`.)
 */
(function () {
  'use strict';

  const game = window.jelleGame;
  const app = document.getElementById('app');
  const sound = new window.Horror();
  const SVG = 'http://www.w3.org/2000/svg';

  const COLS = 7;
  const ROWS = 6;
  const PITCH = 48; // px from one hole to the next
  const PAD = 8;    // px of frame around the holes
  const HOLE = 20;  // a hole's radius (a disc's is 19)
  const W = COLS * PITCH + PAD * 2;
  const H = ROWS * PITCH + PAD * 2;
  const later = (ms, fn) => setTimeout(fn, ms);
  const rand = (a, b) => a + Math.random() * (b - a);

  /** An element: `tag` ('svg:...' for SVG), attributes, children (or text). */
  function el(tag, attrs = {}, children = []) {
    const svg = tag.startsWith('svg:');
    const node = svg ? document.createElementNS(SVG, tag.slice(4)) : document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (v === null || v === undefined) continue;
      if (k === 'class') node.setAttribute('class', v);
      else if (k === 'text') node.textContent = v;
      else if (k.startsWith('on')) node.addEventListener(k.slice(2), v);
      else node.setAttribute(k, v);
    }
    for (const c of [].concat(children)) if (c) node.append(c);
    return node;
  }

  if (!game) {
    app.textContent = 'This page is a window of Jell-E’s (desktop/four.js).';
    return;
  }

  // Where a hole's middle is in the well (px).
  const mid = (cell) => [PAD + (cell % COLS) * PITCH + PITCH / 2, PAD + Math.floor(cell / COLS) * PITCH + PITCH / 2];

  // ---- the card ----------------------------------------------------------------------

  const scores = { you: el('b', { text: '0' }), draws: el('b', { text: '0' }), me: el('b', { text: '0' }) };
  const status = el('div', { class: 'status' });
  const again = el('button', { class: 'again', text: 'Play again', onclick: () => game.again() });
  const close = el('button', { class: 'card__close', title: 'Put the board away', 'aria-label': 'Close', text: '×', onclick: () => !frozen && game.close() });
  // Cheat: Jell-E looks away for a moment (a little closed eye on it), and its discs can be turned into yours
  const cheatLabel = el('span', { class: 'cheat__label', text: 'Cheat' });
  const cheat = el('button', { class: 'cheat', title: 'Psst... make Jell-E look away', onclick: () => !cheat.disabled && game.cheat() }, [
    el('svg:svg', { class: 'cheat__eye', viewBox: '0 0 24 24', 'aria-hidden': 'true' }, [
      el('svg:path', { d: 'M3 11 Q12 18 21 11 M6 14.2 L4.6 16.4 M10 15.9 L9.5 18.4 M14 15.9 L14.5 18.4 M18 14.2 L19.4 16.4' }),
    ]),
    cheatLabel,
  ]);
  cheat.disabled = true;

  // The board: a row of slots on top (where a disc waits before it drops, and where Jell-E's bud lands),
  // the well (its discs, the frame over them, the line through a win), and a button over each column.
  const slots = [];
  const cols = [];
  const discs = el('div', { class: 'four__discs' });
  let holes = `M${18} 0 H${W - 18} A18 18 0 0 1 ${W} 18 V${H - 18} A18 18 0 0 1 ${W - 18} ${H} H18 A18 18 0 0 1 0 ${H - 18} V18 A18 18 0 0 1 18 0 Z`;
  const rims = [];
  for (let i = 0; i < COLS * ROWS; i++) {
    const [x, y] = mid(i);
    holes += ` M${x - HOLE} ${y} a${HOLE} ${HOLE} 0 1 0 ${HOLE * 2} 0 a${HOLE} ${HOLE} 0 1 0 ${-HOLE * 2} 0 Z`;
    rims.push(el('svg:circle', { cx: x, cy: y, r: HOLE }));
  }
  const stop = (offset, color, opacity = 1) => el('svg:stop', { offset, 'stop-color': color, 'stop-opacity': opacity });
  const panel = el('svg:svg', { class: 'four__panel', viewBox: `0 0 ${W} ${H}`, width: W, height: H }, [
    el('svg:defs', {}, [
      el('svg:linearGradient', { id: 'g-panel', x1: '0', y1: '0', x2: '0.35', y2: '1' }, [stop('0', '#f7fbff'), stop('0.45', '#dcebff'), stop('1', '#c3dafb')]),
    ]),
    el('svg:path', { class: 'four__face', d: holes, 'fill-rule': 'evenodd' }),
    el('svg:g', { class: 'four__rims' }, rims),
  ]);
  const strike = el('svg:svg', { class: 'four__strike', viewBox: `0 0 ${W} ${H}`, width: W, height: H });
  const well = el('div', { class: 'four__well' }, [discs, panel, strike]);
  const slotRow = el('div', { class: 'four__slots' });
  const buttons = el('div', { class: 'four__cols' });
  for (let c = 0; c < COLS; c++) {
    const slot = el('div', { class: 'four__slot' });
    slots.push(slot);
    slotRow.append(slot);
    const col = el('button', {
      class: 'four__col',
      'aria-label': `Column ${c + 1}`,
      onclick: (e) => {
        if (col.disabled || frozen) return;
        const cell = target(c, e);
        if (cell >= 0) game.swap(cell); // (cheating: one of its discs turns pink)
        else game.move(c);
      },
      onmousemove: (e) => aim(c, e),
      onmouseleave: () => aim(-1),
    }, [
      el('span', { class: 'four__ghost disc disc--x' }),
    ]);
    cols.push(col);
    buttons.append(col);
  }
  const board = el('div', { class: 'four' }, [slotRow, well, buttons]);
  board.style.setProperty('--w', `${W}px`);
  board.style.setProperty('--h', `${H}px`);
  board.style.setProperty('--pitch', `${PITCH}px`);
  board.style.setProperty('--pad', `${PAD}px`);

  const card = el('div', { class: 'card' }, [
    el('div', { class: 'card__bar' }, [
      el('div', { class: 'card__title' }, [el('span', { class: 'blob' }), document.createTextNode('Four in a Row')]),
      close,
    ]),
    el('div', { class: 'scores' }, [
      el('div', {}, [el('span', {}, [el('i', { class: 'dot dot--x' }), document.createTextNode('You')]), scores.you]),
      el('div', {}, [el('span', { text: 'Draws' }), scores.draws]),
      el('div', {}, [el('span', {}, [el('i', { class: 'dot dot--o' }), document.createTextNode('Jell-E')]), scores.me]),
    ]),
    board,
    status,
    el('div', { class: 'actions' }, [again, cheat]),
  ]);
  const black = el('div', { class: 'card__black' }); // (it snaps: the lights go out)
  card.append(black);
  app.append(card);

  // While it's looking away: which of its discs you're pointing at, in column `c` (a cell, or -1).
  function target(c, e) {
    if (!lookingAway) return -1;
    const r = cols[c].getBoundingClientRect();
    const row = Math.floor((e.clientY - r.top - PITCH - PAD) / PITCH);
    if (row < 0 || row >= ROWS) return -1;
    const cell = row * COLS + c;
    return marks.get(cell) === 'O' ? cell : -1;
  }
  let aimed = -1;
  function aim(c, e) {
    const cell = c >= 0 ? target(c, e) : -1;
    if (cell === aimed) return;
    if (aimed >= 0 && shown.get(aimed)) shown.get(aimed).classList.remove('is-target');
    aimed = cell;
    if (cell >= 0) shown.get(cell).classList.add('is-target');
    card.classList.toggle('is-aiming', cell >= 0);
  }

  // Where the tops of the columns are, and the board (CSS px in the window), for the app: once the
  // card has popped in (measured while it's still growing, they'd be in the wrong place for Jell-E's bud).
  requestAnimationFrame(() => Promise.all(card.getAnimations().map((a) => a.finished.catch(() => {}))).then(() => {
    const box = (e) => {
      const r = e.getBoundingClientRect();
      return { x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height) };
    };
    game.ready({ cells: slots.map(box), board: box(well) });
  }));

  // ---- discs --------------------------------------------------------------------------

  /** Your disc in place of its, in `cell` (while it isn't looking): the disc flips over, pink. */
  function flip(cell) {
    const disc = shown.get(cell);
    if (!disc) return;
    disc.classList.remove('is-target');
    sound.swish();
    disc.animate([{ transform: 'scaleX(1)' }, { transform: 'scaleX(0.05)' }], { duration: 110, easing: 'ease-in' }).onfinish = () => {
      disc.classList.replace('disc--o', 'disc--x');
      disc.animate([{ transform: 'scaleX(0.05)' }, { transform: 'scale(1.12)', offset: 0.7 }, { transform: 'none' }], { duration: 220, easing: 'ease-out' });
    };
  }

  /**
   * It turned round right as you did it. The disc stops half-turned, the
   * whistling dies, and everything freezes; the colour drains out of the
   * board while it stares at you and grins (js/sim/feel.js: caught), and
   * the board says one more thing.
   */
  function caught(cell, ms) {
    frozen = true;
    aim(-1);
    card.classList.add('is-caught');
    card.classList.remove('is-yours', 'is-away'); // (its discs stop dead mid-fidget)
    sound.caught(ms);
    const disc = shown.get(cell);
    if (disc) disc.classList.add('is-caught-flip');
    for (const c of cols) c.disabled = true;
    cheat.disabled = true;
    close.disabled = true;
    later(ms * 0.56, () => {
      status.textContent = 'i saw that.';
      status.classList.remove('is-thinking');
      status.classList.add('is-saw');
    });
  }

  /** ...and then it snaps: the lights go out, it screams, and the board shreds and is gone. */
  function snap(ms) {
    sound.snap(ms);
    card.classList.add('is-snap');
    let k = 0;
    const strobe = () => {
      if (k > 24) return;
      black.style.background = k < 10 ? (k % 2 ? '#3a0004' : '#000') : Math.random() < 0.3 ? '#2a0003' : '#000';
      card.style.setProperty('--jx', `${rand(-14, 14)}px`);
      card.style.setProperty('--jy', `${rand(-8, 8)}px`);
      card.style.setProperty('--cut', `${rand(0, 70)}%`);
      if (k === Math.round((ms * 0.5) / 55)) card.classList.add('is-shred');
      k++;
      later(k < 4 ? 40 : 60, strobe);
    };
    strobe();
  }

  /** The board goes bad (its revenge is starting): it glitches, bleeds red and is gone. */
  function corrupt() {
    frozen = true;
    card.classList.add('is-corrupt');
    sound.glitch();
    let n = 0;
    const jolt = () => {
      if (n++ > 22) return;
      card.style.setProperty('--jx', `${rand(-9, 9)}px`);
      card.style.setProperty('--jy', `${rand(-4, 4)}px`);
      card.style.setProperty('--cut', `${rand(0, 70)}%`);
      if (Math.random() < 0.3) sound.glitch();
      later(rand(30, 80), jolt);
    };
    jolt();
  }

  /** A disc dropping into `cell`: it starts in the slot above its column, falls, and bounces to a stop. Resolves when it has landed. */
  function dropDisc(cell, mark) {
    const [x, y] = mid(cell);
    const disc = el('div', { class: `disc disc--${mark === 'X' ? 'x' : 'o'}` });
    disc.style.left = `${x}px`;
    disc.style.top = `${y}px`;
    discs.append(disc);
    const fall = PITCH / 2 + y; // (from the middle of the slot above the well)
    const fallMs = 70 * Math.sqrt(fall / PITCH) + 40;
    const bounce = Math.min(10, fall * 0.05);
    const squish = mark === 'O' ? [1.16, 0.82] : [1.07, 0.93];
    const total = fallMs + 170;
    disc.animate([
      { transform: `translateY(${-fall}px)`, easing: 'cubic-bezier(0.55, 0, 1, 0.6)' },
      { transform: `translateY(0) scale(${squish[0]}, ${squish[1]})`, offset: fallMs / total, easing: 'cubic-bezier(0.2, 0.7, 0.4, 1)' },
      { transform: `translateY(${-bounce}px) scale(${2 - squish[0] * 0.95}, ${2 - squish[1] * 1.04})`, offset: (fallMs + 85) / total, easing: 'ease-in' },
      { transform: 'translateY(0)' },
    ], { duration: total });
    later(fallMs, () => sound.pop(mark));
    return { disc, landed: fallMs + 170 };
  }

  /** The next game: every disc tumbles out of the bottom of the board. */
  function emptyOut() {
    const all = [...discs.children];
    if (!all.length) return;
    sound.rattle(all.length);
    for (const d of all) {
      const top = parseFloat(d.style.top);
      const delay = (H - top) * 0.6 + Math.random() * 60;
      d.classList.remove('is-last', 'is-win', 'is-dim');
      d.animate([
        { transform: 'translateY(0)', opacity: 1 },
        { transform: `translateY(${H - top + PITCH}px) rotate(${Math.random() * 60 - 30}deg)`, opacity: 1 },
      ], { duration: 420, delay, easing: 'cubic-bezier(0.5, 0, 1, 0.5)', fill: 'forwards' });
      later(delay + 440, () => d.remove());
    }
  }

  /** The line through a win, and the four glow. */
  function showWin(over) {
    if (!over.line) return;
    const pts = over.line.map(mid);
    const [x1, y1] = pts[0];
    const [x2, y2] = pts[pts.length - 1];
    const dx = x2 - x1, dy = y2 - y1;
    const d = Math.hypot(dx, dy);
    const reach = 14;
    const path = `M${x1 - (dx / d) * reach} ${y1 - (dy / d) * reach} L${x2 + (dx / d) * reach} ${y2 + (dy / d) * reach}`;
    strike.replaceChildren(
      el('svg:path', { class: 'under', d: path, pathLength: '1' }),
      el('svg:path', { class: over.winner === 'X' ? 'is-x' : 'is-o', d: path, pathLength: '1' }),
    );
    for (const [cell, disc] of shown) {
      if (over.line.includes(cell)) disc.classList.add('is-win');
      else disc.classList.add('is-dim');
    }
  }

  // ---- what the app says -------------------------------------------------------------

  const shown = new Map(); // cell -> its disc
  const marks = new Map(); // cell -> 'X' or 'O'
  let wasOver = null;
  let winTimer = 0;
  let frozen = false;       // (it caught you cheating: nothing moves any more)
  let lookingAway = false;  // (it's looking away on your turn: its discs can be turned)
  game.on((message) => {
    if (message.type === 'fx') {
      const f = message.fx;
      if (f === 'away') {
        // it's looking away (for message.ms): its discs can be turned, and the button counts down
        sound.whistle(message.ms);
        cheat.style.setProperty('--ms', `${message.ms}ms`);
        cheat.classList.remove('is-away');
        void cheat.offsetWidth; // (the countdown starts afresh)
        cheat.classList.add('is-away');
        cheatLabel.textContent = "It's not looking!";
      } else if (f === 'back') {
        sound.whistleStop();
        cheat.classList.remove('is-away');
        cheatLabel.textContent = 'Cheat';
      } else if (f === 'caught') caught(message.cell, message.ms || 2400);
      else if (f === 'snap') snap(message.ms || 950);
      else if (f === 'corrupt') corrupt();
      return;
    }
    if (message.type !== 'state' || frozen) return;
    const s = message.state;
    if (s.board.every((c) => !c) && shown.size) {
      // a new game: the old discs tumble out
      clearTimeout(winTimer);
      strike.replaceChildren();
      emptyOut();
      shown.clear();
      marks.clear();
    }
    let landed = 0;
    s.board.forEach((mark, cell) => {
      if (!mark || marks.get(cell) === mark) return;
      if (marks.get(cell) === 'O' && mark === 'X') flip(cell); // (cheating!)
      else {
        const drop = dropDisc(cell, mark);
        shown.set(cell, drop.disc);
        landed = Math.max(landed, drop.landed);
      }
      marks.set(cell, mark);
    });
    for (const [cell, disc] of shown) disc.classList.toggle('is-last', cell === s.last && !s.over);

    scores.you.textContent = s.score.you;
    scores.draws.textContent = s.score.draws;
    scores.me.textContent = s.score.me;
    status.textContent = s.status;
    status.classList.toggle('is-thinking', s.turn === 'O' && !s.over);
    card.classList.toggle('is-yours', s.turn === 'X' && !s.over);
    card.classList.toggle('is-over', !!s.over);
    lookingAway = !!s.away && s.turn === 'X' && !s.over;
    card.classList.toggle('is-away', lookingAway);
    if (!lookingAway) aim(-1);
    cols.forEach((col, c) => {
      // (a full column can still be clicked while it's looking away: there may be one of its discs in it to turn)
      col.disabled = s.turn !== 'X' || !!s.over || (!!s.board[c] && !(lookingAway && s.board.some((m, i) => i % COLS === c && m === 'O')));
    });
    cheat.disabled = !s.canCheat && !s.away;
    cheat.classList.toggle('is-used', !s.canCheat && !s.away);

    const over = s.over ? JSON.stringify(s.over) : null;
    if (s.over && over !== wasOver) {
      const o = s.over;
      clearTimeout(winTimer);
      winTimer = later(landed, () => {
        showWin(o);
        sound.jingle(o.winner === 'X' ? 'win' : o.winner === 'O' ? 'lose' : 'draw');
      });
    }
    wasOver = over;
  });
})();
