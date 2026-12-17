// Unified action layer: keyboard + mouse + gamepad -> one set of actions.
// Game code never reads raw keys; this is also where rebinding would live.
export type Device = 'kb' | 'pad';
export interface Actions {
  x: number;                 // -1..1 horizontal move
  down: boolean;
  jumpHeld: boolean; jumpPressed: boolean; jumpReleased: boolean;
  attackPressed: boolean; interactPressed: boolean; commandPressed: boolean;
  pausePressed: boolean; inspectorPressed: boolean;
  aim: { x: number; y: number } | null; // mouse aim in game coordinates (null on pad)
}

const KEYS = {
  left: ['KeyA', 'ArrowLeft'], right: ['KeyD', 'ArrowRight'], down: ['KeyS', 'ArrowDown'],
  jump: ['Space', 'KeyW', 'ArrowUp', 'KeyZ'], attack: ['KeyJ', 'KeyX', 'KeyK'],
  interact: ['KeyE', 'Enter'], command: ['KeyQ'], pause: ['Escape', 'KeyP'], inspector: ['F2', 'Backquote'],
};
// Standard gamepad mapping: 0=A 1=B 2=X 3=Y 4=LB 5=RB 9=Start 8=Back
const DEADZONE = 0.22;

function typing(): boolean {
  const a = document.activeElement as HTMLElement | null;
  return !!a && (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA' || a.tagName === 'SELECT');
}

export class Controls {
  device: Device = 'kb';
  padKind: 'xbox' | 'ps' | 'generic' = 'generic';
  private down = new Set<string>();
  private pressed = new Set<string>();
  private prevPad: boolean[] = [];
  private prevJump = false;
  private mouse = { x: 0, y: 0, active: false, click: false, rclick: false };
  private clientToGame: (cx: number, cy: number) => { x: number; y: number };
  enabled = true;

  constructor(canvasProvider: () => HTMLCanvasElement, toGame: (cx: number, cy: number) => { x: number; y: number }) {
    this.clientToGame = toGame;
    window.addEventListener('keydown', (e) => {
      if (typing() && e.code !== 'F2') return;
      if (!this.down.has(e.code)) this.pressed.add(e.code);
      this.down.add(e.code); this.device = 'kb';
      if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
    });
    window.addEventListener('keyup', (e) => this.down.delete(e.code));
    window.addEventListener('blur', () => this.down.clear());
    const bind = () => {
      const c = canvasProvider();
      c.addEventListener('mousemove', (e) => { const p = this.clientToGame(e.clientX, e.clientY); this.mouse.x = p.x; this.mouse.y = p.y; this.mouse.active = true; this.device = 'kb'; });
      c.addEventListener('mousedown', (e) => { const p = this.clientToGame(e.clientX, e.clientY); this.mouse.x = p.x; this.mouse.y = p.y; this.mouse.active = true; this.device = 'kb'; if (e.button === 0) this.mouse.click = true; if (e.button === 2) this.mouse.rclick = true; });
      c.addEventListener('contextmenu', (e) => e.preventDefault());
    };
    bind();
    window.addEventListener('gamepadconnected', (e) => {
      const id = (e as GamepadEvent).gamepad.id.toLowerCase();
      this.padKind = /054c|playstation|dualsense|dualshock/.test(id) ? 'ps' : /xbox|045e|xinput/.test(id) ? 'xbox' : 'generic';
    });
  }

  private any(codes: string[], set: Set<string>) { return codes.some((c) => set.has(c)); }

  /** Poll once per rendered frame. Returns edge-triggered presses for that frame. */
  poll(): Actions {
    const kd = (k: string[]) => this.any(k, this.down);
    const kp = (k: string[]) => this.any(k, this.pressed);
    let x = (kd(KEYS.right) ? 1 : 0) - (kd(KEYS.left) ? 1 : 0);
    let down = kd(KEYS.down);
    let jumpHeld = kd(KEYS.jump);
    let attack = kp(KEYS.attack) || this.mouse.click;
    let interact = kp(KEYS.interact);
    let command = kp(KEYS.command) || this.mouse.rclick;
    let pause = kp(KEYS.pause);
    let insp = kp(KEYS.inspector);

    const pads = (navigator.getGamepads?.() ?? []).filter(Boolean) as Gamepad[];
    const gp = pads[0];
    if (gp) {
      const b = gp.buttons.map((v) => v.pressed);
      const edge = (i: number) => b[i] && !this.prevPad[i];
      let ax = gp.axes[0] ?? 0;
      if (Math.abs(ax) < DEADZONE) ax = 0;
      const dx = (b[15] ? 1 : 0) - (b[14] ? 1 : 0);
      const padX = dx !== 0 ? dx : ax;
      const padJump = b[0];
      const padDown = b[13] || (gp.axes[1] ?? 0) > 0.6;
      if (padX !== 0 || padJump || b.some((v, i) => v && !this.prevPad[i])) this.device = 'pad';
      if (padX !== 0) x = padX;
      down = down || padDown; jumpHeld = jumpHeld || padJump;
      attack = attack || edge(2) || edge(7); interact = interact || edge(3);
      command = command || edge(4) || edge(5); pause = pause || edge(9); insp = insp || edge(8);
      this.prevPad = b;
    }
    const a: Actions = {
      x, down, jumpHeld,
      jumpPressed: jumpHeld && !this.prevJump, jumpReleased: !jumpHeld && this.prevJump,
      attackPressed: attack, interactPressed: interact, commandPressed: command,
      pausePressed: pause, inspectorPressed: insp,
      aim: this.mouse.active && this.device === 'kb' ? { x: this.mouse.x, y: this.mouse.y } : null,
    };
    this.prevJump = jumpHeld;
    this.pressed.clear(); this.mouse.click = false; this.mouse.rclick = false;
    if (!this.enabled) { a.x = 0; a.jumpHeld = false; a.jumpPressed = false; a.attackPressed = false; a.interactPressed = false; a.commandPressed = false; }
    return a;
  }

  /** Button label for a prompt, matching the device the player last used. */
  glyph(action: 'interact' | 'attack' | 'jump' | 'command' | 'talk'): string {
    if (this.device === 'pad') {
      const ps = this.padKind === 'ps';
      return { interact: ps ? '△' : 'Y', talk: ps ? '△' : 'Y', attack: ps ? '□' : 'X', jump: ps ? '✕' : 'A', command: 'LB' }[action];
    }
    return { interact: 'E', talk: 'E', attack: 'J / Click', jump: 'Space', command: 'Q / R-Click' }[action];
  }
}
