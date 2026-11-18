#!/usr/bin/env node
/*
 * The `jelle` command: turns the desktop pet on and off from any terminal.
 *
 *   jelle        on if it's off, off if it's on
 *   jelle on     start Jell-E (or bring it back if it's hidden)
 *   jelle off    quit Jell-E
 *
 * Set it up once with `npm link` in the project folder (see README.md).
 *
 * It launches the app (desktop/main.js) in the background with the command,
 * prints the one line the app reports back, and returns. The app's
 * single-instance lock does the rest: a second launch passes the command to
 * the running Jell-E and exits.
 */
'use strict';

const { spawn } = require('child_process');
const path = require('path');
const electron = require('electron'); // (from plain Node, this is the path to the Electron app)

const COMMANDS = { on: 'on', off: 'off', toggle: 'toggle', '': 'toggle' };
const asked = (process.argv[2] || '').toLowerCase();
const command = COMMANDS[asked];
if (!command) {
  console.log('usage: jelle [on | off]   (no argument: turn it on or off)');
  process.exit(1);
}

const child = spawn(electron, [path.join(__dirname, '..'), `--jelle=${command}`], {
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
