/*
 * Entry point: wires input, simulation and rendering together and runs the loop.
 */
(function (J) {
  'use strict';

  const cfg = J.config;
  const canvas = document.getElementById('scene');
  const hud = document.getElementById('hud');

  let renderer;
  try {
    renderer = new J.Renderer(canvas, cfg);
  } catch (err) {
    console.error(err);
    document.getElementById('fallback-detail').textContent = err.message;
    document.getElementById('fallback').hidden = false;
    hud.hidden = true;
    return;
  }

  const creature = new J.Creature(cfg.creature);
  const droplets = new J.Droplets(cfg.droplets);
  const face = new J.Face(cfg.face, cfg.creature);
  const pointer = new J.Pointer(canvas);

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
  function watchPerformance(rawDt) {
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

  function target(t) {
    if (pointer.hasMoved) {
      // Follow the cursor, with a tiny idle "sniffing" motion so it feels alive.
      return [
        pointer.x + 0.003 * Math.sin(t * 1.3),
        pointer.y + 0.003 * Math.sin(t * 1.9 + 1.0),
      ];
    }
    // Until the mouse moves, wander around in a lazy figure eight.
    const aspect = (canvas.clientWidth || window.innerWidth) / (canvas.clientHeight || window.innerHeight);
    const s = t * cfg.autopilot.speed;
    const ax = Math.max(0.15, Math.min(0.5 * aspect - 0.25, 0.55));
    return [ax * Math.sin(s), 0.2 * Math.sin(s * 2.0)];
  }

  function frame(now) {
    const rawDt = (now - last) / 1000;
    const dt = Math.min(rawDt, 1 / 20);
    last = now;
    time += dt;
    watchPerformance(rawDt);

    if (pointer.hasMoved && !hudFaded) {
      hudFaded = true;
      setTimeout(() => hud.classList.add('is-faded'), 2500);
    }

    const [tx, ty] = target(time);
    creature.update(dt, tx, ty);
    droplets.update(dt, creature);
    // The face looks at the real cursor (not the sniff-wobbled target).
    if (pointer.hasMoved) face.update(dt, creature, pointer.x, pointer.y);
    else face.update(dt, creature, tx, ty);
    renderer.render(time, creature, droplets, face);

    requestAnimationFrame(frame);
  }

  requestAnimationFrame(frame);
})(window.JellE = window.JellE || {});
