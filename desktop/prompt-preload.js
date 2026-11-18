/*
 * The bridge between the chat box (desktop/prompt.html) and the app
 * (desktop/main.js). Shows up in the page as window.jelleChat.
 */
'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('jelleChat', {
  /** Sends what the user typed to Jell-E (desktop/chat.js). */
  send: (text) => ipcRenderer.send('jelle:say', String(text)),

  /** Closes the chat box (Esc). */
  close: () => ipcRenderer.send('jelle:close-chat'),

  /** Called each time the box pops up. */
  onShown: (listener) => ipcRenderer.on('jelle:chat-shown', () => listener()),
});
