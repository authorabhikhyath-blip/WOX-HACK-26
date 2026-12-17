// Persistent player settings (localStorage). Single source of truth for menu + game.
export type ScaleMode = 'fit' | 'integer';
export type BrainMode = 'auto' | 'cloud' | 'offline';

export interface Settings {
  windowRes: string;        // 'auto' | '1280x720' | ...
  scaleMode: ScaleMode;
  crt: boolean;
  master: number; sfx: number; voice: number;
  ttsOn: boolean;
  micId: string; speakerId: string;
  shake: number;            // 0..1 screenshake amount
  chatty: number;           // 0..1 pet barks frequency
  brain: BrainMode;
}

export const DEFAULTS: Settings = {
  windowRes: 'auto', scaleMode: 'integer', crt: false,
  master: 0.8, sfx: 0.7, voice: 0.9, ttsOn: true,
  micId: 'default', speakerId: 'default',
  shake: 0.7, chatty: 0.6, brain: 'auto',
};

const KEY = 'wox.settings.v1';
export const settings: Settings = (() => {
  try { return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) || '{}') }; }
  catch { return { ...DEFAULTS }; }
})();

type Listener = () => void;
const listeners = new Set<Listener>();
export const onSettingsChange = (fn: Listener) => { listeners.add(fn); return () => listeners.delete(fn); };
export function saveSettings(): void {
  localStorage.setItem(KEY, JSON.stringify(settings));
  listeners.forEach((l) => l());
}
