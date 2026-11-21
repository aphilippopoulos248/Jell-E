/*
 * Post-processing: a mip-chain bloom (bright parts glow) and the final
 * composite (tone mapping, vignette, gamma, dithering).
 */
(function (J) {
  'use strict';
  J.shaders = J.shaders || {};

  // 13-tap downsample (Jimenez, "Next Generation Post Processing in CoD:AW").
  // On the first level it also keeps only the bright parts (soft threshold).
  J.shaders.bloomDown = /* glsl */ `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 fragColor;

uniform sampler2D uTex;
uniform vec2  uTexel;      // 1 / source size
uniform int   uPrefilter;
uniform float uThreshold;
uniform float uKnee;

vec3 tap(vec2 o) { return texture(uTex, vUv + o * uTexel).rgb; }

void main() {
  vec3 a = tap(vec2(-2.0,  2.0)), b = tap(vec2(0.0,  2.0)), c = tap(vec2(2.0,  2.0));
  vec3 d = tap(vec2(-2.0,  0.0)), e = tap(vec2(0.0,  0.0)), f = tap(vec2(2.0,  0.0));
  vec3 g = tap(vec2(-2.0, -2.0)), h = tap(vec2(0.0, -2.0)), i = tap(vec2(2.0, -2.0));
  vec3 j = tap(vec2(-1.0,  1.0)), k = tap(vec2(1.0,  1.0));
  vec3 l = tap(vec2(-1.0, -1.0)), m = tap(vec2(1.0, -1.0));

  vec3 col = e * 0.125
           + (a + c + g + i) * 0.03125
           + (b + d + f + h) * 0.0625
           + (j + k + l + m) * 0.125;

  if (uPrefilter == 1) {
    col = min(col, vec3(40.0));
    float br = max(col.r, max(col.g, col.b));
    float soft = clamp(br - uThreshold + uKnee, 0.0, 2.0 * uKnee);
    soft = soft * soft / (4.0 * uKnee + 1e-5);
    col *= max(soft, br - uThreshold) / max(br, 1e-5);
  }
  fragColor = vec4(col, 1.0);
}
`;

  // 9-tap tent upsample, added on top of the next-larger level.
  J.shaders.bloomUp = /* glsl */ `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 fragColor;

uniform sampler2D uTex;
uniform vec2  uTexel;
uniform float uRadius;

vec3 tap(vec2 o) { return texture(uTex, vUv + o * uTexel * uRadius).rgb; }

void main() {
  vec3 s = tap(vec2(-1.0, -1.0)) + tap(vec2(0.0, -1.0)) * 2.0 + tap(vec2(1.0, -1.0))
         + tap(vec2(-1.0,  0.0)) * 2.0 + tap(vec2(0.0, 0.0)) * 4.0 + tap(vec2(1.0, 0.0)) * 2.0
         + tap(vec2(-1.0,  1.0)) + tap(vec2(0.0,  1.0)) * 2.0 + tap(vec2(1.0,  1.0));
  fragColor = vec4(s / 16.0, 1.0);
}
`;

  J.shaders.composite = /* glsl */ `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 fragColor;

uniform sampler2D uScene;
uniform sampler2D uBloom;
uniform float uBloomStrength;
uniform float uExposure;
uniform float uTime;
uniform float uPet;        // 1 = desktop pet: keep the alpha so the desktop shows around Jell-E
uniform vec3  uSharpen;    // xy = 1 / scene size, z = how much to sharpen (0: not at all)
uniform vec2  uResolution; // (for world positions: a pet's bud also hides its glow behind windows)
uniform vec3  uView;       // xy = world position of the canvas centre, z = world units per pixel
${J.shaders.hidden}
// Khronos PBR Neutral tone mapper: keeps hues, rolls highlights off to white.
vec3 toneMap(vec3 color) {
  const float startCompression = 0.8 - 0.04;
  const float desaturation = 0.15;
  float x = min(color.r, min(color.g, color.b));
  float offset = x < 0.08 ? x - 6.25 * x * x : 0.04;
  color -= offset;
  float peak = max(color.r, max(color.g, color.b));
  if (peak < startCompression) return color;
  const float d = 1.0 - startCompression;
  float newPeak = 1.0 - d * d / (peak + d - startCompression);
  color *= newPeak / peak;
  float g = 1.0 - 1.0 / (desaturation * (peak - newPeak) + 1.0);
  return mix(color, vec3(newPeak), g);
}

vec3 toSrgb(vec3 c) {
  c = max(c, 0.0);
  return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
}

float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

void main() {
  vec4 scene = texture(uScene, vUv);       // premultiplied
  if (uSharpen.z > 0.0) {
    // The pet, zoomed in: the picture is drawn with fewer pixels than it
    // fills on the screen and stretched to fit, which softens it. So its
    // edges are made steeper first: each pixel is pushed away from the
    // average of its four neighbours, but never past the darkest or the
    // brightest of them (so no halo grows along an edge).
    vec4 a = textureLod(uScene, vUv + vec2(0.0, uSharpen.y), 0.0);
    vec4 b = textureLod(uScene, vUv - vec2(0.0, uSharpen.y), 0.0);
    vec4 c = textureLod(uScene, vUv + vec2(uSharpen.x, 0.0), 0.0);
    vec4 d = textureLod(uScene, vUv - vec2(uSharpen.x, 0.0), 0.0);
    vec4 lo = min(scene, min(min(a, b), min(c, d)));
    vec4 hi = max(scene, max(max(a, b), max(c, d)));
    scene = clamp(scene + (4.0 * scene - a - b - c - d) * uSharpen.z, lo, hi);
  }
  vec3 col = scene.rgb + texture(uBloom, vUv).rgb * uBloomStrength;
  col = toneMap(col * uExposure);
  // dithering hides banding in the dark blue gradients
  float dither = (hash12(gl_FragCoord.xy + fract(uTime) * 61.0) - 0.5) / 255.0;

  if (uPet > 0.5) {
    if (hidden((gl_FragCoord.xy - 0.5 * uResolution) * uView.z + uView.xy)) {
      fragColor = vec4(0.0);
      return;
    }
    // Laid over the desktop. Light with no coverage of its own (the glow,
    // bloom) still needs some alpha to show up, so every pixel is at least
    // as opaque as it is bright.
    float a = clamp(max(scene.a, max(col.r, max(col.g, col.b))), 0.0, 1.0);
    vec3 c = toSrgb(min(col / max(a, 1e-5), 1.0)) * a;
    fragColor = vec4(clamp(c + dither * a, 0.0, a), a);
    return;
  }

  vec2 q = (vUv - 0.5) * vec2(1.0, 0.9);
  col *= 1.0 - 0.55 * dot(q, q);         // gentle vignette
  fragColor = vec4(toSrgb(col) + dither, 1.0);
}
`;
})(window.JellE = window.JellE || {});
