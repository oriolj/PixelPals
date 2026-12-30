# Body-tracked games: what we know

Games where the players' bodies are the controller (Kinect style). Started 2026-12-30. This page is the
working notebook: add what each test and each game teaches, with the date, and correct what turns out wrong.
**The repo is public: no names, no pictures or recordings of the family, no machine details here.**

Status: the tracking and the Wii Remote reader exist and have a test page, the magic mirror. No game yet.

## Who plays

One or more 5-year-olds (also with friends) and adults, about 2.5 m from the camera. Not the 2-year-old
(Oriol, 2026-12-30), so these games need no any-button seat. Two or three players at a time.

## The stack

| Piece | Choice | Where |
|---|---|---|
| Camera | any UVC webcam, 720p, the more frames per second the better, about 90 degrees wide | |
| Bodies | MediaPipe Pose Landmarker `lite`, one tracker per lane, GPU, in a worker, offline | `shared/web/body/` |
| Buttons and precision | Wii Remotes, read by the TV host and streamed to the page | `shared/web/host/wiimotes.py`, `shared/web/input/wiimotes.ts` |
| Game | Three.js, like the other web games | `shared/web/README.md` |

`make mirror` opens the magic mirror: the picture, the lanes, the skeletons, the delay, and the Wii Remotes
that are connected. `ARGS='--windowed --query "lanes=3"'`; keys 1-4 change the lanes, R restarts the
numbers, P hides the picture. Run it first in any new room, or with any new camera or computer.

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

2026-12-30, camera at 30 pictures/s. *Delay* = from the camera's timestamp to the skeleton being ready: the
exposure before it and the screen after it are not in it.

| Computer | Lanes | Skeletons/s | Delay, median | Delay, worst 5% |
|---|---|---|---|---|
| Radeon 780M (test clip of adults) | 1 / 2 / 3 | 30 / 30 / 30 | 25 / 32 / 40 ms | 30 / 48 / 53 ms |
| Intel Wildcat Lake laptop (its webcam) | 1 / 2 / 3 | 30 / 26 / 22 | 36 / 40 / 62 ms | 44 / 51 / 77 ms |
| the same laptop, full screen with the picture | 2 | 23 | 46 ms | 78 ms |

Same clip, three people side by side: `numPoses: 3` found one person in every one of 50 frames; a tracker per
lane found all three in every one of 50.

**Not known yet**: how well it follows real 5-year-olds, jumping, crouching or turning round; loose clothes;
evening light; how a Three.js game and the trackers share a GPU; a real Wii Remote.

## Design rules so far

- **Lanes.** Every player keeps to an equal vertical slice. Somebody on the line between two is seen by both
  trackers; `oneLaneEach` leaves that person in one lane, but half a body is tracked badly. Show the lanes in the game's world (a platform, a boat, a spotlight), never as a line to obey.
- **Forgiving targets.** With camera, tracking and screen the reaction is late: big targets, a wide time
  window, no rhythm game that needs exact beats from the body. Exact timing goes on a Wii Remote button.
- **Measure in body units.** Divide by the player's own size (shoulder to hip), so that a 5-year-old and an
  adult get the same power from the same gesture.
- **A joint has a `sure`.** Below `SURE` it is a guess: keep the last good place for a moment, then relax.
  Losing somebody must never cost anything in the game.
- **The mirror is flipped**: x grows to the right of the TV. `left` and `right` in joint names are the player's own.
- **Pictures are never saved or sent.** To debug, record joint positions, not video, and keep them out of git.
- **Playable without a camera**: the repo's keyboard rule holds, so a game takes a scripted or keyboard body too.
  To build with the first game.

## Wii Remotes

- The kernel driver (`hid-wiimote`) shows each remote as several input devices: buttons, accelerometer, Motion
  Plus (turning), nunchuk, infrared. An ordinary desktop user can read them, no root and no udev rule.
- **Chromium's gamepad API sees 7 buttons, no d-pad and no motion**, and the d-pad types arrow keys into the
  desktop. So `wiimotes.py` grabs the buttons and reads everything, `play.mjs` streams it at
  `GET /__wiimotes` while a page listens, and `Wiimotes` hands it to the game.
- With `new Wiimotes(players)` a remote is also a normal device, `wii:<n>`, that takes a seat in any web game:
  d-pad or nunchuk to move, A, B, Plus = Start, Minus + Plus held = leave.
- Division of work: the camera knows WHERE the hands are, the remote knows WHEN (buttons) and HOW the wrist turns.
- Which remote belongs to which lane: not built. Idea: raise the hand that holds it and press A.
- Values are raw. The accelerometer rests near 0 without gravity; the scale of both sensors is still to be
  measured on a real remote. Infrared pointing (needs a sensor bar) and rumble are not wired.
- Tested with a virtual remote through the kernel (`shared/web/tools/fake-wiimote.py`): button, tilt, turn, about
  70 updates/s, unplugging. **Never with a real one**: pairing, remotes made by others and range are unknown.
- Pairing on Linux: `bluetoothctl`, `scan on`, press the red SYNC button under the battery lid, then `pair`,
  `trust` and `connect` with the address of "Nintendo RVL-CNT-01". From general knowledge, not tried here.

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
6. Judge prediction on recorded joint positions (guess against what really came), then by feel with the children.

## Traps

- **One person was counted as two** while standing on the line between lanes (found in the first real try). In a
  clip of somebody walking across, both lanes had a body in 58 of 250 answers, at most 0.7 torso lengths apart.
  With `oneLaneEach`: 0 of 250, and the person was never lost. Two real people hugging on the line may count as one.

- MediaPipe's module loader works once per URL: a second tracker fails with "ModuleFactory not set". Each
  tracker loads it with its own `?n`. A module worker needs the `vision_wasm_module_internal` files.
- The first picture through a new tracker takes 1-2 s (shaders). `worker.ts` spends it on a blank picture.
- Sending only frames that arrive while the trackers are idle halves the rate as soon as the work comes near the
  camera's 33 ms (17/s with two lanes on the laptop). Always keeping the newest frame gave 28/s with three lanes but
  99 ms of delay. Keeping it only while fresh (12 ms) gave 22/s and 62 ms.
- **Dim light can lower the camera's frame rate**: the `exposure_dynamic_framerate` control. Watch "camera" in the
  mirror; `v4l2-ctl -c exposure_dynamic_framerate=0` keeps the rate, with a darker picture.
- Camera modes: MJPEG gives 30 or 60 pictures/s, raw YUYV at 720p often only 10. `v4l2-ctl --list-formats-ext`.
- Chromium asks before opening a camera. On the TV `--use-fake-ui-for-media-stream` answers yes; the camera is real.
- Testing without a camera: `--use-fake-device-for-media-stream --use-file-for-fake-video-capture=clip.mjpeg`. The
  clip must be 4:2:0 (`-pix_fmt yuvj420p`), or the picture is plain green and nobody is found.
- A windowless Chromium (`--ozone-platform=headless`) shows one camera frame per second; `--headless=new` runs at full rate.
