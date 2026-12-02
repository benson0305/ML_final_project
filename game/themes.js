// 不同章節／模式的場景（主題）：
//   track：教學用的訓練場賽道（戶外紅色跑道、看台、燈塔、課程看板）
//   dc：第 2 章資料中心（高架地板、一排排機櫃與冷通道、頭頂線槽、警示燈、最深處的緊急斷電開關）
// 這裡的東西全部用程式生成，風格和 props.js 一樣（低多邊形、平滑材質）。
import * as THREE from 'three';
import {Kit} from './props.js';
export {rng};
import {LANE, ROW, SEG, LEVEL_LEN, LAST_SEG, THEME, TUTORIAL, PIPE_AT} from './level-gen.js';
import {installTrack, TRACK_HOOKS} from './theme-track.js';
import {installDC, DC_HOOKS} from './theme-dc.js';
import {installDC2, DC2_HOOKS} from './theme-dc2.js';
import {installFab, FAB_HOOKS} from './theme-fab.js';
import {installFab2, FAB2_HOOKS} from './theme-fab2.js';
import {installPort, PORT_INTRO_HOOKS} from './theme-port.js';
import {installPort2, PORT2_HOOKS} from './theme-port2.js';
import {installCore, CORE_HOOKS} from './theme-core.js';
import {installBack, BACK_HOOKS} from './theme-back.js';
import {installBack2} from './theme-back2.js';
import {installCaught} from './theme-caught.js';
const PORT_HOOKS = {
  camBox() { return this.curZone ? {x: 6, y: 16} : {x: 5.3, y: 16}; },   // 變身鏡頭不能穿進兩旁的貨櫃牆
  lampTop: 14, outroLead: 16,
  names() { return this.baseY > 0 ? {c: 'hatch_coaming', S: 'deck_store', J: 'burst_pipe', Z: 'lashing', F: 'container', O: 'roll'} : {c: 'chassis', S: 'ibc_tank', F: 'container', Q: 'light_tower', W: 'lamp_bar', L: 'tractor', Z: 'mooring_line', J: 'water_main', M: 'straddle_carrier', T: 'containers'}; },
  rackFall(rt, node, o, z0) { this.portLightFall(rt, node, o, z0); },
  chaseFx(dt, front, intensity) { this.portChase(dt, front, intensity); },
  ...PORT_INTRO_HOOKS, ...PORT2_HOOKS,
};

const rng = seed => () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const tex = (w, h, draw, rx = 1, ry = 1) => {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rx, ry); t.anisotropy = 4; return t;
};
const std = (o) => new THREE.MeshStandardMaterial({roughness: .85, metalness: 0, ...o});
const basic = (o) => new THREE.MeshBasicMaterial(o);
const clamp01 = k => Math.min(1, Math.max(0, k));
const PLAYER_Z = 1;   // 和 factory-run.js 相同（避免循環 import）
const ease = k => k * k * (3 - 2 * k);

// 每個主題的霧（=天空）顏色、遠近、燈光
export const THEME_LOOK = {
  factory: null,
  track: {fog: ['#b7d3ee', '#b7d3ee', '#b7d3ee'], near: 70, far: 260, hemi: 2.2, key: 3.6, rim: .6, keyColor: 0xfff3dc},
  dc: {fog: ['#0b1424', '#131330', '#241122'], near: 26, far: 100, hemi: 1.35, key: 2.2, rim: .9, keyColor: 0xd8ecff,
    zone: {fog: ['#1a1209', '#22140a', '#2a0f08'], near: 22, far: 85, hemi: 1.2, key: 2.0, rim: 1.0, keyColor: 0xffc98a}},   // 地下配電室：鈉燈的橘光
  // 無塵室：白光 → 黃光微影區 → 琥珀色的污染警報
  fab: {fog: ['#dfe6ec', '#ece3bd', '#e9b98a'], near: 34, far: 120, hemi: 2.0, key: 2.6, rim: .7, keyColor: 0xffffff, alarm: 0xffb21a,
    zone: {fog: ['#1c2436', '#202538', '#2c2230'], near: 30, far: 110, hemi: 1.5, key: 2.2, rim: 1.1, keyColor: 0xcfe0ff}},   // 天花板夾層：暗、偏藍
  // 彩蛋：後室。整片黃色、霧濛濛（看不到盡頭）
  back: {fog: ['#b7a55c', '#2c3036', '#2a1a12', '#cfe6ea'], near: 10, far: 58, hemi: 2.3, key: 1.3, rim: .4, keyColor: 0xfff0bf},   // 四層各自的霧色：黃色大廳、灰暗的停車場、悶熱的管道、白色泳池
  // FORGE-7 的腦袋裡：很深的紫黑色，看得很遠
  core: {fog: ['#070b1a', '#070b1a', '#0a0a1c'], near: 50, far: 320, hemi: 1.1, key: 1.6, rim: 1.6, keyColor: 0xa8c0ff, alarm: 0xff3ad8},
  // 暴風雨的夜：深藍灰、能見度低（閃電時一瞬間看得很遠）
  port: {fog: ['#1a2230', '#1b2130', '#211f2c'], near: 24, far: 100, hemi: 1.5, key: 1.9, rim: 1.1, keyColor: 0xc4d6f2, alarm: 0x3a8cff,
    zone: {fog: ['#16202c', '#18202e', '#1e1d2a'], near: 24, far: 110, hemi: 1.5, key: 1.9, rim: 1.2, keyColor: 0xc4d6f2}},
};

// 每個主題的開場、結尾、道具設定（factory-run.js 透過 this.th 取用；沒有的就用工廠版）
Object.assign(DC_HOOKS, DC2_HOOKS); Object.assign(FAB_HOOKS, FAB2_HOOKS);
export const THEME_HOOKS = {track: TRACK_HOOKS, dc: DC_HOOKS, fab: FAB_HOOKS, port: PORT_HOOKS, core: CORE_HOOKS, back: BACK_HOOKS};

export function installThemes(P) {
  Object.defineProperty(P, 'th', {get() { return THEME_HOOKS[THEME]; }});
  installTrack(P); installDC(P); installDC2(P); installFab(P); installFab2(P); installPort(P); installPort2(P); installCore(P); installBack(P); installBack2(P); installCaught(P);
  // ---------- 材質（第一次用到時建立） ----------
  P.themeMats = function () {
    if (this.tm) return this.tm;
    const m = this.tm = {};
    m.tartan = std({map: tex(128, 128, (c, w, h) => { c.fillStyle = '#b4472f'; c.fillRect(0, 0, w, h); for (let i = 0; i < 1400; i++) { c.fillStyle = Math.random() < .5 ? '#a63d27' : '#c25438'; c.fillRect(Math.random() * w, Math.random() * h, 2, 2); } }, .5, .5), roughness: .95});
    m.grass = std({map: tex(64, 256, (c, w, h) => { c.fillStyle = '#5f9a3f'; c.fillRect(0, 0, w, h); c.fillStyle = '#6aa848'; c.fillRect(0, 0, w, h / 2); for (let i = 0; i < 900; i++) { c.fillStyle = Math.random() < .5 ? '#578f39' : '#74b04f'; c.fillRect(Math.random() * w, Math.random() * h, 1, 3); } }, .1, .1)});
    m.line = basic({color: 0xf4f4ef});
    m.apron = std({color: 0x9aa3ab, roughness: .9});
    m.foam = std({color: 0x2a6fd6, roughness: .7});
    m.ad = std({map: tex(512, 64, (c, w, h) => { c.fillStyle = '#1d4fa8'; c.fillRect(0, 0, w, h); c.fillStyle = '#ffd24a'; c.fillRect(0, 0, 10, h); c.font = 'bold 34px "Segoe UI", sans-serif'; c.fillStyle = '#fff'; c.textBaseline = 'middle'; c.fillText('MOUTH WARRIOR  ·  TRAINING GROUND', 26, h / 2 + 2); }, 1 / 9, 1 / .9), roughness: .6});
    m.step = std({color: 0x8d949c, roughness: .9});
    m.seats = std({map: tex(128, 32, (c, w, h) => { c.fillStyle = '#7b828a'; c.fillRect(0, 0, w, h); const col = ['#d8453a', '#2f6fd6', '#f0c23c']; for (let i = 0; i < 8; i++) { c.fillStyle = col[Math.floor(i / 3) % 3]; c.fillRect(i * 16 + 2, 4, 12, 22); } }, 1 / 4, 1 / 1.3)});
    m.pole = std({color: 0xc9ced4, metalness: .5, roughness: .4});
    m.lampHead = basic({color: 0xfffbe8});
    m.flag = [std({color: 0xe0433a, side: THREE.DoubleSide}), std({color: 0xf0c23c, side: THREE.DoubleSide}), std({color: 0x2f6fd6, side: THREE.DoubleSide})];
    m.tree = std({color: 0x3f7a3a, roughness: 1}); m.trunk = std({color: 0x6b4a32});
    m.white = std({color: 0xf2f2ee}); m.dark = std({color: 0x24282f});
    // 資料中心
    m.dcFloor = std({map: tex(64, 64, (c, w, h) => { c.fillStyle = '#c3c9d1'; c.fillRect(0, 0, w, h); c.strokeStyle = '#8a929c'; c.lineWidth = 3; c.strokeRect(0, 0, w, h); }, 1 / .6, 1 / .6), roughness: .55});
    m.dcLane = std({map: tex(64, 64, (c, w, h) => { c.fillStyle = '#aab2bc'; c.fillRect(0, 0, w, h); c.fillStyle = '#69727e'; for (let x = 6; x < w; x += 8) for (let y = 6; y < h; y += 8) { c.beginPath(); c.arc(x, y, 2.2, 0, 6.3); c.fill(); } c.strokeStyle = '#7a838e'; c.lineWidth = 3; c.strokeRect(0, 0, w, h); }, 1 / .6, 1 / .6), roughness: .5});
    const rackT = tex(128, 256, (c, w, h) => {
      c.fillStyle = '#15181d'; c.fillRect(0, 0, w, h);
      for (let y = 4; y < h - 4; y += 9) { c.fillStyle = y % 2 ? '#20252c' : '#1b1f25'; c.fillRect(6, y, w - 12, 7); c.fillStyle = '#0d0f12'; c.fillRect(w - 26, y + 2, 14, 3); }
      const led = ['#3dff8a', '#3dff8a', '#46b8ff', '#ffb43a'];
      for (let y = 6; y < h - 4; y += 9) for (let k = 0; k < 3; k++) if (Math.random() < .8) { c.fillStyle = led[Math.floor(Math.random() * led.length)]; c.fillRect(12 + k * 6, y + 2, 3, 3); }
    }, 1 / .6, 1 / 2.3);
    const rackE = tex(128, 256, (c, w, h) => { c.fillStyle = '#15181d'; c.fillRect(0, 0, w, h); for (let y = 6; y < h - 4; y += 9) for (let k = 0; k < 3; k++) if (Math.random() < .8) { c.fillStyle = ['#000', '#fff', '#fff', '#888'][Math.floor(Math.random() * 4)]; c.fillRect(12 + k * 6, y + 2, 3, 3); } }, 1 / .6, 1 / 2.3);
    m.rackFront = std({map: rackT, emissive: 0xffffff, emissiveMap: rackE, emissiveIntensity: .9, roughness: .5, metalness: .3});
    m.rackTop = std({color: 0x1a1d22, roughness: .6, metalness: .3});
    m.rackEnd = std({color: 0x2b3038, roughness: .45, metalness: .35});
    m.glassBlue = std({color: 0x8fd0ff, transparent: true, opacity: .28, roughness: .1, metalness: .2, depthWrite: false});
    m.coldLight = basic({color: 0x5fd0ff});
    m.tray = std({color: 0xf0c23c, roughness: .6, metalness: .3});
    m.cable = std({color: 0x1d2026, roughness: .8});
    m.cableBlue = std({color: 0x2f6fd6, roughness: .7});
    m.ceil = std({color: 0x1d222b, roughness: .95});
    m.duct = std({color: 0x9aa4ae, roughness: .5, metalness: .5});
    m.dcWall = std({color: 0x3a414c, roughness: .9});
    m.led = basic({color: 0xf4fbff});
    m.ledCyan = basic({color: 0x2bd6ff});
    m.grille = std({map: tex(64, 64, (c, w, h) => { c.fillStyle = '#3a4049'; c.fillRect(0, 0, w, h); c.fillStyle = '#16191e'; for (let y = 4; y < h; y += 8) c.fillRect(4, y, w - 8, 4); }, 1 / 2.2, 1 / 2.2), roughness: .6, metalness: .5});
    m.epoFrame = std({map: tex(64, 64, (c, w, h) => { for (let i = -8; i < 16; i++) { c.fillStyle = i % 2 ? '#111' : '#f2c230'; c.beginPath(); c.moveTo(i * 8, 0); c.lineTo(i * 8 + 8, 0); c.lineTo(i * 8 + 8 - 64, 64); c.lineTo(i * 8 - 64, 64); c.fill(); } }, 1 / .6, 1 / .6)});
    m.epoRed = std({color: 0xd8202a, emissive: 0x700a0a, roughness: .35});
    // 機櫃尾端的溫度看板（幾種不同的內容）
    m.panels = Array.from({length: 8}, (_, i) => basic({map: tex(128, 64, (c, w, h) => {
      c.fillStyle = '#071019'; c.fillRect(0, 0, w, h);
      const hot = i >= 5, tC = 24 + i * 3;
      c.fillStyle = '#7fd0ff'; c.font = 'bold 16px Consolas, monospace'; c.fillText(`ROW ${String.fromCharCode(65 + i)}-${10 + i * 3}`, 8, 20);
      c.fillStyle = hot ? '#ff5050' : '#46ff9a'; c.font = 'bold 26px Consolas, monospace'; c.fillText(`${tC}°C`, 8, 52);
      c.fillStyle = hot ? '#ff5050' : '#2bd6ff'; c.fillRect(84, 34, 34 * Math.min(1, tC / 45), 8);
    })}));
    // 教學看板
    m.signBase = std({color: 0x20324f, roughness: .6});
    return m;
  };

  // 霧的顏色：工廠用原本的，其他主題用自己的
  // 換場景之後（地下室、夾層、甲板）用那一區自己的霧與燈光
  P.lookOf = function () { const L = THEME_LOOK[THEME] ?? null; if (!L || !L.zone || this.baseY === 0 || THEME === 'factory') return L; return (L._z ??= {...L, ...L.zone}); };

  // ---------- 每一段的場景 ----------
  P.buildShell = function (g, sg, z0, anim) {
    if (THEME === 'track') return this.trackShell(g, sg, z0, anim);
    if (THEME === 'dc') return this.dcShell(g, sg, z0, anim);
    if (THEME === 'fab') return this.fabShell(g, sg, z0, anim);
    if (THEME === 'port') return this.portShell(g, sg, z0, anim);
    if (THEME === 'core') return this.coreShell(g, sg, z0, anim);
    if (THEME === 'back') return this.backShell(g, sg, z0, anim);
  };

  P.trackShell = function (g, sg, z0, anim) {
    const m = this.themeMats(), k = new Kit(m), R = rng(sg.i * 977 + 13), zc = -SEG / 2;
    k.box('grass', 140, .1, SEG, 0, -.06, zc);
    k.box('tartan', 9.3, .04, SEG, 0, -.01, zc);
    for (const x of [-4.62, -3.75, -1.25, 1.25, 3.75, 4.62]) k.box('line', .07, .02, SEG, x, .02, zc);
    for (const sx of [-1, 1]) {
      k.box('apron', 2.9, .05, SEG, sx * 6.1, -.02, zc);
      k.box('foam', .32, .9, SEG, sx * 7.7, .45, zc);                // 軟墊護欄
      k.box('ad', .02, .62, SEG, sx * 7.53, .5, zc);                // 護欄上的廣告板
      for (let s = 0; s < 6; s++) {                                 // 看台：一階一階往外升高
        const x = sx * (11.5 + s * 1.35);
        k.box('step', 1.35, .5 + s * .55, SEG, x, (.5 + s * .55) / 2, zc);
        k.box('seats', 1.1, .04, SEG, x, .5 + s * .55 + .02, zc);
      }
      k.box('step', 2, 4.2, SEG, sx * 20.3, 2.1, zc);
      for (let z = -2; z > -SEG; z -= 6.25) {                       // 護欄上的旗子
        k.box('pole', .05, 2.2, .05, sx * 7.95, 1.1, z);
        k.add('pole', new THREE.ConeGeometry(.04, .1, 6), sx * 7.95, 2.25, z);
      }
      for (let i = 0; i < 4; i++) {                                 // 遠處的樹
        const x = sx * (26 + R() * 14), z = -R() * SEG, h = 4 + R() * 4;
        k.add('trunk', new THREE.CylinderGeometry(.18, .25, 1.6, 6), x, .8, z);
        k.add('tree', new THREE.ConeGeometry(1.6 + R(), h, 7), x, 1.4 + h / 2, z);
      }
    }
    // 燈塔：每三段一座
    if (sg.i % 3 === 0) for (const sx of [-1, 1]) {
      k.box('pole', .35, 20, .35, sx * 22, 10, -6);
      k.box('dark', 3.2, 1.6, .4, sx * 22, 20.4, -6);
      k.box('lampHead', 2.8, 1.2, .05, sx * 22, 20.4, -6 + .22);
      this.sprite(g, this.glowMat.white, sx * 22, 20.4, -5.5, 6);
    }
    g.add(k.build(false));
    // 旗面（三色輪流）
    const fk = new Kit({f0: m.flag[0], f1: m.flag[1], f2: m.flag[2]});
    let n = 0;
    for (const sx of [-1, 1]) for (let z = -2; z > -SEG; z -= 6.25) fk.add('f' + (n++ % 3), new THREE.PlaneGeometry(.7, .42), sx * 7.95 + sx * .36, 1.95, z, 0, Math.PI / 2, 0);
    g.add(fk.build(false));
    // 起點、終點拱門與每一課的看板
    const d0 = sg.d0, here = d => d >= d0 && d < d0 + SEG;
    if (sg.i === 0) this.trackArch(g, -4, 'START', '#2f6fd6');
    if (here(TUTORIAL.end - 2)) this.trackArch(g, -(TUTORIAL.end - 2 - d0), 'FINISH', '#1b1b1b', true);
    TUTORIAL.lessons.filter(L => L.title).forEach((L, i) => { const d = L.armor ? null : L.letters ? L.letters[0] - 8 : L.d - 18; if (d != null && here(d)) this.lessonSign(g, -(d - d0), i + 1, L.title); });
  };
  P.trackArch = function (g, z, text, color, checker = false) {
    const m = this.themeMats(), k = new Kit(m);
    for (const sx of [-1, 1]) k.box('white', .5, 8.9, .5, sx * 5.2, 4.45, z);   // 夠高，跟跑鏡頭從下面穿過
    g.add(k.build());
    const t = tex(512, 96, (c, w, h) => {
      if (checker) for (let x = 0; x < w; x += 24) for (let y = 0; y < h; y += 24) { c.fillStyle = (x / 24 + y / 24) % 2 ? '#111' : '#fff'; c.fillRect(x, y, 24, 24); }
      else { c.fillStyle = color; c.fillRect(0, 0, w, h); }
      c.fillStyle = checker ? '#ffd24a' : '#fff'; c.font = 'bold 64px "Segoe UI", sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
      if (checker) { c.fillStyle = '#111'; c.fillRect(w / 2 - 150, 14, 300, 68); c.fillStyle = '#ffd24a'; }
      c.fillText(text, w / 2, h / 2 + 4);
    });
    const k2 = new Kit(this.tm); k2.box('white', 10.9, 1.5, .3, 0, 8.9, z); g.add(k2.build());
    const face = new THREE.Mesh(new THREE.PlaneGeometry(10.6, 1.3), basic({map: t})); face.position.set(0, 8.9, z + .16); face.userData.ownGeo = true; g.add(face);
  };
  P.lessonSign = function (g, z, n, title) {
    const t = tex(256, 128, (c, w, h) => {
      c.fillStyle = '#16233c'; c.fillRect(0, 0, w, h); c.fillStyle = '#ffb23e'; c.fillRect(0, 0, w, 8);
      c.fillStyle = '#ffb23e'; c.font = 'bold 22px "Segoe UI", sans-serif'; c.fillText(`第 ${n} 課`, 16, 42);
      c.fillStyle = '#fff'; let fs = 34; do { c.font = `bold ${fs}px "Segoe UI", sans-serif`; fs -= 2; } while (c.measureText(title).width > w - 28 && fs > 14); c.fillText(title, 16, 92);   // 字太長就縮小，不會超出看板
    });
    const k = new Kit(this.themeMats()); k.box('pole', .12, 2.6, .12, 6.5, 1.3, z); g.add(k.build());
    const board = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 1.3), basic({map: t})); board.position.set(6.5, 2.9, z + .08); board.rotation.y = -.35; board.userData.ownGeo = true; g.add(board);
  };

  P.dcShell = function (g, sg, z0, anim) {
    if (sg.i >= 0 && sg.d0 >= PIPE_AT) return this.dcBasementShell(g, sg, z0, anim);   // 搭貨梯下去之後：地下配電室
    const m = this.themeMats(), k = new Kit(m), R = rng(sg.i * 7919 + 3), zc = -SEG / 2;
    // 高架地板：跑道是開孔地板（冷氣從這裡出來），兩側是一般地板
    // 貨梯前的最後一段：貨梯井上方的地板要挖空（車廂往下掉時不會穿過地板）
    const cut = sg.i === Math.round(PIPE_AT / SEG) - 1 ? 11.5 : SEG, zcc = -cut / 2;
    k.box('dcLane', 7.5, .1, cut, 0, -.05, zcc);
    for (const sx of [-1, 1]) { k.box('dcFloor', 16.6, .1, SEG, sx * 13.45, -.05, zc); k.box('dcFloor', 1.4, .1, cut, sx * 4.45, -.05, zcc); }
    for (const x of [-3.78, -1.25, 1.25, 3.78]) k.box(Math.abs(x) > 3 ? 'tray' : 'ledCyan', Math.abs(x) > 3 ? .12 : .08, .02, cut, x, .011, zcc);   // 細線太細，跑動時會一閃一閃（鋸齒）
    // 機櫃排：每 6.25 m 一組（兩排之間是冷通道，用玻璃門封起來），尾端朝向主走道
    for (const sx of [-1, 1]) for (let q = 0; q < 4; q++) {
      const zp = -3.125 - q * 6.25;
      for (const dz of [-1.5, 1.5]) {
        k.box('rackFront', 16.4, 2.3, 1.1, sx * 15.8, 1.15, zp + dz);
        k.box('rackTop', 16.4, .06, 1.1, sx * 15.8, 2.33, zp + dz);
        k.box('rackEnd', .08, 2.31, 1.12, sx * 7.62, 1.15, zp + dz);   // 比機櫃本體寬 1 cm，側面不會跟機櫃側面在同一個平面上閃
      }
      k.box('glassBlue', .05, 2.2, 1.9, sx * 7.6, 1.1, zp);           // 冷通道的玻璃門
      k.box('rackEnd', .12, .12, 1.9, sx * 7.6, 2.26, zp);
      k.box('coldLight', .06, .05, 1.7, sx * 7.55, 2.18, zp);
      // 熱通道上方的柱子
      if (q % 2 === 0) k.box('dcWall', .6, 9.2, .6, sx * 7.9, 4.6, zp - 3.125);
      // 尾端的溫度看板
      const pnl = new THREE.Mesh(this.dcPanelGeo ??= new THREE.PlaneGeometry(.9, .45), m.panels[Math.floor(R() * 8)]);
      pnl.position.set(sx * 7.57, 1.7, zp + 1.5); pnl.rotation.y = -sx * Math.PI / 2; g.add(pnl);
    }
    // 頭頂：黃色光纖線槽、黑色電纜線槽、吊桿、燈條、風管、天花板
    for (const sx of [-1, 1]) {
      k.box('tray', .6, .08, SEG, sx * 5.4, 4.6, zc); for (const e of [-.3, .3]) k.box('tray', .04, .16, SEG, sx * 5.4 + e, 4.68, zc);
      k.box('cableBlue', .4, .12, SEG, sx * 5.4, 4.7, zc);
      k.box('tray', .7, .06, SEG, sx * 6.4, 6.1, zc); k.box('cable', .55, .18, SEG, sx * 6.4, 6.2, zc);
      for (let z = -1.5; z > -SEG; z -= 3.125) { k.box('duct', .03, 4.4, .03, sx * 5.4, 6.8, z); k.box('duct', .03, 2.9, .03, sx * 6.4, 7.6, z); }
      k.add('duct', new THREE.CylinderGeometry(.7, .7, SEG, 14), sx * 12, 7.9, zc, Math.PI / 2, 0, 0);
      k.box('dcWall', .6, 9.4, SEG, sx * 24.3, 4.7, zc);
    }
    for (let z = -1.56; z > -SEG; z -= 3.125) for (const x of [-3.8, 0, 3.8]) k.box('led', .18, .05, 2.2, x, 8.3, z);
    k.box('ceil', 49, .2, SEG, 0, 9.3, zc);
    g.add(k.build(false));
    for (const x of [-3.8, 3.8]) for (const z of [-6, -18.5]) this.sprite(g, this.glowMat.white, x, 8.1, z, 3);
    // 過熱警示燈：機櫃尾端上方的紅燈（第二幕以後更多）
    if (R() < .55) { const sx = R() < .5 ? -1 : 1, z = -3.125 - Math.floor(R() * 4) * 6.25 + 1.5; anim.push({type: 'alarm', node: this.sprite(g, this.glowMat.red, sx * 7.7, 2.6, z, 1.6), phase: R() * 6}); }
    // 最深處：緊急斷電開關（EPO）所在的牆
    if (sg.i === LAST_SEG) this.epoWall(g, -(LEVEL_LEN - sg.d0) + 0.2);
    this.dcEmergencyStrip(g, sg);
  };
  P.epoWall = function (g, z) {
    const m = this.themeMats(), k = new Kit(m);
    k.box('dcWall', 49, 9.4, .6, 0, 4.7, z - .3);
    k.box('epoFrame', 1.6, 1.6, .12, 0, 1.75, z + .06);
    k.box('rackEnd', 1.2, 1.2, .14, 0, 1.75, z + .08);
    g.add(k.build());
    const btn = new THREE.Mesh(new THREE.CylinderGeometry(.38, .42, .3, 24), m.epoRed); btn.rotation.x = Math.PI / 2; btn.position.set(0, 1.75, z + .3); btn.userData.ownGeo = true; g.add(btn);
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(3.4, .7), basic({map: tex(512, 104, (c, w, h) => { c.fillStyle = '#c81e26'; c.fillRect(0, 0, w, h); c.fillStyle = '#fff'; c.font = 'bold 38px "Segoe UI", sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('EMERGENCY POWER OFF', w / 2, h / 2 + 2); })}));
    sign.position.set(0, 3.1, z + .02); sign.userData.ownGeo = true; g.add(sign);
    this.epo = {btn, z, glow: this.sprite(g, this.glowMat.red, 0, 1.75, z + .5, 2.2)};
  };

  // ---------- 資料中心的障礙 ----------
  // J：熱通道的出風口。接近時格柵發紅、冒熱浪（約 1 秒），接著噴出熱氣柱，之後一直噴
  P.buildVent = function (rt, node, o, z0) {
    const m = this.themeMats(), wz = o.z + z0, k = new Kit(m);
    k.box('grille', 2.2, .06, 2.2, o.x, .02, wz); node.add(k.build(false));
    const glow = this.sprite(node, this.glowMat.fire, o.x, .25, wz, 0);
    const plume = new THREE.Mesh(this.ventGeo ??= new THREE.CylinderGeometry(.75, 1.05, 4.4, 20, 1, true), this.ventMat ??= new THREE.MeshBasicMaterial({color: 0xff7a2a, transparent: true, opacity: .28, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide}));
    plume.position.set(o.x, 2.2, wz); plume.visible = false; node.add(plume);
    const core = new THREE.Mesh(this.ventGeo, this.ventCore ??= new THREE.MeshBasicMaterial({color: 0xffb070, transparent: true, opacity: .16, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide}));
    core.scale.set(.55, 1, .55); plume.add(core);
    Object.assign(rt, {glow, plume, ventT: -1, lzv: wz});
  };
  P.updateVent = function (rt, gz, dt) {
    const wz = rt.lzv + gz;
    if (rt.ventT < 0 && wz > -42) rt.ventT = 0;
    if (rt.ventT < 0) return;
    rt.ventT += dt; const t = rt.ventT, warm = clamp01(t / 1);
    rt.glow.scale.setScalar(1.2 + warm * 2.4 + Math.sin(this.time * 9) * .3);
    if (t < 1) { if (Math.random() < dt * 14) this.puff(rt.data.x + (Math.random() - .5) * 1.6, .3, wz, .9, .25, .2); return; }
    const on = ease(clamp01((t - 1) / .35));
    rt.plume.visible = true; rt.plume.scale.set(1 + Math.sin(this.time * 13) * .05, on, 1 + Math.cos(this.time * 11) * .05); rt.plume.position.y = 2.2 * on;
    rt.plume.rotation.y += dt * 2; rt.plume.material.opacity = .24 + Math.sin(this.time * 7) * .05;
    rt.boxes[0].top = 4.2 * on;
    if (!rt.fired) { rt.fired = true; this.puff(rt.data.x, 1.5, wz, 3, 1, .5); if (wz > -30) this.shake = Math.max(this.shake, .1); }
  };
  // Z：地面安全雷射。兩道紅色光束橫跨三條跑道，要跳過去
  P.buildLaser = function (rt, node, o, z0) {
    const m = this.themeMats(), wz = o.z + z0, k = new Kit(m);
    for (const sx of [-1, 1]) { k.box('rackEnd', .3, 1.2, .3, sx * 4.25, .6, wz); k.box('dark', .34, .1, .34, sx * 4.25, 1.24, wz); }
    node.add(k.build());
    const beamMat = this.laserMat ??= new THREE.MeshBasicMaterial({color: 0xff2a2a, transparent: true, opacity: .9, blending: THREE.AdditiveBlending, depthWrite: false});
    const beams = [.32, .68].map(y => { const b = new THREE.Mesh(this.geo.box, beamMat); b.scale.set(8.2, .035, .035); b.position.set(0, y, wz); node.add(b); return b; });
    for (const sx of [-1, 1]) for (const y of [.32, .68]) this.sprite(node, this.glowMat.red, sx * 4.1, y, wz, .7);
    const haze = new THREE.Mesh(this.geo.box, this.laserHaze ??= new THREE.MeshBasicMaterial({color: 0xff2020, transparent: true, opacity: .12, blending: THREE.AdditiveBlending, depthWrite: false}));
    haze.scale.set(8.2, .6, .25); haze.position.set(0, .5, wz); node.add(haze);
    Object.assign(rt, {beams});
  };
  P.updateLaser = function (rt) { const p = .75 + Math.sin(this.time * 12 + rt.data.z) * .25; for (const b of rt.beams) b.scale.y = b.scale.z = .03 + p * .015; };
  // Q（資料中心版）：跑道旁的一排機櫃，從側面倒進最外側跑道，伺服器掉出來
  P.buildRackFall = function (rt, node, o, z0) {
    const m = this.themeMats(), sx = o.sx, wz = o.z + z0, pivot = new THREE.Group(), k = new Kit(m);
    pivot.position.set(sx * 4.2, 0, wz); node.add(pivot);
    for (let i = 0; i < 4; i++) { const dz = (i - 1.5) * .62; k.box('rackFront', 1.1, 2.2, .58, sx * .55, 1.1, dz); k.box('rackTop', 1.1, .05, .58, sx * .55, 2.22, dz); }
    pivot.add(k.build());
    rt.pivot = pivot; rt.loose = [];
    for (let i = 0; i < 4; i++) {
      const b = new THREE.Mesh(this.geo.box, m.rackTop); b.scale.set(.5, .09, .45); b.position.set(sx * 4.75, 1.2 + i * .3, wz + (i - 1.5) * .6); node.add(b);
      rt.loose.push({node: b, from: b.position.clone(), to: new THREE.Vector3(sx * (1.6 + Math.random() * 1.6), .05, wz + (i - 1.5) * 1.1), delay: .3 + i * .06, spin: (Math.random() - .5) * 4});
    }
    rt.beacon = this.sprite(node, this.glowMat.red, sx * 4.6, 2.6, wz + 1.4, 0);
    rt.boxes.push({x: sx * 3.1, z: wz, halfX: 1.05, halfZ: 1.25, bottom: 0, top: -1, walk: true});
    rt.fallTop = 1.05;
  };

  // ---------- 第 2 章結尾：拍下緊急斷電開關，整個機房暗下來 ----------
  P.stepOutroDC = function (dt, out) {
    const t = this.modeT, px = this.outroX ?? 0;
    // 減速停在開關前
    const stopAt = LEVEL_LEN - 2.6;
    const v = Math.max(0, Math.min(this.speed, (stopAt - this.distance) * 3));
    this.speed = v; const adv = v * dt; this.distance += adv;
    this.syncSegments(); this.animateAll(dt); this.updateFx(dt, adv, false); this.updateSparkOnly(dt);
    this.outroX = px + (0 - px) * Math.min(1, dt * 3);
    const f = this.dcFlags ??= {};
    if (t > 1.0 && !f.jump) { f.jump = true; out.anim = 'jump'; }
    if (t > 2.1 && !f.idle) { f.idle = true; out.anim = 'idle'; }
    if (t > 1.35 && !f.press && this.epo) {
      f.press = true; this.epo.btn.position.z -= .18; this.shake = .35; out.flash = true;
      this.spark(0, 1.75, PLAYER_Z - 2.4, 14, this.fx, 1);
    }
    if (f.press) {
      // 斷電：機櫃的燈、頭頂燈條一路熄滅，只剩紅色緊急燈
      const k = clamp01((t - 1.6) / 2.2);
      const m = this.themeMats(); m.rackFront.emissiveIntensity = .9 * (1 - k); m.led.color.setScalar(1 - k * .9); m.ledCyan.color.setRGB(.17 * (1 - k), .84 * (1 - k), 1 - k);
      this.lightScale = 1 - k * .8; this.glowMat.white.opacity = 1 - k * .85; this.glowMat.amber.opacity = 1 - k * .9;
      if (this._d2m) this._d2m.lamp.color.setRGB(1 - k * .85, .75 * (1 - k * .85), .44 * (1 - k * .85));   // 地下室的鈉燈也一起熄掉
      if (this.epo) this.epo.glow.scale.setScalar(2 + Math.sin(this.time * 6) * .6);
      if (t > 2.2 && !f.cap) { f.cap = true; out.banner = '電源關掉了！'; }
    }
    if (t > 6.2 && !f.done) { f.done = true; this.mode = 'won'; out.finished = true; }
  };
  P.resetDcLights = function () { if (this._dcGrafM) this._dcGrafM.opacity = 0; if (this.glowMat) { this.glowMat.white.opacity = 1; this.glowMat.amber.opacity = 1; } if (this._d2m) this._d2m.lamp.color.set(0xffc070); if (!this.tm) return; this.tm.rackFront.emissiveIntensity = .9; this.tm.rackFront.emissive.set(0xffffff); this.tm.led.color.setScalar(1); this.tm.ledCyan.color.set(0x2bd6ff); this.dcFlags = null; this.epo = null; };
}
