// 第 3 章後半：設備升降平台 → 天花板夾層（層流罩上方的格柵走道）
// 升降平台：無塵室走道盡頭是一座搬機台用的剪刀式升降平台。跑上去後護欄關上，平台往上升 14 m，
//   穿過天花板的開口；鏡頭繞到外面，看得到整個無塵室在腳下變小。
// 天花板夾層：三條格柵走道懸在一格格層流罩（FFU）上方，往下看得到亮著的無塵室；有些走道缺了一段格柵（要跳過去）。
import * as THREE from 'three';
import {Kit} from './props.js';
import {SEG, LANE, LEVEL_LEN, LAST_SEG, PIPE_AT, ZONE_Y, ROW} from './level-gen.js';

const PLAYER_Z = 1, CEIL = 10.8, DECK = {w: 9.4, z0: .5, z1: 13.5};
const clamp01 = k => Math.min(1, Math.max(0, k));
const ease = k => k * k * (3 - 2 * k);
const rng = seed => () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const std = o => new THREE.MeshStandardMaterial({roughness: .6, ...o});
const LIFT = {close: .9, rise0: 1.4, rise1: 6.2, open: 6.5, go: 7.1};

export function installFab2(P) {
  P.fab2Mats = function () {
    if (this._f2m) return this._f2m;
    const m = this.fabMats();
    return this._f2m = {
      ...m, grating: this.pm.grating, frame: std({color: 0x3d4553, metalness: .5, roughness: .45}), rail: std({color: 0xf2c230, roughness: .5}),
      ffuTop: std({color: 0xd9dee4, roughness: .55}), fan: std({color: 0x4a515c, roughness: .5, metalness: .4}), duct: std({color: 0xb8c0c9, metalness: .6, roughness: .35}),
      deck: std({color: 0x2c313a, roughness: .9}), roofSteel: std({color: 0x30353f, metalness: .4, roughness: .6}), wood: std({color: 0xb58a55, roughness: .85}),
      filter: std({color: 0xf4f6f8, roughness: .7}), glowUp: new THREE.MeshBasicMaterial({color: 0xf6fbff, transparent: true, opacity: .55, blending: THREE.AdditiveBlending, depthWrite: false}),
      floorBelow: new THREE.MeshBasicMaterial({color: 0xdfe6ee}), toolBelow: new THREE.MeshBasicMaterial({color: 0xbfc8d2}), lightBelow: new THREE.MeshBasicMaterial({color: 0xffffff}),
    };
  };
  // 這一段裡缺了格柵的地方（G）：那一格不鋪走道
  const holesOf = sg => new Set(sg.obstacles.filter(o => o.kind === 'G').map(o => `${o.lane}:${Math.round((o.z + sg.d0) / ROW * 2)}`));
  P.fabCeilingShell = function (g, sg, z0, anim) {
    const m = this.fab2Mats(), k = new Kit(m), R = rng(sg.i * 9311 + 7), zc = -SEG / 2, holes = holesOf(sg), roof = 8.6;
    // 三條格柵走道（每一列一片，缺格柵的地方留空）、走道下的鋼樑、外側欄杆
    for (let r = 0; r < 10; r++) {
      const z = -(r * ROW + ROW / 2);
      for (const l of [-1, 0, 1]) if (!holes.has(`${l}:${Math.round(z / ROW * 2)}`)) k.box('grating', 2.3, .1, ROW, l * LANE, -.05, z);
    }
    for (const x of [-3.75, -1.25, 1.25, 3.75]) k.box('frame', .14, .3, SEG, x, -.25, zc);
    for (let z = -1.25; z > -SEG; z -= 5) k.box('frame', 8, .2, .14, 0, -.42, z);
    for (const sx of [-1, 1]) { k.box('rail', .06, .06, SEG, sx * 3.95, 1.1, zc); k.box('rail', .05, .05, SEG, sx * 3.95, .55, zc); for (let z = -.6; z > -SEG; z -= 2.5) k.box('rail', .05, 1.1, .05, sx * 3.95, .55, z); }
    // 下面：一格格層流罩（有些拆下來維修，往下可以看到 14 m 下的無塵室）
    for (let x = -16.2; x <= 16.3; x += 1.35) for (let z = -.68; z > -SEG + .66; z -= 1.35) {   // 最後一格不能超出這一段（會跟下一段的第一格疊在一起閃）
      if (R() < .12 || (Math.abs(x) < 4.2 && R() < .25)) { if (R() < .5) k.box('glowUp', 1.1, .02, 1.1, x, -2.4, z); continue; }
      k.box('ffuTop', 1.25, .5, 1.25, x, -2.7, z); if (R() < .5) k.cyl('fan', .32, .08, x, -2.42, z, 0, 0, 0, 10);
    }
    // 14 m 下的無塵室（簡化：亮白的地板、一排排機台、燈）
    k.box('floorBelow', 40, .1, SEG, 0, -ZONE_Y, zc);
    for (const sx of [-1, 1]) for (let z = -3; z > -SEG; z -= 6) k.box('toolBelow', 4.4, 2.6, 4.6, sx * 8.4, -ZONE_Y + 1.3, z);
    // 上面：屋頂鋼構、回風風管、照明
    k.box('roofSteel', 40, .3, SEG, 0, roof + .15, zc);
    for (let z = -3; z > -SEG; z -= 6.25) k.box('frame', 36, .5, .3, 0, roof - .25, z);
    for (const sx of [-1, 1]) { k.add('duct', new THREE.CylinderGeometry(1.1, 1.1, SEG, 16), sx * 8.5, 6.2, zc, Math.PI / 2, 0, 0); k.box('duct', .5, .5, SEG, sx * 5.6, 7.6, zc); }
    // 兩側：排風扇機組和管道間
    for (const sx of [-1, 1]) for (let z = -6; z > -SEG; z -= 12.5) {
      k.box('frame', 3.4, 4.2, 3.4, sx * 13, 0, z); k.add('fan', new THREE.CylinderGeometry(1.4, 1.4, .3, 20), sx * 11.25, .2, z, 0, 0, Math.PI / 2);
      k.box('duct', 1.4, 6.6, 1.4, sx * 15.5, roof / 2 - 1.1, z + 4);
    }
    g.add(k.build(false));
    for (const z of [-4, -16.5]) for (const x of [-4, 4]) this.sprite(g, this.glowMat.cyan, x, roof - .4, z, 2.6);
    // 從維修口往上透出的光
    for (let i = 0; i < 2; i++) this.sprite(g, this.glowMat.white, (R() < .5 ? -1 : 1) * (5 + R() * 9), -2.2, -R() * SEG, 3);
    if (sg.i === LAST_SEG) this.fabNodeWall(g, -(LEVEL_LEN - sg.d0) + .2);
  };

  // ---------- 夾層的道具 ----------
  // G：缺了一段格柵（走道上留一個洞，邊緣有紅白警示，斷掉的格柵垂在下面）
  P.ob_fab2_G = function (rt, node, o, z0) {
    const m = this.fab2Mats(), k = new Kit(m), x = o.x, z = o.z + z0;
    for (const sz of [-1, 1]) k.box('hazard', 2.3, .04, .14, x, .02, z + sz * 1.2);
    k.box('grating', 2.1, .08, 1.2, x - .2, -1.0, z + .55, -1.1, 0, .15);   // 斷掉、往下垂的那片格柵
    node.add(k.build());
    rt.upd = () => {};
  };
  // c：一箱新的層流罩濾網（木箱裝著白色濾網）
  P.ob_fab2_c = function (rt, node, o, z0) {
    const m = this.fab2Mats(), k = new Kit(m), x = o.x, z = o.z + z0;
    k.box('wood', 1.9, .12, 2.1, x, .06, z);
    for (const dz of [-.55, 0, .55]) { k.box('filter', 1.7, .9, .4, x, .58, z + dz); k.box('grey', 1.72, .06, .42, x, 1.05, z + dz); }
    for (const sx of [-1, 1]) k.box('wood', .08, 1.0, 2.1, x + sx * .92, .55, z);
    node.add(k.build());
  };
  // S：移動式工作梯（鋁合金鷹架，上面放著工具），撞到會整座往前倒
  P.ob_fab2_S = function (rt, node, o, z0) {
    const m = this.fab2Mats(), piece = new THREE.Group(), k = new Kit(m);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) { k.box('steel', .08, 2.2, .08, sx * .9, 1.1, sz * .5); k.cyl('rubber', .07, .06, sx * .9, .07, sz * .5, 0, 0, Math.PI / 2); }
    for (const y of [.5, 1.1, 1.7]) for (const sz of [-1, 1]) k.box('steel', 1.84, .05, .05, 0, y, sz * .5);
    for (let y = .3; y < 2.1; y += .3) k.box('steel', .05, .04, 1.0, -.9, y, 0);
    k.box('grating', 1.8, .06, 1.0, 0, 2.1, 0); k.box('rail', 1.84, .06, .06, 0, 2.2, .5);
    k.box('blue', .5, .3, .4, .4, 2.28, -.1); k.box('yellow', .3, .2, .3, -.3, 2.24, .1);
    piece.add(k.build()); piece.position.set(o.x, 0, o.z + z0); node.add(piece);
    rt.solids = [piece]; rt.tip = {depth: 1.1, height: 2.3};
  };
  // F：從屋頂掉下來的一截風管（地上先出現紅框）
  P.ob_fab2_F = function (rt, node, o, z0) {
    for (const p of o.parts) if (p.warn) { /* 警示框在 buildObstacle 裡已經放好 */ }
    const m = this.fab2Mats(), chunk = new THREE.Group(), k = new Kit(m);
    k.add('duct', new THREE.CylinderGeometry(.9, .9, 2.3, 16), 0, .9, 0, 0, 0, Math.PI / 2); k.box('frame', 2.4, .12, .4, 0, .1, .6, .1, .2, 0); k.box('frame', .1, 1.8, .1, .8, 1.4, -.4, .4, 0, .3);
    chunk.add(k.build()); node.add(chunk);
    chunk.position.set(o.x, 30, o.z + z0); chunk.visible = false;
    Object.assign(rt, {chunk, fallT: -1}); rt.boxes[0].top = -1;
  };
  // W：甩下來的電纜架
  P.ob_fab2_W = function (rt, node, o, z0) {
    this.buildLamp(rt, node, o, z0);
    const m = this.fab2Mats(), L = rt.L, k = new Kit(m);
    rt.swing.traverse(n => n.geometry?.dispose()); rt.swing.clear();
    k.box('rail', L, .1, .6, L / 2, -.1, 0); k.box('frame', L - .1, .2, .4, L / 2, -.02, 0); k.box('steel', .12, .12, .6, .06, 0, 0);
    rt.swing.add(k.build());
    rt.glow = this.sprite(rt.swing, this.glowMat.amber, L - .1, -.2, 0, .8);
  };

  // ---------- 升降平台 ----------
  P.fabLiftRig = function () {
    const m = this.fab2Mats(), group = new THREE.Group(), Y = ZONE_Y; this.runRoot.add(group);
    const k = new Kit(m), hw = DECK.w / 2, zc = (DECK.z0 + DECK.z1) / 2, L = DECK.z1 - DECK.z0;
    // 無塵室那一層的盡頭牆（中間是升降平台的位置）、夾層那一層的平台口
    k.box('panel', 36, CEIL, .4, 0, CEIL / 2, -.2);   // 無塵室走道的盡頭（整面牆，平台是往上走）
    k.box('hazard', 10.2, .3, .44, 0, 4.5, -.2); for (const sx of [-1, 1]) k.box('hazard', .3, 4.5, .44, sx * 5.05, 2.25, -.2);
    // 平台四周的黃黑框（地上）與兩側的導軌塔
    k.box('frame', DECK.w + 1, .3, L + 1, 0, -1.55, zc); for (const sx of [-1, 1]) k.box('frame', .3, 1.4, L + 1, sx * (hw + .55), -.7, zc); k.box('frame', DECK.w + 1, 1.4, .3, 0, -.7, DECK.z1 + .5);   // 平台底下的基坑
    for (const sx of [-1, 1]) { k.box('hazard', .3, .03, L, sx * (hw + .15), .015, zc); k.box('frame', .4, Y + 1.5, .4, sx * (hw + .5), (Y + 1.5) / 2, DECK.z0 + .5); k.box('frame', .4, Y + 1.5, .4, sx * (hw + .5), (Y + 1.5) / 2, DECK.z1 - .5); }
    // 夾層那一層：平台口四周的格柵（平台升上來後接到走道）
    for (const sx of [-1, 1]) k.box('grating', 4, .1, L + 2, sx * (hw + 2), Y - .05, zc);
    k.box('grating', 9.4, .1, 2, 0, Y - .05, DECK.z1 + 1); k.box('roofSteel', 30, .3, L + 6, 0, Y + 8.75, zc);
    group.add(k.build(false));
    // 平台：格柵台面、黃色欄杆、前後的閘門
    const deck = new THREE.Group(); group.add(deck);
    const kd = new Kit(m);
    kd.box('grating', DECK.w, .2, L, 0, -.1, zc); kd.box('rail', DECK.w + .1, .12, .1, 0, -.1, DECK.z0); kd.box('rail', DECK.w + .1, .12, .1, 0, -.1, DECK.z1);
    for (const sx of [-1, 1]) { kd.box('rail', .06, .06, L, sx * hw, 1.1, zc); kd.box('rail', .05, .05, L, sx * hw, .55, zc); for (let z = DECK.z0; z <= DECK.z1; z += 1.3) kd.box('rail', .06, 1.1, .06, sx * hw, .55, z); }
    deck.add(kd.build());
    const gate = z => { const kg = new Kit(m); kg.box('rail', DECK.w - .2, .08, .08, 0, 1.1, 0); kg.box('rail', DECK.w - .2, .06, .06, 0, .55, 0); for (let x = -4.4; x <= 4.4; x += 1.1) kg.box('rail', .05, 1.1, .05, x, .55, 0); const n = kg.build(); n.position.z = z; deck.add(n); return n; };
    const front = gate(DECK.z0), back = gate(DECK.z1); back.position.y = -1.3;   // 後閘門一開始收在台面下
    const beacons = [-1, 1].map(sx => this.sprite(deck, this.glowMat.amber, sx * hw, 1.4, DECK.z1, 1.2));
    // 剪刀臂：每側四節交叉的桿子，平台升高時跟著撐開
    const bars = [];
    for (const sx of [-1, 1]) for (let i = 0; i < 4; i++) for (const s of [-1, 1]) { const b = new THREE.Mesh(this.geo.box, m.frame); b.castShadow = true; group.add(b); bars.push({b, sx, i, s}); }
    return {group, deck, front, back, beacons, bars};
  };
  P.fabLiftPose = function (h) {
    const R = this.rig, L = DECK.z1 - DECK.z0, zc = (DECK.z0 + DECK.z1) / 2;
    R.deck.position.y = h;
    const seg = Math.max(.05, h / 4), len = Math.hypot(L - 1, seg), ang = Math.atan2(seg, L - 1);
    for (const {b, sx, i, s} of R.bars) { b.scale.set(.18, .18, len); b.position.set(sx * (DECK.w / 2 - .3), seg * (i + .5) - .1, zc); b.rotation.set(s * ang, 0, 0); b.visible = h > .3; }
  };
}

export const FAB2_HOOKS = {
  rideAt() { return PIPE_AT - 7; },
  buildRig() { const r = this.fabLiftRig(); return r; },
  startRide(out) { out.anim = 'run'; this.ride.speed0 = this.speed; },
  stepRide(dt, px, out) {
    const R = this.ride, t = this.modeT, F = R.flags, rig = this.rig; if (!rig) return;
    this.speed = Math.max(0, R.speed0 * (1 - t / .7)); if (t < .7) this.distance = Math.min(PIPE_AT - 7, this.distance + this.speed * dt);
    if (t > .6 && !F.idle) { F.idle = true; out.anim = 'idle'; }
    rig.back.position.y = -1.3 + 1.3 * ease(clamp01((t - .3) / (LIFT.close - .3)));
    if (t > 1.0 && !F.up) { F.up = true; this.shake = .2; }
    const k = clamp01((t - LIFT.rise0) / (LIFT.rise1 - LIFT.rise0)), h = ZONE_Y * ease(k);
    this.fabLiftPose(h); this.baseY = h;
    rig.beacons.forEach(b => b.scale.setScalar(k > 0 && k < 1 && (this.time * 3) % 1 < .5 ? 1.6 : .4));
    if (k > 0 && k < 1) this.shake = Math.max(this.shake, .04);
    if (k >= 1 && !F.top) { F.top = true; this.shake = .3; this.puff(0, .3, PLAYER_Z - 5, 4, 1, .3); }
    if (t > LIFT.open) rig.front.position.y = -1.3 * ease(clamp01((t - LIFT.open) / .5));
    if (t > LIFT.go - .3 && !F.go) { F.go = true; out.anim = 'run'; out.tip = '走道有缺口，要跳過去'; }
    this.animateAll(dt); this.updateFx(dt, 0, false); this.updateSparkOnly(dt);
    if (t > LIFT.go) this.endRide(out);
  },
  rideCam(px, runCam, pos, look) {
    // 鏡頭繞到平台外側：看著主角往上升，無塵室在腳下變小；到頂後回到身後
    const by = this.baseY, t = this.modeT;
    if (t < 1.1 || t > LIFT.go - .5) { runCam(px, 0); return {pos, look, rate: 4}; }
    // 前半：鏡頭留在無塵室地上，從平台後面往上看它升起來（看得到剪刀臂撐開）
    // 後半：直接切到天花板上面的夾層，看著平台冒出來（不會讓鏡頭慢慢穿過天花板）
    const k = clamp01((this.baseY) / ZONE_Y);
    if (k < .35) { pos.set(3.0, 1.6, PLAYER_Z + 9.5); look.set(px * .4, by + 1.4, PLAYER_Z - 1); return {pos, look, rate: 40, fov: 58}; }
    pos.set(-3.2, ZONE_Y + 3.6, PLAYER_Z + 8.5); look.set(px * .5, by + 1, PLAYER_Z - 3);
    return {pos, look, rate: 40, fov: 54};
  },
  ridePose(root, model, px) {
    root.rotation.set(0, this.modeT > 1.1 && this.modeT < LIFT.go - .4 ? Math.PI * .85 : Math.PI, 0); root.position.set(px, this.baseY, PLAYER_Z);
  },
};
