/*
 * Jell-E — every tunable number lives here.
 *
 * World units: 1.0 = the height of the browser window, (0, 0) = its centre,
 * +y points up. That keeps the creature the same size on every screen.
 */
(function (J) {
  'use strict';

  J.config = {
    render: {
      pixelRatioCap: 1.5,     // render at most this many pixels per CSS pixel
      minScale: 0.5,          // adaptive quality never drops below this resolution scale
      targetFps: 50,          // lower the resolution if we can't hold this
      exposure: 1.0,
      bloomStrength: 0.45,
      bloomThreshold: 0.9,
      bloomKnee: 0.6,
      bloomLevels: 6,
    },

    creature: {
      segments: 7,            // spine nodes (max 16, see js/shaders/jelly.js)
      thickness: 0.11,        // radius of the core body
      softness: 0.012,        // how melty the core's surface blend is

      // Core radius from front (t = 0) to back (t = 1), as a fraction of
      // `thickness`. Narrow front, fat rear: a teardrop when it moves.
      profile: [
        [0.00, 0.62], // front / head
        [0.35, 0.90],
        [0.65, 1.00], // middle
        [1.00, 0.90], // back
      ],

      // Lobes: soft sub-blobs stuck to the core that make the outline lumpy
      // and slosh around when it moves. Each one is attached at a point along
      // the body (t: 0 = front, 1 = back), pushed out sideways by `side` and
      // forward/back by `along` (both in core radii), with radius `size`
      // (fraction of `thickness`). Max 8, see js/shaders/jelly.js.
      lobes: [
        { t: 0.10, side:  0.62, along:  0.20, size: 0.60 },
        { t: 0.35, side: -0.78, along:  0.05, size: 0.66 },
        { t: 0.60, side:  0.80, along: -0.05, size: 0.70 },
        { t: 0.85, side: -0.66, along: -0.15, size: 0.72 },
        { t: 1.00, side:  0.20, along: -0.62, size: 0.68 },
      ],
      lobeStiffness: 85,      // spring pulling each lobe to its spot...
      lobeDamping: 4.0,       // ...low damping = more slosh and jiggle
      lobeBlend: 0.075,       // how gooey the join between lobe and body is
      lobeWander: 0.35,       // how much the lobes drift around on their own
      lobeTuck: 0.7,          // moving fast pulls the lobes in (smooth teardrop)
      lobeMaxLag: 0.8,        // how far (core radii) a lobe can fall behind

      // Stretching: at rest the spine is short (a lumpy round blob); moving
      // fast it grows by up to `stretchLength`, so the blob elongates.
      restLength: 0.05,
      stretchLength: 0.12,
      stretchSpeed: 1.4,      // head speed (screen heights / s) for full stretch
      stretchStiffness: 70,   // the stretch is a bouncy spring...
      stretchDamping: 7,      // ...lower damping = more jelly bounce when stopping
      stretchThinning: 0.6,   // how much thinner it gets when stretched

      // The front aims ahead of the cursor by its distance from the blob's
      // visual centre, so at rest the blob sits centred on the cursor but
      // when you move, the front leads the way. This is how quickly that
      // offset follows the blob's slowly changing shape (per second).
      centerFollow: 6,

      // Turning: the blob slowly turns to face the way it travels.
      turnRate: 2.6,          // max turning speed (radians / s), so it never spins
      turnGain: 6,            // how quickly it starts turning as speed picks up
      turnMinSpeed: 0.04,     // below this speed (screen heights / s) it doesn't turn at all
      headStiffness: 260,     // how hard the head is pulled toward the cursor
      headDamping: 24,        // lower = more overshoot / wobble
      maxHeadSpeed: 4.0,
      bodyDamping: 0.92,      // velocity kept per 1/60 s (inertia of the body)
      stiffness: 0.6,         // how quickly stretched segments snap back
      maxStretch: 1.6,
      bend: 0.15,             // how strongly the body smooths out its curves
      iterations: 3,
      breathe: 0.03,          // idle swelling that travels through the body
    },

    face: {
      scale: 1.25,            // face size relative to the blob
      offsetY: 0.28,          // sits a bit above the centre (blob radii) so the cursor doesn't cover it
      lookSpeed: 0.3,         // travel speed (screen heights / s) for a full look that way
      lookShift: 0.22,        // how far the face slides toward where it looks (blob radii)
      exciteSpeed: 0.9,       // speed (screen heights / s) for full "wheee"
      blinkDuration: 0.16,    // seconds
      listenTilt: 0.12,       // radians: how far it tilts its head while it listens to you (desktop pet)
    },

    droplets: {
      max: 16,                // at most MAX_DROPS (24), see js/shaders/jelly.js
      emitSpeed: 0.3,         // tail speed at which it starts to splash
      emitRate: 16,           // drops per second per unit of extra speed
      maxRate: 16,
      sizeMin: 0.004,
      sizeMax: 0.016,
      lifeMin: 1.3,
      lifeMax: 2.6,
      drag: 1.9,
      gravity: 0.05,
      cohesion: 1.8,          // pull back toward the body when close
      cohesionRange: 0.05,
      splashCount: 10,        // drops thrown on click
    },

    autopilot: {
      speed: 0.7,             // wander speed before the first mouse move
    },

    // The desktop pet (`npm start`, see desktop/main.js). There, one world
    // unit is `scale` screen heights, so every number above still works,
    // just smaller.
    pet: {
      scale: 0.5,             // size compared with the browser version in a full-screen window
      home: [1, -1],          // its spot to begin with: [-1 left .. 1 right, -1 bottom .. 1 top] of the screen
      leash: 0.3,             // following the cursor: it stays put until the cursor is this far away, then trails behind it
      come: 0.22,             // "come here": it comes this close to the cursor
      travelSpeed: 2.0,       // how fast it glides somewhere (world units / s)...
      followSpeed: 4.0,       // ...or catches up with the cursor it's following
      travelBrake: 5,         // how hard it slows down to arrive
      travelGrip: 6,          // how quickly it gets up to speed (per second)
      taskReach: 0.32,        // for a task at a desktop icon, button or text field, it stops this far from it and sends a bud the rest of the way...
      taskRange: 0.7,         // ...unless it's this close already: then it stays put (and it sends buds to all the tasks within twice this at once)
      tripTimeout: 5,         // it gives up on getting to a task after this many seconds (and sends the bud from where it is)
      edgeMargin: 0.2,        // keeps the blob this far inside the screen edges
      opacity: 1.0,           // below 1 the desktop shows faintly through the jelly
      shadow: 0.35,           // darkness of its drop shadow on the desktop
      swirlLag: 1.5,          // how quickly the swirl inside the jelly catches up when it moves
      hitMargin: 0.01,        // the clickable area reaches this far past the blob's edge
      maxFps: 60,             // no need to redraw at 120+ Hz: saves a lot of GPU
      restFps: 30,            // ...and even less while it's just sitting there wobbling gently
    },

    // Desktop pet: saying things out loud (js/ui/voice.js). Which voice is in .env.
    voice: {
      volume: 0.8,            // how loud it speaks (0 silent .. 1 as loud as the voice comes)
      mouth: 6,               // how wide the mouth opens for how loud it's speaking
      evil: 'X5',             // evil, its voice is corrupted like this (js/ui/corrupt.js: PRESETS; try them: target/voices/evil/glitch.html), or null for not at all
    },

    // Desktop pet: its sound effects (js/ui/sfx.js).
    sfx: {
      volume: 0.8,            // how loud they are (0 silent .. 1): its little "bloops" as it talks with its voice off (a glitch when it's evil), and its laugh
      laugh: 'L1',            // a made-up evil laugh, only if its recorded one (sounds/evil-laugh.mp3) can't be had: L1 deep, L2 glitched, L3 a giggle, L4 a demonic chorus
    },

    // Desktop pet: hearing you, once you've said "Hey Jell-E" (js/ui/ears.js,
    // js/ui/caption.js). The rest (when it listens) is in desktop/ears.js.
    ears: {
      chime: 0.12,            // how loud the little chime is when it starts and stops listening (0: no chime)
      meter: 6,               // how much the caption's meter (and Jell-E's nodding) moves for how loud you are
    },

    // Desktop pet: music (js/ui/music.js) and dancing to it (js/sim/dance.js).
    music: {
      volume: 0.7,            // how loud the songs it plays itself are (0 silent .. 1 as loud as they come)
      latency: 0.0,           // seconds: dance this much later (more than 0) or earlier (less) than it hears the beat
    },
    dance: {
      hop: 0.04,              // how high it hops on the beat (world units; bigger for lively moods)
      sway: 0.06,             // how far it sways from side to side
      jump: 0.2,              // how high it jumps in a song's big parts...
      roam: 0.24,             // ...and how far to each side it jumps around
      squash: 0.13,           // how much it squashes landing on a beat (and stretches as it flies)
      lean: 0.22,             // how far it leans into a sway or a leap
      lead: 0.19,             // seconds ahead its moves are worked out, for its wobbly jelly to land on the beat (the middle of it trails where it's heading by about that)
    },

    // Desktop pet: DJing (js/sim/dj.js): the eight musical droplets it splits
    // off, which circle around it, each moving to its part of the music.
    dj: {
      size: 0.034,            // a droplet's radius, about (smaller when its part is quiet, bigger when it's loud)
      pop: 0.035,             // how far out of the ring a droplet pops when its part is loud
      curve: 1.6,             // how marked the swells are (1: as the music's parts come; more: quiet is smaller, only loud is big)
      near: 0.3,              // the ring's radius while Jell-E takes it easy...
      far: 0.5,               // ...and the widest it opens up for it to jump around in
      clear: 0.23,            // from Jell-E's middle, wherever its dancing takes it, to the ring: at least this
      slow: 0.35,             // how fast the ring turns while it takes it easy (radians a second: once round in 18 s)...
      fast: 2.4,              // ...and while it's jumping around (once round in under 3 s)
      spinUp: 1.6,            // how quickly the ring gets up to speed (per second)...
      spinDown: 0.45,         // ...and slows down again once it has calmed down
      widen: 2.5,             // how quickly the ring opens up and closes in (per second)
      follow: 4,              // how quickly the ring follows where Jell-E is dancing (per second)
      shrink: 0.14,           // Jell-E is this much smaller with all eight out
    },

    // Desktop pet: its feelings (js/sim/feel.js): celebrating your good news
    // with you, feeling for you over your bad news, getting upset with you
    // when you're mean to it, being excited, scared or grossed out, and
    // (only when asked) evil. Each list is for a little, a real and a huge
    // piece of news, or meanness, or fright (the levels Claude picks from:
    // desktop/feel.js).
    feel: {
      beat: 0.42,             // seconds a beat of its celebrating takes (its moves are its dance moves: `dance` above)
      size: [0.8, 1, 1.15],   // how big it celebrates (of its dance moves)
      glow: [8, 16, 28],      // seconds it stays bubbly afterwards (giggles, little hops)
      sparks: 14,             // its fireworks: at most this many colourful droplets at once (they share the shader's MAX_DROPS)...
      sparkSize: 0.016,       // ...about this big (radius)...
      sparkSpeed: 0.75,       // ...flung out about this fast (world units / s)
      depth: [0.5, 0.8, 1],   // how sad it gets for you, or how upset with you (1: as much as it gets)
      hold: [3.5, 14, 32],    // sad for you, it stays that sad for this many seconds...
      ease: [5, 14, 26],      // ...and then takes this many to come round
      droop: 0.16,            // how far it sags at its saddest (of its height)
      dim: 0.4,               // ...and how much of its colour drains away
      near: 0.09,             // how far it comes toward your cursor when it's sad for you (or backs off from it, upset), at most (world units)
      grudge: [15, 60, 150],  // upset with you, it stays that upset for this many seconds if you don't say sorry...
      cool: [8, 20, 30],      // ...and then takes this many to simmer down
      puff: 0.15,             // how much bigger it puffs itself up at its most upset
      blush: [0.6, 0.85, 1],  // how pink its cheeks go when you compliment it (a little, a real, a huge compliment)...
      blushHold: [4, 8, 14],  // ...for this many seconds, then it fades
      eager: [5, 12, 22],     // excited, it stays that excited for this many seconds...
      unwind: [4, 7, 10],     // ...and then takes this many to calm down
      fright: [3, 8, 16],     // scared, it stays that scared for this many seconds...
      calm: [3, 6, 10],       // ...and then takes this many to calm down
      eek: 0.06,              // how high it jumps when it's startled, at most (world units)
      shiver: 0.004,          // how much it trembles when it's scared (world units)
      cower: 0.12,            // how much smaller it shrinks at its most scared
      queasy: [2.5, 6, 10],   // grossed out, it stays that way for this many seconds...
      settle: [2.5, 4, 7],    // ...and then takes this many to get over it
      evil: 150,              // playing evil, it stays evil this many seconds after it was last told to (unless it's told to stop)
      creep: 0.12,            // how far it creeps up on your cursor while it's evil (world units)
    },

    // Desktop pet: the buds Jell-E splits off to do tasks, like opening an app
    // or pressing a button (js/sim/buds.js). In the pet's world units (see
    // `pet` above).
    buds: {
      radius: 0.042,          // a bud's size while it travels
      coverScale: 0.74,       // on an icon or button it spreads out to this × its width (as a radius), covering it all...
      coverMin: 0.03,         // ...within these limits
      coverMax: 0.1,
      growTime: 0.4,          // seconds to bulge out of Jell-E before it pinches off
      flyTime: [0.35, 0.8],   // seconds for a flight, short hops to across the screen
      hop: 0.12,              // how high it arcs on the way
      minWork: 0.7,           // it stays on the icon at least this long, so you see it
      typeScale: 0.45,        // typing, a bud is about this × the text's height (as a radius)...
      typeMin: 0.014,         // ...but no smaller than this (or bigger than coverMin)
      meltTime: 0.35,         // seconds to melt back into Jell-E
      goo: 0.05,              // how far the stretchy strand between Jell-E and a bud reaches
      shrink: 0.07,           // Jell-E gets this much smaller for each bud that's out...
      minBody: 0.78,          // ...but never smaller than this
      // Reading a page, a bud turns into a magnifying glass and glides along its lines.
      lensRadius: 0.08,       // the glass's radius (to the middle of its rim)
      lensRim: 0.15,          // how thick its rim is (× lensRadius, as a radius)
      lensHandle: 0.95,       // how long its handle is (× lensRadius)
      lensMag: 1.7,           // how much it magnifies
      lensSpeed: 0.9,         // how fast it reads along a line (world units a second)...
      lensLine: 1.8,          // ...taking no longer than this (seconds) over one...
      lensBack: 0.4,          // ...and this long to get back to the start of the next...
      lensGap: 1.6,           // ...which is this far down (× lensRadius)
    },

    // Desktop pet: turning into a shape for a moment ("turn into a heart!"),
    // drawn by Claude (js/sim/morph.js). In the pet's world units.
    morph: {
      size: 0.32,             // a shape has as much jelly as a circle this wide...
      maxSize: 0.5,           // ...but is never wider or taller than this
      height: 0.11,           // how high it puffs up, at most
      margin: 0.05,           // room around the shape in its texture, for the gooey blend
      stiffness: 110,         // changing shape is a spring...
      damping: 12,            // ...lower = it overshoots more
      wobbleStiffness: 190,   // it squashes and stretches when it gets there, and when poked...
      wobbleDamping: 4.5,     // ...lower = it jiggles for longer
      breathe: 0.012,         // gentle squash and stretch while it holds the shape
    },

    // Desktop pet: zooming in ("zoom in!"): it glides to the middle of the
    // screen and comes up close, big, until it's asked to zoom out
    // (js/sim/close-up.js).
    closeUp: {
      scale: 3,               // how much bigger it looks up close
      stiffness: 45,          // zooming in and out is a spring...
      damping: 9.5,           // ...lower = more of a boing as it gets there
      pixels: 1152,           // zoomed in, it's drawn this many pixels across at most (more is sharper, and harder on the GPU)
    },
  };
})(window.JellE = window.JellE || {});
