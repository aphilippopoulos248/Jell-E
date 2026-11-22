/*
 * A game's window (desktop/game/game.html): tic-tac-toe with Jell-E.
 * The app (desktop/games.js, desktop/revenge.js) keeps the game; this page
 * shows it, says where its squares are (jelleGame.ready: Jell-E's bud hops
 * onto them) and passes your clicks on (jelleGame.move).
 *
 * ?mode=nice, playing for fun: a little glassy card, blue like Jell-E, with
 * your X's in coral and its O's as jelly rings that pop up. And a Cheat
 * button: Jell-E looks away, whistling, and its O's can be clicked, to put
 * your X over one. If it catches you at it, your X stops half-drawn, the
 * colour drains out of the board as Jell-E grins at you ('caught'), and
 * then the lights go out, it screams, and the board goes bad ('snap').
 *
 * ?mode=evil, its revenge: the whole screen. Black, grainy and flickering
 * like old film, a dark red sigil turning slowly behind a board clawed into
 * the dark, dripping. Your X's go in as scratches; its O's are eyes that
 * open in the board and never stop watching your cursor. (With &game=four,
 * its revenge at four in a row, desktop/four.js: seven columns clawed into
 * the dark, pits in them, and your scratches and its eyes drop down the
 * columns; you click a column. With &game=cards, its revenge at crazy
 * eights, desktop/cards.js: no board but a table, its own deck of rotten
 * cards with an eye on the back of each (cards-art.js: Table), clawed lines
 * between your hand, the pile and its.) A heartbeat and a
 * line of blood under the board count down your move. Now and then a word
 * flickers where the round is, too quick to be sure of. The app says what
 * happens ('fx': place, round, lose, draw, win, slow, hush, scare, unscare,
 * fake, shatter...) and this acts it out, with horror.js for the sound. Its
 * jumpscares (scare): its grin, filling the screen, laughing at you
 * (grin.js; its laugh, horror.js laugh, comes ahead of time: 'laugh-audio').
 *
 * ?mode=curtain: another screen while it takes its revenge. Just dark, and
 * grain, and every so often a word.
 */
(function () {
  'use strict';

  const game = window.jelleGame;
  const query = new URLSearchParams(location.search);
  const mode = query.get('mode') || 'nice';
  const FOUR = query.get('game') === 'four'; // (its revenge at four in a row: a 7 x 6 board)
  const CARDS = query.get('game') === 'cards'; // (its revenge at crazy eights: a table of cards, as wide as four in a row's board)
  const app = document.getElementById('app');
  const sound = new window.Horror();
  const SVG = 'http://www.w3.org/2000/svg';

  const FRAME_MS = 21; // (the evil pages draw about 45 frames a second, whatever the screen's refresh rate)
  const rand = (a, b) => a + Math.random() * (b - a);
  const pick = (list) => list[Math.floor(Math.random() * list.length)];
  const clamp = (v, lo, hi) => Math.min(Math.max(v, lo), hi);
  const later = (ms, fn) => setTimeout(fn, ms);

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

  /** Where the squares are, and the board (CSS px in the window), for the app. */
  function report(cells, board) {
    const box = (e) => {
      const r = e.getBoundingClientRect();
      return { x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height) };
    };
    if (game) game.ready({ cells: cells.map(box), board: box(board) });
  }

  /** The gradients the marks are painted with (one set for the page). */
  function gradients() {
    const stop = (offset, color, opacity = 1) => el('svg:stop', { offset, 'stop-color': color, 'stop-opacity': opacity });
    document.body.prepend(el('svg:svg', { class: 'defs', width: 0, height: 0, 'aria-hidden': 'true' }, [el('svg:defs', {}, [
      el('svg:linearGradient', { id: 'g-jelly', x1: '0', y1: '0', x2: '1', y2: '1' }, [stop('0', '#a6e4ff'), stop('0.55', '#4aa8ff'), stop('1', '#2a6fe8')]),
      el('svg:radialGradient', { id: 'g-socket' }, [stop('0.55', '#000'), stop('0.72', '#1c0204'), stop('0.86', '#3a0609', 0.9), stop('1', '#2a0306', 0)]),
      el('svg:radialGradient', { id: 'g-ball', cx: '0.4', cy: '0.36', r: '0.75' }, [stop('0', '#2a2a2d'), stop('0.45', '#0b0b0c'), stop('1', '#000')]),
      el('svg:radialGradient', { id: 'g-wet', cx: '0.5', cy: '0.15', r: '0.6' }, [stop('0', '#fff', 0.2), stop('1', '#fff', 0)]),
    ])]));
  }

  // The line through the cells of a win (`line`, cell indexes), cells 100 across: a 0..300 square (or 700 x 600, `cols` 7).
  const cellMid = (i, cols = 3) => [50 + 100 * (i % cols), 50 + 100 * Math.floor(i / cols)];
  function lineEnds(line, reach = 38, cols = 3) {
    const [x1, y1] = cellMid(line[0], cols);
    const [x2, y2] = cellMid(line[line.length - 1], cols);
    const dx = x2 - x1, dy = y2 - y1;
    const d = Math.hypot(dx, dy);
    return [x1 - (dx / d) * reach, y1 - (dy / d) * reach, x2 + (dx / d) * reach, y2 + (dy / d) * reach];
  }

  // =====================================================================
  // Playing for fun
  // =====================================================================

  function nice() {
    document.documentElement.classList.add('is-nice');
    const cells = [];
    const grid = el('div', { class: 'grid' });
    const lines = el('svg:svg', { class: 'grid__lines', viewBox: '0 0 300 300' }, [
      el('svg:path', { d: 'M100 14 V286 M200 14 V286 M14 100 H286 M14 200 H286' }),
    ]);
    const strike = el('svg:svg', { class: 'grid__strike', viewBox: '0 0 300 300' });
    grid.append(lines);
    for (let i = 0; i < 9; i++) {
      const cell = el('button', { class: 'cell', 'aria-label': `Square ${i + 1}`, onclick: () => game && game.move(i) });
      cells.push(cell);
      grid.append(cell);
    }
    grid.append(strike);
    const scores = { you: el('b', { text: '0' }), draws: el('b', { text: '0' }), me: el('b', { text: '0' }) };
    const status = el('div', { class: 'status' });
    const again = el('button', { class: 'again', text: 'Play again', onclick: () => game && game.again() });
    // Cheat: Jell-E looks away for a moment (a little closed eye on it), and its O's can be swapped for your X
    const cheatLabel = el('span', { class: 'cheat__label', text: 'Cheat' });
    const cheat = el('button', { class: 'cheat', title: 'Psst... make Jell-E look away', onclick: () => game && !cheat.disabled && game.cheat() }, [
      el('svg:svg', { class: 'cheat__eye', viewBox: '0 0 24 24', 'aria-hidden': 'true' }, [
        el('svg:path', { d: 'M3 11 Q12 18 21 11 M6 14.2 L4.6 16.4 M10 15.9 L9.5 18.4 M14 15.9 L14.5 18.4 M18 14.2 L19.4 16.4' }),
      ]),
      cheatLabel,
    ]);
    const close = el('button', { class: 'card__close', title: 'Put the board away', 'aria-label': 'Close', text: '×', onclick: () => game && !frozen && game.close() });
    const card = el('div', { class: 'card' }, [
      el('div', { class: 'card__bar' }, [
        el('div', { class: 'card__title' }, [el('span', { class: 'blob' }), document.createTextNode('Tic-Tac-Toe')]),
        close,
      ]),
      el('div', { class: 'scores' }, [
        el('div', {}, [el('span', { text: 'You (X)' }), scores.you]),
        el('div', {}, [el('span', { text: 'Draws' }), scores.draws]),
        el('div', {}, [el('span', { text: 'Jell-E (O)' }), scores.me]),
      ]),
      grid,
      status,
      el('div', { class: 'actions' }, [again, cheat]),
    ]);
    const black = el('div', { class: 'card__black' }); // (it snaps: the lights go out)
    card.append(black);
    app.append(card);
    // (once it has popped in: measured while it's still growing, the squares would be in the wrong place for Jell-E's bud)
    requestAnimationFrame(() => Promise.all(card.getAnimations().map((a) => a.finished.catch(() => {}))).then(() => report(cells, grid)));

    const X = () => el('svg:svg', { class: 'mark mark--x', viewBox: '0 0 100 100' }, [
      el('svg:path', { d: 'M28 28 L72 72', pathLength: '1' }),
      el('svg:path', { d: 'M72 28 L28 72', pathLength: '1' }),
    ]);
    const O = () => el('svg:svg', { class: 'mark mark--o', viewBox: '0 0 100 100' }, [
      el('svg:circle', { class: 'ring', cx: 50, cy: 50, r: 23 }),
      el('svg:path', { class: 'shine', d: 'M33 40 A19 19 0 0 1 47 29' }),
    ]);

    let shown = Array(9).fill(null);
    let wasOver = null;
    let frozen = false; // (it caught you cheating: nothing moves any more)
    game.on((message) => {
      if (message.type === 'fx') {
        const f = message.fx;
        if (f === 'corrupt') corrupt(card);
        else if (f === 'away') {
          // it's looking away (for message.ms): its O's can be swapped, and the button counts down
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
        return;
      }
      if (message.type !== 'state' || frozen) return;
      const s = message.state;
      if (s.board.every((c) => !c) && shown.some(Boolean)) {
        // a new game: the marks pop away
        shown = Array(9).fill(null);
        for (const c of cells) c.replaceChildren();
        strike.replaceChildren();
      }
      s.board.forEach((mark, i) => {
        if (mark && shown[i] !== mark) {
          if (shown[i] === 'O' && mark === 'X') {
            // your X over its O, while it wasn't looking: the O squishes away
            const old = cells[i].firstChild;
            if (old) {
              old.classList.add('is-swapped');
              later(260, () => old.remove());
            }
            cells[i].append(X());
            sound.swish();
          } else {
            cells[i].replaceChildren(mark === 'X' ? X() : O());
            sound.pop(mark);
          }
          shown[i] = mark;
        }
      });
      scores.you.textContent = s.score.you;
      scores.draws.textContent = s.score.draws;
      scores.me.textContent = s.score.me;
      status.textContent = s.status;
      status.classList.toggle('is-thinking', s.turn === 'O' && !s.over && !s.away);
      card.classList.toggle('is-yours', s.turn === 'X' && !s.over);
      card.classList.toggle('is-over', !!s.over);
      card.classList.toggle('is-away', !!s.away && s.turn === 'X');
      cells.forEach((c, i) => {
        const swappable = !!s.away && s.turn === 'X' && s.board[i] === 'O';
        c.classList.toggle('is-swappable', swappable);
        c.disabled = !swappable && (!!s.board[i] || s.turn !== 'X' || !!s.over);
      });
      cheat.disabled = !s.canCheat && !s.away;
      cheat.classList.toggle('is-used', !s.canCheat && !s.away);
      const over = s.over ? JSON.stringify(s.over) : null;
      if (s.over && over !== wasOver) {
        if (s.over.line) {
          const [x1, y1, x2, y2] = lineEnds(s.over.line);
          strike.replaceChildren(el('svg:path', {
            class: s.over.winner === 'X' ? 'is-x' : 'is-o', d: `M${x1} ${y1} L${x2} ${y2}`, pathLength: '1',
          }));
        }
        sound.jingle(s.over.winner === 'X' ? 'win' : s.over.winner === 'O' ? 'lose' : 'draw');
      }
      wasOver = over;
    });

    /**
     * It turned round right as you did it. Your X stops half-way over its O,
     * the whistling dies, and everything freezes; the colour drains out of
     * the board while it stares at you and grins (js/sim/feel.js: caught),
     * and the board says one more thing.
     */
    function caught(cell, ms) {
      frozen = true;
      card.classList.add('is-caught');
      card.classList.remove('is-yours'); // (its O's stop dead mid-fidget)
      sound.caught(ms);
      const x = X();
      x.classList.add('is-caught-x');
      cells[cell].append(x);
      for (const c of cells) c.disabled = true;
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
  }

  /** The cute board goes bad (its revenge is starting): it glitches, bleeds red and is gone. */
  function corrupt(card) {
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

  // =====================================================================
  // Its revenge
  // =====================================================================

  /**
   * A jagged, tapering claw mark from (x1, y1) to (x2, y2): a polygon, its
   * widest `w` in the middle and to a point at each end, ragged by `rough`.
   */
  function clawShape(x1, y1, x2, y2, w, rough = 0.6) {
    const n = 18;
    const dx = x2 - x1, dy = y2 - y1;
    const len = Math.hypot(dx, dy);
    const nx = -dy / len, ny = dx / len;
    const left = [], right = [];
    let wob = 0;
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      wob = wob * 0.6 + rand(-1, 1) * rough;
      const half = (w / 2) * Math.pow(Math.sin(Math.PI * t), 0.55) * rand(0.75, 1.15);
      const cx = x1 + dx * t + nx * wob;
      const cy = y1 + dy * t + ny * wob;
      left.push(`${(cx + nx * half).toFixed(1)} ${(cy + ny * half).toFixed(1)}`);
      right.unshift(`${(cx - nx * half).toFixed(1)} ${(cy - ny * half).toFixed(1)}`);
    }
    return `M${left.join(' L')} L${right.join(' L')} Z`;
  }

  let maskId = 0;
  /**
   * A claw swipe: `claws` parallel marks along (x1, y1) -> (x2, y2), drawn
   * on over `ms` (a mask: a fat stroke along it, dashed in) after `delay`.
   * `cls` styles it ('groove' a board line, 'scratch' your X, 'slash' its win).
   */
  function swipe(x1, y1, x2, y2, { claws = 3, gap = 5, w = 5, cls = 'groove', ms = 350, delay = 0, rough } = {}) {
    const id = `swipe${++maskId}`;
    const dx = x2 - x1, dy = y2 - y1;
    const len = Math.hypot(dx, dy);
    const nx = -dy / len, ny = dx / len;
    const mask = el('svg:mask', { id, maskUnits: 'userSpaceOnUse', x: '-50', y: '-50', width: '800', height: '700' }, [
      el('svg:path', {
        d: `M${x1} ${y1} L${x2} ${y2}`, stroke: 'white', 'stroke-width': String(claws * gap + w * 3), 'stroke-linecap': 'round',
        pathLength: '1', class: 'reveal', style: `animation-duration:${ms}ms;animation-delay:${delay}ms`,
      }),
    ]);
    const g = el('svg:g', { class: `claw claw--${cls}`, mask: `url(#${id})` });
    for (let k = 0; k < claws; k++) {
      const off = (k - (claws - 1) / 2) * gap + rand(-1, 1);
      const shrink = rand(0, 0.08) * len;
      const sx = x1 + nx * off + (dx / len) * shrink * rand(0, 1);
      const sy = y1 + ny * off + (dy / len) * shrink * rand(0, 1);
      const ex = x2 + nx * off - (dx / len) * shrink * rand(0, 1);
      const ey = y2 + ny * off - (dy / len) * shrink * rand(0, 1);
      const width = w * (k === Math.floor(claws / 2) ? 1.15 : rand(0.7, 0.95));
      g.append(el('svg:path', { class: 'claw__cut', d: clawShape(sx, sy, ex, ey, width, rough) }));
      g.append(el('svg:path', { class: 'claw__core', d: clawShape(sx, sy, ex, ey, width * 0.38, rough === undefined ? 0.3 : rough / 2) }));
    }
    return { mask, g };
  }

  /** Drips of blood hanging off a board line (x from..to at y), growing slowly. */
  function drips(svg, x1, y1, x2, y2, count) {
    for (let i = 0; i < count; i++) {
      const t = rand(0.15, 0.85);
      const x = x1 + (x2 - x1) * t;
      const y = y1 + (y2 - y1) * t + 2;
      const len = rand(10, 34);
      const d = `M${x - 1.6} ${y} Q${x - 1.2} ${y + len * 0.7} ${x - 2.6} ${y + len} A2.8 2.8 0 1 0 ${x + 2.6} ${y + len} Q${x + 1.2} ${y + len * 0.7} ${x + 1.6} ${y} Z`;
      svg.append(el('svg:path', { class: 'drip', d, style: `animation-duration:${rand(9, 26).toFixed(1)}s;animation-delay:${rand(0, 6).toFixed(1)}s` }));
    }
  }

  /** One of its eyes, for a square: a wet socket, a black glossy eyeball, a white pupil that watches you. */
  function eye() {
    const svg = el('svg:svg', { class: 'mark mark--eye', viewBox: '0 0 100 100' });
    const veins = [];
    for (let i = 0; i < 7; i++) {
      const a = rand(0, Math.PI * 2);
      const r1 = rand(27, 31), r2 = rand(36, 44);
      const mx = 50 + Math.cos(a + rand(-0.2, 0.2)) * (r1 + r2) / 2, my = 50 + Math.sin(a + rand(-0.2, 0.2)) * (r1 + r2) / 2 * 0.8;
      veins.push(el('svg:path', {
        class: 'vein',
        d: `M${50 + Math.cos(a) * r1} ${50 + Math.sin(a) * r1 * 0.8} Q${mx} ${my} ${50 + Math.cos(a) * r2} ${50 + Math.sin(a) * r2 * 0.8}`,
      }));
    }
    const pupil = el('svg:circle', { class: 'pupil', cx: 50, cy: 50, r: 5.2 });
    svg.append(
      el('svg:ellipse', { class: 'socket', cx: 50, cy: 50, rx: 44, ry: 35 }),
      ...veins,
      el('svg:g', { class: 'lid' }, [
        el('svg:ellipse', { class: 'ball', cx: 50, cy: 50, rx: 30, ry: 23 }),
        el('svg:ellipse', { class: 'wet', cx: 50, cy: 50, rx: 30, ry: 23 }),
        pupil,
        el('svg:ellipse', { class: 'glint', cx: 40, cy: 41, rx: 6.5, ry: 3.2, transform: 'rotate(-28 40 41)' }),
      ]),
      el('svg:path', { class: 'lash', d: 'M18 52 Q50 20 82 52' }),
    );
    return { svg, pupil, jitter: { x: 0, y: 0, next: 0 } };
  }

  /** Your X: two swipes of a claw, pale, scratched in. */
  function scratchX(ms = 260) {
    const svg = el('svg:svg', { class: 'mark mark--scratch', viewBox: '0 0 100 100' });
    const a = swipe(24 + rand(-3, 3), 22 + rand(-3, 3), 77 + rand(-3, 3), 78 + rand(-3, 3), { claws: 3, gap: 4.2, w: 3.6, cls: 'scratch', ms, rough: 0.8 });
    const b = swipe(76 + rand(-3, 3), 23 + rand(-3, 3), 23 + rand(-3, 3), 77 + rand(-3, 3), { claws: 3, gap: 4.2, w: 3.6, cls: 'scratch', ms, delay: ms * 0.8, rough: 0.8 });
    svg.append(el('svg:defs', {}, [a.mask, b.mask]), a.g, b.g);
    return svg;
  }

  // The sigil behind the board: rings, a star, and marks around it.
  function sigil() {
    const box = el('div', { class: 'sigil' });
    const svg = el('svg:svg', { class: 'sigil__turn', viewBox: '-110 -110 220 220' });
    const g = el('svg:g');
    g.append(el('svg:circle', { r: 100 }), el('svg:circle', { r: 92 }), el('svg:circle', { r: 58 }));
    const pts = [];
    for (let i = 0; i < 5; i++) {
      const a = Math.PI / 2 + (i * 2 * Math.PI * 2) / 5;
      pts.push(`${(Math.cos(a) * 92).toFixed(1)} ${(Math.sin(a) * 92).toFixed(1)}`);
    }
    g.append(el('svg:path', { d: `M${pts.join(' L')} Z` }));
    const RUNES = 'ᚠᚢᚦᚨᚱᚲᚷᚹᚺᚾᛁᛃᛇᛈᛉᛊᛏᛒᛖᛗᛚᛜᛞᛟ';
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2;
      const x = Math.cos(a) * 96, y = Math.sin(a) * 96;
      g.append(el('svg:text', { x: x.toFixed(1), y: y.toFixed(1), transform: `rotate(${(a * 180) / Math.PI + 90} ${x.toFixed(1)} ${y.toFixed(1)})`, text: RUNES[i % RUNES.length] }));
    }
    svg.append(g);
    box.append(svg);
    return box;
  }

  /** The film over everything: grain, flicker, scratches on the film, and black bars (glitching). */
  function film(canvas) {
    const ctx = canvas.getContext('2d');
    const tiles = [];
    for (let k = 0; k < 4; k++) {
      const t = document.createElement('canvas');
      t.width = t.height = 192;
      const c = t.getContext('2d');
      const img = c.createImageData(192, 192);
      for (let i = 0; i < img.data.length; i += 4) {
        const v = Math.random() * 255;
        img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
        img.data[i + 3] = Math.random() < 0.5 ? 0 : 255;
      }
      c.putImageData(img, 0, 0);
      tiles.push(ctx.createPattern(t, 'repeat'));
    }
    const f = { grain: 0.07, bars: 0, cover: 0, lines: [], frame: 0 };
    const resize = () => {
      canvas.width = Math.ceil(window.innerWidth / 3);
      canvas.height = Math.ceil(window.innerHeight / 3);
    };
    resize();
    window.addEventListener('resize', resize);
    f.draw = () => {
      f.frame++;
      if (f.frame % 2) return; // (half the page's frames: about 22 a second, like film)
      const w = canvas.width, h = canvas.height;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, w, h);
      // glitching in: black bars covering more and more
      if (f.cover > 0) {
        ctx.fillStyle = '#000';
        if (f.cover >= 1) ctx.fillRect(0, 0, w, h);
        else {
          let y = 0;
          while (y < h) {
            const band = rand(2, 40);
            if (Math.random() < f.cover) ctx.fillRect(Math.random() < 0.2 ? rand(-w / 3, w / 3) : 0, y, w, band);
            y += band;
          }
        }
      }
      // black and red bars, a moment of glitch
      if (f.bars > 0) {
        f.bars--;
        for (let i = 0; i < 6; i++) {
          ctx.fillStyle = Math.random() < 0.3 ? 'rgba(120,0,8,0.55)' : 'rgba(0,0,0,0.85)';
          ctx.fillRect(rand(-w * 0.2, w * 0.3), rand(0, h), rand(w * 0.3, w), rand(2, 18));
        }
      }
      // grain
      ctx.globalAlpha = f.grain;
      ctx.fillStyle = tiles[(f.frame >> 1) % tiles.length];
      ctx.setTransform(1, 0, 0, 1, rand(-96, 0), rand(-96, 0));
      ctx.fillRect(0, 0, w + 96, h + 96);
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalAlpha = 1;
      // scratches on the film
      if (Math.random() < 0.05) f.lines.push({ x: rand(0, w), life: Math.floor(rand(2, 6)), a: rand(0.05, 0.16) });
      for (const line of f.lines) {
        ctx.fillStyle = `rgba(220,210,200,${line.a})`;
        ctx.fillRect(line.x + rand(-1, 1), 0, 1, h);
        line.life--;
      }
      f.lines = f.lines.filter((line) => line.life > 0);
    };
    return f;
  }

  /** The flicker of a failing bulb: how dark the screen is, this frame (0..1). */
  function flicker() {
    const f = { dark: 0, dip: 0, steady: false };
    f.next = () => {
      if (f.steady) return (f.dark = 0);
      if (f.dip > 0) f.dip--;
      else if (Math.random() < 0.012) f.dip = Math.floor(rand(2, 7));
      f.dark = f.dip > 0 ? rand(0.35, 0.7) : rand(0, 0.07);
      return f.dark;
    };
    return f;
  }

  // Words that flicker by, too quick to be sure of.
  const WHISPERS = ['LOOK AT ME', 'I SEE YOU', 'NO ESCAPE', 'STAY', 'PLAY', 'BEHIND YOU', "DON'T LEAVE", 'MINE'];

  function evil() {
    document.documentElement.classList.add('is-evil');
    const COLS = FOUR || CARDS ? 7 : 3;
    const ROWS = FOUR || CARDS ? 6 : 3;
    const VIEW = `0 0 ${COLS * 100} ${ROWS * 100}`;
    const root = el('div', { class: CARDS ? 'evil evil--four evil--cards' : FOUR ? 'evil evil--four' : 'evil' });
    const dark = el('div', { class: 'evil__dark' });
    const vignette = el('div', { class: 'evil__vignette' });
    const heat = el('div', { class: 'evil__heat' });       // (a red glow round the board, stronger as it gets tense)
    const closing = el('div', { class: 'evil__closing' }); // (and the dark closing in)
    const sig = sigil();
    const board = el('div', { class: 'evil__board' });
    const grooves = el('svg:svg', { class: 'evil__grooves', viewBox: VIEW });
    const groovesDefs = el('svg:defs');
    grooves.append(groovesDefs);
    const slash = el('svg:svg', { class: 'evil__slash', viewBox: VIEW });
    const cells = [];
    board.append(grooves);
    for (let i = 0; i < (CARDS ? 0 : COLS * ROWS); i++) {
      // (four in a row: a click anywhere in a column is a move there)
      const cell = el('div', { class: 'evil__cell', onclick: () => game && game.move(FOUR ? i % COLS : i) });
      cells.push(cell);
      board.append(cell);
    }
    // (crazy eights: the cards, on the table, under its slash)
    const tableBox = CARDS ? el('div', { class: 'evil__table' }) : null;
    if (tableBox) board.append(tableBox);
    const table = CARDS ? new window.JellECards.Table({ look: 'evil', root: tableBox, sound, play: (move) => game && game.move(move), slam: () => jolt(6) }) : null;
    board.append(slash);
    if (FOUR) {
      // the column you point at, on your turn: a dark red glow down it
      const glow = el('div', { class: 'evil__colglow' });
      board.append(glow);
      board.addEventListener('mousemove', (e) => {
        const r = board.getBoundingClientRect();
        glow.style.setProperty('--col', clamp(Math.floor(((e.clientX - r.left) / r.width) * COLS), 0, COLS - 1));
        glow.classList.add('is-on');
      });
      board.addEventListener('mouseleave', () => glow.classList.remove('is-on'));
    }
    const timer = el('div', { class: 'evil__timer' }, [el('i')]);
    const roundEl = el('div', { class: 'evil__round' });
    const scoreEl = el('div', { class: 'evil__score' });
    const msg = el('div', { class: 'evil__msg' });
    const flash = el('div', { class: 'evil__flash' });
    const canvas = el('canvas', { class: 'evil__film' });
    const blackout = el('div', { class: 'evil__blackout' });
    const riftSvg = el('svg:svg', { class: 'rift', width: '100%', height: '100%' }); // (you beat it: cracks of light splitting the dark)
    const riftEnds = [];
    root.append(heat, sig, board, timer, roundEl, scoreEl, msg, vignette, closing, dark, riftSvg, flash, canvas, blackout);
    app.append(root);
    const grin = window.JellEGrin ? new window.JellEGrin(root, canvas) : null; // (its jumpscares: under the film's grain)
    root.style.visibility = 'hidden'; // (nothing shows till its intro: caught you cheating, its window's up a moment before it snaps)
    const fx = film(canvas);
    const bulb = flicker();
    const spots = () => (table ? table.spots() : cells);
    requestAnimationFrame(() => requestAnimationFrame(() => report(spots(), board)));
    window.addEventListener('resize', () => report(spots(), board));

    // the board's lines, clawed into the dark (during the intro: drawGrooves)
    function drawGrooves(gap = 420) {
      // (four in a row: down each side of every column, and along the bottom; crazy eights: across, between the hands and the pile)
      const ends = CARDS
        ? [[10, 189, 690, 189], [10, 411, 690, 411]]
        : FOUR
        ? [...[0, 1, 2, 3, 4, 5, 6, 7].map((k) => [Math.min(Math.max(k * 100, 6), 694), 6, Math.min(Math.max(k * 100, 6), 694), 594]), [6, 596, 694, 596]]
        : [[100, 8, 100, 292], [200, 8, 200, 292], [8, 100, 292, 100], [8, 200, 292, 200]];
      if (FOUR) gap *= 0.55;
      ends.forEach(([x1, y1, x2, y2], i) => {
        later(i * gap, () => {
          const s = swipe(x1 + rand(-3, 3), y1 + rand(-4, 4), x2 + rand(-3, 3), y2 + rand(-4, 4), { claws: 3, gap: 5.5, w: 4.5, cls: 'groove', ms: 330, rough: 1 });
          groovesDefs.append(s.mask);
          grooves.append(s.g);
          if (y1 === y2) drips(grooves, x1, y1, x2, y2, 3);
          sound.scratch(0.35, 0.4);
        });
      });
    }

    let state = null;
    let eyes = [];        // (its eyes on the board: { svg, pupil, jitter, cell })
    let shown = Array(COLS * ROWS).fill(null);
    let cursor = { x: window.innerWidth / 2, y: window.innerHeight / 2 };
    let hushed = false;
    let scaring = false;
    let stopped = false;
    window.addEventListener('mousemove', (e) => {
      cursor = { x: e.clientX, y: e.clientY };
    });

    function say(text, ms = 1800, cls = '') {
      msg.className = `evil__msg is-shown ${cls}`;
      msg.textContent = text;
      clearTimeout(say.timer);
      say.timer = later(ms, () => msg.classList.remove('is-shown'));
    }

    function clearMarks() {
      for (const c of cells) {
        const old = c.firstChild;
        if (!old) continue;
        old.classList.add('is-gone');
        later(500, () => old.remove());
      }
      eyes = [];
      shown = Array(COLS * ROWS).fill(null);
      if (table) table.clear();
      slash.replaceChildren();
      board.classList.remove('is-lost', 'is-won');
    }

    function place(cell, mark) {
      if (shown[cell] === mark) return;
      shown[cell] = mark;
      // (four in a row: it drops down the column first, and lands)
      const row = Math.floor(cell / COLS);
      if (mark === 'X') {
        cells[cell].replaceChildren(scratchX());
        const fall = FOUR ? dropIn(cells[cell].firstChild, row) : 0;
        later(fall, () => sound.scratch(0.45, 0.42));
      } else {
        const e = eye();
        e.cell = cell;
        cells[cell].replaceChildren(e.svg);
        const fall = FOUR ? dropIn(e.svg, row) : 0;
        if (fall) e.svg.querySelector('.lid').style.animationDelay = `${fall}ms`; // (it opens once it has landed)
        eyes.push(e);
        later(fall, () => {
          sound.squelch();
          sound.thud(0.5);
          jolt(5);
          if (Math.random() < 0.35) sound.glitch();
        });
      }
    }

    /** Four in a row: `mark`, just put in a cell in row `row`, drops down its column from above the board. Returns ms till it lands. */
    function dropIn(mark, row) {
      const h = board.getBoundingClientRect().height / ROWS;
      const ms = Math.round(120 * Math.sqrt(row + 1));
      mark.animate([
        { transform: `translateY(${-(row + 1) * h}px)`, opacity: 0.2, easing: 'cubic-bezier(0.55, 0, 1, 0.6)' },
        { transform: 'translateY(0)', opacity: 1, offset: 0.85 },
        { transform: `translateY(${-h * 0.06}px)` , offset: 0.93 },
        { transform: 'translateY(0)' },
      ], { duration: ms / 0.85 });
      return ms;
    }

    function jolt(px) {
      root.style.setProperty('--sx', `${rand(-px, px)}px`);
      root.style.setProperty('--sy', `${rand(-px, px)}px`);
      later(60, () => root.style.setProperty('--sx', `${rand(-px, px) / 2}px`));
      later(120, () => {
        root.style.setProperty('--sx', '0px');
        root.style.setProperty('--sy', '0px');
      });
    }

    function strike(line, kind) {
      const [x1, y1, x2, y2] = line ? lineEnds(line, 46, COLS) : [60, 130, 640, 470]; // (crazy eights: across the table)
      if (kind === 'lose') {
        const s = swipe(x1, y1, x2, y2, { claws: 4, gap: 7, w: 7, cls: 'slash', ms: 260, rough: 1.4 });
        slash.append(el('svg:defs', {}, [s.mask]), s.g);
        drips(slash, x1, y1, x2, y2, 5);
        board.classList.add('is-lost');
      } else {
        // your win: a white crack through its eyes
        const pts = [];
        const n = 14;
        for (let i = 0; i <= n; i++) {
          const t = i / n;
          pts.push(`${(x1 + (x2 - x1) * t + rand(-7, 7)).toFixed(1)} ${(y1 + (y2 - y1) * t + rand(-7, 7)).toFixed(1)}`);
        }
        slash.append(el('svg:path', { class: 'crack', d: `M${pts.join(' L')}`, pathLength: '1' }));
        for (let b = 0; b < 5; b++) {
          const [px, py] = pts[Math.floor(rand(2, n - 2))].split(' ').map(Number);
          const a = rand(0, Math.PI * 2), l = rand(15, 40);
          slash.append(el('svg:path', { class: 'crack crack--branch', d: `M${px} ${py} L${px + Math.cos(a) * l * 0.5 + rand(-5, 5)} ${py + Math.sin(a) * l * 0.5 + rand(-5, 5)} L${px + Math.cos(a) * l} ${py + Math.sin(a) * l}`, pathLength: '1' }));
        }
        board.classList.add('is-won');
      }
    }

    /**
     * A jumpscare: its grin, right in your face, filling the screen
     * (grin.js), a shriek and then it laughs at you, its jaw going with
     * each "ha", the light strobing on it and everything shaking. (Its
     * laugh not ready, or no WebGL: it screams, the screen strobing.)
     */
    function scare(ms, final) {
      scaring = true;
      const laughs = sound.canLaugh;
      if (laughs) {
        sound.scream(final ? 380 : 240, final); // (the shock of it...)
        sound.laugh(final ? 160 : 110);         // (...and its laugh, in your face)
      } else sound.scream(ms, final);
      root.classList.add('is-scare');
      const showing = grin && grin.show({ level: () => sound.laughLevel() });
      let k = 0;
      const strobe = () => {
        if (!scaring) return;
        flash.style.background = k < 4 ? (k % 2 ? '#efe2da' : '#5a0004') : k % 2 ? '#3a0003' : '#140001';
        // (on its grin: flashes of white and red as it hits, then a flicker, and a jolt with each "ha")
        const loud = laughs ? sound.laughLevel() : 0;
        if (showing) grin.strobe(k < 4 ? (k % 2 ? 'white' : 'red') : k % 2 && loud < 0.3 ? 'dark' : loud > 0.55 && k % 3 === 0 ? 'red' : null);
        const px = k < 6 ? 26 : laughs ? 5 + 16 * loud : 12;
        jolt(px);
        if (showing) grin.jolt(px);
        fx.bars = 2;
        k++;
        later(k < 4 ? 45 : 70, strobe);
      };
      strobe();
    }

    function unscare() {
      scaring = false;
      if (grin) grin.hide();
      sound.stopLaugh(450); // (its laugh, cut off in the dark, echoing)
      root.classList.remove('is-scare');
      flash.style.background = '';
      blackout.classList.add('is-on', 'is-instant');
      later(260, () => {
        blackout.classList.remove('is-on', 'is-instant');
        if (!stopped) sound.unhush(2600);
        hushed = false;
        bulb.steady = false;
      });
    }

    function hush(ms) {
      hushed = true;
      sound.hush(ms);
      bulb.steady = true;
      root.classList.add('is-hushed');
    }

    function unhush(ms) {
      hushed = false;
      sound.unhush(ms);
      bulb.steady = false;
      root.classList.remove('is-hushed');
    }

    // ---- what the app says
    game.on((message) => {
      if (message.type === 'state') {
        state = message.state;
        state.at = performance.now();
        if (table) {
          if (state.round) table.update(state.board, { yours: state.turn === 'X' && state.phase === 'play' }); // (not in the intro: the cards are dealt as round 1 starts)
        } else for (let i = 0; i < state.board.length; i++) if (state.board[i] && !shown[i]) place(i, state.board[i]);
        roundEl.textContent = state.round ? `ROUND ${state.round}` : '';
        scoreEl.innerHTML = '';
        scoreEl.append(el('span', { text: 'YOU' }), el('b', { text: String(state.score.you) }), el('i', { text: '†' }),
          el('b', { text: String(state.score.me) }), el('span', { text: 'ME' }));
        board.classList.toggle('is-yours', state.turn === 'X');
        return;
      }
      const f = message.fx;
      if (f === 'intro') intro(message.snap || 0, message.snapIn || 0);
      else if (f === 'round') {
        clearMarks();
        say(`ROUND ${message.round}`, 1300, 'is-round');
        sound.thud(0.8);
        fx.bars = 3;
        root.classList.add('is-hud');
      } else if (f === 'place') {
        if (!table) place(message.cell, message.mark); // (crazy eights: the table works out what moved from the state that follows)
      }
      else if (f === 'lose') {
        strike(message.line, 'lose');
        sound.boom();
        jolt(14);
        fx.bars = 5;
        later(2200, () => say('AGAIN.', 1700, 'is-big'));
      } else if (f === 'draw') {
        later(500, () => say('AGAIN.', 1700, 'is-big'));
        sound.thud(0.9);
      } else if (f === 'win') {
        strike(message.line, 'win');
        sound.glitch();
        later(200, () => sound.glitch());
        fx.bars = 8;
        jolt(18);
        root.classList.add('is-breaking');
      } else if (f === 'slow') {
        say('TOO SLOW', 1200, 'is-small');
        timer.classList.add('is-flash');
        later(500, () => timer.classList.remove('is-flash'));
      } else if (f === 'hush') hush(message.ms || 1200);
      else if (f === 'unhush') unhush(2500);
      else if (f === 'scare') scare(message.ms || 1100, !!message.final);
      else if (f === 'laugh-audio') sound.setLaugh(message.audio, message.rate);
      else if (f === 'unscare') unscare();
      else if (f === 'fake') fake();
      else if (f === 'shatter') shatter();
      else if (f === 'redeem') redeem();
      else if (f === 'rift') rift(message.level || 1);
      else if (f === 'fight') fight();
      else if (f === 'slam') slam();
      else if (f === 'whiteout') whiteout();
    });

    /**
     * Its revenge begins: the screen glitches out to black, and it tells
     * you how it is. Caught you cheating (`snapMs`): it starts with it
     * snapping, `snapIn` ms from now, its grin in your face, laughing, for
     * `snapMs` (and the app is told: Jell-E turns, out of sight), and then
     * it's dark.
     */
    function intro(snapMs = 0, snapIn = 0) {
      const go = (t) => {
        later(t + 2000, () => sound.start(6));
        later(t + 2400, () => say('i saw that.', 2100));
        later(t + 4800, () => say("cheaters don't get to leave.", 1900));
        later(t + 6900, () => {
          say('beat me...\nand you can go.', 2100);
          sound.whisper();
        });
        later(t + 7300, () => {
          root.classList.add('is-lit');
          drawGrooves(300);
        });
      };
      if (snapMs) {
        const due = new Promise((ok) => later(snapIn, ok));
        Promise.all([due, sound.whenLaugh(snapIn + 600)]).then(() => {
          root.style.visibility = '';
          root.classList.add('is-black'); // (dark behind it: as its grin goes, it's dark)
          scare(snapMs, false);
          if (game.scared) game.scared();
          later(snapMs, () => {
            // its grin's gone, its laugh going on in the dark
            scaring = false;
            if (grin) grin.hide();
            root.classList.remove('is-scare');
            flash.style.background = '';
            fx.bars = 4;
            sound.boom();
          });
          go(snapMs - 1200);
        });
        return;
      }
      root.style.visibility = '';
      // the screen glitches out to black
      sound.staticBurst(1000);
      const t0 = performance.now();
      const cover = () => {
        const k = (performance.now() - t0) / 1100;
        fx.cover = Math.min(k * k, 1);
        if (k < 1) requestAnimationFrame(cover);
        else {
          root.classList.add('is-black');
          fx.cover = 0;
          sound.boom();
        }
      };
      cover();
      go(0);
    }

    /** Dread: the music stops... a knock somewhere... and it comes back. */
    function fake() {
      hush(1500);
      later(rand(2300, 3600), () => (Math.random() < 0.55 ? sound.knock() : sound.whisper()));
      later(rand(5200, 6200), () => {
        if (!scaring) unhush(3000);
      });
    }

    // ---- you beat it: its hell comes apart (the app says when: desktop/revenge.js _finale)

    /** Its hell's coming apart: the screen shaking, harder with `level` (0..4), the ground rumbling (horror.js rumble). */
    let quakeLevel = 0;
    function quake(level) {
      const was = quakeLevel;
      quakeLevel = level;
      sound.rumble(level, 10.5);
      if (was > 0 || level <= 0) return;
      const shake = () => {
        if (quakeLevel <= 0) {
          root.style.translate = root.style.scale = '';
          return;
        }
        root.style.scale = '1.03'; // (a little bigger: its edges never show, shaking)
        const px = 2 + 5 * quakeLevel * quakeLevel / 4;
        root.style.translate = `${rand(-px, px).toFixed(1)}px ${rand(-px, px).toFixed(1)}px`;
        later(45, shake);
      };
      shake();
    }

    /**
     * Cracks of light splitting the dark (`level` 1..4: more of them, and
     * longer, each wave from the last), light leaking through them, the
     * crack through its eyes blazing.
     */
    function rift(level) {
      root.classList.remove('is-breaking'); // (no more flickering: it's coming apart)
      root.classList.add('is-redeemed');    // (the crack through its eyes blazes; the clock and the words fade)
      root.classList.remove('is-raging');
      riftSvg.style.opacity = '';
      riftSvg.classList.add('is-on');
      root.style.setProperty('--leak', String(Math.min(0.25 * level, 1))); // (light leaking through: the glow round the board, warm now)
      const W = window.innerWidth, H = window.innerHeight;
      const b = board.getBoundingClientRect();
      const cx = b.left + b.width / 2, cy = b.top + b.height / 2;
      const n = [0, 3, 4, 6, 10][Math.min(level, 4)];
      for (let i = 0; i < n; i++) {
        // from the board (or, later on, from a crack already there) out toward the screen's edge
        const from = level > 1 && riftEnds.length && Math.random() < 0.6 ? riftEnds[Math.floor(rand(0, riftEnds.length))] : [cx + rand(-b.width / 3, b.width / 3), cy + rand(-b.height / 3, b.height / 3)];
        const a = rand(0, Math.PI * 2);
        const len = rand(0.25, 0.45 + 0.15 * level) * Math.hypot(W, H);
        const steps = 12;
        let [x, y] = from;
        const pts = [[x, y]];
        let dir = a;
        for (let k = 0; k < steps; k++) {
          dir += rand(-0.45, 0.45);
          x += Math.cos(dir) * len / steps;
          y += Math.sin(dir) * len / steps;
          pts.push([x, y]);
          if (Math.random() < 0.3) {
            // a little branch
            const bd = dir + rand(0.6, 1.2) * (Math.random() < 0.5 ? -1 : 1);
            const bl = rand(20, 70) * (1 + level * 0.3);
            riftSvg.append(el('svg:path', { class: 'rift__crack rift__crack--branch', d: `M${x.toFixed(1)} ${y.toFixed(1)} L${(x + Math.cos(bd) * bl).toFixed(1)} ${(y + Math.sin(bd) * bl).toFixed(1)}`, pathLength: '1', style: `animation-delay:${(i * 90 + k * 40 + 120).toFixed(0)}ms` }));
          }
        }
        riftEnds.push(pts[Math.floor(steps / 2)], pts[steps]);
        riftSvg.append(el('svg:path', { class: 'rift__crack', d: `M${pts.map((p) => `${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join(' L')}`, pathLength: '1', style: `animation-delay:${(i * 90).toFixed(0)}ms;stroke-width:${(1.6 + level * 0.9).toFixed(1)}px` }));
      }
      sound.glitch();
      sound.boom();
      jolt(10 + 6 * level);
      fx.bars = 3 + level;
      quake(level);
    }

    /** Its hell fights back ("No one leaves my game"): the red surges, the sigil flares and spins, the dark closes in on the light. */
    function fight() {
      root.classList.add('is-raging');
      riftSvg.style.opacity = '0.35';
      sig.style.opacity = '0.9';
      heat.style.opacity = '1';
      closing.style.opacity = '0.85';
      sound.boom();
      sound.unhush(400);
      sound.setTension(1);
      let k = 0;
      const pulse = () => {
        if (k > 9 || !root.classList.contains('is-raging')) {
          flash.style.background = '';
          return;
        }
        flash.style.background = k % 2 ? 'rgba(90, 0, 6, 0.55)' : '';
        fx.bars = 2;
        k++;
        later(k < 4 ? 70 : 140, pulse);
      };
      pulse();
    }

    /** Its hell has gone dark again for a moment ('lunge': "No one."): a slam. */
    function slam() {
      sound.boom();
      sound.thud(1);
      jolt(30);
      fx.bars = 5;
    }

    /**
     * ...and the light takes it all: the cracks blaze, the screen goes white,
     * a huge hit; and out of the white, its hell's gone: your own screen, in
     * a warm light, motes of light drifting up, and a hopeful tune (horror.js
     * hope). Then the light fades too.
     */
    function whiteout() {
      stopped = true;
      scaring = false;
      hushed = true;
      if (grin) grin.hide();
      sound.stopLaugh(100);
      sound.whiteout();
      later(700, () => sound.hope());
      quakeLevel = 0;
      const white = el('div', { class: 'whiteout' });
      app.append(white);
      requestAnimationFrame(() => white.classList.add('is-on'));
      later(900, () => {
        root.style.display = 'none'; // (its hell, gone)
        const light = dawn();
        app.insertBefore(light, white); // (under the white, still on top: fading. Not white moved: that would restart its fade)
        white.classList.add('is-fading');
        later(2600, () => white.remove());
        later(4200, () => light.classList.add('is-fading'));
        later(8500, () => light.remove());
      });
    }

    /** (The old ending, kept for 'redeem': the dark just lifts into the light.) */
    function redeem() {
      stopped = true;
      scaring = false;
      hushed = true;
      if (grin) grin.hide();
      sound.stopLaugh(200);
      sound.stop(1600);
      sound.hope();
      flash.style.background = '';
      root.classList.remove('is-scare', 'is-breaking');
      root.classList.add('is-redeemed');
      const light = dawn();
      later(2600, () => root.classList.add('is-lifting'));
      later(5800, () => light.classList.add('is-fading'));
      later(10000, () => light.remove());
    }

    /** You won: the screen shatters, and fades away. */
    function shatter() {
      stopped = true;
      scaring = false;
      if (grin) grin.hide();
      root.classList.remove('is-scare');
      flash.style.background = '#f3ebe6';
      sound.stop(1400);
      sound.glitch();
      later(90, () => {
        flash.style.background = '';
        root.classList.add('is-gone');
      });
    }

    // ---- every frame: the eyes follow your cursor, the clock runs down, the bulb flickers
    let lastTension = -1;
    let nextWhisper = performance.now() + rand(15000, 30000);
    let nextWord = performance.now() + rand(9000, 20000);
    let nextGlitch = performance.now() + rand(12000, 25000);
    let lastFrame = 0;
    function frame(now) {
      requestAnimationFrame(frame);
      if (now - lastFrame < FRAME_MS) return;
      lastFrame = now;
      fx.draw();
      dark.style.opacity = (bulb.next() + (hushed ? 0.25 : 0)).toFixed(3);
      // its eyes: on your cursor, with little darts now and then
      const rect = board.getBoundingClientRect();
      const cellW = rect.width / COLS;
      const cellH = rect.height / ROWS;
      for (const e of eyes) {
        const cx = rect.left + cellW * (e.cell % COLS + 0.5);
        const cy = rect.top + cellH * (Math.floor(e.cell / COLS) + 0.5);
        let dx = cursor.x - cx, dy = cursor.y - cy;
        const d = Math.hypot(dx, dy) || 1;
        const reach = Math.min(d / 260, 1);
        if (now > e.jitter.next) {
          e.jitter.next = now + rand(700, 2400);
          e.jitter.x = rand(-2, 2);
          e.jitter.y = rand(-1.5, 1.5);
        }
        dx = (dx / d) * reach * 17 + e.jitter.x;
        dy = (dy / d) * reach * 12 + e.jitter.y;
        e.pupil.setAttribute('cx', (50 + dx).toFixed(2));
        e.pupil.setAttribute('cy', (50 + dy).toFixed(2));
        e.pupil.setAttribute('r', (scaring ? 2.2 : 5.2 - 2.4 * (1 - Math.min(d / 200, 1))).toFixed(2));
      }
      if (table) table.frame(now, cursor, scaring); // (crazy eights: the eyes on its cards)
      // the clock: a line of blood under the board, draining
      let left = 1;
      if (state && state.timer && !scaring) {
        left = clamp((state.timer.deadline - Date.now()) / state.timer.total, 0, 1);
        timer.style.setProperty('--left', left.toFixed(4));
        timer.classList.add('is-on');
        timer.classList.toggle('is-low', left < 0.3);
      } else {
        timer.classList.remove('is-on', 'is-low');
      }
      // how tense it is: the round, its threats, and your clock running out
      if (state && !stopped) {
        let t = 0.12 + 0.05 * Math.min(state.round || 0, 6) + (state.threat ? 0.15 : 0);
        if (state.timer) t += 0.6 * clamp((0.65 - left) / 0.65, 0, 1);
        t = clamp(t, 0, 1);
        if (Math.abs(t - lastTension) > 0.02) {
          lastTension = t;
          sound.setTension(t);
          heat.style.opacity = t.toFixed(3);
          closing.style.opacity = clamp((t - 0.35) / 0.65, 0, 1).toFixed(3);
          sig.style.opacity = root.classList.contains('is-lit') && !hushed ? (0.22 + 0.25 * t).toFixed(3) : '';
        }
      }
      // now and then: a whisper, a word that flickers by, a glitch
      if (!hushed && !scaring && !stopped && root.classList.contains('is-hud')) {
        if (now > nextWhisper) {
          nextWhisper = now + rand(20000, 40000);
          sound.whisper();
        }
        if (now > nextWord) {
          nextWord = now + rand(14000, 30000);
          const was = roundEl.textContent;
          roundEl.textContent = pick(WHISPERS);
          roundEl.classList.add('is-word');
          later(140, () => {
            roundEl.textContent = state && state.round ? `ROUND ${state.round}` : was;
            roundEl.classList.remove('is-word');
          });
        }
        if (now > nextGlitch) {
          nextGlitch = now + rand(12000, 26000);
          fx.bars = 3;
          jolt(4);
          if (Math.random() < 0.5) sound.glitch();
        }
      }
    }
    requestAnimationFrame(frame);
  }

  /** The light breaking through, you've beaten it (redeem): a warm glow from the board, growing to flood the screen, and motes of light drifting up. Over the page, not in it: it stays as the dark goes. */
  function dawn() {
    const d = el('div', { class: 'dawn' }, [el('div', { class: 'dawn__glow' })]);
    for (let i = 0; i < 46; i++) {
      d.append(el('i', {
        class: 'dawn__mote',
        style: `left:${rand(5, 95).toFixed(1)}%;top:${rand(35, 105).toFixed(1)}%;--s:${rand(2, 6).toFixed(1)}px;--d:${rand(4, 9).toFixed(1)}s;--w:${rand(-40, 40).toFixed(0)}px;animation-delay:${rand(0.3, 3.5).toFixed(2)}s`,
      }));
    }
    app.append(d);
    requestAnimationFrame(() => d.classList.add('is-on'));
    return d;
  }

  // =====================================================================
  // Another screen, dark
  // =====================================================================

  function curtain() {
    document.documentElement.classList.add('is-evil');
    const root = el('div', { class: 'evil evil--curtain' });
    const word = el('div', { class: 'curtain__word' });
    const flash = el('div', { class: 'evil__flash' });
    const canvas = el('canvas', { class: 'evil__film' });
    const dark = el('div', { class: 'evil__dark' });
    root.append(el('div', { class: 'evil__vignette' }), word, dark, flash, canvas);
    app.append(root);
    const fx = film(canvas);
    const bulb = flicker();
    let scaring = false;
    requestAnimationFrame(() => game.ready({ cells: [], board: null }));
    game.on((message) => {
      if (message.type !== 'fx') return;
      const f = message.fx;
      if (f === 'intro') {
        const t0 = performance.now();
        const cover = () => {
          const k = (performance.now() - t0) / 1100;
          fx.cover = Math.min(k * k, 1);
          if (k < 1) requestAnimationFrame(cover);
          else {
            root.classList.add('is-black');
            fx.cover = 0;
          }
        };
        cover();
      } else if (f === 'scare') {
        scaring = true;
        let k = 0;
        const strobe = () => {
          if (!scaring) return;
          flash.style.background = k % 2 ? '#2a0002' : '#6a0005';
          fx.bars = 2;
          k++;
          later(60, strobe);
        };
        strobe();
      } else if (f === 'unscare') {
        scaring = false;
        flash.style.background = '';
      } else if (f === 'rift' || f === 'slam') {
        fx.bars = 4; // (you beat it: its hell's coming apart here too)
      } else if (f === 'whiteout') {
        flash.style.transition = 'background-color 250ms';
        flash.style.background = '#fffaf0';
        later(900, () => root.classList.add('is-lifting'));
      } else if (f === 'redeem') {
        // (you beat it: the dark lifts here too)
        scaring = false;
        flash.style.background = '';
        later(2600, () => root.classList.add('is-lifting'));
      } else if (f === 'shatter') {
        scaring = false;
        flash.style.background = '#f3ebe6';
        later(90, () => {
          flash.style.background = '';
          root.classList.add('is-gone');
        });
      } else if (f === 'lose' || f === 'round') {
        fx.bars = 4;
      }
    });
    let nextWord = performance.now() + rand(6000, 14000);
    let lastFrame = 0;
    function frame(now) {
      requestAnimationFrame(frame);
      if (now - lastFrame < FRAME_MS) return;
      lastFrame = now;
      fx.draw();
      dark.style.opacity = bulb.next().toFixed(3);
      if (now > nextWord && root.classList.contains('is-black')) {
        nextWord = now + rand(9000, 22000);
        word.textContent = pick(WHISPERS);
        word.style.left = `${rand(15, 70)}%`;
        word.style.top = `${rand(15, 75)}%`;
        word.classList.add('is-shown');
        later(rand(120, 380), () => word.classList.remove('is-shown'));
      }
    }
    requestAnimationFrame(frame);
  }

  if (!game) {
    app.textContent = 'This page is a window of Jell-E’s (desktop/games.js).';
    return;
  }
  gradients();
  if (mode === 'evil') evil();
  else if (mode === 'curtain') curtain();
  else nice();
})();
