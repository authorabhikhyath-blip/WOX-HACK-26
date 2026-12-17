import { settings } from './settings';
export const W = 320, H = 180;
/** Resolution / scaling: integer = perfect pixels (letterboxed), fit = fills the window. Also CRT toggle. */
export function applyDisplay(canvas: HTMLCanvasElement) {
  let mw = window.innerWidth, mh = window.innerHeight;
  if (settings.windowRes !== 'auto') { const [w, h] = settings.windowRes.split('x').map(Number); mw = Math.min(mw, w); mh = Math.min(mh, h); }
  let w: number, h: number;
  if (settings.scaleMode === 'integer') { const k = Math.max(1, Math.floor(Math.min(mw / W, mh / H))); w = W * k; h = H * k; }
  else { const s = Math.min(mw / W, mh / H); w = Math.round(W * s); h = Math.round(H * s); }
  canvas.style.width = `${w}px`; canvas.style.height = `${h}px`;
  const c = document.getElementById('game-container')!; c.style.width = `${w}px`; c.style.height = `${h}px`;
  const sl = document.getElementById('scanlines')!; sl.style.width = `${w}px`; sl.style.height = `${h}px`; sl.style.left = `${(window.innerWidth - w) / 2}px`; sl.style.top = `${(window.innerHeight - h) / 2}px`;
  document.getElementById('app')!.classList.toggle('crt', settings.crt);
}
