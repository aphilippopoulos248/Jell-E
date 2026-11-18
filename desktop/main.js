/*
 * Jell-E as a desktop pet (the Electron main process). Start it with `npm start`.
 *
 * Jell-E lives in a transparent, always-on-top window that covers the screen
 * (minus the taskbar). The window lets every click through to whatever is
 * underneath, except while the cursor is right over Jell-E: then it takes
 * the click, so you can click Jell-E to make it cheer. It never takes the
 * keyboard focus.
 *
 * Because the window never sees the mouse, the page (desktop/pet.html, the
 * same code as index.html) asks for the cursor position every frame. If the
 * cursor moves to another monitor, the window follows it there.
 *
 * A tray icon lets you hide Jell-E or quit.
 */
'use strict';

const { app, BrowserWindow, Menu, Tray, dialog, ipcMain, screen } = require('electron');
const path = require('path');
const { trayIcon } = require('./icon');

let win = null;
let tray = null;
let displayId = null;

if (!app.requestSingleInstanceLock()) {
  app.quit(); // Jell-E is already running
} else {
  app.on('second-instance', show);
  app.whenReady().then(start);
}

function start() {
  createWindow();
  createTray();

  // resolution, scaling or taskbar changed, or a monitor came or went
  screen.on('display-metrics-changed', () => fitToDisplay(cursorDisplay()));
  screen.on('display-added', () => fitToDisplay(cursorDisplay()));
  screen.on('display-removed', () => fitToDisplay(cursorDisplay()));
}

function cursorDisplay() {
  return screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
}

function fitToDisplay(display) {
  displayId = display.id;
  win.setBounds(display.workArea);
}

function createWindow() {
  const display = cursorDisplay();
  displayId = display.id;

  win = new BrowserWindow({
    ...display.workArea,
    title: 'Jell-E',
    transparent: true,
    backgroundColor: '#00000000',
    frame: false,
    hasShadow: false,
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    focusable: false,      // clicking Jell-E never steals focus from what you're doing
    skipTaskbar: true,
    alwaysOnTop: true,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
    },
  });

  win.setAlwaysOnTop(true, 'screen-saver');
  win.setIgnoreMouseEvents(true);
  win.loadFile(path.join(__dirname, 'pet.html'));
  win.once('ready-to-show', () => win.showInactive());
}

// ---- talking to the page (see desktop/preload.js) -------------------------

ipcMain.on('jelle:cursor', (event) => {
  const p = screen.getCursorScreenPoint();
  const display = screen.getDisplayNearestPoint(p);
  if (display.id !== displayId) fitToDisplay(display);
  const b = win.getContentBounds();
  event.returnValue = { x: p.x - b.x, y: p.y - b.y };
});

ipcMain.on('jelle:clickable', (_event, on) => {
  win.setIgnoreMouseEvents(!on);
});

ipcMain.on('jelle:fatal', (_event, message) => {
  dialog.showErrorBox('Jell-E', `Jell-E couldn't start.\n\n${message}`);
  app.quit();
});

// ---- tray icon -------------------------------------------------------------

function createTray() {
  tray = new Tray(trayIcon());
  tray.setToolTip('Jell-E');
  tray.on('click', toggle);
  updateTrayMenu();
}

function updateTrayMenu() {
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: win.isVisible() ? 'Hide Jell-E' : 'Show Jell-E', click: toggle },
    { type: 'separator' },
    { label: 'Quit Jell-E', click: () => app.quit() },
  ]));
}

function show() {
  if (!win.isVisible()) win.showInactive();
  updateTrayMenu();
}

function toggle() {
  if (win.isVisible()) win.hide();
  else win.showInactive();
  updateTrayMenu();
}
