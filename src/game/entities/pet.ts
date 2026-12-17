import Phaser from 'phaser';
import { Slime } from './enemy';
import { Player } from './player';

/** Pixel the fox-spirit: utility-style behaviour (follow / attack / guard) + speech bubbles. */
export class Pet {
  g: Phaser.GameObjects.Graphics; bubble: Phaser.GameObjects.Text;
  x = 10; y = 120; target: Slime | null = null; cd = 0; mode: 'follow' | 'attack' | 'return' = 'follow'; bubbleT = 0; t = 0; fast = false;
  constructor(scene: Phaser.Scene) {
    this.g = scene.add.graphics().setDepth(19);
    this.bubble = scene.add.text(0, 0, '', { fontFamily: '"Press Start 2P"', fontSize: '8px', color: '#201a33', backgroundColor: '#fff7d6', padding: { x: 3, y: 2 }, wordWrap: { width: 170 } }).setDepth(40).setVisible(false).setOrigin(0.5, 1);
  }
  say(text: string, ms = 3200) { this.bubble.setText(text).setVisible(true); this.bubbleT = ms; }
  command(enemies: Slime[], near: { x: number; y: number }) {
    let best: Slime | null = null, bd = 150;
    for (const e of enemies) { if (e.dead) continue; const d = Math.abs(e.x - near.x); if (d < bd) { bd = d; best = e; } }
    if (best) { this.target = best; this.mode = 'attack'; return true; }
    return false;
  }
  /** Returns the slime it struck this frame (for damage), if any. */
  step(p: Player, enemies: Slime[]): Slime | null {
    this.t++; if (this.cd > 0) this.cd--; let struck: Slime | null = null;
    // autonomous target pick: the most threatening slime near the player
    if (this.mode === 'follow' && this.cd === 0) {
      for (const e of enemies) if (!e.dead && Math.abs(e.x - p.x) < 70 && Math.abs(e.y - p.y) < 30) { this.target = e; this.mode = 'attack'; break; }
    }
    let tx = p.x - p.facing * 16, ty = p.y - 22 + Math.sin(this.t / 18) * 2, k = 0.12;
    if (this.mode === 'attack' && this.target && !this.target.dead) {
      tx = this.target.x; ty = this.target.y - 5; k = this.fast ? 0.3 : 0.2;
      if (Math.abs(this.x - tx) < 7 && Math.abs(this.y - ty) < 8) { struck = this.target; this.target.hit(this.x); this.mode = 'return'; this.cd = this.fast ? 70 : 140; }
    } else if (this.mode !== 'follow') { this.mode = 'follow'; this.target = null; }
    if (this.mode === 'return') this.mode = 'follow';
    this.x += (tx - this.x) * k; this.y += (ty - this.y) * k;
    if (this.bubbleT > 0) { this.bubbleT -= 16.7; if (this.bubbleT <= 0) this.bubble.setVisible(false); }
    this.bubble.setPosition(Math.round(this.x), Math.round(this.y) - 8);
    this.draw(p.facing); return struck;
  }
  draw(face: number) {
    const g = this.g; g.clear(); const x = Math.round(this.x), y = Math.round(this.y), f = this.mode === 'attack' ? (this.target && this.target.x < this.x ? -1 : 1) : face;
    const wag = Math.floor(this.t / 8) % 2;
    g.fillStyle(0xff7a90, 1); g.fillRect(x - 4, y - 3, 8, 5); g.fillRect(x + f * 3 - (f > 0 ? 0 : 3), y - 6, 4, 4);
    g.fillRect(x + f * 4 - (f > 0 ? 0 : 1), y - 8, 1, 2); g.fillRect(x + f * 2 - (f > 0 ? 0 : 1), y - 8, 1, 2); // ears
    g.fillRect(x - f * 6 - (f > 0 ? 0 : -1), y - 3 - wag, 3, 2);                                               // tail
    g.fillStyle(0xfff0f3, 1); g.fillRect(x - f * 6 - (f > 0 ? -2 : 0) + (f > 0 ? 0 : -1), y - 3 - wag, 1, 2);
    g.fillStyle(0x201a33, 1); g.fillRect(x + f * 4 - (f > 0 ? 0 : 1), y - 5, 1, 1);
    g.fillStyle(0xffe9a8, 0.7); g.fillRect(x - 1, y + 3, 2, 1); // little spirit glow
  }
}
