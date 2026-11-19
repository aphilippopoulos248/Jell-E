/*
 * Vertex shader shared by every pass: one triangle covering the screen.
 *
 * Also a piece of fragment shader shared by the jelly and composite passes
 * (pasted into both): the desktop pet's buds live on the desktop, so they're
 * hidden wherever a window is in front of it (js/sim/buds.js).
 */
(function (J) {
  'use strict';
  J.shaders = J.shaders || {};

  J.shaders.MAX_HIDE = 16; // windows a bud can hide behind (pasted into the GLSL below)

  J.shaders.fullscreenVert = /* glsl */ `#version 300 es
layout(location = 0) in vec2 aPosition;
out vec2 vUv;

void main() {
  vUv = aPosition * 0.5 + 0.5;
  gl_Position = vec4(aPosition, 0.0, 1.0);
}
`;

  J.shaders.hidden = /* glsl */ `
#define MAX_HIDE ${J.shaders.MAX_HIDE}
uniform vec4 uHide[MAX_HIDE];   // windows in front of the desktop: xy = min, zw = max (world units)
uniform int  uHideCount;

// Is world position p behind one of those windows?
bool hidden(vec2 p) {
  for (int i = 0; i < MAX_HIDE; i++) {
    if (i >= uHideCount) break;
    vec4 r = uHide[i];
    if (p.x >= r.x && p.y >= r.y && p.x < r.z && p.y < r.w) return true;
  }
  return false;
}
`;
})(window.JellE = window.JellE || {});
