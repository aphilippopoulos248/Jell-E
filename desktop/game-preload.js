/*
 * The bridge between a game's window (desktop/game/game.html) and the app
 * (desktop/games.js, desktop/revenge.js). Shows up in the page as
 * window.jelleGame.
 */
'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('jelleGame', {
  /**
   * What the app says: { type: 'state', state } how the game is now (the
   * board, whose turn, the score, ...), or { type: 'fx', fx, ... } something
   * happening ('away', 'caught', 'snap', 'place', 'round', 'scare', ...: see board.js).
   */
  on: (listener) => ipcRenderer.on('jelle:board', (_event, message) => listener(message)),

  /** The page is up: where its squares and the board are ({ cells: [{ x, y, w, h }], board }, CSS px). */
  ready: (layout) => ipcRenderer.send('jelle:board-ready', layout),

  /** You clicked square `cell` (0..8). */
  move: (cell) => ipcRenderer.send('jelle:board-move', Number(cell)),

  /** Its revenge, caught you cheating: its grin is in your face now (the snap: desktop/revenge.js). */
  scared: () => ipcRenderer.send('jelle:board-scared'),

  /** "Play again". */
  again: () => ipcRenderer.send('jelle:board-again'),

  /** The close button. */
  close: () => ipcRenderer.send('jelle:board-close'),

  /** The Cheat button: Jell-E looks away for a moment (desktop/games.js). */
  cheat: () => ipcRenderer.send('jelle:board-cheat'),

  /** Four in a row, while Jell-E is looking away: you turn its disc in `cell` (0..41) into yours (desktop/four.js). */
  swap: (cell) => ipcRenderer.send('jelle:board-swap', Number(cell)),
});
