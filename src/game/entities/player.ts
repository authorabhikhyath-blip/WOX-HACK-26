import Phaser from 'phaser';
import { Actions } from '../systems/input';
import { pxLine, pxCircle, overlap, Rect } from './draw';
import { sfx } from '../systems/audio';

// All values per 60 Hz simulation frame. Tuned for: forgiving, reactive, controlled.
export const T = {
  W: 6, H: 16,
  runMax: 1.55, accelGround: 0.22, accelAir: 0.14, friction: 0.28, airDrag: 0.04, turnBoost: 1.6,
  gravity: 0.29, fallMax: 6.2, jumpV: -4.75, jumpCut: 0.45, hangThreshold: 0.9, hangGravity: 0.5,
  coyote: 7, buffer: 7, cornerNudge: 4,
  attackStart: 2, attackActive: 6, attackTotal: 16, attackReach: 15,
  iframes: 70,
};

export class Player {
  g: Phaser.GameObjects.Graphics;
  x = 20; y = 148; vx = 0; vy = 0; // x = center, y = feet
  facing: 1 | -1 = 1; onGround = false; wasGround = false;
  coyote = 0; buffer = 0; attackT = 0; hitThisSwing = new Set<unknown>();
  hp = 5; maxHp = 5; inv = 0; dead = false; phase = 0; squash = 0; hurtT = 0;
  hitstop = 0;
  events: { land?: boolean; jump?: boolean; swing?: boolean; hurt?: boolean } = {};

  constructor(scene: Phaser.Scene) { this.g = scene.add.graphics().setDepth(20); }

  get attacking() { return this.attackT > 0; }
  attackBox(): Rect | null {
    const f = T.attackTotal - this.attackT;
    if (!this.attacking || f < T.attackStart || f > T.attackStart + T.attackActive) return null;
    const w = T.attackReach; const x = this.facing === 1 ? this.x + T.W / 2 : this.x - T.W / 2 - w;
    return [x, this.y - T.H + 1, w, T.H - 2];
  }

  /** One fixed 60 Hz step. */
  step(a: Actions, solids: Rect[]) {
    this.events = {};
    if (this.hitstop > 0) { this.hitstop--; return; }
    if (this.inv > 0) this.inv--;
    if (this.hurtT > 0) this.hurtT--;
    if (this.attackT > 0) this.attackT--; else this.hitThisSwing.clear();

    // --- horizontal: accel/friction, separate air/ground, turn-around boost
    const locked = this.hurtT > 0;
    const dir = locked ? 0 : a.x;
    if (dir !== 0) {
      if (!this.attacking || !this.onGround) this.facing = dir > 0 ? 1 : -1;
      const acc = this.onGround ? T.accelGround : T.accelAir;
      const turning = Math.sign(this.vx) === -Math.sign(dir) && this.vx !== 0;
      this.vx += dir * acc * (turning ? T.turnBoost : 1) * (Math.abs(dir) < 1 ? 1 : 1);
      const lim = T.runMax * Math.min(1, Math.abs(dir) + 0.15);
      this.vx = Phaser.Math.Clamp(this.vx, -lim, lim);
    } else if (!locked) {
      const f = this.onGround ? T.friction : T.airDrag;
      this.vx = Math.abs(this.vx) <= f ? 0 : this.vx - Math.sign(this.vx) * f;
    }
    if (this.attacking && this.onGround) this.vx *= 0.7;

    // --- jump: coyote time + input buffer + variable height
    this.coyote = this.onGround ? T.coyote : Math.max(0, this.coyote - 1);
    this.buffer = a.jumpPressed ? T.buffer : Math.max(0, this.buffer - 1);
    if (this.buffer > 0 && this.coyote > 0 && !locked) {
      this.vy = T.jumpV; this.buffer = 0; this.coyote = 0; this.onGround = false; this.squash = -3; this.events.jump = true;
    }
    if (a.jumpReleased && this.vy < -1.4) this.vy *= T.jumpCut; // short hop on release

    // --- gravity with apex hang
    let g = T.gravity;
    if (a.jumpHeld && Math.abs(this.vy) < T.hangThreshold) g *= T.hangGravity;
    this.vy = Math.min(T.fallMax, this.vy + g);

    // --- attack
    if (a.attackPressed && this.attackT === 0 && !locked) { this.attackT = T.attackTotal; this.events.swing = true; if (this.onGround) this.vx += this.facing * 0.6; }

    // --- collide: x then y (axis separated)
    this.moveX(this.vx, solids);
    this.wasGround = this.onGround;
    this.moveY(this.vy, solids, a.down);
    if (this.onGround && !this.wasGround) { this.events.land = true; this.squash = 3; }
    if (this.squash > 0) this.squash--; else if (this.squash < 0) this.squash++;
    this.phase += Math.abs(this.vx) * 0.22;
  }

  private box(x = this.x, y = this.y): Rect { return [x - T.W / 2, y - T.H, T.W, T.H]; }

  private moveX(dx: number, solids: Rect[]) {
    this.x += dx;
    for (const s of solids) {
      if (s[3] <= 6) continue; // one-way platforms never block sideways
      const b = this.box();
      if (!overlap(b[0], b[1], b[2], b[3], s)) continue;
      if (dx > 0) this.x = s[0] - T.W / 2; else if (dx < 0) this.x = s[0] + s[2] + T.W / 2; this.vx = 0;
    }
  }

  private moveY(dy: number, solids: Rect[], dropThrough: boolean) {
    const prevBottom = this.y;
    this.y += dy; this.onGround = false;
    for (const s of solids) {
      const oneWay = s[3] <= 6; const b = this.box();
      if (!overlap(b[0], b[1], b[2], b[3], s)) continue;
      if (dy >= 0) { // falling / standing
        if (oneWay && (prevBottom > s[1] + 0.01 || dropThrough)) continue;
        this.y = s[1]; this.vy = 0; this.onGround = true;
      } else if (!oneWay) { // head bump: corner correction, nudge around the ledge edge
        const overL = b[0] + b[2] - s[0], overR = s[0] + s[2] - b[0];
        if (overL <= T.cornerNudge && overL < overR) this.x = s[0] - T.W / 2 - 0.01;
        else if (overR <= T.cornerNudge) this.x = s[0] + s[2] + T.W / 2 + 0.01;
        else { this.y = s[1] + s[3] + T.H; this.vy = 0; }
      }
    }
  }

  hurt(fromX: number) {
    if (this.inv > 0 || this.dead) return false;
    this.hp--; this.inv = T.iframes; this.hurtT = 14; this.vy = -2.6; this.vx = (this.x < fromX ? -1 : 1) * 2.2; this.events.hurt = true; this.hitstop = 4;
    return true;
  }

  draw(t: number, talking = false) {
    const g = this.g; g.clear();
    if (this.inv > 0 && this.hurtT === 0 && Math.floor(this.inv / 4) % 2) return; // blink while invulnerable
    const col = this.hurtT > 0 ? 0xff6677 : 0xf4f1ff;
    g.fillStyle(0x000000, 0.25); g.fillRect(Math.round(this.x) - 3, Math.round(this.y) - 1, 6, 1); // shadow
    g.fillStyle(col, 1);
    const f = this.facing; const x = Math.round(this.x); const y = Math.round(this.y);
    const sq = this.squash; // squash/stretch in pixels of head height
    const hy = y - 15 + (sq > 0 ? 2 : sq < 0 ? -1 : 0) + (this.onGround && Math.abs(this.vx) < 0.1 ? (Math.floor(t / 400) % 2) : 0);
    pxCircle(g, x, hy, 3);                                  // head
    g.fillRect(x + f * 1, hy - 1, 1, 1);                    // eye (looks where you face)
    const sy = hy + 4, hipY = y - 6 + (sq > 0 ? 1 : 0);
    pxLine(g, x, sy, x, hipY);                               // torso
    const air = !this.onGround;
    // legs
    if (air) { const up = this.vy < 0; pxLine(g, x, hipY, x - f * 2, y - (up ? 3 : 1)); pxLine(g, x, hipY, x + f * 3, y - (up ? 2 : 0)); }
    else if (Math.abs(this.vx) > 0.15) { const s = Math.sin(this.phase) * 3; pxLine(g, x, hipY, x + s, y); pxLine(g, x, hipY, x - s, y); }
    else { pxLine(g, x, hipY, x - 2, y); pxLine(g, x, hipY, x + 2, y); }
    // arms + attack
    const ay = sy + 1;
    if (this.attacking) {
      const p = (T.attackTotal - this.attackT) / T.attackTotal;
      pxLine(g, x, ay, x + f * 5, ay + (p < 0.3 ? -2 : 1));
      if (p >= 0.12 && p <= 0.55) { g.fillStyle(0xffe9a8, 1); for (let i = 0; i < 6; i++) { const a = -1.3 + i * 0.5; g.fillRect(Math.round(x + f * (6 + Math.cos(a) * 7)), Math.round(ay + Math.sin(a) * 8), 1, 1); } g.fillStyle(col, 1); }
    } else if (talking) { pxLine(g, x, ay, x + f * 4, ay - 2 + (Math.floor(t / 150) % 2)); pxLine(g, x, ay, x - f * 2, ay + 3); }
    else if (air) { pxLine(g, x, ay, x - 3, ay - 2); pxLine(g, x, ay, x + 3, ay - 2); }
    else { const s = Math.abs(this.vx) > 0.15 ? Math.sin(this.phase + Math.PI) * 3 : 0; pxLine(g, x, ay, x + s, ay + 4); pxLine(g, x, ay, x - s, ay + 4); }
  }
  sfx() { const e = this.events; if (e.jump) sfx.jump(); if (e.land) sfx.land(); if (e.swing) sfx.swing(); if (e.hurt) sfx.hurt(); }
}
