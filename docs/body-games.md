# Body-tracked games: what we know

Games where the players' bodies are the controller (Kinect style). Started 2026-12-30. This page is the
working notebook: add what each test and each game teaches, with the date, and correct what turns out wrong.
**The repo is public: no names, no pictures or recordings of the family, no machine details here.**

Status: the tracking and the Wii Remote reader exist and have two pages to try them: the magic mirror and the
bubble playground, a very small game. No real game yet.

## Who plays

One or more 5-year-olds (also with friends) and adults, about 2.5 m from the camera. Not the 2-year-old
(Oriol, 2026-12-30), so these games need no any-button seat. Two or three players at a time.

## The stack

| Piece | Choice | Where |
|---|---|---|
| Camera | any UVC webcam, 720p, the more frames per second the better, about 90 degrees wide | |
| Bodies | MediaPipe Pose Landmarker `lite`, one tracker per lane, each in its own worker, GPU, offline | `shared/web/body/` |
| Joining, menus, gestures | `Flow` (join, play, menu, away), `Gestures`, `Menu`, `Hud`: the same in every body game, see [The base](#the-base-of-every-body-game) | `shared/web/body/base/` |
| Poses | `Puppet`: the skeleton in body units, jumps, hands up; the same for a child and an adult | `shared/web/body/puppet.ts` |
| Buttons and precision | Wii Remotes, read by the TV host and streamed to the page | `shared/web/host/wiimotes.py`, `shared/web/input/wiimotes.ts` |
| Game | Three.js, like the other web games | `shared/web/README.md` |

`make mirror` opens the magic mirror: the picture, the lanes, the skeletons, the delay, and the Wii Remotes
that are connected. `ARGS='--windowed --query "lanes=3"'`; keys 1-4 change the lanes, R restarts the
numbers, P hides the picture. Run it first in any new room, or with any new camera or computer.

`make playground` opens the bubble playground, which uses the whole stack at once: every player is a puppet; hands
pop bubbles, a jump pops all of your own, everybody with both hands up blows a giant bubble until it bursts, and a Wii
Remote's A throws stars. Keyboard and pads move puppets too (stick = hands, A = hop, up = both hands up). Start a new
game by copying its shape: `sim.ts` (rules, no camera), `view.ts`, `bot.ts` (plays it for tests), `main.ts` (wiring).

Turned down:

- **Kinect v1 / v2**: old drivers, special power adapters, and no skeletons on Linux: the same pose model
  would still be needed.
- **MediaPipe with `numPoses: 3`**: finds only the biggest person (below).
- **RTMO** (Apache-2.0, everybody in one pass, no lanes): 55-60 ms per picture on a Radeon 780M. The fallback
  if a game needs players to cross.
- **Ultralytics YOLO pose**: AGPL-3.0, in a public repo. Not measured.
- **Tauri or another native shell**: gains nothing. `play.mjs` is already our native side, and Tauri's Linux
  webview is WebKitGTK, not Chromium. Not tried.

## Measured

Reference numbers, 2026-12-30. Camera: 1280x720 at 30 pictures/s, so 30 skeletons/s is the ceiling. Add new
machines and cameras as new rows, with the date; do not overwrite old ones.

- **Skeletons/s**: how often every lane gets a new skeleton.
- **Delay**: from the camera's timestamp to the skeleton being ready. The exposure before it and the screen after it
  are NOT in it, so what a player feels is longer. *Worst* = 95th percentile.
- **Work**: time the trackers need for one picture, all lanes together. Above 33 ms a 30/s camera outruns them.

### With a game drawing: the numbers that count

The playground at 60 pictures/s, test clip as the camera, a window of 800x544 (small: full screen is not measured yet).

| Computer | Trackers | 1 lane | 2 lanes | 3 lanes |
|---|---|---|---|---|
| Laptop, Intel Wildcat Lake | GPU, **one worker per lane (in use)** | 29-30/s, 25-31 ms | 26-29/s, 34-43 ms | 24-28/s, 38-47 ms |
| | CPU, one worker per lane | 26/s, 41 ms | 24/s, 47 ms | 20/s, 53 ms |
| Mini PC, Radeon 780M, **busy with other work** | GPU, all lanes in one worker (before) | 25/s, 41 ms | 13/s, 149 ms | 11/s, 279 ms |
| | GPU, one worker per lane | not measured | 17-22/s, 51-56 ms | 19/s, 54 ms |

- **All lanes in one worker looked fine until a game drew beside it**, then the delay grew up to eight times. Each step of
  each tracker waits its turn behind the game's pictures, and in one worker those waits add up. In parallel they overlap.
- **A small camera window with the skeletons** (`picture.ts`, C in the playground, on by default there) costs the laptop
  about 4-10 ms of delay, and with 3 lanes some skeletons (30 to 24/s). One run each, same clip. It is drawn only when a
  skeleton arrives, not at every picture. Good for finding your place in the lane; a game can show it only at the start.
- So measure with a game drawing, always. The tables below are from before, with one worker and no game.

### The playground's real scene, full screen

Sky, sea, islands and detailed avatars instead of the first simple scene. Test clip, camera window on, 2560x1600 page.

| Computer | Drawn at | 1 lane | 2 lanes | 3 lanes |
|---|---|---|---|---|
| Laptop, Intel Wildcat Lake, on battery | 2560x1600, first version | 23/s, 44 ms | 18/s, 63 ms | 11/s, 90 ms |
| | **1600x1000 at most, sky painted once (in use)** | 26/s, 35 ms | 25/s, 37 ms | 17-20/s, 50-54 ms |
| Mini PC, Radeon 780M, some other work running | the same | 30/s, 20 ms | 30/s, 26 ms | 29/s, 35 ms |

- **The game showed 60 pictures/s in every one of these.** The game's speed says nothing about the trackers. The shared
  `Quality` looks only at the game, so the playground also watches the skeletons' delay and draws less when they are late
  (`lookAfterTrackers`). A body game needs that.
- **Draw 1080p at most, whatever the screen** (Oriol, 2026-12-30: "1080p is more than enough"); the browser scales it up.
- Few draw calls: `bake.ts` makes one mesh of parts that never move apart. The scene with two players went from 510 to 162.
- On battery, runs minutes apart differed by more than two times (3 lanes, same build: 8 and 20/s). Compare only runs made one
  after the other, and more than once.

### By number of lanes, one worker for all, no game

| Computer | Lanes | Skeletons/s | Delay, median | Delay, worst | Work |
|---|---|---|---|---|---|
| Laptop, Intel Wildcat Lake, its own webcam | 1 | 30 | 36 ms | 44 ms | 19 ms |
| | 2 | 26 | 40 ms | 51 ms | 25 ms |
| | 3 | 22 | 62 ms | 77 ms | 36 ms |
| The same, full screen with the picture drawn | 2 | 23 | 46 ms | 78 ms | 33 ms |
| Mini PC, Radeon 780M, test clip as the camera | 1 | 30 | 18 ms | 27 ms | 10 ms |
| | 2 | 30 | 24 ms | 31 ms | 16 ms |
| | 3 | 30 | 33 ms | 40 ms | 25 ms |

All but the full-screen row ran without a window. One run each of a few seconds; the mini PC's medians were up to
9 ms higher in another run, so do not read much into small differences. 4 lanes: never measured. No game was
drawing at the same time: expect less with one.

What it means for a game: with one worker per lane, two and three lanes both work on the laptop.

### By pose model

Radeon 780M, a 1280x720 picture of three adults side by side, 40 timed pictures each.

| Tracker | People found | Median | Worst |
|---|---|---|---|
| MediaPipe `lite`, one per lane (**in use**) | 3 of 3 | 22 ms | 26 ms |
| MediaPipe `full`, one per lane | 3 of 3 | 30 ms | 44 ms |
| MediaPipe `full`, one with `numPoses: 3` | 1 of 3 | 14 ms | 16 ms |
| RTMO-t (onnxruntime-web, WebGPU) | 3 of 3, and somebody half hidden behind | 57 ms | 83 ms |
| RTMO-s (16-bit, the same way) | 3 of 3, and the same | 84 ms | 122 ms |

### By what happens to a picture that arrives while the trackers are busy

On the laptop. It is the choice that moved the numbers most.

| Rule | 2 lanes | 3 lanes |
|---|---|---|
| drop it | 17/s, 54 ms | 15/s, 59 ms |
| always keep the newest | 26/s, 36 ms | 28/s, 99 ms |
| keep it if it waited under 12 ms (**in use**) | 26/s, 40 ms | 22/s, 62 ms |

### Measuring again

`make mirror`, choose the lanes with 1-4, press R, wait 10 seconds and read the top line; the bottom line has "seen" and
the longest gap per lane. For tools, `__mirror.report()` in the page's console returns the same numbers.

**Not known yet**: how well it follows real 5-year-olds, jumping, crouching or turning round; loose clothes;
evening light; a real Wii Remote; the laptop on mains power with the real scene.

## Avatars

- `look.ts` is what somebody looks like (skin, hair, hat, glasses, beard, clothes, build), plain data. `avatar.ts` draws a toy
  person from it and moves it with the `Pose`. Limbs are soft tubes along the joints (`limb.ts`), the face is painted on the
  head by a shader (`painted.ts`): any pose stays in one piece, and noise in the skeleton does not tear it. `look/` reads the look from the camera (below).
- Look at a sheet of very different people before calling it done: noses that were fine on light skin came out black on dark
  skin, and beards and hair need a shaped, thick edge or they look like a mask.
- The lane's colour is on the wrists and its animal on the chest and the island (`badges.ts`: giraffe, otter, cat, elephant, and
  a horse for a fifth), because the clothes are the player's own.
- **While the look is not final, shirts and sparkles fly round the avatar**, also when it is dressed already (Oriol, 2026-12-30).
- A likeness must be kind: `build` is mild, and what the camera is not sure of is left out.

### Reading it from the camera

`look/dresser.ts` looks at each newcomer (`find.ts`), dresses the avatar after 2 answers and for the last time after 5, and starts
again when the lane was empty for 3 s. In the playground L looks at everybody again. The pictures stay in the page's memory.
Until the first 2 answers (about 5 to 8 s) the player is a pearly body with little clothes flying round it (`setMystery`), never the
default person: somebody else's face on you looks like a mistake. After 20 s without a good look it plays in plain clothes.

- Two models: MediaPipe `selfie_multiclass` (which pixels are hair, skin, clothes) and the picture half of OpenAI's CLIP (cap or
  beanie, glasses, kind of top...). One processor core, never the GPU: 2-3 s for the first look, then about 1.5 s each on the mini PC
  while it was busy, and 1 GB of memory, given back 15 s after the last look.
- They are 368 MB: `make look-models`. The page gets them at `/__models/`, so they are not copied into every build.
- **How often it is right**: 127 people in freely licensed photos by day that were not used to tune it. Precision = when it says so,
  is it true; recall = how many of them it finds.

| | Precision | Recall | | Precision | Recall |
|---|---|---|---|---|---|
| Any hat | 100% | 85% | Child | 100% | 95% |
| Cap | 95% | 86% | Long hair | 87% | 92% |
| Beanie | 100% | 73% | Long / short sleeves | 100 / 98% | 94 / 100% |
| **Glasses** | **96%** | **96%** (72 and 71% before) | Long / short trousers | 100 / 93% | 94 / 98% |
| Beard | 90% | 50% | Skirt | 87% | 62% |

- Colours: the shirt gets the same or the neighbouring name in 86%, trousers 82%, shoes 77%. Skin: about 1 to 1.5 steps off on a
  scale of 10. Kind of top, neck, beard shape and frames have no labels in the photos: they were only looked at on sheets.
- **G in the playground puts glasses on or takes them off** (with more players, for whoever has a hand up).
- Not tried: real children, several real people at once. So a wardrobe to correct it by hand is still needed. It never says curly hair.

**Ages: four, not seven** (`Look.age`, 2026-12-30). The same CLIP is asked for "the face of a N year old person" with 18 ages, and the years
it leans to are averaged over the five looks. A younger avatar has a bigger, rounder head and bigger eyes. One look at 2,305 faces of known
age, shrunk to the size a player's has, in percent:

| Real age | little | kid | teen | adult |
|---|---|---|---|---|
| 3-6 | **80** | 17 | 2 | 0 |
| 7-12 | 16 | **55** | 26 | 3 |
| 13-17 | 1 | 19 | **55** | 24 |
| 18 and more | 0 | 0 | 8 | **92** |

- A mistake is nearly always the next age. Seven narrow ages (3-4, 5-6, 7-9...) were right in half of the faces, even with a fit
  trained on the ages. Words alone do nearly as well as that fit, so nothing is trained on anybody's photo.
- On our own photos of whole people: 29 of 31 children came out as little or kid, 142 of 152 adults as adults, none as a child.
- The limits (7, 10, 15) are not real years: the words lean to the middle. The faces are from UTKFace, for measuring only and not in the
  repo; the limits were chosen on part of them. Not tried yet: real children in front of the camera.

What the first real player taught us (2026-12-30: "no glasses, no beard", then "grey beard and hair"):

- **People sit close.** With a laptop on the table the hips are out of the picture, and the reader, which wanted them, never looked at
  all. Nose and shoulders are enough now (`canLook`); trousers and skirts are left alone when the legs are not seen.
- **CLIP sees 224 x 224 pixels: give it a close-up of the thing asked.** The face filled a third of the old square. Its own square for
  eyes, mouth, neck and chest (`closeUps`) and **words for the thing, not for the person** ("spectacles on a nose" against "bare
  eyes", not "a person wearing glasses") did more than any tuning. A classifier trained on the photos was worse than good words.
- **Kinds that are alike share their votes.** Half-zip and full zip each lost to hoodie by a hair, though a zip was always the
  likelier. Add up the family first, then choose inside it. The same for goatee and beard against a moustache.
- **What is never sure in one look must be averaged, not voted** (`Leaning` in `decide.ts`). Voting changed the clothes at every run.
- **One thing can rule out another**: bare arms, no fleece; a child, no beard; a hat, no bald head.
- **Colours of small dark things come from words**, and the pixels only say how dark: a brown beard in a dim room measures grey or black.
- **Bald is said only when very sure** (0.94): below that were high foreheads and very short hair, and that mistake is unkind.
- A buff is said easily under a zip (a wrong one only closes the collar) and hardly ever on a t-shirt. Its limit was set with that
  one player's pictures in view, so it is the least tested of all.
- **How to judge a likeness**: play the real page on recorded frames, and give the picture next to the screenshot to somebody who has
  not seen the work, with a pass mark and the question "would friends pick this one out of a dozen?". The first round failed with
  7 of 10 and a list that was right on all points: frames too thick and too small, brows too thin, beard too light, neck bare. The
  drawing was as much to blame as the reading. The next two, each by somebody new, passed with 8 of 10. Still on their lists:
  a rounder, thicker beard, stubble that shows from afar, a longer head, brows closer together, a softer collar. Such recordings live outside the repo and are deleted afterwards.

- **An open jacket over a t-shirt** (`layersOf` in `measure.ts`) is found by its cloth, not by words: row by row, is the sleeves' cloth on
  both sides of another cloth down the chest? Ties, prints and hanging scarves look the same to that, so two more clues: an opening keeps
  its width from row to row, a print does not; and CLIP must lean to "an open jacket". By daylight, 279 photos: 11 real ones found, 4 wrong
  (two ties, a scarf, a print). The limits were chosen on the same photos, so expect a little worse. An open jacket of nearly the shirt's
  own colour is left closed.
  Tested live, it failed twice where the photos were fine: elbows just below the picture cut the chest out of the square we look at, and
  of somebody turned to one side an edge of the jacket is outside the shoulders. Now 40 of 42 views of one person (12 live, the others
  the same ones moved and zoomed) are right; the other two show no chest. **Test a look on the real camera, sitting, leaning and turned,
  before calling it done.**
- **Pushed-up sleeves** (`sleeves: 'up'`): bare forearms, but cloth down to the elbows. That is so of 116 of 127 photos with long sleeves
  and of 21 of 152 with short ones, of which the words catch about half.
- **No look while a hand is before the face** (6 seconds at most): a chin in a hand hid the beard and a sleeve.
- **Hair is not guessed when the top of the head is outside the picture** (somebody sitting close): it had come out as short and grey.
- **Whoever cannot be read must not keep the others waiting**: always picking the player with the fewest answers did exactly that, for ever.
- LiteRT's loader calls `importScripts`, which a module worker refuses: `look/models.ts` has the way round it.
- onnxruntime-web was left out: under the house rule of 1000 stars (362 on 2026-12-30). LiteRT has 3.8k, MediaPipe 38k, CLIP 35k. The CLIP file
  is somebody's conversion on Hugging Face, the same as OpenAI's on 20 pictures and pinned by its sha256.

### Finished, not only cartoony

"I'm OK with cartoony graphics, but those land on an 'unfinished' feel" (Oriol, 2026-12-30). Codex and Antigravity looked at the
same captures and named the same causes, and mending those did it:

- **You could see how it was assembled**: ball shoulders, pipes for legs, a flat mouth floating before the chin. An arm now starts
  inside the chest and a leg inside the hips, one tube each with rounded bends; all four are one mesh worked out every frame.
- **One chalky finish for everything.** Parts keep how matt they are through `bake.ts` (attribute `rough`). A white light round the
  edge makes black cloth and dark skin look like ash: the edge light is the colour itself.
- **Clutter in front, props behind heads.** The far things are placed for each number of players in the gaps between resting heads.
- **Stippled shadows** came from three's soft shadow filter, which turns by another angle in every pixel: one fixed angle ended it.
- Soft dark spots under the feet hold a figure to the ground, also when the real shadows are off.

About 8-10 draw calls per person without shadows, against 18 before, and 35-42 thousand triangles. With 3 players the scene went
from 157 to 129 draw calls with the same avatars. Not measured on the laptop yet.

### The head and the face

- **The head** turns, nods and tilts from the skeleton's own points on the face (`head.ts`). Against MediaPipe's face model on 255
  photos: a turn 4-6 degrees off (median), a tilt 3, a nod 6. A nod is only good against the player's own usual one: the camera's
  height is in it too. Smooth: the middle of three answers, a small dead band, then a spring in the avatar.
- **Eyes, mouth, smile, eyebrows** need the face model on a close-up of the full picture (`face-worker.ts`, one for all lanes, in
  turns). **On the CPU**: on the GPU it took 3 lanes from 30 to 17 skeletons/s. On the CPU they kept 29.7 of 29.9, and 19-20 of
  21-26 on a very busy computer (mini PC). One player gets about 10 looks a second, three about 5 each: short blinks are missed.
- What to trust, from still photos with heads of about 37 pixels: the smile most, also with a beard; the open mouth (from the gap
  between the lips: the model's `jawOpen` misses laughs); closed eyes when facing the camera; a sad mouth weakly (`mouthFrown` is
  nearly always 0, so the height of the corners); eyebrows least, squinting in the sun looks cross. Winks are tested only with
  made-up input. Below 24 pixels it is not known, and the avatar blinks and smiles by itself.
- **A tongue out is not detected yet** (tried 2026-12-30). The face model's file names a `tongueOut` score, but the web version returns 52
  scores without it. The model takes a tongue for part of the mouth: the lips are far apart and the space between them is pink, where a laugh has teeth
  or a dark gap. From those colours and distances alone, at a player's size: half of 28 tongues found (most of the big ones, few that barely
  show) with 1% of ordinary faces wrong, and the wrong ones are wide laughing mouths, which players make all the time. It needs recordings of players
  laughing, shouting and sticking the tongue out before a rule can be trusted. The avatar can draw one already (`goCrazy`).
- **An expression counts from the player's own face at rest**: start with a relaxed one.
- **Arms that vibrate**: the skeleton trembles by a few hundredths of a torso. `Puppet` hardly follows a joint that is only that
  far from where it was drawn, and follows at once what is further (`TREMBLE`): calm at rest, no delay in a real movement. The
  numbers are from simulated trembling.

## Hardware

Keep this list: a row for every computer and camera the stack runs on, with what was measured on it.

| Computer | CPU | GPU | Memory | Screen | Camera | Verdict |
|---|---|---|---|---|---|---|
| Dell XPS 13 (DX13260) | Intel Core 5 320, 6 cores | Intel Wildcat Lake, integrated | 16 GB | 2560x1600 | built in, 1080p | 1-2 players good, 3 playable, also on battery |
| Minisforum EliteMini | AMD Ryzen 7 8845HS, 8 cores | Radeon 780M, integrated | 64 GB | 3840x2560 | none (test clip) | 3 players good (29/s, 35 ms), even with other work running |

Both: Arch Linux, kernel 7.4, Mesa 26.3, Chromium 159. The numbers are in the tables above.

**What to have.** Only the two computers above were measured: the rest is judgement from them, marked as such.

| | Minimum | Recommended |
|---|---|---|
| Players | 2 | 3 (4 was never measured) |
| GPU | integrated, like the Wildcat Lake one (measured) | Radeon 780M class or better (measured) |
| CPU | 6 recent cores (measured; fewer not tried) | 8 cores (measured) |
| Memory | 8 GB (judgement) | 16 GB (measured) |
| Power | mains; on battery the game and the trackers share a small budget | mains, performance profile |
| Drawn picture | 1600x900, scaled up | 1080p, never more |
| Camera | 720p at 30/s that keeps its rate in the evening | 720p at 60/s over MJPEG, wide enough for everybody at 2.5 m (judgement) |
| System | Linux, Chromium with GPU acceleration; `hid-wiimote` for the remotes | the same |

A tracker that is good enough: 20 skeletons/s or more and under 60 ms. That line is a guess until children have played.

## Design rules so far

- **Lanes.** Every player keeps to an equal vertical slice. Somebody on the line between two is seen by both
  trackers; `oneLaneEach` leaves that person in one lane. **The line is soft**: a lane that has a player looks half a lane
  past its lines, so an arm or a step may cross; an empty lane looks only between its own, or it would find the neighbour;
  and a body belongs to the lane its middle is in, with 0.2 lane of slack for the lane that already had it. Show the lanes in the game's world (a platform, a boat, a spotlight), never as a line to obey.
- **Forgiving targets.** With camera, tracking and screen the reaction is late: big targets, a wide time
  window, no rhythm game that needs exact beats from the body. Exact timing goes on a Wii Remote button.
- **Measure in body units.** `Puppet` divides by the player's own size (shoulder to hip), so that a 5-year-old and an
  adult get the same power from the same gesture. Legs are measured apart: a small child's are short for the torso, and
  with adult legs the puppet floated. Place things to reach from the player's own shoulders, not from the ground.
- **A fast hand jumps.** Skeletons come 25 times a second: test the whole way between two of them, not only the ends.
- **Open or closed hands** (`Pose.fists`: 0, 1, null = not known) come from the second half of Google's Hand Landmarker alone, in a close-up
  that the skeleton places, on the CPU in its own worker. Raised hands (551 photos): 98% recognised, of those 99-100% right. Hanging,
  from the side or holding something (154): 105 recognised, about 94% right; a relaxed hand reads as closed 3 times in 10, so never ask a
  game question of a hanging hand. On the XPS it costs nothing we can measure: 29.5 and 29.6 skeletons/s without, 29.2 and 29.8 with.
  Not tested: fast hands, children's hands. `?nohands` turns it off.
- **The head touches things as well** (Oriol, 2026-12-30: a bubble should pop on it), so nothing may appear or drift where a head rests.
- **A hanging hand touches things too.** What appears beside the hips is gone before anybody sees it.
- **A joint has a `sure`.** Below `SURE` it is a guess: keep the last good place for a moment, then relax.
  Losing somebody must never cost anything in the game.
- **The mirror is flipped**: x grows to the right of the TV. `left` and `right` in joint names are the player's own.
- **Pictures are never saved or sent.** To debug, record joint positions, not video, and keep them out of git.
- **Playable without a camera**: the repo's keyboard rule holds. `scriptedBody` makes a body from a stick, a bot or a test,
  in the tracker's own terms, so that everything after the camera runs the same.

## Wii Remotes

- The kernel driver (`hid-wiimote`) shows each remote as several input devices: buttons, accelerometer, Motion
  Plus (turning), nunchuk, infrared. An ordinary desktop user can read them, no root and no udev rule.
- **Chromium's gamepad API sees 7 buttons, no d-pad and no motion**, and the d-pad types arrow keys into the
  desktop. So `wiimotes.py` grabs the buttons and reads everything, `play.mjs` streams it at
  `GET /__wiimotes` while a page listens, and `Wiimotes` hands it to the game.
- With `new Wiimotes(players)` a remote is also a normal device, `wii:<n>`, that takes a seat in any web game:
  d-pad or nunchuk to move, A, B, Plus = Start, Minus + Plus held = leave.
- Division of work: the camera knows WHERE the hands are, the remote knows WHEN (buttons) and HOW the wrist turns.
- Which remote belongs to which lane: raise the hand that holds it and press A (`whoRaised` in the playground; Minus gives
  it back, not B: a small hand squeezes the trigger all the time). With one player nobody has to raise anything.
- Values are raw. The accelerometer rests near 0 without gravity; the scale of both sensors is still to be
  measured on a real remote. Infrared pointing (needs a sensor bar) and rumble are not wired.
- Tested with a virtual remote through the kernel (`shared/web/tools/fake-wiimote.py`): button, tilt, turn, about
  70 updates/s, unplugging. **Never with a real one**: pairing, remotes made by others and range are unknown.
- Pairing on Linux: `bluetoothctl`, `agent on`, `default-agent`, `scan on`, press the red SYNC button under the battery lid,
  then `pair`, `trust` and `connect` with the address of "Nintendo RVL-CNT-01" while the lights blink. Not with 1+2: that
  does not bond, and BlueZ refuses such devices by default (`ClassicBondedOnly` in `/etc/bluetooth/input.conf`).
  From general knowledge, not tried here yet.

## The base of every body game

Oriol, 2026-12-30: choosing the avatar, the menus and their gestures are the same in all of them, and everything can be done with the
body alone. `shared/web/body/base/`; the playground is the example (`main.ts`). The rules are pure and tested, `hud.ts` draws them.

| Gesture | Means | Held | How it is told apart |
|---|---|---|---|
| both arms stretched up | ready: this is my avatar, start | 1.2 s | elbows well above the shoulders |
| a hand on the nose, the other up | a new avatar: the head swells, bursts, and the camera looks again | 2.6 s | |
| arms crossed in an X | the menu; in a menu, back | 1 s | hands at the shoulders: folded arms have them at the elbows |
| elbows out, forearms up (strongman) or down (scarecrow) | the game's own; playground: a fountain, a shower | 0.6 s | upper arms level |
| a hand over a card | choose it | 1.2 s, or make a fist | leaving the game: 2.4 s and no fist |

- **Held, never flicked**, with a ring that fills: a small child is slow, and nobody does it by accident. After it is done it must be let go.
- **No swipes.** All cards of a page are on the screen, four at most; more go on another page.
- **A hand over the screen** counts from the chest, and less than an arm's length reaches the edge. The higher hand points; a hanging one does
  not. While any gesture is being made no hand points (crossed arms lie on the middle cards), and a new page is deaf for 0.6 s.
- **A fist only counts on a card on which the hand was open first**: a hand at rest reads as closed 3 times in 10.
- **Pictures, no words**: what can be done now is shown small up the left edge, and above each avatar what that player is asked for.
- Pads and keys do it all too: Start or Escape, the stick along the cards, A, B.
- Nobody in the picture for 4 s: the game waits, and goes on by itself.
- On the real camera (XPS, one adult sitting near it, 2026-12-30): crossed arms 3 of 3 (hands at 0.1 torsos under the shoulders, 0.1 to 0.2 past
  the middle), three cards chosen, the hand on the nose and the arms up at the first try. The bent arms work too, says
  Oriol, who tried them all; the log has no finished one. Players further away and children are untested.

## Roadmap: the shortest delay

Status: **requested, not started** (Oriol, 2026-12-30): one session to get the time from a movement to the screen as
low as it goes, and to predict where the body is heading, as the Oculus / Quest headsets do. None of this is tried.

1. **Measure the whole way first.** Our "delay" starts at the camera's timestamp and ends before the screen. Film the
   player and the TV together with a phone at 240 pictures/s and count frames, before and after every change.
2. **Camera**: 60 pictures/s or more, a short fixed exposure with more light, the mode that delivers soonest.
3. **Tracking**: fewer copies between camera, canvas and model, lanes only for people who are there, a smaller or
   different model, and what the game's own drawing costs the trackers on the same GPU.
4. **Screen**: the TV's game mode, a `desynchronized` canvas, reading the newest body as late as possible in the frame.
5. **Prediction**: move each joint on by its speed for the measured delay, less when it is unsure or turning
   back, so that it does not overshoot. A headset predicts from motion sensors that report about 1000 times a
   second; for a hand, the Wii Remote's sensors could play that part between two camera pictures.
6. **Seen in a review, not tried**: MediaPipe smooths over time by itself, and gets our worker's clock instead of the camera's
   timestamp; the view then eases the hands again (`FOLLOW`), so a bubble can burst before the drawn hand arrives; empty
   lanes could be looked at a few times a second instead of every picture; one worker that hangs stops all lanes.
7. Judge prediction on recorded joint positions (guess against what really came), then by feel with the children.

## Traps

- **A tracker's player can become the neighbour.** When somebody leaves, their tracker may find the next person over the line.
  `oneLaneEach` gives a body found twice to the lane whose player was nearest just before.
- **A dead moment must not act**: after a handover the old lane's puppet stands there for 0.7 s. `Pose.seen` is false then, and the
  rules ignore it. A lost hand is held for 0.25 s; sent home at once it swept through bubbles on the way.
- **One person was counted as two** while standing on the line between lanes (found in the first real try). In a
  clip of somebody walking across, both lanes had a body in 58 of 250 answers, at most 0.7 torso lengths apart.
  With `oneLaneEach`: 0 of 250, and the person was never lost. Two real people hugging on the line may count as one.

- MediaPipe's module loader works once per worker: a second tracker in it fails with "ModuleFactory not set" (or needs the
  loader under another URL). One worker per lane avoids it. A module worker needs the `vision_wasm_module_internal` files.
- The first picture through a new tracker takes 1-2 s (shaders). `worker.ts` spends it on a blank picture.
- Sending only pictures that arrive while the trackers are idle halves the rate as soon as the work comes near the
  camera's 33 ms; [the table above](#by-what-happens-to-a-picture-that-arrives-while-the-trackers-are-busy) has the numbers.
- **Dim light can lower the camera's frame rate**: the `exposure_dynamic_framerate` control. Watch "camera" in the
  mirror; `v4l2-ctl -c exposure_dynamic_framerate=0` keeps the rate, with a darker picture.
- Camera modes: MJPEG gives 30 or 60 pictures/s, raw YUYV at 720p often only 10. `v4l2-ctl --list-formats-ext`.
- Chromium asks before opening a camera. On the TV `--use-fake-ui-for-media-stream` answers yes; the camera is real.
- Testing without a camera: `--use-fake-device-for-media-stream --use-file-for-fake-video-capture=clip.mjpeg`. The
  clip must be 4:2:0 (`-pix_fmt yuvj420p`), or the picture is plain green and nobody is found.
- A windowless Chromium (`--ozone-platform=headless`) shows one camera frame per second; `--headless=new` runs at full rate.
