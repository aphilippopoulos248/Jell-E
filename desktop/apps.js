/*
 * The apps Jell-E may open for you (the open_app tool, see desktop/tasks.js),
 * and how to find and start them. Jell-E can open these and nothing else.
 *
 * To add one, give it an id (what Claude asks for) and:
 *   name       what it's called
 *   labels     what its desktop icon / Start menu shortcut may be called
 *   processes  the names of its processes (without .exe), to see its window appear
 *   programs   where its program usually is, in case there's no shortcut:
 *              [environment variable, path inside it, arguments]
 *
 * An app is started the way its icon would start it: through its desktop
 * shortcut if there is one, otherwise its Start menu shortcut, otherwise the
 * program itself. Explorer does the starting (desktop/tasks.js), so it's
 * exactly like double-clicking it.
 */
'use strict';

const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const { app } = require('electron');

const APPS = {
  chrome: {
    name: 'Google Chrome',
    labels: ['Google Chrome', 'Chrome'],
    processes: ['chrome'],
    programs: [
      ['ProgramFiles', 'Google\\Chrome\\Application\\chrome.exe'],
      ['ProgramFiles(x86)', 'Google\\Chrome\\Application\\chrome.exe'],
      ['LOCALAPPDATA', 'Google\\Chrome\\Application\\chrome.exe'],
    ],
  },
  discord: {
    name: 'Discord',
    labels: ['Discord'],
    processes: ['Discord'],
    programs: [
      ['LOCALAPPDATA', 'Discord\\Update.exe', ['--processStart', 'Discord.exe']],
    ],
  },
};

/** Folders with shortcuts in them, most likely first: the desktops, then the Start menus. */
function shortcutFolders() {
  const env = process.env;
  return [
    app.getPath('desktop'),
    env.PUBLIC && path.join(env.PUBLIC, 'Desktop'),
    env.APPDATA && path.join(env.APPDATA, 'Microsoft', 'Windows', 'Start Menu', 'Programs'),
    env.ProgramData && path.join(env.ProgramData, 'Microsoft', 'Windows', 'Start Menu', 'Programs'),
  ].filter(Boolean);
}

/** Looks for `<label>.lnk` in `folder` and (a couple of levels of) the folders inside it. */
function findIn(folder, names, depth) {
  let entries;
  try {
    entries = fs.readdirSync(folder, { withFileTypes: true });
  } catch {
    return null;
  }
  for (const e of entries) {
    if (e.isFile() && names.has(e.name.toLowerCase())) return path.join(folder, e.name);
  }
  if (depth > 0) {
    for (const e of entries) {
      if (!e.isDirectory()) continue;
      const found = findIn(path.join(folder, e.name), names, depth - 1);
      if (found) return found;
    }
  }
  return null;
}

/** How to start an app when there's no desktop icon for it: { file, args } or null. */
function findLaunch(entry) {
  const names = new Set(entry.labels.map((l) => `${l}.lnk`.toLowerCase()));
  for (const folder of shortcutFolders()) {
    const file = findIn(folder, names, 2);
    if (file) return { file };
  }
  for (const [variable, rest, args] of entry.programs || []) {
    const base = process.env[variable];
    if (!base) continue;
    const file = path.join(base, rest);
    if (fs.existsSync(file)) return { file, args };
  }
  return null;
}

/** Jell-E's environment without its own settings (like your API key), for the apps it starts. */
function cleanEnv() {
  const env = { ...process.env };
  for (const key of Object.keys(env)) {
    if (/^(ANTHROPIC_|JELLE_|ELECTRON_)/i.test(key)) delete env[key];
  }
  return env;
}

/**
 * Starts it from here: the fallback for when Explorer can't start it for us
 * (desktop/tasks.js). Resolves with '' on success or with what went wrong.
 * A shortcut is handed to explorer.exe, which opens it like a double-click.
 */
async function launch({ file, args }) {
  const [command, list] = args ? [file, args] : ['explorer.exe', [file]];
  return new Promise((resolve) => {
    const child = spawn(command, list, { detached: true, stdio: 'ignore', env: cleanEnv() });
    child.once('error', (err) => resolve(err.message));
    child.once('spawn', () => {
      child.unref();
      resolve('');
    });
  });
}

module.exports = { APPS, findLaunch, launch };
