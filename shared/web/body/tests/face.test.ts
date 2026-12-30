import { afterEach, expect, it, vi } from 'vitest';
import { faceBox, type Body, type Box } from '../contract.ts';
import { CalmFace, faceOf, seenAs, type Face, type FaceSeen } from '../face.ts';
import { Faces } from '../faces.ts';
import { HeadFix } from '../head.ts';
import { scriptedBody } from '../scripted.ts';
import { BodyTracker } from '../tracker.ts';

const REST: Face = { left: 0, right: 0, mouth: 0, smile: 0, brows: 0 }, AHEAD = { turn: 0, nod: 0, tilt: 0 }, STEP = 0.08;
const seen = (face: Partial<Face> = {}, more: Partial<FaceSeen> = {}): FaceSeen => ({ ...seenAs({ ...REST, ...face }, AHEAD), ...more });
/** A look every 80 ms, as from the camera. */
const play = (calm: CalmFace, from: number, looks: FaceSeen[]) => looks.map((s, i) => ({ ...calm.update(s, from + i * STEP)! }));
const many = (n: number, s: (i: number) => FaceSeen) => Array.from({ length: n }, (_, i) => s(i));
const used = () => { const calm = new CalmFace(); play(calm, 0, many(50, () => seen())); return calm; };

it('shows every expression it is given', () => {
  for (const [name, face] of Object.entries({ smile: { smile: 1 }, glum: { smile: -1 }, open: { mouth: 1 }, surprised: { brows: 1 }, cross: { brows: -1 }, shut: { left: 1, right: 1 } })) {
    const out = play(used(), 4, many(6, () => seen(face))).at(-1)!;
    for (const [k, v] of Object.entries({ ...REST, ...face })) expect(out[k as keyof Face], `${name}: ${k}`).toBeCloseTo(v, 0);
  }
});

it('the noise of a far face is a face at rest', () => {
  const noise = (i: number, k: number) => Math.sin(i * 12.9898 + k * 78.2) + Math.sin(i * 4.1 + k), calm = new CalmFace(); // standard deviation 1; the sizes are the worst tenth of the photos'
  const out = play(calm, 0, many(400, (i) => seen({}, { left: 0.2 + 0.1 * noise(i, 1), right: 0.2 + 0.1 * noise(i, 2), smile: 0.08 + 0.05 * noise(i, 3), gap: 0.015 + 0.012 * noise(i, 4), corners: -0.012 + 0.006 * noise(i, 5), brows: 0.15 + 0.007 * noise(i, 6) })));
  const share = (test: (f: Face) => boolean) => out.slice(40).filter(test).length / (out.length - 40);
  expect(share((f) => f.left + f.right > 0)).toBeLessThan(0.02);
  expect(share((f) => Math.abs(f.smile) > 0.25 || Math.abs(f.brows) > 0.25 || f.mouth > 0.25)).toBeLessThan(0.02);
});

it('one look with closed eyes is a blink, at once, and it lasts long enough to be seen', () => {
  const calm = used();
  expect(calm.update(seen({ left: 1, right: 1 }), 5)).toMatchObject({ left: 1, right: 1 });
  const open = seen();
  expect(calm.update(open, 5.08)).toMatchObject({ left: 1, right: 1 });
  expect(calm.update(open, 5.16)).toMatchObject({ left: 0, right: 0 });
});

it('narrow eyes, a laugh and a look down are not closed eyes', () => {
  const eyes = (v: number, more: Partial<FaceSeen> = {}) => seen({}, { left: v, right: v, ...more });
  const shut = (faces: Face[]) => faces.filter((f) => f.left || f.right).length;
  expect(shut(play(new CalmFace(), 0, many(60, () => eyes(0.4))))).toBe(0);
  expect(shut(play(used(), 4, many(20, () => eyes(0.37, { smile: 0.93 }))))).toBe(0);
  expect(shut(play(used(), 4, many(20, () => eyes(0.5, { nod: 0.45 }))))).toBe(0);
});

it('a wink is one eye, for longer than a reflection', () => {
  const wink = seen({ left: 1 });
  const [first, second] = play(used(), 4, [wink, seen({ left: 1 })]);
  expect(first).toMatchObject({ left: 0, right: 0 });
  expect(second).toMatchObject({ left: 1, right: 0 });
});

it('somebody who came in laughing is still seen to stop', () => {
  const calm = new CalmFace();
  expect(play(calm, 0, many(50, () => seen({ smile: 1 }))).at(-1)!.smile).toBeGreaterThan(0.5);
  expect(play(calm, 4, many(10, () => seen())).at(-1)!.smile).toBe(0);
});

it('nothing is known of a face not seen for a while', () => {
  const calm = used();
  expect(calm.update(null, 4.2)).not.toBeNull();
  expect(calm.update(null, 5)).toBeNull();
});

it('the head model corrects the skeleton softly, and lets go softly', () => {
  const fix = new HeadFix(), rough = { ...AHEAD, x: 0, y: 0 }, turns: number[] = [];
  for (let i = 0; i < 20; i++) { fix.learn(rough, { ...AHEAD, turn: 0.3 }, i / 12); turns.push(fix.apply(rough, i / 12).turn); }
  expect(turns.at(-1)).toBeCloseTo(0.3, 2);
  for (let i = 60; i < 200; i++) turns.push(fix.apply(rough, i / 30).turn);
  expect(turns.at(-1)).toBeLessThan(0.02);
  turns.reduce((a, b) => { expect(Math.abs(a - b)).toBeLessThan(0.13); return b; }, 0);
});

it('reads the model\'s answer: which way, and in heights of the face', () => {
  const at: Record<number, [number, number]> = { 10: [0.5, 0.2], 152: [0.5, 0.8], 13: [0.5, 0.6], 14: [0.5, 0.66], 61: [0.4, 0.63], 291: [0.6, 0.63], 33: [0.35, 0.4], 263: [0.65, 0.4], 105: [0.35, 0.31], 334: [0.65, 0.31] };
  const points = Array.from({ length: 478 }, (_, i) => ({ x: at[i]?.[0] ?? 0, y: at[i]?.[1] ?? 0 })), a = 0.4; // the head turned to the camera's left
  const out = faceOf({ faceLandmarks: [points], faceBlendshapes: [{ categories: [{ categoryName: 'eyeBlinkLeft', score: 0.7 }] }], facialTransformationMatrixes: [{ data: [Math.cos(a), 0, Math.sin(a), 0, 0, 1, 0, 0, -Math.sin(a), 0, Math.cos(a), 0, 0, 0, 0, 1] }] })!;
  expect(out).toMatchObject({ left: 0.7, right: 0 });
  expect([out.turn, out.nod, out.tilt, out.gap, out.corners, out.brows].map((v) => +v.toFixed(3) + 0)).toEqual([0.4, 0, 0, 0.1, 0, 0.15]);
  expect(faceOf({ faceLandmarks: [], faceBlendshapes: [], facialTransformationMatrixes: [] })).toBeNull();
});

it('looks for a face where the skeleton has it, and not when it is too far or turned away', () => {
  const marks = (ears: number, sure = 1) => Array.from({ length: 33 }, (_, i) => ({ x: i === 7 ? 0.5 + ears / 2 : i === 8 ? 0.5 - ears / 2 : 0.5, y: 0.2, visibility: sure }));
  const box = faceBox(marks(0.1), 0, 3, 0, 1280, 720)!; // lane 0 is on the right of the camera's picture
  expect(box.x).toBeCloseTo(5 / 6);
  expect(box.size).toBeCloseTo((1280 / 3) * 0.1 * 2.4);
  expect(faceBox(marks(0.04), 0, 3, 0, 1280, 720)).toBeNull();
  expect(faceBox(marks(0.1, 0.2), 0, 3, 0, 1280, 720)).toBeNull();
});

afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });
/** Counts the pictures that are open. */
function camera() {
  let open = 0;
  const frame = (): VideoFrame => { open++; let closed = false; return { clone: () => frame(), close: () => { if (!closed) open--; closed = true; } } as unknown as VideoFrame; };
  return { frame, get open() { return open; } };
}
it('takes the faces in turns, one at a time, closes what it does not send, and lives without the model', () => {
  const sent: { frame: VideoFrame; box: Box }[] = [], film = camera();
  const port = { postMessage: (m: object) => { if ('frame' in m) sent.push(m as (typeof sent)[0]); }, terminate: () => {}, onmessage: null as ((e: MessageEvent) => void) | null, onerror: null };
  const faces = new Faces(2, 'CPU', port as unknown as Worker), say = (data: object) => port.onmessage!({ data } as MessageEvent);
  const boxes = [{ x: 0.2, y: 0, size: 90 }, { x: 0.8, y: 0, size: 90 }];
  const show = (now: number): Body[] => { const bodies = [scriptedBody({}, 0, 2), scriptedBody({}, 1, 2)], f = film.frame(); faces.update(f, bodies, boxes, now); f.close(); return bodies; };
  const t = performance.now();
  show(t);
  expect(sent).toHaveLength(0); // still loading
  say({ ready: true });
  show(t); show(t + 33);
  expect(sent.map((s) => s.box.x)).toEqual([0.2]);
  sent[0].frame.close(); say({ seen: seen({ smile: 1 }), tookMs: 9 });
  expect(show(t + 40).map((b) => !!b.face)).toEqual([true, false]);
  expect(sent.map((s) => s.box.x)).toEqual([0.2, 0.8]);
  sent[1].frame.close(); say({ seen: null, tookMs: 9 });
  show(t + 90);
  expect(sent.map((s) => s.box.x)).toEqual([0.2, 0.8, 0.2]);
  sent[2].frame.close();
  expect(film.open).toBe(0);
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  say({ failed: 'no memory' });
  show(t + 500);
  expect(sent).toHaveLength(3);
  expect(film.open).toBe(0);
});

it('the tracker leaves no picture of the camera open, whatever happens: a camera stops when they run out', async () => {
  const film = camera(), workers: { url: string; sent: { frame?: VideoFrame }[]; onmessage: (e: { data: object }) => void }[] = [];
  let next: (now: number, info: object) => void = () => {};
  const video = { videoWidth: 1280, videoHeight: 720, play: async () => {}, requestVideoFrameCallback: (f: typeof next) => { next = f; } };
  vi.stubGlobal('document', { createElement: () => video });
  vi.stubGlobal('navigator', { mediaDevices: { getUserMedia: async () => ({ getVideoTracks: () => [{ getSettings: () => ({}) }] }) } });
  vi.stubGlobal('VideoFrame', function () { return film.frame(); });
  vi.stubGlobal('Worker', class {
    sent: { frame?: VideoFrame }[] = [];
    onmessage = () => {};
    url: string;
    constructor(url: URL) { this.url = String(url); workers.push(this as never); }
    postMessage(m: { frame?: VideoFrame }) { if (m.frame) this.sent.push(m); }
    terminate() { for (const m of this.sent) m.frame!.close(); }
  });
  const tracker = new BodyTracker(2), body = scriptedBody({}, 0, 2);
  tracker.onError = () => {};
  await tracker.start();
  const say = (w: (typeof workers)[0], data: object) => { for (const m of w.sent.splice(0)) m.frame!.close(); w.onmessage({ data }); };
  const [face, hand] = ['face-worker', 'hand-worker'].map((name) => workers.find((w) => w.url.includes(name))!), lanes = () => workers.filter((w) => w !== face && w !== hand).slice(-2);
  for (const w of [face, hand, ...lanes()]) say(w, { ready: true });
  const answers = [{ body, box: { x: 0.2, y: 0.2, size: 90 }, hands: { left: { x: 0.2, y: 0.5, size: 90, angle: 0 }, right: null }, tookMs: 5 }, { body: null, box: null, hands: null, tookMs: 5 }, { failed: 'lost the GPU' }];
  for (let i = 0; i < 30; i++) {
    next(i, {});
    if (i % 4 === 3) next(i, {}); // the trackers are late: a second picture waits
    if (i === 12) { tracker.setLanes(2); for (const w of lanes()) say(w, { ready: true }); continue; } // in the middle of a picture
    lanes().forEach((w, lane) => say(w, answers[(i + lane) % 3]));
    if (i % 5 === 0) say(face, i === 25 ? { failed: 'no memory' } : { seen: seen(), tookMs: 9 });
    if (i % 4 === 0) say(hand, i === 24 ? { failed: 'no memory' } : { seen: { left: { curl: 0.9, sure: 1 }, right: null }, tookMs: 9 });
    while (lanes().some((w) => w.sent.length)) for (const w of lanes()) if (w.sent.length) say(w, answers[0]);
  }
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  say(face, { seen: null, tookMs: 1 });
  say(hand, { seen: null, tookMs: 1 });
  expect(film.open).toBe(0);
  expect(workers).toHaveLength(6);
});
