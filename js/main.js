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
  // The pet's canvas is a small square that moves around; world coordinates
  // are measured against the whole window instead.
  if (pet) pointer.box = document.documentElement;

  pointer.onTap = () => {
    droplets.splash(creature, cfg.droplets.splashCount);
    creature.poke(1);
    face.cheer();
  };

  window.addEventListener('resize', () => renderer.resize());

  let hudFaded = false;
  let last = performance.now();
  let time = 0;

  // Adaptive quality: if frames take too long, render at a lower resolution.
  let perfFrames = 0;
  let perfTime = 0;
  let perfBudget = 0;
  function watchPerformance(rawDt) {
    if (rawDt > 0.25) return; // tab was hidden or paused, ignore
    // The pet skips frames on purpose, so it's judged against its own frame rate cap.
    perfBudget += pet ? 1.25 / (lively ? cfg.pet.maxFps : cfg.pet.restFps) : 1 / cfg.render.targetFps;
    perfFrames++;
    perfTime += rawDt;
    if (perfFrames < 90) return;
    const tooSlow = perfTime > perfBudget;
    perfFrames = 0;
    perfTime = 0;
    perfBudget = 0;
    if (tooSlow && renderer.scale > cfg.render.minScale) {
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
    if (d > p.leash) {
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
    return false;
  }

  // The pet's window lets clicks through to whatever is underneath, except
  // while the cursor is over Jell-E, so you can click it to make it cheer.
  let clickable = false;
  function updateClickable() {
    const over = creature.contains(pointer.x, pointer.y, -cfg.pet.hitMargin);
    if (over !== clickable) {
      clickable = over;
      desktop.setClickable(over);
    }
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
    droplets.update(dt, creature);
    // The face looks at the real cursor (not the sniff-wobbled target).
    if (pointer.hasMoved) face.update(dt, creature, pointer.x, pointer.y);
    else face.update(dt, creature, tx, ty);
    if (pet) {
      updateClickable();
      lively = isLively();
    }
    renderer.render(time, creature, droplets, face);

    requestAnimationFrame(frame);
  }

  requestAnimationFrame(frame);
})(window.JellE = window.JellE || {});
