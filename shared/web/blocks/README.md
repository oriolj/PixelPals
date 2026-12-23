# The block kit

What every block game shares: a world of toy blocks, loose blocks, characters, crumbs, sky, camera, x-ray and the
join screen. [contract.ts](contract.ts) is the API; import only [index.ts](index.ts). Everything is drawn in code and
is our own design: textures ([textures.ts](textures.ts)) and cast ([models.ts](models.ts)).

## The look

A box of painted wooden toys: every block is smooth, softly bevelled and carries one big round motif, in candy colours
(mint felt with a cream scalloped hem, soil striped like a sweet, lavender stone, sea-green leaves like roof tiles).
The sky belongs to the same picture book: a round sun that smiles, a moon asleep and puffy clouds; no pixel noise, no hard squares.

```ts
import { kit, SEAT_COLORS } from '@shared/blocks/index.ts';

const stage = kit.createStage(canvas);                 // pass it to run() as (part of) the view
const world = kit.createWorld(), swarm = kit.createSwarm(200), crumbs = kit.createCrumbs(), xray = kit.createXRay(stage);
const tilda = kit.createActor('heroA', kit.castFromUrl());
stage.scene.add(world.object, swarm.object, crumbs.object, tilda.object);
tilda.setSeatColor(SEAT_COLORS[1]); xray.add(tilda, SEAT_COLORS[1]);
for (let x = 0; x < 20; x++) for (let z = 0; z < 20; z++) world.set(x, 0, z, 'grass');   // its top is at y = 1

function draw(dt: number) {
  tilda.object.position.set(10.5, 1, 10.5); tilda.pose = 'walk'; tilda.speed = 3; tilda.update(dt);
  swarm.begin(); swarm.add('ruby', 10.5, 1.75, 11.1, 0.55); swarm.end();   // x, y, z = the CENTRE of a loose block
  world.update(dt); crumbs.update(dt);
  stage.sky.setTime(0.42); stage.sky.focus(10, 1, 10, 16); stage.sky.update(dt);
  stage.frame([tilda.object.position], { yaw: 0, pitch: 0.6, minDistance: 12, maxDistance: 40 }, dt);
  stage.render();
}
```

## The cast

**Players choose.** `createActor('grownup' | 'heroA' | 'heroB')` draws whatever the player of seat 0, 1 or 2 picked on the
join screen ([picks.ts](../runtime/picks.ts)) and changes live: same actor, same object, x-ray included. A game does nothing.
The roster (`ROSTER` in [models.ts](models.ts)), all original: **Marlow**, **Tilda** and **Bolt** (the defaults), **Miso** the cat,
**Biscuit** the dog, **Clover** the rabbit, **Bao** the panda, **Maple** the fox, **Pip** the frog, **Cog** the robot, **Ember** the dragon,
**Pebble** the penguin, **Nugget** the miner, **Sprig** the gardener, **Boulder** the stone golem, **Zippy** the cheetah on skates (runs 1.6 times as fast where players walk: hand `paceOf(seat)` to your sim as `pace`, through `safePace`),
**Boing** the kangaroo acrobat, **Quill** the inventor owl. So never count on how a player looks: `height` belongs to the role (the body is scaled to it), and the
seat's colour is what tells players apart. Two of its pieces on every character: something at the neck and something on the head.

Not to be chosen: zombie **Drowsy**, a sleepwalker in pyjamas · wolf **Dusk** · sheep **Cumulus** · chicken **Pom** · pig **Truffle**.

To add one: a function in models.ts built on `friend()`, its name in `CharacterId`, `MAKE` and at the end of `ROSTER`.

## Worth knowing

- A carried block (`carry`): centre about 0.72 above the feet and 0.62 in front, scale 0.55.
- `walk` and `run` need `speed`; at 0 the legs stand still. `mine`, `place` and `cheer` start when the pose changes.
- Lamp blocks light the terrain around them (9 blocks, baked in the mesh, any number of them) and the actors near them.
  `setTool('lamp')` is a moving light; the four nearest to `sky.focus` count. Lamps are faint at noon, strong at night
  and in a cave.
- `sky.focus(…, radius)` decides how sharp the shadows are: keep it as small as the action. The light always comes from the front.
- Editing blocks rebuilds only their chunk (32x16x32), plus the neighbour at a border. Adding or removing a lamp rebuilds
  every chunk in its reach, so do not flash lamp blocks: `swarm.add('lamp', …)` glows by itself.
- The join scene moves the camera and the sky itself: call `show()` and `stage.render()`, nothing else. Hide your own world meanwhile.
- One stage per page: time and lamp light are shared by all materials.
- Draw order: world 0, silhouettes 1, actors 2, loose blocks and crumbs 3. Your own meshes at 0 hide actors (and so show their silhouette).

## Working on it

`dev/` is a page with a screen for everything. From the repo root:

```sh
node_modules/.bin/tsc -p shared/web/blocks/dev
node_modules/.bin/vitest run --root shared/web/blocks --config shared/web/blocks/vitest.config.ts
node shared/web/blocks/dev/capture.mjs [night@2 "poses@1.3?who=pig"] [--time]     # -> shared/web/blocks/shots/
node_modules/.bin/vite shared/web/blocks/dev --config shared/web/blocks/dev/vite.config.ts     # live
```
