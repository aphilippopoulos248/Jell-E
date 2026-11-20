/*
 * Small maths helpers shared by the simulation and UI scripts (J.math), so
 * each one is written once.
 */
(function (J) {
  'use strict';

  const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

  const lerp = (a, b, t) => a + (b - a) * t;

  /** Eases 0..1 in and out (flat at both ends). */
  const smooth = (t) => t * t * (3 - 2 * t);

  /** 0 up to `a`, 1 from `b` on, eased in between (like GLSL's smoothstep). */
  const smoothstep = (a, b, v) => smooth(clamp((v - a) / (b - a), 0, 1));

  /** A random number from `a` to `b`. */
  const rand = (a, b) => a + Math.random() * (b - a);

  /** Moves `v` toward `target` at `rate` per second: the same at any frame rate. */
  const approach = (v, target, rate, dt) => v + (target - v) * (1 - Math.exp(-rate * dt));

  /** Turns angle `a` toward `b` (radians) the short way round, at `rate` per second. */
  function approachAngle(a, b, rate, dt) {
    let d = b - a;
    d -= Math.round(d / (2 * Math.PI)) * 2 * Math.PI;
    const turned = a + d * (1 - Math.exp(-rate * dt));
    return turned - Math.round(turned / (2 * Math.PI)) * 2 * Math.PI; // (kept between -pi and pi)
  }

  J.math = { clamp, lerp, smooth, smoothstep, rand, approach, approachAngle };
})(window.JellE = window.JellE || {});
