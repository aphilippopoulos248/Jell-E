/*
 * A small fast Fourier transform (J.FFT), for listening to music
 * (js/sim/groove.js): radix-2, in place, on complex numbers kept as two
 * arrays (real and imaginary parts). The sizes are powers of two.
 */
(function (J) {
  'use strict';

  class FFT {
    constructor(n) {
      if (n < 2 || (n & (n - 1))) throw new Error(`FFT size must be a power of two, not ${n}`);
      this.n = n;
      this.cos = new Float64Array(n / 2);
      this.sin = new Float64Array(n / 2);
      for (let i = 0; i < n / 2; i++) {
        this.cos[i] = Math.cos((2 * Math.PI * i) / n);
        this.sin[i] = Math.sin((2 * Math.PI * i) / n);
      }
      // where each element goes in the bit-reversed order the butterflies need
      this.rev = new Uint32Array(n);
      const bits = Math.log2(n);
      for (let i = 0; i < n; i++) {
        let r = 0;
        for (let b = 0; b < bits; b++) r |= ((i >> b) & 1) << (bits - 1 - b);
        this.rev[i] = r;
      }
    }

    /** Transforms (re, im) in place (forward, unscaled). */
    transform(re, im) {
      const n = this.n;
      const rev = this.rev;
      const cos = this.cos;
      const sin = this.sin;
      for (let i = 0; i < n; i++) {
        const j = rev[i];
        if (j > i) {
          let t = re[i]; re[i] = re[j]; re[j] = t;
          t = im[i]; im[i] = im[j]; im[j] = t;
        }
      }
      for (let size = 2; size <= n; size <<= 1) {
        const half = size >> 1;
        const step = n / size;
        for (let i = 0; i < n; i += size) {
          for (let j = 0, k = 0; j < half; j++, k += step) {
            const wr = cos[k];
            const wi = -sin[k];
            const a = i + j;
            const b = a + half;
            const tr = wr * re[b] - wi * im[b];
            const ti = wr * im[b] + wi * re[b];
            re[b] = re[a] - tr;
            im[b] = im[a] - ti;
            re[a] += tr;
            im[a] += ti;
          }
        }
      }
    }
  }

  J.FFT = FFT;
})(window.JellE = window.JellE || {});
