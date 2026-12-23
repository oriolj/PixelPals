/**
 * Who plays, who may start, who may pause: the rules every three-seat game shares.
 * Seat 0 is the grown-up. No child can start, pause or leave a run a grown-up is part of.
 */
import type { Players } from '../input/players.ts';
import { cyclePick, swapPicks } from './picks.ts';

const GO_HOLD = 1;     // seconds the grown-up holds A to start (Start is instant)
const AWAY_AFTER = 15; // seconds without a device until the game goes on without that seat

/** The join screen. */
export class Lobby {
  /** 0..1 while the grown-up holds A. */
  go = 0;
  private flick: number[];
  private tilt: number[];
  private holder = '';
  private readonly players: Players;
  private readonly onSeat: (seat: number) => void;

  /** `onSeat`: a seat was taken or changed hands (play its sound). */
  constructor(players: Players, onSeat: (seat: number) => void) {
    this.players = players;
    this.onSeat = onSeat;
    this.flick = players.seats.map(() => 0);
    this.tilt = players.seats.map(() => 0);
  }

  reset(): void { this.go = 0; this.holder = ''; }

  /** One frame. True = start the game with whoever has a seat. */
  update(dt: number): boolean {
    const { players } = this;
    const fresh = this.seatNewcomers();
    // The push that joined must not also choose or swap.
    for (const seat of fresh) {
      this.flick[seat] = Math.sign(players.move(seat).x);
      this.tilt[seat] = Math.sign(players.move(seat).y);
    }
    this.chooseCharacters();
    this.swapPlaces();
    const lead = players.seats[0];
    // The one who began holding is the one who starts: a swap or a new device starts over.
    if (lead !== this.holder) { this.holder = lead; this.go = 0; }
    this.go = lead && players.pressed(0, 'a') ? Math.min(1, this.go + dt / GO_HOLD) : 0;
    if (!lead || (this.go < 1 && !players.justPressed(0, 'start'))) return false;
    this.reset();
    return true;
  }

  private seatNewcomers(): number[] {
    const { players } = this;
    const seats: number[] = [];
    for (const device of players.unseatedJustPressed('any')) {
      let seat = players.join(device);
      if (seat < 0 && device.startsWith('pad:')) {
        // Full, but a stray key took a seat: a pad matters more.
        seat = players.seats.findLastIndex((d) => d.startsWith('kb:'));
        if (seat >= 0) { players.leave(seat); players.joinSeat(device, seat); }
      }
      if (seat >= 0) { seats.push(seat); this.onSeat(seat); }
    }
    return seats;
  }

  /** A flick left/right changes the character: the choice belongs to the player, not to the pad. */
  private chooseCharacters(): void {
    const { players, flick } = this;
    const seated = players.seats.map((d) => d !== '');
    for (let seat = 0; seat < flick.length; seat++) {
      const dir = push(players.move(seat).x, flick[seat]);
      if (dir !== 0 && flick[seat] === 0 && seated[seat]) { cyclePick(seat, dir, seated); this.onSeat(seat); }
      flick[seat] = dir;
    }
  }

  /** A flick up/down swaps with the neighbour, so a child who pressed first can still be a kid. */
  private swapPlaces(): void {
    const { players, tilt } = this;
    for (let seat = 0; seat < tilt.length; seat++) {
      const dir = push(players.move(seat).y, tilt[seat]);
      const other = seat + dir; // down is the next place
      if (dir !== 0 && tilt[seat] === 0 && other >= 0 && other < tilt.length) {
        players.swap(seat, other);
        swapPicks(seat, other);
        tilt[seat] = tilt[other] = dir; // the same flick must not carry on to the next seat
        this.onSeat(other);
        return;
      }
      tilt[seat] = dir;
    }
  }
}

/** -1, 0 or 1. Between the dead zone and a full push nothing changes: one push is one flick. */
const push = (v: number, was: number) => (Math.abs(v) > 0.6 ? Math.sign(v) : v === 0 ? 0 : was);

/** A run: late friends, dead batteries, pause and leaving. */
export class Session {
  paused = false;
  /** Who takes part. The game copies it to its simulation every frame. */
  present: boolean[] = [];
  private adult = true;
  private away: number[] = [];
  private readonly players: Players;
  private readonly onSeat: (seat: number) => void;

  constructor(players: Players, onSeat: (seat: number) => void) {
    this.players = players;
    this.onSeat = onSeat;
  }

  begin(present: readonly boolean[] = this.players.seats.map((d) => d !== '')): void {
    this.present = [...present];
    this.adult = this.present[0];
    this.away = this.present.map(() => 0);
    this.paused = false;
  }

  /** One frame of real play (not of a demo). `pausable` = false where Start means something else.
   *  True = go back to the join screen. */
  update(dt: number, pausable = true): boolean {
    const { players } = this;
    for (const device of players.unseatedJustPressed('any')) {
      const seat = players.join(device);
      if (seat >= 0) this.onSeat(seat);
    }
    players.seats.forEach((device, seat) => {
      this.away[seat] = device ? 0 : this.away[seat] + dt;
      if (device) this.present[seat] = true;
      else if (this.away[seat] > AWAY_AFTER) this.present[seat] = false;
    });
    this.adult ||= this.present[0];

    // Only the grown-up pauses and leaves. If their pad dies nobody does, until a device takes the
    // seat again; without a grown-up from the start, the children do. Anyone may resume.
    const boss = players.seats[0] ? [0] : this.adult ? [] : players.seats.map((_, s) => s).slice(1);
    const all = players.seats.map((_, s) => s);
    if (this.paused) {
      if (boss.some((s) => players.justPressed(s, 'b'))) return true;
      if ((boss.length ? boss : all).some((s) => players.justPressed(s, 'start'))) this.paused = false;
    } else if (pausable && boss.some((s) => players.justPressed(s, 'start'))) this.paused = true;
    return false;
  }
}
