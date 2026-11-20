/*
 * Jell-E's hearing, worked out in a process of its own: speech recognition,
 * on this computer (nothing it hears goes anywhere). desktop/ears.js starts
 * it with Electron's utilityProcess, so the work never holds up Jell-E's
 * window, and sends it the microphone's sound as the page captures it
 * (js/ui/ears.js): 16 kHz, mono.
 *
 * It uses sherpa-onnx (the sherpa-onnx-node package): a voice detector
 * (Silero VAD) marks where someone speaks, and when they stop (a short
 * pause), a speech recogniser (NVIDIA's Parakeet, 110M) writes down what
 * they said, in a few tens of milliseconds. While they're still speaking it
 * can also write down what they've said so far, every PARTIAL_EVERY, so the
 * words show up as they come.
 *
 * Messages in (from desktop/ears.js):
 *   { type: 'start', vad, model: { encoder, decoder, joiner, tokens }, threads }
 *   { type: 'audio', samples, own }  the next bit of sound (a Float32Array);
 *                                    `own`: Jell-E's own sound was playing
 *   { type: 'partials', on }         write down speech as it goes, or only once it's over
 *   { type: 'reset' }                the microphone stopped: start afresh
 * Messages out:
 *   { type: 'ready' }  or  { type: 'error', message }
 *   { type: 'speech', on }           someone started (or stopped) speaking
 *   { type: 'partial', text }        what they've said so far
 *   { type: 'peek', text }           while Jell-E's own sound plays (and no
 *                                    partials are asked for): what was said in
 *                                    the last PEEK seconds, as it goes
 *   { type: 'final', text, own, seconds }  what they said, once they've stopped;
 *                                    `own`: Jell-E's own sound was playing meanwhile
 */
'use strict';

const RATE = 16000;         // Hz
const WINDOW = 512;         // samples the voice detector looks at at a time
const PAUSE = 0.6;          // seconds of quiet that end what someone is saying
const SHORTEST = 0.25;      // seconds of speech before it counts as speech
const LONGEST = 20;         // seconds: longer speech is written down in pieces this long
const KEEP = 30;            // seconds of sound kept (more than LONGEST + LEAD)
const LEAD = 0.25;          // seconds from before the speech that go along with it (its first sound)
const TAIL = 0.3;           // seconds of quiet added after it, so its last word comes out
const PARTIAL_EVERY = 0.4;  // seconds between live transcripts, while someone is speaking
const PARTIAL_SPAN = 6;     // seconds: a live transcript is of (at most) this much of the latest speech
// While Jell-E's own sound plays (its music, its voice), the voice detector
// can hear a song's singing as someone talking on and on, so what someone
// says would only be written down once that stops (LONGEST, at worst); and
// music louder than them can keep it from noticing them at all. So the last
// PEEK seconds are written down every PEEK_EVERY as well, whatever the
// detector says: enough for desktop/ears.js to hear "Hey Jell-E" as it's said.
const PEEK = 2.5;
const PEEK_EVERY = 0.6;

const port = process.parentPort;
const post = (message) => port.postMessage(message);

let sherpa = null;
let vadConfig = null;
let vad = null;
let recognizer = null;
let partials = false;

const kept = new Float32Array(KEEP * RATE); // the last KEEP seconds of sound, as a ring
let heard = 0;        // samples received since the last reset (the index of the next one)
let fed = 0;          // ...of which this many have gone to the voice detector
let owned = [];       // [from, to) stretches (sample indices) while Jell-E's own sound was playing
let speaking = false; // the detector hears someone speaking right now...
let speechFrom = 0;   // ...since about here
let partialAt = 0;    // `heard` at the last live transcript
let lastPartial = '';
let peekAt = 0;       // `heard` at the last peek
let lastPeek = '';

port.on('message', ({ data }) => {
  try {
    switch (data.type) {
      case 'start':
        start(data);
        break;
      case 'audio':
        if (vad) listen(data.samples, !!data.own);
        break;
      case 'partials':
        partials = !!data.on;
        break;
      case 'reset':
        reset();
        break;
    }
  } catch (err) {
    post({ type: 'error', message: err.message });
  }
});

function start({ vad: vadModel, model, threads = 2 }) {
  sherpa = require('sherpa-onnx-node');
  vadConfig = {
    sileroVad: {
      model: vadModel,
      threshold: 0.5,
      minSilenceDuration: PAUSE,
      minSpeechDuration: SHORTEST,
      maxSpeechDuration: LONGEST,
      windowSize: WINDOW,
    },
    sampleRate: RATE,
    numThreads: 1,
    provider: 'cpu',
    debug: 0,
  };
  recognizer = new sherpa.OfflineRecognizer({
    featConfig: { sampleRate: RATE, featureDim: 80 },
    modelConfig: {
      transducer: { encoder: model.encoder, decoder: model.decoder, joiner: model.joiner },
      tokens: model.tokens,
      modelType: 'nemo_transducer',
      numThreads: threads,
      provider: 'cpu',
      debug: 0,
    },
    decodingMethod: 'greedy_search',
  });
  reset();
  post({ type: 'ready' });
}

/** Starts afresh: nothing heard yet. */
function reset() {
  if (!sherpa) return;
  vad = new sherpa.Vad(vadConfig, KEEP);
  heard = 0;
  fed = 0;
  owned = [];
  speaking = false;
  speechFrom = 0;
  partialAt = 0;
  lastPartial = '';
  peekAt = 0;
  lastPeek = '';
}

/** The next bit of sound from the microphone. */
function listen(samples, own) {
  if (!(samples instanceof Float32Array)) samples = Float32Array.from(samples);
  if (!samples.length) return;
  if (own) markOwned(heard, heard + samples.length);
  keep(samples);
  heard += samples.length;
  while (heard - fed >= WINDOW) {
    vad.acceptWaveform(slice(fed, fed + WINDOW));
    fed += WINDOW;
  }

  const now = vad.isDetected();
  if (now && !speaking) {
    speaking = true;
    speechFrom = Math.max(0, fed - Math.round((SHORTEST + LEAD) * RATE));
    partialAt = heard;
    lastPartial = '';
    post({ type: 'speech', on: true });
  }
  while (!vad.isEmpty()) {
    const segment = vad.front(false); // (copied: Electron doesn't let native memory back a JS array)
    vad.pop();
    finish(segment.start, segment.start + segment.samples.length);
  }
  if (!now && speaking) {
    speaking = false;
    post({ type: 'speech', on: false });
  } else if (speaking && partials && heard - partialAt >= PARTIAL_EVERY * RATE) {
    partialAt = heard;
    const text = transcribe(Math.max(speechFrom, heard - Math.round(PARTIAL_SPAN * RATE), heard - kept.length + 1), heard);
    if (text && text !== lastPartial) {
      lastPartial = text;
      post({ type: 'partial', text });
    }
  }
  if (!partials && own && heard - peekAt >= PEEK_EVERY * RATE && heard >= PEEK * RATE) {
    peekAt = heard;
    const text = transcribe(heard - Math.round(PEEK * RATE), heard);
    if (text && text !== lastPeek) {
      lastPeek = text;
      post({ type: 'peek', text });
    }
  }
}

/** A stretch of speech is over (samples `from` to `to`): write it down. */
function finish(from, to) {
  const text = transcribe(Math.max(0, from - Math.round(LEAD * RATE), heard - kept.length + 1), to);
  post({ type: 'final', text, own: overlapsOwned(from, to), seconds: (to - from) / RATE });
  owned = owned.filter(([, end]) => end > to);
  speechFrom = to; // (if they're still speaking, the next piece starts here)
}

/** What was said between samples `from` and `to`, as text ('' for nothing). */
function transcribe(from, to) {
  const tail = Math.round(TAIL * RATE);
  const sound = new Float32Array(to - from + tail);
  sound.set(slice(from, to));
  const stream = recognizer.createStream();
  stream.acceptWaveform({ samples: sound, sampleRate: RATE });
  recognizer.decode(stream);
  return recognizer.getResult(stream).text.trim();
}

// ---- the sound kept (a ring of the last KEEP seconds) -----------------------

function keep(samples) {
  const n = kept.length;
  if (samples.length >= n) samples = samples.subarray(samples.length - n);
  const at = heard % n;
  const first = Math.min(samples.length, n - at);
  kept.set(samples.subarray(0, first), at);
  if (first < samples.length) kept.set(samples.subarray(first), 0);
}

/** Samples `from` to `to` (which must still be kept), as a new array. */
function slice(from, to) {
  const n = kept.length;
  const out = new Float32Array(to - from);
  const at = from % n;
  const first = Math.min(out.length, n - at);
  out.set(kept.subarray(at, at + first));
  if (first < out.length) out.set(kept.subarray(0, out.length - first), first);
  return out;
}

// ---- when Jell-E's own sound was playing --------------------------------------

function markOwned(from, to) {
  owned = owned.filter(([, end]) => end > heard - kept.length); // (forget what's too old to matter)
  const last = owned[owned.length - 1];
  if (last && last[1] >= from) last[1] = Math.max(last[1], to);
  else owned.push([from, to]);
}

function overlapsOwned(from, to) {
  return owned.some(([start, end]) => start < to && end > from);
}
