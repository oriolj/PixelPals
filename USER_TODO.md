# Waiting on Oriol

These need the couch, the kids, ears or real pads, which an agent cannot
provide. Nothing is blocked; each playtest tunes the next iteration of
that game.

- [ ] **Stand in front of the magic mirror with the children** (`make mirror`; keys 1-4 = lanes, R = restart
  the numbers). Let them raise their arms, jump, crouch and turn round, also in the evening light. Write in
  [docs/body-games.md](docs/body-games.md) the "seen" %, the longest gap and the delay per lane, and what
  confused it. Only you have the room and the children. Blocked: choosing the first body-tracked game.
- [ ] **Play the bubble playground** (`make playground`), alone and with the children: do the puppets follow well enough,
  does a small child's jump count, does the delay bother anybody? Write it in [docs/body-games.md](docs/body-games.md).
  Agents tested it with a clip of still photos: nobody has moved in front of it yet.
  Does each avatar look like its player (hat on, hat off + L, evening light)? Note what it gets wrong.
- [ ] **Connect a real Wii Remote** (pairing steps in [docs/body-games.md](docs/body-games.md#wii-remotes)), open
  the mirror and check that its line shows buttons, tilt and turn. Say which remotes you have: "Plus" or
  with the Motion Plus add-on, nunchuks, sensor bar. Agents tested only with a virtual one.
- [ ] **Which handheld is the "Game Boy-like" one?** Write its brand and model here. Only you have
  it, and everything about making games for it (tools, screen, buttons) depends on the model.
  Blocked: that row of [Target platforms](docs/ideas.md#target-platforms).
- [ ] **Try the new switches on the couch** (any game but Paint Party and Garage Band): on the join
  screen the grown-up pushes UP. Trophy or clock = score or timer with a top five, off until you
  switch it on; the animal = the helper (Treasure Mine, Sky Bridge, Block House, Pony Trails). Say
  whether the children enjoy the scores or get upset, and which game measures something unfair.
  Only you can see that; agents tested with bots and captures.
- [ ] **Play Giant Snowball with two 5-year-olds and three real pads** (`make start G=giant-snowball`).
  Agents tested it with virtual pads, a bot and captures only. Note: was the ball too hard or
  too easy, did both children feel it was fair, did anybody get bored. Listen to the sound too.
- [ ] **Play Mecha Rex** (`make start G=mecha-rex`) with two 5-year-olds: does it feel good to smash,
  can each child tell which target is theirs, is 5 minutes right, and how does it sound? Only you
  can judge it on the couch with real pads; nobody has played it yet.
- [ ] **Play the five block games** with two 5-year-olds (`make start G=<slug>`: `block-house`,
  `sky-bridge`, `treasure-mine`, `build-a-beast`, `block-giant`). Agents tested them with virtual
  pads, bots and captures only. Note for each: did the children understand it without being told,
  did they find their own character, was it too long, is the sound pleasant or tiring. Then say
  which ones are worth improving.
- [ ] **Ask the children for names and colours** for the two heroes, now called Tilda and Bolt.
  Optional: the games work as they are.
- [ ] **Answer the pending decisions in the
  [Anywhere Circuit plan](docs/plans/anywhere-circuit.md)**, at the end of the
  file. They are yours because they set the game's home, audience and scope.
  This game alone is blocked until then: its repo and first milestone (M0).
- [ ] **Couch playtests.** Run `make start G=<slug>` on the TV PC (`make list`
  shows the 13 playable games). Keyboard: WASD+Shift, arrows+Enter,
  Space/any other key. Pads: 8BitDo in X-input mode. For each game, note in
  this file which role was too hard or too boring and whether the run
  length is right. Start with PixelPals, Tower Topple, Submarine Safari.
- [ ] **Listen to the sounds.** Every game's sounds and music were checked
  by measurement only (levels, loops, spectrograms). Say which to redo
  (`make -C games/<slug> sfx` regenerates them). Zoo Keeper's synthesized
  animal voices most need an ear; say if CC0 recordings are wanted.
- [ ] **Check your 8BitDo pad** (A fires, Start pauses) in any game. If not,
  tell me the pad model and mode and I'll add an SDL mapping.
- [ ] **Answer the open questions.** Every game's `PLAN.md` ends with
  "Decisions taken (pending Oriol)": the default each agent chose. Change
  any you disagree with. Space Mission's plan has its own questions
  (Shuttle or capsule, Moon stop, saving the photos).
- [ ] Export templates are installed now (4.7.2, Linux only):
  `make -C games/<slug> export-linux` builds a standalone binary without
  the private pack.
- [ ] **Try the TV launcher with real pads** (`make launcher`, or "Couch Games"
  in the app menu after `make install-desktop`). Check on the TV: the cards
  read from the sofa, the pads' bubbles appear, A launches, and **holding
  Back/Select + Start for 1.5 s** quits a game back to the launcher on each
  pad (Xbox and 8BitDo; on an 8BitDo, Select is Back). Agents tested it only
  under xvfb with scripted input. Nothing is blocked; say what to change.
- [ ] **Decide on autostart** of the launcher at login (not set up):
  `cp ~/.local/share/applications/couch-games.desktop ~/.config/autostart/`
  on the TV PC. Your call: it only matters if that PC is used just for games.
- [ ] **Back up the fan-character packs** (Sonic, Minions, Mario...). Since
  the repo went public they exist only on this machine, in each game's
  `game/private_pack/` and `art_src/private/` (gitignored). They are also in
  the full pre-purge history bundle
  `~/git/oriolj/VideoGames/PixelPals-private-history-2026-09-27.bundle`
  (84 MB, outside the repo). Keep that bundle somewhere safe but private
  (not in any public place); a fresh clone of the public repo will not have
  the fan characters. To restore them on another machine: copy those folders
  over, or `git clone <bundle>` into a scratch dir and copy them out.

## From the CLAUDE.md review (2026-11-15)

- [ ] **Decide which PixelPals checkout is canonical and finish the move.** `~/git/oriolj/PixelPals` (newer) has no `.tools/`, venv or fan packs. The older `~/git/oriolj/VideoGames/PixelPals` holds the packs, `.tools/` and the `couch-games.desktop` target, and the pre-purge bundle sits next to it. To finish: copy the packs over, `make setup`, rerun `make install-desktop` from the new path, then name the pack location in CLAUDE.md. Why you: it is your decision and it touches the only copy of the packs. Until then agents in the new checkout cannot run or test, and nobody should delete the old one.
- [ ] **Launcher `soon` demo launches a real game**: make `launcher/game/scripts/demo.gd` skip `_press(1.5, "a")` when there is no coming-soon card, or ship a fixture root for `make shots`. A code change; until it is made, `make shots` in `launcher/` launches a game under xvfb.
- [ ] **Greyssie and Kira real data**: send the real house layout, cat photos and meow recordings (see `games/greyssie-and-kira/CLAUDE.md` and PLAN.md "Decisions taken (pending Oriol)"). Only you have them; until then the game plays on placeholders.
- [ ] **Answer for the first adventure**: with one shared pointer and no seats, which input is the 2-year-old's any-button, and how kb:0/1/2 map onto the pointer, "do it" and inventory. Also: the theme (a Passport to Peril–style trip through real countries, home and garden, or something else), the first episode's length (the draft says 10-20 min, the review proposes a 5-10 min first episode), and whether to adopt the Codex review in [adventures/CLAUDE.md](adventures/CLAUDE.md) (one navigator device plus a toddler companion, hotspot focus, staged hints). Design decisions that are yours; nothing is blocked until an adventure is planned, and the first adventure's `PLAN.md` waits on them.
