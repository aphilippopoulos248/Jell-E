/*
 * Where Jell-E goes (desktop pet): its spot, following the cursor, trips to
 * the tasks it does, and getting from one screen to the next.
 *
 * The app says what's wanted (desktop/go.js, desktop/tasks.js and
 * desktop/screens.js, by way of js/main.js). Every frame, update() works out
 * the point Jell-E is heading for, the `lead`: the blob's head is pulled
 * toward it (js/sim/creature.js), so Jell-E glides there and wobbles to a stop.
 *
 * Jell-E sits in its spot (`home`) and watches the cursor. It only follows
 * the cursor around when asked to (the Go tool, desktop/go.js, or the tray
 * menu), and then keeps its distance, so it never covers what you're
 * pointing at: it stays put while the cursor is within `leash`, and is
 * towed along behind it, as if on a lead, when it goes further.
 *
 * To do a task at a desktop icon, or press a button while it uses the
 * computer, it glides over to it first, stops a little way off and sends a
 * bud the rest of the way (js/sim/buds.js). Between tasks it stays where it
 * is, and when it's all done it goes back to its spot.
 *
 * The pet's window covers just one screen. To get to another, Jell-E travels
 * off this one's edge facing it (startCrossing, checkCrossing), the window
 * moves over, and it comes in by the matching edge there (enter). No jumping.
 *
 * Zoomed in (js/sim/close-up.js), it rests in the middle of the screen
 * instead of its spot, up close and big. While it's big it holds back there
 * before it goes anywhere else, so it shrinks before it sets off, and its
 * buds only go out once it's back to its usual size.
 *
 * The window covers the whole screen, taskbar included, so that buds can go
 * and press things there. Jell-E itself keeps to the screen's work area,
 * `edgeMargin` inside it: `inset` says how far in from the window's edges
 * that starts.
 *
 * Everything here is in world units (see js/config.js): js/main.js converts
 * from and to the window's CSS pixels.
 */
(function (J) {
  'use strict';

  const { clamp } = J.math;

  const OUTSIDE = 0.5;  // how far past the edge (world units) it heads, and comes in from
  const NORMALS = { left: [-1, 0], right: [1, 0], top: [0, 1], bottom: [0, -1] }; // (out of the window; +y is up)

  class Travel {
    /**
     * `cfg` is config.pet, `zoom` the world units per window height;
     * `creature`, `pointer` and `buds` are the page's (it watches where
     * they are, and starts a task's bud once it has got to it), and
     * `closeUp` how zoomed in it is.
     */
    constructor(cfg, zoom, { creature, pointer, buds, closeUp }) {
      this.cfg = cfg;
      this.zoom = zoom;
      this.creature = creature;
      this.pointer = pointer;
      this.buds = buds;
      this.closeUp = closeUp;

      this.lead = { x: 0, y: 0, vx: 0, vy: 0 }; // where Jell-E is headed right now
      this.home = { spot: cfg.home }; // its spot: { spot: [-1..1, -1..1] } (a place on the screen), { x, y } or { cursor: true }
      this.placed = false;   // (it starts out at home)
      this.following = false;
      this.towing = false;   // following, and caught up with the cursor: towed along directly
      this.trips = [];       // tasks to go to (icons, buttons), in turn: { id, target, since, x, y }
      this.parked = null;    // where it waits while a bud is out on a task: { x, y }
      this.crossing = null;  // on its way off this screen: { id, side, exit, out, gone }
      this.comingIn = false; // just come in from another screen: still gliding in from past the edge
      this.inset = { left: 0, top: 0, right: 0, bottom: 0 }; // the work area, in from the window's edges (the taskbar's side)
      this.time = 0;         // (the page's clock, as of the last update)
      this._sil = [0, 0, 0, 0];
    }

    // ---- what's asked of it ---------------------------------------------------

    /**
     * Asked to follow the cursor, to stay, to come over or to go somewhere
     * (desktop/go.js): { follow } follow the cursor around (true) or stop
     * and stay put (false); { spot: [x, y] } go to a place on the screen
     * (-1..1 each way, +y up); { cursor: true } come to the cursor. Wherever
     * it goes becomes its spot. (Off somewhere, or after the cursor, it's no
     * longer zoomed in.)
     */
    go(order) {
      if (order.spot || order.cursor || order.follow === true) this.closeUp.set(false);
      if (order.follow === true) this.following = true;
      if (order.follow === false) {
        this.following = false;
        // (it stays where it is; zoomed in, it's only in the middle for now: its spot stays where it was)
        if (!this.closeUp.on) this.home = { x: this.lead.x, y: this.lead.y };
      }
      if (order.spot) this.home = { spot: order.spot };
      if (order.cursor) this.home = { cursor: true };
    }

    /** A task at `target` ({ x, y, typing }: an icon, button or text field): go over, then send the bud `id` to it. */
    addTrip(id, target) {
      this.trips.push({ id, target, since: this.time });
    }

    /** The target of a task it hasn't got to yet has moved to `at` ({ x, y }). False if there's no such trip (its bud is out already). */
    moveTrip(id, at) {
      const trip = this.trips.find((t) => t.id === id);
      if (trip) Object.assign(trip.target, at); // (it'll go straight to the new spot)
      return !!trip;
    }

    /** A task is over: if Jell-E never got to it, it needn't go. */
    dropTrip(id) {
      const i = this.trips.findIndex((trip) => trip.id === id);
      if (i >= 0) this.trips.splice(i, 1);
    }

    /**
     * How far Jell-E can go from where it's heading, each way, and still be
     * on the screen: { left, right, down, up } (world units), into `out`.
     * (For dancing: js/sim/dance.js.)
     */
    roomAround(out = {}) {
      const [x0, y0, x1, y1] = this._room();
      out.left = this.lead.x - x0;
      out.right = x1 - this.lead.x;
      out.down = this.lead.y - y0;
      out.up = y1 - this.lead.y;
      return out;
    }

    /** Is it off somewhere: on the way to a task, waiting for a bud, or going to (or coming from) another screen? */
    get busy() {
      return this.trips.length > 0 || !!this.parked || !!this.crossing || this.comingIn;
    }

    // ---- every frame ----------------------------------------------------------

    /**
     * Moves the lead on by `dt` seconds and returns it ({ x, y }). `time` is
     * the page's clock; it stays put while `chatting` (the chat box is under
     * it), and between tasks while `working` (using the computer).
     */
    update(time, dt, { chatting = false, working = false } = {}) {
      const p = this.cfg;
      const lead = this.lead;
      const trips = this.trips;
      this.time = time;
      if (!this.placed) {
        Object.assign(lead, this._spotPoint()); // (even if it's to zoom in straight away: it sets off from there)
        this.placed = true;
      }
      if (this.parked && !trips.length && !this.buds.busy()) this.parked = null; // (its buds are home)

      // A task at an icon, button or text field: go there, then send a bud the
      // rest of the way. Several waiting: it doesn't go to each in turn, but
      // splits off buds for all it can reach from there at once. (Zoomed in,
      // once it's back to its usual size.)
      const trip = this._nextTrip();
      if (trip && !chatting && this.closeUp.small) {
        if (this._arrived(trip.x, trip.y) || time - trip.since > p.tripTimeout) {
          trips.shift();
          this.buds.start(trip.id, trip.target, this.creature);
          for (let i = 0; i < trips.length;) {
            const other = trips[i];
            if (this._gapTo(other.target) > 2 * p.taskRange) {
              i++; // (too far: it goes there next)
              continue;
            }
            trips.splice(i, 1);
            this.buds.start(other.id, other.target, this.creature);
          }
          this.parked = { x: lead.x, y: lead.y };
        }
      }

      // Where to now? (It stays put under the chat box.)
      const wasTowing = this.towing;
      this.towing = false;
      let goal = null;
      let speed = p.travelSpeed;
      if (chatting) goal = null;
      else if (trips.length) goal = this._nextTrip();
      else if (this.parked) goal = this.parked;
      else if (this.crossing) {
        goal = this.crossing.gone ? null : this.crossing.out; // (off the edge, then it waits for the window to move)
        if (this.following) speed = p.followSpeed;
      } else if (working) goal = null; // (between tasks: it stays where it is)
      else if (this.following) {
        goal = this._nearCursor(p.leash);
        speed = p.followSpeed; // (catching up)
        this.towing = this.closeUp.small && (wasTowing || Math.hypot(goal.x - lead.x, goal.y - lead.y) < 0.02);
      } else goal = this._homePoint(); // (zoomed in: the middle of the screen)
      // Still big from zooming in: it shrinks before it sets off.
      if (goal && !this.towing) goal = this.closeUp.hold(goal, this.middle);

      if (this.towing) {
        // Caught up with the cursor: towed along directly, right behind it.
        lead.vx = (goal.x - lead.x) / Math.max(dt, 1e-3);
        lead.vy = (goal.y - lead.y) / Math.max(dt, 1e-3);
        Object.assign(lead, goal);
      } else if (goal) {
        this._glide(dt, goal.x, goal.y, speed);
      } else {
        lead.vx = lead.vy = 0;
      }
      // Never off the screen, except going to or coming from another one.
      const inside = this._onScreen(lead.x, lead.y);
      if (this.comingIn && inside.x === lead.x && inside.y === lead.y) this.comingIn = false;
      if (!this.crossing && !this.comingIn) Object.assign(lead, inside);
      return lead;
    }

    // ---- from one screen to the next (desktop/screens.js) ------------------------

    /**
     * Off to another screen: { id, side, from, to, toward }. It leaves by
     * this window's `side` ('left', 'right', 'top' or 'bottom'), where the
     * way from it to `toward` crosses the edge, kept inside the stretch of
     * edge from `from` to `to`.
     */
    startCrossing({ id, side, from: a, to: b, toward: t }) {
      const lead = this.lead;
      const vertical = side === 'left' || side === 'right';
      const along = (q) => (vertical ? q.y : q.x);
      const across = (q) => (vertical ? q.x : q.y);
      const lo = Math.min(along(a), along(b));
      const hi = Math.max(along(a), along(b));
      const margin = Math.min(0.2, (hi - lo) / 2);
      const d = across(t) - across(lead);
      const s = Math.abs(d) > 1e-6 ? clamp((across(a) - across(lead)) / d, 0, 1) : 0;
      const where = clamp(along(lead) + (along(t) - along(lead)) * s, lo + margin, hi - margin);
      const exit = vertical ? { x: a.x, y: where } : { x: where, y: a.y };
      const [nx, ny] = NORMALS[side];
      this.crossing = { id, side, exit, out: { x: exit.x + nx * OUTSIDE, y: exit.y + ny * OUTSIDE }, gone: false };
      this.towing = false;
    }

    /**
     * Crossing: once all of Jell-E is past the edge, it's off this screen
     * and the window can move. Returns the crossing ({ id, exit }: where on
     * the edge it left) the moment that happens, otherwise null.
     */
    checkCrossing() {
      const c = this.crossing;
      if (!c || c.gone) return null;
      const s = this.closeUp.bounds(this.creature.silhouetteBounds(this._sil)); // (as big as it looks)
      const e = c.exit;
      const m = 0.02;
      const past = {
        left: s[2] < e.x - m, right: s[0] > e.x + m, top: s[1] > e.y + m, bottom: s[3] < e.y - m,
      }[c.side];
      if (!past) return null;
      c.gone = true;
      return c;
    }

    /**
     * The window is on the other screen now: Jell-E comes in from past its
     * `side` edge at `at`. Returns how far everything of it has to be moved
     * at once to be there, { dx, dy } (Creature#shift and the rest).
     */
    enter(side, at) {
      const [nx, ny] = NORMALS[side];
      const x = at.x + nx * OUTSIDE * 0.6;
      const y = at.y + ny * OUTSIDE * 0.6;
      const dx = x - this.creature.cx;
      const dy = y - this.creature.cy;
      this.lead.x += dx; // (it keeps going the way it was: in)
      this.lead.y += dy;
      this.crossing = null;
      this.comingIn = true;
      this.towing = false;
      return { dx, dy };
    }

    // ---- internals ------------------------------------------------------------

    /** Where Jell-E's centre may go: [x0, y0, x1, y1], `edgeMargin` inside the screen's work area. */
    _room() {
      const p = this.cfg;
      const i = this.inset;
      const aspect = window.innerWidth / window.innerHeight;
      const hx = 0.5 * aspect * this.zoom;
      const hy = 0.5 * this.zoom;
      let x0 = -hx + i.left + p.edgeMargin;
      let x1 = hx - i.right - p.edgeMargin;
      let y0 = -hy + i.bottom + p.edgeMargin;
      let y1 = hy - i.top - p.edgeMargin;
      if (x0 > x1) x0 = x1 = (x0 + x1) / 2; // (a screen too small for the margins)
      if (y0 > y1) y0 = y1 = (y0 + y1) / 2;
      return [x0, y0, x1, y1];
    }

    _onScreen(x, y) {
      const [x0, y0, x1, y1] = this._room();
      return { x: clamp(x, x0, x1), y: clamp(y, y0, y1) };
    }

    /** The point `dist` short of the cursor, coming from where Jell-E is (or where it is, if it's that close already). */
    _nearCursor(dist) {
      const lead = this.lead;
      const dx = this.pointer.x - lead.x;
      const dy = this.pointer.y - lead.y;
      const d = Math.hypot(dx, dy);
      if (d <= dist) return { x: lead.x, y: lead.y };
      return this._onScreen(lead.x + (dx / d) * (d - dist), lead.y + (dy / d) * (d - dist));
    }

    /** Where it rests: its spot, or (zoomed in) the middle of the screen. */
    _homePoint() {
      return this.closeUp.on ? this.middle : this._spotPoint();
    }

    /** Its spot, as a point. */
    _spotPoint() {
      if (this.home.cursor) this.home = this._nearCursor(this.cfg.come); // ("come here": that's its spot now)
      const home = this.home;
      if (!home.spot) return this._onScreen(home.x, home.y);
      const [x0, y0, x1, y1] = this._room();
      return { x: (x0 + x1) / 2 + home.spot[0] * ((x1 - x0) / 2), y: (y0 + y1) / 2 + home.spot[1] * ((y1 - y0) / 2) };
    }

    /** The middle of the screen (of its work area): where it zooms in. */
    get middle() {
      const [x0, y0, x1, y1] = this._room();
      return { x: (x0 + x1) / 2, y: (y0 + y1) / 2 };
    }

    /** How far (x, y) (Jell-E, by default) is from a task's target. */
    _gapTo(t, x = this.lead.x, y = this.lead.y) {
      return Math.hypot(x - t.x, y - t.y);
    }

    /**
     * Where to stop to do a task at an icon, button or text field: right
     * where it is if that's near enough already (but not on top of it);
     * otherwise `taskReach` short of it, coming from where it is. To type,
     * it waits below or above the text, out of the way of its bud as it
     * follows the text along.
     */
    _taskSpot(t) {
      const p = this.cfg;
      const lead = this.lead;
      if (t.stay) return { x: lead.x, y: lead.y }; // (a game's square: it stays by the board, and its bud hops over)
      const gap = this._gapTo(t);
      if (t.typing) {
        if (gap <= p.taskRange && Math.abs(lead.y - t.y) >= p.taskReach * 0.6) return { x: lead.x, y: lead.y };
        const side = lead.y < t.y ? -1 : 1; // (the side it's coming from, if there's room there)
        for (const s of [side, -side]) {
          const spot = this._onScreen(t.x, t.y + s * p.taskReach);
          if (Math.abs(spot.y - t.y) >= p.taskReach * 0.6) return spot;
        }
      }
      if (gap <= p.taskRange && gap >= p.taskReach * 0.6) return { x: lead.x, y: lead.y };
      const dx = lead.x - t.x;
      const dy = lead.y - t.y;
      const d = Math.hypot(dx, dy);
      const ux = d > 1e-3 ? dx / d : 0.7;
      const uy = d > 1e-3 ? dy / d : -0.7;
      return this._onScreen(t.x + ux * p.taskReach, t.y + uy * p.taskReach);
    }

    /** Moves the lead toward (gx, gy): it speeds up, cruises at `speed` and slows down to arrive. */
    _glide(dt, gx, gy, speed) {
      const p = this.cfg;
      const lead = this.lead;
      const dx = gx - lead.x;
      const dy = gy - lead.y;
      const d = Math.hypot(dx, dy);
      const want = d > 1e-6 ? Math.min(speed, Math.sqrt(2 * p.travelBrake * d)) / d : 0;
      const k = 1 - Math.exp(-p.travelGrip * dt);
      lead.vx += (dx * want - lead.vx) * k;
      lead.vy += (dy * want - lead.vy) * k;
      if (Math.hypot(lead.vx, lead.vy) * dt >= d) { // (there: never past it)
        lead.x = gx;
        lead.y = gy;
        lead.vx = lead.vy = 0;
        return;
      }
      lead.x += lead.vx * dt;
      lead.y += lead.vy * dt;
    }

    /** The next task to go to, with where it stops for it worked out (once it is the next one), or undefined. */
    _nextTrip() {
      const trip = this.trips[0];
      if (trip && trip.x === undefined) {
        Object.assign(trip, this._taskSpot(trip.target));
        trip.since = this.time; // (its time limit counts from now)
      }
      return trip;
    }

    /** Has Jell-E got to (x, y) and settled there? */
    _arrived(x, y) {
      // (It needn't have stopped wobbling: buds split off as it comes to a stop.)
      const cr = this.creature;
      return Math.hypot(this.lead.x - x, this.lead.y - y) < 0.02 && Math.hypot(cr.cx - x, cr.cy - y) < 0.12;
    }
  }

  J.Travel = Travel;
})(window.JellE = window.JellE || {});
