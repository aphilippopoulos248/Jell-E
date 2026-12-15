/*
 * Jell-E as a desktop pet (the Electron main process). Start it with `jelle`
 * (see desktop/cli.js) or `npm start`.
 *
 * Jell-E lives in a transparent, always-on-top window that covers the screen
 * (taskbar and all). The window lets every click through to whatever is
 * underneath, except while the cursor is right over Jell-E: then it takes
 * the click, so you can click Jell-E to make it cheer. It never takes the
 * keyboard focus.
 *
 * Because the window never sees the mouse, the page (desktop/pet.html, the
 * same code as index.html) asks for the cursor position every frame: Jell-E
 * watches it. Jell-E sits in its spot and only follows the cursor around when
 * asked to (desktop/go.js). The window covers one monitor; to get to another
 * one, Jell-E travels across the edge between them (desktop/screens.js).
 *
 * A tray icon lets you hide Jell-E, talk to it, have it follow the cursor,
 * turn its voice off or quit.
 *
 * Talking: Alt+J, right-clicking Jell-E or the tray menu pops up a small chat
 * box under Jell-E (a window of its own, since the pet's window never takes
 * the keyboard). What you type goes to Claude (desktop/chat.js) and Jell-E's
 * answer streams into a speech bubble on the pet's page. With an ElevenLabs
 * key, Jell-E says it out loud as well (desktop/voice.js).
 *
 * Hearing: say "Hey Jell-E" and Jell-E listens, answering what you say as if
 * you'd typed it, until you say "Bye Jell-E" (desktop/ears.js). The speech
 * recognition runs on this computer, in a process of its own
 * (desktop/ears-worker.js); the page captures the microphone (js/ui/ears.js).
 *
 * Doing things: Jell-E can use the computer for you, in any app or browser,
 * through Windows-MCP (desktop/hands.js, desktop/windows-mcp.js). It goes over
 * to where it's working: before each button it presses, a piece of it hops
 * onto the button, and to open an app, onto the app's desktop icon
 * (desktop/tasks.js, and js/sim/buds.js on the page). Your mouse is yours:
 * it presses, types and scrolls without it (desktop/touch.js) unless you've
 * said it may use it (desktop/mouse.js; the tray menu, or tell it).
 * Alt+Shift+J (or the tray menu) stops it.
 *
 * Changing shape: asked to turn into something, Claude draws it and Jell-E
 * squishes into that shape for a moment (desktop/morph.js, js/sim/morph.js).
 *
 * Zooming in: asked to zoom, Jell-E glides to the middle of the screen and
 * comes up close, big, until it's asked to zoom out (desktop/zoom.js,
 * js/sim/close-up.js).
 *
 * Music: asked to play a song (from YouTube, or Spotify), Jell-E puts it on
 * and dances to it, changing colour with the beat, and sings along when
 * asked (desktop/music.js; js/ui/music.js and js/sim/dance.js on the page).
 *
 * Feelings: Jell-E celebrates your good news with you, feels for you over
 * your bad news, gets upset with you when you're mean to it, until you say
 * sorry, gets excited, scared or grossed out, and (only when asked to play
 * evil) turns evil. Claude says which with a tag in its reply
 * (desktop/feel.js), and Jell-E acts it out (js/sim/feel.js on the page).
 *
 * Games: asked to play, Jell-E sets up a board in a window of its own
 * (tic-tac-toe; four in a row: desktop/four.js; crazy eights, the card game:
 * desktop/cards.js) and plays you, sitting beside it. Each has a Cheat
 * button: it looks away, and you can put your X over one of its O's (turn
 * its disc into yours, slip it one of your cards). But if it
 * catches you at it, it turns evil and takes its revenge: every screen goes
 * black, and you're stuck in front of a demonic board until you beat it
 * (desktop/games.js, desktop/revenge.js; desktop/game/ is the board's page).
 *
 * The evil desktop (a secret): told to, Jell-E turns evil and takes the
 * whole computer, in the look of its revenge: the desktop goes dark, a sigil
 * turning in it, its sludge on the icons, round the screen's edges, on the
 * taskbar and on every app's window, eyes in the sludge that watch the
 * cursor, and its music; until it's told to clean it up (desktop/infect.js).
 * And its game there, Blind Spot: it hunts your cursor, your apps' windows
 * are where you hide, and breaking its five seals banishes it (desktop/blindspot.js).
 *
 * This file is where the parts are put together (start()). Each part talks
 * to the page over channels of its own ('jelle:...'); desktop/preload.js
 * lists them all, as the page sees them. How it all fits together:
 * ARCHITECTURE.md.
 *
 * Being told what to do: the `jelle` command (desktop/cli.js) launches the app
 * with `--jelle=<command>`; desktop/commands.js lists them, and DO below does
 * them. Only one Jell-E runs at a time: launching another hands the command
 * to the running one and exits. The outcome is printed as one line, which the
 * `jelle` command shows.
 */
'use strict';

const { app, BrowserWindow, Menu, Tray, dialog, globalShortcut, ipcMain, screen } = require('electron');
const path = require('path');
const commands = require('./commands');
const { parseFeeling } = require('./feel');
const { trayIcon } = require('./icon');
const { Screens } = require('./screens');
const settings = require('./settings');
const { SEE_THROUGH, clamp, sendTo } = require('./util');

const CHAT_HOTKEY = 'Alt+J';                 // opens the chat box from anywhere
const STOP_HOTKEY = 'Alt+Shift+J';           // stops whatever Jell-E is doing
const CHAT_BOX = { width: 380, height: 68 }; // the chat box's window, in screen pixels
// ms something said out loud waits for Windows-MCP to start (a typed message waits longer,
// desktop/windows-mcp.js): a conversation shouldn't stall on it. It carries on starting.
const HANDS_WAIT_SPOKEN = 2000;

let win = null;
let promptWin = null; // the chat box
let tray = null;
let chat = null;
let helper = null; // Jell-E's eyes on the desktop (desktop/desktop-helper.js)
let hands = null;  // Jell-E using the computer (desktop/hands.js)
let go = null;     // where Jell-E goes (desktop/go.js)
let mouse = null;  // whether it may use the user's mouse (desktop/mouse.js)
let voice = null;  // saying what it says out loud (desktop/voice.js)
let screens = null; // which screen it's on, and getting to the others (desktop/screens.js)
let music = null;  // playing music and dancing to it (desktop/music.js)
let ears = null;   // hearing you: "Hey Jell-E" (desktop/ears.js)
let zoom = null;   // zooming in, up close in the middle of the screen (desktop/zoom.js)
let games = null;  // playing games with you, and its revenge (desktop/games.js)
let infection = null; // the evil desktop: its sludge all over the computer (desktop/infect.js)
let blindspot = null; // its game there: Blind Spot (desktop/blindspot.js)

const arg = process.argv.find((a) => a.startsWith('--jelle='));
const commandName = arg ? arg.slice('--jelle='.length) : 'on';
const whatArg = process.argv.find((a) => a.startsWith('--jelle-song='));
const what = whatArg ? whatArg.slice('--jelle-song='.length).trim() : ''; // (what goes with it: a song, which feeling...)
// Says what happened, for the `jelle` command. It stops listening once it has
// the answer, so a later write could fail: that's fine, never an error box.
process.stdout.on('error', () => {});
const report = (message) => process.stdout.write(message + '\n');

// The settings a command can switch: `set` is the setting, `tell` the part that goes by it.
const SETTINGS = {
  auth: { set: settings.setAuth, tell: () => {} }, // (desktop/chat.js looks at it with each message)
  speak: { set: settings.setSpeak, tell: (on) => voice && voice.set(on) },
  listen: { set: settings.setListen, tell: (on) => ears && ears.set(on) },
};

// Doing a command (desktop/commands.js), by its kind: `run(command, what, name)`.
// `wait`: ms it's left after the page has loaded, when the command is what
// started Jell-E (so it has appeared first).
const DO = {
  setting: {
    run: ({ setting, to }) => {
      SETTINGS[setting].set(to, { save: false }); // (the launch that asked has saved it)
      SETTINGS[setting].tell(to);
      updateTrayMenu();
    },
  },
  music: { wait: 0, run: playMusic },
  zoom: { wait: 0, run: ({ action }) => zoom.run({ action }) },
  feel: {
    wait: 1500,
    run: (_command, asked) => {
      const felt = parseFeeling(asked);
      if (!felt) return;
      sendTo(win, 'jelle:feel', felt);
      if (felt.feeling === 'evil' && felt.level === 0) infection.stop(); // (itself again: its sludge goes too)
    },
  },
  game: { wait: 1500, run: ({ play }) => play(games) },
  infect: { wait: 1500, run: ({ on }) => infect(on) },
  blindspot: { wait: 1500, run: ({ on }) => playBlindSpot(on) },
};

const command = commands.find(commandName); // (null: just `on`, `off` or `toggle`)
const switching = !!command && command.kind === 'setting';
if (switching) SETTINGS[command.setting].set(command.to); // (saved, for next time)
const turnsOff = (name) => name === 'off' || name === 'toggle'; // (when it's on)

if (!app.requestSingleInstanceLock({ command: commandName, song: what })) {
  // Already running: that one does what was asked (see 'second-instance').
  if (switching) report(`Jell-E now ${command.does}.`);
  else report((command && commands.says(command, what)) || (turnsOff(commandName) ? 'Jell-E is off.' : 'Jell-E is on.'));
  app.quit();
} else if (switching) {
  report(`Jell-E is off; when it starts, it ${command.does}.`);
  app.quit();
} else if (commandName === 'off' || (command && command.starts === false)) {
  report('Jell-E is already off.');
  app.quit();
} else {
  app.on('second-instance', (_event, _argv, _cwd, asked) => {
    const { command: name = 'on', song: withIt = '' } = asked || {};
    const told = commands.find(name);
    if (turnsOff(name)) app.quit();
    else if (told && told.kind === 'setting') DO.setting.run(told);
    else if (win) { // (not if it's only just starting)
      if (!told || told.starts !== false) show();
      if (told) DO[told.kind].run(told, withIt, name);
    }
  });
  report(['Jell-E is on.', command && commands.says(command, what)].filter(Boolean).join(' '));
  app.whenReady().then(start);
}

function start() {
  createWindow();
  createPromptWindow();
  createTray();

  // (loaded here: only the running Jell-E talks and does things)
  const { Chat } = require('./chat');
  const { DesktopHelper } = require('./desktop-helper');
  const { Ears } = require('./ears');
  const { Games } = require('./games');
  const { Go } = require('./go');
  const { BlindSpot } = require('./blindspot');
  const { Hands } = require('./hands');
  const { Infection } = require('./infect');
  const { Keys } = require('./keys');
  const { Morpher } = require('./morph');
  const { Mouse } = require('./mouse');
  const { Music } = require('./music');
  const { Tasks } = require('./tasks');
  const { Touch } = require('./touch');
  const { Voice } = require('./voice');
  const { WindowsMcp } = require('./windows-mcp');
  const { Zoom } = require('./zoom');

  // Using the computer: Windows-MCP's tools, with buds going to where it acts.
  // The user's mouse is theirs: unless they say it may use it (`mouse`), Jell-E
  // presses, types and scrolls by itself (`touch`).
  helper = new DesktopHelper();
  const mcp = new WindowsMcp();
  const keys = new Keys(); // (typing at a pace apps keep up with: desktop/keys.js)
  const tasks = new Tasks(helper, win, { crossTo: (display, toward) => screens.crossTo(display, toward) });
  mouse = new Mouse({ always: settings.mouseAlways, changed: () => updateTrayMenu() });
  hands = new Hands(mcp, tasks, [win, promptWin], { mouse, touch: new Touch(helper, mcp, keys) });

  // Jell-E's own tools: moving around, changing shape, zooming in, and being
  // told it may (or may not) use the mouse. Each is an object
  // with `tool` (the definition Claude gets) and `run(input)`, which does a
  // call and resolves with { ok, content } (see toolResult in
  // desktop/util.js). A new one only needs adding to `ownTools`.
  go = new Go(win, {
    // "come here": over to the cursor's screen, which is where its spot is now
    toCursorScreen: () => {
      screens.crossTo(cursorDisplay(), screen.getCursorScreenPoint()).then(() => screens.settle());
    },
    settled: () => screens.settle(),
    changed: () => updateTrayMenu(),
  });
  // Zooming in: it comes up close where its spot is, so it stops following
  // the cursor (that spot is where it is now) or heads back to its screen.
  zoom = new Zoom(win, {
    beforeIn: () => {
      if (go.following) go.setFollowing(false);
      goHome();
    },
  });
  // Music: playing songs and listening to what's playing, dancing along.
  music = new Music(win, helper, { changed: () => updateTrayMenu() });
  // Games: tic-tac-toe, four in a row and crazy eights in a window of their own, and its revenge. It says
  // things by itself as it plays (blurt, below).
  games = new Games({
    pet: win,
    prompt: promptWin,
    tasks,
    screens,
    say: (text, feeling) => blurt(text, feeling),
    feel: (feeling, level) => blurt('', { feeling, level }),
    laugh: () => voice.laugh(),
    laughAudio: () => voice.laughAudio(),
    hush: () => voice.hush(),
    note: (text, key) => chat.note(text, key),
  });
  // The evil desktop: its sludge over the computer. What's there (icons, the
  // taskbar's buttons) it reads with the desktop helper and Windows-MCP.
  infection = new Infection({
    pet: win,
    prompt: promptWin,
    helper,
    mcp,
    feel: (feeling, level) => blurt('', { feeling, level }),
    say: (text) => blurt(text),
    busy: () => games.locked, // (its revenge keeps it evil itself)
    quiet: () => !!(music && music.playing) || games.locked, // (a song of its own, or its revenge's score: its music keeps out of the way)
    changed: () => updateTrayMenu(),
  });
  // Its game in the evil desktop, Blind Spot: it hunts your cursor (it says things by itself as it goes).
  blindspot = new BlindSpot({
    infection,
    pet: win,
    helper,
    say: (text, feeling) => blurt(text, feeling),
    feel: (feeling, level) => blurt('', { feeling, level }),
    laughAudio: () => voice.laughAudio(),
    hush: () => voice.hush(),
    note: (text, key) => chat.note(text, key),
    busy: () => games.locked,
    changed: () => updateTrayMenu(),
  });
  const ownTools = [new Morpher(win), go, zoom, mouse, music, games, infection, blindspot];
  const own = Object.fromEntries(ownTools.map((t) => [t.tool.name, (input) => t.run(input)]));

  // Things Jell-E has to tell you about itself (its voice won't work, its
  // ears are getting ready) show in its bubble, under the reply they came up in.
  const notes = [];
  const showNotes = () => {
    if (!notes.length) return;
    sendTo(win, 'jelle:speech', { type: 'text', text: notes.splice(0).map((note) => `\n(${note})`).join('') });
    sendTo(win, 'jelle:speech', { type: 'done' });
  };
  const tell = (note) => {
    notes.push(note);
    if (!chat || !chat.turn) showNotes(); // (or once the reply is over: onTurnEnd)
  };

  // Saying it out loud.
  voice = new Voice(win, { ...settings.voice, on: settings.speak }, {
    told: tell,
    changed: () => updateTrayMenu(),
  });

  const onSpeech = (event) => {
    // (how it feels about what it was told goes to its body, and into its voice)
    if (event.type === 'feel') sendTo(win, 'jelle:feel', { feeling: event.feeling, level: event.level, voiced: voice.speaking });
    // (and whether its voice is saying it out loud: if not, the page "talks" it in little sounds)
    else sendTo(win, 'jelle:speech', event.type === 'text' || event.type === 'error' ? { ...event, voiced: voice.speaking } : event);
    voice.hear(event);
  };
  // Jell-E saying something by itself (playing a game), in its bubble and out
  // loud, and how it feels about it ({ feeling, level }), unless Claude has
  // the floor (then only how it feels).
  const blurt = (text, feeling) => {
    if (chat.turn) {
      if (feeling) sendTo(win, 'jelle:feel', { ...feeling, voiced: false });
      return;
    }
    if (feeling) onSpeech({ type: 'feel', feeling: feeling.feeling, level: feeling.level });
    if (!text) return;
    onSpeech({ type: 'text', text, fresh: true });
    onSpeech({ type: 'done' });
  };
  // What Claude says. During its revenge (desktop/revenge.js) it stays evil:
  // [evil off] ends the revenge (Claude does that if they're really
  // frightened), and any other feeling is left out. (Just as it catches you
  // cheating, staring at you, grinning, it shows no feeling of Claude's.)
  // With its sludge out (the evil desktop) it's evil too: [evil off] cleans
  // the sludge up, and other feelings are left out.
  const fromClaude = (event) => {
    if (event.type === 'feel' && games.caught) return;
    if (event.type === 'feel' && infection.on && !games.locked) {
      if (event.feeling === 'evil' && event.level === 0) infection.stop();
      else if (event.feeling !== 'evil' && event.feeling !== 'mock') return;
    }
    if (event.type === 'feel' && games.locked) {
      if (event.feeling === 'evil' && event.level === 0) games.mercy();
      else if (event.feeling !== 'evil' && event.feeling !== 'mock') return;
    }
    onSpeech(event);
  };
  chat = new Chat(fromClaude, {
    context: () => [games.context(), blindspot.context() || infection.context()].filter(Boolean).join('\n') || null,
    tools: async ({ spoken } = {}) => [...ownTools.map((t) => t.tool), ...(await hands.tools(spoken ? HANDS_WAIT_SPOKEN : undefined))],
    runTools: (calls, signal) => hands.runAll(calls, signal, own),
    problem: () => hands.problem,
    onTurnEnd: ({ ignored } = {}) => {
      hands.end();
      mouse.endJob(); // ("you can use my mouse for this": this is over)
      if (ears) ears.turnOver(ignored);
      showNotes();
      updateTrayMenu();
      goHome();
    },
  });

  // Hearing you: "Hey Jell-E", and what you say goes to Jell-E like a typed message.
  ears = new Ears(win, { on: settings.listen }, {
    say: (text) => say(text, { spoken: true }),
    busy: () => ({
      replying: !!chat.turn,
      answering: !!(chat.turn && chat.turn.spoke),
      working: !!hands.working,
      music: !!(music.now && !music.now.paused),
    }),
    woke: () => {
      // (you may be about to ask for something, and these take a moment to start)
      helper.warm();
      hands.warm();
    },
    told: tell,
    changed: () => updateTrayMenu(),
  });
  updateTrayMenu(); // (now with "Follow the cursor")
  if (!globalShortcut.register(CHAT_HOTKEY, toggleChat)) {
    console.warn(`Jell-E: ${CHAT_HOTKEY} is taken by another app. Right-click Jell-E or use the tray icon to talk.`);
  }
  if (!globalShortcut.register(STOP_HOTKEY, stopWorking)) {
    console.warn(`Jell-E: ${STOP_HOTKEY} is taken by another app. Use the tray icon to stop Jell-E.`);
  }
  app.on('will-quit', () => {
    // Each on its own: something going wrong in one mustn't stop the rest, or
    // leave a half-quit Jell-E holding the single-instance lock (then `jelle`
    // can't start a new one).
    const stops = [() => globalShortcut.unregisterAll(), () => ears.stop(), () => music.stop(), () => helper.stop(), () => mcp.stop(), () => keys.stop()];
    for (const stop of stops) {
      try {
        stop();
      } catch (err) {
        console.error('Jell-E: while quitting:', err);
      }
    }
  });
  // Started by a command (`jelle play ...`, `jelle zoom`): once the page is ready.
  if (command) {
    const { run, wait } = DO[command.kind];
    win.webContents.once('did-finish-load', () => setTimeout(() => run(command, what, commandName), wait));
  }

  // resolution, scaling or taskbar changed, or a monitor came or went
  const refit = () => {
    screens.refit();
    infection.refit();
  };
  screen.on('display-metrics-changed', refit);
  screen.on('display-added', refit);
  screen.on('display-removed', refit);
}

function cursorDisplay() {
  return screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
}

/** Done doing things: back to the screen its spot is on (unless it's following the cursor around). */
function goHome() {
  if (go.following || screens.home.id === screens.displayId) return;
  const area = screens.home.workArea;
  screens.crossTo(screens.home, { x: area.x + area.width / 2, y: area.y + area.height / 2 });
}

function createWindow() {
  const display = cursorDisplay();

  win = new BrowserWindow({
    ...SEE_THROUGH,
    ...display.workArea,
    title: 'Jell-E',
    movable: false,
    focusable: false,      // clicking Jell-E never steals focus from what you're doing
    skipTaskbar: true,
    alwaysOnTop: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
    },
  });

  win.setAlwaysOnTop(true, 'screen-saver');
  win.setIgnoreMouseEvents(true);
  screens = new Screens(win, { beforeMove: () => closeChat() });
  screens.fit(display);
  win.loadFile(path.join(__dirname, 'pet.html'));
  win.once('ready-to-show', () => win.showInactive());
}

function createPromptWindow() {
  promptWin = new BrowserWindow({
    ...SEE_THROUGH,
    ...CHAT_BOX,
    title: 'Talk to Jell-E',
    movable: false,
    skipTaskbar: true,
    alwaysOnTop: true,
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
  // Following the cursor onto another screen, Jell-E travels over there.
  // (Using the computer, it goes over before each task: desktop/tasks.js.)
  if (go && go.following && !screens.busy) {
    const display = screen.getDisplayNearestPoint(p);
    if (display.id !== screens.displayId) screens.crossTo(display, p);
  }
  const b = win.getContentBounds();
  event.returnValue = { x: p.x - b.x, y: p.y - b.y, inset: screens.inset };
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
  sendTo(win, 'jelle:chat', { open: true, room: CHAT_BOX.height });
}

function closeChat() {
  if (!promptWin.isVisible()) return;
  promptWin.hide();
  sendTo(win, 'jelle:chat', { open: false });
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
  sendTo(promptWin, 'jelle:chat-shown');
});

ipcMain.on('jelle:open-chat', openChat);   // right-click on Jell-E
ipcMain.on('jelle:close-chat', closeChat); // Esc in the chat box
ipcMain.on('jelle:say', (_event, text) => say(text));
ipcMain.on('jelle:laugh', () => voice && voice.laugh()); // (turning evil: its laugh, in its own voice)

/** Something for Jell-E, typed in the chat box or said out loud (`spoken`: desktop/ears.js). */
function say(text, options) {
  mouse.endJob(); // (a new job: it may use the mouse only if they say so again, or said always)
  chat.say(text, options);
  updateTrayMenu(); // (it may be about to work: "Stop" in the menu)
}

// ---- doing things (desktop/hands.js) ---------------------------------------

/** Alt+Shift+J or the tray menu: stop whatever Jell-E is doing, and saying (and the music it put on). */
function stopWorking() {
  voice.hush();
  chat.stop();
  if (music) music.stop();
  updateTrayMenu();
}

// ---- music (desktop/music.js) -----------------------------------------------

/**
 * A music command (`jelle play <song>`: desktop/commands.js), done like
 * Claude's Music calls. What it puts on, or why it couldn't, shows in the bubble.
 */
function playMusic({ call, needsSong }, song, name) {
  if (needsSong && !song) {
    sendTo(win, 'jelle:speech', { type: 'error', text: `What should I ${name}? (jelle ${name} <song>)` });
    return;
  }
  music.run(call(song, !!music.playing)).then((outcome) => {
    if (!song) {
      // (nothing put on: only a word if it couldn't)
      if (!outcome.ok) sendTo(win, 'jelle:speech', { type: 'error', text: outcome.content.map((c) => c.text || '').join(' ') });
      return;
    }
    const now = music.now;
    const text = outcome.ok && now
      ? `\u266A ${now.title}${now.artist ? `, by ${now.artist}` : ''}`
      : outcome.content.map((c) => c.text || '').join(' ');
    // (on a line of its own, below a reply that's still up)
    sendTo(win, 'jelle:speech', { type: outcome.ok ? 'text' : 'error', text: outcome.ok ? `\n${text}` : text });
    if (outcome.ok) sendTo(win, 'jelle:speech', { type: 'done' });
  });
}

// ---- the evil desktop (desktop/infect.js) ---------------------------------------

/** `jelle evil desktop` (on) or `jelle evil desktop off`, or the tray menu: done without Claude, so Jell-E says something itself. */
function infect(on) {
  if (on) infection.start({ quiet: false });
  else infection.stop();
}

/** `jelle blind spot` (on) or `jelle blind spot off`, or the tray menu: its game, without Claude (Jell-E opens it itself). */
function playBlindSpot(on) {
  if (on) blindspot.start({ quiet: false });
  else blindspot.end('stopped');
}

// ---- tray icon -------------------------------------------------------------

function createTray() {
  tray = new Tray(trayIcon());
  tray.setToolTip('Jell-E');
  tray.on('click', toggle);
  updateTrayMenu();
}

function updateTrayMenu() {
  // (quitting: the window and the tray are gone, and stopping the music still says it changed)
  if (!tray || tray.isDestroyed() || win.isDestroyed()) return;
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: 'Talk to Jell-E', accelerator: CHAT_HOTKEY, registerAccelerator: false, click: openChat },
    { label: 'Follow the cursor', type: 'checkbox', checked: !!(go && go.following), enabled: !!go, click: () => go.setFollowing(!go.following) },
    { label: 'Let Jell-E use my mouse', type: 'checkbox', checked: !!(mouse && mouse.allowed), enabled: !!mouse, click: () => mouse.set(!mouse.allowed) },
    { label: "Jell-E's voice", type: 'checkbox', checked: !!(voice && voice.speaking), enabled: !!(voice && voice.available), click: () => { voice.set(!voice.on); settings.setSpeak(voice.on); } },
    {
      label: ears && ears.talking ? 'Listen for "Hey Jell-E" (listening now)' : 'Listen for "Hey Jell-E"',
      type: 'checkbox', checked: !!(ears && ears.available), enabled: !!ears,
      click: () => { ears.set(!ears.available); settings.setListen(ears.on); },
    },
    {
      label: 'Use my Claude subscription', type: 'checkbox', checked: settings.auth === 'subscription',
      click: () => { settings.setAuth(settings.auth === 'subscription' ? 'api' : 'subscription'); updateTrayMenu(); },
    },
    { label: 'Stop what Jell-E is doing', accelerator: STOP_HOTKEY, registerAccelerator: false, click: stopWorking, enabled: !!(chat && chat.turn) },
    { label: music && music.justListening ? 'Stop dancing' : 'Stop the music', enabled: !!(music && music.playing), click: () => music.stop() },
    ...(blindspot && blindspot.on ? [{ label: 'Stop Blind Spot (its game)', click: () => playBlindSpot(false) }] : []),
    ...(infection && infection.on ? [{ label: 'Clean up the evil desktop', click: () => infect(false) }] : []),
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
    if (voice) voice.hush();
    if (music) music.stop();
    win.hide();
  } else {
    win.showInactive();
  }
  updateTrayMenu();
}
