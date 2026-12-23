/** The treasure room (every press sets a jewel in the crown) and the party. */
import { CROWN, CROWN_BLOCK, CROWN_FLIGHT, TICK, type CrownCell, type GameState, type Room, type Seat, type SeatInput } from '../contract.ts';
import { T } from './tuning.ts';
import type { Emit } from './util.ts';

const SEATS: readonly Seat[] = [0, 1, 2];

export function createRoom(): Room {
  const cells: Room['cells'] = [[], [], []];
  const middle = (CROWN[0].length - 1) / 2;
  for (let row = CROWN.length - 1; row >= 0; row--) {
    for (let out = middle; out >= 0; out--) { // from the outside in, the same on both halves
      for (const col of out ? [middle - out, middle + out] : [middle]) {
        const block = CROWN_BLOCK[CROWN[row][col]];
        const cell: CrownCell | null = block ? { col, row, block, at: -1 } : null;
        if (cell) cells[col === middle ? 0 : col < middle ? 1 : 2].push(cell);
      }
    }
  }
  return { cells };
}

export interface RoomMemory { cooldown: number[]; held: number[]; wanted: boolean[]; lazy: number[]; complete: number }
export const createRoomMemory = (): RoomMemory => ({ cooldown: [0, 0, 0], held: [0, 0, 0], wanted: [false, false, false], lazy: [0, 0, 0], complete: -1 });

/** Returns true when it is time for the party. */
export function stepRoom(s: GameState, m: RoomMemory, inputs: readonly SeatInput[], emit: Emit): boolean {
  const R = T.room;
  for (const seat of SEATS) {
    const input = inputs[seat];
    m.cooldown[seat] -= TICK;
    m.held[seat] = input.a ? m.held[seat] + TICK : 0;
    m.lazy[seat] = input.a || input.aPressed ? 0 : m.lazy[seat] + TICK;
    m.wanted[seat] ||= input.aPressed; // a press too early waits its turn
    if (s.phaseTime < R.from) continue;
    const index = s.room.cells[seat].findIndex((c) => c.at < 0);
    if (index < 0) {
      if (input.aPressed) emit({ type: 'pop', seat });
      continue;
    }
    const auto = m.lazy[seat] > R.lazy && m.cooldown[seat] <= R.repeat - (seat === 0 ? R.autoGrownup : R.auto);
    const again = m.held[seat] > R.holdAfter && m.cooldown[seat] <= 0;
    const press = m.wanted[seat] && m.cooldown[seat] <= R.repeat - R.cooldown;
    if (!press && !again && !auto) continue;
    m.cooldown[seat] = R.repeat;
    m.wanted[seat] = false;
    const cell = s.room.cells[seat][index];
    cell.at = s.time;
    emit({ type: 'place', seat, index, block: cell.block });
  }
  if (m.complete < 0 && s.room.cells.every((list) => list.every((c) => c.at >= 0 && s.time - c.at > CROWN_FLIGHT))) {
    m.complete = s.phaseTime;
    s.stars += 10;
    emit({ type: 'crown' });
  }
  return m.complete >= 0 && s.phaseTime > m.complete + R.admire;
}

export function stepParty(s: GameState, inputs: readonly SeatInput[], emit: Emit): void {
  const P = T.party;
  for (const seat of SEATS) {
    const { aPressed, startPressed } = inputs[seat];
    if (aPressed) emit({ type: 'pop', seat });
    // The grown-up ends the party; the children only throw confetti, unless nobody else is there.
    const from = seat === 0 ? P.bossFrom : s.present[0] ? Infinity : P.anyFrom;
    if (s.present[seat] && (aPressed || startPressed) && s.phaseTime > from) s.done = true;
  }
  if (s.phaseTime > P.end) s.done = true;
}
