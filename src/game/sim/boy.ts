import { planck, Vec2, DT, CAT, TUNE, clamp, SimEvent } from './core';
import type { Actions } from '../systems/input';

export interface Rope { id: number; segs: planck.Body[]; anchor: planck.Vec2; anchorBody: planck.Body; len: number }
export type BoyState = 'idle' | 'run' | 'air' | 'grab' | 'rope' | 'swing' | 'hurt' | 'dead' | 'throw' | 'dash' | 'crouch';

export class Boy {
  body: planck.Body;
  feet = 0; facing: 1 | -1 = 1; state: BoyState = 'idle';
  dmgScale = 1; hp = 100; maxHp = 100; invuln = 0; hurtT = 0; dead = false;
  coyote = 0; buffer = 0; swingT = 0; swingHit = new Set<unknown>(); throwT = 0;
  hasBlade = false; rocks = 0; dashT = 0; dashCd = 0; prevGrab = false; airDash = true; crouching = false; windPush = 0; invincible = 0; grabJoint: planck.Joint | null = null; grabbed: planck.Body | null = null;
  rope: Rope | null = null; ropeJoint: planck.Joint | null = null; ropeIdx = 0; ropeCd = 0; ropeLen = 0;
  walkPhase = 0; wasGround = false; lastVy = 0; stepT = 0; airT = 0; mat = 'dirt'; noise = 0; aimAngle = -0.6;
  events: SimEvent[] = [];
  /** ropes to test attach against (set by Level) */
  ropes: Rope[] = [];

  constructor(public world: planck.World, x: number, y: number) {
    const { boyW: w, boyH: h } = TUNE; const hw = w / 2, hh = h / 2, c = 0.12;
    this.body = world.createBody({ type: 'dynamic', position: new Vec2(x, y), fixedRotation: true, bullet: false, linearDamping: 0 });
    this.body.createFixture({
      shape: new planck.Polygon([new Vec2(-hw + c, -hh), new Vec2(hw - c, -hh), new Vec2(hw, -hh + c), new Vec2(hw, hh - c), new Vec2(hw - c, hh), new Vec2(-hw + c, hh), new Vec2(-hw, hh - c), new Vec2(-hw, -hh + c)]),
      density: 90, friction: 0, restitution: 0, filterCategoryBits: CAT.BOY, filterMaskBits: CAT.WORLD | CAT.PROP | CAT.ENEMY, userData: { kind: 'boy' },
    });
    this.body.createFixture({ shape: new planck.Box(hw - 0.08, 0.07, new Vec2(0, hh + 0.02), 0), isSensor: true, filterCategoryBits: CAT.SENSOR, filterMaskBits: CAT.WORLD | CAT.PROP, userData: { kind: 'feet', owner: this } });
    this.body.setUserData(this);
  }

  get pos() { return this.body.getPosition(); }
  get onGround() { return this.feet > 0; }
  get vx() { return this.body.getLinearVelocity().x; }
  get vy() { return this.body.getLinearVelocity().y; }
  setHp(v: number) { this.hp = clamp(v, 0, this.maxHp); }

  damage(amount: number, fromX: number, lethal = false, cause = 'hurt') {
    if (this.dead) return false;
    if (!lethal && (this.invuln > 0 || this.dashT > 0)) return false;
    this.hp = lethal ? 0 : Math.max(0, this.hp - amount * this.dmgScale); this.invuln = TUNE.invuln; this.hurtT = 0.28;
    this.events.push({ t: 'hurt', amount: lethal ? 100 : amount });
    this.releaseGrab(); this.releaseRope(false);
    const dir = this.pos.x < fromX ? -1 : 1; const v = this.body.getLinearVelocity();
    this.body.setLinearVelocity(new Vec2(dir * 4.5, Math.min(v.y, -4)));
    if (this.hp <= 0) { this.dead = true; this.state = 'dead'; this.events.push({ t: 'die', cause }); }
    return true;
  }

  // ---- grab / rope helpers
  private tryGrab() {
    if (this.grabJoint || !this.onGround || this.rope) return;
    const p = this.pos; let best: planck.Body | null = null; let bd = 1e9;
    const lo = new Vec2(Math.min(p.x, p.x + this.facing * 1.0) - 0.1, p.y - 0.6), hi = new Vec2(Math.max(p.x, p.x + this.facing * 1.0) + 0.1, p.y + 0.62);
    this.world.queryAABB(new planck.AABB(lo, hi), (f) => {
      const b = f.getBody(); const ud = f.getUserData() as { kind?: string } | null;
      if (ud?.kind === 'crate' && b.isDynamic()) { const d = Math.abs(b.getPosition().x - p.x); if (d < bd) { bd = d; best = b; } }
      return true;
    });
    if (!best) return;
    const b = best as planck.Body; const anchor = new Vec2(p.x + this.facing * 0.3, p.y + 0.15);
    this.grabJoint = this.world.createJoint(new planck.WeldJoint({ bodyA: this.body, bodyB: b, localAnchorA: this.body.getLocalPoint(anchor), localAnchorB: b.getLocalPoint(anchor), frequencyHz: 0, dampingRatio: 0 }));
    this.grabbed = b; this.events.push({ t: 'grab' });
  }
  releaseGrab() { if (this.grabJoint) { this.world.destroyJoint(this.grabJoint); this.grabJoint = null; this.grabbed = null; } }

  private nearestSeg(r: Rope, hx: number, hy: number) {
    let bi = -1, bd = 0.85;
    r.segs.forEach((s, i) => { const q = s.getPosition(); const d = Math.hypot(q.x - hx, q.y - hy); if (d < bd) { bd = d; bi = i; } });
    return bi;
  }
  private attachRope(r: Rope, idx: number) {
    if (this.ropeJoint) this.world.destroyJoint(this.ropeJoint);
    const head = new Vec2(this.pos.x, this.pos.y - 0.5); const maxLength = Math.max(1.5, Vec2.distance(head, r.anchor));
    this.ropeJoint = this.world.createJoint(new planck.RopeJoint({ bodyA: r.anchorBody, bodyB: this.body, localAnchorA: new Vec2(0, 0), localAnchorB: new Vec2(0, -0.5), maxLength }));
    this.rope = r; this.ropeIdx = idx; this.ropeLen = maxLength;
  }
  releaseRope(boost: boolean) {
    if (!this.ropeJoint) return;
    const r = this.rope!; this.world.destroyJoint(this.ropeJoint); this.ropeJoint = null; this.rope = null; this.ropeCd = 0.45;
    // snap the decorative chain onto the line anchor->hand so it keeps swinging believably
    const head = new Vec2(this.pos.x, this.pos.y - 0.5); const v = this.body.getLinearVelocity(); const n = r.segs.length;
    r.segs.forEach((sg, i) => { const t = (i + 0.5) / n; sg.setPosition(new Vec2(r.anchor.x + (head.x - r.anchor.x) * t, r.anchor.y + (head.y - r.anchor.y) * t)); sg.setLinearVelocity(new Vec2(v.x * t, v.y * t)); sg.setAngle(Math.atan2(r.anchor.x - head.x, head.y - r.anchor.y)); });
    if (boost) { this.body.setLinearVelocity(new Vec2(v.x * 1.12, v.y - 3.2)); }
    this.body.setAngle(0);
  }

  /** One fixed step. a.* are the latched inputs for this step. */
  step(a: Actions, solids?: { rocks: () => planck.Body | null }) {
    const dt = DT; void solids;
    if (this.invuln > 0) this.invuln -= dt; if (this.hurtT > 0) this.hurtT -= dt; if (this.ropeCd > 0) this.ropeCd -= dt;
    if (this.dead) return;
    const b = this.body; const m = b.getMass(); const v = b.getLinearVelocity();
    const ground = this.onGround;
    this.coyote = ground ? TUNE.coyote : Math.max(0, this.coyote - dt);
    this.buffer = a.jumpPressed ? TUNE.buffer : Math.max(0, this.buffer - dt);
    const locked = this.hurtT > 0;

    // landing / thud events
    if (ground && !this.wasGround) { this.events.push({ t: 'land', v: this.lastVy }); if (this.lastVy > 14) this.damage(TUNE.dmg.fall * Math.min(2, (this.lastVy - 12) / 6), this.pos.x, false); }
    this.wasGround = ground; this.lastVy = v.y;
    this.airT = ground ? 0 : this.airT + dt;

    // ---------------- rope mode
    if (this.rope) {
      const r = this.rope;
      if (a.hop || (a.jumpPressed && !a.up)) { this.releaseRope(true); this.state = 'air'; this.buffer = 0; return; }
      if (a.down && a.hop) { this.releaseRope(false); return; }
      b.applyForceToCenter(new Vec2(a.x * m * TUNE.pumpForce, 0), true); // pump
      if (a.x !== 0) this.facing = a.x > 0 ? 1 : -1;
      if ((a.up || a.down) && this.ropeJoint) { this.ropeLen = clamp(this.ropeLen + (a.up ? -2.4 : 2.4) * dt, 1.8, r.len - 0.5); (this.ropeJoint as planck.RopeJoint).setMaxLength(this.ropeLen); }
      this.state = 'rope'; return;
    }

    // ---------------- grab (push/pull crates)
    const wantGrab = a.grabHeld && ground && !locked;
    if (wantGrab && !this.grabJoint) this.tryGrab();
    if (!wantGrab && this.grabJoint) this.releaseGrab();
    if (this.grabJoint && this.grabbed) { const d = Math.abs(this.grabbed.getPosition().x - this.pos.x); if (d > 1.9 || !ground) this.releaseGrab(); }

    // ---------------- dash (blade-dash: brief i-frames, one air dash per jump)
    const dashEdge = a.grabHeld && !this.prevGrab; this.prevGrab = a.grabHeld;
    if (this.dashCd > 0) this.dashCd -= dt; if (ground) this.airDash = true;
    if (dashEdge && this.dashCd <= 0 && !locked && (ground || this.airDash) && this.dashT <= 0) { this.dashT = TUNE.dashTime; this.dashCd = TUNE.dashCd; if (!ground) this.airDash = false; this.events.push({ t: 'dash' }); }
    if (this.dashT > 0) { this.dashT -= dt; b.setGravityScale(0); b.setLinearVelocity(new Vec2(this.facing * TUNE.dashSpeed, Math.min(0, v.y * 0.2))); this.state = 'dash'; if (this.dashT <= 0) b.setLinearVelocity(new Vec2(this.facing * TUNE.runSpeed, 0)); return; }
    this.crouching = a.down && ground;

    // ---------------- horizontal
    let target = locked ? v.x : a.x * TUNE.runSpeed * (this.grabJoint ? TUNE.grabSpeed : 1) * (this.swingT > 0 && ground ? 0.35 : 1) * (this.crouching ? 0 : 1);
    if (this.throwT > 0 && ground) target *= 0.3;
    const acc = ground ? TUNE.accelGround : TUNE.accelAir;
    const f = m * clamp((target - v.x) / DT, -acc, acc);
    b.applyForceToCenter(new Vec2(f, 0), true);
    if (a.x !== 0 && !this.grabJoint && !locked && this.swingT <= 0) this.facing = a.x > 0 ? 1 : -1;
    if (this.grabJoint && a.x !== 0) { /* keep facing toward the crate while dragging */ }

    // ---------------- jump (coyote + buffer, variable height, apex hang, snappy fall)
    if (this.buffer > 0 && this.coyote > 0 && !locked && !this.grabJoint) {
      b.setLinearVelocity(new Vec2(v.x, -TUNE.jump)); this.buffer = 0; this.coyote = 0; this.events.push({ t: 'jump' }); this.feet = 0;
    }
    const v2 = b.getLinearVelocity();
    if (a.jumpReleased && v2.y < -3) b.setLinearVelocity(new Vec2(v2.x, v2.y * TUNE.jumpCut));
    b.setGravityScale(v2.y > 0.5 ? TUNE.fallGravity : (a.jumpHeld && Math.abs(v2.y) < 1.8 ? TUNE.hangGravity : 1));
    b.setAngle(0); b.setAngularVelocity(0);

    // ---------------- rope auto attach (airborne, near a rope segment, not just released one)
    if (!ground && this.ropeCd <= 0 && !locked) {
      const hx = this.pos.x, hy = this.pos.y - 0.5;
      for (const r of this.ropes) { const i = this.nearestSeg(r, hx, hy); if (i > 0) { this.attachRope(r, i); this.events.push({ t: 'rope' }); this.state = 'rope'; return; } }
    }

    // ---------------- melee swing timeline (stick). Unarmed = weak shove handled in Level.
    if (a.attackPressed && this.hasBlade && this.swingT <= 0 && !locked && !this.grabJoint) { this.swingT = TUNE.swingWindup + TUNE.swingActive + TUNE.swingRecover; this.swingHit.clear(); this.events.push({ t: 'swing' }); }
    if (this.swingT > 0) this.swingT -= dt;
    if (this.throwT > 0) this.throwT -= dt;

    // ---------------- footsteps & noise
    const speed = Math.abs(this.vx);
    if (ground && speed > 0.3) { this.walkPhase += speed * dt * 1.9; this.stepT -= dt * speed; if (this.stepT <= 0) { this.stepT = 1.45; this.events.push({ t: 'step', mat: this.mat }); this.noise = Math.max(this.noise, speed > 3 ? 6 : 3); } }
    this.noise = Math.max(0, this.noise - dt * 8);
    this.state = locked ? 'hurt' : this.crouching ? 'crouch' : this.grabJoint ? 'grab' : !ground ? 'air' : this.throwT > 0 ? 'throw' : speed > 0.4 ? 'run' : 'idle';
    if (this.swingT > 0) this.state = ground ? this.state : 'air';
  }

  /** Active swing hitbox in world space, or null. Windup -> active -> recover. */
  swingBox(): { x0: number; y0: number; x1: number; y1: number } | null {
    if (this.swingT <= 0) return null;
    const total = TUNE.swingWindup + TUNE.swingActive + TUNE.swingRecover; const t = total - this.swingT;
    if (t < TUNE.swingWindup || t > TUNE.swingWindup + TUNE.swingActive) return null;
    const p = this.pos; const reach = TUNE.swingReach; const x1 = p.x + this.facing * reach;
    return { x0: Math.min(p.x, x1), x1: Math.max(p.x, x1), y0: p.y - 0.6, y1: p.y + 0.6 };
  }
  swingProgress() { if (this.swingT <= 0) return -1; const total = TUNE.swingWindup + TUNE.swingActive + TUNE.swingRecover; return (total - this.swingT) / total; }
}

