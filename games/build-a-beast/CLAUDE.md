# Build a Beast

A `grownup-5-5` Three.js game on the shared block kit. Repo rules: [../../CLAUDE.md](../../CLAUDE.md).
Design: [PLAN.md](PLAN.md). Shared web blocks: [../../shared/web/README.md](../../shared/web/README.md).

## Architecture

`web/src/contract.ts` is the contract: types only, imported by every part. Change it first, then the parts.

| path | what | may import |
|---|---|---|
| `src/models/` | the twelve figures as voxels, parts, pivots and rider spots: pure data | contract |
| `src/sim/` | the whole game as pure, seeded, 60 Hz TypeScript; `tuning.ts` has every number; `bot.ts` plays | contract, models, `@shared/rng.ts` |
| `src/score.ts` | the contest's points, from the inputs, state and events of each tick | contract, models |
| `src/view/` | everything Three.js; reads state and events, never writes them | contract, models, three, `@shared/blocks` |
| `src/audio.ts` | sounds for events, music per phase, a voice per figure | contract, `@shared/audio` |
| `src/main.ts` | puts it together: `Lobby` and `Session` from `@shared/runtime/lobby.ts` own joining, pausing and leaving, `run.ts` the loop | all |

Rules: no `Math.random`/`Date` in `sim/`; no text on screen; both children get the same number of cubes,
blocks and targets; no block is ever refused; every press of A answers; only our own characters (cast `own`).

A figure is always finished: `IMPATIENT` in `tuning.ts` makes waiting cubes jump in, and the crane helps itself
after `CRANE.helpTries` misses. A new figure needs an entry in `MODEL_IDS`, its voxels in `models/`,
a voice in `audio.ts`, and nothing else; `tests/models.test.ts` checks its shape.

## The contest

`Extras` (`@shared/runtime/extras.ts`, kind `points`, no helper) is used only in `main.ts`: its panel comes
before `lobby.update`, `startGame` begins, `tick` shows, the start of the parade ends and records, `toJoin` hides.
`score.ts` makes the value, at most 351 with a full crew: 108 cubes, 72 targets, 135 stars and
12 per figure for its big pieces (shared by its two or three; a loose fit is worth half).

- Only what people did counts: `own` in `burst` and `craneLand` (false once the crane or the table helped),
  no `bonus` cubes, nothing for an empty seat. An idle crew still drives through some stars: 40 to 65 points.
- A child's press less than `CALM` seconds after their last one earns nothing, so hammering does not pay.
- `state.stars` is something else (it also counts duets and automatic pieces) and is not the score.
- See it: `?demo=build2&t=25&contest`, and `__game.score`.

## The fast loop

1. `make look LOOK="build2@25"`: a still of a bot run, same picture every time, plus draw calls and errors.
   Screens: join, build, build2, build3, decorate, wake, wake2, wake3, ride, ride2, ride3, parade. Other seeds
   show other figures: `node ../../shared/web/tools/shot.mjs build-a-beast look ride@10 --seed=3`.
2. `make dev`, then `http://127.0.0.1:5184/?demo=build2&t=20`; `__game.goto('decorate', 5)`, `__game.skip(10)`,
   `__game.speed = 4`, `__game.state`, `__game.stats` in the console.
3. `make test` for the logic, `make pads` for (virtual) gamepads, `make audio` to measure sounds, `make start` for the TV path.
