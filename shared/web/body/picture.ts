/** The camera's picture as the players see themselves (mirrored), with the lanes and the skeletons on top. */
import { BONES, JOINTS, SURE, type Body } from './contract.ts';

export interface Box { x: number; y: number; w: number; h: number }
export const LANE_COLORS = ['#ffd84a', '#3fa7ff', '#ff9a3c', '#63c74d'];

function drawBody(pen: CanvasRenderingContext2D, body: Body, color: string, box: Box) {
  const px = (j: { x: number; y: number }): [number, number] => [box.x + j.x * box.w, box.y + j.y * box.h];
  pen.lineCap = 'round';
  for (const [thick, ink] of [[box.h / 55, '#10131c'], [box.h / 90, color]] as const) {
    pen.lineWidth = thick;
    pen.strokeStyle = ink;
    pen.beginPath();
    for (const [a, b] of BONES) {
      if (body[a].sure < SURE || body[b].sure < SURE) continue;
      pen.moveTo(...px(body[a]));
      pen.lineTo(...px(body[b]));
    }
    pen.stroke();
  }
  pen.fillStyle = '#fff';
  for (const name of JOINTS) {
    if (body[name].sure < SURE) continue;
    pen.beginPath();
    pen.arc(...px(body[name]), name.endsWith('Hand') ? box.h / 45 : box.h / 110, 0, 7);
    pen.fill();
  }
}

/** `video` null: only the lanes and the skeletons. */
export function drawPicture(pen: CanvasRenderingContext2D, video: HTMLVideoElement | null, bodies: readonly (Body | null)[], box: Box): void {
  if (video?.videoWidth) {
    pen.save();
    pen.translate(box.x + box.w, box.y);
    pen.scale(-1, 1);
    pen.drawImage(video, 0, 0, box.w, box.h);
    pen.restore();
  }
  const line = Math.max(1, box.h / 270);
  pen.fillStyle = 'rgba(255,255,255,.6)';
  for (let i = 1; i < bodies.length; i++) pen.fillRect(box.x + (i / bodies.length) * box.w - line / 2, box.y, line, box.h);
  bodies.forEach((body, i) => { if (body) drawBody(pen, body, LANE_COLORS[i], box); });
}
