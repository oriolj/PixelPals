/** No words: a bar with a city that crumbles, three stars, and pictures for the time of day and pause. */
import { SEAT_COLORS } from '@shared/blocks/index.ts';
import { STARS, type GameState, type Setting } from '../contract.ts';

export function createHud() {
  const canvas = document.createElement('canvas');
  canvas.style.cssText = 'position:fixed;inset:0;width:100vw;height:100vh;pointer-events:none';
  document.body.append(canvas);
  const g = canvas.getContext('2d')!;
  let key = '';

  function star(x: number, y: number, r: number, on: boolean): void {
    g.beginPath();
    for (let i = 0; i < 10; i++) {
      const a = (i * Math.PI) / 5 - Math.PI / 2, k = i % 2 ? r * 0.48 : r;
      g.lineTo(x + Math.cos(a) * k, y + Math.sin(a) * k);
    }
    g.closePath();
    g.fillStyle = on ? '#ffd84a' : '#4a4766';
    g.lineWidth = r * 0.22; g.lineJoin = 'round'; g.strokeStyle = on ? '#fff8d8' : '#cfc8f0';
    g.stroke(); g.fill();
  }
  function box(x: number, y: number, w: number, h: number, r: number, color: string): void {
    g.fillStyle = color; g.beginPath(); g.roundRect(x, y, w, h, r); g.fill();
  }
  /** Little towers: whole on the left of the bar, rubble on the right. */
  function skyline(x: number, y: number, u: number, broken: boolean): void {
    for (const [dx, h, c] of [[0, 2.6, '#7cc8f5'], [1.1, 3.6, '#ff9fc0'], [2.2, 2, '#ffe3ab']] as const) {
      const hh = broken ? h * 0.3 : h;
      box(x + dx * u, y - hh * u, u, hh * u, u * 0.15, c);
      if (broken) box(x + (dx + 0.4) * u, y - (hh + 0.7) * u, u * 0.45, u * 0.45, u * 0.1, c);
    }
  }
  function sky(x: number, y: number, r: number, setting: Setting): void {
    box(x - r * 1.5, y - r * 1.5, r * 3, r * 3, r * 0.6, { sunset: '#ff8a6a', midnight: '#232a6a', morning: '#ffd0b0', day: '#6cc0f8' }[setting]);
    g.save();
    g.beginPath(); g.rect(x - r * 1.5, y - r * 1.5, r * 3, setting === 'sunset' || setting === 'morning' ? r * 2.1 : r * 3); g.clip();
    g.fillStyle = setting === 'midnight' ? '#fff6d8' : '#ffd84a';
    g.beginPath(); g.arc(x, y + (setting === 'sunset' ? r * 0.6 : setting === 'morning' ? r * 0.25 : 0), r * 0.75, 0, 7); g.fill();
    g.restore();
    if (setting === 'midnight') { g.fillStyle = '#232a6a'; g.beginPath(); g.arc(x + r * 0.4, y - r * 0.25, r * 0.65, 0, 7); g.fill(); star(x + r * 0.8, y + r * 0.7, r * 0.25, true); }
    if (setting === 'sunset') { box(x - r * 1.2, y + r * 0.75, r * 2.4, r * 0.18, 4, '#7d4a80'); box(x - r * 0.8, y + r * 1.1, r * 1.6, r * 0.14, 4, '#7d4a80'); }
    if (setting === 'morning') box(x - r * 1.2, y + r * 0.7, r * 2.4, r * 0.4, r * 0.2, '#8fbf8f');
  }

  return {
    /** state null = the join screen. */
    update(state: GameState | null, setting: Setting, paused: boolean, joined: boolean): void {
      const w = Math.round(innerWidth), h = Math.round(innerHeight);
      const share = state ? state.destroyed / state.total : 0;
      // the two super bars move and pulse, so they are part of what makes a redraw
      const charges = state?.weapons.map((wp) => `${Math.round(wp.power * 60)}${wp.power >= 1 || wp.mega > 0 ? `p${Math.floor(performance.now() / 90)}` : ''}`).join(',');
      const next = `${charges}|${w}x${h}|${state ? Math.round(share * 400) : -1}|${state?.stars}|${setting}|${paused}|${state?.phase}|${joined}|${state?.present}`;
      if (next === key) return;
      key = next;
      if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
      g.clearRect(0, 0, w, h);
      const u = h / 100;
      if (!state) {
        sky(w / 2, 9 * u, 4 * u, setting);
        // the grown-up's second button (red) changes the sky
        if (joined) { g.fillStyle = '#ffffff'; g.beginPath(); g.arc(w / 2 + 11 * u, 9 * u, 2.4 * u, 0, 7); g.fill(); g.fillStyle = '#ff4d5e'; g.beginPath(); g.arc(w / 2 + 11 * u, 9 * u, 1.7 * u, 0, 7); g.fill(); }
        return;
      }
      const bw = Math.min(56 * u, w * 0.6), bh = 3.4 * u, x = (w - bw) / 2, y = h - 7 * u; // at the bottom: the top belongs to the sky
      box(x - 8 * u, y - 2 * u, bw + 16 * u, 8.2 * u, 4 * u, '#1c1838b0');
      skyline(x - 6 * u, y + 3.6 * u, 1.3 * u, false);
      skyline(x + bw + 1.8 * u, y + 3.6 * u, 1.3 * u, true);
      box(x, y, bw, bh, bh / 2, '#4a4766');
      if (share > 0.004) box(x, y, Math.max(bh, bw * Math.min(1, share)), bh, bh / 2, '#ff8c34');
      if (share > 0.02) box(x + u, y + 0.6 * u, bw * Math.min(1, share) - 2 * u, u * 0.7, u * 0.35, '#ffd9a0');
      if (state.phase === 'play') state.weapons.forEach((wp, i) => {
        if (!state.present[i + 1]) return;
        const full = wp.power >= 1 || wp.mega > 0, beat = full ? 1 + 0.12 * Math.sin(performance.now() / 90) : 1;
        const tall = 30 * u * beat, wide = 4.6 * u * beat, cx = i ? w - 7 * u : 7 * u, base = h - 13 * u, color = SEAT_COLORS[i + 1];
        box(cx - wide / 2 - u, base - tall - u, wide + 2 * u, tall + 2 * u, 3 * u, full ? '#ffffff' : '#1c1838c0');
        box(cx - wide / 2, base - tall, wide, tall, 2.3 * u, '#4a4766');
        const fill = full ? tall : tall * wp.power;
        if (fill > 1) box(cx - wide / 2, base - fill, wide, fill, 2.3 * u, color);
        // a bomb for the missiles, a beam for the laser; full, it sits on the button to press
        g.beginPath(); g.arc(cx, base + 6 * u, 4.6 * u * beat, 0, 7); g.fillStyle = full ? color : '#1c1838c0'; g.fill();
        g.lineWidth = 0.8 * u; g.strokeStyle = full ? '#ffffff' : color; g.stroke();
        const ink = full ? '#ffffff' : color;
        if (i === 0) {
          g.beginPath(); g.arc(cx - 0.4 * u, base + 6.6 * u, 2.3 * u, 0, 7); g.fillStyle = ink; g.fill();
          box(cx + 0.6 * u, base + 3.4 * u, 1.6 * u, 1.8 * u, 0.4 * u, ink);
          star(cx + 2.4 * u, base + 3 * u, 1.1 * u, true);
        } else {
          g.save(); g.translate(cx, base + 6 * u); g.rotate(-Math.PI / 4);
          box(-3.2 * u, -0.9 * u, 6.4 * u, 1.8 * u, 0.9 * u, ink);
          g.restore();
          star(cx + 2.3 * u, base + 3.7 * u, 1.3 * u, true);
        }
      });
      STARS.forEach((at, i) => star(x + bw * at, y + bh / 2, (state.stars > i ? 3.3 : 2.5) * u, state.stars > i));
      if (state.phase === 'party') for (let i = 0; i < 3; i++) star(w / 2 + (i - 1) * 11 * u, 14 * u - (i === 1 ? 1 * u : 0), (i === 1 ? 5.5 : 4.5) * u, state.stars > i);
      if (paused) {
        box(0, 0, w, h, 0, '#14103090');
        for (const dx of [-7, 2]) box(w / 2 + dx * u, h / 2 - 9 * u, 5 * u, 18 * u, 1.5 * u, SEAT_COLORS[0]);
      }
    },
  };
}
