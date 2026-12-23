# Giant Snowball

The first Three.js game and the first `grownup-5-5` game. Repo rules: [../../CLAUDE.md](../../CLAUDE.md).
Design: [PLAN.md](PLAN.md). Shared web blocks: [../../shared/web/README.md](../../shared/web/README.md).

## Architecture

`web/src/contract.ts` is the contract: types only, imported by every part. Change it first, then the parts.

| path | what | may import |
|---|---|---|
| `src/sim/` | the whole game as pure, seeded, 60 Hz TypeScript; `tuning.ts` has every number; `bot.ts` plays | contract, `@shared/rng.ts` |
| `src/view/` | everything Three.js; reads state and events, never writes them. The characters are `characters.ts` (`SPECS`; add one there and it can be chosen) | contract, three, `@shared/runtime/picks.ts` |
| `src/audio.ts` | sounds for events, music per phase | contract, `@shared/audio` |
| `src/main.ts` | seats, join screen, pause; hands the loop to `@shared/runtime/run.ts` | all |

Rules: no `Math.random`/`Date` in `sim/`; no text on screen; both kids always get equal power and
equal numbers of things; a child's input never ends or hurts the run.

## The fast loop

1. `make look LOOK="roll@12"`: a still of second 12 of a bot run, about a second, same picture every time.
   It prints draw calls, fps and every console error.
2. `make dev`, then open `http://127.0.0.1:5180/?demo=roll&t=20` in Chrome (Claude in Chrome works the
   same). In the console or `javascript_tool`: `__game.goto('decorate', 5)`, `__game.skip(10)`,
   `__game.speed = 4`, `__game.frozen = true`, `__game.state.ball.r = 3`, `__game.stats`.
3. `make test` for the logic, `make pads` for real (virtual) gamepads, `make start` for the TV path.

Keep the tab visible: Chrome stops animation frames in hidden tabs.
