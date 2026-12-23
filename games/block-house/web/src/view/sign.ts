/** The sign of the smash: a little castle that loses its blocks, and a speed bar. At the party, the stars. No words. */
import type { GameState } from '../contract.ts';
import { clamp } from './draw.ts';

const ROWS = ['#.#.#.#', '#######', '##.#.##', '###.###', '###.###']; // the small castle, top to bottom
const HEAT = ['#5dd884', '#a8dc4a', '#ffd84a', '#ffb03c', '#ff8a3c', '#ff6a4a', '#ff4d7a', '#e05cff'];

export function smashSign(): (s: GameState | null) => void {
  const box = (css: string, parent: HTMLElement): HTMLElement => {
    const e = document.createElement('div');
    e.style.cssText = css;
    parent.append(e);
    return e;
  };
  const sign = box('position:fixed;top:3vh;left:3vh;display:none;align-items:flex-end;gap:2.6vh;padding:1.6vh 2.4vh;border-radius:2.6vh;background:#14204a99;pointer-events:none', document.body);
  const castle = box('display:grid;grid-template-columns:repeat(7,1.9vh);grid-auto-rows:1.9vh;gap:.25vh', sign);
  // The top goes first, like a heap that gets lower.
  const cells = ROWS.flatMap((row) => [...row].map((c) => ({ solid: c === '#', e: box('border-radius:.35vh', castle) }))).filter((c) => c.solid || (c.e.style.visibility = 'hidden', false));
  const bar = box('display:flex;align-items:flex-end;gap:.6vh;height:10.5vh', sign);
  const steps = HEAT.map((_, i) => box(`width:2.6vh;height:${2.5 + i * 1.1}vh;border-radius:.6vh`, bar));
  const stars = box('position:fixed;top:4vh;left:50%;transform:translateX(-50%);display:none;gap:1.6vh;pointer-events:none', document.body);
  const five = HEAT.slice(0, 5).map(() => box('width:13vh;height:13vh;background:#fff;clip-path:polygon(50% 0,63% 34%,100% 36%,71% 59%,81% 95%,50% 75%,19% 95%,29% 59%,0 36%,37% 34%);display:grid;place-items:center', stars));
  for (const e of five) box('width:78%;height:78%;background:#ffc928;clip-path:inherit', e);

  let was = '';
  return (s) => {
    const m = s?.smash, smash = s?.phase === 'smash', party = s?.phase === 'party';
    const up = m && smash ? Math.ceil((m.left / m.total) * cells.length) : 0, fast = m && smash ? Math.round(clamp(m.power * 1.15) * HEAT.length) : 0;
    const shown = m && party ? m.stars : 0, t = s?.phaseTime ?? 0;
    const pop = Array.from({ length: 5 }, (_, i) => (i < shown ? clamp((t - 0.7 - i * 0.45) / 0.25) : 0));
    const now = `${smash}${party}${up},${fast},${pop.map((p) => p.toFixed(2))}`;
    if (now === was) return;
    was = now;
    sign.style.display = smash ? 'flex' : 'none';
    stars.style.display = party ? 'flex' : 'none';
    cells.forEach(({ e }, i) => { e.style.background = i >= cells.length - up ? '#fff3dc' : '#ffffff22'; });
    steps.forEach((e, i) => { e.style.background = i < fast ? HEAT[i] : '#ffffff22'; });
    five.forEach((e, i) => {
      e.style.display = i < shown ? 'grid' : 'none'; // only what they won: no empty stars
      e.style.transform = `scale(${pop[i] * (1 + 0.45 * Math.sin(pop[i] * Math.PI))}) rotate(${(1 - pop[i]) * -90}deg)`;
    });
  };
}
