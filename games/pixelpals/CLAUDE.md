# PixelPals

One game of the couch co-op monorepo. The repo-wide rules are in
[../../CLAUDE.md](../../CLAUDE.md), so read that first. Run every `make` below from
this folder (`games/pixelpals/`), or from the root with `make start G=pixelpals`.
How to play: [README.md](README.md). This first game has no `PLAN.md`.

A couch co-op pixel-art game for Oriol and his kids (5 and 2). Everyone shares
one flying bathtub that scrolls on its own through the sky:

- **Seat 1, Driver** (dad): steers the tub with the stick or WASD.
- **Seat 2, Gunner** (the 5-year-old): aims in 4 directions and fires. Aim
  assist is generous.
- **Seat 3, Honker** (the 2-year-old, optional): ANY button honks. It always
  does something delightful and never hurts the run.

There is no game over, no lives, no text on screen, and a run lasts about 3
minutes. Personal (oriolj) scope. Load the **video-games** skill
(`~/git/oriolj/LLM_SKILLS/skills/video-games/SKILL.md`) for the house rules.
Write every new lesson there, or in its `references/field-notes.md`.

## Rules

- **Godot 4.7 only** (pinned in the Makefile, shared binary at the repo root `.tools/godot`). No
  Godot 3 APIs: no `yield`, `KinematicBody2D`, `export var`, `onready var`,
  `instance()`. Use GDScript with static types where cheap.
- **Build nodes in code.** The only `.tscn` is `scenes/main.tscn`. Screens
  are scripts in `game/scripts/screens/<name>.gd` that extend `Node2D` and
  build their children in `_ready()`. Do not hand-write scene files.
- **Pixel-perfect.** The canvas is 320x180, integer-scaled with nearest
  filtering. Keep positions integer when drawn (snap is on in project
  settings). Scale sprites only by whole numbers; rotate only by multiples of
  90 degrees.
- **Keyboard-only must always be playable.** Every feature works with the
  three keyboard blocks, and with pads and keyboard mixed.
- **No text in the game UI.** Use icons, colours and characters. (Debug
  overlays are fine behind a flag.)
- **Never let a child's input end or hurt the run.**
- **Third-party characters**: follow the root rule in
  [../../CLAUDE.md](../../CLAUDE.md). The repo is **public**; the pack is
  gitignored, exists only on the family's machine and is **never committed**.
  This game is where the pack originates: `game/private_pack/` (art, its own
  `manifest.json`, `riders.json`) and `art_src/private/`; other games copy
  from here. The shippable cast is penguin, monkey, fox, frog and robot;
  `make export-linux` excludes the pack.
- **Verify before claiming.** Run `make test` for logic and `make shot
  SHOT_SCREEN=<screen>` for visuals, then look at `shots/<screen>/sheet.png`
  (it is upscaled for inspection).

## Commands

`make setup` · `make start` (play) · `make demo` (plays itself) · `make test` ·
`make sprites` · `make sfx` · `make assets` · `make shot SHOT_SCREEN=level` ·
`make shots` · `make editor` · `make export-linux` (`make setup-export` once). Run `make help` for the full list;
the tmux targets live in the root Makefile.

## Architecture: the contracts

Autoloads (`game/autoload/`). `players.gd`, `art.gd`, `sfx.gd` and `extras.gd` are **symlinks into
`../../shared/godot/autoload/`**, so edit them there, where the change reaches every game.
`game_state.gd` belongs to this game:

- **Players** (`players.gd`): seats and input. Always ask per SEAT:
  - `Players.move(seat)` returns an analog `Vector2`.
  - `Players.dir4(seat)` returns a `Vector2i` in 4 directions;
    `Players.dir4_just_pressed(seat)` returns it only on the frame it
    changes (one event per flick, for menus and choices).
  - `Players.pressed(seat, b)` / `Players.just_pressed(seat, b)`, with `b` in
    `"a"`, `"b"`, `"start"` or `"any"`. `Players.anyone_just_pressed(b)`
    checks every seat.
  - Seating: `join(device)`, `join_seat(device, seat)`, `leave(seat)`,
    `reset()`, `seat_of`, `device_of`, `is_seated`, `seated_count`; per
    device: `device_move`, `device_pressed`, `device_just_pressed`,
    `unseated_devices_just_pressed(b)` (join screens).
  - Constants and state: `Players.Seat.DRIVER/GUNNER/HONKER`,
    `Players.SEAT_COLORS`, `Players.riders[seat]`.
  - Devices: `pad:<id>`, `kb:0` (WASD + Shift/Tab, Q back, Esc start),
    `kb:1` (arrows + Enter/keypad Enter/Ctrl, Backspace back, P start), `kb:2` (Space
    and every unowned key), and `demo:<n>` (scripted with
    `Players.set_scripted`).
  - Quit combo (Back/Select + Start held `QUIT_HOLD_SECONDS` = 1.5 s, or
    Ctrl+Q): `Players.quit_combo_enabled` (launcher only), `quit_action`
    (tests swap it), signal `quit_requested`. Details in
    [../../launcher/CLAUDE.md](../../launcher/CLAUDE.md).
- **Game** (`game_state.gd`):
  - `Game.goto("join"|"select"|"level"|"party")` switches screens.
  - It holds `Game.roster` (rider ids, original set plus the private pack's
    `riders.json`), and `Game.stars` / `Game.run_seconds` for the results.
  - Demo mode: `-- --demo[=screen]` runs `scripts/demo_driver.gd`.
- **Art** (`art.gd`):
  - `Art.sprite(name, tint, fallback_size)` returns a playing
    `AnimatedSprite2D`. `Art.frames(...)` returns the `SpriteFrames`, and
    `Art.size_of(name)` the frame size; `Art.has(name)` says whether a
    sprite exists.
  - When no PNG exists yet it returns a solid placeholder rectangle, so code
    never waits for art.
  - The PNGs are horizontal frame strips in `game/art/`, described by
    `game/art/manifest.json`.
- **Sfx** (`sfx.gd`): `Sfx.play(name, pitch, volume_db)`, `Sfx.music(name)`,
  `Sfx.stop_music()`, `Sfx.muted`.
  Files are `game/audio/<name>.wav` or variants `<name>_1.wav`,
  `<name>_2.wav`… A missing file is a no-op.

- **Extras** (`extras.gd`, a symlink too): the optional contest, `points` here; no
  helper. The contract is in its header.
  - Hooks: `setup` in `game_state.gd`; `join_step` first in the join screen's
    `_handle_input`; `run_begin` / `run_show` / `run_end` in `level.gd`
    (`_ready`, `step`, `_finish`); `run_hide` when join, a paused run or the party
    is left.
  - The value is `level.points`, not `stars`: stars are partly luck, and an idle
    solo driver gets about 180 of a possible 245. `_score_pop` gives 1, 2, 3, 4, 5, 5…
    along `chain` (a miss: one step back; a bump or an escaped target: 0); a
    big star is `BIG_STAR_VALUE`; a solo turret's pop is 1 if the driver steered
    since the last one, else 0. The celebration's free pops count for nothing.
  - Measured with bots over 3-minute runs: idle 0-20, fire held down 90-140,
    random play 110-170, a solo driver who dodges well about 157, careful aim 440-495.

### Asset names (the art and audio contract)

Sprites (w x h, frames). They are generated from `art_src/*.txt` by
`tools/sprites.py` in the Sweetie 16 palette:

| name | size | frames | use |
|---|---|---|---|
| tub | 48x24 | 2 | the flying bathtub (bobbing) |
| penguin, monkey, fox, frog, robot | 16x16 | 2 | riders (idle bounce), face right |
| turret | 8x8 | 1 | cannon pointing right (rotated by 90-degree steps in code) |
| bullet | 6x6 | 2 | gunner shot |
| balloon | 16x24 | 2 | harmless target, pops into stars |
| cloud_grump | 24x16 | 2 | grumpy cloud, bumps the tub, pops when shot |
| cloud_scared | 24x16 | 2 | the same cloud startled by a honk (harmless while scared) |
| bird | 8x8 | 2 | flies up when the honker honks |
| flower | 8x8 | 2 | frame 0 closed, frame 1 open (blooms on honk) |
| star | 8x8 | 4 | collectible (spinning) |
| big_star | 24x24 | 4 | the "big moment" a honk collects |
| heart | 8x8 | 1 | hit feedback |
| confetti | 4x4 | 6 | one colour per frame |
| hills | 320x48 | 1 | parallax far background strip, tiles horizontally |
| ground | 16x16 | 1 | ground tile |
| cloud_bg | 32x16 | 1 | decorative background cloud |
| seat_driver, seat_gunner, seat_honker | 16x16 | 1 | seat role icons (wheel, cannon, horn) |
| icon_pad, icon_kb | 16x16 | 1 | device icons on the join screen |
| arrow_left, arrow_right | 8x8 | 1 | selection arrows |
| check | 8x8 | 1 | ready tick |
| trophy | 24x24 | 2 | party screen |

The private pack is `sonic`, `shadow`, `knuckles`, `robotnik`,
`minion_tall`, `minion_short`, `minion_bob`, `mario` and `luigi`, each 16x16
with 2 frames. Its files are
`game/private_pack/art/` plus its own `manifest.json`, and
`game/private_pack/riders.json`.

Sounds: `honk_1`…`honk_4`, `shoot`, `pop`, `star`, `hit`, `join`, `select`,
`ready`, `bigstar`, `party`, `whoosh`, `music_menu`, `music_level`.

### Screen flow

`join` → `select` → `level` → `party` → `select`.

- **join:** any device presses to take the next seat. The driver (seat 1)
  presses start, or holds "a" for 1 s, to go on.
- **select:** each seat picks a rider with left/right and presses "a" to be
  ready. For the honker, any press cycles.
- **level:** the driver's start pauses; in pause, the driver's "b" goes back
  to join.
- **party:** shows the stars collected.
