# Block Giant

Build a giant robot out of blocks, half each, then drive it together: one leg each, and the arms for the grown-up.

- **Crew**: `grownup-5-5` (a grown-up and two 5-year-olds). **Engine**: `threejs`, on the shared block kit.
- **Length**: 5 to 7 minutes. Every seed picks 4 of the 6 jobs, in its own order.

## Who does what

| Seat | Input | Building | Driving |
|---|---|---|---|
| Grown-up (yellow) | stick, A | the crane: the head, the heart lamp and the arms swing on a cable; A lets go over the right place | the arms and the balance: the stick aims the hands (and shifts the weight), A grabs, puts, catches |
| Blue kid | stick, A | the left half: leg, side, half face. The stick picks a crate (wood, stone, gold, ice, candy), A tosses a chunk, which finds its place | the left leg: A lifts and stomps, the stick nudges |
| Orange kid | stick, A | the right half, the same 13 chunks | the right leg |

## Walking (the heart of the game)

- Every press lifts and stomps that leg at once (0.36 s). Presses during the stomp are remembered (one).
- **Alternating** legs = long strides (1.4 blocks) and `groove` grows: the music gains layers, the balance gets calmer.
- **The same leg again, or very fast** = short steps (0.55): a silly tap-dance that still moves forward.
- **Both within 0.15 s** = a jump (2.7).
- Each stomp pushes the lean a little to that leg's side; alternating cancels out. The grown-up's aim pulls it back.
  Too far and the giant sits down with a bump (2.8 s, presses shorten it), giggles and gets up by itself.
  At least 12 s between two bumps.
- Flowers open under each kid's own stomps (5 each per stretch; one that was passed opens by itself).
  Lamps light up for the grown-up's hand. Puddles splash.
- An empty seat: its leg answers the other one, half a second later; empty arms balance and reach by themselves.
  A long pause (5 s for a leg, 10 s for the hands) does the same until the next press.

## The jobs

Each is a short list of steps in `contract.ts` (`JOBS`). Hands and legs work at the same time, so nobody waits.

1. **Bridge**: kneel over the river; the block people walk over the giant's back.
2. **Sun**: it is dark, the sun fell into a bush. Shake it out, tiptoe up with stomps, put it back.
3. **Whale**: lift it out of a tiny pond, carry it down the road, let it into the sea.
4. **Volcano**: a baby volcano cannot sleep. Stomp it a cradle song, pat it, tuck it in under a cloud.
5. **Forest**: hold a rain cloud over thirsty trees; each kid's stomps make their own side grow.
6. **Catch**: another giant throws a ball. Catch it (or bonk it, just as good); the kids kick it back in turns.

## The end

The giant dances in the town square to the kids' stomps while the block people cheer, then lies down. Under
the stars each kid's A puts a star in the sky. Any button after that goes back to the start.

## Never

No game over, timer, lives, score or reading. Nothing that matters breaks. Both kids always have the same
number of chunks, flowers, stomps and kicks. A kid's leg is always their colour: boot, trouser stripe, ring
on the ground, and their own character riding above it.
