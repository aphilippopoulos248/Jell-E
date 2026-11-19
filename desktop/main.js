/*
 * Jell-E as a desktop pet (the Electron main process). Start it with `jelle`
 * (see desktop/cli.js) or `npm start`.
 *
 * Jell-E lives in a transparent, always-on-top window that covers the screen
 * (minus the taskbar). The window lets every click through to whatever is
 * underneath, except while the cursor is right over Jell-E: then it takes
 * the click, so you can click Jell-E to make it cheer. It never takes the
 * keyboard focus.
 *
 * Because the window never sees the mouse, the page (desktop/pet.html, the
 * same code as index.html) asks for the cursor position every frame: Jell-E
 * watches it. Jell-E sits in its spot and only follows the cursor around when
 * asked to (desktop/go.js); then, if the cursor moves to another monitor,
 * the window follows it there.
 *
 * A tray icon lets you hide Jell-E, talk to it, have it follow the cursor or quit.
 *
 * Talking: Alt+J, right-clicking Jell-E or the tray menu pops up a small chat
 * box under Jell-E (a window of its own, since the pet's window never takes
 * the keyboard). What you type goes to Claude (desktop/chat.js) and Jell-E's
 * answer streams into a speech bubble on the pet's page.
 *
 * Doing things: Jell-E can use the computer for you, in any app or browser,
 * through Windows-MCP (desktop/hands.js, desktop/windows-mcp.js). It goes over
 * to where it's working: a piece of it rides on the cursor while it works,
 * and to open an app it goes to the app's desktop icon and a piece hops onto
 * it (desktop/tasks.js, and js/sim/buds.js on the page).
 * Alt+Shift+J (or the tray menu) stops it.
 *
 * Changing shape: asked to turn into something, Claude draws it and Jell-E
 * squishes into that shape for a moment (desktop/morph.js, js/sim/morph.js).
 *
 * Turning it on and off: `--jelle=on` (the default), `--jelle=off` or
 * `--jelle=toggle` (what the `jelle` command, desktop/cli.js, passes). Only one
 * Jell-E runs at a time: launching another hands the command to the running
 * one and exits. The outcome is printed as one line, which the command shows.
 */
'use strict';

const { app, BrowserWindow, Menu, Tray, dialog, globalShortcut, ipcMain, screen } = require('electron');
const path = require('path');
const { trayIcon } = require('./icon');

const CHAT_HOTKEY = 'Alt+J';                 // opens the chat box from anywhere
const STOP_HOTKEY = 'Alt+Shift+J';           // stops whatever Jell-E is doing
const CHAT_BOX = { width: 380, height: 68 }; // the chat box's window, in screen pixels

let win = null;
let promptWin = null; // the chat box
let tray = null;
let chat = null;
let helper = null; // Jell-E's eyes on the desktop (desktop/desktop-helper.js)
let hands = null;  // Jell-E using the computer (desktop/hands.js)
let go = null;     // where Jell-E goes (desktop/go.js)
let displayId = null;

const clamp = (v, lo, hi) => Math.min(Math.max(v, lo), hi);

const arg = process.argv.find((a) => a.startsWith('--jelle='));
const command = arg ? arg.slice('--jelle='.length) : 'on';
// Says what happened, for the `jelle` command. It stops listening once it has
// the answer, so a later write could fail: that's fine, never an error box.
process.stdout.on('error', () => {});
const report = (message) => process.stdout.write(message + '\n');

if (!app.requestSingleInstanceLock({ command })) {
  // Already running: that one does what was asked (see 'second-instance').
  report(command === 'on' ? 'Jell-E is on.' : 'Jell-E is off.');
  app.quit();
} else if (command === 'off') {
  report('Jell-E is already off.');
  app.quit();
} else {
  app.on('second-instance', (_event, _argv, _cwd, data) => {
    const asked = (data && data.command) || 'on';
    if (asked === 'on') show();
    else app.quit(); // off, or toggle while it's on
  });
  report('Jell-E is on.');
  app.whenReady().then(start);
}

function start() {
  createWindow();
  createPromptWindow();
  createTray();

  // (loaded here: only the running Jell-E talks and does things)
  const { Chat } = require('./chat');
  const { DesktopHelper } = require('./desktop-helper');
  const { Tasks } = require('./tasks');
  const { WindowsMcp } = require('./windows-mcp');
  const { Hands } = require('./hands');
  const { MORPH_TOOL, Morpher } = require('./morph');
  helper = new DesktopHelper();
  hands = new Hands(new WindowsMcp(), new Tasks(helper, win), () => [win, promptWin]);
  const { GO_TOOL, Go } = require('./go');
  const morpher = new Morpher(() => win);
  go = new Go(() => win, {
    toCursorScreen: () => {
      const display = cursorDisplay();
      if (display.id === displayId) return;
      closeChat();
      fitToDisplay(display);
    },
    changed: () => updateTrayMenu(),
  });
  // Changing shape and moving around are Jell-E's own; the rest is Windows-MCP.
  const own = { [MORPH_TOOL.name]: (input) => morpher.run(input), [GO_TOOL.name]: (input) => go.run(input) };
  chat = new Chat((event) => win.webContents.send('jelle:speech', event), {
    tools: async () => [MORPH_TOOL, GO_TOOL, ...(await hands.tools())],
    runTool: (name, input, signal) => (own[name] ? own[name](input) : hands.run(name, input, signal)),
    problem: () => hands.problem,
    onTurnEnd: () => {
      hands.end();
      updateTrayMenu();
    },
  });
  updateTrayMenu(); // (now with "Follow the cursor")
  if (!globalShortcut.register(CHAT_HOTKEY, toggleChat)) {
    console.warn(`Jell-E: ${CHAT_HOTKEY} is taken by another app. Right-click Jell-E or use the tray icon to talk.`);
  }
  if (!globalShortcut.register(STOP_HOTKEY, stopWorking)) {
    console.warn(`Jell-E: ${STOP_HOTKEY} is taken by another app. Use the tray icon to stop Jell-E.`);
  }
  app.on('will-quit', () => {
    globalShortcut.unregisterAll();
    helper.stop();
    hands.mcp.stop();
  });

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
  notQuiteRectangular(display.workArea);
}

/**
 * Chrome (and apps built on it) stop drawing a window they think is hidden
 * behind other windows. While the cursor is over Jell-E, the pet's window
 * takes clicks, so to them it looks like a solid window covering the whole
 * screen: a window that opens then stays black until you move it. They
 * ignore windows that aren't plain rectangles, so this one leaves out the
 * single pixel in its bottom-right corner.
 */
function notQuiteRectangular({ width, height }) {
  win.setShape([
    { x: 0, y: 0, width, height: height - 1 },
    { x: 0, y: height - 1, width: width - 1, height: 1 },
  ]);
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
  notQuiteRectangular(display.workArea);
  win.loadFile(path.join(__dirname, 'pet.html'));
  win.once('ready-to-show', () => win.showInactive());
}

function createPromptWindow() {
  promptWin = new BrowserWindow({
    ...CHAT_BOX,
    title: 'Talk to Jell-E',
    transparent: true,
    backgroundColor: '#00000000',
    frame: false,
    hasShadow: false,
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    alwaysOnTop: true,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'prompt-preload.js'),
    },
  });

  promptWin.setAlwaysOnTop(true, 'screen-saver');
  promptWin.loadFile(path.join(__dirname, 'prompt.html'));
  promptWin.on('blur', closeChat); // clicked somewhere else
}

// ---- talking to the page (see desktop/preload.js) -------------------------

ipcMain.on('jelle:cursor', (event) => {
  const p = screen.getCursorScreenPoint();
  const display = screen.getDisplayNearestPoint(p);
  // Jell-E goes to the cursor's screen when it's following the cursor, and
  // when it's using the computer (where its hand is); otherwise it stays put.
  if (display.id !== displayId && ((go && go.following) || (hands && hands.working))) {
    closeChat(); // (it would be left behind on the other screen)
    fitToDisplay(display);
  }
  const b = win.getContentBounds();
  event.returnValue = { x: p.x - b.x, y: p.y - b.y };
});

ipcMain.on('jelle:clickable', (_event, on) => {
  // (never while it's using the computer: it would catch clicks meant for an app)
  win.setIgnoreMouseEvents(!on || !!(hands && hands.working));
});

ipcMain.on('jelle:fatal', (_event, message) => {
  dialog.showErrorBox('Jell-E', `Jell-E couldn't start.\n\n${message}`);
  app.quit();
});

// ---- talking to Jell-E (desktop/chat.js) -----------------------------------

function toggleChat() {
  if (promptWin.isVisible()) closeChat();
  else openChat();
}

function openChat() {
  if (promptWin.isVisible()) {
    promptWin.focus();
    return;
  }
  show();
  // (you may be about to ask for something, and these take a moment to start)
  helper.warm();
  hands.warm();
  // The page holds Jell-E still (making room below it if needed) and answers
  // with where the box goes: 'jelle:chat-anchor'.
  win.webContents.send('jelle:chat', { open: true, room: CHAT_BOX.height });
}

function closeChat() {
  if (!promptWin.isVisible()) return;
  promptWin.hide();
  win.webContents.send('jelle:chat', { open: false });
}

/** Shows the chat box centred below `at`, a point in the pet's window (CSS pixels). */
ipcMain.on('jelle:chat-anchor', (_event, at) => {
  const b = win.getContentBounds();
  const area = screen.getDisplayMatching(b).workArea;
  const { width, height } = CHAT_BOX;
  const x = clamp(Math.round(b.x + at.x - width / 2), area.x, area.x + area.width - width);
  const y = clamp(Math.round(b.y + at.y), area.y, area.y + area.height - height);
  promptWin.setBounds({ x, y, width, height });
  promptWin.show();
  promptWin.focus();
  promptWin.webContents.send('jelle:chat-shown');
});

ipcMain.on('jelle:open-chat', openChat);   // right-click on Jell-E
ipcMain.on('jelle:close-chat', closeChat); // Esc in the chat box
ipcMain.on('jelle:say', (_event, text) => {
  chat.say(text);
  updateTrayMenu(); // (it may be about to work: "Stop" in the menu)
});

// ---- doing things (desktop/hands.js) ---------------------------------------

ipcMain.on('jelle:task-arrived', (_event, id) => hands.tasks.arrived(id)); // a bud has landed

/** Alt+Shift+J or the tray menu: stop whatever Jell-E is doing. */
function stopWorking() {
  chat.stop();
}

// ---- tray icon -------------------------------------------------------------

function createTray() {
  tray = new Tray(trayIcon());
  tray.setToolTip('Jell-E');
  tray.on('click', toggle);
  updateTrayMenu();
}

function updateTrayMenu() {
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: 'Talk to Jell-E', accelerator: CHAT_HOTKEY, registerAccelerator: false, click: openChat },
    { label: 'Follow the cursor', type: 'checkbox', checked: !!(go && go.following), enabled: !!go, click: () => go.setFollowing(!go.following) },
    { label: 'Stop what Jell-E is doing', accelerator: STOP_HOTKEY, registerAccelerator: false, click: stopWorking, enabled: !!(chat && chat.turn) },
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
  if (win.isVisible()) {
    closeChat();
    win.hide();
  } else {
    win.showInactive();
  }
  updateTrayMenu();
}
