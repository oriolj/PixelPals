/** The four times of day. Sunset and midnight are the showpieces. */
import type { Setting } from '../contract.ts';

export interface Mood {
  time: number;      // for the kit's sky
  night: number;     // lit windows
  neon: number;
  fog: string; ground: string; far: string; mountain: string; snow: string; street: string; line: string; water: string; wave: string;
  lamp: number;      // pools of street light
}
export const MOODS: Record<Setting, Mood> = {
  sunset: { time: 0.748, night: 0.75, neon: 0.7, fog: '#ff9e7a', ground: '#b58a92', far: '#7d5580', mountain: '#6a4a86', snow: '#ffc4ae', street: '#584668', line: '#ffd9a0', water: '#5f4f94', wave: '#ffb27a', lamp: 0.35 },
  midnight: { time: 0, night: 1.25, neon: 1.2, fog: '#2c2f6e', ground: '#3d3d68', far: '#24244a', mountain: '#4c4f9e', snow: '#c9d2ff', street: '#24233f', line: '#7de3ff', water: '#1d2c66', wave: '#6a8cff', lamp: 1 },
  morning: { time: 0.285, night: 0.12, neon: 0.3, fog: '#ffd9bd', ground: '#d8cbb4', far: '#a4b9b0', mountain: '#8fa3cc', snow: '#fff4ee', street: '#8a8499', line: '#fff6de', water: '#63b7d8', wave: '#d6f4ff', lamp: 0 },
  day: { time: 0.45, night: 0, neon: 0.2, fog: '#c4ecff', ground: '#c9d6a8', far: '#8fbf8f', mountain: '#7394cf', snow: '#ffffff', street: '#77758c', line: '#ffffff', water: '#3fa2e0', wave: '#c6ecff', lamp: 0 },
};
