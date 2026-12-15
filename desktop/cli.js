#!/usr/bin/env node
/*
 * The `jelle` command: turns the desktop pet on and off from any terminal,
 * and switches a few of its settings. `jelle help` lists them (HELP below,
 * and README.md).
 *
 * The settings it switches (sub/api, voice on/off, listen on/off) are saved
 * in .env and switch a running Jell-E straight away; they don't start one.
 * The music commands (play, sing, dj, jam, stop), zooming in and out, the
 * feelings (celebrate, comfort, upset, blush, excited, scared, disgusted,
 * forgive, and a secret one), tic-tac-toe, four in a row and crazy eights (and secrets: revenge, the evil desktop) go to the running Jell-E,
 * which starts first if it's off (except to stop or to zoom out).
 *
 * Set it up once with `npm link` in the project folder (see README.md).
 *
 * It launches the app (desktop/main.js) in the background with the command
 * (desktop/commands.js lists the ones the app knows),
 * prints the one line the app reports back, and returns. The app's
 * single-instance lock does the rest: a second launch passes the command to
 * the running Jell-E and exits.
 */
'use strict';

const { spawn } = require('child_process');
const path = require('path');
const electron = require('electron'); // (from plain Node, this is the path to the Electron app)
const { parseFeeling } = require('./feel');

const HELP = `usage: jelle [command]

  jelle              turn Jell-E on, or off if it's already on
  jelle on           start Jell-E (or show it, if it's hidden)
  jelle off          quit Jell-E

  jelle play <song>  play a song from YouTube and dance to it
  jelle sing <song>  play a song from YouTube and sing along
  jelle dj <song>    play a song from YouTube and DJ it: eight musical droplets circle Jell-E,
                     each moving to its part of the music (jelle dj: what's playing; jelle dj off: stop)
  jelle jam          dance to whatever the computer is playing (Spotify, ...)
  jelle stop         stop the music

  jelle zoom         zoom in: Jell-E comes up close, big, in the middle of the screen
  jelle zoom out     zoom back out: Jell-E goes back to its spot

  jelle celebrate    see Jell-E celebrate good news of yours (jelle celebrate 1, 2 or 3:
                     a little win, a real one, a huge one; 3 if you don't say)
  jelle comfort      ...feel for you over bad news (1, 2 or 3 likewise)
  jelle upset        ...get upset with you, as when you're mean to it (1, 2 or 3)
  jelle blush        ...blush, as when you compliment it (1, 2 or 3)
  jelle excited      ...get excited about something fun coming up (1, 2 or 3)
  jelle scared       ...get scared (1, 2 or 3)
  jelle disgusted    ...get grossed out (1, 2 or 3)
  jelle forgive      ...and forgive you, as when you say sorry

  jelle tictactoe    play tic-tac-toe with Jell-E: it sets up a board and plays you (you're X)
  jelle four         play four in a row with Jell-E: drop discs, four in a line wins (you're pink)
  jelle cards        play crazy eights with Jell-E: match the suit or the number, 8s are wild

  jelle sub          think with your Claude subscription (through Claude Code)
  jelle api          think with the API key (ANTHROPIC_API_KEY in .env)
  jelle voice on     say replies out loud (ElevenLabs)
  jelle voice off    keep quiet: nothing goes to ElevenLabs
  jelle listen on    listen for "Hey Jell-E" (the microphone)
  jelle listen off   don't listen: the microphone stays off

  jelle help         show this

sub, api, voice and listen are saved in .env and switch a running Jell-E straight away.`;

// What was typed (`voice on` is two words) -> the app's --jelle= command (desktop/commands.js).
const COMMANDS = {
  '': 'toggle', toggle: 'toggle', on: 'on', off: 'off',
  sub: 'sub', subscription: 'sub', api: 'api',
  'voice on': 'voice-on', 'voice off': 'voice-off',
  'listen on': 'listen-on', 'listen off': 'listen-off',
  zoom: 'zoom-in', 'zoom in': 'zoom-in', 'zoom out': 'zoom-out', 'zoom back': 'zoom-out',
  tictactoe: 'game', 'tic tac toe': 'game', 'tic-tac-toe': 'game', ttt: 'game', game: 'game',
  four: 'four', 'four in a row': 'four', fourinarow: 'four', '4 in a row': 'four', 'connect four': 'four', connect4: 'four',
  cards: 'cards', 'crazy eights': 'cards', crazyeights: 'cards', 'crazy 8s': 'cards', 'crazy 8': 'cards', eights: 'cards',
  revenge: 'revenge', 'revenge four': 'revenge-four', 'revenge cards': 'revenge-cards', // (secrets: not in HELP)
  'evil desktop': 'infect', 'evil desktop on': 'infect', 'evil desktop off': 'infect-off', infect: 'infect', 'infect off': 'infect-off', // (secrets too: the evil desktop)
  'blind spot': 'blindspot', blindspot: 'blindspot', 'blind spot off': 'blindspot-off', 'blindspot off': 'blindspot-off', 'blind spot stop': 'blindspot-off', // (...and its game there)
};
const words = process.argv.slice(2).join(' ').trim().replace(/\s+/g, ' ');
const typed = words.toLowerCase();
if (['help', '-h', '--help'].includes(typed)) {
  console.log(HELP);
  process.exit(0);
}
// The music commands: `play <song>`, `sing <song>` and `dj <song>` (the song
// as typed; `dj` alone is what's playing, `dj off` stops DJing), `jam`, `stop`.
const djOff = /^dj (off|stop)$/.test(typed);
const tune = djOff ? null : /^(play|sing|dj)(?:\s+(.*))?$/i.exec(words);
const song = tune ? (tune[2] || '').trim() : '';
// The feelings: `celebrate`, `comfort`, `upset`, `blush`, `excited`, `scared` and
// `disgusted` (each with 1, 2 or 3, if you like), `forgive`, and `evil` (`evil off`)
// and `mock` (evil, mocking you), which aren't in HELP: they're a secret. (`happy`, `sad`, `angry`...: desktop/feel.js, ALIASES.)
const feeling = parseFeeling(typed);
const command = feeling ? 'feel' : djOff ? 'dj-off' : tune ? tune[1].toLowerCase() : typed === 'jam' || typed === 'stop' ? typed : COMMANDS[typed];
if (!command) {
  console.log(`jelle: unknown command "${typed}"\n\n${HELP}`);
  process.exit(1);
}
if (tune && !song && command !== 'dj') {
  console.log(`jelle: say what to ${command}, like: jelle ${command} happy by pharrell williams`);
  process.exit(1);
}

// (what goes with the command: the song, or which feeling, as "celebrate 3")
const what = feeling ? `${feeling.feeling} ${feeling.level}` : song;
const child = spawn(electron, [path.join(__dirname, '..'), `--jelle=${command}`, ...(what ? [`--jelle-song=${what}`] : [])], {
  detached: true,                    // keeps running after this command returns
  stdio: ['ignore', 'pipe', 'ignore'],
  windowsHide: true,
});

let output = '';
const done = (message, code) => {
  console.log(message);
  child.stdout.destroy();
  child.unref();
  process.exit(code);
};
child.stdout.on('data', (chunk) => {
  output += chunk;
  // (Electron prints a blank line of its own first; the answer starts with "Jell-E")
  const answer = output.split(/\r?\n/).slice(0, -1).find((line) => line.startsWith('Jell-E'));
  if (answer) done(answer, 0);
});
child.on('error', (err) => done(`Couldn't start Jell-E: ${err.message}`, 1));
// ('close', not 'exit': it comes after all of the output has been read)
child.on('close', (code) => done(output.trim() || `Jell-E stopped unexpectedly (exit code ${code}).`, code ? 1 : 0));
setTimeout(() => done('Jell-E is taking a while to answer; it may still be starting.', 0), 20000);
