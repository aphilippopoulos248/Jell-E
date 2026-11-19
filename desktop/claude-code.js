/*
 * Jell-E thinking with your Claude subscription (Pro/Max) instead of an API
 * key: each reply is a turn of Claude Code (the `claude` command, logged in
 * to your subscription), run in the background. desktop/chat.js uses this
 * when JELLE_AUTH is "subscription" (desktop/settings.js; `jelle sub` /
 * `jelle api`, or the tray menu, switch it).
 *
 * Claude Code gets none of its own tools (no files, no shell): only Jell-E's,
 * from an MCP server here. Claude Code starts desktop/claude-code-pipe.js as
 * a stdio MCP server, which just joins it to a named pipe this module listens
 * on. (Not a localhost HTTP server: antivirus web shields rewrite those
 * responses and break them.) The calls go to the same `runTools` as the
 * API's (desktop/hands.js), so Jell-E uses the computer, goes places and
 * changes shape just the same. Calls that arrive together are run together,
 * in the order they came, one batch at a time (as one reply's calls are with
 * the API).
 *
 * The conversation carries on from one message to the next with --resume.
 * Claude Code's own settings, plugins, hooks and MCP servers are left out,
 * and so is any ANTHROPIC_API_KEY: it always uses the subscription.
 *
 * Meant for trying things out cheaply: each reply takes a few seconds longer
 * to start than with the API, and the API's extras (clearing old
 * screenshots, fallbacks) are Claude Code's business here (it compacts long
 * conversations itself).
 */
'use strict';

const { spawn } = require('child_process');
const crypto = require('crypto');
const fs = require('fs');
const net = require('net');
const os = require('os');
const path = require('path');
const readline = require('readline');
const pkg = require('../package.json');

const SERVER = 'jelle'; // the MCP server's name: Claude Code calls its tools mcp__jelle__<name>
const GATHER = 60;      // ms to wait for more calls to arrive before running a batch

// Where Claude Code runs (an empty folder, so no project's CLAUDE.md or settings come along).
const WORK_DIR = path.join(os.tmpdir(), 'jelle-claude-code');

class ClaudeCode {
  constructor() {
    this.listening = null; // resolves with the pipe's path once the tool server is up
    this.job = null;       // the turn going on: { tools, runTools, signal, queue, running }
  }

  /**
   * Runs one turn: says `text` to Claude (carrying on conversation
   * `sessionId`, or starting one) and resolves with
   * { sessionId, tooManySteps } once it's done. As it goes:
   * `onSession(id)` as soon as the conversation's ID is known (so it can be
   * carried on even if this turn is stopped), `onMessage()` when a new
   * message from Claude starts, `onText(delta)` for
   * each bit of what it says, `onTool()` when it starts a tool call. Rejects
   * with an Error whose `jelle` says what went wrong in Jell-E's words (and
   * `lostSession` if the conversation couldn't be carried on). Aborting
   * `signal` stops it.
   */
  async turn({ text, sessionId, model, system, extra, maxTurns, tools, runTools, signal, onSession, onMessage, onText, onTool }) {
    const pipe = await this._listen();
    fs.mkdirSync(WORK_DIR, { recursive: true });
    const job = (this.job = { tools, runTools, signal, queue: [], running: null });
    const mcpConfig = {
      mcpServers: {
        [SERVER]: {
          type: 'stdio',
          command: process.execPath, // (Electron, run as plain Node)
          args: [path.join(__dirname, 'claude-code-pipe.js'), pipe],
          env: { ELECTRON_RUN_AS_NODE: '1' },
        },
      },
    };
    const args = [
      '-p', '--output-format', 'stream-json', '--verbose', '--include-partial-messages',
      '--model', model, '--effort', 'medium', '--max-turns', String(maxTurns),
      '--system-prompt', system, ...(extra ? ['--append-system-prompt', extra] : []),
      '--system-prompt-snapshot', 'off', // (`extra` changes from turn to turn)
      '--tools', '', '--mcp-config', JSON.stringify(mcpConfig), '--strict-mcp-config',
      '--allowedTools', `mcp__${SERVER}`, '--permission-prompts', 'none',
      '--setting-sources', 'project', '--disable-slash-commands',
      ...(sessionId ? ['--resume', sessionId] : []),
    ];

    try {
      return await new Promise((resolve, reject) => {
        const child = spawn(claudeCommand(), args, { cwd: WORK_DIR, env: childEnv(), windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
        let session = sessionId;
        let result = null;
        let stderr = '';
        const stop = () => child.kill();
        signal.addEventListener('abort', stop, { once: true });

        readline.createInterface({ input: child.stdout }).on('line', (line) => {
          let event;
          try {
            event = JSON.parse(line);
          } catch {
            return;
          }
          if (event.session_id && event.session_id !== session) {
            session = event.session_id;
            onSession(session);
          }
          if (event.type === 'result') result = event;
          if (event.type !== 'stream_event' || event.parent_tool_use_id) return;
          const e = event.event || {};
          if (e.type === 'message_start') onMessage();
          else if (e.type === 'content_block_start' && e.content_block?.type === 'tool_use') onTool();
          else if (e.type === 'content_block_delta' && e.delta?.type === 'text_delta') onText(e.delta.text);
        });
        child.stderr.on('data', (chunk) => { stderr = (stderr + chunk).slice(-4000); });
        child.stdin.on('error', () => {}); // (it may quit before reading it all)
        child.on('error', (err) => {
          signal.removeEventListener('abort', stop);
          reject(err.code === 'ENOENT'
            ? failure("I can't find Claude Code (the claude command). Install it, or switch me back to the API key: jelle api.", err.message)
            : failure(`I couldn't start Claude Code: ${err.message}`, err.message));
        });
        child.on('close', (code) => {
          signal.removeEventListener('abort', stop);
          if (signal.aborted) return resolve({ sessionId: session, tooManySteps: false });
          if (result && result.subtype === 'error_max_turns') return resolve({ sessionId: session, tooManySteps: true });
          if (result && !result.is_error && result.subtype === 'success') return resolve({ sessionId: session, tooManySteps: false });
          const said = [result?.result, ...(result?.errors || []), stderr].filter(Boolean).join(' ').trim() || `exit code ${code}`;
          reject(failure(explain(said), said, /no conversation found/i.test(said)));
        });
        child.stdin.end(text);
      });
    } finally {
      if (this.job === job) this.job = null;
    }
  }

  /** Stops the tool server (Jell-E is quitting). */
  stop() {
    const listening = this.listening;
    this.listening = null;
    if (listening) listening.then(({ server }) => server.close(), () => {});
  }

  /** Starts the tool server (once), and resolves with its pipe's path. */
  _listen() {
    if (!this.listening) {
      const name = `jelle-${process.pid}-${crypto.randomBytes(8).toString('hex')}`;
      const pipe = process.platform === 'win32' ? `\\\\.\\pipe\\${name}` : path.join(os.tmpdir(), `${name}.sock`);
      this.listening = new Promise((resolve, reject) => {
        const server = net.createServer((socket) => {
          this._connect(socket).catch((err) => {
            console.warn('Jell-E: tool server:', err.message);
            socket.destroy();
          });
        });
        server.on('error', reject);
        server.listen(pipe, () => resolve({ server, pipe }));
      });
      this.listening.catch(() => { this.listening = null; });
    }
    return this.listening.then(({ pipe }) => pipe);
  }

  /** Claude Code connected (through claude-code-pipe.js): an MCP server for this turn's tools. */
  async _connect(socket) {
    // (the MCP SDK, loaded when first needed)
    const { Server } = require('@modelcontextprotocol/sdk/server/index.js');
    const { StdioServerTransport } = require('@modelcontextprotocol/sdk/server/stdio.js');
    const { CallToolRequestSchema, ListToolsRequestSchema } = require('@modelcontextprotocol/sdk/types.js');

    const job = this.job;
    const server = new Server({ name: pkg.name, version: pkg.version }, { capabilities: { tools: {} } });
    server.setRequestHandler(ListToolsRequestSchema, async () => ({
      tools: (job ? job.tools : []).map((t) => ({ name: t.name, description: t.description, inputSchema: t.input_schema })),
    }));
    server.setRequestHandler(CallToolRequestSchema, async (request) => {
      if (!job || job.signal.aborted || this.job !== job) return toMcp({ ok: false, content: 'Not done: stopped.' });
      return toMcp(await this._call(job, { name: request.params.name, input: request.params.arguments || {} }));
    });
    socket.on('error', () => {});
    socket.on('close', () => server.close().catch(() => {}));
    await server.connect(new StdioServerTransport(socket, socket));
  }

  /**
   * Runs a tool call with the others that arrive with it (one batch at a
   * time, in the order they came: see the top) and resolves with its outcome.
   */
  _call(job, call) {
    return new Promise((resolve) => {
      job.queue.push({ call, resolve });
      if (!job.running) job.running = this._drain(job);
    });
  }

  async _drain(job) {
    while (job.queue.length) {
      await new Promise((r) => setTimeout(r, GATHER)); // (more may be on the way)
      const batch = job.queue.splice(0);
      let outcomes;
      try {
        outcomes = job.runTools ? await job.runTools(batch.map((b) => b.call), job.signal) : [];
      } catch (err) {
        outcomes = batch.map(() => ({ ok: false, content: `Failed: ${err.message}` }));
      }
      batch.forEach((b, i) => b.resolve(outcomes[i] || { ok: false, content: 'Not done.' }));
    }
    job.running = null;
  }
}

/** A tool's outcome ({ ok, content }: tool_result content, see desktop/util.js) as an MCP tool result. */
function toMcp({ ok, content }) {
  const blocks = typeof content === 'string' ? [{ type: 'text', text: content }] : content || [];
  return {
    isError: !ok,
    content: blocks.map((b) => (b.type === 'image' && b.source
      ? { type: 'image', data: b.source.data, mimeType: b.source.media_type }
      : { type: 'text', text: b.text ?? String(b.content ?? '') })),
  };
}

/** The `claude` command: the native install's, if it's there, or whatever is on the PATH. */
function claudeCommand() {
  const installed = path.join(os.homedir(), '.local', 'bin', process.platform === 'win32' ? 'claude.exe' : 'claude');
  return fs.existsSync(installed) ? installed : 'claude';
}

/**
 * Claude Code's environment: Jell-E's, minus anything that would make it use
 * an API key instead, and minus the ones a Claude Code session sets for what
 * it runs (if Jell-E was started from one, this isn't part of that session).
 */
function childEnv() {
  const env = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (!/^(ANTHROPIC_|ELECTRON_|CLAUDECODE$|CLAUDE_PID$|CLAUDE_EFFORT$|CLAUDE_CODE_(SESSION|CHILD|MESSAGING|ENTRYPOINT|EXECPATH))/i.test(key)) {
      env[key] = value;
    }
  }
  env.MCP_TOOL_TIMEOUT = String(3 * 60 * 1000); // ms: opening an app or a first Snapshot can be slow
  return env;
}

function failure(jelle, detail, lostSession = false) {
  const err = new Error(`Claude Code: ${detail}`);
  err.jelle = jelle;
  err.lostSession = lostSession;
  return err;
}

/** What Claude Code said went wrong, in Jell-E's words. */
function explain(said) {
  if (/\/login|not logged in|log in|invalid api key|authenticat|oauth/i.test(said)) {
    return "Claude Code isn't logged in to your subscription. Run claude in a terminal, type /login, then try again.";
  }
  if (/usage limit|limit reached|rate.?limit|out of (usage|credits)/i.test(said)) {
    return "I've hit your Claude subscription's usage limit for now. Try again later, or switch me to the API key: jelle api.";
  }
  return `Something went wrong in Claude Code: ${said.slice(0, 160)}`;
}

module.exports = { ClaudeCode };
