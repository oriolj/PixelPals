# Treasure Mine

A `grownup-5-5` block game. Repo rules: [../../CLAUDE.md](../../CLAUDE.md). Design: [PLAN.md](PLAN.md).
Shared web blocks: [../../shared/web/README.md](../../shared/web/README.md); the block kit's contract:
[../../shared/web/blocks/contract.ts](../../shared/web/blocks/contract.ts).

Every character, creature, texture and tune is our own design: the kit cast is always `own`, never a lookalike.

## Architecture

[web/src/contract.ts](web/src/contract.ts) is the contract: types and constants, imported by every part. Change it first.

| path | what |
|---|---|
| `src/sim/` | pure, seeded, 60 Hz. `tuning.ts` has every number; `mountain.ts` carves, `dig.ts` children + finds + animals + mole, `blast.ts` fizz barrels + soot + what the opening gate sweeps up, `cart.ts`, `ride.ts`, `room.ts` (crown and party), `bot.ts`, `index.ts` phases |
| `src/view/` | everything Three.js, on the block kit; reads state and events, never writes them. `minerals.ts` nine shapes, `fossils.ts` bones and creatures, `blast.ts` explosions |
| `src/score.ts` | the contest's points, counted from the sim's events; pure |
| `src/audio.ts` | sounds for events, music per phase and look |
| `src/main.ts` | puts it together; joining and pausing are in `@shared/runtime/lobby.ts`, the loop in `run.ts` |

Things to know:

- The dig world is 2D in cells, y DOWN; one cell is 2x2 blocks. The view draws at `(x * CELL, -y * CELL)`.
- Fairness is structural: a vein always gives one gem to each child, a missed ride gem is netted for its owner. Keep it so.
- An empty seat gets the bot inside `step()`, so every crew plays the same game.
- The mole starts digging out hidden finds after `T.mole.from` seconds: that bounds the length of a run.
  With `state.helper` false (the mole switch, passed to `createSim`) it never comes, and a floor lasts until somebody finds everything.
  Then holding A towards rock also stops the rolling cart (`cart.ts`): without it a lone grown-up could not reach a find beside the track.
- The contest and the mole switch are the shared `Extras` ([extras.ts](../../shared/web/runtime/extras.ts)), hooked only in `main.ts`:
  `join` before the lobby, `begin` in `startGame`, `keepScore` after every tick (`end` at the first tick of the party), `hide` in `toJoin`.
- Points (`score.ts`): a find or a barrel is worth `worth(phaseTime)`, 10 falling to 1 when the mole would come; 2 per five rails on
  the beat, per ride star, and per ride gem grabbed with no empty grab since the last one. Only strokes of seats that are `present`
  count; a blast belongs to who lit it. Bot crew about 1150 to 1200, three mashers 550 to 770, an idle crew 20 to 35.
- A new mineral needs: `MINERALS` and `VEINS` (contract), a shape and colour in `view/minerals.ts`, a reaction in `view/dig.ts`, a
  sound in `audio.ts`. A new bone: `FOSSILS`, `bone()` and `creature()` in `view/fossils.ts`, `BONE_UP` in `audio.ts`.
- Each `FOSSILS[depth]` belongs to that floor's gate. Only veins and animals light lamps; bones never block the gate.
- A blast is digging: it goes through the same code as a whack, so a find in it is freed, never destroyed.
- Slow motion is in the sim (it steps every third tick, unless somebody presses); the view draws in between with `s.between`.
- Keep blast flashes small and warm. Chains can go off three times a second, and big white flashes are not safe.
- No `Math.random`/`Date` in `sim/`; no text on screen; a child's input never ends or hurts the run.

## The fast loop

`make look LOOK="dig2@25"` for stills (screens: join, dig, dig1b, dig2, dig2b, dig3, dig3b, descend, ride, room, party), `make dev` and
`http://127.0.0.1:5183/?demo=ride&t=20`, `make test`, `make pads`.
