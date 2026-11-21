/*
 * Buds: the little pieces Jell-E splits off to do things for you (desktop pet;
 * the tasks themselves run in the app, see desktop/tasks.js).
 *
 * Asked to open an app, Jell-E goes over to the app's desktop icon (see
 * js/main.js) and bulges out on the side facing it. The bulge pinches off
 * into a bud that hops onto the icon, splats down on it and covers it,
 * churning away while the app starts. Once
 * the app's window is up, the bud lifts off, flies home and melts back into
 * Jell-E. Several tasks at once: several buds. Jell-E gets a little smaller
 * for each bud that's out, and grows back as they come home.
 *
 * When there's no icon to go to (it's behind a window, or there isn't one),
 * the bud stays at Jell-E's side instead, held out on a gooey stalk, until
 * the job is done.
 *
 * Once it has left Jell-E, a bud on its way to an icon lives on the desktop:
 * windows in front of the desktop hide it (setCovers), so it slips under them
 * on its way. On the icon it's like a glass bead: you see the icon through
 * it, from a picture of the desktop the app takes (target.backdrop; `see`
 * says how much shows).
 *
 * Using the computer (desktop/hands.js), Jell-E does the same for every
 * button it presses (and every spot it clicks, types or scrolls at): it goes
 * over, and a bud hops onto the button, presses it and comes home. Those
 * buds work in apps, in front of their windows (target.onDesktop is false),
 * and show the button through themselves, from a picture of the screen. On a
 * text field (target.clear) a bud turns clear instead, so the text in it
 * shows through. To type (target.typing), the bud sits just after the text
 * and follows it along, hopping on with a little squish for each character
 * as it's typed (follow).
 *
 * Reading a page (target.lens: the part of the screen with the page on it),
 * the bud lands at the start of its first line and turns into a magnifying
 * glass: a ring of jelly with a handle, the page magnified in its glass
 * (js/shaders/jelly.js, uLens). It glides along the lines as if reading
 * them, one after the other down the page, until the reading's done; then
 * it melts back into a drop and flies home (_read).
 *
 * Phases: grow (bulging out) -> fly -> work (on the icon) -> return -> melt,
 *         or  grow -> hold (at Jell-E's side) -> melt.
 *
 * A bud is a core sphere plus three lumps that churn around it (and trail
 * behind it, like a teardrop, when it flies). Near Jell-E it's drawn as part
 * of Jell-E's own body (packNear), so the shader's smooth blend gives the
 * stretchy strand of jelly between them. Further away, each bud is drawn on a
 * small canvas of its own (js/render/bud-views.js; scene), so Jell-E's canvas
 * never has to stretch across the screen.
 */
(function (J) {
  'use strict';

  const { clamp, lerp, smooth, smoothstep } = J.math;
  const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
  const EMPTY = new Float32Array(0);
  const SPHERES = 4; // per bud

  /** How far from Jell-E's centre its edge is, going in direction (dx, dy). */
  function edge(cr, dx, dy) {
    let s = 0;
    while (s < 0.6 && cr.contains(cr.cx + dx * s, cr.cy + dy * s)) s += 0.006;
    return s;
  }

  /** The gap between a bud's lumps and Jell-E's body (negative = overlapping). */
  function gap(cr, b) {
    let d = Infinity;
    for (let i = 0; i < cr.count; i++) d = Math.min(d, Math.hypot(b.x - cr.x[i], b.y - cr.y[i]) - cr.radius[i]);
    for (const L of cr.lobes) d = Math.min(d, Math.hypot(b.x - L.x, b.y - L.y) - L.r);
    return d - b.r * 1.5;
  }

  class Buds {
    constructor(cfg) {
      this.cfg = cfg;
      this.list = [];
      // The windows in front of the desktop (vec4s: min x, min y, max x, max y).
      this.hideData = new Float32Array(J.shaders.MAX_HIDE * 4);
      this.hideCount = 0;
      // Called with the bud: it has landed (start the app) / it starts melting
      // back in / it's home and gone.
      this.onArrive = null;
      this.onMelt = null;
      this.onHome = null;
    }

    /** Where the windows in front of the desktop are: [x0, y0, x1, y1] each, in world units. */
    setCovers(rects) {
      const n = Math.min(rects.length, J.shaders.MAX_HIDE);
      for (let i = 0; i < n; i++) this.hideData.set(rects[i], i * 4);
      this.hideCount = n;
    }

    /**
     * A task starts: send a bud to `target` ({ x, y, size }: the icon's or
     * button's centre and width in world units; `onDesktop`: false for a
     * button in an app, in front of the windows; and maybe `backdrop`, a
     * picture of what's around it: { image, x0, y0, x1, y1 }), or keep it at
     * Jell-E's side if that's null.
     */
    start(id, target, cr) {
      if (this.list.some((b) => b.id === id)) return;
      // Buds that stay close sit at Jell-E's right, further round for each one.
      const close = this.list.filter((b) => !b.target).length;
      this._make(id, target, cr, 0.3 - 0.85 * close);
    }

    _make(id, target, cr, angle) {
      const c = this.cfg;
      const a = angle;
      const b = {
        id,
        onDesktop: !!target && target.onDesktop !== false, // lives on the desktop: hidden behind windows (setCovers)
        press: 0,             // pressing down when its task is done (the button's been pressed), 1 -> 0
        target: target && {
          x: target.x,
          y: target.y,
          // (typing: about as big as the text, and just past its end, not over it)
          r: target.typing
            ? clamp(target.size * c.typeScale, c.typeMin, c.coverMin)
            : clamp(target.size * c.coverScale, c.coverMin, c.coverMax),
          clear: !!target.clear,         // clear jelly, so the text in the field shows through
          typing: !!target.typing,       // following the text as it's typed (follow)
          backdrop: target.backdrop || null,
        },
        lens: target && target.lens ? {
          area: target.lens.area,   // [x0, y0, x1, y1]: the page it reads (world units)
          form: 0,                  // 0 = a drop, 1 = a magnifying glass
          formVel: 0,
          clock: 0,                 // time spent reading
        } : null,
        clear: 0,             // how clear it is (0..1: a text field's)
        phase: 'grow',
        t: 0,                 // time in this phase
        age: 0,
        dirX: Math.cos(a),    // the side of Jell-E it grows out of
        dirY: Math.sin(a),
        x: cr.cx,
        y: cr.cy,
        vx: 0,
        vy: 0,
        r: 0,                 // radius of its core
        rVel: 0,
        spread: 1,            // how far its lumps reach (a springy splat on landing)
        spreadVel: 0,
        fromX: 0,             // where a flight (or the melt) started
        fromY: 0,
        lift: 0,              // its radius when it lifted off the icon
        dur: 0,               // flight time
        arc: 0,               // flight hop height
        done: false,          // the task is over...
        ok: false,            // ...and went well
        seed: Math.random() * 6.28,
        see: 0,               // how much of the desktop picture shows through it (near the icon)
        near: true,           // drawn as part of Jell-E (else on a canvas of its own)
        noView: false,        // set when there's no canvas for it: always drawn with Jell-E
        scene: null,
      };
      b.scene = {
        // What js/render/renderer.js needs to draw a bud on its own: no body,
        // no lumps of Jell-E's, just the bud (as "droplets").
        count: 0,
        x: EMPTY,
        y: EMPTY,
        radius: EMPTY,
        lobes: [],
        cx: 0,
        cy: 0,
        pack: (out) => this._shape(b, out, 0),
      };
      if (b.target && b.target.typing) b.target.x += b.target.r * 1.15; // (just past the end of the text)
      if (b.lens) {
        b.target.r = this.cfg.radius * 0.8;
        const at = this._readAt(b.lens, 0);
        b.target.x = at.x;
        b.target.y = at.y;
      }
      this.list.push(b);
      return b;
    }

    /**
     * Typing: the text the bud `id` is typing has grown, and now ends at
     * (x, y): it hops on to just past it, pressing down as if on a key.
     */
    follow(id, x, y) {
      const b = this.list.find((bud) => bud.id === id);
      if (!b || !b.target) return;
      b.target.x = x + b.target.r * 1.15;
      b.target.y = y;
      if (b.phase === 'work') {
        b.press = 1;
        b.spreadVel += 2.5;
      }
    }

    /** The task is over (the button's been pressed, the app has opened): it presses down, then comes home. */
    finish(id, ok) {
      const b = this.list.find((bud) => bud.id === id);
      if (!b) return;
      b.done = true;
      b.ok = !!ok;
      if (b.phase === 'work') {
        b.press = 1;
        b.spreadVel += 4;
      }
    }

    /** Is anything going on? */
    busy() {
      return this.list.length > 0;
    }

    update(dt, cr) {
      if (dt <= 0) return;
      const c = this.cfg;
      for (const b of this.list) {
        b.t += dt;
        b.age += dt;
        b.press *= Math.exp(-7 * dt);
        const px = b.x;
        const py = b.y;

        switch (b.phase) {
          case 'grow': {
            if (b.target) this._aim(b, cr, b.target.x, b.target.y);
            // From inside Jell-E out to just past its edge, where the goo still holds it.
            const e = smooth(clamp(b.t / c.growTime, 0, 1));
            const R = edge(cr, b.dirX, b.dirY);
            const out = lerp(R * 0.3, R + c.radius * 0.35, e);
            b.x = cr.cx + b.dirX * out;
            b.y = cr.cy + b.dirY * out;
            b.r = c.radius * (0.4 + 0.6 * e);
            if (b.t >= c.growTime) {
              if (b.target) {
                this._fly(b, b.target.x, b.target.y, 'fly');
              } else {
                this._enter(b, 'hold');
                if (this.onArrive) this.onArrive(b);
              }
            }
            break;
          }

          case 'fly': {
            const u = clamp(b.t / b.dur, 0, 1);
            this._flyTo(b, u, b.target.x, b.target.y);
            b.r = c.radius;
            if (u >= 1) {
              this._enter(b, 'work');
              b.spreadVel += 7; // splat!
              b.rVel = 0;
              if (this.onArrive) this.onArrive(b);
            }
            break;
          }

          case 'work': {
            // Spreads out over the icon (overshooting a little), then churns.
            // (It squashes down as it presses the button.) Typing, it hops
            // along after the text as it grows (follow).
            b.rVel += ((b.target.r * (1 - 0.3 * b.press) - b.r) * 150 - b.rVel * 9) * dt;
            b.r += b.rVel * dt;
            if (b.lens) {
              this._read(b, dt, cr);
              break;
            }
            if (b.target.typing) {
              const k = 1 - Math.exp(-60 * dt);
              b.x += (b.target.x - b.x) * k;
              b.y += (b.target.y + 0.004 * b.press - b.y) * k; // (a little hop up with each key)
            } else {
              b.x = b.target.x + 0.0015 * Math.sin(b.age * 5.3);
              b.y = b.target.y + 0.0015 * Math.sin(b.age * 4.1 + 1);
            }
            if (b.done && b.t >= c.minWork) {
              b.lift = b.r;
              b.spreadVel -= 3; // gathers itself up
              this._fly(b, cr.cx, cr.cy, 'return');
            }
            break;
          }

          case 'return': {
            // Home is the edge of Jell-E facing the bud, wherever Jell-E is by now.
            const u = clamp(b.t / b.dur, 0, 1);
            const dx = b.x - cr.cx;
            const dy = b.y - cr.cy;
            const d = Math.hypot(dx, dy) || 1;
            const R = edge(cr, dx / d, dy / d) * 0.85;
            this._flyTo(b, u, cr.cx + (dx / d) * R, cr.cy + (dy / d) * R);
            b.r = lerp(b.lift, c.radius, smooth(clamp(u / 0.3, 0, 1)));
            if (b.lens) this._lensForm(b, 0, dt);
            if (u >= 1) this._melt(b, cr);
            break;
          }

          case 'hold': {
            // Held out at Jell-E's side on a gooey stalk, following it around.
            const R = edge(cr, b.dirX, b.dirY);
            const k = 1 - Math.exp(-14 * dt);
            b.x += (cr.cx + b.dirX * (R + b.r * 1.3) - b.x) * k;
            b.y += (cr.cy + b.dirY * (R + b.r * 1.3) - b.y) * k;
            b.r = c.radius * 0.95;
            if (b.done && b.t >= c.minWork) this._melt(b, cr);
            break;
          }

          case 'melt': {
            // Sinks into Jell-E's middle and dissolves.
            const e = smooth(clamp(b.t / c.meltTime, 0, 1));
            b.x = cr.cx + b.fromX * (1 - 0.7 * e);
            b.y = cr.cy + b.fromY * (1 - 0.7 * e);
            b.r = b.lift * (1 - e);
            break;
          }
        }

        b.vx = (b.x - px) / dt;
        b.vy = (b.y - py) / dt;
        b.spreadVel += ((1 - b.spread) * 90 - b.spreadVel * 7) * dt;
        b.spread = clamp(b.spread + b.spreadVel * dt, 0.5, 2.2);

        // On a text field it turns clear (only there, and until it lifts
        // off: pulling back in, too), so the text always shows through.
        const clearing = b.target && b.target.clear && b.phase === 'work';
        b.clear = clamp(b.clear + ((clearing ? 1 : 0) - b.clear) * (1 - Math.exp(-10 * dt)), 0, 1);

        const attached = b.phase === 'grow' || b.phase === 'hold' || b.phase === 'melt';
        // (clear, or a magnifying glass, it needs a canvas of its own: Jell-E's can't draw it so)
        const lensOut = !!b.lens && b.lens.form > 0.01;
        b.near = b.noView || attached || (!lensOut && b.clear < 0.01 && gap(cr, b) < c.goo + 0.02);

        // Over the icon, the desktop shows through it. (Only there: the
        // picture only covers the desktop around the icon.)
        const bd = b.target && b.target.backdrop;
        if (bd && b.lens) {
          // (reading: the page shows through it while it's over the page)
          const [x0, y0, x1, y1] = b.lens.area;
          const out = Math.hypot(Math.max(x0 - b.x, 0, b.x - x1), Math.max(y0 - b.y, 0, b.y - y1));
          b.see = attached ? 0 : 1 - smoothstep(0, c.lensRadius, out);
        } else if (bd && !attached) {
          const half = Math.min(bd.x1 - bd.x0, bd.y1 - bd.y0) / 2;
          b.see = 1 - smoothstep(0.25 * half, 0.6 * half, Math.hypot(b.x - b.target.x, b.y - b.target.y));
        } else {
          b.see = 0;
        }
        b.scene.cx = b.x;
        b.scene.cy = b.y;
        b.scene.lens = b.lens ? this._lensShape(b) : null;
      }

      // Home: gone.
      for (let i = this.list.length - 1; i >= 0; i--) {
        const b = this.list[i];
        if (b.phase === 'melt' && b.t >= c.meltTime) {
          this.list.splice(i, 1);
          if (this.onHome) this.onHome(b);
        }
      }
    }

    /** How big Jell-E should be (1 = whole), with the buds that are out. */
    bodySize() {
      const c = this.cfg;
      let out = 0;
      for (const b of this.list) {
        if (b.phase === 'grow') out += smooth(clamp(b.t / c.growTime, 0, 1));
        else if (b.phase === 'melt') out += 1 - smooth(clamp(b.t / c.meltTime, 0, 1));
        else out += 1;
      }
      return Math.max(1 - c.shrink * out, c.minBody);
    }

    /** Where Jell-E keeps an eye on: the newest bud that's out, or null. */
    focus() {
      for (let i = this.list.length - 1; i >= 0; i--) {
        const b = this.list[i];
        if (b.phase !== 'grow' && b.phase !== 'melt') return b;
      }
      return null;
    }

    /** Buds drawn on a canvas of their own (see bud.scene). */
    far() {
      return this.list.filter((b) => !b.near);
    }

    /**
     * Writes the buds near Jell-E into `out` from slot `k` on (vec4s: x, y,
     * radius, blend, like Droplets#pack) and returns the next free slot.
     */
    packNear(out, k, limit) {
      for (const b of this.list) {
        if (b.near && k + SPHERES <= limit) k = this._shape(b, out, k);
      }
      return k;
    }

    // ---- internals ---------------------------------------------------------

    /** Points the bud's way out of Jell-E toward (tx, ty). */
    _aim(b, cr, tx, ty) {
      const dx = tx - cr.cx;
      const dy = ty - cr.cy;
      const d = Math.hypot(dx, dy);
      if (d < 1e-4) return;
      b.dirX = dx / d;
      b.dirY = dy / d;
    }

    _enter(b, phase) {
      b.phase = phase;
      b.t = 0;
    }

    _fly(b, tx, ty, phase) {
      const c = this.cfg;
      const d = Math.hypot(tx - b.x, ty - b.y);
      this._enter(b, phase);
      b.fromX = b.x;
      b.fromY = b.y;
      b.dur = clamp(c.flyTime[0] + 0.22 * d, c.flyTime[0], c.flyTime[1]);
      b.arc = Math.min(c.hop, 0.2 * d);
    }

    /** A hop from where the flight started toward (tx, ty), u of the way through. */
    _flyTo(b, u, tx, ty) {
      const e = easeInOut(u);
      b.x = lerp(b.fromX, tx, e);
      b.y = lerp(b.fromY, ty, e) + b.arc * Math.sin(Math.PI * u);
    }

    _melt(b, cr) {
      this._enter(b, 'melt');
      b.fromX = b.x - cr.cx; // (relative to Jell-E, which keeps moving)
      b.fromY = b.y - cr.cy;
      b.lift = b.r;
      if (this.onMelt) this.onMelt(b);
    }

    /** How gooey the bud's joins are: stretchy near Jell-E, just smooth lumps on its own. */
    _goo(b) {
      const goo = this.cfg.goo;
      const own = 0.5 * b.r;
      switch (b.phase) {
        case 'fly': return lerp(goo, own, smooth(clamp(b.t / b.dur / 0.45, 0, 1)));
        case 'return': return lerp(own, goo, smooth(clamp((b.t / b.dur - 0.55) / 0.45, 0, 1)));
        case 'work': return own;
        default: return goo;
      }
    }

    // ---- reading: a magnifying glass ----------------------------------------

    /**
     * Where the glass is, `t` seconds into reading its page: along a line
     * from left to right, then back to the start of the next one a little
     * further down, down the page (and from the top again if it gets to the
     * bottom while it's still reading).
     */
    _readAt(L, t) {
      const c = this.cfg;
      const [x0, y0, x1, y1] = L.area;
      const m = c.lensRadius * 1.1;
      const left = Math.min(x0 + m, (x0 + x1) / 2);
      const right = Math.max(x1 - m * 1.6, left); // (the handle sticks out on the right)
      const top = Math.max(y1 - m, (y0 + y1) / 2);
      const bottom = Math.min(y0 + m * 1.6, top);
      const across = clamp((right - left) / c.lensSpeed, 0.8, c.lensLine);
      const back = c.lensBack;
      const gap = c.lensRadius * c.lensGap;
      const lines = Math.max(1, Math.floor((top - bottom) / gap) + 1);
      const line = across + back;
      const i = Math.floor(t / line) % lines;
      const u = t - Math.floor(t / line) * line;
      const yAt = (j) => top - j * gap;
      if (u < across) {
        // (reading along: steady, easing in and out at the ends, with a little bob)
        const e = smooth(clamp(u / across, 0, 1));
        return { x: lerp(left, right, e), y: yAt(i) + 0.003 * Math.sin(u * 9) };
      }
      // (back to the start of the next line, in a quick sweep)
      const e = smooth(clamp((u - across) / back, 0, 1));
      return { x: lerp(right, left, e), y: lerp(yAt(i), yAt((i + 1) % lines), e) + 0.01 * Math.sin(Math.PI * e) };
    }

    /** Reading (the work phase of a bud with a lens): it turns into a magnifying glass and glides along the lines. */
    _read(b, dt, cr) {
      const c = this.cfg;
      const L = b.lens;
      const closing = b.done && b.t >= c.minWork;
      this._lensForm(b, closing ? 0 : 1, dt);
      b.r += ((b.target.r - b.r) * 12) * dt;
      if (L.form > 0.6 && !closing) L.clock += dt;
      const at = this._readAt(L, L.clock);
      const k = 1 - Math.exp(-14 * dt);
      b.x += (at.x - b.x) * k;
      b.y += (at.y - b.y) * k;
      if (closing && L.form < 0.06) {
        L.form = 0;
        b.lift = b.r;
        b.spreadVel -= 3;
        this._fly(b, cr.cx, cr.cy, 'return');
      }
    }

    /** Springs the lens's form toward `to` (1: a magnifying glass, 0: a drop). */
    _lensForm(b, to, dt) {
      const L = b.lens;
      L.formVel += ((to - L.form) * 160 - L.formVel * 14) * dt;
      L.form = clamp(L.form + L.formVel * dt, 0, 1.15);
    }

    /** The magnifying glass for the shader (uLens), or null while it's a drop. */
    _lensShape(b) {
      const c = this.cfg;
      const f = b.lens.form;
      if (f < 0.01) return null;
      const g = smooth(clamp(f, 0, 1));
      const wobble = 1 + 0.03 * Math.sin(b.age * 5.1);
      return {
        x: b.x,
        y: b.y,
        r: c.lensRadius * (0.25 + 0.75 * f) * wobble,
        tube: lerp(b.r * 0.7, c.lensRadius * c.lensRim, g),
        hx: 0.6,
        hy: -0.8, // (the handle points down to the right)
        hlen: c.lensRadius * c.lensHandle * g,
        hr: c.lensRadius * c.lensRim * 1.15 * g,
        mag: c.lensMag,
        glass: smoothstep(0.55, 1, f),
      };
    }

    /** Writes the bud's spheres into `out` from slot `k` on; returns the next free slot. */
    _shape(b, out, k) {
      // (a magnifying glass is a drop no more: it's uLens, see _lensShape)
      const drop = b.lens ? 1 - smooth(clamp(b.lens.form * 1.25, 0, 1)) : 1;
      if (b.r * drop < 0.002) return k;
      const working = b.phase === 'work' || b.phase === 'hold';
      const blend = Math.max(this._goo(b), 1e-4);
      const pulse = working && !b.lens ? 1 + 0.045 * Math.sin(b.age * 6.5) : 1;
      const rc = b.r * pulse * drop;
      // Moving fast, the lumps trail behind it in a teardrop.
      const speed = Math.hypot(b.vx, b.vy);
      const st = clamp(speed / 2.5, 0, 1);
      const ux = speed > 1e-6 ? b.vx / speed : 0;
      const uy = speed > 1e-6 ? b.vy / speed : 0;

      const put = (x, y, r) => {
        out[k * 4] = x;
        out[k * 4 + 1] = y;
        out[k * 4 + 2] = r;
        out[k * 4 + 3] = blend;
        k++;
      };
      put(b.x, b.y, rc * (1 - 0.12 * st));
      for (let i = 0; i < SPHERES - 1; i++) {
        const spin = (1 + 0.35 * i) * (working ? 2.2 : 1);
        const a = b.seed + i * 2.094 + b.age * spin;
        const off = rc * 0.42 * b.spread * (1 + 0.15 * Math.sin(b.age * 3.1 + i * 1.9));
        const lr = rc * (0.58 + 0.08 * Math.sin(b.age * 4.3 + i * 2.3));
        const tail = rc * (0.5 + 0.45 * i);
        put(
          lerp(b.x + Math.cos(a) * off, b.x - ux * tail, st),
          lerp(b.y + Math.sin(a) * off, b.y - uy * tail, st),
          lerp(lr, rc * (0.85 - 0.18 * i), st)
        );
      }
      return k;
    }
  }

  J.Buds = Buds;
})(window.JellE = window.JellE || {});
