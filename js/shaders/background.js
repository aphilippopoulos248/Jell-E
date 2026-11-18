/*
 * Background: slowly turning swirls of folded blue silk.
 *
 * Two spiral layers of overlapping sheets. The front layer has some sheets
 * missing, so the back layer shows through the gaps, and the front sheets cast
 * soft shadows onto the back ones. Rendered into its own texture so the jelly
 * can refract it. All colours are linear (gamma is applied in the last pass).
 *
 * In the browser the texture covers the whole window. The desktop pet has no
 * wallpaper to show, so there it only covers a patch around Jell-E: just
 * what the jelly refracts.
 */
(function (J) {
  'use strict';
  J.shaders = J.shaders || {};

  J.shaders.background = /* glsl */ `#version 300 es
precision highp float;

in vec2 vUv;
out vec4 fragColor;

uniform vec2  uResolution;
uniform float uTime;
uniform vec4  uView;   // what the texture covers: xy = its centre relative to the swirl's, zw = its size

#define TAU 6.28318530718

const vec3 INK   = vec3(0.0006, 0.0018, 0.0140);
const vec3 NAVY  = vec3(0.0025, 0.0100, 0.0850);
const vec3 ROYAL = vec3(0.0080, 0.0480, 0.6000);
const vec3 SKY   = vec3(0.0800, 0.2500, 1.0000);

float hash11(float p) {
  p = fract(p * 0.1031);
  p *= p + 33.33;
  p *= p + p;
  return fract(p);
}

// Shading across one sheet: s = 0 where it slides out from under the previous
// sheet (in shadow), s = 1 at its curled, light-catching edge.
vec3 sheetColor(float s, float id) {
  float tone = 0.65 + 0.7 * hash11(id * 7.31 + 3.0);
  vec3 c = mix(NAVY, ROYAL, pow(s, 1.4));
  c = mix(c, SKY, smoothstep(0.7, 1.0, s) * 0.5);
  c += SKY * 0.5 * smoothstep(0.9, 0.995, s);             // glossy rolled rim
  c *= mix(0.2, 1.0, smoothstep(0.0, 0.3, s));            // shadow under the sheet above
  return c * tone;
}

struct Swirl {
  vec2  focus;
  float arms;     // integer, so the pattern wraps seamlessly
  float twist;    // how tightly the sheets wind
  float drift;    // sheets slowly flow in / out
  float squash;   // vertical squash of the swirl
  float seed;
  float fill;     // fraction of sheets present (1 = all)
};

// Returns colour (rgb) and coverage (a) of one swirl layer, plus distance to its focus.
vec4 swirl(vec2 p, Swirl S, float px, out float r) {
  vec2 q = p - S.focus;
  q.y *= S.squash;
  q += 0.05 * vec2(sin(q.y * 3.1 + uTime * 0.07 + S.seed), sin(q.x * 2.7 - uTime * 0.05));
  r = length(q);
  float a = atan(q.y, q.x);

  float u = S.arms * a + S.twist * log(r + 0.03) + S.drift * uTime
          + 0.45 * sin(2.0 * a + 3.5 * r + uTime * 0.05 + S.seed);
  float w = u / TAU;
  float s = fract(w);
  // Each arm is one continuous sheet winding round and round. Crossing the
  // atan() seam bumps floor(w) by 'arms', so the arm index (mod arms) is what
  // stays continuous everywhere.
  float id = mod(floor(w), S.arms);

  // analytic pixel footprint of w, used to anti-alias the sheet edge
  float fw = sqrt(S.arms * S.arms + S.twist * S.twist) / max(r, 1e-3) / TAU * px * 1.5;
  float aa = smoothstep(1.0 - fw, 1.0, s);

  // A missing sheet leaves a gap; each sheet fades in where it emerges from
  // under the one before it, so right past a curled edge coverage is ~0.
  float nextId = mod(id + 1.0, S.arms);
  float here = step(hash11(id * 13.7 + S.seed), S.fill);
  float alpha = here * smoothstep(0.0, 0.35, s) * (1.0 - aa);
  vec3 c = mix(sheetColor(s, id + S.seed), sheetColor(0.0, nextId + S.seed), aa);
  return vec4(c, alpha);
}

void main() {
  vec2 p = (vUv - 0.5) * uView.zw + uView.xy;
  float px = uView.w / uResolution.y;

  Swirl back  = Swirl(vec2(0.28, 0.05), 3.0,  7.5, -0.035, 1.25, 0.0, 1.0);
  Swirl front = Swirl(vec2(0.10, -0.02), 3.0, -6.0,  0.030, 1.45, 5.0, 0.6);

  // ---- back layer: full spiral of sheets
  float rb;
  vec4 B = swirl(p, back, px, rb);
  float heart = exp(-rb * 1.5);
  vec3 col = mix(INK, NAVY, heart);
  col = mix(col, B.rgb * (0.3 + 0.9 * heart), smoothstep(0.02, 0.14, rb) * smoothstep(1.7, 0.3, rb));
  col += ROYAL * 0.5 * exp(-rb * rb * 60.0);

  // ---- front layer: counter-wound ribbons with gaps, casting soft shadows
  float rf, rs;
  vec4 F = swirl(p, front, px, rf);
  vec4 Fs = swirl(p + vec2(-0.012, 0.028), front, px * 12.0, rs);
  float frontFade = smoothstep(0.06, 0.2, rf) * smoothstep(1.5, 0.45, rf);
  col *= 1.0 - 0.65 * Fs.a * frontFade;
  float fHeart = exp(-rf * 1.3);
  col = mix(col, F.rgb * (0.35 + 0.9 * fHeart), F.a * frontFade);

  fragColor = vec4(col, 1.0);
}
`;
})(window.JellE = window.JellE || {});
