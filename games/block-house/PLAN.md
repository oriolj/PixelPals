# Block House

Crew `grownup-5-5`, engine `threejs`. One of the block games on the shared kit
([contract](../../shared/web/blocks/contract.ts)). All characters, tunes and looks are our own.

## The idea

By day everybody works on one building; at night silly zombies in pyjamas want to join the party.
The building is always finished, whoever plays and however well.

## A run

| part | time | what happens |
|---|---|---|
| Day 1 cabin, day 2 tower, day 3 castle | up to 98 s each, about 60 s | Each child has five nodes on their side (mirrored: same kinds, same distances) and half of the boulder: 18 loads each. A load puts several cells of their half of the building in place. The grown-up brings three big pieces: posts, beams, roof. The roof only comes when the children are three quarters done. |
| Night 1 and 2 | 20 to 46 s | 6, then 8 visitors waddle to the door. Light slows them, the flash makes them dance, a bump or a cushion sends them flying; after two flights they go to bed. The ones who reach the door party inside and the windows light up. |
| Morning 1 and 2 | 6 s | Visitors leave presents on the house: a flower hedge, coloured lights. The same number either way. |
| Choose | up to 22 s | Front (blue) + back (orange) + wheels, paws or springs (grown-up): 6 x 6 x 3 creatures, and nobody has to give in. |
| Build | up to 60 s | Nine loads each from crates, two pieces by crane. It wakes up. |
| Smash | 40 to 80 s, 100 s when nobody plays | Six visitors climb on; everybody drives the creature into the castle. A ram takes 2 to 7 blocks and a child's move 1 to 3, by speed, and what loses its hold comes down too. After 95 s the rest crumbles by itself. |
| Party | 16 s | A dance on the rubble; 1 to 5 stars for the time. |

## Decisions

- **No conflict between the children**: own nodes, own loose blocks, own half of every building, own half
  of the creature. Hitting the friend's tree helps the friend.
- **Letting visitors in is as good as shooing them**: no score says otherwise.
- **The hard part for the grown-up** is a heavy cart between trees with a swinging load, then a drop with
  timing. Every miss makes the place wider.
- **Time never fails anybody**: at the end of the time the rest flies in.
- **A tickle** is a second of laughing; the stick is slow meanwhile, A still works.
- **The castle is there to be smashed**: the children asked for it after playing. It replaced a ride round the castle.
- **In the smash the creature stays in front of the walls** (soft push, `ARENA`), so no child is ever hidden behind them.
- Seeds change the materials, wall height, roof shape, tower side and height, nodes, and the order of the creatures.

## Ideas for later

Free decorating of the finished castle; a third kind of tower; visitors who bring their own instruments.
