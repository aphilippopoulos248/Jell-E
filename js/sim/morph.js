/*
 * Changing shape (desktop pet): Jell-E squishes into a shape for a moment
 * (a heart, a star, a cat...) and then wobbles back into its usual blob.
 *
 * Claude draws the shape as SVG path data (the Morph tool, desktop/morph.js).
 * make() fills it in on a canvas and turns it into what the shader needs: a
 * small texture holding, around the shape,
 *   - the distance to its outline (negative inside), for its silhouette, and
 *   - how puffed up it is: the shape is inflated like a balloon, by solving
 *     Poisson's equation inside it. That bulges smoothly in the middle and
 *     rounds off at the edges, whatever the shape, with no creases (the
 *     mirror-like highlights would show every crease), and thin parts stay low.
 * The shader (morphSdf() in js/shaders/jelly.js) blends from Jell-E's own
 * shape over to this one and back, so it changes shape like liquid.
 *
 * The change is a bouncy spring that overshoots a little. When it gets there
 * (and whenever it's poked) the shape squashes and stretches like jelly, and
 * meanwhile it goes wherever Jell-E goes. The face moves to where the shape
 * has most room (or where Claude put it), shrinking if it has to.
 */
(function (J) {
  'use strict';

  const GRID = 128;       // the shape's texture is GRID x GRID texels...
  const FINE = 4;         // ...worked out from a drawing FINE times finer each way
  const PROBE = 256;      // canvas size (px) for a first look at the drawing...
  const PROBE_AREA = [-50, 150]; // ...which covers this much (in the 100 x 100 box's units), in case it spills out
  const INF = 1e20;

  // Where the face needs jelly around it, and how much: its middle, both eyes
  // and the mouth, as [x, y, room] in face units (with some to spare for when
  // it looks around; see faceInk() in js/shaders/jelly.js). The face is wider
  // than it's tall, so this finds it a spot where it fits that way round.
  const FACE_SPOTS = [
    [0, 0, 0.3],
    [-0.36, 0.12, 0.2], [0.36, 0.12, 0.2],
    [0, -0.1, 0.2],
    [-0.18, -0.02, 0.14], [0.18, -0.02, 0.14],
  ];

  const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
  const smoothstep = (a, b, v) => {
    const t = clamp((v - a) / (b - a), 0, 1);
    return t * t * (3 - 2 * t);
  };

  class Morph {
    /** `faceUnit`: the face's usual size (world units per face unit; see js/sim/face.js). */
    constructor(cfg, faceUnit) {
      this.cfg = cfg;
      this.faceUnit = faceUnit;
      this.shape = null;     // what it's turning into (from make())
      this.pending = null;   // { shape, seconds }: next, once it's back to a blob
      this.state = 'off';    // 'off', 'on' (turning into the shape and holding it) or 'out' (going back)
      this.timer = 0;        // seconds left to hold the shape
      this.amount = 0;       // 0 = Jell-E, 1 = the shape (a spring: it overshoots a little)
      this.vel = 0;
      this.wobble = 0;       // squash (> 0: wider) and stretch (< 0: taller)...
      this.wobbleVel = 0;    // ...also a spring
      this.reformed = true;  // has it told onBlob it's going back?
      this.time = 0;
      this.canvas = null;

      // What the renderer, the face and the creature read (set by update()):
      this.x = 0;            // where the shape's centre is (world units)
      this.y = 0;
      this.vx = 0;
      this.vy = 0;
      this.sx = 1;           // world units per shape unit, across and up (it squashes and stretches)
      this.sy = 1;
      this.mix = 0;          // how far to blend over to the shape (0..1)
      this.scale = 1;        // texture distances -> world units
      this.height = 0;       // how high it puffs up (world units)
      this.map = new Float32Array(4); // world position - centre -> texture uv: uv = d * map.xy + map.zw
      this.faceMix = 0;      // how far the face has moved over to the shape's...
      this.faceX = 0;        // ...spot for it (world units)
      this.faceY = 0;
      this.faceScale = 1;    // ...and how big it is there (1 = as usual)

      this.onShape = null;   // called as it starts turning into a shape
      this.onBlob = null;    // called as it turns back into a blob
    }

    /** True while it's (mostly) the shape rather than Jell-E: clicks and the face go by the shape. */
    get solid() {
      return this.mix >= 0.5;
    }

    /** True while it's changing or wobbling (so it needs the full frame rate). */
    busy() {
      return this.state === 'out' || Math.abs(this.vel) > 0.02 || Math.abs(this.wobbleVel) > 0.02;
    }

    /**
     * Turns Claude's drawing into a shape for start(). The drawing:
     * { paths, holes, face }, SVG path data in a 100 x 100 box with y down
     * (see desktop/morph.js). Throws an Error saying what's wrong (for
     * Claude) if there's nothing usable in it.
     */
    make({ paths, holes = [], face = null }) {
      const c = this.cfg;
      const ctx = this._context();

      // ---- a first look: how much is there, and where?
      const [lo, hi] = PROBE_AREA;
      const ps = PROBE / (hi - lo); // canvas px per unit
      const probe = fill(ctx, PROBE, paths, holes, ps, -lo * ps, -lo * ps);
      let area = 0;
      let i0 = Infinity, j0 = Infinity, i1 = -Infinity, j1 = -Infinity;
      for (let j = 0; j < PROBE; j++) {
        for (let i = 0; i < PROBE; i++) {
          const a = probe[(j * PROBE + i) * 4 + 3];
          if (!a) continue;
          area += a / 255;
          if (i < i0) i0 = i;
          if (i > i1) i1 = i;
          if (j < j0) j0 = j;
          if (j > j1) j1 = j;
        }
      }
      if (area < 4) {
        throw new Error("That didn't draw anything. Check the path data: it should be closed SVG path data (like \"M 20 80 L 50 20 L 80 80 Z\") inside the 100 by 100 box.");
      }
      area /= ps * ps;
      const u0 = i0 / ps + lo, u1 = (i1 + 1) / ps + lo;
      const v0 = j0 / ps + lo, v1 = (j1 + 1) / ps + lo;
      const across = Math.max(u1 - u0, v1 - v0);

      // ---- how big it is: about as much jelly as a circle `size` across,
      // but never more than `maxSize` wide or tall
      let unit = Math.sqrt((Math.PI * c.size * c.size) / 4 / area); // world units per unit
      unit = Math.min(unit, c.maxSize / across);
      const side = across * unit + 2 * c.margin; // the texture covers this square (world units)
      const texel = side / GRID;

      // ---- the outline: filled in finely, then the distance to it from each
      // pixel (inside and out), averaged down to the texture's texels
      const n = GRID * FINE;
      const s = (n * unit) / side; // canvas px per unit
      const midU = (u0 + u1) / 2, midV = (v0 + v1) / 2;
      const pixels = fill(ctx, n, paths, holes, s, n / 2 - midU * s, n / 2 - midV * s);
      const toIn = new Float64Array(n * n);  // squared distance (px) to the nearest pixel inside...
      const toOut = new Float64Array(n * n); // ...and outside
      for (let k = 0; k < n * n; k++) {
        const inside = pixels[k * 4 + 3] >= 128;
        toIn[k] = inside ? 0 : INF;
        toOut[k] = inside ? INF : 0;
      }
      distanceTransform(toIn, n);
      distanceTransform(toOut, n);

      const dist = new Float32Array(GRID * GRID);
      const px = side / n; // world units per fine pixel
      for (let gy = 0; gy < GRID; gy++) {
        for (let gx = 0; gx < GRID; gx++) {
          let sum = 0;
          for (let b = 0; b < FINE; b++) {
            const row = (n - 1 - gy * FINE - b) * n; // (the canvas's rows run down, the texture's up)
            for (let a = 0; a < FINE; a++) {
              const k = row + gx * FINE + a;
              sum += toIn[k] === 0 ? 0.5 - Math.sqrt(toOut[k]) : Math.sqrt(toIn[k]) - 0.5;
            }
          }
          dist[gy * GRID + gx] = (sum / (FINE * FINE)) * px;
        }
      }

      // ---- its centre (of area) and bounds, in world units from the
      // texture's centre
      let cx = 0, cy = 0, cover = 0;
      let bx0 = Infinity, by0 = Infinity, bx1 = -Infinity, by1 = -Infinity;
      for (let gy = 0; gy < GRID; gy++) {
        for (let gx = 0; gx < GRID; gx++) {
          const d = dist[gy * GRID + gx];
          const w = clamp(0.5 - d / texel, 0, 1);
          if (!w) continue;
          const x = (gx + 0.5) * texel - side / 2;
          const y = (gy + 0.5) * texel - side / 2;
          cx += x * w;
          cy += y * w;
          cover += w;
          if (d < 0) {
            bx0 = Math.min(bx0, x - texel); bx1 = Math.max(bx1, x + texel);
            by0 = Math.min(by0, y - texel); by1 = Math.max(by1, y + texel);
          }
        }
      }
      if (cover < 8 || bx0 > bx1) {
        throw new Error('That shape is too thin to make out of jelly. Draw a bold, filled silhouette.');
      }
      cx /= cover;
      cy /= cover;

      // ---- how puffed up it is
      const { puff, top } = inflate(dist, texel, (across * unit) / texel);
      const height = Math.min(2 * Math.sqrt(top), c.height); // (2 sqrt: a circle puffs up into a dome)
      const data = new Float32Array(GRID * GRID * 2);
      for (let k = 0; k < GRID * GRID; k++) {
        data[k * 2] = dist[k];
        data[k * 2 + 1] = puff[k] / top;
      }

      // ---- where the face goes: where Claude said, if it fits there well
      // enough; or else where it fits biggest (it shrinks to fit), nearest
      // the middle of the roomiest part, so a symmetric shape gets a centred face
      const depthAt = (x, y) => -bilinear(dist, (x + side / 2) / texel - 0.5, (y + side / 2) / texel - 0.5);
      const fit = (x, y) => faceFit(depthAt, x, y, this.faceUnit);
      let best = 0;
      let mx = 0, my = 0, mw = 0;
      for (let k = 0; k < GRID * GRID; k++) best = Math.max(best, -dist[k]);
      for (let k = 0; k < GRID * GRID; k++) {
        const w = -dist[k] - 0.85 * best;
        if (w <= 0) continue;
        mx += ((k % GRID) + 0.5) * w;
        my += (Math.floor(k / GRID) + 0.5) * w;
        mw += w;
      }
      mx = (mx / mw) * texel - side / 2;
      my = (my / mw) * texel - side / 2 + 0.1 * this.faceUnit; // (faces sit a little high)

      const spots = []; // [x, y, how big the face can be there]
      let biggest = 0;
      for (let gy = 1; gy < GRID; gy += 2) {
        for (let gx = 1; gx < GRID; gx += 2) {
          if (dist[gy * GRID + gx] > -0.05 * this.faceUnit) continue;
          const x = (gx + 0.5) * texel - side / 2;
          const y = (gy + 0.5) * texel - side / 2;
          const size = fit(x, y);
          spots.push([x, y, size]);
          biggest = Math.max(biggest, size);
        }
      }
      let fx = mx, fy = my, size = 0, closest = Infinity;
      for (const [x, y, s] of spots) {
        const d = (x - mx) ** 2 + (y - my) ** 2;
        if (s >= 0.95 * biggest && d < closest) {
          closest = d;
          fx = x;
          fy = y;
          size = s;
        }
      }
      if (face) {
        const x = (face.x - midU) * unit;
        const y = (midV - face.y) * unit;
        const s = fit(x, y);
        if (s >= 0.4 * biggest) {
          fx = x;
          fy = y;
          size = s;
        }
      }

      return {
        data,              // the texture: [distance to the outline (world units), puff 0..1] per texel
        dist,              // just the distances, for contains()
        grid: GRID,
        side,
        texel,
        x0: -side / 2 - cx, // the texture's bottom-left corner, from the shape's centre
        y0: -side / 2 - cy,
        bounds: [bx0 - cx, by0 - cy, bx1 - cx, by1 - cy],
        height,
        faceX: fx - cx,
        faceY: fy - cy,
        faceScale: clamp(size / this.faceUnit, 0.25, 1),
      };
    }

    /** Turns into `shape` (from make()) and holds it for `seconds`, then turns back. */
    start(shape, seconds) {
      if (this.state === 'off') {
        this._begin(shape, seconds);
      } else {
        // Already changing shape: back to a blob first, then into this one.
        this.pending = { shape, seconds };
        this.state = 'out';
      }
    }

    /** Back to being Jell-E now. */
    stop() {
      this.pending = null;
      if (this.state === 'on') this.state = 'out';
    }

    /** Jell-E was moved by (dx, dy) at once (Creature#shift): the shape comes along. */
    shift(dx, dy) {
      this.x += dx;
      this.y += dy;
    }

    /** A jiggle (clicks, talking...: see Creature#poke). */
    poke(strength = 1) {
      if (this.state === 'off') return;
      this.wobbleVel += (Math.random() < 0.5 ? -1 : 1) * 1.4 * strength;
    }

    _begin(shape, seconds) {
      this.shape = shape;
      this.state = 'on';
      this.timer = seconds;
      this.reformed = false;
      this.wobbleVel += 1.3; // it lands with a squash
      if (this.onShape) this.onShape();
    }

    update(dt, cr) {
      const c = this.cfg;
      this.time += dt;

      // ---- turning into the shape, holding it, turning back
      if (this.state === 'on') {
        this.timer -= dt;
        if (this.timer <= 0) this.state = 'out';
      }
      const target = this.state === 'on' ? 1 : 0;
      this.vel += ((target - this.amount) * c.stiffness - this.vel * c.damping) * dt;
      this.amount = clamp(this.amount + this.vel * dt, -0.3, 1.3);
      if (this.state === 'out') {
        if (!this.reformed && this.amount < 0.4) {
          this.reformed = true;
          if (this.onBlob) this.onBlob();
        }
        if (Math.abs(this.amount) < 0.01 && Math.abs(this.vel) < 0.3) {
          this.state = 'off';
          this.amount = 0;
          this.vel = 0;
          this.wobble = 0;
          this.wobbleVel = 0;
          if (this.pending) {
            const next = this.pending;
            this.pending = null;
            this._begin(next.shape, next.seconds);
          }
        }
      }

      // ---- squash and stretch
      this.wobbleVel += (-this.wobble * c.wobbleStiffness - this.wobbleVel * c.wobbleDamping) * dt;
      this.wobble = clamp(this.wobble + this.wobbleVel * dt, -0.3, 0.3);

      // ---- it goes where Jell-E goes, just a little behind
      if (this.state === 'off') {
        this.x = cr.cx;
        this.y = cr.cy;
        this.vx = this.vy = 0;
      } else {
        this.vx += ((cr.cx - this.x) * 180 - this.vx * 22) * dt;
        this.vy += ((cr.cy - this.y) * 180 - this.vy * 22) * dt;
        this.x += this.vx * dt;
        this.y += this.vy * dt;
      }

      // ---- what the renderer and the face need
      const s = this.shape;
      // (Overshooting, the shape swells a little rather than blending past it:
      // that would push it away from Jell-E's own shape and dent it.)
      this.mix = s ? clamp(this.amount, 0, 1) : 0;
      if (!s) return;
      const size = cr.size * (1 + 0.6 * Math.max(this.amount - 1, 0));
      const a = this.wobble + c.breathe * Math.sin(this.time * 2.2);
      this.sx = size * (1 + a); // (wider and flatter, or taller and thinner: same area)
      this.sy = size / (1 + a);
      this.scale = size;
      this.height = s.height * size;
      this.map[0] = 1 / (this.sx * s.side);
      this.map[1] = 1 / (this.sy * s.side);
      this.map[2] = -s.x0 / s.side;
      this.map[3] = -s.y0 / s.side;
      this.faceMix = smoothstep(0, 1, this.amount);
      this.faceX = this.x + s.faceX * this.sx;
      this.faceY = this.y + s.faceY * this.sy;
      this.faceScale = s.faceScale;
    }

    /** The shape's bounding box right now, [x0, y0, x1, y1] in world units. */
    bounds(out = [0, 0, 0, 0]) {
      const b = this.shape.bounds;
      out[0] = this.x + b[0] * this.sx;
      out[1] = this.y + b[1] * this.sy;
      out[2] = this.x + b[2] * this.sx;
      out[3] = this.y + b[3] * this.sy;
      return out;
    }

    /** Is (px, py) at least `margin` inside the shape? (Only while it's solid.) */
    contains(px, py, margin = 0) {
      const s = this.shape;
      if (!s || !this.solid) return false;
      const gx = ((px - this.x) / this.sx - s.x0) / s.texel - 0.5;
      const gy = ((py - this.y) / this.sy - s.y0) / s.texel - 0.5;
      if (gx < 0 || gy < 0 || gx > GRID - 1 || gy > GRID - 1) return false;
      return bilinear(s.dist, gx, gy) * this.scale < -margin;
    }

    _context() {
      if (!this.canvas) this.canvas = document.createElement('canvas');
      return this.canvas.getContext('2d', { willReadFrequently: true });
    }
  }

  /**
   * Fills in the drawing on an n x n canvas (`scale` px per unit, shifted by
   * ox, oy px) and returns its pixels. Every path is filled and they're
   * joined; then the holes are cut out.
   */
  function fill(ctx, n, paths, holes, scale, ox, oy) {
    const canvas = ctx.canvas;
    if (canvas.width !== n || canvas.height !== n) {
      canvas.width = n;
      canvas.height = n;
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalCompositeOperation = 'source-over';
    ctx.clearRect(0, 0, n, n);
    ctx.setTransform(scale, 0, 0, scale, ox, oy);
    ctx.fillStyle = '#fff';
    for (const d of paths) ctx.fill(new Path2D(d));
    ctx.globalCompositeOperation = 'destination-out';
    for (const d of holes) ctx.fill(new Path2D(d));
    ctx.globalCompositeOperation = 'source-over';
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    return ctx.getImageData(0, 0, n, n).data;
  }

  /**
   * Squared Euclidean distance transform of an n x n grid, in place: each
   * cell starts at 0 (a cell we want the distance to) or INF, and ends up as
   * the squared distance to the nearest 0 cell. Felzenszwalb & Huttenlocher's
   * exact method: a pass down every column, then along every row.
   */
  function distanceTransform(grid, n) {
    const f = new Float64Array(n);
    const d = new Float64Array(n);
    const z = new Float64Array(n + 1);
    const v = new Int32Array(n);
    for (let x = 0; x < n; x++) {
      for (let y = 0; y < n; y++) f[y] = grid[y * n + x];
      transform1d(f, d, v, z, n);
      for (let y = 0; y < n; y++) grid[y * n + x] = d[y];
    }
    for (let y = 0; y < n; y++) {
      const row = y * n;
      for (let x = 0; x < n; x++) f[x] = grid[row + x];
      transform1d(f, d, v, z, n);
      for (let x = 0; x < n; x++) grid[row + x] = d[x];
    }
  }

  /** One row of distanceTransform(): the lower envelope of parabolas rooted at each sample. */
  function transform1d(f, d, v, z, n) {
    let k = 0;
    v[0] = 0;
    z[0] = -INF;
    z[1] = INF;
    for (let q = 1; q < n; q++) {
      let r = v[k];
      let s = (f[q] + q * q - (f[r] + r * r)) / (2 * (q - r));
      while (s <= z[k]) {
        k--;
        r = v[k];
        s = (f[q] + q * q - (f[r] + r * r)) / (2 * (q - r));
      }
      k++;
      v[k] = q;
      z[k] = s;
      z[k + 1] = INF;
    }
    k = 0;
    for (let q = 0; q < n; q++) {
      while (z[k + 1] < q) k++;
      const r = v[k];
      d[q] = (q - r) * (q - r) + f[r];
    }
  }

  /**
   * Inflates the shape like a balloon: solves Poisson's equation
   * (laplacian u = -1) inside it, with u = 0 outside, by successive
   * over-relaxation. A circle comes out as a paraboloid, so 2 sqrt(u) is a
   * dome as high as the circle is wide. It's taken a little past the
   * outline, so it's still puffed up right at the edge (see morphSdf() in
   * js/shaders/jelly.js). `span`: about how many texels across the shape is.
   */
  function inflate(dist, texel, span) {
    const G = GRID;
    const cells = [];
    for (let y = 1; y < G - 1; y++) {
      for (let x = 1; x < G - 1; x++) {
        if (dist[y * G + x] < 0.75 * texel) cells.push(y * G + x);
      }
    }
    const u = new Float64Array(G * G);
    const h2 = texel * texel;
    const omega = 2 / (1 + Math.sin(Math.PI / Math.max(span, 8)));
    const iterations = clamp(Math.ceil(2.5 * span), 60, 400);
    for (let it = 0; it < iterations; it++) {
      for (let k = 0; k < cells.length; k++) {
        const i = cells[k];
        const next = 0.25 * (u[i - 1] + u[i + 1] + u[i - G] + u[i + G] + h2);
        u[i] += omega * (next - u[i]);
      }
    }
    let top = 1e-12;
    for (let k = 0; k < cells.length; k++) top = Math.max(top, u[cells[k]]);
    return { puff: u, top };
  }

  /**
   * How big the face can be (world units per face unit, up to `most`)
   * centred at (x, y), going by `depthAt(x, y)`: how far inside the shape a
   * point is. (A binary search: a smaller face always fits where a bigger one does.)
   */
  function faceFit(depthAt, x, y, most) {
    const fits = (size) => FACE_SPOTS.every(([sx, sy, room]) => depthAt(x + sx * size, y + sy * size) >= room * size);
    if (fits(most)) return most;
    let lo = 0, hi = most;
    for (let i = 0; i < 9; i++) {
      const mid = 0.5 * (lo + hi);
      if (fits(mid)) lo = mid; else hi = mid;
    }
    return lo;
  }

  /** A GRID x GRID grid at fractional texel (gx, gy), clamped to its edges. */
  function bilinear(grid, gx, gy) {
    gx = clamp(gx, 0, GRID - 1.0001);
    gy = clamp(gy, 0, GRID - 1.0001);
    const x = Math.floor(gx), y = Math.floor(gy);
    const fx = gx - x, fy = gy - y;
    const i = y * GRID + x;
    return (grid[i] * (1 - fx) + grid[i + 1] * fx) * (1 - fy) +
           (grid[i + GRID] * (1 - fx) + grid[i + GRID + 1] * fx) * fy;
  }

  J.Morph = Morph;
})(window.JellE = window.JellE || {});
