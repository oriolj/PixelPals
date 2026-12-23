/**
 * Which character each seat plays, whatever device drives it. The Lobby changes it; whoever draws
 * characters reads it. Each game's cast says how many there are (`setCast`); index 0, 1, 2 are the
 * three originals, one per seat, so nobody has to choose.
 */
const chosen = [0, 1, 2];
let size = 3;

/** How many characters there are to choose from (at least one per seat). */
export function setCast(count: number): void {
  size = Math.max(chosen.length, Math.floor(count));
  chosen.forEach((c, seat) => { if (c >= size) chosen[seat] = seat; });
}

export const pickOf = (seat: number): number => chosen[seat];

/** The next character left (-1) or right (+1) that no other seat has. */
export function cyclePick(seat: number, dir: number, seated: readonly boolean[]): void {
  let next = chosen[seat];
  for (let i = 0; i < size; i++) {
    next = (next + Math.sign(dir) + size) % size;
    const other = chosen.findIndex((c, s) => s !== seat && c === next);
    if (other < 0) break;
    // An empty seat gives its character up.
    if (!seated[other]) { chosen[other] = chosen[seat]; break; }
  }
  chosen[seat] = next;
}

/** Two players change places and keep their characters. */
export function swapPicks(a: number, b: number): void {
  [chosen[a], chosen[b]] = [chosen[b], chosen[a]];
}

export function resetPicks(): void { chosen.forEach((_, seat) => { chosen[seat] = seat; }); size = 3; }
