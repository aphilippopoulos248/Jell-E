/*
 * Jell-E's speech bubble (desktop pet only): what Jell-E says when you talk
 * to it. The app streams the reply in (desktop/chat.js, via
 * window.jelleDesktop.onSpeech) and js/main.js keeps the bubble next to Jell-E.
 *
 * It sits above Jell-E, or beside or below it when there's no room there,
 * with its tail pointing at Jell-E. It shows bouncing dots while Jell-E
 * thinks, fills in as the reply arrives, and fades away a while after Jell-E
 * finishes: longer replies stay up longer, and one it's still saying out
 * loud (js/ui/voice.js) stays until it has.
 *
 * Singing along to a song (js/sim/sing.js), it shows the line it's singing,
 * between musical notes (sing()). Something Jell-E says comes first: the
 * song's words come back once the reply has had its time.
 */
(function (J) {
  'use strict';

  const GAP = 12;           // CSS px between Jell-E and the bubble (the tail spans it)
  const MARGIN = 8;         // keep the bubble this far inside the window
  const TAIL_INSET = 18;    // keep the tail this far from the bubble's corners
  const BACK_ABOVE = 24;    // return above Jell-E once there's this much room to spare
  const SIDES = ['above', 'right', 'left', 'below'];
  const FADE_MS = 400;      // (matches the fade-out in css/style.css, plus a little)
  const NO_INSET = { left: 0, top: 0, right: 0, bottom: 0 };

  const { clamp } = J.math;

  /** How long a finished reply stays up, in ms. */
  const linger = (text) => Math.min(3500 + 55 * text.length, 25000);

  class Speech {
    constructor(el) {
      this.el = el;
      this.textEl = el.querySelector('.speech__text');
      this.text = '';
      this.shown = false;
      this.hideAt = Infinity;  // performance.now() when it starts to fade out
      this.fadeUntil = 0;      // ...and when it's gone (keep placing it until then)
      this.side = 'above';
      this.placed = '';        // last transform, to skip redundant style writes
      this.at = null;          // where it is: { x, y, w, h } in CSS px (see box)
      this.replying = false;   // showing something Jell-E says (rather than a song's words)
      this.lyric = '';         // the line of the song it's singing, if it is
    }

    /**
     * An event from desktop/chat.js: { type: 'thinking' | 'text' | 'done' | 'error', text } (others are ignored).
     * A 'text' that's `fresh` starts the bubble afresh (Jell-E saying something by itself, as it plays a game).
     */
    handle(event) {
      const now = performance.now();
      if (event.type === 'thinking' || event.type === 'text' || event.type === 'error') this.replying = true;
      switch (event.type) {
        case 'thinking':
          this.text = '';
          this._show('thinking');
          this.hideAt = Infinity;
          break;
        case 'text':
          if (event.fresh) this.text = ''; // (something it says by itself: not added on to what was up)
          this.text += event.text;
          this._show('talking');
          this.hideAt = Infinity;
          break;
        case 'done':
          if (this.text.trim()) this.hideAt = now + linger(this.text);
          else this._done(now); // (nothing was said)
          break;
        case 'error':
          this.text = event.text;
          this._show('error');
          this.hideAt = now + linger(this.text) + 2000;
          break;
      }
    }

    /** Hush, now: the bubble goes (it has caught you cheating, and says nothing at all: js/main.js). */
    hush() {
      if (this.shown && this.el.dataset.mode !== 'singing') this._done(performance.now());
    }

    /** A finished reply stays up until `until` at least (performance.now() time): it's still being said out loud. */
    keep(until) {
      if (this.shown && this.hideAt < until) this.hideAt = until;
    }

    /**
     * Singing along: the line of the song it's singing now ('' for none).
     * It shows unless Jell-E is saying something.
     */
    sing(line) {
      line = line || '';
      if (line === this.lyric) return;
      this.lyric = line;
      if (this.replying) return;
      if (line) this._show('singing', line);
      else if (this.shown) this._hide(performance.now());
    }

    /** Where the bubble is ({ x, y, w, h }, CSS px) while it's up, or null: for the caption to keep out of (js/ui/caption.js). */
    get box() {
      return this.shown ? this.at : null;
    }

    /** Call every frame. Returns true while the bubble is on screen (then place() it). */
    update(now) {
      if (this.shown && now >= this.hideAt) this._done(now);
      return this.shown || now < this.fadeUntil;
    }

    /**
     * Puts the bubble next to Jell-E. `blob` is Jell-E's silhouette in CSS
     * pixels: { left, top, right, bottom } plus its centre { x, y }. While
     * `chatting`, the chat box is below Jell-E, so the bubble keeps out of there.
     * `inset` ({ left, top, right, bottom }, CSS px) is how far in from the
     * window's edges it has to stay as well (the taskbar).
     */
    place(blob, chatting, inset = NO_INSET) {
      const w = this.el.offsetWidth;
      const h = this.el.offsetHeight;
      const left = MARGIN + inset.left;
      const top = MARGIN + inset.top;
      const right = window.innerWidth - MARGIN - inset.right;
      const bottom = window.innerHeight - MARGIN - inset.bottom;
      const clampX = (x) => clamp(x, left, right - w);
      const clampY = (y) => clamp(y, top, bottom - h);

      const spot = (side) => {
        switch (side) {
          case 'above': return [clampX(blob.x - w / 2), blob.top - GAP - h];
          case 'below': return [clampX(blob.x - w / 2), blob.bottom + GAP];
          case 'right': return [blob.right + GAP, clampY(blob.y - h / 2)];
          default:      return [blob.left - GAP - w, clampY(blob.y - h / 2)];
        }
      };
      const fits = (side, spare = 0) => {
        if (side === 'below' && chatting) return false;
        const [x, y] = spot(side);
        return x >= left + spare && y >= top + spare &&
               x + w <= right - spare && y + h <= bottom - spare;
      };

      // Above if possible; otherwise stay put while it still fits (no flip-flopping).
      if (fits('above', this.side === 'above' ? 0 : BACK_ABOVE)) this.side = 'above';
      else if (!fits(this.side)) this.side = SIDES.find((s) => fits(s)) || 'above';

      let [x, y] = spot(this.side);
      x = Math.round(clampX(x));
      y = Math.round(clampY(y));
      const vertical = this.side === 'above' || this.side === 'below';
      const tail = vertical
        ? clamp(blob.x - x, TAIL_INSET, w - TAIL_INSET)
        : clamp(blob.y - y, TAIL_INSET, h - TAIL_INSET);

      this.at = { x, y, w, h };
      const placed = `${x},${y},${Math.round(tail)},${this.side}`;
      if (placed === this.placed) return;
      this.placed = placed;
      this.el.dataset.side = this.side;
      this.el.style.setProperty('--tail', `${Math.round(tail)}px`);
      this.el.style.transform = `translate(${x}px, ${y}px)`;
    }

    /**
     * A reply has had its time: back to the song's words if it's singing,
     * otherwise away. (And it's over: something said later, like a song
     * starting, isn't added on to it.)
     */
    _done(now) {
      this.replying = false;
      this.text = '';
      if (this.lyric) this._show('singing', this.lyric);
      else this._hide(now);
    }

    _show(mode, text = this.text) {
      this.el.dataset.mode = mode;
      if (mode === 'singing') this.hideAt = Infinity;
      const t = this.textEl;
      t.textContent = text.replace(/^\s+/, '');
      // Long replies: keep the newest words in view, fading out the top.
      t.scrollTop = t.scrollHeight;
      t.classList.toggle('is-clipped', t.scrollHeight > t.clientHeight + 1);
      if (!this.shown) {
        this.shown = true;
        this.el.classList.add('is-shown');
      }
    }

    _hide(now) {
      this.shown = false;
      this.hideAt = Infinity;
      this.fadeUntil = now + FADE_MS;
      this.el.classList.remove('is-shown');
    }
  }

  J.Speech = Speech;
})(window.JellE = window.JellE || {});
