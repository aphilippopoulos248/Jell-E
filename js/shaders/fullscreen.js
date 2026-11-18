/*
 * Vertex shader shared by every pass: one triangle covering the screen.
 */
(function (J) {
  'use strict';
  J.shaders = J.shaders || {};

  J.shaders.fullscreenVert = /* glsl */ `#version 300 es
layout(location = 0) in vec2 aPosition;
out vec2 vUv;

void main() {
  vUv = aPosition * 0.5 + 0.5;
  gl_Position = vec4(aPosition, 0.0, 1.0);
}
`;
})(window.JellE = window.JellE || {});
