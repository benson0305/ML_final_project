// 彩蛋關：後室（Backrooms）
// 「從現實裡掉出去」之後會到的地方：一模一樣、永遠走不完的黃色走廊，舊地毯、嗡嗡響的日光燈。
// 用 ML 的話來說：這裡是 FORGE-7 從來沒看過的地方（分佈之外，out-of-distribution），所以它管不到這裡。
//   c 紙箱堆和「小心地滑」牌（跳）  S 辦公室隔板（換道，撞到會倒）  G 地毯破洞（跳）  Z 橫倒的舊水管（跳）  J 天花板塌下來（先閃、掉灰，再整片掉下來；換道）
// 開場：雜訊 → 醒來站在走廊裡 → 身後遠處站著一個很高的黑影 → 燈熄掉、再亮起來時它更近了 → 轉身就跑
// 結尾：盡頭有一扇亮著紅色 EXIT 的門，打開走進白光……外面還是黃色的牆。
import * as THREE from 'three';
import {Kit} from './props.js';
import {SEG, LANE, LEVEL_LEN, LAST_SEG} from './level-gen.js';

const PLAYER_Z = 1, START_X = 2.5, CEIL = 5.2, HW = 4.8;   // 天花板要夠高：站在紙箱上再跳，頭也不會穿出去   // 天花板高度、走廊半寬
const clamp01 = k => Math.min(1, Math.max(0, k));
const ease = k => k * k * (3 - 2 * k);
const rng = seed => () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const tex = (w, h, draw, rx = 1, ry = 1) => {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rx, ry); t.anisotropy = 4; return t;
};
const std = o => new THREE.MeshStandardMaterial({roughness: .85, ...o});
const basic = o => new THREE.MeshBasicMaterial(o);
export const BACK_INTRO = 7.8;
// 四層（每層 400 m）：Level 0 黃色大廳 → Level 1 停車場 → Level 2 管道層 → Level 37 泳池房
export const BACK_LV = [0, 400, 800, 1200], BACK_NAMES = ['LEVEL 0　大廳', 'LEVEL 1　停車場', 'LEVEL 2　管道', 'LEVEL 37　泳池房'];
export const lvOf = d => d >= BACK_LV[3] ? 3 : d >= BACK_LV[2] ? 2 : d >= BACK_LV[1] ? 1 : 0;
export const BACK_CEIL = [CEIL, 5.2, 5.2, 7.0], BACK_HALF = [HW, 13, 4.4, 4.8];

export function installBack(P) {
  P.backMats = function () {
    if (this._bkm) return this._bkm;
    const R = rng(4242);
    const carpet = tex(128, 128, (c, w, h) => {
      c.fillStyle = '#a8934c'; c.fillRect(0, 0, w, h);
      for (let i = 0; i < 2600; i++) { c.fillStyle = R() < .5 ? 'rgba(80,64,30,.18)' : 'rgba(210,190,120,.16)'; c.fillRect(R() * w, R() * h, 1 + R() * 2, 1 + R() * 2); }
      for (let i = 0; i < 4; i++) { const g = c.createRadialGradient(R() * w, R() * h, 2, R() * w, R() * h, 22 + R() * 20); g.addColorStop(0, 'rgba(90,70,30,.22)'); g.addColorStop(1, 'rgba(90,70,30,0)'); c.fillStyle = g; c.fillRect(0, 0, w, h); }   // 水漬
    }, 1 / 2.4, 1 / 2.4);
    const paper = tex(128, 128, (c, w, h) => {
      c.fillStyle = '#dcc56a'; c.fillRect(0, 0, w, h);
      for (let x = 0; x < w; x += 16) { c.fillStyle = 'rgba(240,226,150,.55)'; c.fillRect(x, 0, 5, h); c.fillStyle = 'rgba(150,130,60,.18)'; c.fillRect(x + 9, 0, 1, h); }
      c.strokeStyle = 'rgba(160,140,70,.22)'; c.lineWidth = 1.5; for (let y = 8; y < h; y += 24) for (let x = 0; x < w; x += 16) { c.beginPath(); c.moveTo(x + 2, y + 6); c.lineTo(x + 8, y); c.lineTo(x + 14, y + 6); c.stroke(); }
      const g = c.createLinearGradient(0, h * .7, 0, h); g.addColorStop(0, 'rgba(120,100,40,0)'); g.addColorStop(1, 'rgba(120,100,40,.25)'); c.fillStyle = g; c.fillRect(0, 0, w, h);
    }, 1 / 1.6, 1 / CEIL);
    const tiles = tex(64, 64, (c, w, h) => { c.fillStyle = '#d6cfaa'; c.fillRect(0, 0, w, h); for (let i = 0; i < 300; i++) { c.fillStyle = 'rgba(150,140,100,.25)'; c.fillRect(R() * w, R() * h, 1, 1); } c.fillStyle = '#9d9474'; c.fillRect(0, 0, w, 2); c.fillRect(0, 0, 2, h); }, 1 / 1.2, 1 / 1.2);
    const cardboard = tex(64, 64, (c, w, h) => { c.fillStyle = '#b48a55'; c.fillRect(0, 0, w, h); c.fillStyle = '#c9a26a'; c.fillRect(0, h * .45, w, h * .1); for (let i = 0; i < 160; i++) { c.fillStyle = 'rgba(90,60,30,.2)'; c.fillRect(R() * w, R() * h, 2, 1); } });
    const fabric = tex(64, 64, (c, w, h) => { c.fillStyle = '#9c9580'; c.fillRect(0, 0, w, h); for (let i = 0; i < 900; i++) { c.fillStyle = R() < .5 ? 'rgba(70,66,56,.2)' : 'rgba(190,184,160,.18)'; c.fillRect(R() * w, R() * h, 1, 1); } }, 1 / .8, 1 / .8);
    const exit = tex(256, 96, (c, w, h) => { c.fillStyle = '#2a0606'; c.fillRect(0, 0, w, h); c.fillStyle = '#ff3a2a'; c.font = 'bold 64px "Segoe UI", Arial, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('EXIT', w / 2, h / 2 + 3); });
    return this._bkm = {
      carpet: std({map: carpet, emissive: 0x2a2208}), wall: std({map: paper, roughness: .9, emissive: 0x4a3e14}), ceil: std({map: tiles, roughness: .95, emissive: 0xffffff, emissiveMap: tiles, emissiveIntensity: .42}),   // 燈從上面照：天花板自己亮一點，牆偏黃（不要被環境光染成綠色）
      base: std({color: 0x7d6c3c, roughness: .7}), trim: std({color: 0xc4b26a}),
      panel: basic({color: 0xfff3cf}), panelDim: std({color: 0x7a7458, roughness: .6}), panelFlick: basic({color: 0xfff3cf}),
      dark: basic({color: 0x040302}), torn: std({color: 0x6b5a2c, roughness: 1}),
      cardboard: std({map: cardboard, roughness: .9}), tape: std({color: 0xc8b48a, roughness: .6}), sign: std({color: 0xf2c230, roughness: .5}), signDark: std({color: 0x1d1d1d}),
      fabric: std({map: fabric, emissive: 0x2c2a22}), frame: std({color: 0x8c8a82, metalness: .4, roughness: .5}),
      pipe: std({color: 0x6e6a5c, metalness: .55, roughness: .45}), rust: std({color: 0x7a4a2a, roughness: .9}),
      door: std({color: 0xb6a676, roughness: .7}), knob: std({color: 0xc9c2a8, metalness: .7, roughness: .3}), exit: basic({map: exit}),
      bright: basic({color: 0xfffdf2}), shadow: basic({color: 0x000000, fog: false}),
    };
  };

  // ---------- 走廊（每 25 m 一段）----------
  P.backShell = function (g, sg, z0, anim) {
    const L = lvOf(sg.d0 + SEG / 2);
    if (L === 0) return this.backShell0(g, sg, z0, anim);
    return this['backShell' + L](g, sg, z0, anim);
  };
  // 出口：盡頭的牆、亮著紅色 EXIT 的門，門後面是一間很亮的小房間（白光退去以後……牆是第一層的黃色壁紙）
  P.backExitAt = function (g, k, ze, wallKey, ceil, half) {
    const m = this.backMats();
    for (const e of [-1, 1]) k.box(wallKey, half - .75, ceil, .3, e * (.75 + (half - .75) / 2), ceil / 2, ze - .15);
    k.box(wallKey, 1.5, ceil - 2.3, .3, 0, 2.3 + (ceil - 2.3) / 2, ze - .15);
    for (const e of [-1, 1]) k.box('trim', .1, 2.3, .36, e * .75, 1.15, ze - .15); k.box('trim', 1.6, .1, .36, 0, 2.35, ze - .15);
    for (const e of [-1, 1]) k.box('wall', .2, CEIL, 4, e * 1.9, CEIL / 2, ze - 2.3); k.box('wall', 3.6, CEIL, .2, 0, CEIL / 2, ze - 4.4);
    k.box('carpet', 3.6, .1, 4.3, 0, -.05, ze - 2.15); k.box('ceil', 3.6, .1, 4.3, 0, CEIL + .05, ze - 2.15);
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(.9, .34), m.exit); sign.position.set(0, 2.85, ze + .02); sign.userData.ownGeo = true; g.add(sign);
    const sGlow = this.sprite(g, this.glowMat.red, 0, 2.85, ze + .3, 1.6);
    const hinge = new THREE.Group(); hinge.position.set(-.72, 0, ze - .15); g.add(hinge);
    const dk = new Kit(m); dk.box('door', 1.42, 2.26, .08, .71, 1.13, 0); dk.cyl('knob', .04, .12, 1.28, 1.05, .06, Math.PI / 2, 0, 0, 10); hinge.add(dk.build());
    const light = new THREE.Mesh(new THREE.PlaneGeometry(3.6, CEIL), m.brightFade ??= new THREE.MeshBasicMaterial({color: 0xfffdf2, transparent: true, opacity: 1, depthWrite: false})); m.brightFade.opacity = 1; light.position.set(0, CEIL / 2, ze - 4.28); light.userData.ownGeo = true; g.add(light);
    const glow = this.sprite(g, this.glowMat.white, 0, 1.6, ze - 3.6, .1);
    this.backExit = {hinge, light, glow, sGlow, ze};
  };
  P.backShell0 = function (g, sg, z0, anim) {
    const m = this.backMats(), k = new Kit(m), R = rng(sg.i * 6131 + 17), zc = -SEG / 2, wide = sg.i % 6 === 4 && sg.i > 1 && sg.i < LAST_SEG - 1;
    const W = wide ? 14 : HW;   // 偶爾走進一個很大、空蕩蕩、有柱子的房間
    const endZ = sg.i === LAST_SEG ? -(LEVEL_LEN - sg.d0) + .2 : -SEG;   // 最後一段：走廊在出口門那裡結束
    const len = -endZ, zm = endZ / 2;
    k.box('carpet', 2 * W, .1, len, 0, -.05, zm);
    k.box('ceil', 2 * W, .1, len, 0, CEIL + .05, zm);
    // 日光燈：一格格排好，有的壞掉（暗的），有的一閃一閃
    const flick = [];
    for (let z = -1.56; z > endZ + .5; z -= 3.125) for (let x = -W + 2.4; x < W - 1; x += wide ? 4.6 : 4.8) {
      const u = R();
      if (u < .1) k.box('panelDim', 1.2, .03, .6, x, CEIL - .015, z);
      else if (u < .16) flick.push([x, z]);
      else k.box('panel', 1.2, .03, .6, x, CEIL - .015, z);
    }
    for (const [x, z] of flick) {
      const p = new THREE.Mesh(this.geo.box, m.panelFlick); p.scale.set(1.2, .03, .6); p.position.set(x, CEIL - .015, z); g.add(p);
      const ph = R() * 10; anim.push({type: 'fn', node: p, fn: a => { const t = this.time + ph; a.node.visible = !(Math.sin(t * 13) > .7 || (t % 4.3) < .18); }});
    }
    if (wide) {
      for (let z = -3.125; z > -SEG; z -= 6.25) for (const x of [-9.5, -5.6, 5.6, 9.5]) { k.box('wall', .7, CEIL, .7, x, CEIL / 2, z); k.box('base', .74, .12, .74, x, .06, z); }
      for (const sx of [-1, 1]) { k.box('wall', .2, CEIL, SEG, sx * (W + .1), CEIL / 2, zc); for (const ez of [-.1, -SEG + .1]) k.box('wall', W - HW - .2, CEIL, .2, sx * (HW + .2 + (W - HW - .2) / 2), CEIL / 2, ez); }   // 前後兩端接回窄走廊的牆
    } else {
      // 兩邊的牆：每 6.25 m 一格，有時候是門口（看得到隔壁空空的房間，裡面還有更多門口）
      for (const sx of [-1, 1]) for (let q = 0; q < 4; q++) {
        const zq = -3.125 - q * 6.25; if (zq - 3.125 < endZ - .01) { k.box('wall', .2, CEIL, zq + 3.125 - endZ, sx * (HW + .1), CEIL / 2, (zq + 3.125 + endZ) / 2); continue; }
        if (R() < .64 || sg.i === LAST_SEG) { k.box('wall', .2, CEIL, 6.25, sx * (HW + .1), CEIL / 2, zq); k.box('base', .04, .12, 6.25, sx * (HW - .02), .06, zq); continue; }
        const half = (6.25 - 1.8) / 2;
        for (const e of [-1, 1]) { const zz = zq + e * (.9 + half / 2); k.box('wall', .2, CEIL, half, sx * (HW + .1), CEIL / 2, zz); k.box('base', .04, .12, half, sx * (HW - .02), .06, zz); }
        k.box('wall', .2, CEIL - 2.4, 1.8, sx * (HW + .1), 2.4 + (CEIL - 2.4) / 2, zq);
        // 隔壁的房間
        const D = 5.2;
        k.box('carpet', D, .1, 6.25, sx * (HW + D / 2), -.05, zq); k.box('ceil', D, .1, 6.25, sx * (HW + D / 2), CEIL + .05, zq);
        for (const e of [-1, 1]) k.box('wall', D, CEIL, .2, sx * (HW + .2 + D / 2), CEIL / 2, zq + e * 3.025);
        if (R() < .5) { k.box('wall', .2, CEIL, 6.25, sx * (HW + D + .1), CEIL / 2, zq); }
        else { for (const e of [-1, 1]) k.box('wall', .2, CEIL, 2.2, sx * (HW + D + .1), CEIL / 2, zq + e * 2.025); k.box('wall', .2, CEIL - 2.4, 1.85, sx * (HW + D + .1), 2.4 + (CEIL - 2.4) / 2, zq); k.box('dark', .1, 2.4, 1.85, sx * (HW + D + 1.2), 1.2, zq); }
        k.box('panel', .6, .03, 1.2, sx * (HW + D / 2), CEIL - .015, zq);
      }
    }
    // 出口：盡頭的牆、亮著紅色 EXIT 的門，門後面是一間很亮的小房間（其實牆還是黃色的）
    if (sg.i === LAST_SEG) { this.backExitAt(g, k, endZ, 'wall', CEIL, HW); g.add(k.build()); return; }
    g.add(k.build());
  };

  // ---------- 障礙（碰撞外框跟原本的一樣，只換外觀）----------
  P.ob_back0_c = function (rt, node, o, z0) {   // 紙箱堆 + 小心地滑的牌子
    const m = this.backMats(), k = new Kit(m), x = o.x, z = o.z + z0, R = rng(Math.round(o.z * 13) + 5);
    k.box('cardboard', .95, .62, .85, x - .5, .31, z + .2); k.box('cardboard', .9, .6, .8, x + .48, .3, z - .15, 0, .12, 0); k.box('cardboard', .8, .46, .7, x - .4, .85, z + .1, 0, -.1, 0);
    for (const [bx, by, bz] of [[x - .5, .625, z + .2], [x + .48, .605, z - .15]]) k.box('tape', .14, .012, .86, bx, by, bz);
    if (R() < .7) { const sx = x + .55; k.box('sign', .55, .9, .04, sx, .45, z + .55, -.22, 0, 0); k.box('sign', .55, .9, .04, sx, .45, z + .85, .22, 0, 0); k.box('signDark', .3, .3, .05, sx, .55, z + .52, -.22, 0, 0); }
    node.add(k.build());
  };
  P.ob_back0_S = function (rt, node, o, z0) {   // 辦公室的隔板（撞到會往前倒）
    const m = this.backMats(), k = new Kit(m), piece = new THREE.Group();
    k.box('fabric', 2.1, 2.3, .1, 0, 1.25, 0); k.box('frame', 2.16, .06, .14, 0, 2.43, 0);
    for (const e of [-1, 1]) { k.box('frame', .06, 2.4, .14, e * 1.08, 1.2, 0); k.box('frame', .5, .05, .5, e * .8, .025, 0); }
    k.box('frame', 2.16, .1, .14, 0, .1, 0);
    piece.add(k.build()); piece.position.set(o.x, 0, o.z + z0); node.add(piece);
    rt.solids = [piece]; rt.tip = {depth: .3, height: 2.45};
  };
  P.ob_back0_G = function (rt, node, o, z0) {   // 地毯破了一個大洞，下面一片黑
    const m = this.backMats(), k = new Kit(m), x = o.x, z = o.z + z0;
    k.box('dark', 2.2, .02, 2.0, x, .003, z);
    for (const e of [-1, 1]) { k.box('torn', 2.3, .05, .12, x, .02, z + e * 1.04); k.box('torn', .12, .05, 2.2, x + e * 1.12, .02, z); }
    node.add(k.build(false));
  };
  P.ob_back0_Z = function (rt, node, o, z0) {   // 從天花板掉下來、橫在地上的舊水管
    const m = this.backMats(), k = new Kit(m), z = o.z + z0;
    k.cyl('pipe', .2, 2 * HW - .1, 0, .38, z, 0, 0, Math.PI / 2, 14);
    for (const x of [-2.6, .4, 3.1]) k.cyl('rust', .23, .35, x, .38, z, 0, 0, Math.PI / 2, 14);
    for (const e of [-1, 1]) k.box('frame', .2, .5, .5, e * (HW - .3), .25, z);
    node.add(k.build());
    rt.upd = (rt, gz) => { const wz = rt.lz + gz; if (wz > -25 && wz < 4 && Math.random() < .08) this.puff((Math.random() - .5) * 8, .5, wz, .5, .3, .25, 0x8a8f96); };
  };
  P.ob_back0_J = function (rt, node, o, z0) {   // 天花板塌下來：上面的燈先狂閃、掉灰，接著一整片（連燈）掉下來堆在地上
    const m = this.backMats(), x = o.x, z = o.z + z0;
    const lamp = new THREE.Mesh(this.geo.box, m.panelFlick); lamp.scale.set(1.2, .03, .6); lamp.position.set(x, CEIL - .03, z); node.add(lamp);
    const slab = new THREE.Group(), ks = new Kit(m); ks.box('ceil', 2.1, .12, 2.0, 0, 0, 0); ks.box('panel', 1.2, .03, .6, 0, -.075, 0); slab.add(ks.build()); slab.position.set(x, CEIL - .08, z); node.add(slab);
    const pile = new THREE.Group(), kp = new Kit(m); kp.box('ceil', 1.0, .5, .9, -.4, .25, .2, .3, .2, .1); kp.box('ceil', .9, .6, 1.0, .45, .3, -.2, -.2, .5, .15); kp.box('frame', .08, 1.6, .08, .1, .8, 0, .4, 0, .3); pile.add(kp.build()); pile.position.set(x, 0, z); pile.visible = false; node.add(pile);
    rt.upd = (rt, gz, dt) => {
      const wz = rt.lz + gz;
      if (rt.jt == null && wz > -40) rt.jt = 0;
      if (rt.jt == null) return;
      rt.jt += dt; const t = rt.jt;
      if (t < 1) { lamp.visible = Math.sin(t * 40) > 0; if (Math.random() < dt * 12) this.puff(x + (Math.random() - .5) * 1.6, CEIL - .3, wz, .4, .3, .25, 0xd6cfaa); return; }
      lamp.visible = false; const u = t - 1;
      slab.position.y = Math.max(.12, CEIL - .08 - 9 * u * u); slab.rotation.x = Math.min(.5, u * 1.4); slab.rotation.z = Math.min(.25, u * .6);
      rt.boxes[0].top = 2.6;
      if (slab.position.y <= .13 && !rt.fired) { rt.fired = true; pile.visible = true; this.puff(x, .6, wz, 3.2, 1, .5, 0xcfc6a0); if (wz > -30) this.shake = Math.max(this.shake, .15); }
    };
    rt.boxes[0].top = -1;
  };

  // 障礙：依所在的層換成那一層自己的道具（碰撞外框不變）
  for (const kind of ['c', 'S', 'G', 'Z', 'J']) P['ob_back_' + kind] = function (rt, node, o, z0) { return this['ob_back' + lvOf(-o.z) + '_' + kind](rt, node, o, z0); };
  // ---------- 開場用的黑影 ----------
  P.backFigure = function () {
    if (this._bkFig) return this._bkFig;
    const m = this.backMats(), g = new THREE.Group(), k = new Kit({s: m.shadow});
    k.box('s', .5, 1.7, .28, 0, 1.75, 0); k.box('s', .34, .42, .32, 0, 2.86, 0);
    for (const e of [-1, 1]) { k.box('s', .12, 1.9, .14, e * .34, 1.55, 0, 0, 0, e * .05); k.box('s', .14, 1.1, .16, e * .14, .55, 0); }
    g.add(k.build(false)); g.visible = false; this.runRoot.add(g);
    return this._bkFig = g;
  };
  P.resetBack = function () { this.backExit = null; this.backFlags = null; if (this._bkFig) { this._bkFig.visible = false; } this._bkMur = null; this.backL = 0; this.backLvAt = 0; this.staticA = 0; };
}

export const BACK_HOOKS = {
  outroLead: 16,
  runTweak: {y: -3.2, z: -1.5, look: -.1, fov: 6},   // 鏡頭放低（跳起來也不會碰到天花板）
  camBox() { const L = lvOf(this.distance); return {x: BACK_HALF[L] - .5, y: BACK_CEIL[L] - .7}; },
  names: {c: 'boxes', S: 'partition', G: 'hole', Z: 'pipe', J: 'ceiling'},
  chaseFx(dt, front, intensity) {   // 追著你的是一片黑暗：身後的燈一盞盞熄掉（畫面越來越暗、閃得越來越兇）
    this.backDark = intensity;
  },
  tick(dt, out) {
    const d = this.distance, L = lvOf(d), dk = this.backDark ?? 0, t = this.time;
    // 每一層的亮度、霧（離換層的地方越近，霧越濃，接近時畫面被雜訊吞掉，出來就是下一層）
    const base = [1, .7, .62, 1.15][L], near = [10, 7, 5, 18][L], far = [58, 46, 36, 95][L];
    let squeeze = 0; for (const b of BACK_LV.slice(1)) { if (d > b - 24 && d < b) squeeze = Math.max(squeeze, (d - (b - 24)) / 24); if (d >= b && d < b + 8) squeeze = Math.max(squeeze, 1 - (d - b) / 8); }
    const sc = this.scene; if (sc?.fog) { sc.fog.near = near * (1 - .8 * squeeze); sc.fog.far = far * (1 - .85 * squeeze * squeeze) + 2; }
    this.staticA = Math.max(0, squeeze * squeeze * 1.15 - .15);
    this.lightScale = base * (1 - (Math.sin(t * 17) > .96 ? .35 : 0) - (Math.sin(t * 3.1) > .995 ? .5 : 0) - dk * .25);
    if (L !== (this.backL ?? 0)) { this.backL = L; out.banner = BACK_NAMES[L]; out.flash = true; this.shake = .3; this.backLvAt = d; }
    // 主角的自言自語（不多，偶爾一句）
    const said = this._bkMur ??= new Set(), sinceLv = d - (this.backLvAt ?? 0);
    const lines = [[170, '……走廊怎麼一直都長一樣？'], [440, '這裡……是停車場？好暗。'], [640, '黑暗裡……是不是有張臉在笑？'], [840, '好熱……到處都是水管。'], [1240, '……泳池？可是一個人都沒有。'], [1530, '前面……有紅色的光？']];
    for (const [at, line] of lines) if (d > at && !said.has(at) && lvOf(at) === lvOf(d) && (at < 400 || sinceLv > 30 || at === 640 || at === 1530)) { said.add(at); out.murmur = line; }
  },
  introLen: BACK_INTRO,
  stepIntro(dt, out) {
    const t = this.modeT, F = this.introFlags, fig = this.backFigure();
    this.animateAll(dt); this.updateFx(dt, 0, false); this.updateSparkOnly(dt);
    // 1) 雜訊：從現實裡「掉」進來
    this.introHud = t < 1.6 ? {kind: 'static', a: 1 - ease(clamp01((t - .6) / 1))} : null;
    // 2) 燈閃了一下之後，身後很遠的地方站著一個很高的黑影；燈全熄，再亮起來時它近了很多
    const out1 = t > 4.3 && t < 4.75, out2 = t > 5.5 && t < 5.75;
    this.lightScale = out1 || out2 ? .08 : t < 1.6 ? .7 : 1 - (Math.sin(t * 23) > .9 ? .3 : 0);
    fig.visible = t > 3.1 && t < BACK_INTRO - .4 && !out1 && !out2;
    fig.position.set(START_X - 2.2, 0, PLAYER_Z + (t < 4.75 ? 21 : t < 5.75 ? 11 : 6.5));
    fig.rotation.y = Math.PI + Math.sin(t * .7) * .1;
    if (t > 2.0 && !F.m1) { F.m1 = true; out.murmur = '……這裡是哪裡？'; }
    if (t > 3.4 && !F.m2) { F.m2 = true; out.murmur = '後面那是……人嗎？'; }
    if (t > 5.75 && !F.jump) { F.jump = true; out.anim = 'jump'; this.shake = .25; }
    if (t > 6.2 && !F.run) { F.run = true; out.anim = 'run'; }
    if (t >= BACK_INTRO) { fig.visible = false; this.introHud = null; this.lightScale = 1; this.mode = 'run'; this.modeT = 0; out.anim = 'run'; }
  },
  introCam(px, runCam, pos, look) {
    const t = this.modeT, by = this.baseY;
    if (t < 6.1) {   // 斜前方低角度：看得到主角，也看得到他身後長長的走廊
      const k = ease(clamp01((t - 1.4) / 4));
      pos.set(START_X - 1.3 + .3 * k, by + 1.55, PLAYER_Z - 4.2 + .6 * k); look.set(START_X - 1.0, by + 1.5, PLAYER_Z + 12);
      return {pos, look, rate: t < .1 ? 60 : 4, fov: 50};
    }
    runCam(START_X, 0); const tw = BACK_HOOKS.runTweak; pos.y += tw.y; pos.z += tw.z; look.y += tw.look;
    const rate = this.swingCam(new THREE.Vector3(START_X, by + 1.2, PLAYER_Z), pos, look, ease(clamp01((t - 6.1) / 1.6)));
    return {pos, look, rate, fov: 40};
  },
  introPose(root, model) {
    const t = this.modeT;
    // 東張西望 → 看到身後的黑影（轉過身）→ 嚇一跳、轉回來往前跑
    const look = t < 3.2 ? Math.sin(t * 1.3) * .6 : 0;
    const yaw = Math.PI + look + Math.PI * ease(clamp01((t - 3.3) / .5)) - Math.PI * ease(clamp01((t - 5.9) / .4));
    root.rotation.set(0, yaw, 0); root.position.set(START_X, this.baseY, PLAYER_Z);
    model.position.y = .08 + (t > 5.75 && t < 6.25 ? Math.sin((t - 5.75) / .5 * Math.PI) * .5 : 0); model.rotation.x = 0;
  },
  stepOutro(dt, out) {
    const t = this.modeT, px = this.outroX ?? 0, f = this.backFlags ??= {}, E = this.backExit;
    const stopAt = LEVEL_LEN - 3.2, v = Math.max(0, Math.min(this.speed, (stopAt - this.distance) * 3));
    this.speed = v; const adv = v * dt; this.distance += adv;
    this.syncSegments(); this.animateAll(dt); this.updateFx(dt, adv, false); this.updateSparkOnly(dt);
    this.outroX = px + (0 - px) * Math.min(1, dt * 3);
    if (t > 1.2 && !f.idle) { f.idle = true; out.anim = 'idle'; }
    if (E) {
      const open = ease(clamp01((t - 1.5) / .8)); E.hinge.rotation.y = open * 1.7;
      E.glow.scale.setScalar(.1 + open * 9 + (t > 3 ? (t - 3) * 6 : 0));
      if (t > 3.9) E.glow.scale.setScalar(Math.max(.1, 27 - (t - 3.9) * 18));   // 白光退去：房間的牆……還是黃色的
      E.light.material.opacity = 1 - ease(clamp01((t - 4.0) / 1.4));
    }
    if (t > 2.4 && !f.walk) { f.walk = true; out.anim = 'run'; }
    if (t > 3.6 && !f.flash) { f.flash = true; out.flash = true; }
    if (t > 4.2 && !f.idle2) { f.idle2 = true; out.anim = 'idle'; }
    if (t > 4.6 && !f.mur) { f.mur = true; out.murmur = '……這不是第一層的黃色牆壁嗎？'; }
    if (t > 7.2 && !f.done) { f.done = true; this.mode = 'won'; out.finished = true; }
  },
  outroCam(px, runCam, pos, look) {
    const t = this.modeT + (this.mode === 'won' ? 7.2 : 0), x = this.outroX ?? px;
    if (t < 2.6) { pos.set(x * .5 + .5, 2.5, PLAYER_Z + 4.2); look.set(0, 1.6, PLAYER_Z - 6); return {pos, look, rate: 4, fov: 46}; }
    const k = ease(clamp01((t - 2.6) / 2));
    pos.set(.35, 1.9, PLAYER_Z + 3.2 - 4.4 * k); look.set(0, 1.5, PLAYER_Z - 8);
    return {pos, look, rate: 3, fov: 46};
  },
  outroPose(root, model, px) {
    const t = this.modeT + (this.mode === 'won' ? 7.2 : 0), walk = ease(clamp01((t - 2.4) / 1.8)) * 4.6;
    root.rotation.set(0, Math.PI, 0); root.position.set(this.outroX ?? px, this.baseY, PLAYER_Z - walk); model.position.y = .08;
  },
};
