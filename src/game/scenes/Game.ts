import Phaser from 'phaser';
import { W, H, applyDisplay } from '../display';
import { settings, onSettingsChange } from '../settings';
import { Controls, Actions } from '../systems/input';
import { Player } from '../entities/player';
import { Slime } from '../entities/enemy';
import { Pet } from '../entities/pet';
import { pxLine, pxCircle, Rect } from '../entities/draw';
import { solids, enemies as enemySpawns, zones, npcSpots, checkpoints, goalX, WORLD_W, GROUND_Y } from '../../content/world';
import { cards, mindFor, Reply } from '../ai/mind';
import { Menus, dialogue, inspector, padNav } from '../ui/ui';
import { sfx, audioCtx } from '../systems/audio';

type Mode = 'title' | 'play' | 'ended';
const STEP = 1000 / 60;
const hex = (c: number) => ({ r: (c >> 16) & 255, g: (c >> 8) & 255, b: c & 255 });
const mix = (a: number, b: number, t: number) => { const A = hex(a), B = hex(b); return (Math.round(A.r + (B.r - A.r) * t) << 16) | (Math.round(A.g + (B.g - A.g) * t) << 8) | Math.round(A.b + (B.b - A.b) * t); };
const rng = (seed: number) => () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);

interface Npc { id: string; x: number; g: Phaser.GameObjects.Graphics; mark: Phaser.GameObjects.Text; talked: boolean }

export class GameScene extends Phaser.Scene {
  constructor() { super('Game'); }
  controls!: Controls; menus!: Menus; player!: Player; pet!: Pet; enemies: Slime[] = []; npcs: Npc[] = [];
  mode: Mode = 'title'; acc = 0; t = 0; pending = { jumpPressed: false, jumpReleased: false, attackPressed: false };
  sky!: Phaser.GameObjects.Graphics; hud!: Phaser.GameObjects.Graphics; hills: Phaser.GameObjects.TileSprite[] = []; flags: Phaser.GameObjects.Graphics[] = [];
  zoneTxt!: Phaser.GameObjects.Text; objTxt!: Phaser.GameObjects.Text; promptTxt!: Phaser.GameObjects.Text; arrow!: Phaser.GameObjects.Text; introTxt!: Phaser.GameObjects.Text; gate!: Phaser.GameObjects.Graphics;
  checkpoint = 0; zoneIdx = 0; inventory: string[] = []; worldFlags: Record<string, boolean> = {}; idle = 0; shakeT = 0; barkAt: Record<string, number> = {}; lastGateHint = 0; kills = 0; deaths = 0; startedAt = 0; hurtRecent = 0; bobT = 0;
  camX = 0;

  create() {
    this.cameras.main.setRoundPixels(true).setBounds(0, 0, WORLD_W, H);
    this.sky = this.add.graphics().setScrollFactor(0).setDepth(-30);
    for (let i = 0; i < 2; i++) {
      const key = `hills${i}`; const g = this.make.graphics({ x: 0, y: 0 }, false); const r = rng(11 + i * 7); g.fillStyle(0xffffff, 1);
      const base = 108 - i * 18; let y = base;
      for (let x = 0; x < 320; x++) { y = base - Math.round(Math.sin((x / 320) * Math.PI * (2 + i)) * (10 + i * 4) + Math.sin(x / 7 + i) * 2 + r() * 0.6); g.fillRect(x, y, 1, 180 - y); }
      g.generateTexture(key, 320, 180); g.destroy();
      this.hills.push(this.add.tileSprite(0, 0, 320, 180, key).setOrigin(0).setScrollFactor(0).setDepth(-20 + i).setAlpha(0.5 + i * 0.25));
    }
    this.drawWorld();
    this.gate = this.add.graphics().setDepth(5); this.drawGate(false);
    checkpoints.forEach((x, i) => { const g = this.add.graphics().setDepth(6); this.flags.push(g); this.drawFlag(g, x, i === 0); });
    this.player = new Player(this); this.pet = new Pet(this);
    this.enemies = enemySpawns.map((e) => new Slime(this, e.x, e.range));
    this.npcs = Object.entries(npcSpots).map(([id, x]) => ({ id, x, g: this.add.graphics().setDepth(10), mark: this.add.text(x, 112, '!', { fontFamily: '"Press Start 2P"', fontSize: '8px', color: '#ffd166' }).setOrigin(0.5).setDepth(30), talked: false }));
    const style = { fontFamily: '"Press Start 2P"', fontSize: '8px', color: '#f4f1ff' };
    this.hud = this.add.graphics().setScrollFactor(0).setDepth(50);
    this.zoneTxt = this.add.text(8, 14, '', style).setScrollFactor(0).setDepth(50);
    this.objTxt = this.add.text(8, 26, '', { ...style, color: '#ffd166', wordWrap: { width: 300 }, lineSpacing: 2 }).setScrollFactor(0).setDepth(50);
    this.promptTxt = this.add.text(0, 0, '', { ...style, color: '#201a33', backgroundColor: '#ffd166', padding: { x: 3, y: 2 } }).setDepth(45).setOrigin(0.5, 1).setVisible(false);
    this.arrow = this.add.text(W - 6, 80, '>>', { ...style, color: '#ffd166' }).setScrollFactor(0).setDepth(50).setOrigin(1, 0.5).setVisible(false);
    this.introTxt = this.add.text(W / 2, 40, '', { ...style, color: '#fff7d6', backgroundColor: '#120f24', padding: { x: 4, y: 3 }, align: 'center', wordWrap: { width: 270 } }).setScrollFactor(0).setDepth(50).setOrigin(0.5, 0).setVisible(false);

    const canvas = this.game.canvas;
    this.controls = new Controls(() => canvas, (cx, cy) => { const r = canvas.getBoundingClientRect(); return { x: ((cx - r.left) / r.width) * W + this.cameras.main.scrollX, y: ((cy - r.top) / r.height) * H }; });
    this.menus = new Menus({
      onPlay: () => this.startRun(), onResume: () => { this.acc = 0; }, onQuit: () => { this.mode = 'title'; dialogue.close(); },
      onRestart: () => this.startRun(), applyDisplay: () => applyDisplay(canvas),
    });
    this.menus.init();
    window.addEventListener('keydown', (e) => { if (e.key === 'Escape' && this.menus.stack.length && !dialogue.active) { e.preventDefault(); e.stopImmediatePropagation(); this.menus.back(); } }, true);
    window.addEventListener('resize', () => applyDisplay(canvas));
    onSettingsChange(() => applyDisplay(canvas));
    applyDisplay(canvas);
    this.menus.showTitle();
    this.setZoneVisuals(0);
  }

  // ---------------------------------------------------------------- world drawing
  private zoneAt(x: number) { let i = 0; zones.forEach((z, k) => { if (x >= z.x0) i = k; }); return i; }
  private drawWorld() {
    const g = this.add.graphics().setDepth(0); const r = rng(5);
    for (const s of solids) {
      const z = zones[this.zoneAt(s[0] + s[2] / 2)]; const oneWay = s[3] <= 6;
      if (oneWay) { g.fillStyle(z.top, 1); g.fillRect(s[0], s[1], s[2], 2); g.fillStyle(z.ground, 1); g.fillRect(s[0] + 1, s[1] + 2, s[2] - 2, 2); g.fillStyle(0x000000, 0.25); g.fillRect(s[0] + 1, s[1] + 4, s[2] - 2, 1); continue; }
      g.fillStyle(z.ground, 1); g.fillRect(s[0], s[1], s[2], s[3]);
      g.fillStyle(z.top, 1); g.fillRect(s[0], s[1], s[2], 3);
      g.fillStyle(0x000000, 0.18); for (let x = s[0]; x < s[0] + s[2]; x += 7) for (let y = s[1] + 6; y < H; y += 7) if (r() < 0.5) g.fillRect(x + Math.round(r() * 3), y, 2, 1);
      g.fillStyle(mix(z.top, 0xffffff, 0.35), 1); for (let x = s[0]; x < s[0] + s[2]; x += 3) if (r() < 0.45) g.fillRect(x, s[1] - 1, 1, 1);
    }
    // scenery per zone (seeded so it is stable)
    for (let x = 60; x < WORLD_W - 60; x += 38 + Math.floor(r() * 40)) {
      if (!solids.some((s) => s[3] > 6 && x > s[0] + 6 && x < s[0] + s[2] - 6 && s[1] === GROUND_Y)) continue;
      const zi = this.zoneAt(x); const z = zones[zi]; const pick = r();
      if (zi === 0 || zi === 1) { if (pick < 0.5) { g.fillStyle(0x5a3a22, 1); g.fillRect(x, GROUND_Y - 14, 3, 14); g.fillStyle(zi === 0 ? 0x3da85a : 0xc96b3a, 1); g.fillRect(x - 6, GROUND_Y - 24, 15, 8); g.fillRect(x - 4, GROUND_Y - 28, 11, 5); } else { g.fillStyle(0x8a8aa0, 1); g.fillRect(x, GROUND_Y - 4, 6, 4); g.fillRect(x + 1, GROUND_Y - 5, 4, 1); } }
      else if (zi === 2) { g.fillStyle(0x9a8cff, 1); g.fillRect(x, GROUND_Y - 9, 2, 9); g.fillRect(x - 2, GROUND_Y - 6, 2, 6); g.fillRect(x + 2, GROUND_Y - 7, 2, 7); g.fillStyle(0xe0d9ff, 1); g.fillRect(x, GROUND_Y - 9, 1, 3); }
      else { g.fillStyle(0x3a2d50, 1); g.fillRect(x, GROUND_Y - 22, 2, 22); g.fillStyle(0xffd166, 1); g.fillRect(x - 2, GROUND_Y - 27, 6, 5); g.fillStyle(0xfff3b0, 1); g.fillRect(x - 1, GROUND_Y - 26, 4, 3); g.fillStyle(0xffd166, 0.15); g.fillRect(x - 7, GROUND_Y - 32, 16, 16); }
      void z;
    }
    // signposts at zone borders
    zones.slice(1).forEach((z) => { g.fillStyle(0x5a3a22, 1); g.fillRect(z.x0 + 6, GROUND_Y - 14, 2, 14); g.fillRect(z.x0 + 2, GROUND_Y - 18, 14, 6); g.fillStyle(0xffd166, 1); g.fillRect(z.x0 + 12, GROUND_Y - 16, 3, 2); });
  }
  private drawFlag(g: Phaser.GameObjects.Graphics, x: number, on: boolean) {
    g.clear(); g.fillStyle(0xdddddd, 1); g.fillRect(x, GROUND_Y - 22, 1, 22); g.fillStyle(on ? 0x58d68d : 0x666680, 1); g.fillRect(x + 1, GROUND_Y - 22, 9, 6); g.fillRect(x + 1, GROUND_Y - 16, 6, 1);
  }
  private drawGate(open: boolean) {
    const g = this.gate; g.clear(); const x = goalX;
    g.fillStyle(0x3a2d50, 1); g.fillRect(x - 22, GROUND_Y - 52, 8, 52); g.fillRect(x + 14, GROUND_Y - 52, 8, 52); g.fillRect(x - 22, GROUND_Y - 60, 44, 8);
    g.fillStyle(0xffd166, 1); g.fillRect(x - 22, GROUND_Y - 60, 44, 2); g.fillRect(x - 6, GROUND_Y - 66, 12, 6);
    if (open) { g.fillStyle(0xfff3b0, 0.85); g.fillRect(x - 14, GROUND_Y - 52, 28, 52); g.fillStyle(0xffffff, 0.8); g.fillRect(x - 6, GROUND_Y - 52, 12, 52); }
    else { g.fillStyle(0x1a1430, 1); g.fillRect(x - 14, GROUND_Y - 52, 28, 52); g.fillStyle(0xffd166, 0.5); for (let i = 0; i < 6; i++) g.fillRect(x - 12 + i * 5, GROUND_Y - 50, 1, 50); }
  }
  private setZoneVisuals(i: number) { this.zoneIdx = i; this.zoneTxt.setText(zones[i].name.toUpperCase()); this.objTxt.setText(zones[i].objective); }

  // ---------------------------------------------------------------- run control
  private startRun() {
    this.mode = 'play'; this.checkpoint = 0; this.inventory = []; this.worldFlags = {}; this.kills = 0; this.deaths = 0; this.startedAt = performance.now();
    const p = this.player; p.hp = p.maxHp = 5; p.dead = false; this.pet.fast = false; this.drawGate(false); this.respawn(true);
    this.enemies.forEach((e) => { e.dead = false; e.hp = 2; e.x = e.x0; e.kb = 0; }); this.npcs.forEach((n) => (n.talked = false));
    checkpoints.forEach((x, i) => this.drawFlag(this.flags[i], x, i === 0));
    this.acc = 0; this.flashIntro(zones[0].intro); audioCtx();
    this.time.delayedCall(1800, () => this.bark('start', ['Yip! East is that way!', 'Ready when you are!']));
  }
  private respawn(initial = false) {
    const p = this.player; p.x = checkpoints[this.checkpoint] + 12; p.y = GROUND_Y; p.vx = p.vy = 0; p.hp = p.maxHp; p.inv = 60; p.hurtT = 0; this.pet.x = p.x; this.pet.y = p.y - 20; this.camX = Math.max(0, p.x - W / 2);
    if (!initial) { this.deaths++; sfx.hurt(); this.bark('death', ['Oof! Shake it off!', 'We go again, yip!', 'That pit looked fun, huh?']); this.menus.toast('Back to the last flag'); }
  }
  private flashIntro(t: string) { this.introTxt.setText(t).setVisible(true).setAlpha(1); this.tweens.add({ targets: this.introTxt, alpha: 0, delay: 4200, duration: 700, onComplete: () => this.introTxt.setVisible(false) }); }
  private bark(key: string, lines: string[], cd = 9000) {
    const chat = settings.chatty; if (chat <= 0.02) return; const now = this.time.now; const gap = cd / (0.3 + chat);
    if (now - (this.barkAt[key] ?? -1e9) < gap || now - (this.barkAt.any ?? -1e9) < 3500) return;
    this.barkAt[key] = this.barkAt.any = now; this.pet.say(lines[Math.floor(Math.random() * lines.length)]); sfx.blip(780);
  }
  private ctx() { return { zone: zones[this.zoneIdx].name, objective: zones[this.zoneIdx].objective, flags: this.worldFlags, hp: this.player.hp, inventory: this.inventory }; }

  // ---------------------------------------------------------------- dialogue
  private talk(id: string) {
    const mind = mindFor(id); this.worldFlags[`talked_${id}`] = true; const n = this.npcs.find((q) => q.id === id); if (n) { n.talked = true; n.mark.setVisible(false); }
    inspector.render(mind, mind.last); this.pet.bubble.setVisible(false);
    dialogue.open(mind, () => this.ctx(), (acts) => this.applyActions(acts), () => { this.acc = 0; }, () => {});
  }
  private applyActions(acts: Reply['actions']) {
    for (const a of acts) {
      if (a.type === 'give_item' && a.id && !this.inventory.includes(a.id)) {
        this.inventory.push(a.id); sfx.pickup();
        if (a.id === 'charm') { this.player.maxHp++; this.player.hp = this.player.maxHp; this.menus.toast('Got Heart Charm: +1 heart!'); }
        else if (a.id === 'whistle') { this.pet.fast = true; this.menus.toast('Got Silver Whistle: Pixel fights faster!'); }
        else this.menus.toast(`Got ${a.id}!`);
      }
    }
  }

  // ---------------------------------------------------------------- main loop
  update(_t: number, delta: number) {
    this.t += delta; const a = this.controls.poll();
    const blocked = this.menus.blocking;
    if (!blocked && a.inspectorPressed) inspector.toggle(); else if (a.inspectorPressed) inspector.toggle();
    if (this.mode === 'title') { this.camX = 200 + (Math.sin(this.t / 6000) * 0.5 + 0.5) * 700; this.player.x = this.camX + 40; this.player.y = GROUND_Y; this.player.vx = 0; this.player.onGround = true; this.pet.x = this.player.x - 14; this.pet.y = this.player.y - 18; this.pet.step(this.player, []); this.render(a, true); return; }
    if (blocked) { this.pet.step(this.player, this.enemies); this.render(a, false); return; }
    if (a.pausePressed && this.mode === 'play') { this.menus.showPause(); this.render(a, false); return; }
    this.pending.jumpPressed ||= a.jumpPressed; this.pending.jumpReleased ||= a.jumpReleased; this.pending.attackPressed ||= a.attackPressed;
    this.acc = Math.min(this.acc + delta, 100);
    while (this.acc >= STEP) {
      const s: Actions = { ...a, jumpPressed: this.pending.jumpPressed, jumpReleased: this.pending.jumpReleased, attackPressed: this.pending.attackPressed };
      this.pending = { jumpPressed: false, jumpReleased: false, attackPressed: false };
      this.sim(s); this.acc -= STEP;
    }
    if (a.interactPressed) this.tryTalk();
    if (a.commandPressed) { const ok = this.pet.command(this.enemies, a.aim ?? this.player); if (ok) { sfx.select(); this.pet.say('On it!', 900); } else this.pet.say('Nothing to bite!', 1100); }
    this.render(a, false);
  }

  private nearestNpc() { let best: Npc | null = null, bd = 30; for (const n of this.npcs) { const d = Math.abs(n.x - this.player.x); if (d < bd && Math.abs(this.player.y - GROUND_Y) < 30) { bd = d; best = n; } } return best; }
  private tryTalk() { const n = this.nearestNpc(); if (n) this.talk(n.id); else this.talk('pixel'); }

  private sim(a: Actions) {
    const p = this.player; const sol = solids as Rect[];
    p.step(a, sol); p.sfx();
    if (p.events.hurt) { this.shake(2.5); this.hurtRecent = this.time.now; }
    if (p.events.land && p.vy === 0) { /* dust handled in render */ }
    if (Math.abs(p.vx) > 0.1 || !p.onGround || a.x !== 0) this.idle = 0; else this.idle += STEP;
    // pit
    if (p.y > H + 40) { this.respawn(); return; }
    if (p.x < 6) p.x = 6; if (p.x > WORLD_W - 6) p.x = WORLD_W - 6;
    // enemies
    for (const e of this.enemies) {
      e.step(sol); if (e.dead) continue; const b = e.box();
      const ab = p.attackBox();
      if (ab && !p.hitThisSwing.has(e) && ab[0] < b[0] + b[2] && ab[0] + ab[2] > b[0] && ab[1] < b[1] + b[3] && ab[1] + ab[3] > b[1]) { p.hitThisSwing.add(e); e.hit(p.x); p.hitstop = 3; this.shake(1.5); sfx.hit(); if (e.dead) this.slain(e); }
      if (e.dead) continue;
      const touching = p.x + 3 > b[0] && p.x - 3 < b[0] + b[2] && p.y > b[1] && p.y - 16 < b[1] + b[3];
      if (touching) {
        if (p.vy > 1 && p.y - 4 < b[1] + 3) { e.hit(p.x, 2); p.vy = -3.4; p.hitstop = 3; sfx.hit(); this.shake(1.5); this.slain(e); } // stomp
        else if (p.hurt(e.x)) { this.shake(2); if (p.hp <= 0) { this.respawn(); return; } if (this.time.now - this.hurtRecent < 4000) this.bark('hurt', ['Careful, yip!', 'Dodge! Jump on their heads!']); }
      }
    }
    const struck = this.pet.step(p, this.enemies); if (struck) { sfx.hit(); this.shake(1); if (struck.dead) { this.slain(struck); this.bark('petkill', ['Gotcha!', 'Snack time!']); } }
    // checkpoints
    checkpoints.forEach((x, i) => { if (i > this.checkpoint && p.x > x) { this.checkpoint = i; this.drawFlag(this.flags[i], x, true); sfx.checkpoint(); this.menus.toast('Checkpoint!'); this.bark('cp', ['Flag! Progress saved!', 'Nice, yip!']); } });
    // zones
    const zi = this.zoneAt(p.x); if (zi !== this.zoneIdx) { this.setZoneVisuals(zi); this.flashIntro(zones[zi].intro); this.bark('zone' + zi, [`Ooh, ${zones[zi].name}!`, `${zones[zi].name}. Stay close!`], 1); }
    // proactive pet: idle nudge + first-meeting remarks
    if (this.idle > 15000) { this.bark('idle', ['Psst... east is that way!', `Stuck? Ask me! (${this.controls.glyph('talk')})`]); this.idle = 6000; }
    const near = this.nearestNpc(); if (near && !near.talked) this.bark('npc_' + near.id, near.id === 'mira' ? ['That is Mira. Talk to her!', 'Say hi to Mira!'] : ['Old Tobin! He knows the way.', 'Talk to Tobin, he is wise!']);
    // gate
    if (Math.abs(p.x - goalX) < 22) {
      if (this.worldFlags.talked_pixel) { this.finish(); } else if (this.time.now - this.lastGateHint > 6000) { this.lastGateHint = this.time.now; this.pet.say('The Gate wants a FRIEND. Talk to me!', 3500); }
    }
  }
  private slain(e: Slime) { if (!e.dead) return; this.kills++; this.bark('kill', ['Splat!', 'One less slime!'], 6000); }
  private shake(px: number) { this.shakeT = Math.max(this.shakeT, px * settings.shake); }
  private finish() {
    if (this.mode !== 'play') return; this.mode = 'ended'; this.drawGate(true); sfx.checkpoint();
    const secs = Math.round((performance.now() - this.startedAt) / 1000);
    this.time.delayedCall(900, () => this.menus.showEnd(`You crossed the world in ${secs}s with Pixel by your side. Slimes defeated: ${this.kills}. Falls: ${this.deaths}. Chats had: ${Object.keys(this.worldFlags).filter((k) => k.startsWith('talked_')).length}/3.`));
  }

  // ---------------------------------------------------------------- render
  private render(a: Actions, title: boolean) {
    const cam = this.cameras.main; const p = this.player;
    const lead = title ? 0 : p.facing * 26; const target = Phaser.Math.Clamp(p.x + lead - W / 2, 0, WORLD_W - W);
    if (!title) this.camX += (target - this.camX) * 0.09; // smoothed follow
    this.bobT += 1; let sx = 0, sy = 0; if (this.shakeT > 0.05) { sx = Math.round((Math.random() - 0.5) * this.shakeT * 2); sy = Math.round((Math.random() - 0.5) * this.shakeT * 2); this.shakeT *= 0.82; }
    cam.setScroll(Math.round(this.camX) + sx, sy);
    // sky: banded gradient blended between zones
    const fx = Phaser.Math.Clamp(this.camX + W / 2, 0, WORLD_W); let zi = this.zoneAt(fx); const z0 = zones[zi], z1 = zones[Math.min(zi + 1, zones.length - 1)];
    const k = zi + 1 < zones.length ? Phaser.Math.Clamp((fx - (z1.x0 - 160)) / 160, 0, 1) : 0;
    const top = mix(z0.sky, z1.sky, k), bot = mix(z0.sky2, z1.sky2, k);
    this.sky.clear(); const bands = 24; for (let i = 0; i < bands; i++) { this.sky.fillStyle(mix(top, bot, i / (bands - 1)), 1); this.sky.fillRect(0, Math.floor((i * H) / bands), W, Math.ceil(H / bands) + 1); }
    const night = zi >= 2 ? 1 : 0; if (night || k > 0) { const al = zi >= 2 ? 1 : k; const r = rng(3); this.sky.fillStyle(0xffffff, 0.8 * al); for (let i = 0; i < 40; i++) { const x = Math.floor(r() * W), y = Math.floor(r() * 90); if ((i + Math.floor(this.t / 500)) % 7) this.sky.fillRect(x, y, 1, 1); } }
    this.hills[0].setTint(mix(bot, 0x000000, 0.25)).tilePositionX = Math.round(this.camX * 0.18); this.hills[1].setTint(mix(top, 0x000000, 0.45)).tilePositionX = Math.round(this.camX * 0.34);
    // entities
    const talking = dialogue.active; p.draw(this.t, talking && dialogue.mind?.card.id !== 'pixel' ? true : talking);
    this.enemies.forEach((e) => e.draw());
    for (const n of this.npcs) this.drawNpc(n, p.x);
    // prompt
    const near = this.mode === 'play' && !this.menus.blocking ? this.nearestNpc() : null;
    if (near) { this.promptTxt.setText(`[${this.controls.glyph('talk')}] Talk to ${cards[near.id].name}`).setPosition(Math.round(near.x), 100).setVisible(true); } else if (this.mode === 'play' && !this.menus.blocking && Math.abs(p.x - goalX) > 200) { this.promptTxt.setVisible(false); } else this.promptTxt.setVisible(false);
    this.menus.tipText(!this.menus.blocking && this.mode === 'play' && !near && this.idle > 2500 && Math.abs(p.x - this.pet.x) < 40 ? `${this.controls.glyph('talk')}: talk to Pixel   ·   ${this.controls.glyph('command')}: command Pixel` : null);
    // objective arrow (only after idling: guidance without nagging)
    this.arrow.setVisible(this.mode === 'play' && this.idle > 9000 && !this.menus.blocking && Math.floor(this.t / 350) % 2 === 0);
    // hearts
    const h = this.hud; h.clear(); this.zoneTxt.setVisible(!title); this.objTxt.setVisible(!title); if (title) return; for (let i = 0; i < p.maxHp; i++) { const hx = 8 + i * 10; const full = i < p.hp; h.fillStyle(full ? 0xff4d6d : 0x3a2d50, 1); h.fillRect(hx, 4, 3, 2); h.fillRect(hx + 4, 4, 3, 2); h.fillRect(hx, 6, 7, 2); h.fillRect(hx + 1, 8, 5, 1); h.fillRect(hx + 2, 9, 3, 1); h.fillRect(hx + 3, 10, 1, 1); }
    void a;
  }

  private drawNpc(n: Npc, px: number) {
    const c = cards[n.id]; const col = parseInt(c.color.slice(1), 16); const g = n.g; g.clear(); const x = Math.round(n.x), y = GROUND_Y; const f = px < n.x ? -1 : 1; const t = this.t;
    const near = Math.abs(px - n.x) < 60; const sway = near ? Math.round(Math.sin(t / 220)) : Math.floor(t / 600) % 2;
    g.fillStyle(0x000000, 0.25); g.fillRect(x - 4, y - 1, 8, 1);
    g.fillStyle(col, 1); const hy = y - 15 + sway * (n.id === 'tobin' ? 0 : 1) + (n.id === 'tobin' ? 2 : 0); pxCircle(g, x, hy, 3);
    g.fillRect(x + f, hy - 1, 1, 1); pxLine(g, x, hy + 4, x, y - 6); pxLine(g, x, y - 6, x - 2, y); pxLine(g, x, y - 6, x + 2, y);
    if (n.id === 'mira') { g.fillStyle(0xffffff, 1); g.fillRect(x - 3, y - 11, 6, 6); g.fillStyle(col, 1); g.fillRect(x - 4, hy - 4, 8, 2); pxLine(g, x, y - 10, x + f * 4, y - 7 + (near ? Math.round(Math.sin(t / 180)) * 2 : 0)); pxLine(g, x, y - 10, x - f * 3, y - 7); g.fillStyle(0xffd166, 1); g.fillRect(x - 8, y - 6, 3, 6); g.fillRect(x - 9, y - 7, 5, 1); }
    else { pxLine(g, x, y - 10, x + f * 3, y - 6); g.fillStyle(0xffffff, 1); g.fillRect(x - 2, hy + 3, 5, 3); g.fillStyle(0x8a5a2b, 1); g.fillRect(x + f * 6, y - 16, 1, 16); g.fillStyle(col, 1); g.fillRect(x - 4, hy - 4, 8, 1); g.fillRect(x - 2, hy - 6, 4, 2); }
    n.mark.setPosition(x, 112 + Math.round(Math.sin(t / 200) * 2)).setVisible(!n.talked && this.mode === 'play');
  }
}
void padNav;
