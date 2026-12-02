// 背景音樂與音效（音檔都是 tools/make-audio.py 合成的，見 assets/audio/）。
// 用 WebAudio：音樂是可以無縫循環的一段（loopStart / loopEnd），換音樂時交叉淡入；音效先全部解碼好，播的時候幾乎沒有延遲。
// 瀏覽器規定要使用者先點一下才能出聲音，所以第一次點擊／按鍵時才真正開始。
import {audio, synthOut} from './audio.js';

const BASE = 'assets/';
let man = null, manP = null, ctx = null, musicBus = null, sfxBus = null, duckF = null;
const buffers = new Map(), loading = new Map();
const vol = {music: .6, sfx: .8};
let cur = null, want = null, wantOpt = {};
const lastAt = new Map();

function manifest() { return manP ??= fetch(BASE + 'audio/audio.json').then(r => r.json()).then(j => (man = j)).catch(() => (man = {music: {}, sfx: {}})); }
function load(file) {
  if (buffers.has(file)) return Promise.resolve(buffers.get(file));
  if (!loading.has(file)) loading.set(file, fetch(BASE + file).then(r => r.arrayBuffer()).then(b => new Promise((ok, no) => ctx.decodeAudioData(b, ok, no))).then(buf => { buffers.set(file, buf); return buf; }).catch(() => null));
  return loading.get(file);
}
function init() {
  if (ctx) return ctx;
  ctx = audio(); if (!ctx) return null;
  // 音樂：音量 → 低通（暫停時變悶）→ 輸出；音效：音量 → 輸出
  musicBus = ctx.createGain(); duckF = ctx.createBiquadFilter(); duckF.type = 'lowpass'; duckF.frequency.value = 20000;
  musicBus.connect(duckF).connect(ctx.destination);
  sfxBus = ctx.createGain(); sfxBus.connect(ctx.destination);
  const syn = synthOut(); if (syn) { syn.disconnect(); syn.connect(sfxBus); }   // 即時合成的音效也跟著「音效」音量
  applyVolume();
  manifest().then(() => { for (const f of Object.values(man.sfx ?? {})) load(f); if (want) music(want, wantOpt); });
  // 切到別的分頁時暫停聲音
  document.addEventListener('visibilitychange', () => { if (document.hidden) ctx.suspend().catch(() => {}); else ctx.resume().catch(() => {}); });
  return ctx;
}
// 第一次使用者操作時打開聲音
for (const ev of ['pointerdown', 'keydown', 'touchstart']) addEventListener(ev, () => init(), {once: false, passive: true, capture: true});

export function setVolume(kind, v) { vol[kind] = Math.max(0, Math.min(1, v)); applyVolume(); }
export function getVolume(kind) { return vol[kind]; }
function applyVolume() {
  if (!ctx) return;
  musicBus.gain.setTargetAtTime(vol.music * .9, ctx.currentTime, .05);
  sfxBus.gain.setTargetAtTime(vol.sfx, ctx.currentTime, .05);
}

// 播背景音樂（同一首就不重來）。opt: {fade, rate, vol, once}
export function music(name, opt = {}) {
  want = name; wantOpt = opt;
  if (!ctx || !man) return;
  if (cur && cur.name === name && !opt.restart) { if (opt.rate) cur.src.playbackRate.setTargetAtTime(opt.rate, ctx.currentTime, .3); if (opt.vol != null) cur.g.gain.setTargetAtTime(opt.vol, ctx.currentTime, .3); return; }
  const M = man.music?.[name];
  fadeOut(opt.fade ?? .8);
  if (!M) return;
  const token = {name}; cur = token;
  keepMusic(M.file);
  load(M.file).then(buf => {
    if (!buf || cur !== token) return;
    const src = ctx.createBufferSource(), g = ctx.createGain(); src.buffer = buf;
    if (!opt.once) { src.loop = true; src.loopStart = M.loopStart; src.loopEnd = M.loopEnd; }
    src.playbackRate.value = opt.rate ?? 1;
    const t = ctx.currentTime, v = opt.vol ?? 1, fin = opt.fadeIn ?? .6;
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(Math.max(.0001, v), t + Math.max(.02, fin));
    src.connect(g).connect(musicBus); src.start(t, opt.once ? 0 : M.loopStart ?? 0);
    Object.assign(token, {src, g});
    if (opt.once) src.onended = () => { if (cur === token) cur = null; };
  });
}
export function stopMusic(fade = .8) { want = null; fadeOut(fade); }
function fadeOut(fade) {
  if (!cur || !ctx) { cur = null; return; }
  const {src, g} = cur; cur = null;
  if (src) { const t = ctx.currentTime; g.gain.cancelScheduledValues(t); g.gain.setValueAtTime(Math.max(.0001, g.gain.value), t); g.gain.exponentialRampToValueAtTime(.0001, t + fade); src.stop(t + fade + .05); }
}
// 解碼後的音樂很佔記憶體（一分鐘約 20 MB），只留最近用過的 3 首
const recent = [];
function keepMusic(file) {
  const i = recent.indexOf(file); if (i >= 0) recent.splice(i, 1); recent.unshift(file);
  for (const f of recent.splice(3)) { buffers.delete(f); loading.delete(f); }
}
export const musicName = () => cur?.name ?? want;
// 暫停、對話時把音樂壓低、變悶
export function duck(on) {
  if (!ctx) return; const t = ctx.currentTime;
  duckF.frequency.setTargetAtTime(on ? 700 : 20000, t, .08);
  musicBus.gain.setTargetAtTime(vol.music * .9 * (on ? .5 : 1), t, .08);
}

// 音效。opt: {vol, rate, pan, gap（同一個音效最短間隔，秒）}
export function sfx(name, opt = {}) {
  if (!ctx || !man || ctx.state !== 'running') return;
  const file = man.sfx?.[name], buf = file && buffers.get(file); if (!buf) return;
  const t = ctx.currentTime, gap = opt.gap ?? .05;
  if (t - (lastAt.get(name) ?? -9) < gap) return; lastAt.set(name, t);
  const src = ctx.createBufferSource(), g = ctx.createGain(); src.buffer = buf;
  src.playbackRate.value = opt.rate ?? 1; g.gain.value = opt.vol ?? 1;
  let node = src.connect(g);
  if (opt.pan && ctx.createStereoPanner) { const p = ctx.createStereoPanner(); p.pan.value = Math.max(-1, Math.min(1, opt.pan)); node = node.connect(p); }
  node.connect(sfxBus); src.start(t + (opt.delay ?? 0));
}
// 環境音（例如雨聲）：另外一條循環
let amb = null;
export function ambience(name, v = .5) {
  if (!ctx || !man) return;
  if (amb?.name === name) { amb.g.gain.setTargetAtTime(v, ctx.currentTime, .4); return; }
  if (amb) { const a = amb; a.g.gain.setTargetAtTime(.0001, ctx.currentTime, .3); setTimeout(() => a.src?.stop(), 1500); amb = null; }
  const M = name && man.music?.[name]; if (!M) return;
  const token = {name, g: ctx.createGain()}; amb = token; token.g.gain.value = .0001; token.g.connect(sfxBus);
  load(M.file).then(buf => {
    if (!buf || amb !== token) return;
    const src = ctx.createBufferSource(); src.buffer = buf; src.loop = true; src.loopStart = M.loopStart; src.loopEnd = M.loopEnd;
    src.connect(token.g); src.start(ctx.currentTime, M.loopStart); token.src = src; token.g.gain.setTargetAtTime(v, ctx.currentTime, .5);
  });
}
export const soundReady = () => !!(ctx && man);
export const soundDebug = () => ({ctx: ctx?.state ?? 'none', music: cur?.name ?? null, playing: !!cur?.src, rate: cur?.src?.playbackRate.value ?? null, buffers: buffers.size, amb: amb?.name ?? null, vol: {...vol}});
