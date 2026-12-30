/**
 * The magic mirror: the camera's picture, one lane per player, the skeletons on top, and the numbers that
 * say whether body-tracked games can work in this room. A test for grown-ups to read, not a game.
 * Wii Remotes that are connected show their buttons, tilt and turn.
 * Keys: 1-4 lanes, R restart the numbers, P hide the picture, Ctrl+Q (or Back+Start on a pad) leave.
 */
import { drawPicture, LANE_COLORS as COLORS, type Box } from '@shared/body/picture.ts';
import { Stats } from '@shared/body/stats.ts';
import { BodyTracker } from '@shared/body/tracker.ts';
import { Players } from '@shared/input/players.ts';
import { Wiimotes } from '@shared/input/wiimotes.ts';
import { reportToHost } from '@shared/runtime/host.ts';

const query = new URLSearchParams(location.search);
const canvas = document.querySelector('canvas')!, pen = canvas.getContext('2d')!;
const players = new Players();
const wii = new Wiimotes(players);
const tracker = new BodyTracker(Math.min(4, Math.max(1, Number(query.get('lanes')) || 2)), query.get('delegate') === 'CPU' ? 'CPU' : 'GPU');
let stats = new Stats(tracker.lanes);
let picture = !query.has('nopicture');
let trouble = 'Opening the camera';

tracker.onFrame = () => stats.frame(performance.now());
tracker.onTracked = (t) => { trouble = ''; stats.tracked(t); };
tracker.onError = (why) => { trouble = why; console.error(`mirror: ${why}`); };
tracker.start().then(
  (s) => { trouble = 'Loading the tracker'; console.log(`mirror: camera ${s.width}x${s.height} at ${s.frameRate}`); },
  (e) => tracker.onError(`No camera: ${e.message}`),
);

addEventListener('keydown', (e) => {
  if (e.repeat || e.ctrlKey) return;
  const lanes = /^Digit([1-4])$/.exec(e.code);
  if (lanes) tracker.setLanes(Number(lanes[1]));
  if (lanes || e.code === 'KeyR') stats = new Stats(tracker.lanes);
  if (e.code === 'KeyP') picture = !picture;
});

/** The camera's picture on the screen: all of it, centred. */
function fit(): Box {
  const { width: W, height: H } = canvas, ratio = (tracker.video.videoWidth || 16) / (tracker.video.videoHeight || 9);
  const w = Math.min(W, H * ratio), h = w / ratio;
  return { x: (W - w) / 2, y: (H - h) / 2, w, h };
}

function drawNumbers(box: Box) {
  const r = stats.report(), size = Math.round(canvas.height / 36), n = Math.round;
  pen.font = `600 ${size}px system-ui, sans-serif`;
  pen.textBaseline = 'middle';
  const line = (text: string, x: number, y: number, ink: string, align: CanvasTextAlign) => {
    const w = pen.measureText(text).width + size;
    pen.fillStyle = 'rgba(16,19,28,.75)';
    pen.fillRect(align === 'center' ? x - w / 2 : x, y - size * 0.75, w, size * 1.5);
    pen.fillStyle = ink;
    pen.textAlign = align;
    pen.fillText(text, align === 'center' ? x : x + size / 2, y);
  };
  line(trouble || `delay ${n(r.delay.median)} ms (worst ${n(r.delay.worst)})   camera ${n(r.camera)}/s   skeletons ${n(r.tracked)}/s   work ${n(r.work)} ms`,
    size, size * 1.5, trouble ? '#ffd84a' : '#fff', 'left');
  line('1-4 lanes   R restart   P picture   Ctrl+Q leave', size, size * 3.2, '#aab4c8', 'left');
  wii.list.forEach((w, i) => line(
    `Wiimote ${w.n + 1}   ${[...w.buttons].join(' ') || '-'}   tilt ${w.accel?.join(' ') ?? 'none'}   turn ${w.gyro?.join(' ') ?? 'none'}`,
    size, size * (4.9 + 1.7 * i), COLORS[w.n % 4], 'left'));
  r.lanes.forEach((lane, i) => line(
    lane.seen === null ? 'nobody yet' : `seen ${Math.floor(lane.seen * 100)}%   longest gap ${(lane.longestGap / 1000).toFixed(1)} s`,
    box.x + ((i + 0.5) / tracker.lanes) * box.w, canvas.height - size * 1.5, COLORS[i], 'center'));
}

let last = performance.now();
function draw(now: number) {
  requestAnimationFrame(draw);
  players.poll((now - last) / 1000);
  last = now;
  const W = Math.round(innerWidth * devicePixelRatio), H = Math.round(innerHeight * devicePixelRatio);
  if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; }
  const box = fit();
  pen.fillStyle = '#10131c';
  pen.fillRect(0, 0, W, H);
  drawPicture(pen, picture ? tracker.video : null, tracker.bodies, box);
  drawNumbers(box);
  if (players.quitProgress > 0) {
    pen.strokeStyle = '#fff';
    pen.lineWidth = H / 60;
    pen.beginPath();
    pen.arc(W / 2, H / 2, H / 10, -Math.PI / 2, -Math.PI / 2 + players.quitProgress * 2 * Math.PI);
    pen.stroke();
  }
}
requestAnimationFrame(draw);
reportToHost();
// For our tools: the numbers without looking at the picture.
Object.assign(window, { __mirror: { report: () => ({ ...stats.report(), trouble }), tracker, wii } });
