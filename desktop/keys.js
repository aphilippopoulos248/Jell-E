/*
 * Jell-E's keyboard (main process): typing text a key at a time, at a pace
 * apps can keep up with, for desktop/touch.js.
 *
 * Windows-MCP's Shortcut tool presses keys 10 ms apart, and some apps can't
 * keep up with that: Windows 11's Notepad drops letters and doubles others
 * once it's a sentence or so in. So text is typed here instead, with the
 * very same key sender (Windows-MCP's own uiautomation, in Windows-MCP's own
 * Python, run with uv like Windows-MCP itself: desktop/windows-mcp.js), but
 * with more time between the keys. A small Python program stays running,
 * reads one bit of text to type per line on stdin and answers each with a
 * line of JSON when it's typed. It quits after a while without being used.
 *
 * Like Windows-MCP's keys, these are real key presses: they go to whichever
 * window has the keyboard.
 */
'use strict';

const { spawn } = require('child_process');
const { VERSION, serverEnv } = require('./windows-mcp');

const IDLE_QUIT = 10 * 60 * 1000; // ms without typing before it quits
const START_TIMEOUT = 60 * 1000;  // ms for it to start (uv may still be fetching Windows-MCP)
const TYPE_TIMEOUT = 60 * 1000;   // ms for one bit of text

// The Python side: types each line's text, a key at a time. Every character
// goes in braces ({a} types a; {{} and {}} are the braces themselves), so
// nothing in the text is ever read as a key name; a new line is Enter.
const PROGRAM = String.raw`
import sys, json
import windows_mcp.uia as uia
def keys(text):
    out = []
    for c in text:
        if c == '\r': continue
        if c == '\n': out.append('{Enter}')
        elif c == '\t': out.append('{Tab}')
        elif c == ' ': out.append(' ')
        else: out.append('{' + c + '}')
    return ''.join(out)
print(json.dumps({'ready': True}), flush=True)
for line in sys.stdin:
    try:
        req = json.loads(line)
    except Exception:
        continue
    try:
        if req['text']:
            uia.SendKeys(keys(req['text']), interval=float(req.get('interval', 0.04)), waitTime=0.05, charMode=True)
        print(json.dumps({'id': req['id'], 'ok': True}), flush=True)
    except Exception as e:
        print(json.dumps({'id': req['id'], 'ok': False, 'error': str(e)}), flush=True)
`;

class Keys {
  constructor() {
    this.child = null;
    this.ready = null;
    this.lastId = 0;
    this.waiting = new Map(); // id -> { resolve, reject, timer }
    this.idleTimer = null;
  }

  /** Types `text` where the keyboard is, `interval` seconds between keys. Resolves once it's typed. */
  async type(text, interval) {
    await this._start();
    this._keepAlive();
    const id = ++this.lastId;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.waiting.delete(id);
        reject(new Error('typing took too long'));
      }, TYPE_TIMEOUT);
      this.waiting.set(id, { resolve, reject, timer });
      this.child.stdin.write(`${JSON.stringify({ id, text, interval })}\n`);
    });
  }

  stop() {
    clearTimeout(this.idleTimer);
    const child = this.child;
    this.child = null;
    this.ready = null;
    if (child) child.kill();
  }

  _start() {
    if (this.ready) return this.ready;
    this.ready = new Promise((resolve, reject) => {
      const child = spawn('uvx', ['--system-certs', '--from', `windows-mcp@${VERSION}`, 'python', '-u', '-c', PROGRAM], {
        env: serverEnv(),
        stdio: ['pipe', 'pipe', 'ignore'],
        windowsHide: true,
      });
      this.child = child;
      const timer = setTimeout(() => reject(new Error("the keyboard didn't start")), START_TIMEOUT);
      let buffer = '';
      child.stdout.on('data', (chunk) => {
        buffer += chunk;
        let nl;
        while ((nl = buffer.indexOf('\n')) >= 0) {
          const line = buffer.slice(0, nl).trim();
          buffer = buffer.slice(nl + 1);
          let msg;
          try {
            msg = JSON.parse(line);
          } catch {
            continue;
          }
          if (msg.ready) {
            clearTimeout(timer);
            resolve();
            continue;
          }
          const w = this.waiting.get(msg.id);
          if (!w) continue;
          this.waiting.delete(msg.id);
          clearTimeout(w.timer);
          if (msg.ok) w.resolve();
          else w.reject(new Error(msg.error || "the keys couldn't be pressed"));
        }
      });
      const gone = (err) => {
        clearTimeout(timer);
        if (this.child === child) {
          this.child = null;
          this.ready = null;
        }
        for (const w of this.waiting.values()) {
          clearTimeout(w.timer);
          w.reject(err || new Error('the keyboard quit'));
        }
        this.waiting.clear();
        reject(err || new Error('the keyboard quit'));
      };
      child.on('error', gone);
      child.on('exit', () => gone(null));
    });
    this.ready.catch(() => {});
    return this.ready;
  }

  _keepAlive() {
    clearTimeout(this.idleTimer);
    this.idleTimer = setTimeout(() => this.stop(), IDLE_QUIT);
  }
}

module.exports = { Keys };
