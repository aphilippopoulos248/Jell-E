/*
 * What the running app can be told to do from outside it: the app's commands
 * (`--jelle=<command>`, with `--jelle-song=...` for what goes with it: a
 * song, which feeling). The `jelle` command
 * (desktop/cli.js) turns what you type into one of these and launches the
 * app with it; desktop/main.js does it (its DO, by `kind`).
 *
 * This is just the list, with no Electron in it. Each command has
 *   kind     what sort it is: which of main.js's DO does it
 *   says     what's printed in the terminal: a line, or (what) => a line
 *   starts   false: with Jell-E off there's nothing to do, so it isn't started
 * and whatever its DO needs to know. A new command is a line here and one in
 * desktop/cli.js (COMMANDS, HELP); a new kind of command is an entry in DO too.
 *
 * Without a command (or with `on`) Jell-E is just turned on; `off` quits it,
 * and `toggle` does one or the other.
 */
'use strict';

const { parseFeeling } = require('./feel');
const settings = require('./settings');

/** What's printed for a feeling (desktop/feel.js). */
const FEELS = {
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

const COMMANDS = {
  // Settings: saved in .env for next time, and a running Jell-E switches
  // straight away. They don't start it. `setting` is which one (main.js:
  // SETTINGS), `to` what it becomes, `does` what Jell-E does then.
  sub: { kind: 'setting', setting: 'auth', to: 'subscription', does: 'thinks with your Claude subscription (through Claude Code)' },
  api: { kind: 'setting', setting: 'auth', to: 'api', does: 'thinks with the API key' },
  'voice-on': {
    kind: 'setting', setting: 'speak', to: true,
    does: settings.voice.key
      ? 'says its replies out loud (ElevenLabs)'
      : "would say its replies out loud, but there's no ElevenLabs key (ELEVENLABS_API_KEY in .env)",
  },
  'voice-off': { kind: 'setting', setting: 'speak', to: false, does: 'keeps quiet (nothing goes to ElevenLabs)' },
  'listen-on': { kind: 'setting', setting: 'listen', to: true, does: 'listens for "Hey Jell-E"' },
  'listen-off': { kind: 'setting', setting: 'listen', to: false, does: "doesn't listen (the microphone stays off)" },

  // Music: the Music tool's calls (desktop/music.js), made without Claude.
  // `call(song, playing)`: the call; `playing`: is there music on already.
  play: { kind: 'music', needsSong: true, call: (song) => ({ action: 'play', song }), says: (song) => `Jell-E is putting on "${song}" (from YouTube).` },
  sing: { kind: 'music', needsSong: true, call: (song) => ({ action: 'play', song, sing: true }), says: (song) => `Jell-E is going to sing "${song}" (from YouTube).` },
  // (DJing: a song, or with none given, what's on: its own song, or whatever the computer is playing)
  dj: {
    kind: 'music',
    call: (song, playing) => (song ? { action: 'play', song, dj: true } : playing ? { action: 'dj', dj: true } : { action: 'listen', dj: true }),
    says: (song) => (song ? `Jell-E is going to DJ "${song}" (from YouTube).` : "Jell-E is DJing what's playing."),
  },
  'dj-off': { kind: 'music', starts: false, call: () => ({ action: 'dj', dj: false }), says: 'Jell-E has stopped DJing.' },
  jam: { kind: 'music', call: () => ({ action: 'listen' }), says: "Jell-E is dancing to what's playing." },
  stop: { kind: 'music', starts: false, call: () => ({ action: 'stop' }), says: 'Jell-E has stopped the music.' },

  // Zooming: the Zoom tool's calls (desktop/zoom.js), without Claude.
  'zoom-in': { kind: 'zoom', action: 'in', says: 'Jell-E is zooming in.' },
  'zoom-out': { kind: 'zoom', action: 'out', starts: false, says: 'Jell-E is zooming out.' },

  // Feelings: how it reacts to your news, shown without Claude. Which one
  // comes the way a song does: "celebrate 3".
  feel: {
    kind: 'feel',
    says: (what) => {
      const felt = parseFeeling(what);
      if (!felt) return '';
      return felt.feeling === 'evil' && felt.level === 0 ? 'Jell-E is itself again.' : FEELS[felt.feeling];
    },
  },

  // Games (desktop/games.js). The revenge is a secret: straight to it, as if
  // it had caught you cheating at that game.
  game: { kind: 'game', says: 'Jell-E has set up a game of tic-tac-toe. You go first!', play: (games) => games.start() },
  four: { kind: 'game', says: 'Jell-E has set up a game of four in a row. You go first!', play: (games) => games.startFour() },
  cards: { kind: 'game', says: 'Jell-E has dealt a game of crazy eights. You go first!', play: (games) => games.startCards() },
  revenge: { kind: 'game', says: 'Jell-E wants a rematch...', play: (games) => games.startRevenge() },
  'revenge-four': { kind: 'game', says: 'Jell-E wants a rematch...', play: (games) => games.startRevenge({ game: 'fourinarow' }) },
  'revenge-cards': { kind: 'game', says: 'Jell-E wants a rematch...', play: (games) => games.startRevenge({ game: 'crazyeights' }) },

  // The evil desktop (desktop/infect.js) and its game there, Blind Spot
  // (desktop/blindspot.js): secrets too.
  infect: { kind: 'infect', on: true, says: 'Jell-E is infecting your desktop...' },
  'infect-off': { kind: 'infect', on: false, starts: false, says: 'Jell-E is cleaning up its sludge.' },
  blindspot: { kind: 'blindspot', on: true, says: 'Jell-E wants to play Blind Spot. Hide...' },
  'blindspot-off': { kind: 'blindspot', on: false, starts: false, says: 'Jell-E has stopped the game.' },
};

/** The command called `name`, or null: `on`, `off`, `toggle` and anything it doesn't know. */
function find(name) {
  return Object.hasOwn(COMMANDS, name) ? COMMANDS[name] : null;
}

/** The line that's printed for a command with `what`. */
function says(command, what) {
  return typeof command.says === 'function' ? command.says(what) : command.says;
}

module.exports = { find, says };
