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
});
