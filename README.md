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

Jell-E can also float over your desktop and your other windows, following
your cursor around. It's a small [Electron](https://www.electronjs.org/) app
around the same code (tested on Windows 11). You need [Node.js](https://nodejs.org/).

```
npm install     # once, downloads Electron
npm link        # once, adds the `jelle` command
```

Then, from any terminal:

```
jelle           # turn Jell-E on, or off if it's already on
jelle on
jelle off
```

`jelle` returns straight away and Jell-E keeps running without a terminal.
"Off" quits it completely. (`npm start` also starts it, attached to the
terminal, which is handy for seeing its logs while working on it.)

- It's half the size of the browser version and keeps a little distance:
  it stays put while your cursor is nearby (and watches it), and trails
  behind it when you move further away. So it never covers what you're
  pointing at.
- Clicks go straight through to whatever is underneath, except right on
  Jell-E: **click it** for a cheer. It never takes the keyboard focus.
- It follows your cursor onto other monitors.
- Its **tray icon** (a little blue blob by the clock; it may be hidden under
  the `^`) lets you talk to it, hide it or quit. Left-click the icon to hide
  or show it.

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
- Replies stream into the bubble as they're written, with a little wobble as
  the words come out. The bubble fades away a while after Jell-E finishes.
- Jell-E remembers the conversation until it has been quiet for 30 minutes
  (or the chat gets very long), or until you restart it.
- Sending another message while Jell-E is still answering interrupts it.
- `JELLE_MODEL` in `.env` picks the Claude model (`claude-opus-5-5` by
  default; `claude-haiku-5-5` is cheaper and quicker). Each message costs a
  little API usage.

### Asking Jell-E to do things

Jell-E can open apps for you (Windows only). Ask it in the chat box, e.g.
"open Chrome", or "open Chrome and Discord".

- Jell-E bulges out on the side facing the app's desktop icon. The bulge
  pinches off into a little **bud** that hops over to the icon, splats down
  on it and covers it, churning away while the app starts. When the app's
  window is up, the bud flies home and melts back into Jell-E, who cheers.
- The bud is like a **glass bead**: on the icon, you see the icon through it,
  slightly magnified.
- Once it has left Jell-E, the bud lives **on the desktop**: windows in front
  of the desktop hide it, so it slips under them on its way, and the app's
  window covers it when it opens on top.
- Several apps at once: Jell-E splits into several buds, one per app, and
  they all come home when they're done.
- Jell-E gets a little smaller for each bud that's out and grows back as they
  return. While it's working, it narrows its eyes and keeps watching its bud.
- If the icon can't be seen (a window covers it, or there's no desktop icon),
  the bud stays at Jell-E's side on a gooey stalk until the app is open.
- It opens the app exactly as double-clicking its icon would (Explorer starts
  it): through the desktop shortcut, else the Start menu shortcut, else the
  program itself.
- If the app's window doesn't come up by itself (some apps start minimized,
  or just sit in the tray when they're already running), Jell-E restores it
  and brings it to the front.
- For now it can open **Google Chrome** and **Discord**, and nothing else.
  To add an app, add an entry to `desktop/apps.js`.

How it works: Claude gets one tool, `open_app`, whose only input is an app
from that list. The app (`desktop/tasks.js`) finds the icon with a small
PowerShell helper (`desktop/desktop-helper.ps1`), which asks the Windows Shell
where the desktop's icons are and walks the windows to see whether one covers
it. It also takes a picture of the desktop around the icon (the desktop
window draws itself for us, even where it's covered), which the bud refracts.
The page sends a bud there, and the app starts once the bud lands: the helper
asks Explorer to open it, so the app gets Explorer's environment rather than
Jell-E's (which holds your API key). Then the helper watches for the app's
window, and the bud comes home. While buds are out, the helper also reports
where the windows are, five times a second, and the bud's shader leaves those
areas empty. The helper takes about a second to start, so it starts when you
open the chat box and quits after five idle minutes.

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

## Project layout

```
Jell-E/
├── index.html              page shell, loads the scripts in order
├── README.md
├── package.json            for the desktop pet (`npm start`)
├── .env.example            settings for talking to Jell-E (copy to .env, add your API key)
├── css/
│   └── style.css           full-screen canvas, corner caption, fallback message, speech bubble
├── desktop/                the desktop pet (Electron)
│   ├── main.js             the overlay window, cursor feed, click-through, tray icon, chat box
│   ├── cli.js              the `jelle` command (turns the pet on and off)
│   ├── preload.js          bridge between the page and the app (window.jelleDesktop)
│   ├── pet.html            page for the overlay: the same scripts as index.html
│   ├── chat.js             Jell-E's voice: talks to Claude, streams the replies, runs its tool calls
│   ├── tasks.js            doing things: the open_app tool, from the icon to the open window
│   ├── apps.js             the apps Jell-E may open, and how to find and start them
│   ├── desktop-helper.js   runs desktop-helper.ps1 and talks to it
│   ├── desktop-helper.ps1  desktop icons and windows: where they are, pictures of the desktop, opening apps via Explorer
│   ├── prompt.html         the chat box that pops up under Jell-E
│   ├── prompt-preload.js   bridge between the chat box and the app (window.jelleChat)
│   └── icon.js             draws the tray icon in code
└── js/
    ├── config.js           ★ every tunable number (size, stretch, face, bloom…)
    ├── main.js             entry point: wires input → simulation → renderer, runs the loop
    ├── core/
    │   ├── gl.js           WebGL 2 helpers (shader programs, render targets)
    │   └── pointer.js      mouse / touch position in world units
    ├── sim/
    │   ├── creature.js     soft-body physics of the blob (spring head, Verlet body, lobes)
    │   ├── face.js         where the face sits, where it looks, and its expressions
    │   ├── droplets.js     splash droplets (emit, cohesion, evaporation)
    │   └── buds.js         desktop pet: the pieces Jell-E splits off to do tasks
    ├── render/
    │   ├── renderer.js     render passes: background → jelly → bloom → screen
    │   └── bud-views.js    desktop pet: a small canvas for each bud that's away from Jell-E
    ├── ui/
    │   └── speech.js       desktop pet: the speech bubble that follows Jell-E
    └── shaders/
        ├── fullscreen.js   shared vertex shader
        ├── background.js   procedural swirl of blue silk sheets
        ├── jelly.js        the blob: signed distance field, glass shading, the face
        └── post.js         bloom and final tone mapping
```

The scripts are plain (non-module) scripts sharing one `window.JellE` namespace,
so the page also works when opened straight from disk (`file://`).
The desktop pet runs the very same scripts; `js/main.js` notices the app's
`window.jelleDesktop` bridge and switches to pet mode.

## How it's made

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

**Buds** (`js/sim/buds.js`, `js/render/bud-views.js`): a bud is a core sphere
plus three lumps that churn around it, and trail behind it like a teardrop
when it flies. Near Jell-E it's drawn as part of Jell-E's body, with the same
smooth blend as the droplets, which gives the stretchy strand when it pinches
off or melts back in. Once it's away, it moves to a small canvas of its own,
drawn by a second renderer the same way. That way Jell-E's canvas never has
to stretch across the screen to reach an icon. The swap happens within one
frame, after the strand has snapped, so you can't see it.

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
| `pet.leash` | desktop pet: how far the cursor can get before it follows (it rests this far away) |
| `pet.opacity` | desktop pet: below 1 the desktop shows faintly through the jelly |
| `pet.shadow` | desktop pet: how dark its shadow on the desktop is |
| `pet.maxFps` / `pet.restFps` | desktop pet: frame rate caps while moving / resting (lower = less GPU) |
| `buds.radius` / `buds.coverScale` | desktop pet: a bud's size on the way / how much of an icon it covers |
| `buds.flyTime` / `buds.hop` | desktop pet: how long a bud's flight takes / how high it arcs |
| `buds.minWork` | desktop pet: the least time a bud sits on an icon, so you see it |
| `buds.shrink` | desktop pet: how much smaller Jell-E gets for each bud that's out |
