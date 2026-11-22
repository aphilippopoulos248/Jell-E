/*
 * Crazy eights' window (desktop/game/cards.html). The app (desktop/cards.js)
 * keeps the game; this page shows it (the table: cards-art.js), says where
 * the pile and the deck are (jelleGame.ready: Jell-E's bud hops onto them)
 * and passes your moves on (jelleGame.move: a card, an 8 with the suit you
 * picked, or -1 for the deck).
 *
 * The same little glassy card as the other games', with the table in it:
 * Jell-E's cards face down along the top, the deck and the pile in the
 * middle, yours along the bottom. On your turn the cards that fit lift up
 * when you point at them; one that doesn't gives a little shake.
 *
 * And a Cheat button, as on the other boards: Jell-E looks away, whistling,
 * its cards turn face up (a peek), and clicking one of yours slips it into
 * its hand (jelleGame.swap). If it catches you at it, your card stops
 * half-way, the colour drains out as Jell-E grins at you ('caught'), then the
 * lights go out, it screams, and the table shreds ('snap'). ('corrupt': it
 * goes bad as its revenge starts, for `jelle revenge`.)
 */
(function () {
  'use strict';

  const game = window.jelleGame;
  const app = document.getElementById('app');
  const sound = new window.Horror();
  const { Table } = window.JellECards;
  const SVG = 'http://www.w3.org/2000/svg';
  const later = (ms, fn) => setTimeout(fn, ms);
  const rand = (a, b) => a + Math.random() * (b - a);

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
    app.textContent = 'This page is a window of Jell-E’s (desktop/cards.js).';
    return;
  }

  // ---- the card ----------------------------------------------------------------------

  const scores = { you: el('b', { text: '0' }), draws: el('b', { text: '0' }), me: el('b', { text: '0' }) };
  const status = el('div', { class: 'status' });
  const again = el('button', { class: 'again', text: 'Deal again', onclick: () => game.again() });
  const close = el('button', { class: 'card__close', title: 'Put the cards away', 'aria-label': 'Close', text: '×', onclick: () => !frozen && game.close() });
  const cheatLabel = el('span', { class: 'cheat__label', text: 'Cheat' });
  const cheat = el('button', { class: 'cheat', title: 'Psst... make Jell-E look away', onclick: () => !cheat.disabled && game.cheat() }, [
    el('svg:svg', { class: 'cheat__eye', viewBox: '0 0 24 24', 'aria-hidden': 'true' }, [
      el('svg:path', { d: 'M3 11 Q12 18 21 11 M6 14.2 L4.6 16.4 M10 15.9 L9.5 18.4 M14 15.9 L14.5 18.4 M18 14.2 L19.4 16.4' }),
    ]),
    cheatLabel,
  ]);
  cheat.disabled = true;
  const felt = el('div', { class: 'felt' });
  const card = el('div', { class: 'card' }, [
    el('div', { class: 'card__bar' }, [
      el('div', { class: 'card__title' }, [el('span', { class: 'blob' }), document.createTextNode('Crazy Eights')]),
      close,
    ]),
    el('div', { class: 'scores' }, [
      el('div', {}, [el('span', { text: 'You' }), scores.you]),
      el('div', {}, [el('span', { text: 'Draws' }), scores.draws]),
      el('div', {}, [el('span', { text: 'Jell-E' }), scores.me]),
    ]),
    felt,
    status,
    el('div', { class: 'actions' }, [again, cheat]),
  ]);
  const black = el('div', { class: 'card__black' }); // (it snaps: the lights go out)
  card.append(black);
  app.append(card);

  const table = new Table({
    look: 'nice',
    root: felt,
    sound,
    play: (move) => game.move(move),
    slip: (c) => game.swap(c),
  });

  // Where the pile and the deck are (for Jell-E's bud), once the card has popped in.
  requestAnimationFrame(() => Promise.all(card.getAnimations().map((a) => a.finished.catch(() => {}))).then(() => {
    const box = (e) => {
      const r = e.getBoundingClientRect();
      return { x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height) };
    };
    game.ready({ cells: table.spots().map(box), board: box(felt) });
  }));

  // ---- getting caught -------------------------------------------------------------------

  /** It turned round right as you did it: your card stops half-way into its hand, and everything freezes. */
  function caught(c, ms) {
    frozen = true;
    table.caught(c);
    card.classList.add('is-caught');
    card.classList.remove('is-yours', 'is-away');
    sound.caught(ms);
    cheat.disabled = true;
    close.disabled = true;
    later(ms * 0.56, () => {
      status.textContent = 'i saw that.';
      status.classList.remove('is-thinking');
      status.classList.add('is-saw');
    });
  }

  /** ...and then it snaps: the lights go out, it screams, and the table shreds and is gone. */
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

  /** It goes bad (its revenge is starting): it glitches, bleeds red and is gone. */
  function corrupt() {
    frozen = true;
    table.freeze();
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

  // ---- what the app says -------------------------------------------------------------

  let frozen = false; // (it caught you cheating: nothing moves any more)
  let deal = null;
  let wasOver = null;
  game.on((message) => {
    if (message.type === 'fx') {
      const f = message.fx;
      if (f === 'away') {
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
    if (s.deal !== deal) {
      // a new game: the cards are swept away, and dealt again
      if (deal !== null) table.clear();
      deal = s.deal;
      wasOver = null;
    }
    const yours = s.turn === 'X' && !s.over && !s.busy;
    const away = !!s.away && s.turn === 'X' && !s.over;
    table.update(s, { yours, away });
    scores.you.textContent = s.score.you;
    scores.draws.textContent = s.score.draws;
    scores.me.textContent = s.score.me;
    status.textContent = s.status;
    status.classList.toggle('is-thinking', s.turn === 'O' && !s.over && !s.away);
    status.classList.remove('is-saw');
    card.classList.toggle('is-yours', yours);
    card.classList.toggle('is-over', !!s.over);
    card.classList.toggle('is-away', away);
    cheat.disabled = !s.canCheat && !s.away;
    cheat.classList.toggle('is-used', !s.canCheat && !s.away);
    const over = s.over ? JSON.stringify(s.over) : null;
    if (s.over && over !== wasOver) {
      const o = s.over;
      later(520, () => sound.jingle(o.winner === 'X' ? 'win' : o.winner === 'O' ? 'lose' : 'draw'));
    }
    wasOver = over;
  });
})();
