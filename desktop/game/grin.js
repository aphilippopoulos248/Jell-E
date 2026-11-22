/*
 * Its revenge's jumpscares (board.js: scare): Jell-E's evil grin, right in
 * your face, filling the whole screen, laughing at you. The music has gone,
 * nothing's happened for a moment, and then it's there: a wall of wet, dark
 * flesh, its grin stretched from one side of the screen to the other, long
 * crooked yellow teeth, its black glossy eyes staring down at you from the
 * top of the screen, and its jaw going with each "ha" of its laugh
 * (horror.js laughLevel), strings of slime stretching between its teeth.
 *
 * The same face as Jell-E's evil one (js/shaders/jelly.js: grinAt, toothAt
 * and evilFace's colours, copied here), but drawn flat, as a picture, not
 * ray-marched as a body: its skin a height field (its eye sockets and its
 * grin hollows in it, its teeth and eyeballs standing up in them), lit by
 * the same key light from the top left, wet (FRAG).
 *
 * Easy on the GPU: it's painted ahead of time, once, while the screen's
 * black at the start of its revenge (prepare: FRAMES pictures, its jaw shut
 * to wide open, one a frame, at half the screen's resolution), and kept.
 * While it's in your face, each frame just shows the picture for how far
 * its jaw is open, lit by the strobe, shaken, with film grain over it
 * (SHOW): next to nothing. Nothing's drawn at all the rest of the time.
 *
 * new JellEGrin(parent, before): a canvas, in `parent` before `before` (it
 * starts painting its pictures at once). show({ level }) puts it on
 * screen (level(): how loud its laugh is now,
 * 0..1); strobe(kind) lights it ('white', 'red' or 'dark': board.js's
 * strobe); jolt(px) shakes it; hide() takes it away. ok: whether it can be
 * drawn at all (no WebGL: the jumpscare is just the strobe and the sound).
 */
(function () {
  'use strict';

  const RES = 0.5;        // painted at this fraction of the screen's pixels (and stretched)
  const SPAN = 1.24;      // how much of its face is across the screen (face units: 1 = its radius; its grin is 1.2 across)
  const MARGIN = 1.12;    // (its pictures go this much further out than the screen shows: room to shake, and for its head to go back)
  const MIDDLE = [0, -0.2]; // the point of its face in the middle of the screen
  const FRAMES = 10;      // pictures of it, its jaw from JAW[0] to JAW[1] open
  const JAW = [0.15, 1.2];
  const PUNCH_MS = 120;   // it comes at you out of the dark, filling the screen this fast

  const VERT = 'attribute vec2 aPos; void main() { gl_Position = vec4(aPos, 0.0, 1.0); }';

  // (no backquotes in here: this is a template literal)
  const FRAG = `
precision highp float;
uniform vec2  uRes;
uniform float uTime;
uniform float uJaw;     // 0..1: how far its jaw is open (its laugh)
uniform vec3  uView;    // xy: the point of its face in the middle of the picture; z: face units across it
uniform float uPupil;   // its pupils' size (1: as they are; small: pinpricks)

mat2 rot2(float a) { float c = cos(a), s = sin(a); return mat2(c, s, -s, c); }

float sdEllipse(vec2 p, vec2 r) {
  float k0 = length(p / r);
  float k1 = length(p / (r * r));
  return k0 * (k0 - 1.0) / max(k1, 1e-5);
}

float hash1(float n) { return fract(sin(n * 91.3458) * 47453.5453); }
float hash2(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float hash22(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash2(i), hash2(i + vec2(1.0, 0.0)), f.x), mix(hash2(i + vec2(0.0, 1.0)), hash2(i + vec2(1.0, 1.0)), f.x), f.y);
}

void layer(inout vec4 acc, vec3 col, float a) {
  acc = vec4(col * a + acc.rgb * (1.0 - a), a + acc.a * (1.0 - a));
}

// ---- its grin and its teeth: as js/shaders/jelly.js (grinAt, toothAt)
struct Grin {
  float r, a, ca, sa;
  float R2, low, gap;
  float corner;
  float mouth;
  float u, au;
  float yt, yl;
  float k1, k2, R1;
};

Grin grinAt(vec2 m, float grin, float jaw) {
  Grin G;
  float W = mix(0.16, 0.6, grin);
  float yc = mix(-0.1, 0.13, grin);
  G.yt = mix(-0.11, -0.12, grin);
  float yl0 = G.yt - mix(0.06, 0.36, grin);
  G.yl = yl0 - 0.22 * jaw;
  float k2 = (W * W + yc * yc - G.yt * G.yt) / (2.0 * (yc - G.yt));
  float k1 = (W * W + yc * yc - G.yl * G.yl) / (2.0 * (yc - G.yl));
  float k0 = (W * W + yc * yc - yl0 * yl0) / (2.0 * (yc - yl0));
  G.R2 = k2 - G.yt;
  G.k1 = k1;
  G.k2 = k2;
  G.R1 = k1 - G.yl;
  vec2 v = m - vec2(0.0, k2);
  G.r = length(v);
  G.a = atan(v.x, -v.y);
  G.ca = cos(G.a);
  G.sa = sin(G.a);
  G.corner = atan(W, k2 - yc);
  float o1 = (k2 - k1) * G.ca, o0 = (k2 - k0) * G.ca;
  G.low = o1 + sqrt(max(o1 * o1 - (k2 - k1) * (k2 - k1) + (k1 - G.yl) * (k1 - G.yl), 0.0));
  float low0 = o0 + sqrt(max(o0 * o0 - (k2 - k0) * (k2 - k0) + (k0 - yl0) * (k0 - yl0), 0.0));
  G.gap = max(low0 - G.R2, 1e-3);
  G.mouth = max(max(G.R2 - G.r, G.r - G.low), (abs(G.a) - G.corner) * G.r);
  G.u = clamp(G.a / G.corner, -1.0, 1.0);
  G.au = abs(G.u);
  return G;
}

struct Tooth { float d, x, t, k, n, row, halfw; };

Tooth toothAt(Grin G) {
  Tooth best = Tooth(1e3, 0.0, 0.0, 0.0, 0.0, 0.0, 0.01);
  const float N = 14.0;
  float c = N * sign(G.u) * (G.au + 0.9 * G.au * G.au * G.au) / 1.9;
  float cw = G.r * G.corner * 1.9 / (N * (1.0 + 2.7 * G.au * G.au));
  float gum = 0.13 * G.gap;
  for (int row = 0; row < 2; row++) {
    float cc = c + (row == 0 ? 0.0 : 0.5);
    float k = floor(cc);
    float n = row == 0 ? (k < 0.0 ? -k - 1.0 : k) : abs(k);
    if (hash1(k * 3.3 + float(row) + 1.0) > 0.94 && n > 1.0) continue;
    float h = hash1(k + (row == 0 ? 3.1 : 47.7));
    float f = fract(cc) - 0.5;
    bool canine = n == 2.0;
    float incisor = 1.0 - step(1.5, n);
    float hw = (0.43 - 0.03 * (1.0 - incisor) + 0.05 * (h - 0.5)) * cw;
    float from = row == 0 ? G.r - G.R2 : G.low - G.r;
    float root = gum * (0.75 + 1.2 * abs(f));
    float len = (n == 0.0 ? 1.0 : n == 1.0 ? 0.95 : canine ? 1.1 : 0.85 + 0.2 * h) * (row == 0 ? 1.12 : 0.8);
    float tip = 0.5 * G.gap * len * (1.0 + 0.1 * h) + 0.004;
    float crook = 0.2 * (hash1(k + 5.3) - 0.5);
    vec2 tp = vec2(f * cw - crook * (from - root), from - 0.5 * (root + tip));
    float halfLen = max(0.5 * (tip - root), 1e-4);
    float w = clamp(tp.y / halfLen, -1.0, 1.0);
    float narrow = 1.0 - (canine ? 0.62 : 0.38) * (0.5 + 0.5 * w) * (0.5 + 0.5 * w); // (tapering toward its tip)
    vec2 hb = vec2(hw * narrow, halfLen);
    float rr = min(0.4 * hb.x, hb.y);
    vec2 dq = abs(tp) - hb + rr;
    float d = length(max(dq, 0.0)) + min(max(dq.x, dq.y), 0.0) - rr;
    if (d < best.d) best = Tooth(d, clamp(tp.x / hb.x, -1.0, 1.0), clamp((from - root) / max(tip - root, 1e-3), 0.0, 1.0), k, n, float(row), hb.x);
  }
  best.d = max(best.d, G.mouth);
  return best;
}

// Its eyes: where they are, from the face's middle (i: 0 its right, the bigger one; 1 its left)
vec2 eyeAt(vec2 q, int i) {
  float s = i == 0 ? -1.0 : 1.0;
  return q - vec2(s * 0.3, 0.17 + (i == 0 ? 0.0 : 0.01));
}

// ---- its skin's height (face units, + toward you): slimy and lumpy, folded
// round its eyes and lips, sunk at its eye sockets with the eyeballs bulging
// in them, hollow inside its grin, with its teeth standing up in it
float height(vec2 q, float jaw) {
  float h = 0.014 * vnoise(q * 7.0) + 0.004 * vnoise(q * 23.0) + 0.0006 * vnoise(q * 70.0);
  for (int i = 0; i < 2; i++) {
    vec2 e = eyeAt(q, i);
    float dS = sdEllipse(e - vec2(0.0, -0.015), vec2(0.2, 0.17));
    float ang = atan(e.y, e.x);
    float ring = dS * 48.0 + 1.2 * sin(ang * 3.0) + 0.7 * sin(ang * 7.0);
    float band = smoothstep(0.16, 0.05, dS) * smoothstep(-0.07, 0.0, dS);
    h += 0.006 * band * sin(ring);
    h -= 0.07 * smoothstep(0.03, -0.1, dS);
    float big = i == 0 ? 1.07 : 0.95;
    float dE = big * sdEllipse(e / big, vec2(0.115, 0.088));
    float ball = sqrt(max(1.0 - dot(e / (big * vec2(0.13, 0.1)), e / (big * vec2(0.13, 0.1))), 0.0));
    h = mix(h, -0.06 + 0.06 * ball, smoothstep(0.004, -0.004, dE));
  }
  Grin G = grinAt(q, 1.0, jaw);
  float lipFold = smoothstep(0.11, 0.0, G.mouth) * step(0.0, G.mouth);
  h += 0.004 * lipFold * sin(G.mouth * 85.0 + 1.5 * sin(G.u * 9.0));
  h += 0.012 * smoothstep(0.05, 0.005, G.mouth) * step(0.0, G.mouth); // (its lips, pulled tight over its teeth)
  h -= 0.16 * smoothstep(0.0, -0.06, G.mouth);
  Tooth T = toothAt(G);
  if (T.d < 0.01) {
    float hT = -0.04 + 0.045 * pow(max(1.0 - T.x * T.x, 0.0), 0.35) * (0.6 + 0.4 * smoothstep(0.0, 0.5, T.t)) * (1.0 - 0.5 * G.au * G.au)
      + 0.0016 * vnoise(vec2(T.x * 2.0, T.t * 5.0) + T.k * 7.0); // (worn, uneven)
    h = mix(h, hT, smoothstep(0.003, -0.003, T.d));
  }
  return h;
}

// ---- its colours (as evilFace's): in face units around its middle
vec4 colours(vec2 q, float aa, float jaw, out float solid, out float shine) {
  vec4 acc = vec4(0.0);
  solid = 0.0;
  shine = 0.0;
  for (int i = 0; i < 2; i++) {
    vec2 e = eyeAt(q, i);
    float dS = sdEllipse(e - vec2(0.0, -0.015), vec2(0.2, 0.17));
    layer(acc, vec3(0.0), 0.7 * smoothstep(0.1, -0.08, dS));
    float band = smoothstep(0.16, 0.05, dS) * smoothstep(-0.07, 0.0, dS);
    float ang = atan(e.y, e.x);
    float ring = dS * 48.0 + 1.2 * sin(ang * 3.0) + 0.7 * sin(ang * 7.0);
    layer(acc, vec3(0.006, 0.0, 0.002), 0.4 * band * (0.5 + 0.5 * sin(ang * 5.0)) * smoothstep(0.3, 0.95, sin(ring)));
    layer(acc, vec3(0.02, 0.006, 0.01), 0.4 * smoothstep(0.06, -0.02, sdEllipse(e - vec2(0.0, -0.12), vec2(0.17, 0.07))));
    float big = i == 0 ? 1.07 : 0.95;
    vec2 ee = e / big;
    float dE = big * sdEllipse(ee, vec2(0.115, 0.088));
    float inEye = smoothstep(aa, -aa, dE);
    layer(acc, vec3(0.05, 0.003, 0.007), 0.5 * smoothstep(0.05, 0.0, dE));
    layer(acc, vec3(0.32, 0.22, 0.21), 0.45 * smoothstep(0.009, 0.0, abs(dE - 0.004)) * smoothstep(-0.02, -0.07, ee.y));
    layer(acc, vec3(0.006, 0.005, 0.006), inEye);
    // its pupils: white, staring right at you (down, at the middle of the screen)
    vec2 pc = ee - vec2(i == 0 ? 0.012 : -0.012, -0.018);
    float pr = 0.032 * uPupil;
    float dP = length(pc * vec2(1.0, 0.95)) - pr;
    layer(acc, vec3(0.16, 0.16, 0.17), 0.6 * inEye * smoothstep(0.012, 0.0, abs(dP - 0.012)));
    layer(acc, mix(vec3(0.62, 0.62, 0.6), vec3(0.9, 0.9, 0.88), smoothstep(0.0, -0.6 * pr, dP)), inEye * smoothstep(aa, -aa, dP));
    solid = max(solid, inEye);
    shine = max(shine, inEye);
  }

  Grin G = grinAt(q, 1.0, jaw);
  // slime, dripping off its bottom lip
  for (int i = 0; i < 5; i++) {
    float fi = float(i);
    float at = G.corner * (mix(-0.7, 0.62, fi / 4.0) + 0.08 * (hash1(fi + 70.0) - 0.5));
    float ro = (G.k2 - G.k1) * cos(at);
    float lip = ro + sqrt(max(ro * ro - (G.k2 - G.k1) * (G.k2 - G.k1) + G.R1 * G.R1, 0.0));
    vec2 from = vec2(0.0, G.k2) + lip * vec2(sin(at), -cos(at)) + vec2(0.0, 0.01);
    float run = mix(0.1, 0.3, hash1(fi + 11.0)) * (0.25 + 0.75 * fract(uTime * 0.13 + hash1(fi + 5.0)));
    vec2 o = q - from - vec2(0.004 * sin(q.y * 31.0 + fi), 0.0);
    float hh = clamp(-o.y / max(run, 1e-3), 0.0, 1.0);
    float thick = mix(0.04, 0.013, sqrt(hh));
    float dD = min(length(vec2(o.x, o.y + run * hh)) - thick, length(o + vec2(0.0, run)) - 1.8 * thick);
    float drip = smoothstep(aa, -aa, dD);
    layer(acc, mix(vec3(0.07, 0.035, 0.025), vec3(0.26, 0.18, 0.13), smoothstep(0.0, -0.014, dD)), 0.85 * drip);
    layer(acc, vec3(0.6, 0.52, 0.42), 0.35 * drip * smoothstep(0.005, 0.0, abs(o.x + 0.4 * thick)) * smoothstep(-0.003, -0.008, dD));
    shine = max(shine, 0.5 * drip);
  }
  float lipFold = smoothstep(0.11, 0.0, G.mouth) * step(0.0, G.mouth);
  layer(acc, vec3(0.006, 0.0, 0.002), 0.3 * lipFold * smoothstep(0.3, 0.95, sin(G.mouth * 85.0 + 1.5 * sin(G.u * 9.0))));
  if (G.mouth > 0.06) return acc;
  // its lips, stretched thin: raw and dark red
  layer(acc, vec3(0.075, 0.004, 0.012), 0.8 * smoothstep(0.035, 0.0, G.mouth) * step(0.0, G.mouth));
  float inside = smoothstep(aa, -aa, G.mouth);
  // the dark inside of its mouth, a little red deep down its throat
  vec2 throat = q - vec2(0.0, G.yt - 0.5 * (G.yt - G.yl));
  layer(acc, vec3(0.008, 0.001, 0.0015) + vec3(0.03, 0.0, 0.003) * exp(-dot(throat, throat) / 0.03), inside);
  // gums
  float gum = 0.13 * G.gap;
  float gums = inside * (smoothstep(gum * 1.6, gum * 1.0, G.r - G.R2) + smoothstep(gum * 1.4, gum * 0.9, G.low - G.r));
  layer(acc, mix(vec3(0.05, 0.003, 0.007), vec3(0.14, 0.012, 0.022), vnoise(q * 40.0)) * (0.45 + 0.55 * (1.0 - G.au * G.au)), min(gums, 1.0));
  shine = max(shine, 0.5 * min(gums, 1.0));
  // strings of slime between its teeth, stretching as its jaw opens
  {
    const float NS = 14.0;
    float cs = NS * sign(G.u) * (G.au + 0.9 * G.au * G.au * G.au) / 1.9 + 0.25;
    float ks = floor(cs);
    if (hash1(ks + 77.0) > 0.62) {
      float cws = G.r * G.corner * 1.9 / (NS * (1.0 + 2.7 * G.au * G.au));
      float a0 = G.R2 + 0.35 * G.gap, a1 = G.low - 0.25 * G.gap;
      float sAlong = clamp((G.r - a0) / max(a1 - a0, 1e-3), 0.0, 1.0);
      float sag = 0.5 * sin(3.14159 * sAlong) * (hash1(ks + 3.0) - 0.5) + 0.06 * sin(sAlong * 9.0 + ks);
      float dStr = abs(fract(cs) - 0.5 - sag) * cws - 0.0045 * (1.0 - 0.75 * sin(3.14159 * sAlong));
      dStr = max(dStr, max(a0 - G.r, G.r - a1));
      float str = inside * smoothstep(aa, -aa, dStr);
      layer(acc, vec3(0.16, 0.09, 0.05), 0.55 * str);
      layer(acc, vec3(0.6, 0.52, 0.4), 0.25 * str * smoothstep(0.3, 0.0, abs(fract(cs) - 0.5 - sag + 0.003 / max(cws, 1e-3))) * (0.4 + 0.6 * vnoise(vec2(sAlong * 6.0, ks))));
      shine = max(shine, 0.35 * str);
    }
  }
  // its teeth: yellowed and stained, darker toward the root, a dead grey one
  // here and there, darker further back in its mouth
  Tooth T = toothAt(G);
  float cover = smoothstep(aa, -aa, T.d);
  if (cover > 0.0) {
    float dead = step(0.84, hash1(T.k + 31.0)) * step(1.5, T.n);
    vec3 enamel = mix(mix(vec3(0.7, 0.64, 0.5), vec3(0.45, 0.36, 0.22), 0.45 * hash1(T.k + 13.0) + 0.3 * (1.0 - T.t)), vec3(0.34, 0.31, 0.28), 0.7 * dead);
    float stain = vnoise(vec2(T.x * 2.2, T.t * 5.0) + T.k * 13.7 + T.row * 31.0);
    enamel = mix(enamel, vec3(0.28, 0.19, 0.09), 0.55 * smoothstep(0.45, 0.85, stain) + 0.35 * smoothstep(0.6, 1.0, abs(T.x)));
    float crack = smoothstep(0.035, 0.0, abs(T.x - 0.5 * (hash1(T.k + 9.0) - 0.5) - 0.15 * sin(T.t * 7.0 + T.k))) * step(0.55, hash1(T.k + 21.0)) * smoothstep(0.2, 0.6, T.t);
    enamel *= 1.0 - 0.45 * crack;
    enamel = mix(enamel, vec3(0.2, 0.015, 0.025), 0.75 * pow(1.0 - T.t, 2.5));
    float deep = 0.35 + 0.65 * (1.0 - G.au * G.au);
    float ao = (0.5 + 0.5 * smoothstep(0.0, 0.35, T.t)) * (1.0 - 0.45 * smoothstep(0.6, 1.0, abs(T.x)));
    layer(acc, enamel * deep * ao, cover);
    solid = max(solid, cover);
    shine = max(shine, cover * deep);
  }
  return acc;
}

void main() {
  vec2 frag = gl_FragCoord.xy;
  float px = uView.z / uRes.x;                       // a pixel, in face units
  vec2 q = uView.xy + (frag - 0.5 * uRes) * px;
  float jaw = uJaw;

  // its skin's slope (for the light), from its height round about here
  float e = 1.5 * px;
  float h0 = height(q, jaw);
  vec3 n = normalize(vec3(-(height(q + vec2(e, 0.0), jaw) - h0) / e, -(height(q + vec2(0.0, e), jaw) - h0) / e, 1.0));

  float solid, shine;
  vec4 ink = colours(q, 1.2 * px, jaw, solid, shine);

  // the light: from the top left, as Jell-E's (KEY_DIR), dim, pooled on its
  // face and falling off into darkness toward the screen's edges
  vec3 L = normalize(vec3(-0.54, 0.72, 1.0));
  vec3 H = normalize(L + vec3(0.0, 0.0, 1.0));
  float diff = max(dot(n, L), 0.0);
  float lit = clamp(dot(n.xy, vec2(-0.6, 0.8)) * 0.5 + 0.5, 0.0, 1.0);
  vec2 pool = q - vec2(0.0, -0.12);
  float fall = 0.35 + 1.25 * exp(-dot(pool, pool) / 0.42);

  // its skin: dark, wet flesh, nearly black, red where the light gets into it
  float blotch = 0.6 * vnoise(q * 2.6 + 1.3) + 0.4 * vnoise(q * 6.5 - 4.1);
  float strands = pow(1.0 - abs(2.0 * vnoise(q * 4.5 + 2.0) - 1.0), 8.0) + 0.6 * pow(1.0 - abs(2.0 * vnoise(rot2(0.7) * q * 8.0 - 5.0) - 1.0), 10.0);
  vec3 skin = mix(vec3(0.014, 0.003, 0.005), vec3(0.066, 0.011, 0.016), blotch);
  skin += vec3(0.1, 0.004, 0.013) * strands;
  skin *= fall * (0.45 + 0.75 * lit);
  float slime = pow(max(dot(n, H), 0.0), 140.0) * smoothstep(0.35, 0.75, vnoise(q * 5.0 + 9.0));
  skin += vec3(0.5, 0.44, 0.43) * slime * fall;

  // its face on its skin; its teeth and eyes lit as solid things, with a wet shine
  vec3 face = ink.rgb * mix(1.0, (0.25 + 0.95 * diff) / (0.25 + 0.95 * L.z), solid) * mix(1.0, fall, 0.6);
  vec3 col = skin * (1.0 - ink.a) + face;
  col += shine * vec3(0.8, 0.76, 0.7) * (0.3 * pow(max(dot(n, H), 0.0), 60.0) + 0.06 * pow(max(dot(n, H), 0.0), 8.0)) * fall;
  gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}
`;

  // Showing it (every frame, while it's in your face): one of its pictures,
  // moved and zoomed, lit by the strobe, with grain and flicker over it.
  const SHOW = `
precision mediump float;
uniform sampler2D uPic;
uniform vec2  uRes;
uniform vec3  uView;    // xy: moved (in pictures); z: how much of the picture is across the screen (less: closer; more: further off, the dark round it)
uniform vec3  uLight;   // x: a white flash (the strobe), y: a red one, z: dark
uniform float uTime;
uniform float uFade;    // 0..1: coming on

float hash1(float n) { return fract(sin(n * 91.3458) * 47453.5453); }
float hash22(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

void main() {
  vec2 uv = gl_FragCoord.xy / uRes;
  vec2 t = (uv - 0.5) * uView.z + 0.5 + uView.xy;
  vec3 col = texture2D(uPic, t).rgb;
  vec2 off = max(-t, t - 1.0);
  col *= smoothstep(0.02, 0.0, max(off.x, off.y)); // (coming at you out of the dark)
  float lum = dot(col, vec3(0.3, 0.5, 0.2));
  // the strobe: a harsh white flash (everything it's made of, lit up), a red one, or dark
  col = mix(col, col * 4.2 + vec3(0.07, 0.05, 0.045) * (0.4 + 6.0 * lum), uLight.x);
  col += uLight.y * vec3(0.32, 0.0, 0.025) * (0.3 + 4.0 * lum);
  col *= 1.0 - 0.6 * uLight.z;
  // like old film: grainy, and it flickers
  col = col * (1.0 - 0.1 * hash1(floor(uTime * 18.0))) + 0.035 * (hash22(gl_FragCoord.xy + floor(uTime * 24.0) * 61.7) - 0.5);
  gl_FragColor = vec4(max(col, 0.0) * uFade, 1.0);
}
`;

  class Grin {
    constructor(parent, before) {
      this.canvas = document.createElement('canvas');
      this.canvas.className = 'evil__grin';
      parent.insertBefore(this.canvas, before || null);
      this.on = false;
      this.light = [0, 0, 0];
      this.shake = [0, 0];
      this.pics = []; // its pictures, its jaw shut to wide open (textures)
      this.ok = this._init();
      if (this.ok) this.prepare();
    }

    _init() {
      const gl = this.canvas.getContext('webgl', { alpha: false, antialias: false, depth: false, stencil: false, preserveDrawingBuffer: false });
      if (!gl) return false;
      const shader = (type, src) => {
        const sh = gl.createShader(type);
        gl.shaderSource(sh, src);
        gl.compileShader(sh);
        if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(sh));
        return sh;
      };
      const program = (frag, names) => {
        const prog = gl.createProgram();
        gl.attachShader(prog, shader(gl.VERTEX_SHADER, VERT));
        gl.attachShader(prog, shader(gl.FRAGMENT_SHADER, frag));
        gl.bindAttribLocation(prog, 0, 'aPos');
        gl.linkProgram(prog);
        if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
        const U = {};
        for (const name of names) U[name] = gl.getUniformLocation(prog, name);
        return { prog, U };
      };
      try {
        this.paint = program(FRAG, ['uRes', 'uTime', 'uJaw', 'uView', 'uPupil']);
        this.look = program(SHOW, ['uPic', 'uRes', 'uView', 'uLight', 'uTime', 'uFade']);
        const buf = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, buf);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
        gl.enableVertexAttribArray(0);
        gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
        this.fbo = gl.createFramebuffer();
      } catch (err) {
        console.warn("Jell-E's grin: couldn't make its shaders.", err);
        return false;
      }
      this.gl = gl;
      this.canvas.addEventListener('webglcontextlost', (e) => {
        e.preventDefault();
        this.ok = false;
        this.hide();
      });
      return true;
    }

    /** The canvas's size, and its pictures': half the screen's pixels. */
    _size() {
      const k = (window.devicePixelRatio || 1) * RES;
      const w = Math.max(Math.round(window.innerWidth * k), 2);
      const h = Math.max(Math.round(window.innerHeight * k), 2);
      if (this.canvas.width !== w || this.canvas.height !== h) {
        this.canvas.width = w;
        this.canvas.height = h;
      }
      return [w, h];
    }

    /** Paints its pictures, one a frame (they're ready long before its first jumpscare). */
    prepare() {
      const step = () => {
        if (!this.ok || this.pics.length >= FRAMES) return;
        this._paint(this.pics.length);
        requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    }

    /** Paints picture `i`: its jaw that far open. */
    _paint(i) {
      const gl = this.gl;
      const [w, h] = this._size();
      const tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
      gl.viewport(0, 0, w, h);
      const { prog, U } = this.paint;
      gl.useProgram(prog);
      const k = i / (FRAMES - 1);
      gl.uniform2f(U.uRes, w, h);
      gl.uniform1f(U.uTime, 3.7); // (its drips, part-way down)
      gl.uniform1f(U.uJaw, JAW[0] + (JAW[1] - JAW[0]) * k);
      gl.uniform3f(U.uView, MIDDLE[0], MIDDLE[1], SPAN * MARGIN);
      gl.uniform1f(U.uPupil, 0.7 - 0.25 * k); // (the wider it laughs, the smaller its pupils)
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      this.pics[i] = tex;
    }

    /** On screen, in your face: `level()` is how loud its laugh is (0..1), for its jaw. */
    show({ level = () => 0 } = {}) {
      if (!this.ok) return false;
      if (!this.pics.length) this._paint(0); // (not ready yet: the rest as it goes, _draw)
      this.level = level;
      this.on = true;
      this.t0 = performance.now();
      this.jaw = JAW[0];
      this.back = 0;
      this.canvas.classList.add('is-on');
      cancelAnimationFrame(this.raf);
      const tick = (now) => {
        if (!this.on) return;
        this.raf = requestAnimationFrame(tick);
        this._draw(now);
      };
      this._draw(this.t0);
      this.raf = requestAnimationFrame(tick);
      return true;
    }

    /** The strobe: 'white' (a flash, lighting it harshly), 'red', 'dark', or nothing. */
    strobe(kind) {
      this.light = [kind === 'white' ? 1 : 0, kind === 'red' ? 1 : 0, kind === 'dark' ? 1 : 0];
    }

    /** Shakes it, about `px` CSS pixels (it settles by itself). */
    jolt(px) {
      this.shake = [(Math.random() * 2 - 1) * px, (Math.random() * 2 - 1) * px];
    }

    hide() {
      this.on = false;
      cancelAnimationFrame(this.raf);
      this.canvas.classList.remove('is-on');
    }

    _draw(now) {
      const gl = this.gl;
      if (this.pics.length < FRAMES) this._paint(this.pics.length); // (its pictures not all painted yet: one more a frame)
      const t = (now - this.t0) / 1000;
      // its jaw, with its laugh: snapping open on each "ha", closing more slowly
      const loud = Math.min(Math.max(this.level() || 0, 0), 1);
      const want = JAW[0] + (JAW[1] - JAW[0]) * Math.pow(loud, 0.7);
      this.jaw += (want - this.jaw) * (want > this.jaw ? 0.6 : 0.22);
      const pic = Math.round(((this.jaw - JAW[0]) / (JAW[1] - JAW[0])) * (FRAMES - 1));
      // its head goes back as it laughs, and it jerks with each "ha"
      this.back += (loud - this.back) * 0.08;
      // it comes at you out of the dark: from further off to filling the screen
      const punch = Math.min((now - this.t0) / PUNCH_MS, 1);
      const across = (1 + 0.7 * Math.pow(1 - punch, 2)) / MARGIN; // (how much of the picture is across the screen)
      // shaking (settling down from each jolt): in pictures
      this.shake[0] *= 0.8;
      this.shake[1] *= 0.8;
      const W = window.innerWidth * MARGIN, H = window.innerHeight * MARGIN; // (a picture, in CSS px)
      const dx = -this.shake[0] / W + 0.004 * Math.sin(t * 37);
      const dy = this.shake[1] / H + (0.018 * this.back - 0.012 * loud + 0.003 * Math.sin(t * 29)) * (W / H) / MARGIN;
      const [w, h] = this._size();
      gl.viewport(0, 0, w, h);
      const { prog, U } = this.look;
      gl.useProgram(prog);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, this.pics[Math.min(Math.max(pic, 0), this.pics.length - 1)]);
      gl.uniform1i(U.uPic, 0);
      gl.uniform2f(U.uRes, w, h);
      gl.uniform3f(U.uView, dx, dy, across);
      gl.uniform3f(U.uLight, ...this.light);
      gl.uniform1f(U.uTime, t);
      gl.uniform1f(U.uFade, Math.min(punch * 1.6, 1));
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
  }

  window.JellEGrin = Grin;
})();
