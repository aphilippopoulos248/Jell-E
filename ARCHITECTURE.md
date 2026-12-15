# How Jell-E is built

What Jell-E does, and how to use it, is in [README.md](README.md). This is for
working on it: the parts, how they talk, where things go, and how the
interesting bits work. Each file also starts with a comment saying what it
does and why; this page is the map, the files are the detail.

- [The big picture](#the-big-picture)
- [The windows and their bridges](#the-windows-and-their-bridges)
- [The other processes](#the-other-processes)
- [How things flow](#how-things-flow)
- [Project layout](#project-layout)
- [Working on it](#working-on-it)
- [How the jelly is made](#how-the-jelly-is-made)

## The big picture

Jell-E is one page that runs in two places:

- **In a browser**: `index.html` and the scripts in `js/`. No build step, no
  server, nothing else.
- **On the desktop**: the same scripts, plus the pet's own, in a see-through
  window of an [Electron](https://www.electronjs.org/) app (`desktop/`).
  Everything that reaches outside the page is the app's: the API keys,
  Claude, the voice, using the computer, the other windows.

```
   `jelle` command
   desktop/cli.js
         │ --jelle=<command>
         ▼
 ┌─ the app: Electron's main process ───────────────┐
 │  main.js      puts the parts together            │
 │  chat.js      Claude, and its tool calls         │──► Claude API, or Claude Code
 │  voice.js     saying it out loud                 │──► ElevenLabs
 │  hands.js     using the computer                 │──► Windows-MCP, desktop-helper.ps1
 │  ears.js      "Hey Jell-E"                       │──► ears-worker.js
 │  music.js, lyrics.js                             │──► yt-dlp, LRCLIB
 │  games.js, revenge.js, infect.js, blindspot.js   │
 │               games, and windows of their own    │
 └───────────────────────┬──────────────────────────┘
                         │ 'jelle:...' messages, through a bridge (*preload.js)
                         ▼
   the pages: the pet (js/), the chat box, game boards, the evil desktop
```

Three rules keep it tidy:

1. **A page never uses Node, and the app never draws.** They only talk
   through the bridges.
2. **`main.js` wires, modules do.** `start()` makes each part and hands it
   what it needs (other parts, or small functions like `say` and `feel`).
   Modules don't reach for each other's insides (`_names` are private), and
   nothing in `desktop/` requires `main.js`.
3. **What Claude can do is a tool; what you can type is a command.** Both go
   to the module whose feature it is: neither has code of its own for it.

## The windows and their bridges

Every window is made with `SEE_THROUGH` (`desktop/util.js`), and has one
bridge: the preload script that lists, with comments, every message its page
can send or get.

| Window | Made by | Page | Bridge (in the page) |
| --- | --- | --- | --- |
| The pet: over one whole screen, clicks go through it | `main.js` | `desktop/pet.html` + `js/` | `preload.js` (`jelleDesktop`) |
| The chat box under it | `main.js` | `desktop/prompt.html` | `prompt-preload.js` (`jelleChat`) |
| A game's board | `games.js`, `four.js`, `cards.js` | `desktop/game/` | `game-preload.js` (`jelleGame`) |
| Its revenge: one over each screen | `revenge.js` | `desktop/game/game.html` | `game-preload.js` (`jelleGame`) |
| The evil desktop: three for each screen (under the icons, over them, on top of everything) | `infect.js` | `desktop/infect/infect.html` | `infect-preload.js` (`jelleInfect`) |

The game and evil desktop windows only exist while they're needed.
Windows that cover a screen are titled `Jell-E`, which is how Claude knows to
ignore them when it looks at the screen.

Some code is shared between windows on purpose: the evil desktop uses the
games' sounds and grin (`desktop/game/horror.js`, `grin.js`) and the pet's
voice corrupter (`js/ui/corrupt.js`).

## The other processes

| Process | Started by | Talks over | For |
| --- | --- | --- | --- |
| `desktop-helper.ps1` (PowerShell) | `desktop-helper.js` | stdin/stdout, a JSON line each way | seeing the desktop (icons, windows, text fields), pressing things without the mouse |
| Windows-MCP (Python, through `uvx`) | `windows-mcp.js` | MCP over stdio | seeing and using apps |
| Its key sender (Python, through `uvx`) | `keys.js` | stdin/stdout | typing at a pace apps keep up with |
| `ears-worker.js` (Electron utility process) | `ears.js` | messages | speech recognition, on this computer |
| Claude Code (`claude -p`) | `claude-code.js` | stdio; its tools come back through `claude-code-pipe.js` and a named pipe | thinking with your subscription instead of the API key |
| `yt-dlp` | `music.js` | stdio | fetching a song |

The slow ones start when they're likely to be needed (`warm()`: the chat box
opens, or you say "Hey Jell-E") and quit after a while without use. Local
links are pipes, never HTTP on localhost, which some antivirus software
rewrites on the way.

## How things flow

**You say something.** The chat box or `ears.js` → `say()` in `main.js` →
`chat.js` → Claude. The reply streams back as events (`text`, `feel`,
`done`...). `main.js` (`onSpeech`) sends them to the pet's page for the
bubble and the body, and to `voice.js` for the sound. A feeling is a tag like
`[celebrate 2]` at the start of a reply, taken out by `feel.js`.

**Claude uses a tool.** `chat.js` → `hands.runAll()`. Jell-E's own tools
(`ownTools` in `main.js`) go to their module's `run(input)`. The rest are
Windows-MCP's: `tasks.js` first sends a piece of Jell-E to the button, then
`touch.js` presses it without your mouse (or, if you've allowed it,
Windows-MCP clicks).

**You type a `jelle` command.** `cli.js` launches the app with
`--jelle=<command>`. If Jell-E is already on, that second copy hands the
command to the first, prints one line and quits. `commands.js` lists the
commands; `DO` in `main.js` does them, the same way whether Jell-E was on or
the command started it.

**Claude needs to know what's going on.** A module's `context()` goes with
every message while something is on (a game, the evil desktop);
`chat.note()` tells it once about something that happened.

**Who decides whether it's evil.** Usually Claude's feelings do, but three
modules can hold it evil: `revenge.js` (`games.locked`) first, then
`blindspot.js`, then `infect.js`. `fromClaude` in `main.js` is where that's
settled: while one of them holds it, other feelings are left out, and
`[evil off]` ends it. Blind Spot lives inside the evil desktop: it starts it,
and `infect.js` tells it when the desktop goes (`infection.game`).

## Project layout

```
Jell-E/
├── index.html              page shell, loads the scripts in order
├── README.md              what Jell-E does and how to use it
├── ARCHITECTURE.md         this page
├── package.json            for the desktop pet (`npm start`)
├── .env.example            settings for the desktop pet (copy to .env, add your API keys)
├── .gitattributes          line endings: LF everywhere
├── sounds/
│   └── evil-laugh.mp3      its evil laugh, in its own voice (desktop/voice.js)
├── css/
│   └── style.css           full-screen canvas, corner caption, fallback message, speech bubble
├── desktop/                the desktop pet (Electron)
│   ├── main.js             the overlay window, cursor feed, click-through, tray icon, chat box; puts the parts below together
│   ├── cli.js              the `jelle` command: what you type → one of the app's commands (`jelle help`)
│   ├── commands.js         the app's commands: what each one is, and what it prints
│   ├── preload.js          bridge between the pet's page and the app (window.jelleDesktop)
│   ├── pet.html            page for the overlay: the same scripts as index.html, plus the pet's own
│   ├── settings.js         reads .env: the API keys, which model, which tools, which voice; saves the switches
│   ├── util.js             small helpers the app's modules share, and the options all its windows have
│   ├── chat.js             what Jell-E says: talks to Claude, streams the replies, runs its tool calls
│   ├── feel.js             its feelings: what Claude is told about them, and taking their tags out of a reply
│   ├── claude-code.js      the same through Claude Code, on your Claude subscription (`jelle sub`), with Jell-E's tools
│   ├── claude-code-pipe.js the tool server Claude Code starts: a pipe back to Jell-E
│   ├── voice.js            Jell-E saying it out loud: has ElevenLabs speak each sentence, sends the sound to the page
│   ├── ears.js             Jell-E hearing you: "Hey Jell-E" and "Bye Jell-E", what you say goes to chat.js; downloads its ears
│   ├── ears-worker.js      the speech recognition (sherpa-onnx), in a process of its own
│   ├── music.js            the Music tool: songs from YouTube (yt-dlp), Spotify, what's playing; `jelle play`/`sing`/`jam`/`stop`
│   ├── lyrics.js           a song's words, timed line by line (from LRCLIB), for singing along
│   ├── hands.js            Jell-E using the computer: runs Claude's tool calls, buds on the buttons it presses, stopping
│   ├── mouse.js            the Mouse tool: whether Jell-E may use your mouse (not unless you say so)
│   ├── touch.js            clicking, typing and scrolling without the mouse
│   ├── keys.js             typing a key at a time, at a pace apps keep up with (Windows-MCP's key sender)
│   ├── windows-mcp.js      runs Windows-MCP (with uv) and talks to it as an MCP client
│   ├── morph.js            the Morph tool: Claude draws a shape for Jell-E to turn into
│   ├── zoom.js             the Zoom tool: up close in the middle of the screen, and back (`jelle zoom`)
│   ├── games.js            the Game tool: tic-tac-toe in a window of its own, Jell-E's moves, cheating and getting caught, its notes for Claude (`jelle tictactoe`)
│   ├── tictactoe.js        tic-tac-toe's rules, and how Jell-E picks its moves (minimax, with slips)
│   ├── four.js             four in a row in a window of its own: Jell-E's moves, cheating at it (`jelle four`)
│   ├── cards.js            crazy eights in a window of its own: Jell-E's moves, cheating at it (`jelle cards`)
│   ├── crazyeights.js      crazy eights' rules, and how Jell-E picks its cards (with slips; rigged in its revenge)
│   ├── fourinarow.js       four in a row's rules, and how Jell-E picks its moves (alpha-beta search, with slips)
│   ├── revenge.js          its revenge (at any of the games): every screen taken over until you beat it, the clock, the jumpscares, the ways out
│   ├── game-preload.js     bridge between a game's window and the app (window.jelleGame)
│   ├── game/               a game's window: game.html, board.js (the board, cute or demonic, and the dark of the other screens), game.css, horror.js (its sounds), grin.js (its grin in your face, the jumpscares); four.html, four.js, four.css (four in a row's board); cards.html, cards.js, cards-art.js, cards.css (crazy eights' table and cards, cute and evil)
│   ├── infect.js           the EvilDesktop tool: its sludge over every screen; what's where (icons, windows, taskbar) for its pages
│   ├── blindspot.js        the BlindSpot tool: its game there, hunting your cursor (the rules, the seals, the tick)
│   ├── infect-preload.js   bridge between the evil desktop's windows and the app (window.jelleInfect)
│   ├── infect/             the evil desktop's page: infect.html, sludge.js (the sludge), haunt.js (the sigil, claws, eyes, words), hunt.js (Blind Spot on the screen)
│   ├── go.js               the Go tool: following the cursor, staying, going somewhere
│   ├── screens.js          which monitor Jell-E is on (its window covers it, taskbar and all), and travelling between them
│   ├── tasks.js            sends a bud to an app's desktop icon or taskbar button, or a button, before Jell-E uses it
│   ├── desktop-helper.js   runs desktop-helper.ps1 and talks to it
│   ├── desktop-helper.ps1  where icons, taskbar buttons, windows and text fields are; pressing and scrolling things without the mouse; what's playing
│   ├── prompt.html         the chat box that pops up under Jell-E
│   ├── prompt-preload.js   bridge between the chat box and the app (window.jelleChat)
│   └── icon.js             draws the tray icon in code
└── js/
    ├── config.js           ★ every tunable number (size, stretch, face, bloom…)
    ├── main.js             entry point: wires input → simulation → renderer, runs the loop
    ├── core/
    │   ├── math.js         small maths helpers (clamp, smoothstep, …)
    │   ├── gl.js           WebGL 2 helpers (shader programs, render targets)
    │   ├── pointer.js      mouse / touch position in world units
    │   └── fft.js          fast Fourier transform (for listening to music)
    ├── sim/
    │   ├── creature.js     soft-body physics of the blob (spring head, Verlet body, lobes)
    │   ├── face.js         where the face sits, where it looks, and its expressions
    │   ├── droplets.js     splash droplets (emit, cohesion, evaporation)
    │   ├── buds.js         desktop pet: the pieces Jell-E splits off to do tasks
    │   ├── morph.js        desktop pet: turning into a shape (outline → distance field + balloon-like puff)
    │   ├── close-up.js     desktop pet: zooming in: how close up it is, drawn bigger around its middle
    │   ├── travel.js       desktop pet: where Jell-E goes (its spot, following, trips to tasks, crossing screens)
    │   ├── groove.js       desktop pet: hearing music: the beat (tempo and phase), a song's parts (breaks, big parts), the kick, bass, melody, vocals and the rest, how loud it is
    │   ├── dance.js        desktop pet: dancing to it: the moves for each part of a song, jumping around, squash and stretch, colours, its face
    │   ├── feel.js         desktop pet: acting out its feelings (celebrating, comforting, upset, scared, evil...)
    │   ├── dj.js           desktop pet: DJing: the ring of eight musical droplets, each moving to its part of the music
    │   └── sing.js         desktop pet: singing along: syllables, mouth shapes, feeling
    ├── render/
    │   ├── renderer.js     render passes: background → jelly → bloom → screen
    │   └── bud-views.js    desktop pet: a small canvas for each bud that's away from Jell-E
    ├── ui/
    │   ├── speech.js       desktop pet: the speech bubble that follows Jell-E
    │   ├── voice.js        desktop pet: plays what Jell-E says out loud, and how loud it is right now (for the mouth)
    │   ├── corrupt.js      desktop pet: its evil voice: broken up before it's played (the evil desktop and its revenge use it too)
    │   ├── sfx.js          desktop pet: sounds made on the spot: talking without a voice, its made-up laugh
    │   ├── music.js        desktop pet: plays songs, listens to the computer's sound, feeds groove.js
    │   ├── ears.js         desktop pet: the microphone, sent to the app at 16 kHz; how loud you are; the chimes
    │   └── caption.js      desktop pet: the caption beside Jell-E with what it hears you say
    └── shaders/
        ├── fullscreen.js   shared vertex shader
        ├── background.js   procedural swirl of blue silk sheets
        ├── jelly.js        the blob: signed distance field, glass shading, the face
        └── post.js         bloom and final tone mapping
```

The scripts are plain (non-module) scripts sharing one `window.JellE` namespace,
so the page also works when opened straight from disk (`file://`).
The desktop pet runs the very same scripts, plus a few of its own; `js/main.js`
notices the app's `window.jelleDesktop` bridge and switches to pet mode.

## Working on it

There are two halves. `js/` is the page: it runs in the browser and in the
pet's window, so it can't use Node. `desktop/` is the Electron app around it
(plain Node modules), which is where the API keys, Windows-MCP and anything
else that reaches outside the page lives. They only talk through the bridge
in `desktop/preload.js` (the other windows have [bridges of their
own](#the-windows-and-their-bridges)). `npm start` runs the pet attached to
the terminal, so you see its logs.

Changed something in `desktop/` or `js/`: restart Jell-E (`jelle off`, then
`jelle`).

Where things go:

- **A new page script**: a file in `js/` under what it is (`core`, `sim`,
  `render`, `ui`, `shaders`), wrapped like the others, adding itself to
  `window.JellE`. Add its `<script>` tag to **both** `index.html` and
  `desktop/pet.html`, above the scripts that use it (the order matters;
  pet-only scripts go in `pet.html` alone). `js/main.js` only wires things
  together: behaviour belongs in a file of its own.
- **Numbers you might tune** go in `js/config.js`. A number that's part of
  how something works stays a named constant at the top of its file.
- **Shared helpers**: `J.math` (`js/core/math.js`) on the pet's page and
  `desktop/util.js` in the app, rather than another copy of `clamp`. (The
  other windows' pages don't load `js/core/`: they keep the one or two lines
  they need.)
- **A limit shared with a shader** (like `MAX_DROPS`) is written once, in
  the shader's `.js` file, and pasted into the GLSL from there.
- **A message between the app and a page**: a `jelle:…` channel. Add it to
  that window's bridge (for the pet, `desktop/preload.js`; the bridge is the
  list of them all, with what each carries), send it with `sendTo`
  (`desktop/util.js`) or listen for it in the module whose feature it is, and
  handle it on the page (for the pet, in `js/main.js`).
- **A new tool of Jell-E's own** (like Morph, Go and Mouse): a module in `desktop/`
  with a class that has `tool` (the definition Claude gets) and
  `run(input)` (does a call and resolves with `{ ok, content }`, see
  `toolResult` in `desktop/util.js`). Add it to `ownTools` in
  `desktop/main.js`; if Claude needs telling when to use it, say so in the
  system prompt in `desktop/chat.js`.
- **A new `jelle` command**: a line in `desktop/commands.js`, and what you
  type for it in `desktop/cli.js` (`COMMANDS`, and `HELP` unless it's a
  secret). Only a new kind of command needs anything in `desktop/main.js` (an
  entry in `DO`).
- **A new window**: `...SEE_THROUGH` from `desktop/util.js`, a bridge of its
  own if it isn't a game's board, and the title `Jell-E` if it covers the
  screen. Anything that takes over the screen needs ways out: see the list at
  the top of `desktop/revenge.js`.
- **Something to clean up on quitting** (a process, a server, a shortcut): a
  `stop()`, added to `stops` in `desktop/main.js`.
- **A new setting**: a line in `.env.example`, read in `desktop/settings.js`.
- **Something new to ask about the desktop**: a case in the switch at the
  bottom of `desktop/desktop-helper.ps1`, a few lines in the list at its
  top, and a call from `desktop/tasks.js` (looking) or `desktop/touch.js`
  (pressing). The helper never moves the mouse or sends keys: those are
  Windows-MCP's.
- **The mouse rule**: anything new that would move or click the real mouse
  has to go through `desktop/hands.js`, which checks `mouse.allowed` first.
  If Windows-MCP gains another tool that uses the mouse, add it to
  `MOUSE_TOOLS` in `desktop/touch.js` (and say there what to do instead).
- **A newer Windows-MCP**: `VERSION` and the tool lists in
  `desktop/windows-mcp.js`, and the tool names `desktop/hands.js` goes by
  (`POINTED`, `TYPING`, `ACTS`), in case any were renamed. Typing without
  the mouse leans on how its Shortcut tool reads keys (`keysFor` in
  `desktop/touch.js`): check that still types what it's given.

### Checking a change

There are no automated tests. What's worth checking by hand: that
`index.html` still works on its own in a browser, that the pet starts
(`npm start` shows errors), and that whatever you changed works both by
asking for it and by its command. Windows-only parts (the helper, Windows-MCP,
the evil desktop) have only been run on Windows 11.

## How the jelly is made

**Physics** (`js/sim/creature.js`): the blob's core is a short chain of 7
nodes. The front node is pulled to the cursor by a damped spring. The rest
follow using Verlet integration with soft distance constraints and Laplacian
smoothing, which only ever removes curvature, so the body can't whip or fold.
The chain's length is a bouncy spring driven by the head's speed, so the blob
stretches when it moves and squashes when it stops. Radii shrink as it
stretches to keep the volume believable.

The blob also keeps a **heading**: the direction it faces. It turns toward
the smoothed direction of travel, but only once it's really moving, and never
faster than `turnRate`. The lobes are laid out in this heading frame rather than
along the spine. The spine is so short at rest that the tiniest mouse movement
could flip it round, and the lobes used to spin with it.

Around the core sit a few **lobes**: separate little masses on underdamped
springs, anchored along the body. Because they have inertia they trail behind,
slide around in turns and slosh when the blob stops, which makes it move like
liquid. Their anchors and sizes also drift slowly, so the outline is always
lumpy and changing. At speed they tuck in toward the axis, so a moving blob
reads as a smooth teardrop rather than a cloud.

**Centring**: each frame the blob's silhouette is sampled on a small grid to
find its centre of area. The head aims ahead of the cursor by exactly the
distance that puts the *resting* shape's centre on the cursor. It deliberately
uses the rest length and where the lobes want to be, not where they are, so
stretching and sloshing can't push the target ahead and cause overshoot.

**Face** (`js/sim/face.js` and `faceInk()` in `js/shaders/jelly.js`): the
face springs along with the blob's centre (moving toward the head as it
stretches) and looks the way the blob is travelling. It slides that way and
shifts its features a bit further, which reads as the head turning. A check
against the silhouette keeps the eyes and mouth from ever sliding off the
edge. The nearer eye also
grows slightly. A small state machine picks the expression (rest, moving,
peek, giggle, cheer) and eases between them: eyes morph between `^` arcs and
open sparkly ovals, the mouth between `ω` and an open smile with a tongue, and
the joy marks pop in on a bouncy spring. Everything is drawn as 2D distance
fields, slightly lensed by the curved surface, on top of the glossy
reflections with just a faint sheen over it, so a highlight never hides an eye.

**Shape** (`js/shaders/jelly.js`): each core node, plus a spline midpoint
between neighbours, becomes a sphere. The spheres are merged with a normalised
exponential soft-min, which gives one perfectly smooth surface (mirror-like
highlights show every kink, so this matters). Lobes and droplets are blended in
with a polynomial smooth-min, which gives the gooey joins and stretchy strands.

**Rendering**: the camera looks straight down at a shape that's symmetric
around its middle plane. A pixel is on the blob exactly when the distance
field at depth 0 is negative, so each pixel needs one test plus a short
bisection for the surface height, with no general ray marching. The shading
then layers:
refraction of the wallpaper (with colour dispersion and a frosted blur from
mipmaps), Beer–Lambert absorption, milky scattering, a caustic line inside the
lower edge, the face, Fresnel reflections of soft-box lights, a horizon rim,
thin-film iridescence, an outer glow and a soft drop shadow. HDR bloom and a
neutral tone mapper finish it off.

**Performance**: only pixels inside the blob's bounding box run the jelly
shader. If the frame rate drops below `render.targetFps`, the resolution is
lowered automatically (down to `render.minScale`).

**Desktop pet** (`desktop/` and the `pet` parts of the code): the app opens a
transparent, always-on-top window over the screen that ignores the mouse. The
window can't see the cursor, so every frame the page asks the app where it is.
When the cursor is over Jell-E the page tells the app to stop ignoring the
mouse, so that one click lands on Jell-E. The renderer then works in world
units scaled by `pet.scale` and draws with transparency: premultiplied colour
plus alpha all the way through, with the glow and bloom given just enough
alpha to show up as light over whatever is underneath. There's no wallpaper
to refract, so Jell-E refracts a small patch of the swirl that travels along
with it, lagging a little when it moves. That patch is blurred more than in
the browser: the swirl's crisp sheet edges, seen only through the jelly,
looked like a seam with rainbow fringes.

The canvas itself is only a rectangle fitted around Jell-E and its droplets,
which moves with it (snapped to whole pixels). It grows at once when droplets
fly further and shrinks back a moment after they're gone. A transparent
canvas covering the whole screen costs a lot of GPU time just to composite
each frame, even with nothing on it. On a laptop's integrated GPU, the small
canvas plus the frame rate caps took the pet from about 75% GPU use to about
6% while resting (around 25% while racing around with droplets flying).

**Getting around** (`js/sim/travel.js`): the pet doesn't chase the cursor
like the browser version does. Each frame it works out the point Jell-E is
heading for (its spot, a little way behind the cursor it's following, or
just short of the next button to press) and glides that point along: up to
speed, cruising, then braking to arrive. The blob's head is pulled toward
the point as usual, so Jell-E stretches as it sets off and wobbles to a stop.
To get to another monitor it heads past the edge the two share, the app
moves the window over once it's out of sight, and it comes in from the
matching edge.

**Buds** (`js/sim/buds.js`, `js/render/bud-views.js`): a bud is a core sphere
plus three lumps that churn around it, and trail behind it like a teardrop
when it flies. Near Jell-E it's drawn as part of Jell-E's body, with the same
smooth blend as the droplets, which gives the stretchy strand when it pinches
off or melts back in. Once it's away, it moves to a small canvas of its own,
drawn by a second renderer the same way. That way Jell-E's canvas never has
to stretch across the screen to reach an icon. The swap happens within one
frame, after the strand has snapped, so you can't see it.

**Voice** (`desktop/voice.js`, `js/ui/voice.js`): the app follows the reply
as Claude writes it and, each time a sentence is finished, has ElevenLabs
speak everything that's ready, one request at a time, with the end of what
came before sent along so the next bit follows on naturally. The sound comes
back as MP3 and goes to the page, which plays the pieces one after another.
The page measures how loud the voice is at each frame, and that opens and
closes the mouth. The sound output is only held open while Jell-E is
speaking: left open all day, it could keep the computer from going to sleep.
A higher voice (`JELLE_VOICE_PITCH`) is made the way a tape played fast is:
ElevenLabs is asked to speak that much more slowly, and the page plays the
sound back that much faster, so it comes out higher, and smaller-sounding,
at its usual pace.
