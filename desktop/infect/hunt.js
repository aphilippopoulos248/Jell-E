/*
 * The evil desktop's page, its game: Blind Spot (desktop/blindspot.js keeps
 * the game; this shows it, on the skin: the layer on top of everything).
 *
 * Jell-E hunts your cursor, and your apps' windows are where you hide. On
 * the screen: its seals (five marks, glowing: hold your cursor on one and a
 * ring closes round it, till it breaks; one may be buried under a window:
 * dim, until the window's dragged off it); what each open eye can see (a
 * dull red light round it: out of a window, don't be in it); the alarm (the
 * screen's edges going red, your heart louder and faster, as it sees you);
 * a word at the top when it's coming for you (HIDE: then all its eyes are
 * open, and see everywhere); the seals you've broken and the times it has
 * caught you, at the top; an eye opening on a window it has eaten (no hiding
 * there any more); and, when it catches you, its grin, filling the screen,
 * laughing (desktop/game/grin.js, as in its revenge). Break all five and
 * the light takes it (the screen goes white, and clears).
 *
 * The app says what's happening ({ type: 'game', what, ... }: 'begin',
 * 'state' many times a second, 'warn', 'hunt', 'calm', 'seal', 'scare',
 * 'unscare', 'rage', 'whiteout', 'lost', 'end'). Positions come in the
 * window's physical px. Sounds are the page's with the music (haunt.js).
 */
(function () {
  'use strict';

  const bridge = window.jelleInfect;
  const share = window.JellEInfect;
  const root = document.getElementById('hunt');
  const SVG = 'http://www.w3.org/2000/svg';
  if (!share || !root || new URLSearchParams(location.search).get('layer') !== 'skin') return;

  const SEAL = 66;            // CSS px across a seal... (x the screen's scale: see `u`)
  const rand = (a, b) => a + Math.random() * (b - a);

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

  let G = null; // the game on this page: { k, seals: [{ node, ring, st }], sights: [], hud, alarm, word, flash, white, grin, taken: [], ... }
  let timers = [];
  const later = (ms, fn) => {
    const t = setTimeout(fn, ms);
    timers.push(t);
    return t;
  };
  const sound = () => share.haunt.sound();

  /** One of its seals: a ring, a star in it, and the ring that closes round it as you hold on it. */
  function sealMark() {
    const pts = [];
    for (let i = 0; i < 5; i++) {
      const a = -Math.PI / 2 + (i * 2 * Math.PI * 2) / 5 + Math.PI; // (point down)
      pts.push(`${(50 + Math.cos(a) * 30).toFixed(1)} ${(50 + Math.sin(a) * 30).toFixed(1)}`);
    }
    const ring = el('svg:circle', { class: 'seal__ring', cx: 50, cy: 50, r: 45, pathLength: 1 });
    const node = el('div', { class: 'seal' }, [
      el('svg:svg', { viewBox: '0 0 100 100' }, [
        el('svg:circle', { class: 'seal__glow', cx: 50, cy: 50, r: 36 }),
        el('svg:g', { class: 'seal__mark' }, [
          el('svg:circle', { cx: 50, cy: 50, r: 31 }),
          el('svg:path', { d: `M${pts.join(' L')} Z` }),
        ]),
        ring,
      ]),
    ]);
    return { node, ring };
  }

  function begin(message) {
    end();
    const k = window.innerWidth / message.w; // (CSS px per px the app speaks in)
    const u = share.u * share.toCss;          // (CSS px per DIP)
    share.haunt.game = true;
    for (let i = 0; i < share.haunt.count(); i++) share.haunt.open(i, false);

    const alarm = el('div', { class: 'alarm' });
    const sights = [];
    for (let i = 0; i < share.haunt.count(); i++) {
      const at = share.haunt.at(i);
      const r = message.sight * k;
      const node = el('div', { class: 'sight', style: `left:${(at.x - r).toFixed(0)}px;top:${(at.y - r).toFixed(0)}px;width:${(2 * r).toFixed(0)}px;height:${(2 * r).toFixed(0)}px` });
      sights.push(node);
    }
    const seals = (message.seals || []).map((s) => {
      const made = sealMark();
      const size = SEAL * u;
      made.node.style.cssText = `left:${(s.x * k - size / 2).toFixed(1)}px;top:${(s.y * k - size / 2).toFixed(1)}px;width:${size.toFixed(1)}px;height:${size.toFixed(1)}px`;
      return { ...made, st: -1, p: -1 };
    });
    const hud = el('div', { class: 'hud', style: `top:${(54 * u).toFixed(0)}px;font-size:${(15 * u).toFixed(1)}px` }, [
      el('div', { class: 'hud__seals' }, Array.from({ length: message.total || seals.length }, () => el('i'))), // (all of them: some are on another screen)
      el('div', { class: 'hud__caught' }, [0, 1, 2].map(() => el('i'))),
    ]);
    const word = el('div', { class: 'hide', style: `font-size:${(92 * u).toFixed(0)}px`, text: 'HIDE' });
    const hint = el('div', { class: 'hint', style: `top:${(104 * u).toFixed(0)}px;font-size:${(17 * u).toFixed(1)}px` });
    const flash = el('div', { class: 'flash' });
    const white = el('div', { class: 'white' });
    root.append(alarm, ...sights, ...seals.map((s) => s.node), hud, hint, word, flash, white);
    // (its grin, for when it catches you: painted now, ahead of time)
    const grin = window.JellEGrin ? new window.JellEGrin(root, flash) : null;
    G = { k, u, alarm, sights, seals, hud, word, hint, flash, white, grin, taken: [], open: [], scaring: false, lastBeat: 0, alert: 0, hunt: false, phase: '' };
    root.classList.add('is-on');
    if (message.audio && sound()) sound().setLaugh(message.audio, message.rate);
    if (message.hint) showHint(message.hint, 5200);
  }

  function showHint(text, ms) {
    if (!G) return;
    G.hint.textContent = text;
    G.hint.classList.add('is-shown');
    clearTimeout(G.hintTimer);
    G.hintTimer = later(ms, () => G && G.hint.classList.remove('is-shown'));
  }

  /** How the game is now (many times a second). */
  function state(s) {
    if (!G) return;
    G.phase = s.phase;
    G.hunt = !!s.hunt;
    G.alert = s.alert;
    // its eyes: the ones the app says are open; what each can see, lit (not when it's coming for you: then they see everywhere)
    for (let i = 0; i < G.sights.length; i++) {
      const on = !!(s.open && s.open[i]);
      if (on !== G.open[i]) {
        G.open[i] = on;
        share.haunt.open(i, on, s.hunt);
      }
      G.sights[i].classList.toggle('is-on', on && !s.hunt);
    }
    // the alarm: as it sees you
    G.alarm.style.opacity = Math.min(1, (s.hunt ? 0.3 : 0) + s.alert).toFixed(2);
    G.alarm.classList.toggle('is-hunt', !!s.hunt);
    G.word.classList.toggle('is-on', s.phase === 'warn' || !!s.hunt);
    G.word.classList.toggle('is-safe', !!s.hidden);
    // its seals
    (s.seals || []).forEach((now, i) => {
      const seal = G.seals[i];
      if (!seal) return;
      if (now.st !== seal.st) {
        seal.st = now.st;
        seal.node.classList.toggle('is-shown', now.st === 1 || now.st === 2);
        seal.node.classList.toggle('is-buried', now.st === 2);
        seal.node.classList.toggle('is-done', now.st === 3);
      }
      if (now.p !== seal.p) {
        seal.p = now.p;
        seal.ring.style.strokeDashoffset = (1 - now.p).toFixed(3);
        seal.node.classList.toggle('is-held', now.p > 0.01);
      }
    });
    [...G.hud.querySelectorAll('.hud__seals i')].forEach((dot, i) => dot.classList.toggle('is-on', i < s.got));
    [...G.hud.querySelectorAll('.hud__caught i')].forEach((dot, i) => dot.classList.toggle('is-on', i < s.strikes));
    // an eye on each window it has eaten
    const taken = s.taken || [];
    while (G.taken.length < taken.length) G.taken.push(share.haunt.extra());
    while (G.taken.length > taken.length) G.taken.pop().remove();
    taken.forEach((t, i) => G.taken[i].place(t.x * G.k, t.y * G.k, t.r * G.k * 2.3));
  }

  /** Your heart: louder and faster as it sees you, and all through its hunt (the page with the music). */
  function heart() {
    if (!G || !sound() || G.scaring) return;
    const level = Math.max(G.alert, G.hunt ? 0.3 : 0, G.phase === 'warn' ? 0.2 : 0);
    if (level < 0.06) return;
    const now = performance.now();
    if (now - G.lastBeat < 60000 / (58 + 96 * level)) return;
    G.lastBeat = now;
    sound().heartbeat(0.22 + 0.78 * level);
  }
  setInterval(heart, 40);

  /** It has caught you: its grin, filling the screen, laughing (as in its revenge: desktop/game/board.js scare). */
  function scare(ms, final) {
    if (!G) return;
    G.scaring = true;
    const s = sound();
    const laughs = !!(s && s.canLaugh);
    if (s) {
      if (laughs) {
        s.scream(final ? 380 : 240, final);
        s.laugh(final ? 160 : 110);
      } else s.scream(ms, final);
    }
    root.classList.add('is-scare');
    const from = performance.now();
    // (a page without the sound: its jaw goes anyway, about as a laugh would)
    const level = () => (laughs ? s.laughLevel() : 0.5 + 0.5 * Math.sin((performance.now() - from) / 62));
    const showing = G.grin && G.grin.show({ level });
    let k = 0;
    const strobe = () => {
      if (!G || !G.scaring) return;
      G.flash.style.background = k < 4 ? (k % 2 ? '#efe2da' : '#5a0004') : showing ? 'transparent' : k % 2 ? '#3a0003' : '#140001';
      const loud = level();
      if (showing) {
        G.grin.strobe(k < 4 ? (k % 2 ? 'white' : 'red') : k % 2 && loud < 0.3 ? 'dark' : loud > 0.55 && k % 3 === 0 ? 'red' : null);
        G.grin.jolt(k < 6 ? 26 : 5 + 16 * loud);
      }
      k++;
      later(k < 4 ? 45 : 70, strobe);
    };
    strobe();
  }

  function unscare() {
    if (!G) return;
    G.scaring = false;
    if (G.grin) G.grin.hide();
    if (sound()) sound().stopLaugh(450);
    root.classList.remove('is-scare');
    G.flash.style.background = '';
  }

  function end() {
    for (const t of timers) clearTimeout(t);
    timers = [];
    if (G) {
      if (G.grin) G.grin.hide();
      for (const t of G.taken) t.remove();
      const s = sound();
      if (s) {
        s.stopLaugh(200);
        if (G.hushed) s.unhush(3000);
      }
    }
    G = null;
    root.replaceChildren();
    root.classList.remove('is-on', 'is-scare', 'is-raging', 'is-won');
    if (share.haunt) {
      share.haunt.game = false;
      for (let i = 0; i < share.haunt.count(); i++) share.haunt.open(i, false);
    }
  }

  bridge.on((message) => {
    if (message.type !== 'game') return;
    const what = message.what;
    if (what === 'begin') {
      begin(message);
    } else if (!G) {
      // (not playing)
    } else if (what === 'state') {
      state(message.s);
    } else if (what === 'hint') {
      showHint(message.text, message.ms || 4000);
    } else if (what === 'warn') {
      // it's about to look for you: the music stops, a breath drawn in, the light fails
      share.haunt.fail();
      const s = sound();
      if (s) {
        s.hush(350);
        G.hushed = true;
        s.inhale(message.ms || 1500);
      }
    } else if (what === 'hunt') {
      if (sound()) sound().squelch();
    } else if (what === 'calm') {
      const s = sound();
      if (s && G.hushed) s.unhush(3500);
      G.hushed = false;
    } else if (what === 'seal') {
      if (sound()) sound().sealBroken();
      share.haunt.fail();
    } else if (what === 'scare') {
      scare(message.ms || 1700, !!message.final);
    } else if (what === 'unscare') {
      unscare();
    } else if (what === 'rage') {
      // you've broken them all: its eyes, all of them, wide; the light failing, again and again
      root.classList.add('is-raging');
      for (let i = 0; i < share.haunt.count(); i++) share.haunt.open(i, true, true);
      const fits = () => {
        if (!G) return;
        share.haunt.fail();
        later(rand(260, 620), fits);
      };
      fits();
      if (sound()) sound().rumble(1, 4);
    } else if (what === 'whiteout') {
      // ...and the light takes it
      if (sound()) {
        sound().whiteout();
        later(1200, () => sound() && sound().hope());
      }
      G.won = true;
      G.hushed = false; // (its music doesn't come back: haunt.js has it go, with the sludge)
      root.classList.remove('is-raging');
      G.white.classList.add('is-on');
      later(500, () => root.classList.add('is-won')); // (under the white, the game's put away: it fades onto a clean screen)
      later(message.ms || 1600, () => G && G.white.classList.add('is-fading'));
    } else if (what === 'lost') {
      showHint('IT FOUND YOU', 6000);
    } else if (what === 'end') {
      end();
    }
  });

  share.listeners.push((what) => {
    // (drawn back, or set up afresh: the app says if it's still on. Won: the white's over it all as it's drawn back)
    if (what === 'setup' || (what === 'recede' && !(G && G.won))) end();
  });
})();
