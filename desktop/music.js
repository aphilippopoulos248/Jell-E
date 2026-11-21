/*
 * Jell-E's music (main process): the Music tool, which Claude
 * (desktop/chat.js) calls to play a song and dance to it, to dance to
 * whatever's playing, to sing along, to DJ it (its eight musical droplets
 * split off and circle it, each moving to its part of the music:
 * js/sim/dj.js), and to stop. The `jelle play`, `jelle sing`, `jelle dj`,
 * `jelle jam` and `jelle stop` commands (desktop/cli.js, by way of
 * desktop/main.js) do the same without Claude.
 *
 * From YouTube, Jell-E plays the song itself: yt-dlp finds it (on YouTube
 * Music first, where songs are as they are on the album, so their timed
 * words fit) and fetches its sound file, which goes to the page to play
 * (js/ui/music.js, which dances to it: js/sim/dance.js, following the song's
 * parts, which js/sim/groove.js finds). Songs fetched are
 * kept for a while in a folder in the temp folder, for an encore.
 *
 * From Spotify, the Spotify app plays it, and Jell-E puts it on there the
 * way you would, so you can watch: Claude opens Spotify, types the song into
 * its search box (Jell-E's bud following each letter) and presses play on
 * the top result, with its desktop tools (desktop/hands.js). Meanwhile
 * Jell-E listens to the computer's sound, to dance as soon as it plays. Anything else that's
 * playing (a browser, another app) it can dance to the same way. While it
 * listens, Windows' media controls (asked through desktop/desktop-helper.ps1)
 * say what's playing and where in it.
 *
 * Singing along needs the song's words, timed line by line: those come from
 * LRCLIB (desktop/lyrics.js), a free collection of synced lyrics.
 */
'use strict';

const { app, ipcMain } = require('electron');
const { spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const lyrics = require('./lyrics');
const { clamp, sleep, toolResult, sendTo } = require('./util');

// How it can dance (js/sim/dance.js says what each one looks like).
const MOODS = ['happy', 'hype', 'chill', 'tender', 'sad', 'fierce', 'dreamy', 'groovy'];
const CACHE = path.join(os.tmpdir(), 'jelle-music'); // songs fetched from YouTube
const KEEP = 12;                // songs kept there
const LONGEST = 15 * 60;        // seconds: longer ones aren't played (dancing to them would take a lot of memory)
const FETCH_TIMEOUT = 90000;    // ms for yt-dlp to find and fetch a song
const WORDS_WAIT = 2500;        // ms the music waits for its words (they're sent along if they come later)
const START_TIMEOUT = 20000;    // ms for the page to start a song, or to start listening
const WATCH_EVERY = 2000;       // ms between looks at what's playing, while listening

const MUSIC_TOOL = {
  name: 'Music',
  description: `Play music and jam to it. While music plays you dance to the beat by yourself (bouncing, swaying, twirling, and jumping around in a song's big parts) and change colour with the music; with sing, you also lip-sync the song's words, with feeling.

Actions:
- play: put on a song. From YouTube (the default) you play it yourself; it takes several seconds to find, and the result says what's playing. From Spotify it plays in their Spotify app, and you put it on there yourself with your desktop tools, the way they would, so they can watch you do it: open Spotify, type the song into its search box and press play on the top result (the result of this says how). You start dancing as soon as it plays.
- listen: dance to whatever the computer is playing right now (Spotify, a video, anything): "dance to this".
- sing: start (sing: true) or stop (sing: false) singing along to what's playing.
- dj: start (dj: true) or stop (dj: false) DJing what's playing: you split off eight musical droplets, one for each part of the music (the kick drum, the bass, the warmth, the melody, the vocals, the snare, the hi-hats, the shimmer), each in its own colour and moving to its part like the bars of a spectrum display. They circle around you while you dance on in the middle, slowly while you take it easy and faster the harder you dance. When you stop they fly home and melt back into you.
- mood: change how you dance to what's playing (mood, colors).
- pause, resume, stop: the music. stop with keep_music: true stops you dancing to music you didn't put on, but leaves it playing.
- volume: how loud the songs you play yourself are.

Use it whenever they ask you to play a song or some music, to dance, jam or groove, to sing a song (play it with sing: true), or to DJ: "DJ this song" or "DJ this" is dj: true for what's already playing; "DJ <a song>" is play with dj: true. Pick the mood that suits the song.`,
  input_schema: {
    type: 'object',
    properties: {
      action: { type: 'string', enum: ['play', 'listen', 'sing', 'dj', 'mood', 'pause', 'resume', 'stop', 'volume'] },
      song: {
        type: 'string',
        description: 'For play: what to play. The title and artist is best ("Happy by Pharrell Williams"); otherwise something to search for, or a YouTube link.',
      },
      source: { type: 'string', enum: ['youtube', 'spotify'], description: 'For play: where from. YouTube unless they ask for Spotify.' },
      sing: { type: 'boolean', description: 'For play and listen: sing along too (when they ask you to sing). For sing: true starts, false stops.' },
      dj: { type: 'boolean', description: 'For play and listen: DJ it too, with your musical droplets (when they ask you to DJ). For dj: true starts, false stops.' },
      mood: { type: 'string', enum: MOODS, description: "How the song feels: it sets how you dance, your face and your colours." },
      colors: {
        type: 'array',
        items: { type: 'string' },
        description: 'Optional: 2 to 6 colours ("#rrggbb") you change between with the beat, to suit the song. Otherwise the mood picks them.',
      },
      volume: { type: 'number', description: 'For volume, or with play: 0 (silent) to 1 (full).' },
      keep_music: { type: 'boolean', description: 'For stop: stop dancing but leave the music playing (music you were listening to).' },
    },
    required: ['action'],
  },
};

class Music {
  /**
   * `win` is the pet's window, `helper` the DesktopHelper (for Windows' media
   * controls). `changed()` is called when music starts or stops (the tray menu).
   */
  constructor(win, helper, { changed = () => {} } = {}) {
    this.tool = MUSIC_TOOL; // (one of Jell-E's own tools: see desktop/main.js)
    this.win = win;
    this.helper = helper;
    this.changed = changed;
    // What's on: { id, kind: 'song' | 'listen', source: 'youtube' | 'spotify' | 'computer',
    // title, artist, duration, lyrics, sing, dj, mood, colors, paused, ours (Jell-E put it on),
    // app (listening: the app playing it, as Windows' media controls name it), prefer }
    this.now = null;
    this.lastId = 0;
    this.fetching = null;     // the yt-dlp at work: its AbortController
    this.waiting = new Map(); // id -> its answer(state), waiting for the page to start
    this.watchTimer = null;
    this.found = new Map();   // what was asked for -> the song yt-dlp found (this run)
    ipcMain.on('jelle:music-state', (_event, state) => this._pageSays(state));
  }

  /** Is there music on (or on its way)? */
  get playing() {
    return !!this.now;
  }

  /** Is it dancing to music someone else put on (rather than its own)? */
  get justListening() {
    return !!this.now && this.now.kind === 'listen' && !this.now.ours;
  }

  /** Runs a Music call. Resolves with { ok, content } (tool_result content). */
  async run(input) {
    input = input || {};
    const style = { mood: MOODS.includes(input.mood) ? input.mood : undefined, colors: colours(input.colors) };
    switch (input.action) {
      case 'play':
        if (!String(input.song || '').trim()) return failed('Say what to play ("song").');
        return input.source === 'spotify' ? this._spotify(input, style) : this._youtube(input, style);
      case 'listen':
        return this._listen(input, style);
      case 'sing':
        return this._sing(input.sing !== false);
      case 'dj':
        return this._dj(input.dj !== false);
      case 'mood':
        if (!this.now) return failed("There's no music on.");
        Object.assign(this.now, { mood: style.mood || this.now.mood, colors: style.colors || this.now.colors });
        this._send({ type: 'mood', mood: this.now.mood, colors: this.now.colors });
        return toolResult(true, 'Done: you dance that way now.');
      case 'pause':
      case 'resume':
        return this._pause(input.action === 'pause');
      case 'stop': {
        if (!this.now) return toolResult(true, "There's no music on.");
        const listening = this.justListening;
        this.stop({ keepMusic: !!input.keep_music });
        return toolResult(true, listening && input.keep_music ? "Done: you've stopped dancing; the music carries on." : 'Done: the music has stopped.');
      }
      case 'volume': {
        if (!Number.isFinite(input.volume)) return failed('Give volume: 0 to 1.');
        if (!this.now || this.now.kind !== 'song') return failed('You can only change the volume of songs you play yourself (from YouTube).');
        this._send({ type: 'volume', volume: clamp(input.volume, 0, 1) });
        return toolResult(true, `Done: volume ${Math.round(clamp(input.volume, 0, 1) * 100)}%.`);
      }
      default:
        return failed(`"action" should be one of: ${MUSIC_TOOL.input_schema.properties.action.enum.join(', ')}.`);
    }
  }

  /**
   * Stops the music (Alt+Shift+J, the tray menu, hiding Jell-E): its own
   * song, or what it was listening to. Music in another app is paused there
   * too if Jell-E put it on (or `keepMusic` is false and it was dancing to
   * it); with `keepMusic`, music it didn't put on carries on.
   */
  stop({ keepMusic = true, keepOurs = false } = {}) {
    if (this.fetching) this.fetching.abort();
    const was = this.now;
    if (!was) return false;
    this._forget();
    this._send({ type: 'stop' });
    if (was.kind === 'listen' && was.app && ((was.ours && !keepOurs) || !keepMusic)) this._control(was.app, 'pause');
    return true;
  }

  // ---- YouTube: Jell-E plays it ------------------------------------------------

  async _youtube(input, style) {
    const asked = String(input.song).trim();
    this.stop({ keepMusic: false });
    const id = ++this.lastId;
    const now = (this.now = { id, kind: 'song', source: 'youtube', title: asked, sing: !!input.sing, dj: !!input.dj, ...style, ours: true });
    this.changed();
    const fetching = (this.fetching = new AbortController());
    let song;
    try {
      song = this.found.get(asked.toLowerCase());
      if (!song || !fs.existsSync(song.file)) song = await fetchSong(asked, fetching.signal);
      this.found.set(asked.toLowerCase(), song);
    } catch (err) {
      if (this.now === now) this._forget();
      return failed(fetching.signal.aborted ? 'Not done: stopped.' : err.jelle || `I couldn't get that song: ${err.message}`);
    } finally {
      if (this.fetching === fetching) this.fetching = null;
    }
    if (this.now !== now) return failed('Not done: something else was asked for meanwhile.');
    Object.assign(now, { title: song.title, artist: song.artist, duration: song.duration });

    // Its words, for singing along (always: they may ask for that later).
    // The music waits a moment for them; later than that, they follow it.
    const words = lyrics.find({ artist: song.artist, title: song.track || song.title, album: song.album, duration: song.duration }).catch(() => null);
    const early = await Promise.race([words, sleep(WORDS_WAIT).then(() => undefined)]);
    if (this.now !== now) return failed('Not done: something else was asked for meanwhile.');
    let audio;
    try {
      audio = await fs.promises.readFile(song.file);
    } catch (err) {
      this._forget();
      return failed(`I couldn't read the song I fetched: ${err.message}`);
    }
    now.lyrics = early || null;
    const answer = this._answer(id, START_TIMEOUT);
    this._send({
      type: 'play', id, audio: new Uint8Array(audio.buffer, audio.byteOffset, audio.byteLength), mime: mimeOf(song.file),
      title: song.title, artist: song.artist, duration: song.duration, lyrics: now.lyrics, sing: now.sing, dj: now.dj,
      mood: now.mood, colors: now.colors, ...(Number.isFinite(input.volume) && { volume: clamp(input.volume, 0, 1) }),
    });
    if (early === undefined) {
      words.then((found) => {
        if (this.now !== now) return;
        now.lyrics = found || null;
        this._send({ type: 'lyrics', id, lyrics: now.lyrics });
      });
    }
    const started = await answer;
    if (started.state !== 'playing') {
      if (this.now === now) this._forget();
      return failed(started.error || "The song didn't start.");
    }
    const length = song.duration ? ` (${minutes(song.duration)})` : '';
    const sung = !now.sing ? '' : now.lyrics && now.lyrics.length
      ? ' and singing along: you know its words'
      : early === undefined ? ' and singing along (its words are on their way)' : " and mouthing along to the singing (you couldn't find its words)";
    const decks = now.dj ? " and DJing it: your eight musical droplets are out, circling you" : '';
    return toolResult(true, `Playing "${song.title}"${song.artist ? ` by ${song.artist}` : ''} from YouTube${length}. You're dancing to it${sung}${decks}.`);
  }

  // ---- listening: Spotify, or whatever is playing ---------------------------------

  async _spotify(input, style) {
    const asked = String(input.song).trim();
    if (!app.getApplicationNameForProtocol('spotify:')) {
      return failed("Spotify doesn't seem to be installed here. You could play it from YouTube instead.");
    }
    this.stop({ keepMusic: false });
    const started = await this._startListening(input, style, { source: 'spotify', prefer: /spotify/i, ours: true });
    if (!started.ok) return started.result;
    return toolResult(true,
      `You're listening for it. Now put "${asked}" on in Spotify yourself, step by step, so they can watch you do it: ` +
      'open Spotify (App, mode "launch", name "Spotify"; if it\'s already open, App with mode "switch"), take a Snapshot, ' +
      'Type the song (and artist) into Spotify\'s search box at the top (the edit field "What do you want to play?"; use its loc, with press_enter true), ' +
      'take another Snapshot, and click the top result\'s Play button (named like "Play <song> by <artist>"). ' +
      `Don't open a spotify: link or a search URL: type it in. As soon as it plays you dance along by yourself (no need to call Music again)${input.sing ? ', singing too' : ''}${input.dj ? ', DJing it with your musical droplets' : ''}: you're listening to the computer's sound.`);
  }

  async _listen(input, style) {
    const started = await this._startListening(input, style, { source: 'computer', ours: false });
    if (!started.ok) return started.result;
    const playing = await this._look();
    const what = playing && playing.status === 'playing' && playing.title
      ? ` It's "${playing.title}"${playing.artist ? ` by ${playing.artist}` : ''} (in ${appName(playing.app)}).`
      : " Nothing seems to be playing yet: you'll start as soon as something does.";
    return toolResult(true, `You're listening to the computer's sound and dancing to it${input.sing ? ', singing along' : ''}${input.dj ? ', DJing it with your musical droplets' : ''}.${what}`);
  }

  /** Starts the page listening to the computer's sound, and watching what's playing. */
  async _startListening(input, style, { source, prefer = null, ours }) {
    this.stop({ keepMusic: true, keepOurs: true }); // (listening to what's on: it plays on, even a song put on in Spotify a moment ago)
    const id = ++this.lastId;
    const now = (this.now = { id, kind: 'listen', source, sing: !!input.sing, dj: !!input.dj, ...style, ours, prefer, app: null, key: null });
    this.changed();
    const answer = this._answer(id, START_TIMEOUT);
    this._send({ type: 'listen', id, sing: now.sing, dj: now.dj, mood: now.mood, colors: now.colors });
    const started = await answer;
    if (started.state !== 'listening') {
      if (this.now === now) this._forget();
      return { ok: false, result: failed(started.error || "I couldn't listen to the computer's sound.") };
    }
    this._watch(now);
    return { ok: true };
  }

  /**
   * While listening: every couple of seconds, what's playing and where in it
   * (for singing along). A new song's words are looked up straight away.
   */
  _watch(now) {
    clearTimeout(this.watchTimer);
    const tick = async () => {
      if (this.now !== now) return;
      const s = await this._look();
      if (this.now !== now) return;
      if (s) {
        now.app = s.app;
        const key = `${s.title}\n${s.artist}`;
        const position = clockOf(s);
        const track = { type: 'track', title: s.title, artist: s.artist, duration: s.duration, position, at: s.updated, playing: s.status === 'playing' };
        if (key !== now.key) {
          now.key = key;
          Object.assign(now, { title: s.title, artist: s.artist, duration: s.duration, lyrics: null });
          this._send({ ...track, lyrics: null });
          if (s.title) {
            lyrics.find({ artist: s.artist, title: s.title, album: s.album, duration: s.duration }).catch(() => null).then((found) => {
              if (this.now !== now || now.key !== key) return;
              now.lyrics = found;
              this._send({ ...track, position: clockOf(s), lyrics: found });
            });
          }
        } else {
          this._send(track);
        }
      }
      this.watchTimer = setTimeout(tick, WATCH_EVERY);
    };
    tick();
  }

  /** What's playing now (the app it prefers, if that has a session), from Windows' media controls, or null. */
  async _look() {
    let sessions = [];
    try {
      sessions = (await this.helper.request('media', {}, 4000)).media || [];
    } catch {
      return null; // (no helper: it dances anyway, it just doesn't know what to)
    }
    const prefer = this.now && this.now.prefer;
    const playing = sessions.filter((s) => s.status === 'playing');
    return (prefer && (playing.find((s) => prefer.test(s.app)) || sessions.find((s) => prefer.test(s.app)))) ||
      playing.find((s) => s.current) || playing[0] || null;
  }

  // ---- the rest ------------------------------------------------------------------

  async _sing(on) {
    const now = this.now;
    if (!now) return failed("There's no music on. Put a song on first (play, with sing: true).");
    now.sing = on;
    this._send({ type: 'sing', on });
    if (!on) return toolResult(true, "Done: you've stopped singing (you're still dancing).");
    const known = now.lyrics && now.lyrics.length;
    return toolResult(true, known
      ? `Done: you're singing along to "${now.title}".`
      : now.kind === 'listen' && !now.title
        ? "Done: you're singing along, mouthing to the singer's voice (you don't know what song it is, so you don't have its words)."
        : "Done: you're singing along, mouthing to the singer's voice (you couldn't find its words).");
  }

  /** Starts or stops DJing what's on: the page's musical droplets (js/sim/dj.js). */
  async _dj(on) {
    const now = this.now;
    if (!now) return failed("There's no music on. Put a song on first (play, with dj: true), or listen to what's playing (listen, with dj: true).");
    now.dj = on;
    this._send({ type: 'dj', on });
    return toolResult(true, on
      ? `Done: you're DJing${now.title ? ` "${now.title}"` : ''}. Your eight musical droplets have split off and are circling you, each moving to its part of the music.`
      : "Done: you've stopped DJing; your droplets are coming home (you're still dancing).");
  }

  async _pause(pause) {
    const now = this.now;
    if (!now) return failed("There's no music on.");
    if (now.kind === 'song') {
      this._send({ type: pause ? 'pause' : 'resume' });
      return toolResult(true, pause ? 'Done: paused.' : 'Done: playing again.');
    }
    if (!now.app) return failed("You can't tell which app is playing it, so you can't do that: ask them to.");
    const done = await this._control(now.app, pause ? 'pause' : 'play');
    return done
      ? toolResult(true, `Done: ${pause ? 'paused' : 'playing again'} in ${appName(now.app)}.`)
      : failed(`${appName(now.app)} didn't do it. Ask them to.`);
  }

  /** Asks an app's media session to play, pause, ... Resolves with whether it did. */
  async _control(app, action) {
    try {
      return !!(await this.helper.request('mediaControl', { app, action }, 4000)).done;
    } catch {
      return false;
    }
  }

  /** Resolves with the page's answer for `id` ({ state, error }) once it has started (or failed), or after `ms`. */
  _answer(id, ms) {
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        this.waiting.delete(id);
        resolve({ state: 'error', error: "The music didn't start in time." });
      }, ms);
      this.waiting.set(id, (state) => {
        clearTimeout(timer);
        this.waiting.delete(id);
        resolve(state);
      });
    });
  }

  /** How the music is going, from the page (js/ui/music.js). */
  _pageSays(state) {
    if (!state || typeof state !== 'object') return;
    const answer = this.waiting.get(state.id);
    if (answer && ['playing', 'listening', 'error', 'stopped', 'ended'].includes(state.state)) answer(state);
    const now = this.now;
    if (!now || now.id !== state.id) return;
    if (['ended', 'stopped', 'error'].includes(state.state)) {
      this._forget();
    } else if (state.state === 'paused' || state.state === 'playing' || state.state === 'listening') {
      now.paused = state.state === 'paused';
    }
  }

  /** Forgets what was on (the page has stopped, or is told to). */
  _forget() {
    this.now = null;
    clearTimeout(this.watchTimer);
    this.changed();
  }

  _send(message) {
    sendTo(this.win, 'jelle:music', message);
  }
}

// ---- fetching from YouTube (yt-dlp) ---------------------------------------------------

/**
 * Finds a song on YouTube and fetches its sound into CACHE. Resolves with
 * { id, title, artist, track, album, duration, file }. Rejects with an Error
 * whose `jelle` says what went wrong, in Jell-E's words.
 */
function fetchSong(asked, signal) {
  const url = /^https?:\/\//i.test(asked) ? asked : `https://music.youtube.com/search?q=${encodeURIComponent(asked)}#songs`;
  fs.mkdirSync(CACHE, { recursive: true });
  const args = [
    '--no-warnings', '--no-progress', '--no-overwrites', '--no-playlist', '--playlist-items', '1',
    '-f', 'bestaudio[ext=m4a]/bestaudio[ext=webm]/bestaudio',
    '--match-filter', `duration <= ${LONGEST} & !is_live`,
    '-o', path.join(CACHE, '%(id)s.%(ext)s'),
    '--print', 'after_move:%(.{id,title,artist,track,album,duration,channel,filepath})j',
    url,
  ];
  return new Promise((resolve, reject) => {
    const child = spawn('yt-dlp', args, { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    let err = '';
    const stop = () => child.kill();
    const timer = setTimeout(stop, FETCH_TIMEOUT);
    signal.addEventListener('abort', stop, { once: true });
    child.stdout.on('data', (chunk) => { out += chunk; });
    child.stderr.on('data', (chunk) => { err = (err + chunk).slice(-4000); });
    child.on('error', (e) => {
      clearTimeout(timer);
      reject(trouble(e.code === 'ENOENT'
        ? 'I need yt-dlp to play music from YouTube. Install it (winget install yt-dlp.yt-dlp, and Deno for it: winget install DenoLand.Deno), then restart me.'
        : `I couldn't start yt-dlp: ${e.message}`));
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      signal.removeEventListener('abort', stop);
      if (signal.aborted) return reject(trouble('Stopped.'));
      const line = out.split(/\r?\n/).reverse().find((l) => l.trim().startsWith('{'));
      let info = null;
      try {
        info = line && JSON.parse(line);
      } catch {
        // (falls through)
      }
      if (info && info.filepath && fs.existsSync(info.filepath)) {
        prune();
        return resolve({
          id: info.id, title: info.track || info.title || asked, artist: info.artist || info.channel || '',
          track: info.track || '', album: info.album || '', duration: Number(info.duration) || NaN, file: info.filepath,
        });
      }
      if (/does not pass filter/i.test(out)) return reject(trouble(`That one's too long for me (over ${LONGEST / 60} minutes, or a live stream). Try a single song?`));
      const why = (err.match(/ERROR:\s*(.*)/g) || []).pop();
      if (code === 0 && !why) return reject(trouble(`I couldn't find "${asked}" on YouTube.`));
      reject(trouble(`YouTube didn't give me that song${why ? ` (${why.replace(/^ERROR:\s*/, '').slice(0, 160)})` : ''}. yt-dlp may need updating: winget upgrade yt-dlp.yt-dlp.`));
    });
  });
}

/** Keeps the KEEP newest songs in CACHE. */
function prune() {
  try {
    const files = fs.readdirSync(CACHE).map((name) => {
      const file = path.join(CACHE, name);
      return { file, at: fs.statSync(file).mtimeMs };
    });
    files.sort((a, b) => b.at - a.at);
    for (const old of files.slice(KEEP)) fs.rmSync(old.file, { force: true });
  } catch {
    // (it'll try again next time)
  }
}

// ---- small things ------------------------------------------------------------------

/** Where a media session is in its song now, in seconds as of `updated`, or NaN if it doesn't say (sensibly). */
function clockOf(s) {
  if (!(s.duration > 0) || !(s.updated > 0) || !Number.isFinite(s.position)) return NaN;
  const now = s.position + (s.status === 'playing' ? (Date.now() - s.updated) / 1000 : 0);
  return now >= 0 && now <= s.duration + 5 ? s.position : NaN;
}

/** An app as Windows' media controls name it ("Spotify.exe", "SpotifyAB.SpotifyMusic_...!Spotify", "MSEdge"), in words. */
function appName(id) {
  if (/spotify/i.test(id || '')) return 'Spotify';
  if (/chrome|msedge|firefox|opera|brave|vivaldi/i.test(id || '')) return 'the browser';
  return String(id || 'another app').replace(/^.*[!\\]/, '').replace(/\.exe$/i, '') || 'another app';
}

/** The colours Claude gave ('#rrggbb'), or undefined. */
function colours(list) {
  if (!Array.isArray(list)) return undefined;
  const ok = list.map((c) => String(c).trim()).filter((c) => /^#?[0-9a-f]{6}$/i.test(c)).map((c) => (c[0] === '#' ? c : `#${c}`));
  return ok.length ? ok.slice(0, 6) : undefined;
}

const mimeOf = (file) => (/\.webm$/i.test(file) ? 'audio/webm' : /\.mp3$/i.test(file) ? 'audio/mpeg' : 'audio/mp4');
const minutes = (s) => `${Math.floor(Math.round(s) / 60)}:${String(Math.round(s) % 60).padStart(2, '0')}`;
const failed = (text) => toolResult(false, text);

function trouble(jelle) {
  const err = new Error(jelle);
  err.jelle = jelle;
  return err;
}

module.exports = { Music, MOODS };
