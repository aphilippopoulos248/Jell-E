/*
 * Draws one frame:
 *   1. background  -> bg texture (mipmapped, so the jelly can sample it blurred)
 *   2. jelly        -> scene texture (HDR when the GPU supports it)
 *   3. bloom        -> chain of smaller and smaller blurred copies of the bright parts
 *   4. composite    -> screen (tone map, vignette, gamma)
 *
 * As a desktop pet (options.pet) the canvas is transparent: only the creature,
 * its glow and its shadow are drawn. There's no wallpaper to refract, so the
 * jelly refracts a patch of the swirl that travels along with it instead.
 * The canvas is also just a small rectangle that moves around with the
 * creature, sized to fit everything it draws (droplets included): a
 * transparent canvas covering the whole screen costs a lot of GPU time to
 * composite every frame, even with nothing drawn on it.
 *
 * While the pet dances (js/sim/dance.js), or shows how it feels
 * (js/sim/feel.js), `dance` squashes, stretches and leans its body as it's
 * drawn, and turns its colour. Zoomed in
 * (js/sim/close-up.js), `closeUp` draws the whole of it bigger, on a canvas
 * that grows with it but keeps the same drawing buffer (_fitCloseUp).
 */
(function (J) {
  'use strict';

  const { createProgram, createTarget, destroyTarget, createFullscreenTriangle } = J.gl;
  const S = J.shaders;

  // Desktop pet
  const PET_PATCH = 1.2;       // size (world units) of the patch of swirl it refracts, centred on the body
  const PET_SWIRL_DRIFT = 0.3; // how far (world units) the swirl may lag behind the creature
  // Extra blur (mip levels) on the swirl the pet refracts. Its silk sheets have
  // crisp edges: in the browser you see them in the background too, but seen
  // only through the jelly they look like a seam, with rainbow fringes from
  // the dispersion. Blurred, they're just soft shading inside the jelly.
  const PET_SWIRL_BLUR = 3;
  const PET_BLOOM_ROOM = 0.08; // room (world units) past the creature's bounds for its bloom to fade out
  const PET_STEP = 64;         // the canvas size goes up and down in steps of this many CSS pixels...
  const PET_SHRINK_DELAY = 0.6; // ...and only shrinks once it has been too big for this long (seconds)
  const PET_SHARPEN = 0.16;    // zoomed in, how hard a stretched picture's edges are sharpened (see the composite shader)

  class Renderer {
    /**
     * options.pet:  draw only the creature on a transparent canvas (desktop pet)
     * options.zoom: world units per window height (the pet draws Jell-E smaller)
     * options.patch: pet: size (world units) of the patch of swirl it refracts
     *
     * render() draws a creature with its droplets and face. A desktop pet's
     * bud (js/sim/buds.js) is drawn the same way, as a creature with no body,
     * just droplets, and no face (bud.scene; see js/render/bud-views.js).
     */
    constructor(canvas, cfg, { pet = false, zoom = 1, patch = PET_PATCH } = {}) {
      this.canvas = canvas;
      this.cfg = cfg;
      this.pet = pet;
      this.zoom = zoom;
      this.patch = patch;
      this.swirl = null;       // pet: where the swirl inside the jelly is centred
      this.lastTime = 0;
      this.view = { x: 0, y: 0 }; // world position of the canvas centre (moves with the pet)
      this.pxPerWorld = 1;     // canvas pixels per world unit
      this.dpr = 1;            // canvas pixels per CSS pixel
      this.cssPerWorld = 1;    // pet: CSS pixels per world unit
      this.cssW = 0;           // pet: the canvas's size in CSS pixels
      this.cssH = 0;
      this.shrinkTimer = 0;    // pet: how long the canvas has been bigger than it needs to be
      this.backdropTex = null; // pet bud: a picture of the desktop under it (see _backdrop)...
      this.backdropImage = null; // ...made from this image
      this.morphTex = null;    // pet: a shape it's turned into (see _morphTexture)...
      this.morphShape = null;  // ...made from this shape
      this.morphBounds = [0, 0, 0, 0];
      // Pet, dancing (js/sim/dance.js) or showing how it feels (js/sim/feel.js;
      // js/main.js sets it every frame, null when it's neither):
      // { warp: { sx, sy, lean, px, py }, tint: { hue, sat, gain, glow } }.
      this.dance = null;
      this.tintData = new Float32Array(9);
      this.warpBounds = [0, 0, 0, 0];
      this.drawnBounds = [0, 0, 0, 0];
      // Pet: a box ([x0, y0, x1, y1], world units) its canvas covers whatever
      // else, or null (js/main.js sets it: the ring of musical droplets,
      // js/sim/dj.js, so the canvas isn't remade as the ring widens).
      this.keep = null;
      // Pet, zoomed in (js/sim/close-up.js; js/main.js sets it every frame,
      // null when it isn't): { x, y, scale }, all of it drawn `scale` times
      // as big around (x, y).
      this.closeUp = null;
      this.closeUpBounds = [0, 0, 0, 0];
      this.closeUpPixels = 0;  // ...and then its canvas's drawing buffer is this many pixels across (0: it isn't)

      const gl = canvas.getContext('webgl2', {
        alpha: pet,
        antialias: false,
        depth: false,
        stencil: false,
        premultipliedAlpha: true,
        powerPreference: 'high-performance',
      });
      if (!gl) throw new Error('This browser or GPU does not support WebGL 2.');
      this.gl = gl;

      this.formats = this._pickFormats();

      this.programs = {
        background: createProgram(gl, S.fullscreenVert, S.background, 'background'),
        jelly: createProgram(gl, S.fullscreenVert, S.jelly, 'jelly'),
        bloomDown: createProgram(gl, S.fullscreenVert, S.bloomDown, 'bloomDown'),
        bloomUp: createProgram(gl, S.fullscreenVert, S.bloomUp, 'bloomUp'),
        composite: createProgram(gl, S.fullscreenVert, S.composite, 'composite'),
      };

      this.triangle = createFullscreenTriangle(gl);
      this.bodyData = new Float32Array(S.MAX_BODY * 4);
      this.lobeData = new Float32Array(S.MAX_LOBES * 4);
      this.dropData = new Float32Array(S.MAX_DROPS * 4);
      this.dropTint = new Float32Array(S.MAX_DROPS * 4); // the droplets' own colours (see _packCreature)
      this.tinted = false;     // ...any?
      this.bodyBound = [0, 0, -1]; // a circle around the body and its lobes (x, y, radius; -1: no body)

      this.width = 0;
      this.height = 0;
      this.scale = 1;          // lowered by main.js if the GPU can't keep up
      this.targets = null;
      this.resize();
    }

    setScale(scale) {
      this.scale = scale;
      this.resize();
    }

    /** Pet: the next frame centres the swirl on the creature at once (it's somewhere new). */
    resetSwirl() {
      this.swirl = null;
    }

    /** Half-float buffers give smooth gradients and real HDR highlights. */
    _pickFormats() {
      const gl = this.gl;
      const ldr = { internalFormat: gl.RGBA8, format: gl.RGBA, type: gl.UNSIGNED_BYTE };
      if (!gl.getExtension('EXT_color_buffer_float')) return { hdr: ldr, isHdr: false };

      const probe = createTarget(gl, 4, 4, { internalFormat: gl.RGBA16F, format: gl.RGBA, type: gl.HALF_FLOAT });
      if (!probe) return { hdr: ldr, isHdr: false };
      destroyTarget(gl, probe);
      return { hdr: { internalFormat: gl.RGBA16F, format: gl.RGBA, type: gl.HALF_FLOAT }, isHdr: true };
    }

    resize() {
      const dpr = Math.min(window.devicePixelRatio || 1, this.cfg.render.pixelRatioCap) * this.scale;
      this.dpr = dpr;
      if (this.pet) {
        // The canvas is fitted around the creature every frame (_fitCanvas);
        // here only the scale changes, so remake the targets at the new one.
        // (Zoomed in, the next frame makes its canvas again, at the new size.)
        this.cssPerWorld = window.innerHeight / this.zoom;
        this.pxPerWorld = this.cssPerWorld * dpr;
        this.closeUpPixels = 0;
        this._setCssSize(this.cssW || 8 * PET_STEP, this.cssH || 8 * PET_STEP, true);
        return;
      }
      // Size from the canvas's real layout box (it's 100vw x 100vh in CSS),
      // so pixels line up with what's on screen and with pointer.js.
      const cssW = this.canvas.clientWidth || window.innerWidth;
      const cssH = this.canvas.clientHeight || window.innerHeight;
      this.pxPerWorld = Math.max(1, Math.round(cssH * dpr)) / this.zoom;
      this._setSize(Math.max(1, Math.round(cssW * dpr)), Math.max(1, Math.round(cssH * dpr)));
    }

    /** Sets the canvas's drawing buffer size and makes render targets to match. */
    _setSize(w, h, force = false) {
      if (!force && w === this.width && h === this.height) return;
      this.width = w;
      this.height = h;
      this.canvas.width = w;
      this.canvas.height = h;
      this._createTargets();
    }

    /** Pet: sets the canvas's on-screen size (CSS pixels). */
    _setCssSize(cssW, cssH, force = false) {
      this.cssW = cssW;
      this.cssH = cssH;
      this.canvas.style.width = cssW + 'px';
      this.canvas.style.height = cssH + 'px';
      this._setSize(Math.max(1, Math.round(cssW * this.dpr)), Math.max(1, Math.round(cssH * this.dpr)), force);
    }

    _createTargets() {
      const gl = this.gl;
      if (this.targets) {
        destroyTarget(gl, this.targets.bg);
        destroyTarget(gl, this.targets.scene);
        this.targets.bloom.forEach((t) => destroyTarget(gl, t));
      }

      const fmt = this.formats.hdr;
      // The pet only needs the bit of background right around the creature,
      // and only ever sees it blurred through the jelly: half resolution is plenty.
      const patch = Math.min(1024, Math.max(64, Math.round((this.patch * this.pxPerWorld) / 2)));
      const bg = this.pet
        ? createTarget(gl, patch, patch, fmt, { mipmaps: true })
        : createTarget(gl, this.width, this.height, fmt, { mipmaps: true });
      const scene = createTarget(gl, this.width, this.height, fmt);

      const bloom = [];
      let bw = this.width >> 1;
      let bh = this.height >> 1;
      for (let i = 0; i < this.cfg.render.bloomLevels && bw >= 8 && bh >= 8; i++) {
        bloom.push(createTarget(gl, bw, bh, fmt));
        bw >>= 1;
        bh >>= 1;
      }
      this.targets = { bg, scene, bloom };
    }

    _draw(target, program) {
      const gl = this.gl;
      gl.bindFramebuffer(gl.FRAMEBUFFER, target ? target.fbo : null);
      gl.viewport(0, 0, target ? target.width : this.width, target ? target.height : this.height);
      gl.useProgram(program.program);
      gl.bindVertexArray(this.triangle);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }

    /**
     * Pet: fit the canvas around everything the creature draws this frame
     * (its bounds already include the droplets, joy marks, glow and shadow;
     * add a little room for the bloom) and move it there.
     *
     * Resizing means new buffers, so the size goes up and down in steps with
     * some headroom: it grows at once when something would be cut off, but
     * only shrinks after it's been too big for a moment. The position is
     * snapped to whole screen pixels, so the picture is never resampled.
     */
    _fitCanvas(bounds, dt) {
      const k = this.cssPerWorld;
      const midX = window.innerWidth / 2;
      const midY = window.innerHeight / 2;
      // What needs drawing, in CSS pixels (y down). Droplets flung off the
      // screen don't need to be drawn, so it stops at the window's edges.
      const x0 = Math.max(midX + (bounds[0] - PET_BLOOM_ROOM) * k, 0);
      const x1 = Math.min(midX + (bounds[2] + PET_BLOOM_ROOM) * k, window.innerWidth);
      const y0 = Math.max(midY - (bounds[3] + PET_BLOOM_ROOM) * k, 0);
      const y1 = Math.min(midY - (bounds[1] - PET_BLOOM_ROOM) * k, window.innerHeight);
      const needW = Math.max(x1 - x0, 0);
      const needH = Math.max(y1 - y0, 0);

      // Grow as soon as anything would be cut off; shrink only once there are
      // more than two steps to spare (so its breathing and wobbling can't make
      // it flip back and forth). Either way, leave half a step or more to spare.
      const fit = (need) => Math.ceil((need + PET_STEP / 2) / PET_STEP) * PET_STEP;
      let w = this.cssW;
      let h = this.cssH;
      if (needW > w || needH > h) {
        w = Math.max(w, fit(needW));
        h = Math.max(h, fit(needH));
        this.shrinkTimer = 0;
      } else if (needW < w - 2 * PET_STEP || needH < h - 2 * PET_STEP) {
        this.shrinkTimer += dt;
        if (this.shrinkTimer > PET_SHRINK_DELAY) {
          w = Math.min(w, fit(needW));
          h = Math.min(h, fit(needH));
          this.shrinkTimer = 0;
        }
      } else {
        this.shrinkTimer = 0;
      }
      if (w !== this.cssW || h !== this.cssH) this._setCssSize(w, h);

      const ratio = window.devicePixelRatio || 1;
      const snap = (v) => Math.round(v * ratio) / ratio;
      const left = snap((x0 + x1) / 2 - w / 2);
      const top = snap((y0 + y1) / 2 - h / 2);
      this.canvas.style.transform = `translate(${left}px, ${top}px)`;
      this.view.x = (left + w / 2 - midX) / k;
      this.view.y = (midY - top - h / 2) / k;
    }

    /**
     * Pet, zoomed in: the canvas is a square around everything it draws, as
     * big as it looks, so it grows and shrinks with it as it zooms, but its
     * drawing buffer stays the same size (`closeUpPixels` across) the whole
     * time. Fitted in steps like _fitCanvas, it would need new buffers every
     * few frames as it grows, and each one is a hitch. And up close it
     * doesn't need every pixel: drawn three times as big, it would be as
     * sharp as usual with a third as many pixels across. So it's drawn sharp
     * while it's small, and no harder on the GPU once it's big. (The buffer
     * is stretched to fit: it's never quite pixel for pixel.)
     */
    _fitCloseUp(bounds, view) {
      const k = this.cssPerWorld;
      const midX = window.innerWidth / 2;
      const midY = window.innerHeight / 2;
      const x0 = Math.max(midX + (bounds[0] - PET_BLOOM_ROOM) * k, 0);
      const x1 = Math.min(midX + (bounds[2] + PET_BLOOM_ROOM) * k, window.innerWidth);
      const y0 = Math.max(midY - (bounds[3] + PET_BLOOM_ROOM) * k, 0);
      const y1 = Math.min(midY - (bounds[1] - PET_BLOOM_ROOM) * k, window.innerHeight);
      const side = Math.max(x1 - x0, y1 - y0, PET_STEP);
      // (once, as it starts zooming: as many pixels across as the screen is high, up to cfg.closeUp.pixels;
      // or, posed, as many as the pose asks for: js/sim/close-up.js. A new size only then.)
      const want = Math.max(PET_STEP, Math.round(Math.min((view && view.pixels) || this.cfg.closeUp.pixels, window.innerHeight * this.dpr)));
      if (this.closeUpPixels !== want) {
        this.closeUpPixels = want;
        this._setSize(this.closeUpPixels, this.closeUpPixels);
      }
      this.cssW = this.cssH = side;
      this.canvas.style.width = side + 'px';
      this.canvas.style.height = side + 'px';
      this.pxPerWorld = (this.closeUpPixels * k) / side; // (drawing-buffer pixels per world unit, this frame)
      const left = (x0 + x1) / 2 - side / 2;
      const top = (y0 + y1) / 2 - side / 2;
      this.canvas.style.transform = `translate(${left}px, ${top}px)`;
      this.view.x = (left + side / 2 - midX) / k;
      this.view.y = (midY - top - side / 2) / k;
    }

    /** Pet: zoomed back out (and settled), the canvas goes back to being fitted around it, pixel for pixel. */
    _endCloseUp() {
      this.closeUpPixels = 0;
      this.pxPerWorld = this.cssPerWorld * this.dpr;
      this.cssW = this.cssH = 0; // (so _fitCanvas makes it just big enough, straight away)
      this.shrinkTimer = 0;
    }

    _bindTexture(unit, tex) {
      const gl = this.gl;
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, tex);
    }

    /**
     * Turns the spine into the spheres the shader blends together: every node
     * plus a Catmull-Rom midpoint between each pair (so the chain is dense and
     * follows a smooth curve).
     *
     * Each sphere also gets a log weight that normalises the exponential
     * soft-min (see bodySdf() in js/shaders/jelly.js). Near the surface next to
     * sphere j, the neighbours add roughly exp(-|ci - cj|^2 / (2 r k)) each, so
     * dividing by that "density" keeps the surface where the radii say it
     * should be, whether the spheres are bunched into a round blob or spread
     * out into a long stretched one.
     */
    _packBody(creature, k) {
      const body = this.bodyData;
      const X = creature.x, Y = creature.y, R = creature.radius;
      const n = Math.min(creature.count, (S.MAX_BODY + 1) >> 1);
      let m = 0;
      const push = (x, y, r) => {
        body[m * 4] = x;
        body[m * 4 + 1] = y;
        body[m * 4 + 2] = r;
        m++;
      };

      for (let i = 0; i < n; i++) {
        push(X[i], Y[i], R[i]);
        if (i < n - 1) {
          const a = Math.max(i - 1, 0), b = i + 1, c = Math.min(i + 2, n - 1);
          push(
            (-X[a] + 9 * X[i] + 9 * X[b] - X[c]) / 16,
            (-Y[a] + 9 * Y[i] + 9 * Y[b] - Y[c]) / 16,
            Math.max((-R[a] + 9 * R[i] + 9 * R[b] - R[c]) / 16, 0.002)
          );
        }
      }

      for (let j = 0; j < m; j++) {
        const xj = body[j * 4], yj = body[j * 4 + 1];
        const inv = 1 / (2 * body[j * 4 + 2] * k);
        let density = 0;
        for (let i = 0; i < m; i++) {
          const dx = body[i * 4] - xj, dy = body[i * 4 + 1] - yj;
          density += Math.exp(-(dx * dx + dy * dy) * inv);
        }
        body[j * 4 + 3] = -Math.log(density);
      }
      return m;
    }

    /**
     * Packs the creature into uniform arrays and works out its bounding
     * boxes: its body's (`body`: with its lobes and face, as it is before
     * dancing squashes it) and its droplets' (`drops`, null if there are
     * none), each with room for the glow and the shadow.
     *
     * `droplets.pack(out)` writes the droplets (vec4s: x, y, radius, blend)
     * and returns how many; if it has `packTints(out, count)`, that writes
     * a colour of its own for each that has one (vec4s: turn of hue,
     * saturation, brightness (0: none), glow).
     */
    _packCreature(creature, droplets, face) {
      const k = this.cfg.creature.softness;
      const bodyCount = this._packBody(creature, k);
      const body = this.bodyData;
      let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity, maxR = 0;

      for (let i = 0; i < bodyCount; i++) {
        const x = body[i * 4], y = body[i * 4 + 1], r = body[i * 4 + 2];
        minX = Math.min(minX, x - r); maxX = Math.max(maxX, x + r);
        minY = Math.min(minY, y - r); maxY = Math.max(maxY, y + r);
        maxR = Math.max(maxR, r);
      }

      const lobes = this.lobeData;
      const lobeCount = Math.min(creature.lobes.length, S.MAX_LOBES);
      const blend = this.cfg.creature.lobeBlend;
      for (let i = 0; i < lobeCount; i++) {
        const L = creature.lobes[i];
        lobes[i * 4] = L.x;
        lobes[i * 4 + 1] = L.y;
        lobes[i * 4 + 2] = L.r;
        lobes[i * 4 + 3] = blend;
        minX = Math.min(minX, L.x - L.r); maxX = Math.max(maxX, L.x + L.r);
        minY = Math.min(minY, L.y - L.r); maxY = Math.max(maxY, L.y + L.r);
        maxR = Math.max(maxR, L.r);
      }

      // a circle around the body and its lobes (the shader skips them for pixels far from it)
      const bound = this.bodyBound;
      if (bodyCount + lobeCount > 0) {
        bound[0] = (minX + maxX) / 2;
        bound[1] = (minY + maxY) / 2;
        bound[2] = Math.hypot(maxX - minX, maxY - minY) / 2;
      } else {
        bound[2] = -1;
      }

      const drops = this.dropData;
      const dropCount = droplets.pack(drops);
      let dMinX = Infinity, dMinY = Infinity, dMaxX = -Infinity, dMaxY = -Infinity;
      for (let i = 0; i < dropCount; i++) {
        const x = drops[i * 4], y = drops[i * 4 + 1], r = drops[i * 4 + 2];
        dMinX = Math.min(dMinX, x - r); dMaxX = Math.max(dMaxX, x + r);
        dMinY = Math.min(dMinY, y - r); dMaxY = Math.max(dMaxY, y + r);
        maxR = Math.max(maxR, r); // (a bud on its own is all droplets)
      }
      // a bud reading, shaped like a magnifying glass (js/sim/buds.js): its ring and handle
      const lens = creature.lens && creature.lens.r > 0 ? creature.lens : null;
      if (lens) {
        const reach = lens.r + lens.tube;
        const hx = lens.x + lens.hx * (lens.r + lens.hlen);
        const hy = lens.y + lens.hy * (lens.r + lens.hlen);
        const hr = lens.hr * 1.15;
        dMinX = Math.min(dMinX, lens.x - reach, hx - hr); dMaxX = Math.max(dMaxX, lens.x + reach, hx + hr);
        dMinY = Math.min(dMinY, lens.y - reach, hy - hr); dMaxY = Math.max(dMaxY, lens.y + reach, hy + hr);
        maxR = Math.max(maxR, lens.tube, hr);
      }
      if (droplets.packTints) {
        this.dropTint.fill(0);
        droplets.packTints(this.dropTint, dropCount);
        this.tinted = true;
      } else if (this.tinted) {
        this.dropTint.fill(0);
        this.tinted = false;
      }

      // the joy marks pop out past the blob's upper right (and its anger mark past its upper left)
      if (face) {
        minX = Math.min(minX, face.x - (face.mark > 0.01 ? 1.7 : 0.5) * face.scale);
        maxX = Math.max(maxX, face.x + 1.9 * face.scale);
        maxY = Math.max(maxY, face.y + 1.9 * face.scale);
      }

      let zTop = maxR + blend * 0.25 + 0.02; // the gooey blends bulge a little past the radii

      // a shape it's turned into (js/sim/morph.js)
      const morph = creature.morph;
      if (morph && morph.mix > 0) {
        const b = morph.bounds(this.morphBounds);
        minX = Math.min(minX, b[0]); maxX = Math.max(maxX, b[2]);
        minY = Math.min(minY, b[1]); maxY = Math.max(maxY, b[3]);
        zTop = Math.max(zTop, morph.height + 0.02);
      }

      const margin = 0.12; // room for the glow and the drop shadow
      return {
        bodyCount,
        bodyK: k,
        lobeCount,
        dropCount,
        body: minX <= maxX ? [minX - margin, minY - margin, maxX + margin, maxY + margin] : null,
        drops: dropCount || lens ? [dMinX - margin, dMinY - margin, dMaxX + margin, dMaxY + margin] : null,
        zTop,
        lens,
      };
    }

    /**
     * The box around all of it as it's drawn: its body (dancing: squashed,
     * stretched and leant by `warp`), its droplets where they are, and the
     * box to keep (`keep`), if there's one.
     */
    _drawnBounds(pack, warp, keep = true) {
      const out = this.drawnBounds;
      out[0] = out[1] = Infinity;
      out[2] = out[3] = -Infinity;
      const add = (b) => {
        if (!b) return;
        out[0] = Math.min(out[0], b[0]);
        out[1] = Math.min(out[1], b[1]);
        out[2] = Math.max(out[2], b[2]);
        out[3] = Math.max(out[3], b[3]);
      };
      add(pack.body && warp ? this._warpBounds(pack.body, warp) : pack.body);
      add(pack.drops);
      if (keep) add(this.keep); // (not posed: its canvas then hugs it, as big as it's drawn: js/sim/close-up.js)
      if (out[0] > out[2]) out[0] = out[1] = out[2] = out[3] = 0; // (nothing at all)
      return out;
    }

    /**
     * The dance's colour as a 3x3 matrix (column by column, for the shader):
     * a turn of `hue` radians about the grey axis, a saturation (1: as it
     * is) and a brightness (`gain`). The identity when there's no tint.
     */
    _tintMatrix(tint) {
      const m = this.tintData;
      const hue = tint ? tint.hue : 0;
      const sat = tint ? tint.sat : 1;
      const gain = tint ? tint.gain : 1;
      // saturation x rotation = sat cos I + sat sin [u]x + (1 - sat cos) u u^T, u = (1, 1, 1) / sqrt(3)
      const a = sat * Math.cos(hue);
      const b = (sat * Math.sin(hue)) / Math.sqrt(3);
      const d = (1 - a) / 3;
      const cross = [[0, -b, b], [b, 0, -b], [-b, b, 0]]; // b [u]x, by rows
      for (let row = 0; row < 3; row++) {
        for (let col = 0; col < 3; col++) m[col * 3 + row] = gain * ((row === col ? a : 0) + cross[row][col] + d);
      }
      return m;
    }

    /** Pet, dancing: `b` ([x0, y0, x1, y1]) as it's drawn, squashed, stretched and leant by `w`. */
    _warpBounds(b, w) {
      const out = this.warpBounds;
      out[0] = out[1] = Infinity;
      out[2] = out[3] = -Infinity;
      for (const x of [b[0], b[2]]) {
        for (const y of [b[1], b[3]]) {
          const wy = w.sy * (y - w.py);
          const wx = w.px + w.sx * (x - w.px) + w.lean * wy;
          out[0] = Math.min(out[0], wx);
          out[2] = Math.max(out[2], wx);
          out[1] = Math.min(out[1], w.py + wy);
          out[3] = Math.max(out[3], w.py + wy);
        }
      }
      return out;
    }

    /** Pet, zoomed in: `b` ([x0, y0, x1, y1]) as it's drawn, `c.scale` times as big around (c.x, c.y). */
    _closeUpBounds(b, c) {
      const out = this.closeUpBounds;
      out[0] = c.x + (b[0] - c.x) * c.scale;
      out[1] = c.y + (b[1] - c.y) * c.scale;
      out[2] = c.x + (b[2] - c.x) * c.scale;
      out[3] = c.y + (b[3] - c.y) * c.scale;
      return out;
    }

    /** Pet: the texture for a shape it's turned into (from js/sim/morph.js), bound to texture unit 2. */
    _morphTexture(shape) {
      const gl = this.gl;
      gl.activeTexture(gl.TEXTURE2);
      if (!this.morphTex) this.morphTex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, this.morphTex);
      if (this.morphShape !== shape) {
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RG16F, shape.grid, shape.grid, 0, gl.RG, gl.FLOAT, shape.data);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        this.morphShape = shape;
      }
      gl.activeTexture(gl.TEXTURE0);
    }

    /**
     * Which part of the swirl the background texture covers, and how the
     * jelly finds a world position in it.
     */
    _backgroundView(dt, creature) {
      if (!this.pet) {
        // the whole window, swirl centred on screen
        const aspect = this.width / this.height;
        return { view: [0, 0, aspect, 1], map: [1 / aspect, 1, 0.5, 0.5], lodBias: 0 };
      }

      // A patch centred on the creature. The swirl in it lags behind a little
      // when the creature moves, so the refraction slides like it's moving
      // through something, and settles again when it stops.
      const cx = creature.cx, cy = creature.cy;
      if (!this.swirl) this.swirl = { x: cx, y: cy };
      const k = 1 - Math.exp(-this.cfg.pet.swirlLag * dt);
      let sx = this.swirl.x + (cx - this.swirl.x) * k;
      let sy = this.swirl.y + (cy - this.swirl.y) * k;
      const lag = Math.hypot(cx - sx, cy - sy);
      if (lag > PET_SWIRL_DRIFT) {
        sx = cx - ((cx - sx) * PET_SWIRL_DRIFT) / lag;
        sy = cy - ((cy - sy) * PET_SWIRL_DRIFT) / lag;
      }
      this.swirl.x = sx;
      this.swirl.y = sy;

      // The frosted blur picks a mip level by texel size. Shift it so the blur
      // is as wide, relative to Jell-E, as in the browser version on this
      // screen (whose texels are 1 / screen height world units). (By the
      // screen's pixels, not the canvas's: zoomed in, those are bigger.)
      const s = this.patch;
      const texel = s / this.targets.bg.height;
      const browserTexel = 1 / (this.cssPerWorld * this.dpr * this.zoom);
      return {
        view: [cx - sx, cy - sy, s, s],
        map: [1 / s, 1 / s, 0.5 - cx / s, 0.5 - cy / s],
        lodBias: Math.log2(browserTexel / texel) + PET_SWIRL_BLUR,
      };
    }

    /**
     * Pet bud: the texture for a picture of the desktop under it
     * ({ image, x0, y0, x1, y1 }: where it is, in world units) and how to
     * look it up, or null while the picture is still loading.
     */
    _backdrop(b) {
      if (!b || !b.image || !b.image.complete || !b.image.naturalWidth) return null;
      const gl = this.gl;
      if (this.backdropImage !== b.image) {
        if (!this.backdropTex) this.backdropTex = gl.createTexture();
        gl.activeTexture(gl.TEXTURE1);
        gl.bindTexture(gl.TEXTURE_2D, this.backdropTex);
        // (sRGB, so it's sampled as linear light like everything else)
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.SRGB8_ALPHA8, gl.RGBA, gl.UNSIGNED_BYTE, b.image);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        gl.generateMipmap(gl.TEXTURE_2D);
        gl.activeTexture(gl.TEXTURE0);
        this.backdropImage = b.image;
      }
      const w = b.x1 - b.x0;
      const h = b.y1 - b.y0;
      const texel = w / b.image.naturalWidth; // world units per pixel of the picture
      return {
        tex: this.backdropTex,
        map: [1 / w, -1 / h, -b.x0 / w, b.y1 / h], // (the picture's top row is v = 0)
        lodBias: Math.log2(1 / this.pxPerWorld / texel),
      };
    }

    /**
     * `extra` (pet bud, see js/render/bud-views.js): { hide, hideCount } the
     * windows in front of the desktop to hide behind (vec4s: min, max, in
     * world units), { backdrop, see } a picture of the desktop under it and
     * how much of it shows through the bud (0..1), { clear } how clear it is
     * (0..1: on a text field, the text shows through it).
     */
    render(time, creature, droplets, face, extra = null) {
      const gl = this.gl;
      const rc = this.cfg.render;
      const P = this.programs;
      const petCfg = this.cfg.pet;
      const dt = Math.min(Math.max(time - this.lastTime, 0), 0.1);
      this.lastTime = time;
      gl.disable(gl.BLEND);
      const hideCount = (extra && extra.hideCount) || 0;

      const pack = this._packCreature(creature, droplets, face);
      const dance = this.dance;
      const closeUp = this.closeUp;
      // (as it's drawn: its body squashed if it's dancing, its droplets where they are)
      const drawn = this._drawnBounds(pack, dance && dance.warp, !(closeUp && closeUp.tight));
      if (this.pet) {
        // (...then zoomed in)
        if (closeUp) {
          this._fitCloseUp(this._closeUpBounds(drawn, closeUp), closeUp); // (may make new targets, as it starts)
        } else {
          if (this.closeUpPixels) this._endCloseUp();
          this._fitCanvas(drawn, dt); // (may make new targets)
        }
      }
      const { bg, scene, bloom } = this.targets;

      // 1 ---- background
      const bgView = this._backgroundView(dt, creature);
      gl.useProgram(P.background.program);
      gl.uniform2f(P.background.uniforms.uResolution, bg.width, bg.height);
      gl.uniform1f(P.background.uniforms.uTime, time);
      gl.uniform4fv(P.background.uniforms.uView, bgView.view);
      this._draw(bg, P.background);
      this._bindTexture(0, bg.tex);
      gl.generateMipmap(gl.TEXTURE_2D);

      // 2 ---- jelly over the background
      const U = P.jelly.uniforms;
      gl.useProgram(P.jelly.program);
      gl.uniform2f(U.uResolution, scene.width, scene.height);
      gl.uniform1f(U.uTime, time);
      gl.uniform3f(U.uView, this.view.x, this.view.y, 1 / this.pxPerWorld);
      gl.uniform1i(U.uBackground, 0);
      gl.uniform4fv(U.uBgMap, bgView.map);
      gl.uniform1f(U.uLodBias, bgView.lodBias);
      if (this.pet) gl.uniform4f(U.uPet, 1, petCfg.opacity, petCfg.shadow, 0);
      else gl.uniform4f(U.uPet, 0, 1, 0, 0);
      gl.uniform4fv(U.uBody, this.bodyData);
      gl.uniform1i(U.uBodyCount, pack.bodyCount);
      gl.uniform1f(U.uBodyK, pack.bodyK);
      gl.uniform4fv(U.uLobes, this.lobeData);
      gl.uniform1i(U.uLobeCount, pack.lobeCount);
      gl.uniform4fv(U.uDrops, this.dropData);
      gl.uniform1i(U.uDropCount, pack.dropCount);
      gl.uniform1f(U.uClear, (extra && extra.clear) || 0);
      const lens = pack.lens;
      if (lens) {
        gl.uniform4f(U.uLens, lens.x, lens.y, lens.r, lens.tube);
        gl.uniform4f(U.uLensHandle, lens.hx, lens.hy, lens.hlen, lens.hr);
        gl.uniform2f(U.uLensMag, lens.mag, lens.glass);
      } else {
        gl.uniform4f(U.uLens, 0, 0, 0, 0);
        gl.uniform4f(U.uLensHandle, 0, 0, 0, 0);
        gl.uniform2f(U.uLensMag, 1, 0);
      }
      gl.uniform4fv(U.uDropTint, this.dropTint);
      gl.uniform3f(U.uBodyBound, this.bodyBound[0], this.bodyBound[1], this.bodyBound[2]);
      gl.uniform4f(U.uBounds, drawn[0], drawn[1], drawn[2], drawn[3]);
      gl.uniform1f(U.uZTop, pack.zTop);
      if (face) {
        gl.uniform4f(U.uFace, face.x, face.y, face.scale, face.tilt + (face.roll || 0));
        gl.uniform4f(U.uFaceLook, face.lookX, face.lookY, face.eyeOpen, face.blink);
        gl.uniform4f(U.uFaceMood, face.mouthOpen, face.joy, face.blush, face.squint);
        gl.uniform4f(U.uFaceShape, face.mouthWide || 0, face.mouthRound || 0, face.eyeCalm || 0, face.mark || 0);
        const tears = face.tears;
        gl.uniform4f(U.uFaceFeel, face.sad || 0, face.shine || 0, face.tremble || 0, face.cross || 0);
        gl.uniform4f(U.uFaceTears, tears ? tears[0] : 0, tears ? tears[1] : 0, tears ? tears[2] : 0, tears ? tears[3] : 0);
        gl.uniform4f(U.uFaceAlarm, face.fear || 0, face.sweat || 0, face.star || 0, face.gloom || 0);
        gl.uniform2f(U.uFaceIck, face.ick || 0, face.tongue || 0);
        gl.uniform4f(U.uFaceEvil, face.evil || 0, face.grin || 0, face.pupil || 0, face.glare || 0);
        gl.uniform2f(U.uFaceCreep, face.creep || 0, face.dead || 0);
        gl.uniform1f(U.uFaceFrown, face.frown || 0);
        gl.uniform1f(U.uFaceShow, face.show === undefined ? 1 : face.show);
      } else {
        gl.uniform4f(U.uFace, 1e3, 1e3, 1, 0); // no face: park it far away
        gl.uniform4f(U.uFaceMood, 0, 0, 0, 0);
        gl.uniform4f(U.uFaceShape, 0, 0, 0, 0);
        gl.uniform4f(U.uFaceFeel, 0, 0, 0, 0);
        gl.uniform4f(U.uFaceTears, 0, 0, 0, 0);
        gl.uniform4f(U.uFaceAlarm, 0, 0, 0, 0);
        gl.uniform2f(U.uFaceIck, 0, 0);
        gl.uniform4f(U.uFaceEvil, 0, 0, 0, 0);
        gl.uniform2f(U.uFaceCreep, 0, 0);
        gl.uniform1f(U.uFaceFrown, 0);
        gl.uniform1f(U.uFaceShow, 1);
      }
      // Zoomed in: drawn bigger around its middle.
      gl.uniform3f(U.uCloseUp, closeUp ? closeUp.x : 0, closeUp ? closeUp.y : 0, closeUp ? closeUp.scale : 1);
      // Dancing: squashed, stretched and leant (the shader gets the way back), and its colour.
      const w = dance && dance.warp;
      if (w) {
        gl.uniform4f(U.uWarp, 1 / w.sx, 0, -w.lean / w.sx, 1 / w.sy);
        gl.uniform2f(U.uWarpPivot, w.px, w.py);
      } else {
        gl.uniform4f(U.uWarp, 1, 0, 0, 1);
        gl.uniform2f(U.uWarpPivot, 0, 0);
      }
      gl.uniformMatrix3fv(U.uTint, false, this._tintMatrix(dance && dance.tint));
      gl.uniform1f(U.uGlow, dance && dance.tint ? dance.tint.glow : 1);
      // ...and evil (js/sim/feel.js): how dark, glitching, which way, its heartbeat
      const evil = dance && dance.evil;
      gl.uniform4f(U.uEvil, evil ? evil[0] : 0, evil ? evil[1] : 0, evil ? evil[2] : 0, evil ? evil[3] : 0);
      if (hideCount) gl.uniform4fv(U.uHide, extra.hide);
      gl.uniform1i(U.uHideCount, hideCount);
      const backdrop = extra && extra.see > 0 ? this._backdrop(extra.backdrop) : null;
      if (backdrop) {
        this._bindTexture(1, backdrop.tex);
        gl.uniform1i(U.uBackdrop, 1);
        gl.uniform4fv(U.uBackdropMap, backdrop.map);
        gl.uniform2f(U.uBackdropMix, extra.see, backdrop.lodBias);
      } else {
        gl.uniform1i(U.uBackdrop, 0); // (unused; just not an empty texture unit)
        gl.uniform2f(U.uBackdropMix, 0, 0);
      }
      const morph = creature.morph;
      if (morph && morph.mix > 0) {
        this._morphTexture(morph.shape);
        gl.uniform1i(U.uMorphTex, 2);
        gl.uniform4f(U.uMorph, morph.x, morph.y, morph.mix, morph.height);
        gl.uniform4fv(U.uMorphMap, morph.map);
        gl.uniform2f(U.uMorphScale, morph.scale, morph.shape.grid);
      } else {
        gl.uniform1i(U.uMorphTex, 0); // (unused, as above)
        gl.uniform4f(U.uMorph, 0, 0, 0, 0);
      }
      this._bindTexture(0, bg.tex);
      this._draw(scene, P.jelly);

      // 3 ---- bloom: downsample chain...
      const D = P.bloomDown;
      gl.useProgram(D.program);
      gl.uniform1i(D.uniforms.uTex, 0);
      gl.uniform1f(D.uniforms.uThreshold, rc.bloomThreshold);
      gl.uniform1f(D.uniforms.uKnee, rc.bloomKnee);
      let source = scene;
      for (let i = 0; i < bloom.length; i++) {
        gl.useProgram(D.program);
        gl.uniform2f(D.uniforms.uTexel, 1 / source.width, 1 / source.height);
        gl.uniform1i(D.uniforms.uPrefilter, i === 0 ? 1 : 0);
        this._bindTexture(0, source.tex);
        this._draw(bloom[i], D);
        source = bloom[i];
      }

      // ...then upsample back, adding each level onto the next larger one
      const Up = P.bloomUp;
      gl.useProgram(Up.program);
      gl.uniform1i(Up.uniforms.uTex, 0);
      gl.uniform1f(Up.uniforms.uRadius, 1.0);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE);
      for (let i = bloom.length - 2; i >= 0; i--) {
        const src = bloom[i + 1];
        gl.useProgram(Up.program);
        gl.uniform2f(Up.uniforms.uTexel, 1 / src.width, 1 / src.height);
        this._bindTexture(0, src.tex);
        this._draw(bloom[i], Up);
      }
      gl.disable(gl.BLEND);

      // 4 ---- composite to the screen
      const C = P.composite;
      gl.useProgram(C.program);
      gl.uniform1i(C.uniforms.uScene, 0);
      gl.uniform1i(C.uniforms.uBloom, 1);
      gl.uniform1f(C.uniforms.uBloomStrength, bloom.length ? rc.bloomStrength / bloom.length : 0);
      gl.uniform1f(C.uniforms.uExposure, rc.exposure);
      gl.uniform1f(C.uniforms.uTime, time);
      gl.uniform1f(C.uniforms.uPet, this.pet ? 1 : 0);
      // (zoomed in: sharpened by as much as its picture is stretched to fill its canvas, fully from a quarter bigger)
      const stretch = this.closeUpPixels ? (this.cssW * (window.devicePixelRatio || 1)) / this.closeUpPixels : 1;
      gl.uniform3f(C.uniforms.uSharpen, 1 / scene.width, 1 / scene.height, PET_SHARPEN * Math.min(Math.max((stretch - 1) / 0.25, 0), 1));
      gl.uniform2f(C.uniforms.uResolution, this.width, this.height);
      gl.uniform3f(C.uniforms.uView, this.view.x, this.view.y, 1 / this.pxPerWorld);
      if (hideCount) gl.uniform4fv(C.uniforms.uHide, extra.hide);
      gl.uniform1i(C.uniforms.uHideCount, hideCount);
      this._bindTexture(0, scene.tex);
      this._bindTexture(1, bloom.length ? bloom[0].tex : scene.tex);
      this._draw(null, C);
      gl.activeTexture(gl.TEXTURE0);
    }
  }

  J.Renderer = Renderer;
})(window.JellE = window.JellE || {});
