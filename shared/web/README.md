# shared/web: the blocks every Three.js game uses

| folder | what | mirrors |
|---|---|---|
| `input/` | seats, pads, keyboard blocks, scripted devices, the quit combo | `shared/godot/autoload/players.gd` |
| `audio/` | synthesized sounds and music (WebAudio) | `shared/godot/autoload/sfx.gd` |
| `host/` | `play.mjs`: build if stale, serve on localhost, run Chromium fullscreen, quit | the Godot runtime |
| `runtime/` | `run.ts`: the loop, fixed tick, quit ring, URL parameters, `window.__game`; `quality.ts`; `extras.ts` | the Godot main loop, demo mode |
| `body/` | the camera as a controller: a skeleton per lane, `puppet.ts` turns it into a pose, `picture.ts` draws the camera and the skeletons, `avatar.ts` a toy person dressed from a `Look`, `look/` reads that look from the camera, `bake.ts` makes one mesh of many parts; `mirror/` (`make mirror`) and `playground/` (`make playground`) try it | |
| `rng.ts` | seeded randomness | |
| `tools/` | captures, sound rendering, virtual gamepads | `shared/tools/shots.py` |
| `game.mk` | every make target of a web game | |

Import with `@shared/...`. Dependencies are in the root `package.json`.

## runtime/run.ts: what the tools rely on

A game calls `run(game, parts)`; see the `Game` interface. In return every game has:

- **URL**: `demo=<screen>` (a bot plays), `t=<seconds>` played at once, `freeze`, `seed=<n>`,
  `crew=101` (who is present), `mute`. The same URL always gives the same picture.
- **`window.__game`**: `ready`, `goto(screen, seconds)`, `skip(seconds)`, `speed`, `frozen`, `stats`,
  `players`, `view`, and whatever the game adds (`state`, `paused`, `bot`).

## input/players.ts

```ts
export type Button = 'a' | 'b' | 'start' | 'any';
export interface DeviceState { x: number; y: number; a: boolean; b: boolean; start: boolean; back: boolean; any: boolean }
export class Players {
  constructor(opts?: { seatCount?: number; target?: Window });  // 3 seats
  seats: string[];                       // device key per seat, '' = empty
  poll(dtSeconds: number): void;         // once per frame, before reading anything
  move(seat): { x: number; y: number };  // length <= 1, dead zone applied, y down +
  pressed(seat, b): boolean;  justPressed(seat, b): boolean;
  unseatedJustPressed(b?: Button): string[];
  join(device): number;  joinSeat(device, seat): boolean;  leave(seat): void;  reset(): void;
  deviceKind(seat): 'pad' | 'keys' | 'demo' | null;
  setScripted(device: string, s: Partial<DeviceState>): void;  clearScripted(device?): void;
  rumble(seat, strong: number, weak: number, ms: number): void;  // no-op without support
  onLeave?: (seat: number, device: string) => void;   // pad unplugged
  quitProgress: number;                  // 0..1 while Back+Start is held
  onQuit: () => void;                    // default: POST /__quit, then window.close()
}
```

Device keys are the Godot ones: `pad:<index>`, `kb:0` (WASD + Shift/Tab, Q back, Esc start),
`kb:1` (arrows + Enter/right Ctrl, Backspace back, P start), `kb:2` (Space and every unowned
key), `demo:<n>`.

## body/ and Wii Remotes

`new BodyTracker(lanes)`, `await start()`, then read `bodies[lane]?.leftHand` every frame (`body/contract.ts` has the
joints and the coordinates). `new Wiimotes(players)` gives `list[n].gyro`, `.accel`, `.buttons`, and makes each remote a
device `wii:<n>` that can take a seat. How they work and what we measured: [docs/body-games.md](../../docs/body-games.md).

## runtime/lobby.ts: who joins, starts, pauses and leaves

Use `Lobby` for the join screen and `Session` for the run, never your own copy: they hold the
rules that keep a child from starting, pausing or losing a run. See
`games/giant-snowball/web/src/main.ts`. The press that takes a seat does nothing else; Start on a
pad arrives 0.1 s late, so that Back+Start is never also a pause.

## runtime/extras.ts: the optional contest and the helper switch

One `Extras` per game: the grown-up's panel on the join screen, the score or timer, the local top
five. Its header is the manual. It draws on its own canvas above the game's. Results are in
`localStorage`, which belongs to an address, so `play.mjs` gives every game its own fixed port
(`portOf(slug)`); if that port is taken the game still starts, without the saved results.

## audio/synth.ts

`class Synth` wraps one `AudioContext`: `unlock()`, `setMuted(b)`, one-shot voices, noise
bursts, looped voices with live parameters, a step sequencer for music, `duck(db, s)`.

## Differences worth knowing

- Ctrl+Q quits at once; with Right Ctrl (a player's button) hold it 1.5 s. In a built game F5, F11,
  F12 and Ctrl+R do nothing, so mashing cannot reload the page; under `make dev` they work.
- `unseatedJustPressed()` defaults to `'a'` like Godot; join screens pass `'any'`.
- `any` also counts stick movement. `onLeave` fires only when a pad is unplugged.
- Only one game runs per Chromium profile: a second launch closes the first. Windowed runs have their own.
- `play.mjs` ends a game whose build takes over 2 minutes, that shows no frame in 45 s, or that stops
  answering for 90 s, so the TV always gets its launcher back.
- Check real pads by eye: `COUCH_GAMES_DIR=shared/web/tests/fixtures node shared/web/host/play.mjs pads-page --windowed`
