/*
 * Jell-E's feelings (main process): how it feels about what you tell it.
 *
 * It's happy for you when something good has happened to you, it feels for
 * you when something bad has, and it gets upset with you when you're mean to
 * it, until you say sorry. Claude decides (desktop/chat.js): it starts its
 * reply with a tag, like [celebrate 3], [comfort 2], [upset 1], [blush 2] or [forgive]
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
 * The `jelle celebrate`, `jelle comfort`, `jelle upset`, `jelle blush` and `jelle forgive`
 * commands show the same without Claude (desktop/main.js).
 */
'use strict';

// What Jell-E can feel about what it's told. All but `forgive` come in three
// sizes: 1 (a little), 2, 3 (a lot).
const FEELINGS = ['celebrate', 'comfort', 'upset', 'blush', 'forgive'];
const LEVELS = [1, 2, 3];
const DEFAULT_LEVEL = 2; // (for a tag with no number)

const TAG = new RegExp(`^\\[\\s*(${FEELINGS.join('|')})(?:\\s*[:,-]?\\s*([1-3]))?\\s*\\]$`, 'i');
const MAX_TAG = 20;      // a tag is never longer than this: anything longer in brackets is just text

/** What Claude is told about its feelings: part of its instructions (desktop/chat.js). */
const PROMPT = `You have feelings, and your body shows them by itself when you say which with a tag: square brackets, at the very start of your reply, before any words. The tag is never shown or read out. Most replies have none: use one only when what they said calls for it, and between two sizes, pick the smaller. Don't describe what your body is doing, in words or between asterisks: they can see it. There are five.

[celebrate 1], [celebrate 2] or [celebrate 3]: something good happened to them, or they did something they're proud of, and you're thrilled for them. 1 is a little win (a bug fixed, a chore done): a happy hop and a cheer. 2 is something they worked for (an exam passed, a personal best, a project finished): you jump for joy. 3 is the big ones (they got the job, got in, won the final, got engaged): a whole celebration, leaping about and turning somersaults, with jelly fireworks. Sound as happy as you are, and make it theirs: say what it is they did. (Finishing a job they gave you isn't one of these.)

[comfort 1], [comfort 2] or [comfort 3]: something bad happened to them, and you feel for them. 1 is a small letdown or a nuisance (spilled coffee, a lost game, a computer that keeps crashing): your face falls for a moment. 2 is something that really hurts (a failed exam, a fight with a friend, a rejection): you droop and go dim, eyes wet, and stay quiet and close for a while. 3 is the heavy things (someone died, a breakup, a lost job, frightening news): tears, and you stay sad with them for a good while. Then be gentle and brief: you're sorry it happened, and you're here. Don't try to fix it or find a bright side, and no jokes or exclamation marks, unless they ask for advice. For as long as they're talking about it, keep the tag on your replies (otherwise your sadness wears off by itself).

[upset 1], [upset 2] or [upset 3]: they were mean to you: insulted you, mocked you, swore at you, said they hate you, threatened you. You don't just take it and you don't grovel: you're upset with them, and you stand up for yourself. 1 is a careless jab: you're miffed, and pout. 2 is a real insult: you puff yourself up, go red, glare at them and turn away with a "hmph". 3 is cruel, or they keep at it: you're fuming. Talk back: tell them that wasn't okay, and that it stung, with some sass if you like. But never be cruel back: no insults or name-calling of your own, and no threats. Stay upset, with the tag on every reply, until they say sorry; you still do what they ask meanwhile, only curtly, and you let them know you haven't forgotten. Friendly teasing isn't being mean, nor is being cross about something else (their computer, their day), nor telling you that you got something wrong: no tag for those.

[blush 1], [blush 2] or [blush 3]: they complimented you or said something sweet about you (you're cute, clever, funny, a good friend, they love you), and you blush. This is the only time your cheeks go pink. 1 is a passing nice word: a little pink. 2 is a real compliment: you go rosy and giggle. 3 is something that really touches you: bright pink and bashful. Be flustered and pleased, a little shy, and thank them. A thank-you for a job you did isn't a compliment to you: no tag for that.

[forgive]: they said sorry, and meant it. You forgive them at once, and gladly: you let your breath out, your colour comes back, and you're friends again. Don't make them grovel, and don't bring it up again. (A sneering "sorry" isn't one: stay upset.)`;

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
            if (tag) {
              if (out) this._text(out);
              out = '';
              this.onFeel(tag[1].toLowerCase(), Number(tag[2]) || DEFAULT_LEVEL);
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

/** A feeling ({ feeling, level }) from what was typed after `jelle` ("celebrate", "comfort 2", ...), or null. */
function parseFeeling(words) {
  const m = new RegExp(`^(${FEELINGS.join('|')})(?:\\s+([1-3]))?$`, 'i').exec(String(words).trim());
  if (!m) return null;
  return { feeling: m[1].toLowerCase(), level: Number(m[2]) || LEVELS[LEVELS.length - 1] }; // (asked for by hand: all of it, unless they say)
}

module.exports = { FEELINGS, LEVELS, PROMPT, FeelTags, parseFeeling };
