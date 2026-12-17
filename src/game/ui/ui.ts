import { settings, saveSettings, DEFAULTS, Settings } from '../settings';
import { Mind, Reply, GameCtx, Emotion, resetMinds } from '../ai/mind';
import { sfx, applyVolume, applySink, audioCtx } from '../systems/audio';
import { speak, stopSpeaking, listenOnce, sttSupported, listDevices, unlockDeviceLabels, ttsSupported } from '../systems/voice';

const $ = <T extends HTMLElement = HTMLElement>(s: string, r: ParentNode = document) => r.querySelector(s) as T;
const root = () => $('#ui');
export interface Hooks { onPlay(): void; onResume(): void; onQuit(): void; onRestart(): void; applyDisplay(): void }

// ---------------------------------------------------------------- gamepad navigation for DOM overlays
class PadNav {
  private idx = 0; private prev: boolean[] = []; private rep = 0; private active: HTMLElement | null = null;
  onBack: (() => void) | null = null; onX: (() => void) | null = null;
  constructor() { const loop = () => { this.tick(); requestAnimationFrame(loop); }; requestAnimationFrame(loop); }
  setActive(el: HTMLElement | null) { this.active = el; this.idx = 0; this.mark(); }
  items(): HTMLElement[] { return this.active ? Array.from(this.active.querySelectorAll<HTMLElement>('[data-nav]')).filter((e) => !(e as HTMLButtonElement).disabled && e.offsetParent !== null) : []; }
  mark() { this.items().forEach((e, i) => e.classList.toggle('nav-focus', i === this.idx)); }
  private tick() {
    if (!this.active) return;
    const gp = (navigator.getGamepads?.() ?? []).find(Boolean); if (!gp) return;
    const b = gp.buttons.map((x) => x.pressed); const edge = (i: number) => b[i] && !this.prev[i];
    const ay = gp.axes[1] ?? 0, ax = gp.axes[0] ?? 0; this.rep = Math.max(0, this.rep - 1);
    const up = edge(12) || (ay < -0.6 && this.rep === 0), dn = edge(13) || (ay > 0.6 && this.rep === 0);
    const lf = edge(14) || (ax < -0.6 && this.rep === 0), rt = edge(15) || (ax > 0.6 && this.rep === 0);
    const its = this.items(); if (!its.length) { this.prev = b; return; }
    if (up || dn || lf || rt) this.rep = 12;
    const cur = its[Math.min(this.idx, its.length - 1)];
    if (up || dn) { this.idx = (this.idx + (dn ? 1 : -1) + its.length) % its.length; this.mark(); sfx.select(); }
    if (lf || rt) {
      if (cur instanceof HTMLInputElement && cur.type === 'range') { cur.value = String(Number(cur.value) + (rt ? 1 : -1) * Number(cur.step || 0.05)); cur.dispatchEvent(new Event('input')); }
      else if (cur instanceof HTMLSelectElement) { cur.selectedIndex = Math.max(0, Math.min(cur.options.length - 1, cur.selectedIndex + (rt ? 1 : -1))); cur.dispatchEvent(new Event('change')); }
      else if (its.length > 1 && cur.classList.contains('chip')) { this.idx = (this.idx + (rt ? 1 : -1) + its.length) % its.length; this.mark(); sfx.select(); }
    }
    if (edge(0)) { const c = its[Math.min(this.idx, its.length - 1)]; if (c instanceof HTMLInputElement && c.type === 'text') c.focus(); else c.click(); }
    if (edge(1)) this.onBack?.();
    if (edge(2)) this.onX?.();
    this.prev = b;
  }
}
export const padNav = new PadNav();

// ---------------------------------------------------------------- faces (portrait drawn pixel by pixel)
export function drawFace(c: HTMLCanvasElement, color: string, emo: Emotion, talking = false) {
  c.width = 24; c.height = 24; const x = c.getContext('2d')!; x.imageSmoothingEnabled = false;
  x.fillStyle = '#1d1838'; x.fillRect(0, 0, 24, 24);
  x.fillStyle = color; for (let y = -9; y <= 9; y++) for (let xx = -9; xx <= 9; xx++) if (xx * xx + y * y <= 82) x.fillRect(12 + xx, 12 + y, 1, 1);
  x.fillStyle = '#201a33';
  const eye = (ex: number, ey: number, w = 2, h = 3) => x.fillRect(ex, ey, w, h);
  if (emo === 'happy') { eye(7, 10, 3, 1); eye(14, 10, 3, 1); eye(6, 9, 1, 1); eye(10, 9, 1, 1); eye(13, 9, 1, 1); eye(17, 9, 1, 1); }
  else if (emo === 'angry') { eye(7, 10, 3, 2); eye(14, 10, 3, 2); x.fillRect(6, 8, 4, 1); x.fillRect(14, 8, 4, 1); x.fillRect(9, 9, 1, 1); x.fillRect(14, 9, 1, 1); }
  else if (emo === 'sad') { eye(8, 10); eye(14, 10); x.fillRect(7, 8, 3, 1); x.fillRect(14, 8, 3, 1); }
  else if (emo === 'scared') { eye(7, 9, 3, 4); eye(14, 9, 3, 4); }
  else if (emo === 'curious') { eye(8, 10); eye(15, 9, 2, 4); x.fillRect(14, 7, 4, 1); }
  else { eye(8, 10); eye(14, 10); }
  const mouth = talking ? [[10, 15, 4, 3]] : emo === 'happy' ? [[8, 15, 1, 1], [9, 16, 6, 1], [15, 15, 1, 1]] : emo === 'angry' || emo === 'sad' ? [[9, 17, 6, 1], [8, 16, 1, 1], [15, 16, 1, 1]] : emo === 'scared' ? [[10, 15, 4, 3]] : [[9, 16, 6, 1]];
  mouth.forEach(([a, b, w, h]) => x.fillRect(a, b, w, h));
}

// ---------------------------------------------------------------- Mind inspector (shows judges the AI isn't scripted)
class Inspector {
  el!: HTMLElement; shown = false; status = '';
  init() {
    this.el = document.createElement('div'); this.el.id = 'insp'; root().appendChild(this.el);
    fetch('/api/status').then((r) => r.json()).then((j) => { this.status = j.keyPresent ? `OpenRouter key ✔ · free models: ${j.models.slice(0, 4).join(', ')}` : 'No API key → offline brain'; this.render(null, null); }).catch(() => { this.status = 'proxy unreachable → offline brain'; this.render(null, null); });
  }
  toggle() { this.shown = !this.shown; this.el.style.display = this.shown ? 'block' : 'none'; }
  render(m: Mind | null, r: Reply | null) {
    const esc = (s: string) => s.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]!));
    this.el.innerHTML = `<div class="pf" style="font-size:11px;color:var(--acc)">MIND INSPECTOR  <span class="hint">(F2 / Back)</span></div><div class="hint">${esc(this.status || 'checking brain…')}</div>` +
      (m ? `<b>NPC</b>${esc(m.card.name)} · trust ${m.relationship}/100 <span class="meter"><i style="width:${Math.max(0, (m.relationship + 100) / 2)}%"></i></span>` : '<div class="hint">Talk to an NPC to see its mind.</div>') +
      (m ? `<b>MEMORY (persisted)</b><pre>${esc(m.memory.join('\n') || '— nothing yet —')}</pre>` : '') +
      (r ? `<b>LAST TURN</b>provider: <span style="color:var(--ok)">${r.provider}</span> · ${esc(r.model)} · ${r.ms} ms<br>emotion: ${r.emotion} · trust Δ ${r.delta >= 0 ? '+' : ''}${r.delta}<br>actions: ${esc(JSON.stringify(r.actions))}
        <b>RETRIEVED LORE (only facts the NPC may use)</b><pre>- ${esc(r.retrieved.join('\n- '))}</pre><b>RAW MODEL OUTPUT</b><pre>${esc(r.raw.slice(0, 600))}</pre>` : '');
  }
}
export const inspector = new Inspector();

// ---------------------------------------------------------------- dialogue
class Dialogue {
  el!: HTMLElement; open_ = false; mind: Mind | null = null; busy = false; typing: number | null = null; full = ''; listen: { stop: () => void } | null = null;
  private getCtx!: () => GameCtx; private onActions!: (a: Reply['actions']) => void; private onClose!: () => void; private onReply?: (r: Reply) => void;
  get active() { return this.open_; }
  init() {
    this.el = document.createElement('div'); this.el.id = 'dlg'; this.el.className = 'overlay';
    this.el.innerHTML = `<div class="panel"><canvas></canvas>
      <div><span class="name pf"></span><span class="role"></span><span class="trust hint" style="float:right"></span></div>
      <div class="text"></div>
      <div><div class="chips"></div>
      <div class="inrow" style="margin-top:8px"><input type="text" data-nav maxlength="200" placeholder="Type anything to ask…  (Enter to send)" /><button class="btn" data-nav data-send>Ask</button><button class="btn" data-nav data-mic title="Speak (X on controller)">🎤 Speak</button><button class="btn" data-nav data-close>Leave (Esc / B)</button></div></div></div>`;
    root().appendChild(this.el);
    const inp = $<HTMLInputElement>('input', this.el);
    inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); this.send(inp.value); inp.value = ''; } e.stopPropagation(); });
    $('[data-send]', this.el).onclick = () => { this.send(inp.value); inp.value = ''; };
    $('[data-close]', this.el).onclick = () => this.close();
    $('[data-mic]', this.el).onclick = () => this.mic();
    window.addEventListener('keydown', (e) => { if (!this.open_) return; if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); this.close(); } }, true);
    $('canvas', this.el).addEventListener('click', () => this.skip());
    $('.text', this.el).addEventListener('click', () => this.skip());
    if (!sttSupported()) { const b = $('[data-mic]', this.el); b.setAttribute('disabled', 'true'); b.title = 'Speech recognition needs Chrome/Edge'; }
  }
  open(mind: Mind, getCtx: () => GameCtx, onActions: (a: Reply['actions']) => void, onClose: () => void, onReply?: (r: Reply) => void) {
    this.mind = mind; this.getCtx = getCtx; this.onActions = onActions; this.onClose = onClose; this.onReply = onReply; this.open_ = true; this.busy = false;
    this.el.classList.add('show'); $('.name', this.el).textContent = mind.card.name; $('.name', this.el).style.color = mind.card.color; $('.role', this.el).textContent = mind.card.role;
    this.trust(); this.chips(); padNav.setActive(this.el); padNav.onBack = () => this.close(); padNav.onX = () => this.mic();
    const greet = mind.st.met ? `${mind.st.playerName ? mind.st.playerName + ', you' : 'You'}'re back! What's on your mind?` : mind.card.greeting;
    this.say(greet, 'happy'); sfx.confirm();
  }
  close() {
    if (!this.open_) return; this.open_ = false; this.el.classList.remove('show'); stopSpeaking(); this.listen?.stop(); if (this.typing) clearInterval(this.typing); padNav.setActive(null); this.onClose();
  }
  private trust() { $('.trust', this.el).innerHTML = `trust ${this.mind!.relationship}<span class="meter"><i style="width:${Math.max(0, (this.mind!.relationship + 100) / 2)}%"></i></span>`; }
  private chips() {
    const box = $('.chips', this.el); box.innerHTML = '';
    for (const c of this.mind!.suggestions()) { const b = document.createElement('button'); b.className = 'btn chip'; b.dataset.nav = '1'; b.textContent = c; b.onclick = () => { if (c === 'My name is…') { const i = $<HTMLInputElement>('input', this.el); i.value = 'My name is '; i.focus(); } else this.send(c); }; box.appendChild(b); }
    padNav.mark();
  }
  private skip() { if (this.typing) { clearInterval(this.typing); this.typing = null; $('.text', this.el).textContent = this.full; } }
  private say(text: string, emo: Emotion) {
    const m = this.mind!; this.full = text; const t = $('.text', this.el); t.textContent = ''; t.classList.remove('think');
    const face = $<HTMLCanvasElement>('canvas', this.el); drawFace(face, m.card.color, emo, true);
    speak(text, { pitch: m.card.voice.pitch, rate: m.card.voice.rate, pick: new RegExp(m.card.voice.pick, 'i') });
    let i = 0; if (this.typing) clearInterval(this.typing);
    this.typing = window.setInterval(() => {
      i += 1; t.textContent = text.slice(0, i); if (i % 2 === 0 && text[i - 1] !== ' ') sfx.blip(m.card.blip);
      if (i % 3 === 0) drawFace(face, m.card.color, emo, i % 6 === 0);
      if (i >= text.length) { clearInterval(this.typing!); this.typing = null; drawFace(face, m.card.color, emo, false); }
    }, 24);
  }
  async send(raw: string) {
    const text = raw.trim(); if (!text || this.busy || !this.mind) return; this.busy = true; stopSpeaking(); this.skip();
    const t = $('.text', this.el); t.innerHTML = `<span class="hint">You: ${text.replace(/[<>&]/g, '')}</span><br><span class="think">${this.mind.card.name} is thinking</span>`;
    drawFace($<HTMLCanvasElement>('canvas', this.el), this.mind.card.color, 'curious');
    sfx.select();
    const r = await this.mind.ask(text, this.getCtx());
    this.busy = false; if (!this.open_) return;
    this.say(r.say, r.emotion); this.onActions(r.actions); this.onReply?.(r); this.trust(); this.chips(); inspector.render(this.mind, r);
  }
  private async mic() {
    if (this.listen) { this.listen.stop(); return; }
    const btn = $('[data-mic]', this.el); btn.textContent = '🎤 Listening…'; const inp = $<HTMLInputElement>('input', this.el);
    const l = listenOnce((t) => { inp.value = t; }); this.listen = l;
    const text = await l.done; this.listen = null; btn.textContent = '🎤 Speak';
    if (text.trim()) { inp.value = ''; this.send(text); } else { inp.placeholder = "Didn't catch that — try again or type."; }
  }
}
export const dialogue = new Dialogue();

// ---------------------------------------------------------------- menus
export class Menus {
  menu!: HTMLElement; set!: HTMLElement; pause!: HTMLElement; ctl!: HTMLElement; end!: HTMLElement; tip!: HTMLElement; toastEl!: HTMLElement;
  stack: HTMLElement[] = [];
  constructor(private h: Hooks) {}

  private mk(cls: string, html: string) { const d = document.createElement('div'); d.className = 'overlay ' + cls; d.innerHTML = `<div class="panel">${html}</div>`; root().appendChild(d); return d; }

  init() {
    this.menu = this.mk('', `<h1>THE LONG WALK</h1><p class="sub">Beyond Scripted NPCs · PS 9.11 · every character is a mind, not a script</p>
      <div class="col"><button class="btn" data-nav id="m-play">▶ Play</button><button class="btn" data-nav id="m-set">⚙ Settings</button><button class="btn" data-nav id="m-ctl">🎮 Controls</button><button class="btn" data-nav id="m-reset">↺ Forget all NPC memories</button></div>
      <p class="hint" id="m-brain" style="margin-top:14px"></p><p class="hint">Best in Chrome / Edge · keyboard + mouse or controller · F2 opens the Mind Inspector</p>`);
    this.pause = this.mk('', `<h1>PAUSED</h1><div class="col"><button class="btn" data-nav id="p-res">▶ Resume</button><button class="btn" data-nav id="p-set">⚙ Settings</button><button class="btn" data-nav id="p-ctl">🎮 Controls</button><button class="btn" data-nav id="p-rst">⟲ Restart run</button><button class="btn" data-nav id="p-quit">⌂ Title</button></div>`);
    this.ctl = this.mk('', `<h2>CONTROLS</h2><table class="ctl">
      <tr><td>Move</td><td><span class="kbd">A</span><span class="kbd">D</span> / arrows · Left stick / D-pad</td></tr>
      <tr><td>Jump</td><td><span class="kbd">Space</span> <span class="kbd">W</span> · A button (hold = higher)</td></tr>
      <tr><td>Attack</td><td><span class="kbd">J</span> <span class="kbd">X</span> or left click · X button / RT</td></tr>
      <tr><td>Talk</td><td><span class="kbd">E</span> · Y button · near an NPC (or Pixel)</td></tr>
      <tr><td>Command Pixel</td><td><span class="kbd">Q</span> or right click · LB / RB</td></tr>
      <tr><td>Pause</td><td><span class="kbd">Esc</span> · Start</td></tr>
      <tr><td>Mind Inspector</td><td><span class="kbd">F2</span> · Back/Select</td></tr>
      <tr><td>In dialogue</td><td>Pick a chip, type, or speak 🎤 · D-pad + A, X to speak, B to leave</td></tr></table>
      <div class="col" style="margin-top:14px"><button class="btn" data-nav data-back>← Back</button></div>`);
    this.end = this.mk('', `<h1>THE GATE OPENS</h1><p class="sub" id="end-text"></p><div class="col"><button class="btn" data-nav id="e-again">▶ Walk again</button><button class="btn" data-nav id="e-title">⌂ Title</button></div>`);
    this.buildSettings();
    this.tip = document.createElement('div'); this.tip.id = 'hud-tip'; root().appendChild(this.tip);
    this.toastEl = document.createElement('div'); this.toastEl.id = 'toast'; root().appendChild(this.toastEl);
    $('#m-play').onclick = () => { audioCtx(); sfx.confirm(); this.closeAll(); this.h.onPlay(); };
    $('#m-set').onclick = () => this.open(this.set); $('#m-ctl').onclick = () => this.open(this.ctl);
    $('#m-reset').onclick = () => { resetMinds(); this.toast('NPC memories cleared'); };
    $('#p-res').onclick = () => { this.closeAll(); this.h.onResume(); }; $('#p-set').onclick = () => this.open(this.set); $('#p-ctl').onclick = () => this.open(this.ctl);
    $('#p-rst').onclick = () => { this.closeAll(); this.h.onRestart(); }; $('#p-quit').onclick = () => { this.closeAll(); this.h.onQuit(); this.showTitle(); };
    $('#e-again').onclick = () => { this.closeAll(); this.h.onRestart(); }; $('#e-title').onclick = () => { this.closeAll(); this.h.onQuit(); this.showTitle(); };
    this.ctl.querySelector('[data-back]')!.addEventListener('click', () => this.back());
    inspector.init(); dialogue.init();
    fetch('/api/status').then((r) => r.json()).then((j) => { $('#m-brain').textContent = j.keyPresent ? `🧠 NPC brain: free cloud models (${j.models[0] ?? '?'}) + offline fallback` : '🧠 NPC brain: offline (add OPENROUTER_API_KEY to .env for cloud AI)'; }).catch(() => { $('#m-brain').textContent = '🧠 NPC brain: offline fallback'; });
  }

  private buildSettings() {
    const rng = (k: keyof Settings, label: string) => `<div class="row"><label>${label}</label><input data-nav type="range" min="0" max="1" step="0.05" data-k="${k}"></div>`;
    this.set = this.mk('', `<h2>DISPLAY</h2>
      <div class="row"><label>Window size</label><select data-nav data-k="windowRes"><option value="auto">Auto (fill window)</option><option>1280x720</option><option>1600x900</option><option>1920x1080</option><option>2560x1440</option></select></div>
      <div class="row"><label>Pixel scaling</label><select data-nav data-k="scaleMode"><option value="integer">Integer (perfect pixels)</option><option value="fit">Fit (fill, uneven)</option></select></div>
      <div class="row"><label>Fullscreen</label><button class="btn" data-nav id="s-fs">Toggle (F11)</button></div>
      <div class="row"><label>CRT scanlines</label><input data-nav type="checkbox" data-k="crt"></div>
      <h2>AUDIO &amp; VOICE</h2>
      ${rng('master', 'Master volume')}${rng('sfx', 'Effects')}${rng('voice', 'NPC voice')}
      <div class="row"><label>NPC speech (TTS)</label><input data-nav type="checkbox" data-k="ttsOn"></div>
      <div class="row"><label>Output device</label><select data-nav id="s-out"><option value="default">System default</option></select></div>
      <div class="row"><label>Input device (mic)</label><select data-nav id="s-in"><option value="default">System default</option></select></div>
      <div class="row"><label></label><button class="btn" data-nav id="s-unlock">🎤 Show device names</button><button class="btn" data-nav id="s-test">🔊 Test</button></div>
      <p class="hint" id="s-note"></p>
      <h2>GAMEPLAY &amp; AI</h2>
      ${rng('shake', 'Screen shake')}${rng('chatty', 'Pixel chattiness')}
      <div class="row"><label>NPC brain</label><select data-nav data-k="brain"><option value="auto">Auto (cloud → offline)</option><option value="cloud">Cloud only (free models)</option><option value="offline">Offline (no network)</option></select></div>
      <div class="col" style="margin-top:14px"><button class="btn" data-nav data-back>← Back</button></div>`);
    const apply = (el: HTMLInputElement | HTMLSelectElement) => {
      const k = el.dataset.k as keyof Settings; if (!k) return;
      const v = el instanceof HTMLInputElement && el.type === 'checkbox' ? el.checked : el instanceof HTMLInputElement && el.type === 'range' ? Number(el.value) : el.value;
      (settings as any)[k] = v; saveSettings(); applyVolume(); this.h.applyDisplay();
    };
    this.set.querySelectorAll<HTMLInputElement | HTMLSelectElement>('[data-k]').forEach((el) => { el.addEventListener('input', () => apply(el)); el.addEventListener('change', () => apply(el)); });
    $('#s-fs').onclick = () => { document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen().catch(() => {}); };
    $('#s-test').onclick = () => { audioCtx(); sfx.pickup(); speak('Testing, one, two, three!', { pitch: 1, rate: 1, pick: /./ }); };
    $('#s-unlock').onclick = async () => { const ok = await unlockDeviceLabels(); this.deviceList(); $('#s-note').textContent = ok ? 'Device names unlocked.' : 'Mic permission denied; names stay hidden.'; };
    $<HTMLSelectElement>('#s-out').onchange = async (e) => { settings.speakerId = (e.target as HTMLSelectElement).value; saveSettings(); audioCtx(); const ok = await applySink(); $('#s-note').textContent = ok ? 'Sound effects now play on that device.' : 'Output routing needs Chrome/Edge — using the default device.'; sfx.pickup(); };
    $<HTMLSelectElement>('#s-in').onchange = (e) => { settings.micId = (e.target as HTMLSelectElement).value; saveSettings(); $('#s-note').textContent = 'Speech recognition uses the mic set as default in your OS/browser; the choice is stored for the mic test.'; };
    this.set.querySelector('[data-back]')!.addEventListener('click', () => this.back());
    this.syncSettings();
  }
  private async deviceList() {
    const d = await listDevices();
    const fill = (id: string, list: MediaDeviceInfo[], cur: string) => { const s = $<HTMLSelectElement>(id); s.innerHTML = '<option value="default">System default</option>' + list.filter((x) => x.deviceId !== 'default').map((x, i) => `<option value="${x.deviceId}">${x.label || 'Device ' + (i + 1)}</option>`).join(''); s.value = [...s.options].some((o) => o.value === cur) ? cur : 'default'; };
    fill('#s-out', d.outputs, settings.speakerId); fill('#s-in', d.inputs, settings.micId);
    $('#s-note').textContent = (d.labelsHidden ? 'Click “Show device names” to see device names. ' : '') + (ttsSupported() ? '' : 'Speech output unsupported in this browser. ') + (sttSupported() ? '' : 'Voice input needs Chrome/Edge.');
  }
  syncSettings() {
    this.set.querySelectorAll<HTMLInputElement | HTMLSelectElement>('[data-k]').forEach((el) => {
      const v = (settings as any)[el.dataset.k!]; if (el instanceof HTMLInputElement && el.type === 'checkbox') el.checked = !!v; else el.value = String(v);
    });
    void this.deviceList();
  }

  // overlay stack (menus can nest: pause → settings → back)
  private show(el: HTMLElement) { [this.menu, this.pause, this.set, this.ctl, this.end].forEach((e) => e.classList.remove('show')); el.classList.add('show'); padNav.setActive(el); padNav.onX = null; padNav.onBack = () => this.back(); }
  open(el: HTMLElement) { if (el === this.set) this.syncSettings(); this.stack.push(el); this.show(el); sfx.confirm(); }
  back() { if (this.stack.length > 1) { this.stack.pop(); this.show(this.stack[this.stack.length - 1]); } else if (this.stack[0] === this.pause) { this.closeAll(); this.h.onResume(); } }
  closeAll() { this.stack = []; [this.menu, this.pause, this.set, this.ctl, this.end].forEach((e) => e.classList.remove('show')); padNav.setActive(null); }
  showTitle() { this.stack = [this.menu]; this.show(this.menu); }
  showPause() { this.stack = [this.pause]; this.show(this.pause); }
  showEnd(text: string) { $('#end-text').textContent = text; this.stack = [this.end]; this.show(this.end); }
  get blocking() { return this.stack.length > 0 || dialogue.active; }
  tipText(t: string | null) { this.tip.style.display = t ? 'block' : 'none'; if (t) this.tip.textContent = t; }
  private toastT = 0;
  toast(t: string) { this.toastEl.textContent = t; this.toastEl.style.display = 'block'; clearTimeout(this.toastT); this.toastT = window.setTimeout(() => (this.toastEl.style.display = 'none'), 2600); }
}
export { DEFAULTS };
