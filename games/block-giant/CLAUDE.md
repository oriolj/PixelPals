# Block Giant

A `grownup-5-5` Three.js game on the shared block kit. Repo rules: [../../CLAUDE.md](../../CLAUDE.md).
Design: [PLAN.md](PLAN.md). Shared web blocks: [../../shared/web/README.md](../../shared/web/README.md).

## Architecture

`web/src/contract.ts` is the contract: types, constants and the job list (`JOBS`). Change it first, then the parts.

| path | what | may import |
|---|---|---|
| `src/sim/` | the whole game as pure, seeded, 60 Hz TypeScript; `tuning.ts` has the numbers; `bot.ts` plays | contract, `@shared/rng.ts` |
| `src/view/index.ts` | poses the giant from the state, riders, cues, light, camera | contract, kit, three |
| `src/view/rig.ts` | the giant's skeleton: planted feet, two-bone limbs that telescope, about 480 blocks | |
| `src/view/jobs.ts` | the props of each job, `before` / `now` / `after` | |
| `src/view/{land,workshop,boxes}.ts` | the world, the building place, loose boxes in one draw call and the little folk | |
| `src/audio.ts` | sounds for events; the giant's stomps are the band | contract, `@shared/audio` |
| `src/contest.ts` | hands `sim/score.ts` to the shared `Extras` (score, top five) | contract, sim, `Extras` type |
| `src/main.ts` | seats, join screen, pause | all |

Rules: no `Math.random`/`Date` in `sim/`; no text on screen; all characters are our own; both kids always get equal
chunks, flowers, stomps and kicks; a child's input never ends or hurts the run.

## Worth knowing

- The giant walks TOWARDS the camera (+z), so everybody sees the face they built and both boots. x is right on screen.
  Jobs beside the road turn the giant (`Step.yaw`) and the camera with it.
- Two draws carry nearly everything that moves: the kit's swarm (textured blocks) and `Boxes` (any proportion).
- A new job: add it to `TASKS` and `JOBS`, draw it in `DRAW` (jobs.ts), make room in `land.ts`, frame it in `aimCamera`.
- Each child finds their part by colour: boot, ring on the ground, character on that shoulder (its silhouette shows
  through the head), and the squares beside it that count the stomps a job still wants.

## The contest

The optional score of `@shared/runtime/extras.ts`: points, no helper switch. `main.ts` asks `extras.join` before the lobby and
hides everything in `toJoin`; `Contest.step` wraps every `sim.step` and ends the run when phase `sleep` begins (nothing earns
after the last job and flower). `sim/score.ts` only reads state, events and inputs; the simulation does not know it. At most 930:

| what | points |
|---|---|
| 4 heavy pieces | 10 each, dropped by hand; full for 7 s, then down to 0 at 14 s, where the crane starts to help |
| 50 flowers | under a kid's own stomp: 1, +4 for a long stride, +0 to 5 for the `groove` |
| 15 lamps | 10 each, touched by hand |
| 4 jobs | 60 each, shared among its hand targets, so every seed is worth the same; full for 6 s, then down to 0 at 12 s, where the magnet starts. A catch counts in full, a bonk 0 |

An automatic leg, resting or empty hands and whatever opens as it is passed earn nothing. The bot makes about 885, a loose crew
about 650, everybody hammering about 325, an idle crew 0 (`tests/score.test.ts`). Change `POINTS` or a help time in
`tuning.ts` and old results stop being comparable. `?demo=build&contest` shows it.

## The fast loop

1. `make look LOOK="whale@8"`: a still of second 8 of a bot run. Screens: join, build, stand, walk, dance, sleep and every job.
2. `make dev`, then `http://127.0.0.1:5185/?demo=walk&t=10`; `__game.goto('catch', 3)`, `__game.speed = 4`, `__game.state.giant.sit = 2.8`.
3. `make test` for the logic, `make pads` for real (virtual) gamepads, `make start` for the TV path.
