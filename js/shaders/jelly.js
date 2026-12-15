/*
 * The jelly creature.
 *
 * The body is a (near) signed distance field: a chain of spheres along the
 * spine, merged with a normalised exponential soft-min. Because every sphere
 * overlaps many neighbours, the result is a perfectly smooth, continuously
 * curved surface — important, because mirror-like highlights expose every
 * kink. The droplets are blended in with a polynomial smooth-min so they stay
 * connected by gooey strands. As a desktop pet it can also turn into a shape
 * for a moment (js/sim/morph.js): its field then blends over to the shape's.
 * Dancing (js/sim/dance.js), its body is squashed, stretched and leant as
 * it's drawn (uWarp: its droplets aren't, they've left it), and its colour
 * turned (uTint). A droplet can have a colour of its own (uDropTint: the
 * musical ones, js/sim/dj.js). Zoomed in (js/sim/close-up.js), the whole of
 * it is drawn bigger (uCloseUp).
 *
 * Each pixel first works out what's near enough to matter to it (the body?
 * which droplets?) and only sums those: a droplet across the canvas costs
 * the pixels of the body nothing, and pixels with nothing near them are done
 * at once.
 *
 * The camera looks straight down the z axis and the shape is symmetric around
 * z = 0, so a pixel is inside the creature exactly when the SDF at z = 0 is
 * negative. We then bisect for the surface height, take the normal, and shade:
 * refraction of the wallpaper, absorption + scattering inside the jelly,
 * reflections of a few soft-box lights, rim glow and a little iridescence.
 *
 * Output is premultiplied colour + alpha. In the browser it is always opaque
 * (the wallpaper is drawn around the creature). As a desktop pet everything
 * around the creature is transparent apart from its glow and drop shadow.
 */
(function (J) {
  'use strict';
  J.shaders = J.shaders || {};

  // The most the shader takes of each (pasted into it below, so they're only written here).
  J.shaders.MAX_BODY = 32;  // spheres along the spine: its nodes plus one between each pair
  J.shaders.MAX_LOBES = 8;
  J.shaders.MAX_DROPS = 24; // droplets, plus the desktop pet's buds that are near it (js/sim/buds.js)

  J.shaders.jelly = /* glsl */ `#version 300 es
precision highp float;

in vec2 vUv;
out vec4 fragColor;

#define MAX_BODY ${J.shaders.MAX_BODY}
#define MAX_LOBES ${J.shaders.MAX_LOBES}
#define MAX_DROPS ${J.shaders.MAX_DROPS}
#define TAU 6.28318530718

uniform vec2      uResolution;
uniform float     uTime;
uniform vec3      uView;               // xy = world position of the canvas centre, z = world units per pixel
uniform sampler2D uBackground;
uniform vec4      uBgMap;              // world position -> background uv: uv = p * xy + zw
uniform float     uLodBias;            // matches the blur to the background texture's resolution
uniform vec4      uPet;                // x = 1 for the desktop pet, y = opacity, z = shadow strength
uniform vec4      uBody[MAX_BODY];     // xy = position, z = radius, w = log weight
uniform int       uBodyCount;
uniform float     uBodyK;              // softness of the body blend
uniform vec4      uLobes[MAX_LOBES];   // xy = position, z = radius, w = blend
uniform int       uLobeCount;
uniform vec4      uDrops[MAX_DROPS];   // xy = position, z = radius, w = blend
uniform int       uDropCount;
uniform vec4      uDropTint[MAX_DROPS]; // a droplet's own colour: x = turn of hue, y = saturation, z = brightness (0: it has none, it's Jell-E's colour), w = how much brighter its glow is
uniform vec3      uBodyBound;          // a circle around the body and its lobes, before it's squashed: xy = centre, z = radius (negative: there's no body)
uniform float     uClear;              // 0 = jelly; 1 = clear (a pet's bud on a text field: the text behind it shows)
uniform vec4      uBounds;             // xy = min, zw = max (world units)
uniform float     uZTop;               // highest the surface can reach

// Turned into a shape for a moment (js/sim/morph.js): a texture of the shape,
// with the distance to its outline (negative inside) and how puffed up it is.
uniform sampler2D uMorphTex;
uniform vec4      uMorph;              // xy = where its centre is, z = how far morphed (0 = Jell-E, 1 = the shape), w = puff height
uniform vec4      uMorphMap;           // world position -> texture uv: uv = (p - uMorph.xy) * xy + zw
uniform vec2      uMorphScale;         // x = texture distances -> world units, y = texels per side

// A desktop pet's bud sitting on the desktop (js/sim/buds.js) shows the real
// desktop through itself, from a picture of it the app takes.
uniform sampler2D uBackdrop;
uniform vec4      uBackdropMap;        // world position -> backdrop uv: uv = p * xy + zw
uniform vec2      uBackdropMix;        // x = how much of it shows (0 = none: refract the swirl), y = its mip bias
// A pet's bud reading (js/sim/buds.js): shaped like a magnifying glass, a
// ring of jelly with a handle, and through its glass the page under it,
// magnified (from the backdrop picture).
uniform vec4      uLens;               // xy = the glass's centre, z = the ring's radius (0: no glass), w = how thick the ring is (its radius)
uniform vec4      uLensHandle;         // xy = which way the handle points, z = how long it is, w = how thick (its radius)
uniform vec2      uLensMag;            // x = how much the glass magnifies, y = how much of the glass there is (0..1)
${J.shaders.hidden}
// the face (values come from js/sim/face.js)
uniform vec4      uFace;               // xy = centre, z = size of one face unit, w = tilt
uniform vec4      uFaceLook;           // xy = look direction, z = eyes open (0 = ^ ^), w = blink
uniform vec4      uFaceMood;           // x = mouth open (0 = ω), y = joy marks, z = blush, w = squint (concentrating)
uniform vec4      uFaceShape;          // x = open mouth's width (-1 narrow .. 1 wide), y = how round it is (an "o"), z = closed eyes calm (‿) rather than happy (^), w = its anger mark
uniform vec4      uFaceFeel;           // its feelings (js/sim/feel.js): x = sad (worried brows, drooping eyes, a little frown), y = eyes shining (wet, or starry), z = its lip trembling, w = cross (brows down, glaring eyes, a pout)
uniform vec4      uFaceTears;          // a tear under each eye: xy = the left one's size (0: none) and how far down the cheek it has rolled (0..1), zw = the right one's
uniform vec4      uFaceAlarm;          // x = scared (eyes wide and white, tiny pupils, a wobbly mouth), y = a sweat drop by its head, z = excited, starry eyes, w = dark lines down over its forehead (terrified, or utterly grossed out)
uniform vec2      uFaceIck;            // disgusted: x = how much (one eye screwed up, a crooked grimace), y = its tongue out ("bleh!")
uniform vec4      uFaceEvil;           // evil: x = how much (its other face: black sunken eyes, a grin far too wide, full of teeth), y = how far its grin has spread, z = how big its white pupils are (1: as usual), w = its eyes coming to life
uniform float     uFaceShow;           // how much of its face shows (1: all; turning back from evil, its evil face melts away and its cute one fades in: js/sim/feel.js cleanse)
uniform float     uFaceFrown;          // beaten at its revenge (js/sim/feel.js: defeated): its evil grin turned over, a gaping frown (0 or 1)
uniform vec2      uFaceCreep;          // caught you cheating (js/sim/feel.js): x = its sweet smile spreading far too wide, parting on little teeth (0..1), y = the light gone out of its eyes (0..1)

// Zoomed in (js/sim/close-up.js): all of it drawn uCloseUp.z times as big
// around uCloseUp.xy, undone: what's drawn at p is what's at
// uCloseUp.xy + (p - uCloseUp.xy) / uCloseUp.z. (z = 1: its usual size.)
uniform vec3      uCloseUp;

// Dancing (js/sim/dance.js): the squash, stretch and lean of its body (not
// of its droplets), undone: the body drawn at p is the body at
// uWarpPivot + mat2(uWarp) * (p - uWarpPivot).
uniform vec4      uWarp;
uniform vec2      uWarpPivot;
// ...and its colour: a turn of hue, a saturation and a brightness (identity
// otherwise), and how much brighter its glow is.
uniform mat3      uTint;
uniform float     uGlow;
// Evil (js/sim/feel.js): x = how far it has gone dark (tar, a red glow,
// veins), y = glitching (bands of it slip sideways), z = which way (a
// random number), w = its heartbeat (0..1, throbbing).
uniform vec4      uEvil;

// What's near this pixel, worked out once (in main): the body, and which
// droplets. The rest is too far off to make any difference to it.
const float REACH = 0.12;  // how far past its surface something still shows (its glow, its shadow)
bool  gBody;
int   gNear[MAX_DROPS];
int   gNearCount;
// ...and its colour here: Jell-E's of the moment, or a droplet's own.
mat3  gTint;
float gGlow;

// Where on its body (dancing: squashed, stretched, leant) the point drawn at q is.
vec2 warped(vec2 q) { return uWarpPivot + mat2(uWarp.xy, uWarp.zw) * (q - uWarpPivot); }

// A droplet's own colour (uDropTint) as a matrix, like uTint (js/render/renderer.js: _tintMatrix).
mat3 tintOf(vec4 t) {
  float a = t.y * cos(t.x);
  float b = t.y * sin(t.x) * 0.57735027;
  float d = (1.0 - a) / 3.0;
  return t.z * mat3(a + d, d + b, d - b,  d - b, a + d, d + b,  d + b, d - b, a + d);
}

const vec2 KEY_DIR = vec2(-0.6, 0.8);          // toward the key light, screen space
const vec2 SHADOW_OFFSET = vec2(0.016, -0.03);
const float SHADOW_FAR = 0.1;                  // further than this from the surface, the shadow has faded out
const float CRISP = 0.75;                      // edges fade over this many pixels each side (1: softer; 0.5: jagged)

const vec3 INK      = vec3(0.012, 0.010, 0.085);  // dark indigo lines
const vec3 IRIS     = vec3(0.050, 0.200, 0.900);  // the glow low in its open eyes
const vec3 MOUTH    = vec3(0.060, 0.006, 0.050);  // inside of the open mouth
const vec3 TONGUE   = vec3(0.850, 0.170, 0.300);
const vec3 BLUSH    = vec3(1.000, 0.220, 0.520);
const vec3 JOY      = vec3(0.300, 0.720, 1.000);  // the glowing joy marks
const vec3 TEAR     = vec3(0.620, 0.900, 1.350);  // a tear: paler and brighter than the jelly it's on
const vec3 ANGER    = vec3(1.000, 0.060, 0.120);  // its anger mark (red, whatever colour it has gone)
const vec3 SCLERA   = vec3(0.930, 0.960, 1.000);  // the whites of its eyes, scared
const vec3 STAR     = vec3(2.000, 1.850, 1.300);  // the stars in its eyes, excited (bright: they glow)
const vec3 SWEAT    = vec3(0.550, 0.850, 1.350);  // a sweat drop

// ------------------------------------------------------- shared shapes ----
// (the face's, which evil's shape uses too: see map)

mat2 rot2(float a) { float c = cos(a), s = sin(a); return mat2(c, s, -s, c); }

// Cheap ellipse distance (good enough for small shapes). By Inigo Quilez.
float sdEllipse(vec2 p, vec2 r) {
  float k0 = length(p / r);
  float k1 = length(p / (r * r));
  return k0 * (k0 - 1.0) / max(k1, 1e-5);
}

float hash1(float n) { return fract(sin(n * 91.3458) * 47453.5453); }

vec2 toFace(vec2 p) {
  return rot2(-uFace.w) * (p - uFace.xy) / uFace.z;
}

// -------------------------------------------------------- evil's mouth ----
// Evil (js/sim/feel.js): its grin is a real hollow in the jelly, with real
// teeth standing in it, and its eyes are sunk in real hollows, eyeballs
// bulging in them. The same shapes give the jelly its shape there (map:
// evilShape) and the face its colours (evilFace), so they line up. Face
// units: 1.0 = one blob radius, around the face's middle, +y up.

// The grin: between two circles through its corners, the bottom of one its
// top lip, the other's its bottom lip. Measured from the top lip's circle's
// middle: how far out (r) and which way (a, 0 straight down), so its teeth
// stand across it, the way it curves.
struct Grin {
  float r, a, ca, sa;  // how far out, which way (and its cos and sin)
  float R2, low, gap;  // the top lip (r = R2), the bottom lip, and how far apart they are, shut
  float corner;        // the way to its corners
  float mouth;         // how far outside the grin's outline (negative: inside)
  float u, au;         // which way, -1 (a corner) .. 1 (the other)
  float yt, yl;        // the top lip's middle and the bottom lip's (y)
  float k1, k2, R1;    // the circles' middles (y) and the bottom lip's radius
};

// m: from the face's middle; grin: how far it has spread (0..1); jaw: how far open (0..1)
Grin grinAt(vec2 m, float grin, float jaw) {
  Grin G;
  float W = mix(0.16, 0.6, grin);        // half as wide as it is
  float yc = mix(-0.1, 0.13, grin);      // its corners: up by its eyes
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

// The tooth nearest to where G is: its outline's distance (face units,
// negative inside), where in it this is (x: across, -1..1; t: root 0 to tip
// 1), which it is (k: its number along the row; n: 0 the front ones, 1, 2
// the canine, ...; row: 0 top, 1 bottom) and half its width.
struct Tooth { float d, x, t, k, n, row, halfw; };

Tooth toothAt(Grin G) {
  Tooth best = Tooth(1e3, 0.0, 0.0, 0.0, 0.0, 0.0, 0.01);
  // (more of them, and thinner, out toward the corners)
  const float N = 14.0;
  float c = N * sign(G.u) * (G.au + 0.9 * G.au * G.au * G.au) / 1.9;
  float cw = G.r * G.corner * 1.9 / (N * (1.0 + 2.7 * G.au * G.au)); // a tooth's width here
  float gum = 0.1 * G.gap;
  for (int row = 0; row < 2; row++) {
    float cc = c + (row == 0 ? 0.0 : 0.5);
    float k = floor(cc);
    float n = row == 0 ? (k < 0.0 ? -k - 1.0 : k) : abs(k);
    if (hash1(k * 3.3 + float(row) + 1.0) > 0.94 && n > 1.0) continue; // (one missing here and there)
    float h = hash1(k + (row == 0 ? 3.1 : 47.7));
    float f = fract(cc) - 0.5;
    // Real ones: in front two wide, flat incisors (a little gap between
    // them), narrower ones beside them, then a pointed canine, then rounder,
    // shorter ones going back.
    bool canine = n == 2.0;
    float incisor = 1.0 - step(1.5, n);
    float hw = (0.39 - 0.03 * (1.0 - incisor) + 0.05 * (h - 0.5)) * cw;
    float from = row == 0 ? G.r - G.R2 : G.low - G.r;     // (from the lip it grows from)
    float root = gum * (0.75 + 1.2 * abs(f));               // (the gum comes down further between them)
    float len = (n == 0.0 ? 1.0 : n == 1.0 ? 0.95 : canine ? 1.1 : 0.85 + 0.2 * h) * (row == 0 ? 1.12 : 0.8);
    float tip = 0.5 * G.gap * len * (1.0 + 0.1 * h) + 0.004;
    float crook = 0.2 * (hash1(k + 5.3) - 0.5);             // (crooked)
    vec2 tp = vec2(f * cw - crook * (from - root), from - 0.5 * (root + tip));
    float halfLen = max(0.5 * (tip - root), 1e-4);
    float w = clamp(tp.y / halfLen, -1.0, 1.0);
    float narrow = 1.0 - (canine ? 0.75 : 0.45) * smoothstep(0.0, 1.0, w); // (narrowing to a point)
    vec2 hb = vec2(hw * narrow, halfLen);
    float rr = min(0.4 * hb.x, hb.y);
    vec2 dq = abs(tp) - hb + rr;
    float d = length(max(dq, 0.0)) + min(max(dq.x, dq.y), 0.0) - rr;
    if (d < best.d) best = Tooth(d, clamp(tp.x / hb.x, -1.0, 1.0), clamp((from - root) / max(tip - root, 1e-3), 0.0, 1.0), k, n, float(row), hb.x);
  }
  best.d = max(best.d, G.mouth);
  return best;
}

// ---------------------------------------------------------------- SDF ----

// Smooth minimum (cubic, by Inigo Quilez): two shapes melt together where
// they're within SMIN_REACH * k of each other, k / 4 deep where they meet.
// The cubic keeps the surface's curvature unbroken across the join, not just
// its slope: where it jumps, a reflection running over the join gets a kink,
// and a lamp's breaks into pointed slivers.
const float SMIN_REACH = 1.5;
float smin(float a, float b, float k) {
  k *= SMIN_REACH;
  float h = max(k - abs(a - b), 0.0) / k;
  return min(a, b) - h * h * h * k * (1.0 / 6.0);
}
float smax(float a, float b, float k) { return -smin(-a, -b, k); }

// Beaten at its revenge (uFaceFrown): its grin turned upside down, a
// gaping frown, the top of its arch just under its eyes. m as for grinAt:
// mirrored about (yl - 0.02) / 2, so the grin's bottom lip is the arch.
vec2 frownM(vec2 m, float grin, float jaw) {
  if (uFaceFrown < 0.5) return m;
  float yt = mix(-0.11, -0.12, grin);
  float yl = yt - mix(0.06, 0.36, grin) - 0.22 * jaw;
  m.y = yl - 0.02 - m.y;
  return m;
}

// Evil: carves its grin and its eye sockets into the field d at b (a
// point on its body), and stands its teeth and its eyeballs in them: real
// hollows and real teeth, so its light and its gloss go over them as they
// would. Its colours are evilFace's.
float evilShape(vec3 b, float d) {
  vec2 q = toFace(b.xy);
  if (abs(q.x) > 0.85 || q.y > 0.45 || q.y < -0.75) return d;
  float s = uFace.z;                   // (a face unit, in world units)
  float e = uFaceEvil.x * uFaceShow;   // (how much: as it comes, and as its old face flickers through; melting away, turning back)
  float d0 = d;                        // (where its surface was)
  vec2 feat = uFaceLook.xy * vec2(0.06, 0.04);
  // its eyes: sunk in hollows, the eyeballs bulging in them
  for (int i = 0; i < 2; i++) {
    float sg = i == 0 ? -1.0 : 1.0;
    vec2 c = q - vec2(sg * 0.3, 0.17 + (i == 0 ? 0.0 : 0.01)) - feat * 0.5;
    float socket = sdEllipse(c - vec2(0.0, -0.015), vec2(0.17, 0.14)) * s;
    d = smax(d, min(d0 + 0.07 * s * e, -socket), 0.06 * s * e + 1e-5);
    float big = i == 0 ? 1.07 : 0.95;
    float eye = big * sdEllipse((c - feat * 0.5) / big, vec2(0.115, 0.088)) * s;
    d = min(d, smax(d0 + 0.025 * s + 0.1 * s * (1.0 - e), eye, 0.06 * s));
  }
  // its grin: a hollow down from its lips (rounded off), and its teeth
  // standing in it, their tops just under where its surface was in front,
  // further down toward the corners (further back in its mouth)
  Grin G = grinAt(frownM(q - feat * 0.6, uFaceEvil.y, uFaceMood.x), uFaceEvil.y, uFaceMood.x);
  if (G.mouth < 0.15) {
    d = smax(d, min(d0 + 0.22 * s * e, -G.mouth * s), 0.07 * s * e + 1e-5);
    Tooth T = toothAt(G);
    float top = (0.03 + 0.09 * G.au * G.au) * s + 0.3 * s * (1.0 - e);
    d = min(d, smax(d0 + top, T.d * s, 0.3 * T.halfw * s));
  }
  return d;
}

// Soft union of all body spheres: -k * log(sum(w * exp(-d / k))).
// The weights (computed in renderer.js from the sphere spacing) cancel the
// swelling a plain soft-min would add, so the radii stay true to the profile.
float bodySdf(vec3 p) {
  float sum = 0.0;
  for (int i = 0; i < MAX_BODY; i++) {
    if (i >= uBodyCount) break;
    vec4 b = uBody[i];
    float d = length(p - vec3(b.xy, 0.0)) - b.z;
    sum += exp(b.w - d / uBodyK);
  }
  return -uBodyK * log(max(sum, 1e-30));
}

// A smooth (cubic B-spline) lookup in the shape's texture, made of four
// bilinear ones. Plain bilinear lookups would crease the surface at every
// texel, and the mirror-like highlights would show each crease.
vec2 morphTexture(vec2 uv) {
  float n = uMorphScale.y;
  vec2 t = uv * n - 0.5;
  vec2 i = floor(t);
  vec2 f = t - i;
  vec2 f2 = f * f;
  vec2 f3 = f2 * f;
  vec2 w0 = (1.0 - 3.0 * f + 3.0 * f2 - f3) / 6.0;
  vec2 w1 = (4.0 - 6.0 * f2 + 3.0 * f3) / 6.0;
  vec2 w3 = f3 / 6.0;
  vec2 w2 = 1.0 - w0 - w1 - w3;
  vec2 g0 = w0 + w1;
  vec2 g1 = w2 + w3;
  vec2 h0 = (i - 0.5 + w1 / g0) / n;
  vec2 h1 = (i + 1.5 + w3 / g1) / n;
  return g0.y * (g0.x * textureLod(uMorphTex, h0, 0.0).rg + g1.x * textureLod(uMorphTex, vec2(h1.x, h0.y), 0.0).rg)
       + g1.y * (g0.x * textureLod(uMorphTex, vec2(h0.x, h1.y), 0.0).rg + g1.x * textureLod(uMorphTex, h1, 0.0).rg);
}

// The shape it's turning into: its outline, puffed up like a balloon.
// (The puff reaches a little past the outline, so right at the outline the
// side of the shape is a short wall, and the rim is round, not a thin edge.)
float morphSdf(vec3 p) {
  vec2 uv = (p.xy - uMorph.xy) * uMorphMap.xy + uMorphMap.zw;
  float edge = 0.5 / uMorphScale.y;
  vec2 q = clamp(uv, edge, 1.0 - edge);
  vec2 s = morphTexture(q);
  // (past the edge of the texture, add how far past it is)
  float d = s.x * uMorphScale.x + length((uv - q) / uMorphMap.xy);
  float h = uMorph.w * sqrt(max(s.y, 0.0));
  return max(d, abs(p.z) - h);
}

float map(vec3 p) {
  p.z *= 1.08; // a touch flatter than round, like jelly resting on glass

  float d = 1e3;
  if (gBody) {
    // (dancing: the body is squashed, stretched and leant)
    vec3 b = vec3(warped(p.xy), p.z);
    d = bodySdf(b);

    // lobes: soft bulges that make the outline lumpy and liquid
    for (int i = 0; i < MAX_LOBES; i++) {
      if (i >= uLobeCount) break;
      vec4 L = uLobes[i];
      d = smin(d, length(b - vec3(L.xy, 0.0)) - L.z, L.w);
    }

    // turned into a shape: blend over to it
    if (uMorph.z > 0.0) d = mix(d, morphSdf(b), uMorph.z);

    // evil: its grin and its eyes carved into it, its teeth and its eyeballs in them
    if (uFaceEvil.x > 0.0) d = evilShape(b, d);
  }

  // the droplets near this pixel (where they are: they don't squash with the body)
  for (int i = 0; i < MAX_DROPS; i++) {
    if (i >= gNearCount) break;
    vec4 D = uDrops[gNear[i]];
    d = smin(d, length(p - vec3(D.xy, 0.0)) - D.z, D.w);
  }

  // a magnifying glass: a ring (a torus lying flat) and its handle (a
  // capsule, a little thicker toward its end), melted together
  if (uLens.z > 0.0) {
    vec2 v = p.xy - uLens.xy;
    float ring = length(vec2(length(v) - uLens.z, p.z)) - uLens.w;
    vec2 a = uLens.xy + uLensHandle.xy * uLens.z;
    vec3 pa = p - vec3(a, 0.0);
    vec3 ba = vec3(uLensHandle.xy * uLensHandle.z, 0.0);
    float h = clamp(dot(pa, ba) / max(dot(ba, ba), 1e-8), 0.0, 1.0);
    float handle = length(pa - ba * h) - uLensHandle.w * (0.85 + 0.3 * h);
    d = smin(d, smin(ring, handle, uLens.w * 0.6), uLens.w * 0.8);
  }

  // slow, soft undulation of the surface so it never looks frozen
  d += 0.0012 * sin(p.x * 23.0 + uTime * 1.3) * sin(p.y * 19.0 - uTime * 1.1) * cos(p.z * 17.0 + uTime * 1.7);
  return d;
}

// Height of the top surface above the pixel (inside is below it); d0 is the
// field at the pixel itself (z = 0, negative). Halving the gap a few times
// gets close; where a straight line between the last two crosses zero is
// then nearer the surface than twice as many halvings would get (the field
// is all but straight over so short a gap), and each step saved is a whole
// map() for every pixel of the jelly.
float surfaceHeight(vec2 p, float d0) {
  float lo = 0.0;
  float hi = uZTop;
  float flo = d0;
  float fhi = 0.0;   // (0: not known yet)
  for (int i = 0; i < 7; i++) {
    float mid = 0.5 * (lo + hi);
    float f = map(vec3(p, mid));
    if (f < 0.0) { lo = mid; flo = f; } else { hi = mid; fhi = f; }
  }
  return fhi > 0.0 ? lo - flo * (hi - lo) / (fhi - flo) : 0.5 * (lo + hi);
}

vec3 calcNormal(vec3 p) {
  const vec2 k = vec2(1.0, -1.0);
  const float e = 0.0015;
  return normalize(k.xyy * map(p + k.xyy * e) +
                   k.yyx * map(p + k.yyx * e) +
                   k.yxy * map(p + k.yxy * e) +
                   k.xxx * map(p + k.xxx * e));
}

// ----------------------------------------------------------- lighting ----

// How far the reflection swings from one pixel to the next here (radians):
// it goes by how fast the surface turns, which for jelly lying on the glass
// is about a pixel over its height. Set in main().
float gFoot;
// How much of the lamps the surface shows here: all of them, except over the
// face, where they're only faint. A lamp's bright reflection next to an eye,
// or across the mouth, reads as a scratch on it. Set in main().
float gLamps;

// Soft-box light floating above the scene: a rounded rectangle. R is the
// reflected ray.
//
// On a blob this small a light's reflection is only a few pixels across, and
// on a droplet less than one, so its edge is never drawn sharper than the
// pixels can show (it would come out jagged, and flicker as the jelly
// wobbles): it fades over at least a pixel, and a reflection smaller than a
// pixel is dimmed to the light it would really send that pixel.
float softbox(vec3 R, vec2 center, vec2 halfSize, float angle, float soft) {
  if (R.z <= 0.02) return 0.0;
  vec2 dir = R.xy / R.z;
  vec2 q = dir - center;
  float c = cos(angle), s = sin(angle);
  q = mat2(c, -s, s, c) * q;
  vec2 u = q / halfSize;
  vec2 u2 = u * u;
  float l = sqrt(sqrt(dot(u2, u2)));          // (x^4 + y^4)^(1/4): 1 on the light's edge
  // how much l changes across one pixel
  float de = gFoot * (1.0 + dot(dir, dir)) * length(u2 * u / halfSize) / max(l * l * l, 1e-4);
  float w = max(soft, CRISP * de);
  return (1.0 - smoothstep(-w, w, l - 1.0)) * min(1.0, 4.0 / (de * de + 1e-4));
}

// outward: direction the surface faces in screen space (normalised n.xy).
vec3 environment(vec3 R, vec2 outward) {
  // dim dome: deep blue around, brighter blue overhead
  vec3 env = mix(vec3(0.004, 0.02, 0.12), vec3(0.05, 0.16, 0.6), smoothstep(-0.2, 1.0, R.z * 0.6 + R.y * 0.4));

  // a wide, dim panel overhead: a faint sheen across the top of the blob,
  // with an edge (the crisp line where it ends shows off the surface's curve)
  vec3 lamps = vec3(0.7, 0.82, 1.0) * 4.2 * softbox(R, vec2(0.15, 2.3), vec2(1.7, 0.9), 0.08, 0.05);
  // key light (upper left): a rounded glossy oval on the blob's shoulder
  lamps += vec3(1.0, 1.0, 1.04) * 70.0 * softbox(R, vec2(-0.95, 1.05), vec2(0.56, 0.31), 0.8, 0.1);
  // its little companion, lower on the left side
  lamps += vec3(1.0, 1.0, 1.04) * 55.0 * softbox(R, vec2(-1.5, 0.5), vec2(0.2, 0.13), 1.2, 0.14);
  // smaller window light (upper right): secondary highlights
  lamps += vec3(0.9, 0.95, 1.0) * 55.0 * softbox(R, vec2(0.6, 1.0), vec2(0.3, 0.15), -0.5, 0.12);
  // tiny hard light: sparkle dots
  lamps += vec3(1.0) * 50.0 * softbox(R, vec2(-0.05, 1.3), vec2(0.08, 0.07), 0.0, 0.2);
  env += lamps * gLamps;
  // cool fill from the lower right
  env += vec3(0.25, 0.6, 1.0) * 12.0 * softbox(R, vec2(1.0, -0.75), vec2(0.6, 0.16), -0.6, 0.3);

  // horizon: what the silhouette reflects. (The side is taken from the
  // surface normal, not from R.xy: right at the silhouette R.xy shrinks to 0
  // and its direction flickers, which showed up as a dashed edge.)
  float side = dot(outward, KEY_DIR);
  float horizon = smoothstep(0.5, 0.0, R.z);
  env += mix(vec3(0.12, 0.35, 1.0), vec3(0.9, 0.95, 1.0), smoothstep(0.2, 1.0, side))
       * horizon * (0.6 + 2.2 * smoothstep(0.1, 1.0, side));
  return env;
}

// ---------------------------------------------------------------- face ----
// Everything here is in "face units": 1.0 = one blob radius, origin at the
// face centre, +y up.


// Arc of a circle (radius ra, thickness rb) around +y, half-opening 'ha'
// radians: a ∩ shape. By Inigo Quilez.
float sdArc(vec2 p, float ha, float ra, float rb) {
  vec2 sc = vec2(sin(ha), cos(ha));
  p.x = abs(p.x);
  return ((sc.y * p.x > sc.x * p.y) ? length(p - sc * ra) : abs(length(p) - ra)) - rb;
}

float sdSegment(vec2 p, vec2 a, vec2 b, float r) {
  vec2 pa = p - a, ba = b - a;
  float h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0);
  return length(pa - ba * h) - r;
}

// A teardrop standing up: a circle (radius r1) at the bottom, narrowing to
// a round tip (radius r2) h above it. By Inigo Quilez.
float sdUnevenCapsule(vec2 p, float r1, float r2, float h) {
  p.x = abs(p.x);
  float b = (r1 - r2) / h;
  float a = sqrt(1.0 - b * b);
  float k = dot(p, vec2(-b, a));
  if (k < 0.0) return length(p) - r1;
  if (k > a * h) return length(p - vec2(0.0, h)) - r2;
  return dot(p, vec2(a, b)) - r1;
}

float hash2(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
// (another, with no pattern in it over the screen's pixels: by Dave Hoskins)
float hash22(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

// Smooth value noise (0..1): blotches.
float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash2(i), hash2(i + vec2(1.0, 0.0)), f.x), mix(hash2(i + vec2(0.0, 1.0)), hash2(i + vec2(1.0, 1.0)), f.x), f.y);
}


// Premultiplied "over" compositing of one layer onto acc.
void layer(inout vec4 acc, vec3 col, float a) {
  acc = vec4(col * a + acc.rgb * (1.0 - a), a + acc.a * (1.0 - a));
}

// For shadeJelly, from evilFace: how much of this pixel's face is something
// solid (its teeth, its eyes), to be lit as the jelly is, and how shiny.
float gSolid;
float gShine;
// ...and how its skin folds here (round its eyes and lips): which way its
// surface tilts (for its light: shadeJelly's evilBumps)
vec2 gFold;

// Its evil face (uFaceEvil), in face units around its middle (q): the
// colours on the shapes evilShape gives the jelly there (map). Its eyes sunk in
// shadow, glossy and black, with a white pupil that stares at you (and
// shrinks to a pinprick as you come close); its grin a hollow, lips
// stretched back, dark inside, over gums and real teeth, uneven and
// yellowed. Nothing is outlined, and nothing glows: the light on them is
// the jelly's (shadeJelly). jaw: how far its jaw is open (talking, or
// lunging): the teeth part, onto a dark throat.
vec4 evilFace(vec2 q, float aa, vec2 look, float jaw) {
  vec4 acc = vec4(0.0);
  float pupil = uFaceEvil.z;
  float alive = uFaceEvil.w;                             // its eyes coming to life, as it turns
  vec2 feat = look * vec2(0.06, 0.04);

  // ---- its eyes
  for (int i = 0; i < 2; i++) {
    float s = i == 0 ? -1.0 : 1.0;
    vec2 e = q - vec2(s * 0.3, 0.17 + (i == 0 ? 0.0 : 0.01)) - feat * 0.5;
    // in shadow in their hollows (darkest in the middle), dark bags under them
    float dS = sdEllipse(e - vec2(0.0, -0.015), vec2(0.2, 0.17));
    layer(acc, vec3(0.0), 0.7 * smoothstep(0.1, -0.08, dS));
    // folds of skin round them, ring after ring, dark in their creases
    float band = smoothstep(0.16, 0.05, dS) * smoothstep(-0.07, 0.0, dS);
    float ang = atan(e.y, e.x);
    float ring = dS * 48.0 + 1.2 * sin(ang * 3.0 + s) + 0.7 * sin(ang * 7.0 - 2.0 * s);
    float uneven = 0.5 + 0.5 * sin(ang * 5.0 + 3.0 * s);
    layer(acc, vec3(0.006, 0.0, 0.002), 0.4 * band * uneven * smoothstep(0.3, 0.95, sin(ring)));
    gFold += rot2(uFace.w) * normalize(e + 1e-4) * cos(ring) * 0.22 * band * uneven;
    layer(acc, vec3(0.02, 0.006, 0.01), 0.4 * smoothstep(0.06, -0.02, sdEllipse(e - vec2(0.0, -0.12), vec2(0.17, 0.07))));
    // the eye: wide, staring, black and glossy, a little bigger on one side
    float big = i == 0 ? 1.07 : 0.95;
    vec2 ee = (e - feat * 0.5) / big;
    float dE = big * sdEllipse(ee, vec2(0.115, 0.088));
    float inEye = smoothstep(aa, -aa, dE);
    // (sore under it, softly; its lower lid wet)
    layer(acc, vec3(0.05, 0.003, 0.007), 0.5 * smoothstep(0.05, 0.0, dE));
    layer(acc, vec3(0.32, 0.22, 0.21), 0.45 * smoothstep(0.009, 0.0, abs(dE - 0.004)) * smoothstep(-0.02, -0.07, ee.y));
    layer(acc, vec3(0.006, 0.005, 0.006), inEye);
    // its pupil: white, staring at you (where your cursor is), a faint grey
    // ring round it, and paler in the middle
    vec2 pc = ee - look * vec2(0.05, 0.035);
    float pr = 0.032 * pupil;
    float dP = length(pc * vec2(1.0, 0.95)) - pr;
    layer(acc, vec3(0.16, 0.16, 0.17), 0.6 * alive * inEye * smoothstep(0.012, 0.0, abs(dP - 0.012)));
    layer(acc, mix(vec3(0.62, 0.62, 0.6), vec3(0.9, 0.9, 0.88), smoothstep(0.0, -0.6 * pr, dP)), alive * inEye * smoothstep(aa, -aa, dP));
    gShine = max(gShine, 0.35 * inEye);
  }

  // ---- its grin
  vec2 gm = frownM(q - feat * 0.6, uFaceEvil.y, jaw); // (beaten: a frown)
  Grin G = grinAt(gm, uFaceEvil.y, jaw);
  // drool, off its bottom lip: strings of spit, clear and wet (you see its skin
  // through them). Each hangs straight down, whichever way its head is tilted,
  // swaying a little, and slowly stretches, getting thinner as it goes, a bead
  // swelling at its end and little pearls sliding down it; then the bead lets
  // go and falls, and what's left of the string springs back up. It's lit as
  // a round, wet thread is: milky at its edges and nearly clear in the middle,
  // a glint running down the side the light's on, light gathered in the bead.
  vec2 down = rot2(-uFace.w) * vec2(0.0, -1.0);
  vec2 side = vec2(-down.y, down.x);
  for (int i = 0; i < 5; i++) {
    if (uFaceFrown > 0.5) break; // (frowning: nothing hangs off a lip that isn't there)
    float fi = float(i);
    float at = G.corner * (mix(-0.6, 0.55, fi / 4.0) + 0.09 * (hash1(fi + 70.0) - 0.5));
    float ro = (G.k2 - G.k1) * cos(at);
    float lip = ro + sqrt(max(ro * ro - (G.k2 - G.k1) * (G.k2 - G.k1) + G.R1 * G.R1, 0.0));
    vec2 from = vec2(0.0, G.k2) + feat * 0.6 + lip * vec2(sin(at), -cos(at)) + vec2(0.0, 0.012);
    vec2 o = q - from;
    float along = dot(o, down);
    float across = dot(o, side);
    if (abs(across) > 0.08 || along < -0.05 || along > 0.8) continue; // (nowhere near this one)
    float full = uFaceEvil.y * mix(0.13, 0.3, hash1(fi + 11.0)); // as long as it gets
    float c = fract(uTime / mix(6.0, 11.0, hash1(fi + 5.0)) + hash1(fi + 23.0)); // where it is in its stretching and letting go
    float grow = min(c / 0.8, 1.0);
    float back = smoothstep(0.8, 0.84, c);
    float stretch = mix(0.2 + 0.8 * grow * grow, 0.2 + 0.07 * sin((c - 0.8) * 95.0) * exp(-(c - 0.8) * 28.0), back);
    float len = full * stretch;
    float s = clamp(along / max(len, 1e-3), 0.0, 1.0);
    float neck = mix(0.015, 0.0075, stretch);               // (thinner the further it's stretched)
    float wide = mix(0.03, neck, smoothstep(0.0, 0.3, s)); // (flaring into its lip)
    float bead = mix(mix(0.016, 0.029, grow), 0.013, back);
    vec2 pt = vec2(across - 0.014 * sin(uTime * 1.3 + fi * 2.1) * s * s * stretch, along); // (it sways, most at its end)
    float dT = length(vec2(pt.x, along - clamp(along, 0.0, len))) - wide;
    vec2 bc = vec2(0.0, len + 0.35 * bead);
    float dB = length(pt - bc) - bead;
    float dD = smin(dT, dB, 0.01);
    for (int k = 0; k < 2; k++) {
      float sk = fract(c * 1.9 + 0.43 * float(k) + hash1(fi + 40.0));
      float pearl = neck * mix(1.5, 2.1, hash1(fi + float(k) + 51.0)) * smoothstep(0.0, 0.15, sk) * smoothstep(1.0, 0.85, sk);
      dD = smin(dD, length(pt - vec2(0.0, sk * len)) - pearl, 0.005);
    }
    // (the drop that let go, falling, smaller as it goes)
    float ft = clamp((c - 0.8) / 0.2, 0.0, 1.0);
    vec2 dc = vec2(0.0, full + 0.012 + 0.55 * ft * ft);
    float dF = length(pt - dc) - 0.026 * (1.0 - 0.45 * ft) * step(0.8, c);
    float falling = step(dF, dD);
    dD = min(dD, dF);
    float cover = smoothstep(aa, -aa, dD);
    // a soft shadow on its skin beside it
    layer(acc, vec3(0.0), 0.2 * smoothstep(0.014, 0.0, dD) * (1.0 - cover));
    if (cover <= 0.0) continue;
    // which way its surface faces: a thread's, sideways; a bead's, all round
    float ball = max(smoothstep(0.004, -0.004, dB - dT), falling);
    vec2 centre = mix(bc, dc, falling);
    float radius = mix(bead, 0.026 * (1.0 - 0.45 * ft), falling);
    vec2 nf = mix(side * clamp(pt.x / wide, -1.0, 1.0), (side * (pt.x - centre.x) + down * (pt.y - centre.y)) / radius, ball);
    vec2 nd = rot2(uFace.w) * nf; // (as the screen has it)
    float nl = min(length(nd), 1.0);
    vec3 n3 = vec3(nd / max(length(nd), 1e-4) * nl, sqrt(max(1.0 - nl * nl, 0.0)));
    vec3 Hh = normalize(normalize(vec3(KEY_DIR * 0.9, 1.0)) + vec3(0.0, 0.0, 1.0));
    float glint = pow(max(dot(n3, Hh), 0.0), 70.0);
    float rim = nl * nl * nl; // (seen edge on, it mirrors more than it lets through)
    float towards = clamp(dot(nd, KEY_DIR) * 0.5 + 0.5, 0.0, 1.0);
    layer(acc, vec3(0.62, 0.56, 0.54) * (0.3 + 0.7 * towards), cover * (0.17 + 0.5 * rim));
    layer(acc, vec3(0.012, 0.002, 0.003), cover * 0.35 * rim * (1.0 - towards)); // (dark just inside its far edge: its skin, bent through it)
    layer(acc, vec3(0.85, 0.6, 0.55), cover * ball * 0.45 * smoothstep(0.35, 0.9, 1.0 - towards) * (1.0 - rim)); // (light gathered in the bead, on its far side)
    layer(acc, vec3(1.0, 0.97, 0.94), cover * min(1.7 * glint + 0.35 * rim * towards * towards, 1.0));
  }
  // folds round its lips
  float lipFold = smoothstep(0.11, 0.0, G.mouth) * step(0.0, G.mouth);
  float lipRing = G.mouth * 85.0 + 1.5 * sin(G.u * 9.0);
  gFold += rot2(uFace.w) * vec2(G.sa, -G.ca * (uFaceFrown > 0.5 ? -1.0 : 1.0)) * cos(lipRing) * 0.2 * lipFold;
  layer(acc, vec3(0.006, 0.0, 0.002), 0.3 * lipFold * smoothstep(0.3, 0.95, sin(lipRing)));
  if (G.mouth > 0.06) return acc;
  // its lips, stretched thin: raw and dark red
  float lipBand = smoothstep(0.03, 0.0, G.mouth) * step(0.0, G.mouth);
  layer(acc, vec3(0.03, 0.002, 0.005), 0.7 * lipBand);
  float inside = smoothstep(aa, -aa, G.mouth);
  // the dark inside of its mouth
  vec2 throat = gm - vec2(0.0, G.yt - 0.5 * (G.yt - G.yl));
  layer(acc, vec3(0.008, 0.001, 0.0015) + vec3(0.02, 0.0, 0.002) * exp(-dot(throat, throat) / 0.02), inside);
  // gums, along both lips
  float gum = 0.1 * G.gap;
  float gums = inside * (smoothstep(gum * 1.5, gum * 0.9, G.r - G.R2) + smoothstep(gum * 1.3, gum * 0.8, G.low - G.r));
  layer(acc, vec3(0.07, 0.004, 0.009) * (0.5 + 0.5 * (1.0 - G.au * G.au)), min(gums, 1.0));
  // strings of spit between its teeth, stretching as its jaw opens (clear and
  // wet, like its drool: milky, the dark of its mouth showing through, a glint down each)
  {
    const float NS = 14.0;
    float cs = NS * sign(G.u) * (G.au + 0.9 * G.au * G.au * G.au) / 1.9 + 0.25;
    float ks = floor(cs);
    if (hash1(ks + 77.0) > 0.5) {
      float cws = G.r * G.corner * 1.9 / (NS * (1.0 + 2.7 * G.au * G.au));
      float a0 = G.R2 + 0.35 * G.gap, a1 = G.low - 0.25 * G.gap;
      float sAlong = clamp((G.r - a0) / max(a1 - a0, 1e-3), 0.0, 1.0);
      float sag = 0.18 * sin(3.14159 * sAlong) * (hash1(ks + 3.0) - 0.5);
      float dStr = abs(fract(cs) - 0.5 - sag) * cws - 0.007 * (1.0 - 0.6 * sin(3.14159 * sAlong));
      dStr = max(dStr, max(a0 - G.r, G.r - a1));
      float str = inside * smoothstep(aa, -aa, dStr);
      float edgeOn = smoothstep(-0.006, 0.0, dStr);
      layer(acc, vec3(0.46, 0.42, 0.4), str * (0.16 + 0.34 * edgeOn));
      layer(acc, vec3(1.0, 0.97, 0.94), 0.8 * str * smoothstep(0.2, 0.0, abs(fract(cs) - 0.5 - sag + 0.003 / max(cws, 1e-3))));
    }
  }
  // its teeth: yellowed and stained (darker toward the root), a dead grey
  // one here and there, darker in the gaps and further back in its mouth
  Tooth T = toothAt(G);
  float cover = smoothstep(aa, -aa, T.d);
  if (cover > 0.0) {
    float dead = step(0.84, hash1(T.k + 31.0)) * step(1.5, T.n);
    vec3 enamel = mix(mix(vec3(0.7, 0.64, 0.5), vec3(0.45, 0.36, 0.22), 0.45 * hash1(T.k + 13.0) + 0.3 * (1.0 - T.t)), vec3(0.34, 0.31, 0.28), 0.7 * dead);
    enamel = mix(enamel, vec3(0.2, 0.015, 0.025), 0.7 * pow(1.0 - T.t, 3.0)); // (red at the root, from its gums)
    float deep = 0.35 + 0.65 * (1.0 - G.au * G.au);
    float ao = (0.5 + 0.5 * smoothstep(0.0, 0.35, T.t)) * (1.0 - 0.45 * smoothstep(0.6, 1.0, abs(T.x)));
    layer(acc, enamel * deep * ao, cover);
    gSolid = max(gSolid, cover);
    gShine = max(gShine, cover * deep);
  }
  return acc;
}

// The face printed in the jelly: returns premultiplied colour + coverage.
vec4 faceInk(vec2 p, float px) {
  vec2 q = toFace(p);
  // (nothing of the face reaches out here: most of the jelly skips all of the below)
  if (abs(q.x) > 1.1 || q.y > 0.6 || q.y < (uFaceEvil.x > 0.0 ? -1.3 : -0.7)) return vec4(0.0);
  float aa = CRISP * px / uFace.z;           // an edge's fade (a pixel or so), in face units
  vec2 look = uFaceLook.xy;
  float eyeOpen = uFaceLook.z;
  float open = eyeOpen * (1.0 - uFaceLook.w);
  float mouthOpen = uFaceMood.x;
  float sad = uFaceFeel.x;
  float shine = uFaceFeel.y;
  float cross = uFaceFeel.w;
  float fear = uFaceAlarm.x;
  float star = uFaceAlarm.z;
  float ick = uFaceIck.x;
  float creep = uFaceCreep.x;
  float dead = uFaceCreep.y;
  vec4 acc = vec4(0.0);

  // features slide a little further than the face: reads as the head turning
  vec2 feat = look * vec2(0.13, 0.08);

  // ---- blush
  for (int i = 0; i < 2; i++) {
    float s = i == 0 ? -1.0 : 1.0;
    vec2 b = (q - vec2(s * 0.56, -0.07) - feat * 0.9) / vec2(0.15, 0.085);
    layer(acc, BLUSH, 0.4 * uFaceMood.z * exp(-dot(b, b) * 1.6));
  }

  // ---- dark lines down over its forehead: terrified (blue), or utterly grossed out (green)
  float gloom = uFaceAlarm.w;
  if (gloom > 0.0) {
    vec3 gc = mix(vec3(0.2, 0.14, 0.6), vec3(0.16, 0.5, 0.05), ick / max(ick + fear, 1e-3));
    vec2 g = q - feat * 0.5;
    float fade = smoothstep(0.1, 0.42, g.y) * smoothstep(0.75, 0.45, abs(g.x));
    layer(acc, gc, 0.35 * gloom * fade);
    float cell = floor(g.x / 0.09 + 0.5);
    float dl = max(abs(g.x - cell * 0.09) - 0.011, 0.27 + 0.1 * hash1(cell) - g.y);
    layer(acc, gc * 0.6, 0.8 * gloom * fade * step(abs(cell), 4.0) * smoothstep(aa, -aa, dl));
  }

  // ---- eyes
  float spread = 0.36 * (1.0 - 0.15 * abs(look.x));
  for (int i = 0; i < 2; i++) {
    float s = i == 0 ? -1.0 : 1.0;
    float grow = 1.0 + 0.12 * s * look.x;    // the eye on the side it looks toward is nearer
    vec2 e = (q - vec2(s * spread, 0.12) - feat) / grow;
    float screw = ick * (i == 0 ? 0.62 : 0.3); // (grossed out: this eye screwed up more than that one)

    // happy closed eye: ∩, or (feeling a slow song) a calm one: ‿
    float dHappy = sdArc(e + vec2(0.0, 0.07), 1.1, 0.13, 0.034);
    float dCalm = sdArc(vec2(e.x, -e.y) + vec2(0.0, 0.1), 0.85, 0.15, 0.03);
    float shut = 0.95 * (1.0 - eyeOpen);
    layer(acc, INK, shut * (1.0 - uFaceShape.z) * smoothstep(aa, -aa, dHappy));
    layer(acc, INK, shut * uFaceShape.z * smoothstep(aa, -aa, dCalm));

    // open eye: a tall dark oval whose pupil glances where it looks
    vec2 ep = e - look * vec2(0.035, 0.025);
    // (squinting, the eyes narrow to flat ovals: concentrating; shining, they're a little bigger;
    // scared or excited, bigger still; grossed out, screwed up)
    float dOpen = sdEllipse(ep, vec2(0.085 * (1.0 + 0.12 * fear), mix(0.018, 0.12, open) * (1.0 - 0.5 * uFaceMood.w) * (1.0 - screw)) *
                                (1.0 + 0.1 * shine + 0.25 * fear + 0.22 * star + 0.12 * dead));
    // (sad: its top slants down toward the outside, a drooping lid; cross:
    // down toward the inside, under a lowered brow)
    dOpen = max(dOpen, dot(ep - vec2(0.0, mix(0.2, 0.04, sad)), normalize(vec2(s * 0.6 * sad, 1.0))));
    dOpen = max(dOpen, dot(ep - vec2(0.0, mix(0.2, 0.05, cross)), normalize(vec2(-s * 0.75 * cross, 1.0))));
    float aOpen = smoothstep(0.0, 0.35, eyeOpen) * smoothstep(aa, -aa, dOpen);
    layer(acc, INK, 0.97 * aOpen);

    // light coming up through the jelly, low in the eye: it has some depth
    float deep = smoothstep(0.25, 0.6, open) * smoothstep(-0.008, -0.03, dOpen) * smoothstep(0.01, -0.1, ep.y);
    layer(acc, IRIS, 0.6 * aOpen * deep * (1.0 - dead));

    // sparkles in the open eye: bigger, and shimmering, when its eyes shine
    // (lower down under a drooping lid)
    float glint = 1.0 + shine * (0.45 + 0.12 * sin(uTime * 9.0 + s));
    float sp = min(length(ep - vec2(-0.028 + 0.02 * s * cross, 0.045 - 0.04 * sad - 0.05 * cross) * open) - 0.03 * open * glint * (1.0 - 0.35 * cross),
                   length(ep - vec2(0.032, -0.042) * open) - 0.014 * open * (2.0 * glint - 1.0));
    sp = min(sp, length(ep - vec2(-0.034, -0.05) * open) - 0.012 * open * shine);
    layer(acc, vec3(1.6), aOpen * smoothstep(0.25, 0.6, open) * (1.0 - star) * (1.0 - dead) * smoothstep(aa, -aa, sp)); // (starry: a star instead)

    // the light gone out of them (caught you cheating): no sparkle, just a pinprick of white, on you
    if (dead > 0.0) {
      vec2 pp = ep - look * vec2(0.022, 0.03);
      layer(acc, vec3(1.3), dead * aOpen * smoothstep(aa, -aa, length(pp) - 0.0125));
    }

    // excited: a star in each eye, twinkling
    if (star > 0.0) {
      vec2 sq = rot2(0.25 * sin(uTime * 2.6 + s)) * (ep - vec2(0.0, 0.012) * open);
      float tw = (0.85 + 0.2 * sin(uTime * 10.0 + 2.0 * s)) * star * open + 1e-3;
      vec2 sa = abs(sq);
      float w = 0.022 * tw, h = 0.1 * tw;
      float dStar = (min(sa.x / w + sa.y / h, sa.x / h + sa.y / w) - 1.0) * w * h / length(vec2(w, h));
      dStar = min(dStar, length(sq) - 0.03 * tw);
      dStar = min(dStar, length(ep - vec2(0.045, -0.055) * open) - 0.014 * tw); // (and a little glint)
      layer(acc, STAR, aOpen * smoothstep(aa, -aa, dStar));
    }

    // scared: the whites of its eyes, and a tiny pupil, quivering
    if (fear > 0.0) {
      float aWhite = fear * aOpen * smoothstep(aa, -aa, dOpen + 0.026);
      layer(acc, SCLERA, aWhite);
      vec2 pp = ep - look * vec2(0.03, 0.035) - vec2(0.004 * sin(uTime * 43.0 + 3.0 * s), 0.003 * sin(uTime * 37.0)) * uFaceFeel.z;
      layer(acc, INK, aWhite * smoothstep(aa, -aa, length(pp) - 0.022));
      layer(acc, vec3(1.6), aWhite * smoothstep(aa, -aa, length(pp - vec2(-0.007, 0.007)) - 0.006));
    }

    // a little brow over it: worried when it's sad (its inner end up), and
    // when it's cross, down hard on the eye (its inner end down); scared,
    // raised and worried; grossed out, down over the screwed-up eye and up
    // over the other
    float lift = 0.05 * fear;
    float inner = 0.04 * sad - 0.085 * cross + 0.07 * fear + ick * (i == 0 ? -0.075 : 0.02);
    float outer = -0.02 * sad + 0.005 * cross + ick * (i == 0 ? 0.0 : 0.06);
    float dBrow = sdSegment(e, vec2(-s * 0.08, 0.2 + lift + inner), vec2(s * 0.075, 0.2 + lift + outer), 0.021 + 0.007 * cross);
    layer(acc, INK, 0.92 * smoothstep(0.05, 0.35, max(max(sad, cross), max(fear, ick))) * smoothstep(aa, -aa, dBrow));
  }

  // ---- mouth
  vec2 m = q - vec2(0.0, -0.06) - feat * 0.8;

  // ω: two little ∪ arcs side by side
  vec2 mw = vec2(abs(m.x) - 0.072, -(m.y - 0.035));
  float dW = sdArc(mw, 1.45, 0.072, 0.03);
  float frown = smoothstep(0.2, 0.3, max(sad, cross));
  float wavy = smoothstep(0.15, 0.3, max(fear, ick));
  float hide = 1.0 - smoothstep(0.0, 0.1, creep); // (caught you cheating: its grin takes over, below)
  float lips = 0.95 * (1.0 - smoothstep(0.08, 0.4, mouthOpen)) * hide;
  layer(acc, INK, lips * (1.0 - frown) * (1.0 - wavy) * smoothstep(aa, -aa, dW));

  // sad: a little frown instead, trembling when it's close to tears; cross:
  // a tight pout
  vec2 mf = m - vec2(0.006 * uFaceFeel.z * sin(uTime * 31.0), -0.075 + 0.004 * uFaceFeel.z * sin(uTime * 23.0) + 0.02 * cross);
  layer(acc, INK, lips * frown * (1.0 - wavy) * smoothstep(aa, -aa, sdArc(mf, 0.95 + 0.25 * cross, mix(0.09, 0.062, cross), 0.027 + 0.005 * cross)));

  // grossed out: its tongue out ("bleh!"), under its grimace
  float tongue = uFaceIck.y;
  if (tongue > 0.0) {
    vec2 tq = m - vec2(0.03, -0.085 - 0.055 * tongue);
    float dTo = max(sdEllipse(tq, vec2(0.052, 0.012 + 0.06 * tongue)), m.y + 0.08);
    layer(acc, INK, 0.95 * smoothstep(aa, -aa, dTo - 0.014));
    layer(acc, TONGUE, smoothstep(aa, -aa, dTo));
    layer(acc, INK, 0.45 * smoothstep(aa, -aa, sdSegment(m, vec2(0.03, -0.09), vec2(0.03, -0.09 - 0.07 * tongue), 0.005)));
  }

  // scared: a wobbly line, its lip trembling (terrified: its teeth
  // chattering); grossed out: a crooked grimace, one corner pulled up
  if (wavy > 0.0) {
    float k = ick / max(ick + fear, 1e-3);   // (how much of it is disgust)
    float amp = mix(0.016, 0.011, k);
    float freq = mix(52.0, 36.0, k);
    float chatter = 0.006 * uFaceFeel.z * sin(uTime * 41.0) * (1.0 - k);
    float wy = -0.075 + chatter + k * (0.18 * m.x + 0.01) + amp * sin(m.x * freq + uTime * 9.0 * (1.0 - k));
    float slope = amp * freq + 0.18 * k;
    float dWave = max((abs(m.y - wy) - 0.021) / sqrt(1.0 + 0.5 * slope * slope), abs(m.x - 0.01 * k) - mix(0.11, 0.13, k));
    layer(acc, INK, lips * wavy * smoothstep(aa, -aa, dWave));
  }

  // open mouth: a happy bowl that grows with mouthOpen, with a tongue.
  // Singing, it's wider or narrower for the vowel, and round for an "o".
  float wide = uFaceShape.x;
  float roundness = uFaceShape.y;
  float mh = 0.2 * mouthOpen * (1.0 - 0.3 * max(wide, 0.0)) + 1e-3;
  float mwid = (0.1 + 0.06 * mouthOpen) * (1.0 + 0.38 * wide);
  vec2 mo = m - vec2(0.0, 0.035);
  float dBowl = max(sdEllipse(mo, vec2(mwid, mh)), mo.y);
  float dRound = sdEllipse(mo + vec2(0.0, mh * 0.55), vec2(mwid * 0.8, mh * 0.6 + 0.012));
  dBowl = mix(dBowl, dRound, roundness);
  float aBowl = smoothstep(0.04, 0.2, mouthOpen) * smoothstep(aa, -aa, dBowl - 0.012) * hide;
  layer(acc, INK, 0.97 * aBowl);                           // outline
  float aIn = smoothstep(0.04, 0.2, mouthOpen) * smoothstep(aa, -aa, dBowl + 0.012) * hide;
  layer(acc, MOUTH, aIn);
  float dTongue = max(sdEllipse(mo - vec2(0.0, -mh * 0.95), vec2(mwid * 0.62, mh * 0.55 * (1.0 - 0.5 * roundness))), dBowl + 0.012);
  layer(acc, TONGUE, aIn * smoothstep(aa, -aa, dTongue));

  // ---- caught you cheating: its sweet little smile spreads, wider and
  // wider, up toward its eyes, far too wide for its face, and parts on rows
  // of little teeth (the same grin as evil's: evilFace takes over from it)
  if (creep > 0.0) {
    Grin G = grinAt(q - feat * 0.8 - vec2(0.0, 0.03), 0.92 * creep, 0.0);
    float part = smoothstep(0.16, 0.55, creep);         // (at first, only a line: then its lips part)
    float side = (abs(G.a) - G.corner) * G.r;
    float dShut = max(abs(G.r - G.R2) - 0.004, side);  // (the line of it)
    float dOpen = max(max(G.R2 - G.r, G.r - mix(G.R2, G.low, part)), side);
    layer(acc, INK, 0.97 * smoothstep(aa, -aa, min(dShut - 0.016, dOpen - 0.018)));
    float inMouth = smoothstep(aa, -aa, dOpen);
    layer(acc, vec3(0.05, 0.0, 0.012), inMouth);
    Tooth T = toothAt(G);
    float tooth = inMouth * smoothstep(aa, -aa, max(T.d, dOpen + 0.008));
    layer(acc, mix(vec3(0.62, 0.6, 0.6), vec3(1.05, 1.03, 0.98), smoothstep(0.0, 0.5, T.t)), tooth);
  }

  // ---- tears: one wells up under an eye's outer corner, rolls down the
  // cheek and melts back into the jelly
  for (int i = 0; i < 2; i++) {
    float s = i == 0 ? -1.0 : 1.0;
    vec2 tear = i == 0 ? uFaceTears.xy : uFaceTears.zw; // its size, and how far it has rolled
    if (tear.x <= 0.0) continue;
    float r = 0.046 * tear.x;
    vec2 t = q - feat - vec2(s * (spread + 0.05 + 0.04 * tear.y), 0.12 - 0.15 - 0.42 * tear.y);
    // a bead, drawn out to a point at the top
    float dT = min(min(length(t) - r, length(t - vec2(0.0, 0.8 * r)) - 0.62 * r), length(t - vec2(0.0, 1.45 * r)) - 0.3 * r);
    float aT = smoothstep(0.0, 0.3, tear.x) * (1.0 - smoothstep(0.72, 1.0, tear.y));
    layer(acc, TEAR, 0.92 * aT * smoothstep(aa, -aa, dT));
    layer(acc, vec3(1.8), aT * smoothstep(aa, -aa, length(t - vec2(-0.3, 0.25) * r) - 0.3 * r));
  }

  // ---- evil: all of that gives way to its other face
  float evil = uFaceEvil.x;
  if (evil > 0.0) {
    acc = acc * (1.0 - evil) + evilFace(q, aa, look, mouthOpen) * evil;
    gSolid *= evil;
    gShine *= evil;
  }

  return acc;
}

// A sweat drop by its head (upper right) when it's scared: it slides down a
// little, fades, and there it is again.
vec4 sweatDrop(vec2 p, float px) {
  float sw = uFaceAlarm.y;
  if (sw < 0.01) return vec4(0.0);
  float aa = CRISP * px / uFace.z;
  float slide = fract(uTime * 0.45);
  vec2 q = toFace(p) - vec2(0.8, 0.5 - 0.1 * slide);
  float k = 1.5 * min(sw, 1.0);
  float d = sdUnevenCapsule(q / k, 0.075, 0.012, 0.13) * k;
  float a = k * smoothstep(0.0, 0.12, slide) * (1.0 - smoothstep(0.82, 1.0, slide));
  vec4 acc = vec4(0.0);
  layer(acc, INK, 0.9 * a * smoothstep(aa, -aa, d));
  float aIn = a * smoothstep(aa, -aa, d + 0.016);
  layer(acc, SWEAT, aIn);
  layer(acc, vec3(1.8), aIn * smoothstep(aa, -aa, length(q - vec2(-0.025, 0.012) * k) - 0.016 * k));
  return acc;
}

// The three glowing "joy" marks popping out at the blob's upper right.
vec4 joyMarks(vec2 p, float px) {
  float joy = uFaceMood.y;
  if (joy < 0.01) return vec4(0.0);
  vec2 q = toFace(p) - vec2(0.45, 0.32);
  float aa = CRISP * px / uFace.z;
  float k = min(joy, 1.0);
  float d = 1e3;
  for (int i = 0; i < 3; i++) {
    float fi = float(i);
    float ang = radians(80.0 - 30.0 * fi) + 0.08 * sin(uTime * 7.0 + fi * 2.1);
    vec2 dir = vec2(cos(ang), sin(ang));
    float start = 0.5 + 0.15 * joy;
    float len = (fi == 1.0 ? 0.3 : 0.24) * joy;
    d = min(d, sdSegment(q, dir * start, dir * (start + len), 0.05 * k));
  }
  float a = k * smoothstep(aa, -aa, d);
  return vec4(uTint * JOY * 2.2 * a, a);
}

// Its anger mark, throbbing by its head (upper left) when it's upset with
// you: four little brackets back to back.
vec4 angerMark(vec2 p, float px) {
  float mark = uFaceShape.w;
  if (mark < 0.01) return vec4(0.0);
  float size = min(mark, 1.3) * (1.0 + 0.1 * sin(uTime * 11.0));
  float aa = CRISP * px / uFace.z;
  vec2 q = abs(rot2(0.35) * (toFace(p) - vec2(-0.92, 0.8))) / max(size, 1e-3);
  // (in each quarter, an arc bulging toward the middle)
  float d = max(abs(length(q - vec2(0.2)) - 0.125) - 0.034, max(q.x, q.y) - 0.2) * size;
  float a = min(mark, 1.0) * smoothstep(aa, -aa, d);
  return vec4(ANGER * 1.3 * a, a);
}

vec2 bgUv(vec2 p) { return p * uBgMap.xy + uBgMap.zw; }

// Evil: its surface is slimy (the light breaks up into many little wet
// glints), but for its teeth and eyes, and it folds round its eyes and lips
// (gFold, from evilFace). The normal n, tilted.
vec3 evilBumps(vec2 p, vec3 n) {
  vec2 fq = (p - uFace.xy) / uFace.z * 26.0;
  float b0 = vnoise(fq);
  vec2 g = vec2(vnoise(fq + vec2(0.5, 0.0)) - b0, vnoise(fq + vec2(0.0, 0.5)) - b0) * 2.0;
  vec2 tilt = (g * 0.1 * (1.0 - gSolid) + gFold) * uEvil.x;
  return normalize(vec3(n.xy - tilt * max(n.z, 0.2), n.z));
}

vec3 shadeJelly(vec2 p, vec3 n, float h, float d0, vec4 ink) {
  if (uEvil.x > 0.0) n = evilBumps(p, n);
  float ndv   = clamp(n.z, 0.0, 1.0);
  float edge  = 1.0 - ndv;
  float thick = 2.0 * h;                    // distance light travels through
  float inside = max(-d0, 0.0);             // how far in from the silhouette
  // 1 on the slope facing the light, 0 on the far slope, 0.5 on the top ridge.
  // (n.xy is deliberately not normalised: on the ridge it is ~0 and its
  //  direction flips, which would show up as a hard seam.)
  float lit   = clamp(dot(n.xy, KEY_DIR) * 0.5 + 0.5, 0.0, 1.0);
  float away  = 1.0 - lit;

  // ---- refraction of the wallpaper, with dispersion and a frosted blur
  vec2 bend = -n.xy * (0.01 + thick * 0.5);
  float lod = max(1.0 + thick * 18.0 + uLodBias, 0.0);
  vec3 refr;
  refr.r = textureLod(uBackground, bgUv(p + bend * 0.88), lod).r;
  refr.g = textureLod(uBackground, bgUv(p + bend * 1.00), lod).g;
  refr.b = textureLod(uBackground, bgUv(p + bend * 1.12), lod).b;

  // ---- a pet's bud on the desktop: the real desktop seen through it, like
  // through a glass bead (gently magnified), and the jelly a bit clearer
  float see = uBackdropMix.x;
  if (see > 0.0) {
    vec2 lens = bend * 0.55;
    float dlod = max(uBackdropMix.y + thick * 3.0, 0.0); // (a little softer where it's thick)
    vec3 desk;
    desk.r = textureLod(uBackdrop, (p + lens * 0.92) * uBackdropMap.xy + uBackdropMap.zw, dlod).r;
    desk.g = textureLod(uBackdrop, (p + lens * 1.00) * uBackdropMap.xy + uBackdropMap.zw, dlod).g;
    desk.b = textureLod(uBackdrop, (p + lens * 1.08) * uBackdropMap.xy + uBackdropMap.zw, dlod).b;
    refr = mix(refr, desk, see);
  }
  float clear = 0.7 * see;

  // ---- inside the jelly: absorption + milky scattering
  vec3 absorb = exp(-thick * mix(vec3(4.0, 1.6, 0.5), vec3(1.4, 0.6, 0.2), clear));
  vec3 body = refr * absorb * mix(1.6, 1.05, clear);
  float scatter = (1.0 - exp(-thick * 8.0)) * (1.0 - 0.8 * clear);
  body += vec3(0.16, 0.46, 1.0) * scatter * (0.1 + 0.9 * away * away);

  // light trapped near the edges (fake subsurface glow), strongest away from the light
  body += vec3(0.12, 0.52, 1.0) * pow(edge, 2.0) * (0.35 + 2.0 * away) * (1.0 - 0.4 * clear);

  // bright caustic line hugging the lower edge on the inside
  float band = smoothstep(0.0045, 0.0085, inside) * exp(-max(inside - 0.0085, 0.0) / 0.0075);
  body += vec3(0.35, 0.85, 1.0) * band * smoothstep(0.3, 0.95, away) * 2.2;

  // soft light pooling on the far side of the volume (light focused by the jelly)
  float pool = smoothstep(0.0, 0.05, inside) * smoothstep(0.55, 1.0, away) * (1.0 - smoothstep(0.03, 0.09, inside));
  body += vec3(0.2, 0.6, 1.0) * pool * 0.5;

  // ---- reflections
  vec3 R = reflect(vec3(0.0, 0.0, -1.0), n);
  float F = 0.03 + 0.97 * pow(edge, 5.0);
  vec3 env = environment(R, n.xy / max(length(n.xy), 1e-4));

  // thin-film iridescence along the light-facing rim
  vec3 irid = 0.5 + 0.5 * cos(TAU * (edge * 1.4 + vec3(0.0, 0.33, 0.67) + 0.12));
  env *= mix(vec3(1.0), 0.35 + 1.3 * irid, 0.5 * smoothstep(0.3, 0.9, edge) * lit);

  vec3 col = body * (1.0 - F) + env * F;

  // pin-point glints
  vec3 H = normalize(normalize(vec3(KEY_DIR * 0.9, 1.0)) + vec3(0.0, 0.0, 1.0));
  col += vec3(4.0) * gLamps * pow(max(dot(n, H), 0.0), 1200.0);

  // dancing: its colour of the moment, or a droplet's own (the face keeps its own)
  col = gTint * col;

  // evil: dark, wet flesh, nearly black, red where the light gets into it
  // (its thin edges, and membranes and strands of something inside it);
  // its face caught in a dim light, the rest falling away into darkness;
  // slimy and glistening all over
  float ev = uEvil.x;
  if (ev > 0.0) {
    vec2 fq = (p - uFace.xy) / uFace.z; // (in blob radii)
    float blotch = 0.6 * vnoise(fq * 2.6 + 1.3) + 0.4 * vnoise(fq * 6.5 - 4.1);
    float strands = pow(1.0 - abs(2.0 * vnoise(fq * 4.5 + 2.0) - 1.0), 8.0) + 0.6 * pow(1.0 - abs(2.0 * vnoise(rot2(0.7) * fq * 8.0 - 5.0) - 1.0), 10.0);
    vec3 dark = mix(vec3(0.006, 0.0015, 0.002), vec3(0.028, 0.006, 0.008), blotch);
    dark += vec3(0.045, 0.002, 0.006) * strands * smoothstep(0.0, 0.05, inside);
    vec2 pool = fq - vec2(0.0, -0.08);
    dark *= (0.4 + 1.3 * exp(-dot(pool, pool) / 0.45)) * (0.55 + 0.6 * lit) * (0.7 + 0.3 * ndv);
    dark += vec3(0.09, 0.005, 0.01) * pow(edge, 2.0) * (0.25 + away);
    dark += dot(env, vec3(0.3, 0.5, 0.2)) * F * vec3(0.42, 0.38, 0.38);
    dark += vec3(1.6) * gLamps * pow(max(dot(n, H), 0.0), 500.0);
    col = mix(col, dark, ev);
  }

  // evil: its teeth (and eyes) are solid, lit by the same light as the jelly
  // (darker where they turn away from it), with a wet shine
  if (ev > 0.0 && gSolid > 0.0) {
    vec3 L = normalize(vec3(KEY_DIR * 0.9, 1.0));
    ink.rgb *= mix(1.0, (0.2 + 0.95 * max(dot(n, L), 0.0)) / (0.2 + 0.95 * L.z), gSolid);
  }

  // ---- the face sits on top of the gloss, with just a faint sheen over it,
  // so a highlight can never wash out an eye
  col = min(col, mix(vec3(1e4), vec3(0.5), ink.a)) * (1.0 - ink.a) + ink.rgb + min(env * F, vec3(0.2)) * ink.a * 0.12;
  if (ev > 0.0) col += gShine * ev * (vec3(0.85) * 0.5 * pow(max(dot(n, H), 0.0), 90.0) + dot(env, vec3(0.3, 0.5, 0.2)) * F * 0.4);
  // (evil: like old film, grainy, and it flickers)
  if (ev > 0.0) col = col * (1.0 - 0.08 * ev * hash1(floor(uTime * 18.0))) + ev * 0.03 * (hash22(gl_FragCoord.xy + floor(uTime * 24.0) * 61.7) - 0.5);
  return col;
}

// A pet's bud on a text field: clear jelly, so what's typed in the field
// shows right through it. Just its gloss, light along its rim and the
// faintest blue tint: premultiplied colour + coverage.
vec4 clearJelly(vec3 n) {
  float edge = 1.0 - clamp(n.z, 0.0, 1.0);
  vec3 R = reflect(vec3(0.0, 0.0, -1.0), n);
  float F = 0.03 + 0.97 * pow(edge, 5.0);
  vec3 env = environment(R, n.xy / max(length(n.xy), 1e-4));
  vec3 rim = vec3(0.12, 0.52, 1.0) * pow(edge, 2.5);
  float a = clamp(0.08 + 0.55 * pow(edge, 2.0) + F, 0.0, 1.0);
  return vec4(env * F * 0.6 + rim + vec3(0.01, 0.03, 0.08), a);
}

void shade();

// A magnifying glass's glass (uLens): the page under it, magnified (more in
// the middle than at the rim, as through a real lens, with a touch of colour
// fringing there), with a glint of light across it. Premultiplied colour +
// coverage; nothing outside the ring.
vec4 lensGlass(vec2 q, float px) {
  vec2 v = q - uLens.xy;
  float r = length(v);
  float inner = uLens.z;
  if (uLensMag.y <= 0.0 || r > inner) return vec4(0.0);
  float u = r / inner;
  vec3 col = vec3(0.03, 0.06, 0.12); // (no picture yet: dark glass)
  float see = uBackdropMix.x;
  if (see > 0.0) {
    float mag = mix(1.0, uLensMag.x, uLensMag.y);
    vec2 off = v / mag * (1.0 + 0.18 * u * u);
    float lod = max(uBackdropMix.y - log2(mag), 0.0);
    vec3 desk;
    desk.r = textureLod(uBackdrop, (uLens.xy + off * (1.0 + 0.012 * u)) * uBackdropMap.xy + uBackdropMap.zw, lod).r;
    desk.g = textureLod(uBackdrop, (uLens.xy + off) * uBackdropMap.xy + uBackdropMap.zw, lod).g;
    desk.b = textureLod(uBackdrop, (uLens.xy + off * (1.0 - 0.012 * u)) * uBackdropMap.xy + uBackdropMap.zw, lod).b;
    col = mix(col, desk * vec3(1.0, 1.02, 1.05), see);
  }
  // darker toward the rim, a glint curving round the upper left, and the faintest blue
  col *= 1.0 - 0.22 * smoothstep(0.7, 1.0, u);
  vec2 n = v / inner;
  float arc = exp(-pow((length(n - vec2(0.18, -0.18)) - 0.72) / 0.07, 2.0)) * smoothstep(0.1, 0.7, dot(normalize(n + 1e-5), normalize(vec2(-0.7, 0.7))));
  col += vec3(0.9, 0.95, 1.0) * 0.35 * arc + vec3(0.0, 0.02, 0.06);
  float a = uLensMag.y * smoothstep(inner, inner - 1.5 * px, r);
  return vec4(col * a, a);
}

// --------------------------------------------------------------- main ----

void main() {
  shade();
  // the glass of a magnifying glass, under its jelly
  if (uLens.z > 0.0) {
    vec2 q = (gl_FragCoord.xy - 0.5 * uResolution) * uView.z + uView.xy;
    q = uCloseUp.xy + (q - uCloseUp.xy) / uCloseUp.z;
    vec4 glass = lensGlass(q, uView.z / uCloseUp.z);
    fragColor += glass * (1.0 - fragColor.a);
  }
}

void shade() {
  // q: where this pixel is. p: where that is on its body (dancing, the body
  // is drawn squashed, stretched and leant; its face goes with it).
  vec2 q = (gl_FragCoord.xy - 0.5 * uResolution) * uView.z + uView.xy;
  // (evil, glitching: bands of it slip sideways)
  if (uEvil.y > 0.0) {
    float h = hash1(floor(gl_FragCoord.y / 7.0) + floor(uEvil.z * 97.0) * 13.0);
    q.x += uEvil.y * step(0.62, h) * (h - 0.81) * 0.14;
  }
  q = uCloseUp.xy + (q - uCloseUp.xy) / uCloseUp.z; // (zoomed in: drawn bigger)
  vec2 p = warped(q);
  float px = uView.z / uCloseUp.z; // (a pixel's size, in world units where it is: edges stay crisp up close)
  bool pet = uPet.x > 0.5;

  // What's behind the creature: the wallpaper, or (as a desktop pet) nothing.
  vec4 bg = pet ? vec4(0.0) : vec4(textureLod(uBackground, vUv, 0.0).rgb, 1.0);

  // Nothing of the creature can reach pixels outside its bounding box, nor
  // (a pet's bud on the desktop) pixels behind a window.
  if (q.x < uBounds.x || q.y < uBounds.y || q.x > uBounds.z || q.y > uBounds.w || hidden(q)) {
    fragColor = bg;
    return;
  }

  // What's near enough to this pixel to matter: the body? Which droplets?
  // And is it a droplet's with a colour of its own (the nearest such)?
  gBody = uMorph.z > 0.0 || (uBodyBound.z >= 0.0 && distance(p, uBodyBound.xy) < uBodyBound.z + 1.3 * REACH);
  gNearCount = 0;
  int own = -1;
  float ownD = 1e3;
  for (int i = 0; i < MAX_DROPS; i++) {
    if (i >= uDropCount) break;
    vec4 D = uDrops[i];
    vec2 v = q - D.xy;
    float reach = D.z + SMIN_REACH * D.w + REACH;
    float dd = dot(v, v);
    if (dd < reach * reach) {
      gNear[gNearCount++] = i;
      if (uDropTint[i].z > 0.0) {
        float s = sqrt(dd) - D.z;
        if (s < ownD) {
          ownD = s;
          own = i;
        }
      }
    }
  }
  bool lens = uLens.z > 0.0 && distance(q, uLens.xy) < uLens.z + uLensHandle.z + 2.0 * (uLens.w + uLensHandle.w) + REACH;
  if (!gBody && gNearCount == 0 && !lens) {
    fragColor = bg;
    return;
  }

  float d0 = map(vec3(q, 0.0));
  vec4 joy = gBody ? joyMarks(p, px) : vec4(0.0); // (they're by its face)
  if (gBody && uFaceShape.w > 0.0) {
    // (its anger mark: on the other side of its head)
    vec4 anger = angerMark(p, px);
    joy = anger + joy * (1.0 - anger.a);
  }
  if (gBody && uFaceAlarm.y > 0.0) {
    // (a sweat drop, scared)
    vec4 sweat = sweatDrop(p, px);
    joy = sweat + joy * (1.0 - sweat.a);
  }

  // Its colour here: a droplet's own where its surface is the nearest thing,
  // blending into Jell-E's where they join.
  gTint = uTint;
  gGlow = uGlow;
  if (own >= 0) {
    float mine = 1.0 - smoothstep(0.0, 0.035, ownD - d0);
    vec4 t = uDropTint[own];
    gTint = uTint * (1.0 - mine) + tintOf(t) * mine;
    gGlow = mix(uGlow, t.w, mine);
  }

  // ---- around the creature: soft shadow + cyan glow
  // (Not worked out under the jelly itself, which covers it, nor where the
  // shadow can't reach: SHADOW_FAR from the surface, its offset and its
  // softness with room to spare for a squashed, dancing body, whose field
  // changes faster across the screen. Each is a map() saved.)
  vec4 outside = vec4(0.0);
  if (d0 > -px) {
    float shadow = d0 < SHADOW_FAR ? smoothstep(0.045, -0.03, map(vec3(q - SHADOW_OFFSET, 0.0))) : 0.0;
    vec3 glow = gTint * vec3(0.04, 0.22, 1.0) * (0.22 * gGlow) * exp(-max(d0, 0.0) * 46.0);
    // (evil: no glow, a darker shadow, and a dark haze about it, like smoke)
    glow *= 1.0 - uEvil.x;
    float smoke = uEvil.x * 0.22 * exp(-max(d0, 0.0) * 22.0);
    outside = pet
      ? vec4(glow, min(min(uPet.z * (1.0 + 0.8 * uEvil.x), 1.0) * shadow * (1.0 - 0.7 * uClear) + smoke, 1.0)) // see-through shadow (fainter under clear jelly), glow is light on top
      : vec4(bg.rgb * (1.0 - 0.5 * shadow) + glow, 1.0);
  }

  if (d0 > px) {
    fragColor = joy + outside * (1.0 - joy.a);
    return;
  }

  // ---- the jelly
  float h = d0 < 0.0 ? surfaceHeight(q, d0) : 0.0;
  vec3 n = calcNormal(vec3(q, h));
  // The face is seen through the curved surface, so it bulges a little
  // with the jelly like a lens.
  gFoot = 0.6 * px / max(h, px);
  gLamps = 1.0 - 0.9 * (1.0 - smoothstep(0.75, 1.2, length((toFace(p) - vec2(0.0, 0.03)) / vec2(0.78, 0.42))));
  gLamps = mix(gLamps, 1.0, 0.7 * uEvil.x); // (evil: wet all over)
  gSolid = 0.0;
  gShine = 0.0;
  gFold = vec2(0.0);
  vec4 ink = faceInk(p - n.xy * h * 0.3 * (1.0 - uEvil.x), px) * uFaceShow; // (evil: its face is carved where it is)
  gSolid *= uFaceShow;
  gShine *= uFaceShow;
  gFold *= uFaceShow;
  vec3 col = shadeJelly(p, n, h, d0, ink);
  float opacity = pet ? uPet.y : 1.0;
  vec4 inside = vec4(col, 1.0) * opacity;
  if (uClear > 0.0) inside = mix(inside, clearJelly(n), uClear);

  float cover = smoothstep(CRISP * px, -CRISP * px, d0);   // anti-aliased silhouette
  vec4 jelly = mix(outside, inside, cover);
  fragColor = joy + jelly * (1.0 - joy.a);
}
`;
})(window.JellE = window.JellE || {});
