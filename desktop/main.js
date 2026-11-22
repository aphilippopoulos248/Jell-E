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
 * This file is where the parts are put together (start()). Each part talks
 * to the page over channels of its own ('jelle:...'); desktop/preload.js
 * lists them all, as the page sees them.
 *
 * Turning it on and off: `--jelle=on` (the default), `--jelle=off` or
 * `--jelle=toggle` (what the `jelle` command, desktop/cli.js, passes). Only one
 * Jell-E runs at a time: launching another hands the command to the running
 * one and exits. The outcome is printed as one line, which the command shows.
 * `--jelle=sub` and `--jelle=api` switch what it thinks with (your Claude
 * subscription or the API key: desktop/settings.js), `--jelle=voice-on`
 * and `--jelle=voice-off` whether it speaks (ElevenLabs), and
 * `--jelle=listen-on` and `--jelle=listen-off` whether it listens for "Hey
 * Jell-E": saved for next time, and the running Jell-E switches too (they
 * don't start one).
 * `--jelle=play`, `--jelle=sing` and `--jelle=dj` (with `--jelle-song=...`;
 * `dj` without one DJs what's on), `--jelle=dj-off`, `--jelle=jam`
 * and `--jelle=stop` are music (MUSIC below): the running Jell-E does them,
 * starting first if it's off (apart from stop). So are `--jelle=zoom-in` and
 * `--jelle=zoom-out` (ZOOM below; zooming out doesn't start it), and
 * `--jelle=feel` with `--jelle-song=celebrate 3` and the like (FEEL below:
 * how it reacts to your news, shown without Claude). `--jelle=game` sets up a
 * game of tic-tac-toe, `--jelle=four` one of four in a row and
 * `--jelle=cards` one of crazy eights (GAMES below), and `--jelle=revenge`
 * (a secret) goes straight to its revenge.
 */
'use strict';

const { app, BrowserWindow, Menu, Tray, dialog, globalShortcut, ipcMain, screen } = require('electron');
const path = require('path');
const { parseFeeling } = require('./feel');
const { trayIcon } = require('./icon');
const { Screens } = require('./screens');
const settings = require('./settings');
const { clamp, sendTo } = require('./util');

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

const arg = process.argv.find((a) => a.startsWith('--jelle='));
const command = arg ? arg.slice('--jelle='.length) : 'on';
const songArg = process.argv.find((a) => a.startsWith('--jelle-song='));
const song = songArg ? songArg.slice('--jelle-song='.length).trim() : '';
// Says what happened, for the `jelle` command. It stops listening once it has
// the answer, so a later write could fail: that's fine, never an error box.
process.stdout.on('error', () => {});
const report = (message) => process.stdout.write(message + '\n');

// Commands that change a setting (`jelle sub`, `jelle voice off`, ...): saved
// here (.env), for next time, and the running Jell-E, if there is one,
// switches straight away (`apply`). `does` says what it does now, after "Jell-E".
const SWITCHES = {
  sub: {
    save: () => settings.setAuth('subscription'),
    apply: () => settings.setAuth('subscription', { save: false }),
    does: 'thinks with your Claude subscription (through Claude Code)',
  },
  api: {
    save: () => settings.setAuth('api'),
    apply: () => settings.setAuth('api', { save: false }),
    does: 'thinks with the API key',
  },
  'voice-on': {
    save: () => settings.setSpeak(true),
    apply: () => { settings.setSpeak(true, { save: false }); if (voice) voice.set(true); },
    does: settings.voice.key
      ? 'says its replies out loud (ElevenLabs)'
      : "would say its replies out loud, but there's no ElevenLabs key (ELEVENLABS_API_KEY in .env)",
  },
  'voice-off': {
    save: () => settings.setSpeak(false),
    apply: () => { settings.setSpeak(false, { save: false }); if (voice) voice.set(false); },
    does: 'keeps quiet (nothing goes to ElevenLabs)',
  },
  'listen-on': {
    save: () => settings.setListen(true),
    apply: () => { settings.setListen(true, { save: false }); if (ears) ears.set(true); },
    does: 'listens for "Hey Jell-E"',
  },
  'listen-off': {
    save: () => settings.setListen(false),
    apply: () => { settings.setListen(false, { save: false }); if (ears) ears.set(false); },
    does: "doesn't listen (the microphone stays off)",
  },
};
const change = SWITCHES[command];
if (change) change.save();

// Music commands (`jelle play <song>`, ...): the Music tool's calls, made
// without Claude. `says` is what the command prints.
const MUSIC = {
  play: { call: (s) => ({ action: 'play', song: s }), says: (s) => `Jell-E is putting on "${s}" (from YouTube).` },
  sing: { call: (s) => ({ action: 'play', song: s, sing: true }), says: (s) => `Jell-E is going to sing "${s}" (from YouTube).` },
  // (DJing: a song, or with none given, what's on: its own song, or whatever the computer is playing)
  dj: {
    call: (s) => (s ? { action: 'play', song: s, dj: true } : music && music.playing ? { action: 'dj', dj: true } : { action: 'listen', dj: true }),
    says: (s) => (s ? `Jell-E is going to DJ "${s}" (from YouTube).` : "Jell-E is DJing what's playing."),
  },
  'dj-off': { call: () => ({ action: 'dj', dj: false }), says: () => 'Jell-E has stopped DJing.' },
  jam: { call: () => ({ action: 'listen' }), says: () => "Jell-E is dancing to what's playing." },
  stop: { call: () => ({ action: 'stop' }), says: () => 'Jell-E has stopped the music.' },
};
const tune = MUSIC[command];

// Zoom commands (`jelle zoom`, `jelle zoom out`): the Zoom tool's calls, made
// without Claude. `says` is what the command prints.
const ZOOM = {
  'zoom-in': { action: 'in', says: 'Jell-E is zooming in.' },
  'zoom-out': { action: 'out', says: 'Jell-E is zooming out.' },
};
const zooming = ZOOM[command];

// Feelings (`jelle celebrate`, `jelle comfort 2`, `jelle upset`, `jelle
// forgive`): how Jell-E reacts to your news (desktop/feel.js), shown without
// Claude. Which one comes the way a song does (`--jelle-song`): "celebrate 3".
const FEEL = {
  celebrate: 'Jell-E is celebrating.',
  comfort: 'Jell-E feels for you.',
  upset: 'Jell-E is upset with you.',
  blush: 'Jell-E is blushing.',
  forgive: 'Jell-E forgives you.',
  excited: 'Jell-E is excited.',
  scared: 'Jell-E is scared.',
  disgusted: 'Jell-E is grossed out.',
  evil: 'Jell-E is evil now...',
  mock: 'Jell-E is mocking you (if it is evil).',
};
const feeling = command === 'feel' ? parseFeeling(song) : null;

// Games (`jelle tictactoe`, `jelle four`): a game of tic-tac-toe or four in a row, set up without Claude.
// (`jelle revenge`, a secret: its revenge, straight away, as if it had caught you cheating; `jelle revenge four`, at four in a row.)
const GAMES = {
  game: 'Jell-E has set up a game of tic-tac-toe. You go first!',
  four: 'Jell-E has set up a game of four in a row. You go first!',
  cards: 'Jell-E has dealt a game of crazy eights. You go first!',
  revenge: 'Jell-E wants a rematch...',
  'revenge-four': 'Jell-E wants a rematch...',
  'revenge-cards': 'Jell-E wants a rematch...',
};
const gaming = GAMES[command] ? command : null;
const feels = (f) => (f.feeling === 'evil' && f.level === 0 ? 'Jell-E is itself again.' : FEEL[f.feeling]);

if (!app.requestSingleInstanceLock({ command, song })) {
  // Already running: that one does what was asked (see 'second-instance').
  if (change) report(`Jell-E now ${change.does}.`);
  else if (tune) report(tune.says(song));
  else if (zooming) report(zooming.says);
  else if (feeling) report(feels(feeling));
  else if (gaming) report(GAMES[gaming]);
  else report(command === 'on' ? 'Jell-E is on.' : 'Jell-E is off.');
  app.quit();
} else if (change) {
  report(`Jell-E is off; when it starts, it ${change.does}.`);
  app.quit();
} else if (command === 'off' || command === 'stop' || command === 'dj-off' || command === 'zoom-out') {
  report('Jell-E is already off.');
  app.quit();
} else {
  app.on('second-instance', (_event, _argv, _cwd, data) => {
    const asked = (data && data.command) || 'on';
    if (SWITCHES[asked]) {
      SWITCHES[asked].apply(); // (the new one saved it)
      updateTrayMenu();
    } else if (MUSIC[asked]) {
      if (asked !== 'stop' && asked !== 'dj-off') show();
      playMusic(asked, (data && data.song) || '');
    } else if (ZOOM[asked]) {
      if (asked === 'zoom-in') show();
      if (zoom) zoom.run({ action: ZOOM[asked].action });
    } else if (asked === 'feel') {
      const felt = parseFeeling((data && data.song) || '');
      if (felt) {
        show();
        sendTo(win, 'jelle:feel', felt);
      }
    } else if (GAMES[asked]) {
      show();
      playGame(asked);
    } else if (asked === 'on') {
      show();
    } else {
      app.quit(); // off, or toggle while it's on
    }
  });
  report(tune ? `Jell-E is on. ${tune.says(song)}` : zooming ? `Jell-E is on. ${zooming.says}` : feeling ? `Jell-E is on. ${feels(feeling)}` : gaming ? `Jell-E is on. ${GAMES[gaming]}` : 'Jell-E is on.');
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
  const { Hands } = require('./hands');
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
  const ownTools = [new Morpher(win), go, zoom, mouse, music, games];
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
  const fromClaude = (event) => {
    if (event.type === 'feel' && games.caught) return;
    if (event.type === 'feel' && games.locked) {
      if (event.feeling === 'evil' && event.level === 0) games.mercy();
      else if (event.feeling !== 'evil' && event.feeling !== 'mock') return;
    }
    onSpeech(event);
  };
  chat = new Chat(fromClaude, {
    context: () => games.context(),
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
  // Started by a music or zoom command (`jelle play ...`, `jelle zoom`): once the page is ready.
  if (tune) win.webContents.once('did-finish-load', () => playMusic(command, song));
  if (zooming) win.webContents.once('did-finish-load', () => zoom.run({ action: zooming.action }));
  if (gaming) win.webContents.once('did-finish-load', () => setTimeout(() => playGame(gaming), 1500));
  // (a feeling: a moment after it has appeared, so it's seen from the start)
  if (feeling) win.webContents.once('did-finish-load', () => setTimeout(() => sendTo(win, 'jelle:feel', feeling), 1500));

  // resolution, scaling or taskbar changed, or a monitor came or went
  screen.on('display-metrics-changed', () => screens.refit());
  screen.on('display-added', () => screens.refit());
  screen.on('display-removed', () => screens.refit());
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
  screens = new Screens(win, { beforeMove: () => closeChat() });
  screens.fit(display);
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
 * A music command (`jelle play <song>`, MUSIC above), done like Claude's
 * Music calls. What it puts on, or why it couldn't, shows in the bubble.
 */
function playMusic(asked, what) {
  if (!music) return;
  const needsSong = asked === 'play' || asked === 'sing';
  if (needsSong && !what) {
    sendTo(win, 'jelle:speech', { type: 'error', text: `What should I ${asked}? (jelle ${asked} <song>)` });
    return;
  }
  music.run(MUSIC[asked].call(what)).then((outcome) => {
    if (!what) {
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

// ---- games (desktop/games.js) ---------------------------------------------------

/** A game command (`jelle tictactoe`, `jelle four`, `jelle revenge`: GAMES above), done like Claude's Game calls. */
function playGame(asked) {
  if (!games) return;
  if (asked === 'game') games.start();
  else if (asked === 'four') games.startFour();
  else if (asked === 'cards') games.startCards();
  else if (asked === 'revenge') games.startRevenge();
  else if (asked === 'revenge-four') games.startRevenge({ game: 'fourinarow' });
  else if (asked === 'revenge-cards') games.startRevenge({ game: 'crazyeights' });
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
