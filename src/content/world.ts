// World layout in pixel coordinates (internal resolution 320x180). Story devs: edit zones/NPC spots/objectives here.
// Solids are [x, y, w, h]. Ground top is y=148. Jump apex ~38px, max jump distance ~45px: keep gaps <= 40, steps <= 30.
export interface Zone { name: string; x0: number; sky: number; sky2: number; ground: number; top: number; objective: string; intro: string }
export const GROUND_Y = 148;
export const WORLD_W = 3400;

export const zones: Zone[] = [
  { name: 'Meadow Crossroads', x0: 0,    sky: 0x5fb7e8, sky2: 0xbfe6ff, ground: 0x6b4a2f, top: 0x59c15b, objective: 'Head east. Talk to Mira at the crossroads.', intro: 'Use the stick / A,D to walk. Jump with Space / A button.' },
  { name: 'Broken Pits',       x0: 900,  sky: 0xf0a868, sky2: 0xffe0b0, ground: 0x6a3d3d, top: 0xd98a4a, objective: 'Cross the pits. Find Old Tobin.', intro: 'Hold jump longer for higher jumps.' },
  { name: 'Dim Caves',         x0: 1800, sky: 0x2b2457, sky2: 0x4a3f8a, ground: 0x2c2c44, top: 0x6a6ad0, objective: 'Take the high ledges. Beware the slimes.', intro: 'Slimes ahead! Attack with J / X button.' },
  { name: 'Lantern Road',      x0: 2650, sky: 0x1b1f3a, sky2: 0x7a4a9a, ground: 0x2a2038, top: 0xffd166, objective: 'Reach the Lantern Gate with Pixel.', intro: 'The Gate opens for those who bring a friend.' },
];

type R = [number, number, number, number];
const g = (x0: number, x1: number): R => [x0, GROUND_Y, x1 - x0, 40]; // ground slab
const p = (x: number, y: number, w: number): R => [x, y, w, 6];      // floating platform

export const solids: R[] = [
  g(-40, 860), g(896, 1010), g(1046, 1160), g(1196, 1330), g(1366, 1500), g(1530, 1800),
  p(1100, 124, 40), p(1250, 118, 40), p(1420, 120, 40),
  g(1800, 2000), g(2034, 2180), g(2216, 2330), g(2368, 2650),
  p(1930, 112, 50), p(2100, 100, 50), p(2260, 110, 40), p(2420, 112, 60), p(2490, 92, 40),
  g(2650, 3400),
  p(2800, 118, 50), p(2960, 108, 50), p(3100, 118, 50),
];

export interface EnemySpawn { x: number; range: number }
export const enemies: EnemySpawn[] = [
  { x: 1580, range: 70 }, { x: 1700, range: 50 }, { x: 1860, range: 40 }, { x: 2080, range: 40 }, { x: 2400, range: 80 },
  { x: 2530, range: 60 }, { x: 2760, range: 80 }, { x: 3000, range: 70 },
];
export const npcSpots: Record<string, number> = { mira: 420, tobin: 1240 };
export const checkpoints = [20, 880, 1560, 2660];
export const goalX = 3330;
