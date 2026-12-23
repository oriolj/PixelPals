# Mecha Rex

A `grownup-5-5` Three.js game. Repo rules: [../../CLAUDE.md](../../CLAUDE.md). Design: [PLAN.md](PLAN.md).
Block kit: [../../shared/web/blocks/README.md](../../shared/web/blocks/README.md).

## Architecture

`web/src/contract.ts` is the contract. Change it first, then the parts.

| path | what |
|---|---|
| `src/sim/` | pure, seeded, 60 Hz: `city.ts` deals the voxel city, `physics.ts` breaks it, `specials.ts` runs the landmarks, `body.ts` is where the mecha is solid, `index.ts` plays, `tuning.ts` has the numbers, `bot.ts` |
| `src/view/` | Three.js on the kit's stage, sky and actors; own chunk mesher (lit windows, neon), loose pieces, mecha, effects, HUD |
| `src/audio.ts` | sounds and a tune per time of day |
| `src/main.ts` | seats, join screen, sky choice, pause |

Demo screens: `join`, `sunset`, `midnight`, `morning`, `day`, `party` (the party plays the whole run unseen first),
and, standing still to look at one thing, `super`, `dam`, `rocket`, `wheel`, `fireworks`, `power`, `gas`, `water`.

## Things to keep

- Physics: a building is a structure; a floor with less than `neck` of its voxels gives way; whatever a flood
  from the lowest layer does not reach becomes a falling `Body`; a body shatters into `debris` where it lands
  and blasts what it hits; settled pieces go to a fixed ring of `rubble`. Decks (bridges, railway) collapse
  span by span instead. Everything has a fixed budget (`tuning.ts`).
- Both children remove the same per second (24 voxels per 0.8 s against 3 per 0.1 s); a test compares them.
  Both supers have one budget, `SUPER_MAX` (what the effect itself does not find is taken from round about).
- Nothing stands inside the mecha: `body.ts` lists upright cylinders (head, hips, arms, seats, tail) and every
  tick they are emptied. The tail is simulated; the view draws it and the body from `mecha.face` and
  `mecha.tail`. **If you change the model, change the cylinders** (a test drives it about and checks).
- A landmark is a structure with its own `kind`; it ignores the floor rules until enough of it is gone, then
  `specials.ts` takes over. Keep its id in `city.landmarks`.
- Readability: building colours are toned down (`palette.ts`), the mecha has a pale rim and a footlight, and
  buildings between the camera and the mecha are dithered see-through (`LIGHT.see`).
- Budgets: render blocks are 32x64 (draw calls), settled rubble casts no shadow and the mesher emits no -z
  faces (triangles). A super frame is about 150 calls and 480k triangles.
- Pacing: the city is big on purpose. If you strengthen any weapon or the mecha, check that a bot run still
  has something left standing at the end (bot runs destroy 70-85 %).
- The view renders once per browser turn (a microtask), so captures that skip minutes stay fast.
- The mecha turns a shoulder to us when it walks away (`face`, not `heading`), so snout and tail show.

## Checks

`make test`, `make look`, `make audio`, `make pads` (creates virtual gamepads: only when nobody is using the PC).
