# Couch co-op games (monorepo)

Games that Oriol plays on the couch with his kids, aged 5 and 2, and since
2026-12-23 a second batch for a grown-up and two 5-year-olds. They run on a
Linux PC on the TV with up to 3 pads, or keyboard only. The repo is
[oriolj/PixelPals](https://github.com/oriolj/PixelPals) (**public** since 2026-09-27), named
after its first game. It is personal (oriolj) scope. There is no deploy and
no team: the games run from source on the TV PC, and pushing to `master`
publishes to the public repo, so check `git status` for private material
(fan packs, family data) before every push.

Load the **video-games** skill
(`~/git/oriolj/LLM_SKILLS/skills/video-games/SKILL.md`) before working here.
It holds the house rules, the Claude + Godot traps and the field notes. Write
every new lesson back into it in the same turn.

## Layout

```
Makefile              shared tools + forwarding: make start (launcher) / make start G=<slug>, make test (all), make list
.tools/               pinned Godot binary (gitignored; make setup-tools)
pyproject.toml        one uv venv for every game's Python tools (Pillow, numpy)
package.json          one node_modules for every Three.js game (make setup-web)
shared/
  godot/autoload/     players.gd (seats + input + the Back+Start quit combo), art.gd (sprite loader), sfx.gd (sound),
                      extras.gd (optional contest, helper switch)
  tools/shots.py      frame-capture inspection sheet
  web/                the same blocks for Three.js games: input, audio, TV host, capture tools, body tracking
games/<slug>/         one game each
  PLAN.md             the plan (every game except the first, pixelpals, has one; built games keep it as history)
  CLAUDE.md, AGENTS.md -> CLAUDE.md, README.md, Makefile   (built games)
  game.json           the tags: crew and engine (see Tags)
  game/               a Godot game (project.godot at its root), or
  web/                a Three.js game (index.html at its root)
  cover.png           the launcher's card image (made by make covers; committed)
  art_src/, tools/    the game's own art sources and generators
adventures/           point-and-click adventures the family plays together (not couch co-op;
                      their own formula in adventures/CLAUDE.md), same <slug>/ shape as games/
launcher/             the TV game picker (Godot, 1080p): make launcher; see launcher/CLAUDE.md
  tools/covers.py     make covers: each committed game's cover.png from its demo capture
docs/ideas.md         index of every game idea and its status
docs/body-games.md    body-tracked (Kinect style) games: stack, measurements, traps
USER_TODO.md          what only Oriol can do (playtests, listening, pads)
```

To see which games are playable and which are plans, run `make list`.

## Tags

Every game has a `game.json` with two tags. The launcher shows and filters by crew; `make list`
shows both.

| tag | values |
|---|---|
| `crew` | `grownup-5-2`: grown-up + 5-year-old + 2-year-old (the PixelPals formula below) |
| | `grownup-5-5`: grown-up + two 5-year-olds |
| `engine` | `godot` or `threejs` |

**The `grownup-5-5` formula.** The grown-up still has the hard input. The two children have the
SAME job with the same power, colour-coded, with equal numbers of everything: they compare. They
get a stick with full direction and one button, their own character on a tether, and moments that
need both of them. No separate scores, no competition for the same thing. No game over, no text
(the optional contest below shows digits, for the whole crew's run).

## Rules for every game


- **The PixelPals formula** (`grownup-5-2`). The adult has the hard input. The 5-year-old
  gets 1–2 buttons and at most 4 directions, with assists. The 2-year-old's
  ANY button always does something delightful and never hurts the run.
  There is no game over, no text in the UI, and a session lasts 3–10 minutes.
- **Keyboard-only must always be playable**, with pads and keyboard mixable.
  Use the shared blocks: kb:0 = WASD + Shift, kb:1 = arrows + Enter, kb:2 =
  Space and every other key (in web games also I J K L to steer).
- **Engine: Godot for pixel art, Three.js for new 3D games** (trial since
  2026-12-23, first game [Giant Snowball](games/giant-snowball/CLAUDE.md)). A web game
  has a pure simulation, a view and a typed contract between them, runs offline, and
  plays on the TV through `shared/web/host/play.mjs`. The Godot rules below are for Godot games.
  The `threejs-*` skills in [.claude/skills](.claude/skills/THREEJS-SKILLS.md) (third party, MIT) know the current three.js API;
  where they differ, our rules win: offline and no CDN, art and sound from our code, no React Three Fiber.
- **Body-tracked games** (camera, Wii Remotes): read [docs/body-games.md](docs/body-games.md) first, and write
  everything learned back into it in the same turn (Oriol, 2026-12-30). Never commit a picture or a
  recording from the camera.
- **Pads always work.** Test with real virtual pads (`make -C games/giant-snowball pads`),
  not only scripted input. A browser shows a pad only after its first button press.
- **Godot 4.7 with GDScript**, pinned in the root Makefile. No Godot 3 APIs.
  Build nodes in code, and keep `.tscn` files to tiny shells.
- **Shared code lives in `shared/` and is symlinked into each game** (Godot
  follows symlinks, and `res://autoload/players.gd` is a link). Edit the
  canonical file in `shared/`, and after changing it run `make test` at the
  root, which tests every game. Copy a file into a game only when it
  genuinely needs to diverge, and say so in that game's CLAUDE.md.
- **Assets load from source bytes, not the import cache.** A fresh clone has
  no `game/.godot/`; `shared/godot/autoload/art.gd` and `sfx.gd` handle it,
  and every game's run/test targets depend on `ensure-import`. Before saying
  something runs on another machine, test it on a clean clone.
- **Art and sound come from our code.** The model outputs no images or
  audio. Use text grids or generators plus our renderer and linter, or
  procedural drawing, and synthesize the sound. Any third-party tool needs
  more than 1k GitHub stars.
- **Third-party characters** (Sonic, Shadow, Knuckles, Robotnik, the three
  Minions, Mario, Luigi) are fan art for private family use. They live in
  each game's `game/private_pack/` and `art_src/private/`, which are
  **gitignored and exist only on the family's machine** (the repo is public;
  they were purged from its history on 2026-09-27). Every game must run
  without them (the roster falls back to the original five). **Never commit
  them, force-add them, export a private pack, or show one in anything
  published.** Back them up outside git (see `USER_TODO.md`). The one
  allowed copy is to the family's Steam Deck (planned, not built: see
  [docs/ideas.md](docs/ideas.md#roadmap-play-on-the-steam-deck)).
  A fresh clone, or a second checkout, has none of the gitignored state (no
  `.tools/`, no venv, no packs): run `make setup` first, and never delete a
  checkout without checking it for `private_pack/` and `art_src/private/`
  folders, since it may hold the only working copy of the packs.
- **Every game quits from a pad.** The shared `players.gd` quits on
  Back/Select + Start held 1.5 s on any pad, or Ctrl+Q (back to the
  launcher). Never bind Back+Start (or Ctrl+Q) to anything else, and do not
  disable it; `Players.quit_combo_enabled` is for the launcher only.
- **Every playable game has a `cover.png`** for the launcher (16:9, native
  capture size). Make it with `make covers` at the root once the game is
  committed, LOOK at `launcher/shots/covers.png`, and add the chosen frame to
  `PICKS` in `launcher/tools/covers.py`. The launcher finds games by
  themselves: `game/project.godot` = playable, a lone `PLAN.md` = "coming
  soon"; the card title is README.md's `# ` heading and the pitch the first
  paragraph under it, so keep those meaningful.
- **Competition is optional and off by default** (Oriol, 2026-12-24). On the join screen the
  grown-up pushes UP: a panel of pictures switches the contest (a score or a timer, with a
  local top five) and, in a game that has one, the helper character. It is one shared block:
  `shared/godot/autoload/extras.gd` (autoload `Extras`) and `shared/web/runtime/extras.ts`;
  read its header. The result belongs to the whole crew, never one child against another;
  with it off a game plays as if it did not exist; demos and tests never touch the family's
  results. With a helper switched off a run must still be finishable, also with empty seats.
  A new game gets it from the start, unless there is nothing fair to measure (Paint Party and
  Garage Band have none).
- **Verify before claiming.** Run `make test`, then `make shot` in the game
  and look at `shots/<screen>/sheet.png` (upscaled for inspection).

## Starting a game from its plan

1. Read `games/<slug>/PLAN.md` and confirm the open questions with Oriol.
2. Copy the PixelPals skeleton: Makefile, `project.godot` pixel settings,
   `scenes/main.tscn`, the GUT addon via `make setup`, and a `game_state.gd`.
   Symlink the shared autoloads.
3. Write the contracts first (seats, screens, asset names in the game's
   CLAUDE.md). Then split the work across parallel agents by path ownership,
   as PixelPals did (see the skill's field notes).
4. When it becomes playable, update `docs/ideas.md`, the status table in the
   root `README.md`, hq `docs/projects.md` and the oriolj.com portfolio entry
   ("PixelPals couch games" in `~/git/oriolj/oriolj.com` `src/data/projects.ts`).
