/*
 * The evil desktop's page, its sludge: one layer of it on one screen
 * (desktop/infect.js says which, and what's there):
 *   under   the desktop under its icons: the dark (black, a dull red glow in
 *           the middle of it, like its revenge's board), spreading out from
 *           Jell-E; flesh growing in from the edges, veined; puddles and
 *           runs of sludge, a puddle under some of the icons
 *   over    the desktop over its icons: sludge oozing down over some of them
 *   skin    on top of everything: sludge round the edges of the screen,
 *           drips hanging from the top, on the taskbar (a red film, sludge
 *           pooled along it and over some of its apps' buttons), and on every
 *           app's window: along its top, running down it, following it about
 * (What haunts it besides: the sigil, claw marks, eyes, words, the music:
 * haunt.js, on the same page.)
 *
 * The sludge is what Jell-E's evil body is made of (js/shaders/jelly.js,
 * shadeJelly: "evil"), and shaded to match it: dark, wet, wine-red flesh,
 * nearly black where it's deep, red where it's thin and the light gets into
 * it, strands of red inside it, glistening with little wet glints.
 *
 * It's metaballs: every blob, drip and band adds a soft field into a
 * half-size texture (field pass), and the sludge is where the fields add up
 * past a level, so shapes that meet melt into one another like goo. Then it's
 * lit (shade pass): the field's slope is the surface's. Windows are drawn
 * from the back one to the front one: each first wipes the field where it is
 * (what's behind it can't show on it), then adds its own sludge; the
 * screen's own comes last, over them all. Colours are linear (dark: the
 * display's gamma lifts them a lot).
 *
 * It spreads once (the whole screen drawn each frame for a few seconds),
 * then holds still: only the few drips that hang and drop (`anim`) are drawn
 * again, in their own strips of the screen (the canvas keeps the rest). A
 * window that moves has its sludge go with it at once, without waiting for
 * the next frame: only where its sludge was and where it is now are drawn
 * again (`stale`). The whole of it only when a window comes, goes, changes
 * size or goes in front of another.
 *
 * Its game (Blind Spot: desktop/blindspot.js) has it eat the window you hide
 * in: 'corrupt' says how far eaten each window is (0..1), and its sludge
 * swells, more of it runs down, and more creeps in from its edges, till
 * it's all sludge (`need`: how far eaten a window is before a shape shows). Drawing back
 * (recede) is the spread in reverse, quicker.
 *
 * Everything's in the canvas's pixels (physical px: the app sends physical
 * px), sizes in DIP times `u` (physical px per DIP), so it looks the same
 * on every screen. window.JellEInfect tells haunt.js what's where.
 */
(function () {
  'use strict';

  const RECEDE = 2.2;          // s to draw it all back (desktop/infect.js RECEDE_MS waits a little longer)
  const SPEED = 640;           // DIP/s the dark spreads (under)
  const OTHER_SCREEN = 0.7;    // s later on a screen Jell-E isn't on
  const ANIM_FPS = 30;         // frames a second for the drips, once it's spread
  const K = 2.2;               // a shape's field reaches K x its radius (its edge, where the fields add up to ISO, is at about 1x)
  const FULL_FPS = 30;         // ...and for the whole screen, while it's spreading (or a window's moving)
  const UNDER_PIXELS = 1.7e6;  // the desktop's own layer (under) is drawn with no more pixels than this, and stretched: it's soft and dark, and behind everything
  const WINDOW_GROW = 3.2;     // s a new window's sludge takes to grow over it
  const FORGET_WINDOW = 600;   // s a window that's gone (minimized, perhaps) is remembered: back, its sludge is there already

  const LAYER = new URLSearchParams(location.search).get('layer');
  const bridge = window.jelleInfect;
  const canvas = document.getElementById('sludge');
  const gl = canvas.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false, preserveDrawingBuffer: true });
  const share = (window.JellEInfect = { ready: false, eyes: [], listeners: [] }); // (for haunt.js)

  // ---- shaders --------------------------------------------------------------------

  const FIELD_VS = `#version 300 es
precision highp float;
layout(location = 0) in vec4 a0;
layout(location = 1) in vec4 a1;
layout(location = 2) in vec4 a2;
uniform vec2 uRes;
out vec2 vP;
flat out vec4 v0;
flat out vec4 v1;
flat out vec4 v2;
const float K = ${K.toFixed(2)};
void main() {
  int t = int(a0.x + 0.5);
  vec2 lo;
  vec2 hi;
  if (t == 0) {
    lo = a0.yz - K * a0.w;
    hi = a0.yz + K * a0.w;
  } else if (t == 1) {
    float r = K * max(a0.w, a1.z * a2.x);
    lo = min(a0.yz, a1.xy) - r;
    hi = max(a0.yz, a1.xy) + r;
  } else if (t == 2) {
    float r = K * a0.w;
    if (a0.y < 0.5) { lo = vec2(a1.x, a0.z - r); hi = vec2(a1.y, a0.z + r); }
    else { lo = vec2(a0.z - r, a1.x); hi = vec2(a0.z + r, a1.y); }
  } else {
    lo = a0.yz;
    hi = a1.xy;
  }
  int id = gl_VertexID;
  vec2 c = vec2((id == 1 || id == 2 || id == 4) ? 1.0 : 0.0, (id == 2 || id == 4 || id == 5) ? 1.0 : 0.0);
  vec2 p = mix(lo, hi, c);
  vP = p;
  v0 = a0;
  v1 = a1;
  v2 = a2;
  gl_Position = vec4(p.x / uRes.x * 2.0 - 1.0, 1.0 - p.y / uRes.y * 2.0, 0.0, 1.0);
}`;

  // Each shape's field: 1 in its middle, falling smoothly to 0 at K x its radius.
  //   blob  a0 = (0, x, y, r)
  //   drip  a0 = (1, x, y, r at the top), a1 = (x, y at the end, r at the end, -), a2.x = its drop's size (x r at the end)
  //   band  a0 = (2, 0: along a row / 1: a column, where, thickest), a1 = (from, to, thickness, -),
  //         a2 = (more thickness where the noise says, which noise, how long its lumps are (DIP), -)
  //   wipe  a0 = (3, x, y, -), a1 = (x, y of its far corner, -, -): a window: nothing behind it shows on it
  //   a1.w = strength (all but wipe)
  // (Blended ONE, ONE_MINUS_SRC_ALPHA: a shape adds, with alpha 0; a wipe, alpha 1, clears.)
  const FIELD_FS = `#version 300 es
precision highp float;
in vec2 vP;
flat in vec4 v0;
flat in vec4 v1;
flat in vec4 v2;
uniform sampler2D uNoise;
uniform float uUnit;
uniform float uOut;
out vec4 o;
const float K = ${K.toFixed(2)};
float W(float x) {
  x = clamp(x, 0.0, 1.0);
  float t = 1.0 - x * x;
  return t * t * t;
}
void main() {
  int t = int(v0.x + 0.5);
  if (t == 3) {
    o = vec4(0.0, 0.0, 0.0, 1.0);
    return;
  }
  float f = 0.0;
  if (t == 0) {
    f = W(length(vP - v0.yz) / (K * max(v0.w, 1e-3)));
  } else if (t == 1) {
    vec2 a = v0.yz;
    vec2 pa = vP - a;
    vec2 ba = v1.xy - a;
    float h = clamp(dot(pa, ba) / max(dot(ba, ba), 1e-3), 0.0, 1.0);
    float r = mix(v0.w, v1.z, h);
    f = W(length(pa - ba * h) / (K * max(r, 1e-3)));
    f = max(f, W(length(vP - v1.xy) / (K * max(v1.z * v2.x, 1e-3))));
  } else {
    bool row = v0.y < 0.5;
    float s = row ? vP.x : vP.y;
    float d = row ? abs(vP.y - v0.z) : abs(vP.x - v0.z);
    float len = v2.z * uUnit;
    float n = 0.7 * texture(uNoise, vec2(s / len, v2.y)).r + 0.3 * texture(uNoise, vec2(s / len, v2.y + 0.31)).b;
    float th = v1.z + v2.x * n;
    f = W(d / (K * max(th, 1e-3)));
  }
  o = vec4(f * v1.w * uOut, 0.0, 0.0, 0.0);
}`;

  const SHADE_VS = `#version 300 es
void main() {
  int id = gl_VertexID;
  gl_Position = vec4(id == 1 ? 3.0 : -1.0, id == 2 ? 3.0 : -1.0, 0.0, 1.0);
}`;

  const SHADE_FS = `#version 300 es
precision highp float;
uniform sampler2D uField;
uniform sampler2D uNoise;
uniform vec2 uRes;
uniform float uUnit;
uniform float uIn;        // the field's values are stored x 1/uIn
uniform int uLayer;       // 0 under, 1 over, 2 skin
uniform vec2 uOrigin;     // under: where the dark spreads from (px)
uniform float uFront;     // ...how far it has got (px)
uniform float uEdgeFront; // ...and in from the screen's edges (px)
uniform float uRim;       // ...how much its spreading edge glows (0 once it's spread)
uniform vec4 uWork;       // ...the desktop without the taskbar (x, y, w, h px): the glow is in the middle of it
uniform vec4 uBar;        // skin: the taskbar (x, y, w, h px)
uniform float uFilm;      // ...how red it's gone (0..1)
uniform float uVignette;  // ...the screen's edges darkening (0..1)
uniform float uPix;       // canvas px to a pixel drawn (1, but for the cover: fewer pixels)
uniform int uCover;       // 1: just where the sludge is (share.cover)
out vec4 o;

const float ISO = 0.5;
const vec2 KEY = vec2(-0.5547, -0.8321); // (where the light comes from: up and to the left, like Jell-E's)

// Smooth noise, 0..1: the noise texture laid over D DIP, its four channels
// lumps of four sizes (r: D/4 across, g: D/8, b: D/16, a: D/32). One lookup
// gives all four, so they're shared wherever they can be: this runs for
// every pixel of the screen. (The level of detail is worked out here, from
// how big a pixel is, not left to the GPU: it's used inside an "if", where
// the GPU can't tell.)
vec4 T(vec2 q, float D) { return textureLod(uNoise, q / D, max(log2(256.0 / (D * uUnit)), 0.0)); }

float F(vec2 p) { return texture(uField, vec2(p.x / uRes.x, 1.0 - p.y / uRes.y)).r * uIn; }

float hash(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

float ridge(float x, float sharp) { return pow(1.0 - abs(2.0 * x - 1.0), sharp); }

void main() {
  vec2 p = vec2(gl_FragCoord.x * uPix, uRes.y - gl_FragCoord.y * uPix);
  vec2 q = p / uUnit; // (DIP)
  vec4 n1 = T(q, 240.0); // (lumps 60, 30, 15 and 7.5 DIP across)

  // ---- the sludge: where the fields add up past ISO (wobbled, so nothing's a perfect circle)
  vec2 w = n1.rg - 0.5;
  vec2 pw = p + w * 14.0 * uUnit;
  float v = F(pw);
  float iso = ISO + (n1.b - 0.5) * 0.28;
  float aa = max(fwidth(v), 1e-4) * 0.8;
  float a = smoothstep(iso - aa, iso + aa, v);
  if (uCover == 1) {
    o = vec4(a);
    return;
  }
  float shadow = smoothstep(iso - 0.3, iso, v) * (1.0 - a);
  vec3 goo = vec3(0.0);
  if (a > 0.0) { // (most of the screen has none: nothing to light there)
    float h = clamp((v - iso) / 0.8, 0.0, 1.0);
    float dome = sqrt(h);
    // its surface: rounded (the field's slope), lumpy, never quite flat (slow swells in it, so the
    // light catches it in some places and not others), and slimy, like Jell-E's
    float e = 2.0;
    vec2 gv = vec2(F(pw + vec2(e, 0.0)) - F(pw - vec2(e, 0.0)), F(pw + vec2(0.0, e)) - F(pw - vec2(0.0, e))) / (2.0 * e);
    float tall = (uLayer == 0 ? 8.0 : 15.0) * uUnit; // (puddles on the desktop lie flatter)
    vec2 g = gv * tall * 0.5 / (max(dome, 0.14) * 0.8);
    vec4 l0 = T(q, 272.0); // (g: swells 34 DIP across, b: lumps 17)
    vec4 lx = T(q + vec2(3.0, 0.0), 272.0);
    vec4 ly = T(q + vec2(0.0, 3.0), 272.0);
    g += vec2(lx.b - l0.b, ly.b - l0.b) * 0.67 * (0.3 + 0.7 * dome);
    vec3 n = normalize(vec3(-g, 1.0));
    float ndv = clamp(n.z, 0.0, 1.0);
    float edge = 1.0 - ndv;
    float lit = clamp(dot(n.xy, KEY) * 0.5 + 0.5, 0.0, 1.0);
    vec3 nw = normalize(vec3(n.xy - vec2(lx.g - l0.g, ly.g - l0.g) * 2.4 * dome, n.z));
    // (little wet glints: fine lumps of two sizes, turned so there's no grain to them)
    const mat2 TURN = mat2(0.8, -0.6, 0.6, 0.8);
    vec2 qa = TURN * q;
    vec4 s0 = T(qa, 102.0); // (a: 3.2 DIP across, b: 6.4)
    vec4 sx = T(qa + vec2(0.9, 0.0), 102.0);
    vec4 sy = T(qa + vec2(0.0, 0.9), 102.0);
    vec2 slime = (vec2(sx.a - s0.a, sy.a - s0.a) + 1.3 * vec2(sx.b - s0.b, sy.b - s0.b)) * TURN;
    vec3 ns = normalize(vec3(nw.xy - slime * 0.8, nw.z));
    vec3 H = normalize(normalize(vec3(KEY * 0.9, 1.0)) + vec3(0.0, 0.0, 1.0));
    float facing = smoothstep(0.94, 0.995, dot(nw, H)) * (uLayer == 0 ? 0.6 : 1.0); // (where it's turned to the light: there it glistens)
    float nh = max(dot(ns, H), 0.0);
    float fres = 0.03 + 0.97 * pow(edge, 5.0);
    float thin = pow(1.0 - dome, 2.0);
    // dark flesh, blotchy; strands and membranes of red inside it
    float blotch = 0.6 * n1.g + 0.4 * n1.b;
    vec4 st = T(q + w * 30.0 + 50.0, 240.0);
    float strands = ridge(st.g, 8.0) + 0.6 * ridge(st.b, 10.0);
    goo = mix(vec3(0.0045, 0.0004, 0.001), vec3(0.016, 0.001, 0.0026), blotch);
    goo += vec3(0.034, 0.0012, 0.0042) * strands * dome;
    goo *= (0.55 + 0.6 * lit) * (0.7 + 0.3 * ndv);
    // red where the light gets into it: its thin edges, most on the side away from the light
    goo += vec3(0.052, 0.0012, 0.0045) * thin * (0.45 + 0.75 * (1.0 - lit));
    // wet: a dull sheen on the rims turned to the light, and glints where it faces it
    goo += vec3(0.034, 0.012, 0.014) * fres * lit * lit;
    goo += vec3(1.0, 0.94, 0.93) * facing * (1.25 * pow(nh, 320.0) + 0.018 * pow(nh, 24.0));
  }

  vec3 col;
  float alpha;
  if (uLayer == 0) {
    // ---- the dark, spreading out from Jell-E and in from the edges
    vec4 n2 = T(q, 640.0);         // (lumps 160, 80, 40 and 20 DIP across)
    vec4 n3 = T(q + 77.0, 920.0);  // (230, 115, 57 and 29)
    float d0 = length(p - uOrigin);
    float de = min(min(p.x, uRes.x - p.x), min(p.y, uRes.y - p.y));
    float wob = ((n2.r - 0.5) * 150.0 + (n1.g - 0.5) * 50.0) * uUnit;
    float inside = max(uFront - d0, uEdgeFront - de) + wob;
    float cf = smoothstep(0.0, 4.0 * uUnit, inside);
    // black, a dull red glow in the middle of it (its revenge's board, and the same reds)
    vec2 mid = (p - (uWork.xy + uWork.zw * 0.5)) / (uWork.zw * vec2(0.6, 0.7));
    float rd = length(mid);
    vec3 dark = mix(vec3(0.0116, 0.0003, 0.0010), vec3(0.0040, 0.0, 0.0006), smoothstep(0.0, 0.55, rd)) * (1.0 - smoothstep(0.55, 1.05, rd));
    dark *= 0.8 + 0.4 * n2.r;
    // flesh growing in from the screen's edges, veined; veins reaching on into the dark
    vec2 uv = p / uRes;
    float c = min(min(uv.x, 1.0 - uv.x) * uRes.x / uRes.y, min(uv.y, 1.0 - uv.y));
    float grown = 1.0 - smoothstep(0.02, 0.2, c + (n2.g - 0.5) * 0.16 + (n1.g - 0.5) * 0.05);
    float m = 0.5 * n2.r + 0.3 * n2.b + 0.2 * n1.b;
    vec3 flesh = vec3(0.027, 0.0013, 0.0032) * (0.3 + 1.1 * m);
    vec4 nv = T(q + (n3.gb - 0.5) * 90.0, 800.0); // (its veins: g 100 DIP across, b 50)
    float vein1 = ridge(nv.g, 18.0);
    float vein2 = ridge(nv.b, 26.0);
    float spots = smoothstep(0.3, 0.7, n3.r);
    float reach = max(grown, spots * (1.0 - smoothstep(0.0, 0.42, c)));
    float vein = clamp(vein1 + 0.5 * vein2 * smoothstep(0.4, 0.8, n3.g), 0.0, 1.0) * reach;
    flesh *= 0.3 + 0.7 * smoothstep(0.0, 0.1, c); // (darkest right at the edge)
    vec3 back = mix(dark, flesh, grown * 0.92);
    back = mix(back, vec3(0.085, 0.003, 0.008), vein * 0.75);
    back *= 1.0 - 0.5 * smoothstep(0.82, 1.0, vein1) * reach; // (a dark core in the big ones)
    // its spreading edge, raw and glowing
    float rim = smoothstep(0.0, 4.0 * uUnit, inside) * (1.0 - smoothstep(6.0 * uUnit, 60.0 * uUnit, inside));
    back += vec3(0.25, 0.012, 0.02) * rim * uRim;
    back *= 1.0 - 0.7 * shadow;
    col = mix(back, goo, a);
    alpha = max(cf, a);
  } else if (uLayer == 1) {
    // ---- over the icons: sludge, with a soft shadow round it
    col = goo * a;
    alpha = a + (1.0 - a) * 0.55 * shadow;
    col = col / max(alpha, 1e-4);
  } else {
    // ---- on top: the screen's edges going dark, the taskbar's red film, the sludge
    vec2 uv = p / uRes;
    float corner = length(max(abs(uv - 0.5) * 2.0 - vec2(0.5, 0.4), 0.0));
    float de = min(min(p.x, uRes.x - p.x), min(p.y, uRes.y - p.y)) + (n1.r - 0.5) * 30.0 * uUnit;
    float va = uVignette * max(0.62 * (1.0 - smoothstep(0.0, 64.0 * uUnit, de)), 0.58 * pow(smoothstep(0.0, 0.85, corner), 1.6));
    vec2 bq = p - uBar.xy;
    float inBar = step(0.0, bq.x) * step(bq.x, uBar.z) * step(0.0, bq.y) * step(bq.y, uBar.w);
    float fa = inBar * uFilm * (0.42 + 0.18 * n1.g);
    vec3 base = mix(vec3(0.004, 0.0, 0.0006), vec3(0.036, 0.0015, 0.0035) * (0.6 + 0.8 * n1.r), fa / max(fa + va * (1.0 - fa), 1e-4));
    float ba = 1.0 - (1.0 - fa) * (1.0 - va);
    ba = 1.0 - (1.0 - ba) * (1.0 - 0.55 * shadow);
    base *= 1.0 - shadow * 0.5;
    alpha = a + (1.0 - a) * ba;
    col = (goo * a + base * ba * (1.0 - a)) / max(alpha, 1e-4);
  }

  col = pow(max(col, 0.0), vec3(1.0 / 2.2)) + (hash(p) - 0.5) / 255.0;
  // (a little noise in how see-through it is, where it's neither: a slow fade has no bands in it then)
  alpha = clamp(alpha + (hash(p + 17.0) - 0.5) * 1.6 / 255.0 * step(0.002, alpha) * step(alpha, 0.998), 0.0, 1.0);
  o = vec4(clamp(col, 0.0, 1.0) * alpha, alpha);
}`;

  // ---- small things ----------------------------------------------------------------------

  function rng(seed) {
    let s = (seed >>> 0) || 1;
    return () => {
      s = (s + 0x6d2b79f5) >>> 0;
      let t = s;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  const hashStr = (s) => {
    let h = 2166136261;
    for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
    return h >>> 0;
  };
  const clamp01 = (x) => Math.min(Math.max(x, 0), 1);
  const easeOut = (x) => 1 - Math.pow(1 - clamp01(x), 3);
  const smooth = (x) => {
    x = clamp01(x);
    return x * x * (3 - 2 * x);
  };

  /** 256 x 256 tiling value noise, smoothly interpolated: 4, 8, 16 and 32 lumps across, one size in each channel. */
  function noisePixels() {
    const N = 256;
    const out = new Uint8Array(N * N * 4);
    const random = rng(1234567);
    [4, 8, 16, 32].forEach((cells, ch) => {
      const grid = Array.from({ length: cells * cells }, random);
      const at = (i, j) => grid[((j + cells) % cells) * cells + ((i + cells) % cells)];
      for (let y = 0; y < N; y++) {
        for (let x = 0; x < N; x++) {
          const fx = (x / N) * cells;
          const fy = (y / N) * cells;
          const i = Math.floor(fx);
          const j = Math.floor(fy);
          const uu = fx - i;
          const vv = fy - j;
          const su = uu * uu * uu * (uu * (uu * 6 - 15) + 10);
          const sv = vv * vv * vv * (vv * (vv * 6 - 15) + 10);
          const a = at(i, j) + (at(i + 1, j) - at(i, j)) * su;
          const b = at(i, j + 1) + (at(i + 1, j + 1) - at(i, j + 1)) * su;
          out[(y * N + x) * 4 + ch] = Math.round((a + (b - a) * sv) * 255);
        }
      }
    });
    return out;
  }

  // ---- what to draw ----------------------------------------------------------------------------

  /*
   * A shape: { t: 0 blob | 1 drip | 2 band, ...where and how big (px),
   * start, dur (s: it grows in), anim (a drip that hangs, stretches, and
   * lets a drop fall: { P period s, ph, fall px }) }.
   */
  let cfg = null;        // what the app sent (scaled to the canvas)
  let frame = [];        // the screen's own shapes (make)
  let iconShapes = [];   // (the ones for the desktop's icons: made again when they move)
  let buttonShapes = []; // (the ones for the taskbar's buttons)
  let shapes = [];       // all of those
  let windows = [];      // skin: the windows in front of the desktop, topmost first: { id, x, y, w, h, app, shapes, t0 }
  const known = new Map(); // (windows it has seen: id -> { t0, last, key, shapes }: one that comes back has its sludge already)
  let u = 1;             // px per DIP
  let base = 0;          // Date.now() when the spread started
  let t0 = 0;            // s: when the dark starts spreading on this screen
  let grownBy = 0;       // s: all grown by then
  let recedeAt = 0;      // Date.now() it started drawing back (0: it isn't)
  let fullUntil = 0;     // s: draw everything each frame until then
  let gone = false;

  const now = () => (Date.now() - base) / 1000;

  /** When the dark (under) gets to a point `d` px from where it starts from. */
  const frontTime = (d) => t0 + d / (SPEED * u);

  /** The dark's spreading edge at `t` s (px), and in from the edges. */
  function fronts(t) {
    const tt = Math.max(0, t - t0);
    return {
      front: tt > 0 ? SPEED * u * tt + 140 * u * (1 - Math.exp(-tt * 5)) : -1e5,
      edge: 220 * u * easeOut((t - t0 - 0.3) / 2.6) - (t < t0 + 0.3 ? 1e5 : 0),
    };
  }

  function blob(x, y, r, start, dur, extra) {
    return { t: 0, x, y, r, start, dur, ...extra };
  }
  function drip(x, y, x2, y2, r, r2, bulb, start, dur, extra) {
    return { t: 1, x, y, x2, y2, r, r2, bulb, start, dur, ...extra };
  }
  function band(column, at, from, to, thick, more, row, lumps, start, dur) {
    return { t: 2, column, at, from, to, thick, more, row, lumps, start, dur };
  }

  /** The screen's own sludge. Also says where an eye could open in it (share.eyes: { x, y, r, from } px, s). */
  function make() {
    const R = rng(cfg.seed * 7 + { under: 1, over: 2, skin: 3 }[cfg.layer]);
    const rr = (a, b) => a + R() * (b - a);
    const W = canvas.width;
    const H = canvas.height;
    const list = [];
    const eyes = [];
    const late = cfg.here ? 0 : OTHER_SCREEN;
    let anims = 0;

    if (cfg.layer === 'skin') {
      // the edges: lumpy bands, thick in the corners, the top heaviest
      const d = late;
      list.push(band(false, 0, -80, W + 80, 10 * u, 24 * u, R(), 300, 0.1 + d, 1.5));
      list.push(band(true, 0, -80, H + 80, 6 * u, 15 * u, R(), 360, 0.2 + d, 1.6));
      list.push(band(true, W, -80, H + 80, 6 * u, 15 * u, R(), 360, 0.2 + d, 1.6));
      const bottomBar = cfg.bar && cfg.bar.side === 'bottom';
      list.push(band(false, H, -80, W + 80, (bottomBar ? 2.5 : 4) * u, (bottomBar ? 5 : 10) * u, R(), 320, 0.3 + d, 1.6));
      for (const [x, y] of [[0, 0], [W, 0], [0, H], [W, H]]) {
        const r = rr(50, 76) * u * (y === 0 ? 1 : 0.75);
        const sx = Math.sign(W / 2 - x);
        const sy = Math.sign(H / 2 - y);
        const start = d + rr(0, 0.3);
        list.push(blob(x + sx * 6 * u, y + sy * 6 * u, r, start, 1.8));
        // (an eye can open in the top corners' sludge)
        if (y === 0) eyes.push({ x: x + sx * r * 0.5, y: y + sy * r * 0.47, r: r * 0.5, from: start + 2.2 });
      }
      // (...and in three lumps more: the middle of the top, and of each side)
      for (const [fx, fy] of [[0.5, 0], [0, 0.48], [1, 0.52]]) {
        const r = rr(40, 50) * u;
        const start = d + rr(0.3, 0.8);
        const cx = fx === 0 ? 4 * u : fx === 1 ? W - 4 * u : (fx + rr(-0.06, 0.06)) * W;
        const cy = fy === 0 ? 4 * u : fy * H;
        list.push(blob(cx, cy, r, start, 1.6));
        eyes.push({ x: cx + (fx === 0 ? 0.42 : fx === 1 ? -0.42 : 0) * r, y: cy + (fy === 0 ? 0.4 * r : 0), r: r * 0.5, from: start + 2.2 });
      }
      for (let x = rr(0, 60) * u; x < W; x += rr(40, 100) * u) list.push(blob(x, rr(2, 12) * u, rr(10, 28) * u, d + 0.3 + R() * 0.9, rr(1, 1.6)));
      for (const x of [0, W]) {
        for (let y = rr(20, 120) * u; y < H; y += rr(60, 150) * u) list.push(blob(x + Math.sign(W / 2 - x) * rr(0, 6) * u, y, rr(9, 22) * u, d + 0.4 + R() * 1, rr(1, 1.6)));
        // runs down the sides
        for (let k = 0, n = 2 + Math.floor(R() * 3); k < n; k++) {
          const y = rr(0.04, 0.7) * H;
          const len = rr(60, 260) * u;
          const xx = x + Math.sign(W / 2 - x) * 2 * u;
          list.push(drip(xx, y, xx, y + len, rr(6, 9) * u, rr(3.5, 5) * u, rr(1.3, 1.7), d + 0.8 + R() * 1.5, 1.4 + len / (170 * u)));
        }
      }
      // drips hanging from the top
      for (let k = 0, n = Math.floor(W / (46 * u)); k < n; k++) {
        const x = rr(0, W);
        const pickLen = R();
        const len = (pickLen < 0.55 ? rr(14, 70) : pickLen < 0.86 ? rr(70, 170) : rr(170, 380)) * u;
        const anim = len > 110 * u && anims < 8 ? { P: rr(7, 15), ph: rr(0, 15), fall: Math.min(H * 0.6, rr(160, 460) * u) } : null;
        if (anim) anims++;
        list.push(drip(x, 3 * u, x + rr(-3, 3) * u, 3 * u + len, rr(6.5, 11) * u * (len > 150 * u ? 1.2 : 1), rr(3.6, 5.5) * u, rr(1.4, 1.8),
          d + 0.6 + R() * 1.4, 1.2 + len / (170 * u) + R() * 0.8, { anim }));
      }
      // the taskbar: sludge pooled along it, running down over it, blobs on it
      const bar = cfg.bar;
      if (bar && (bar.side === 'bottom' || bar.side === 'top')) {
        const edge = bar.side === 'bottom' ? bar.y : bar.y + bar.h;
        const down = bar.side === 'bottom' ? 1 : -1;
        list.push(band(false, edge, bar.x - 40, bar.x + bar.w + 40, 3 * u, 8 * u, R(), 260, d + 0.5, 1.6));
        for (let x = bar.x + rr(0, 50) * u; x < bar.x + bar.w; x += rr(45, 110) * u) list.push(blob(x, edge + rr(-2, 3) * u * down, rr(6, 14) * u, d + 0.8 + R() * 1.2, rr(1, 1.6)));
        for (let k = 0, n = Math.floor(bar.w / (75 * u)); k < n; k++) {
          const x = bar.x + rr(0, bar.w);
          const len = rr(0.25, 0.9) * bar.h;
          const anim = R() < 0.25 && anims < 12 ? { P: rr(8, 16), ph: rr(0, 16), fall: bar.h * 0.6 } : null;
          if (anim) anims++;
          list.push(drip(x, edge, x, edge + len * down, rr(4.5, 7) * u, rr(3, 4.2) * u, rr(1.4, 1.7), d + 1 + R() * 1.8, 1.2 + R(), { anim }));
        }
        for (let k = 0; k < 4; k++) list.push(blob(bar.x + rr(0.05, 0.95) * bar.w, bar.y + rr(0.3, 0.75) * bar.h, rr(6, 13) * u, d + 1.2 + R() * 1.5, rr(1, 1.8)));
      } else if (bar) {
        const edge = bar.side === 'left' ? bar.x + bar.w : bar.x;
        list.push(band(true, edge, bar.y - 40, bar.y + bar.h + 40, 3 * u, 8 * u, R(), 260, d + 0.5, 1.6));
        for (let k = 0; k < 4; k++) list.push(blob(bar.x + rr(0.25, 0.75) * bar.w, bar.y + rr(0.05, 0.95) * bar.h, rr(6, 13) * u, d + 1.2 + R() * 1.5, rr(1, 1.8)));
      }
    } else if (cfg.layer === 'under') {
      const o = cfg.origin;
      const at = (x, y) => frontTime(Math.hypot(x - o.x, y - o.y));
      const work = cfg.work;
      // sludge heavy along the top, pooled at the bottom (gravity), clinging to the sides
      list.push(band(false, 0, -80, W + 80, 12 * u, 34 * u, R(), 420, t0 + 0.6, 2.2));
      list.push(band(false, work.y + work.h, -80, W + 80, 18 * u, 40 * u, R(), 700, t0 + 1.0, 2.6));
      list.push(band(true, 0, -80, H + 80, 6 * u, 20 * u, R(), 460, t0 + 0.8, 2.4));
      list.push(band(true, W, -80, H + 80, 6 * u, 20 * u, R(), 460, t0 + 0.8, 2.4));
      // puddles (an eye can open in the big ones)
      for (let k = 0, n = Math.round((W * H) / (u * u * 320 * 320)); k < n; k++) {
        const cx = rr(0, W);
        const cy = rr(0, work.y + work.h);
        const start = at(cx, cy) + rr(0.1, 0.6);
        const big = rr(36, 58) * u;
        list.push(blob(cx, cy, big, start, rr(1.2, 2)));
        if (k % 2 === 0) eyes.push({ x: cx, y: cy, r: big * 0.62, from: start + 2.4 });
        for (let b = 0, m = 1 + Math.floor(R() * 4); b < m; b++) {
          list.push(blob(cx + rr(-70, 70) * u, cy + rr(-46, 46) * u, rr(12, 44) * u, start + (b + 1) * 0.12, rr(1.2, 2)));
        }
      }
      // runs down the wall from the top
      for (let k = 0, n = Math.floor(W / (150 * u)); k < n; k++) {
        const x = rr(0, W);
        const len = rr(140, 650) * u;
        const anim = k < 3 ? { P: rr(12, 20), ph: rr(0, 20), fall: rr(150, 260) * u } : null;
        list.push(drip(x, 0, x + rr(-6, 6) * u, len, rr(6, 11) * u, rr(3, 5.5) * u, rr(1.4, 1.7), Math.min(at(x, 0), t0 + 1.2) + rr(0, 1), 2 + len / (200 * u), { anim }));
      }
    } else {
      // over: nothing but the icons' sludge (iconShapes)
    }
    share.eyes = eyes;
    return list;
  }

  /**
   * The sludge on (over) or under the desktop's icons. Each icon's is its own
   * (by its name), so it stays put. `instantly`: all already there (true), or
   * the names of the ones that are (a Set: the rest grow in).
   */
  function makeIcons(icons, instantly) {
    const t = now();
    const out = [];
    let anims = 0;
    for (const icon of icons || []) {
      const R = rng(hashStr(`${icon.name}|${cfg.layer}`));
      const rr = (a, b) => a + R() * (b - a);
      const s = icon.size;
      const there = instantly === true || (instantly instanceof Set && instantly.has(icon.name));
      const start0 = there ? -1e3 : Math.max(frontTime(Math.hypot(icon.x - cfg.origin.x, icon.y - cfg.origin.y)), t) + rr(0.1, 0.5);
      if (cfg.layer === 'under') {
        if (R() > 0.42) continue;
        out.push(blob(icon.x + rr(-0.1, 0.1) * s, icon.y + rr(0, 0.15) * s, rr(0.45, 0.62) * s, start0, rr(1, 1.6), { icon: icon.name }));
        out.push(blob(icon.x + rr(-0.5, 0.5) * s, icon.y + rr(0.2, 0.5) * s, rr(0.25, 0.4) * s, start0 + 0.2, rr(1, 1.6)));
      } else if (cfg.layer === 'over') {
        if (R() > 0.55) continue;
        const bx = icon.x + rr(-0.25, 0.25) * s;
        const by = icon.y - 0.52 * s + rr(0, 0.12) * s;
        const br = rr(0.17, 0.28) * s;
        out.push(blob(bx, by, br, start0, rr(0.8, 1.3), { icon: icon.name }));
        for (let k = 0, n = 1 + Math.floor(R() * 2); k < n; k++) {
          const x = bx + rr(-0.7, 0.7) * br;
          const end = icon.y + rr(0.05, 0.85) * s;
          const anim = R() < 0.35 && anims < 12 ? { P: rr(8, 16), ph: rr(0, 16), fall: rr(0.4, 1) * s } : null;
          if (anim) anims++;
          out.push(drip(x, by, x + rr(-0.05, 0.05) * s, end, rr(0.07, 0.11) * s, rr(0.04, 0.065) * s, rr(1.4, 1.8), start0 + 0.3, rr(1.6, 3), { anim }));
        }
        if (R() < 0.25) {
          const cx = icon.x + (R() < 0.5 ? -1 : 1) * 0.35 * s;
          const cy = icon.y + rr(-0.1, 0.35) * s;
          out.push(blob(cx, cy, rr(0.18, 0.26) * s, start0 + 0.5, rr(1, 1.5)));
          out.push(blob(cx + rr(-0.2, 0.2) * s, cy + rr(0.15, 0.3) * s, rr(0.08, 0.13) * s, start0 + 0.7, rr(1, 1.5)));
        }
      }
    }
    return out;
  }

  /** Sludge on some of the taskbar's buttons (whichever apps are there: Windows-MCP). */
  function makeButtons(buttons) {
    const bar = cfg.bar;
    if (!bar || (bar.side !== 'bottom' && bar.side !== 'top')) return [];
    const t = now();
    const out = [];
    const old = new Set(buttonShapes.map((b) => b.key));
    const down = bar.side === 'bottom' ? 1 : -1;
    const edge = bar.side === 'bottom' ? bar.y : bar.y + bar.h;
    for (const b of buttons || []) {
      const R = rng(hashStr(`${b.name}|button`));
      if (R() > 0.45) continue;
      const rr = (a, z) => a + R() * (z - a);
      const key = `${b.name}@${Math.round(b.x)}`;
      const start = old.has(key) || t > 1e3 ? -1e3 : Math.max(t, grownBy - 2) + rr(0, 1.5);
      const bh = bar.h;
      const x = b.x + rr(-0.15, 0.15) * bh;
      const y = edge + 0.1 * bh * down;
      out.push(blob(x, y, rr(0.24, 0.32) * bh, start, rr(0.8, 1.3), { key }));
      out.push(drip(x + rr(-0.08, 0.08) * bh, y, x, b.y + rr(-0.05, 0.3) * bh * down, rr(0.09, 0.12) * bh, rr(0.06, 0.08) * bh, rr(1.4, 1.7), start + 0.3, rr(1.2, 2), { key }));
    }
    return out;
  }

  /**
   * The sludge on an app's window, `w` x `h` px, in its own coordinates (its
   * top-left corner is 0, 0), growing from 0 s: lumpy along its top, thick in
   * its corners, running down it in drips and down its sides, pooled along
   * its bottom, and splattered on it here and there near its sides (the
   * middle of it is left clear enough to use). `top`:
   * its top edge is on the screen (if it's at the screen's top, the screen's
   * own sludge is there already). Each window's is its own (by `id`).
   */
  function makeWindow(id, w, h, top) {
    const R = rng(Math.imul(id | 0, 2654435761) ^ 0x51ed27);
    const rr = (a, b) => a + R() * (b - a);
    const list = [];
    let anims = 0;
    if (top) {
      list.push(band(false, 0, -5 * u, w + 5 * u, 3 * u, 8 * u, R(), 230, 0, 1.3));
      for (const x of [0, w]) list.push(blob(x + Math.sign(w / 2 - x) * 5 * u, 4 * u, rr(11, 19) * u, rr(0, 0.3), 1.4));
      for (let f = rr(0.02, 0.12); f < 1; f += rr(50, 130) * u / w) list.push(blob(f * w, rr(-1, 5) * u, rr(7, 16) * u, 0.2 + R() * 0.8, rr(0.9, 1.4)));
    }
    // drips down it from its top
    for (let k = 0, n = Math.min(18, Math.floor(w / (75 * u))); k < n; k++) {
      const x = rr(0.02, 0.98) * w;
      const pickLen = R();
      const len = Math.min((pickLen < 0.6 ? rr(16, 60) : pickLen < 0.9 ? rr(60, 150) : rr(150, 260)) * u, h * 0.6);
      const anim = len > 70 * u && anims < 3 ? { P: rr(8, 16), ph: rr(0, 16), fall: Math.min(h * 0.4, rr(90, 260) * u) } : null;
      if (anim) anims++;
      if (top) list.push(drip(x, 2 * u, x + rr(-2, 2) * u, 2 * u + len, rr(5, 8.5) * u, rr(3, 4.4) * u, rr(1.4, 1.8), 0.4 + R() * 1.1, 0.9 + len / (150 * u), { anim }));
    }
    // pooled along its bottom, and in its bottom corners
    list.push(band(false, h, -4 * u, w + 4 * u, 2 * u, 6 * u, R(), 210, 0.9, 1.6));
    for (const x of [0, w]) list.push(blob(x + Math.sign(w / 2 - x) * 4 * u, h - 3 * u, rr(9, 16) * u, 0.8 + R() * 0.5, 1.4));
    for (let f = rr(0.03, 0.2); f < 1; f += rr(70, 190) * u / w) list.push(blob(f * w, h - rr(-1, 4) * u, rr(6, 14) * u, 1 + R() * 0.9, rr(0.9, 1.4)));
    // splats on it, near its sides
    for (let k = 0, n = h > 260 * u && w > 420 * u ? 2 + Math.floor(R() * 2) : 0; k < n; k++) {
      const cx = (R() < 0.5 ? rr(0.02, 0.16) : rr(0.84, 0.98)) * w;
      const cy = rr(0.14, 0.86) * h;
      const from = 0.7 + R() * 1.3;
      const big = rr(13, 26) * u;
      list.push(blob(cx, cy, big, from, 1.3));
      for (let b = 0, m = 1 + Math.floor(R() * 3); b < m; b++) list.push(blob(cx + rr(-1.4, 1.4) * big, cy + rr(-1.2, 1.2) * big, rr(0.3, 0.65) * big, from + 0.1 * (b + 1), 1.2));
      // (and running down from it)
      const len = Math.min(rr(30, 110) * u, h - cy - 8 * u);
      if (len > 14 * u) list.push(drip(cx + rr(-0.4, 0.4) * big, cy, cx + rr(-0.4, 0.4) * big, cy + len, rr(4, 6) * u, rr(2.6, 3.6) * u, rr(1.3, 1.7), from + 0.4, 1 + len / (140 * u)));
    }
    // runs down its sides
    for (const x of [0, w]) {
      for (let k = 0, n = 1 + Math.floor(R() * 2); k < n; k++) {
        const y = rr(0.03, 0.45) * h;
        const len = Math.min(rr(40, 170) * u, h * 0.4);
        const xx = x + Math.sign(w / 2 - x) * 1.5 * u;
        list.push(drip(xx, y, xx, y + len, rr(4.5, 7) * u, rr(3, 4) * u, rr(1.3, 1.7), 0.6 + R() * 1.2, 1 + len / (150 * u)));
      }
    }
    // What takes it over as it's eaten (`need`: how far eaten it is, 0..1, before each shows): more
    // drips from its top, long ones; and sludge creeping in from its edges, its middle last
    for (let k = 0, n = Math.min(26, Math.floor(w / (58 * u))); k < n; k++) {
      const x = rr(0.02, 0.98) * w;
      list.push(drip(x, 2 * u, x + rr(-4, 4) * u, 2 * u + rr(0.25, 0.92) * h, rr(7, 12) * u, rr(4, 6) * u, rr(1.4, 1.8), 0, 1, { need: rr(0.1, 0.85) }));
    }
    for (let k = 0, n = Math.min(46, Math.max(8, Math.round((w * h) / (u * u * 150 * 150)))); k < n; k++) {
      const fx = R();
      const fy = R();
      const depth = 1 - 2 * Math.max(Math.abs(fx - 0.5), Math.abs(fy - 0.5)); // (0 at an edge, 1 in its middle)
      list.push(blob(fx * w, fy * h, rr(34, 78) * u, 0, 1, { need: Math.min(0.2 + 0.76 * depth * rr(0.85, 1.1), 0.97) }));
    }
    return list;
  }

  /**
   * Where a window's sludge is, grown, as a few rectangles round it (px from
   * the window's corner): what has to be drawn again when the window moves.
   */
  function boxesOf(list) {
    const pad = 16 * u + 8; // (its edge's wobble, its shadow, and a little over)
    const boxes = [];
    for (const s of list) {
      if (s.need !== undefined) continue; // (only there while it's being eaten: then all of the window is drawn again, around)
      if (s.t === 0) {
        const r = K * s.r + pad;
        boxes.push({ x: s.x - r, y: s.y - r, w: 2 * r, h: 2 * r });
      } else if (s.t === 2) {
        const r = K * (s.thick + s.more) + pad;
        boxes.push(s.column ? { x: s.at - r, y: s.from - pad, w: 2 * r, h: s.to - s.from + 2 * pad } : { x: s.from - pad, y: s.at - r, w: s.to - s.from + 2 * pad, h: 2 * r });
      } else {
        // (a drip, as far as it ever stretches; and, if it lets drops go, as far as they fall)
        const r = K * Math.max(s.r, s.r2 * s.bulb) + pad;
        const xs = [s.x, s.x + (s.x2 - s.x) * (s.anim ? 1.35 : 1)];
        const ys = [s.y, s.y + (s.y2 - s.y) * (s.anim ? 1.35 : 1)];
        if (s.anim) ys.push(s.y + (s.y2 - s.y) * 1.3 + (Math.sign(s.y2 - s.y) || 1) * s.anim.fall);
        boxes.push({ x: Math.min(...xs) - r, y: Math.min(...ys) - r, w: Math.abs(xs[1] - xs[0]) + 2 * r, h: Math.max(...ys) - Math.min(...ys) + 2 * r });
      }
    }
    // (ones that mostly overlap, as one: fewer of them, and little drawn twice)
    for (let merged = true; merged;) {
      merged = false;
      search: for (let i = 0; i < boxes.length; i++) {
        for (let j = i + 1; j < boxes.length; j++) {
          const a = boxes[i];
          const b = boxes[j];
          const x0 = Math.min(a.x, b.x);
          const y0 = Math.min(a.y, b.y);
          const x1 = Math.max(a.x + a.w, b.x + b.w);
          const y1 = Math.max(a.y + a.h, b.y + b.h);
          if ((x1 - x0) * (y1 - y0) > (a.w * a.h + b.w * b.h) * 1.1) continue;
          boxes[i] = { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
          boxes.splice(j, 1);
          merged = true;
          break search;
        }
      }
    }
    return boxes;
  }

  /** Where a window's sludge is now (px): its rectangles (boxesOf), or all of the window while it's still growing over it. */
  function around(win, t) {
    if (!win.app) return [];
    const m = 44 * u;
    if (t < win.t0 + WINDOW_GROW + 0.2 || win.c > 0.005) return [{ x: win.x - m, y: win.y - m, w: win.w + 2 * m, h: win.h + 2 * m }];
    return win.boxes.map((b) => ({ x: b.x + win.x, y: b.y + win.y, w: b.w, h: b.h }));
  }

  /**
   * A window that was at `a` is at `b` now (the same size): the edges it
   * has left bare, and the ones it has newly covered (what's behind a window
   * can't show on it): as rectangles, px.
   */
  function between(a, b) {
    const m = 8;
    const dx = Math.abs(b.x - a.x);
    const dy = Math.abs(b.y - a.y);
    const grow = (r) => ({ x: r.x - m, y: r.y - m, w: r.w + 2 * m, h: r.h + 2 * m });
    if (dx >= a.w || dy >= a.h) return [grow(a), grow(b)]; // (clean off where it was)
    const x0 = Math.min(a.x, b.x);
    const y0 = Math.min(a.y, b.y);
    const out = [];
    if (dx > 0) out.push(grow({ x: x0, y: y0, w: dx, h: a.h + dy }), grow({ x: Math.max(a.x, b.x) + a.w - dx, y: y0, w: dx, h: a.h + dy }));
    if (dy > 0) out.push(grow({ x: x0, y: y0, w: a.w + dx, h: dy }), grow({ x: x0, y: Math.max(a.y, b.y) + a.h - dy, w: a.w + dx, h: dy }));
    return out;
  }

  /** The windows there are now (topmost first: { id, x, y, w, h, app }, px): their sludge, kept from before or new. */
  function setWindows(list) {
    const t = now();
    const before = windows;
    const next = [];
    for (const win of list || []) {
      let k = known.get(win.id);
      const key = `${Math.round(win.w)}x${Math.round(win.h)}:${win.y > 2 * u ? 1 : 0}`;
      if (!k) {
        // (there from the start: with the rest of it; a new one: now)
        const from = t < grownBy ? Math.max(t, (cfg.here ? 0 : OTHER_SCREEN) + 0.9) + Math.random() * 0.8 : t + 0.15;
        k = { t0: from, key: '', shapes: [] };
        known.set(win.id, k);
      }
      if (k.key !== key) {
        k.key = key;
        k.shapes = win.app ? makeWindow(win.id, win.w, win.h, win.y > 2 * u) : [];
        k.boxes = boxesOf(k.shapes);
      }
      k.last = t;
      next.push({ ...win, shapes: k.shapes, boxes: k.boxes, t0: k.t0, c: eaten.get(win.id) || 0 });
      if (win.app) fullUntil = Math.max(fullUntil, k.t0 + WINDOW_GROW + 0.2);
    }
    for (const [id, k] of known) if (t - k.last > FORGET_WINDOW) known.delete(id);
    windows = next;
    // What's different? Only where it is has to be drawn again, and that's done at once: a window
    // somewhere else (one's being dragged: where its sludge was and is, and the edges it has left
    // bare or newly covered); one that has come or gone (a menu, a tooltip: where it is, or was);
    // one that's another size. (One gone in front of another: all of it.)
    const was = new Map(before.map((w) => [w.id, w]));
    const is = new Map(next.map((w) => [w.id, w]));
    const order = (list, others) => list.filter((w) => others.has(w.id)).map((w) => w.id).join(',');
    if (order(before, is) !== order(next, was)) {
      fullUntil = Math.max(fullUntil, t + 0.12);
      return;
    }
    const whole = (w) => ({ x: w.x - 44 * u, y: w.y - 44 * u, w: w.w + 88 * u, h: w.h + 88 * u });
    for (const b of next) {
      const a = was.get(b.id);
      if (!a) stale.push(whole(b));
      else if (a.shapes !== b.shapes || Math.abs(a.w - b.w) >= 0.5 || Math.abs(a.h - b.h) >= 0.5) stale.push(whole(a), whole(b));
      else if (a.x !== b.x || a.y !== b.y) stale.push(...around(a, t), ...around(b, t), ...between(a, b));
    }
    for (const a of before) if (!is.has(a.id)) stale.push(whole(a));
    redrawStale();
  }

  const eaten = new Map(); // (its game: how far eaten each window is, by its id: 0..1)

  /** Its game: how far eaten the windows are now ([[id, 0..1], ...]: the ones that aren't in it, not at all). */
  function setEaten(levels) {
    const now = new Map(levels || []);
    for (const id of eaten.keys()) if (!now.has(id)) now.set(id, 0);
    for (const [id, c] of now) {
      if (c > 0) eaten.set(id, c);
      else eaten.delete(id);
    }
    for (const win of windows) {
      const c = eaten.get(win.id) || 0;
      if (Math.abs(c - win.c) < 0.004) continue;
      win.c = c;
      if (win.app) stale.push({ x: win.x - 44 * u, y: win.y - 44 * u, w: win.w + 88 * u, h: win.h + 88 * u });
    }
    redrawStale();
  }

  let stale = [];    // rectangles of the canvas to draw again: a window moved (px)
  let lastStale = 0; // when they last were (Date.now())

  /**
   * Draws again what a window that moved has left stale: now, if it can
   * (the sludge is with the window on the very next frame the screen shows),
   * or else with the next frame (tick).
   */
  function redrawStale() {
    if (!stale.length || !cfg || gone || recedeAt) return;
    const t = now();
    if (t <= fullUntil) {
      stale = []; // (all of it is being drawn anyway)
      return;
    }
    if (Date.now() - lastStale < 5) return;
    lastStale = Date.now();
    let area = 0;
    for (const r of stale) area += Math.max(r.w, 0) * Math.max(r.h, 0);
    const rects = stale;
    stale = [];
    draw(t, 1, area > 0.6 * canvas.width * canvas.height ? null : { rects });
    share.frames.moved++;
  }

  function lastGrown() {
    let end = 0;
    for (const s of shapes) end = Math.max(end, s.start + s.dur);
    if (cfg.layer === 'under') {
      const W = canvas.width;
      const H = canvas.height;
      const o = cfg.origin;
      const far = Math.max(Math.hypot(o.x, o.y), Math.hypot(W - o.x, o.y), Math.hypot(o.x, H - o.y), Math.hypot(W - o.x, H - o.y));
      end = Math.max(end, frontTime(far + 200 * u), t0 + 3);
    }
    return end;
  }

  function rebuild() {
    shapes = [...frame, ...iconShapes, ...buttonShapes];
    grownBy = lastGrown();
    fullUntil = Math.max(fullUntil, grownBy + 0.15);
  }

  // ---- drawing ---------------------------------------------------------------------------

  let progField;
  let progShade;
  let vaoField;
  let vaoEmpty;
  let instances;
  let noiseTex;
  let fieldTex;
  let fieldFbo;
  let fieldScale = 1; // (the field's values are stored x this)
  const loc = {};

  function compile(vs, fs) {
    const shader = (type, src) => {
      const s = gl.createShader(type);
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
      return s;
    };
    const p = gl.createProgram();
    gl.attachShader(p, shader(gl.VERTEX_SHADER, vs));
    gl.attachShader(p, shader(gl.FRAGMENT_SHADER, fs));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    return p;
  }

  function init() {
    progField = compile(FIELD_VS, FIELD_FS);
    progShade = compile(SHADE_VS, SHADE_FS);
    for (const [prog, names] of [[progField, ['uRes', 'uNoise', 'uUnit', 'uOut']],
      [progShade, ['uField', 'uNoise', 'uRes', 'uUnit', 'uIn', 'uLayer', 'uOrigin', 'uFront', 'uEdgeFront', 'uRim', 'uWork', 'uBar', 'uFilm', 'uVignette', 'uPix', 'uCover']]]) {
      loc[prog === progField ? 'f' : 's'] = Object.fromEntries(names.map((n) => [n, gl.getUniformLocation(prog, n)]));
    }

    vaoField = gl.createVertexArray();
    gl.bindVertexArray(vaoField);
    instances = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, instances);
    for (let i = 0; i < 3; i++) {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, 4, gl.FLOAT, false, 48, i * 16);
      gl.vertexAttribDivisor(i, 1);
    }
    vaoEmpty = gl.createVertexArray();
    gl.bindVertexArray(null);

    noiseTex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, noiseTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 256, 256, 0, gl.RGBA, gl.UNSIGNED_BYTE, noisePixels());
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);

    fieldFbo = gl.createFramebuffer();
  }

  /** The canvas as big as the window, in physical px; the field texture half that. */
  function resize() {
    const fullW = window.innerWidth * window.devicePixelRatio;
    const fullH = window.innerHeight * window.devicePixelRatio;
    const k = LAYER === 'under' ? Math.min(1, Math.sqrt(UNDER_PIXELS / Math.max(fullW * fullH, 1))) : 1;
    const w = Math.max(1, Math.round(fullW * k));
    const h = Math.max(1, Math.round(fullH * k));
    if (fieldTex && canvas.width === w && canvas.height === h) return false;
    canvas.width = w;
    canvas.height = h;
    if (fieldTex) gl.deleteTexture(fieldTex);
    fieldTex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, fieldTex);
    const fw = Math.ceil(w / 2);
    const fh = Math.ceil(h / 2);
    const floats = !!gl.getExtension('EXT_color_buffer_float');
    gl.texImage2D(gl.TEXTURE_2D, 0, floats ? gl.RGBA16F : gl.RGBA8, fw, fh, 0, gl.RGBA, floats ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE, null);
    fieldScale = floats ? 1 : 0.25;
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fieldFbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, fieldTex, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return true;
  }

  /**
   * The shapes as they are at `t`, drawn back by `shrink`: instance data (12
   * floats each: the windows' from the back one to the front one, each after
   * its wipe; then the screen's own), and the strips of the canvas the
   * moving drips are in ({ x, y, w, h }, px).
   */
  function pack(t, shrink) {
    const data = [];
    const strips = [];
    const put = (a0, a1, a2) => data.push(...a0, ...a1, ...a2);
    // one shape, `ox`, `oy` px from where it says, growing since `from` s (a window's: the window `c` eaten, 0..1)
    const add = (s, ox, oy, from, c) => {
      // (what takes an eaten window over shows once it's eaten enough; what was on it already swells, and runs further)
      const more = s.need === undefined ? 1 : smooth((c - s.need + 0.16) / 0.16);
      const swell = s.need === undefined ? c : 0;
      const g = easeOut((t - from - s.start) / s.dur) * shrink * more;
      if (g <= 0.001) return;
      if (s.t === 0) {
        put([0, s.x + ox, s.y + oy, s.r * g * (1 + 0.45 * swell)], [0, 0, 0, 1], [0, 0, 0, 0]);
      } else if (s.t === 2) {
        const fat = g * (1 + 1.3 * swell);
        put([2, s.column ? 1 : 0, s.at + (s.column ? ox : oy), (s.thick + s.more) * fat], [s.from + (s.column ? oy : ox), s.to + (s.column ? oy : ox), s.thick * fat, 1], [s.more * fat, s.row, s.lumps, 0]);
      } else {
        // a drip: it runs down as it grows (gravity: slow to start), then, if it's one that moves,
        // stretches slowly till its drop lets go and falls, and it springs back a little
        const len = smooth((t - from - s.start) / s.dur) * shrink * more * (1 + 1.1 * swell);
        const thick = Math.min(1, g * 3);
        const x = s.x + ox;
        const y = s.y + oy;
        let x2 = x + (s.x2 - s.x) * len;
        let y2 = y + (s.y2 - s.y) * len;
        if (s.anim && g >= 0.999) {
          const P = s.anim.P;
          const c = (((t + s.anim.ph) % P) + P) % P / P;
          const stretch = 1 + 0.3 * smooth(c / 0.86) - 0.3 * smooth((c - 0.86) / 0.08);
          x2 = x + (s.x2 - s.x) * stretch;
          y2 = y + (s.y2 - s.y) * stretch;
          const dir = Math.sign(s.y2 - s.y) || 1;
          if (c > 0.86) {
            const ft = (c - 0.86) * P;
            const fall = Math.min(0.5 * 900 * u * ft * ft, s.anim.fall);
            const fade = 1 - smooth((fall - 0.6 * s.anim.fall) / (0.4 * s.anim.fall));
            if (fade > 0.01) put([0, x + (s.x2 - s.x) * 1.3, y + (s.y2 - s.y) * 1.3 + dir * fall, s.r2 * s.bulb * 0.85 * fade], [0, 0, 0, 1], [0, 0, 0, 0]);
          }
          const reach = K * Math.max(s.r, s.r2 * s.bulb) + 16 * u + 6;
          const ys = [y, y + (s.y2 - s.y) * 1.35, y + (s.y2 - s.y) * 1.3 + dir * s.anim.fall];
          strips.push({ x: Math.min(x, x + s.x2 - s.x) - reach, y: Math.min(...ys) - reach, w: Math.abs(s.x2 - s.x) + 2 * reach, h: Math.max(...ys) - Math.min(...ys) + 2 * reach });
        }
        put([1, x, y, s.r * thick], [x2, y2, s.r2 * thick, 1], [s.bulb, 0, 0, 0]);
      }
    };
    for (let i = windows.length - 1; i >= 0; i--) {
      const win = windows[i];
      put([3, win.x, win.y, 0], [win.x + win.w, win.y + win.h, 0, 0], [0, 0, 0, 0]);
      for (const s of win.shapes) add(s, win.x, win.y, win.t0, win.c || 0);
    }
    for (const s of shapes) add(s, 0, 0, 0, 0);
    return { data: new Float32Array(data), count: data.length / 12, strips };
  }

  /** The field at `t` (the first pass); returns the strips the moving drips are in. */
  function field(t, shrink) {
    const W = canvas.width;
    const H = canvas.height;
    const { data, count, strips: moving } = pack(t, shrink);

    gl.bindFramebuffer(gl.FRAMEBUFFER, fieldFbo);
    gl.viewport(0, 0, Math.ceil(W / 2), Math.ceil(H / 2));
    gl.disable(gl.SCISSOR_TEST);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    if (count) {
      gl.useProgram(progField);
      gl.uniform2f(loc.f.uRes, W, H);
      gl.uniform1f(loc.f.uUnit, u);
      gl.uniform1f(loc.f.uOut, fieldScale);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, noiseTex);
      gl.uniform1i(loc.f.uNoise, 1);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.bindVertexArray(vaoField);
      gl.bindBuffer(gl.ARRAY_BUFFER, instances);
      gl.bufferData(gl.ARRAY_BUFFER, data, gl.DYNAMIC_DRAW);
      gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, count);
      gl.disable(gl.BLEND);
    }
    return moving;
  }

  /** What the second pass (the lighting) is told, at `t`. */
  function lighting(t, shrink) {
    const W = canvas.width;
    const H = canvas.height;
    gl.useProgram(progShade);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, fieldTex);
    gl.uniform1i(loc.s.uField, 0);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, noiseTex);
    gl.uniform1i(loc.s.uNoise, 1);
    gl.uniform2f(loc.s.uRes, W, H);
    gl.uniform1f(loc.s.uUnit, u);
    gl.uniform1f(loc.s.uIn, 1 / fieldScale);
    gl.uniform1i(loc.s.uLayer, { under: 0, over: 1, skin: 2 }[cfg.layer]);
    const f = fronts(t);
    gl.uniform2f(loc.s.uOrigin, cfg.origin.x, cfg.origin.y);
    gl.uniform1f(loc.s.uFront, f.front * shrink - (1 - shrink) * 400 * u);
    gl.uniform1f(loc.s.uEdgeFront, f.edge * shrink - (1 - shrink) * 400 * u);
    gl.uniform1f(loc.s.uRim, recedeAt ? 0.5 : 1 - smooth((t - (grownBy - 0.8)) / 0.8));
    gl.uniform4f(loc.s.uWork, cfg.work.x, cfg.work.y, cfg.work.w, cfg.work.h);
    const bar = cfg.bar || { x: -10, y: -10, w: 0, h: 0 };
    gl.uniform4f(loc.s.uBar, bar.x, bar.y, bar.w, bar.h);
    const late = cfg.here ? 0 : OTHER_SCREEN;
    gl.uniform1f(loc.s.uFilm, easeOut((t - 0.6 - late) / 1.8) * shrink);
    gl.uniform1f(loc.s.uVignette, easeOut((t - 0.1 - late) / 1.9) * shrink);
    gl.uniform1f(loc.s.uPix, 1);
    gl.uniform1i(loc.s.uCover, 0);
    gl.bindVertexArray(vaoEmpty);
  }

  /**
   * Draws it as it is at `t`: all of it (`parts` null), or only parts of the
   * canvas ({ strips: the moving drips' strips, rects: these rectangles }).
   * Says whether there are drips moving.
   */
  function draw(t, shrink, parts) {
    const W = canvas.width;
    const H = canvas.height;
    const moving = field(t, shrink);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, W, H);
    lighting(t, shrink);
    if (parts) {
      gl.enable(gl.SCISSOR_TEST);
      for (const r of [...(parts.strips ? moving : []), ...(parts.rects || [])]) {
        const x0 = Math.max(0, Math.floor(r.x));
        const y0 = Math.max(0, Math.floor(r.y));
        const x1 = Math.min(W, Math.ceil(r.x + r.w));
        const y1 = Math.min(H, Math.ceil(r.y + r.h));
        if (x1 <= x0 || y1 <= y0) continue;
        gl.scissor(x0, H - y1, x1 - x0, y1 - y0);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      }
      gl.disable(gl.SCISSOR_TEST);
    } else {
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    return moving.length > 0;
  }

  /**
   * Where the sludge is now, coarsely (a pixel for every `div` of the
   * canvas's each way): { w, h, data } (a byte each, 255: sludge; the top
   * row first), for haunt.js to cut what's under the sludge out with.
   */
  let coverFbo = null;
  let coverTex = null;
  share.cover = (div = 3) => {
    if (!cfg || gone) return null;
    const w = Math.ceil(canvas.width / div);
    const h = Math.ceil(canvas.height / div);
    field(now(), 1);
    if (!coverFbo) {
      coverFbo = gl.createFramebuffer();
      coverTex = gl.createTexture();
    }
    gl.bindTexture(gl.TEXTURE_2D, coverTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.bindFramebuffer(gl.FRAMEBUFFER, coverFbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, coverTex, 0);
    gl.viewport(0, 0, w, h);
    lighting(now(), 1);
    gl.uniform1f(loc.s.uPix, div);
    gl.uniform1i(loc.s.uCover, 1);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    const px = new Uint8Array(w * h * 4);
    gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    const data = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) data[y * w + x] = px[((h - 1 - y) * w + x) * 4 + 3];
    return { w, h, data };
  };

  // ---- the frame loop -----------------------------------------------------------------------

  let lastAnim = 0;
  let lastFull = 0;
  let animating = false;
  share.frames = { full: 0, strips: 0, moved: 0 }; // (how much it has drawn: for checking that it's idle when it should be)
  /**
   * ms the GPU takes to draw the whole screen once (`n` goes, timed on the
   * GPU itself: EXT_disjoint_timer_query_webgl2), for checking what it costs:
   * resolves with { ms: [...], pixels }.
   */
  share.bench = async (n = 5) => {
    const ext = gl.getExtension('EXT_disjoint_timer_query_webgl2');
    if (!ext) return { error: 'no GPU timer' };
    const ms = [];
    for (let i = 0; i < n; i++) {
      const query = gl.createQuery();
      gl.beginQuery(ext.TIME_ELAPSED_EXT, query);
      draw(now(), 1, null);
      gl.endQuery(ext.TIME_ELAPSED_EXT);
      for (let tries = 0; tries < 120 && !gl.getQueryParameter(query, gl.QUERY_RESULT_AVAILABLE); tries++) await new Promise((done) => setTimeout(done, 16));
      ms.push(Math.round(gl.getQueryParameter(query, gl.QUERY_RESULT) / 1e4) / 100);
      gl.deleteQuery(query);
    }
    return { ms, pixels: canvas.width * canvas.height };
  };

  function tick() {
    requestAnimationFrame(tick);
    if (!cfg || gone) return;
    if (resize()) fullUntil = Math.max(fullUntil, now() + 0.05);
    const t = now();
    if (recedeAt) {
      const r = (Date.now() - recedeAt) / 1000;
      const shrink = 1 - smooth(r / RECEDE);
      if (shrink <= 0) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT);
        gone = true;
        return;
      }
      draw(t, shrink, null);
      return;
    }
    if (t < -0.05) return; // (not started yet)
    if (t <= fullUntil) {
      if (Date.now() - lastFull < 1000 / FULL_FPS - 2) return;
      lastFull = Date.now();
      stale = [];
      animating = draw(t, 1, null);
      share.frames.full++;
      return;
    }
    redrawStale(); // (a window moved, and it couldn't be drawn at once)
    if (animating && Date.now() - lastAnim >= 1000 / ANIM_FPS - 2) {
      lastAnim = Date.now();
      draw(t, 1, { strips: true });
      share.frames.strips++;
    }
  }

  // ---- what the app says ----------------------------------------------------------------------

  /** px in the app's messages (the window's physical px) -> the canvas's. */
  const scale = () => canvas.width / cfg.w;

  function setup(message) {
    resize();
    const sx = canvas.width / message.w;
    const sy = canvas.height / message.h;
    const pt = (p) => p && { ...p, x: p.x * sx, y: p.y * sy };
    const rect = (r) => r && { ...r, x: r.x * sx, y: r.y * sy, w: r.w * sx, h: r.h * sy };
    let origin = pt(message.origin);
    if (!message.here) origin = { x: Math.min(Math.max(origin.x, 0), canvas.width), y: Math.min(Math.max(origin.y, 0), canvas.height) };
    cfg = { ...message, origin, bar: rect(message.bar), work: rect(message.work) || { x: 0, y: 0, w: canvas.width, h: canvas.height } };
    u = message.unit * sx;
    base = message.at || Date.now() - 1e6; // (0: already spread, long ago)
    t0 = message.here ? 0 : OTHER_SCREEN;
    recedeAt = 0;
    gone = false;
    fullUntil = 0;
    known.clear();
    eaten.clear();
    windows = [];
    frame = make();
    iconShapes = makeIcons((message.icons || []).map((i) => ({ ...pt(i), size: i.size * sx })), !message.at);
    buttonShapes = makeButtons((message.buttons || []).map(pt));
    rebuild();
    if (message.windows) setWindows(message.windows.map(rect));
    Object.assign(share, { ready: true, cfg, u, now, frontTime, grownBy, toCss: canvas.clientWidth / canvas.width, instant: !message.at });
    for (const fn of share.listeners) fn('setup', message);
  }

  if (!gl) {
    console.warn('Jell-E evil desktop: no WebGL2');
    return;
  }
  try {
    init();
  } catch (err) {
    console.error('Jell-E evil desktop:', err);
    return;
  }

  bridge.on((message) => {
    if (message.type === 'setup') {
      setup(message);
    } else if (!cfg) {
      // (nothing to do it to yet)
    } else if (message.type === 'icons') {
      const there = new Set(iconShapes.map((s) => s.icon).filter(Boolean));
      const sx = scale();
      iconShapes = makeIcons((message.icons || []).map((i) => ({ ...i, x: i.x * sx, y: i.y * sx, size: i.size * sx })), there);
      shapes = [...frame, ...iconShapes, ...buttonShapes];
      fullUntil = Math.max(fullUntil, now() + 0.05);
      for (const i of iconShapes) fullUntil = Math.max(fullUntil, i.start + i.dur + 0.15);
      for (const fn of share.listeners) fn('icons', message);
    } else if (message.type === 'buttons') {
      const sx = scale();
      buttonShapes = makeButtons((message.buttons || []).map((b) => ({ ...b, x: b.x * sx, y: b.y * sx })));
      shapes = [...frame, ...iconShapes, ...buttonShapes];
      fullUntil = Math.max(fullUntil, now() + 0.05);
      for (const b of buttonShapes) fullUntil = Math.max(fullUntil, b.start + b.dur + 0.15);
    } else if (message.type === 'windows') {
      const sx = scale();
      setWindows((message.windows || []).map((w) => ({ ...w, x: w.x * sx, y: w.y * sx, w: w.w * sx, h: w.h * sx })));
    } else if (message.type === 'eaten') {
      setEaten(message.levels);
    } else if (message.type === 'recede') {
      recedeAt = message.at || Date.now();
      for (const fn of share.listeners) fn('recede', message);
    }
  });

  window.addEventListener('resize', () => {
    if (cfg) fullUntil = Math.max(fullUntil, now() + 0.05);
  });
  requestAnimationFrame(tick);
})();
