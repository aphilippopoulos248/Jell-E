/*
 * A song's words, timed line by line (main process), for Jell-E to sing along
 * (js/sim/sing.js): from LRCLIB (lrclib.net), a free, open collection of
 * synced lyrics. No key or account needed.
 *
 * find({ artist, title, album, duration }) resolves with the words as
 * [{ t, text }] (`t`: the second each line starts), [] for an instrumental,
 * or null if it can't find them. It asks for the exact song first (its
 * artist, title and length, give or take a couple of seconds); failing that
 * it searches, and takes the version whose length is nearest the one
 * playing (a music video often runs longer than the song, so its words
 * come later).
 */
'use strict';

const pkg = require('../package.json');

const API = 'https://lrclib.net/api';
const AGENT = `Jell-E desktop pet ${pkg.version}`; // (LRCLIB asks apps to say who they are)
const TIMEOUT = 6000;      // ms for each request
const LENGTH_SLACK = 4;    // seconds a found version's length may differ from the song's

/** Resolves with the song's words, timed ([{ t, text }]), [] if it has none (an instrumental), or null. */
async function find({ artist = '', title = '', album = '', duration = NaN } = {}, signal = undefined) {
  const name = plainTitle(title);
  const who = firstArtist(artist);
  if (!name) return null;
  const length = Number(duration);

  // The exact song (with the title as it is, then plainer).
  if (who && Number.isFinite(length)) {
    for (const track of unique([title.trim(), name])) {
      const exact = await ask(`/get?${query({ artist_name: who, track_name: track, ...(album && { album_name: album }), duration: Math.round(length) })}`, signal);
      if (exact && exact.instrumental) return [];
      if (exact && exact.syncedLyrics) return parse(exact.syncedLyrics);
    }
  }
  // Searching: the version with timed words whose length is nearest.
  const searches = who ? [{ track_name: name, artist_name: who }, { q: `${who} ${name}` }] : [{ q: name }];
  for (const search of searches) {
    const found = await ask(`/search?${query(search)}`, signal);
    if (!Array.isArray(found)) continue;
    const timed = found.filter((f) => f.syncedLyrics && (!who || sameArtist(f.artistName, who)));
    if (!timed.length) continue;
    const off = (f) => (Number.isFinite(length) ? Math.abs((f.duration || 0) - length) : 0);
    timed.sort((a, b) => off(a) - off(b));
    if (Number.isFinite(length) && off(timed[0]) > LENGTH_SLACK) continue;
    return parse(timed[0].syncedLyrics);
  }
  return null;
}

/** Synced lyrics (LRC: "[mm:ss.xx] words") -> [{ t, text }], in order. */
function parse(lrc) {
  const lines = [];
  for (const raw of String(lrc).split(/\r?\n/)) {
    const stamps = [...raw.matchAll(/\[(\d+):(\d+(?:\.\d+)?)\]/g)];
    if (!stamps.length) continue;
    // (words timed one by one, "<mm:ss.xx>", lose their times: lines are enough)
    const text = raw.replace(/\[[^\]]*\]/g, '').replace(/<\d+:\d+(?:\.\d+)?>/g, '').replace(/\s+/g, ' ').trim();
    for (const s of stamps) lines.push({ t: Number(s[1]) * 60 + Number(s[2]), text });
  }
  return lines.sort((a, b) => a.t - b.t);
}

/**
 * A song's title without what YouTube and the shops add to it: "(Official
 * Video)", "[Lyrics]", "(feat. ...)", "(From ...)", "- Remastered 2011".
 */
function plainTitle(title) {
  return String(title || '')
    .replace(/\s*[([][^)\]]*\b(official|video|audio|lyrics?|visuali[sz]er|from|feat\.?|ft\.?|with|remaster(ed)?|version|mv|hd|4k|explicit|clean)\b[^)\]]*[)\]]/gi, '')
    .replace(/\s+-\s+.*\b(remaster(ed)?|version|edit|live|mono|stereo|single)\b.*$/i, '')
    .replace(/\s+(feat\.?|ft\.?)\s.*$/i, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/** The first of a song's artists ("Daft Punk, Pharrell Williams" -> "Daft Punk"). */
function firstArtist(artist) {
  return String(artist || '').split(/\s*(?:,|&|\bfeat\.?\b|\bft\.?\b|\bx\b|\band\b)\s*/i)[0].trim();
}

const simple = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '');
const sameArtist = (a, b) => simple(a).includes(simple(b)) || simple(b).includes(simple(a));
const unique = (list) => [...new Set(list.filter(Boolean))];
const query = (params) => new URLSearchParams(Object.entries(params).filter(([, v]) => v !== undefined && v !== '')).toString();

/** A request to LRCLIB: resolves with its answer, or null (not found, or it didn't answer). */
async function ask(path, signal) {
  try {
    const res = await fetch(`${API}${path}`, {
      headers: { 'user-agent': AGENT },
      signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(TIMEOUT)]) : AbortSignal.timeout(TIMEOUT),
    });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

module.exports = { find, parse, plainTitle, firstArtist };
