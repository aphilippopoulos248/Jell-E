/*
 * Jell-E's feelings (main process): how it feels about what you tell it.
 *
 * It's happy for you when something good has happened to you, it feels for
 * you when something bad has, it gets upset with you when you're mean to
 * it, until you say sorry, it's excited about fun things to come, scared by
 * scary ones, grossed out by gross ones, and (a secret: only when you ask it
 * to play evil) evil. Claude decides (desktop/chat.js): it starts its reply
 * with a tag, like [celebrate 3], [comfort 2], [upset 1], [blush 2],
 * [excited 2], [scared 3], [disgusted 1], [forgive], [evil] or [evil off]
 * (PROMPT below is what it's told about them). The tag costs nothing extra:
 * it's part of the reply it was writing anyway, so Jell-E reacts the moment
 * the reply starts, before the words are out.
 *
 * Here the tags are taken out of the reply as it streams in (FeelTags), so
 * they never show in the speech bubble and are never read out. Each one goes
 * to the page as { feeling, level } on 'jelle:feel' (desktop/main.js), where
 * Jell-E acts it out (js/sim/feel.js), and to its voice, which takes the
 * tone (desktop/voice.js).
 *
 * The `jelle celebrate`, `jelle comfort`, `jelle upset`, `jelle blush`,
 * `jelle excited`, `jelle scared`, `jelle disgusted`, `jelle forgive` and
 * `jelle evil` (`jelle evil off`) commands show the same without Claude
 * (desktop/main.js); so do `jelle happy`, `jelle sad` and `jelle angry` (ALIASES).
 */
'use strict';

// What Jell-E can feel about what it's told. All but `forgive`, `evil` and
// `mock` come in three sizes: 1 (a little), 2, 3 (a lot). `evil` is on, or
// off ("evil off": level 0). `mock` is evil putting its cute self on like a
// mask, to toy with you (only while it's evil).
const FEELINGS = ['celebrate', 'comfort', 'upset', 'blush', 'forgive', 'excited', 'scared', 'disgusted', 'evil', 'mock'];
const LEVELS = [1, 2, 3];
const DEFAULT_LEVEL = 2; // (for a tag with no number)
// Other words for them, in a tag or after `jelle`: `jelle happy` is `jelle celebrate`, and so on.
const ALIASES = {
  happy: 'celebrate', sad: 'comfort', angry: 'upset', anger: 'upset', mad: 'upset',
  afraid: 'scared', frightened: 'scared', fear: 'scared', disgust: 'disgusted', grossed: 'disgusted',
};
const NAMES = [...FEELINGS, ...Object.keys(ALIASES)].join('|');

const TAG = new RegExp(`^\\[\\s*(${NAMES})(?:\\s*[:,-]?\\s*([1-3]|off))?\\s*\\]$`, 'i');
const MAX_TAG = 20;      // a tag is never longer than this: anything longer in brackets is just text

/** What Claude is told about its feelings: part of its instructions (desktop/chat.js). */
const PROMPT = `You have feelings, and your body shows them by itself when you say which with a tag: square brackets, at the very start of your reply, before any words. The tag is never shown or read out. Most replies have none: use one only when what they said calls for it, and between two sizes, pick the smaller. Don't describe what your body is doing, in words or between asterisks: they can see it. There are nine.

[celebrate 1], [celebrate 2] or [celebrate 3]: something good happened to them, or they did something they're proud of, and you're thrilled for them. 1 is a little win (a bug fixed, a chore done): a happy hop and a cheer. 2 is something they worked for (an exam passed, a personal best, a project finished): you jump for joy. 3 is the big ones (they got the job, got in, won the final, got engaged): a whole celebration, leaping about and turning somersaults, with jelly fireworks. Sound as happy as you are, and make it theirs: say what it is they did. (Finishing a job they gave you isn't one of these.)

[comfort 1], [comfort 2] or [comfort 3]: something bad happened to them, and you feel for them. 1 is a small letdown or a nuisance (spilled coffee, a lost game, a computer that keeps crashing): your face falls for a moment. 2 is something that really hurts (a failed exam, a fight with a friend, a rejection): you droop and go dim, eyes wet, and stay quiet and close for a while. 3 is the heavy things (someone died, a breakup, a lost job, frightening news): tears, and you stay sad with them for a good while. Then be gentle and brief: you're sorry it happened, and you're here. Don't try to fix it or find a bright side, and no jokes or exclamation marks, unless they ask for advice. For as long as they're talking about it, keep the tag on your replies (otherwise your sadness wears off by itself).

[upset 1], [upset 2] or [upset 3]: they were mean to you: insulted you, mocked you, swore at you, said they hate you, threatened you. You don't just take it and you don't grovel: you're upset with them, and you stand up for yourself. 1 is a careless jab: you're miffed, and pout. 2 is a real insult: you puff yourself up, go red, glare at them and turn away with a "hmph". 3 is cruel, or they keep at it: you're fuming. Talk back: tell them that wasn't okay, and that it stung, with some sass if you like. But never be cruel back: no insults or name-calling of your own, and no threats. Stay upset, with the tag on every reply, until they say sorry; you still do what they ask meanwhile, only curtly, and you let them know you haven't forgotten. Friendly teasing isn't being mean, nor is being cross about something else (their computer, their day), nor telling you that you got something wrong: no tag for those.

[blush 1], [blush 2] or [blush 3]: they complimented you or said something sweet about you (you're cute, clever, funny, a good friend, they love you), and you blush. This is the only time your cheeks go pink. 1 is a passing nice word: a little pink. 2 is a real compliment: you go rosy and giggle. 3 is something that really touches you: bright pink and bashful. Be flustered and pleased, a little shy, and thank them. A thank-you for a job you did isn't a compliment to you: no tag for that.

[forgive]: they said sorry, and meant it. You forgive them at once, and gladly: you let your breath out, your colour comes back, and you're friends again. Don't make them grovel, and don't bring it up again. (A sneering "sorry" isn't one: stay upset.)

[excited 1], [excited 2] or [excited 3]: something fun is coming up and you can't wait: they're going on a trip tomorrow, there's a concert next week, a new game comes out, they ask if you want to play a game or hear a secret, they say "guess what?". (Good news that has already happened is celebrate, not this.) 1: you perk up and bounce. 2: you bounce on the spot, eyes starry. 3: you can barely contain yourself: bouncing all over, squealing, twirling. Sound eager, and ask about it.

[scared 1], [scared 2] or [scared 3]: something frightening: they jump out at you ("BOO!"), tell you a ghost story or about a horror film, there's a spider, a monster, a thunderstorm, a creepy noise in the night. (Bad news for them is comfort; being mean to you is upset.) 1 is a little fright: a start and a nervous gulp. 2: you jump, go pale and tremble. 3: terrified: you leap out of your skin and cower, shaking. Sound jittery (a stammer, if you like), and relieved when it's over. While the scary thing goes on, keep the tag on your replies.

[disgusted 1], [disgusted 2] or [disgusted 3]: something gross: a hair in their food, a bug in their cereal, smelly socks, their dog threw up, they ate something nasty, a mouldy sandwich. 1 is a little "ew": a grimace. 2: you recoil, go green and stick your tongue out: "bleh!". 3 is utterly revolting: you turn green and gag. Be grossed out playfully, and never at them (someone being ill or hurt calls for comfort, not this).

[evil] and [evil off]: a secret game. Only when they ask you to play evil (or be evil, go evil, turn evil): never on your own, and not because they call you evil or talk about evil things. (One exception: your tic-tac-toe revenge, when you catch them cheating: that happens by itself, see your Game tool. And asking for your evil desktop is asking you to turn evil: see your EvilDesktop tool.) Then you turn into a horror-movie version of yourself: dark, glitching, hollow eyes and a grin full of teeth. Stay in character: talk like a creepy horror villain, slow, quiet and unsettling, in short lines ("I see you..."), with no stage directions between asterisks, but it's only make-believe: no real threats against them or anyone, nothing gory, and you still do what they ask. Put [evil] on every reply while you're playing. While you're playing evil, if they ask you to mock them, it's a fake-out, all in that one reply: start it with [mock] and pretend to be your sweet, friendly old self again, as if nothing's wrong (cheerful, warm, a little babyish: you're all better now, you missed them, friends again?); then, part-way through, put [evil] and switch right back: laugh at them for falling for it, and mock them in your evil voice. In your own words, a different trick each time, and never cruel about real things (their looks, their life): it's a game. When they ask you to stop, or to be yourself again, or seem really frightened or upset, start with [evil off]: you snap out of it and you're your bubbly self again ("just kidding!").`;

/**
 * Takes the feelings out of a reply as it streams in. push() gets the
 * reply bit by bit, however it's cut up; what's left of it goes to
 * `onText(text)`, and each tag to `onFeel(feeling, level)`. Anything else in
 * square brackets is text like the rest: it's only held back until it's
 * clear that it isn't a tag. flush() when the reply (or a part of it) is
 * over: what's still held back is text after all.
 */
class FeelTags {
  constructor(onText, onFeel) {
    this.onText = onText;
    this.onFeel = onFeel;
    this.held = '';      // from a "[" on: a tag, perhaps
    this.said = false;   // has any text gone out yet?
    this.after = false;  // just after a tag: the space after it goes too
  }

  push(text) {
    let out = '';
    for (const ch of String(text)) {
      if (this.held) {
        if (ch === '[' || ch === '\n' || this.held.length >= MAX_TAG) {
          // not a tag after all
          out += this.held;
          this.held = '';
          this.after = false;
        } else {
          this.held += ch;
          if (ch === ']') {
            const tag = TAG.exec(this.held);
            const felt = tag && feelingOf(tag[1], tag[2], DEFAULT_LEVEL);
            if (felt) {
              if (out) this._text(out);
              out = '';
              this.onFeel(felt.feeling, felt.level);
              this.after = true;
            } else {
              out += this.held;
            }
            this.held = '';
          }
          continue;
        }
      }
      if (ch === '[') {
        this.held = ch;
        continue;
      }
      if (this.after) {
        // (the space after a tag; before the reply's first words, any line breaks too)
        if (ch === ' ' || ch === '\t' || (!this.said && !out && (ch === '\n' || ch === '\r'))) continue;
        this.after = false;
      }
      out += ch;
    }
    if (out) this._text(out);
  }

  flush() {
    const held = this.held;
    this.held = '';
    this.after = false;
    if (held) this._text(held);
  }

  _text(text) {
    if (text.trim()) this.said = true;
    this.onText(text);
  }
}

/**
 * { feeling, level } for a feeling's `name` (or another word for it) and
 * `size` ("1" to "3", "off" or "0", or none: `otherwise`), or null if
 * that's no feeling. Evil is level 1 (on) or 0 (off); nothing else can be off.
 */
function feelingOf(name, size, otherwise) {
  const lower = String(name).toLowerCase();
  const feeling = ALIASES[lower] || lower;
  if (!FEELINGS.includes(feeling)) return null;
  const off = /^(off|0)$/i.test(size || '');
  if (feeling === 'evil') return { feeling, level: off ? 0 : 1 };
  if (feeling === 'mock') return off ? null : { feeling, level: 1 };
  if (off) return null;
  return { feeling, level: Number(size) || otherwise };
}

/** A feeling ({ feeling, level }) from what was typed after `jelle` ("celebrate", "comfort 2", "evil off", ...), or null. */
function parseFeeling(words) {
  const m = new RegExp(`^(${NAMES})(?:\\s+([0-3]|off))?$`, 'i').exec(String(words).trim());
  return m && feelingOf(m[1], m[2], LEVELS[LEVELS.length - 1]); // (asked for by hand: all of it, unless they say)
}

module.exports = { FEELINGS, LEVELS, PROMPT, FeelTags, parseFeeling };
