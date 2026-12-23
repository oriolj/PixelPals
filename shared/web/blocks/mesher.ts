/** Blocks -> triangles, one chunk at a time. Pure arrays: no GPU, so Vitest checks it directly. */
import { BLOCKS, type Block } from './contract.ts';
import { FACES } from './textures.ts';

export const CX = 32, CY = 16, CZ = 32; // wide and flat, like the levels: few draw calls
const PX = CX + 2, PY = CY + 2;         // with a border of neighbours
export const PADDED = PX * PY * (CZ + 2);
/** Index in the padded copy; x, y, z from -1 to the chunk size. */
export const padded = (x: number, y: number, z: number) => x + 1 + PX * (y + 1 + PY * (z + 1));

export const id = (b: Block) => BLOCKS.indexOf(b) + 1; // 0 = air
const WATER = id('water'), GLASS = id('glass'), LAMP = id('lamp');
const solid = Uint8Array.from({ length: BLOCKS.length + 1 }, (_, i) => (i && i !== WATER && i !== GLASS ? 1 : 0));

/** normal, u axis, v axis (u x v = normal) and the corner where u = v = 0 */
const SIDES = [
  { n: [1, 0, 0], u: [0, 0, -1], v: [0, 1, 0], o: [1, 0, 1] },
  { n: [-1, 0, 0], u: [0, 0, 1], v: [0, 1, 0], o: [0, 0, 0] },
  { n: [0, 0, 1], u: [1, 0, 0], v: [0, 1, 0], o: [0, 0, 1] },
  { n: [0, 0, -1], u: [-1, 0, 0], v: [0, 1, 0], o: [1, 0, 0] },
  { n: [0, 1, 0], u: [1, 0, 0], v: [0, 0, -1], o: [0, 1, 1] },
  { n: [0, -1, 0], u: [1, 0, 0], v: [0, 0, 1], o: [0, 0, 0] },
].map((s) => ({ ...s, step: padded(s.n[0], s.n[1], s.n[2]) - padded(0, 0, 0), du: padded(s.u[0], s.u[1], s.u[2]) - padded(0, 0, 0), dv: padded(s.v[0], s.v[1], s.v[2]) - padded(0, 0, 0) }));
const CORNERS = [[0, 0], [1, 0], [1, 1], [0, 1]];
const SHADE = [1, 0.8, 0.64, 0.5]; // by the number of neighbours that crowd a corner

export const LAMP_REACH = 9;
export interface LampSpot { x: number; y: number; z: number } // the centre of a lamp

/** How much one lamp gives at a distance: full nearby, nothing at LAMP_REACH. */
export const lampAt = (d: number) => { const k = Math.max(0, 1 - d / LAMP_REACH); return k * k; };

export interface MeshData {
  position: Float32Array; normal: Int8Array; uv: Uint8Array;
  /** texture layer, corner shade, lamp light, glow (solid) or wave (see-through) */
  tile: Uint8Array;
  index: Uint32Array;
}

class Quads {
  position: number[] = []; normal: number[] = []; uv: number[] = []; tile: number[] = []; index: number[] = [];
  data(): MeshData | null {
    if (!this.index.length) return null;
    return { position: new Float32Array(this.position), normal: new Int8Array(this.normal), uv: new Uint8Array(this.uv), tile: new Uint8Array(this.tile), index: new Uint32Array(this.index) };
  }
}

const hash = (x: number, y: number, z: number) => { let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 1274126177); h = Math.imul(h ^ (h >>> 13), 1103515245); return (h ^ (h >>> 16)) >>> 0; };

/** cells: PADDED ids. ox, oy, oz: the chunk's corner in the world. lamps: those within LAMP_REACH, world centres. */
export function meshChunk(cells: Uint8Array, ox: number, oy: number, oz: number, lamps: readonly LampSpot[]): { solid: MeshData | null; clear: MeshData | null } {
  const opaque = new Quads(), clear = new Quads();
  const shade = [0, 0, 0, 0];
  for (let z = 0; z < CZ; z++) for (let y = 0; y < CY; y++) for (let x = 0; x < CX; x++) {
    const here = padded(x, y, z), b = cells[here];
    if (!b) continue;
    const see = !solid[b], out = see ? clear : opaque;
    const surface = b === WATER && cells[here + SIDES[4].step] !== WATER;
    const h = hash(x + ox, y + oy, z + oz);
    for (let f = 0; f < 6; f++) {
      const s = SIDES[f], front = here + s.step, next = cells[front];
      if (solid[next] || (see && next === b)) continue;
      const faces = FACES[b - 1], set = f === 4 ? faces.top : f === 5 ? faces.bottom : faces.side;
      const layer = set[h % set.length], tone = see ? 1 : 0.955 + ((h >>> 8) % 8) * 0.0064;
      const base = out.position.length / 3;
      for (let c = 0; c < 4; c++) {
        const [cu, cv] = CORNERS[c], su = cu ? s.du : -s.du, sv = cv ? s.dv : -s.dv;
        const a = solid[cells[front + su]], d = solid[cells[front + sv]];
        shade[c] = see ? 1 : SHADE[a && d ? 3 : a + d + solid[cells[front + su + sv]]];
        const px = x + s.o[0] + s.u[0] * cu + s.v[0] * cv, py = y + s.o[1] + s.u[1] * cu + s.v[1] * cv, pz = z + s.o[2] + s.u[2] * cu + s.v[2] * cv;
        let dark = 1;
        for (const l of lamps) {
          const dx = l.x - px - ox, dy = l.y - py - oy, dz = l.z - pz - oz, dist = Math.hypot(dx, dy, dz);
          const ahead = dx * s.n[0] + dy * s.n[1] + dz * s.n[2];
          // a lamp set flush in a wall (its centre half a block behind) still lights that wall
          if (dist < LAMP_REACH && ahead > -0.6) dark *= 1 - lampAt(dist) * (0.45 + 0.55 * Math.max(0, ahead / dist));
        }
        out.position.push(px, surface && py > y ? py - 0.14 : py, pz);
        out.normal.push(s.n[0] * 127, s.n[1] * 127, s.n[2] * 127);
        out.uv.push(cu, cv);
        out.tile.push(layer, Math.round(shade[c] * tone * 255), Math.round((1 - dark) * 255), b === LAMP ? 255 : surface && py > y ? 255 : 0);
      }
      // Split along the diagonal that keeps the corner shading smooth.
      if (shade[0] + shade[2] >= shade[1] + shade[3]) out.index.push(base, base + 1, base + 2, base, base + 2, base + 3);
      else out.index.push(base + 1, base + 2, base + 3, base + 1, base + 3, base);
    }
  }
  return { solid: opaque.data(), clear: clear.data() };
}
