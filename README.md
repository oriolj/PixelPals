# Couch co-op games

Games on one screen for a grown-up and small children. Nobody can lose and there is no text.
There are two batches, tagged in each `game.json` and on each launcher card:

- **Grown-up + 5 + 2** (`grownup-5-2`): the toddler's any-button is always a good thing.
- **Grown-up + 5 + 5** (`grownup-5-5`): two 5-year-olds with the same job and the same power.

## Play on the TV

```
make launcher         # the game picker, fullscreen: any pad or the keyboard drives it
```

- **Choose** with the d-pad or stick (arrows or A/D on the keyboard), **play** with
  A (Enter or Space). The last game played comes first.
- **Leave a game** from the sofa: hold **Back/Select + Start** on any pad for
  1.5 s, or press **Ctrl+Q**. You land back in the launcher on the same card.
- **Scores and helpers are optional.** On a game's join screen the grown-up pushes **up**: the
  trophy or clock switches a score or timer with a local top five (off at first), and the animal, in the
  four games that have one, switches the helper character. Paint Party and Garage Band have no scores.
- **Switch off**: the "Turn off" card at the end, hold A for 2 s.
- `make install-desktop` adds "Couch Games" to the desktop menu. Details:
  [launcher/README.md](launcher/README.md).

## Everything else

```
make setup            # once: Godot 4.7.2, Python venv, Node packages, then each playable game
make list             # every game: playable or plan
make start            # the TV launcher (or one game: make start G=<slug>)
make demo             # watch it play itself
make test             # tests of every playable game
```

| Game | Status |
|---|---|
| [PixelPals](games/pixelpals/README.md): the flying bathtub | playable |
| [Fire Truck Rescue](games/fire-truck-rescue/README.md) | playable |
| [Train Conductor](games/train-conductor/README.md) | playable |
| [Tractor Farm](games/tractor-farm/README.md) | playable |
| [Submarine Safari](games/submarine-safari/README.md) | playable |
| [Tower Topple](games/tower-topple/README.md) | playable |
| [Garage Band](games/garage-band/README.md) | playable |
| [Paint Party](games/paint-party/README.md) | playable |
| [Rocket to the Moon](games/rocket-to-the-moon/README.md) | playable |
| [Digger Treasure](games/digger-treasure/README.md) | playable |
| [Zoo Keeper](games/zoo-keeper/README.md) | playable |
| [Pancake Kitchen](games/pancake-kitchen/README.md) | playable |
| [Pillow Fort Hide and Seek](games/pillow-fort/README.md) | playable |
| [Space Mission](games/space-mission/README.md): ISS, Shuttle, Mars landing and rover | playable |
| [Where Are Greyssie and Kira?](games/greyssie-and-kira/PLAN.md): find our two grey cats around the house | plan |
| [Pony Trails](games/pony-trails/PLAN.md): groom, ride the trail with a foal, horse show | plan |

For a grown-up and two 5-year-olds (`grownup-5-5`):

| Game | Status |
|---|---|
| [Giant Snowball](games/giant-snowball/README.md): roll three snowballs, build a snowman (Three.js) | playable |
| [Block House](games/block-house/README.md): Mine blocks by day, watch them grow into a house, a tower and a castle, and by night bounce the silly pyjama zombies who only want to join the party (Three.js) | playable |
| [Sky Bridge](games/sky-bridge/README.md): Mine blocks on floating islands, build the bridge, and push the treasure across to a castle in the sky (Three.js) | playable |
| [Treasure Mine](games/treasure-mine/README.md): Dig down through a mountain, wake the animals that sleep in it, and ride a wild minecart home with all the treasure (Three.js) | playable |
| [Build a Beast](games/build-a-beast/README.md): Build a giant see-through animal or machine block by block until it wakes up, then ride it (Three.js) | playable |
| [Block Giant](games/block-giant/README.md): Build a giant robot out of blocks, half each, then drive it together: one leg each, and the arms for the grown-up (Three.js) | playable |
| [Mecha Rex](games/mecha-rex/README.md): Smash a toy block city by sunset or midnight: the grown-up drives the mecha-dinosaur, one child fires missiles, the other the laser (Three.js) | playable |

Point-and-click adventures, which the whole family plays together with one
pointer, live in [adventures/](adventures/README.md).

The ideas and the reasoning behind them are in [docs/ideas.md](docs/ideas.md).
Contributor and agent rules are in [CLAUDE.md](CLAUDE.md).
