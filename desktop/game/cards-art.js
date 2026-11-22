/*
 * The cards (desktop/game/cards.html, and game.html for its revenge): how a
 * card looks, and the table they're played on. Two looks:
 *
 *   'nice': playing for fun. Little white cards, hearts and diamonds in
 *   coral, clubs and spades in Jell-E's blue; the jacks, queens and kings
 *   are little jelly royals (royal); the 8s (wild) have a little jelly blob
 *   on them; the backs are blue jelly with a blob in the middle.
 *
 *   'evil': its revenge (board.js, ?game=cards). Its own deck: old cards,
 *   bone-coloured and grimy, burnt dark at the edges, the red suits in dried
 *   blood that drips, the black ones in something black. Its jacks, queens
 *   and kings are the same jelly royals, twisted (royal); its 8s are an eye;
 *   and the back of every card is an eye too, in a wet socket, opening as
 *   the card's dealt, and they all watch your cursor (Table#frame).
 *
 * window.JellECards = { face, back, Table, SUITS }. A card is 0..51 (suit *
 * 13 + rank: desktop/crazyeights.js); a move is a card, an 8 as card +
 * 52 * (1 + suit), or -1 to draw.
 */
(function () {
  'use strict';

  const SVG = 'http://www.w3.org/2000/svg';
  const SUITS = ['hearts', 'diamonds', 'clubs', 'spades'];
  const RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
  const suitOf = (c) => Math.floor(c / 13);
  const rankOf = (c) => c % 13;
  const isEight = (c) => rankOf(c) === 7;
  const rand = (a, b) => a + Math.random() * (b - a);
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

  // ---- suits ------------------------------------------------------------------------

  // (each in a 100 x 100 box)
  const SHAPES = [
    [['path', { d: 'M50 90 C22 68 6 50 6 32 C6 17 17 7 30 7 C40 7 47 13 50 21 C53 13 60 7 70 7 C83 7 94 17 94 32 C94 50 78 68 50 90 Z' }]],
    [['path', { d: 'M50 4 Q68 30 88 50 Q68 70 50 96 Q32 70 12 50 Q32 30 50 4 Z' }]],
    [
      ['circle', { cx: 50, cy: 29, r: 19 }], ['circle', { cx: 28, cy: 57, r: 19 }], ['circle', { cx: 72, cy: 57, r: 19 }],
      ['path', { d: 'M45 48 H55 Q54 76 66 95 H34 Q46 76 45 48 Z' }],
    ],
    [
      ['path', { d: 'M50 5 C40 25 8 41 8 61 C8 75 19 83 31 83 C40 83 46 78 49 70 L51 70 C54 78 60 83 69 83 C81 83 92 75 92 61 C92 41 60 25 50 5 Z' }],
      ['path', { d: 'M46 66 H54 Q54 84 65 95 H35 Q46 84 46 66 Z' }],
    ],
  ];
  // (dried blood running off the red ones, evil: from the heart's point, from the diamond's)
  const DRIPS = [
    'M47.5 86 Q47 94 45.6 99 A4.4 4.4 0 1 0 54.4 99 Q53 94 52.5 86 Z',
    'M48 92 Q47.6 99 46.4 104 A3.6 3.6 0 1 0 53.6 104 Q52.4 99 52 92 Z',
  ];

  /** A suit's symbol (an SVG). */
  function pip(suit, { cls = '', evil = false } = {}) {
    const svg = el('svg:svg', { class: `pip ${cls}`, viewBox: '0 0 100 100', 'aria-hidden': 'true' });
    for (const [tag, attrs] of SHAPES[suit]) svg.append(el(`svg:${tag}`, attrs));
    if (evil && suit < 2) svg.append(el('svg:path', { class: 'pip__drip', d: DRIPS[suit], style: `animation-delay:${rand(0, 4).toFixed(2)}s` }));
    return svg;
  }

  // ---- an eye (evil: the backs of its cards, and its 8s) ----------------------------------

  /** As board.js's eye(): a wet socket, a black glossy eyeball, a white pupil that watches you (Table#frame). */
  function eye(cls = '') {
    const svg = el('svg:svg', { class: `mark mark--eye pc__eye ${cls}`, viewBox: '0 0 100 100' });
    const veins = [];
    for (let i = 0; i < 6; i++) {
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
    svg.jelleEye = { pupil, jitter: { x: 0, y: 0, next: 0 } };
    return svg;
  }

  /**
   * The jacks, queens and kings: little jelly royals, the same faces in both
   * looks. Playing for fun: a blue jelly face like Jell-E's, dot eyes with a
   * shine, pink cheeks, a little smile; the king has a crown and a fluffy
   * beard, the queen a tiara and long hair, the jack a jester's hat with
   * bells. Evil: exactly those, twisted (TWIST: every point of the drawing
   * pulled: the head leans, the jaw sags, the crown's points bend): the skin
   * dead grey, the eyes sunk into black sockets with a pinprick of white,
   * the little smile stretched into a grin full of teeth, the cheeks bruised,
   * a tear of blood, the gold tarnished.
   */
  let faceIds = 0;
  function royal(rank, suit, look) {
    const evil = look === 'evil';
    const id = `rf${++faceIds}`;
    const seed = rank * 7.3 + suit * 3.1;
    // How every point of the drawing is pulled, evil (the same for every face of a rank and suit: not a new twist each deal).
    const tw = evil
      ? (x, y) => {
        const sag = y > 62 ? (y - 62) * 0.3 : 0;            // (the jaw hangs)
        const lean = (y - 60) * -0.09;                      // (the head leans)
        const droop = x < 50 && y > 54 ? (50 - x) * 0.08 : 0; // (one side of the face slumps)
        const j = Math.sin(x * 12.9898 + y * 78.233 + seed) * 1.7; // (and nothing's quite straight)
        return [x + lean - droop * 0.4 + j * 0.6, y + sag + droop + j * 0.45];
      }
      : (x, y) => [x, y];
    const P = (d) => d.replace(/(-?\d+(?:\.\d+)?) (-?\d+(?:\.\d+)?)/g, (_, x, y) => tw(+x, +y).map((v) => v.toFixed(1)).join(' '));
    const at = (x, y) => tw(x, y);
    const C = evil
      ? {
        skin: ['#a29d97', '#6b6560', '#2c2522'], eye: '#040202', shine: null, cheek: '#2a0812', cheekOp: 0.5, mouth: '#0b0202', tooth: '#b9ad92',
        gold: '#5c4722', goldEdge: '#1c1208', tiara: '#40050a', hatA: '#2c0407', hatB: '#151010', bell: '#4d3c1e', beard: '#8b857a', hair: '#1c0f0c', line: '#120807',
      }
      : {
        skin: ['#e2f5ff', '#7cc4ff', '#2f74e6'], eye: '#12305e', shine: '#ffffff', cheek: '#ff8fb0', cheekOp: 0.6, mouth: '#12305e', tooth: '#fff',
        gold: '#ffcd4f', goldEdge: '#e19b1c', tiara: '#ff8fb0', hatA: suit < 2 ? '#ff6f91' : '#3d6fd0', hatB: '#ffffff', bell: '#ffcd4f', beard: '#f5f9ff', hair: suit < 2 ? '#ffb1c6' : '#9fc6ff', line: '#1d4f9e',
      };
    const svg = el('svg:svg', { class: `pc__royal-face${evil ? ' is-evil' : ''}`, viewBox: '0 0 100 114', 'aria-hidden': 'true' });
    const [gx, gy] = [evil ? 0.55 : 0.4, 0.38];
    svg.append(el('svg:defs', {}, [
      el('svg:radialGradient', { id: `${id}s`, cx: gx, cy: gy, r: 0.75 }, [
        el('svg:stop', { offset: 0, 'stop-color': C.skin[0] }), el('svg:stop', { offset: 0.55, 'stop-color': C.skin[1] }), el('svg:stop', { offset: 1, 'stop-color': C.skin[2] }),
      ]),
    ]));
    const add = (tag, attrs) => svg.append(el(`svg:${tag}`, attrs));

    // the queen's hair, behind her head
    if (rank === 11) {
      add('path', { d: P('M31 44 C19 56 19 82 25 100 C30 94 33 82 33 70 Z'), fill: C.hair, stroke: C.line, 'stroke-width': 0.8, 'stroke-opacity': 0.4 });
      add('path', { d: P('M69 44 C81 56 81 82 75 100 C70 94 67 82 67 70 Z'), fill: C.hair, stroke: C.line, 'stroke-width': 0.8, 'stroke-opacity': 0.4 });
    }
    // the head: a jelly blob
    add('path', { d: P('M50 34 C33 34 25 48 25 64 C25 80 35 92 50 92 C65 92 75 80 75 64 C75 48 67 34 50 34 Z'), fill: `url(#${id}s)`, stroke: evil ? '#1a1210' : 'rgba(29,79,158,0.35)', 'stroke-width': 1 });
    if (evil) {
      // (dark under the eyes, and a crack in the skin)
      for (const ex of [41, 59]) {
        const [x, y] = at(ex, 63);
        add('ellipse', { cx: x, cy: y, rx: 8, ry: 6, fill: '#2a0a0a', opacity: 0.45 });
      }
      add('path', { d: P('M60 36 L57 43 L61 48 L58 53'), fill: 'none', stroke: '#1a0c0a', 'stroke-width': 0.9, opacity: 0.8 });
    }
    // the king's beard
    if (rank === 12) {
      add('path', {
        // (evil: the same beard, hanging further, below the grin that's eaten its top)
        d: P(evil ? 'M31 74 C31 92 41 104 50 107 C59 104 69 92 69 74 C62 83 56 85 50 85 C44 85 38 83 31 74 Z' : 'M33 76 C34 90 42 99 50 101 C58 99 66 90 67 76 C62 83 56 85 50 85 C44 85 38 83 33 76 Z'),
        fill: C.beard, stroke: evil ? '#2a241e' : 'rgba(29,79,158,0.3)', 'stroke-width': 0.9,
      });
      if (evil) add('path', { d: P('M36 90 L35 101 M41 95 L40 108 M47 98 L46 111 M53 98 L54 110 M59 95 L61 106 M64 90 L66 99'), stroke: '#2e2822', 'stroke-width': 1.1, fill: 'none', 'stroke-linecap': 'round' });
    }
    // cheeks
    for (const cx of [35, 65]) {
      const [x, y] = at(cx, 70);
      add('ellipse', { cx: x, cy: y, rx: evil ? 5.5 : 4.6, ry: evil ? 3.6 : 2.8, fill: C.cheek, opacity: C.cheekOp });
    }
    // eyes
    [[42, 60], [58, 60]].forEach(([ex, ey], i) => {
      const [x, y] = at(ex, ey);
      if (evil) {
        const big = i === 1 ? 1.15 : 1; // (one bigger than the other)
        add('ellipse', { cx: x, cy: y + 1, rx: 5.8 * big, ry: 7.6 * big, fill: C.eye });
        add('circle', { cx: x + (i ? -1.2 : 0.8), cy: y + 1.5, r: 1.15, fill: '#efe9de' });
      } else {
        add('ellipse', { cx: x, cy: y, rx: 3.6, ry: 4.8, fill: C.eye });
        add('circle', { cx: x + 1.2, cy: y - 1.7, r: 1.3, fill: C.shine });
      }
    });
    // the mouth: a little smile; evil, the same smile stretched wide, full of teeth
    if (!evil) {
      add('path', { d: 'M44.5 72 Q50 77.5 55.5 72', fill: 'none', stroke: C.mouth, 'stroke-width': 2, 'stroke-linecap': 'round' });
    } else {
      const top = (t) => [28 + 44 * t, 65 + 13 * 4 * t * (1 - t) - (t < 0.12 || t > 0.88 ? 2.5 : 0)];
      const bot = (t) => [28 + 44 * t, 65 + 30 * 4 * t * (1 - t)];
      const lip = [];
      for (let k = 0; k <= 16; k++) lip.push(top(k / 16));
      for (let k = 16; k >= 0; k--) lip.push(bot(k / 16));
      add('path', { d: P(`M${lip.map((p) => p.map((v) => v.toFixed(1)).join(' ')).join(' L')} Z`), fill: C.mouth, stroke: '#1a0806', 'stroke-width': 0.8 });
      const teeth = [];
      // (crooked, yellowed, uneven, a few missing: long thin ones, stubby ones, each leaning its own way)
      const n = 15;
      for (let k = 1; k < n; k++) {
        const r1 = Math.abs(Math.sin(k * 2.31 + seed)), r2 = Math.sin(k * 5.17 + seed * 1.3);
        if (r1 > 0.9) continue; // (one gone)
        const w = 0.022 + r1 * 0.02;
        const [ax, ay] = top(k / n - w), [bx, by] = top(k / n + w);
        const len = 3 + r1 * 6.5;
        const lean = r2 * 1.6;
        const mx = (ax + bx) / 2, my = (ay + by) / 2;
        teeth.push(`M${ax.toFixed(1)} ${ay.toFixed(1)} Q${(ax + lean * 0.3).toFixed(1)} ${(my + len * 0.6).toFixed(1)} ${(mx + lean).toFixed(1)} ${(my + len).toFixed(1)} Q${(bx + lean * 0.3).toFixed(1)} ${(my + len * 0.6).toFixed(1)} ${bx.toFixed(1)} ${by.toFixed(1)} Z`);
      }
      for (let k = 2; k < n - 1; k += 2) {
        const r1 = Math.abs(Math.cos(k * 1.73 + seed));
        if (r1 > 0.85) continue;
        const [cx, cy] = bot(k / n);
        const len = 2.5 + r1 * 4.5, w = 1.3 + r1 * 0.9, lean = Math.sin(k * 3.7 + seed);
        teeth.push(`M${(cx - w).toFixed(1)} ${cy.toFixed(1)} Q${(cx - w * 0.6).toFixed(1)} ${(cy - len * 0.6).toFixed(1)} ${(cx + lean).toFixed(1)} ${(cy - len).toFixed(1)} Q${(cx + w * 0.6).toFixed(1)} ${(cy - len * 0.6).toFixed(1)} ${(cx + w).toFixed(1)} ${cy.toFixed(1)} Z`);
      }
      add('path', { d: P(teeth.join(' ')), fill: C.tooth, stroke: '#2a2016', 'stroke-width': 0.5 });
      add('path', { d: P(teeth.join(' ')), fill: '#3a2a14', opacity: 0.25, transform: 'translate(0 1.2)', 'clip-path': 'none' }); // (stained, toward the gums)
      // a tear of blood, from the bigger eye
      add('path', { d: P('M58 68 Q58.6 76 59.2 82 L60.4 82 Q60 76 59.4 68 Z'), fill: '#3c0407' });
      const [tx, ty] = at(59.8, 83);
      add('circle', { cx: tx, cy: ty, r: 1.4, fill: '#3c0407' });
    }
    // hats
    const edge = { stroke: C.goldEdge, 'stroke-width': 1, 'stroke-linejoin': 'round' };
    let pipAt = null;
    if (rank === 12) {
      add('path', { d: P('M32 42 L30 18 L40 29 L50 12 L60 29 L70 18 L68 42 Z'), fill: C.gold, ...edge });
      add('path', { d: P('M31 38 L69 38 L68 44 L32 44 Z'), fill: C.gold, ...edge });
      for (const [x, y] of [[30, 18], [50, 12], [70, 18]]) {
        const [px, py] = at(x, y);
        add('circle', { cx: px, cy: py, r: 2.2, fill: evil ? '#3a0408' : '#ff8fb0' });
      }
      pipAt = [50, 31];
    } else if (rank === 11) {
      add('path', { d: P('M35 40 L39 27 L44.5 33 L50 21 L55.5 33 L61 27 L65 40 Q50 36 35 40 Z'), fill: C.gold, ...edge });
      const [px, py] = at(50, 22);
      add('circle', { cx: px, cy: py, r: 2.1, fill: C.tiara });
      pipAt = [50, 33];
    } else {
      add('path', { d: P('M31 42 C27 27 17 19 9 26 C19 27 24 35 33 44 Z'), fill: C.hatA, stroke: C.line, 'stroke-width': 0.8, 'stroke-opacity': 0.5 });
      add('path', { d: P('M69 42 C73 27 83 19 91 26 C81 27 76 35 67 44 Z'), fill: C.hatB, stroke: C.line, 'stroke-width': 0.8, 'stroke-opacity': 0.5 });
      add('path', { d: P('M35 42 C37 24 45 12 50 6 C55 12 63 24 65 42 Z'), fill: C.hatA, stroke: C.line, 'stroke-width': 0.8, 'stroke-opacity': 0.5 });
      add('path', { d: P('M50 6 C55 12 63 24 65 42 L50 42 Z'), fill: C.hatB, opacity: evil ? 0.9 : 0.85 });
      add('path', { d: P('M30 38 Q50 32 70 38 L70 45 Q50 39 30 45 Z'), fill: C.gold, ...edge });
      for (const [x, y] of [[9, 27], [91, 27], [50, 6]]) {
        const [px, py] = at(x, y);
        add('circle', { cx: px, cy: py, r: 3.3, fill: C.bell, ...edge });
      }
      pipAt = [50, 25];
    }
    // the suit, on the hat
    const [px, py] = at(...pipAt);
    const s = pip(suit, { evil: false });
    s.setAttribute('x', (px - 4).toFixed(1));
    s.setAttribute('y', (py - 4).toFixed(1));
    s.setAttribute('width', '8');
    s.setAttribute('height', '8');
    s.setAttribute('class', 'pip pc__royal-pip');
    svg.append(s);
    return svg;
  }

  // ---- a card ----------------------------------------------------------------------------

  /** A card, face up: `look` 'nice' or 'evil'. */
  let grimed = false;
  function face(card, look = 'nice') {
    const s = suitOf(card), r = rankOf(card);
    const evil = look === 'evil';
    if (evil && !grimed) grime(); // (the texture its cards are stained with: made once)
    const node = el('div', { class: `pc pc--${look} pc--face ${s < 2 ? 'pc--red' : 'pc--black'}${r === 7 ? ' pc--eight' : ''}`, 'data-card': card });
    const corner = (pos) => el('span', { class: `pc__corner pc__corner--${pos}` }, [el('b', { text: RANKS[r] }), pip(s)]);
    let mid;
    if (r === 7) mid = evil ? eye('pc__eight-eye') : el('span', { class: 'pc__blob' }, [el('i'), el('i')]);
    else if (r >= 10) mid = royal(r, s, look);
    else mid = pip(s, { cls: r === 0 ? 'pip--ace' : 'pip--mid', evil });
    node.append(corner('tl'), el('span', { class: 'pc__mid' }, [mid]), corner('br'));
    if (evil) {
      node.style.setProperty('--stain-x', `${rand(10, 90).toFixed(0)}%`);
      node.style.setProperty('--stain-y', `${rand(10, 90).toFixed(0)}%`);
      node.style.setProperty('--grime-x', `${rand(0, 100).toFixed(0)}%`);
      node.style.setProperty('--grime-y', `${rand(0, 100).toFixed(0)}%`);
    }
    return node;
  }

  /** A card, face down. */
  function back(look = 'nice') {
    const node = el('div', { class: `pc pc--${look} pc--back` });
    if (look === 'evil') node.append(el('span', { class: 'pc__thorns' }), eye());
    else node.append(el('span', { class: 'pc__pattern' }), el('span', { class: 'pc__blob' }, [el('i'), el('i')]));
    return node;
  }

  /** The evil cards' grime: a texture made once, on the spot (stains, spatters, scratches). */
  function grime() {
    const c = document.createElement('canvas');
    c.width = 160;
    c.height = 220;
    const ctx = c.getContext('2d');
    for (let i = 0; i < 26; i++) {
      const x = rand(0, 160), y = rand(0, 220), r = rand(8, 46);
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      const dark = Math.random() < 0.3;
      g.addColorStop(0, dark ? `rgba(40,8,6,${rand(0.15, 0.35)})` : `rgba(70,48,28,${rand(0.08, 0.22)})`);
      g.addColorStop(0.7, dark ? 'rgba(40,8,6,0.08)' : 'rgba(70,48,28,0.05)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.fillRect(x - r, y - r, r * 2, r * 2);
    }
    for (let i = 0; i < 40; i++) {
      ctx.fillStyle = `rgba(${Math.random() < 0.5 ? '50,4,6' : '20,12,8'},${rand(0.2, 0.6)})`;
      ctx.beginPath();
      ctx.arc(rand(0, 160), rand(0, 220), rand(0.4, 2.2), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.lineWidth = 0.6;
    for (let i = 0; i < 14; i++) {
      ctx.strokeStyle = `rgba(30,20,14,${rand(0.15, 0.4)})`;
      ctx.beginPath();
      const x = rand(0, 160), y = rand(0, 220), a = rand(0, Math.PI), l = rand(10, 60);
      ctx.moveTo(x, y);
      ctx.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l);
      ctx.stroke();
    }
    document.documentElement.style.setProperty('--grime', `url(${c.toDataURL()})`);
    grimed = true;
  }

  // ---- the table ----------------------------------------------------------------------

  /**
   * The table: its hand at the top (face down, or face up while it's looking
   * away), the deck and the pile in the middle (and the suit an 8 named, by
   * the pile), your hand at the bottom. `root` is the element it goes in;
   * `play(move)` a card you played (or -1, the deck: draw), `slip(card)`
   * one you slipped into its hand while it wasn't looking; `sound` the
   * page's horror.js; `slam()` (evil) shakes the screen as its card lands.
   * update(view, { yours, away }) shows how things are; it works out what
   * moved where (a card played, drawn, slipped) and flies it there.
   */
  class Table {
    constructor({ look = 'nice', root, sound, play = () => {}, slip = () => {}, slam = () => {} }) {
      this.look = look;
      this.evil = look === 'evil';
      this.sound = sound;
      this.onPlay = play;
      this.onSlip = slip;
      this.slam = slam;
      if (this.evil && !grimed) grime();

      this.root = el('div', { class: `tb tb--${look}` });
      this.them = el('div', { class: 'tb__them' });
      this.you = el('div', { class: 'tb__you' });
      this.stack = el('span', { class: 'tb__stack' }, [back(look), back(look), back(look)]);
      this.count = el('span', { class: 'tb__count' });
      this.deck = el('button', { class: 'tb__deck', 'aria-label': 'Draw a card', onclick: () => this._draw() }, [this.stack, this.count]);
      this.pile = el('div', { class: 'tb__pile' });
      this.suit = el('div', { class: 'tb__suit' });
      this.picker = el('div', { class: 'tb__picker', onclick: (e) => e.target === this.picker && this._unpick() }, [
        el('span', { class: 'tb__picker-label', text: this.evil ? 'NAME YOUR SUIT' : 'Pick a suit!' }),
        el('div', { class: 'tb__picker-suits' }, [0, 1, 2, 3].map((s) => el('button', {
          class: `tb__pick ${s < 2 ? 'is-red' : 'is-black'}`, 'aria-label': SUITS[s], onclick: () => this._picked(s),
        }, [pip(s, { evil: this.evil })]))),
      ]);
      this.mid = el('div', { class: 'tb__mid' }, [this.deck, this.pile, this.suit]);
      this.root.append(this.them, this.mid, this.you, this.picker);
      root.append(this.root);

      this.hand = new Map(); // your cards: card -> its element
      this.order = [];       // ...in the order they're shown
      this.theirs = [];      // its cards: { node, card (if face up) }
      this.peeking = false;  // (its cards are face up: it's looking away)
      this.top = -1;         // the card on top of the pile
      this.playable = new Set();
      this.canDraw = false;
      this.yours = false;
      this.away = false;
      this.frozen = false;
      this.fresh = true;     // (the next cards come in as a deal)
      this.picking = -1;     // (the 8 you're naming a suit for)
      window.addEventListener('resize', () => this._layout());
    }

    /** The pile and the deck, for the app (Jell-E's bud lands on them). */
    spots() {
      return [this.pile, this.deck];
    }

    /** Clears the table (a new game: the next update deals). */
    clear() {
      this._unpick();
      const all = [...this.hand.values(), ...this.theirs.map((t) => t.node), ...this.pile.children];
      for (const node of all) {
        node.classList.add('is-gone');
        later(450, () => node.remove());
      }
      this.hand.clear();
      this.order = [];
      this.theirs = [];
      this.peeking = false;
      this.top = -1;
      this.suit.replaceChildren();
      this.suit.classList.remove('is-on');
      this.fresh = true;
      if (all.length && !this.evil && this.sound && this.sound.rattle) this.sound.rattle(Math.min(all.length, 16));
    }

    /** How things are now. */
    update(v, { yours = false, away = false } = {}) {
      if (this.frozen) return;
      this.yours = yours;
      this.away = away;
      this.playable = new Set(v.playable || []);
      this.canDraw = !!v.canDraw && yours;
      this.root.classList.toggle('is-yours', yours);
      this.root.classList.toggle('is-away', away);
      this.deck.disabled = !this.canDraw;
      this.deck.classList.toggle('is-hint', this.canDraw && !this.playable.size);
      this.count.textContent = v.deck ? String(v.deck) : '';
      this.stack.dataset.left = v.deck > 2 ? '3' : String(v.deck || 0);
      if (!yours) this._unpick();

      const dealing = this.fresh && (v.you.length > 0 || v.me > 0);
      if (dealing) this.fresh = false;
      const deckRect = this.deck.getBoundingClientRect();
      const topChanged = v.top !== this.top && v.top >= 0;

      // Your cards that went: onto the pile, or into its hand (slipped). Where they were, first.
      const gone = new Map();
      for (const [card, node] of this.hand) {
        if (v.you.includes(card)) continue;
        gone.set(card, node.getBoundingClientRect());
        node.remove();
        this.hand.delete(card);
      }

      // Its cards: face up while it's looking away (a peek), face down otherwise.
      const peek = v.peek || null;
      const want = peek ? peek.length : v.me;
      let itsPlayed = null; // (where its card was, if it just played one onto the pile)
      if (!!peek !== this.peeking) {
        // (turned over: the whole hand flips)
        this.peeking = !!peek;
        const was = this.theirs.length;
        for (const t of this.theirs) t.node.remove();
        this.theirs = [];
        for (let i = 0; i < want; i++) this._addTheirs(peek ? peek[i] : -1, { flip: i < was });
      } else {
        if (peek) {
          for (const t of [...this.theirs]) {
            if (peek.includes(t.card)) continue;
            if (t.card === v.top && topChanged) itsPlayed = t.node.getBoundingClientRect();
            t.node.remove();
            this.theirs.splice(this.theirs.indexOf(t), 1);
          }
        } else {
          while (this.theirs.length > want) {
            const t = this.theirs.pop();
            if (!itsPlayed && topChanged && !gone.has(v.top)) itsPlayed = t.node.getBoundingClientRect();
            t.node.remove();
          }
        }
        const have = new Set(this.theirs.map((t) => t.card));
        const adding = peek ? peek.filter((c) => !have.has(c)) : Array(Math.max(want - this.theirs.length, 0)).fill(-1);
        adding.forEach((card, i) => {
          const from = gone.has(card) ? gone.get(card) : deckRect;
          this._addTheirs(card, { from, delay: dealing ? i * 110 + 55 : i * 140 });
        });
      }

      // Your new cards: from the deck.
      const sorted = v.you.slice().sort((a, b) => suitOf(a) - suitOf(b) || rankOf(a) - rankOf(b));
      let k = 0;
      for (const card of sorted) {
        if (this.hand.has(card)) continue;
        const node = face(card, this.look);
        node.addEventListener('click', () => this._clicked(card));
        this.you.append(node);
        this.hand.set(card, node);
        node.jelleFrom = { rect: deckRect, delay: dealing ? k * 110 : k * 140 };
        k++;
      }
      this.order = sorted;
      for (const [card, node] of this.hand) {
        node.classList.toggle('is-playable', this.playable.has(card));
        node.classList.toggle('is-slippable', away);
      }

      // The pile.
      if (topChanged) {
        const from = gone.get(v.top) || itsPlayed || (dealing || this.top < 0 ? deckRect : null);
        const delay = dealing ? Math.max(v.you.length, want) * 110 + 120 : 0;
        this._toPile(v.top, from, delay, gone.has(v.top) ? 'X' : itsPlayed ? 'O' : null);
      }
      this.top = v.top;
      // (the suit to follow, when an 8 named it)
      const named = v.top >= 0 && isEight(v.top) ? v.suit : -1;
      if (String(named) !== this.suit.dataset.suit) {
        this.suit.dataset.suit = String(named);
        this.suit.replaceChildren();
        if (named >= 0) {
          this.suit.append(pip(named, { evil: this.evil }), el('span', { text: this.evil ? SUITS[named].toUpperCase() : SUITS[named] }));
          this.suit.className = `tb__suit is-on ${named < 2 ? 'is-red' : 'is-black'}`;
        } else this.suit.className = 'tb__suit';
      }

      this._layout();
      this._fly();
    }

    /** It caught you slipping `card` into its hand: the card stops half-way there. */
    caught(card) {
      this.frozen = true;
      this._unpick();
      this.root.classList.add('is-caught');
      const node = this.hand.get(card);
      if (node) node.classList.add('is-caught-slip');
    }

    /** Freezes it (the page's going away). */
    freeze() {
      this.frozen = true;
      this._unpick();
    }

    /** Every frame (evil): the eyes on its cards watch your cursor. */
    frame(now, cursor, scaring) {
      for (const svg of this.root.querySelectorAll('.pc__eye')) {
        const e = svg.jelleEye;
        if (!e) continue;
        const r = svg.getBoundingClientRect();
        if (!r.width) continue;
        let dx = cursor.x - (r.left + r.width / 2), dy = cursor.y - (r.top + r.height / 2);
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
    }

    // ---- inside ----------------------------------------------------------------------

    _addTheirs(card, { from = null, delay = 0, flip = false } = {}) {
      const node = card >= 0 ? face(card, this.look) : back(this.look);
      if (flip) node.classList.add('is-flipping');
      this.them.append(node);
      node.jelleFrom = from ? { rect: from, delay } : null;
      this.theirs.push({ node, card });
    }

    _toPile(card, from, delay, by) {
      const node = face(card, this.look);
      node.style.setProperty('--rot', `${rand(-9, 9).toFixed(1)}deg`);
      node.style.setProperty('--nx', `${rand(-5, 5).toFixed(1)}px`);
      node.style.setProperty('--ny', `${rand(-4, 4).toFixed(1)}px`);
      this.pile.append(node);
      while (this.pile.children.length > 4) this.pile.firstChild.remove();
      node.jelleFrom = from ? { rect: from, delay, by: by || 'deck' } : null;
      if (!from) this._landed(node, by);
    }

    /** A card just landed on the pile: the sound of it (and, evil, the screen shakes for its card). */
    _landed(node, by) {
      const s = this.sound;
      if (!s) return;
      if (s.flick) s.flick(by === 'O' ? 0.9 : 0.7);
      if (this.evil && by) {
        s.thud(by === 'O' ? 0.55 : 0.35);
        if (by === 'O') this.slam();
        if (node.classList.contains('pc--eight') && s.squelch) s.squelch();
      }
    }

    /** Places the cards: your hand fanned out along the bottom, its along the top. */
    _layout() {
      const fan = (nodes, box, flipY) => {
        const n = nodes.length;
        if (!n) return;
        const W = box.clientWidth - 16;
        const cw = nodes[0].offsetWidth || 50;
        const step = n > 1 ? Math.min(cw * 0.7, (W - cw) / (n - 1)) : 0;
        const total = cw + step * (n - 1);
        const spread = Math.min(3.2, 30 / n);
        nodes.forEach((node, i) => {
          const k = i - (n - 1) / 2;
          node.style.left = `${(8 + (W - total) / 2 + i * step).toFixed(1)}px`;
          node.style.setProperty('--rot', `${(k * spread * (flipY ? -1 : 1)).toFixed(2)}deg`);
          node.style.setProperty('--arc', `${(k * k * Math.min(flipY ? 0.6 : 1.1, (flipY ? 5 : 9) / n) * (flipY ? -1 : 1)).toFixed(1)}px`);
          node.style.zIndex = String(i + 1);
        });
      };
      fan(this.order.map((c) => this.hand.get(c)).filter(Boolean), this.you, false);
      fan(this.theirs.map((t) => t.node), this.them, true);
    }

    /** Cards that came from somewhere (the deck, a hand) fly there from where they were. */
    _fly() {
      const nodes = [...this.hand.values(), ...this.theirs.map((t) => t.node), ...this.pile.children];
      for (const node of nodes) {
        const from = node.jelleFrom;
        if (!from) continue;
        node.jelleFrom = null;
        const to = node.getBoundingClientRect();
        const dx = from.rect.left + from.rect.width / 2 - (to.left + to.width / 2);
        const dy = from.rect.top + from.rect.height / 2 - (to.top + to.height / 2);
        const ms = 330 + Math.min(Math.hypot(dx, dy), 600) * 0.25;
        node.animate([
          { translate: `${dx.toFixed(1)}px ${dy.toFixed(1)}px`, scale: '0.92' },
          { translate: '0px 0px', scale: '1.04', offset: 0.85 },
          { translate: '0px 0px', scale: '1' },
        ], { duration: ms, delay: from.delay || 0, easing: 'cubic-bezier(0.25, 0.8, 0.35, 1)', fill: 'backwards' });
        if (this.sound && this.sound.flick) later(from.delay || 0, () => this.sound.flick(0.5));
        if (from.by) later((from.delay || 0) + ms * 0.85, () => this._landed(node, from.by === 'deck' ? null : from.by));
      }
    }

    _clicked(card) {
      if (this.frozen) return;
      if (this.away) {
        this.onSlip(card); // (cheating: into its hand, while it isn't looking)
        return;
      }
      if (!this.yours || !this.playable.has(card)) {
        const node = this.hand.get(card);
        if (node && this.yours) {
          // (it doesn't fit: a little shake)
          node.classList.remove('is-nope');
          void node.offsetWidth;
          node.classList.add('is-nope');
        }
        return;
      }
      if (isEight(card)) this._pick(card);
      else this.onPlay(card);
    }

    _draw() {
      if (this.frozen || !this.canDraw || this.away) return;
      this._unpick();
      this.onPlay(-1);
    }

    /** An 8: which suit next? */
    _pick(card) {
      this.picking = card;
      this.picker.classList.add('is-on');
      const node = this.hand.get(card);
      if (node) node.classList.add('is-picking');
    }

    _picked(suit) {
      const card = this.picking;
      this._unpick();
      if (card >= 0 && !this.frozen) this.onPlay(card + 52 * (1 + suit));
    }

    _unpick() {
      if (this.picking >= 0) {
        const node = this.hand.get(this.picking);
        if (node) node.classList.remove('is-picking');
      }
      this.picking = -1;
      this.picker.classList.remove('is-on');
    }
  }

  window.JellECards = { face, back, pip, Table, SUITS, RANKS, suitOf, rankOf, isEight };
})();
