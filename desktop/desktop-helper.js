/*
 * Jell-E's eyes on the Windows desktop (main process): runs
 * desktop/desktop-helper.ps1 and asks it where desktop icons, windows and
 * text fields are, and for pictures of what's on the screen (the requests
 * are listed at the top of that script; desktop/tasks.js makes them).
 *
 * The helper is a PowerShell process that takes about a second to start, so
 * it's started ahead of time when the chat box opens (warm()), and quits
 * after a few minutes without a request. Requests go one JSON line at a time;
 * the answers come back with the same id. It can also say things unasked
 * (lines with an `event`: the windows moving, once asked to watch them): on().
 */
'use strict';

const { spawn } = require('child_process');
const path = require('path');
const readline = require('readline');

const SCRIPT = path.join(__dirname, 'desktop-helper.ps1');
const START_TIMEOUT = 20000;   // ms for the helper to start (a cold PowerShell can be slow)
const REQUEST_TIMEOUT = 5000;  // ms for one answer
const IDLE_QUIT = 5 * 60 * 1000; // ms without requests before the helper quits

class DesktopHelper {
  constructor() {
    this.proc = null;
    this.ready = null;      // resolves once the helper has started
    this.pending = new Map(); // id -> { resolve, reject, timer }
    this.nextId = 1;
    this.idleTimer = null;
    this.listeners = new Map(); // event -> who hears it (on)
  }

  /** `listener(message)` hears the helper's lines with that `event` from now on (null: nobody does). */
  on(event, listener) {
    if (listener) this.listeners.set(event, listener);
    else this.listeners.delete(event);
  }

  /** Starts the helper now, so it's ready when it's needed. */
  warm() {
    this._start().catch(() => {}); // (a request will report it)
  }

  /** Sends a request ({ op, ...args }, see desktop-helper.ps1) and resolves with the answer. */
  async request(op, args = {}, timeout = REQUEST_TIMEOUT) {
    await this._start();
    this._keepAlive();
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`the desktop helper didn't answer (${op})`));
      }, timeout);
      this.pending.set(id, { resolve, reject, timer });
      this.proc.stdin.write(JSON.stringify({ id, op, ...args }) + '\n');
    });
  }

  stop() {
    this._stopped(this.proc, new Error('the desktop helper was stopped'));
  }

  _start() {
    if (this.ready) return this.ready;
    if (process.platform !== 'win32') return Promise.reject(new Error('Jell-E can only do tasks on Windows'));

    const proc = spawn('powershell.exe',
      ['-NoLogo', '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', SCRIPT],
      { windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
    this.proc = proc;
    this.ready = new Promise((resolve, reject) => {
      const startTimer = setTimeout(() => {
        reject(new Error("the desktop helper didn't start"));
        this._stopped(proc);
      }, START_TIMEOUT);

      readline.createInterface({ input: proc.stdout }).on('line', (line) => {
        let message;
        try {
          message = JSON.parse(line);
        } catch {
          return; // (not one of ours)
        }
        if (message.ready) {
          clearTimeout(startTimer);
          resolve();
          return;
        }
        if (message.event) {
          const listener = this.listeners.get(message.event);
          if (listener) listener(message);
          return;
        }
        const waiting = this.pending.get(message.id);
        if (!waiting) return; // (timed out already)
        this.pending.delete(message.id);
        clearTimeout(waiting.timer);
        if (message.error) waiting.reject(new Error(message.error));
        else waiting.resolve(message);
      });
      proc.stderr.on('data', (data) => console.warn('Jell-E desktop helper:', String(data).trim()));
      proc.stdin.on('error', () => {}); // (it quit; 'exit' handles that)
      const failed = (err) => {
        clearTimeout(startTimer);
        reject(err);
        this._stopped(proc, err);
      };
      proc.on('error', failed);
      proc.on('exit', (code) => failed(new Error(`the desktop helper quit (exit code ${code})`)));
    });
    this.ready.catch(() => {}); // (whoever is waiting sees the error)
    this._keepAlive();
    return this.ready;
  }

  _keepAlive() {
    clearTimeout(this.idleTimer);
    this.idleTimer = setTimeout(() => this.stop(), IDLE_QUIT);
  }

  /** Forgets `proc` (if it's the current helper), failing whatever was waiting on it. */
  _stopped(proc, err = new Error('the desktop helper quit')) {
    if (!proc || proc !== this.proc) return;
    this.proc = null;
    this.ready = null;
    clearTimeout(this.idleTimer);
    for (const waiting of this.pending.values()) {
      clearTimeout(waiting.timer);
      waiting.reject(err);
    }
    this.pending.clear();
    if (proc.exitCode === null) proc.kill();
  }
}

module.exports = { DesktopHelper };
