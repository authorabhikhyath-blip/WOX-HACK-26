// Pure simulation (no rendering): planck.js world + shared constants. Runs headless in Node for tests.
import * as planck from 'planck';
export { planck };
export const Vec2 = planck.Vec2;
export const DT = 1 / 60;
export const GRAVITY = 26;           // m/s^2 (y points DOWN, same as the screen)
export const CAT = { WORLD: 1, BOY: 2, PROP: 4, ENEMY: 8, ROPE: 16, RAG: 32, SENSOR: 64 };

/** Data tuning in one place: tweak feel here. */
export const TUNE = {
  runSpeed: 4.3, accelGround: 55, accelAir: 24, jump: 9.2, jumpCut: 0.5, coyote: 0.1, buffer: 0.12,
  hangGravity: 0.6, fallGravity: 1.25, grabSpeed: 0.42, pumpForce: 10,
  boyW: 0.44, boyH: 1.28,
  swingWindup: 0.16, swingActive: 0.14, swingRecover: 0.32, swingReach: 1.75,
  throwSpeed: 15.5, invuln: 0.9,
  dashSpeed: 13.5, dashTime: 0.17, dashCd: 0.7,
  dmg: { stalker: 20, bell: 25, rubble: 18, shock: 25, fall: 25 },
};

export type SimEvent =
  | { t: 'land'; v: number } | { t: 'jump' } | { t: 'step'; mat: string } | { t: 'hurt'; amount: number } | { t: 'die'; cause: string }
  | { t: 'swing' } | { t: 'hit'; who: string; x?: number; y?: number } | { t: 'dash' } | { t: 'pickup'; what: string } | { t: 'lantern'; id: number }
  | { t: 'rope' } | { t: 'grab' } | { t: 'chime' } | { t: 'shatter' } | { t: 'gate' } | { t: 'maskWrong' } | { t: 'maskRight' } | { t: 'bridge'; state: string }
  | { t: 'rubble' } | { t: 'wind' } | { t: 'kill'; who: string; x?: number; y?: number } | { t: 'growl'; who: string } | { t: 'wave' } | { t: 'sealHit'; left: number }
  | { t: 'bossStart' } | { t: 'bossIntro' } | { t: 'arbiter' } | { t: 'zone'; name: string } | { t: 'wallHit' } | { t: 'thud'; v: number } | { t: 'echo'; id: string };

export function makeWorld() {
  return new planck.World({ gravity: new Vec2(0, GRAVITY) });
}
export const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
