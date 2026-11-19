/*
 * Entry point: wires input, simulation and rendering together and runs the loop.
 *
 * Runs in two places:
 *   - the browser (index.html): Jell-E sits on your cursor over its swirly wallpaper
 *   - the desktop pet (desktop/pet.html, inside the Electron app): Jell-E floats
 *     over your other windows on a transparent overlay and follows your cursor
 *     at a little distance. The app's preload script provides window.jelleDesktop.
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

  // ---- desktop pet ------------------------------------------------------

  // Sitting right on the cursor would cover whatever you're pointing at, so
  // the pet keeps its distance: it stays put while the cursor is within
  // `leash`, and is towed along behind it, as if on a lead, when it goes further.
  const lead = { x: 0, y: 0 };
  function petTarget(t) {
    const p = cfg.pet;
    const dx = pointer.x - lead.x;
    const dy = pointer.y - lead.y;
    const d = Math.hypot(dx, dy);
    // (It stays put under the chat box, and while it uses the computer: then
    // the cursor is its hand's to move.)
    if (d > p.leash && !chatting && !working) {
      lead.x += (dx / d) * (d - p.leash);
      lead.y += (dy / d) * (d - p.leash);
    }
    // ...and never leaves the screen.
    const aspect = window.innerWidth / window.innerHeight;
    const hx = Math.max(0.5 * aspect * zoom - p.edgeMargin, 0);
    const hy = Math.max(0.5 * zoom - p.edgeMargin, 0);
    lead.x = clamp(lead.x, -hx, hx);
    lead.y = clamp(lead.y, -hy, hy);

    const [sx, sy] = sniff(t);
    return [lead.x + sx, lead.y + sy];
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

  // Asked to open an app, Jell-E splits off a bud that goes and sits on the
  // app's desktop icon while it opens, then comes home (js/sim/buds.js).
  // Away from Jell-E it lives on the desktop: it hides behind windows.
  if (pet) {
    desktop.onTask((task) => {
      if (task.type === 'start') buds.start(task.id, task.target && iconToWorld(task.target), creature);
      else if (task.type === 'done') buds.finish(task.id, task.ok);
    });
    desktop.onCovers((covers) => buds.setCovers(covers.map(rectToWorld)));

    // Using the computer (desktop/hands.js): a bud rides on the cursor as its
    // hand and taps with every click and keystroke, and Jell-E stays put.
    desktop.onAgent((state) => {
      if (state.active === true) {
        working = true;
        buds.startHand(creature);
        creature.poke(0.3);
      } else if (state.active === false) {
        working = false;
        buds.endHand();
      }
      if (state.act) buds.tap();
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
   * An icon's centre and width in CSS pixels -> world units, with its
   * picture of the desktop around it (loaded as an image) if there is one.
   */
  function iconToWorld(icon) {
    const k = window.innerHeight / zoom;
    let backdrop = null;
    if (icon.backdrop) {
      const image = new Image();
      image.src = icon.backdrop.url; // (a data: URL; the bud shows it once it has loaded)
      const [x0, y0, x1, y1] = rectToWorld(icon.backdrop);
      backdrop = { image, x0, y0, x1, y1 };
    }
    return {
      x: (icon.x - window.innerWidth / 2) / k,
      y: (window.innerHeight / 2 - icon.y) / k,
      size: icon.size / k,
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

    const [tx, ty] = pet ? petTarget(time) : target(time);
    creature.update(dt, tx, ty);
    if (morph) morph.update(dt, creature);
    if (buds) {
      buds.update(dt, creature, pointer); // (the hand rides on the cursor)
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
