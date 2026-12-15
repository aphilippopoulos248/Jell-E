# Jell-E

A glossy, glass-like jelly blob with a cute face that lives in your browser and
follows your mouse. It can also live on your desktop as a little pet that
floats over your other windows.

- It's a lumpy, **liquid blob** whose outline slowly keeps changing shape, even at rest.
- At rest it sits **centred on your cursor**. When you move, its front leads the
  way and it **streams into a stretched teardrop** (more the faster you go). When
  it stops, its lumps slosh forward and jiggle before settling.
- It has a **face** that's alive:
  - resting: happy `^ω^` eyes and cat mouth, blush, glowing joy marks, little giggles
  - moving: eyes wide open (with blinking) and a big open "wheee!" mouth
  - idle for a while: opens its eyes and peeks around
  - always: the face looks the way the blob is travelling, and leans into turns
- It turns smoothly to face its direction of travel, but never spins: small
  wiggles don't rotate it at all and a full turn-around takes about a second.
- Moving fast flings **droplets** off its back. They stay attached by gooey
  strands, pinch off, and either get pulled back in or evaporate. Either way they
  shrink away to nothing rather than just vanishing.
- **Click** (or tap) for a happy cheer: it splashes, jiggles and grins.
- Until you first move the mouse, it wanders around by itself.

## Running it

Just open `index.html` in a modern browser (Chrome, Edge or Firefox).
No build step and no server needed. It needs **WebGL 2**, which every current
desktop browser has.

## Desktop pet

Jell-E can also float over your desktop and your other windows, watching
your cursor. It's a small [Electron](https://www.electronjs.org/) app
around the same code (tested on Windows 11). You need [Node.js](https://nodejs.org/).

```
npm install     # once (and after updating), downloads Electron and the rest
npm link        # once, adds the `jelle` command
```

Then, from any terminal:

```
jelle              # turn Jell-E on, or off if it's already on
jelle on           # start Jell-E (or show it, if it's hidden)
jelle off          # quit Jell-E

jelle play <song>  # play a song from YouTube and dance to it
jelle sing <song>  # ...and sing along
jelle dj <song>    # ...and DJ it: eight musical droplets circle it, each moving to its part of the music
jelle dj           # DJ what's playing (jelle dj off: stop DJing)
jelle jam          # dance to whatever the computer is playing (Spotify, ...)
jelle stop         # stop the music

jelle zoom         # zoom in: Jell-E comes up close, big, in the middle of the screen
jelle zoom out     # zoom back out: Jell-E goes back to its spot

jelle celebrate    # see Jell-E celebrate good news of yours (jelle celebrate 1, 2 or 3: how big the news is)
jelle comfort      # ...feel for you over bad news (1, 2 or 3 likewise)
jelle upset        # ...get upset with you, as when you're mean to it (1, 2 or 3)
jelle blush        # ...blush, as when you compliment it (1, 2 or 3)
jelle excited      # ...get excited about something fun coming up (1, 2 or 3)
jelle scared       # ...get scared (1, 2 or 3)
jelle disgusted    # ...get grossed out (1, 2 or 3)
jelle forgive      # ...and forgive you, as when you say sorry

jelle tictactoe    # play tic-tac-toe with Jell-E: it sets up a board and plays you
jelle four         # play four in a row with Jell-E: drop discs, four in a line wins
jelle cards        # play crazy eights with Jell-E: match the suit or the number, 8s are wild

jelle sub          # think with your Claude subscription (through Claude Code)
jelle api          # think with the API key (ANTHROPIC_API_KEY in .env)
jelle voice on     # say replies out loud (ElevenLabs)
jelle voice off    # keep quiet: nothing goes to ElevenLabs
jelle listen on    # listen for "Hey Jell-E" (the microphone)
jelle listen off   # don't listen: the microphone stays off

jelle help         # list these commands
```

`jelle` returns straight away and Jell-E keeps running without a terminal.
"Off" quits it completely. `sub`, `api`, `voice` and `listen` change a
setting: it's saved in `.env` (`JELLE_AUTH`, `JELLE_SPEAK`, `JELLE_LISTEN`),
so it sticks, and a running Jell-E switches straight away (they don't start
Jell-E if it's off). The tray menu has the same switches. See
[Using your Claude subscription](#using-your-claude-subscription-instead-for-testing),
[Giving Jell-E a voice](#giving-jell-e-a-voice) and
[Talking to Jell-E out loud](#talking-to-jell-e-out-loud). The music commands do
what you'd ask Jell-E for, without Claude (so without any API use), and start
it if it's off: see [Jamming to music](#jamming-to-music). So do `jelle zoom`
and `jelle zoom out` (zooming out doesn't start it): see
[Zooming in](#zooming-in). And `jelle celebrate`, `jelle comfort`,
`jelle upset` and `jelle forgive` show how it feels about what you tell it:
see [Feelings](#feelings). (`npm start` also starts it, attached to the
terminal, which is handy for seeing its logs while working on it.)

- It's half the size of the browser version. It sits in its **spot** (the
  bottom-right corner to begin with) and watches your cursor.
- It only **follows your cursor** when you ask it to ("follow me"), or tick
  *Follow the cursor* in the tray menu. Then it keeps a little distance: it
  stays put while your cursor is nearby and trails behind it when you move
  further away, so it never covers what you're pointing at. "Stay" or "stop
  following me" stops it.
- You can also ask it to **come here** (to your cursor) or to go somewhere,
  like "go to the top left corner". Wherever it goes becomes its spot.
- Ask it to **zoom in** and it comes up close: it glides to the middle of
  the screen and grows big, until you ask it to zoom out (see
  [Zooming in](#zooming-in)).
- It has **feelings** about what you tell it: it celebrates your good news,
  feels for you over your bad news, gets upset with you if you're mean to
  it, until you say sorry, and gets excited, scared or grossed out. And it
  has a secret one (see [Feelings](#feelings)).
- It **plays games** with you: ask it to play and it sets up a board beside
  it, tic-tac-toe, four in a row or crazy eights (a card game). There's a Cheat button... but if it
  catches you cheating, it takes its revenge (see [Games](#games)).
- **More than one monitor**: Jell-E travels between them. It glides to the
  edge your monitors share, slips off it and comes in from the matching edge
  on the other one, at the same height. It does that when it follows your
  cursor over, comes to you there, or has something to do there, and it goes
  back to the monitor its spot is on afterwards.
- Clicks go straight through to whatever is underneath, except right on
  Jell-E: **click it** for a cheer. It never takes the keyboard focus.
- Its **tray icon** (a little blue blob by the clock; it may be hidden under
  the `^`) lets you talk to it, have it follow the cursor, let it use your
  mouse, turn its voice or its ears off, hide it or quit. Left-click the
  icon to hide or show it.

### Talking to Jell-E

Jell-E can chat. It thinks with Claude, through the
[Claude API](https://platform.claude.com/docs).

1. Get an API key from the [Claude Console](https://platform.claude.com)
   and put it in the `.env` file in the project folder:
   `ANTHROPIC_API_KEY=sk-ant-...` (copy `.env.example` to `.env` if you don't
   have one). `.env` is in `.gitignore`, so your key is never committed.
   If you've signed in with `ant auth login`, you can leave the key empty.
2. Restart Jell-E (`jelle off`, then `jelle`) after changing `.env`.
3. Press **Alt+J**, **right-click Jell-E** or pick *Talk to Jell-E* from the
   tray menu. A chat box pops up under Jell-E: type, press Enter, and Jell-E
   answers in a speech bubble. Esc (or clicking anywhere else) closes the box.

- Jell-E stays put while the chat box is open, so the box stays right under it.
  (When it sets off somewhere, the box closes.)
- Replies stream into the bubble as they're written, with a little wobble as
  the words come out. The bubble fades away a while after Jell-E finishes.
- Jell-E remembers the conversation until it has been quiet for 30 minutes
  (or the chat gets very long), or until you restart it.
- Sending another message while Jell-E is still answering interrupts it.
- `JELLE_MODEL` in `.env` picks the Claude model (`claude-opus-5-5` by
  default; `claude-haiku-5-5` is cheaper and quicker). Each message costs a
  little API usage.

#### Using your Claude subscription instead (for testing)

If you have [Claude Code](https://code.claude.com) installed and logged in to
a Claude Pro or Max plan, Jell-E can think with that instead of the API key,
so trying things out doesn't cost API money:

```
jelle sub    # think with your Claude subscription, through Claude Code
jelle api    # back to the API key
```

Either one switches a running Jell-E straight away (from its next message)
and is saved in `.env` (`JELLE_AUTH`) for next time. The tray menu's *Use my
Claude subscription* does the same.

- Each reply runs Claude Code in the background (`claude -p`), with only
  Jell-E's own tools: it uses the computer, moves and changes shape just as
  it does with the API, but takes a few seconds longer to start answering.
- It counts against your plan's usage limits (Opus uses them up fastest;
  `JELLE_MODEL` applies here too). When you hit one, Jell-E says so.
- Claude Code needs to be logged in (`claude`, then `/login`). Any
  `ANTHROPIC_API_KEY` is hidden from it, so it always uses the subscription.
- Switching starts a new conversation.

### Giving Jell-E a voice

Jell-E can say its replies out loud, in a voice from
[ElevenLabs](https://elevenlabs.io).

1. Make an API key in the [ElevenLabs app](https://elevenlabs.io/app/api/api-keys)
   (it needs Text to Speech access) and put it in `.env`:
   `ELEVENLABS_API_KEY=...`.
2. Restart Jell-E (`jelle off`, then `jelle`).

- It says each sentence as soon as it's written, so it starts talking before
  the reply is finished. Its mouth moves with its voice, and the bubble stays
  up until it has finished talking.
- A new message interrupts it, and so does **Alt+Shift+J**.
- `jelle voice off` turns the voice off (Jell-E keeps quiet and uses no
  ElevenLabs credits), and `jelle voice on` turns it back on, so you can keep
  your key in `.env` while testing. Either one switches a running Jell-E
  straight away and is saved in `.env` (`JELLE_SPEAK`). *Jell-E's voice* in
  the tray menu does the same.
- Jell-E's own voice is "Little Cody": Cody, a bright young man's voice from
  the ElevenLabs Voice Library, raised 4 notes so it sounds small.
  `JELLE_VOICE` in `.env` picks another voice, by its voice ID (in the
  ElevenLabs app, a voice's "..." menu has *Copy voice ID*). Voice Library
  voices need a paid ElevenLabs plan to be used from an app: on the free
  plan, Jell-E says so once and speaks with "Jessica", one of ElevenLabs' own
  voices, instead.
- `JELLE_VOICE_MODEL` picks the ElevenLabs model: `eleven_flash_v2_5` by
  default, the quickest and the cheapest. `eleven_multilingual_v2` is more
  expressive, but slower and twice the price.
- `JELLE_VOICE_PITCH` makes the voice higher: the number of notes
  (semitones) to raise it by, from -3 to 6. Around 4 turns an ordinary voice
  into a small creature's. Left empty, it's 4 for Jell-E's own voice and 0
  (the voice as it is) for one you picked.
- Speaking uses ElevenLabs credits, by the character.
- If the voice can't work (a wrong key, no credits left), Jell-E says why in
  its bubble, once, and carries on without it until it's restarted.
- How loud it speaks and how wide its mouth opens are `voice` in
  `js/config.js`.

### Talking to Jell-E out loud

Jell-E can hear you. Say **"Hey Jell-E"** and it listens: talk to it the way
you'd type to it, and it answers (out loud too, with its voice on). Say
**"Bye Jell-E"** when you're done, and it stops listening.

- The first time it starts, Jell-E downloads its ears: a speech recogniser
  that runs on your computer (about 110 MB, once). It says in its bubble when
  it can hear you.
- **Nothing you say leaves your computer until you've said "Hey Jell-E".**
  Until then it only listens out for its name: the speech recognition runs on
  your computer, and nothing is kept. After "Hey Jell-E", what you say goes
  to Claude like a typed message (and costs the same).
- "Hey Jell-E" (or "hi", "hello", "okay Jell-E") wakes it: a little chime, a
  happy wiggle, and a caption beside it that says it's listening. Carry on in
  the same breath ("Hey Jell-E, what's the time?") and it answers that
  straight away.
- As you talk, your words show in the caption, and Jell-E looks at you with
  its head tilted, nodding along. When you pause, what you said goes to it.
- "Bye Jell-E" (or "goodbye Jell-E", or "stop listening") ends the
  conversation: Jell-E says bye and stops listening. It also stops by itself
  after two minutes with nobody talking to it.
- **Interrupting it**: while Jell-E is talking or there's music on, the
  microphone hears that too, so then it only listens for its name: "Jell-E,
  stop". The same goes while it's answering or using the computer, so an
  "okay" or "hmm" from you doesn't cut it off. Its own music goes quieter
  while you talk to it.
- The microphone hears everything around you, like other people or a video.
  Jell-E ignores what clearly wasn't said to it (Claude decides that, so it
  costs a request, but nothing shows).
- It doesn't keep you waiting for its hands: if Windows-MCP (for using the
  computer) is still starting up after a quiet spell, which takes 5 to 10
  seconds, Jell-E answers without it after 2 seconds. Ask again in a moment
  for something on the computer. (Typed messages still wait for it.)
- It understands English, and it may mishear you now and then: the caption
  shows what it heard. It often hears its name as "Jelly", which is fine.
- It doesn't listen while your computer is locked or asleep, while Jell-E is
  hidden, or once nobody has touched the keyboard or mouse for five minutes
  (an open microphone keeps a computer from going to sleep). Move the mouse
  and it listens again. While there's music on (its own, or a jam) it keeps
  listening anyway: you may just be sitting back listening to it.
- Music doesn't drown out "Hey Jell-E": a song's singing can sound to it like
  someone who never stops talking, so while music plays it looks for its name
  in the last couple of seconds of what it hears, every moment, and wakes as
  you say it. Music much louder than your voice at the microphone (a laptop's
  speakers right next to it, say) can still drown you out; headphones, or a
  little less volume, fix that.
- `jelle listen off` turns its ears off (the microphone stays off) and
  `jelle listen on` turns them back on, saved in `.env` (`JELLE_LISTEN`).
  *Listen for "Hey Jell-E"* in the tray menu does the same.
- Windows shows a microphone icon in the taskbar while Jell-E listens. If it
  says it can't use the microphone, check Settings, Privacy & security,
  Microphone ("Let desktop apps access your microphone").
- If your default microphone is a Bluetooth headset's, Windows switches the
  headset to call quality while any app listens: pick your computer's own
  microphone as the default in Windows' sound settings, or turn Jell-E's
  ears off.
- Its ears take about 300 MB of memory, and next to no processor time while
  nobody talks.
- How loud the chime is (0 for none) is `ears` in `js/config.js`.

How it works: the page captures the microphone (`js/ui/ears.js`) at 16 kHz,
with Chromium's echo cancelling and noise suppression, and hands it to the
app a tenth of a second at a time, marked when Jell-E's own sound was
playing. The app (`desktop/ears.js`) passes it on to a process of its own
(`desktop/ears-worker.js`, an Electron utility process) running
[sherpa-onnx](https://github.com/k2-fsa/sherpa-onnx): a voice detector
(Silero VAD) notices when someone speaks, and when they pause for 0.6
seconds, a speech recogniser (NVIDIA's Parakeet TDT, 110M) writes down what
they said, in about a tenth of a second at most. During a conversation it also
writes down what they've said so far every 0.4 seconds, for the caption
(`js/ui/caption.js`). `desktop/ears.js` looks for "Hey Jell-E" and "Bye
Jell-E" in those words (allowing for the ways a recogniser writes the name:
Jelly, Jolly...) and, in a conversation, sends the rest to Jell-E
(`desktop/chat.js`) marked as heard, which tells Claude it may have been
misheard, or not meant for it at all. The models come from sherpa-onnx's
releases on GitHub, checked against their hashes, and are kept in
`%APPDATA%\jell-e\ears`.

### Feelings

Tell Jell-E what's going on with you, typed or out loud, and it reacts the
way a friend would, with its whole body, as it starts to answer.

- **Good news, and it celebrates with you.** "I fixed that bug" gets a happy
  hop and a cheer. "I passed my exam" and it jumps for joy. "I GOT THE JOB!"
  and it's a whole celebration: it gasps, eyes wide and shining, crouches,
  and then leaps about and turns somersaults, changing colour every time it
  lands, with jelly fireworks (colourful droplets) going off at the top of
  its jumps, and ends on a "ta-da!". It's a different routine each time. It
  stays bubbly for a while after: it glows a little, giggles, and can't help
  a hop now and then.
- **Bad news, and it feels for you.** A spilled coffee, and its face falls
  for a moment: worried brows, drooping eyes, a little frown. Something that
  really hurts, and it sags, its colour drains and its glow dims, its eyes go
  wet, and it comes a little closer to your cursor, looking down and up at
  you. For the heavy things, tears well up and roll down its cheeks, and now
  and then it sighs. It stays sad with you for a while (up to a minute for
  the worst news) and comes round slowly. It keeps what it says short and
  gentle. Click it while it's sad and, instead of cheering, it closes its
  eyes and leans into it.
- **Be mean to it, and it gets upset with you.** Insult it and it doesn't
  just take it: it starts ("what?!"), then bristles. Its brows come down, it
  glares at your cursor and pouts, an anger mark throbs by its head, it
  puffs itself up and flushes from blue through purple to red, the more
  upset the redder. Really cross, it stamps and fumes (little puffs of
  steam), then sulks: it turns away with a "hmph!", eyes shut, and looks
  back to glare. It talks back and stands up for itself (it's never cruel in
  return), and still does what you ask, only curtly. Bring your cursor close
  and it leans back and puffs up some more; click it and you get a huff.
- **Compliment it, and it blushes.** Its cheeks are plain the rest of the
  time; tell it it's cute or clever or that you love it and they go pink
  (pinker for a bigger compliment) with a bashful giggle, and the pink
  fades after a few seconds.
- **Say sorry, and it forgives you**: it lets its breath out and deflates,
  its colour comes back, it looks at you with soft eyes, and it's glad
  again. If you don't, it simmers down by itself after a while (a few
  minutes, when it was really upset).
- **Something fun coming up, and it's excited.** "Want to play a game?" and
  it perks up and bounces. "We're going to Disneyland tomorrow!" and it goes
  "squee!", scrunched up and quivering, then bounces on the spot with big
  starry eyes and its mouth wide open, glowing, twirling and throwing off
  gold twinkles for the big ones. It can't keep still for a while after: it
  quivers, and every so often bounces again.
- **Something scary, and it's scared.** "BOO!" and it jumps ("eek!"), eyes
  wide and white with tiny pupils. More scared, it goes pale, cowers
  (squashed down and smaller), trembles, its mouth wobbles, a sweat drop
  appears by its head, it glances about nervously and shies away from your
  cursor. Terrified, its teeth chatter and dark lines come down over its
  forehead. Click it, or rush your cursor at it, and it jumps again.
- **Something gross, and it's grossed out.** "There's a hair in my soup" and
  it recoils with a shudder, one eye screwed up, a crooked grimace, and goes
  a sickly green. More grossed out, it sticks its tongue out ("bleh!");
  utterly, it gags too. Click it and it shudders.
- **The secret one: evil.** Only when you ask it to play evil ("play evil",
  "be evil"): it never does it by itself, and calling it evil doesn't count.
  (Or when it takes its revenge on you, for cheating at tic-tac-toe: see
  [Games](#games).)
  It freezes and stares at you, glitches, and turns into something out of a
  horror film, shaded to look real rather than drawn: dark, wet, translucent
  flesh, red only where light gets into it, with membranes and strands
  inside it, slimy and glistening all over, folded round its eyes and lips,
  grainy and flickering like old film. Its face is carved into the jelly itself: its eyes sink into real
  hollows, black glossy eyeballs bulging in them, each with a white pupil
  that never leaves your cursor (it never blinks) and shrinks to a pinprick
  as you come close; and a grin spreads far too wide, a real hollow with
  its lips stretched back and its corners up by its eyes, with real teeth
  standing in it (incisors, canines and all: long, crowded, pointed, uneven,
  red at the roots, one missing, strings of spit between them), lit by the
  same lights as the jelly. It drools: strings of spit off its bottom lip,
  clear and wet (its skin shows through them, a glint runs down each), that
  hang straight down however its head is tilted, sway, and slowly stretch
  and thin, a bead swelling at the end and little pearls sliding down, until
  the bead lets go and falls and the string springs back. As the grin spreads
  it laughs in its own voice (`sounds/evil-laugh.mp3`, corrupted like its
  evil voice; once it has finished talking), its jaw dropping and its body
  bobbing on every "ha", its head thrown back. It breathes, its head
  tilts slowly over and snaps back, it twitches and glitches (now and then
  its cute face flickers through), dark drips ooze off it, and it creeps up
  on your cursor. Its speech bubble goes black with
  blood-red words, its voice slow, deep and corrupted (demonic, stuttering,
  glitching: `voice.evil` in `js/config.js`, `js/ui/corrupt.js`), and it talks like a horror
  villain (only make-believe: it still does what you ask). Click it and it
  lunges at you, jaw wide. Ask it to mock you and it's a fake-out: it puts its cute old self back on
  like a mask (blue again, big shining eyes, a fake blush, giggling and
  hopping, its voice sweet) and pretends to be friendly again, all better,
  friends? (now and then the mask slips and its horror face flashes
  through); then, part-way through, the mask comes off with a glitch, it
  lunges at you and laughs, and mocks you in its evil voice for falling for
  it. It turns as you hear it: as its laugh starts (its voice on) or when
  its blips get there (`[mock]` ... `[evil]` in one reply; `jelle mock` while it's evil). Ask it to stop, or to be itself again, and it
  glitches back, shakes it off and giggles: just kidding. (It stops by
  itself after a couple of minutes otherwise.)
- **The evil desktop (also a secret).** Tell it to turn on the evil desktop
  (or to infect your computer with its sludge) and it turns evil, and takes
  your whole computer the way its revenge takes a game board
  (see [Games](#games): the same black and reds, sigil, claw marks and
  eyes), only it all goes on working: every click goes through it.
  - **The desktop** goes dark, spreading out from Jell-E: black, with a dull
    red glow in the middle of it, flesh growing in from its edges, veined; a
    dark red sigil turning slowly; claw marks torn across it; puddles and
    runs of sludge, a puddle under some of the icons, sludge oozing down
    over others. Your wallpaper isn't touched (it's all windows of Jell-E's
    inside the desktop itself, behind your windows).
  - **Its sludge** is what its evil body is made of, and looks it: dark,
    wet, wine-red flesh, red where it's thin, strands of red inside it,
    glistening. It hangs in drips from the top of the screen (a few of them
    slowly stretching and letting a drop fall), clings to the screen's
    sides, whose edges go dark, and pools on the taskbar, which goes a
    sickly red, over some of the apps' buttons.
  - **Your apps' windows** get it too, every one that's open and each new
    one as it opens: lumpy along its top and running down it in drips,
    thick in its corners, pooled along its bottom, splattered near its
    sides. It goes about with the window when you move it, and a window in
    front of another hides the other's.
  - **Eyes** open in the sludge (in the desktop's puddles, and the screen's
    top corners): when your cursor comes near one, or by themselves. They
    watch your cursor wherever it goes, their pupils shrinking as you come
    close, blink, and shut again.
  - Now and then **the light fails** for a moment (the screen dims, in fits,
    and glitches), or **a word flickers by**, too quick to be sure of.
  - **Its music** plays behind it all: dark, slow and quiet, made on the
    spot like its revenge's (a very low drone beating against itself, wind,
    far-off voices, and now and then a music box a long way away, a groan,
    something dragged, knocks, whispers, a slow heartbeat). It keeps out of
    the way of a song Jell-E puts on.

  It reads what's on the computer, whoever's it is: the desktop's icons from
  the Shell, the taskbar's buttons from Windows-MCP's Snapshot, the open
  windows (where, and which is in front) from the desktop helper, which
  says so the moment one moves (every step of a drag: its sludge goes with
  it, drawn again at once, only where it was and where it is now). Once it has spread it's still, but for the
  drips and whatever's watching: next to nothing for the GPU to do. It stays
  (and Jell-E stays evil) until you tell it to turn it off, or to stop being
  evil, or pick "Clean up the evil desktop" in the tray menu: it all draws
  back into Jell-E. Quitting Jell-E takes it away at once. `jelle evil
  desktop` and `jelle evil desktop off` (not in `jelle help`) do it without
  Claude. It's `desktop/infect.js`; `desktop/infect/sludge.js` draws the
  sludge (shapes, colours, how fast it spreads), `desktop/infect/haunt.js`
  the rest (how often eyes open, the light fails and words come: the
  numbers at its top; `MUSIC_LEVEL`, how loud the music is), and the music
  is `ambient` in `desktop/game/horror.js`.
- Sad, upset, scared, grossed out or evil, it doesn't dance to music until
  that has passed. If it's already dancing when good news comes, it carries on, and
  celebrates with a cheer, a flash and the fireworks.
- With its voice off (or not working), it still talks: a soft little jelly
  "bloop" for every other letter as its words come up in the bubble, at
  about the pace you'd read them, its mouth moving with each one; when it's
  evil, a broken, stuttering digital glitch instead (`js/ui/sfx.js`).
- With its voice on, how it feels is in its voice too: a little faster and
  higher when it's happy for you, slower and lower when it's sad, brisker
  when it's cross, faster and higher still when it's excited or scared, and
  slow and deep when it's evil.
- Friendly teasing isn't being mean, and neither is grumbling about your
  computer or telling Jell-E it got something wrong. Claude decides what
  calls for a feeling, and how big.
- `jelle celebrate`, `jelle comfort`, `jelle upset`, `jelle blush`, `jelle excited`,
  `jelle scared`, `jelle disgusted` and `jelle forgive` show each one without
  Claude (no API use). Add 1, 2 or 3 for how big: `jelle celebrate 1` is the
  little hop, `jelle celebrate` (or 3) the whole celebration. `jelle happy`,
  `jelle sad` and `jelle angry` are the same as celebrate, comfort and upset.
  The secret one isn't in `jelle help`: `jelle evil`, and `jelle evil off`.
  They start Jell-E if it's off.
- How big it celebrates, how long each feeling lasts and how far it sags or
  puffs up are `feel` in `js/config.js`; which evil laugh it does (four,
  made on the spot by `js/ui/sfx.js`) and how loud is `sfx`.
  `target/blips/blips.html` plays them all to choose from.

How it works: Claude starts its reply with a tag saying how Jell-E feels,
like `[celebrate 3]`, `[comfort 2]`, `[upset 1]`, `[scared 2]`, `[forgive]`
or `[evil]` / `[evil off]`
(`desktop/feel.js` has what it's told about them). It costs nothing extra:
the tag is part of the reply Claude was writing anyway, so there's no second
request, and Jell-E reacts the moment the reply starts. The app takes the tag
out of the reply as it streams in, so it never shows in the bubble and is
never read out, and sends it to the page, where `js/sim/feel.js` acts it out.
Celebrating is made of its dance moves (`js/sim/dance.js`), without the
music, at a beat of its own; the fireworks are droplets with colours of their
own, drawn with it like its musical droplets. The faces (the brows, the drooping, lowered, wide or screwed-up eyelids, the
frown, the tears, the anger mark, the sweat drop, the stars, the tongue, and
the evil face) are drawn in the shader with the rest of its face (`js/shaders/jelly.js`,
from `js/sim/face.js`), and its colour is the same turn of hue the dancing
uses. A feeling isn't switched off when the reply ends: it wears off over
time, and the next tag (a sorry, say) changes it.

### Games

Ask Jell-E if it wants to play ("want to play a game?", "let's play
tic-tac-toe", "let's play four in a row", "let's play cards") and it sets
up a game: a little board pops up in a window of its own, and Jell-E goes
and sits beside it. There are three games, tic-tac-toe, four in a row and
crazy eights (if you don't say which, it asks). One board is up at a time:
asking for another game swaps it.

- **Tic-tac-toe:** you're X, it's O. Click a square to play.
- **Four in a row:** a standing board of 7 columns, 6 high. You're pink,
  it's blue jelly. Point at a column and a pink disc hovers over it; click
  and it drops in, falls behind the board and bounces to a stop. Four in a
  line (across, up and down, or slanting) wins. For its move a bit of Jell-E
  hops onto the top of a column, lets go, and its disc drops. It looks a few
  moves ahead, so it never misses a win in one and sees most traps, but it
  slips now and then: if you think ahead you'll win about half the time.
  It says so when it blocks you, or when it has you trapped. For the next
  game the discs tumble out of the bottom of the board.
- **Crazy eights:** the card game. You each get 7 cards: its hand is face
  down along the top, yours face up along the bottom, the deck and the pile
  in the middle. The jacks, queens and kings are little jelly royals, blue
  like Jell-E: the king has a crown and a fluffy beard, the queen a tiara and
  long hair, the jack a jester's hat with bells. Play a card that matches the top of the pile, by suit or by
  number (the ones that fit lift up when you point at them), or an 8, any
  time: 8s are wild, and you pick the suit that comes next. Nothing fits (or
  you'd rather not)? Click the deck to draw: play it if it fits, or draw
  again. First to get rid of all their cards wins. For its move a bit of
  Jell-E hops onto the deck to draw, or onto the pile to put its card down;
  it says the suit when it plays an 8, and "Last card!". It plays carefully
  but slips now and then: you win about half the time (crazy eights is a lot
  of luck). When the deck runs out the pile is shuffled into a new one; if
  nobody can play or draw, fewest cards wins. *Deal again* sweeps the cards
  away and deals.
- You take turns going first (you go first in the first game).
- It makes its own moves: it thinks for a moment, then a bit of it hops onto
  the square and its O pops up there (a bud, like when it presses a button).
- It's good but not perfect: you can beat it.
- When a game ends it says how it feels about it, by itself (no API use): a
  little cheer when it wins, its face falls when you win (it's a good sport
  about it), and a "rematch?" for a draw. Claude hears how it went with your
  next message, so you can talk about it.
- *Play again* on the board starts the next game; the board keeps the score
  while it's up. The `×` puts it away (or ask Jell-E to). Drag it around by
  its top, and Jell-E follows it.
- `jelle tictactoe`, `jelle four` and `jelle cards` set up a game without Claude.

**Cheating.** On your turn, press *Cheat* on the board and Jell-E looks
away for five seconds: it turns its head right round, looking up at
something, whistling a little tune (sometimes it says what it's looking at).
Its O's start to fidget: click one and your X goes over it. (In four in a
row its discs fidget: the one you point at blushes pink, and clicking it
flips it over to yours. Clicking anywhere else in a column still just drops
a disc. At crazy eights its cards turn face up, so you can have a peek, and
clicking one of yours slips it into its hand.) That's your move; it looks
back a moment later and plays on. Once a turn. All the games work the same
way from here on, and the odds below count your cheats across all of them.

- Mostly it doesn't notice. Now and then it squints at the board as it
  looks back: "Hmm...? Wait... was that there before?". Win with a cheat and
  it's puzzled: "Hey... how did that happen?"
- But every time you get away with it, it's likelier to turn round right as
  you do it: one in ten the first time, about one in five the second, half
  the time by the fourth, nine in ten by the seventh.
- **Caught.** It catches you in the act: your X stops half-drawn over its O
  (or its disc stops half-flipped),
  its whistle dies in its throat, and everything stops. Not a word. It stares
  at you, the light gone out of its eyes (just a pinprick of white), and its
  sweet little smile starts to spread: wider and wider, up toward its eyes,
  far too wide for its face, parting on rows of little teeth, while its head
  tilts slowly over and the colour drains out of it and the board. A ringing
  in your ears, a low drone swelling. The board says "i saw that." Then a
  moment of total silence... and with no warning it's evil, all at once: its
  grin right in your face, filling the whole screen, a wall of wet dark flesh
  and long crooked teeth, its black eyes staring down at you, laughing, its
  jaw going with each "ha", the light strobing on it; and its revenge takes
  over your computer.
- Getting caught resets the odds.

**Its revenge.** Every screen glitches to black. On the screen it's on,
words come out of the dark ("i saw that." ... "cheaters don't get to
leave." ... "beat me... and you can go."),
and a demonic board is clawed into the screen, dripping, a sigil turning
slowly behind it, while Jell-E looms beside it, big, staring at you. A
horror score plays (made on the spot: a low drone, wind, a heartbeat, a
detuned music box far away), and you're trapped until you beat it again.

- The windows can't be closed, minimized or got around: they stay on top of
  everything, on every screen, and take the keyboard back.
- You go first each round, against the clock: a line of blood under the
  board drains away and the heartbeat speeds up. Run out of time and it plays
  your move for you ("too slow."). Your X's go in as claw scratches; its O's
  are eyes that open in the board and watch your cursor.
- It plays nearly perfectly, but it slips now and then, a little more each
  round: that's your way out. Most people get out in two to five rounds.
- It talks to you in its evil voice as it plays, and laughs when it wins a
  round. Now and then a word flickers past where the round is, a whisper
  goes by, or the music stops and there's a knock somewhere.
- Every so often, rarely, it jumpscares you: the music cuts out, nothing
  happens for a moment... and then its grin is in your face, filling the
  screen, laughing at you.
- Beat it (fair and square, this time) and that breaks it: the villain's
  beaten, and you get out of its hell. A crack of white light through its
  eyes, the music dies, the ground starts to rumble, and it can't believe
  it, shocked and scared, its grin turned into a gaping frown: "What? How
  did you beat me?!" Cracks of light split the dark, a roar climbing:
  "What's happening?!" Its hell fights back, the red surging, the sigil
  blazing, its grin back as it looms bigger and lunges at you: "No, no! You
  can't leave. No one leaves my game. No one." The light tears through
  everything and it screams, "Noooo!!!!"; white-out, a huge hit, and out of
  the white it's your own screen in a warm light, motes drifting up, a
  hopeful tune (its music box's lullaby again, in a major key and in tune).
  Jell-E's back at its spot, still evil, stunned, and turns back slowly: its
  evil face melts away into the flesh, its hellish red flows back to blue,
  and its cute face fades in, eyes shut; they open, and it comes to, dazed:
  "Oh man... what happened?" (About 29 seconds; your screen's yours again
  part-way through.)

**Getting out early:** it's a prank, so it never really traps you.

- **Ctrl+Alt+Shift+J** ends it at once, any time.
- Tell it (Alt+J, or "Hey Jell-E") that you're really scared, and it snaps
  out of it and gives you your screen back. (Begging or saying sorry doesn't
  work: only winning does. That's the game.)
- After eight rounds it lets you go anyway, bored, and after ten minutes
  it's over whatever happens.
- Quitting Jell-E (`jelle off`, or the tray menu) ends it too, as does
  anything going wrong with it, and Windows shutting down or signing out.

**Its revenge at four in a row** is the same, on a demonic four-in-a-row
board: seven columns clawed into the dark, a black pit in every cell, and a
dark red glow down the column you point at. Your discs drop in as claw
scratches; its discs are eyes that drop down the column, land with a wet
thud, open and watch your cursor. Rounds are longer, so you get more time
for a move (15 seconds, less each round) and it gives up sooner: after six
rounds. A careful player usually gets out in two to four rounds.

**Its revenge at crazy eights** is played with its own deck: old cards,
bone-coloured and grimy, burnt dark at the edges, the hearts and diamonds in
dried blood that drips, the clubs and spades in black. Its jacks, queens and
kings are the very same faces as the cute deck's, twisted: the heads lean
and the jaws sag, the skin's dead grey, the eyes are black sockets with a
pinprick of white (one bigger than the other), the little smile is stretched
into a grin of crooked yellow teeth, the cheeks are bruised, a tear of blood
runs down, the crowns are bent and tarnished; its 8s are an eye, and the back of every card is an eye too, in a wet socket:
they open as they're dealt and watch your cursor. Its hand is a row of eyes.
And the deck is rigged ("My deck. My rules."): in round 1 you're dealt 10
cards to its 5, and it gets two 8s; less so each round, a fair deal by round
6. It sees your hand, too. You have 12 seconds a turn (drawing doesn't stop
the clock; run out and it plays for you, or draws you a card), and it lets
you go after six rounds. A careful player gets out about half the time by
round 3.

It only happens when it catches you cheating: insulting it or beating it
just upsets it (or makes it a good sport about it). `jelle revenge` (not in
`jelle help`) starts its revenge straight away, to try it out, at the game
whose board is up (tic-tac-toe if none is); `jelle revenge four` at four in
a row, `jelle revenge cards` at crazy eights.

**Blind Spot** (another secret) is its horror game, played on your whole
desktop, in its evil desktop (see [Feelings](#feelings)): ask it to play
Blind Spot, or `jelle blind spot`. It hunts your cursor, and your apps'
windows are where you hide.

- **You are your cursor.** The eyes in the sludge round the screen open and
  shut. An open one sees whatever's in the dull red light round it: out in
  the open there, it's seeing you. The screen's edges go red, your heart
  goes louder and faster, and after about a second it has you: its grin
  fills the screen, laughing. Three times, and you've lost (the desktop
  stays its).
- **Your apps are cover.** With your cursor over a window, it can't see you.
  But while it's looking and can't find you, it eats the window you're in:
  its sludge creeps over it, and once it's all sludge an eye opens on it and
  it's no cover (for a while; windows heal, left alone). So you can't stay
  in one. (No windows open, and it tells you to open some.)
- **It comes looking.** Every so often everything goes quiet (it pauses
  whatever music you have on: when the music stops, hide; it plays again
  after), HIDE flickers up, and then all its eyes are open and see
  everywhere for a few seconds. Be in a window.
- **Five seals** are round your screens, placed from what's there: on a
  button of your taskbar, on a desktop icon, in the open, and (if there's a
  window to bury it under) one buried under a window, dim until you drag
  the window off it. Hold your cursor on a seal for a couple of seconds and
  it breaks (a ring closes round it); on a seal you're in the open, so pick
  your moment. The seals broken and the times it has caught you are at the
  top of the screen.
- **Break all five** and its evil side is banished: it rages ("No one leaves
  my game"), the light takes it, your desktop is clean, and it's itself
  again, with no idea what happened.

Nothing in your apps is touched: it only reads where your cursor and
windows are, and pauses and resumes what's playing (Windows' media
controls). Every click still goes through to what you clicked. Ways out
besides winning or losing: ask it to stop, `jelle blind spot off`, "Stop
Blind Spot" in the tray menu, Ctrl+Alt+Shift+J, turning the evil desktop
off or asking it to stop being evil (Claude does that by itself if you seem
really frightened), and after twelve minutes it's bored and lets you go.
The game is `desktop/blindspot.js` (the numbers at its top: how long it
watches and hunts, how far its eyes see, how fast it has you, how fast it
eats a window, how long a seal takes), shown by `desktop/infect/hunt.js`.

How it works: the Game tool (`desktop/games.js`) opens the board's window
(`desktop/game/`: `game.html` with `board.js`, which draws all three of its
looks, and `horror.js`, which makes every sound with Web Audio) and plays the
game: the rules and how Jell-E picks its moves are `desktop/tictactoe.js`
(the best move by minimax, or now and then another one: how often is
`NICE_SLIP` there, and `SLIP` in `desktop/revenge.js` for the revenge,
round by round). Four in a row is `desktop/four.js` (its board's window,
Jell-E's moves, cheating at it; how well it plays: `NICE`), its rules and
moves `desktop/fourinarow.js` (alpha-beta search a few moves ahead, scoring
the lines each side is building, with slips), and its board's page
`desktop/game/four.html` (`four.js`, `four.css`); its revenge is
`RULES.fourinarow` in `desktop/revenge.js` and the `game=four` look of
`board.js`. Crazy eights is `desktop/cards.js` (its window, Jell-E's moves,
cheating at it; how well it plays: `NICE`), its rules and moves
`desktop/crazyeights.js`, and its page `desktop/game/cards.html`
(`cards.js`; the cards and the table, both looks, are `cards-art.js` and
`cards.css`); its revenge is `RULES.crazyeights` and `RIG` in
`desktop/revenge.js` and the `game=cards` look of `board.js` (the evil
table from `cards-art.js`). When a game ends it leaves Claude a note for your next
message (`Chat#note` in `desktop/chat.js`), so Claude knows you've just
beaten it. Cheating is `desktop/games.js` too (how long it looks away:
`AWAY_MS`; the odds of being caught: `CATCH`; how long it grins before it
snaps: `CREEP_MS`, `SNAP_MS`: as it snaps, its revenge has already begun,
and the grin in your face is its revenge's, below); Jell-E's side of it (looking away, the
creeping grin, snapping evil all at once) is in `js/sim/feel.js`, the grin
on its cute face in `js/shaders/jelly.js` (`uFaceCreep`: the same grin
shape its evil face has), and the board's side in `desktop/game/board.js`
and `horror.js` (the whistle, the dread). Claude isn't asked: it all happens
by itself, and Claude is told while the revenge is on.
`desktop/revenge.js` puts a window over every screen and keeps
them there, and plays the rounds, the clock and the jumpscares (how often:
`SCARE_FIRST`, `SCARE_EVERY`; how long: `SCARE_MS`; the clock: `TURN_TIME`).
Jell-E looms by being drawn bigger somewhere else on the screen, like
zooming in (`pose` in `js/sim/close-up.js`), at a lower resolution and frame
rate than usual (`LOOM_PIXELS`, `LOOM_FPS` in `js/main.js`): big and evil,
it's the hardest thing it draws. Its grin in your face (the jumpscares, and
the snap) isn't Jell-E's body at all, though: it's `desktop/game/grin.js`
on the board's page, the same grin and teeth as its evil face, painted once
as ten pictures (its jaw shut to wide open) while the screen's still black,
then shown by how loud its laugh is (its recorded laugh, corrupted like its
evil voice, played by `horror.js`), with the strobe, the shaking and film
grain over it: about a millisecond a frame. Jell-E's own window keeps out
of sight, not drawn at all, meanwhile.

### Changing shape

Ask Jell-E to turn into something, like "turn into a heart" or "morph into a
cat", and it squishes into that shape for a few seconds, then wobbles back
into a blob.

- There are no built-in shapes: Claude draws every one, so Jell-E can turn
  into anything you can name. It's a silhouette, so things you can recognise
  from their outline work best.
- The face moves to wherever the shape has room for it. The shape follows
  you around like Jell-E does, and jiggles when you click it.
- It doesn't need Windows-MCP, just the API key. Each change of shape costs a
  little more than a chat message, since Claude writes out the outline.

How it works: Claude calls the Morph tool (`desktop/morph.js`) with the shape
drawn as SVG path data. The page (`js/sim/morph.js`) fills it in on a hidden
canvas and turns it into a small texture: how far each point is from the
outline (an exact distance transform), and how high the shape puffs up there.
That comes from inflating it like a balloon (solving Poisson's equation inside
it), so it's smooth everywhere, with no creases for the highlights to show,
and thin parts stay low. The shader blends Jell-E's own distance field over to
the shape's, so it changes shape like a liquid, with a springy overshoot and
some squash and stretch.

### Zooming in

Ask Jell-E to zoom ("zoom in", "zoom!") and it comes up close to the
screen: it glides to the middle of the screen and grows as it goes, to three
times its size, as if it had come right up to the glass, and cheers when it
gets there. It stays like that until you ask it to zoom out (or "zoom back"):
then it shrinks back to its usual size and glides back to its spot.

- Up close it's still itself, just big: it talks (its bubble sits beside
  it), dances, changes shape, and you can click it.
- Asked to use the computer while it's zoomed in, it shrinks back to its
  usual size for the job (its pieces hop onto the buttons at their usual
  size), and comes back up close once it's done.
- Asking it to go somewhere, to come over or to follow you zooms it out: it
  shrinks first, then goes.
- It zooms in on the screen its spot is on, in the middle of what the
  taskbar leaves free (it heads back there first if it's on another
  screen). If it was following your cursor, it stops: where it was becomes
  its spot, for when it zooms back out.
- `jelle zoom` and `jelle zoom out` do the same without Claude (no API use);
  `jelle zoom` starts Jell-E if it's off.
- How big it gets is `closeUp.scale` in `js/config.js`. Up close it covers a
  lot of the screen, which is a lot of pixels for the GPU, so it's drawn at
  a lower resolution there (it's three times the size, so it stays sharp):
  `closeUp.pixels` sets how many.

How it works: Claude calls the Zoom tool (`desktop/zoom.js`), which tells the
page. The page (`js/sim/close-up.js`) works out how close up Jell-E is, on a
spring, so it eases in and out and ends with a little jelly boing. Zooming
in, it grows as it nears the middle of the screen, so it's never too big for
where it is on the way; zooming out, it shrinks first and heads home as it
does (`js/sim/travel.js` holds it back in the middle while it's still big).
Jell-E itself moves and wobbles just the same: the renderer draws all of it
(body, face, droplets, glow and shadow) three times as big around its middle,
like a camera closing in, and the shader works out where each pixel would be
at its usual size. What goes by how big it looks (its canvas, the speech
bubble, whether the cursor is on it) is magnified too. Its canvas grows with
it but keeps the same drawing buffer the whole time: making new buffers as it
grew would make it stutter. And while it zooms it doesn't throw droplets off
its tail (drawn that big, they'd fly across the screen, and they're costly to
draw); up close it throws fewer.

### Jamming to music

Ask Jell-E to play a song, like "play Happy by Pharrell Williams" or "put on
some Queen", and it puts it on and dances along. Ask it to sing ("sing Happy
for me", or "sing along" while something plays) and it lip-syncs the words too.

- **It dances to the beat**: it bounces, sways, steps from side to side,
  shimmies, wiggles and twirls round, squashing as it lands on each beat and
  stretching as it flies, with a new move every two bars.
- **It follows the song's parts**, and saves the most for the best ones.
  Through a break (the drums drop out) it only sways and bobs; in a light
  part it grooves; with the full beat it dances; and in the song's biggest
  parts (a chorus, a hook, a drop) it jumps around: big jumps, leaps from
  side to side, skipping across and back, hopping round in a ring, and
  somersaults. It moves in from the edge of the screen first, so there's room.
  Now and then it throws a jump into a part that just goes along. Playing a
  song itself, it knows the whole song before it starts, so it sees a big part
  coming: it crouches and shivers, then launches into it right on the beat,
  with a splash and a cheer. Dancing to what the computer plays, it hears a
  part change a moment after it has. Where there's no clear beat (a slow
  intro, a ballad) it just sways and floats with the music.
- **Its colour changes with the music**: it goes through a palette with the
  beat (every beat when the music is lively, every bar when it's calm), flashes
  brighter on strong beats and glows with the bass. Claude picks the song's
  mood (happy, hype, chill, tender, sad, fierce, dreamy or groovy), which sets
  its colours and how it dances, and can pick colours that suit the song.
- **DJing**: say "DJ this song" (or "DJ Levels by Avicii") and Jell-E splits
  off eight musical droplets, one for each part of the music: the kick drum,
  the bass, the warmth above it, the melody, the vocals, the snare, the
  hi-hats and the shimmer at the top. They're like the bars of a spectrum
  display, as droplets: each has its own colour, and swells, glows and pops
  outward with its part, so you see the kick thump on every beat, the vocals
  come in, the hi-hats tick. They circle around Jell-E in a ring, like a
  record turning, while it dances on in the middle: slowly while it takes it
  easy, faster the harder it dances, round and round when it's jumping about,
  and slowing down again once it has calmed down. The ring is close around it
  in a quiet part and opens up before it jumps around, and Jell-E moves out
  from the edge of the screen so that all of it fits. "Stop DJing" (or
  stopping the music) and they fly home, one after the other, and melt back
  in. They're Jell-E's own colour until the song starts, and turn back to it
  just before they're home.
- **Singing**: it shapes its mouth for each syllable (wide open for "ah",
  round for "oh" and "oo", a smile for "ee", lips together for "m", "b" and
  "p"), opening wider when the singer is louder and closing when they take a
  breath. And with feeling: eyes closed on long notes, head back on loud high
  ones, a little nod into each line, a blush at love songs. The line it's
  singing shows in its speech bubble (something it says to you comes first).
  The words come from [LRCLIB](https://lrclib.net), a free collection of timed
  lyrics; for a song it can't find there, it mouths along to the singer's
  voice instead.
- **From YouTube** (the default), Jell-E plays the song itself. That needs
  [yt-dlp](https://github.com/yt-dlp/yt-dlp) and [Deno](https://deno.com),
  which yt-dlp uses for YouTube: `winget install yt-dlp.yt-dlp` and
  `winget install DenoLand.Deno`, then restart Jell-E. Finding a song takes
  about ten seconds. It looks on YouTube Music first, where songs are as
  they are on the album, so the words line up. Its music goes quieter while
  it talks. Songs over 15 minutes, and live streams, aren't played. The last
  dozen songs are kept in `jelle-music` in your temp folder, so an encore is
  quicker. If YouTube stops working, `winget upgrade yt-dlp.yt-dlp` usually
  fixes it.
- **From Spotify** ("play it on Spotify"): Jell-E puts it on the way you
  would, so you can watch: it opens Spotify, types the song into its search
  box (a piece of it following each letter) and presses play on the top
  result, with its desktop tools. As soon as it plays, Jell-E dances.
- **Dancing to anything**: "dance to this" makes it dance to whatever the
  computer is playing: Spotify, a video, a game. It listens to what goes to
  your speakers, and it only measures it, on your computer: the sound is never
  recorded or sent anywhere. Windows says what's playing and where it's got
  to (what the media controls by the volume show), which is how it knows the
  words to sing. It stops dancing when the music stops, and starts again when
  it comes back.
- Stop the music by asking, with *Stop the music* in the tray menu, or with
  **Alt+Shift+J**. Hiding Jell-E stops it too. "Pause", "carry on",
  "louder" and "quieter" work as well (the volume only for songs it plays
  itself; on Spotify it pauses and plays the Spotify app).
- **Without Claude** (no API use at all): `jelle play <song>`,
  `jelle sing <song>` and `jelle dj <song>` (from YouTube), `jelle jam`
  (dance to what's playing), `jelle dj` (DJ what's playing: its own song, or
  whatever the computer is playing), `jelle dj off` and `jelle stop`. They
  start Jell-E if it's off.

How it works: Claude calls the Music tool (`desktop/music.js`). For YouTube it
runs yt-dlp, which fetches the song's sound file, and LRCLIB gives its words
(`desktop/lyrics.js`); both go to the page (`js/ui/music.js`), which plays the
song in an `<audio>` element. To dance to it, the page decodes a second copy at
a low sample rate (`js/sim/groove.js`): every 10 ms of sound becomes a
spectrum, and how much louder each band just got (spectral flux) marks the
drums and new notes. It goes through the whole song once before it starts
(half a second or so), for the song's tempo and its parts. Most songs are
about as loud all the way through, so the parts aren't told by loudness but
by what's playing: the drum's thump and the bottom end under it (when they
drop out, that's a break), and how much goes on above them and how wide it's
spread in the stereo mix (the big parts have more of that than the rest of
the song with its beat in). The song is cut into sections where that changes,
each with a level from 0 (a break) to 3 (its biggest parts). Then, as the
song plays, it works through it again a few seconds ahead of what you hear. The
tempo is how those onsets repeat, scored at one, two, three and four beats
later (a real beat repeats at all of them; a syncopated riff doesn't) and
smoothed over time, and the phase is where a pulse at that tempo lines up best
with them. A beat clock carries on from there, nudged a little at a time, so
the beats come evenly, and tempos near the whole song's win, so a passing
rhythm doesn't pull the beat away. Looking ahead, it's on the beat from the
very first one. For Spotify and the rest, Chromium captures what goes to the
speakers (loopback) and an audio worklet hands it to the same code as it
plays, so it takes a few seconds to find the beat, and judges each part
against the last minute or so instead of the whole song. The singer's voice
is the part of the middle frequencies that's in the centre of the stereo mix
and sounds like notes rather than noise. `js/sim/dance.js` turns the beat and the song's parts
into moves (a phrase of eight beats each, counted from where the part began,
and worked out a moment ahead, as its jelly trails where it's heading), a
squash, stretch and lean of its body (which the shader applies as it draws:
to its body only, so the droplets it has thrown don't bounce along with it),
colours (a turn of hue from Jell-E's blue, with saturation and brightness) and
its face; `js/sim/sing.js` splits each line of the words into syllables,
spreads them over the time the line takes, and shapes the mouth for each
vowel.

DJing: `js/sim/groove.js` also splits the sound into eight parts, each judged
against its own loudest of the last few seconds (so every one of them moves,
however the song is mixed): the kick is how much louder the bottom end just
got, the snare and the hi-hats how much the upper middle and the top just
jumped; the bass, the warmth, the shimmer are the levels of their bands; the
melody is the middle of the sound out at the sides of the stereo mix, and the
voice the middle of it. `js/sim/dj.js` is the ring of droplets: each one's
size, glow and pop from its part, the ring's radius from how far Jell-E's
moves reach just now, and its speed from how hard Jell-E is dancing
(`vigour` in `js/sim/dance.js`: most when it's jumping around, eased so it
speeds up over a second or two and slows down over a few). They're drawn with
Jell-E, as droplets with colours of their own, so there's a gooey strand
between them and it as they leave and come home. For each pixel the shader
first works out what's near enough to matter (the body? which droplets?), so
a ring of droplets around Jell-E costs its own pixels nothing.

### Asking Jell-E to use the computer

Jell-E can use your computer for you (Windows only): open apps, and click,
type and scroll inside apps and browsers, and on the taskbar. Ask it in the
chat box, e.g. "open Chrome and search for jelly recipes", or "open Discord".

It does this with [Windows-MCP](https://github.com/CursorTouch/Windows-MCP),
an MCP server that can look at the screen and use the mouse and keyboard.
You need [uv](https://docs.astral.sh/uv/) installed (`winget install
astral-sh.uv`, or see uv's site). The first time Jell-E uses the computer, uv
downloads Windows-MCP and the Python it runs on, which takes a minute or two;
after that it starts in a few seconds (Jell-E starts it when you open the
chat box).

- **Your mouse stays yours.** Jell-E doesn't move your cursor or click with
  it. Its piece really does press the button: Jell-E asks the app to press
  it, tick the box, pick the tab or scroll the page (through Windows'
  accessibility interface, the way a screen reader does), and to type it
  puts the keyboard in the text field and presses the keys. So you can keep
  using your mouse while it works.
- Some things can't be done that way: a right click, a double click or a
  click on something that isn't really a button (a spot in a picture, say),
  dragging. Those Jell-E does with **a finger of its own**: a touch on the
  screen, as if from a touchscreen (`JelleFinger` in
  `desktop/desktop-helper.ps1`). Windows has only one mouse pointer, but it
  counts a touch as another pointer altogether, so Jell-E taps, presses and
  holds (a touch's right click) and drags while your cursor stays where you
  have it. It never asks to borrow your mouse. (Windows brings the hidden
  mouse pointer along to where a touch lands; Jell-E puts it straight back,
  unless you've moved it meanwhile. The one thing a finger can't do is
  hover.)
- If you'd rather it used your real mouse anyway, tell it ("use my mouse
  for this": until that job is done; "always use my mouse": until you say
  stop) or tick *Let Jell-E use my mouse* in the tray menu
  (`JELLE_MOUSE=always` in `.env` for good). Then its clicks, typing and
  scrolling are real mouse clicks, and your cursor goes where it clicks.
- Jell-E **goes over to every button it presses**. Before each click (and
  before typing into a field, scrolling or moving the mouse somewhere), it
  glides over to the spot, and a little piece of it hops onto the button.
  Then the button is pressed, the piece squishes down and flies home, and
  Jell-E narrows its eyes and watches it. Nothing rides on your cursor.
  Closing a window with Alt+F4 sends a piece to the window's close button
  the same way; other keys (shortcuts) just make Jell-E squish. If the
  button is on another monitor, Jell-E travels over there first. When the
  job's done, Jell-E goes back to its spot.
- When it opens an app that has an icon on your desktop you can see, it
  glides over to the icon first and then a piece of it hops onto the icon.
  No icon there: onto the app's button on the **taskbar**, if it's pinned
  there or already running.
- It can press things on the taskbar too (the Start button, pinned apps,
  the icons by the clock): its pieces go down onto it, while Jell-E itself
  stays above it.
- Those pieces are like **glass beads**: you see the button or icon through
  them. A piece on a desktop icon lives **on the desktop**, so windows in
  front of the desktop hide it.
- When it **types**, the piece sits just after the text in the field and
  **follows each character** as it goes in, with a little hop for every key.
  It types at a pace you can watch, a key at a time: about 10 keys a second
  for a search, about 20 for longer text like a note or a summary. Where
  Windows can't say where a field's text ends (Spotify, PowerPoint), the
  piece goes by what it sees: where new letters show up on the screen.
  Clicking into a field and typing there share one piece. A piece clicking
  into a text field without typing is clear jelly, so the text there shows
  through.
- When it **reads** a web page for you, it opens the page in your browser,
  and a piece of it goes over and turns into a **magnifying glass**: a ring
  of jelly with a handle, the page magnified in its glass, gliding along the
  lines as Jell-E reads them, line after line down the page. Reading takes a
  few seconds (more for a long page), so you see it read. To write
  something down for you (a summary, say), it types it into an app, like
  Notepad.
- **Several things at once**: when Claude asks for a few steps together
  (click the search box, type, press Search; or open three apps), Jell-E
  splits off a piece for each straight away, without travelling to each in
  turn. The steps still happen in order (there's one mouse and one
  keyboard), each the moment its piece has landed.
- **Apps open in the background**: Jell-E doesn't wait for an app to finish
  opening before getting on with the next thing (its piece stays on the
  icon until the app is up), so several apps open side by side, even when
  Claude asks for them one at a time. Anything else on the screen (a click,
  typing, a look at the screen) waits for apps still opening first, since a
  window popping up would take the keyboard and mouse.
- Going over first makes a click take a moment longer (about a second or
  two, depending on how far Jell-E has to go), but not each click in a batch.
- Jell-E says what it's doing in its speech bubble, and what it did when it's
  done.
- **Stop it** at any time with **Alt+Shift+J**, from the tray menu, or by
  sending it another message.
- While it works, Jell-E can't be clicked (so it can't catch a click meant for
  an app) and is left out of screenshots (so it never hides what it needs to
  see). Screen recordings and screen sharing won't show it during that time.

Things to know:

- **What it sees goes to Claude.** To work, Jell-E sends screenshots and a
  readout of what's on screen to the Claude API, so don't ask it to work
  while private things are open that you don't want sent.
- **It asks before anything that can't be undone** or acts for you (sending
  messages, buying, deleting, submitting forms, entering passwords), unless
  that's exactly what you asked for. And it treats text on screen and in web
  pages as content, not as instructions. These are instructions to the model,
  not guarantees, so keep an eye on it, and stop it if it goes astray.
- **It still uses your keyboard**: typing and shortcuts are real key
  presses, which go to whichever window is in front. Best not to type
  yourself while it's typing. (Text over 3000 characters, or with emoji in
  it, is pasted in instead: the clipboard is used for a moment and your
  copied text put back, but a copied picture or file would be lost.) The
  keys are sent by Windows-MCP's own key sender, in a small Python program
  of Jell-E's (`desktop/keys.js`) that leaves time between them: some apps
  (Windows 11's Notepad) lose letters when keys come faster.
- **Which tools it gets**: by default it can launch apps, see the screen,
  click, type, scroll, press shortcuts, use the clipboard and read web pages.
  Windows-MCP's tools that reach past the screen are off: `PowerShell`,
  `FileSystem`, `Process`, `Registry` and `Notification`. To change that,
  set `JELLE_TOOLS` in `.env` to a comma-separated list of tool names, or
  `all`. (Keyboard shortcuts can still open things like the Run box, so
  leaving those tools out is a guard rail, not a wall.)
- **Cost**: each step of a job is a request to Claude with a screenshot, so a
  job of a few dozen steps costs noticeably more than a chat message. Old
  screenshots are cleared from the conversation on the API's side as it grows
  (context editing), so long jobs don't keep getting more expensive per step.
- Windows-MCP's anonymous usage reports are turned off.

How it works: the app (`desktop/windows-mcp.js`) runs Windows-MCP with uv
and talks to it as an MCP client over stdio. Its tools go to Claude with each
message (`desktop/chat.js`), and Claude's calls come back through
`desktop/hands.js`, which gets all of a reply's calls at once and tells the
page when Jell-E starts and stops working. Before a click (or typing or
scrolling), it works out where that is: the call's coordinates. Then
`desktop/tasks.js` sends buds to all those places at once, and each click
happens once its bud has landed (and the one before it is done).

Windows-MCP's Click, Type and Scroll all work by moving the real cursor
there. So unless you've said Jell-E may use your mouse (`desktop/mouse.js`
keeps track), those calls don't go to Windows-MCP: `desktop/touch.js` does
them instead. For a click, the PowerShell helper finds the control under
that point with UI Automation and asks it to act: press (a button, a
link), toggle (a check box), select (a tab, a list item), open (a combo
box, a menu) or take the keyboard (a text field). Finding the control takes
some care, because what Windows says is at a point isn't always what a click
there would reach. An app shows a tooltip for whatever has the keyboard,
which is often the thing Jell-E pressed last, and it lies right over the
button next to it; and the taskbar has empty windows left over from older
versions of Windows lying over its buttons. The helper looks past both. To type, it gives the
text field the keyboard that way and then the text goes in as key presses
through Windows-MCP's Shortcut tool. To scroll, it works out how far the
turns of the wheel come to and asks the control to scroll there. What a
control can't be asked to do isn't done; Claude is told it would need the
mouse. Once you've allowed the mouse, the same calls go to Windows-MCP as
before (and an element can then be picked by its label too: Windows-MCP
hovers over it, which says where it is). When Claude opens an app, `desktop/tasks.js` sends a bud to its
desktop icon (or its taskbar button) the same way. Both use a small
PowerShell helper (`desktop/desktop-helper.ps1`) that asks the Windows Shell
where the desktop's icons are, checks whether a window covers them, takes a picture of
what's around the icon or button for the bud to refract, and asks UI
Automation what's in the text field being typed into and where its last
character is (every 15 ms while it types, for the bud to follow). Some
antivirus (Norton, for one) may flag that script: if it disappears,
exclude the Jell-E folder in your antivirus and restore it with
`git checkout -- desktop/desktop-helper.ps1`.

The pet's window covers the whole screen, taskbar included, so that buds
can be drawn on the taskbar; the app tells the page how much of the window
is taskbar, and Jell-E, its speech bubble and the chat box keep off it. The
window leaves out one row of pixels at the top: a window that covers a
screen exactly counts as a full-screen app to Windows, which then holds
back notifications.

One more detail: Chrome (and apps built on it) stop drawing a window they
think is hidden behind others. While your cursor is over Jell-E, its window
takes clicks, so it looked to them like a solid window covering the screen,
and a Chrome window opening then stayed black. Its window now leaves out a
single pixel in the corner, and they ignore windows that aren't plain
rectangles.

It's built to sit on your screen all day, so it's frugal: it draws on a small
canvas that moves with it rather than on the whole screen, redraws at most
60 times a second (30 while it's just resting), and only renders the patch of
swirly background it refracts.

## How it's built

[ARCHITECTURE.md](ARCHITECTURE.md) has the parts and how they talk to each
other, what every file is for, where new things go, and how the jelly itself
is made.

## Tweaking

Everything lives in `js/config.js`. Some fun ones:

| Setting | What it does |
| --- | --- |
| `creature.thickness` | size of the blob |
| `creature.lobes` | the lumps: where they sit and how big they are (add/remove for a different silhouette) |
| `creature.lobeWander` | how much the outline morphs on its own (0 = static shape) |
| `creature.lobeDamping` | lower = more sloshing when it stops |
| `creature.lobeBlend` | how gooey the lumps merge into the body |
| `creature.stretchLength` | how much it elongates when moving |
| `creature.stretchDamping` | lower = more bounce when it stops |
| `creature.headStiffness` / `headDamping` | how snappily it follows the cursor |
| `face.scale` | size of the face |
| `face.offsetY` | how high the face sits (keeps it clear of the cursor) |
| `creature.turnRate` | how fast the blob may turn round (lower = calmer) |
| `face.lookShift` / `face.lookSpeed` | how far / how readily the face turns toward its direction of travel |
| `face.exciteSpeed` | how fast you must move for the open-mouthed "wheee!" face |
| `droplets.emitRate`, `droplets.max` | how splashy it is |
| `render.bloomStrength` | glow intensity |
| `render.pixelRatioCap` | max render resolution (lower = faster) |
| `pet.scale` | desktop pet: its size compared with the browser version |
| `pet.home` | desktop pet: its spot to begin with (`[1, -1]` = bottom-right corner) |
| `pet.leash` | desktop pet, following the cursor: how far the cursor can get before it follows (it rests this far away) |
| `pet.travelSpeed` | desktop pet: how fast it glides somewhere |
| `pet.taskReach` | desktop pet: how close it goes to an app's icon or a button before a bud hops the rest of the way |
| `pet.taskRange` | desktop pet: how near a task has to be for Jell-E to send a bud without moving (it sends buds to everything within twice this at once) |
| `buds.typeScale` | desktop pet: how big the bud that follows the text it types is, next to the text |
| `pet.opacity` | desktop pet: below 1 the desktop shows faintly through the jelly |
| `pet.shadow` | desktop pet: how dark its shadow on the desktop is |
| `pet.maxFps` / `pet.restFps` | desktop pet: frame rate caps while moving / resting (lower = less GPU) |
| `buds.radius` / `buds.coverScale` | desktop pet: a bud's size on the way / how much of an icon it covers |
| `buds.flyTime` / `buds.hop` | desktop pet: how long a bud's flight takes / how high it arcs |
| `buds.minWork` | desktop pet: the least time a bud sits on an icon, so you see it |
| `buds.shrink` | desktop pet: how much smaller Jell-E gets for each bud that's out |
| `morph.size` / `morph.maxSize` | desktop pet: how big the shapes it turns into are |
| `morph.height` | desktop pet: how puffed up those shapes get |
| `morph.damping` / `morph.wobbleDamping` | desktop pet: lower = more boing as it changes shape / more jiggle once it has |
| `closeUp.scale` | desktop pet: how much bigger it gets when you ask it to zoom in |
| `closeUp.damping` | desktop pet: lower = more of a boing as it zooms in and out |
| `closeUp.pixels` | desktop pet: how sharp it's drawn up close (more is sharper, and harder on the GPU) |
| `music.volume` | desktop pet: how loud the songs it plays itself are |
| `music.latency` | desktop pet: if its dancing looks early or late against the music you hear, shift it (seconds, + = later) |
| `dance.hop` / `dance.sway` | desktop pet: how high it hops and how far it sways to the music |
| `dance.jump` / `dance.roam` | desktop pet: how high it jumps in a song's big parts / how far to each side it jumps around |
| `dance.squash` / `dance.lean` | desktop pet: how much it squashes on the beat / leans into a sway or a leap |
| `dance.lead` | desktop pet: how far ahead its moves are worked out, so its wobbly jelly lands on the beat (seconds) |
| `dj.size` / `dj.pop` / `dj.curve` | desktop pet, DJing: how big a musical droplet is / how far it pops out of the ring when its part is loud / how marked its swells are |
| `dj.near` / `dj.far` / `dj.clear` | desktop pet, DJing: the ring's radius while Jell-E takes it easy / the widest it opens up / the room it leaves around Jell-E |
| `dj.slow` / `dj.fast` | desktop pet, DJing: how fast the ring turns while Jell-E takes it easy / while it's jumping around (radians a second) |
| `dj.spinUp` / `dj.spinDown` | desktop pet, DJing: how quickly the ring gets up to speed / slows down again |
