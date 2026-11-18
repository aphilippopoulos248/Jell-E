/*
 * Draws one frame:
 *   1. background  -> bg texture (mipmapped, so the jelly can sample it blurred)
 *   2. jelly        -> scene texture (HDR when the GPU supports it)
 *   3. bloom        -> chain of smaller and smaller blurred copies of the bright parts
 *   4. composite    -> screen (tone map, vignette, gamma)
 */
(function (J) {
  'use strict';

  const { createProgram, createTarget, destroyTarget, createFullscreenTriangle } = J.gl;
  const S = J.shaders;

  class Renderer {
    constructor(canvas, cfg) {
      this.canvas = canvas;
      this.cfg = cfg;

      const gl = canvas.getContext('webgl2', {
        alpha: false,
        antialias: false,
        depth: false,
        stencil: false,
        premultipliedAlpha: false,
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
      // Size from the canvas's real layout box (it's 100vw x 100vh in CSS),
      // so pixels line up with what's on screen and with pointer.js.
      const dpr = Math.min(window.devicePixelRatio || 1, this.cfg.render.pixelRatioCap) * this.scale;
      const cssW = this.canvas.clientWidth || window.innerWidth;
      const cssH = this.canvas.clientHeight || window.innerHeight;
      const w = Math.max(1, Math.round(cssW * dpr));
      const h = Math.max(1, Math.round(cssH * dpr));
      if (w === this.width && h === this.height) return;

      this.width = w;
      this.height = h;
      this.canvas.width = w;
      this.canvas.height = h;
      this._createTargets();
    }

    _createTargets() {
      const gl = this.gl;
      if (this.targets) {
        destroyTarget(gl, this.targets.bg);
        destroyTarget(gl, this.targets.scene);
        this.targets.bloom.forEach((t) => destroyTarget(gl, t));
      }

      const fmt = this.formats.hdr;
      const bg = createTarget(gl, this.width, this.height, fmt, { mipmaps: true });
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

    /** Packs the creature into uniform arrays and works out its bounding box. */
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

      const drops = this.dropData;
      const dropCount = droplets.pack(drops);
      for (let i = 0; i < dropCount; i++) {
        const x = drops[i * 4], y = drops[i * 4 + 1], r = drops[i * 4 + 2];
        minX = Math.min(minX, x - r); maxX = Math.max(maxX, x + r);
        minY = Math.min(minY, y - r); maxY = Math.max(maxY, y + r);
      }

      // the joy marks pop out past the blob's upper right
      if (face) {
        minX = Math.min(minX, face.x - 0.5 * face.scale);
        maxX = Math.max(maxX, face.x + 1.9 * face.scale);
        maxY = Math.max(maxY, face.y + 1.9 * face.scale);
      }

      const margin = 0.12; // room for the glow and the drop shadow
      return {
        bodyCount,
        bodyK: k,
        lobeCount,
        dropCount,
        bounds: [minX - margin, minY - margin, maxX + margin, maxY + margin],
        zTop: maxR + blend * 0.25 + 0.02, // the gooey blends bulge a little past the radii
      };
    }

    render(time, creature, droplets, face) {
      const gl = this.gl;
      const { bg, scene, bloom } = this.targets;
      const rc = this.cfg.render;
      const P = this.programs;
      gl.disable(gl.BLEND);

      // 1 ---- background
      gl.useProgram(P.background.program);
      gl.uniform2f(P.background.uniforms.uResolution, bg.width, bg.height);
      gl.uniform1f(P.background.uniforms.uTime, time);
      this._draw(bg, P.background);
      this._bindTexture(0, bg.tex);
      gl.generateMipmap(gl.TEXTURE_2D);

      // 2 ---- jelly over the background
      const pack = this._packCreature(creature, droplets, face);
      const U = P.jelly.uniforms;
      gl.useProgram(P.jelly.program);
      gl.uniform2f(U.uResolution, scene.width, scene.height);
      gl.uniform1f(U.uTime, time);
      gl.uniform1i(U.uBackground, 0);
      gl.uniform4fv(U.uBody, this.bodyData);
      gl.uniform1i(U.uBodyCount, pack.bodyCount);
      gl.uniform1f(U.uBodyK, pack.bodyK);
      gl.uniform4fv(U.uLobes, this.lobeData);
      gl.uniform1i(U.uLobeCount, pack.lobeCount);
      gl.uniform4fv(U.uDrops, this.dropData);
      gl.uniform1i(U.uDropCount, pack.dropCount);
      gl.uniform4f(U.uBounds, pack.bounds[0], pack.bounds[1], pack.bounds[2], pack.bounds[3]);
      gl.uniform1f(U.uZTop, pack.zTop);
      if (face) {
        gl.uniform4f(U.uFace, face.x, face.y, face.scale, face.tilt);
        gl.uniform4f(U.uFaceLook, face.lookX, face.lookY, face.eyeOpen, face.blink);
        gl.uniform4f(U.uFaceMood, face.mouthOpen, face.joy, face.blush, face.excite);
      } else {
        gl.uniform4f(U.uFace, 1e3, 1e3, 1, 0); // no face: park it far away
        gl.uniform4f(U.uFaceMood, 0, 0, 0, 0);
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
      this._bindTexture(0, scene.tex);
      this._bindTexture(1, bloom.length ? bloom[0].tex : scene.tex);
      this._draw(null, C);
      gl.activeTexture(gl.TEXTURE0);
    }
  }

  J.Renderer = Renderer;
})(window.JellE = window.JellE || {});
