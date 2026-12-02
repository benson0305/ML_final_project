// 很小的合成器（WebAudio，不用任何音檔）：魔王關光束對決的節拍、抽卡、無人機等即時合成的音效。
// 背景音樂和大部分音效在 sound.js（用 tools/make-audio.py 做好的音檔）；這裡的聲音也會經過 sound.js 的「音效」音量。
let ctx = null, master = null, noise = null;
export function audio() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return null;
    try { ctx = new AC(); } catch { return null; }
    master = ctx.createGain(); master.gain.value = .32; master.connect(ctx.destination);
    noise = ctx.createBuffer(1, ctx.sampleRate * .5, ctx.sampleRate); const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  if (ctx.state === 'suspended') ctx.resume().catch(() => {});
  return ctx;
}
export const now = () => ctx?.currentTime ?? 0;
export const synthOut = () => master;
const env = (g, at, a, peak, dec) => { g.gain.setValueAtTime(0.0001, at); g.gain.exponentialRampToValueAtTime(peak, at + a); g.gain.exponentialRampToValueAtTime(0.0001, at + a + dec); };
// 大鼓：下滑的正弦波
export function kick(at, vol = 1) {
  if (!ctx) return; const o = ctx.createOscillator(), g = ctx.createGain();
  o.frequency.setValueAtTime(140, at); o.frequency.exponentialRampToValueAtTime(42, at + .16); env(g, at, .004, .9 * vol, .28);
  o.connect(g).connect(master); o.start(at); o.stop(at + .35);
}
// 小鼓、腳踏鈸：濾過的雜訊
function hiss(at, hp, dur, vol) {
  const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain(); s.buffer = noise; f.type = 'highpass'; f.frequency.value = hp; env(g, at, .002, vol, dur);
  s.connect(f).connect(g).connect(master); s.start(at); s.stop(at + dur + .05);
}
export function snare(at, vol = 1) { if (!ctx) return; hiss(at, 1400, .16, .38 * vol); const o = ctx.createOscillator(), g = ctx.createGain(); o.type = 'triangle'; o.frequency.value = 190; env(g, at, .002, .25 * vol, .09); o.connect(g).connect(master); o.start(at); o.stop(at + .15); }
export function hat(at, vol = 1) { if (ctx) hiss(at, 7000, .04, .14 * vol); }
// 低音：鋸齒波＋低通
export function bass(at, freq, dur, vol = 1) {
  if (!ctx) return; const o = ctx.createOscillator(), f = ctx.createBiquadFilter(), g = ctx.createGain();
  o.type = 'sawtooth'; o.frequency.value = freq; f.type = 'lowpass'; f.frequency.setValueAtTime(900, at); f.frequency.exponentialRampToValueAtTime(220, at + dur); env(g, at, .01, .22 * vol, dur);
  o.connect(f).connect(g).connect(master); o.start(at); o.stop(at + dur + .05);
}
// 接到音符：清脆的鈴聲（兩個正弦波）
export function chime(at, freq, vol = 1) {
  if (!ctx) return;
  for (const [m, v] of [[1, .22], [2.01, .07]]) { const o = ctx.createOscillator(), g = ctx.createGain(); o.frequency.value = freq * m; env(g, at, .004, v * vol, .45); o.connect(g).connect(master); o.start(at); o.stop(at + .5); }
}
// 錯過：低沉的嗡一聲
export function buzz(at) {
  if (!ctx) return; const o = ctx.createOscillator(), g = ctx.createGain(); o.type = 'square'; o.frequency.setValueAtTime(110, at); o.frequency.linearRampToValueAtTime(70, at + .2); env(g, at, .005, .09, .22);
  o.connect(g).connect(master); o.start(at); o.stop(at + .3);
}
// 光束、爆炸：往下掃的雜訊＋低頻
export function zap(at, vol = 1) {
  if (!ctx) return; hiss(at, 600, .35, .3 * vol);
  const o = ctx.createOscillator(), g = ctx.createGain(); o.type = 'sawtooth'; o.frequency.setValueAtTime(880, at); o.frequency.exponentialRampToValueAtTime(60, at + .4); env(g, at, .005, .12 * vol, .4); o.connect(g).connect(master); o.start(at); o.stop(at + .45);
}
