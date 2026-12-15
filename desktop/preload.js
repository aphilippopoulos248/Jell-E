/*
 * The bridge between the pet page and the app (desktop/main.js).
 * Shows up in the page as window.jelleDesktop, which is also how js/main.js
 * knows it's running as a desktop pet.
 */
'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('jelleDesktop', {
  /**
   * Asked once per frame: the cursor's position in CSS pixels from the
   * window's top-left corner ({ x, y }), and `inset`: how far in from the
   * window's edges the screen's work area starts ({ left, top, right,
   * bottom }: the taskbar, which the window covers but Jell-E keeps off).
   */
  cursor: () => ipcRenderer.sendSync('jelle:cursor'),

  /** true while the cursor is over Jell-E: the window then takes clicks instead of passing them through. */
  setClickable: (on) => ipcRenderer.send('jelle:clickable', !!on),

  /** Jell-E couldn't start (e.g. no WebGL 2): tell the user and quit. */
  fatal: (message) => ipcRenderer.send('jelle:fatal', String(message)),

  // ---- talking (desktop/chat.js) ----

  /** Right-click on Jell-E: pop up the chat box. */
  openChat: () => ipcRenderer.send('jelle:open-chat'),

  /** Jell-E is off somewhere: close the chat box (it would be left behind). */
  closeChat: () => ipcRenderer.send('jelle:close-chat'),

  /**
   * The chat box opens ({ open: true, room }: it needs `room` CSS pixels
   * below Jell-E; answer with chatAnchor) or closes ({ open: false }).
   */
  onChat: (listener) => ipcRenderer.on('jelle:chat', (_event, state) => listener(state)),

  /** Where the chat box goes: its top centre, in CSS pixels from the window's top-left. */
  chatAnchor: (x, y) => ipcRenderer.send('jelle:chat-anchor', { x, y }),

  /** What Jell-E says, bit by bit: { type: 'thinking' | 'text' | 'pause' | 'done' | 'error', text }. */
  onSpeech: (listener) => ipcRenderer.on('jelle:speech', (_event, event) => listener(event)), // (`voiced`: its voice is saying it out loud)

  /**
   * Jell-E saying it out loud (desktop/voice.js): { type: 'audio', audio, rate }
   * the next bit of speech, as MP3 bytes (a Uint8Array), to play after the
   * bits before it, `rate` times as fast as it was recorded (which makes it
   * that much higher); or { type: 'stop' }: hush, now.
   */
  onVoice: (listener) => ipcRenderer.on('jelle:voice', (_event, event) => listener(event)),

  /** Turning evil: its laugh, in its own voice (desktop/voice.js), comes back on onVoice like the rest of what it says. */
  laugh: () => ipcRenderer.send('jelle:laugh'),

  /**
   * How Jell-E feels about what you told it (desktop/feel.js; js/sim/feel.js
   * acts it out): { feeling, level }, feeling being 'celebrate', 'comfort',
   * 'upset', 'blush', 'forgive', 'excited', 'scared', 'disgusted' or 'evil',
   * and level 1 | 2 | 3: how big (evil: 1 on, 0 off).
   */
  onFeel: (listener) => ipcRenderer.on('jelle:feel', (_event, event) => listener(event)),

  // ---- hearing you (desktop/ears.js) ----

  /**
   * Jell-E's ears (js/ui/ears.js, and the caption under it: js/ui/caption.js):
   * { type: 'mic', on } open or close the microphone (answer with earsMic);
   * { type: 'mode', talking, why } a conversation starts ("Hey Jell-E") or
   * ends (`why`: 'bye', 'quiet', 'away' or 'off'); { type: 'speech', on }
   * someone started or stopped speaking; { type: 'heard', text, final } what
   * they've said so far (final: false), or what went to Jell-E once they
   * stopped (final: true; '' for nothing).
   */
  onEars: (listener) => ipcRenderer.on('jelle:ears', (_event, event) => listener(event)),

  /**
   * The next bit of what the microphone hears: `samples`, 16 kHz mono (a
   * Float32Array); `own`: Jell-E's own sound (its voice, its music) was
   * playing meanwhile, which the microphone may have heard too.
   */
  earsAudio: (samples, own) => ipcRenderer.send('jelle:ears-audio', { samples, own: !!own }),

  /** How the microphone is: { on: true }, or { on: false, error, message } when it couldn't be opened. */
  earsMic: (state) => ipcRenderer.send('jelle:ears-mic', state),

  // ---- doing things (desktop/tasks.js) ----

  /**
   * A task starts ({ type: 'start', id, target }: go over and send a bud to
   * `target`, an app's icon or a button, as { x, y, size } in CSS pixels,
   * with `onDesktop` (true: an icon, the bud hides behind windows; false: a
   * button in an app), `clear` (a text field: clear jelly), `typing` (it's
   * about to type there: the bud sits just past the text) and `backdrop`, a
   * picture of what's around it, { url, x, y, w, h }; or keep it close when
   * target is null. Answer with taskArrived once it's there), the text it's
   * typing has grown ({ type: 'move', id, x, y }: now it ends there, so the
   * bud hops on), or it's over ({ type: 'done', id, ok }: the bud presses
   * down and comes home).
   */
  onTask: (listener) => ipcRenderer.on('jelle:task', (_event, task) => listener(task)),

  /** A task's bud has landed: the app can be started, or the button pressed. */
  taskArrived: (id) => ipcRenderer.send('jelle:task-arrived', id),

  /**
   * Where the windows in front of the desktop are, while buds are out
   * ([{ x, y, w, h }] in CSS pixels): buds away from Jell-E hide behind them.
   */
  onCovers: (listener) => ipcRenderer.on('jelle:covers', (_event, covers) => listener(covers)),

  /**
   * Jell-E using the computer (desktop/hands.js; the buds on the buttons it
   * presses come through onTask): { active: true } it starts (Jell-E can't
   * be clicked), { act: tool } it just pressed keys (Jell-E squishes),
   * { active: false } it's done (it goes back to its spot).
   */
  onAgent: (listener) => ipcRenderer.on('jelle:agent', (_event, state) => listener(state)),

  // ---- where Jell-E goes (desktop/go.js) ----

  /**
   * Asked to go somewhere: { follow } follow the cursor around (true) or
   * stop and stay put (false); { spot: [x, y] } go to a place on the screen
   * (-1..1 each way, +y up) and stay there; { cursor: true } come to the
   * cursor and stay there.
   */
  onGo: (listener) => ipcRenderer.on('jelle:go', (_event, order) => listener(order)),

  // ---- zooming in (desktop/zoom.js) ----

  /**
   * Zoom in ({ on: true }: glide to the middle of the screen and come up
   * close, big, and stay there) or back out ({ on: false }: shrink back and
   * go back to its spot).
   */
  onZoom: (listener) => ipcRenderer.on('jelle:zoom', (_event, order) => listener(order)),

  // ---- games (desktop/games.js, desktop/revenge.js) ----

  /**
   * Playing a game with you: { type: 'sit', board } go and sit beside the
   * board's window (`board`: { x, y, w, h }, CSS px); { type: 'away', ms }
   * look away (you pressed Cheat), { type: 'back', suspicious } look back
   * (squinting at the board, "hmm?"); { type: 'caught', ms } it caught you
   * cheating: it stares, a grin spreading over its cute face, far too wide;
   * { type: 'snap', ms } and then it's evil, in your face, screaming;
   * { type: 'loom', board }
   * its revenge: loom big beside the board; { type: 'lunge' } lunge at the
   * board (its move); { type: 'scare', ms } a jumpscare: huge, in your face,
   * screaming, for `ms`; { type: 'end' } back to its spot, its usual size.
   */
  onGame: (listener) => ipcRenderer.on('jelle:game', (_event, event) => listener(event)),

  // ---- the evil desktop (desktop/infect.js) ----

  /**
   * Its sludge over the computer: { type: 'where' } say where it is
   * (infectWhere); { type: 'spread' } it's spreading out from it now;
   * { type: 'recede' } it's drawing back into it.
   */
  onInfect: (listener) => ipcRenderer.on('jelle:infect', (_event, event) => listener(event)),

  /** Where Jell-E is now (CSS px in its window), for its sludge to spread out from. */
  infectWhere: (x, y) => ipcRenderer.send('jelle:infect-where', { x: Number(x), y: Number(y) }),

  // ---- moving between screens (desktop/screens.js) ----

  /**
   * Go to another screen: { id, side, from, to, toward }. Travel off this
   * window's `side` ('left', 'right', 'top' or 'bottom') through the part of
   * it from `from` to `to` (CSS px), heading for `toward`; once off the
   * screen, answer with crossed.
   */
  onCross: (listener) => ipcRenderer.on('jelle:cross', (_event, cross) => listener(cross)),

  /** Off the screen, having left by `exit` (a point on the edge, CSS px): the window can move over. */
  crossed: (id, exit) => ipcRenderer.send('jelle:crossed', { id, exit }),

  /**
   * The window has moved to the other screen ({ id, side, at, size }, size
   * being its new size in CSS px): come in by its `side` at `at`.
   */
  onEnter: (listener) => ipcRenderer.on('jelle:enter', (_event, enter) => listener(enter)),

  // ---- changing shape (desktop/morph.js) ----

  /**
   * Claude drew a shape for Jell-E to turn into for a moment:
   * { id, paths, holes, face, seconds } (see desktop/morph.js). Answer with morphDone.
   */
  onMorph: (listener) => ipcRenderer.on('jelle:morph', (_event, request) => listener(request)),

  /** Whether that worked: { ok: true }, or { ok: false, error } saying what's wrong with the drawing. */
  morphDone: (id, answer) => ipcRenderer.send('jelle:morph-done', { ...answer, id }),

  // ---- music (desktop/music.js) ----

  /**
   * Music to play or listen to, and dance to (js/ui/music.js lists them):
   * { type: 'play', id, audio, mime, title, artist, duration, lyrics, sing, dj,
   * mood, colors, volume } a song to play, `audio` being its sound file's
   * bytes (a Uint8Array) and `lyrics` its words, timed ([{ t, text }]) or
   * null; { type: 'listen', id, sing, dj, mood, colors } listen to the
   * computer's sound; { type: 'track', title, artist, duration, position, at,
   * playing, lyrics } what's playing while it listens; { type: 'lyrics', id,
   * lyrics } a song's words, come after it started; { type: 'sing', on },
   * { type: 'dj', on } (DJ it, with its musical droplets, or stop),
   * { type: 'mood', mood, colors }, { type: 'pause' }, { type: 'resume' },
   * { type: 'volume', volume } or { type: 'stop' }.
   */
  onMusic: (listener) => ipcRenderer.on('jelle:music', (_event, event) => listener(event)),

  /**
   * How the music is going: { id, state, error, duration }, state being
   * 'playing', 'listening', 'paused', 'ended', 'stopped' or 'error'.
   */
  musicState: (state) => ipcRenderer.send('jelle:music-state', state),
});
