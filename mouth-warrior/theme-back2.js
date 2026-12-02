// 彩蛋關「後室」的第 1、2、37 層（第 0 層在 theme-back.js）
//   Level 1 停車場：很低的混凝土天花板、一根根柱子、停著不動的車、地上的積水；暗處偶爾有一張發光的笑臉
//   Level 2 管道層：很窄的維修通道，牆上、頭頂全是管子，籠子裡的燈泡、到處冒蒸氣，又熱又暗
//   Level 37 泳池房：白色磁磚、兩旁是很淺的泳池，很亮、很安靜、一個人都沒有（出口在這一層）
// 同一個障礙字母在每一層換成那一層的道具：
//   c（跳）：木箱／閥門箱／浮板堆    S（換道）：紐澤西護欄／鍋爐／磁磚柱    G（跳）：沒有蓋子的排水孔／格柵坑／泳池水道
//   Z（跳）：停車場柵欄桿／低矮的水管／泳道繩    J（先預告再擋住，換道）：天花板的燈架掉下來／地上噴出蒸氣／噴水柱
import * as THREE from 'three';
import {Kit} from './props.js';
import {SEG, LANE, LAST_SEG, LEVEL_LEN} from './level-gen.js';
import {BACK_CEIL, BACK_HALF, lvOf} from './theme-back.js';

const PLAYER_Z = 1;
const clamp01 = k => Math.min(1, Math.max(0, k));
const ease = k => k * k * (3 - 2 * k);
const rng = seed => () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const tex = (w, h, draw, rx = 1, ry = 1) => {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rx, ry); t.anisotropy = 4; return t;
};
const std = o => new THREE.MeshStandardMaterial({roughness: .85, ...o});
const basic = o => new THREE.MeshBasicMaterial(o);
const add = o => new THREE.MeshBasicMaterial({transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, ...o});

export function installBack2(P) {
  P.back2Mats = function () {
    if (this._bk2m) return this._bk2m;
    const R = rng(777);
    const concrete = tex(128, 128, (c, w, h) => { c.fillStyle = '#7d7f80'; c.fillRect(0, 0, w, h); for (let i = 0; i < 2200; i++) { c.fillStyle = R() < .5 ? 'rgba(40,40,40,.14)' : 'rgba(200,200,200,.1)'; c.fillRect(R() * w, R() * h, 1 + R() * 2, 1 + R() * 2); } for (let i = 0; i < 3; i++) { const g = c.createRadialGradient(R() * w, R() * h, 2, R() * w, R() * h, 30); g.addColorStop(0, 'rgba(30,30,28,.25)'); g.addColorStop(1, 'rgba(30,30,28,0)'); c.fillStyle = g; c.fillRect(0, 0, w, h); } }, 1 / 3, 1 / 3);
    const stripes = tex(64, 64, (c, w, h) => { for (let i = -2; i < 6; i++) { c.fillStyle = i % 2 ? '#1a1a1a' : '#e8b820'; c.beginPath(); c.moveTo(i * 16, 0); c.lineTo(i * 16 + 16, 0); c.lineTo(i * 16 + 16 + 64, h); c.lineTo(i * 16 + 64, h); c.fill(); } });
    const plank = tex(64, 64, (c, w, h) => { c.fillStyle = '#9a7442'; c.fillRect(0, 0, w, h); for (let y = 0; y < h; y += 16) { c.fillStyle = '#6e512c'; c.fillRect(0, y, w, 2); } for (let i = 0; i < 200; i++) { c.fillStyle = 'rgba(70,50,25,.25)'; c.fillRect(R() * w, R() * h, 4, 1); } });
    const grate = tex(64, 64, (c, w, h) => { c.fillStyle = '#1a1816'; c.fillRect(0, 0, w, h); c.fillStyle = '#5a554e'; for (let x = 0; x < w; x += 8) c.fillRect(x, 0, 3, h); c.fillRect(0, 0, w, 3); c.fillRect(0, 32, w, 3); }, 1 / .6, 1 / .6);
    const tile = tex(64, 64, (c, w, h) => { c.fillStyle = '#eef3f2'; c.fillRect(0, 0, w, h); c.fillStyle = '#c6d3d2'; for (let x = 0; x < w; x += 16) c.fillRect(x, 0, 1.5, h); for (let y = 0; y < h; y += 16) c.fillRect(0, y, w, 1.5); }, 1 / 1, 1 / 1);
    const tileBlue = tex(64, 64, (c, w, h) => { c.fillStyle = '#9fd7e0'; c.fillRect(0, 0, w, h); c.fillStyle = '#7cbcc7'; for (let x = 0; x < w; x += 16) c.fillRect(x, 0, 1.5, h); for (let y = 0; y < h; y += 16) c.fillRect(0, y, w, 1.5); }, 1 / 1, 1 / 1);
    const smile = tex(128, 64, (c, w, h) => { c.fillStyle = '#fff'; for (const x of [40, 88]) { c.beginPath(); c.ellipse(x, 18, 9, 6, 0, 0, 7); c.fill(); } c.beginPath(); c.moveTo(18, 34); c.quadraticCurveTo(64, 70, 110, 34); c.quadraticCurveTo(64, 52, 18, 34); c.fill(); c.fillStyle = '#000'; for (let x = 26; x < 104; x += 8) c.fillRect(x, 36, 1.5, 12); });
    return this._bk2m = {
      concrete: std({map: concrete}), concreteDark: std({map: concrete, color: 0x9a9a9a}), stripes: std({map: stripes, roughness: .6}), parkLine: std({color: 0xd8c24a, roughness: .7}),
      puddle: std({color: 0x1b2026, roughness: .05, metalness: .6, transparent: true, opacity: .75, depthWrite: false}),
      tube: basic({color: 0xeaf4ff}), tubeDead: std({color: 0x55585c}), tubeFlick: basic({color: 0xeaf4ff}),
      car: std({color: 0x4a5560, roughness: .4, metalness: .5}), car2: std({color: 0x6b2a26, roughness: .4, metalness: .5}), glassDark: std({color: 0x0d1014, roughness: .1, metalness: .6}), tire: std({color: 0x161616}),
      smile: basic({map: smile, transparent: true, fog: false, depthWrite: false}),
      crate: std({map: plank}), jersey: std({color: 0xb9b6ae, roughness: .9}), redWhite: std({map: tex(64, 16, (c, w, h) => { for (let x = 0; x < w; x += 16) { c.fillStyle = (x / 16) % 2 ? '#f2f2f2' : '#d22a22'; c.fillRect(x, 0, 16, h); } }, 1, 1)}), post: std({color: 0xd8b020, roughness: .5}), dark: basic({color: 0x050505}),
      metal: std({color: 0x3a3632, metalness: .5, roughness: .6}), grate: std({map: grate, metalness: .5, roughness: .6}), rust: std({color: 0x7a3f22, roughness: .9}), pipeGreen: std({color: 0x3c5a3e, metalness: .4, roughness: .5}), pipeGrey: std({color: 0x7a7e82, metalness: .6, roughness: .4}),
      bulb: basic({color: 0xffc070}), cage: std({color: 0x24211e, metalness: .5}), valve: std({color: 0xb8241c, roughness: .5}), boiler: std({color: 0x5a524a, metalness: .5, roughness: .5}), gauge: basic({color: 0xf0e6c8}),
      steam: add({color: 0xe8ecef, opacity: .28, side: THREE.DoubleSide}), heat: add({color: 0xff7a2a, opacity: .35}),
      tile: std({map: tile, roughness: .25, metalness: .05}), tileBlue: std({map: tileBlue, roughness: .25}), water: std({color: 0x7fd3e6, roughness: .04, metalness: .15, transparent: true, opacity: .55, depthWrite: false}),
      sky: basic({color: 0xf4fbff}), foamO: std({color: 0xf08a2a, roughness: .7}), foamB: std({color: 0x2f7fd6, roughness: .7}), foamW: std({color: 0xf2f2ee, roughness: .7}), rope: std({color: 0xf2f2ee}),
      jet: add({color: 0x9fe6ff, opacity: .32, side: THREE.DoubleSide}),
    };
  };
  const kitOf = function () { return new Kit({...this.backMats(), ...this.back2Mats()}); };

  // ---------- Level 1：停車場 ----------
  P.backShell1 = function (g, sg, z0, anim) {
    const m = this.back2Mats(), k = kitOf.call(this), R = rng(sg.i * 911 + 3), zc = -SEG / 2, C = BACK_CEIL[1], W = BACK_HALF[1];
    k.box('concrete', 2 * W, .1, SEG, 0, -.05, zc); k.box('concreteDark', 2 * W, .1, SEG, 0, C + .05, zc);
    for (const sx of [-1, 1]) k.box('concrete', .3, C, SEG, sx * (W + .15), C / 2, zc);
    for (let z = -3.125; z > -SEG; z -= 6.25) k.box('concreteDark', 2 * W, .45, .5, 0, C - .225, z);   // 天花板的大樑
    for (let z = -6.25; z > -SEG; z -= 12.5) for (const x of [-10, -6.4, 6.4, 10]) { k.box('concrete', .8, C, .8, x, C / 2, z); k.box('stripes', .84, .9, .84, x, .45, z); }
    for (const sx of [-1, 1]) for (let z = -1.5; z > -SEG; z -= 2.8) k.box('parkLine', 2.6, .02, .12, sx * 8.2, .011, z);   // 兩旁停車格
    for (const sx of [-1, 1]) if (R() < .7) { const x = sx * (8.2 + (R() - .5) * .4), z = -4 - R() * 16; const car = R() < .5 ? 'car' : 'car2'; k.box(car, 1.8, .7, 4.2, x, .55, z); k.box(car, 1.6, .5, 2.2, x, 1.15, z + .2); k.box('glassDark', 1.62, .4, 2.0, x, 1.17, z + .2); for (const e of [-1, 1]) for (const f of [-1.3, 1.3]) k.cyl('tire', .32, .22, x + e * .85, .32, z + f, 0, 0, Math.PI / 2, 12); }
    for (let i = 0; i < 2; i++) { const sx = R() < .5 ? -1 : 1; k.box('puddle', 1.5 + R() * 2, .01, 1.5 + R() * 3, sx * (5.5 + R() * 5), .006, -3 - R() * 19); }
    for (let z = -3.125; z > -SEG; z -= 6.25) for (const x of [-2.5, 2.5]) { const u = R(); if (u < .2) k.box('tubeDead', .2, .05, 1.8, x, C - .5, z); else if (u < .3) { const p = new THREE.Mesh(this.geo.box, m.tubeFlick); p.scale.set(.2, .05, 1.8); p.position.set(x, C - .5, z); g.add(p); const ph = R() * 9; anim.push({type: 'fn', node: p, fn: a => { a.node.visible = Math.sin((this.time + ph) * 11) < .8; }}); } else k.box('tube', .2, .05, 1.8, x, C - .5, z); }
    g.add(k.build());
    // 暗處的笑臉（只是看著你，不會動）
    if (R() < .3 && sg.i % 2) { const sp = new THREE.Mesh(this.backSmileGeo ??= new THREE.PlaneGeometry(1.1, .55), m.smile); const sx = R() < .5 ? -1 : 1; sp.position.set(sx * (W - .2), 1.7 + R() * .8, -6 - R() * 12); sp.rotation.y = -sx * Math.PI / 2; g.add(sp); anim.push({type: 'fn', node: sp, fn: a => { a.node.visible = Math.sin(this.time * .7 + a.node.position.z) > -.6; }}); }
  };
  // ---------- Level 2：管道層 ----------
  P.backShell2 = function (g, sg, z0, anim) {
    const m = this.back2Mats(), k = kitOf.call(this), R = rng(sg.i * 433 + 9), zc = -SEG / 2, C = BACK_CEIL[2], W = BACK_HALF[2];
    k.box('grate', 2 * W, .1, SEG, 0, -.05, zc); k.box('metal', 2 * W, .1, SEG, 0, C + .05, zc);
    for (const sx of [-1, 1]) {
      k.box('metal', .3, C, SEG, sx * (W + .15), C / 2, zc);
      [[.5, .16, 'rust'], [1.15, .22, 'pipeGreen'], [2.2, .3, 'pipeGrey'], [3.2, .18, 'rust'], [3.9, .26, 'pipeGreen']].forEach(([y, r, mk], i) => k.cyl(mk, r, SEG, sx * (W - r - .02 - (i % 2) * .08), y, zc, Math.PI / 2, 0, 0, 12));
      for (let z = -3.125; z > -SEG; z -= 6.25) { k.cyl('pipeGrey', .14, C, sx * (W - .55), C / 2, z, 0, 0, 0, 10); if (R() < .5) { k.cyl('valve', .22, .05, sx * (W - .8), 1.6, z, 0, 0, Math.PI / 2, 14); } }
    }
    for (const x of [-1.6, 1.6]) k.cyl('rust', .28, SEG, x, C - .4, zc, Math.PI / 2, 0, 0, 12);
    for (let z = -3.125; z > -SEG; z -= 6.25) { k.add('bulb', this.backBulbGeo ??= new THREE.SphereGeometry(.14, 10, 8), 0, C - .55, z); k.box('cage', .34, .04, .34, 0, C - .38, z); }
    g.add(k.build());
    for (let z = -3.125; z > -SEG; z -= 6.25) this.sprite(g, this.glowMat.amber, 0, C - .6, z, 2.6);
    // 牆上的管子偶爾漏出一團蒸氣
    anim.push({type: 'fn', node: g, ph: R() * 5, fn: a => { if (Math.random() < .012) { const sx = Math.random() < .5 ? -1 : 1; this.puff(sx * (W - .5), .8 + Math.random() * 3, g.position.z - Math.random() * SEG, 1.4, .6, .4, 0xd8dde0); } }});
  };
  // ---------- Level 37：泳池房（出口在這一層的盡頭）----------
  P.backShell3 = function (g, sg, z0, anim) {
    const m = this.back2Mats(), k = kitOf.call(this), R = rng(sg.i * 271 + 5), C = BACK_CEIL[3], last = sg.i === LAST_SEG;
    const endZ = last ? -(LEVEL_LEN - sg.d0) + .2 : -SEG, len = -endZ, zm = endZ / 2, OW = 12.2;
    k.box('tile', 9.6, .1, len, 0, -.05, zm);
    for (const sx of [-1, 1]) {
      k.box('tile', .6, .1, len, sx * 5.1, -.05, zm);                                 // 池邊
      k.box('tileBlue', 6.6, .1, len, sx * 8.7, -1.05, zm);                           // 池底
      k.box('tileBlue', .2, 1.0, len, sx * 5.3, -.55, zm);                            // 池壁
      k.box('water', 6.6, .02, len, sx * 8.7, -.3, zm);                               // 很淺的水
      k.box('tile', .3, C + 1, len, sx * (OW + .15), (C - 1) / 2, zm);                 // 外牆
      k.box('tile', OW - 5.4, .1, len, sx * (5.4 + (OW - 5.4) / 2), -1.15, zm);          // 池底下面的地（看起來連續）
    }
    k.box('tile', 2 * OW, .1, len, 0, C + .05, zm);
    for (let z = -6.25; z > endZ + 1; z -= 12.5) { for (const sx of [-1, 1]) { k.box('tile', .7, C, .7, sx * 5.75, C / 2, z); } k.box('sky', 3.2, .03, 3.2, 0, C - .02, z); for (const sx of [-1, 1]) k.box('sky', 2.2, .03, 2.2, sx * 8.7, C - .02, z); }
    for (let z = -3; z > endZ + 1; z -= 5.5) for (const sx of [-1, 1]) if (R() < .25) { k.box('tile', .5, 1.0, .1, sx * 5.35, .25, z); k.cyl('pipeGrey', .03, 1.2, sx * 5.25, .7, z - .25, 0, 0, 0, 6); k.cyl('pipeGrey', .03, 1.2, sx * 5.25, .7, z + .25, 0, 0, 0, 6); }   // 池邊的扶梯
    if (last) { this.backExitAt(g, k, endZ, 'tile', C, OW); g.add(k.build()); return; }
    g.add(k.build());
  };

  // ---------- 第 1 層的道具 ----------
  P.ob_back1_c = function (rt, node, o, z0) { const k = kitOf.call(this), x = o.x, z = o.z + z0; k.box('crate', 1.0, .9, 1.0, x - .5, .45, z); k.box('crate', .9, .8, .9, x + .52, .4, z - .2, 0, .15, 0); k.box('crate', .7, .45, .7, x - .45, 1.12, z + .05, 0, -.2, 0); node.add(k.build()); };
  P.ob_back1_S = function (rt, node, o, z0) {
    const k = kitOf.call(this), piece = new THREE.Group();
    k.box('jersey', 2.1, .5, .8, 0, .25, 0); k.box('jersey', 2.1, .5, .55, 0, .75, 0); k.box('jersey', 2.1, .5, .35, 0, 1.25, 0); k.box('stripes', 2.12, .3, .37, 0, 1.25, 0); k.box('jersey', 2.0, .9, .3, 0, 1.95, 0);
    piece.add(k.build()); piece.position.set(o.x, 0, o.z + z0); node.add(piece); rt.solids = [piece]; rt.tip = {depth: .8, height: 2.4};
  };
  P.ob_back1_G = function (rt, node, o, z0) { const k = kitOf.call(this), x = o.x, z = o.z + z0; k.box('dark', 2.1, .02, 1.8, x, .004, z); for (const e of [-1, 1]) { k.box('stripes', 2.2, .04, .1, x, .02, z + e * .95); k.box('stripes', .1, .04, 2.0, x + e * 1.1, .02, z); } k.box('grate', .8, .04, .8, x + .7, .3, z + 1.0, .9, .3, 0); node.add(k.build()); };
  P.ob_back1_Z = function (rt, node, o, z0) {   // 停車場的柵欄桿（紅白條紋），從右邊的崗亭伸出來橫過三條跑道
    const k = kitOf.call(this), z = o.z + z0; k.box('redWhite', 9.2, .14, .14, 0, .62, z); k.box('post', .5, 1.1, .5, 4.6, .55, z); k.box('post', .2, .5, .2, -4.4, .25, z); k.box('dark', .3, .3, .52, 4.6, 1.0, z);
    node.add(k.build());
    rt.upd = () => {};   // 不要跑預設的雷射動畫
  };
  P.ob_back1_J = function (rt, node, o, z0) {   // 天花板的燈架整排掉下來
    const m = this.back2Mats(), x = o.x, z = o.z + z0, C = BACK_CEIL[1];
    const rack = new THREE.Group(), kr = kitOf.call(this); kr.box('tubeDead', 2.1, .1, 1.9, 0, 0, 0); kr.box('tube', .2, .06, 1.7, -.5, -.07, 0); kr.box('tube', .2, .06, 1.7, .5, -.07, 0); rack.add(kr.build()); rack.position.set(x, C - .55, z); node.add(rack);
    const pile = new THREE.Group(), kp = kitOf.call(this); kp.box('concreteDark', 1.6, .5, 1.2, 0, .25, 0, .1, .3, .05); kp.box('tubeDead', 2.1, .1, 1.9, .2, .6, -.1, .5, .1, .3); pile.add(kp.build()); pile.position.set(x, 0, z); pile.visible = false; node.add(pile);
    rt.boxes[0].top = -1;
    rt.upd = (rt, gz, dt) => {
      const wz = rt.lz + gz; if (rt.jt == null && wz > -40) rt.jt = 0; if (rt.jt == null) return;
      rt.jt += dt; const t = rt.jt;
      if (t < 1) { rack.rotation.z = Math.sin(t * 30) * .05; if (Math.random() < dt * 10) this.puff(x + (Math.random() - .5) * 1.6, C - .5, wz, .4, .3, .25, 0x9a9a9a); return; }
      const u = t - 1; rack.position.y = Math.max(.12, C - .55 - 9 * u * u); rack.rotation.x = Math.min(.6, u * 1.5); rt.boxes[0].top = 2.6;
      if (rack.position.y <= .13 && !rt.fired) { rt.fired = true; rack.visible = false; pile.visible = true; this.puff(x, .6, wz, 3, 1, .5, 0x8a8a8a); if (wz > -30) this.shake = Math.max(this.shake, .15); }
    };
  };
  // ---------- 第 2 層的道具 ----------
  P.ob_back2_c = function (rt, node, o, z0) { const k = kitOf.call(this), x = o.x, z = o.z + z0; k.box('metal', 1.9, .9, 1.2, x, .45, z); k.cyl('valve', .3, .06, x, .93, z, 0, 0, 0, 16); k.cyl('pipeGrey', .05, .5, x, .7, z, 0, 0, 0, 8); k.box('gauge', .3, .3, .04, x + .6, .55, z + .62); node.add(k.build()); };
  P.ob_back2_S = function (rt, node, o, z0) {
    const k = kitOf.call(this), piece = new THREE.Group();
    k.cyl('boiler', .95, 2.2, 0, 1.2, 0, 0, 0, 0, 20); k.cyl('rust', 1.0, .12, 0, .3, 0, 0, 0, 0, 20); k.cyl('rust', 1.0, .12, 0, 2.2, 0, 0, 0, 0, 20); k.cyl('pipeGrey', .12, .6, 0, 2.55, 0, 0, 0, 0, 10);
    for (const a of [.4, -.6]) k.add('gauge', this.backGaugeGeo ??= new THREE.CircleGeometry(.14, 16), Math.sin(a) * .96, 1.5, Math.cos(a) * .96, 0, a, 0);
    piece.add(k.build()); piece.position.set(o.x, 0, o.z + z0); node.add(piece); rt.solids = [piece]; rt.tip = {depth: 1.9, height: 2.4};
  };
  P.ob_back2_G = function (rt, node, o, z0) { const m = this.back2Mats(), k = kitOf.call(this), x = o.x, z = o.z + z0; k.box('dark', 2.1, .02, 1.8, x, .004, z); for (const e of [-1, 1]) { k.box('rust', 2.2, .05, .1, x, .025, z + e * .95); k.box('rust', .1, .05, 2.0, x + e * 1.1, .025, z); } node.add(k.build()); const glow = new THREE.Mesh(this.geo.box, m.heat); glow.scale.set(1.9, .01, 1.6); glow.position.set(x, .015, z); node.add(glow); };
  P.ob_back2_Z = function (rt, node, o, z0) {
    const k = kitOf.call(this), z = o.z + z0; k.cyl('rust', .22, 2 * BACK_HALF[2], 0, .42, z, 0, 0, Math.PI / 2, 14); for (const x of [-2.5, 0, 2.5]) k.cyl('pipeGrey', .26, .3, x, .42, z, 0, 0, Math.PI / 2, 14); node.add(k.build());
    rt.upd = (rt, gz) => { const wz = rt.lz + gz; if (wz > -25 && wz < 4 && Math.random() < .1) this.puff((Math.random() - .5) * 7, .6, wz, .5, .4, .3, 0xe0e4e8); };
  };
  P.ob_back2_J = function (rt, node, o, z0) {   // 地上的蒸氣口：先嘶嘶冒煙，再噴出一整柱白色蒸氣
    const m = this.back2Mats(), x = o.x, z = o.z + z0, k = kitOf.call(this); k.box('grate', 1.6, .06, 1.6, x, .03, z); for (const e of [-1, 1]) k.box('rust', 1.7, .08, .1, x, .04, z + e * .82); node.add(k.build());
    const col = new THREE.Mesh(this.backSteamGeo ??= new THREE.CylinderGeometry(.7, 1.0, 4.4, 18, 1, true), m.steam); col.position.set(x, 2.2, z); col.visible = false; node.add(col);
    rt.boxes[0].top = -1;
    rt.upd = (rt, gz, dt) => {
      const wz = rt.lz + gz; if (rt.jt == null && wz > -42) rt.jt = 0; if (rt.jt == null) return;
      rt.jt += dt; const t = rt.jt;
      if (t < 1) { if (Math.random() < dt * 16) this.puff(x + (Math.random() - .5) * 1.2, .3, wz, .7, .3, .25, 0xeef0f2); return; }
      const on = ease(clamp01((t - 1) / .3)); col.visible = true; col.scale.set(1 + Math.sin(this.time * 13) * .05, on, 1); col.position.y = 2.2 * on; col.rotation.y += dt * 2; rt.boxes[0].top = 4.2 * on;
      if (Math.random() < dt * 8) this.puff(x, 3.5, wz, 1.6, .8, .4, 0xeef0f2);
    };
  };
  // ---------- 第 37 層的道具 ----------
  P.ob_back3_c = function (rt, node, o, z0) { const k = kitOf.call(this), x = o.x, z = o.z + z0; ['foamO', 'foamB', 'foamW', 'foamO', 'foamB'].forEach((mk, i) => k.box(mk, 1.6, .2, .9, x + (i % 2 ? .12 : -.1), .1 + i * .2, z + (i % 2) * .1, 0, (i - 2) * .06, 0)); k.box('foamW', .9, .3, .6, x + .6, .15, z - .7); node.add(k.build()); };
  P.ob_back3_S = function (rt, node, o, z0) {
    const k = kitOf.call(this), piece = new THREE.Group(); k.box('tile', 2.0, 2.4, 1.2, 0, 1.2, 0); k.box('tileBlue', 2.04, .2, 1.24, 0, .1, 0); k.box('tileBlue', 2.04, .2, 1.24, 0, 2.3, 0);
    piece.add(k.build()); piece.position.set(o.x, 0, o.z + z0); node.add(piece); rt.solids = [piece]; rt.tip = {depth: 1.2, height: 2.4};
  };
  P.ob_back3_G = function (rt, node, o, z0) {   // 橫過跑道的水道（下面是水，跳過去）
    const m = this.back2Mats(), k = kitOf.call(this), x = o.x, z = o.z + z0;
    k.box('tileBlue', 2.2, .02, 1.8, x, .004, z); for (const e of [-1, 1]) { k.box('tile', 2.3, .05, .12, x, .025, z + e * .96); k.box('tile', .12, .05, 2.04, x + e * 1.13, .025, z); } node.add(k.build());
    const w = new THREE.Mesh(this.geo.box, m.water); w.scale.set(2.1, .01, 1.7); w.position.set(x, .016, z); node.add(w);
  };
  P.ob_back3_Z = function (rt, node, o, z0) {   // 泳道繩：一串紅白浮球橫過三條跑道
    const k = kitOf.call(this), z = o.z + z0; k.cyl('rope', .03, 9.0, 0, .55, z, 0, 0, Math.PI / 2, 6);
    for (let x = -4.3; x <= 4.3; x += .45) k.cyl(Math.round(x / .45) % 3 ? 'redWhite' : 'foamB', .13, .3, x, .55, z, 0, 0, Math.PI / 2, 10);
    for (const e of [-1, 1]) k.box('pipeGrey', .12, .9, .12, e * 4.6, .45, z);
    node.add(k.build());
    rt.upd = () => {};
  };
  P.ob_back3_J = function (rt, node, o, z0) {   // 地上的噴水口：先冒小水花，再噴出一整柱水
    const m = this.back2Mats(), x = o.x, z = o.z + z0, k = kitOf.call(this); k.cyl('pipeGrey', .35, .08, x, .04, z, 0, 0, 0, 16); k.box('tileBlue', 1.8, .02, 1.8, x, .005, z); node.add(k.build());
    const col = new THREE.Mesh(this.backJetGeo ??= new THREE.CylinderGeometry(.45, .8, 4.2, 18, 1, true), m.jet); col.position.set(x, 2.1, z); col.visible = false; node.add(col);
    rt.boxes[0].top = -1;
    rt.upd = (rt, gz, dt) => {
      const wz = rt.lz + gz; if (rt.jt == null && wz > -42) rt.jt = 0; if (rt.jt == null) return;
      rt.jt += dt; const t = rt.jt;
      if (t < 1) { if (Math.random() < dt * 14) this.puff(x + (Math.random() - .5) * .8, .2, wz, .4, .3, .25, 0xbfeeff); return; }
      const on = ease(clamp01((t - 1) / .25)); col.visible = true; col.scale.set(1 + Math.sin(this.time * 17) * .06, on, 1); col.position.y = 2.1 * on; rt.boxes[0].top = 4.2 * on;
      if (Math.random() < dt * 10) this.puff(x + (Math.random() - .5) * 1.4, 3.8, wz, .9, .6, .35, 0xbfeeff);
    };
  };
}
