/**
 * One gamepad reading -> logical buttons. Pads the browser knows arrive with
 * mapping "standard". The rest arrive raw, numbered as the Linux driver lists
 * them, and the number of buttons is the best hint of which numbering it is:
 *
 *   buttons  numbering                                    a         b  back  start
 *   >= 15    HID "gamepad" with gaps (A B C X Y Z L R     0 3 9     1   10    11
 *            L2 R2 Sel Start): Android / Bluetooth pads
 *   10,12-14 numbered 1-12 (X A B Y L R L2 R2 Sel Start): 0 1 3 7   2    8     9
 *            DirectInput and generic USB pads
 *   others   xpad (A B X Y L R Back Start Guide L3 R3)    0 2       1    6     7
 *
 * Raw axes: 0/1 are the left stick, and a d-pad that is not buttons is a "hat",
 * always the LAST two axes, with values of exactly -1, 0 or 1. An xpad with all
 * 8 axes has its right trigger on axis 5 (-1 at rest, 1 pressed).
 */
interface RawLayout { a: number[]; b: number; back: number; start: number }
const ANDROID: RawLayout = { a: [0, 3, 9], b: 1, back: 10, start: 11 };
const DINPUT: RawLayout = { a: [0, 1, 3, 7], b: 2, back: 8, start: 9 };
const XPAD: RawLayout = { a: [0, 2], b: 1, back: 6, start: 7 };

/** What has to be remembered about a raw pad between polls. */
export interface PadMemory {
  id: string;
  /** Axes that were at an end when first seen (a trigger at rest is -1):
   *  not a direction until they have been near the centre once. */
  stuck: Set<number> | null;
  /** Axes seen between -1, 0 and 1: sticks or triggers, never a hat. */
  analog: Set<number>;
}

export interface PadReading {
  x: number; y: number;
  a: boolean; b: boolean; start: boolean; back: boolean; any: boolean;
}

export function readPad(pad: Gamepad, memory: PadMemory): PadReading {
  const on = (i: number) => !!pad.buttons[i]?.pressed;
  const any = pad.buttons.some((b) => b.pressed);

  if (pad.mapping === 'standard') {
    return {
      ...direction(pad.axes[0] ?? 0, pad.axes[1] ?? 0, +on(15) - +on(14), +on(13) - +on(12)),
      a: on(0) || on(2) || (pad.buttons[7]?.value ?? 0) > 0.5,
      b: on(1), back: on(8), start: on(9), any,
    };
  }

  const count = pad.buttons.length, axes = pad.axes.length;
  const layout = count >= 15 ? ANDROID : count === 10 || count >= 12 ? DINPUT : XPAD;
  memory.stuck ??= new Set(pad.axes.flatMap((v, i) => (Math.abs(v) > 0.9 ? [i] : [])));
  pad.axes.forEach((v, i) => {
    if (Math.abs(v) < 0.3) memory.stuck!.delete(i);
    if (Math.abs(v - Math.round(v)) > 0.001) memory.analog.add(i);
  });
  const axis = (i: number) => (memory.stuck!.has(i) ? 0 : pad.axes[i] ?? 0);
  // 11 buttons and 6 axes is an xpad without its hat: the last two axes are the right stick and trigger.
  const noHat = axes < 4 || (count === 11 && axes === 6);
  const hat = (i: number) => (noHat || memory.analog.has(i) ? 0 : Math.round(axis(i)));

  // The trigger is read as it is: a quick pull goes from -1 to 1 between two polls and never passes the centre.
  const a = layout.a.some(on) || (count === 11 && axes >= 6 && axes <= 8 && pad.axes[5] > 0.5);
  return {
    ...direction(axis(0), axis(1), hat(axes - 2), hat(axes - 1)),
    a, b: on(layout.b), back: on(layout.back), start: on(layout.start), any: any || a,
  };
}

/** The d-pad wins over the stick. */
function direction(x: number, y: number, dx: number, dy: number) {
  return dx || dy ? { x: dx, y: dy } : { x, y };
}
