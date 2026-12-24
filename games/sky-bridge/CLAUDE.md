# Sky Bridge

A `grownup-5-5` Three.js game on the block kit. Repo rules: [../../CLAUDE.md](../../CLAUDE.md).
Design: [PLAN.md](PLAN.md). Shared web blocks: [../../shared/web/README.md](../../shared/web/README.md).

`web/src/contract.ts` is the contract: types only, imported by every part. Change it first, then the parts.

| path | what |
|---|---|
| `src/sim/` | the whole game, pure, seeded, 60 Hz. `tuning.ts` numbers, `layout.ts` islands and bridges, `world.ts` ground and path finding, `kids.ts`, `build.ts` (blocks in flight, gold, the helper bird), `cart.ts`, `finale.ts`, `bot.ts` |
| `src/view/` | everything Three.js; reads state and events, never writes them |
| `src/audio.ts` | sounds for events, music per phase and leg |
| `src/main.ts` | puts it together; joining, pausing and leaving are `@shared/runtime/lobby.ts`, the loop `run.ts` |

- `think()` in `kids.ts` decides what A does next. The hint on screen, the walking assist and the bot all use it.
- `wayTo()` in `world.ts` is the only path finding: children, bot and the cart's helper. The ways on and off
  an island must stay free of solid props (`layout.ts`), or somebody gets stuck: the tests play many seeds.
- **Clock and bird switch**: `@shared/runtime/extras.ts`, used only in `main.ts` (`join` before the lobby, `begin` in
  `startGame`, `show` and `end` in `updateGame`, `hide` in `toJoin`). The value is `state.clock`, counted in the sim:
  seconds of 'travel' + `HELPER_COSTS` for each block the bird laid. Without that cost a crew without children, or
  with idle ones, would be as quick as a busy one. Recorded when the party begins; a bot in the real game records nothing.
- **Bird off** reaches the sim as the third argument of `createSim`. `helper.here` = is it on screen. The exception: with
  no child present it still comes (also mid-run, until one joins), because nobody else can build. The breeze that
  pushes an unsteered cart is not the bird and stays.
- No `Math.random`/`Date` in `sim/`; no text on screen; both children always get the same.
- Characters are ours: always cast `'own'`.
- Demo screens: join meadow sheep waterfall snow grove dragon wake spring castle slide party.
  A late one plays the run up to there first, so it takes a moment longer to load.

`make look LOOK="dragon@12"` for a still, `make dev` then `http://127.0.0.1:5182/?demo=snow&t=10`,
`make test`, `make pads` (real virtual gamepads).
