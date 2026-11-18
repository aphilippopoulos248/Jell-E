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

  /**
   * The chat box opens ({ open: true, room }: it needs `room` CSS pixels
   * below Jell-E; answer with chatAnchor) or closes ({ open: false }).
   */
  onChat: (listener) => ipcRenderer.on('jelle:chat', (_event, state) => listener(state)),

  /** Where the chat box goes: its top centre, in CSS pixels from the window's top-left. */
  chatAnchor: (x, y) => ipcRenderer.send('jelle:chat-anchor', { x, y }),

  /** What Jell-E says, bit by bit: { type: 'thinking' | 'text' | 'done' | 'error', text }. */
  onSpeech: (listener) => ipcRenderer.on('jelle:speech', (_event, event) => listener(event)),
});
