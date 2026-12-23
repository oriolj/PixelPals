import { describe, expect, it } from 'vitest';
import { Quality } from '../runtime/quality.ts';

function level(screen: number, dt: number, frames = 900): number {
  const q = new Quality({ setQuality() {} });
  q.calibrate(Array(12).fill(screen));
  for (let i = 0; i < frames; i++) q.sample(dt);
  return q.report().quality;
}

describe('quality', () => {
  it('stays best when the game keeps up with the screen', () => {
    for (const hz of [30, 60, 120]) expect(level(1 / hz, 1 / hz), `${hz} Hz`).toBe(0);
    expect(level(1 / 120, 1 / 60)).toBe(0); // 60 fps is enough on a 120 Hz screen
  });
  it('steps down when it does not', () => {
    expect(level(1 / 60, 1 / 30)).toBeGreaterThan(0);
    expect(level(1 / 30, 1 / 15)).toBeGreaterThan(0);
  });
});
