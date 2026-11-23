/*
 * Jell-E's feelings (desktop pet): it's happy for you when something good
 * has happened to you, it feels for you when something bad has, and it gets
 * upset with you when you're mean to it, until you say sorry.
 *
 * Claude says which, and how much, with a tag at the start of its reply
 * (desktop/feel.js): 'celebrate', 'comfort' or 'upset', from 1 (a little) to
 * 3 (a lot), or 'forgive'. js/main.js passes that in (start) and applies what
 * comes out every frame, the way it does for dancing (js/sim/dance.js): where
 * it is (`offset`, added to where it's heading), its shape (`warp`), how big
 * it is (`size`), its colour (`tint`), its face (`face`: js/sim/face.js), and
 * its squishes, splashes and cheers (`poke`, `splash`, `cheer`, `giggle`).
 *
 * Celebrating: it gasps, eyes wide and shining, crouches, and jumps for joy.
 * What it does is made of its dance moves (js/sim/dance.js), without the
 * music, at a beat of its own: a happy hop or two for a little win; big
 * jumps for something you worked for; and for the big ones a whole routine,
 * leaping from side to side and turning a somersault, a different one each
 * time. It changes colour as it lands, and at the top of its jumps it sets
 * off jelly fireworks: colourful droplets that fly out and fall (pack,
 * packTints: drawn with it, like its musical droplets). It ends on a
 * "ta-da!", stretched up tall, and stays bubbly for a while after (`glee`):
 * it glows a little, giggles, and can't help a hop now and then.
 * Already dancing to music, or busy with something, it keeps to that, and
 * celebrates with its face, a flash and the fireworks.
 *
 * Feeling for you: an "oh!" (eyes wide), then its face falls: worried
 * brows, drooping eyes, a little frown (`sad`). It sags and spreads, its
 * colour drains and its glow dims, its head tilts, and it comes a little
 * closer to your cursor. It looks down, and up at you. When it's something
 * that really hurts its eyes go wet (`shine`), and for the heavy things
 * tears well up, one eye and then the other, roll down its cheeks and melt
 * back in (`tears`), its lip trembling. Now and then it sighs: a breath in,
 * then it sinks, eyes closed.
 *
 * Upset with you: a start (eyes wide: "what?!"), then it bristles. Its brows
 * come down, its eyes narrow and glare at your cursor, its mouth sets in a
 * pout (`cross`), an anger mark throbs by its head (`mark`). It puffs
 * itself up (`size`), flushes from blue through purple to red, the more
 * upset the redder, and leans back from you; when it's really cross it
 * stamps, and fumes: little puffs of steam off the top of its head. Then
 * it sulks: it turns away with a "hmph!", eyes shut and nose in the air,
 * and looks back to glare at you. It backs off from your cursor when that
 * comes close, puffing up some more, and a click on it gets a huff. It
 * stays like that until you say sorry (or, after a good while, it simmers
 * down by itself). Forgiving you, it lets its breath out and deflates, its
 * colour comes back, it looks at you with soft eyes, and then it's glad
 * again: a little hop and a giggle.
 *
 * Excited (something fun is coming): a "squee!", scrunched up and
 * quivering, then it bounces on the spot, quick little hops, eyes big and
 * starry, mouth wide open, glowing; for the big ones it twirls too, and
 * twinkles fly off it. It can't keep still for a while after (`eager`): it
 * quivers, and every so often bounces again.
 *
 * Scared: "eek!", it jumps (`eek`), eyes wide and white with tiny pupils
 * (`fear`), mouth open; then it cowers, squashed down and smaller, pale,
 * trembling, a wobbly mouth, worried brows, a sweat drop by its head
 * (`sweat`), glancing about nervously, and it shies away from your cursor.
 * Terrified, it chatters, and dark lines come down over its forehead
 * (`gloom`). Your cursor rushing at it, or a click on it, makes it jump
 * again (`jumpy`).
 *
 * Disgusted: "ew!", it recoils from you with a shudder, one eye screwed up
 * and the other narrowed, a crooked grimace (`ick`), and goes green. More
 * grossed out, it sticks its tongue out ("bleh!": `tongue`); utterly, it
 * gags too, cheeks puffed. A click on it gets another shudder (`squeamish`).
 *
 * Evil (a secret: only when you ask it to play evil): it freezes and stares
 * at you, glitches, and turns into something out of a horror film, shaded
 * to look real rather than drawn: dark, wet, translucent flesh, red only
 * where light gets into it (its thin edges, membranes and strands inside
 * it), slimy and glistening all over, folded round its eyes and lips, only
 * its face caught in a dim light, grainy and flickering like old film. Its eyes sink into real hollows in the jelly,
 * black, glossy eyeballs bulging in them, with a white pupil that never
 * stops looking at you (it doesn't blink) and shrinks to a pinprick as you
 * come close (`pupil`). A grin spreads, far too wide (`grin`): a real
 * hollow, lips stretched back, corners up by its eyes, with real teeth
 * standing in it, long, crowded, pointed and uneven, red at the roots,
 * strings of slime between them (js/shaders/jelly.js: evilShape), slime
 * dripping off its lip. As it spreads it laughs, "heh... heh... heh... HA HA HA HA
 * HAAA", its jaw dropping and its body bobbing with each one, its head
 * going back: its own voice laughing (sounds/evil-laugh.mp3, corrupted like
 * its evil voice), its jaw and body going with how loud it is; but
 * not over its own words: talking, it waits till it has finished (and
 * after LAUGH_WAIT, it lets it go).
 * Dark drips ooze off the bottom of it. It breathes, heavily, its head
 * tilts slowly over and snaps back, it twitches and glitches (now and then
 * its old face flickers through), and it creeps up on your cursor. A click
 * on it and it lunges, jaw wide (`sinister`). Its speech bubble goes black, the
 * words blood red (js/main.js). It stays that way until it's told to stop
 * (or, after a good while, by itself); then it glitches back, shakes it
 * off and giggles: just kidding.
 *
 * Evil, asked to mock you, it puts its cute old self back on like a mask,
 * just to toy with you (`mask`): blue again, eyes big and shining, a fake
 * blush, its head tilted this way and that, giggling and hopping, its voice
 * sweet (not corrupted: js/main.js, `evilVoice`). Now and then the mask
 * slips, and its horror face flashes through for a moment (`_peek`). It's a
 * fake-out: part-way through what it says, it's evil again (Claude's
 * [evil], as it's heard: js/main.js): the mask comes off with a glitch, it
 * lunges at you and laughs, and mocks you for falling for it. (If it
 * doesn't, the mask comes off once it has finished talking.)
 *
 * Playing tic-tac-toe, you can cheat (desktop/games.js): it looks away,
 * head turned right round, whistling (lookAway). Mostly it looks back none
 * the wiser, or squints at the board a moment, "hmm?" (lookBack). But if it
 * turns round right as you do it (caught), it stops dead, its eyes on you,
 * the light going out of them (`dead`: no sparkle, just a pinprick of
 * white), and its sweet little smile starts to spread (`creep`): wider,
 * and wider, up toward its eyes, far too wide for its face, parting on
 * rows of little teeth, its head tilting slowly over, the colour draining
 * out of it. Then, with no warning, it's evil, all the way, at once
 * (snap): js/main.js has it in your face, huge, screaming, and once that's
 * over it laughs (cackle).
 *
 * Sad, upset, scared, disgusted or evil, it doesn't dance (`hush`), and a
 * click on it isn't a cheer (`soft`: sad, it leans into it; `guarded`:
 * upset, it huffs; and so on).
 *
 * A feeling doesn't switch off: it stays for a while (longer the bigger the
 * news), then wears off slowly, and it perks up with a little wobble once
 * it's itself again. And the latest one wins: good news cuts sadness short,
 * bad news a celebration.
 *
 * Everything here is in world units, in its dance's measure (js/main.js:
 * danceReach, roomToDance).
 */
(function (J) {
  'use strict';

  const { clamp, lerp, smooth, smoothstep, rand, approach, approachAngle } = J.math;
  const Dance = J.Dance;

  // What it does to celebrate, by how big the news is: a few routines each
  // (it picks one), a routine being dance moves, each with how many beats it
  // lasts and how big it is (of that level's size: config.feel.size).
  const ROUTINES = [
    [ // a little win: a happy hop or two
      [['bounce', 3, 1.5]],
      [['bounce', 2, 1.5], ['wiggle', 2, 1]],
      [['jump', 2, 0.6], ['shimmy', 2, 1]],
    ],
    [ // something you worked for: jumping for joy
      [['jump', 4, 0.95], ['wiggle', 2, 1]],
      [['jump', 2, 0.95], ['leap', 4, 0.75], ['shimmy', 2, 1]],
      [['jump', 2, 0.95], ['flip', 2, 0.9], ['wiggle', 2, 1]],
    ],
    [ // the big ones: a whole celebration
      [['jump', 2, 1], ['leap', 4, 1], ['flip', 2, 1], ['jump', 2, 1.1], ['shimmy', 2, 1]],
      [['jump', 2, 1], ['flip', 2, 1], ['leap', 4, 1], ['jump', 2, 1.1], ['wiggle', 2, 1]],
      [['jump', 4, 1], ['ring', 8, 0.8], ['flip', 2, 1], ['jump', 2, 1.1]],
    ],
  ];
  const HOP = [['bounce', 1, 1.4]];  // still bubbly afterwards: a little hop now and then
  const BLEND = 1;                   // beats: one move blends into the next over this many
  const PRE = [0.3, 0.5, 0.62];      // seconds of gasp and crouch before it jumps, by level
  const TADA = 1.3;                  // beats: the "ta-da!" at the end, stretched up tall...
  const OUTRO = 2.4;                 // ...and by this many beats after its last move, it's over
  const BURSTS = [1, 2, 9];          // how many times it sets off fireworks, at most...
  const BURST = [5, 7, 9];           // ...and how many droplets each time
  const SPLASH = [3, 6, 10];         // droplets it splashes as it jumps off
  const STAGE_RATE = 6;              // per second: how quickly it moves over to where there's room to celebrate...
  const STAGE_BACK = 2.5;            // ...and back afterwards
  const HOP_EVERY = [2.2, 4.6];      // seconds between its little hops afterwards
  // The colours it turns as it celebrates (and its fireworks' colours).
  const PARTY = ['#ffd23f', '#ff5d8f', '#7afcff', '#9dff8a', '#ff9f1c', '#c77dff'].map(Dance.tintOf);

  // Feeling for you
  const OH = 0.32;                   // seconds of "oh!" before its face falls (or, upset, hardens)
  const SIGH = 2.6;                  // seconds a sigh takes: a breath in (the first third), then it sinks, eyes closed
  const SIGH_EVERY = [5, 9];         // seconds between sighs
  const WELL = 0.9;                  // seconds a tear takes to well up...
  const ROLL = 1.5;                  // ...and to roll down its cheek
  const TEARS = 5;                   // tears it sheds for one piece of news, at most
  const TEAR_EVERY = [2.6, 5.5];     // seconds from one tear to the next (longer and longer)
  const NEAR_FROM = 0.45;            // it only comes closer to a cursor that's further away than this (it never crowds it)

  // Upset with you
  const HOT = { hue: 2.12, sat: 1.08, gain: 1.05 }; // the red it goes when it's as upset as it gets: this turn of its blue (less upset: on the way there, through purple and pink)
  const STAMP = [['bounce', 3, 0.9]];  // really cross: it stamps
  const STAMP_BEAT = 0.27;             // ...this many seconds a stamp
  const HMPH = [1.5, 2.3];             // seconds it turns away for, eyes shut, nose in the air...
  const GLARE = [2.6, 5];              // ...and glares at you for, in between
  const STEAM = PARTY.length;          // (its puffs of steam are droplets too, like its fireworks: this is their colour's number)
  const STEAM_TINT = { hue: 0, sat: 0.18, gain: 1.5 };
  const BACK_FROM = 0.7;               // it backs off from a cursor nearer than this
  const RELIEF = 1.3;                  // seconds, forgiving you, from letting its breath out to being glad again

  // Excited: its routines (bouncing, quickly), by how excited it is, the
  // seconds a beat of them takes, and its "squee!" before them
  const EAGER = [
    [['bounce', 4, 0.8]],
    [['bounce', 4, 1], ['shimmy', 2, 1], ['bounce', 4, 1]],
    [['bounce', 4, 1.2], ['twirl', 4, 0.9], ['jump', 2, 0.7], ['bounce', 4, 1.2]],
  ];
  const EAGER_BEAT = 0.27;
  const SQUEE = [0.22, 0.3, 0.36];
  const FIDGET = [['bounce', 3, 0.8]]; // still excited: a few quick hops now and then...
  const FIDGET_EVERY = [1.4, 3];       // ...this many seconds apart
  const TWINKLES = [0, 3, 6];          // times it throws off twinkles as it bounces, at most
  const SPARKLE = PARTY.length + 1;    // (its twinkles are droplets: this is their colour's number)
  const SPARKLE_TINT = { ...Dance.tintOf('#ffe680'), gain: 1.5 }; // (gold)

  // Scared
  const EEK = 0.42;                    // seconds its startled jump takes
  const DART_EVERY = [0.3, 0.85];      // seconds between its nervous glances about
  const RUSH = 1.4;                    // your cursor coming at it faster than this (world units a second) makes it jump

  // Disgusted
  const GREEN = Dance.tintOf('#8bd83a'); // the sickly green it turns...
  GREEN.hue = Math.atan2(Math.sin(GREEN.hue), Math.cos(GREEN.hue)); // (...the short way round: not by way of red)
  GREEN.sat *= 0.8; // (sickly: duller than it would be...)
  GREEN.gain *= 0.85; // (...and darker)
  const RECOIL = 0.5;                  // seconds of its first recoil
  const BLEH = 1.35;                   // seconds its tongue is out for...
  const BLEH_EVERY = [3.5, 6.5];       // ...and between one "bleh!" (or gag) and the next
  const GAG = 1;                       // seconds a gag takes

  // Evil
  const FREEZE = 0.45;                 // seconds it freezes and stares before it turns
  const UNTURN = 1.5;                  // seconds snapping out of it: a glitch, it shakes it off, a giggle
  const DEFEAT_FLIP = 0.12;            // beaten at its revenge: seconds till its grin's turned over into a frown...
  const DAZE = 9;                      // ...and, the evil gone out of it, seconds it's dazed, coming to (redeemed)
  // Turning back from evil after you've beaten it (redeemed: cleanse), seconds in: it holds, stunned;
  // its evil face melts away (faceOff); its colour comes back (colour); its cute face fades in, eyes
  // shut (faceOn); and it's done, coming to (end: then dazed).
  const CLEANSE = { faceOff: [0.7, 1.9], colour: [2.0, 3.9], faceOn: [4.0, 4.9], end: 5.1 };
  const GLITCH_EVERY = [1.6, 5];       // seconds between glitches...
  const GLITCH = [0.08, 0.24];         // ...and how long one lasts
  const TILT_EVERY = [2, 4.5];         // seconds between its head tilting over (or snapping back)
  const DRIP_EVERY = [0.7, 1.6];       // seconds between drips of ooze...
  const DRIP_LIFE = [1.4, 1.8];        // ...how long one lasts...
  const DRIP_HANG = 0.6;               // ...hanging on for this long before it falls...
  const DRIP_PULL = 0.35;              // ...this fast (world units a second, a second)...
  const DRIP_FALL = 0.28;              // ...so it gets no further down than about this
  const HEART = 1.15;                  // seconds a heartbeat takes
  const OOZE = PARTY.length + 2;       // (its drips are droplets too)

  // Caught cheating (desktop/games.js)
  const CREEP_FROM = 0.4;              // seconds it just stares at you, caught, before its grin starts to spread...
  const CREEP_SPAN = 1.85;             // ...and how long it takes to spread all the way (slowly at first)
  const TILT_OVER = 0.62;              // radians its head tilts over meanwhile
  const SUSPECT = 1.6;                 // seconds it squints at the board, looking back ("hmm?")
  const CAUGHT_MAX = 8;                // (if nothing more comes of it, it's itself again after this long)
  // ...its laugh as it turns, made up (js/ui/sfx.js: only if its recorded one can't be had): [when (seconds from its start), how loud, how long, the vowel]
  const LAUGH_AT = FREEZE + 0.85;      // (it starts as its grin spreads, or once it has finished talking...)
  const LAUGH_WAIT = 20;               // (...unless that's this many seconds later still: then it doesn't)
  const MOCK_HOLD = 1.2;               // mocking you: the mask comes off this long after it has finished talking...
  const MOCK_MAX = 15;                 // ...or after this long, whatever
  const PEEK_EVERY = [1.4, 3.2];       // seconds between its mask slipping...
  const PEEK = [0.06, 0.14];           // ...for this long
  const LAUGH_SPAN = 5;                // seconds its laugh (the recording of it: js/main.js) goes on for, about
  const LAUGH = [
    [0, 0.5, 0.17, 'e'], [0.45, 0.55, 0.17, 'e'], [0.85, 0.6, 0.17, 'e'],
    [1.25, 0.8, 0.14, 'a'], [1.43, 0.9, 0.14, 'a'], [1.61, 0.95, 0.14, 'a'], [1.79, 1, 0.14, 'a'], [1.97, 1, 0.14, 'a'], [2.17, 0.95, 0.42, 'a'],
  ];
  const OOZE_TINT = { hue: HOT.hue, sat: 1.2, gain: 0.45 };

  // How long each feeling lasts (config.feel): [stays that way, wears off over]
  const LASTS = {
    sad: ['hold', 'ease'], cross: ['grudge', 'cool'], fear: ['fright', 'calm'], ick: ['queasy', 'settle'], eager: ['eager', 'unwind'],
  };
  const MOODS = Object.keys(LASTS);

  const frac = (v) => v - Math.floor(v);

  class Feel {
    /** `cfg` is config.feel, `moves` config.dance (how big its moves are). */
    constructor(cfg, moves) {
      this.cfg = cfg;
      this.moves = moves;
      this.time = 0;

      // celebrating
      this.act = null;       // what it's doing: { level, moves, total, pre, t, ... } (see _routine), or null
      this.on = 0;           // 0..1: how much of its moves shows (it eases in and out)
      this.flash = 0;        // brightness of its last landing, fading
      this.colorIndex = 0;
      this.glee = 0;         // 0..1: still bubbly after celebrating
      this.gleeTime = 1;     // ...for this many seconds, from 1
      this.nextHop = 0;      // seconds until its next little hop
      this.stage = { x: 0, y: 0, fit: 1, toX: 0, toY: 0 }; // where it celebrates, from where it's sitting (and where that's heading: it moves over), and how much smaller for lack of room
      this.box = null;       // the box around all of a celebration, fireworks included ([x0, y0, x1, y1], world units: for its canvas), or null
      this._box = [0, 0, 0, 0];

      // how it feels about you just now: sad for you, or cross with you
      this.mood = null;      // { kind: 'sad' | 'cross', level, depth, hold, ease, t }, or null
      this.sad = 0;          // 0..1: how sad it is for you right now
      this.cross = 0;        // 0..1: how upset it is with you right now
      this.sigh = -1;        // seconds into a sigh (-1: it isn't)
      this.nextSigh = 0;
      this.tearsLeft = 0;
      this.nextTear = 0;
      this.tearSide = 0;     // which eye the next tear is from (0 left, 1 right)
      this.drops = [{ size: 0, roll: 0, t: -1 }, { size: 0, roll: 0, t: -1 }]; // the tear under each eye
      this.near = { x: 0, y: 0 }; // how far it has come toward your cursor (or backed off from it)
      this.side = 1;         // which side your cursor is on: it leans and tilts its head that way (or, cross, the other)
      this._sag = 0;         // how far it sags (of config.feel.droop): how sad it is, with its sighs
      this._bristle = 0;     // 0..1: bristling as its face hardens (it shakes)
      this._bristled = false; // ...which it has done, for this upset
      this._exhale = 0;      // 0..1: letting its breath out as it forgives you
      this._wasCross = 0;    // how upset it was when you said sorry
      this.huff = 0;         // a huff, fading: it puffs up some more for a moment
      this.hmph = -1;        // seconds left of turning away from you (-1: it's glaring at you)
      this.nextHmph = 0;
      this.steam = 0;        // puffs of steam still to come...
      this.nextSteam = 0;    // ...the next one in this many seconds
      this.guard = 0;        // 0..1: your cursor is close, and it doesn't like it
      this.relief = -1;      // seconds since it forgave you (-1: it hasn't just)

      // flattered: you said something nice about it, and it blushes
      this.flattered = 0;    // 0..1: how pink its cheeks are
      this.flatterT = 0;     // seconds it stays that pink...
      this.flatterDepth = 0; // ...and how pink that is
      this._shy = false;     // a bashful giggle to come, next frame

      // excited, scared, disgusted (moods too, like sad and cross)
      this.fear = 0;         // 0..1: how scared it is right now
      this.ick = 0;          // 0..1: how grossed out
      this.eager = 0;        // 0..1: how excited
      this.eek = -1;         // seconds into a startled jump (-1: it isn't)
      this._eekSize = 1;     // ...how big a one (1..3)
      this.dart = { x: 0, y: 0 }; // where it's glancing, scared
      this.nextDart = 0;
      this._cursor = null;   // where your cursor was last frame (is it rushing at it?)
      this._calmFor = 0;     // seconds before it can be made to jump again by your cursor
      this.shudder = 0;      // a shudder, fading
      this.bleh = -1;        // seconds into sticking its tongue out (-1: it isn't)
      this.tongue = 0;       // 0..1: how far out its tongue is
      this.gag = -1;         // seconds into a gag (-1: it isn't)
      this.nextBleh = 0;
      this._gags = 0;
      this._up = 0;          // excited: how high it is in its hop (0..1)
      this._squee = false;   // ...scrunched up before it starts
      this.nextFidget = 0;

      // evil (a secret)
      this.evil = 0;         // 0..1: how evil it looks
      this.evilT = -1;       // seconds since it turned (-1: it isn't evil)
      this.evilLeft = 0;     // seconds it stays evil unless it's told again
      this.unevil = -1;      // seconds since it snapped out of it (-1: it hasn't just)
      this.grin = 0;         // 0..1: how far its grin has spread
      this.pupil = 0;        // how big its (white) pupils are: 1 as usual, smaller as you come close
      this.glare = 0;        // 0..1: the glint in its eyes (as it comes to)
      this.jaw = 0;          // 0..1: how far its jaw is open (not talking)
      this.lunge = 0;        // a lunge at you, fading
      this.screamLeft = 0;   // seconds left of screaming in your face (a jumpscare: scream())
      this.drips = true;     // evil, do drips of ooze fall off it? (js/main.js)
      this.laughNow = false; // it starts laughing, this frame (js/main.js: the sound of it)
      this.laughFrom = -1;   // ...when it did (evilT), or -1
      this.defeatT = -1;     // seconds since you beat it at its revenge (-1: you haven't): shocked, scared, a frown
      this.frown = 0;        // its evil grin turned over (0 or 1)
      this.beaten = 'shock'; // ...and how it's taking it: 'shock' (scared, a frown), 'rage' (it won't let you go) or 'agony' ("Noooo!")
      this.dazeT = -1;       // seconds since it came to, the evil gone out of it (-1: it isn't dazed)
      this.dazeAfter = false; // (snapping out of it, it'll be dazed after: redeemed)
      this.cleanseT = -1;    // seconds into turning back from evil, slowly, having been beaten (-1: it isn't: redeemed)
      this.talking = false;  // is it talking (its voice, or its blips)? It doesn't laugh over itself
      this.ha = 0;           // 0..1: a "ha", right now (its jaw drops, it bobs)
      this.laughBack = 0;    // 0..1: its head back, laughing
      this.mockT = -1;       // seconds into mocking you, its cute old self on like a mask (-1: it isn't)
      this.mask = 0;         // 0..1: how much its cute mask is on
      this.mockQuiet = 0;    // seconds it hasn't been talking for, mocking you
      this.nextPeek = 0;     // seconds till its mask slips...
      this.peekLeft = 0;     // ...and how long it has slipped for
      this._peek = false;    // its mask has slipped, this frame: its horror face shows
      this.nextCute = 0;     // seconds till its next cutesy giggle and hop, mocking you
      this.shown = 0;        // how evil it looks, this frame (its mask off, or slipped)
      this.heart = 0;        // 0..1: its heartbeat, throbbing
      this.glitch = 0;       // 0..1: glitching, this frame
      this.glitchSeed = 0;   // ...which way
      this.glitchLeft = 0;   // seconds left of this glitch
      this.nextGlitch = 0;
      this._slip = false;    // its old face flickering through, this frame
      this._slips = false;   // ...in this glitch
      this.headTilt = 0;     // its head's tilt (radians), over to one side...
      this.tiltTo = 0;       // ...heading for this
      this.tiltRate = 1;     // ...this quickly (slowly, or snapping)
      this.nextTilt = 0;
      this.nextDrip = 0;
      this.stare = { x: 0, y: 0, side: 1 }; // the way to your cursor: it never takes its eyes off it
      this._sil = [0, 0, 0, 0];
      this._evilBox = false; // (its canvas is kept around it, and its drips)
      this._cackle = false;  // its laugh, asked for (cackle())

      // caught cheating (tic-tac-toe: desktop/games.js)
      this.awayLeft = 0;     // seconds it's still looking away (you pressed Cheat)...
      this.awaySide = 1;     // ...which way: -1 left, 1 right (away from the board)
      this.turnedAway = 0;   // 0..1: how far it has turned away (its body leans that way)
      this.suspectLeft = 0;  // seconds of squinting at the board, back from looking away ("hmm?")
      this.caughtT = -1;     // seconds since it caught you cheating (-1: it hasn't)
      this.caughtSide = 1;   // (which way its head tilts over)
      this.creep = 0;        // 0..1: its sweet little smile, spreading far too wide
      this.dead = 0;         // 0..1: the light gone out of its eyes

      // what comes out each frame (see the top)
      this.offset = { x: 0, y: 0 };
      this.warp = { sx: 1, sy: 1, lean: 0 };
      this.size = 1;         // how big it is, of its usual size (it puffs itself up)
      this.spin = 0;         // radians per second its body turns (a somersault, a twirl)
      this.tint = { hue: 0, sat: 1, gain: 1, glow: 1 };
      // (like the dance's face, plus: `act` how much of its face this takes
      // over, `sad`, `shine`, `tremble`, `tears`: the size of the tear under
      // each eye and how far down the cheek it is, `cross`, `mark`: its
      // anger mark, `glee`; `fear`, `sweat`, `gloom`, `ick`, `tongue`,
      // `star`: its starry eyes; and evil: `evil`, `grin`, `pupil`, `glare`,
      // and `tiltRate`, how quickly its head tilts (0: as usual))
      this.face = {
        act: 0, eyes: 1, calm: 0, joy: 0, squint: 0, blush: 0, lookX: 0, lookY: 0, look: 0, tilt: 0, roll: 0, mouth: 0, wide: 0, round: 0,
        sad: 0, shine: 0, tremble: 0, tears: [0, 0, 0, 0], cross: 0, mark: 0, glee: 0,
        fear: 0, sweat: 0, gloom: 0, ick: 0, tongue: 0, star: 0, evil: 0, grin: 0, pupil: 0, glare: 0, tiltRate: 0, creep: 0, dead: 0, hold: 0, frown: 0, show: 1,
      };
      // evil, its body: [how dark, glitching, which way, its heartbeat] (for the renderer)
      this.dark = [0, 0, 0, 0];
      this.jolt = { x: 0, y: 0 }; // a jump, a tremble, a shudder, a twitch: on top of where it's heading, this frame
      this._squash = 0;      // ...squashed (or, less than 0, stretched) by these, this frame
      this._lean = 0;        // ...and leant
      this.poke = 0;         // a squish to give its body this frame (0: none)
      this.splash = 0;       // droplets to throw this frame
      this.cheer = false;    // a cheer this frame
      this.giggle = false;   // a giggle this frame

      // its fireworks (and its steam): droplets with colours of their own
      const n = (this.max = cfg.sparks);
      this.sx = new Float32Array(n);
      this.sy = new Float32Array(n);
      this.svx = new Float32Array(n);
      this.svy = new Float32Array(n);
      this.sr = new Float32Array(n);
      this.sage = new Float32Array(n);
      this.slife = new Float32Array(n); // (0: none)
      this.scolor = new Uint8Array(n);
      this.sparkCount = 0;
      this._packed = [];

      this._a = Dance.newPose();
      this._b = Dance.newPose();
      this._z = { H: 0, S: 0, J: 0, R: 0, period: cfg.beat };
    }

    // ---- what's asked of it -----------------------------------------------------

    /**
     * Claude's reply says how it feels: `feeling` is 'celebrate', 'comfort',
     * 'upset', 'blush', 'excited', 'scared' or 'disgusted', with `level` 1
     * (a little) to 3 (a lot), or 'forgive'; or 'evil' (level 0: stop).
     */
    start(feeling, level) {
      if (feeling === 'evil') {
        if (Number(level) === 0) this._unevil();
        else this._evil();
        return;
      }
      if (feeling === 'mock') {
        if (this.evilT >= 0) this._mock(); // (only while it's evil)
        return;
      }
      if (this.evilT >= 0) this._unevil(); // (anything else, and it snaps out of it)
      this.awayLeft = this.suspectLeft = 0; // (and it isn't looking away any more)
      level = clamp(Math.round(Number(level) || 2), 1, 3);
      if (feeling === 'celebrate') this._celebrate(level);
      else if (feeling === 'comfort') this._moody('sad', level);
      else if (feeling === 'upset') this._moody('cross', level);
      else if (feeling === 'scared') this._moody('fear', level);
      else if (feeling === 'disgusted') this._moody('ick', level);
      else if (feeling === 'excited') this._excited(level);
      else if (feeling === 'forgive') this._forgive();
      else if (feeling === 'blush') this._blush(level);
    }

    /** You complimented it: it blushes (pinker and longer for a bigger compliment), with a bashful giggle. */
    _blush(level) {
      const c = this.cfg;
      this.flatterDepth = Math.max(c.blush[level - 1], this.flatterT > 0 ? this.flatterDepth : 0);
      this.flatterT = Math.max(this.flatterT, c.blushHold[level - 1]);
      this._shy = true;
    }

    /** Clicked while it's sad for you: a gentle one. It leans into it (and doesn't sigh for a bit). */
    touched() {
      this.nextSigh = Math.max(this.nextSigh, 3);
    }

    /** Clicked while it's upset with you: it huffs, and turns away. */
    prodded() {
      this.huff = 1;
      this.hmph = rand(HMPH[0], HMPH[1]);
      if (this.mood && this.mood.level >= 3) this.steam = Math.max(this.steam, 1);
    }

    /** Clicked while it's scared: it jumps out of its skin. */
    startled() {
      this._jump(Math.max(2, this.mood && this.mood.kind === 'fear' ? this.mood.level : 2));
    }

    /** Clicked while it's grossed out: a shudder, and it recoils. */
    shuddered() {
      this.shudder = 1;
    }

    /** Clicked while it's evil: it lunges at you, jaw wide, head snapping straight. */
    lunged() {
      this.lunge = 1;
      this.tiltTo = 0;
      this.tiltRate = 30;
      this.nextTilt = rand(1.5, 2.5);
      this.glitchLeft = Math.max(this.glitchLeft, 0.14);
      this._slips = false;
    }

    /**
     * Evil, in your face as it snaps (caught you cheating: desktop/games.js): for
     * `seconds` it screams at you, jaw as wide as it goes, shaking,
     * pupils pinpricks, glitching. (js/main.js draws it huge meanwhile.)
     */
    scream(seconds) {
      if (this.evilT < 0) return;
      this.screamLeft = seconds;
      this.lunged();
      this.glitchLeft = Math.max(this.glitchLeft, 0.2);
    }

    /** Is it too sad for you, too cross with you, scared, grossed out or evil, to dance? */
    get hush() {
      return this.sad > 0.3 || this.cross > 0.3 || this.fear > 0.3 || this.ick > 0.3 || this.evil > 0.2 || this.evilT >= 0 || this.caughtT >= 0;
    }

    /** Scared: a click on it (or your cursor rushing at it) makes it jump. */
    get jumpy() {
      return this.fear > 0.2;
    }

    /** Grossed out: a click on it gets a shudder. */
    get squeamish() {
      return this.ick > 0.2;
    }

    /** Evil: a click on it, and it lunges at you. */
    get sinister() {
      return this.evil > 0.5 && this.mask < 0.5;
    }

    /** Does it sound evil (its voice corrupted, its bubble black)? Not while it's mocking you with its cute old self. */
    get evilVoice() {
      return (this.evilT >= 0 || this.evil > 0.5) && this.mockT < 0 && this.mask < 0.5;
    }

    /** Sad for you: a click on it should be a gentle one. */
    get soft() {
      return this.sad > 0.2;
    }

    /** Upset with you: a click on it gets a huff. */
    get guarded() {
      return this.cross > 0.2;
    }

    /** Is it jumping about (so its speech bubble shouldn't jump with it)? */
    get jumping() {
      return this.on > 0.05;
    }

    /** Does any of it show (its shape, its colour)? */
    get shows() {
      return this.on > 1e-3 || this.sad > 1e-3 || this.cross > 1e-3 || this.glee > 1e-3 || this.flash > 0.01 ||
        this.fear > 1e-3 || this.ick > 1e-3 || this.eager > 1e-3 || this.evil > 1e-3 || this.evilT >= 0 || this.unevil >= 0 ||
        this.eek >= 0 || this.relief >= 0 || Math.abs(this.tint.hue) > 1e-3 || Math.abs(this.tint.sat - 1) > 1e-3 ||
        this.caughtT >= 0 || this.creep > 1e-3 || this.turnedAway > 1e-3;
    }

    /** Is something going on that should be drawn at the full frame rate? */
    get lively() {
      if (this.act || this.on > 1e-3 || this.sparkCount > 0 || this.flash > 0.01 || this.sigh >= 0) return true;
      if (this.drops[0].t >= 0 || this.drops[1].t >= 0) return true;
      if (this.huff > 0.02 || this.steam > 0 || this.relief >= 0 || this.guard > 0.02) return true;
      // (trembling, quivering, shuddering, glitching...)
      if (this.fear > 1e-3 || this.eager > 1e-3 || this.eek >= 0 || this.shudder > 0.02 || this.bleh >= 0 || this.gag >= 0) return true;
      if (this.evil > 1e-3 || this.evilT >= 0 || this.unevil >= 0) return true;
      if (this.caughtT >= 0 || this.creep > 1e-3 || this.awayLeft > 0 || this.suspectLeft > 0 || this.turnedAway > 1e-3) return true;
      return !!this.mood && this.mood.t < 2.5; // (its face falling, or hardening)
    }

    /** Moves its fireworks by (dx, dy) at once (onto another screen, with Jell-E). */
    shift(dx, dy) {
      for (let i = 0; i < this.max; i++) {
        this.sx[i] += dx;
        this.sy[i] += dy;
      }
    }

    _celebrate(level) {
      // Good news: no more sadness, or sulking (it's gone in a moment).
      this._clearMood();
      const a = this.act;
      if (a && a.level >= level && !a.hop) return; // (it's at it already)
      this.act = this._routine(ROUTINES[level - 1][Math.floor(Math.random() * 3)], level, PRE[level - 1]);
      this.glee = 0;
    }

    /**
     * Bad news ('sad': it feels for you), you were mean to it ('cross': it's
     * upset with you), something scary ('fear'), something gross ('ick'), or
     * something fun coming up ('eager').
     */
    _moody(kind, level) {
      const c = this.cfg;
      // No more celebrating.
      this.act = null;
      this.glee = 0;
      this.relief = -1;
      const was = this.mood && this.mood.kind === kind ? this.mood : null;
      if (!was) this._clearMood();
      const i = (was ? Math.max(level, was.level) : level) - 1;
      const feeling = this[kind];
      const [hold, ease] = LASTS[kind];
      // (already feeling it: no "oh!", it just goes on, or gets worse)
      this.mood = { kind, level: i + 1, depth: c.depth[i], t: was && feeling > 0.2 ? OH : 0, hold: c[hold][i], ease: c[ease][i] };
      if (kind === 'fear') {
        // "eek!" (not again if it's still jumpy, unless this is worse)
        if (!was || feeling < 0.3 || level > was.level) this._jump(i + 1);
        this.nextDart = rand(0.4, 0.7);
      } else if (kind === 'ick') {
        // "ew!": it recoils, with a shudder; more grossed out, a "bleh!" (or a gag) in a moment
        this.mood.t = 0;
        this.shudder = 1;
        this._gags = 0;
        this.nextBleh = i + 1 >= 2 ? 0.55 : Infinity;
      } else if (kind === 'eager') {
        this.mood.t = 0;
        this.nextFidget = rand(FIDGET_EVERY[0], FIDGET_EVERY[1]);
      } else if (kind === 'sad') {
        this.nextSigh = rand(3.5, 5.5);
        if (i + 1 >= 3) {
          this.tearsLeft = TEARS;
          this.nextTear = this.mood.t + rand(1.3, 1.8);
          this.tearSide = Math.random() < 0.5 ? 0 : 1;
        }
      } else {
        this.hmph = -1;
        this.nextHmph = rand(2.2, 3.2);
        this.steam = i + 1 >= 3 ? 3 : 0;
        this.nextSteam = OH + 0.35;
        this._bristled = false;
      }
    }

    /** You said sorry: it isn't upset with you any more. */
    _forgive() {
      const was = this.cross;
      if (this.mood && this.mood.kind === 'cross') this._clearMood();
      this.relief = 0;
      this._wasCross = was;
    }

    _clearMood() {
      this.mood = null;
      this.sigh = -1;
      this.tearsLeft = 0;
      this.hmph = -1;
      this.steam = 0;
      this.bleh = -1;
      this.gag = -1;
    }

    /** Something fun is coming: a "squee!", and it bounces on the spot (and can't keep still for a while). */
    _excited(level) {
      this._moody('eager', level);
      this.act = this._routine(EAGER[level - 1], level, SQUEE[level - 1], 'eager', EAGER_BEAT);
    }

    /** "Eek!": a startled jump (`size` 1..3). */
    _jump(size) {
      this.eek = 0;
      this._eekSize = size;
      this.poke = Math.max(this.poke, 0.25 + 0.12 * size);
      if (size >= 3) this.splash = Math.max(this.splash, 6); // (it jumps out of its skin)
      this._calmFor = 1.2;
    }

    // ---- cheating (tic-tac-toe: desktop/games.js) --------------------------------

    /** You pressed Cheat: it looks away for `seconds` (toward `side`: -1 left, 1 right), whistling. */
    lookAway(seconds, side = 1) {
      if (this.evilT >= 0 || this.caughtT >= 0) return;
      this.awayLeft = seconds;
      this.awaySide = side < 0 ? -1 : 1;
      this.suspectLeft = 0;
    }

    /** It looks back (`suspicious`: squinting at the board a moment, "hmm?"). */
    lookBack(suspicious = false) {
      if (this.awayLeft <= 0 && !suspicious) return;
      this.awayLeft = 0;
      this.suspectLeft = suspicious && this.caughtT < 0 && this.evilT < 0 ? SUSPECT : 0;
    }

    /** It turned round right as you did it: it stares at you, and grins (see the top). */
    caught() {
      if (this.evilT >= 0) return;
      this.caughtSide = this.awayLeft > 0 ? -this.awaySide : Math.random() < 0.5 ? -1 : 1;
      this.awayLeft = this.suspectLeft = 0;
      this._clearMood();
      this.act = null;
      this.glee = 0;
      this.relief = -1;
      this.caughtT = 0;
    }

    /**
     * ...and snaps: evil, all the way, at once (no freezing, no turning),
     * glitching, its head snapped over the other way. It doesn't laugh yet
     * (cackle()).
     */
    snap() {
      this.caughtT = -1;
      this.creep = this.dead = 0;
      this.awayLeft = this.suspectLeft = 0;
      this._evil();
      this.evilT = FREEZE + 3;            // (as if it had turned long ago: dark, grinning, its eyes alive)
      this.laughFrom = this.evilT - 60;   // (and laughed, long ago: it laughs when it's told to)
      this.glitchLeft = 0.3;
      this._slips = true;
      this.tiltTo = -this.caughtSide * 0.5;
      this.headTilt = this.tiltTo;
      this.tiltRate = 30;
      this.nextTilt = rand(1.5, 2.5);
      this.lunge = 1;
    }

    /**
     * Beaten at its revenge (desktop/revenge.js: you won): it can't believe
     * it. It recoils, shocked, then scared: its grin turns over into a
     * gaping frown, its pupils shrink to pinpricks, it trembles and shakes
     * its head, glitching more and more, its old self flickering through,
     * fighting its way back (redeemed).
     */
    defeated() {
      if (this.evilT < 0) return;
      this.defeatT = 0;
      this.beaten = 'shock';
      this.mockT = -1;
      this.screamLeft = 0;
      this.glitchLeft = 0.3;
      this._slips = false;
      this.lunge = 0;
      this.poke = Math.max(this.poke, 0.6);
    }

    /** Beaten, it won't have it ("No one leaves my game"): its grin's back, snarling, lunging at you, glitching. */
    rage() {
      if (this.evilT < 0 || this.defeatT < 0) return;
      this.beaten = 'rage';
      this.glitchLeft = 0.25;
      this.lunged();
    }

    /** ...and it can't hold on ("Noooo!"): screaming, its grin torn back into a gaping frown, shaking, glitching, its old self flickering through, for `seconds`. */
    agony(seconds = 1.6) {
      if (this.evilT < 0 || this.defeatT < 0) return;
      this.beaten = 'agony';
      this.defeatT = 0; // (its grin turns over again)
      this.screamLeft = seconds;
      this.poke = Math.max(this.poke, 0.8);
    }

    /**
     * ...and the evil's gone out of it. Not glitching back: it turns back,
     * slowly, fluidly (CLEANSE): stunned a moment, its evil face melts away
     * (eyes and teeth sinking back into the flesh), its hellish red flows
     * back to its own blue, and its cute face fades in, eyes shut; then it
     * comes to, dazed, looking about: what happened? (DAZE)
     */
    redeemed() {
      if (this.evilT < 0) return;
      this.evilT = -1;
      this.mockT = -1;
      this.peekLeft = 0;
      this.unevil = -1;
      this.glitchLeft = 0;
      this.screamLeft = 0;
      this.defeatT = -1;
      this.beaten = 'shock';
      this.lunge = 0;
      this.dazeAfter = false;
      for (let i = 0; i < this.max; i++) if (this.scolor[i] === OOZE) this.slife[i] = 0; // (its drips are gone with it)
      this.tiltTo = 0;
      this.tiltRate = 3;
      this.evil = 1; // (it comes back evil, stunned: then it turns, slowly)
      this.cleanseT = 0;
    }

    /** Evil: it laughs, now (its laugh's sound too: laughNow). */
    cackle() {
      if (this.evilT >= 0) this._cackle = true;
    }

    /** "Play evil": it turns (or, already evil, stays that way for longer). */
    _evil() {
      this.caughtT = -1;
      this.awayLeft = this.suspectLeft = 0;
      if (this.evilT < 0) {
        this._clearMood();
        this.act = null;
        this.glee = 0;
        this.relief = -1;
        this.flatterT = 0;
        this.evilT = 0;
        this.unevil = -1;
        this.nextGlitch = rand(GLITCH_EVERY[0], GLITCH_EVERY[1]);
        this.nextTilt = rand(1, 2);
        this.tiltTo = 0;
        this.nextDrip = 3;
        this.laughFrom = -1;
      }
      this.evilLeft = this.cfg.evil;
      if (this.mockT >= 0) this._unmask(false); // (done mocking you: evil again, laughing at you)
    }

    /** Evil, asked to mock you: its cute old self back on, like a mask. */
    _mock() {
      if (this.mockT < 0) {
        this.mockT = 0;
        this.nextPeek = rand(PEEK_EVERY[0] + 1, PEEK_EVERY[1] + 1);
        this.nextCute = rand(0.8, 1.6);
        this._shy = true; // (a giggle, next frame)
      }
      this.mockQuiet = 0;
      this.evilLeft = this.cfg.evil;
    }

    /**
     * The mask off, with a glitch: and it lunges at you, and laughs (its
     * laugh moves its body, as at the start). `laugh`: ask for the laugh too
     * (laughNow: if it wasn't asked for already, with what turned it).
     */
    _unmask(laugh = true) {
      this.mockT = -1;
      this.laughFrom = this.evilT;
      if (laugh) this.laughNow = true;
      this.peekLeft = 0;
      this.glitchLeft = 0.3;
      this._slips = false;
      this.lunge = 1;
      this.tiltTo = 0;
      this.tiltRate = 30;
      this.poke = Math.max(this.poke, 0.5);
    }

    /** Told to stop playing evil (or it's had enough): it snaps out of it. */
    _unevil() {
      if (this.evilT < 0) return;
      this.evilT = -1;
      this.mockT = -1;
      this.peekLeft = 0;
      this.unevil = 0;
      this.glitchLeft = 0;
      this.screamLeft = 0;
      this.defeatT = -1;
      this.frown = 0;
      this.dazeAfter = false;
      for (let i = 0; i < this.max; i++) if (this.scolor[i] === OOZE) this.slife[i] = 0; // (its drips are gone with it)
      this.tiltTo = 0;
      this.tiltRate = 20;
    }

    /**
     * A routine to do: `list` is its moves ([name, beats, size]), after
     * `pre` seconds of gasp and crouch. `kind`: 'party' (a celebration),
     * 'hop' (a little hop) or 'stamp'; `beat`: the seconds a beat takes.
     */
    _routine(list, level, pre, kind = 'party', beat = this.cfg.beat) {
      let start = 0;
      let side = Math.random() < 0.5 ? -1 : 1;
      let wide = 0, high = 0;
      const k = this.cfg.size[level - 1];
      const d = this.moves;
      const moves = list.map(([name, beats, size]) => {
        const m = { name, start, side, size, beats };
        const air = Dance.AIR[name];
        wide = Math.max(wide, (air ? air.wide * d.roam * size : 1.3 * d.sway) * k);
        high = Math.max(high, (air ? air.high * d.jump * size : 2 * d.hop * size) * k);
        start += beats;
        side = -side;
        return m;
      });
      if (kind === 'stamp') wide = 0;
      return {
        level, moves, total: start, pre, kind, hop: kind !== 'party', beat, t: 0, wide, high,
        lastWhole: -1, bursts: 0, burstKey: '', launched: false, done: false,
      };
    }

    // ---- every frame ------------------------------------------------------------

    /**
     * Moves on by `dt`. `free`: it may move around (it isn't using the
     * computer, or off somewhere); `dancing`: it's dancing to music, which
     * says where it goes; `room`: how far it can go from where it's
     * sitting, { left, right, down, up }; `reach`: how far its moves take it
     * of what's said here, and `scale` how much bigger it's drawn (zoomed
     * in: js/main.js); `at`: where it's sitting, `cr` the creature and
     * `cursor` where your cursor is ({ x, y }, world units); `talking`: it's
     * saying something (it doesn't laugh over itself); `level`: how loud its
     * voice is (0..1), and `voicedLaugh`: its laugh is its voice (the app
     * plays a recording: its jaw and body go with how loud that is, not LAUGH).
     */
    update(dt, { free = true, dancing = false, room, reach = 1, scale = 1, at, cr, cursor, talking = false, level = 0, voicedLaugh = false }) {
      this.time += dt;
      this.talking = talking;
      this.level = level;
      this.voicedLaugh = voicedLaugh;
      this.poke = 0;
      this.splash = 0;
      this.cheer = false;
      this.giggle = false;
      if (this._shy) {
        this._shy = false;
        this.giggle = true;
      }
      this.flash *= Math.exp(-dt / 0.16);
      this.huff *= Math.exp(-dt / 0.35);
      const move = free && !dancing; // (its own moves; otherwise its face, a flash and the fireworks)

      const pose = this._a;
      pose.x = pose.y = pose.squash = pose.lean = pose.lookX = pose.lookY = pose.tilt = pose.spin = pose.roll = 0;
      const f = this.face;
      f.act = 0;
      f.eyes = 1;
      f.calm = f.joy = f.squint = f.blush = f.lookX = f.lookY = f.look = f.tilt = f.roll = f.mouth = f.wide = f.round = 0;
      f.shine = f.tremble = f.mark = 0;
      f.sweat = f.gloom = f.tongue = f.evil = f.grin = f.pupil = f.glare = f.tiltRate = f.hold = f.frown = 0;
      f.show = 1;
      this.jolt.x = this.jolt.y = 0;
      this._squash = this._lean = 0;

      this._bubbly(dt, move);
      this._moodOn(dt, cr, cursor, at, reach, move, scale);
      this._evilOn(dt, cr, cursor, move);
      this._caughtOn(dt, cr, cursor);
      const a = this.act;
      if (a) this._perform(dt, a, pose, move, cr, scale);
      this.on = approach(this.on, a && move && !a.done ? 1 : 0, a && !a.done ? 14 : 5, dt);

      // ---- what comes out
      const c = this.moves;
      const on = this.on;
      const sad = this.sad;
      const cross = this.cross;
      const fear = this.fear;
      const ick = this.ick;
      const eager = this.eager;
      const evil = this.shown; // (evil as it looks: not while its cute mask is on)
      this._stage(dt, a && move ? a : null, room);
      const k = on * this.stage.fit;
      // (bristling: it shakes)
      const shake = 0.005 * this._bristle * Math.sin(this.time * 70) * (move ? 1 : 0);
      this.offset.x = (pose.x * k + this.stage.x) + this.near.x + shake + (move ? this.jolt.x : 0);
      this.offset.y = (pose.y * k + this.stage.y) + this.near.y + (move ? this.jolt.y : 0);
      if (room) {
        // (never further than there's room for)
        if (room.left + room.right > 0) this.offset.x = clamp(this.offset.x, -room.left, room.right);
        if (room.down + room.up > 0) this.offset.y = clamp(this.offset.y, -room.down, room.up);
      }
      this.spin = pose.spin * on;
      const squash = clamp(pose.squash * on + (move ? this._squash : 0), -1.6, 2.2);
      // sad, it sags; cross, it draws itself up; forgiving you, it lets its breath out;
      // scared, it cowers; evil, it looms
      const stand = (1 - this.cfg.droop * this._sag) * (1 + 0.05 * cross) * (1 - 0.07 * this._exhale) * (1 - 0.08 * fear) * (1 + 0.07 * evil);
      this.warp.sy = (1 - c.squash * squash) * stand;
      this.warp.sx = 1 / this.warp.sy;
      this.warp.lean = c.lean * clamp(pose.lean, -1.2, 1.2) * on +
        (0.09 * sad - (0.07 + 0.07 * this.guard) * cross - (0.08 + 0.06 * this.guard) * fear - 0.1 * ick) * this.side +
        0.1 * evil * this.stare.side + 0.09 * this.turnedAway * this.awaySide + (move ? this._lean : 0);
      const lvl = this.mood ? this.mood.level : 1;
      const breath = evil * (0.075 + 0.025 * Math.sin(this.time * 1.7) + 0.015 * this.heart);
      this.size = (1 + this.cfg.puff * cross * (1 + 0.35 * this.huff + 0.3 * this.guard)) *
        (1 - this.cfg.cower * fear * (0.4 + 0.2 * lvl)) * (1 + 0.04 * eager) * (1 + breath) * (1 + 0.08 * this.creep);

      this._colour(dt, a, move);

      // its face: caught you cheating (or looking away so you can), celebrating, evil, forgiving you, or how it feels about you
      if (this.caughtT >= 0) {
        this._caughtFace(f);
      } else if (this.awayLeft > 0 && this.evilT < 0) {
        this._awayFace(f);
      } else if (this.suspectLeft > 0 && this.evilT < 0) {
        this._suspectFace(f);
      } else if (a && a.kind === 'party' && !a.done) {
        if (move) {
          f.look = 0.8 * Math.max(on, a.t < a.pre ? 1 : 0);
          f.lookX = clamp(pose.lookX, -1, 1);
          f.lookY = clamp(f.lookY + pose.lookY, -1, 1);
          f.tilt = pose.tilt * on;
          f.roll = pose.roll * on;
        }
      } else if (this.cleanseT >= 0) {
        this._cleanseFace(f);
      } else if (this.dazeT >= 0 && this.evilT < 0 && this.unevil < 0) {
        this._dazeFace(f);
      } else if (this.mask > 0.5 && !this._peek) {
        this._mockFace(f);
      } else if (this.evil > 1e-3 || this.evilT >= 0 || this.unevil >= 0) {
        this._evilFace(f);
      } else if (this.relief >= 0) {
        this._reliefFace(f);
      } else {
        const kind = this.mood ? this.mood.kind : this._strongest();
        if (kind === 'cross') this._crossFace(f, cross);
        else if (kind === 'fear') this._fearFace(f, fear);
        else if (kind === 'ick') this._ickFace(f, ick);
        else if (kind === 'eager') this._eagerFace(f, eager, a && a.kind === 'eager' ? a : null);
        else if (kind === 'sad') this._sadFace(f, sad);
      }
      // (dancing to music, or busy: its face stays as it is, and cheers)
      if (a && a.kind === 'party' && !move) f.act = 0;
      f.sad = sad;
      f.cross = cross;
      f.glee = this.glee;
      f.fear = fear;
      f.ick = ick;
      f.star = a && a.kind === 'eager' && this._squee ? 0 : eager; // (scrunched up, its eyes are shut)
      f.tongue = this.tongue;
      f.creep = this.creep;
      f.dead = this.dead;
      // evil, its body: how dark, glitching, which way, its heartbeat
      const d = this.dark;
      d[0] = evil;
      d[1] = this.glitch;
      d[2] = this.glitchSeed;
      d[3] = this.heart;
      // its blush: only when you've complimented it (in quickly, out slowly)
      this.flatterT = Math.max(0, this.flatterT - dt);
      const pink = this.flatterT > 0 ? this.flatterDepth : 0;
      this.flattered = approach(this.flattered, pink, pink > this.flattered ? 4 : 0.6, dt);
      f.blush = Math.max(this.flattered, this._peek ? 0 : 0.75 * this.mask); // (mocking you: a fake blush)
      const [left, right] = this.drops;
      f.tears[0] = left.size;
      f.tears[1] = left.roll;
      f.tears[2] = right.size;
      f.tears[3] = right.roll;

      this._sparks(dt);
      this._keep(a && move ? a : null, at, reach, scale);
    }

    // ---- celebrating ------------------------------------------------------------

    /** A celebration (or a little hop, or stamping), `dt` further on: where its moves put it (`pose`), its face, and what happens on the way. */
    _perform(dt, a, pose, move, cr, scale) {
      const c = this.cfg;
      const d = this.moves;
      const f = this.face;
      const level = a.level;
      const big = a.kind === 'party';
      const stamp = a.kind === 'stamp';
      a.t += dt;
      const beat = (a.t - a.pre) / a.beat;

      if (!a.launched && big) {
        // "oh!!": a gasp, eyes wide and shining, then a crouch, shivering, eyes squeezed shut
        const u = clamp(a.t / a.pre, 0, 1);
        const gasp = 1 - smoothstep(0.4, 0.62, u);
        const crouch = smoothstep(0.45, 1, u);
        f.act = 1;
        f.eyes = crouch > 0.5 ? 0 : 1;
        f.shine = gasp;
        f.mouth = 0.34 * gasp;
        f.round = 0.9;
        f.wide = -0.3;
        f.lookY = 0.25 * gasp - 0.3 * crouch;
        if (move) {
          pose.squash = -0.45 * gasp * (1 - crouch) + 1.4 * crouch;
          pose.y = 0.6 * d.hop * gasp * (1 - crouch) - 0.4 * d.hop * crouch;
          pose.x = 0.007 * crouch * Math.sin(this.time * 75);
        }
        if (beat < 0) {
          if (move) this.on = Math.max(this.on, smoothstep(0, 0.3, u)); // (the gasp and the crouch show at once)
          return;
        }
      }
      this._squee = false;
      if (!a.launched && a.kind === 'eager' && a.pre > 0) {
        // "squee!": scrunched up, eyes squeezed happy, quivering (its face: _eagerFace)
        const u = clamp(a.t / a.pre, 0, 1);
        this._squee = beat < 0;
        if (move) {
          pose.squash = 0.9 * smoothstep(0, 0.6, u);
          pose.x = 0.004 * Math.sin(this.time * 90);
        }
        if (beat < 0) {
          if (move) this.on = Math.max(this.on, smoothstep(0, 0.3, u));
          return;
        }
      }
      if (!a.launched) {
        // off it goes
        a.launched = true;
        if (big) {
          this.cheer = true;
          this.poke = 0.3 + 0.1 * level;
          this.splash = SPLASH[level - 1];
          this.flash = 1.3;
          this.colorIndex = Math.floor(Math.random() * PARTY.length);
        } else if (!stamp) {
          this.giggle = true;
        }
      }
      const last = a.moves[a.moves.length - 1];
      const whole = Math.floor(beat);

      if (!move && big) {
        // Dancing already, or busy: its face, a flash and the fireworks, about as often as it'd jump.
        if (whole > a.lastWhole) {
          a.lastWhole = whole;
          if (whole % 2 === 0 && whole > 0 && whole < a.total) {
            this.flash = Math.max(this.flash, 0.8);
            this.cheer = true;
          }
        }
        if (beat < a.total && frac(beat / 2) > 0.3) this._burst(a, `d:${Math.floor(beat / 2)}`, cr, scale);
      }

      if (beat < a.total) {
        // the move it's on (blending in from the one before)
        let i = 0;
        while (i < a.moves.length - 1 && beat >= a.moves[i + 1].start) i++;
        const m = a.moves[i];
        const z = this._z;
        const size = c.size[level - 1];
        z.H = d.hop * size;
        z.S = d.sway * size;
        z.J = d.jump * size;
        z.R = d.roam * size;
        z.period = a.beat;
        const ahead = beat + d.lead / a.beat; // (its jelly trails where it's heading: js/sim/dance.js)
        Dance.pose(m, beat, ahead, z, pose);
        const blend = smooth(clamp((beat - m.start) / BLEND, 0, 1));
        if (i > 0 && blend < 1) Dance.mixPose(Dance.pose(a.moves[i - 1], beat, ahead, z, this._b), pose, blend);
        if (stamp) pose.squash *= 1.5; // (down hard)

        const air = Dance.AIR[m.name];
        const lands = air ? air.lands : 1;
        const into = beat - m.start;
        if (move && whole > a.lastWhole) {
          a.lastWhole = whole;
          const n = whole - m.start;
          if (whole > 0 && n % lands === 0) {
            // it lands: a squish, a new colour, and a splash for the big jumps
            const hard = air && lands > 1 ? 1 : 0.4;
            this.poke = Math.max(this.poke, stamp ? 0.3 : (big ? 0.24 : 0.14) * hard * m.size);
            this.flash = Math.max(this.flash, big ? 0.5 + 0.4 * hard : 0);
            if (big) this.colorIndex = (this.colorIndex + 1) % PARTY.length;
            if (big && hard === 1 && level >= 2) this.splash = Math.max(this.splash, 3);
            if (stamp) this.huff = Math.max(this.huff, 0.7);
          }
        }
        // fireworks at the top of a jump
        if (move && big && (air ? lands > 1 : m.name === 'bounce') && frac(into / lands) > (air ? 0.5 : 0.55)) {
          this._burst(a, `${i}:${Math.floor(into / lands)}`, cr, scale);
        }
        if (a.kind === 'eager') {
          // excited: how high it is in its hop (for its face), and twinkles off the top of some
          this._up = z.H > 0 ? clamp(pose.y / (2 * z.H), 0, 1) : 0;
          if (move && m.name === 'bounce' && whole % 2 === 1 && frac(into) > 0.55) this._twinkle(a, `${i}:${whole}`, cr, scale);
        }
        if (big) {
          const up = z.J > 0 ? clamp(pose.y / z.J, 0, 1) : 0;
          f.act = 1;
          f.eyes = m.name === 'flip' && up > 0.25 ? 1 : 0; // (happy ^ ^ eyes; wide open, going head over heels)
          f.shine = f.eyes;
          f.joy = 1;
          f.mouth = 0.5 + 0.3 * up;
          f.wide = 0.6;
        }
        return;
      }

      // "Ta-da!": it lands its last move and stretches up tall, beaming. Then it's over.
      const u = beat - a.total;
      if (whole > a.lastWhole) {
        a.lastWhole = whole;
        if (whole === a.total && move) {
          this.poke = Math.max(this.poke, stamp ? 0.3 : big ? 0.3 : 0.14);
          if (big) {
            this.cheer = true;
            this.flash = Math.max(this.flash, 1.1);
            if (level >= 2) this.splash = Math.max(this.splash, 4);
          }
        }
      }
      if (big) {
        const tada = Math.sin(Math.PI * clamp(u / TADA, 0, 1));
        if (move) {
          Dance.pose(last, a.total, a.total, this._z, pose); // (where its last move left it: on the ground)
          pose.squash = pose.squash * Math.exp(-4 * u) * (1 - tada) - 0.75 * tada;
          pose.y = 0;
          pose.x *= 1 - smoothstep(0, 0.6, u);
          pose.lean = pose.tilt = pose.spin = pose.roll = 0;
        }
        if (level >= 3 && u > 0.35) this._burst(a, 'tada', cr, scale);
        f.act = u < TADA + 0.5 ? 1 : 0;
        f.eyes = 0;
        f.joy = 1;
        f.mouth = 0.75 * (1 - smoothstep(TADA * 0.6, TADA + 0.4, u));
        f.wide = 0.6;
        f.lookY = 0.3 * tada;
      }
      if (u >= (big ? TADA * 0.75 : 0)) a.done = true; // (it eases back to itself)
      if (u >= (big ? OUTRO : 0.8)) {
        this.act = null;
        if (big) {
          // still bubbly for a while
          this.glee = 1;
          this.gleeTime = c.glow[level - 1];
          this.nextHop = rand(1.4, 2.4);
        }
      }
    }

    /** Still bubbly after celebrating: that fades, and meanwhile a little hop and a giggle now and then. */
    _bubbly(dt, move) {
      if (this.glee <= 0) return;
      this.glee = Math.max(0, this.glee - dt / this.gleeTime);
      if (this.act || this.glee < 0.3 || this.relief >= 0) return;
      this.nextHop -= dt;
      if (this.nextHop > 0) return;
      this.nextHop = rand(HOP_EVERY[0], HOP_EVERY[1]) / (0.5 + 0.5 * this.glee);
      if (move) this.act = this._routine(HOP, 1, 0, 'hop');
      else this.giggle = true;
    }

    /**
     * Where it celebrates (`stage`): moved over from where it's sitting, so
     * that routine `a`'s moves fit in the `room` there is (in from the edge
     * of the screen, down from the top), and made smaller if even that's
     * not enough.
     */
    _stage(dt, a, room) {
      const st = this.stage;
      let x = 0, y = 0, fit = 1;
      if (a && room && !a.done) {
        const wide = a.wide;
        const high = a.high;
        const lo = wide - room.left, hi = room.right - wide;
        if (lo > hi) {
          x = (lo + hi) / 2;
          fit = Math.min(fit, Math.max(room.left + room.right, 0) / (2 * wide + 1e-6));
        } else {
          x = clamp(0, lo, hi);
        }
        if (high > room.up + room.down) fit = Math.min(fit, Math.max(room.up + room.down, 0) / (high + 1e-6));
        y = clamp(0, -room.down, room.up - high * fit);
      }
      const rate = a && !a.done ? STAGE_RATE : STAGE_BACK;
      st.toX = x;
      st.toY = y;
      st.x = approach(st.x, x, rate, dt);
      st.y = approach(st.y, y, rate, dt);
      st.fit = approach(st.fit, clamp(fit, 0, 1), fit < st.fit ? 12 : STAGE_BACK, dt);
    }

    /**
     * Its colour: celebrating, the colour of the moment, flashing as it
     * lands; sad, drained and dim; cross, flushed toward red, and seething.
     */
    _colour(dt, a, move) {
      const T = this.tint;
      const party = a && a.kind === 'party' && a.launched && move ? this.on : 0; // (from when it jumps off; dancing to music, it keeps the music's colours)
      const to = PARTY[this.colorIndex % PARTY.length];
      const flash = Math.min(this.flash, 1);
      const white = clamp(this.flash - 1, 0, 0.4) * 2; // (jumping off, it flashes nearly white)
      const sad = this.sad;
      const cross = this.cross;
      const fear = this.fear;
      const ick = this.ick;
      const eager = this.eager;
      const dim = this.cfg.dim;
      // (cross, toward red; grossed out, toward a sickly green; scared, it goes pale)
      const hue = party > 0.5 ? to.hue : (ick > cross ? GREEN.hue * ick : HOT.hue * cross) + 0.05 * sad;
      T.hue = approachAngle(T.hue, hue, party > 0.5 ? 11 : cross > 0 || ick > 0 ? 6 : 3.5, dt);
      T.sat = approach(T.sat, lerp(1, to.sat * (1 - 0.6 * white), party) * (1 - dim * sad) * lerp(1, HOT.sat * 1.1, cross) *
        (1 - 0.6 * fear) * lerp(1, GREEN.sat, ick) * (1 + 0.25 * eager), 10, dt);
      T.gain = lerp(1, to.gain, party) * (1 + 0.35 * flash + 0.25 * white) * (1 - 0.5 * dim * sad) * (1 + 0.12 * cross * this.huff) *
        (1 + 0.15 * fear) * lerp(1, GREEN.gain, ick) * (1 + 0.1 * eager);
      // (seething: its glow throbs; excited, it pulses)
      const seethe = cross * (0.45 + 0.25 * Math.sin(this.time * 5.5) + 0.6 * this.huff);
      const thrill = eager * (0.4 + 0.2 * Math.sin(this.time * 9));
      T.glow = (lerp(1, 1.35, party) + 1.1 * flash + 0.3 * this.glee + seethe + thrill) * (1 - 0.65 * sad) * (1 - 0.45 * fear);
      // (caught you cheating: the colour drains out of it, and its glow dies, as it grins)
      if (this.creep > 0) {
        T.sat *= 1 - 0.5 * this.creep;
        T.gain *= 1 - 0.3 * this.creep;
        T.glow *= 1 - 0.85 * this.creep;
      }
    }

    // ---- its fireworks ----------------------------------------------------------

    /** A free slot for a droplet, or -1 if they're all out. */
    _slot() {
      for (let s = 0; s < this.max; s++) if (this.slife[s] === 0) return s;
      return -1;
    }

    /** Sets off fireworks from the middle of creature `cr`, once for each `key` (a jump of routine `a`). */
    _burst(a, key, cr, scale) {
      if (a.burstKey === key) return;
      a.burstKey = key;
      if (a.bursts >= BURSTS[a.level - 1] || !cr) return;
      a.bursts++;
      const c = this.cfg;
      // (zoomed in, they're drawn that much bigger and fly that much further: fewer, slower)
      const count = Math.max(2, Math.round(BURST[a.level - 1] / scale));
      const turn = rand(0, Math.PI * 2);
      const j = cr.count >> 1;
      for (let n = 0; n < count; n++) {
        const i = this._slot();
        if (i < 0) return;
        // all around, more of them upward
        const angle = turn + ((n + rand(-0.3, 0.3)) / count) * Math.PI * 2;
        const speed = (c.sparkSpeed * rand(0.55, 1.1)) / Math.sqrt(scale);
        this.sx[i] = cr.cx;
        this.sy[i] = cr.cy;
        this.svx[i] = Math.cos(angle) * speed + cr.vx[j] * 0.25;
        this.svy[i] = Math.sin(angle) * speed * 0.85 + 0.3 * speed + cr.vy[j] * 0.25;
        this.sr[i] = c.sparkSize * rand(0.7, 1.25);
        this.sage[i] = 0;
        this.slife[i] = rand(0.95, 1.5);
        this.scolor[i] = Math.floor(Math.random() * PARTY.length);
      }
      this.flash = Math.max(this.flash, 0.9);
    }

    /** Fuming: a puff of steam off the top of creature `cr`'s head, to both sides. */
    _puff(cr, scale) {
      if (!cr) return;
      const top = cr.radius[cr.count >> 1] * 0.8;
      for (const side of [-1, 1]) {
        for (let n = 0; n < 3; n++) {
          const i = this._slot();
          if (i < 0) return;
          const speed = rand(0.4, 0.62) / Math.sqrt(scale);
          this.sx[i] = cr.cx + side * top * 0.5;
          this.sy[i] = cr.cy + top * 0.7;
          this.svx[i] = side * speed * rand(0.45, 0.95);
          this.svy[i] = speed * rand(0.8, 1.1);
          this.sr[i] = this.cfg.sparkSize * rand(0.6, 0.95);
          this.sage[i] = 0;
          this.slife[i] = rand(0.7, 1.0);
          this.scolor[i] = STEAM;
        }
      }
      this.huff = Math.max(this.huff, 0.8);
    }

    /** Excited: a few twinkles thrown up off creature `cr`, once for each `key` (a hop of routine `a`). */
    _twinkle(a, key, cr, scale) {
      if (a.burstKey === key) return;
      a.burstKey = key;
      if (a.bursts >= TWINKLES[a.level - 1] || !cr) return;
      a.bursts++;
      const r = cr.radius[cr.count >> 1];
      for (let n = 0; n < 3; n++) {
        const i = this._slot();
        if (i < 0) return;
        const angle = rand(0.25, Math.PI - 0.25); // (up, and out to the sides)
        const speed = rand(0.3, 0.5) / Math.sqrt(scale);
        this.sx[i] = cr.cx + Math.cos(angle) * r * 0.6;
        this.sy[i] = cr.cy + Math.sin(angle) * r * 0.6;
        this.svx[i] = Math.cos(angle) * speed;
        this.svy[i] = Math.sin(angle) * speed;
        this.sr[i] = this.cfg.sparkSize * rand(0.45, 0.7);
        this.sage[i] = 0;
        this.slife[i] = rand(0.5, 0.8);
        this.scolor[i] = SPARKLE;
      }
    }

    /** Evil: a drip of ooze, oozing out of the bottom of creature `cr` (it hangs there a moment, then falls). */
    _drip(cr) {
      const i = this._slot();
      if (i < 0 || !cr) return;
      const r = cr.radius[cr.count >> 1];
      const bottom = cr.silhouetteBounds(this._sil)[1];
      this.sx[i] = cr.cx + rand(-0.5, 0.5) * r;
      this.sy[i] = bottom + 0.35 * r;
      this.svx[i] = 0;
      this.svy[i] = 0;
      this.sr[i] = this.cfg.sparkSize * rand(0.8, 1.15);
      this.sage[i] = 0;
      this.slife[i] = rand(DRIP_LIFE[0], DRIP_LIFE[1]);
      this.scolor[i] = OOZE;
    }

    _sparks(dt) {
      const drag = Math.exp(-2.4 * dt);
      let count = 0;
      for (let i = 0; i < this.max; i++) {
        if (this.slife[i] === 0) continue;
        this.sage[i] += dt;
        if (this.sage[i] >= this.slife[i]) {
          this.slife[i] = 0;
          continue;
        }
        const kind = this.scolor[i];
        if (kind === OOZE) {
          // (it hangs on, sagging, then lets go and falls)
          this.svy[i] = this.sage[i] < DRIP_HANG ? -0.025 : this.svy[i] - DRIP_PULL * dt;
          this.sy[i] += this.svy[i] * dt;
          count++;
          continue;
        }
        this.svy[i] += (kind === STEAM ? 0.12 : kind === SPARKLE ? -0.25 : -0.55) * dt; // (fireworks fall; steam rises; twinkles float)
        this.svx[i] *= drag;
        this.svy[i] *= drag;
        this.sx[i] += this.svx[i] * dt;
        this.sy[i] += this.svy[i] * dt;
        count++;
      }
      this.sparkCount = count;
    }

    /**
     * Writes its fireworks into `out` as vec4s (x, y, radius, blend radius),
     * from slot `k` on and stopping before slot `limit`. Returns the next
     * free slot.
     */
    pack(out, k = 0, limit = Infinity) {
      this._packed.length = 0;
      for (let i = 0; i < this.max && k < limit; i++) {
        if (this.slife[i] === 0) continue;
        const u = this.sage[i] / this.slife[i];
        const grow = this.scolor[i] === OOZE ? 0.5 : 0.08; // (a drip swells as it oozes out)
        const r = this.sr[i] * Math.min(1, this.sage[i] / grow) * (1 - smoothstep(0.55, 1, u));
        if (r < 0.0015) continue;
        out[k * 4] = this.sx[i];
        out[k * 4 + 1] = this.sy[i];
        out[k * 4 + 2] = r;
        out[k * 4 + 3] = clamp(r * 2.2, 0.012, 0.04); // (a gooey strand as it leaves, then it's on its own)
        this._packed.push(i);
        k++;
      }
      return k;
    }

    /** Writes the colours of the fireworks pack() just wrote into `out`, as vec4s (turn of hue, saturation, brightness, glow), from slot `k` on. */
    packTints(out, k = 0) {
      for (const i of this._packed) {
        const kind = this.scolor[i];
        const steam = kind === STEAM;
        const t = steam ? STEAM_TINT : kind === SPARKLE ? SPARKLE_TINT : kind === OOZE ? OOZE_TINT : PARTY[kind];
        out[k * 4] = t.hue;
        out[k * 4 + 1] = t.sat;
        out[k * 4 + 2] = t.gain * (steam || kind === OOZE ? 1 : 1.2);
        out[k * 4 + 3] = steam ? 1.2 : kind === OOZE ? 0.5 : kind === SPARKLE ? 3 : 2.4;
        k++;
      }
      return k;
    }

    /**
     * The box its canvas should cover for the whole of celebration `a`
     * (`box`), around where it's sitting (`at`): where its moves take it, and
     * its fireworks. So the canvas is made once, as it gasps, not over and
     * over as it jumps and the fireworks fly (each new one is a stutter).
     */
    _keep(a, at, reach, scale) {
      if (at && (this.evilT >= 0 || (this._evilBox && this.sparkCount > 0))) {
        // evil: around where it's sitting, as far as it creeps up on you, and down as far as its drips fall
        const b = this._box;
        const side = 0.3 + this.cfg.creep * reach;
        b[0] = at.x - side;
        b[2] = at.x + side;
        b[1] = at.y - 0.3 - DRIP_FALL;
        b[3] = at.y + side;
        this.box = b;
        this._evilBox = true;
        return;
      }
      if (this._evilBox) this.box = null;
      this._evilBox = false;
      const party = a && a.kind === 'party';
      if (!at || !(party || (this.box && this.sparkCount > 0))) {
        this.box = null;
        return;
      }
      if (!party) return; // (over, but for the last of the fireworks: as it was)
      const far = (0.4 * this.cfg.sparkSpeed) / 0.75 / Math.sqrt(scale) + this.cfg.sparkSize * 1.3 + 0.12; // (as far as its fireworks fly, with their glow)
      const body = 0.3; // (from its middle to its edge, with its glow and shadow, and a bit: its jelly overshoots)
      if (a.done) return; // (its last move is done: as it was, while it goes back)
      // (around where it celebrates, even while it's still on its way over there)
      const x = at.x + this.stage.toX * reach;
      const y = at.y + this.stage.toY * reach;
      const b = this._box;
      // (...and where it's sitting, which it sets off from and comes back to)
      const from = Math.min(x, at.x), to = Math.max(x, at.x);
      b[0] = from - a.wide * reach - Math.max(far, body);
      b[2] = to + a.wide * reach + Math.max(far, body);
      b[1] = Math.min(y, at.y) - body - 0.1;
      b[3] = Math.max(y, at.y) + a.high * reach + Math.max(far + 0.1, body);
      this.box = b;
    }

    // ---- sad for you, or upset with you -------------------------------------------

    /**
     * How it feels about you, `dt` further on: sad for you, or cross with
     * you, for a while, and then that wears off (`sad`, `cross`). With what
     * goes with each: its sighs and tears, its huffs, stamping and steam,
     * and how far it has come toward your `cursor`, or backed off from it
     * (`near`).
     */
    _moodOn(dt, cr, cursor, at, reach, move, scale) {
      const m = this.mood;
      let want = 0;
      if (m) {
        m.t += dt;
        // (sad or cross, its feeling shows after an "oh!"; the rest at once)
        const oh = m.kind === 'sad' || m.kind === 'cross' ? OH : 0;
        const late = m.t - oh - m.hold;
        want = m.t < oh ? 0 : late < 0 ? m.depth : m.depth * Math.max(0, 1 - late / m.ease);
        if (late > m.ease) {
          // itself again: it perks up
          this._clearMood();
          this.poke = Math.max(this.poke, 0.22);
        }
      }
      const kind = this.mood ? this.mood.kind : null;
      const fresh = MOODS.every((k) => this[k] === 0);
      for (const k of MOODS) this[k] = this._ease(this[k], kind === k ? want : 0, dt);
      const sad = this.sad;
      const cross = this.cross;
      const fear = this.fear;
      // Which side your cursor is on (it leans toward it, or back from it).
      if (cursor && cr && fresh && kind) this.side = cursor.x < cr.cx ? -1 : 1;

      this._sag = sad;
      this._bristle = 0;
      if (m && m.t < OH && (m.kind === 'sad' || m.kind === 'cross')) {
        const start = Math.sin((Math.PI * m.t) / OH);
        this._sag = -0.3 * start; // ("oh!": it starts up)
      }
      this._sighs(dt, sad);
      this._tears(dt, sad);
      this._sulk(dt, cross, cr, cursor, move, scale);
      this._forgiving(dt, move);
      this._cower(dt, fear, cr, cursor, move);
      this._queasy(dt, this.ick, move);
      this._fidget(dt, this.eager, move);

      // A little closer to you when it's sad for you: toward your cursor, if
      // that's a way off. Cross with you, it backs off from a cursor that's
      // close; scared, from your cursor at all, more the closer it is. Evil,
      // it creeps up on it.
      let nx = 0, ny = 0;
      if (move && cursor && at && reach > 0) {
        const dx = cursor.x - at.x, dy = cursor.y - at.y;
        const far = Math.hypot(dx, dy);
        let go = 0;
        if (kind === 'sad' && m.level >= 2) go = (this.cfg.near * (m.level - 1) / 2) * sad * smoothstep(NEAR_FROM, NEAR_FROM + 0.3, far);
        if (cross > 0) go = -this.cfg.near * cross * this.guard;
        if (fear > 0) go = -this.cfg.near * fear * (0.35 + 0.65 * this.guard);
        if (this.evil > 0) go = this.cfg.creep * this.evil * smoothstep(0.2, 0.45, far);
        if (far > 1e-3) {
          nx = ((dx / far) * go) / reach;
          ny = ((dy / far) * go * 0.5) / reach; // (mostly sideways: it's sitting down)
        }
      }
      const rate = this.evil > 0 ? 0.5 : cross > 0 || fear > 0 ? 3 : 1.6; // (evil, it creeps)
      this.near.x = approach(this.near.x, nx, rate, dt);
      this.near.y = approach(this.near.y, ny, rate, dt);
    }

    /**
     * Scared: its startled jump (`eek`), then trembling, glancing about
     * (`dart`), and jumping again at your cursor rushing at it.
     */
    _cower(dt, fear, cr, cursor, move) {
      if (this.eek >= 0) {
        this.eek += dt;
        const u = this.eek / EEK;
        if (u >= 1) {
          this.eek = -1;
          this.poke = Math.max(this.poke, 0.2); // (down it comes)
        } else {
          const size = 0.45 + 0.275 * (this._eekSize - 1);
          this.jolt.y += this.cfg.eek * size * 4 * u * (1 - u);
          this._squash -= 1.1 * size * Math.sin(Math.PI * u); // (stretched tall in the air)
        }
      }
      this._calmFor = Math.max(0, this._calmFor - dt);
      const m = this.mood && this.mood.kind === 'fear' ? this.mood : null;
      // (your cursor rushing at it: it jumps)
      if (cursor && cr) {
        const was = this._cursor;
        if (was && m && fear > 0.3 && this.eek < 0 && this._calmFor === 0 && dt > 0) {
          const speed = Math.hypot(cursor.x - was.x, cursor.y - was.y) / dt;
          const far = Math.hypot(cursor.x - cr.cx, cursor.y - cr.cy);
          const coming = (was.x - cursor.x) * (cursor.x - cr.cx) + (was.y - cursor.y) * (cursor.y - cr.cy) > 0;
          if (speed > RUSH && far < BACK_FROM && coming) this._jump(m.level);
        }
        if (!this._cursor) this._cursor = { x: 0, y: 0 };
        this._cursor.x = cursor.x;
        this._cursor.y = cursor.y;
      }
      if (fear < 1e-3) return;
      // trembling (terrified: shaking)
      const level = m ? m.level : 1;
      const amp = this.cfg.shiver * fear * (0.5 + 0.35 * (level - 1));
      this.jolt.x += amp * (0.65 * Math.sin(this.time * 57) + 0.35 * Math.sin(this.time * 89 + 1.3));
      this.jolt.y += 0.3 * amp * Math.sin(this.time * 71 + 0.4);
      this._squash += 0.55 * fear * (0.5 + 0.25 * (level - 1)); // (cowering)
      // glancing about: this way, that way, at you
      this.nextDart -= dt;
      if (this.nextDart <= 0) {
        this.nextDart = rand(DART_EVERY[0], DART_EVERY[1]);
        const r = Math.random();
        this.dart.x = r < 0.3 ? 0 : (this.dart.x > 0 ? -1 : 1) * rand(0.55, 0.95);
        this.dart.y = r < 0.3 ? 0 : rand(-0.35, 0.4);
      }
    }

    /**
     * Grossed out: its shudders, its "bleh!" (tongue out) and, utterly
     * grossed out, its gags (cheeks puffed, heaving).
     */
    _queasy(dt, ick, move) {
      this.shudder *= Math.exp(-dt / 0.3);
      if (this.shudder > 0.01) {
        this.jolt.x += 0.007 * this.shudder * Math.sin(this.time * 52);
        this._lean -= 0.35 * this.shudder * this.side; // (recoiling from you)
      }
      const m = this.mood && this.mood.kind === 'ick' ? this.mood : null;
      if (m && m.t < RECOIL) this._lean -= 0.12 * Math.sin((Math.PI * m.t) / RECOIL) * this.side;
      // "bleh!": its tongue out, and a shake of the head
      this.tongue = 0;
      if (this.bleh >= 0) {
        this.bleh += dt;
        const u = this.bleh / BLEH;
        this.tongue = smoothstep(0, 0.1, u) * (1 - smoothstep(0.78, 1, u));
        this._lean += 0.06 * this.tongue * Math.sin(this.time * 26);
        if (u >= 1) this.bleh = -1;
      }
      // a gag: a heave (it rises), then it puffs out its cheeks and squashes down, then a shudder
      if (this.gag >= 0) {
        this.gag += dt;
        const u = this.gag / GAG;
        this._squash += u < 0.3 ? -0.7 * Math.sin((Math.PI * u) / 0.3) : 1.4 * Math.sin((Math.PI * (u - 0.3)) / 0.7);
        if (u >= 1) {
          this.gag = -1;
          this.shudder = 1;
        }
      }
      if (!m || ick < 0.4 || this.bleh >= 0 || this.gag >= 0) return;
      this.nextBleh -= dt;
      if (this.nextBleh > 0) return;
      this.nextBleh = rand(BLEH_EVERY[0], BLEH_EVERY[1]);
      if (m.level >= 3 && this._gags++ % 2 === 0) {
        this.gag = 0;
        this.poke = Math.max(this.poke, 0.2);
      } else {
        this.bleh = 0;
      }
    }

    /** Excited: it quivers, and every so often it can't help bouncing again. */
    _fidget(dt, eager, move) {
      if (eager < 1e-3) return;
      this.jolt.x += 0.0025 * eager * Math.sin(this.time * 75);
      const m = this.mood && this.mood.kind === 'eager' ? this.mood : null;
      if (!m || this.act || eager < 0.35) return;
      this.nextFidget -= dt;
      if (this.nextFidget > 0) return;
      this.nextFidget = rand(FIDGET_EVERY[0], FIDGET_EVERY[1]) / (0.5 + 0.5 * eager);
      if (move) this.act = this._routine(FIDGET, m.level, 0, 'eager', EAGER_BEAT);
      else this.giggle = true;
    }

    /**
     * Evil, `dt` further on: turning (it freezes, glitches, goes dark, its
     * grin spreads), its heartbeat, glitches and twitches,
     * its head tilting over and snapping back, its jaw, its drips, its
     * stare; or, snapping out of it, glitching back to itself.
     */
    _evilOn(dt, cr, cursor, move) {
      this.glitch = 0;
      this._slip = false;
      this.laughNow = false;
      this.ha = this.laughBack = 0;
      if (this.evilT >= 0) {
        this.evilT += dt;
        this.evilLeft -= dt;
        if (this.evilLeft <= 0) this._unevil(); // (it's had enough)
      }
      // turning back from evil, slowly (redeemed): stunned, still; its colour flowing back (_cleanseFace: its faces)
      if (this.cleanseT >= 0) {
        this.cleanseT += dt;
        const c = this.cleanseT;
        this.evil = 1 - smoothstep(CLEANSE.colour[0], CLEANSE.colour[1], c);
        this.shown = this.evil;
        this.jaw = approach(this.jaw, 0.1, 2.5, dt);
        this.pupil = approach(this.pupil || 0.5, 0.65, 2, dt);
        this.headTilt = approach(this.headTilt, 0, 3, dt);
        this.glare = approach(this.glare, 0, 2, dt);
        this.jolt.y += 0.002 * Math.sin(this.time * 2.2) * (1 - smoothstep(0, CLEANSE.end, c)); // (a slow breath, settling)
        if (c >= CLEANSE.end) {
          this.cleanseT = -1;
          this.evil = this.shown = 0;
          this.frown = this.grin = this.jaw = 0;
          this.dazeT = 0; // (and it comes to: _dazeFace)
        }
        return;
      }
      // come to, the evil gone out of it (redeemed): woozy at first
      if (this.dazeT >= 0) {
        this.dazeT += dt;
        this.jolt.x += 0.005 * Math.sin(this.time * 2.4) * Math.exp(-this.dazeT / 2.5);
        if (this.dazeT > DAZE) this.dazeT = -1;
      }
      const on = this.evilT >= 0;
      let back = -1;
      if (this.unevil >= 0) {
        back = this.unevil;
        this.unevil += dt;
        // shaking it off, then "just kidding!": a giggle and a hop
        if (back < 0.95 && this.unevil >= 0.95 && this.dazeAfter) {
          // (beaten: no giggle. It comes to, dazed: _dazeFace)
          this.dazeAfter = false;
          this.dazeT = 0;
          this.poke = Math.max(this.poke, 0.3);
        } else if (back < 0.95 && this.unevil >= 0.95) {
          this.giggle = true;
          if (move && !this.act) this.act = this._routine(HOP, 1, 0, 'hop');
          this.glee = Math.max(this.glee, 0.5);
          this.gleeTime = 6;
          this.nextHop = rand(2, 3.5);
        }
        if (back > 0.3 && back < 0.95) this.jolt.x += 0.008 * Math.sin(this.time * 55) * (1 - smoothstep(0.6, 0.95, back));
        if (this.unevil >= UNTURN) this.unevil = -1;
      }
      if (!on && this.evil === 0 && this.unevil < 0) {
        this.grin = this.pupil = this.glare = this.jaw = this.lunge = this.headTilt = 0;
        this._cackle = false;
        return;
      }
      const t = this.evilT;
      if (on && this._cackle) {
        // (told to laugh, now: caught you cheating, once it has screamed in your face)
        this._cackle = false;
        this.laughFrom = t;
        this.laughNow = true;
      }
      // how evil it looks: it goes dark as it turns, and back in a flash
      this.evil = on ? smoothstep(FREEZE, FREEZE + 1, t) : approach(this.evil, 0, 6, dt);
      if (!on && this.evil < 2e-3) this.evil = 0;
      this.grin = on ? smoothstep(FREEZE + 0.8, FREEZE + 2.6, t) : this.grin * Math.exp(-dt / 0.1);
      // beaten: its grin shrinks, turns over, and opens into a gaping frown
      if (on && this.defeatT >= 0) {
        this.defeatT += dt;
        const k = this.defeatT;
        if (this.beaten === 'rage') {
          // (its grin's back, wide)
          this.frown = 0;
          this.grin = 1;
        } else {
          this.frown = k > DEFEAT_FLIP ? 1 : 0;
          this.grin = k < DEFEAT_FLIP ? 0.15 : Math.min(0.62, 0.15 + (k - DEFEAT_FLIP) * 3);
        }
      } else this.frown = 0;
      // its heartbeat: lub-dub
      const ph = frac(this.time / HEART);
      const beat = (x) => Math.exp(-(x * x) / 0.0025);
      this.heart = beat(ph) + beat(ph - 1) + 0.6 * beat(ph - 0.2);
      this.glare = on ? smoothstep(FREEZE + 0.5, FREEZE + 1.1, t) * (0.8 + 0.25 * this.heart) : this.glare * Math.exp(-dt / 0.08);

      // its laugh, as it turns: a "ha" drops its jaw, and it bobs (and shakes) with it
      if (on) {
        if (this.laughFrom === -1 && t >= LAUGH_AT && t < LAUGH_AT + LAUGH_WAIT && !this.talking) { // (-1: not yet; snapped, it "laughed long ago": snap())
          this.laughFrom = t;
          this.laughNow = true;
        }
        const lt = this.laughFrom >= 0 ? t - this.laughFrom : -1;
        if (this.voicedLaugh) {
          // (its own voice laughing: each "ha" as loud as it is)
          if (lt >= 0 && lt < LAUGH_SPAN) this.ha = clamp(this.level * 1.6, 0, 1);
          this.laughBack = smoothstep(0.3, 0.8, lt) * (1 - smoothstep(LAUGH_SPAN - 1, LAUGH_SPAN, lt));
        } else {
          for (const [at, loud, len] of LAUGH) {
            const u = (lt - at) / len;
            if (u > 0 && u < 1) this.ha = Math.max(this.ha, loud * Math.sin(Math.PI * u));
          }
          this.laughBack = smoothstep(1.0, 1.4, lt) * (1 - smoothstep(2.4, 3.0, lt));
        }
        this._squash += 0.7 * this.ha;
        this.jolt.y += 0.004 * this.ha * Math.sin(this.time * 45);
        this._lean -= 0.05 * this.laughBack * this.stare.side;
      }

      // glitching: all through its turning, as it snaps out of it, and now and then
      if (on && t > FREEZE && t < FREEZE + 0.8) {
        this.glitch = rand(0.5, 1);
        this._slip = Math.random() < 0.35; // (its faces flicker)
      } else if (back >= 0 && back < 0.3) {
        this.glitch = rand(0.6, 1);
        this._slip = Math.random() < 0.5;
      } else if (on && this.defeatT >= 0) {
        // beaten: glitching more and more, its old self flickering through, fighting its way back
        const fight = this.beaten === 'agony' ? 1 : this.beaten === 'rage' ? 0.15 : smoothstep(1, 4.5, this.defeatT);
        if (this.defeatT < DEFEAT_FLIP + 0.1 || this.glitchLeft > 0 || Math.random() < 0.03 + 0.3 * fight) {
          this.glitchLeft = Math.max(this.glitchLeft - dt, 0);
          this.glitch = rand(0.4, 1);
          this._slip = Math.random() < (this.beaten === 'rage' ? 0.05 : 0.25 + 0.45 * fight);
        }
      } else if (on && this.evil > 0.9 && (this.mockT < 0 || this.glitchLeft > 0)) {
        if (this.glitchLeft > 0) {
          this.glitchLeft -= dt;
          this.glitch = rand(0.4, 1);
          this._slip = this._slips && Math.random() < 0.7;
        } else {
          this.nextGlitch -= dt;
          if (this.nextGlitch <= 0) {
            this.nextGlitch = rand(GLITCH_EVERY[0], GLITCH_EVERY[1]);
            this.glitchLeft = rand(GLITCH[0], GLITCH[1]);
            this._slips = Math.random() < 0.35; // (now and then its old face flickers through)
            this.poke = Math.max(this.poke, 0.12);
          }
        }
      }
      // mocking you: its cute old self on like a mask (glitching into it), slipping now and then, off once it's said its piece
      this._peek = false;
      if (on && this.mockT >= 0) {
        this.mockT += dt;
        this.mockQuiet = this.talking ? 0 : this.mockQuiet + dt;
        this.mask = approach(this.mask, this.mockT > 0.25 ? 1 : 0, 10, dt);
        if (this.mockT < 0.25) {
          this.glitch = rand(0.5, 1);
          this._slip = Math.random() < 0.5;
        }
        if (this.peekLeft > 0) {
          this.peekLeft -= dt;
          this._peek = true;
          this.glitch = Math.max(this.glitch, rand(0.3, 0.7));
        } else if (this.mask > 0.9) {
          this.nextPeek -= dt;
          if (this.nextPeek <= 0) {
            this.nextPeek = rand(PEEK_EVERY[0], PEEK_EVERY[1]);
            this.peekLeft = rand(PEEK[0], PEEK[1]);
          }
        }
        // (cutesy: a giggle and a little hop now and then)
        this.nextCute -= dt;
        if (this.nextCute <= 0 && this.mask > 0.9) {
          this.nextCute = rand(1.6, 3);
          this.giggle = true;
          if (move && !this.act) this.act = this._routine(HOP, 1, 0, 'hop');
        }
        if ((this.mockT > 3 && this.mockQuiet > MOCK_HOLD) || this.mockT > MOCK_MAX) this._unmask(true); // (it didn't turn back by itself: now, with a laugh)
      } else {
        this.mask = approach(this.mask, 0, 14, dt);
        if (this.mask < 1e-3) this.mask = 0;
      }
      this.shown = this.evil * (this._peek ? 1 : 1 - this.mask);

      if (this.glitch > 0) {
        this.glitchSeed = Math.random();
        this.jolt.x += rand(-1, 1) * 0.012 * this.glitch; // (twitching)
        this.jolt.y += rand(-1, 1) * 0.004 * this.glitch;
      }

      // its head: tilting slowly over to one side, then snapping back (or over)
      if (on && t > FREEZE + 1) {
        this.nextTilt -= dt;
        if (this.nextTilt <= 0) {
          this.nextTilt = rand(TILT_EVERY[0], TILT_EVERY[1]);
          const snap = Math.random() < 0.5;
          this.tiltTo = Math.abs(this.tiltTo) > 0.2 && Math.random() < 0.5 ? 0 : (Math.random() < 0.5 ? -1 : 1) * rand(0.35, 0.6);
          this.tiltRate = snap ? 30 : 1.1;
          if (snap) this.glitchLeft = Math.max(this.glitchLeft, 0.06);
        }
      }
      this.headTilt = approach(this.headTilt, on ? this.tiltTo : 0, on ? this.tiltRate : 12, dt);
      if (on && this.defeatT >= 0) {
        // beaten: shaking its head, no, no, no
        const shake = this.beaten === 'agony' ? 0.2 * Math.sin(this.time * 24) : this.beaten === 'rage' ? 0.05 * Math.sin(this.time * 9) : 0.09 * Math.sin(this.time * 15);
        this.headTilt = shake * (0.4 + 0.6 * smoothstep(0, 0.6, this.defeatT));
        this.tiltRate = 30;
      }

      // the way to your cursor: it never takes its eyes off it
      if (cursor && cr) {
        const dx = cursor.x - cr.cx, dy = cursor.y - cr.cy;
        const far = Math.hypot(dx, dy);
        const k = Math.min(1, far / 0.25) / Math.max(far, 1e-4);
        this.stare.x = clamp(dx * k, -1, 1);
        this.stare.y = clamp(dy * k, -1, 1) * 0.8;
        if (Math.abs(dx) > 0.02) this.stare.side = dx < 0 ? -1 : 1;
        // its jaw: it opens a little as your cursor comes close, and wide when it lunges at you
        this.lunge *= Math.exp(-dt / 0.45);
        const close = smoothstep(0.35, 0.12, far);
        // (screaming in your face: jaw wide, shaking, glitching)
        const scream = on && this.screamLeft > 0 ? 1 : 0;
        if (this.screamLeft > 0) {
          this.screamLeft -= dt;
          this.lunge = Math.max(this.lunge, scream);
          this.jolt.x += rand(-1, 1) * 0.006 * scream;
          this.jolt.y += rand(-1, 1) * 0.006 * scream;
          if (Math.random() < 0.25) this.glitch = Math.max(this.glitch, rand(0.3, 0.9) * scream);
        }
        this.jaw = approach(this.jaw, on ? Math.max(0.12 * close, 0.6 * this.lunge, 0.9 * scream) : 0, scream ? 30 : 9, dt);
        // its pupils: slowly pulsing, shrinking to pinpricks as your cursor comes close, or as it lunges
        const want = (1 + 0.1 * Math.sin(this.time * 1.3)) * (1 - 0.5 * close) * (1 - 0.45 * this.lunge) * (1 - 0.3 * scream);
        this.pupil = approach(this.pupil || want, want, 5, dt);
        if (on && this.lunge > 0.05) this.jolt.x += 0.03 * this.lunge * this.stare.side; // (at you)
      }

      // beaten: its jaw hanging open, quivering, pupils pinpricks, trembling; it recoils from you at first
      if (on && this.defeatT >= 0) {
        const k = this.defeatT;
        if (this.beaten === 'rage') {
          // snarling at you, jaw working, lunging (the lunges: lunged())
          this.jaw = approach(this.jaw, Math.max(0.25 + 0.15 * Math.sin(this.time * 7), 0.85 * this.lunge), 16, dt);
          this.pupil = approach(this.pupil, 0.6, 8, dt);
          this.jolt.x += rand(-1, 1) * 0.003 + 0.035 * this.lunge * this.stare.side;
          this.jolt.y += rand(-1, 1) * 0.002;
        } else {
          // shocked, scared: its jaw hanging open, quivering, pupils pinpricks, trembling, recoiling from you at first.
          // In agony: screaming, jaw as wide as it goes, shaking hard
          const agony = this.beaten === 'agony';
          this.lunge = 0;
          this.jaw = approach(this.jaw, agony ? 0.95 + 0.05 * Math.sin(this.time * 30) : 0.55 + 0.08 * Math.sin(this.time * 11), agony ? 30 : 14, dt);
          this.pupil = approach(this.pupil, agony ? 0.18 : 0.28, 10, dt);
          const tremble = agony ? 0.014 : 0.005;
          this.jolt.x += rand(-1, 1) * tremble - (!agony && k < 0.35 ? 0.05 * this.stare.side * (1 - k / 0.35) : 0);
          this.jolt.y += rand(-1, 1) * tremble * 0.7;
        }
      }

      // its drips (not while it looms over its revenge game, drawn big: js/main.js. They cost the GPU a lot, drawn that big)
      if (on && this.evil > 0.8 && this.mask < 0.5 && this.drips) {
        this.nextDrip -= dt;
        if (this.nextDrip <= 0) {
          this.nextDrip = rand(DRIP_EVERY[0], DRIP_EVERY[1]);
          this._drip(cr);
        }
      }
    }

    /** A feeling (0..1) on its way to `want`: up quickly, down slowly, and gone in a moment once it's over. */
    _ease(v, want, dt) {
      v = approach(v, want, want > v ? 4.5 : this.mood ? 2.5 : 3.2, dt);
      return v < 1e-3 && want === 0 ? 0 : v;
    }

    /** Sad: now and then a sigh, a breath in, then it sinks, eyes closed. */
    _sighs(dt, sad) {
      if (this.sigh >= 0) {
        this.sigh += dt;
        const u = this.sigh / SIGH;
        const breath = u < 0.33 ? -0.35 * Math.sin((Math.PI * u) / 0.33) : 0.3 * Math.sin((Math.PI * (u - 0.33)) / 0.67);
        this._sag += breath * sad;
        if (u >= 1) this.sigh = -1;
      } else if (this.mood && sad > 0.45 && this.drops[0].t < 0 && this.drops[1].t < 0) {
        this.nextSigh -= dt;
        if (this.nextSigh <= 0) {
          this.sigh = 0;
          this.nextSigh = rand(SIGH_EVERY[0], SIGH_EVERY[1]);
        }
      }
    }

    /** Very sad: tears. One wells up under an eye, rolls down the cheek and melts back in. */
    _tears(dt, sad) {
      const m = this.mood;
      if (m && this.tearsLeft > 0 && sad > 0.7 && m.t >= this.nextTear) {
        const drop = this.drops[this.tearSide];
        if (drop.t < 0) {
          drop.t = 0;
          this.tearsLeft--;
          this.tearSide = 1 - this.tearSide;
          const shed = TEARS - this.tearsLeft;
          this.nextTear = m.t + rand(TEAR_EVERY[0], TEAR_EVERY[1]) * (0.6 + 0.5 * shed);
        }
      }
      for (const drop of this.drops) {
        if (drop.t < 0) continue;
        drop.t += dt;
        drop.size = smooth(clamp(drop.t / WELL, 0, 1));
        const r = clamp((drop.t - WELL) / ROLL, 0, 1);
        drop.roll = r * r * (3 - 2 * r);
        if (drop.t >= WELL + ROLL || sad < 0.25) {
          drop.t = -1;
          drop.size = drop.roll = 0;
        }
      }
    }

    /**
     * Cross: it bristles as its face hardens (and, really cross, stamps and
     * fumes), then sulks, turning away with a "hmph!" and back to glare, and
     * minds your `cursor` coming close.
     */
    _sulk(dt, cross, cr, cursor, move, scale) {
      const m = this.mood && this.mood.kind === 'cross' ? this.mood : null;
      // (your cursor close to it: it doesn't like that)
      let close = 0;
      const wary = Math.max(cross, this.fear); // (cross, or scared)
      if (wary > 0 && cursor && cr) close = smoothstep(BACK_FROM, 0.25, Math.hypot(cursor.x - cr.cx, cursor.y - cr.cy));
      this.guard = approach(this.guard, close * (wary > 0.2 ? 1 : 0), 5, dt);
      if (!m) {
        this.hmph = -1;
        return;
      }
      const since = m.t - OH;
      if (since < 0) return;
      this._bristle = m.level >= 2 ? Math.exp(-since / 0.4) : 0.5 * Math.exp(-since / 0.25);
      if (!this._bristled) {
        // its face hardens: it puffs up with a huff, and stamps if it's really cross
        this._bristled = true;
        this.huff = 1;
        this.poke = Math.max(this.poke, 0.25 + 0.1 * m.level);
        if (m.level >= 2 && move && !this.act) this.act = this._routine(STAMP, m.level, 0, 'stamp', STAMP_BEAT);
      }
      // fuming
      if (this.steam > 0 && cross > 0.5) {
        this.nextSteam -= dt;
        if (this.nextSteam <= 0) {
          this.steam--;
          this.nextSteam = rand(0.45, 0.7);
          this._puff(cr, scale);
        }
      }
      // sulking: "hmph!", and back to glaring
      if (this.hmph >= 0) {
        this.hmph -= dt;
        if (this.hmph < 0) this.nextHmph = rand(GLARE[0], GLARE[1]);
      } else if (m.level >= 2 && cross > 0.5 && !this.act) {
        this.nextHmph -= dt;
        if (this.nextHmph <= 0) {
          this.hmph = rand(HMPH[0], HMPH[1]);
          this.huff = Math.max(this.huff, 0.8);
          this.poke = Math.max(this.poke, 0.16);
        }
      }
    }

    /** Forgiving you: it lets its breath out (`_exhale`), and then it's glad again: a little hop and a giggle. */
    _forgiving(dt, move) {
      this._exhale = 0;
      if (this.relief < 0) return;
      const was = this.relief;
      this.relief += dt;
      const u = this.relief / RELIEF;
      this._exhale = Math.sin(Math.PI * clamp(u, 0, 1)) * (0.4 + 0.6 * clamp(this._wasCross * 2, 0, 1));
      if (was < RELIEF * 0.8 && this.relief >= RELIEF * 0.8) {
        // glad again
        if (move && !this.act) this.act = this._routine(HOP, 1, 0, 'hop');
        else this.giggle = true;
        this.glee = Math.max(this.glee, 0.6);
        this.gleeTime = 9;
        this.nextHop = rand(2.5, 4);
      }
      if (this.relief >= RELIEF + 0.5) this.relief = -1;
    }

    /** Its face while it's sad for you (`sad`: how sad), into `f`. */
    _sadFace(f, sad) {
      const m = this.mood;
      const level = m ? m.level : 1;
      const t = m ? m.t : 10;
      const welling = Math.max(this.drops[0].t >= 0 ? 1 - this.drops[0].roll : 0, this.drops[1].t >= 0 ? 1 - this.drops[1].roll : 0);
      // (from here on its face is its feeling's; before that, coming round, it's nearly itself again)
      f.act = m && t < OH ? 1 : smoothstep(0.16, 0.24, sad);
      f.eyes = 1;
      f.calm = 1;
      f.tilt = 0.13 * sad * this.side;
      // It looks down, and up at you: back and forth, slowly.
      const up = smoothstep(0.35, 0.65, 0.5 + 0.5 * Math.sin(this.time * 0.8 + 1));
      f.look = lerp(0.6, 0.12, up) * sad;
      f.lookY = -0.45;
      f.lookX = 0.2 * this.side;
      if (level >= 2) f.shine = (level >= 3 ? 1 : 0.7) * smoothstep(0.7, 1.8, t) * smoothstep(0.3, 0.6, sad);
      f.tremble = Math.max(welling, level >= 2 ? 0.5 * Math.exp(-Math.max(t - OH, 0) / 1.5) : 0);
      if (this.sigh >= 0) {
        // sighing: its eyes close as it sinks
        const u = this.sigh / SIGH;
        if (u > 0.3 && u < 0.86) f.eyes = 0;
        f.look = 0.7;
        f.lookY = -0.6;
      }
      if (m && t < OH) {
        // "oh!": eyes wide, looking right at you
        f.look = 0;
        f.mouth = 0.2;
        f.round = 1;
        f.wide = -0.4;
      }
    }

    /** Its face while it's upset with you (`cross`: how upset), into `f`. */
    _crossFace(f, cross) {
      const m = this.mood;
      const t = m ? m.t : 10;
      f.act = m && t < OH ? 1 : smoothstep(0.16, 0.24, cross);
      f.eyes = 1;
      f.calm = 1;
      f.squint = 0.3 * cross;
      f.mark = cross * (1 + 0.5 * this.huff);
      // glaring at you: where your cursor is (js/sim/face.js looks there by itself), head down a touch
      f.look = 0.25 * cross;
      f.lookY = -0.2;
      f.lookX = 0.3 * this.side;
      f.tilt = -0.05 * cross * this.side;
      if (this.hmph >= 0) {
        // "hmph!": turned away from you, eyes shut, nose in the air
        f.eyes = 0;
        f.look = 0.95;
        f.lookX = -0.85 * this.side;
        f.lookY = 0.3;
        f.tilt = -0.16 * this.side;
      }
      if (m && t < OH) {
        // "what?!": eyes wide, right at you
        f.squint = 0;
        f.mark = 0;
        f.look = 0;
        f.mouth = 0.22;
        f.round = 1;
        f.wide = -0.4;
      }
    }

    /** Its face as it forgives you: soft eyes on you, shining a little, then glad. */
    _reliefFace(f) {
      const u = this.relief / RELIEF;
      f.act = u < 0.85 ? 1 : 0;
      f.eyes = 1;
      f.shine = 0.6 * Math.sin(Math.PI * clamp(u, 0, 1));
      f.look = 0.3;
      f.lookY = -0.15 * (1 - u);
      f.tilt = 0.08 * this.side;
    }

    /** Which of its moods shows most (with none going on: as they wear off), or null. */
    _strongest() {
      let best = null;
      let most = 0;
      for (const k of MOODS) {
        if (this[k] > most) {
          most = this[k];
          best = k;
        }
      }
      return best;
    }

    /** Its face while it's scared (`fear`: how scared): eyes wide and white, tiny pupils darting about, a wobbly mouth, a sweat drop. */
    _fearFace(f, fear) {
      const m = this.mood;
      const level = m ? m.level : 1;
      f.act = this.eek >= 0 ? 1 : smoothstep(0.16, 0.24, fear);
      f.eyes = 1;
      f.look = 0.8 * fear;
      f.lookX = this.dart.x;
      f.lookY = this.dart.y;
      f.tilt = -0.07 * fear * this.side; // (shrinking away)
      f.sweat = fear * (level >= 2 ? 1 : 0.75);
      f.gloom = level >= 3 ? fear : 0;
      f.tremble = fear * (level >= 3 ? 1 : level >= 2 ? 0.6 : 0.3); // (its lip wobbling: terrified, its teeth chatter)
      if (this.eek >= 0) {
        // "eek!": mouth open, eyes on you
        const u = this.eek / EEK;
        f.mouth = 0.42 * Math.sin(Math.PI * Math.min(1, u * 1.3));
        f.round = 1;
        f.wide = -0.35;
        f.look = 0;
      }
    }

    /** Its face while it's grossed out (`ick`): one eye screwed up, a crooked grimace, its tongue out ("bleh!"), turning away. */
    _ickFace(f, ick) {
      const m = this.mood;
      const level = m ? m.level : 1;
      f.act = (m && m.t < RECOIL) || this.bleh >= 0 || this.gag >= 0 ? 1 : smoothstep(0.16, 0.24, ick);
      f.eyes = 1;
      f.look = 0.55 * ick;
      f.lookX = -0.6 * this.side; // (looking away from it)
      f.lookY = -0.12;
      f.tilt = -0.1 * ick * this.side;
      f.gloom = level >= 3 ? ick : 0;
      if (this.gag >= 0) {
        // gagging: eyes screwed shut
        const u = this.gag / GAG;
        f.squint = Math.sin(Math.PI * clamp(u, 0, 1));
        f.lookY = -0.3;
      }
    }

    /** Its face while it's excited (`eager`): eyes big and starry, mouth wide open, joy marks; scrunched up and squealing first. */
    _eagerFace(f, eager, a) {
      f.act = a ? 1 : smoothstep(0.16, 0.24, eager);
      if (a && this._squee) {
        // "squee!": eyes squeezed happy
        f.eyes = 0;
        f.joy = 1;
        f.mouth = 0.3;
        f.wide = 0.5;
        return;
      }
      const up = a ? this._up : 0;
      f.eyes = 1;
      f.shine = 0.7 * eager;
      f.joy = a ? 1 : 0.7 * eager;
      f.mouth = (a ? 0.7 + 0.3 * up : 0.5) * Math.min(1, eager * 1.5);
      f.wide = 0.6;
      f.look = 0.5 * eager;
      f.lookY = 0.2 + 0.2 * up; // (looking up, dreamily: it can't wait)
    }

    /** Mocking you, its cute old self on like a mask: eyes big and shining on you, a sweet smile, its head tilting this way and that, joy marks. */
    _mockFace(f) {
      f.act = 1;
      f.eyes = 1;
      f.shine = 1;
      f.joy = 0.9;
      f.mouth = 0.28;
      f.wide = 0.5;
      f.look = 0.7;
      f.lookX = this.stare.x;
      f.lookY = clamp(this.stare.y + 0.15, -1, 1);
      f.tilt = 0.22 * Math.sin(this.time * 2.2);
      f.tiltRate = 8;
    }

    /**
     * Caught cheating, `dt` further on: looking away (its body turning that
     * way), squinting at the board, or, having caught you, staring at you
     * as its grin spreads and the light goes out of its eyes.
     */
    _caughtOn(dt, cr, cursor) {
      if (this.awayLeft > 0) this.awayLeft = Math.max(0, this.awayLeft - dt);
      if (this.suspectLeft > 0) this.suspectLeft = Math.max(0, this.suspectLeft - dt);
      this.turnedAway = approach(this.turnedAway, this.awayLeft > 0 ? 1 : 0, this.caughtT >= 0 ? 30 : 5, dt);
      if (this.turnedAway < 1e-3) this.turnedAway = 0;
      if (this.caughtT < 0) {
        this.creep = approach(this.creep, 0, 10, dt);
        this.dead = approach(this.dead, 0, 6, dt);
        if (this.creep < 1e-3) this.creep = 0;
        if (this.dead < 1e-3) this.dead = 0;
        return;
      }
      this.caughtT += dt;
      const t = this.caughtT;
      if (t > CAUGHT_MAX) {
        this.caughtT = -1; // (nothing more came of it)
        return;
      }
      const u = clamp((t - CREEP_FROM) / CREEP_SPAN, 0, 1);
      this.creep = u * u * (1.7 - 0.7 * u); // (slowly at first, then faster)
      this.dead = smoothstep(0.05, 0.45, t);
      // its eyes on you (your cursor), never leaving you
      if (cursor && cr) {
        const dx = cursor.x - cr.cx, dy = cursor.y - cr.cy;
        const far = Math.hypot(dx, dy);
        const k = Math.min(1, far / 0.25) / Math.max(far, 1e-4);
        this.stare.x = clamp(dx * k, -1, 1);
        this.stare.y = clamp(dy * k, -1, 1) * 0.8;
        if (Math.abs(dx) > 0.02) this.stare.side = dx < 0 ? -1 : 1;
      }
      // trembling a little, at the last, with how much it's enjoying this
      const shiver = smoothstep(0.7, 1, u);
      this.jolt.x += rand(-1, 1) * 0.0018 * shiver;
      this.jolt.y += rand(-1, 1) * 0.0012 * shiver;
    }

    /** Looking away (you pressed Cheat): its head turned right round, up at something, whistling. */
    _awayFace(f) {
      f.act = 1;
      f.hold = 1; // (no happy cheer over this: js/sim/face.js)
      f.eyes = 1;
      f.look = 1;
      f.lookX = 0.95 * this.awaySide;
      f.lookY = 0.5 + 0.08 * Math.sin(this.time * 1.4);
      f.mouth = 0.2; // (a little "o": whistling)
      f.round = 1;
      f.wide = -0.6;
      f.tilt = -0.16 * this.awaySide + 0.07 * Math.sin(this.time * 2.3);
      f.tiltRate = 5;
    }

    /** Looking back, suspicious: squinting at the board, head on one side. "Hmm?" */
    _suspectFace(f) {
      f.act = 1;
      f.hold = 1;
      f.eyes = 1;
      f.squint = 0.8;
      f.look = 1;
      f.lookX = -0.75 * this.awaySide;
      f.lookY = -0.25;
      f.tilt = 0.22 * this.awaySide;
      f.tiltRate = 6;
    }

    /** Caught you: it stares at you, not blinking, and grins, wider and wider, its head tilting slowly over. */
    _caughtFace(f) {
      f.act = 1;
      f.hold = 1;
      f.eyes = 1;
      f.look = 1;
      f.lookX = this.stare.x;
      f.lookY = clamp(this.stare.y, -1, 1);
      f.mouth = 0;
      f.tilt = this.caughtT > CREEP_FROM ? TILT_OVER * this.caughtSide : 0;
      f.tiltRate = 1.3;
    }

    /**
     * Turning back from evil (redeemed, CLEANSE): its evil face, stunned, its
     * frown slack, melting away; then, its colour back, its cute face fading
     * in, eyes shut (they open as it comes to: _dazeFace).
     */
    _cleanseFace(f) {
      const c = this.cleanseT;
      const C = CLEANSE;
      f.act = 1;
      f.hold = 1;
      f.eyes = 1;
      f.tiltRate = 3;
      if (c < C.faceOff[1]) {
        f.evil = 1;
        f.show = 1 - smoothstep(C.faceOff[0], C.faceOff[1], c);
        f.grin = this.grin;
        f.frown = this.frown;
        f.pupil = this.pupil;
        f.glare = this.glare;
        f.look = 1;
        f.lookX = 0;
        f.lookY = -0.1;
        f.tilt = this.headTilt;
        f.mouth = this.jaw;
      } else {
        f.evil = 0;
        f.show = smoothstep(C.faceOn[0], C.faceOn[1], c);
        f.squint = 1; // (eyes shut)
        f.look = 1;
        f.lookX = 0;
        f.lookY = 0;
        f.tilt = 0;
        f.mouth = 0;
      }
    }

    /** Come to after its evil side had taken over (redeemed): bleary, blinking, looking about, head on one side, a little "o": what happened? */
    _dazeFace(f) {
      const t = this.dazeT;
      f.act = 1;
      f.hold = 1;
      f.eyes = 1;
      f.look = 1;
      f.squint = (1 - smoothstep(0.3, 1.6, t)) + 0.6 * Math.pow(Math.max(0, Math.sin(t * 0.9 - 2)), 12); // (its eyes opening, bleary, then a slow blink now and then)
      f.lookX = 0.7 * Math.sin(t * 1.2 + 0.6);
      f.lookY = 0.15 + 0.12 * Math.sin(t * 0.7);
      f.tilt = 0.22 * Math.sin(t * 0.75 + 1);
      f.tiltRate = 2.5;
      f.mouth = 0.2; // (a little "o", as when it whistles)
      f.round = 1;
      f.wide = -0.6;
      f.sweat = smoothstep(1.5, 2.2, t) * (1 - smoothstep(DAZE - 1, DAZE, t)); // (a bead of sweat: uh-oh)
    }

    /** Its face while it's evil (and as it turns, and snaps out of it). */
    _evilFace(f) {
      const t = this.evilT;
      f.act = 1;
      f.eyes = 1;
      if (t >= 0 && t < FREEZE) {
        // it freezes, and stares at you
        f.look = 0;
        return;
      }
      if (this.unevil >= 0) {
        // snapping out of it: shaking it off, eyes screwed shut, then itself again
        const u = this.unevil;
        if (u > 0.3) f.squint = 1 - smoothstep(0.75, 0.95, u);
        if (u >= 0.95) f.act = 0;
      }
      f.evil = this._slip ? 0 : this.shown;
      f.grin = this.grin;
      f.frown = this.frown;
      f.pupil = this.pupil;
      f.glare = this.glare;
      f.look = this.shown;
      f.lookX = this.stare.x;
      f.lookY = clamp(this.stare.y + 0.35 * this.laughBack, -1, 1); // (laughing: head back)
      f.tilt = this.headTilt;
      f.tiltRate = this.evil > 0.5 ? (this.tiltRate > 5 ? 30 : 4) : 0;
      f.mouth = Math.max(this.jaw, 0.55 * this.ha);
    }
  }

  Feel.LAUGH = LAUGH; // (js/main.js, for js/ui/sfx.js)
  J.Feel = Feel;
})(window.JellE = window.JellE || {});
