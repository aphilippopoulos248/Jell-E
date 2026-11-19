/*
 * Entry point: wires input, simulation and rendering together and runs the loop.
 *
 * Runs in two places:
 *   - the browser (index.html): Jell-E sits on your cursor over its swirly wallpaper
 *   - the desktop pet (desktop/pet.html, inside the Electron app): Jell-E floats
 *     over your other windows on a transparent overlay, sits in its spot and
 *     watches your cursor (or follows it at a little distance, when asked),
 *     and goes over to do things. The app's preload script provides
 *     window.jelleDesktop.
 */
(function (J) {
  'use strict';

  const cfg = J.config;
  const canvas = document.getElementById('scene');
  const hud = document.getElementById('hud');
  const desktop = window.jelleDesktop || null;
  const pet = !!desktop;
  const zoom = pet ? 1 / cfg.pet.scale : 1;

  const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

  let renderer;
  try {
    renderer = new J.Renderer(canvas, cfg, { pet, zoom });
  } catch (err) {
    console.error(err);
    if (pet) {
      desktop.fatal(err.message);
      return;
    }
    document.getElementById('fallback-detail').textContent = err.message;
    document.getElementById('fallback').hidden = false;
    hud.hidden = true;
    return;
  }

  const creature = new J.Creature(cfg.creature);
  const droplets = new J.Droplets(cfg.droplets);
  const face = new J.Face(cfg.face, cfg.creature);
  const pointer = new J.Pointer(canvas);
  pointer.zoom = zoom;
  // The pet's canvas is a small rectangle that moves around; world coordinates
  // are measured against the whole window instead.
  if (pet) pointer.box = document.documentElement;

  pointer.onTap = () => {
    droplets.splash(creature, cfg.droplets.splashCount);
    creature.poke(1);
    face.cheer();
  };

  // Desktop pet: the pieces Jell-E splits off to do tasks (js/sim/buds.js),
  // and the canvases for the ones that are away (js/render/bud-views.js).
  const buds = pet ? new J.Buds(cfg.buds) : null;
  const budViews = pet ? new J.BudViews(cfg, zoom, canvas) : null;
  // Jell-E is drawn with its droplets and the buds that are near it; the buds
  // get first pick of the slots (droplets are just for show).
  const BUD_SLOTS = J.shaders.MAX_DROPS - 4;
  const blobs = !pet ? droplets : {
    pack: (out) => droplets.pack(out, buds.packNear(out, 0, BUD_SLOTS), J.shaders.MAX_DROPS),
  };

  // Desktop pet: turning into a shape for a moment (js/sim/morph.js).
  const morph = pet ? new J.Morph(cfg.morph, cfg.face.scale * cfg.creature.thickness) : null;
  creature.morph = morph;

  window.addEventListener('resize', () => {
    renderer.resize();
    if (budViews) budViews.resize();
  });

  let hudFaded = false;
  let last = performance.now();
  let time = 0;

  // Adaptive quality: if frames take too long, render at a lower resolution.
  // Not for the pet: its canvas is small except for a moment while droplets
  // fly far, and the lower resolution would stick long after that.
  let perfFrames = 0;
  let perfTime = 0;
  function watchPerformance(rawDt) {
    if (pet) return;
    if (rawDt > 0.25) return; // tab was hidden or paused, ignore
    perfFrames++;
    perfTime += rawDt;
    if (perfFrames < 90) return;
    const avg = perfTime / perfFrames;
    perfFrames = 0;
    perfTime = 0;
    if (avg > 1 / cfg.render.targetFps && renderer.scale > cfg.render.minScale) {
      renderer.setScale(Math.max(cfg.render.minScale, renderer.scale - 0.15));
    }
  }

  // A tiny idle "sniffing" motion so it feels alive.
  const sniff = (t) => [0.003 * Math.sin(t * 1.3), 0.003 * Math.sin(t * 1.9 + 1.0)];

  function target(t) {
    if (pointer.hasMoved) {
      const [sx, sy] = sniff(t);
      return [pointer.x + sx, pointer.y + sy];
    }
    // Until the mouse moves, wander around in a lazy figure eight.
    const aspect = (canvas.clientWidth || window.innerWidth) / (canvas.clientHeight || window.innerHeight);
    const s = t * cfg.autopilot.speed;
    const ax = Math.max(0.15, Math.min(0.5 * aspect - 0.25, 0.55));
    return [ax * Math.sin(s), 0.2 * Math.sin(s * 2.0)];
  }

  // ---- desktop pet: where Jell-E goes -------------------------------------

  // Jell-E sits in its spot (`home`) and watches the cursor. It only follows
  // the cursor around when asked to (the Go tool, desktop/go.js, or the tray
  // menu), and then keeps its distance, so it never covers what you're
  // pointing at: it stays put while the cursor is within `leash`, and is
  // towed along behind it, as if on a lead, when it goes further.
  //
  // To do a task at a desktop icon, or press a button while it uses the
  // computer, it glides over to it first, stops a little way off and sends a
  // bud the rest of the way (js/sim/buds.js). Between tasks it stays where it
  // is, and when it's all done it goes back to its spot.
  const lead = { x: 0, y: 0, vx: 0, vy: 0 }; // where Jell-E is headed right now (world units)
  let home = { spot: cfg.pet.home }; // its spot: { spot: [-1..1, -1..1] } (a place on the screen), { x, y } or { cursor: true }
  let placed = false;   // (it starts out at home)
  let following = false;
  let towing = false;   // following, and caught up with the cursor: towed along directly
  const trips = [];     // tasks to go to (icons, buttons), in turn: { id, target, since, x, y }
  let parked = null;    // where it waits while a bud is out on a task: { x, y }

  // Going to another screen (desktop/screens.js): the window covers just one,
  // so Jell-E travels off this one's edge facing the other, the window moves
  // over, and it comes in by the matching edge there. No jumping.
  const OUTSIDE = 0.5;  // how far past the edge (world units) it heads, and comes in from
  const NORMALS = { left: [-1, 0], right: [1, 0], top: [0, 1], bottom: [0, -1] }; // (out of the window; +y is up)
  let crossing = null;  // on its way off this screen: { id, side, exit, out, gone }
  let entering = null;  // the window has moved: come in ({ id, side, at, size, since }, see enter())
  let comingIn = false; // just come in: still gliding in from past the edge

  /** How far from the middle of the screen Jell-E's centre may go: [x, y] (world units). */
  function reach() {
    const p = cfg.pet;
    const aspect = window.innerWidth / window.innerHeight;
    return [Math.max(0.5 * aspect * zoom - p.edgeMargin, 0), Math.max(0.5 * zoom - p.edgeMargin, 0)];
  }

  function onScreen(x, y) {
    const [hx, hy] = reach();
    return { x: clamp(x, -hx, hx), y: clamp(y, -hy, hy) };
  }

  /** The point `dist` short of the cursor, coming from where Jell-E is (or where it is, if it's that close already). */
  function nearCursor(dist) {
    const dx = pointer.x - lead.x;
    const dy = pointer.y - lead.y;
    const d = Math.hypot(dx, dy);
    if (d <= dist) return { x: lead.x, y: lead.y };
    return onScreen(lead.x + (dx / d) * (d - dist), lead.y + (dy / d) * (d - dist));
  }

  function homePoint() {
    if (home.cursor) home = nearCursor(cfg.pet.come); // ("come here": that's its spot now)
    const [hx, hy] = reach();
    return home.spot ? { x: home.spot[0] * hx, y: home.spot[1] * hy } : onScreen(home.x, home.y);
  }

  /** How far (x, y) (Jell-E, by default) is from a task's target, in world units. */
  function gapTo(t, x = lead.x, y = lead.y) {
    return Math.hypot(x - t.x, y - t.y);
  }

  /**
   * Where to stop to do a task at an icon, button or text field (world
   * units): right where it is if that's near enough already (but not on top
   * of it); otherwise `taskReach` short of it, coming from where it is. To
   * type, it waits below or above the text, out of the way of its bud as it
   * follows the text along.
   */
  function taskSpot(t) {
    const p = cfg.pet;
    const gap = gapTo(t);
    if (t.typing) {
      if (gap <= p.taskRange && Math.abs(lead.y - t.y) >= p.taskReach * 0.6) return { x: lead.x, y: lead.y };
      const side = lead.y < t.y ? -1 : 1; // (the side it's coming from, if there's room there)
      for (const s of [side, -side]) {
        const spot = onScreen(t.x, t.y + s * p.taskReach);
        if (Math.abs(spot.y - t.y) >= p.taskReach * 0.6) return spot;
      }
    }
    if (gap <= p.taskRange && gap >= p.taskReach * 0.6) return { x: lead.x, y: lead.y };
    const dx = lead.x - t.x;
    const dy = lead.y - t.y;
    const d = Math.hypot(dx, dy);
    const ux = d > 1e-3 ? dx / d : 0.7;
    const uy = d > 1e-3 ? dy / d : -0.7;
    return onScreen(t.x + ux * p.taskReach, t.y + uy * p.taskReach);
  }

  /** Moves the lead toward (gx, gy): it speeds up, cruises at `speed` and slows down to arrive. */
  function glide(dt, gx, gy, speed) {
    const p = cfg.pet;
    const dx = gx - lead.x;
    const dy = gy - lead.y;
    const d = Math.hypot(dx, dy);
    const want = d > 1e-6 ? Math.min(speed, Math.sqrt(2 * p.travelBrake * d)) / d : 0;
    const k = 1 - Math.exp(-p.travelGrip * dt);
    lead.vx += (dx * want - lead.vx) * k;
    lead.vy += (dy * want - lead.vy) * k;
    if (Math.hypot(lead.vx, lead.vy) * dt >= d) { // (there: never past it)
      lead.x = gx;
      lead.y = gy;
      lead.vx = lead.vy = 0;
      return;
    }
    lead.x += lead.vx * dt;
    lead.y += lead.vy * dt;
  }

  /** The next task to go to, with where it stops for it worked out (once it is the next one), or undefined. */
  function nextTrip() {
    const trip = trips[0];
    if (trip && trip.x === undefined) {
      Object.assign(trip, taskSpot(trip.target));
      trip.since = time; // (its time limit counts from now)
    }
    return trip;
  }

  /** Has Jell-E got to (x, y) and settled there? */
  function arrived(x, y) {
    // (It needn't have stopped wobbling: buds split off as it comes to a stop.)
    return Math.hypot(lead.x - x, lead.y - y) < 0.02 && Math.hypot(creature.cx - x, creature.cy - y) < 0.12;
  }

  function petTarget(t, dt) {
    const p = cfg.pet;
    if (!placed) {
      Object.assign(lead, homePoint());
      placed = true;
    }
    if (parked && !trips.length && !buds.busy()) parked = null; // (its buds are home)

    // A task at an icon, button or text field: go there, then send a bud the
    // rest of the way. Several waiting: it doesn't go to each in turn, but
    // splits off buds for all it can reach from there at once.
    const trip = nextTrip();
    if (trip && !chatting) {
      if (arrived(trip.x, trip.y) || time - trip.since > p.tripTimeout) {
        trips.shift();
        buds.start(trip.id, trip.target, creature);
        for (let i = 0; i < trips.length;) {
          const other = trips[i];
          if (gapTo(other.target) > 2 * p.taskRange) {
            i++; // (too far: it goes there next)
            continue;
          }
          trips.splice(i, 1);
          buds.start(other.id, other.target, creature);
        }
        parked = { x: lead.x, y: lead.y };
      }
    }

    // Where to now? (It stays put under the chat box.)
    const wasTowing = towing;
    towing = false;
    let goal = null;
    let speed = p.travelSpeed;
    if (chatting) goal = null;
    else if (trips.length) goal = nextTrip();
    else if (parked) goal = parked;
    else if (crossing) {
      goal = crossing.gone ? null : crossing.out; // (off the edge, then it waits for the window to move)
      if (following) speed = p.followSpeed;
    } else if (working) goal = null; // (between tasks: it stays where it is)
    else if (following) {
      goal = nearCursor(p.leash);
      speed = p.followSpeed; // (catching up)
      towing = wasTowing || Math.hypot(goal.x - lead.x, goal.y - lead.y) < 0.02;
    } else goal = homePoint();

    if (towing) {
      // Caught up with the cursor: towed along directly, right behind it.
      lead.vx = (goal.x - lead.x) / Math.max(dt, 1e-3);
      lead.vy = (goal.y - lead.y) / Math.max(dt, 1e-3);
      Object.assign(lead, goal);
    } else if (goal) {
      glide(dt, goal.x, goal.y, speed);
    } else {
      lead.vx = lead.vy = 0;
    }
    // Never off the screen, except going to or coming from another one.
    const inside = onScreen(lead.x, lead.y);
    if (comingIn && inside.x === lead.x && inside.y === lead.y) comingIn = false;
    if (!crossing && !comingIn) Object.assign(lead, inside);

    const [sx, sy] = sniff(t);
    return [lead.x + sx, lead.y + sy];
  }

  /** A point in the window, CSS px -> world units (in a window `w` x `h` CSS px). */
  function cssToWorld(x, y, w = window.innerWidth, h = window.innerHeight) {
    const k = h / zoom;
    return { x: (x - w / 2) / k, y: (h / 2 - y) / k };
  }

  function worldToCss(x, y) {
    const k = window.innerHeight / zoom;
    return { x: window.innerWidth / 2 + x * k, y: window.innerHeight / 2 - y * k };
  }

  /**
   * Off to another screen ({ id, side, from, to, toward } in CSS px, see
   * desktop/screens.js): it leaves where the way from it to `toward`
   * crosses the edge, kept inside the stretch of edge from `from` to `to`.
   */
  function startCrossing(c) {
    const a = cssToWorld(c.from.x, c.from.y);
    const b = cssToWorld(c.to.x, c.to.y);
    const t = cssToWorld(c.toward.x, c.toward.y);
    const vertical = c.side === 'left' || c.side === 'right';
    const along = (q) => (vertical ? q.y : q.x);
    const across = (q) => (vertical ? q.x : q.y);
    const lo = Math.min(along(a), along(b));
    const hi = Math.max(along(a), along(b));
    const margin = Math.min(0.2, (hi - lo) / 2);
    const d = across(t) - across(lead);
    const s = Math.abs(d) > 1e-6 ? clamp((across(a) - across(lead)) / d, 0, 1) : 0;
    const where = clamp(along(lead) + (along(t) - along(lead)) * s, lo + margin, hi - margin);
    const exit = vertical ? { x: a.x, y: where } : { x: where, y: a.y };
    const [nx, ny] = NORMALS[c.side];
    crossing = { id: c.id, side: c.side, exit, out: { x: exit.x + nx * OUTSIDE, y: exit.y + ny * OUTSIDE }, gone: false };
    towing = false;
  }

  /** Crossing: once all of Jell-E is past the edge, it's off this screen and the window can move. */
  function checkCrossing() {
    if (!crossing || crossing.gone) return;
    const s = creature.silhouetteBounds(sil);
    const e = crossing.exit;
    const m = 0.02;
    const past = {
      left: s[2] < e.x - m, right: s[0] > e.x + m, top: s[1] > e.y + m, bottom: s[3] < e.y - m,
    }[crossing.side];
    if (!past) return;
    crossing.gone = true;
    canvas.style.visibility = 'hidden'; // (any droplets left behind go with it)
    desktop.crossed(crossing.id, worldToCss(e.x, e.y));
  }

  /** The window is on the other screen now: Jell-E (and everything of it) comes in from past the edge at `at`. */
  function enter(c) {
    const at = cssToWorld(c.at.x, c.at.y, c.size.w, c.size.h);
    const [nx, ny] = NORMALS[c.side];
    const x = at.x + nx * OUTSIDE * 0.6;
    const y = at.y + ny * OUTSIDE * 0.6;
    const dx = x - creature.cx;
    const dy = y - creature.cy;
    creature.shift(dx, dy);
    droplets.shift(dx, dy);
    face.shift(dx, dy);
    morph.shift(dx, dy);
    lead.x += dx; // (it keeps going the way it was: in)
    lead.y += dy;
    renderer.resetSwirl();
    canvas.style.visibility = '';
    crossing = null;
    entering = null;
    comingIn = true;
    towing = false;
  }

  // Is anything happening that needs the full frame rate?
  let lastPX = 0;
  let lastPY = 0;
  let pointerMovedAt = 0;
  function isLively() {
    if (Math.abs(pointer.x - lastPX) + Math.abs(pointer.y - lastPY) > 1e-4) pointerMovedAt = time;
    lastPX = pointer.x;
    lastPY = pointer.y;
    if (time - pointerMovedAt < 0.5 || face.cheerT > 0) return true;
    if (Math.hypot(creature.headVx, creature.headVy) > 0.03) return true;
    if (Math.abs(creature.stretch) > 0.05 || creature.jiggle > 0.05) return true;
    for (const L of creature.lobes) if (Math.hypot(L.vx, L.vy) > 0.05) return true;
    for (let i = 0; i < droplets.max; i++) if (droplets.alive[i]) return true;
    if (buds.busy() || Math.abs(creature.size - creature.sizeTarget) > 1e-3) return true;
    if (morph.busy()) return true;
    return false;
  }

  // The pet's window lets clicks through to whatever is underneath, except
  // while the cursor is over Jell-E, so you can click it to make it cheer.
  // (Never while it's using the computer: it would catch clicks meant for an app.)
  let clickable = false;
  function updateClickable() {
    const over = !working && creature.contains(pointer.x, pointer.y, -cfg.pet.hitMargin);
    if (over !== clickable) {
      clickable = over;
      desktop.setClickable(over);
    }
  }

  // ---- talking (desktop pet; see desktop/chat.js) ------------------------

  // Right-click Jell-E (or press Alt+J, or use the tray menu) and a chat box
  // pops up under it. While it's open Jell-E stays put, so the box stays
  // right underneath. Jell-E answers in a speech bubble (js/ui/speech.js).
  const CHAT_GAP = 4; // CSS px between Jell-E and the chat box's window (which has padding of its own)
  const speech = pet ? new J.Speech(document.getElementById('speech')) : null;
  let chatting = false;
  let working = false; // using the computer (see "doing things" below)
  let lastTalkWobble = 0;
  const sil = [0, 0, 0, 0];

  if (pet) {
    canvas.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      desktop.openChat();
    });

    desktop.onChat((state) => {
      chatting = !!state.open;
      if (chatting) {
        placeChat(state.room);
        budViews.warm(); // (you might be about to ask for something)
      }
    });

    desktop.onSpeech((event) => {
      speech.handle(event);
      // A little wobble when it hears you, and as the words come out.
      if (event.type === 'thinking') creature.poke(0.25);
      if (event.type === 'text' && time - lastTalkWobble > 0.3) {
        lastTalkWobble = time;
        creature.poke(0.12);
      }
    });
  }

  /** Lifts Jell-E if the chat box (`room` CSS px tall) wouldn't fit under it, and tells the app where the box goes. */
  function placeChat(room) {
    const k = window.innerHeight / zoom; // CSS px per world unit
    creature.silhouetteBounds(sil);
    const below = creature.cy - sil[1]; // how far Jell-E reaches below its centre
    const lowest = below + (CHAT_GAP + room + 8 - window.innerHeight / 2) / k;
    lead.y = Math.max(lead.y, lowest);
    desktop.chatAnchor(
      window.innerWidth / 2 + lead.x * k,
      window.innerHeight / 2 - (lead.y - below) * k + CHAT_GAP,
    );
  }

  // Jell-E's silhouette in CSS pixels, for placing the speech bubble.
  const blobBox = { left: 0, top: 0, right: 0, bottom: 0, x: 0, y: 0 };
  function blobOnScreen() {
    const k = window.innerHeight / zoom;
    const mx = window.innerWidth / 2;
    const my = window.innerHeight / 2;
    creature.silhouetteBounds(sil);
    blobBox.left = mx + sil[0] * k;
    blobBox.right = mx + sil[2] * k;
    blobBox.top = my - sil[3] * k;
    blobBox.bottom = my - sil[1] * k;
    blobBox.x = mx + creature.cx * k;
    blobBox.y = my - creature.cy * k;
    return blobBox;
  }

  // ---- doing things (desktop pet; see desktop/tasks.js) --------------------

  // Asked to open an app, Jell-E goes over to the app's desktop icon and
  // splits off a bud that hops onto it while the app opens, then comes home
  // (js/sim/buds.js). Away from Jell-E that bud lives on the desktop: it
  // hides behind windows. (No icon to see: the bud just stays at Jell-E's
  // side.) Pressing a button in an app is the same, with the bud in front.
  if (pet) {
    desktop.onTask((task) => {
      if (task.type === 'start') {
        const target = task.target && targetToWorld(task.target);
        if (!target) {
          buds.start(task.id, null, creature);
          return;
        }
        trips.push({ id: task.id, target, since: time }); // (see petTarget)
        if (chatting) desktop.closeChat(); // (it's off: the box would be left behind)
      } else if (task.type === 'move') {
        // Typing: the text has grown; the bud follows it along.
        const at = cssToWorld(task.x, task.y);
        const trip = trips.find((t) => t.id === task.id);
        if (trip) Object.assign(trip.target, at); // (not there yet: it'll go straight to the new spot)
        else buds.follow(task.id, at.x, at.y);
      } else if (task.type === 'done') {
        const i = trips.findIndex((trip) => trip.id === task.id);
        if (i >= 0) trips.splice(i, 1); // (it never got there)
        buds.finish(task.id, task.ok);
      }
    });
    desktop.onCovers((covers) => buds.setCovers(covers.map(rectToWorld)));

    // Using the computer (desktop/hands.js): each button it presses is a
    // task like the icons above. Keys it presses (shortcuts, typing) give
    // Jell-E itself a little squish.
    desktop.onAgent((state) => {
      if (state.active === true) {
        working = true;
        if (chatting) desktop.closeChat();
      } else if (state.active === false) {
        working = false;
      }
      if (state.act) creature.poke(0.15);
    });

    // Asked to follow the cursor, to stay, to come over or to go somewhere
    // (desktop/go.js): { follow, spot, cursor }.
    desktop.onGo((order) => {
      if (order.follow === true) following = true;
      if (order.follow === false) {
        following = false;
        home = { x: lead.x, y: lead.y }; // (it stays where it is)
      }
      if (order.spot) home = { spot: order.spot };
      if (order.cursor) home = { cursor: true };
      if (chatting) desktop.closeChat();
    });

    // Going to another screen (desktop/screens.js; see startCrossing above).
    desktop.onCross((c) => startCrossing(c));
    desktop.onEnter((c) => {
      entering = { ...c, since: time }; // (once the window has its new size: see frame())
    });
    buds.onArrive = (bud) => desktop.taskArrived(bud.id); // (now the app starts)
    buds.onMelt = () => creature.poke(0.35);
    buds.onHome = (bud) => {
      if (!bud.ok) return;
      face.cheer();
      creature.poke(0.4);
    };
  }

  // ---- changing shape (desktop pet; see desktop/morph.js) -----------------

  // Asked to turn into something, Claude draws it and Jell-E squishes into
  // that shape for a few seconds, then wobbles back (js/sim/morph.js).
  if (pet) {
    desktop.onMorph((request) => {
      let answer;
      try {
        morph.start(morph.make(request), request.seconds);
        answer = { ok: true };
      } catch (err) {
        answer = { ok: false, error: err.message };
      }
      desktop.morphDone(request.id, answer);
    });
    morph.onShape = () => {
      face.cheer();
      creature.poke(0.3);
      droplets.splash(creature, 5);
    };
    morph.onBlob = () => creature.poke(0.45);
  }

  /**
   * A task's target (an icon or a button): its centre and width in CSS
   * pixels -> world units, with its picture of what's around it (loaded as
   * an image) if there is one.
   */
  function targetToWorld(t) {
    const k = window.innerHeight / zoom;
    let backdrop = null;
    if (t.backdrop) {
      const image = new Image();
      image.src = t.backdrop.url; // (a data: URL; the bud shows it once it has loaded)
      const [x0, y0, x1, y1] = rectToWorld(t.backdrop);
      backdrop = { image, x0, y0, x1, y1 };
    }
    return {
      x: (t.x - window.innerWidth / 2) / k,
      y: (window.innerHeight / 2 - t.y) / k,
      size: t.size / k,
      onDesktop: t.onDesktop !== false,
      clear: !!t.clear,   // (a text field: clear jelly, so the text in it shows through)
      typing: !!t.typing, // (by the text it's typing, and following it along: buds.follow)
      backdrop,
    };
  }

  /** A rectangle { x, y, w, h } in CSS pixels -> [x0, y0, x1, y1] in world units. */
  function rectToWorld(r) {
    const k = window.innerHeight / zoom;
    const mx = window.innerWidth / 2;
    const my = window.innerHeight / 2;
    return [(r.x - mx) / k, (my - r.y - r.h) / k, (r.x + r.w - mx) / k, (my - r.y) / k];
  }

  // ---- main loop ----------------------------------------------------------

  // The pet runs all day, so it skips frames on high refresh rate screens,
  // and slows down further while it's just sitting there wobbling gently.
  let frameBudget = 0;
  let lastTick = performance.now();
  let lively = true;
  function frameDue(now) {
    const interval = 1000 / (lively ? cfg.pet.maxFps : cfg.pet.restFps);
    frameBudget = Math.min(frameBudget + now - lastTick, 2 * interval);
    lastTick = now;
    if (frameBudget < interval - 1) return false; // (a little slack for timer jitter)
    frameBudget = Math.max(frameBudget - interval, 0);
    return true;
  }

  function frame(now) {
    if (pet && !frameDue(now)) {
      requestAnimationFrame(frame);
      return;
    }
    const rawDt = (now - last) / 1000;
    const dt = Math.min(rawDt, 1 / 20);
    last = now;
    time += dt;
    watchPerformance(rawDt);

    if (pet) {
      // The window never sees the mouse itself, so ask the app where it is.
      const c = desktop.cursor();
      pointer.setClient(c.x, c.y);
    }

    if (hud && pointer.hasMoved && !hudFaded) {
      hudFaded = true;
      setTimeout(() => hud.classList.add('is-faded'), 2500);
    }

    if (entering && ((Math.abs(window.innerWidth - entering.size.w) <= 2 && Math.abs(window.innerHeight - entering.size.h) <= 2) ||
        time - entering.since > 0.4)) {
      enter(entering); // (on the new screen: in it comes)
    }
    const [tx, ty] = pet ? petTarget(time, dt) : target(time);
    creature.update(dt, tx, ty);
    if (pet) checkCrossing();
    if (morph) morph.update(dt, creature);
    if (buds) {
      buds.update(dt, creature);
      creature.sizeTarget = buds.bodySize(); // (a little smaller for each bud that's out)
    }
    droplets.update(dt, creature);
    // The face looks at the real cursor (not the sniff-wobbled target).
    const focus = buds ? buds.focus() : null;
    if (pointer.hasMoved) face.update(dt, creature, pointer.x, pointer.y, focus);
    else face.update(dt, creature, tx, ty, focus);
    if (pet) {
      updateClickable();
      lively = isLively();
      if (speech.update(now)) speech.place(blobOnScreen(), chatting);
    }
    renderer.render(time, creature, blobs, face);
    if (budViews) budViews.render(time, buds);

    requestAnimationFrame(frame);
  }

  requestAnimationFrame(frame);
})(window.JellE = window.JellE || {});
