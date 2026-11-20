/*
 * Jell-E hearing you (main process). Say "Hey Jell-E" and it listens: what
 * you say goes to Jell-E (desktop/chat.js) as if you'd typed it, and it
 * answers as usual (out loud, with its voice on), until you say "Bye Jell-E".
 *
 * What it hears stays on this computer until then. The page captures the
 * microphone (js/ui/ears.js) and sends the sound here, and it goes on to a
 * process of its own (desktop/ears-worker.js), which notices speech and
 * writes it down with a small speech recogniser that runs on this computer.
 * Here, those words are checked for "Hey Jell-E"; nothing else is done with
 * them, and nothing is kept. Once Jell-E is awake, what you say goes to
 * Claude, like a typed message.
 *
 * The recogniser (NVIDIA's Parakeet, 110M, English) and the voice detector
 * (Silero VAD) are downloaded the first time, from sherpa-onnx's releases on
 * GitHub (about 110 MB), checked against the hashes below and kept in the
 * app's data folder.
 *
 * A conversation:
 *   - "Hey Jell-E" (or hi, hello, okay) wakes it: a chime, a happy wiggle,
 *     and a little caption under it that shows what it hears as you speak
 *     (js/ui/caption.js). Carry on in the same breath ("Hey Jell-E, what's
 *     the time?") and that goes to Jell-E straight away.
 *   - Then whatever you say goes to Jell-E, each time you pause.
 *   - While Jell-E is talking or there's music on, what it hears may be its
 *     own sound, and while it's answering or using the computer you may just
 *     be thinking aloud: then only things with its name in them get through
 *     ("Jell-E, stop").
 *   - "Bye Jell-E" (goodbye, or "stop listening") ends it: it stops
 *     listening, and says bye back. So does QUIET without anyone talking to it.
 *
 * Music doesn't keep it from hearing "Hey Jell-E": a song's singing can sound
 * to the voice detector like someone talking on and on, with no pause to end
 * it, so while Jell-E's own sound plays, the recogniser also says what was
 * said in the last couple of seconds as it goes (a 'peek'), and "Hey Jell-E"
 * in that wakes it straight away.
 *
 * It doesn't listen for "Hey Jell-E" while the computer is locked or asleep,
 * while Jell-E is hidden, or once nobody has touched the keyboard or mouse for
 * AWAY: an open microphone keeps a computer from going to sleep. (Unless
 * there's music on: they may be listening, hands off, and the music keeps
 * the computer awake anyway.)
 * `jelle listen off` (or the tray menu) turns its ears off altogether.
 */
'use strict';

const { app, ipcMain, powerMonitor, utilityProcess } = require('electron');
const { spawn } = require('child_process');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { Readable, Transform } = require('stream');
const { pipeline } = require('stream/promises');
const { sendTo } = require('./util');

// What it hears with, downloaded the first time.
const DOWNLOADS = 'https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models';
const RECOGNISER = {
  name: 'sherpa-onnx-nemo-parakeet_tdt_transducer_110m-en-36000-int8',
  file: 'sherpa-onnx-nemo-parakeet_tdt_transducer_110m-en-36000-int8.tar.bz2',
  bytes: 108035095,
  sha256: 'f628312e9fdf8686374cb01a69425c41732529d540860311f16f37cbc32cfe9b',
};
const DETECTOR = {
  file: 'silero_vad.onnx',
  bytes: 643854,
  sha256: '9e2449e1087496d8d4caba907f23e0bd3f78d91fa552479bb9c23ac09cbb1fd6',
};
const DOWNLOAD_TIMEOUT = 10 * 60 * 1000; // ms

const QUIET = 2 * 60 * 1000; // ms: a conversation ends after this long with nobody talking to Jell-E
const AWAY = 5 * 60;         // s without the keyboard or mouse before it stops listening for "Hey Jell-E"
const CHECK_EVERY = 2000;    // ms between looks at those two
const THREADS = 2;           // the recogniser's
const RESTARTS = 3;          // times the recogniser may stop unexpectedly (in RESTART_WINDOW) before Jell-E gives up hearing
const RESTART_WINDOW = 5 * 60 * 1000;

// Jell-E's name, as a speech recogniser writes it down.
const NAME = String.raw`(?:jell-?e|jelly|jellie|jelli|jello|jelle|jolly)`;
const GAP = String.raw`[\s,.!?-]+`;
const HELLO = String.raw`(?:hey|hi|hiya|heya|hello|hay|ok|okay)`;
// "Hey Jell-E": wakes it.
const WAKE = new RegExp(String.raw`\b${HELLO}${GAP}${NAME}\b`, 'i');
// "Bye Jell-E", "goodbye, Jell-E", "bye for now Jell-E", "Jell-E, bye", "stop listening": ends a conversation.
const BYE = new RegExp(
  String.raw`\b(?:good\s?)?(?:bye|by)(?:[\s-]bye)?(?:${GAP}(?:for\s)?now)?${GAP}${NAME}\b` +
  String.raw`|\b(?:good\s?night|see\sya|see\syou)${GAP}${NAME}\b|\b${NAME}${GAP}(?:good\s?)?bye\b|\bstop\slistening\b`,
  'i',
);
const NAMED = new RegExp(String.raw`\b${NAME}\b`, 'i');
// Sounds that aren't saying anything.
const FILLER = /^(?:u+[hm]+|h*m+|m+-?h*m+|a+h+|o+h+|e+r+m*|huh|uh-huh)$/i;

class Ears {
  /**
   * `win` is the pet's window; `on`: whether it listens for "Hey Jell-E" at
   * all (JELLE_LISTEN). `say(text)` hands Jell-E what it heard, to answer;
   * `busy()` says what Jell-E is up to: { replying } (a reply is on its way),
   * { answering } (some of it has been said), { working } (it's using the
   * computer), { music } (there's music on, not paused). `woke()` is called
   * when a conversation starts (so what Jell-E
   * may need can get going), `told(text)` gets something to say about its
   * ears (in its bubble), and `changed()` is called when they turn on or
   * off, or a conversation starts or ends (the tray menu).
   */
  constructor(win, { on = true } = {}, { say, busy = () => ({}), woke = () => {}, told = () => {}, changed = () => {} } = {}) {
    this.win = win;
    this.on = !!on;           // listening for "Hey Jell-E" (`jelle listen on/off`, the tray menu)
    this.say = say;
    this.busy = busy;
    this.woke = woke;
    this.told = told;
    this.changed = changed;
    this.talking = false;     // in a conversation: what it hears goes to Jell-E
    this.woken = false;       // ...which "Hey Jell-E" in a peek started, in what they're still saying
    this.lastHeard = 0;       // when someone last talked with Jell-E in it (Date.now())
    this.worker = null;       // the recogniser's process (desktop/ears-worker.js)...
    this.ready = false;       // ...once it has loaded
    this.starting = null;     // getting it ready (a download, the first time)
    this.fresh = false;       // just downloaded: Jell-E says when it can hear
    this.broken = false;      // it can't hear, until it's turned off and on again
    this.restarts = [];       // when the recogniser stopped unexpectedly (Date.now())
    this.mic = false;         // what the page was last told to do with the microphone
    this.troubles = new Set(); // microphone problems Jell-E has told them about already
    this.pageReady = !win.webContents.isLoading();
    // (what it has to say waits for the page: at start-up, it may not be there yet)
    this.loaded = this.pageReady ? Promise.resolve() : new Promise((resolve) => win.webContents.once('did-finish-load', resolve));
    this.hidden = !win.isVisible();
    this.locked = false;      // the computer is locked...
    this.asleep = false;      // ...or asleep
    this.away = false;        // nobody has used the keyboard or mouse for AWAY

    win.webContents.on('did-finish-load', () => {
      this.pageReady = true;
      this.mic = false; // (a fresh page has its microphone closed)
      this._update();
    });
    win.on('show', () => this._set('hidden', false));
    win.on('hide', () => this._set('hidden', true));
    powerMonitor.on('lock-screen', () => this._set('locked', true));
    powerMonitor.on('unlock-screen', () => this._set('locked', false));
    powerMonitor.on('suspend', () => this._set('asleep', true));
    powerMonitor.on('resume', () => this._set('asleep', false));
    ipcMain.on('jelle:ears-audio', (_event, bit) => this._audio(bit));
    ipcMain.on('jelle:ears-mic', (_event, state) => this._micSays(state));
    this.timer = setInterval(() => this._check(), CHECK_EVERY);
    if (this.on) this._prepare();
  }

  /** Can it hear? (Its ears are on, and nothing has gone wrong with them.) */
  get available() {
    return this.on && !this.broken;
  }

  /** Turns its ears on or off (the tray menu, `jelle listen on/off`). Off, the microphone is closed. */
  set(on) {
    this.on = !!on;
    if (this.on) {
      this.broken = false;
      this.restarts = [];
      this.troubles.clear();
      this._prepare();
    } else {
      if (this.talking) this._end('off');
      this._stopWorker();
    }
    this._update();
    this.changed();
  }

  /** A reply is over (desktop/chat.js); `ignored`: what it heard wasn't for Jell-E. */
  turnOver(ignored) {
    if (this.talking && !ignored) this.lastHeard = Date.now();
  }

  /** Jell-E is quitting. */
  stop() {
    clearInterval(this.timer);
    this._stopWorker();
  }

  /** Says something about its ears, in its bubble (once the page is there to show it). */
  _tell(text) {
    this.loaded.then(() => this.told(text));
  }

  // ---- what it hears --------------------------------------------------------

  /** Someone said something (the recogniser's transcript once they paused); `own`: Jell-E's own sound was playing. */
  _heard({ text, own }) {
    let said = String(text || '').trim();
    const woken = this.woken; // ("Hey Jell-E" was in this, and has woken it already: _peek)
    this.woken = false;
    const words = said.replace(/[^\p{L}\p{N}'\s-]/gu, ' ').trim();
    if (!words || FILLER.test(words)) {
      if (this.talking) this._show('');
      return;
    }
    if (!this.talking || woken) {
      const wake = WAKE.exec(said);
      if (!wake) {
        // (Written down as a whole, the music drowned out even "Hey Jell-E": what came out is the song.)
        if (woken) this._show('');
        return;
      }
      if (!woken) this._begin();
      said = said.slice(wake.index); // (what came before it was the song, most likely)
      // "Hey Jell-E" on its own: it's listening. With more ("Hey Jell-E, what's up?"): that goes to Jell-E too.
      const more = /[\p{L}\p{N}]/u.test(said.slice(wake[0].length));
      if (!more) {
        this._show(spellName(said));
        return;
      }
    } else {
      const busy = this.busy();
      if ((own || busy.answering || busy.working) && !NAMED.test(said)) {
        this._show(''); // (probably its own voice, or the music; or they're talking over it)
        return;
      }
    }
    this._send(said);
    if (BYE.test(said)) this._end('bye');
  }

  _send(said) {
    const text = spellName(said);
    this._show(text);
    this.say(text);
  }

  /** "Hey Jell-E": a conversation starts. */
  _begin() {
    this.talking = true;
    this.lastHeard = Date.now();
    if (this.worker) this.worker.postMessage({ type: 'partials', on: true });
    sendTo(this.win, 'jelle:ears', { type: 'mode', talking: true });
    this._update();
    this.woke();
    this.changed();
  }

  /** It's over: `why` is 'bye', 'quiet', 'away' or 'off'. */
  _end(why) {
    if (!this.talking) return;
    this.talking = false;
    this.woken = false;
    if (this.worker) this.worker.postMessage({ type: 'partials', on: false });
    sendTo(this.win, 'jelle:ears', { type: 'mode', talking: false, why });
    this._update();
    this.changed();
  }

  /** The caption shows what it heard ('' for nothing that went to Jell-E). */
  _show(text) {
    sendTo(this.win, 'jelle:ears', { type: 'heard', text, final: true });
  }

  /**
   * "Hey Jell-E" in a peek (what was said in the last couple of seconds, while
   * its own sound plays): it wakes now, rather than once they've stopped
   * talking, which the music can keep it from noticing for a while. What
   * they're saying is written down in full once they've stopped (_heard).
   */
  _peek(text) {
    if (this.talking || !WAKE.test(text)) return;
    this._begin();
    this.woken = true;
  }

  /** Every CHECK_EVERY: has the conversation gone quiet? Has everybody gone away? */
  _check() {
    if (!this.on) return;
    // (With music on, they may be listening to it, hands off: and the music keeps the computer awake anyway.)
    const away = powerMonitor.getSystemIdleTime() >= AWAY && !this.busy().music;
    if (away !== this.away) {
      this.away = away;
      this._update();
    }
    if (this.talking && !this.busy().replying && Date.now() - this.lastHeard > QUIET) this._end('quiet');
  }

  _set(what, value) {
    if (this[what] === value) return;
    this[what] = value;
    if (value && this.talking) this._end('away'); // (hidden, locked or asleep)
    this._update();
  }

  // ---- the microphone (on the page: js/ui/ears.js) --------------------------

  /** Opens or closes the microphone, as things are now. */
  _update() {
    const want = this.on && this.ready && !this.broken && !this.hidden && !this.locked && !this.asleep &&
      (this.talking || !this.away);
    if (!this.pageReady || want === this.mic) return;
    this.mic = want;
    this.woken = false; // (what they were saying is dropped)
    if (this.worker) this.worker.postMessage({ type: 'reset' });
    sendTo(this.win, 'jelle:ears', { type: 'mic', on: want });
  }

  /** The next bit of sound: { samples (16 kHz), own }. */
  _audio(bit) {
    if (this.worker && this.ready && this.mic && bit && bit.samples) {
      this.worker.postMessage({ type: 'audio', samples: bit.samples, own: !!bit.own });
    }
  }

  /** The page says how the microphone is: { on }, and why not ({ error, message }). */
  _micSays(state) {
    if (!state || state.on || !state.error) return;
    console.warn('Jell-E ears: the microphone:', state.error, state.message);
    if (this.troubles.has(state.error)) return;
    this.troubles.add(state.error);
    this._tell(micTrouble(state));
  }

  // ---- the recogniser (desktop/ears-worker.js) -------------------------------

  /** Gets the recogniser going (downloading it first, the first time). */
  _prepare() {
    if (this.worker || this.starting || this.broken) return;
    this.starting = this._fetch()
      .then((files) => {
        if (this.on && !this.worker) this._startWorker(files);
      })
      .catch((err) => {
        console.error('Jell-E ears:', err);
        this._fail(`I couldn't get my ears ready (${err.message}), so I can't hear you. I'll try again next time I start.`);
      })
      .finally(() => {
        this.starting = null;
      });
  }

  /** The recogniser's files, downloaded if they aren't here yet: { vad, model: { encoder, decoder, joiner, tokens } }. */
  async _fetch() {
    const dir = path.join(app.getPath('userData'), 'ears');
    const model = path.join(dir, RECOGNISER.name);
    const files = {
      vad: path.join(dir, DETECTOR.file),
      model: {
        encoder: path.join(model, 'encoder.int8.onnx'),
        decoder: path.join(model, 'decoder.int8.onnx'),
        joiner: path.join(model, 'joiner.int8.onnx'),
        tokens: path.join(model, 'tokens.txt'),
      },
    };
    const haveModel = Object.values(files.model).every((file) => fs.existsSync(file));
    const haveVad = fs.existsSync(files.vad);
    if (haveModel && haveVad) return files;

    const mb = Math.max(1, Math.round(((haveModel ? 0 : RECOGNISER.bytes) + (haveVad ? 0 : DETECTOR.bytes)) / 1e6));
    this._tell(`I'm getting my ears ready: a one-time download of about ${mb} MB. I'll tell you when I can hear you.`);
    fs.mkdirSync(dir, { recursive: true });
    if (!haveVad) await download(`${DOWNLOADS}/${DETECTOR.file}`, files.vad, DETECTOR);
    if (!haveModel) {
      const archive = path.join(dir, RECOGNISER.file);
      await download(`${DOWNLOADS}/${RECOGNISER.file}`, archive, RECOGNISER);
      await unpack(archive, dir, RECOGNISER.name);
      fs.rmSync(archive, { force: true });
    }
    this.fresh = true;
    return files;
  }

  _startWorker(files) {
    const worker = utilityProcess.fork(path.join(__dirname, 'ears-worker.js'), [], { serviceName: 'Jell-E ears' });
    this.worker = worker;
    this.ready = false;
    worker.on('message', (message) => {
      if (worker === this.worker) this._fromWorker(message);
    });
    worker.on('exit', (code) => {
      if (worker === this.worker) this._workerStopped(code);
    });
    worker.postMessage({ type: 'start', vad: files.vad, model: files.model, threads: THREADS });
    if (this.talking) worker.postMessage({ type: 'partials', on: true });
  }

  _fromWorker(message) {
    switch (message.type) {
      case 'ready':
        this.ready = true;
        if (this.fresh) {
          this.fresh = false;
          this._tell('I can hear you now! Say "Hey Jell-E" when you want to talk to me, and "Bye Jell-E" when you\'re done.');
        }
        this._update();
        this.changed();
        break;
      case 'error':
        console.error('Jell-E ears:', message.message);
        if (!this.ready) this._fail(`My ears didn't start (${message.message}), so I can't hear you.`);
        break;
      case 'speech':
        if (this.talking) sendTo(this.win, 'jelle:ears', { type: 'speech', on: !!message.on });
        break;
      case 'partial': {
        if (!this.talking) break;
        const wake = this.woken && WAKE.exec(message.text); // (not the song before "Hey Jell-E")
        sendTo(this.win, 'jelle:ears', { type: 'heard', text: spellName(wake ? message.text.slice(wake.index) : message.text), final: false });
        break;
      }
      case 'peek':
        this._peek(message.text);
        break;
      case 'final':
        this._heard(message);
        break;
    }
  }

  /** The recogniser's process ended without being asked to: start it again (a few times). */
  _workerStopped(code) {
    console.warn(`Jell-E ears: the recogniser stopped (exit code ${code}).`);
    this.worker = null;
    this.ready = false;
    this._update();
    if (!this.on || this.broken) return;
    const now = Date.now();
    this.restarts = this.restarts.filter((at) => now - at < RESTART_WINDOW).concat(now);
    if (this.restarts.length > RESTARTS) {
      this._fail('My ears keep stopping, so I\'ve given up hearing for now. Turn "Listen for Hey Jell-E" off and on in the tray menu to try again.');
      return;
    }
    setTimeout(() => this._prepare(), 2000);
  }

  _stopWorker() {
    const worker = this.worker;
    this.worker = null;
    this.ready = false;
    if (worker) worker.kill();
  }

  /** Its ears can't work: it says why, and stays deaf until they're turned off and on again. */
  _fail(why) {
    this.broken = true;
    if (this.talking) this._end('off');
    this._stopWorker();
    this._update();
    this._tell(why);
    this.changed();
  }
}

/** What they said, with Jell-E's name spelt the way it's spelt ("Hey Jelly" -> "Hey Jell-E"), where it's the name. */
function spellName(text) {
  return String(text || '')
    .replace(new RegExp(String.raw`\b(${HELLO}|(?:good\s?)?bye|by|thanks|thank\syou|good\s?night)(${GAP})${NAME}\b`, 'gi'), '$1$2Jell-E')
    .replace(new RegExp(String.raw`^${NAME}(?=\s*[,!?])`, 'i'), 'Jell-E')
    .replace(new RegExp(String.raw`(,\s*)${NAME}(?=[.!?]*$)`, 'i'), '$1Jell-E');
}

/** What's wrong with the microphone, in Jell-E's words. */
function micTrouble({ error, message }) {
  switch (error) {
    case 'NotAllowedError':
    case 'SecurityError':
      return 'Windows isn\'t letting me use the microphone, so I can\'t hear you. In Settings, Privacy & security, Microphone, turn on "Let desktop apps access your microphone".';
    case 'NotFoundError':
    case 'OverconstrainedError':
      return "I can't find a microphone to hear you with. Plug one in and I'll start listening.";
    case 'NotReadableError':
    case 'AbortError':
      return "I can't use the microphone right now (another app may be holding on to it), so I can't hear you.";
    default:
      return `I can't use the microphone (${message || error}), so I can't hear you.`;
  }
}

/** Downloads `url` to `file`, checking it's what was expected ({ bytes, sha256 }). */
async function download(url, file, { bytes, sha256 }) {
  const part = `${file}.part`;
  const res = await fetch(url, { signal: AbortSignal.timeout(DOWNLOAD_TIMEOUT) });
  if (!res.ok || !res.body) throw new Error(`the download failed: HTTP ${res.status}`);
  const hash = crypto.createHash('sha256');
  let got = 0;
  const count = new Transform({
    transform(chunk, _encoding, done) {
      hash.update(chunk);
      got += chunk.length;
      done(null, chunk);
    },
  });
  try {
    await pipeline(Readable.fromWeb(res.body), count, fs.createWriteStream(part));
    if (got !== bytes || hash.digest('hex') !== sha256) throw new Error("the download wasn't what it should be");
    fs.renameSync(part, file);
  } finally {
    fs.rmSync(part, { force: true });
  }
}

/** Unpacks the .tar.bz2 `archive` into `dir`, where it makes folder `name` (all at once: no half-unpacked folder). */
async function unpack(archive, dir, name) {
  const into = path.join(dir, 'unpacking');
  fs.rmSync(into, { recursive: true, force: true });
  fs.mkdirSync(into, { recursive: true });
  try {
    await run(tarCommand(), ['-xjf', archive, '-C', into]);
    const target = path.join(dir, name);
    fs.rmSync(target, { recursive: true, force: true });
    fs.renameSync(path.join(into, name), target);
  } finally {
    fs.rmSync(into, { recursive: true, force: true });
  }
}

/** Windows' own tar (it unpacks .bz2), or whatever tar is on the PATH. */
function tarCommand() {
  const windows = process.env.SystemRoot && path.join(process.env.SystemRoot, 'System32', 'tar.exe');
  return windows && fs.existsSync(windows) ? windows : 'tar';
}

function run(command, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { windowsHide: true, stdio: ['ignore', 'ignore', 'pipe'] });
    let stderr = '';
    child.stderr.on('data', (chunk) => { stderr = (stderr + chunk).slice(-2000); });
    child.on('error', reject);
    child.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`unpacking failed: ${stderr.trim() || `exit code ${code}`}`))));
  });
}

module.exports = { Ears, spellName, WAKE, BYE, NAMED };
