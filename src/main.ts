import '@fontsource/press-start-2p';
import '@fontsource/vt323';
import './style.css';
import Phaser from 'phaser';
import { GameScene } from './game/scenes/Game';
import { W, H } from './game/display';

(async () => {
  await Promise.all([document.fonts.load('8px "Press Start 2P"'), document.fonts.load('22px "VT323"')]).catch(() => {});
  const game = new Phaser.Game({
    type: Phaser.AUTO, width: W, height: H, parent: 'game-container', backgroundColor: '#120f24',
    pixelArt: true, roundPixels: true, antialias: false,
    scale: { mode: Phaser.Scale.NONE },
    input: { keyboard: false, gamepad: false, mouse: true },
    audio: { noAudio: true },
    fps: { target: 60, smoothStep: false },
    scene: [GameScene],
  });
  (window as any).__game = game; // handy for debugging / tests
})();
