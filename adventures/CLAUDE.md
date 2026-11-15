# Point-and-click adventures

The second family of games in this monorepo, next to the couch co-op games in
[../games/](../games/). The repo-wide rules are in [../CLAUDE.md](../CLAUDE.md),
so read that first, and load the **video-games** skill
(`~/git/oriolj/LLM_SKILLS/skills/video-games/SKILL.md`).

Adventures are not couch co-op. Nobody has a seat or a role. The whole family
plays **one** adventure together: everyone looks at the same scene, says
"try the key on the door!", and whoever holds a controller does it. The
references are *Pink Panther: Passport to Peril* (1996), which had very
little dialogue, and the LucasArts games, cut down to one-step puzzles.

Folder created 2026-10-26. No adventure is planned yet.

## The adventure formula (draft, 2026-10-26)

It replaces the PixelPals formula for this folder only:

- **One shared pointer, any device drives it.** Every pad, every keyboard
  block and the mouse move the same pointer. There is no join screen and
  there are no seats, so a controller can be passed around the sofa.
- **Two actions only**: "do it" (walk, look, pick up, use) and "inventory".
  The pointer snaps to hotspots, so a 5-year-old with a d-pad can play.
- **One-step puzzles.** A character shows what they want in a thought bubble
  (a picture, never text). You find the object and give it to them. No
  chains longer than two steps, and no combining objects until the kids ask.
- **Inventory of at most 4 objects**, picked with the 4 directions.
- **Nobody can get stuck.** If nothing has happened for a while, the next
  useful hotspot sparkles. The 2-year-old's any-button (on any device) makes
  whatever the pointer is over do something funny, and never undoes progress.
- **No text, no voice lines.** Characters talk in synthesized gibberish, and
  their bubbles show pictures.
- **An episode lasts 10-20 minutes** (longer than a couch game, since it is
  a story), 3-5 rooms, and ends with a celebration. Progress is saved per
  episode, so stopping halfway is fine.
- **The same rules as the rest of the repo**: Godot 4.7 + GDScript, nodes built
  in code, shared autoloads symlinked from `../shared/`, assets loaded from
  source bytes, art and sound from our own code, keyboard-only playable, the
  Back+Start / Ctrl+Q quit combo, a `cover.png`, and third-party characters
  (the Pink Panther included) only in a gitignored `private_pack/`.

## Layout

The same shape as a game: `adventures/<slug>/` with `PLAN.md` before any code,
then `CLAUDE.md` + `AGENTS.md`, `README.md`, `Makefile`, `game/`, `art_src/`,
`tools/`, `cover.png`. List every adventure and its status in
[README.md](README.md); otherwise follow the root file's "Starting a game from
its plan" steps.

## Still to do when the first adventure is built

- The root `Makefile` (`BUILT`, `setup`, `test`, `start G=`, `demo`,
  `shots`), the launcher's `catalog.gd` and `launcher/tools/covers.py`
  (`make covers`) only look in `games/`. Extend all three to `adventures/`,
  with a launcher test for it. `make list` already shows both.
- The shared pointer: `players.gd` has no mouse and no "any device moves one
  cursor" helper. Add it to `../shared/`, not inside the adventure. Plan for
  touch too: the Steam Deck is a target (roadmap in
  [../docs/ideas.md](../docs/ideas.md#roadmap-play-on-the-steam-deck)).
- Shared adventure code (rooms, hotspots, inventory, the bubble, the hint
  sparkle, saves) is written in the first adventure, then moved to
  `../shared/` when the second one needs it.
