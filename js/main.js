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
 *
 * Everything the pet adds is wired up in the "desktop pet" part below. The
 * parts themselves live in files of their own: where it goes (js/sim/travel.js),
 * its buds (js/sim/buds.js, js/render/bud-views.js), changing shape
 * (js/sim/morph.js), zooming in (js/sim/close-up.js), its speech bubble
 * (js/ui/speech.js), its voice (js/ui/voice.js), and music: playing it and
 * listening (js/ui/music.js, js/sim/groove.js), dancing (js/sim/dance.js),
 * singing along (js/sim/sing.js) and DJing, with its ring of musical
 * droplets (js/sim/dj.js). And its ears: the microphone
 * (js/ui/ears.js) and the caption of what it hears you say (js/ui/caption.js).
 * And its feelings: celebrating your good news with you, feeling for you
 * over your bad news, and getting upset with you when you're mean to it
 * (js/sim/feel.js).
 */
(function (J) {
  'use strict';

  const cfg = J.config;
  const canvas = document.getElementById('scene');
  const hud = document.getElementById('hud');
  const desktop = window.jelleDesktop || null;
  const pet = !!desktop;
  const zoom = pet ? 1 / cfg.pet.scale : 1;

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
    if (feel && feel.soft) {
      // Sad for you: a gentle one. It closes its eyes and leans into it.
      creature.poke(0.35);
      face.nuzzle();
      feel.touched();
      return;
    }
    if (feel && feel.guarded) {
      // Upset with you: it doesn't want to be poked. A huff, and it turns away.
      creature.poke(0.6);
      feel.prodded();
      return;
    }
    if (feel && feel.sinister) {
      // Evil: it lunges at you, jaw wide.
      creature.poke(0.4);
      feel.lunged();
      return;
    }
    if (feel && feel.jumpy) {
      // Scared: it jumps out of its skin.
      feel.startled();
      return;
    }
    if (feel && feel.squeamish) {
      // Grossed out: "ew, don't touch me!", with a shudder.
      creature.poke(0.5);
      feel.shuddered();
      return;
    }
    droplets.splash(creature, cfg.droplets.splashCount);
    creature.poke(1);
    face.cheer();
  };

  // Desktop pet: the pieces Jell-E splits off to do tasks (js/sim/buds.js),
  // and the canvases for the ones that are away (js/render/bud-views.js).
  const buds = pet ? new J.Buds(cfg.buds) : null;
  const budViews = pet ? new J.BudViews(cfg, zoom, canvas) : null;
  // Desktop pet: DJing, its ring of musical droplets (js/sim/dj.js).
  const deck = pet ? new J.Deck(cfg.dj) : null;
  const DJ_SPLASH = 0.35; // how many droplets it throws while it DJs, of the usual
  // Desktop pet: its feelings (js/sim/feel.js): celebrating with you, with
  // jelly fireworks, feeling for you, and getting upset with you.
  const feel = pet ? new J.Feel(cfg.feel, cfg.dance) : null;
  // ...and its sound effects (js/ui/sfx.js): talking without its voice, and its evil laugh.
  const sfx = pet ? new J.Sfx(cfg.sfx) : null;
  // Is it talking? (A reply coming in, its voice still to say it or saying it, its blips.)
  let replying = false;
  let voiceOwedAt = -1e9;  // (when its voice was given something to say, seconds)
  let voicedAt = -1e9;     // (when its voice was last heard)
  const VOICE_DUE = 10;    // seconds: its voice should have started by then (or it isn't coming)
  const VOICE_GAP = 0.8;   // seconds: between two bits of what it says, it's still talking
  const LAUGH_GAP = 3.8;   // seconds its blips stop for, while it laughs (its voice off, evil again part-way through mocking you)
  function talking() {
    if (voice.speaking) {
      voicedAt = time;
      voiceOwedAt = -1e9;
    }
    return replying || sfx.talking || voice.speaking || time - voicedAt < VOICE_GAP || time - voiceOwedAt < VOICE_DUE;
  }
  // Jell-E is drawn with its droplets, its musical droplets, its fireworks
  // and the buds that are near it; the musical ones, the fireworks and the
  // buds get first pick of the slots (droplets are just for show). The
  // musical ones and the fireworks have colours of their own.
  const BUD_SLOTS = J.shaders.MAX_DROPS - 4;
  const SPARK_SLOTS = BUD_SLOTS - 2; // (a bud or two always has a slot)
  const blobs = !pet ? droplets : {
    pack: (out) => droplets.pack(out, buds.packNear(out, feel.pack(out, deck.pack(out, 0), SPARK_SLOTS), BUD_SLOTS), J.shaders.MAX_DROPS),
    packTints: (out) => feel.packTints(out, deck.packTints(out, 0)),
  };

  // Desktop pet: turning into a shape for a moment (js/sim/morph.js).
  const morph = pet ? new J.Morph(cfg.morph, cfg.face.scale * cfg.creature.thickness) : null;
  creature.morph = morph;

  // Desktop pet: what it says (js/ui/speech.js), saying it out loud
  // (js/ui/voice.js), where it goes (js/sim/travel.js) and zooming in, up
  // close in the middle of the screen (js/sim/close-up.js).
  const speech = pet ? new J.Speech(document.getElementById('speech')) : null;
  const voice = pet ? new J.Voice(cfg.voice) : null;
  const closeUp = pet ? new J.CloseUp(cfg.closeUp) : null;
  const travel = pet ? new J.Travel(cfg.pet, zoom, { creature, pointer, buds, closeUp }) : null;

  // Desktop pet: music. It plays songs and listens to the computer's sound
  // (js/ui/music.js), dances to it (js/sim/dance.js) and sings along
  // (js/sim/sing.js).
  const music = pet ? new J.Music(cfg.music, (state) => desktop.musicState(state)) : null;
  const dance = pet ? new J.Dance(cfg.dance) : null;
  const singer = pet ? new J.Singer() : null;

  // Desktop pet: hearing you. Say "Hey Jell-E" and it listens (desktop/ears.js
  // in the app): the microphone (js/ui/ears.js), and a caption under it with
  // what it hears (js/ui/caption.js).
  const ears = pet ? new J.Ears(cfg.ears, {
    send: (samples, own) => desktop.earsAudio(samples, own),
    report: (state) => desktop.earsMic(state),
  }) : null;
  const caption = pet ? new J.Caption(document.getElementById('caption')) : null;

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

  /** Browser: where Jell-E heads (the cursor). */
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

  // ---- desktop pet ----------------------------------------------------------

  let chatting = false; // the chat box is open under Jell-E: it stays put
  let chatRoom = 0;     // ...taking this much room under it (CSS px)
  let working = false;  // using the computer (desktop/hands.js): it can't be clicked
  let entering = null;  // the window has moved to another screen: come in ({ id, side, at, size, since }, see enter())
  const held = [];      // ...meanwhile, what the app said in the window's CSS pixels: dealt with once it's in (inPlace)
  // The window covers the whole screen, taskbar included (so buds can go and
  // press things there), but Jell-E, its speech bubble and the chat box keep
  // to the work area: this far in from the window's edges (CSS px).
  let inset = { left: 0, top: 0, right: 0, bottom: 0 };
  const sil = [0, 0, 0, 0];

  // -- the window's CSS pixels <-> world units

  const cssPerWorld = () => window.innerHeight / zoom;

  /** A point in the window, CSS px -> world units (in a window `w` x `h` CSS px). */
  function cssToWorld(x, y, w = window.innerWidth, h = window.innerHeight) {
    const k = h / zoom;
    return { x: (x - w / 2) / k, y: (h / 2 - y) / k };
  }

  function worldToCss(x, y) {
    const k = cssPerWorld();
    return { x: window.innerWidth / 2 + x * k, y: window.innerHeight / 2 - y * k };
  }

  /** A rectangle { x, y, w, h } in CSS pixels -> [x0, y0, x1, y1] in world units. */
  function rectToWorld(r) {
    const k = cssPerWorld();
    const mx = window.innerWidth / 2;
    const my = window.innerHeight / 2;
    return [(r.x - mx) / k, (my - r.y - r.h) / k, (r.x + r.w - mx) / k, (my - r.y) / k];
  }

  /**
   * A task's target (an icon or a button): its centre and width in CSS
   * pixels -> world units, with its picture of what's around it (loaded as
   * an image) if there is one.
   */
  function targetToWorld(t) {
    let backdrop = null;
    if (t.backdrop) {
      const image = new Image();
      image.src = t.backdrop.url; // (a data: URL; the bud shows it once it has loaded)
      const [x0, y0, x1, y1] = rectToWorld(t.backdrop);
      backdrop = { image, x0, y0, x1, y1 };
    }
    return {
      ...cssToWorld(t.x, t.y),
      size: t.size / cssPerWorld(),
      onDesktop: t.onDesktop !== false,
      clear: !!t.clear,   // (a text field: clear jelly, so the text in it shows through)
      typing: !!t.typing, // (by the text it's typing, and following it along: buds.follow)
      stay: !!t.stay,     // (a game's square: it stays where it is, and the bud hops all the way)
      // (reading a page: a magnifying glass, gliding along its lines)
      lens: t.lens ? { area: rectToWorld(t.lens) } : null,
      backdrop,
    };
  }

  // -- games (desktop/games.js, desktop/revenge.js)

  const game = { home: null, loom: null, scareTimer: 0, growTimer: 0, side: 1, hidden: false, snapping: false }; // (its spot before it sat by a board; where it looms; when a jumpscare ends; which side of the board it sits; out of sight, a jumpscare)
  const LOOM_SCALE = 2.2;  // its revenge: how big it looms beside the board...
  const LOOM_PIXELS = 600; // ...drawn this many pixels across (stretched a bit: evil and up close, its face is hard on the GPU)
  const LOOM_FPS = 32;     // ...and this many frames a second (it creeps: plenty)
  const SCARE_SCALE = 6.5; // ...and how big it is in your face as it snaps, caught you cheating (drawn as big as a zoom: cfg.closeUp.pixels)

  /**
   * Its revenge's jumpscares: the board's page has its grin in your face,
   * filling the screen, laughing at you (desktop/game/grin.js). Meanwhile
   * its body here is out of sight (it'd be over the grin: this window's on
   * top) and isn't drawn at all, so the GPU's free for the grin.
   */
  function hideForScare(on) {
    game.hidden = on;
    canvas.style.visibility = on ? 'hidden' : '';
  }

  /** Its spot beside a game's board (`r`: the board's window, CSS px): on its left, or its right if there's no room there. */
  function besideBoard(r) {
    const k = cssPerWorld();
    const gap = 0.23 * k; // (from the board's edge to Jell-E's middle)
    const left = r.x - gap;
    const x = left > inset.left + 0.22 * k ? left : r.x + r.w + gap;
    return cssToWorld(x, r.y + r.h * 0.56);
  }

  /** Its revenge: where it looms, big, beside the board (`r`, CSS px): to the right of it, halfway to the screen's edge. */
  function loomBeside(r) {
    const k = cssPerWorld();
    const right = window.innerWidth - inset.right;
    const x = Math.min(r.x + r.w + Math.max((right - r.x - r.w) / 2, 0.5 * k), right - 0.45 * k);
    const at = cssToWorld(x, r.y + r.h * 0.46);
    return { scale: LOOM_SCALE, x: at.x, y: at.y, pixels: LOOM_PIXELS };
  }

  // -- where it goes (js/sim/travel.js)

  /** Where Jell-E heads this frame, with the same little sniff as in the browser (and its dance moves). */
  function petTarget(t, dt) {
    const lead = travel.update(t, dt, { chatting, working });
    const [sx, sy] = sniff(t);
    const k = danceReach();
    return [lead.x + sx + (dance.offset.x + feel.offset.x) * k, lead.y + sy + (dance.offset.y + feel.offset.y) * k];
  }

  /** Zooming in or out (js/sim/close-up.js), now Jell-E has moved. */
  function zoomAlong(dt) {
    // (not while it's using the computer, nor while its buds are out or it's off to another screen)
    const free = !working && !travel.busy && !buds.busy();
    closeUp.update(dt, creature, { free, lead: travel.lead, middle: travel.middle });
    // Up close, the droplets it throws are drawn as much bigger and fly as
    // much further on the screen: it throws fewer. None while it zooms, so it
    // glides in clean (each one also costs the GPU a lot, drawn this big).
    droplets.rate = closeUp.busy ? 0 : (deck.active ? DJ_SPLASH : 1) / closeUp.scale; // (DJing, its musical droplets are the show: fewer of the others)
    // Drawn bigger. (Back to its usual size, its usual canvas comes back once
    // it has settled: that takes new buffers, a moment you'd see on the move.)
    renderer.closeUp = closeUp.active || (renderer.closeUp && lively) ? closeUp.view : null;
  }

  /** Going to another screen (desktop/screens.js): once Jell-E is off this one, the app can move the window over. */
  function checkCrossing() {
    const gone = travel.checkCrossing();
    if (!gone) return;
    canvas.style.visibility = 'hidden'; // (any droplets left behind go with it)
    desktop.crossed(gone.id, worldToCss(gone.exit.x, gone.exit.y));
  }

  /** The window is on the other screen now: Jell-E (and everything of it) comes in from past the edge at `c.at`. */
  function enter(c) {
    const { dx, dy } = travel.enter(c.side, cssToWorld(c.at.x, c.at.y, c.size.w, c.size.h));
    creature.shift(dx, dy);
    droplets.shift(dx, dy);
    face.shift(dx, dy);
    morph.shift(dx, dy);
    deck.shift(dx, dy);
    feel.shift(dx, dy);
    renderer.resetSwirl();
    canvas.style.visibility = '';
    entering = null;
    for (const handle of held.splice(0)) handle(); // (what came meanwhile: now the window has its new size)
  }

  /**
   * Handles what the app says in the window's CSS pixels (where a bud goes,
   * the windows in front of the desktop, the way off to another screen). Just
   * after the window has moved to another screen it doesn't have its new size
   * yet (between screens with different scaling it's neither size for a
   * moment), so until Jell-E has come in (enter), that waits.
   */
  function inPlace(handle) {
    return (message) => {
      if (entering) held.push(() => handle(message));
      else handle(message);
    };
  }

  // -- frame rate and clicks

  // Is anything happening that needs the full frame rate?
  let lastPX = 0;
  let lastPY = 0;
  let pointerMovedAt = 0;
  function isLively() {
    if (Math.abs(pointer.x - lastPX) + Math.abs(pointer.y - lastPY) > 1e-4) pointerMovedAt = time;
    lastPX = pointer.x;
    lastPY = pointer.y;
    if (time - pointerMovedAt < 0.5 || face.cheerT > 0 || voice.speaking || sfx.talking || dance.active || deck.active || caption.hearing || closeUp.busy) return true;
    if (feel.lively || face.nuzzleT > 0) return true;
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
  const onJellE = { x: 0, y: 0 };
  function updateClickable() {
    closeUp.unmagnify(pointer.x, pointer.y, onJellE); // (zoomed in, it looks bigger than it is)
    const over = !working && creature.contains(onJellE.x, onJellE.y, -cfg.pet.hitMargin / closeUp.scale);
    if (over !== clickable) {
      clickable = over;
      desktop.setClickable(over);
    }
  }

  // -- talking (desktop/chat.js)

  // Right-click Jell-E (or press Alt+J, or use the tray menu) and a chat box
  // pops up under it. While it's open Jell-E stays put, so the box stays
  // right underneath. Jell-E answers in a speech bubble (js/ui/speech.js),
  // and out loud if it has a voice (js/ui/voice.js): its mouth moves as it
  // speaks, and the bubble stays up until it has finished, and a bit longer.
  const BUBBLE_AFTER_VOICE = 1500; // ms
  const CHAT_GAP = 4; // CSS px between Jell-E and the chat box's window (which has padding of its own)
  let lastTalkWobble = 0;

  /** Lifts Jell-E if the chat box (`room` CSS px tall) wouldn't fit under it, and tells the app where the box goes. */
  function placeChat(room) {
    const k = cssPerWorld();
    if (closeUp.posed) {
      // (posed, its revenge: it's drawn somewhere else than where it is, so the box goes under where it shows)
      const box = blobOnScreen();
      desktop.chatAnchor(box.x, Math.min(box.bottom + CHAT_GAP, window.innerHeight - inset.bottom - room - 8));
      return;
    }
    const lead = travel.lead;
    creature.silhouetteBounds(sil);
    const below = (creature.cy - sil[1]) * closeUp.scale; // how far Jell-E reaches below its centre (as big as it looks)
    const lowest = below + (CHAT_GAP + room + 8 + inset.bottom - window.innerHeight / 2) / k;
    lead.y = Math.max(lead.y, lowest);
    desktop.chatAnchor(
      window.innerWidth / 2 + lead.x * k,
      window.innerHeight / 2 - (lead.y - below) * k + CHAT_GAP,
    );
  }

  // Jell-E's silhouette in CSS pixels (as big as it looks), for placing the speech bubble.
  const blobBox = { left: 0, top: 0, right: 0, bottom: 0, x: 0, y: 0 };
  const blobMiddle = { x: 0, y: 0 };
  function blobOnScreen() {
    const k = cssPerWorld();
    const mx = window.innerWidth / 2;
    const my = window.innerHeight / 2;
    closeUp.bounds(creature.silhouetteBounds(sil));
    closeUp.magnify(creature.cx, creature.cy, blobMiddle);
    blobBox.left = mx + sil[0] * k;
    blobBox.right = mx + sil[2] * k;
    blobBox.top = my - sil[3] * k;
    blobBox.bottom = my - sil[1] * k;
    blobBox.x = mx + blobMiddle.x * k;
    blobBox.y = my - blobMiddle.y * k;
    return blobBox;
  }

  // Dancing (or celebrating), Jell-E jumps around: its speech bubble (the
  // words it's singing, or saying) and its caption don't jump with it. They
  // go by where it is on the whole: above the top of its jumps, in the
  // middle of its leaps.
  const BUBBLE_FOLLOW = 1;  // per second: how quickly they follow where it is, side to side
  const BUBBLE_SETTLE = 0.6; // per second: how quickly they come back in after a jump
  let steadyBox = null;
  let steadyAt = 0;
  function blobForBubbles(now) {
    const box = blobOnScreen();
    if (!dance.active && !feel.jumping) {
      steadyBox = null;
      return box;
    }
    if (!steadyBox) steadyBox = { ...box };
    const dt = Math.min(Math.max((now - steadyAt) / 1000, 0), 0.1);
    steadyAt = now;
    const s = steadyBox;
    const w = (box.right - box.left) / 2;
    const side = 1 - Math.exp(-BUBBLE_FOLLOW * dt);
    const settle = 1 - Math.exp(-BUBBLE_SETTLE * dt);
    s.x += (box.x - s.x) * side;
    s.y += (box.y - s.y) * side;
    // (out at once as far as it reaches, back in slowly)
    s.top = Math.min(box.top, s.top + (box.top - s.top) * settle);
    s.bottom = Math.max(box.bottom, s.bottom + (box.bottom - s.bottom) * settle);
    s.left = Math.min(s.x - w, s.left + (s.x - w - s.left) * settle);
    s.right = Math.max(s.x + w, s.right + (s.x + w - s.right) * settle);
    return s;
  }

  // -- what the app tells the page (desktop/preload.js)

  if (pet) {
    // Talking.
    canvas.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      desktop.openChat();
    });

    desktop.onChat((state) => {
      chatting = !!state.open;
      chatRoom = chatting ? state.room + CHAT_GAP : 0;
      if (chatting) {
        placeChat(state.room);
        budViews.warm(); // (you might be about to ask for something)
      }
    });

    desktop.onSpeech((event) => {
      speech.handle(event);
      // (its voice off: it "talks" its words in little sounds as they come up, js/ui/sfx.js)
      if (event.type === 'thinking') sfx.hush();
      // (is it talking? From when a reply starts coming, while its voice is still to say it, and while it does)
      if (event.type === 'thinking') replying = true;
      if (event.type === 'done' || event.type === 'error') replying = false;
      if ((event.type === 'text' || event.type === 'error') && event.voiced) voiceOwedAt = time;
      if ((event.type === 'text' || event.type === 'error') && !event.voiced) sfx.talk(event.text);
      // A little wobble when it hears you, and as the words come out.
      if (event.type === 'thinking') creature.poke(0.25);
      if (event.type === 'text' && time - lastTalkWobble > 0.3) {
        lastTalkWobble = time;
        creature.poke(0.12);
      }
    });
    desktop.onVoice((event) => voice.handle(event));

    // How it feels about what you told it (desktop/feel.js): { feeling,
    // level }. Good news, and it celebrates with you; bad news, and it
    // feels for you; mean to it, and it gets upset with you, until you say
    // sorry (js/sim/feel.js).
    desktop.onFeel((event) => {
      // Evil again, part-way through mocking you: when it's heard, not when
      // it's written. Its voice on, the app puts its laugh after what it said
      // sweetly, and it turns as that starts (voice.onStart); its voice off,
      // when its blips get there, and it laughs.
      if (event.feeling === 'evil' && event.level !== 0 && feel.mockT >= 0) {
        if (event.voiced) return;
        const turn = () => {
          feel.start('evil', 1);
          if (desktop.laugh) desktop.laugh();
        };
        if (sfx.talking) sfx.mark(turn, LAUGH_GAP);
        else turn();
        return;
      }
      feel.start(event.feeling, event.level);
    });
    voice.onStart = (tone) => {
      if ((tone === 'laugh' || tone === 'evil') && feel.mockT >= 0) feel.start('evil', 1); // (the fake-out over: evil again, as its laugh starts)
    };

    // Hearing you (desktop/ears.js). "Hey Jell-E": a chime, a happy wiggle,
    // and it's all ears until "Bye Jell-E".
    desktop.onEars((event) => {
      ears.handle(event);
      caption.handle(event);
      if (event.type === 'mode') {
        if (event.talking) face.cheer();
        creature.poke(event.talking ? 0.35 : 0.2);
      }
    });

    // Doing things (desktop/tasks.js). Asked to open an app, Jell-E goes over
    // to the app's desktop icon and splits off a bud that hops onto it while
    // the app opens, then comes home (js/sim/buds.js). Away from Jell-E that
    // bud lives on the desktop: it hides behind windows. (No icon to see: the
    // bud just stays at Jell-E's side.) Pressing a button in an app is the
    // same, with the bud in front.
    desktop.onTask(inPlace((task) => {
      if (task.type === 'start') {
        const target = task.target && targetToWorld(task.target);
        if (!target) {
          buds.start(task.id, null, creature);
          return;
        }
        travel.addTrip(task.id, target); // (it goes over first, then the bud sets off)
        if (chatting) desktop.closeChat(); // (it's off: the box would be left behind)
      } else if (task.type === 'move') {
        // Typing: the text has grown; the bud follows it along.
        const at = cssToWorld(task.x, task.y);
        if (!travel.moveTrip(task.id, at)) buds.follow(task.id, at.x, at.y);
      } else if (task.type === 'done') {
        travel.dropTrip(task.id); // (if it never got there)
        buds.finish(task.id, task.ok);
      }
    }));
    desktop.onCovers(inPlace((covers) => buds.setCovers(covers.map(rectToWorld))));
    buds.onArrive = (bud) => desktop.taskArrived(bud.id); // (now the app starts)
    buds.onMelt = () => creature.poke(0.35);
    buds.onHome = (bud) => {
      if (!bud.ok) return;
      face.cheer();
      creature.poke(0.4);
    };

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
      travel.go(order);
      if (chatting) desktop.closeChat();
    });

    // Asked to zoom in or out (desktop/zoom.js): { on }. Zoomed in, it glides
    // to the middle of the screen and comes up close, big, and stays there;
    // zoomed out, it shrinks back and goes back to its spot (js/sim/close-up.js).
    desktop.onZoom((order) => {
      closeUp.set(order.on);
      if (chatting) desktop.closeChat(); // (it's off: the box would be left behind)
    });

    // The evil desktop (desktop/infect.js): its sludge spreads out from it
    // over the computer, and draws back into it. It says where it is, and
    // lunges as the sludge goes out (and as it's sucked back in).
    if (desktop.onInfect) {
      desktop.onInfect((event) => {
        if (event.type === 'where') {
          const at = worldToCss(creature.cx, creature.cy);
          desktop.infectWhere(at.x, at.y);
        } else if (event.type === 'spread' || event.type === 'recede') {
          if (feel.evilT >= 0) feel.lunged();
          creature.poke(event.type === 'spread' ? 0.3 : 0.18);
        }
      });
    }
    closeUp.onArrive = () => {
      face.cheer(); // (hi!)
      creature.poke(0.3);
    };

    // Games (desktop/games.js): playing tic-tac-toe, it sits beside the
    // board (its moves are buds, like pressing a button: onTask above). You
    // press Cheat: it looks away; it catches you at it: it stares and grins,
    // and then snaps, evil, in your face, screaming (js/sim/feel.js). Its
    // revenge (desktop/revenge.js): it looms big beside the demonic board,
    // lunges at it with each move, and now and then its grin is suddenly
    // in your face, filling the screen, laughing at you (a jumpscare: the
    // board's page draws that; it keeps out of sight here meanwhile).
    desktop.onGame(inPlace((event) => {
      if (event.type === 'sit') {
        if (!game.home) game.home = travel.home;
        travel.home = besideBoard(event.board, 0.06, 0.03);
        game.side = travel.home.x < cssToWorld(event.board.x + event.board.w / 2, 0).x ? -1 : 1;
        closeUp.set(false);
        if (chatting) desktop.closeChat();
      } else if (event.type === 'away') {
        feel.lookAway(event.ms / 1000, game.side); // (away from the board)
      } else if (event.type === 'back') {
        feel.lookBack(!!event.suspicious);
      } else if (event.type === 'caught') {
        feel.caught();
        creature.poke(0.12);
        speech.hush(); // (not a word: the app has hushed its voice too)
        sfx.hush();
      } else if (event.type === 'snap' && event.grin) {
        // all at once: evil. Its grin's in your face on the revenge's page,
        // laughing (desktop/game/grin.js): it turns out of sight meanwhile,
        // and as that goes, there it is, evil, where it was grinning at you,
        // and it shoots over to beside the board (as it does when it's turned
        // on: where it's headed jumps there, and its body chases it), then
        // grows, looming
        feel.snap();
        feel.drips = false;
        closeUp.set(false);
        if (chatting) desktop.closeChat();
        hideForScare(true);
        game.snapping = true;
        clearTimeout(game.scareTimer);
        game.scareTimer = setTimeout(() => {
          game.snapping = false;
          hideForScare(false);
          if (!game.loom) return;
          travel.home = { x: game.loom.x, y: game.loom.y };
          Object.assign(travel.lead, { x: game.loom.x, y: game.loom.y, vx: 0, vy: 0 });
          clearTimeout(game.growTimer);
          game.growTimer = setTimeout(() => game.loom && closeUp.pose(game.loom), 420);
        }, event.ms);
      } else if (event.type === 'defeated') {
        // you beat it at its revenge: it can't believe it (js/sim/feel.js: defeated)
        feel.defeated();
        creature.poke(0.5);
      } else if (event.type === 'rage') {
        // beaten, it won't let you go ("No one leaves my game"): its grin's back, and it looms bigger, closer in, lunging
        feel.rage();
        creature.poke(0.6);
        if (game.loom) closeUp.pose({ ...game.loom, scale: LOOM_SCALE * 1.4, x: game.loom.x * 0.7 });
      } else if (event.type === 'agony') {
        // ...and it can't hold on: "Noooo!"
        feel.agony(event.ms / 1000);
        creature.poke(0.9);
      } else if (event.type === 'whiteout') {
        // ...and the light takes it all (the board's page goes white): out of
        // sight, it's back at its spot, its usual size, as the white fades,
        // still evil, stunned; and then it turns back, slowly (redeemed)
        hideForScare(true);
        speech.hush(); // (its last "Noooo!" goes with it)
        clearTimeout(game.scareTimer);
        clearTimeout(game.growTimer);
        feel.redeemed();
        feel.lookBack(false);
        game.loom = null;
        game.snapping = false;
        feel.drips = true;
        closeUp.pose(null, true);
        if (game.home) travel.home = game.home;
        game.home = null;
        const home = travel._homePoint();
        Object.assign(travel.lead, { x: home.x, y: home.y, vx: 0, vy: 0 });
        creature.shift(home.x - creature.cx, home.y - creature.cy);
        game.scareTimer = setTimeout(() => {
          hideForScare(false);
          creature.poke(0.25); // (back, still evil, stunned: then it turns back, slowly: js/sim/feel.js redeemed)
        }, event.ms);
      } else if (event.type === 'redeemed') {
        // ...and the evil goes out of it: itself again, its usual size, heading home, dazed
        feel.redeemed();
        clearTimeout(game.scareTimer);
        clearTimeout(game.growTimer);
        game.snapping = false;
        hideForScare(false);
        game.loom = null;
        feel.drips = true;
        closeUp.pose(null);
        if (game.home) travel.home = game.home;
        game.home = null;
        creature.poke(0.6);
      } else if (event.type === 'snap') {
        // all at once: evil, huge, in your face, screaming; and then it laughs
        hideForScare(false);
        feel.snap();
        feel.drips = false; // (drawn that big, its drips would cost the GPU twice as much)
        closeUp.set(false);
        closeUp.pose({ scale: SCARE_SCALE, x: 0, y: -0.04 }, true);
        feel.scream(event.ms / 1000);
        creature.poke(0.9);
        clearTimeout(game.scareTimer);
        game.scareTimer = setTimeout(() => {
          closeUp.pose(game.loom, true);
          feel.cackle();
        }, event.ms);
      } else if (event.type === 'loom') {
        game.loom = loomBeside(event.board);
        feel.drips = false; // (drawn big, its drips would make its canvas tall, and cost the GPU twice as much)
        closeUp.set(false);
        // (out of sight, its grin in your face: there already when it's back. Snapping, it goes there once it's back: see 'snap')
        if (!game.snapping) closeUp.pose(game.loom, game.hidden);
      } else if (event.type === 'lunge') {
        if (feel.sinister || feel.evilT >= 0) feel.lunged();
        creature.poke(0.35);
      } else if (event.type === 'scare') {
        // (its grin fills the screen on the board's page: it's out of sight till that's over)
        hideForScare(true);
        clearTimeout(game.scareTimer);
        game.scareTimer = setTimeout(() => {
          hideForScare(false);
          if (feel.sinister || feel.evilT >= 0) feel.lunged(); // (back, right where it was: lurching at you)
        }, event.ms);
      } else if (event.type === 'end') {
        clearTimeout(game.scareTimer);
        clearTimeout(game.growTimer);
        game.snapping = false;
        hideForScare(false);
        feel.lookBack(false);
        game.loom = null;
        feel.drips = true;
        closeUp.pose(null);
        if (game.home) travel.home = game.home;
        game.home = null;
      }
    }));

    // Going to another screen (desktop/screens.js): off this one's edge
    // (checkCrossing), then in by the other's (enter).
    desktop.onCross(inPlace((c) => travel.startCrossing({
      id: c.id,
      side: c.side,
      from: cssToWorld(c.from.x, c.from.y),
      to: cssToWorld(c.to.x, c.to.y),
      toward: cssToWorld(c.toward.x, c.toward.y),
    })));
    desktop.onEnter((c) => {
      entering = { ...c, since: time }; // (once the window has its new size: see frame())
    });

    // Changing shape (desktop/morph.js): asked to turn into something, Claude
    // draws it and Jell-E squishes into that shape for a few seconds, then
    // wobbles back (js/sim/morph.js).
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

    // Music (desktop/music.js): a song to play, or the computer's sound to
    // listen to, and Jell-E dances along (and sings, when asked).
    desktop.onMusic((event) => music.handle(event));
    let lyrics = null;
    music.onSong = (info) => {
      dance.setMood(info.mood, info.colors);
      singer.on = !!info.sing;
      if (info.lyrics !== lyrics) {
        lyrics = info.lyrics;
        singer.setLyrics(lyrics, info.duration);
      }
    };
  }

  // -- dancing and singing along (js/sim/dance.js, js/sim/sing.js)

  const CALM = new Set(['chill', 'tender', 'sad', 'dreamy']);
  const danceLook = { warp: { sx: 1, sy: 1, lean: 0, px: 0, py: 0 }, tint: { hue: 0, sat: 1, gain: 1, glow: 1 }, evil: null }; // (for the renderer)
  const DANCE_MARGIN = 0.04; // dancing, it keeps this much (world units) further from the screen's edges than otherwise: it lands wide, and overshoots
  const danceRoom = { left: 0, right: 0, down: 0, up: 0 };

  /**
   * How far its dance moves take it, of what js/sim/dance.js says: zoomed
   * in, everything it does looks that much bigger on the screen, so it
   * jumps around less far (though still further than at its usual size).
   */
  const danceReach = () => 1 / Math.sqrt(closeUp.scale);

  /**
   * The room Jell-E has to jump around in, from where it's sitting (in its
   * dance's own measure: danceReach). DJing, with the ring its droplets
   * make around it (`room.ring`: see ringToDance).
   */
  function roomToDance() {
    const room = travel.roomAround(danceRoom);
    const shown = closeUp.scale * danceReach(); // (how much bigger a move looks on the screen)
    room.ring = deck.active ? ringToDance(room, shown) : null; // (from the room as it is on the screen)
    room.left = (room.left - DANCE_MARGIN) / shown;
    room.right = (room.right - DANCE_MARGIN) / shown;
    room.down = room.down / shown; // (it's on the ground there)
    room.up = (room.up - DANCE_MARGIN) / shown;
    return room;
  }

  // DJing (js/sim/dj.js): the ring of musical droplets around where Jell-E
  // dances. It's as wide as the dancing needs (the moves of this part of the
  // song, with room to spare between Jell-E and the droplets), at most as
  // wide as fits on the screen; then the dancing keeps inside it.
  const RING_SPARE = 1.06; // Jell-E goes a little further than its moves say (it's jelly): the ring allows for that
  const ring = { inside: 0, wide: 0, up: 0, down: 0 }; // (for js/sim/dance.js, in its measure)
  const ringNow = { radius: 0, cap: 0, lift: 0 };      // (in world units, for the droplets)
  function ringToDance(room, shown) {
    const d = cfg.dj;
    const k = danceReach();
    const scale = closeUp.scale;
    // The droplets may go nearer the screen's edges than Jell-E's middle does.
    const edge = cfg.pet.edgeMargin - 0.07;
    const outer = d.pop + 1.4 * d.size; // (from the ring out to a droplet's far side, at its biggest)
    const fits = Math.min(room.left + room.right, room.down + room.up) / 2 + edge;
    const cap = Math.max(Math.min(d.far, fits / scale - outer), d.clear + 0.01);
    // (its moves go `wide` to each side and `high` up: from the middle of them, this far)
    const moves = Math.hypot(dance.reach.wide, dance.reach.high / 2) * k * dance.stage.fit;
    const need = moves * RING_SPARE + d.clear;
    const radius = Math.min(Math.max(need, Math.min(d.near, cap)), cap);
    const lift = (dance.reach.high / 2) * k * dance.stage.fit; // (the middle of its jumps)
    ringNow.radius = radius;
    ringNow.cap = cap;
    ringNow.lift = lift;
    ring.inside = (cap - d.clear) / RING_SPARE / k;
    ring.wide = ((radius + outer) * scale - edge - DANCE_MARGIN) / shown;
    ring.up = ((lift + radius + outer) * scale - edge - DANCE_MARGIN) / shown;
    ring.down = ((radius + outer - lift) * scale - edge) / shown;
    return ring;
  }
  const ringCentre = { x: 0, y: 0 };

  // Its canvas covers these whatever else, so it isn't remade as they change:
  // the ring of musical droplets at its widest, and the whole of a celebration.
  const kept = [0, 0, 0, 0];
  function keepBox() {
    const a = deck.active ? deck.box : null;
    const b = feel.box;
    if (!a || !b) return a || b;
    kept[0] = Math.min(a[0], b[0]);
    kept[1] = Math.min(a[1], b[1]);
    kept[2] = Math.max(a[2], b[2]);
    kept[3] = Math.max(a[3], b[3]);
    return kept;
  }

  /**
   * Moves the dance on, and the singing, and how it feels: called before
   * Jell-E moves, so its moves go into where it's heading, and its face into
   * how it looks.
   */
  function jam(now, dt) {
    const heard = music.update(now, voice.speaking || sfx.talking || caption.hearing); // (its own music goes quieter while it talks or listens)
    dance.setDancing(heard.dancing && !feel.hush); // (sad for you, or upset with you, it doesn't dance)
    // (it stays put under the chat box, and doesn't dance off while it's busy)
    // (DJing: asked to, for as long as there's music)
    deck.set(music.active && !!(music.info && music.info.dj));
    const free = !working && !travel.busy;
    const room = roomToDance();
    dance.update(dt, heard.state, heard.t, free && !chatting, room);
    // How it feels (js/sim/feel.js): celebrating with you, sad for you, or upset with you.
    // (With the chat box open, too: the box stays where it is, and it
    // comes back to it. Dancing to music, it celebrates with its face and
    // its fireworks.)
    feel.update(dt, {
      free, dancing: dance.active, room, reach: danceReach(), scale: closeUp.scale,
      at: travel.lead, cr: creature, cursor: pointer, talking: talking(), level: voice.level, voicedLaugh: !!desktop.laugh,
    });
    face.feel = feel.face;
    creature.steady = Math.max(dance.on, feel.on);
    creature.spin = dance.spin + feel.spin;
    if (deck.active) {
      // Its droplets circle where it's dancing (not bouncing along with it),
      // faster the harder it dances.
      const k = danceReach();
      ringCentre.x = travel.lead.x + dance.stage.x * k;
      ringCentre.y = travel.lead.y + dance.stage.y * k + ringNow.lift;
      const live = heard.dancing && !(music.audio && music.audio.paused); // (its own song: playing, not still being got ready)
      deck.update(dt, creature, { centre: ringCentre, radius: ringNow.radius, cap: ringNow.cap, vigour: dance.vigour, parts: live ? heard.state.parts : null, live, home: dance.tint });
      if (deck.pops) creature.poke(0.1 * deck.pops);
    }
    renderer.keep = keepBox(); // (its canvas covers the ring at its widest: no remaking it as the ring opens up)
    face.music = dance.active ? singer.update(dt, heard.songTime, heard.state, dance.face, CALM.has(dance.mood)) : null;
  }

  /**
   * After Jell-E has moved: the beat's squishes and splashes (and its
   * feelings'), the song's words in the bubble, how it's drawn.
   */
  function jamLook() {
    if (dance.poke) creature.poke(dance.poke);
    if (dance.splash) droplets.splash(creature, dance.splash);
    if (dance.cheer) face.cheer();
    if (feel.poke) creature.poke(feel.poke);
    if (feel.splash) droplets.splash(creature, feel.splash);
    if (feel.cheer) face.cheer();
    if (feel.giggle) face.giggle();
    if (feel.laughNow) {
      // turning evil: its laugh, in its own evil voice (desktop/voice.js; the page corrupts it like the rest)
      if (desktop.laugh) desktop.laugh();
      else sfx.laugh(J.Feel.LAUGH);
    }
    speech.sing(dance.active && singer.on ? singer.line : '');
    speech.el.classList.toggle('is-evil', feel.evilVoice); // (evil: its bubble too)
    if (!dance.active && !feel.shows) {
      renderer.dance = null;
      return;
    }
    // squashing down onto its bottom, leaning from there (the dance's
    // squash and its feeling's together: each is none when it isn't on)
    creature.silhouetteBounds(sil);
    const w = danceLook.warp;
    w.sx = dance.warp.sx * feel.warp.sx;
    w.sy = dance.warp.sy * feel.warp.sy;
    w.lean = dance.warp.lean + feel.warp.lean;
    w.px = creature.cx;
    w.py = sil[1];
    // its colour: the music's, turned, drained or brightened by how it feels
    const t = danceLook.tint;
    t.hue = dance.tint.hue + feel.tint.hue;
    t.sat = dance.tint.sat * feel.tint.sat;
    t.gain = dance.tint.gain * feel.tint.gain;
    t.glow = dance.tint.glow * feel.tint.glow;
    danceLook.evil = feel.dark; // (evil: how dark it has gone, glitching, its heartbeat)
    renderer.dance = danceLook;
  }

  // ---- main loop ----------------------------------------------------------

  const lookAt = { x: 0, y: 0 };  // (zoomed in: where the cursor is, next to Jell-E as it really is)
  const focusAt = { x: 0, y: 0 }; // (...and the bud it's watching)

  // The pet runs all day, so it skips frames on high refresh rate screens,
  // and slows down further while it's just sitting there wobbling gently.
  let frameBudget = 0;
  let lastTick = performance.now();
  let lively = true;
  function frameDue(now) {
    if (game.hidden) return false; // (a jumpscare: out of sight, not drawn)
    // (looming over its revenge game, big and evil, it creeps along at LOOM_FPS: easier on the GPU; not in your face, a jumpscare)
    const fps = !lively ? cfg.pet.restFps : game.loom && !(feel.screamLeft > 0) ? LOOM_FPS : cfg.pet.maxFps;
    const interval = 1000 / fps;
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
      if (c.inset) {
        inset = c.inset;
        const k = cssPerWorld();
        const to = travel.inset;
        to.left = inset.left / k;
        to.top = inset.top / k;
        to.right = inset.right / k;
        to.bottom = inset.bottom / k;
      }
    }

    if (hud && pointer.hasMoved && !hudFaded) {
      hudFaded = true;
      setTimeout(() => hud.classList.add('is-faded'), 2500);
    }

    if (entering && ((Math.abs(window.innerWidth - entering.size.w) <= 2 && Math.abs(window.innerHeight - entering.size.h) <= 2) ||
        time - entering.since > 0.4)) {
      enter(entering); // (on the new screen: in it comes)
    }
    if (pet) jam(now, dt);
    const [tx, ty] = pet ? petTarget(time, dt) : target(time);
    creature.update(dt, tx, ty);
    if (pet) zoomAlong(dt);
    if (pet) checkCrossing();
    if (morph) morph.update(dt, creature);
    if (buds) {
      buds.update(dt, creature);
      // (a little smaller for each bud that's out, and with its musical droplets out; bigger when it puffs itself up, upset)
      creature.sizeTarget = buds.bodySize() * deck.bodySize() * feel.size;
    }
    droplets.update(dt, creature);
    // The face looks at the real cursor (not the sniff-wobbled target).
    // (Zoomed in, the cursor and the bud it watches are nearer to it than
    // they look, as it's drawn bigger: unmagnify.)
    let focus = buds ? buds.focus() : null;
    let look = pointer;
    if (closeUp && closeUp.active) {
      look = closeUp.unmagnify(pointer.x, pointer.y, lookAt);
      if (focus) focus = closeUp.unmagnify(focus.x, focus.y, focusAt);
    }
    if (voice) {
      voice.corrupt = feel.evilVoice ? cfg.voice.evil : null; // (evil: its voice corrupted; not while it mocks you with its cute old self)
      voice.update();
      sfx.update(feel.evilVoice); // (talking without a voice: its blips, in its evil voice if it's evil)
      face.talk = Math.max(voice.level, 0.45 * sfx.mouth);
      // Listening to you: its own sound (talking, music) may be what the microphone hears.
      const own = voice.speaking || music.sounding;
      ears.update(now, own);
      face.listen = caption.talking && !voice.speaking;
      face.hear = caption.talking && !ears.hearsItself ? ears.level : 0;
    }
    if (pointer.hasMoved) face.update(dt, creature, look.x, look.y, focus);
    else face.update(dt, creature, tx, ty, focus);
    if (pet) {
      jamLook();
      updateClickable();
      lively = isLively();
      if (voice.speaking) speech.keep(now + BUBBLE_AFTER_VOICE);
      if (speech.update(now)) speech.place(blobForBubbles(now), chatting, inset);
      if (caption.update(now, dt, ears.level, ears.hearsItself)) caption.place(blobForBubbles(now), speech.box, chatRoom, inset);
    }
    renderer.render(time, creature, blobs, face);
    if (budViews) budViews.render(time, buds);

    requestAnimationFrame(frame);
  }

  requestAnimationFrame(frame);
})(window.JellE = window.JellE || {});
