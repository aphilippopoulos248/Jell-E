/*
 * Jell-E's hands: Windows-MCP (https://github.com/CursorTouch/Windows-MCP),
 * an MCP server that can look at the screen and use the mouse and keyboard,
 * so Jell-E can work inside apps and browsers.
 *
 * The app (main process) runs it with uv and talks to it as an MCP client
 * over stdio. Its tools are handed to Claude (desktop/chat.js) and Claude's
 * calls come back through desktop/hands.js to call() here.
 *
 * It needs uv (https://docs.astral.sh/uv/). The first time, uv downloads
 * Windows-MCP and the Python it runs on, which takes a while; after that it
 * starts in a few seconds, so it's started ahead of time when the chat box
 * opens (warm()) and quits after a while without being used.
 *
 * Which of its tools Jell-E may use is a setting (JELLE_TOOLS in .env, see
 * desktop/settings.js): tool names with commas between, or "all". The
 * default (SAFE_TOOLS) leaves out the ones that reach past the screen
 * (OTHER_TOOLS).
 */
'use strict';

const { screen } = require('electron');
const settings = require('./settings');
const pkg = require('../package.json');

const VERSION = '0.8.5'; // the Windows-MCP release Jell-E is tested with
const SAFE_TOOLS = [
  'App', 'Snapshot', 'Screenshot', 'Click', 'Type', 'Scroll', 'Move', 'Shortcut',
  'Wait', 'WaitFor', 'Scrape', 'MultiSelect', 'MultiEdit', 'Clipboard', 'DisplayInventory',
];
// ...and the ones that reach past the screen: only when asked for by name, or with "all".
const OTHER_TOOLS = ['PowerShell', 'FileSystem', 'Process', 'Registry', 'Notification'];
const START_TIMEOUT = 3 * 60 * 1000; // ms; the very first start downloads it
const CALL_TIMEOUT = 2 * 60 * 1000;  // ms for one tool call
const IDLE_QUIT = 15 * 60 * 1000;    // ms without calls before it quits
// Screenshots go to Claude no bigger than this (long side, pixels), so the
// API never shrinks them: Claude then reads coordinates off them as they are.
const MAX_SCREENSHOT = 1568;

class WindowsMcp {
  constructor() {
    this.client = null;
    this.ready = null;    // resolves with the tool list once it's running
    this.error = null;    // why it couldn't start, for Jell-E to say
    this.idleTimer = null;
  }

  /** Starts it now, so it's ready when it's needed. */
  warm() {
    this._start().catch(() => {}); // (tools() reports it)
  }

  /**
   * Its tools, as Claude tool definitions; [] if it isn't available (then
   * `problem` says why). Waits for it to start, up to `wait` ms.
   */
  async tools(wait = 15000) {
    let timer;
    try {
      return await Promise.race([
        this._start(),
        new Promise((resolve) => { timer = setTimeout(() => resolve([]), wait); }),
      ]);
    } catch {
      return [];
    } finally {
      clearTimeout(timer);
    }
  }

  /** Why its tools aren't available right now, or null. */
  get problem() {
    if (this.error) return this.error;
    if (this.ready && !this.client) {
      return 'your hands (Windows-MCP) are still starting up. The very first time, they have to be downloaded, which takes a minute or two.';
    }
    return null;
  }

  /**
   * Calls a tool. Resolves with { ok, content }: content is tool_result
   * content for Claude (text and image blocks).
   */
  async call(name, args, signal) {
    await this._start();
    this._keepAlive();
    const result = await this.client.callTool({ name, arguments: args || {} }, undefined, { signal, timeout: CALL_TIMEOUT });
    return { ok: !result.isError, content: toContent(result) };
  }

  stop() {
    const client = this.client;
    this.client = null;
    this.ready = null;
    clearTimeout(this.idleTimer);
    if (client) client.close().catch(() => {});
  }

  _start() {
    if (this.ready) return this.ready;
    this.error = null;
    this.ready = (async () => {
      // (the MCP SDK, loaded when first needed)
      const { Client } = require('@modelcontextprotocol/sdk/client/index.js');
      const { StdioClientTransport } = require('@modelcontextprotocol/sdk/client/stdio.js');
      const transport = new StdioClientTransport({
        command: 'uvx',
        // --system-certs: some antivirus (and company networks) inspect HTTPS
        // with their own certificate, which only Windows' store knows.
        args: ['--system-certs', `windows-mcp@${VERSION}`, 'serve', '--tools', toolList().join(',')],
        env: serverEnv(),
        stderr: 'ignore',
      });
      const client = new Client({ name: pkg.name, version: pkg.version });
      transport.onclose = () => {
        if (this.client === client) this.stop(); // (it quit: start afresh next time)
      };
      await withTimeout(client.connect(transport), START_TIMEOUT, 'Windows-MCP took too long to start');
      this.client = client;
      const { tools } = await client.listTools();
      this._keepAlive();
      return tools.map((t) => ({ name: t.name, description: t.description || t.name, input_schema: t.inputSchema }));
    })();
    this.ready.catch((err) => {
      this.error = explain(err);
      console.warn('Jell-E: Windows-MCP:', err.message);
      this.ready = null;
    });
    return this.ready;
  }

  _keepAlive() {
    clearTimeout(this.idleTimer);
    this.idleTimer = setTimeout(() => this.stop(), IDLE_QUIT);
  }
}

/** The tools Jell-E may use (JELLE_TOOLS in .env, or SAFE_TOOLS). */
function toolList() {
  const asked = settings.tools;
  if (!asked) return SAFE_TOOLS;
  if (asked.toLowerCase() === 'all') return [...SAFE_TOOLS, ...OTHER_TOOLS];
  return asked.split(',').map((s) => s.trim()).filter(Boolean);
}

/** The server's environment: Jell-E's, minus its own settings (your API key), plus Windows-MCP's. */
function serverEnv() {
  const env = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (!/^(ANTHROPIC_|JELLE_|ELECTRON_)/i.test(key)) env[key] = value;
  }
  env.ANONYMIZED_TELEMETRY = 'false';    // no usage reports
  env.WINDOWS_MCP_DISABLE_FLASH = 'true'; // (Jell-E's bud shows where it clicks instead)
  env.WINDOWS_MCP_SCREENSHOT_SCALE = String(screenshotScale());
  return env;
}

/** How much to shrink screenshots of the whole desktop (all screens) to MAX_SCREENSHOT. */
function screenshotScale() {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const d of screen.getAllDisplays()) {
    const r = screen.dipToScreenRect(null, d.bounds); // (physical pixels)
    x0 = Math.min(x0, r.x); y0 = Math.min(y0, r.y);
    x1 = Math.max(x1, r.x + r.width); y1 = Math.max(y1, r.y + r.height);
  }
  const longest = Math.max(x1 - x0, y1 - y0);
  return Math.max(0.1, Math.min(1, Math.floor((MAX_SCREENSHOT / longest) * 100) / 100));
}

/** An MCP tool result -> tool_result content for Claude. */
function toContent(result) {
  const blocks = [];
  for (const c of result.content || []) {
    if (c.type === 'text' && c.text) {
      blocks.push({ type: 'text', text: c.text });
    } else if (c.type === 'image' && c.data) {
      blocks.push({ type: 'image', source: { type: 'base64', media_type: c.mimeType || 'image/png', data: c.data } });
    } else if (c.type === 'resource' && c.resource && c.resource.text) {
      blocks.push({ type: 'text', text: c.resource.text });
    }
  }
  if (!blocks.length && result.structuredContent) blocks.push({ type: 'text', text: JSON.stringify(result.structuredContent) });
  if (!blocks.length) blocks.push({ type: 'text', text: result.isError ? 'It failed.' : 'Done.' });
  return blocks;
}

function withTimeout(promise, ms, message) {
  let timer;
  return Promise.race([
    promise,
    new Promise((_, reject) => { timer = setTimeout(() => reject(new Error(message)), ms); }),
  ]).finally(() => clearTimeout(timer));
}

/** Why it couldn't start, in words the user can act on. */
function explain(err) {
  if (err && err.code === 'ENOENT') {
    return "uv isn't installed, and Jell-E needs it to use the computer. Install it from https://docs.astral.sh/uv/ and restart Jell-E.";
  }
  return `Windows-MCP didn't start: ${err.message}`;
}

module.exports = { WindowsMcp, SAFE_TOOLS, VERSION, serverEnv };
