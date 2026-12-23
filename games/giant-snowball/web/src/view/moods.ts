/** Light and colour per round. All colours are kept as raw sRGB triples and mixed there. */
import * as THREE from 'three';

const COLORS = ['top', 'mid', 'fog', 'glow', 'sun', 'hemiSky', 'hemiGround', 'rim', 'peakLit', 'peakShade', 'cloud', 'cloudShade', 'fill'] as const;
const NUMBERS = ['sunInt', 'hemiInt', 'az', 'el', 'near', 'far', 'lantern', 'stars', 'aurora', 'disc', 'fillInt', 'discAz', 'discEl'] as const;
type CKey = typeof COLORS[number];
type NKey = typeof NUMBERS[number];
type Raw = Record<CKey, string> & Record<NKey, number>;

/** az: 0 = ahead (downhill), +90 = right of the screen. el in degrees. */
const RAW: Raw[] = [
  { // morning: crisp and fresh
    top: '#3f8fe0', mid: '#93cdf6', fog: '#d9ebfa', glow: '#fff0cf', sun: '#fff0d2', hemiSky: '#8db9ff', hemiGround: '#cfdcff',
    rim: '#dff0ff', peakLit: '#ffffff', peakShade: '#8fb2e6', cloud: '#ffffff', cloudShade: '#bcd6f5',
    fill: '#ffffff', fillInt: 0.2, sunInt: 2.9, hemiInt: 1.75, az: 62, el: 30, discAz: 62, discEl: 30, near: 55, far: 235, lantern: 0, stars: 0, aurora: 0, disc: 1,
  },
  { // golden afternoon
    top: '#5a8edc', mid: '#f7cf9f', fog: '#ffdcae', glow: '#ffc067', sun: '#ffbe72', hemiSky: '#93a5ef', hemiGround: '#d8b7c8',
    rim: '#ffd59a', peakLit: '#ffe2b4', peakShade: '#a493cf', cloud: '#fff0d6', cloudShade: '#eab2a4',
    fill: '#fff0dc', fillInt: 0.26, sunInt: 3.0, hemiInt: 1.6, az: -40, el: 21, discAz: -21, discEl: 5.4, near: 50, far: 225, lantern: 0.25, stars: 0, aurora: 0, disc: 1,
  },
  { // pink dusk, lanterns lit
    top: '#39418f', mid: '#a873c6', fog: '#f0a3b4', glow: '#ffae86', sun: '#ff9d92', hemiSky: '#7d7fe0', hemiGround: '#a07cc0',
    rim: '#ffb0c4', peakLit: '#ffb9b4', peakShade: '#6d5fae', cloud: '#ffb8bd', cloudShade: '#9a72bb',
    fill: '#ffe6d8', fillInt: 0.42, sunInt: 2.2, hemiInt: 1.75, az: 34, el: 18, discAz: 17, discEl: 4.6, near: 45, far: 215, lantern: 1, stars: 0.35, aurora: 0, disc: 1,
  },
  { // night in the village
    top: '#0c1444', mid: '#26397f', fog: '#4a62a8', glow: '#7f9ae0', sun: '#b9ccff', hemiSky: '#6076d6', hemiGround: '#5a5fa8',
    rim: '#9fc0ff', peakLit: '#93aeea', peakShade: '#2d3f86', cloud: '#5c74ba', cloudShade: '#33478c',
    fill: '#ffe2bd', fillInt: 0.5, sunInt: 1.5, hemiInt: 1.4, az: 125, el: 36, discAz: 40, discEl: 12, near: 50, far: 230, lantern: 1, stars: 1, aurora: 1, disc: 0,
  },
];

export type Mood = Record<CKey, THREE.Vector3> & Record<NKey, number> & { sunDir: THREE.Vector3; discDir: THREE.Vector3 };

const parse = (r: Raw): Mood => {
  const out = { sunDir: new THREE.Vector3(), discDir: new THREE.Vector3() } as Mood;
  const c = new THREE.Color();
  for (const k of COLORS) {
    c.setStyle(r[k], THREE.LinearSRGBColorSpace); // no conversion: keep the raw numbers
    out[k] = new THREE.Vector3(c.r, c.g, c.b);
  }
  for (const k of NUMBERS) out[k] = r[k];
  return out;
};
const MOODS = RAW.map(parse);

function aim(out: THREE.Vector3, az: number, el: number) {
  const a = THREE.MathUtils.degToRad(az), e = THREE.MathUtils.degToRad(el);
  out.set(Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e));
}

export class MoodMixer {
  readonly now: Mood = parse(RAW[0]);
  /** Move towards mood `i`; k = 1 jumps. */
  to(i: number, k: number) {
    const t = MOODS[i];
    for (const c of COLORS) this.now[c].lerp(t[c], k);
    for (const n of NUMBERS) this.now[n] += (t[n] - this.now[n]) * k;
    aim(this.now.sunDir, this.now.az, this.now.el);
    aim(this.now.discDir, this.now.discAz, this.now.discEl); // the sun you see hangs lower than the one that lights
  }
}
export const setSRGB = (c: THREE.Color, v: THREE.Vector3) => c.setRGB(v.x, v.y, v.z, THREE.SRGBColorSpace);
