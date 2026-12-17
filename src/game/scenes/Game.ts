import { Application } from 'pixi.js';
import { WorldView, Cam } from '../view/world';
import { Level, freshSnapshot, Flags } from '../sim/level';
import { severance as def } from '../levels/severance';
import { Controls, Actions } from '../systems/input';
import { settings, onSettingsChange } from '../settings';
import { layout, applyCss } from '../display';
import { Menus, dialogue, inspector } from '../ui/ui';
import { sfx, audioCtx, startAmbience, stopAmbience, setMood, setHeartbeat } from '../systems/audio';
import { cards, mindFor, resetRun, arbiterVerdict, Reply, Telemetry } from '../ai/mind';
import { DT } from '../sim/core';

type Mode = 'title' | 'play' | 'ended';
const STEP = 1000 / 60;

export class Game {
  view!: WorldView; level!: Level; controls!: Controls; menus!: Menus; mode: Mode = 'title';
  acc = 0; pending = { jumpPressed: false, jumpReleased: false, attackPressed: false, hop: false, interact: false };
  story: { flags: Flags; deaths: number; startedAt: number; idle: number; talkedTo: Set<string> } = { flags: {}, deaths: 0, startedAt: 0, idle: 0, talkedTo: new Set() };
  cam: Cam = { x: 4, y: 5.05, zoom: 1.2, shake: 0 }; freeze = 0; talkingId: string | null = null; lastZoom = 1.2; t = 0; respawning = false; arbiterTimer = 0; endShown = false; bossHandled = false;

  constructor(public app: Application) {}

  init() {
    const canvas = this.app.canvas as HTMLCanvasElement; document.getElementById('game-container')!.appendChild(canvas);
    this.view = new WorldView(this.app, def); this.relayout();
    this.controls = new Controls(() => canvas, (cx, cy) => ({ x: cx, y: cy }));
    this.menus = new Menus({ onPlay: () => this.beginRun(true), onResume: () => { this.acc = 0; }, onQuit: () => { this.mode = 'title'; dialogue.close(); stopAmbience(); this.resetLevel(); }, onRestart: () => this.beginRun(false), applyDisplay: () => this.relayout() });
    this.menus.init(); this.resetLevel(); this.menus.showTitle();
    window.addEventListener('resize', () => this.relayout()); onSettingsChange(() => this.relayout());
    this.app.ticker.add((tk) => this.frame(Math.min(tk.deltaMS, 100)));
  }
  relayout() { const l = layout(); this.app.renderer.resize(l.W, l.H); applyCss(this.app.canvas as HTMLCanvasElement); this.view.resize(l.W, l.H); this.view.applyFilters(); }
  resetLevel(flags: Flags = {}) { this.level = new Level(def, freshSnapshot(), flags); this.cam.x = this.level.boy.pos.x; }

  beginRun(prologue: boolean) {
    resetRun(); this.story = { flags: {}, deaths: 0, startedAt: performance.now(), idle: 0, talkedTo: new Set() }; this.resetLevel(); this.mode = 'play'; this.endShown = false; this.bossHandled = false; this.arbiterTimer = 0;
    const go = () => { this.mode = 'play'; this.story.startedAt = performance.now(); this.acc = 0; audioCtx(); startAmbience(); const z = def.zones[0]; this.menus.zoneCard(z.name, z.objective); };
    this.mode = 'play'; if (prologue) this.menus.cine.play(go); else go();
  }

  // ------------------------------------------------------------------ telemetry & talking
  private puzzleState(): string {
    const L = this.level, x = L.boy.pos.x;
    if (x < 95) return `mirror_gate:${L.flags.gateOpen ? 'open' : 'locked'}`;
    if (x < 200) return `bridge:${L.bridge.state}${L.marrow.failed ? ' (marrow cut the rope)' : ''}`;
    return `seal:${L.boss.active ? 'fight shield=' + L.boss.shield.toFixed(0) : 'sealed'}`;
  }
  telemetry = (): Telemetry => ({ player_hp: Math.round(this.level.boy.hp), distance_to_static_wall: this.level.gap, deaths_count: this.story.deaths, current_puzzle_state: this.puzzleState(), zone: this.level.zoneName, maskCorrect: this.level.maskCorrect });

  private nearestNpc(): string | null {
    const L = this.level; let best: string | null = null, bd = 1e9; const bx = L.boy.pos.x;
    for (const n of L.def.npcs) { if (n.id === 'discard') continue; const d = Math.abs(n.x - bx); if (d < n.talkRange && d < bd && (n.id !== 'marrow' || bx > 160)) { bd = d; best = n.id; } }
    return best;
  }
  talk(id: string, opts: Partial<{ opening: string; emotion: any; placeholder: string; onClose: () => void; onReply: (r: Reply, t: string) => void; chips: string[] }> = {}) {
    const mind = mindFor(id); this.talkingId = id; this.story.talkedTo.add(id); if (id === 'marrow') this.level.flags.metMarrow = true; this.level.inDialogue = true;
    const first = !mind.st.met; const opening = opts.opening ?? (first ? cards[id].opening : `${cards[id].name} turns toward you. The static hums behind you.`);
    dialogue.open(mind, this.telemetry, () => { this.talkingId = null; this.level.inDialogue = false; this.acc = 0; opts.onClose?.(); }, {
      opening, emotion: opts.emotion ?? (id === 'marrow' ? 'panicked' : 'cynical'), placeholder: opts.placeholder, chips: opts.chips,
      onReply: (r, text) => { this.onNpcReply(id, r); opts.onReply?.(r, text); },
    });
  }
  private onNpcReply(id: string, r: Reply) {
    const L = this.level; const mind = mindFor(id); const msg = L.applyWorldAction(id, r.world_action, mind.trust);
    if (id === 'marrow') L.setMarrowTrust(mind.trust, r.trust_delta);
    if (r.world_action !== 'NONE') this.menus.toast(msg || r.world_action.replace('_', ' '));
    else if (r.trust_delta >= 15) this.menus.toast(`${cards[id].name} trusts you more`);
    else if (r.trust_delta <= -15) this.menus.toast(`${cards[id].name} flinches`);
    if (id === 'marrow' && L.marrow.failed && r.trust_delta < 0) this.menus.toast('The rope is cut');
    if (id === 'vane' && mind.trust >= 50) L.allies.vane = true; if (id === 'sera' && mind.trust >= 50 && r.world_action === 'JOIN_BOSS_FIGHT') L.allies.sera = true; if (id === 'marrow' && mind.trust >= 60) L.allies.marrow = true;
  }

  // ------------------------------------------------------------------ main frame
  frame(dtMs: number) {
    this.t += dtMs; const a = this.controls.poll(); const L = this.level; const blocked = this.menus.blocking;
    if (a.inspectorPressed) inspector.toggle();
    if (this.mode === 'title') { this.cam.x = 4 + Math.sin(this.t / 4000) * 2.5; this.cam.y = 5.05; this.cam.zoom = 1.1 + Math.sin(this.t / 9000) * 0.03; this.view.update(L, this.cam, dtMs / 1000, null, { wallGap: 99 }); return; }
    if (a.pausePressed && !blocked && this.mode === 'play' && !this.respawning) { this.menus.showPause(); }
    if (!blocked && this.mode === 'play') this.menus.tipText(this.promptText());
    else this.menus.tipText(null);
    if (this.freeze > 0) this.freeze--;
    else if (this.mode === 'play' && !this.menus.cine.el.classList.contains('show')) {
      const live = !this.menus.blocking || dialogue.active; // world keeps ticking during dialogue (static never rests)
      if (live) {
        const inDlg = dialogue.active; this.pending.jumpPressed ||= a.jumpPressed && !inDlg; this.pending.jumpReleased ||= a.jumpReleased; this.pending.attackPressed ||= a.attackPressed && !inDlg; this.pending.hop ||= a.hop && !inDlg; this.pending.interact ||= a.interactPressed && !inDlg;
        this.acc = Math.min(this.acc + dtMs, 100);
        while (this.acc >= STEP) {
          const s: Actions = inDlg ? this.idleActions() : { ...a, jumpPressed: this.pending.jumpPressed, jumpReleased: this.pending.jumpReleased, attackPressed: this.pending.attackPressed, hop: this.pending.hop };
          this.pending = { jumpPressed: false, jumpReleased: false, attackPressed: false, hop: false, interact: false }; L.step(s); this.acc -= STEP; this.handleEvents();
          if (this.mode !== 'play') break;
        }
        if (!inDlg && a.interactPressed) this.interact();
      }
    }
    this.afterStep(dtMs / 1000, a);
  }
  private idleActions(): Actions { return { x: 0, down: false, up: false, hop: false, interactHeld: false, grabHeld: false, throwPressed: false, aimStick: null, jumpHeld: false, jumpPressed: false, jumpReleased: false, attackPressed: false, interactPressed: false, commandPressed: false, pausePressed: false, inspectorPressed: false, aim: null }; }

  private promptText(): string | null {
    const L = this.level; const b = L.boy; if (b.dead || dialogue.active) return null; const bx = b.pos.x; const c = this.controls;
    if (!L.flags.gateOpen && bx > 85 && bx < 92) { let near = false; L.def.gate.masks.forEach((mx) => { if (Math.abs(bx - mx) < 0.9) near = true; }); if (near) return `[${c.glyph('interact')}] touch the mask`; }
    if (!L.flags.bridgeOpen && !L.marrow.failed && Math.abs(bx - L.def.bridge.plateX) < 1.4 && L.marrow.holding) return `Hold [${c.glyph('interact')}] on the lever`;
    const id = this.nearestNpc(); if (id) return `[${c.glyph('talk')}] speak to ${cards[id].name}`;
    if (!b.hasBlade && bx < L.def.blade.x - 1) return 'Forward.';
    return null;
  }
  private interact() { const L = this.level; if (L.boy.dead) return; if (L.interact()) return;
    if (!L.flags.bridgeOpen && !L.marrow.failed && L.marrow.holding && Math.abs(L.boy.pos.x - L.def.bridge.plateX) < 1.4) return;   // at the lever, E means HOLD, not talk
    const id = this.nearestNpc(); if (id) this.talk(id); }

  private handleEvents() {
    const L = this.level; const ev = L.events.splice(0);
    for (const e of ev) switch (e.t) {
      case 'jump': sfx.jump(); break; case 'land': if (e.v > 3) sfx.land(e.v); break; case 'step': sfx.step(); break; case 'swing': sfx.swing(); break; case 'dash': sfx.dash(); break;
      case 'hit': sfx.hit(); this.freeze = 3; this.cam.shake = Math.max(this.cam.shake, 0.4); break; case 'kill': sfx.hit(); break;
      case 'hurt': sfx.hurt(); this.cam.shake = Math.max(this.cam.shake, 0.8); break;
      case 'die': sfx.die(); setHeartbeat(0); this.story.deaths++; break;
      case 'pickup': sfx.pickup(); this.menus.toast('The chipped blade'); break; case 'lantern': sfx.lantern(); this.menus.toast('A lantern remembers you'); break;
      case 'chime': sfx.chime(0.8); this.cam.shake = Math.max(this.cam.shake, 0.5); break; case 'shatter': sfx.shatter(); break; case 'gate': sfx.gate(); this.menus.toast('The gate opens'); break;
      case 'maskWrong': sfx.maskWrong(); this.menus.toast('The static surges'); break; case 'maskRight': sfx.maskRight(); break; case 'bridge': sfx.bridge(); if (e.state === 'open') this.menus.toast('The bridge holds'); if (e.state === 'collapsed') this.menus.toast('The bridge falls'); break;
      case 'rubble': sfx.rubble(); break; case 'wind': sfx.gust(); break; case 'growl': sfx.growl(e.who); break; case 'wave': sfx.wave(); break; case 'sealHit': sfx.seal(); this.cam.shake = 1.2; this.menus.toast(e.left > 0 ? `The Seal cracks (${e.left})` : 'The Seal breaks'); break;
      case 'zone': { const z = def.zones.find((q) => q.name === e.name); if (z && this.mode === 'play') this.menus.zoneCard(z.name, z.objective); break; }
      case 'wallHit': this.menus.toast('The static takes you'); break;
      case 'bossIntro': if (!this.bossHandled) { this.bossHandled = true; this.startBossIntro(); } break;
      case 'bossStart': sfx.chime(1.4); break;
      case 'arbiter': this.startArbiter(); break;
    }
  }

  // ------------------------------------------------------------------ boss + final lock
  private startBossIntro() {
    const L = this.level; const mind = mindFor('discard'); const open = mind.confrontation();
    this.menus.zoneCard('THE FIRST DISCARD', 'It remembers what you did.'); sfx.chime(1.6);
    this.talk('discard', { opening: open, emotion: 'hostile', placeholder: 'Answer it, or say nothing…', onClose: () => { L.allies.vane = mindFor('vane').trust >= 50; L.allies.marrow = mindFor('marrow').trust >= 60 && !L.marrow.failed; L.allies.sera = mindFor('sera').trust >= 50; L.startBoss();
      const names = [L.allies.vane && 'Vane', L.allies.marrow && 'Marrow', L.allies.sera && 'Sera'].filter(Boolean); if (names.length) this.menus.toast(`${names.join(', ')} stand with you`); else this.menus.toast('You stand alone'); } });
  }
  private startArbiter() {
    const L = this.level; this.story.idle += L.idleT; let answered = false;
    this.talk('discard', { opening: 'The Seal is open. One question remains: why do you refuse to be erased?', emotion: 'cynical', placeholder: 'Why do you refuse to be erased?', chips: ['I made a promise.', 'Because of the ones who helped me.', "I'm going back for her."],
      onReply: (_r, text) => { if (answered) return; answered = true; const trusts = { vane: mindFor('vane').trust, marrow: mindFor('marrow').trust, sera: mindFor('sera').trust };
        const v = arbiterVerdict(text, { trusts, deaths: this.story.deaths, marrowFailed: L.marrow.failed, idleSeconds: this.story.idle });
        window.setTimeout(() => { dialogue.close(); this.finish(v); }, 4200); } });
  }
  private finish(v: { ending: string; title: string; text: string; score: number }) {
    if (this.endShown) return; this.endShown = true; this.mode = 'ended'; this.level.endGame(); sfx.chime(1.8); stopAmbience();
    const secs = Math.round((performance.now() - this.story.startedAt) / 1000);
    window.setTimeout(() => this.menus.showEnd(`ENDING ${v.ending}: ${v.title}`, v.text, `${secs}s · deaths ${this.story.deaths} · trust Vane ${mindFor('vane').trust} · Marrow ${mindFor('marrow').trust} · Sera ${mindFor('sera').trust}`), 800);
  }

  // ------------------------------------------------------------------ per-frame presentation
  private afterStep(dt: number, _a: Actions) {
    const L = this.level; const b = L.boy; Object.assign(this.story.flags, L.flags);
    if (L.needsRespawn && !this.respawning && this.mode === 'play') { this.respawning = true; this.menus.blackout(true); window.setTimeout(() => { this.story.idle += L.idleT; const next = new Level(def, L.snapshot(), this.story.flags); this.level = next; this.cam.x = next.boy.pos.x; this.acc = 0; this.menus.blackout(false); this.respawning = false; }, 520); }
    // camera
    const tgt = b.dead && L.ragdoll[0] ? L.ragdoll[0].body.getPosition() : b.pos; const look = b.dead ? 0 : b.facing * 2.6 + b.vx * 0.12;
    let zt = 1; for (const z of def.zoom) { if (tgt.x >= z.x) zt = z.z; } if (L.boss.active || L.boss.intro) zt = 0.72; this.lastZoom += (zt - this.lastZoom) * Math.min(1, dt * 1.2);
    this.cam.x += (tgt.x + look - this.cam.x) * Math.min(1, dt * 4.5); const ty = 5.05 + Math.max(-3, Math.min(3, (tgt.y - 7.4) * 0.55)); this.cam.y += (ty - this.cam.y) * Math.min(1, dt * 3); this.cam.zoom = this.lastZoom;
    this.cam.shake = Math.max(L.shake * 1.8, this.cam.shake * 0.9) * settings.shake;
    this.view.update(L, this.cam, dt, this.talkingId, { wallGap: L.gap });
    // HUD + audio mood
    const frac = b.hp / b.maxHp; this.menus.setHealth(frac, this.mode === 'play' && (frac < 0.999 || b.invuln > 0)); this.menus.setPressure(1 - L.gap / 22);
    setMood({ wall: Math.max(0, 1 - L.gap / 26), tension: Math.max(0, 1 - L.gap / 14) + (L.boss.active ? 0.6 : 0), wind: L.windActive ? 1 : 0 });
    if (this.mode === 'play') setHeartbeat(frac < 0.3 && !b.dead ? 92 : 0);
    void DT;
  }
}
