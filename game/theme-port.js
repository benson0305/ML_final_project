// 第 4 章貨櫃碼頭（暴風雨夜）：前半段是貨櫃堆場和岸壁，中途站在貨櫃上被岸橋吊上貨輪，後半段在搖晃的甲板上跑
// 這個檔案：材質、天氣（雨、閃電）、堆場與岸壁的場景、前半段的道具、開場、追兵（暴潮）
//   c 空的貨櫃拖板車（跳）  S 疊兩層的液體桶（IBC，換道）  F 岸橋放下的 10 呎貨櫃（地上先出現影子，換道）
//   Q 被風吹倒的移動式照明塔  W 吊車上甩下來的燈架  H 停著的拖頭  Z 橫過路面的繫纜繩（跳）  J 地下水管爆開，人孔蓋噴水（先冒水，換道）
import * as THREE from 'three';
import {Kit} from './props.js';
import {sfx} from './sound.js';
import {SEG, LANE, ROW, MEZZ, PIPE_AT, LAST_SEG} from './level-gen.js';

const PLAYER_Z = 1, START_X = 2.5, QUAY = 430;   // 430 m 之後是岸壁（左邊是海和貨輪，頭頂有岸橋）
const clamp01 = k => Math.min(1, Math.max(0, k));
const ease = k => k * k * (3 - 2 * k);
const rng = seed => () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const tex = (w, h, draw, rx = 1, ry = 1) => {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rx, ry); t.anisotropy = 4; return t;
};
const std = o => new THREE.MeshStandardMaterial({roughness: .7, ...o});
const basic = o => new THREE.MeshBasicMaterial(o);
export const BOX_COLORS = [0xb8432f, 0x2f6fb8, 0x3c8c52, 0xc98a1b, 0x6d4fa0, 0x8a8f96];

export function installPort(P) {
  P.portMats = function () {
    if (this._ptm) return this._ptm;
    const asphalt = tex(128, 128, (c, w, h) => { c.fillStyle = '#2b2e33'; c.fillRect(0, 0, w, h); for (let i = 0; i < 1500; i++) { const v = 35 + Math.random() * 25; c.fillStyle = `rgb(${v},${v + 2},${v + 6})`; c.fillRect(Math.random() * w, Math.random() * h, 2, 2); } }, 1 / 4, 1 / 4);
    const corr = col => { const t = tex(64, 64, (c, w, h) => { for (let x = 0; x < w; x++) { const v = .78 + Math.sin(x / w * Math.PI * 10) * .14; c.fillStyle = `rgb(${255 * v | 0},${255 * v | 0},${255 * v | 0})`; c.fillRect(x, 0, 1, h); } }, 1 / .6, 1 / 2.6); return std({map: t, color: col, roughness: .6, metalness: .25}); };
    const hull = tex(128, 128, (c, w, h) => { c.fillStyle = '#1d2430'; c.fillRect(0, 0, w, h); c.fillStyle = '#7a2420'; c.fillRect(0, h * .78, w, h * .22); c.fillStyle = '#ffffff22'; for (let x = 0; x < w; x += 32) c.fillRect(x, 0, 2, h); }, 1 / 8, 1 / 10);
    return this._ptm = {
      asphalt: std({map: asphalt, roughness: .35, metalness: .15}), puddle: new THREE.MeshStandardMaterial({color: 0x5a6d86, roughness: .08, metalness: .2, transparent: true, opacity: .45, depthWrite: false}),
      line: basic({color: 0xd8b84a}), white: std({color: 0xd9dde2}), concrete: std({color: 0x5a5e63, roughness: .9}),
      box: BOX_COLORS.map(corr), frame: std({color: 0x1d2026, roughness: .6, metalness: .4}), steel: std({color: 0x9aa1aa, metalness: .7, roughness: .35}),
      yellow: std({color: 0xf2b21b, roughness: .45}), crane: std({color: 0x2f6fb8, roughness: .5, metalness: .3}), craneRed: std({color: 0xc0392b, roughness: .5}),
      dark: std({color: 0x1a1c20, roughness: .6}), rubber: std({color: 0x141518, roughness: 1}), rope: std({color: 0xd9c38a, roughness: .9}),
      ibc: new THREE.MeshStandardMaterial({color: 0xeaf2f5, transparent: true, opacity: .72, roughness: .3}), cage: std({color: 0x8d949c, metalness: .6, roughness: .4}),
      water: std({color: 0x0f2a3a, roughness: .15, metalness: .4}), foam: new THREE.MeshBasicMaterial({color: 0xe8f4ff, transparent: true, opacity: .55, depthWrite: false}),
      hull: std({map: hull, roughness: .6, metalness: .3}), lamp: basic({color: 0xfff2cc}), red: basic({color: 0xff3a2a}), green: basic({color: 0x3dff8a}),
      splash: new THREE.MeshBasicMaterial({color: 0xe8f4ff, transparent: true, opacity: .45, depthWrite: false, side: THREE.DoubleSide}),
      shadow: new THREE.MeshBasicMaterial({color: 0x000000, transparent: true, opacity: 0, depthWrite: false}),
    };
  };
  // 一整段的貨櫃用同一組網格（每種顏色一個），比每個貨櫃一個物件省很多
  P.portBoxes = function (k, list) {
    for (const b of list) {
      const L = b.len ?? 6.06, rot = b.rot ?? 0, w = rot ? L : 2.44, d = rot ? 2.44 : L;
      k.box('c' + b.c, w, 2.55, d, b.x, b.y + 1.3, b.z);
      for (const e of [-1, 1]) { k.box('frame', rot ? .12 : w + .04, .12, rot ? d + .04 : .12, b.x + (rot ? e * w / 2 : 0), b.y + .06, b.z + (rot ? 0 : e * d / 2)); k.box('frame', rot ? .12 : w + .04, .12, rot ? d + .04 : .12, b.x + (rot ? e * w / 2 : 0), b.y + 2.56, b.z + (rot ? 0 : e * d / 2)); }
    }
  };
  P.portKit = function () { const m = this.portMats(); const mats = {...m}; m.box.forEach((b, i) => { mats['c' + i] = b; }); return new Kit(mats); };

  // ---------- 前半段：堆場、岸壁 ----------
  P.portShell = function (g, sg, z0, anim) {
    if (sg.i >= 0 && sg.d0 >= PIPE_AT) return this.shipShell(g, sg, z0, anim);
    const m = this.portMats(), k = this.portKit(), R = rng(sg.i * 7717 + 3), zc = -SEG / 2, quay = sg.d0 >= QUAY - 5;
    const cut = sg.i === Math.round(PIPE_AT / SEG) - 1 ? 9 : SEG;   // 碼頭在岸橋下面結束（前面是海和貨輪的船身）
    k.box('asphalt', quay ? 30 : 34, .1, cut, quay ? 3 : 0, -.05, -cut / 2);
    for (const x of [-3.78, 3.78]) k.box('line', .12, .02, SEG, x, .01, zc);
    for (const x of [-1.25, 1.25]) for (let z = -1; z > -SEG; z -= 4) k.box('line', .1, .02, 2, x, .01, z);
    for (let i = 0; i < 3; i++) { const x = (R() - .5) * 7, z = -(i + .5) * SEG / 3 + (R() - .5) * 2; k.box('puddle', 1.2 + R() * 1.6, .01, 1 + R() * 2.5, x, .006, z); }   // 三灘各在自己那三分之一段（互相疊在一起、或伸進下一段，會閃）   // 比路面標線低，不會和標線打架閃爍   // 積水
    const boxes = [];
    const stack = (sx, x0, rows) => { for (let z = -3.125; z > -SEG; z -= 6.25) for (let r = 0; r < rows; r++) { const n = 1 + Math.floor(R() * 4); for (let y = 0; y < n; y++) boxes.push({c: Math.floor(R() * 6), x: sx * (x0 + r * 2.6), y: y * 2.62, z}); } };   // 每段剛好 4 個，前後留一點縫（不能跟隔壁貨櫃或下一段的貨櫃疊在一起，會閃）
    if (!quay) { stack(-1, 7.2, 4); stack(1, 7.2, 4); }
    else {
      stack(1, 7.2, 3);
      // 岸壁：左邊是海，岸邊有繫纜柱、橡膠護舷；更遠處是停靠的貨輪
      k.box('concrete', 2, 1.4, SEG, -12.8, -.7, zc); k.box('yellow', .3, .2, SEG, -11.9, .1, zc);
      for (let z = -4; z > -SEG; z -= 12) { k.cyl('dark', .35, .7, -11.4, .35, z, 0, 0, 0, 10); k.cyl('dark', .5, .12, -11.4, .72, z, 0, 0, 0, 12); k.box('rubber', .6, 1.6, 1.4, -13.9, -.8, z - 6); }
      k.box('water', 60, .1, SEG, -44, -2.6, zc);
      k.box('hull', 4, 26, SEG, -30, 7, zc); for (let z = -3.125; z > -SEG; z -= 6.25) for (let y = 0; y < 3; y++) boxes.push({c: Math.floor(R() * 6), x: -30 + (R() - .5) * 1.5, y: 20 + y * 2.62, z});
      // 岸橋：橫跨跑道的巨大門型吊車（每 75 m 一座）
      if (Math.round(sg.d0 / SEG) % 3 === 0) {
        const z = -12;
        for (const x of [-9.5, 9.5]) for (const dz of [-6, 6]) k.box('crane', .8, 30, .8, x, 15, z + dz);
        for (const dz of [-6, 6]) k.box('crane', 20, 1.6, 1.2, 0, 30, z + dz);
        k.box('crane', 1.4, 2, 70, -18, 32, z, 0, Math.PI / 2, 0); k.box('craneRed', 3, 4, 4, 2, 31.5, z);
        for (const dz of [-6, 6]) this.sprite(g, this.glowMat.white, -6, 29, z + dz, 4);
        anim.push({type: 'fn', node: this.sprite(g, this.glowMat.red, 0, 33, z, 1.4), fn: a => a.node.scale.setScalar((this.time % 1) < .5 ? 1.6 : .3)});
      }
    }
    this.portBoxes(k, boxes);
    // 照明塔（每段一座，在兩側之一）
    const lx = (sg.i % 2 ? 1 : -1) * (quay ? 5.6 : 5.9); if (!(quay && lx < 0)) { k.box('steel', .3, 22, .3, lx, 11, -8); k.box('dark', 2.4, .9, .5, lx, 22.2, -8); this.sprite(g, this.glowMat.white, lx, 21.8, -7.6, 7); }
    g.add(k.build(false));
  };

  // ---------- 天氣：雨、閃電 ----------
  P.portWeather = function (dt, out) {
    const W = this.weather ??= (() => {
      const n = 700, geo = new THREE.BufferGeometry(), pos = new Float32Array(n * 6);
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      const lines = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({color: 0xaebfd6, transparent: true, opacity: .45, depthWrite: false}));
      lines.frustumCulled = false; this.fx.add(lines);
      const drops = Array.from({length: n}, () => ({x: (Math.random() - .5) * 30, y: Math.random() * 18, z: PLAYER_Z + 14 - Math.random() * 50}));
      return {lines, pos, drops, next: 2.5, flash: 0};
    })();
    W.lines.visible = true;
    const by = this.fx.position.y;
    for (let i = 0; i < W.drops.length; i++) {
      const d = W.drops[i]; d.y -= dt * 26; d.x -= dt * 4; d.z += dt * (this.speed ?? 0);
      if (d.y < 0 || d.z > PLAYER_Z + 16) { d.y = 12 + Math.random() * 8; d.x = (Math.random() - .5) * 30; d.z = PLAYER_Z + 14 - Math.random() * 50; }
      const p = W.pos; p.set([d.x, d.y + this.body.y * 0, d.z, d.x + .12, d.y + .9, d.z], i * 6);
    }
    W.lines.geometry.attributes.position.needsUpdate = true;
    // 閃電：每 4–8 秒一次，整個畫面亮一下（之後一瞬間看得最清楚）
    W.next -= dt; W.flash = Math.max(0, W.flash - dt * 3.5);
    if (W.next <= 0) { W.next = 4 + Math.random() * 4; W.flash = 1; sfx('thunder', {vol: .35 + Math.random() * .3, delay: .2 + Math.random() * .6, rate: .85 + Math.random() * .3, gap: 1}); if (this.mode === 'run' && Math.random() < .5) this.shake = Math.max(this.shake, .12); }
    const f = W.flash > .66 || (W.flash > .2 && W.flash < .4) ? W.flash : 0;
    this.lightScale = 1 + f * 1.6;
    const sc = this.scene; if (sc?.fog) { sc.fog.color.copy(this.fogCol(Math.max(0, this.act))).lerp(this.portSky ??= new THREE.Color('#9fb4d6'), f * .6); if (sc.background?.isColor) sc.background.copy(sc.fog.color); }
  };

  // ---------- 前半段的道具 ----------
  // c：空的貨櫃拖板車（平板＋輪胎，頭端有鵝頸）
  P.ob_port_c = function (rt, node, o, z0) {
    const m = this.portMats(), k = new Kit(m), x = o.x, z = o.z + z0;
    k.box('frame', 1.9, .2, 2.2, x, .95, z); for (const sx of [-1, 1]) k.box('yellow', .08, .12, 2.24, x + sx * .95, .95, z);
    for (const sx of [-1, 1]) for (const dz of [-.6, .6]) k.cyl('rubber', .4, .3, x + sx * .7, .4, z + dz, 0, 0, Math.PI / 2, 12);
    k.box('frame', 1.2, .4, .3, x, 1.0, z + 1.0); k.box('steel', .1, .8, .1, x - .7, .45, z - .9); k.box('steel', .1, .8, .1, x + .7, .45, z - .9);
    k.box('red', .2, .1, .02, x - .7, .95, z + 1.11); k.box('red', .2, .1, .02, x + .7, .95, z + 1.11);
    node.add(k.build());
  };
  // S：兩層 IBC 液體桶（半透明桶身、金屬籠、木棧板），撞倒會散開
  P.ob_port_S = function (rt, node, o, z0) {
    const m = this.portMats(); rt.solids = [];
    for (let i = 0; i < 2; i++) {
      const k = new Kit(m);
      for (const dx of [-.52, .52]) { k.box('ibc', .95, .9, 2.0, dx, .62, 0); k.box('frame', 1.0, .14, 2.1, dx, .07, 0); for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.box('cage', .04, 1.0, .04, dx + sx * .48, .62, sz * 1.0); k.box('cage', 1.0, .04, 2.04, dx, 1.12, 0); k.cyl('dark', .12, .1, dx, 1.14, 0); }
      const p = k.build(); p.position.set(o.x, i * 1.16, o.z + z0); node.add(p); rt.solids.push(p);
    }
  };
  // H（=L）：停著的拖頭
  P.ob_port_L = function (rt, node, o, z0) {
    const m = this.portMats(), k = new Kit(m), x = o.x, z = o.z + z0, d = o.dir;
    k.box('yellow', 1.4, 1.8, 1.6, x, 1.6, z + d * .8); k.box('dark', 1.3, .7, .05, x, 2.1, z + d * 1.61);
    k.box('frame', 1.3, .4, 3.16, x, .7, z); k.box('steel', 1.0, .1, 1.0, x, .95, z - d * .9);   // 底盤比車頭短 2 cm（端面同一平面會閃）
    for (const sx of [-1, 1]) for (const dz of [-1.1, .9]) k.cyl('rubber', .5, .4, x + sx * .65, .5, z + dz, 0, 0, Math.PI / 2, 12);
    node.add(k.build());
    this.sprite(node, this.glowMat.amber, x, 2.75, z + d * .8, .9); this.sprite(node, this.glowMat.white, x - .5, 1.2, z + d * 1.65, 1); this.sprite(node, this.glowMat.white, x + .5, 1.2, z + d * 1.65, 1);
  };
  // Z：繫纜繩（從岸邊的繫纜柱拉過路面，離地約 0.6–0.85 m）
  P.ob_port_Z = function (rt, node, o, z0) {
    const m = this.portMats(), k = new Kit(m), wz = o.z + z0;
    for (const sx of [-1, 1]) { k.cyl('dark', .3, .8, sx * 4.5, .4, wz, 0, 0, 0, 10); k.cyl('dark', .42, .1, sx * 4.5, .82, wz, 0, 0, 0, 12); }
    node.add(k.build());
    for (const dz of [-.06, .06]) {
      const pts = []; for (let i = 0; i <= 10; i++) { const t = i / 10; pts.push(new THREE.Vector3(-4.5 + 9 * t, .8 - Math.sin(t * Math.PI) * .12, wz + dz)); }
      const tube = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 16, .07, 6), m.rope); tube.userData.ownGeo = true; tube.castShadow = true; node.add(tube);
    }
    rt.upd = () => {};
  };
  // J：地下水管爆開（路面的人孔蓋先震動、冒水，接著被沖開，噴出一道水柱，跳不過）
  //   甲板上則是消防水管的閥門破裂。現實裡水管爆開時，水會從人孔蓋或管子破口往上噴好幾公尺高
  P.ob_port_J = function (rt, node, o, z0) {
    this.buildVent(rt, node, o, z0);
    const m = this.portMats(), wz = o.z + z0, ship = this.curZone === 1;
    node.children.filter(c => c.isGroup).forEach(c => { c.visible = false; });   // 不要出風口的格柵
    rt.plume.visible = false; rt.glow.visible = false;
    const k = new Kit({...m, iron: m.dark, red: std({color: 0xb8322a, roughness: .5})});
    if (ship) { k.box('red', .5, .4, 1.6, o.x, .2, wz); k.cyl('red', .28, .3, o.x, .5, wz, 0, 0, 0, 12); k.cyl('steel', .34, .08, o.x, .62, wz, 0, 0, 0, 12); }
    else k.cyl('iron', .62, .06, o.x, .03, wz, 0, 0, 0, 20);
    node.add(k.build());
    const cover = new THREE.Mesh(this.portCoverGeo ??= new THREE.CylinderGeometry(.55, .55, .08, 18), ship ? m.steel : m.dark); cover.position.set(o.x, ship ? .66 : .09, wz); cover.castShadow = true; node.add(cover);
    const puddle = new THREE.Mesh(this.portFoamGeo ??= new THREE.CircleGeometry(1.1, 20).rotateX(-Math.PI / 2), m.waterSheet ??= new THREE.MeshStandardMaterial({color: 0x9fc6e8, roughness: .05, metalness: .2, transparent: true, opacity: .5, depthWrite: false}));
    puddle.position.set(o.x, .045, wz); puddle.scale.setScalar(.2); node.add(puddle);
    // 水柱：三層由粗到細的水柱（白藍色、往上捲的紋路）
    const wmat = this.portJetMat ??= new THREE.MeshStandardMaterial({map: (() => { const c = document.createElement('canvas'); c.width = 32; c.height = 128; const g = c.getContext('2d'); g.fillStyle = '#dfeeff'; g.fillRect(0, 0, 32, 128); for (let i = 0; i < 40; i++) { g.fillStyle = `rgba(120,170,220,${.2 + Math.random() * .4})`; g.fillRect(Math.random() * 32, Math.random() * 128, 2 + Math.random() * 3, 10 + Math.random() * 30); } const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; return t; })(), transparent: true, opacity: .78, roughness: .15, depthWrite: false, side: THREE.DoubleSide});
    const jet = new THREE.Group(); jet.position.set(o.x, ship ? .6 : 0, wz); jet.visible = false; node.add(jet);
    for (const [r0, r1, h, y] of [[.5, .35, 1.6, .8], [.38, .26, 1.6, 2.3], [.28, .55, 1.2, 3.6]]) { const c = new THREE.Mesh(new THREE.CylinderGeometry(r1, r0, h, 14, 1, true), wmat); c.position.y = y; c.userData.ownGeo = true; jet.add(c); }
    Object.assign(rt, {cover, puddle, jet, coverY: cover.position.y, ship});
    rt.upd = function (rt, gz, dt) {
      const wz = rt.lzv + gz;
      if (rt.ventT < 0 && wz > -42) rt.ventT = 0;
      if (rt.ventT < 0) return;
      rt.ventT += dt; const t = rt.ventT;
      // 1 秒預兆：蓋子一直跳、水從縫裡冒出來、地上的水越積越大
      if (t < 1) { rt.cover.position.y = rt.coverY + Math.abs(Math.sin(t * 40)) * .06 * t; rt.puddle.scale.setScalar(.3 + t * .9); if (Math.random() < dt * 10) this.puff(rt.data.x + (Math.random() - .5), .3, wz, .8, .4, .5, 0xdfeeff); return; }
      // 噴出來：蓋子被沖飛到旁邊，水柱一直噴
      const k = clamp01((t - 1) / .25);
      if (!rt.fired) { rt.fired = true; this.puff(rt.data.x, 1.5, wz, 3.5, 1, .6, 0xe8f4ff); if (wz > -30) this.shake = Math.max(this.shake, .12); }
      const ct = Math.min(1, (t - 1) / .9); rt.cover.position.set(rt.data.x + ct * 1.6, rt.coverY + Math.sin(ct * Math.PI) * 4.5, wz - ct * .8); rt.cover.rotation.set(ct * 7, 0, ct * 4);
      if (ct >= 1) rt.cover.position.y = .04;
      rt.jet.visible = true; rt.jet.scale.set(1 + Math.sin(this.time * 17) * .06, k, 1 + Math.cos(this.time * 13) * .06); rt.jet.rotation.y += dt * 3;
      this.portJetMat.map.offset.y = -(this.time * 2.2) % 1;
      rt.puddle.scale.setScalar(1.3 + Math.sin(this.time * 6) * .05);
      rt.boxes[0].top = 4.2 * k;
      if (Math.random() < dt * 14) this.puff(rt.data.x + (Math.random() - .5) * 1.4, 3.6 + Math.random() * 1.2, wz + (Math.random() - .5) * 1.4, 1.6, .7, .55, 0xe8f4ff);   // 水柱頂端散開的水花
      if (Math.random() < dt * 8) this.puff(rt.data.x + (Math.random() - .5) * 2.4, .3, wz + (Math.random() - .5) * 2.4, 1.2, .5, .45, 0xdfeeff);
    };
  };
  // F：岸橋放下的 10 呎貨櫃（吊具從上面放下來；地上先出現影子，影子越來越大）
  P.ob_port_F = function (rt, node, o, z0) {
    const m = this.portMats(), wz = o.z + z0, k = this.portKit(), H0 = 26;
    this.portBoxes(k, [{c: Math.abs(Math.round(o.z)) % 6, x: 0, y: 0, z: 0, len: 3.0}]);
    const box = k.build(); node.add(box);
    const ship = this.curZone === 1;
    if (!ship) { const ks = new Kit(m); ks.box('yellow', 2.6, .35, 3.2, 0, 2.78, 0); for (const sx of [-1, 1]) ks.box('steel', .04, H0, .04, sx * .8, 2.9 + H0 / 2, 0); box.add(ks.build()); }
    const shadow = new THREE.Mesh(this.fabShadowGeo ??= new THREE.CircleGeometry(1, 28).rotateX(-Math.PI / 2), m.shadow.clone()); shadow.position.set(o.x, .055, wz); shadow.scale.set(1.3, 1, 1.6); node.add(shadow);
    box.position.set(o.x, H0, wz); box.visible = false;
    Object.assign(rt, {box, shadow, dropT: -1, lzf: wz}); rt.boxes[0].top = -1; rt.boxes[0].halfZ = 1.35;
    rt.upd = function (rt, gz, dt) {
      const wz = rt.lzf + gz;
      if (rt.dropT < 0 && wz > -50) { rt.dropT = 0; rt.box.visible = true; }
      if (rt.dropT < 0) return;
      rt.dropT += dt; const t = rt.dropT, k = clamp01((t - .7) / .55), y = H0 * (1 - k * k);
      rt.box.position.y = y;
      rt.shadow.material.opacity = .12 + .38 * clamp01(t / 1.1); rt.shadow.scale.set(1.3 * (.5 + .5 * clamp01(t / 1.2)), 1, 1.6 * (.5 + .5 * clamp01(t / 1.2)));
      if (rt.warnMats) for (const mm of rt.warnMats) mm.emissiveIntensity = k < 1 ? .6 + .4 * Math.sin(this.time * 25) : .15;
      if (k >= 1 && !rt.down) { rt.down = true; rt.boxes[0].top = 2.6 * .94; this.puff(rt.data.x, .6, wz, 6, 1.3, .5); this.spark(rt.data.x, .3, wz, 12); if (wz > -40) this.shake = Math.max(this.shake, .35); }
    };
  };
  // W：吊車上甩下來的燈架
  P.ob_port_W = function (rt, node, o, z0) {
    this.buildLamp(rt, node, o, z0);
    const m = this.portMats(), L = rt.L, k = new Kit(m);
    rt.swing.traverse(n => n.geometry?.dispose()); rt.swing.clear();
    k.box('crane', L, .3, .4, L / 2, -.12, 0); k.box('lamp', L - .4, .06, .3, L / 2, -.3, 0); k.box('steel', .12, .12, .4, .06, 0, 0);
    rt.swing.add(k.build());
    rt.glow = this.sprite(rt.swing, this.glowMat.white, L / 2, -.4, 0, 3);
  };
  // Q：被風吹倒的移動式照明塔（拖車底座留在路邊，燈桿倒進最外側跑道）
  P.portLightFall = function (rt, node, o, z0) {
    const m = this.portMats(), sx = o.sx, wz = o.z + z0, pivot = new THREE.Group(), k = new Kit(m);
    const base = new Kit(m); base.box('yellow', 1.2, .8, 2.4, sx * 4.9, .6, wz); for (const dz of [-.8, .8]) base.cyl('rubber', .3, .25, sx * 4.9, .3, wz + dz, 0, 0, Math.PI / 2, 10); node.add(base.build());
    pivot.position.set(sx * 4.2, .9, wz); node.add(pivot);
    k.box('steel', .2, 3.0, .2, 0, 1.5, 0); k.box('dark', .5, .4, 2.2, 0, 3.0, 0); k.box('lamp', .04, .3, 2.0, -sx * .27, 3.0, 0);
    pivot.add(k.build());
    const glow = this.sprite(pivot, this.glowMat.white, -sx * .4, 3.0, 0, 3);
    rt.pivot = pivot; rt.loose = [];
    rt.beacon = this.sprite(node, this.glowMat.red, sx * 4.9, 1.3, wz + 1.2, 0);
    rt.boxes.push({x: sx * 3.1, z: wz, halfX: 1.05, halfZ: 1.25, bottom: 0, top: -1, walk: true});
    rt.fallTop = .9; rt.glowNode = glow;
  };
  // T（堆場的平台）：一列貨櫃（上面可以跑）＋鋼梯
  P.ob_port_T = function (rt, node, o, z0) {
    const M = o.mezz, L = M.len, H = MEZZ.h, k = this.portKit(), x = o.x, zf = M.zFront + z0, list = [];
    for (let z = 0; z > -L + .5; z -= 6.1) { const len = Math.min(6.06, L + z); list.push({c: Math.abs(Math.round((z + o.z) * 3)) % 6, x, y: 0, z: zf + z - len / 2, len}); }
    this.portBoxes(k, list);
    if (M.stairs > 0) {
      const n = 9, rise = H / n, run = M.stairs / n;
      for (let i = 0; i < n; i++) { const zz = zf + M.stairs - (i + .5) * run, y = (i + 1) * rise; k.box('steel', 2.1, .06, run + .02, x, y - .03, zz); k.box('yellow', 2.1, .04, .06, x, y, zz + run / 2 - .03); }
      const ang = Math.atan2(H, M.stairs), len = Math.hypot(H, M.stairs);
      for (const sx of [-1, 1]) k.box('steel', .1, .3, len, x + sx * 1.05, H / 2 - .1, zf + M.stairs / 2, ang);
    }
    node.add(k.build());
  };
  // M（堆場）：迎面開來的跨載機（四條腿夾著一個貨櫃）
  P.ob_port_M = function (rt, node, o, z0) {
    const m = this.portMats(), k = this.portKit(), f = new THREE.Group();
    for (const sx of [-1, 1]) for (const dz of [-1.6, 1.6]) { k.box('yellow', .25, 4.2, .25, sx * 1.4, 2.4, dz); k.cyl('rubber', .45, .35, sx * 1.4, .45, dz, 0, 0, Math.PI / 2, 12); }
    for (const sx of [-1, 1]) k.box('yellow', .3, .4, 3.6, sx * 1.4, 4.6, 0); k.box('yellow', 3.1, .4, .4, 0, 4.6, 1.6); k.box('dark', .9, .9, .9, 1.0, 5.2, 1.6);
    this.portBoxes(k, [{c: 1, x: 0, y: .3, z: 0, len: 3.2}]);
    f.add(k.build());
    rt.beacon = this.sprite(f, this.glowMat.amber, 0, 5.1, 1.6, 1.4);
    this.sprite(f, this.glowMat.white, -1.4, 1.2, 1.9, 1.3); this.sprite(f, this.glowMat.white, 1.4, 1.2, 1.9, 1.3);
    node.add(f);
    rt.fork = f; rt.zStart = o.fork.span[1] + z0 - 6; rt.zStop = o.fork.span[0] + z0 - 2; rt.fz = rt.zStart; rt.started = false;
    f.position.set(o.x, 0, rt.fz);
    rt.dyn.push({box: {x: o.x, z: rt.fz, halfX: .8, halfZ: 1.8, bottom: 0, top: 2.8}});
  };

  // B：開場時砸下來的貨櫃（開場動畫裡從空中掉下來，之後一直留在中間跑道上）
  P.ob_port_B = function (rt, node, o, z0) {
    const k = this.portKit(); this.portBoxes(k, [{c: 0, x: 0, y: 0, z: 0, len: 6.06}]); const b = k.build(); b.position.set(o.x, this.mode === 'intro' || this.mode === 'home' ? 26 : 0, o.z + z0); node.add(b);
    this.introBox = b; rt.upd = () => {};
  };
  // ---------- 追兵：暴潮 ----------
  // 身後的海水漫過碼頭：一道深色的水牆、白色浪花、飛起來的水花
  P.portChase = function (dt, front, intensity) {
    const m = this.portMats();
    const S = this.surge ??= (() => {
      const g = new THREE.Group(), wall = new THREE.Mesh(new THREE.BoxGeometry(40, 1, 6), m.water), cap = new THREE.Mesh(new THREE.BoxGeometry(40, .6, 1.2), m.foam);
      g.add(wall, cap); this.fx.add(g); return {g, wall, cap};
    })();
    S.g.visible = true;
    const h = 2.6 + Math.sin(this.time * 1.7) * .4 + intensity * 1.4;
    S.wall.scale.y = h; S.wall.position.set(0, h / 2 - .3, front + 3.5); S.cap.position.set(0, h - .2, front + .6 + Math.sin(this.time * 3) * .2);
    if (Math.random() < dt * (6 + intensity * 12)) this.puff((Math.random() - .5) * 16, h * (.6 + Math.random() * .5), front + Math.random() * 2, 3 + Math.random() * 3, 1.2, .5);
  };
  P.resetPort = function () {
    if (this.surge) this.surge.g.visible = false;
    if (this.weather) this.weather.lines.visible = false;
    this.portFlags = null; this.camRoll = 0; this.portRoll = null; this.uplink = null; this.introBox = null;
  };
}

// ---------- 開場：FORGE-7 的預測（第 5 章魔王的預告） ----------
// 暴雨中所有岸橋的探照燈同時打在主角身上，畫面上出現 FORGE-7 對他下一步的預測機率；
// 它猜他會往左（0.71），一個貨櫃就砸在左邊的跑道上。主角往右閃開、轉身就跑。
export const PORT_INTRO = 6.2;
export const PORT_INTRO_HOOKS = {
  introLen: PORT_INTRO,
  stepIntro(dt, out) {
    const t = this.modeT, F = this.introFlags;
    this.animateAll(dt); this.updateFx(dt, 0, false); this.updateSparkOnly(dt); this.portWeather(dt, out);
    // 三條跑道（左、中、右）的預測機率：一開始平均，接著猜他會往中間那條（他左手邊）
    const k = clamp01((t - 1.0) / 1.0), p = [.33 - .22 * k, .34 + .37 * k, .33 - .15 * k];
    this.introHud = t > .6 && t < 3.6 ? {kind: 'predict', probs: p, label: t < 2.0 ? 'FORGE-7 在猜你下一步會跑去哪一條' : `FORGE-7 猜：中間（${Math.round(p[1] * 100)}%）`, alert: t >= 2.0} : null;
    if (t > .5 && !F.spots) { F.spots = true; F.spotList = [[-8, 16], [9, 12], [-6, -14], [8, -18]].map(([x, z]) => this.sprite(this.fx, this.glowMat.white, x, 14, PLAYER_Z + z, 9)); }
    if (F.spotList) for (const s of F.spotList) s.scale.setScalar(8 + Math.sin(this.time * 9 + s.position.x) * .6);
    // 2.4 秒：一個貨櫃砸在中間跑道（它猜的那條），之後就留在那裡
    const B = this.introBox;
    if (B) { const k = clamp01((t - 2.4) / .5); B.position.y = 26 * (1 - k * k); if (k >= 1 && !F.thud) { F.thud = true; this.shake = .7; out.flash = true; this.puff(0, .8, PLAYER_Z - 5.6, 8, 1.4, .55); this.spark(0, .4, PLAYER_Z - 3, 16); } }
    if (t > 2.95 && !F.startled) { F.startled = true; out.anim = 'jump'; }
    if (t > 3.9 && !F.turned) { F.turned = true; out.anim = 'run'; this.alarmOn = true; }
    if (t >= PORT_INTRO) {
      for (const s of F.spotList ?? []) s.parent?.remove(s);
 if (this.introBox) this.introBox.position.y = 0;
      this.introHud = null; this.mode = 'run'; this.modeT = 0; out.anim = 'run';
    }
  },
  introCam(px, runCam, pos, look) {
    const t = this.modeT, by = this.baseY;
    if (t < 2.0) { const k = t / 2; pos.set(START_X + 2.6 - k * 1.2, by + 9 - k * 3.5, PLAYER_Z + 5 - k * 6); look.set(START_X, by + 1.2, PLAYER_Z); return {pos, look, rate: 20, fov: 48}; }   // 從高處往下看（鏡頭留在兩排貨櫃之間，不會穿進貨櫃裡）
    if (t < 4.4) { pos.set(START_X + 1.2, by + 1.9, PLAYER_Z - 6); look.set(START_X - 1, by + 1.6, PLAYER_Z + 2); return {pos, look, rate: t < 2.1 ? 20 : 5, fov: 46}; }
    const k = ease(clamp01((t - 4.4) / 1.6));
    runCam(START_X, 0);
    const rate = this.swingCam(new THREE.Vector3(START_X + .5, by + 1.2, PLAYER_Z), pos, look, k);
    return {pos, look, rate, fov: 46 - 12 * k};
  },
  introPose(root, model) {
    const t = this.modeT;
    // 面向鏡頭（-z）站在雨裡 → 貨櫃砸下來，往右跳開、回頭看 → 轉身往前跑
    root.rotation.set(0, Math.PI, 0); root.position.set(START_X + .5 * ease(clamp01((t - 2.95) / .3)), this.baseY, PLAYER_Z);
    model.position.y = .08 + (t > 2.95 && t < 3.45 ? Math.sin((t - 2.95) / .5 * Math.PI) * .7 : 0);
  },
};
