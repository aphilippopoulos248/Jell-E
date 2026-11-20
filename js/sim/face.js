/*
 * The blob's face: where it sits, where it looks and what expression it has.
 * (It is drawn by js/shaders/jelly.js from the values computed here.)
 *
 * Expressions
 *   resting      ^ω^  happy closed eyes, cat mouth, joy marks; giggles now and then
 *   idle a while opens its eyes and peeks around, then goes back to ^ω^
 *   moving       eyes wide open (blinking) — "wheee!"
 *   click        a big cheer: eyes squeezed happy, joy marks pop
 *   talking      (desktop pet, saying something out loud: js/ui/voice.js)
 *                the mouth opens and closes with its voice. This is the only
 *                thing that moves the mouth: otherwise it stays a still ω.
 *   listening    (desktop pet, once you've said "Hey Jell-E": js/ui/ears.js)
 *                all ears: eyes open and on you, head tilted, no giggling
 *                or peeking around, and little nods as you talk
 *   busy         (desktop pet, a piece of it is out doing a task: js/sim/buds.js)
 *                eyes narrowed, concentrating, watching the piece; no giggles
 *                or peeking. It cheers when the piece comes home.
 *   morphed      (desktop pet, turned into a shape: js/sim/morph.js) it cheers
 *                as it changes, and the face moves to where the shape has
 *                room for it, shrinking if it has to
 *   music        (desktop pet, dancing or singing along: js/sim/dance.js,
 *                js/sim/sing.js) the music says how it looks (`music`): its
 *                eyes (open, squeezed shut, or calmly closed ‿ ‿ when it's
 *                feeling a slow song), where it looks as it nods and sways,
 *                and, singing, the shape of its mouth for each vowel. Its
 *                voice still moves the mouth when it talks. Turning a
 *                somersault, its face goes right round with it (`roll`).
 *
 * Looking
 *   The face looks the way the blob is travelling: it slides that way and the
 *   features shift a little further, which reads as the head turning. Open
 *   eyes also aim their pupils that way, and the face leans into the motion.
 *   It turns quickly toward a new direction and drifts back slowly after a stop.
 *   At rest with the cursor a little way off (the desktop pet), it watches the cursor.
 */
(function (J) {
  'use strict';

  const { clamp, rand, approach } = J.math;

  class Face {
    constructor(cfg, creatureCfg) {
      this.cfg = cfg;
      this.baseScale = cfg.scale * creatureCfg.thickness;
      this.scale = this.baseScale; // world units per "face unit" (one blob radius; it shrinks with the blob)
      this.squint = 0;         // 0..1, narrowed eyes while busy

      this.x = 0;              // face centre (world units), springs after the blob
      this.y = 0;
      this.vx = 0;
      this.vy = 0;
      this.ready = false;

      this.lookX = 0;          // -1..1, where the face is looking
      this.lookY = 0;
      this.tilt = 0;           // radians, leaning into the motion
      this.roll = 0;           // radians, turned right round on top of that (a somersault: js/sim/dance.js)

      this.eyeOpen = 0;        // 0 = happy ^ ^ arcs, 1 = open eyes
      this.blink = 0;          // 0 = open, 1 = shut
      this.mouthOpen = 0;      // 0 = ω, 1 = wide open
      this.talk = 0;           // 0..1, how loud it's speaking right now (set by js/main.js)
      this.music = null;       // dancing or singing along, how it looks (set by js/main.js; see js/sim/dance.js), or null
      this.listen = false;     // listening to you talk (set by js/main.js)...
      this.hear = 0;           // ...and how loud you are right now, 0..1
      this.lastHear = 0;
      this.nodT = 0;           // seconds until it can nod again
      this.mouthWide = 0;      // -1 narrow .. 1 wide: the open mouth's shape (singing a vowel)
      this.mouthRound = 0;     // 0..1: how round the open mouth is (an "o")
      this.eyeCalm = 0;        // 0: closed eyes are happy ^ ^ arcs; 1: calm ‿ ‿ ones
      this.joy = 0;            // joy marks (springy, may overshoot)
      this.joyVel = 0;
      this.blush = 0.7;
      this.excite = 0;
      this.bounce = 0;         // little hop of the features
      this.bounceVel = 0;

      this.time = 0;
      this.idleTime = 0;
      this.lastPX = null;
      this.lastPY = null;
      this.cheerT = 0;
      this.blinkT = -1;
      this.nextBlink = rand(1.5, 3.5);
      this.giggleT = -1;
      this.nextGiggle = rand(2.5, 5);
      this.peekT = -1;
      this.peekDur = 0;
      this.nextPeek = rand(4, 8);
      this.peekX = 0;
      this.peekY = 0;
    }

    /** The blob was moved by (dx, dy) at once (Creature#shift): the face comes along. */
    shift(dx, dy) {
      this.x += dx;
      this.y += dy;
    }

    /** Click: a big happy cheer. */
    cheer() {
      this.cheerT = 0.9;
      this.bounceVel += 2.2;
      this.joyVel += 6;
    }

    /** `focus` (desktop pet): a piece of the blob that's out doing a task, { x, y }, or null. */
    update(dt, cr, pointerX, pointerY, focus = null) {
      const c = this.cfg;
      this.time += dt;
      // Turned into a shape (js/sim/morph.js): the face moves to where the
      // shape has room for it, and shrinks if it has to.
      const morph = cr.morph && cr.morph.faceMix > 0 ? cr.morph : null;
      const toShape = morph ? morph.faceMix : 0;
      this.scale = this.baseScale * cr.size * (morph ? 1 + (morph.faceScale - 1) * toShape : 1);
      const busy = !!focus;

      // ---- where is the blob and how fast is it going?
      const n = cr.count;
      let vx = 0, vy = 0;
      for (let i = 0; i < n; i++) {
        vx += cr.vx[i];
        vy += cr.vy[i];
      }
      vx /= n;
      vy /= n;
      const cx = cr.cx;   // visual centre, see Creature#_updateCenter
      const cy = cr.cy;
      const speed = Math.hypot(vx, vy);

      // ---- is the user doing anything?
      if (this.lastPX === null || Math.hypot(pointerX - this.lastPX, pointerY - this.lastPY) > 1e-4) {
        this.idleTime = 0;
      } else {
        this.idleTime += dt;
      }
      this.lastPX = pointerX;
      this.lastPY = pointerY;

      const ex = clamp(speed / c.exciteSpeed, 0, 1);
      this.excite = approach(this.excite, ex, ex > this.excite ? 8 : 2.5, dt);
      const moving = this.excite > 0.25;
      const m = this.music;
      const listening = this.listen && !m; // (dancing, the music says how it looks)
      const idle = !moving && this.idleTime > 1.2 && !m && !listening; // (no giggling or peeking around while dancing or listening)

      // ---- little scripted moments
      this.cheerT = Math.max(0, this.cheerT - dt);

      if (this.giggleT >= 0) {
        this.giggleT += dt;
        if (this.giggleT > 0.75) this.giggleT = -1;
      } else if (idle && !busy && this.cheerT === 0 && this.peekT < 0) {
        this.nextGiggle -= dt;
        if (this.nextGiggle <= 0) {
          this.giggleT = 0;
          this.nextGiggle = rand(4, 8);
          this.bounceVel += 1.4;
          this.joyVel += 4;
        }
      }

      if (this.peekT >= 0) {
        this.peekT += dt;
        if (this.peekT > this.peekDur || !idle || busy) this.peekT = -1;
      } else if (idle && !busy && this.idleTime > 2.5 && this.giggleT < 0 && this.cheerT === 0) {
        this.nextPeek -= dt;
        if (this.nextPeek <= 0) {
          const a = rand(0, Math.PI * 2);
          this.peekT = 0;
          this.peekDur = rand(1.2, 2.2);
          this.peekX = Math.cos(a) * 0.8;
          this.peekY = Math.sin(a) * 0.5;
          this.nextPeek = rand(5, 9);
        }
      }

      // ---- where to look: the way the blob is travelling
      const travel = Math.hypot(cr.svx, cr.svy);   // smoothed body velocity
      let tx = 0, ty = 0;
      if (travel > 1e-4) {
        // sqrt so even slow, gentle moves turn the face noticeably
        const m = Math.sqrt(clamp(travel / c.lookSpeed, 0, 1));
        tx = (cr.svx / travel) * m;
        ty = (cr.svy / travel) * m;
        // A slow drift backwards (the little bounce when it settles after a
        // stop) shouldn't make it suddenly look over its shoulder. Only
        // applies while it's still clearly looking the old way.
        const lookMag = Math.hypot(this.lookX, this.lookY);
        if (travel < c.lookSpeed * 0.6 && lookMag > 0.25 && tx * this.lookX + ty * this.lookY < 0) {
          tx = 0;
          ty = 0;
        }
      }
      // At rest with the cursor off the blob (the desktop pet keeps its
      // distance), it watches the cursor. In the browser the cursor sits on
      // the blob, so this never kicks in there.
      if (!moving) {
        const dx = pointerX - cx;
        const dy = pointerY - cy;
        const dist = Math.hypot(dx, dy);
        const k = clamp((dist - 1.4 * this.scale) / this.scale, 0, 1);
        if (k > 0) {
          tx = (dx / dist) * 0.8 * k;
          ty = (dy / dist) * 0.6 * k;
        }
      }
      // Busy: it keeps an eye on the piece of itself that's doing the work.
      if (busy && !moving) {
        const dx = focus.x - cx;
        const dy = focus.y - cy;
        const dist = Math.hypot(dx, dy);
        if (dist > 1e-3) {
          tx = (dx / dist) * 0.9;
          ty = (dy / dist) * 0.7;
        }
      }
      if (this.peekT >= 0) {
        tx = this.peekX;
        ty = this.peekY;
      }
      // Listening: it looks at you (out of the screen), a touch up.
      if (listening && !moving && !busy) {
        tx = 0;
        ty = 0.15;
      }
      // The music: it looks the way it sways, and nods.
      if (m && m.look > 0 && !(busy && !moving)) {
        tx += (m.lookX - tx) * m.look;
        ty += (m.lookY - ty) * m.look;
      }
      // turn toward a new direction quickly, drift back to the front slowly
      const turning = Math.hypot(tx, ty) > Math.hypot(this.lookX, this.lookY);
      const lookRate = turning ? 10 : 2.5;
      this.lookX = approach(this.lookX, tx, lookRate, dt);
      this.lookY = approach(this.lookY, ty, lookRate, dt);

      // ---- expression
      const giggling = this.giggleT >= 0;
      let eye, joy;
      if (this.cheerT > 0) { eye = 0; joy = 1; }
      else if (moving) { eye = 1; joy = 0; }
      else if (busy) { eye = 1; joy = 0; } // (squinting, below)
      else if (this.peekT >= 0) { eye = 1; joy = 0; }
      else if (listening) { eye = 1; joy = 0; } // (all ears)
      else { eye = 0; joy = idle ? 1 : 0; }
      if (giggling) joy = 1;
      if (m && this.cheerT === 0 && !busy) {
        eye = m.eyes;
        joy = Math.max(joy, m.joy);
      }
      // Only its voice moves the mouth, or singing along when it isn't talking.
      const talking = this.talk > 0.02 || !m;
      const mouth = talking ? this.talk : m.mouth;
      this.mouthWide = approach(this.mouthWide, talking ? 0 : m.wide, 16, dt);
      this.mouthRound = approach(this.mouthRound, talking ? 0 : m.round, 16, dt);
      this.eyeCalm = approach(this.eyeCalm, m && eye === 0 ? m.calm : 0, 10, dt);

      this.eyeOpen = approach(this.eyeOpen, eye, 12, dt);
      this.squint = approach(this.squint, busy && !moving && this.cheerT === 0 ? 1 : m ? m.squint : 0, 8, dt);
      this.mouthOpen = approach(this.mouthOpen, mouth, mouth > 0 ? 30 : 10, dt);
      this.blush = approach(this.blush, this.cheerT > 0 || giggling || (m && m.blush) ? 1 : 0.7, 6, dt);

      // joy marks pop in on a bouncy spring
      this.joyVel += ((joy - this.joy) * 160 - this.joyVel * 12) * dt;
      this.joy = clamp(this.joy + this.joyVel * dt, 0, 1.4);

      // blinking (sometimes a double blink)
      if (this.blinkT >= 0) {
        this.blinkT += dt;
        if (this.blinkT > c.blinkDuration) this.blinkT = -1;
      } else {
        this.nextBlink -= dt;
        if (this.nextBlink <= 0) {
          this.blinkT = 0;
          this.nextBlink = Math.random() < 0.2 ? 0.25 : rand(2, 4.5);
        }
      }
      this.blink = this.blinkT >= 0 ? Math.sin((Math.PI * this.blinkT) / c.blinkDuration) : 0;

      // Listening, it nods along as you talk: a little dip as your voice picks up.
      this.nodT = Math.max(0, this.nodT - dt);
      if (listening && this.nodT === 0 && this.hear > 0.3 && this.hear - this.lastHear > 0.08) {
        this.bounceVel -= 1.1;
        this.nodT = 0.4;
      }
      this.lastHear = this.hear;

      // springy hop of the features
      this.bounceVel += (-this.bounce * 120 - this.bounceVel * 9) * dt;
      this.bounce += this.bounceVel * dt;

      // ---- face position: rides on the blob, slides toward where it looks
      // and, when the blob stretches out, moves up toward the leading head.
      // (Turning a somersault, the face goes round the blob's middle with it.)
      const s = this.scale;
      const toHead = 0.25 * clamp(cr.stretch, 0, 1);
      this.roll = m && m.roll ? m.roll : 0;
      const offX = this.lookX * c.lookShift * s;
      const offY = (this.lookY * c.lookShift + c.offsetY + 0.05 * this.bounce + 0.02 * Math.sin(this.time * 2.2)) * s;
      const rc = Math.cos(this.roll);
      const rs = Math.sin(this.roll);
      let gx = cx + (cr.x[0] - cx) * toHead + offX * rc - offY * rs;
      let gy = cy + (cr.y[0] - cy) * toHead + offX * rs + offY * rc;

      // Keep the whole face on the blob: if an eye or the mouth would end up
      // past the edge (e.g. a thin, stretched blob mid-turn), slide the face
      // back toward the middle until they fit.
      const eyeX = (0.36 + 0.13 * Math.abs(this.lookX)) * s;
      const eyeY = (0.12 + 0.08 * this.lookY) * s;
      const mouthY = (-0.1 + 0.08 * this.lookY) * s;
      const shiftX = 0.13 * this.lookX * s;
      const margin = 0.12 * s;
      for (let i = 0; i < 8; i++) {
        if (cr.contains(gx + shiftX - eyeX, gy + eyeY, margin) &&
            cr.contains(gx + shiftX + eyeX, gy + eyeY, margin) &&
            cr.contains(gx + shiftX, gy + mouthY, margin)) break;
        gx = cx + (gx - cx) * 0.75;
        gy = cy + (gy - cy) * 0.75;
      }
      if (morph) {
        const mx = morph.faceX + this.lookX * 0.5 * c.lookShift * s;
        const my = morph.faceY + (this.lookY * 0.5 * c.lookShift + 0.05 * this.bounce) * s;
        gx += (mx - gx) * toShape;
        gy += (my - gy) * toShape;
      }
      if (!this.ready) {
        this.x = gx;
        this.y = gy;
        this.vx = vx;
        this.vy = vy;
        this.ready = true;
      }
      // Springy, but damped relative to the blob's own velocity, so the face
      // wobbles on the jelly without being left behind when it moves fast.
      this.vx += ((gx - this.x) * 220 - (this.vx - vx) * 18) * dt;
      this.vy += ((gy - this.y) * 220 - (this.vy - vy) * 18) * dt;
      this.x += this.vx * dt;
      this.y += this.vy * dt;

      // lean into the motion
      const lean = (m ? m.tilt : 0) + (listening ? c.listenTilt : 0);
      this.tilt = approach(this.tilt, clamp(-cr.svx * 0.22 + lean, -0.4, 0.4), m ? 12 : 6, dt);
    }
  }

  J.Face = Face;
})(window.JellE = window.JellE || {});
