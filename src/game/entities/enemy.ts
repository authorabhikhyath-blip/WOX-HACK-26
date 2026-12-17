import Phaser from 'phaser';
import { Rect } from './draw';

export class Slime {
  g: Phaser.GameObjects.Graphics;
  x: number; y = 148; vx: number; vy = 0; hp = 2; dir: 1 | -1 = 1; flash = 0; dead = false; t = Math.random() * 100; kb = 0;
  readonly W = 10; readonly H = 7;
  constructor(scene: Phaser.Scene, public x0: number, public range: number) { this.x = x0; this.vx = 0.3; this.g = scene.add.graphics().setDepth(15); }
  box(): Rect { return [this.x - this.W / 2, this.y - this.H, this.W, this.H]; }

  step(solids: Rect[]) {
    if (this.dead) return;
    this.t++; if (this.flash > 0) this.flash--;
    if (this.kb !== 0) { this.x += this.kb; this.kb *= 0.8; if (Math.abs(this.kb) < 0.1) this.kb = 0; }
    else { this.x += this.vx * this.dir; if (Math.abs(this.x - this.x0) > this.range) this.dir = this.x > this.x0 ? -1 : 1; }
    // stay on ground: find the floor under us; turn around at ledges
    const probe = this.x + this.dir * (this.W / 2 + 2);
    const floorHere = solids.some((s) => this.x >= s[0] && this.x <= s[0] + s[2] && s[1] >= 146 && s[1] <= 150);
    const floorAhead = solids.some((s) => probe >= s[0] && probe <= s[0] + s[2] && s[1] >= 146 && s[1] <= 150);
    if (!floorAhead) this.dir = (this.dir * -1) as 1 | -1;
    if (!floorHere) { this.x = this.x0; }
  }
  hit(from: number, dmg = 1) { this.hp -= dmg; this.flash = 6; this.kb = (this.x < from ? -1 : 1) * 3; if (this.hp <= 0) this.dead = true; }
  draw() {
    const g = this.g; g.clear(); if (this.dead) return;
    const bob = Math.floor(this.t / 14) % 2; const x = Math.round(this.x), y = Math.round(this.y);
    const col = this.flash > 0 ? 0xffffff : 0x58d68d;
    g.fillStyle(0x000000, 0.25); g.fillRect(x - 5, y - 1, 10, 1);
    g.fillStyle(col, 1); g.fillRect(x - 5, y - 4 - bob, 10, 4 + bob); g.fillRect(x - 4, y - 6 - bob, 8, 2); g.fillRect(x - 3, y - 7 - bob, 6, 1);
    g.fillStyle(0x1b2a3a, 1); g.fillRect(x - 3 + (this.dir > 0 ? 1 : 0), y - 5 - bob, 1, 2); g.fillRect(x + 1 + (this.dir > 0 ? 1 : 0), y - 5 - bob, 1, 2);
  }
}
