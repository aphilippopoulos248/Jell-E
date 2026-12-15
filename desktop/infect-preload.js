/*
 * The bridge between the evil desktop's windows (desktop/infect/infect.html)
 * and the app (desktop/infect.js). Shows up in the page as window.jelleInfect.
 */
'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('jelleInfect', {
  /**
   * What the app says: { type: 'setup', layer, at, w, h, unit, origin, here,
   * bar, work, icons, buttons, windows, music, quiet, seed } what to draw
   * (physical px; `at`: when the spread starts, Date.now(), 0: already
   * spread; `music`: this page plays its music, `quiet`: hushed for now);
   * { type: 'icons', icons } the desktop's icons moved; { type: 'buttons',
   * buttons } the taskbar's buttons; { type: 'windows', windows } the
   * windows in front of the desktop, topmost first ({ id, x, y, w, h, app });
   * { type: 'cursor', at, w } where the cursor is (in a window `w` px wide);
   * { type: 'sfx', name, args } a sound to play (the page with the music);
   * { type: 'music', on } its music has the floor, or keeps out of the way;
   * { type: 'eaten', levels } its game: how far eaten each window is ([[id, 0..1]]);
   * { type: 'game', ... } its game, Blind Spot (desktop/blindspot.js; hunt.js on the page);
   * { type: 'recede', at } draw it all back.
   */
  on: (listener) => ipcRenderer.on('jelle:infect', (_event, message) => listener(message)),

  /** The page is up and can draw. */
  ready: () => ipcRenderer.send('jelle:infect-page', 'ready'),

  /** Something the app should know about this page: { eyes: [{ x, y, r }] } where its eyes are (the window's physical px). */
  report: (what) => ipcRenderer.send('jelle:infect-page', { report: what }),

  /** A sound for the page with the music to play (desktop/game/horror.js: 'squelch', 'scratch', ...). */
  sfx: (name, args) => ipcRenderer.send('jelle:infect-page', { sfx: String(name), args: Array.isArray(args) ? args : [] }),
});
