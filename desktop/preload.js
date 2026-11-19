/*
 * The bridge between the pet page and the app (desktop/main.js).
 * Shows up in the page as window.jelleDesktop, which is also how js/main.js
 * knows it's running as a desktop pet.
 */
'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('jelleDesktop', {
  /** Cursor position in CSS pixels from the window's top-left corner (asked once per frame). */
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

  /** What Jell-E says, bit by bit: { type: 'thinking' | 'text' | 'done' | 'error', text }. */
  onSpeech: (listener) => ipcRenderer.on('jelle:speech', (_event, event) => listener(event)),

  // ---- doing things (desktop/tasks.js) ----

  /**
   * A task starts ({ type: 'start', id, target }: send a bud to `target`, the
   * app's icon as { x, y, size } in CSS pixels, with `backdrop`, a picture of
   * the desktop around it, { url, x, y, w, h }; or keep it close when target
   * is null. Answer with taskArrived once it's there) or is over
   * ({ type: 'done', id, ok }: bring the bud home).
   */
  onTask: (listener) => ipcRenderer.on('jelle:task', (_event, task) => listener(task)),

  /** A task's bud has landed: the app can be started. */
  taskArrived: (id) => ipcRenderer.send('jelle:task-arrived', id),

  /**
   * Where the windows in front of the desktop are, while buds are out
   * ([{ x, y, w, h }] in CSS pixels): buds away from Jell-E hide behind them.
   */
  onCovers: (listener) => ipcRenderer.on('jelle:covers', (_event, covers) => listener(covers)),

  /**
   * Jell-E using the computer (desktop/hands.js): { active: true } it starts
   * (a bud rides on the cursor, Jell-E stays put and can't be clicked),
   * { act: tool } it just clicked / typed / scrolled (the bud taps),
   * { active: false } it's done.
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

  // ---- changing shape (desktop/morph.js) ----

  /**
   * Claude drew a shape for Jell-E to turn into for a moment:
   * { id, paths, holes, face, seconds } (see desktop/morph.js). Answer with morphDone.
   */
  onMorph: (listener) => ipcRenderer.on('jelle:morph', (_event, request) => listener(request)),

  /** Whether that worked: { ok: true }, or { ok: false, error } saying what's wrong with the drawing. */
  morphDone: (id, answer) => ipcRenderer.send('jelle:morph-done', { ...answer, id }),
});
