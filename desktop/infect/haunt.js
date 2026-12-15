/*
 * The evil desktop's page, what haunts it (sludge.js draws the sludge, on
 * the same page): the look of its revenge's board (desktop/game/board.js),
 * taken out over the whole computer.
 *   under   a dark red sigil turning slowly in the middle of the desktop,
 *           claw marks torn across it, and eyes that open in the puddles of
 *           sludge and watch your cursor
 *   skin    an eye in each top corner's sludge; now and then the light
 *           fails for a moment (the screen dims, and glitches), or a word
 *           flickers by, too quick to be sure of; and its music (one page
 *           plays it: `music` in its setup), desktop/game/horror.js: ambient
 *
 * An eye opens when your cursor comes near it, or by itself now and then,
 * looks at your cursor wherever it goes (its pupil shrinking as you come
 * close), blinks, and closes again after a while. The app says where the
 * cursor is ('cursor'). The sounds they make are played by the page with the
 * music (the others ask the app to pass them on: jelleInfect.sfx).
 *
 * All of it is DOM over the sludge's canvas, and still unless something's
 * happening: the sigil's turn is the compositor's (12 steps a second).
 *
 * Its game (Blind Spot: hunt.js, on the same page) takes these over while
 * it's on (share.haunt): it says which eyes are open, when the light fails
 * and what words come. The app is told where this page's eyes are
 * (jelleInfect.report), for the game to know what each can see.
 */
(function () {
  'use strict';

  const bridge = window.jelleInfect;
  const share = window.JellEInfect;
  const root = document.getElementById('haunt');
  const SVG = 'http://www.w3.org/2000/svg';
  if (!share || !root) {
    bridge.ready();
    return;
  }

  const NEAR = 190;                 // CSS px: your cursor this close to a shut eye, and it opens
  const OPEN_FOR = [4000, 11000];   // ms an eye that opened by itself stays open
  const OPEN_EVERY = [7000, 20000]; // ms between eyes opening by themselves
  const MAX_OPEN = 3;               // ...unless this many are open already
  const WORD_EVERY = [35000, 90000];   // ms between words flickering by (skin)
  const FAIL_EVERY = [40000, 110000];  // ms between the light failing (skin)
  const WHISPERS = ['LOOK AT ME', 'I SEE YOU', 'NO ESCAPE', 'STAY', 'MINE', 'BEHIND YOU', "DON'T LEAVE", 'IT SPREADS', 'YOU LET ME IN'];
  const MUSIC_LEVEL = 0.6;          // how loud its music is (0..1)

  const rand = (a, b) => a + Math.random() * (b - a);
  const pick = (list) => list[Math.floor(Math.random() * list.length)];

  /** An element: `tag` ('svg:...' for SVG), attributes, children. */
  function el(tag, attrs = {}, children = []) {
    const svg = tag.startsWith('svg:');
    const node = svg ? document.createElementNS(SVG, tag.slice(4)) : document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (v === null || v === undefined) continue;
      if (k === 'text') node.textContent = v;
      else node.setAttribute(k, v);
    }
    for (const c of [].concat(children)) if (c) node.append(c);
    return node;
  }

  let cfg = null;
  let sound = null;        // its music and sounds (the page that has them)
  let timers = [];
  let eyes = [];           // { svg, pupil, x, y, from, open, until, near, jitter }
  let extras = [];         // (more of them, its game's: on the windows it has eaten)
  let cursor = null;       // where your cursor is (CSS px in this window), or null
  let over = false;        // drawn back: nothing more happens
  const later = (ms, fn) => {
    const t = setTimeout(fn, ms);
    timers.push(t);
    return t;
  };
  /** ms from now until `t` s into the spread. */
  const until = (t) => Math.max(0, (t - share.now()) * 1000);

  /** A sound of the board's (horror.js: squelch, scratch, whisper, glitch, staticBurst, knock): here, or on the page with the music. */
  function sfx(name, ...args) {
    if (sound) {
      if (typeof sound[name] === 'function') sound[name](...args);
    } else {
      bridge.sfx(name, args);
    }
  }

  // ---- the board's marks (desktop/game/board.js) ------------------------------------------

  /** A jagged, tapering claw mark from (x1, y1) to (x2, y2): widest (`w`) in the middle, to a point at each end. */
  function clawShape(x1, y1, x2, y2, w, rough) {
    const n = 22;
    const dx = x2 - x1;
    const dy = y2 - y1;
    const len = Math.hypot(dx, dy);
    const nx = -dy / len;
    const ny = dx / len;
    const left = [];
    const right = [];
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
  /** A swipe of its claws: `claws` marks side by side along (x1, y1) -> (x2, y2), torn in over `ms` after `delay`. */
  function swipe(x1, y1, x2, y2, { claws, gap, w, ms, delay, rough }) {
    const id = `swipe${++maskId}`;
    const dx = x2 - x1;
    const dy = y2 - y1;
    const len = Math.hypot(dx, dy);
    const nx = -dy / len;
    const ny = dx / len;
    const mask = el('svg:mask', { id, maskUnits: 'userSpaceOnUse', x: 0, y: 0, width: window.innerWidth, height: window.innerHeight }, [
      el('svg:path', {
        d: `M${x1} ${y1} L${x2} ${y2}`, stroke: 'white', 'stroke-width': String(claws * gap + w * 3), 'stroke-linecap': 'round',
        pathLength: '1', class: 'reveal', style: `animation-duration:${ms}ms;animation-delay:${delay}ms`,
      }),
    ]);
    const g = el('svg:g', { class: 'claw', mask: `url(#${id})` });
    for (let k = 0; k < claws; k++) {
      const off = (k - (claws - 1) / 2) * gap + rand(-2, 2);
      const shrink = rand(0, 0.1) * len;
      const sx = x1 + nx * off + (dx / len) * shrink * rand(0, 1);
      const sy = y1 + ny * off + (dy / len) * shrink * rand(0, 1);
      const ex = x2 + nx * off - (dx / len) * shrink * rand(0, 1);
      const ey = y2 + ny * off - (dy / len) * shrink * rand(0, 1);
      const width = w * (k === Math.floor(claws / 2) ? 1.15 : rand(0.7, 0.95));
      g.append(el('svg:path', { class: 'claw__cut', d: clawShape(sx, sy, ex, ey, width, rough) }));
      g.append(el('svg:path', { class: 'claw__core', d: clawShape(sx, sy, ex, ey, width * 0.38, rough / 2) }));
    }
    return { mask, g };
  }

  /** The sigil: rings, a star, and marks round it. */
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
      const x = Math.cos(a) * 96;
      const y = Math.sin(a) * 96;
      g.append(el('svg:text', { x: x.toFixed(1), y: y.toFixed(1), transform: `rotate(${(a * 180) / Math.PI + 90} ${x.toFixed(1)} ${y.toFixed(1)})`, text: RUNES[i % RUNES.length] }));
    }
    svg.append(g);
    box.append(svg);
    return box;
  }

  /** One of its eyes: a wet socket, a black glossy eyeball, a white pupil that watches you. Shut, until it's opened. */
  function eye() {
    const svg = el('svg:svg', { class: 'eye', viewBox: '0 0 100 100' });
    const veins = [];
    for (let i = 0; i < 7; i++) {
      const a = rand(0, Math.PI * 2);
      const r1 = rand(27, 31);
      const r2 = rand(36, 44);
      const mx = 50 + Math.cos(a + rand(-0.2, 0.2)) * (r1 + r2) / 2;
      const my = 50 + Math.sin(a + rand(-0.2, 0.2)) * (r1 + r2) / 2 * 0.8;
      veins.push(el('svg:path', { class: 'vein', d: `M${50 + Math.cos(a) * r1} ${50 + Math.sin(a) * r1 * 0.8} Q${mx} ${my} ${50 + Math.cos(a) * r2} ${50 + Math.sin(a) * r2 * 0.8}` }));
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
    return { svg, pupil };
  }

  function gradients() {
    const stop = (offset, color, opacity = 1) => el('svg:stop', { offset, 'stop-color': color, 'stop-opacity': opacity });
    root.append(el('svg:svg', { class: 'defs', width: 0, height: 0, 'aria-hidden': 'true' }, [el('svg:defs', {}, [
      el('svg:radialGradient', { id: 'g-socket' }, [stop('0.55', '#000'), stop('0.72', '#1c0204'), stop('0.86', '#3a0609', 0.9), stop('1', '#2a0306', 0)]),
      el('svg:radialGradient', { id: 'g-ball', cx: '0.4', cy: '0.36', r: '0.75' }, [stop('0', '#2a2a2d'), stop('0.45', '#0b0b0c'), stop('1', '#000')]),
      el('svg:radialGradient', { id: 'g-wet', cx: '0.5', cy: '0.15', r: '0.6' }, [stop('0', '#fff', 0.2), stop('1', '#fff', 0)]),
    ])]));
  }

  /**
   * The sigil and the claw marks are in the desktop, under the sludge: cut
   * out wherever there's sludge over them (a mask made from where sludge.js
   * says it is: share.cover), again when the sludge changes.
   */
  let under = []; // (the elements that are: { node, x, y }, their corners in the window, CSS px)
  function cutOut() {
    const cover = share.cover && share.cover(3);
    if (!cover || !under.length) return;
    const c = document.createElement('canvas');
    c.width = cover.w;
    c.height = cover.h;
    const ctx = c.getContext('2d');
    const img = ctx.createImageData(cover.w, cover.h);
    for (let i = 0; i < cover.data.length; i++) img.data[i * 4 + 3] = 255 - cover.data[i];
    ctx.putImageData(img, 0, 0);
    const url = `url(${c.toDataURL()})`;
    for (const { node, x, y } of under) {
      node.style.webkitMaskImage = url;
      node.style.webkitMaskRepeat = 'no-repeat';
      node.style.webkitMaskSize = `${window.innerWidth}px ${window.innerHeight}px`;
      node.style.webkitMaskPosition = `${-x}px ${-y}px`;
    }
  }

  // ---- its eyes ---------------------------------------------------------------------------

  function openEye(e, ms, silent) {
    if (over) return;
    if (!e.open) {
      e.open = true;
      e.svg.classList.add('is-open');
      if (!silent) sfx('squelch');
    }
    e.until = Math.max(e.until, performance.now() + ms);
    look(e);
  }

  function shutEye(e) {
    e.open = false;
    e.svg.classList.remove('is-open');
  }

  /** An open eye looks at your cursor: its pupil goes that way, and shrinks as you come close. */
  function look(e) {
    if (!e.open) return;
    const now = performance.now();
    if (now > e.jitter.next) {
      e.jitter.next = now + rand(700, 2400);
      e.jitter.x = rand(-2, 2);
      e.jitter.y = rand(-1.5, 1.5);
    }
    let dx = e.jitter.x;
    let dy = e.jitter.y;
    let r = 5.2;
    if (cursor) {
      const cx = cursor.x - e.x;
      const cy = cursor.y - e.y;
      const d = Math.hypot(cx, cy) || 1;
      const reach = Math.min(d / 60, 1);
      dx += (cx / d) * reach * 17;
      dy += (cy / d) * reach * 12;
      r = 5.2 - 2.6 * (1 - Math.min(d / 260, 1));
    }
    e.pupil.setAttribute('cx', (50 + dx).toFixed(2));
    e.pupil.setAttribute('cy', (50 + dy).toFixed(2));
    e.pupil.setAttribute('r', r.toFixed(2));
  }

  /** Every so often: eyes open as your cursor comes near, shut when their time's up, blink; one opens by itself. */
  let nextOpen = 0;
  function eyesTick() {
    if (over) return;
    const now = performance.now();
    const t = share.now();
    if (share.haunt.game) {
      // (its game says which are open: here they only look, and blink)
      for (const e of [...eyes, ...extras]) {
        if (e.open && Math.random() < 0.01) {
          e.svg.classList.add('is-blinking');
          later(130, () => e.svg.classList.remove('is-blinking'));
        }
        look(e);
      }
      return;
    }
    for (const e of eyes) {
      if (t < e.from) continue;
      const near = cursor && Math.hypot(cursor.x - e.x, cursor.y - e.y) < NEAR;
      if (near) openEye(e, rand(2500, 5000));
      else if (e.open && now > e.until) shutEye(e);
      else if (e.open && Math.random() < 0.012) {
        // a blink
        e.svg.classList.add('is-blinking');
        later(130, () => e.svg.classList.remove('is-blinking'));
      }
      look(e);
    }
    if (!nextOpen) nextOpen = now + rand(2500, 6000);
    if (now > nextOpen) {
      nextOpen = now + rand(OPEN_EVERY[0], OPEN_EVERY[1]);
      const shut = eyes.filter((e) => !e.open && t >= e.from);
      if (shut.length && eyes.filter((e) => e.open).length < MAX_OPEN) openEye(pick(shut), rand(OPEN_FOR[0], OPEN_FOR[1]));
    }
  }

  // ---- the light failing, and words (skin) ---------------------------------------------------

  /** The light fails for a moment: the screen dims, in fits, and glitches. */
  function fail(dark, bars) {
    if (over) return;
    sfx(Math.random() < 0.5 ? 'glitch' : 'staticBurst', 350);
    let frames = Math.round(rand(4, 9));
    const step = () => {
      if (over || frames-- <= 0) {
        dark.style.opacity = '0';
        bars.replaceChildren();
        return;
      }
      dark.style.opacity = (Math.random() < 0.3 ? rand(0.02, 0.1) : rand(0.3, 0.62)).toFixed(2);
      bars.replaceChildren();
      if (Math.random() < 0.6) {
        for (let i = 0, n = Math.round(rand(2, 5)); i < n; i++) {
          bars.append(el('div', {
            style: `top:${rand(0, 100).toFixed(1)}%;left:${rand(-20, 30).toFixed(1)}%;width:${rand(30, 100).toFixed(1)}%;height:${rand(2, 22).toFixed(0)}px;` +
              `background:${Math.random() < 0.3 ? 'rgba(120,0,8,0.5)' : 'rgba(0,0,0,0.8)'}`,
          }));
        }
      }
      later(rand(35, 70), step);
    };
    step();
  }

  // ---- setting it up ---------------------------------------------------------------------------

  function clear() {
    for (const t of timers) clearTimeout(t);
    timers = [];
    eyes = [];
    for (const e of extras) e.svg.remove();
    extras = [];
    under = [];
    nextOpen = 0;
    root.replaceChildren();
    root.classList.remove('is-gone');
  }

  function setup(message) {
    clear();
    over = false;
    cfg = share.cfg;
    const k = share.toCss; // (CSS px per canvas px)
    const instant = share.instant;
    gradients();

    if (cfg.layer === 'under') {
      // the sigil, in the middle of the desktop
      const work = cfg.work;
      const size = Math.min(work.h * 1.08, work.w * 0.62) * k;
      const s = sigil();
      const left = Math.round((work.x + work.w / 2) * k - size / 2);
      const top = Math.round((work.y + work.h / 2) * k - size / 2);
      s.style.cssText = `left:${left}px;top:${top}px;width:${size.toFixed(0)}px;height:${size.toFixed(0)}px`;
      root.append(s);
      under.push({ node: s, x: left, y: top });
      // (it shows once the sludge has spread: it's cut out where the sludge is)
      later(instant ? 300 : until(share.grownBy + 0.2), () => {
        cutOut();
        s.classList.add('is-lit');
      });

      // claw marks, torn across it as the dark gets there
      const W = window.innerWidth;
      const H = (work.y + work.h) * k;
      const svg = el('svg:svg', { class: 'claws', viewBox: `0 0 ${W} ${window.innerHeight}` });
      const defs = el('svg:defs');
      svg.append(defs);
      const u = share.u * k; // (CSS px per DIP)
      const spots = [[rand(0.08, 0.3), rand(0.12, 0.4)], [rand(0.66, 0.9), rand(0.15, 0.45)], [rand(0.2, 0.8), rand(0.62, 0.85)]];
      for (const [fx, fy] of spots.slice(0, W > 1500 * u ? 3 : 2)) {
        const len = rand(260, 480) * u;
        const a = (Math.random() < 0.5 ? rand(0.5, 1.0) : rand(2.1, 2.6)); // (slanting down, one way or the other)
        const cx = fx * W;
        const cy = fy * H;
        const x1 = cx - Math.cos(a) * len / 2;
        const y1 = cy - Math.sin(a) * len / 2;
        const x2 = cx + Math.cos(a) * len / 2;
        const y2 = cy + Math.sin(a) * len / 2;
        const at = instant ? 0 : until(share.frontTime(Math.hypot(cx / k - cfg.origin.x, cy / k - cfg.origin.y)) + rand(0.3, 1.2));
        const cut = swipe(x1, y1, x2, y2, { claws: Math.random() < 0.5 ? 3 : 4, gap: rand(22, 30) * u, w: rand(10, 15) * u, ms: instant ? 1 : 420, delay: at, rough: 2.4 * u });
        defs.append(cut.mask);
        svg.append(cut.g);
        if (!instant) later(at, () => sfx('scratch', 0.45, 0.3));
      }
      root.append(svg);
      under.push({ node: svg, x: 0, y: 0 });
      if (!instant) later(until(share.frontTime(0) + 2.2), cutOut); // (the sludge is growing over them)
    }

    // its eyes, where sludge.js says one could open
    for (const spot of share.eyes) {
      const made = eye();
      const size = spot.r * 2.3 * k;
      made.svg.style.cssText = `left:${(spot.x * k - size / 2).toFixed(1)}px;top:${(spot.y * k - size / 2).toFixed(1)}px;width:${size.toFixed(1)}px;height:${size.toFixed(1)}px`;
      root.append(made.svg);
      eyes.push({ ...made, x: spot.x * k, y: spot.y * k, from: instant ? -1 : spot.from, open: false, until: 0, jitter: { x: 0, y: 0, next: 0 } });
    }
    // (the app hears where they are, in the px it speaks in: its game needs to know what each can see)
    const toApp = message.w / window.innerWidth;
    bridge.report({ eyes: eyes.map((e, i) => ({ x: e.x * toApp, y: e.y * toApp, r: share.eyes[i].r * k * toApp })) });
    if (eyes.length) {
      const loop = () => {
        eyesTick();
        later(140, loop);
      };
      loop();
    }

    if (cfg.layer === 'skin') {
      const dark = el('div', { class: 'dark' });
      const bars = el('div', { class: 'bars' });
      const word = el('div', { class: 'word' });
      root.append(word, dark, bars);
      const say = (text, ms) => {
        if (over) return;
        word.textContent = text;
        word.style.left = `${rand(18, 72)}%`;
        word.style.top = `${rand(18, 74)}%`;
        word.style.transform = `translate(-50%, -50%) rotate(${rand(-4, 4).toFixed(1)}deg)`;
        word.classList.add('is-shown');
        later(ms, () => word.classList.remove('is-shown'));
      };
      // (its game has the light fail, and words come, when it says: not by themselves meanwhile)
      share.haunt.fail = () => fail(dark, bars);
      share.haunt.word = say;
      const failing = () => {
        if (!share.haunt.game) fail(dark, bars);
        later(rand(FAIL_EVERY[0], FAIL_EVERY[1]), failing);
      };
      later(rand(FAIL_EVERY[0], FAIL_EVERY[1]) * 0.6, failing);
      const whisper = () => {
        if (over) return;
        if (!share.haunt.game) {
          say(pick(WHISPERS), rand(140, 400));
          sfx('whisper');
        }
        later(rand(WORD_EVERY[0], WORD_EVERY[1]), whisper);
      };
      later(rand(WORD_EVERY[0], WORD_EVERY[1]) * 0.5, whisper);
      // (as it takes the screen: the light fails once)
      if (!instant) later(until((cfg.here ? 0 : 0.7) + 0.5), () => fail(dark, bars));

      // its music
      if (message.music && window.Horror) {
        if (!sound) sound = new window.Horror();
        share.sound = sound; // (for checking it)
        sound.ambient(instant ? 3 : 9, MUSIC_LEVEL);
        if (message.quiet) sound.hush(50);
      }
    }
  }

  // What its game (hunt.js) can do with all this: `game` true, and the eyes are its (they open and
  // shut when it says, by their place in the list the app was sent); the light fails, a word
  // comes, a sound plays, when it says.
  share.haunt = {
    game: false,
    count: () => eyes.length,
    at: (i) => eyes[i] && { x: eyes[i].x, y: eyes[i].y },
    open: (i, on, silent) => {
      const e = eyes[i];
      if (!e || over) return;
      if (on) openEye(e, 3600000, silent);
      else if (e.open) shutEye(e);
    },
    fail: () => {},
    word: () => {},
    sfx,
    sound: () => sound,
    /** One more eye, open, for the game to put somewhere: { place(x, y, size) (CSS px: its middle), remove() }. */
    extra: () => {
      const made = eye();
      made.svg.classList.add('eye--taken');
      root.append(made.svg);
      const e = { ...made, x: -999, y: -999, from: -1, open: false, until: 0, jitter: { x: 0, y: 0, next: 0 } };
      extras.push(e);
      later(80, () => extras.includes(e) && openEye(e, 3600000));
      return {
        place: (x, y, size) => {
          e.x = x;
          e.y = y;
          made.svg.style.left = `${(x - size / 2).toFixed(1)}px`;
          made.svg.style.top = `${(y - size / 2).toFixed(1)}px`;
          made.svg.style.width = made.svg.style.height = `${size.toFixed(1)}px`;
        },
        remove: () => {
          extras = extras.filter((o) => o !== e);
          made.svg.remove();
        },
      };
    },
  };

  share.listeners.push((what, message) => {
    if (what === 'setup') {
      setup(message);
    } else if (what === 'icons') {
      later(2600, cutOut); // (the puddles under the icons have moved)
    } else if (what === 'recede') {
      over = true;
      for (const e of [...eyes, ...extras]) shutEye(e);
      root.classList.add('is-gone');
      // (banished, in its game: its music goes, but the page plays on: the tune of the light that took it)
      if (sound && message.keepSound) sound.hush(1200);
      else if (sound) sound.ambientStop(2200);
    }
  });

  bridge.on((message) => {
    if (message.type === 'cursor') {
      cursor = message.at ? { x: message.at.x * (window.innerWidth / message.w), y: message.at.y * (window.innerWidth / message.w) } : null;
      for (const e of eyes) look(e);
      for (const e of extras) look(e);
    } else if (message.type === 'sfx') {
      if (sound && !over && typeof sound[message.name] === 'function') sound[message.name](...(message.args || []));
    } else if (message.type === 'music') {
      // (something else has the floor: a song Jell-E put on, its revenge's own score)
      if (sound) {
        if (message.on) sound.unhush(4000);
        else sound.hush(1500);
      }
    }
  });

  bridge.ready();
})();
