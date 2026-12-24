# Block House

A block game for a grown-up and two 5-year-olds. Repo rules: [../../CLAUDE.md](../../CLAUDE.md).
Design: [PLAN.md](PLAN.md). Shared web blocks: [../../shared/web/README.md](../../shared/web/README.md),
block kit: [contract.ts](../../shared/web/blocks/contract.ts).

All characters, tunes and looks are our own design. Always pass cast `'own'` to the kit.

## Architecture

`web/src/contract.ts` is the contract: types and constants, imported by every part. Change it first, then the parts.

| path | what | may import |
|---|---|---|
| `src/sim/` | the whole game as pure, seeded, 60 Hz TypeScript | contract, `@shared/rng.ts` |
| `src/view/` | everything Three.js, on the block kit; reads state and events, never writes them | contract, three, `@shared/blocks` |
| `src/audio.ts` | sounds for events, music per phase (beat 0 of the party = its `phaseTime` 0) | contract, `@shared/audio` |
| `src/main.ts` | seats, join screen, pause; hands the loop to `@shared/runtime/run.ts` | all |

In `sim/`: `tuning.ts` has every number, `index.ts` the phases, `yard.ts` the children, `cart.ts` the crane,
`night.ts` visitors and lamp, `friends.ts` wolf and sheep, `finale.ts` choose, `smash.ts` the drive into the castle and the party, `house.ts` and
`creatures.ts` the blueprints, `bot.ts` plays (and drives the cart when the grown-up's seat is empty).

`view/lens.ts` is the yard camera: it rests on the whole (small) yard and the house front, and pulls back only for
a finished day or a piece over its place. `lens.test.ts` holds that nobody ever leaves the picture, so the yard's
size (`YARD`) decides how tall the children are on screen.

Rules: no `Math.random`/`Date` in `sim/`; no text on screen; both children always get equal power and equal
numbers of things, mirrored; a child's input never ends or hurts the run; every cell of a blueprint is placed
exactly once, with a `place` event (tests hold this).

## The contest and the wolf's switch

Both come from `@shared/runtime/extras.ts` and are wired in `main.ts` only; `sim/` gets plain data and never imports it.

- **Contest: time.** The value is `state.work`: seconds of `day` and `build` until the building is complete, plus the smash
  from the end of the climbing on until the last block (slow motion counts less, like `smash.time`). Nights are left out
  because letting the visitors in would be the quickest way through them. `begin` in `startGame`, `show` every frame, `end`
  in the first frame of the party, `hide` in `toJoin`. The bot needs about 2:30, mashing 6:30 to 6:50, a crew that waits for
  the help nearly 8 minutes.
- **The wolf's switch** is the `helper` argument of `createSim` / `startAt`. `callWolf` (`friends.ts`) decides every tick
  whether the wolf is in the game (`state.wolf.here`); the view draws it only then, in every phase. **The exception:** with the
  switch off it still comes while a child's seat is empty, since nobody else can do that child's share, and takes only that
  child's blocks. When the child is back it puts down what it carried and is gone. A day cannot get stuck without it:
  after `DAY_MAX` / `BUILD_MAX` the missing loads fly in (`rush`).
- Tests: `tests/extras.test.ts`. Captures: add `&contest` or `&helper=0` to a `?demo=` address.

## The fast loop

1. `make look LOOK="day1@12"`: a still of second 12 of a bot run, the same picture every time, with draw calls
   and every console error. Screens: join, day1, day2, day3, night1, night2, morning, choose, build, smash, party.
2. `make dev`, then `http://127.0.0.1:5181/?demo=day2&t=20`. In the console: `__game.goto('smash', 5)`,
   `__game.skip(10)`, `__game.speed = 4`, `__game.frozen = true`, `__game.state.kids[0].carry`, `__game.stats`.
3. `make test` for the logic, `make pads` for (virtual) gamepads, `make audio` for the sounds, `make start` for the TV path.

Keep the tab visible: Chrome stops animation frames in hidden tabs.
