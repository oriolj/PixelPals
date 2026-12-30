/** Little pictures for menus and gestures, drawn as SVG by this code. A gesture is a figure that goes from standing to the gesture and back. */

type P = readonly [number, number];
interface Figure { arms: readonly [readonly P[], readonly P[]]; dy?: number }
const LINE = 'fill="none" stroke="#fff" stroke-linecap="round" stroke-linejoin="round"';
const path = (points: readonly P[]) => `M${points.map(([x, y]) => `${x} ${y}`).join('L')}`;
/** Shoulders at (38, 44) and (62, 44), the head at (50, 24). `arms`: elbow, hand; left on the screen first. */
function person({ arms: [l, r], dy = 0 }: Figure, scale = 1, dx = 0): string {
  return `<g transform="translate(${50 + dx} ${50 + dy}) scale(${scale}) translate(-50 -50)"><path d="M43 48V64M57 48V64M43 64L41 92M57 64L59 92" ${LINE} stroke-width="11"/><path d="M42 46H58V62H42Z" fill="#fff" stroke="#fff" stroke-width="8" stroke-linejoin="round"/>`
    + `<circle cx="50" cy="24" r="12" fill="#fff"/><path d="${path([[38, 45], ...l])}${path([[62, 45], ...r])}" stroke="#10131c" stroke-width="13" fill="none" stroke-linecap="round" stroke-linejoin="round" opacity=".55"/><path d="${path([[38, 45], ...l])}${path([[62, 45], ...r])}" ${LINE} stroke-width="8"/></g>`;
}
const STAND: Figure = { arms: [[[30, 58], [29, 72]], [[70, 58], [71, 72]]] };
/** `badge`: what it does, small in the corner. */
const moving = (to: Figure, badge = '') => `<g class="from">${person(STAND)}</g><g class="to">${person(to)}</g>${badge}`;
const corner = (color: string, inside: string) => `<g transform="translate(82 82)"><circle r="17" fill="${color}" stroke="#10131c" stroke-width="3"/>${inside}</g>`;
const face = (x: number, y: number, r: number) => `<circle cx="${x}" cy="${y}" r="${r}" fill="#fff"/><g fill="#10131c"><circle cx="${x - r * 0.36}" cy="${y - r * 0.12}" r="${r * 0.13}"/><circle cx="${x + r * 0.36}" cy="${y - r * 0.12}" r="${r * 0.13}"/></g><path d="M${x - r * 0.42} ${y + r * 0.3}Q${x} ${y + r * 0.75} ${x + r * 0.42} ${y + r * 0.3}" ${LINE.replace('#fff', '#10131c')} stroke-width="${r * 0.14}"/>`;
const sparkle = (x: number, y: number, r: number) => `<path d="M${x} ${y - r}Q${x} ${y} ${x + r} ${y}Q${x} ${y} ${x} ${y + r}Q${x} ${y} ${x - r} ${y}Q${x} ${y} ${x} ${y - r}" fill="#ffd84a"/>`;
const crowd = (n: number) => Array.from({ length: n }, (_, i) => person(STAND, [1, 0.8, 0.66, 0.56][n - 1], (i - (n - 1) / 2) * [0, 40, 31, 25][n - 1])).join('');

const DRAWN: Record<string, string> = {
  // gestures
  ready: moving({ arms: [[[31, 26], [33, 6]], [[69, 26], [67, 6]]] }, corner('#63c74d', `<path d="M-8 0L-2 6L8 -6" ${LINE} stroke-width="5"/>`)),
  again: moving({ arms: [[[24, 42], [46, 28]], [[70, 26], [67, 6]]] }, corner('#a06cd5', face(0, 0, 11))),
  pause: moving({ arms: [[[36, 64], [62, 42]], [[64, 64], [38, 42]]] }, corner('#3fa7ff', `<path d="M-5 -7V7M5 -7V7" ${LINE} stroke-width="5"/>`)),
  back: moving({ arms: [[[36, 64], [62, 42]], [[64, 64], [38, 42]]] }, corner('#3fa7ff', `<path d="M4 -8L-5 0L4 8" ${LINE} stroke-width="5"/>`)),
  strong: moving({ arms: [[[18, 45], [18, 22]], [[82, 45], [82, 22]]] }),
  droop: moving({ arms: [[[18, 45], [18, 68]], [[82, 45], [82, 68]]] }),
  come: `<g class="to">${person(STAND, 0.8, 0)}</g><path d="M50 97V97M12 50H26M20 42L28 50L20 58M88 50H74M80 42L72 50L80 58" ${LINE} stroke-width="6"/>`,
  // cards
  play: '<path d="M32 20L78 50L32 80Z" fill="#fff" stroke="#fff" stroke-width="10" stroke-linejoin="round"/>',
  door: `<path d="M24 88V12H64V88" ${LINE} stroke-width="8"/><path d="M24 12L48 22V94L24 88Z" fill="#fff"/><path d="M62 50H92M82 39L93 50L82 61" ${LINE} stroke-width="8"/>`,
  faces: `${face(46, 54, 32)}${sparkle(82, 24, 17)}${sparkle(88, 60, 9)}`,
  people: `${person(STAND, 0.7, -22)}${person(STAND, 0.7, 22)}`,
  one: crowd(1), two: crowd(2), three: crowd(3), four: crowd(4),
  // hands
  open: `<path d="M38 52L30 24M47 47L44 14M57 47L60 15M66 52L75 27M34 66L16 52" ${LINE} stroke-width="11"/><path d="M36 54H68V74Q66 88 52 88Q38 88 36 74Z" fill="#fff" stroke="#fff" stroke-width="6" stroke-linejoin="round"/>`,
  fist: `<path d="M32 40H70V68Q68 86 51 86Q34 86 32 68Z" fill="#fff" stroke="#fff" stroke-width="12" stroke-linejoin="round"/><path d="M41 36V54M51 36V54M61 36V54M34 62H54" ${LINE.replace('#fff', '#10131c')} stroke-width="3.5"/>`,
};
export const ICONS: readonly string[] = Object.keys(DRAWN);
export function icon(name: string): string {
  if (!(name in DRAWN)) throw new Error(`no such icon: ${name}`);
  return `<svg viewBox="0 0 100 100">${DRAWN[name]}</svg>`;
}
