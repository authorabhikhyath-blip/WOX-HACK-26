import Phaser from 'phaser';
// Pixel-exact primitives: every shape is built from 1px rects so nothing is anti-aliased.
export function pxLine(g: Phaser.GameObjects.Graphics, x0: number, y0: number, x1: number, y1: number, t = 1) {
  x0 = Math.round(x0); y0 = Math.round(y0); x1 = Math.round(x1); y1 = Math.round(y1);
  const dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0), sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
  let err = dx + dy;
  for (let i = 0; i < 400; i++) {
    g.fillRect(x0, y0, t, t);
    if (x0 === x1 && y0 === y1) break;
    const e2 = 2 * err;
    if (e2 >= dy) { err += dy; x0 += sx; }
    if (e2 <= dx) { err += dx; y0 += sy; }
  }
}
export function pxCircle(g: Phaser.GameObjects.Graphics, cx: number, cy: number, r: number, fill = false) {
  cx = Math.round(cx); cy = Math.round(cy);
  for (let y = -r; y <= r; y++) for (let x = -r; x <= r; x++) {
    const d = x * x + y * y;
    if (fill ? d <= r * r + r * 0.5 : d <= r * r + r * 0.5 && d >= (r - 1) * (r - 1)) g.fillRect(cx + x, cy + y, 1, 1);
  }
}
export type Rect = [number, number, number, number];
export const overlap = (ax: number, ay: number, aw: number, ah: number, b: Rect) => ax < b[0] + b[2] && ax + aw > b[0] && ay < b[1] + b[3] && ay + ah > b[1];
