import { Level, freshSnapshot } from '../src/game/sim/level';
import { severance } from '../src/game/levels/severance';
const L = new Level(severance, freshSnapshot());
const base: any = { x: 1, down: false, up: false, hop: false, interactHeld: false, grabHeld: false, throwPressed: false, aimStick: null, jumpHeld: false, jumpPressed: false, jumpReleased: false, attackPressed: false, interactPressed: false, commandPressed: false, pausePressed: false, inspectorPressed: false, aim: null };
let jh = false;
for (let i = 0; i < 400; i++) {
  const b = L.boy, px = b.pos.x; const jump = b.onGround && ((px > 11.8 && px < 14) || L.shards.some((s) => s.state !== 'gone' && s.x - s.w / 2 - px > 0.6 && s.x - s.w / 2 - px < 1.0 && Math.abs(L.groundY(px) - 8) < 5));
  const a = { ...base, jumpHeld: jump || (!b.onGround && jh && b.vy < 0), jumpPressed: false, jumpReleased: false }; a.jumpPressed = a.jumpHeld && !jh; jh = a.jumpHeld; L.step(a);
  if (i % 8 === 0) console.log(i, 'x', px.toFixed(2), 'y', b.pos.y.toFixed(2), b.onGround ? 'G' : 'A', L.shards.slice(0, 4).map((s) => s.state[0] + s.t.toFixed(1)).join(','));
  if (b.pos.x > 36 || b.dead) break;
}
