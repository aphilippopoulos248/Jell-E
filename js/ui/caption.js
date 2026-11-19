/*
 * The caption under Jell-E (desktop pet only): once you've said "Hey Jell-E"
 * (desktop/ears.js), it shows that Jell-E is listening, and what it hears you
 * say as you say it, with a little meter that moves with your voice. Your
 * words go to Jell-E each time you pause (the speech bubble, js/ui/speech.js,
 * is for what Jell-E says back).
 *
 * The app tells it how the conversation is going (window.jelleDesktop.onEars):
 *   { type: 'mode', talking }     a conversation starts or ends
 *   { type: 'speech', on }        someone started or stopped speaking
 *   { type: 'heard', text, final } what they've said so far (final: false),
 *                                 or what went to Jell-E ('' for nothing)
 * While Jell-E's own sound plays (its voice, its music), what it hears may be
 * itself, so the caption doesn't show it: only things with Jell-E's name in
 * them go to Jell-E then.
 *
 * It sits below Jell-E if there's room (it sits low in its corner), or beside it.
 */
(function (J) {
  'use strict';

  const { clamp } = J.math;

  const GAP = 10;          // CSS px between Jell-E and the caption
  const MARGIN = 8;        // keep it this far inside the window
  const SHOW_FOR = 4000;   // ms what went to Jell-E stays up, before it's back to "Listening..."
  const FADE_MS = 400;     // (matches the fade-out in css/style.css, plus a little)
  const SIDES = ['below', 'left', 'right', 'above'];
  const NO_INSET = { left: 0, top: 0, right: 0, bottom: 0 };
  const LISTENING = 'Listening…';

  class Caption {
    constructor(el) {
      this.el = el;
      this.textEl = el.querySelector('.caption__text');
      this.bars = Array.from(el.querySelectorAll('.caption__bars i'));
      this.talking = false;   // in a conversation
      this.speech = false;    // someone is speaking (that it's listening to)
      this.deaf = false;      // Jell-E is making sound itself: it only listens out for its name
      this.heardUntil = 0;    // what went to Jell-E shows until then (performance.now())
      this.shown = false;
      this.fadeUntil = 0;
      this.side = 'below';
      this.placed = '';
      this.state = '';
      this.text = '';
      this.t = 0;
      this._say(LISTENING, 'listening');
    }

    /** Someone is talking to Jell-E right now (in a conversation)? (Its own music goes quieter.) */
    get hearing() {
      return this.talking && this.speech && !this.deaf;
    }

    /** An event from desktop/ears.js (see the top). */
    handle(event) {
      switch (event.type) {
        case 'mode':
          this.talking = !!event.talking;
          this.speech = false;
          this.heardUntil = 0;
          if (this.talking) {
            this._say(LISTENING, 'listening');
            this._show();
          } else {
            this._hide();
          }
          break;
        case 'speech':
          this.speech = !!event.on;
          break;
        case 'heard':
          if (!this.talking) break;
          if (event.final) {
            this.heardUntil = event.text ? performance.now() + SHOW_FOR : 0;
            this._say(event.text || LISTENING, event.text ? 'heard' : 'listening');
          } else if (!this.deaf && event.text) {
            this._say(event.text, 'hearing');
          }
          break;
      }
    }

    /**
     * Call every frame: `level` is how loud the microphone hears you (0..1),
     * `deaf` whether Jell-E is making sound itself. Returns true while the
     * caption is on screen (then place() it).
     */
    update(now, dt, level, deaf) {
      this.deaf = deaf;
      if (this.talking && this.heardUntil && now > this.heardUntil && this.state === 'heard') {
        this.heardUntil = 0;
        this._say(LISTENING, 'listening');
      }
      if (this.shown) this._meter(dt, deaf ? 0 : level);
      return this.shown || now < this.fadeUntil;
    }

    /**
     * Puts the caption by Jell-E. `blob` is Jell-E's silhouette in CSS pixels
     * ({ left, top, right, bottom } plus its centre { x, y }); `avoid` a box
     * ({ x, y, w, h }) to keep out of (the speech bubble), or null; `below`
     * how much room under Jell-E is taken (the chat box); `inset` how far in
     * from the window's edges it has to stay (the taskbar).
     */
    place(blob, avoid, below = 0, inset = NO_INSET) {
      const w = this.el.offsetWidth;
      const h = this.el.offsetHeight;
      const left = MARGIN + inset.left;
      const top = MARGIN + inset.top;
      const right = window.innerWidth - MARGIN - inset.right;
      const bottom = window.innerHeight - MARGIN - inset.bottom;
      const clampX = (x) => clamp(x, left, right - w);
      const clampY = (y) => clamp(y, top, bottom - h);
      const low = (blob.y + blob.bottom) / 2 - h / 2; // (beside it: level with its lower half)

      const spot = (side) => {
        switch (side) {
          case 'below': return [clampX(blob.x - w / 2), blob.bottom + GAP + below];
          case 'above': return [clampX(blob.x - w / 2), blob.top - GAP - h];
          case 'left': return [blob.left - GAP - w, clampY(low)];
          default: return [blob.right + GAP, clampY(low)];
        }
      };
      const fits = (side) => {
        const [x, y] = spot(side);
        if (x < left || y < top || x + w > right || y + h > bottom) return false;
        return !avoid || x >= avoid.x + avoid.w || x + w <= avoid.x || y >= avoid.y + avoid.h || y + h <= avoid.y;
      };
      // Beside it: the side with more room first (in its corner, that's toward the middle).
      const order = blob.x > window.innerWidth / 2 ? SIDES : ['below', 'right', 'left', 'above'];
      if (!fits(this.side)) this.side = order.find(fits) || 'below';
      else if (this.side !== 'below' && fits('below')) this.side = 'below';

      let [x, y] = spot(this.side);
      x = Math.round(clampX(x));
      y = Math.round(clampY(y));
      const placed = `${x},${y}`;
      if (placed === this.placed) return;
      this.placed = placed;
      this.el.style.transform = `translate(${x}px, ${y}px)`;
    }

    /** The little meter: bars that jump with your voice. */
    _meter(dt, level) {
      this.t += dt;
      const bars = this.bars;
      for (let i = 0; i < bars.length; i++) {
        const wobble = 0.55 + 0.45 * Math.abs(Math.sin(this.t * (7 + i * 2.3) + i * 1.7));
        const height = clamp(0.22 + level * wobble * 1.1, 0.22, 1);
        bars[i].style.transform = `scaleY(${height.toFixed(3)})`;
      }
    }

    _say(text, state) {
      if (text === this.text && state === this.state) return;
      this.text = text;
      this.state = state;
      this.el.dataset.state = state;
      const t = this.textEl;
      t.textContent = text;
      t.scrollTop = t.scrollHeight; // (a long one: the newest words in view)
      t.classList.toggle('is-clipped', t.scrollHeight > t.clientHeight + 1);
    }

    _show() {
      if (this.shown) return;
      this.shown = true;
      this.el.classList.add('is-shown');
    }

    _hide() {
      if (!this.shown) return;
      this.shown = false;
      this.fadeUntil = performance.now() + FADE_MS;
      this.el.classList.remove('is-shown');
    }
  }

  J.Caption = Caption;
})(window.JellE = window.JellE || {});
