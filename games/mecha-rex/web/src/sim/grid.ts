/** Voxel addressing shared by the simulation. */
import { D, H, W } from '../contract.ts';

export const CHUNK = 32;
export const idx = (x: number, y: number, z: number): number => x + W * (z + D * y);
export const inside = (x: number, y: number, z: number): boolean => x >= 0 && x < W && y >= 0 && y < H && z >= 0 && z < D;
export const chunkOf = (x: number, z: number): number => Math.floor(x / CHUNK) + (W / CHUNK) * Math.floor(z / CHUNK);
export const CHUNKS = (W / CHUNK) * (D / CHUNK);
