// 第 5 章：FORGE-7 的腦袋裡（潛在空間）＋魔王戰
// 場景：三條發光的資料跑道懸在黑暗的空間裡，每 25 m 穿過一圈「神經網路的一層」（一圈節點，和上一層用連線接起來，訊號沿著連線跑），
//   下面很深的地方還有一層層的節點，四周飄著一團團彩色的資料點（像 t-SNE 圖），前方遠處是 FORGE-7 的核心。
// 魔王戰（真的在做線上學習）：
//   FORGE-7 用一個很小的「下一步預測模型」學你：每次攻擊時，看「你現在在哪一條」和「上一次你閃到哪一條」，
//   數一數過去在同樣情況下你最後跑去哪一條（次數表，加 1 平滑），算出三條跑道的機率，攻擊機率最高的那條。
//   你越有規律，它的機率越集中、越有把握，給你的警告時間也越短。每猜錯一次它就掉一格，猜錯 15 次就當機。
//   剩 5 格以後，它一次打機率最高的兩條：要去它覺得最不可能的那一條（長條最矮的）。
import * as THREE from 'three';
import {Kit} from './props.js';
import {SEG, LANE, ROW, LEVEL_LEN, LETTERS} from './level-gen.js';
import {audio, now, kick, snare, hat, bass, chime, buzz, zap} from './audio.js';

const PLAYER_Z = 1, START_X = 2.5, CORE = new THREE.Vector3(0, 8.5, PLAYER_Z - 84), STAGE_Y = 400;
export const P1_NEED = 5;   // 第一條命：要讓它猜錯幾次
const clamp01 = k => Math.min(1, Math.max(0, k));
const ease = k => k * k * (3 - 2 * k);
const rng = seed => () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const add = (o = {}) => new THREE.MeshBasicMaterial({transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, ...o});
const tmpM = new THREE.Matrix4(), tmpQ = new THREE.Quaternion(), tmpV = new THREE.Vector3(), tmpS = new THREE.Vector3(), tmpC = new THREE.Color();
export const CORE_INTRO = 15.5, CORE_FIN = 18.5;
// 場景分三層，一條命一層：輸入層 → 隱藏層 → 輸出層。少一條命時才決定下一層從哪裡開始（LAY[i] 是第 i 層的起點）
const LAY = [0, Infinity, Infinity];
const layerOf = d => d >= LAY[2] ? 2 : d >= LAY[1] ? 1 : 0;

export function installCore(P) {
  P.coreMats = function () {
    if (this._com) return this._com;
    const grid = (() => { const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d'); g.fillStyle = '#070c1d'; g.fillRect(0, 0, 128, 128); g.strokeStyle = '#173a6a'; g.lineWidth = 3; for (let i = 0; i <= 128; i += 64) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i, 128); g.stroke(); g.beginPath(); g.moveTo(0, i); g.lineTo(128, i); g.stroke(); } const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(1 / 1.25, 1 / 1.25); return t; })();
    return this._com = {
      lane: new THREE.MeshStandardMaterial({map: grid, emissive: 0xffffff, emissiveMap: grid, emissiveIntensity: .55, roughness: .45, metalness: .3}),
      edge: new THREE.MeshBasicMaterial({color: 0x48c8e8}), edgeHot: new THREE.MeshBasicMaterial({color: 0xc86cff}), gate: new THREE.MeshBasicMaterial({color: 0x2c6c9c}),
      node: new THREE.MeshBasicMaterial({color: 0x8fdcf0}), nodeDim: new THREE.MeshBasicMaterial({color: 0x2a4f9a}),
      link: add({color: 0x3ee6ff, opacity: .12}), linkNeg: add({color: 0xc86cff, opacity: .1}), ring: add({color: 0x5ff2ff, opacity: .2}),
      cube: new THREE.MeshStandardMaterial({color: 0x1a0f2e, emissive: 0xff5cf0, emissiveIntensity: .7, roughness: .3, transparent: true, opacity: .85}),
      cubeEdge: new THREE.LineBasicMaterial({color: 0xff9cf5}), pillar: new THREE.MeshStandardMaterial({color: 0x0b2540, emissive: 0x3ee6ff, emissiveIntensity: .55, roughness: .2, transparent: true, opacity: .8}),
      pillarEdge: new THREE.LineBasicMaterial({color: 0x9ff6ff}), points: new THREE.PointsMaterial({size: 1.2, sizeAttenuation: true, vertexColors: true, transparent: true, opacity: .5, depthWrite: false, blending: THREE.AdditiveBlending}),
      laneB: (() => { const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d'); g.fillStyle = '#0d0820'; g.fillRect(0, 0, 128, 128); g.strokeStyle = '#4b2f8a'; g.lineWidth = 3; for (let y = 0; y < 3; y++) for (let x = 0; x < 3; x++) { const cx = x * 64 + (y % 2) * 32, cy = y * 56; g.beginPath(); for (let k = 0; k < 6; k++) { const a = k / 6 * Math.PI * 2 + Math.PI / 6; g.lineTo(cx + Math.cos(a) * 30, cy + Math.sin(a) * 30); } g.closePath(); g.stroke(); } const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(1 / 1.6, 1 / 1.6); return new THREE.MeshStandardMaterial({map: t, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: .6, roughness: .3, metalness: .3}); })(),
      laneC: (() => { const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d'); g.fillStyle = '#1a0e06'; g.fillRect(0, 0, 128, 128); g.strokeStyle = '#7a4a18'; g.lineWidth = 3; g.beginPath(); g.moveTo(0, 64); g.lineTo(40, 64); g.lineTo(64, 40); g.lineTo(64, 0); g.moveTo(128, 64); g.lineTo(88, 64); g.lineTo(64, 88); g.lineTo(64, 128); g.stroke(); g.fillStyle = '#c8822a'; for (const [x, y] of [[40, 64], [88, 64], [64, 40], [64, 88]]) g.fillRect(x - 3, y - 3, 6, 6); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(1 / 2.3, 1 / 2.3); return new THREE.MeshStandardMaterial({map: t, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: .6, roughness: .35, metalness: .4}); })(),
      edgeB: new THREE.MeshBasicMaterial({color: 0xa47cff}), edgeC: new THREE.MeshBasicMaterial({color: 0xffb45a}),
      cubeB: new THREE.MeshStandardMaterial({color: 0x150a2e, emissive: 0x8a5cff, emissiveIntensity: .7, roughness: .3, transparent: true, opacity: .85}),
      cubeC: new THREE.MeshStandardMaterial({color: 0x2a1206, emissive: 0xff8a3a, emissiveIntensity: .7, roughness: .3, transparent: true, opacity: .85}),
      pillarB: new THREE.MeshStandardMaterial({color: 0x1a0b3a, emissive: 0xb88cff, emissiveIntensity: .5, roughness: .2, transparent: true, opacity: .8}),
      pillarC: new THREE.MeshStandardMaterial({color: 0x3a1e08, emissive: 0xffc46a, emissiveIntensity: .5, roughness: .2, transparent: true, opacity: .8}),
      neuron: add({color: 0x8a5cff, opacity: .22}), neuronCore: add({color: 0xd2b8ff, opacity: .28}), dendrite: add({color: 0xb88cff, opacity: .16}),
      mono: new THREE.MeshStandardMaterial({color: 0x0e0806, emissive: 0xff9a4a, emissiveIntensity: .04, roughness: .5, metalness: .5}), seam: new THREE.MeshBasicMaterial({color: 0xffb45a}),
      portal: add({color: 0xffffff, opacity: .55}),
      hole: new THREE.MeshBasicMaterial({color: 0x02030a}), holeRim: new THREE.MeshBasicMaterial({color: 0xff6a9a}),
      laser: add({color: 0xff5a8a, opacity: .9}), geyser: add({color: 0xff9a4a, opacity: .2, side: THREE.DoubleSide}), geyserCore: add({color: 0xffc890, opacity: .22, side: THREE.DoubleSide}),
    };
  };

  // ---------- 每一段：資料跑道、神經網路的一層 ----------
  P.coreShell = function (g, sg, z0, anim) {
    const m = this.coreMats(), k = new Kit(m), R = rng(sg.i * 5113 + 11), zc = -SEG / 2, L = layerOf(sg.d0 + SEG / 2), lk = ['lane', 'laneB', 'laneC'][L], ek = ['edge', 'edgeB', 'edgeC'][L];
    for (const l of [-1, 0, 1]) { k.box(lk, 2.3, .3, SEG, l * LANE, -.15, zc); for (const e of [-1.17, 1.17]) k.box(ek, .08, .05, SEG, l * LANE + e, .025, zc); }
    // 換層的地方：一個很大的光環門，上面寫著要進入哪一層
    for (const [i, d] of LAY.entries()) if (i > 0 && d >= sg.d0 && d < sg.d0 + SEG) {
      const z = -(d - sg.d0), ring = new THREE.Mesh(this.corePortalGeo ??= new THREE.TorusGeometry(9.5, .22, 8, 96), m.portal); ring.position.set(0, 3.4, z); g.add(ring);
      const c = document.createElement('canvas'); c.width = 1024; c.height = 128; const x = c.getContext('2d'); x.fillStyle = i === 1 ? '#d2b8ff' : '#ffd08a'; x.font = 'bold 64px "Segoe UI", sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(i === 1 ? 'HIDDEN LAYER · 隱藏層' : 'OUTPUT LAYER · 輸出層', 512, 66);
      const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; const lab = new THREE.Mesh(new THREE.PlaneGeometry(12, 1.5), new THREE.MeshBasicMaterial({map: t, transparent: true, depthWrite: false, fog: false})); lab.position.set(0, 14.2, z); lab.userData.ownGeo = true; g.add(lab);
    }
    if (L === 1) { this.coreNeurons(g, sg, R, k); return; }
    if (L === 2) { for (const sx of [-1, 1]) if (R() < .75) { const h = 18 + R() * 16, x = sx * (17 + R() * 9), z = -4 - R() * 17; k.box('mono', 2.6, h, 2.6, x, h / 2 - 9, z); k.box('seam', .1, h * .8, .1, x - sx * 1.32, h * .4 - 9, z + 1.32); } g.add(k.build(false)); this.corePoints(g, R); return; }   // 輸出層：兩旁遠處稀稀落落的高大石碑（不擋視線）
    for (let z = -6; z > -SEG; z -= 12.5) for (const l of [-1, 0, 1]) k.box('nodeDim', .05, 6 + R() * 8, .05, l * LANE + (R() - .5) * 1.6, -4 - R() * 6, z);   // 往下垂的資料線（少、暗）
    // 每 100 m 一座很大、很安靜的「層」的門框（只有細細的發光邊，給一點規模感）
    if (sg.i % 4 === 2) { const zg = -12.5, W = 34, H = 26; for (const sx of [-1, 1]) k.box('gate', .35, H, .35, sx * W / 2, H / 2 - 8, zg); k.box('gate', W, .35, .35, 0, H - 8, zg); k.box('gate', W * .7, .2, .2, 0, H - 9.5, zg); }
    g.add(k.build(false));
    // 神經網路的一層：一圈 18 個節點（半徑 8.5），和上一層的節點連線（隔一段才有一層，畫面不會太滿）
    if (sg.i % 2) { this.corePoints(g, R); return; }
    const N = 18, cy = 3.6, r = 8.5, zg = -12.5, nodes = [], prev = [];
    for (let i = 0; i < N; i++) { const a = i / N * Math.PI * 2 + sg.i * .2; nodes.push(new THREE.Vector3(Math.cos(a) * r, cy + Math.sin(a) * r, zg)); const a2 = i / N * Math.PI * 2 + (sg.i - 1) * .2; prev.push(new THREE.Vector3(Math.cos(a2) * r, cy + Math.sin(a2) * r, zg + SEG)); }
    const inst = new THREE.InstancedMesh(this.coreNodeGeo ??= new THREE.SphereGeometry(.3, 10, 8), m.node, N);
    nodes.forEach((p, i) => inst.setMatrixAt(i, tmpM.compose(p, tmpQ.identity(), tmpS.setScalar(.6)))); inst.frustumCulled = false; g.add(inst);
    const ring = new THREE.Mesh(this.coreRingGeo ??= new THREE.TorusGeometry(r, .05, 4, 72), m.ring); ring.position.set(0, cy, zg); g.add(ring);
    const pos = [], neg = [], edges = [];
    for (let i = 0; i < N; i++) for (let j = 0; j < 3; j++) { const q = prev[(i + Math.floor(R() * N)) % N], arr = R() < .7 ? pos : neg; arr.push(nodes[i].x, nodes[i].y, nodes[i].z, q.x, q.y, q.z); edges.push([nodes[i], q]); }
    for (const [arr, mat] of [[pos, m.link], [neg, m.linkNeg]]) { const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(arr, 3)); const ls = new THREE.LineSegments(geo, mat); ls.userData.ownGeo = true; ls.frustumCulled = false; g.add(ls); }
    // 訊號：沿著連線跑的亮點（前向傳播）
    for (let s = 0; s < 2; s++) { const e = edges[Math.floor(R() * edges.length)]; anim.push({type: 'fn', node: this.sprite(g, this.glowMat.cyan, 0, 0, 0, .6), e, ph: R(), fn: a => { const u = (this.time * .5 + a.ph) % 1; a.node.position.lerpVectors(a.e[1], a.e[0], u); }}); }
    this.corePoints(g, R);
  };
  // 隱藏層：兩旁有幾顆巨大的神經元，細細的樹突連到跑道邊（慢慢地一亮一暗）
  P.coreNeurons = function (g, sg, R, k) {
    const m = this.coreMats(); g.add(k.build(false));
    const lines = [];
    for (const sx of [-1, 1]) {
      const p = new THREE.Vector3(sx * (14 + R() * 8), 3 + R() * 9, -6 - R() * 13), r = 2 + R() * 2.2;
      const n = new THREE.Mesh(this.coreNeuronGeo ??= new THREE.SphereGeometry(1, 24, 16), m.neuron); n.position.copy(p); n.scale.setScalar(r); g.add(n);
      const c = new THREE.Mesh(this.coreNeuronGeo, m.neuronCore); c.position.copy(p); c.scale.setScalar(r * .35); g.add(c);
      for (let i = 0; i < 7; i++) { const q = new THREE.Vector3(sx * (3.9 + R() * 2), -R() * 2, -R() * SEG); lines.push(p.x, p.y, p.z, (p.x + q.x) / 2, p.y * .4 + R() * 3, (p.z + q.z) / 2, (p.x + q.x) / 2, p.y * .4 + R() * 3, (p.z + q.z) / 2, q.x, q.y, q.z); }
    }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(lines, 3));
    const ls = new THREE.LineSegments(geo, m.dendrite); ls.userData.ownGeo = true; ls.frustumCulled = false; g.add(ls);
    this.corePoints(g, R);
  };
  // 很深的下面：一層層暗暗的節點
  P.corePoints = function (g, R) {
    const m = this.coreMats(), pts = [], col = [];
    for (let i = 0; i < 40; i++) { pts.push((R() - .5) * 60, -14 - R() * 30, -R() * SEG); const c = tmpC.setHSL(.55 + R() * .3, .8, .45 + R() * .2); col.push(c.r, c.g, c.b); }
    const pg = new THREE.BufferGeometry(); pg.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3)); pg.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    const pp = new THREE.Points(pg, m.points); pp.userData.ownGeo = true; pp.frustumCulled = false; g.add(pp);
  };
  // c：矮的資料方塊（跳）  S：高的資料柱（換道）
  P.ob_core_c = function (rt, node, o, z0) {
    const m = this.coreMats(), b = new THREE.Mesh(this.geo.box, [m.cube, m.cubeB, m.cubeC][layerOf(-o.z)]); b.scale.set(1.9, 1.1, 2.1); b.position.set(o.x, .55, o.z + z0); node.add(b);
    const e = new THREE.LineSegments(this.coreCubeEdge ??= new THREE.EdgesGeometry(new THREE.BoxGeometry(1, 1, 1)), m.cubeEdge); e.scale.copy(b.scale); e.position.copy(b.position); node.add(e);
  };
  P.ob_core_S = function (rt, node, o, z0) {
    const m = this.coreMats(); rt.solids = [];
    for (let i = 0; i < 2; i++) { const p = new THREE.Group(); const b = new THREE.Mesh(this.geo.box, [m.pillar, m.pillarB, m.pillarC][layerOf(-o.z)]); b.scale.set(2.0, 1.12, 2.2); b.position.y = .56; p.add(b); const e = new THREE.LineSegments(this.coreCubeEdge ??= new THREE.EdgesGeometry(new THREE.BoxGeometry(1, 1, 1)), m.pillarEdge); e.scale.copy(b.scale); e.position.copy(b.position); p.add(e); p.position.set(o.x, i * 1.14, o.z + z0); node.add(p); rt.solids.push(p); }
  };

  // G：dropout（資料被丟掉）：跑道上一格地板靠近時往下掉，留下黑色的洞（跳過去）
  P.ob_core_G = function (rt, node, o, z0) {
    const m = this.coreMats(), wz = o.z + z0, k = new Kit(m);
    k.box('hole', 2.24, .02, 2.0, o.x, .004, wz);
    for (const e of [-1, 1]) { k.box('holeRim', 2.3, .04, .08, o.x, .03, wz + e * 1.04); k.box('holeRim', .08, .04, 2.16, o.x + e * 1.13, .03, wz); }
    node.add(k.build(false));
    const tile = new THREE.Mesh(this.geo.box, m.lane); tile.scale.set(2.2, .3, 1.96); tile.position.set(o.x, -.14, wz); node.add(tile);   // 還沒掉之前：跟跑道一樣的一格（比跑道高 1 cm，不會跟跑道同一平面）
    rt.upd = (rt, gz, dt) => {
      const z = rt.lz + gz;
      if (rt.dropT == null && z > -30) { rt.dropT = 0; this.spark(o.x, .2, z, 6, this.fx, .8); }
      if (rt.dropT == null) return;
      rt.dropT += dt; const t = rt.dropT;
      tile.position.y = -.14 - 4 * t * t; tile.rotation.x = t * 1.3; tile.rotation.z = t * .7; tile.visible = t < 1.6;
    };
  };
  // Z：權重連線變成的兩道雷射，橫跨三條跑道（跳過去）
  P.ob_core_Z = function (rt, node, o, z0) {
    const m = this.coreMats(), wz = o.z + z0, k = new Kit(m);
    for (const sx of [-1, 1]) { k.box('nodeDim', .3, 1.3, .3, sx * 4.25, .55, wz); k.box('edge', .34, .08, .34, sx * 4.25, 1.24, wz); }
    node.add(k.build(false));
    const beams = [.32, .68].map(y => { const b = new THREE.Mesh(this.geo.box, m.laser); b.scale.set(8.2, .05, .05); b.position.set(0, y, wz); node.add(b); return b; });
    rt.upd = () => { const f = .75 + .25 * Math.sin(this.time * 4 + wz); beams.forEach(b => { b.scale.y = b.scale.z = .045 + .02 * f; }); };
  };
  // J：梯度爆炸：跑道上的一圈先慢慢亮起來（1 秒），接著噴出一道光柱（換道）
  P.ob_core_J = function (rt, node, o, z0) {
    const m = this.coreMats(), wz = o.z + z0, k = new Kit(m);
    for (const e of [-1, 1]) { k.box('edgeHot', 1.9, .04, .1, o.x, .03, wz + e * .95); k.box('edgeHot', .1, .04, 1.9, o.x + e * .95, .03, wz); }
    node.add(k.build(false));
    const glow = this.sprite(node, this.glowMat.amber, o.x, .3, wz, 0);
    const col = new THREE.Mesh(this.coreGeyserGeo ??= new THREE.CylinderGeometry(.8, 1.0, 5, 24, 1, true), m.geyser); col.position.set(o.x, 2.5, wz); col.visible = false; node.add(col);
    const inner = new THREE.Mesh(this.coreGeyserGeo, m.geyserCore); inner.scale.set(.45, 1, .45); col.add(inner);
    rt.upd = (rt, gz, dt) => {
      const z = rt.lz + gz;
      if (rt.jt == null && z > -42) rt.jt = 0;
      if (rt.jt == null) return;
      rt.jt += dt; const t = rt.jt;
      glow.scale.setScalar(.6 + Math.min(1, t) * 2.6);
      if (t < 1) return;
      const on = ease(clamp01((t - 1) / .3));
      col.visible = true; col.scale.set(1, on, 1); col.position.y = 2.5 * on; col.rotation.y += dt * 1.5;
      rt.boxes[0].top = 4.2 * on;
      if (!rt.fired) { rt.fired = true; this.puff(o.x, 1.5, z, 3, 1, .5, 0xffc46a); if (z > -30) this.shake = Math.max(this.shake, .1); }
    };
  };

  // ---------- 整個空間（星空、資料點雲、資料雨）與 FORGE-7 的核心 ----------
  P.coreWorld = function () {
    if (this.cw) return this.cw;
    const m = this.coreMats(), group = new THREE.Group(); this.runRoot.add(group);
    const R = rng(77);
    // 星空和一團團的資料點雲
    const star = [], scol = [];
    for (let i = 0; i < 900; i++) { const v = tmpV.set(R() - .5, R() * .8 - .1, R() - .5).normalize().multiplyScalar(200 + R() * 40); star.push(v.x, v.y, v.z + PLAYER_Z - 60); const c = tmpC.setHSL(.55 + R() * .15, .5, .6 + R() * .4); scol.push(c.r, c.g, c.b); }
    for (let c = 0; c < 5; c++) { const cx = (R() < .5 ? -1 : 1) * (40 + R() * 50), cy = 4 + R() * 40, cz = PLAYER_Z - 40 - R() * 140, hue = .5 + R() * .35; for (let i = 0; i < 140; i++) { const g = () => (R() + R() + R() - 1.5) * 7; star.push(cx + g(), cy + g(), cz + g()); const col = tmpC.setHSL(hue, .85, .55 + R() * .2); scol.push(col.r, col.g, col.b); } }
    const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.Float32BufferAttribute(star, 3)); sg.setAttribute('color', new THREE.Float32BufferAttribute(scol, 3));
    const stars = new THREE.Points(sg, new THREE.PointsMaterial({size: 1.1, vertexColors: true, transparent: true, opacity: .55, depthWrite: false, blending: THREE.AdditiveBlending, fog: false})); stars.frustumCulled = false; group.add(stars);
    // 資料雨：往後飛的細線
    const n = 80, rp = new Float32Array(n * 6), drops = Array.from({length: n}, () => ({x: (R() - .5) * 60, y: -10 + R() * 50, z: PLAYER_Z + 20 - R() * 160}));
    const rg = new THREE.BufferGeometry(); rg.setAttribute('position', new THREE.BufferAttribute(rp, 3));
    const rain = new THREE.LineSegments(rg, new THREE.LineBasicMaterial({color: 0x5ff2ff, transparent: true, opacity: .14, depthWrite: false, blending: THREE.AdditiveBlending})); rain.frustumCulled = false; group.add(rain);
    // 核心：線框外殼、三道會轉的環（環上有節點）、發光的內核、看著你的「眼睛」
    const core = new THREE.Group(); core.position.copy(CORE); group.add(core);
    const shell = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.IcosahedronGeometry(9, 1)), new THREE.LineBasicMaterial({color: 0x5ff2ff, transparent: true, opacity: .4, blending: THREE.AdditiveBlending, depthWrite: false})); core.add(shell);
    const inner = new THREE.Mesh(new THREE.SphereGeometry(4.2, 32, 20), new THREE.MeshBasicMaterial({color: 0xb46cf0})); core.add(inner);
    const halo = this.sprite(core, this.glowMat.magenta, 0, 0, 0, 16);
    const rings = [11, 13.5, 16].map((r, i) => { const g = new THREE.Group(); g.add(new THREE.Mesh(new THREE.TorusGeometry(r, .12, 6, 120), add({color: i === 1 ? 0xd2a0ff : 0x9ff6ff, opacity: .5}))); const b = new THREE.InstancedMesh(this.coreNodeGeo ??= new THREE.SphereGeometry(.3, 10, 8), new THREE.MeshBasicMaterial({color: 0xcfefff}), 20); for (let j = 0; j < 20; j++) { const a = j / 20 * Math.PI * 2; b.setMatrixAt(j, tmpM.compose(tmpV.set(Math.cos(a) * r, Math.sin(a) * r, 0), tmpQ.identity(), tmpS.setScalar(.85))); } g.add(b); g.rotation.set(i * .9, i * .6, 0); core.add(g); return g; });
    const eye = new THREE.Group(); eye.position.z = 9.6; core.add(eye);
    const iris = new THREE.Mesh(new THREE.RingGeometry(1.5, 3.0, 48), new THREE.MeshBasicMaterial({color: 0xfff2fb, side: THREE.DoubleSide})); eye.add(iris);
    const pupil = new THREE.Mesh(new THREE.CircleGeometry(1.2, 32), new THREE.MeshBasicMaterial({color: 0x2a0018})); pupil.position.z = .05; eye.add(pupil);
    // 它猜你在哪一條：三條跑道上方的機率長條（數字就是模型真的算出來的機率）
    const bars = [-1, 0, 1].map(l => {
      const b = new THREE.Mesh(this.geo.box, add({color: 0x3ee6ff, opacity: .55})); b.position.set(l * LANE, 0, PLAYER_Z - 16); b.visible = false; group.add(b);
      const c = document.createElement('canvas'); c.width = 128; c.height = 64; const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
      const label = new THREE.Sprite(new THREE.SpriteMaterial({map: t, transparent: true, depthWrite: false})); label.scale.set(2.2, 1.1, 1); label.visible = false; group.add(label);
      const warn = new THREE.Mesh(this.coreWarnGeo ??= new THREE.PlaneGeometry(2.2, 36).rotateX(-Math.PI / 2), add({color: 0xff2a3a, opacity: 0})); warn.position.set(l * LANE, .08, PLAYER_Z - 15); group.add(warn);
      return {b, c, t, label, warn, last: ''};
    });
    // 攻擊：從核心打到跑道上的光束、落點的衝擊環
    const beams = [0, 1].map(() => { const b = new THREE.Mesh(new THREE.CylinderGeometry(.55, 1.1, 1, 16, 1, true), add({color: 0xffd6f6, opacity: 0, side: THREE.DoubleSide})); b.visible = false; group.add(b); const w = new THREE.Mesh(new THREE.RingGeometry(.6, 1.2, 40).rotateX(-Math.PI / 2), add({color: 0xff7ce6, opacity: 0})); w.visible = false; group.add(w); return {b, w, t: 9}; });
    // 右上方很大的全息看板：FORGE-7 的誤差（loss）。每次攻擊後用「它給你真正去的那條的機率」算 -ln(p)，猜錯越離譜線越往上衝
    const lc = document.createElement('canvas'); lc.width = 512; lc.height = 200; const lt = new THREE.CanvasTexture(lc); lt.colorSpace = THREE.SRGBColorSpace;
    const loss = new THREE.Mesh(new THREE.PlaneGeometry(15, 5.9), new THREE.MeshBasicMaterial({map: lt, transparent: true, opacity: .85, depthWrite: false, fog: false}));
    loss.position.set(21, 4.5, CORE.z + 26); loss.lookAt(START_X, 5, PLAYER_Z + 10); group.add(loss);
    // 衝擊波：一道貼地的光牆，從核心沿著跑道衝過來（要跳過去）
    const wave = new THREE.Group(); wave.visible = false; group.add(wave);
    const wb = new THREE.Mesh(this.geo.box, add({color: 0x9ff6ff, opacity: .9})); wb.scale.set(8.4, .1, .1); wb.position.y = .4; wave.add(wb);
    const wf = new THREE.Mesh(new THREE.PlaneGeometry(8.4, 2.2).rotateX(-Math.PI / 2), add({color: 0x5ff2ff, opacity: .25})); wf.position.set(0, .06, -1.1); wave.add(wf);
    const ws = new THREE.Mesh(new THREE.PlaneGeometry(8.4, .9), add({color: 0x9ff6ff, opacity: .22, side: THREE.DoubleSide})); ws.position.y = .45; wave.add(ws);
    // 輸出層：遠方三根巨大的光柱，高度就是它對三條跑道的機率（softmax 的輸出）
    const softmax = [-1, 0, 1].map(l => { const b = new THREE.Mesh(this.geo.box, add({color: 0xffc070, opacity: .3})); b.position.set(l * 16, 0, CORE.z - 70); b.visible = false; group.add(b); return b; });
    // 結尾用：核心炸開的碎片
    const shards = new THREE.InstancedMesh(this.geo.box, new THREE.MeshBasicMaterial({color: 0xffffff}), 520); shards.visible = false; shards.frustumCulled = false; group.add(shards);
    for (let i = 0; i < 520; i++) shards.setColorAt(i, tmpC.set(i % 3 ? 0xff5cf0 : 0x5ff2ff));
    const W = this.cw = {group, stars, rain, rp, drops, core, shell, inner, halo, rings, eye, iris, pupil, bars, beams, shards, loss: {mesh: loss, c: lc, t: lt, pts: []}, wave, softmax, awake: 0, spin: 0};
    this.coreLossDraw(W);
    return W;
  };
  P.coreLossDraw = function (W) {
    const L = W.loss, g = L.c.getContext('2d'), w = L.c.width, h = L.c.height;
    g.clearRect(0, 0, w, h); g.fillStyle = 'rgba(8,16,34,.72)'; g.fillRect(0, 0, w, h); g.strokeStyle = 'rgba(95,242,255,.55)'; g.lineWidth = 2; g.strokeRect(1, 1, w - 2, h - 2);
    g.fillStyle = '#9ff6ff'; g.font = 'bold 22px "Segoe UI", sans-serif'; g.fillText('FORGE-7 猜錯的程度（loss）', 16, 32);
    g.strokeStyle = 'rgba(95,242,255,.25)'; g.lineWidth = 1; for (let i = 1; i < 4; i++) { g.beginPath(); g.moveTo(16, 50 + i * 34); g.lineTo(w - 16, 50 + i * 34); g.stroke(); }
    const P = L.pts.slice(-24); if (!P.length) return void (L.t.needsUpdate = true);
    const x = i => 16 + i * (w - 32) / 23, y = v => h - 16 - Math.min(1, v / 2.2) * (h - 70);
    g.strokeStyle = '#ff8ab4'; g.lineWidth = 4; g.beginPath(); P.forEach((v, i) => i ? g.lineTo(x(i), y(v)) : g.moveTo(x(i), y(v))); g.stroke();
    g.fillStyle = '#fff'; g.font = 'bold 18px Consolas, monospace'; g.fillText(P[P.length - 1].toFixed(2), Math.min(w - 70, x(P.length - 1) + 8), y(P[P.length - 1]) - 6);
    L.t.needsUpdate = true;
  };
  // 這一章自己建的東西（不是共用的幾何、發光貼圖）全部釋放
  P.coreDispose = function (g) {
    const shared = new Set([this.geo.box, this.coreNodeGeo, this.coreRingGeo, this.coreCubeEdge, this.coreWarnGeo]), glow = new Set(Object.values(this.glowMat));
    g.traverse(o => {
      if (o.isInstancedMesh) o.dispose();
      if (o.geometry && !shared.has(o.geometry)) o.geometry.dispose();
      for (const mt of [o.material].flat()) if (mt && !glow.has(mt)) { mt.map?.dispose(); mt.dispose(); }
    });
    g.parent?.remove(g);
  };
  P.resetCore = function () {
    if (this.cw) { this.coreDispose(this.cw.group); this.cw = null; }
    if (this.stage) { this.coreDispose(this.stage.group); this.stage = null; }
    this.boss = null; this.coreFin = null; this.coreL = 0; LAY[1] = LAY[2] = Infinity;   // （環和眼睛的開合狀態跟著 cw 一起丟掉）
  };
  // 每一幀：環在轉、眼睛看著它猜的那條跑道、資料雨往後飛
  P.coreAnimate = function (dt, adv = 0) {
    const W = this.coreWorld(), t = this.time, B = this.boss;
    W.spin += dt * (.15 + W.awake * .6);
    // 越被逼急，環越張越大、轉越快，顏色從藍變紅（剩 10 格、剩 5 格各變一次）
    const stage = B ? Math.min(2, B.life ?? 0) : 0;
    W.ringK = (W.ringK ?? 1) + ([1, 1.12, 1.25][stage] - (W.ringK ?? 1)) * Math.min(1, dt * 1.5);
    W.spin += dt * stage * .35;
    W.rings.forEach((r, i) => { r.scale.setScalar(W.ringK * (W.ringOpen ?? 1) * (1 + i * .05 * stage)); r.rotation.z = W.spin * (i % 2 ? -1 : 1) * (1 + i * .3); r.rotation.x = i * .9 + Math.sin(t * .3 + i) * (.2 + stage * .15); r.children[0].material.color.lerp(tmpC.set(stage === 2 ? 0xff6a8a : stage === 1 ? 0xd2a0ff : (i === 1 ? 0xd2a0ff : 0x9ff6ff)), Math.min(1, dt * 2)); });
    if (stage !== W.stage) { if (W.stage !== undefined && stage > W.stage) { this.shake = .4; for (let i = 0; i < 2; i++) this.explode(CORE.x + (Math.random() - .5) * 16, CORE.y + (Math.random() - .5) * 16, CORE.z + 6, 7, true); } W.stage = stage; }
    W.shell.rotation.y = W.spin * .4; W.shell.rotation.x = W.spin * .2;
    const pulse = .9 + Math.sin(t * 1.6) * .1; W.inner.scale.setScalar(pulse * (.6 + .4 * W.awake)); W.halo.scale.setScalar(11 + 5 * W.awake + Math.sin(t * 1.2) * 1);
    W.eye.scale.set(1, Math.max(.05, W.awake) * (W.eyeOpen ?? 1), 1); W.eye.visible = (W.eyeOpen ?? 1) > .03;
    const lookL = B ? (B.targets?.[0] ?? B.pred ?? 1) - 1 : 0; W.pupil.position.x += (lookL * 1.1 - W.pupil.position.x) * Math.min(1, dt * 5);
    for (let i = 0; i < W.drops.length; i++) { const d = W.drops[i]; d.z += adv + dt * 3; d.y -= dt * 1.5; if (d.z > PLAYER_Z + 25 || d.y < -12) { d.z = PLAYER_Z - 140 - Math.random() * 30; d.y = -8 + Math.random() * 50; d.x = (Math.random() - .5) * 60; } W.rp.set([d.x, d.y, d.z, d.x, d.y, d.z - 2.5], i * 6); }
    W.rain.geometry.attributes.position.needsUpdate = true;
  };
  // 機率長條：高度＝機率，被瞄準的那條變紅；長條上的數字
  P.coreBars = function (probs, targets, show = 1) {
    const W = this.coreWorld();
    W.bars.forEach((B, i) => {
      B.b.visible = B.label.visible = false;   // 機率改畫在畫面左上的面板（遠方的立體長條看起來像障礙物，數字也會擠在一起）
      if (!B.b.visible) return;
      const p = probs[i] ?? 1 / 3, h = .2 + 6.5 * p * show, hot = targets?.includes(i);
      B.b.scale.set(1.3, h, .3); B.b.position.y = h / 2 + .3; B.b.material.color.set(hot ? 0xff3a5a : 0x3ee6ff); B.b.material.opacity = .55 * show;
      B.label.position.set(B.b.position.x, h + 1.1, PLAYER_Z - 16); B.label.material.opacity = show;
      const txt = Math.round(p * 100) + '%' + (hot ? '!' : '');
      if (txt !== B.last) { B.last = txt; const c = B.c.getContext('2d'); c.clearRect(0, 0, 128, 64); c.font = 'bold 40px "Segoe UI", sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = hot ? '#ff6a7a' : '#bff6ff'; c.fillText(Math.round(p * 100) + '%', 64, 34); B.t.needsUpdate = true; }
    });
  };

  // ---------- 魔王：兩隻巨手的動作戰 ----------
  //   整個魔王關都沒有跑道：你站在核心前面的六角平台上（5 格，← → 換格子）。FORGE-7 有兩隻巨大的手，會輪流出招：
  //     拍擊：手停在某一格上方、地上的紅圈越縮越小 → 砸下來（換格子閃開）
  //     橫掃：手貼著地面從平台一邊掃到另一邊（掃到你那一格時要在空中：跳）
  //     追蹤彈：核心連射三顆紅球，打你「當時」站的格子（一直移動）
  //     地板崩落：幾格地板先發紅，接著掉下去一陣子（離開那幾格）
  //   每一輪最後一招拍擊之後，手會「卡在地上」，手背上的寶石變綠＝破綻：走到那一格跳起來，重重打它一下（慢動作、−34）。
  //   每條命要打中 3 次破綻。第三條命打中第三次後，核心會發出最後的光束，你要用「光束對決」（照節奏提示做 ← → ↑）把它推回去才算贏。
  //   每條命開始前先播一段「示範影片」：主角變成藍色的全像投影、畫面上下有黑邊，結束後才變回你自己。
  const ARENA_CORE = new THREE.Vector3(0, 7.2, PLAYER_Z - 30), SLOTS = [-2, -1, 0, 1, 2], NEAR3 = new THREE.Vector3(0, 4.6, PLAYER_Z - 22);
  const TITLES = ['第一條命', '第二條命', '第三條命'], CRIT = 34;
  // 每條命的出招順序（重複循環）。'C' ＝ 會卡住的拍擊（破綻）
  const COMBOS = [
    ['slam', 'slam', 'sweep', 'C'],
    ['double', 'orbs', 'sweep', 'slam', 'C'],
    ['drop', 'double', 'sweep', 'orbs', 'dropslam', 'C'],
  ];
  const PACE = [{warn: 1.45, gap: .9, sweep: 1.3}, {warn: 1.3, gap: .75, sweep: 1.15}, {warn: 1.15, gap: .6, sweep: 1.0}];   // 嘴型有延遲：警告時間給得比較長
  P.coreBossTick = function (dt, out) {
    const W = this.coreWorld();
    const B = this.boss ??= {life: 0, hp: [100, 100, 100], state: 'enter', t: 0, hits: 0, dmg: [], flash: 0, tips: {}, hist: [], crits: 0};
    if (this.mode !== 'run') return;
    this.holdSpeed = true; this.laneMax = 2; this.idleRun = true;
    if (!this.arena) { this.arena = this.coreArena(); out.flash = true; }
    if (this._coreTip && !out.tip) { out.tip = this._coreTip; this._coreTip = null; }
    if (!B.armed) { B.armed = true; this.gap = Math.max(this.gap, 26); out.anim = 'idle'; }
    for (const g of this.built.values()) g.visible = false;
    const slot = Math.max(-2, Math.min(2, Math.round((this.px ?? 0) / LANE)));
    B.slot = slot;
    B.hist.push({t: this.time, slot, y: this.body.y}); while (B.hist.length && B.hist[0].t < this.time - 2) B.hist.shift();
    B.t += dt; B.flash = Math.max(0, B.flash - dt * 2.5); B.punch = Math.max(0, (B.punch ?? 0) - dt * 1.4);
    if (this.timeScale < 1) this.timeScale = Math.min(1, this.timeScale + dt / this.timeScale * 1.6);   // 破綻慢動作慢慢恢復
    for (const d of B.dmg) d.t += dt; B.dmg = B.dmg.filter(d => d.t < 1.4);
    this.coreMusic(dt, B);
    this.coreArenaTick(dt, B, slot);
    this.coreHandsTick(dt, out, B, slot);
    this.noBlink = B.state === 'demo' || B.state === 'ready' || B.state === 'enter' || B.state === 'break';   // 示範/準備時的無敵不要閃爍（看起來像受傷）
    if (B.state === 'enter') { W.core.position.lerp(ARENA_CORE, Math.min(1, dt * 1.6)); if (B.t > 1.6) this.coreDemoStart(B, out); return; }
    if (B.state === 'break') { W.core.position.lerp(ARENA_CORE, Math.min(1, dt * 1.5)); if (B.t > 2.8) this.coreDemoStart(B, out); return; }
    if (B.state === 'demo') { this.health.invincible = Math.max(this.health.invincible, .3); this.coreDemoTick(dt, out, B); return; }
    if (B.state === 'ready') { this.health.invincible = Math.max(this.health.invincible, .2); if (B.t > 1.3) { B.state = 'fight'; B.t = 0; B.next = .6; B.ci = 0; this.health.invincible = 0; } return; }
    if (B.state === 'finisher') { W.core.position.lerp(NEAR3, Math.min(1, dt * 1.5)); this.coreClash(dt, out, B, slot); return; }
    if (B.state === 'fight') { this.coreSequencer(dt, out, B, slot); if (this.health.invincible <= 0) this.gap = Math.min(26, this.gap + dt * .8); }   // 能量會慢慢回復
  };
  // 出招：照 COMBOS 的順序一招一招來，上一招結束再隔一下才出下一招
  P.coreSequencer = function (dt, out, B, slot) {
    const H = this.coreHandsRig(), busy = H.hands.some(h => h.act) || H.orbs.some(o => o.on) || H.tiles.some(t => t.st !== 'ok');
    if (busy) return;
    B.next -= dt; if (B.next > 0) return;
    const C = COMBOS[B.life], k = C[B.ci % C.length]; B.ci++;
    this.coreMove(B, k, slot);
    B.next = PACE[B.life].gap;
  };
  P.coreMove = function (B, k, slot, opt = {}) {
    const H = this.coreHandsRig(), P0 = PACE[B.life], free = SLOTS.filter(s => !H.tiles[s + 2] || H.tiles[s + 2].st === 'ok');
    const near = s => s + (s < 2 ? 1 : -1), pick = arr => arr[Math.floor(Math.random() * arr.length)];
    const hand = () => H.hands[(H.turn = 1 - (H.turn ?? 0))];
    if (k === 'slam' || k === 'C') this.coreSlam(hand(), opt.slot ?? slot, P0.warn, k === 'C');
    if (k === 'double') { const a = opt.slot ?? slot, b = opt.slot2 ?? pick(SLOTS.filter(s => s !== a && Math.abs(s - a) >= 2)); this.coreSlam(H.hands[a < b ? 0 : 1], a, P0.warn); this.coreSlam(H.hands[a < b ? 1 : 0], b, P0.warn); }
    if (k === 'sweep') { const dir = opt.dir ?? (Math.random() < .5 ? 1 : -1); this.coreSweep(H.hands[dir > 0 ? 0 : 1], dir, P0.sweep); }
    if (k === 'orbs') for (let i = 0; i < 3; i++) this.coreOrb(H, i * .7, 1.6);
    if (k === 'drop' || k === 'dropslam') {
      const a = opt.drop ?? [slot, pick(SLOTS.filter(s => s !== slot && s !== near(slot)))];
      a.forEach(s => this.coreDrop(H, s));
      if (k === 'dropslam') this.coreSlam(hand(), pick(SLOTS.filter(s => !a.includes(s) && s !== slot)) ?? near(slot), P0.warn + .5);
    }
    if (!B.tips[k] && B.state === 'fight') { B.tips[k] = true; out_tip(this, {slam: '紅圈越縮越小＝手要砸下來：換格子！', sweep: '手貼著地面掃過來：掃到你的時候跳起來！', double: '兩隻手一起砸：找沒有紅圈的格子！', orbs: '紅球會打你當時站的格子：一直移動！', drop: '發紅的地板會掉下去：快離開！', C: '手卡住了！寶石變綠：走過去跳起來打它！'}[k]); }
  };
  const out_tip = (self, s) => { if (s) self._coreTip = s; };
  // ---------- 兩隻手 ----------
  P.coreHandsRig = function () {
    const W = this.coreWorld(); if (W.hands) return W.hands;
    const g = new THREE.Group(); W.group.add(g);
    const skin = new THREE.MeshStandardMaterial({color: 0x241030, emissive: 0xff5ce6, emissiveIntensity: .28, roughness: .35, metalness: .6});
    const mkHand = side => {
      const n = new THREE.Group(); g.add(n);
      const palm = new THREE.Mesh(new THREE.BoxGeometry(2.3, .5, 2.0), skin); n.add(palm);
      palm.add(new THREE.LineSegments(new THREE.EdgesGeometry(palm.geometry), new THREE.LineBasicMaterial({color: 0xff9cf5})));
      for (let i = 0; i < 4; i++) { const f = new THREE.Mesh(new THREE.BoxGeometry(.42, .36, 1.25), skin); f.position.set(-.84 + i * .56, -.05, 1.55); n.add(f); f.add(new THREE.LineSegments(new THREE.EdgesGeometry(f.geometry), new THREE.LineBasicMaterial({color: 0xff9cf5}))); }
      const th = new THREE.Mesh(new THREE.BoxGeometry(.4, .34, 1.0), skin); th.position.set(-side * 1.35, -.05, .5); th.rotation.y = side * .6; n.add(th);
      const gemM = new THREE.MeshBasicMaterial({color: 0xff5ce6}), gem = new THREE.Mesh(new THREE.OctahedronGeometry(.42), gemM); gem.position.y = .55; n.add(gem);
      const glow = this.sprite(n, this.glowMat.magenta, 0, .6, 0, 2.2);
      n.scale.setScalar(1.35);
      // 手臂：從核心旁邊連到手腕的一條發光的管子（看得出是它的手）
      const arm = new THREE.Mesh(new THREE.CylinderGeometry(.32, .5, 1, 12, 1, true).translate(0, .5, 0), new THREE.MeshStandardMaterial({color: 0x1a0c24, emissive: 0xff5ce6, emissiveIntensity: .35, roughness: .4, metalness: .6, side: THREE.DoubleSide})); g.add(arm);
      const armGlow = new THREE.Mesh(new THREE.CylinderGeometry(.08, .08, 1, 6, 1, true).translate(0, .5, 0), add({color: 0xff9cf5, opacity: .8})); g.add(armGlow);
      const home = new THREE.Vector3(side * 7.2, 5.5, ARENA_CORE.z + 12);
      n.position.copy(home);
      return {n, gem, gemM, glow, side, home, arm, armGlow, pos: home.clone(), act: null, alive: true};
    };
    const hands = [mkHand(-1), mkHand(1)];
    // 地上的警告：拍擊的紅圈、橫掃的紅色長條
    const rings = SLOTS.map(s => { const o = new THREE.Group(); o.visible = false; g.add(o); const d = new THREE.Mesh(new THREE.CircleGeometry(1.15, 36).rotateX(-Math.PI / 2), add({color: 0xff2a3a, opacity: .25})); d.position.y = .06; const r = new THREE.Mesh(new THREE.RingGeometry(1.05, 1.2, 40).rotateX(-Math.PI / 2), add({color: 0xff4a5a, opacity: .9})); r.position.y = .07; o.add(d, r); o.position.set(s * LANE, 0, PLAYER_Z); return {o, d, r}; });
    const strip = new THREE.Mesh(new THREE.PlaneGeometry(14, 1.8).rotateX(-Math.PI / 2), add({color: 0xff2a3a, opacity: 0})); strip.position.set(0, .07, PLAYER_Z); g.add(strip);
    // 追蹤彈
    const orbs = Array.from({length: 4}, () => { const n = new THREE.Group(); n.visible = false; g.add(n); n.add(new THREE.Mesh(new THREE.IcosahedronGeometry(.45, 1), new THREE.MeshBasicMaterial({color: 0xff4a5a}))); this.sprite(n, this.glowMat.red, 0, 0, 0, 2.2); const m = new THREE.Mesh(new THREE.RingGeometry(.7, .85, 4, 1, Math.PI / 4).rotateX(-Math.PI / 2), add({color: 0xff4a5a, opacity: .9})); m.visible = false; g.add(m); return {n, m, on: false}; });
    // 地板：5 塊可以掉下去的地磚（平常看不到，掉下去時才出現洞）
    const tiles = SLOTS.map(s => { const warn = new THREE.Mesh(new THREE.PlaneGeometry(2.3, 2.3).rotateX(-Math.PI / 2), add({color: 0xff2a3a, opacity: 0})); warn.position.set(s * LANE, .08, PLAYER_Z); g.add(warn); const hole = new THREE.Mesh(new THREE.PlaneGeometry(2.3, 2.3).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({color: 0x020208})); hole.position.set(s * LANE, .05, PLAYER_Z); hole.visible = false; g.add(hole); const tile = new THREE.Mesh(new THREE.BoxGeometry(2.3, .35, 2.3), new THREE.MeshStandardMaterial({color: 0x3a2a6a, emissive: 0x7a5cff, emissiveIntensity: .5})); tile.visible = false; g.add(tile); return {warn, hole, tile, st: 'ok', t: 0, s}; });
    return W.hands = {g, hands, rings, strip, orbs, tiles, turn: 0};
  };
  P.coreHandsHide = function () { const H = this.cw?.hands; if (!H) return; H.hands.forEach(h => { h.act = null; }); H.rings.forEach(r => { r.o.visible = false; }); H.strip.material.opacity = 0; H.orbs.forEach(o => { o.on = false; o.n.visible = o.m.visible = false; }); H.tiles.forEach(t => { t.st = 'ok'; t.warn.material.opacity = 0; t.hole.visible = t.tile.visible = false; }); };
  P.coreSlam = function (h, slot, warn, stuck = false) { h.act = {kind: 'slam', slot, warn, stuck, t: 0}; };
  P.coreSweep = function (h, dir, dur) { h.act = {kind: 'sweep', dir, dur, t: 0}; };
  P.coreOrb = function (H, delay, fly) { const o = H.orbs.find(q => !q.on); if (o) Object.assign(o, {on: true, delay, fly, t: 0, slot: null}); };
  P.coreDrop = function (H, s) { const T = H.tiles[s + 2]; if (T && T.st === 'ok') { T.st = 'warn'; T.t = 0; } };
  P.coreHandsTick = function (dt, out, B, slot) {
    const H = this.coreHandsRig(), W = this.coreWorld(), t = this.time, demo = B.state === 'demo';
    const hurt = () => { if (this.hurt(out, 'wall')) B.hits++; };
    for (const r of H.rings) r.o.visible = false;
    let stripA = 0;
    for (const h of H.hands) {
      const A = h.act, idle = h.home.clone().add(new THREE.Vector3(0, Math.sin(t * 1.4 + h.side) * .35, 0));
      let target = idle, rate = 3, rotX = 0, rotZ = h.side * .15;
      if (!h.alive) { h.respawn -= dt; h.n.visible = false; if (h.respawn <= 0) { h.alive = true; h.n.visible = true; h.pos.copy(h.home).add(new THREE.Vector3(0, 6, 0)); } }
      else if (A?.kind === 'slam') {
        A.t += dt; const x = A.slot * LANE, R = H.rings[A.slot + 2];
        if (A.t < .35) { target = new THREE.Vector3(x, 4.0, PLAYER_Z - .6); rate = 9; }
        else if (A.t < .35 + A.warn) { const k = (A.t - .35) / A.warn; target = new THREE.Vector3(x, 4.0 + .6 * k + Math.sin(t * 30) * .06 * k, PLAYER_Z - .6); rate = 12; R.o.visible = true; R.r.scale.setScalar(1 + 1.6 * (1 - k)); R.d.material.opacity = .15 + .3 * k; rotX = -.2 * k; }
        else if (!A.hit) { A.hit = true; h.pos.set(x, .45, PLAYER_Z); target = h.pos; this.shake = Math.max(this.shake, .6); this.spark(x, .3, PLAYER_Z, 18, this.fx, 1.4); this.puff(x, .3, PLAYER_Z, 4, 1, .5, 0xff9cf5); const au = audio(); if (au) { kick(now(), 1.3); zap(now(), .5); } if (slot === A.slot) hurt(); if (A.stuck) { A.stuckT = 0; } }
        else if (A.stuck && A.stuckT < 3.4) {   // 卡住：手往後拖一點、寶石變綠＝破綻
          A.stuckT += dt; target = new THREE.Vector3(x, .4 + Math.sin(t * 25) * .03, PLAYER_Z - 2.3); rate = 6; rotX = .08;
          h.gemM.color.setHex(Math.sin(t * 10) > 0 ? 0x7dffb0 : 0xc8ffe0); h.glow.material = this.glowMat.green;
          const win = B.hist.filter(q => q.t >= t - .35); if (win.some(q => q.slot === A.slot && q.y >= .35) && A.stuckT > .25) { this.coreCrit(h, B, out); }
        } else { target = idle; rate = 2.5; if ((A.rest = (A.rest ?? 0) + dt) > .5) h.act = null; h.gemM.color.setHex(0xff5ce6); h.glow.material = this.glowMat.magenta; }
      } else if (A?.kind === 'sweep') {
        A.t += dt; const x0 = -A.dir * 7.6, x1 = A.dir * 7.6;
        if (A.t < .45) { target = new THREE.Vector3(x0, .55, PLAYER_Z); rate = 7; }
        else if (A.t < .45 + 1.1) { target = new THREE.Vector3(x0, .55, PLAYER_Z); rate = 10; stripA = .2 + .25 * ((A.t - .45) / 1.1) + .1 * Math.sin(t * 16); rotZ = A.dir * .3; }
        else if (A.t < .45 + 1.1 + A.dur) {
          const k = (A.t - 1.55) / A.dur; h.pos.set(x0 + (x1 - x0) * k, .55, PLAYER_Z); target = h.pos; rotZ = A.dir * .3; stripA = .35;
          const hs = Math.round(h.pos.x / LANE); if (Math.abs(h.pos.x - slot * LANE) < 1.3 && !A.done && this.body.y < .45) { A.done = true; hurt(); }
          if (Math.random() < dt * 30) this.spark(h.pos.x, .2, PLAYER_Z + (Math.random() - .5), 2, this.fx, .8);
        } else { target = idle; rate = 2.5; if (A.t > 1.55 + A.dur + .5) h.act = null; }
      }
      h.pos.lerp(target, Math.min(1, dt * rate));
      h.n.position.copy(h.pos); h.n.rotation.set(rotX, 0, rotZ);
      { const sh = W.core.position.clone().add(new THREE.Vector3(h.side * 4.2, -1.5, 3)), d = h.pos.clone().sub(sh), L = d.length(); for (const m of [h.arm, h.armGlow]) { m.visible = h.alive; m.position.copy(sh); m.scale.set(1, Math.max(.01, L - 1.2), 1); m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()); } }
      if (!A || A.kind !== 'slam' || !A.stuckT) { h.gemM.color.setHex(0xff5ce6); h.glow.material = this.glowMat.magenta; }
    }
    H.strip.material.opacity = stripA;
    // 追蹤彈：瞄準「發射那一刻」你站的格子
    for (const o of H.orbs) {
      if (!o.on) continue; o.t += dt;
      if (o.t < o.delay) continue;
      if (o.slot == null) { o.slot = slot; o.t0 = o.t; o.from = W.core.position.clone().add(new THREE.Vector3(0, -2.5, 6)); o.n.visible = o.m.visible = true; const au = audio(); if (au) zap(now(), .35); }
      const k = clamp01((o.t - o.t0) / o.fly), to = new THREE.Vector3(o.slot * LANE, .6, PLAYER_Z);
      o.n.position.lerpVectors(o.from, to, k); o.n.position.y += Math.sin(k * Math.PI) * 2.5; o.n.rotation.y += dt * 5;
      o.m.position.set(o.slot * LANE, .08, PLAYER_Z); o.m.material.opacity = .5 + .4 * Math.sin(t * 18);
      if (k >= 1) { o.on = false; o.n.visible = o.m.visible = false; this.explode(o.slot * LANE, .6, PLAYER_Z, 4, true); if (slot === o.slot) hurt(); }
    }
    // 地板崩落：發紅 1.3 秒 → 掉下去 1.8 秒 → 長回來
    for (const T of H.tiles) {
      if (T.st === 'ok') continue; T.t += dt; const x = T.s * LANE;
      if (T.st === 'warn') { T.warn.material.opacity = .2 + .35 * (T.t / 1.6) + .15 * Math.sin(t * 20); if (T.t > 1.6) { T.st = 'gone'; T.t = 0; T.warn.material.opacity = 0; T.hole.visible = T.tile.visible = true; T.tile.position.set(x, -.2, PLAYER_Z); const au = audio(); if (au) kick(now(), .8); if (slot === T.s) { hurt(); } } }
      else if (T.st === 'gone') { T.tile.position.y -= dt * (6 + T.t * 20); T.tile.rotation.x += dt * 2; if (slot === T.s && T.t > .1 && !T.pushed && this.body.y < .3) { T.pushed = true; hurt(); } if (T.t > 1.8) { T.st = 'ok'; T.hole.visible = T.tile.visible = false; T.pushed = false; } }
    }
  };
  // 打中破綻：慢動作、鏡頭往前推、手碎掉、−34
  P.coreCrit = function (h, B, out) {
    h.act = null; h.alive = false; h.respawn = 2.2; const p = h.pos.clone();
    for (let i = 0; i < 4; i++) this.explode(p.x + (Math.random() - .5) * 2, .8 + Math.random(), p.z, 6, true);
    this.timeScale = .25; B.punch = 1; B.crits++; B.critFx = {t: this.time};
    const au = audio(); if (au) { kick(now(), 1.6); chime(now(), 784, 1); chime(now() + .08, 1175, 1); }
    if (B.state === 'fight') { this.gears += 5; out.gear = true; }
    const L = B.life, W = this.coreWorld();
    this.coreDamage(B, L === 2 && B.crits >= 3 ? B.hp[2] - 30 : Math.min(CRIT, B.hp[L]), out, p.clone().add(new THREE.Vector3(0, 1, 0)));
    if (L === 2 && B.crits >= 3 && B.state === 'fight') { B.state = 'finisher'; B.t = 0; B.finHp = 30; B.clash = {p: .5, prompts: [], next: Math.ceil((this.time - B.mus.t0) / B.mus.spb) + 4, judge: null, push: 0}; this.coreHandsHide(); out.banner = '最後一擊：光束對決！'; this._coreTip = '照下面的提示，在拍子上做 ← → ↑！'; }
  };
  // ---------- 示範影片 ----------
  const DEMOS = [
    [[0, b => ({lane: 0, cap: '手停在你頭上、紅圈越縮越小……'})], [.2, b => ({move: ['slam', {slot: 0}]})], [1.0, b => ({cap: '……換格子閃開！', key: '→', lane: 1})],
     [2.4, b => ({move: ['C', {slot: 1}], cap: '有時候砸完會卡住，寶石變綠'})], [3.0, b => ({key: '←', lane: 0})], [4.2, b => ({cap: '走過去、跳起來打它！', key: '→', lane: 1})], [4.7, b => ({key: '↑', jump: true})], [6.6, b => ({end: true})]],
    [[0, b => ({lane: 0, cap: '兩隻手一起砸：找沒有紅圈的格子'})], [.2, b => ({move: ['double', {slot: 0, slot2: 2}]})], [.8, b => ({key: '→', lane: 1})],
     [2.6, b => ({move: ['sweep', {dir: 1}], cap: '手貼著地面掃過來：掃到你時跳！'})], [4.6, b => ({key: '↑', jump: true})], [6.4, b => ({end: true})]],
    [[0, b => ({lane: 0, cap: '發紅的地板會掉下去：快離開！'})], [.2, b => ({move: ['drop', {drop: [0, 1]}]})], [.6, b => ({key: '→', lane: 1})], [1.0, b => ({key: '→', lane: 2})],
     [3.4, b => ({cap: '最後一擊是光束對決：提示滑進圓圈的那一拍做一樣的動作'})], [7.0, b => ({end: true})]],
  ];
  P.coreDemoStart = function (B, out) {
    B.state = 'demo'; B.t = 0; B.demoI = 0; B.demoCap = ''; B.demoKey = null; B.demoGears = this.gears; B.demoSkip = false;
    out.banner = TITLES[B.life] + '・示範';
    this.coreMusicStart(B, [100, 108, 116][B.life], ['rh', 'att', 'att'][B.life]); B.mus.t0 = this.time + .3;
    const A = audio(); if (A) chime(now(), 659, .6);
  };
  P.coreDemoTick = function (dt, out, B) {
    const S = DEMOS[B.life];
    while (B.demoI < S.length && B.t >= S[B.demoI][0]) {
      const a = S[B.demoI++][1](B);
      if (a.cap != null) B.demoCap = a.cap;
      if (a.key) B.demoKey = {k: a.key, t: this.time};
      if (a.lane != null) out.setLane = a.lane;
      if (a.jump) this.requestJump();
      if (a.move) this.coreMove(B, a.move[0], B.slot, a.move[1]);
      if (a.end) B.demoSkip = true;
    }
    if (B.demoSkip) this.coreDemoEnd(B, out);
  };
  P.coreDemoEnd = function (B, out) {
    B.hp[B.life] = 100; B.crits = 0; this.gears = B.demoGears; B.dmg = []; this.timeScale = 1;
    this.coreHandsHide(); this.cw.hands.hands.forEach(h => { h.alive = true; h.n.visible = true; h.respawn = 0; });
    B.state = 'ready'; B.t = 0; B.demoCap = ''; B.demoKey = null; B.holoOut = this.time;
    out.flash = true;
    const A = audio(); if (A) { chime(now(), 784, .8); chime(now() + .12, 1047, .8); }
  };
  P.coreDamage = function (B, n, out, at) {
    const W = this.coreWorld(), L = B.life;
    B.hp[L] = Math.max(0, B.hp[L] - n); B.flash = 1; this.coreCrack(); this.shake = Math.max(this.shake, .5);
    if (n) B.dmg.push({n, t: 0, crit: n >= 20, p: (at ?? W.core.position).clone().add(new THREE.Vector3((Math.random() - .5) * 1.5, 1.5, 0))});
    const A = audio(); if (A) { zap(now(), .7); chime(now() + .03, 784, .8); }
    if (B.hp[L] <= 0 && B.state === 'fight') this.coreLifeDown(B, out);
  };
  P.coreLifeDown = function (B, out) {
    const W = this.coreWorld();
    this.coreHandsHide(); this.coreClashHide(); this.timeScale = 1;
    for (let i = 0; i < 6; i++) this.explode(W.core.position.x + (Math.random() - .5) * 14, W.core.position.y + (Math.random() - .5) * 12, W.core.position.z + 6, 9, true);
    out.flash = true; this.shake = .9;
    const A = audio(); if (A) { zap(now(), 1.5); kick(now(), 1.5); }
    if (B.life >= 2) { B.state = 'won'; this.mode = 'outro'; this.modeT = 0; this.outroX = this.px ?? 0; this.endPower?.(); out.anim = 'idle'; return; }
    out.banner = `FORGE-7 少了一條命！還剩 ${2 - B.life} 條`;
    B.life++; B.state = 'break'; B.t = 0; B.crits = 0; this.gap = Math.max(this.gap, 24);
    const H = this.coreHandsRig(); const c = [0xff5ce6, 0xffa64a, 0xff3a3a][B.life]; H.hands.forEach(h => { h.n.children[0].material.emissive.setHex(c); h.arm.material.emissive.setHex(c); });
  };
  // ---------- 平台 ----------
  P.coreArena = function () {
    const W = this.coreWorld(), m = this.coreMats(), g = new THREE.Group(); W.group.add(g);
    const disc = new THREE.Mesh(new THREE.CylinderGeometry(9.5, 8.6, .5, 6, 1), new THREE.MeshStandardMaterial({map: m.laneB.map, emissive: 0xffffff, emissiveMap: m.laneB.map, emissiveIntensity: .45, roughness: .3, metalness: .4}));
    disc.rotation.y = Math.PI / 6; disc.position.set(0, -.25, PLAYER_Z - 1.5); g.add(disc);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(9.3, .07, 6, 6), add({color: 0x9ff6ff, opacity: .8})); rim.rotation.set(Math.PI / 2, 0, Math.PI / 6); rim.position.set(0, .02, PLAYER_Z - 1.5); g.add(rim);
    const pads = SLOTS.map(s => { const p = new THREE.Mesh(new THREE.RingGeometry(.95, 1.08, 4, 1, Math.PI / 4).rotateX(-Math.PI / 2), add({color: 0x9ff6ff, opacity: .35})); p.position.set(s * LANE, .04, PLAYER_Z); g.add(p); return p; });
    for (let i = 1; i <= 5; i++) { const r = new THREE.Mesh(new THREE.TorusGeometry(9 + i * 5, .06, 4, 80), add({color: 0x5ff2ff, opacity: .18 / i})); r.rotation.x = Math.PI / 2; r.position.set(0, -3 - i * 3, PLAYER_Z - 6); g.add(r); }
    W.loss.mesh.visible = false;
    return {g, pads, disc, rim};
  };
  P.coreArenaTick = function (dt, B, slot) {
    const A = this.arena, W = this.coreWorld(), pulse = B.mus?.pulse ?? 0;
    A.pads.forEach((p, i) => { p.material.opacity = (SLOTS[i] === slot ? .8 : .28) + .2 * pulse; });
    A.rim.material.color.setHex([0x9ff6ff, 0xffb45a, 0xff5a5a][B.life] ?? 0x9ff6ff);
    W.inner.material.color.setRGB(.7 + B.flash * .3, .42 + B.flash * .58, .94 + B.flash * .06);
    W.shell.scale.setScalar(1 - .08 * B.flash);
  };
  // ---------- 最後一擊：光束對決（節奏） ----------
  const CLASH = [['J', 0, 0, 0, 'L', 0, 0, 0], ['R', 0, 0, 0, 'J', 0, 0, 0], ['L', 0, 'R', 0, 'J', 0, 0, 0], ['J', 0, 'L', 0, 'R', 0, 'J', 0], ['L', 0, 'J', 0, 'R', 0, 'J', 0], ['R', 0, 'L', 0, 'J', 0, 'J', 0]];
  P.coreClashRig = function () {
    const W = this.coreWorld(); if (W.clash) return W.clash;
    const g = new THREE.Group(); W.group.add(g);
    const mk = (c, r) => new THREE.Mesh(new THREE.CylinderGeometry(r, r, 1, 16, 1, true), add({color: c, opacity: .85, side: THREE.DoubleSide}));
    const mine = mk(0x5ff2ff, .38), theirs = mk(0xff7ce6, .5), mineIn = mk(0xffffff, .14), theirsIn = mk(0xffffff, .18);
    g.add(mine, theirs, mineIn, theirsIn);
    const orb = this.sprite(g, this.glowMat.white, 0, 0, 0, 3.5), orb2 = this.sprite(g, this.glowMat.magenta, 0, 0, 0, 5);
    return W.clash = {g, mine, theirs, mineIn, theirsIn, orb, orb2};
  };
  P.coreClashHide = function () { const C = this.cw?.clash; if (C) C.g.visible = false; };
  P.coreClash = function (dt, out, B, slot) {
    const V = this.coreClashRig(), W = this.coreWorld(), C = B.clash, M = B.mus, t = this.time;
    V.g.visible = true; this.hover = 0;
    if (B.state === 'finisher') {
      // 產生提示：每 8 拍一段，前面每 4 拍一個，後面每 2 拍一個
      while (M.t0 + C.next * M.spb < t + 4.5) {
        const k = C.next - (C.start ??= C.next), sec = CLASH[Math.min(CLASH.length - 1, 2 + Math.floor(k / 8))], v = sec[((k % 8) + 8) % 8];
        if (v) C.prompts.push({a: v, t: M.t0 + C.next * M.spb, state: 'live'});
        C.next++;
      }
      for (const q of C.prompts) if (q.state === 'live' && t > q.t + .45) { q.state = 'miss'; this.coreClashJudge(B, 0, out); }
      // 它每 4 小節用力推一次
      const bar4 = Math.floor((t - M.t0) / (M.spb * 16)); if (bar4 > (C.surge ?? bar4)) { C.p = Math.max(.08, C.p - .04); this.shake = .25; } C.surge = bar4;
    }
    C.prompts = C.prompts.filter(q => q.state === 'live' || t < q.t + .8);
    C.shown = (C.shown ?? C.p) + (C.p - (C.shown ?? C.p)) * Math.min(1, dt * 6);
    const from = new THREE.Vector3(slot * LANE, 1.6, PLAYER_Z - .4), to = W.core.position.clone().add(new THREE.Vector3(0, -1, 4)), mid = from.clone().lerp(to, C.shown);
    const place = (m, a, b, w) => { const d = b.clone().sub(a), L = d.length(); m.position.copy(a).addScaledVector(d, .5); m.scale.set(w, L, w); m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()); };
    const wob = 1 + .15 * Math.sin(t * 30) + .5 * C.push;
    place(V.mine, from, mid, wob); place(V.mineIn, from, mid, wob); place(V.theirs, mid, to, 1 + .15 * Math.sin(t * 27)); place(V.theirsIn, mid, to, 1);
    V.orb.position.copy(mid); V.orb2.position.copy(mid); V.orb.scale.setScalar(3 + Math.sin(t * 20) * .6 + C.push * 3); V.orb2.scale.setScalar(5 + Math.sin(t * 13));
    C.push = Math.max(0, C.push - dt * 3);
    if (Math.random() < dt * 20) this.spark(mid.x, mid.y, mid.z, 3, this.fx, .8);
    if (B.state !== 'finisher') return;
    const hp = Math.round((B.finHp ?? 30) * clamp01((1 - C.p) / .5));
    if (hp < B.hp[2]) { const n = B.hp[2] - hp; B.hp[2] = hp; B.flash = Math.max(B.flash, .6); B.dmg.push({n, t: 0, p: W.core.position.clone().add(new THREE.Vector3((Math.random() - .5) * 3, 2.5, 4))}); }
    if (C.p >= 1) { B.hp[2] = 0; B.state = 'fight'; this.coreLifeDown(B, out); return; }
    if (C.p <= 0) { if (this.hurt(out, 'wall')) B.hits++; C.p = .3; out.tip = '被推回來了！提示滑進圓圈的那一拍做動作！'; }
  };
  P.coreClashJudge = function (B, lv, out) {
    const C = B.clash; C.judge = {lv, t: this.time};
    const A = audio();
    if (lv) { C.p = Math.min(1, C.p + (lv === 2 ? .1 : .07)); C.push = 1; C.combo = (C.combo ?? 0) + 1; if (lv === 2 && B.state === 'finisher') { this.gears++; out.gear = true; } if (A) chime(now(), [523, 659, 784][(C.combo ?? 0) % 3], 1); }
    else { C.p = Math.max(0, C.p - .05); C.combo = 0; if (A) buzz(now()); }
  };
  // 魔王關接管的輸入：示範中任何動作＝跳過示範；第二條命「跳」＝發射；第三條命所有動作都是節奏輸入
  P.coreAction = function (action) {
    const B = this.boss; if (!B || this.mode !== 'run') return false;
    if (B.state === 'demo') { B.demoSkip = true; return true; }   // 示範中做任何動作＝跳過
    if (B.state === 'ready' || B.state === 'enter' || B.state === 'break') return true;
    if (B.state === 'finisher') {
      const C = B.clash, a = action === 'left' ? 'L' : action === 'right' ? 'R' : 'J', t = this.time;
      // 判定窗口偏晚（嘴型辨識的延遲）：提示到圓圈前 0.3 秒～後 0.45 秒都算
      const q = C.prompts.filter(p => p.state === 'live' && p.t - t < .3 && t - p.t < .45).sort((x, y) => Math.abs(x.t - t) - Math.abs(y.t - t))[0];
      if (!q) return true;
      const dtq = t - q.t; q.state = q.a === a ? 'hit' : 'miss'; this.coreClashJudge(B, q.a === a ? (dtq > -.15 && dtq < .25 ? 2 : 1) : 0, {});
      return true;
    }
    return false;
  };
  P.coreLayerTick = function (dt) {
    const B = this.boss, L = B ? Math.min(2, B.life) : 0;
    const cols = this._coreFog ??= [new THREE.Color('#070b1a'), new THREE.Color('#1a0e06'), new THREE.Color('#160822')];
    const sc = this.scene; if (sc?.fog) { sc.fog.color.lerp(cols[L], Math.min(1, dt * 1.2)); if (sc.background?.isColor) sc.background.copy(sc.fog.color); }
  };
  // ---------- 音樂：拍子是整個第二、三條命的時鐘 ----------
  P.coreMusic = function (dt, B) {
    const M = B.mus; if (!M) return;
    const A = audio(), tNow = this.time;
    M.pulse = Math.max(0, (M.pulse ?? 0) - dt * 3.2);
    while (M.t0 + M.next * M.spb < tNow + .1) {
      const n = M.next++, bt = M.t0 + n * M.spb, at = now() + Math.max(0, bt - tNow), late = bt < tNow - .05, bar = Math.floor(n / 4), q = ((n % 4) + 4) % 4;
      if (n >= 0) M.beatAt = bt;
      if (A && !late && B.state === 'finisher') {   // 平常放背景音樂（sound.js）；最後的光束對決才用和判定同步的節拍器音樂
        if (M.style === 'rh') {
          if (q === 0 || q === 2) kick(at); if (q === 1 || q === 3) snare(at, .8);
          hat(at, .7); hat(at + M.spb / 2, 1);
          bass(at, [110, 87.31, 130.81, 98][bar % 4], M.spb * .9);
        } else {
          kick(at, 1.1); if (q === 1 || q === 3) snare(at); hat(at + M.spb / 2, 1.1);
          const f = [110, 110, 87.31, 82.41][bar % 4]; bass(at, f, M.spb * .45); bass(at + M.spb / 2, f * 2, M.spb * .4, .7);
        }
      }
    }
    const b = (tNow - M.t0) / M.spb; M.count = b < 0 ? Math.ceil(-b) : 0;
    if (Math.floor(b) !== M.lastB) { M.lastB = Math.floor(b); if (b >= 0) M.pulse = 1; }
  };
  P.coreMusicStart = function (B, bpm, style) { audio(); B.mus = {spb: 60 / bpm, t0: this.time + 4 * 60 / bpm + 2.6, next: -4, style, pulse: 0}; };   // 標題字先出現，再開始數 4 拍

  P.coreBeamBack = function (l) {   // 從主角打回核心的光
    const W = this.coreWorld(), b = W.beams.find(q => !q.b.visible) ?? W.beams[0], from = tmpV.set((l - 1) * LANE, 1, PLAYER_Z - .5).clone(), to = W.core.position.clone();
    const dir = to.clone().sub(from), len = dir.length();
    b.b.visible = true; b.b.scale.set(.6, len, .6); b.b.position.copy(from).addScaledVector(dir, .5); b.b.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize()); b.t = 0; b.b.material.color.setHex(0x7dffb0);
    this.spark(from.x, 1, from.z, 10, this.fx, 1);
  };
  P.coreBeam = function (i, lane) {
    const W = this.coreWorld(), b = W.beams[i], to = tmpV.set((lane - 1) * LANE, 0, PLAYER_Z - .5), from = CORE.clone().add(new THREE.Vector3(0, -2, 8));
    const dir = to.clone().sub(from), len = dir.length();
    b.b.material.color.setHex(0xffd6f6); b.b.visible = true; b.b.scale.set(1, len, 1); b.b.position.copy(from).addScaledVector(dir, .5); b.b.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize()); b.t = 0;
    b.w.visible = true; b.w.position.set(to.x, .1, to.z);
    this.spark(to.x, .4, to.z, 14, this.fx, 1.3); this.puff(to.x, .5, to.z, 4, .6, .5, 0xff7ce6); this.shake = Math.max(this.shake, .35);
  };
  P.coreCrack = function () {   // 猜錯：核心冒出火花、外殼閃一下
    const W = this.coreWorld();
    for (let i = 0; i < 2; i++) this.explode(CORE.x + (Math.random() - .5) * 12, CORE.y + (Math.random() - .5) * 12, CORE.z + 6, 4, true);
    W.crack = 1;
  };
  P.coreFx = function (dt) {
    const W = this.coreWorld();
    for (const b of W.beams) { if (!b.b.visible) continue; b.t += dt; const k = b.t / .45; b.b.material.opacity = Math.max(0, .9 * (1 - k)); b.w.material.opacity = Math.max(0, .8 * (1 - k)); b.w.scale.setScalar(1 + k * 4); if (k >= 1) { b.b.visible = false; b.w.visible = false; } }
    W.crack = Math.max(0, (W.crack ?? 0) - dt * 2); W.shell.material.color.setRGB(.37 + W.crack * .6, .95 - W.crack * .5, 1);
  };

  // ---------- 開場的舞台（在很高的地方，和跑道分開）：光的隧道、三層神經網路 ----------
  P.coreStage = function () {
    if (this.stage) return this.stage;
    const group = new THREE.Group(); group.position.y = STAGE_Y; this.runRoot.add(group);
    const R = rng(5);
    const rings = new THREE.InstancedMesh(new THREE.TorusGeometry(6.5, .16, 6, 64), new THREE.MeshBasicMaterial({color: 0xffffff}), 72); rings.frustumCulled = false;
    for (let i = 0; i < 72; i++) { rings.setMatrixAt(i, tmpM.compose(tmpV.set(0, 0, PLAYER_Z - 8 - i * 6), tmpQ.setFromAxisAngle(new THREE.Vector3(0, 0, 1), i * .3), tmpS.setScalar(1 + Math.sin(i * .5) * .12))); rings.setColorAt(i, tmpC.setHSL(.52 + i / 72 * .35, .9, .6)); }
    group.add(rings);
    // 速度線
    const lp = []; for (let i = 0; i < 420; i++) { const a = R() * Math.PI * 2, r = 4.5 + R() * 2, z = PLAYER_Z - R() * 440; lp.push(Math.cos(a) * r, Math.sin(a) * r, z, Math.cos(a) * r, Math.sin(a) * r, z - 3 - R() * 5); }
    const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(lp, 3));
    group.add(new THREE.LineSegments(lg, new THREE.LineBasicMaterial({color: 0x9ff6ff, transparent: true, opacity: .5, blending: THREE.AdditiveBlending, depthWrite: false})));
    // 三層神經網路（中間留洞讓人穿過去），層與層之間連線
    const layers = [150, 230, 310].map((d, li) => {
      const pts = []; for (let x = -4; x <= 4; x++) for (let y = -4; y <= 4; y++) { if (Math.abs(x) <= 1 && Math.abs(y) <= 1) continue; pts.push(new THREE.Vector3(x * 1.5, y * 1.5, PLAYER_Z - d)); }
      const im = new THREE.InstancedMesh(this.coreNodeGeo ??= new THREE.SphereGeometry(.3, 10, 8), new THREE.MeshBasicMaterial({color: 0xffffff}), pts.length); im.frustumCulled = false;
      pts.forEach((p, i) => { im.setMatrixAt(i, tmpM.makeTranslation(p.x, p.y, p.z)); im.setColorAt(i, tmpC.set(0x2a5aa8)); }); group.add(im);
      return {d, pts, im, lit: -1};
    });
    const ep = []; for (let li = 0; li < 2; li++) { const A = layers[li].pts, Bp = layers[li + 1].pts; for (let i = 0; i < 160; i++) { const a = A[Math.floor(R() * A.length)], b = Bp[Math.floor(R() * Bp.length)]; ep.push(a.x, a.y, a.z, b.x, b.y, b.z); } }
    const eg = new THREE.BufferGeometry(); eg.setAttribute('position', new THREE.Float32BufferAttribute(ep, 3));
    group.add(new THREE.LineSegments(eg, new THREE.LineBasicMaterial({color: 0x3ee6ff, transparent: true, opacity: .25, blending: THREE.AdditiveBlending, depthWrite: false})));
    // 組成主角的光點方塊
    const vox = new THREE.InstancedMesh(this.geo.box, new THREE.MeshBasicMaterial({color: 0x9ff6ff}), 160); vox.frustumCulled = false; group.add(vox);
    const vlist = Array.from({length: 160}, () => ({from: new THREE.Vector3().randomDirection().multiplyScalar(2.5 + R() * 3).add(new THREE.Vector3(0, 1, 0)), to: new THREE.Vector3((R() - .5) * .7, R() * 2.1, (R() - .5) * .4), d: R() * .5}));
    return this.stage = {group, rings, layers, vox, vlist};
  };
  P.stageS = function (t) {   // 開場隧道裡往前飛的距離
    const a = clamp01((t - 2.2) / 1.8), vmax = 50;
    return t < 2.2 ? 0 : t < 4 ? .5 * vmax * (t - 2.2) * a : 45 + vmax * (t - 4);
  };

  // ---------- 結尾 ----------
  P.coreFinale = function (dt, out) {
    const t = this.modeT, W = this.coreWorld(), F = this.coreFin ??= {}, px = this.outroX ?? 0;
    this.speed = Math.max(0, (this.speed ?? 0) - dt * 9); const adv = this.speed * dt; this.distance += adv;
    this.syncSegments(); this.animateAll(dt); this.updateFx(dt, adv, false); this.updateSparkOnly(dt); this.coreAnimate(dt, adv); this.coreFx(dt);
    if (!F.clean) { F.clean = true; W.wave.visible = false; W.bars.forEach(b => { b.warn.material.opacity = 0; }); this.coreHandsHide(); this.coreClashHide(); this.hover = 0; this.timeScale = 1; W.loss.mesh.visible = false; if (W.hands) W.hands.hands.forEach(h => { h.n.visible = h.arm.visible = h.armGlow.visible = false; h.alive = false; h.respawn = 99; }); }   // 衝擊波、跑道警示都收起來
    // 1) 當機：環亂轉、內核紅白閃、長條掉下去
    if (t < 2.6) {
      W.rings.forEach((r, i) => { r.rotation.x += Math.sin(t * 23 + i) * .08; r.rotation.y += Math.cos(t * 19 + i) * .06; });
      W.inner.material.color.setRGB(1, .55 + .45 * Math.sin(t * 9), .7 + .3 * Math.sin(t * 9));   // 當機：慢慢紅白交替（不閃到刺眼） this.coreBars([1 / 3, 1 / 3, 1 / 3], [], 1 - t / 2.6);
      if (Math.random() < dt * 8) this.explode(CORE.x + (Math.random() - .5) * 18, CORE.y + (Math.random() - .5) * 18, CORE.z + 8, 6, true);
      this.introHud = t > .5 ? {kind: 'subtitle', label: '［FORGE-7］錯誤：無法預測這個人……核心過載，正在關機'} : null;
      if (!F.a) { F.a = true; out.anim = 'idle'; this.shake = .6; }
    } else this.coreBars([0, 0, 0], [], 0);
    // 2) 跑道上剩下的障礙碎成光點消失；核心慢慢降下來，停在主角前面
    if (t > 1.0 && !F.clear) { F.clear = true; for (const g of this.built.values()) for (const rt of g.userData.obstacles) if (!rt.smashed && rt.node.visible) { const wz = rt.lz + g.position.z; if (wz > -60 && wz < 12) this.explode(rt.data.x ?? 0, 1, wz, 4, true); } W.softmax.forEach(b => { b.visible = false; }); }
    if (F.clear) for (const g of this.built.values()) for (const rt of g.userData.obstacles) { rt.node.visible = false; rt.smashed = true; }
    const NEAR = F.near ??= new THREE.Vector3(0, 6.2, PLAYER_Z - 30), ck = ease(clamp01((t - 2.4) / 2.6));
    F.c0 ??= W.core.position.clone(); W.core.position.lerpVectors(F.c0, NEAR, ck); for (const g of this.built.values()) g.visible = !this.arena; W.ringOpen = 1 - .25 * ck; W.eyeOpen = 1 - clamp01((t - 8.2) / .5);
    this.finPos = F.p ??= new THREE.Vector3(px, 0, PLAYER_Z);
    // 3) 路上收集的字母（工程師藏好的「舊版本 AI」碎片）從主角身邊浮起來，一個一個飛進核心，把它修好
    if (t > 4.4 && !F.letters) {
      F.letters = LETTERS.map((ch, i) => {
        const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
        g.fillStyle = 'rgba(10,40,30,.85)'; g.strokeStyle = '#7dffb0'; g.lineWidth = 6; g.beginPath(); for (let k = 0; k < 6; k++) { const a = k / 6 * Math.PI * 2 + Math.PI / 6; g.lineTo(64 + Math.cos(a) * 56, 64 + Math.sin(a) * 56); } g.closePath(); g.fill(); g.stroke();
        g.fillStyle = '#e8fff0'; g.font = 'bold 64px "Segoe UI", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(ch, 64, 68);
        const sp = new THREE.Sprite(new THREE.SpriteMaterial({map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false, fog: false})); sp.scale.setScalar(.01); W.group.add(sp);
        return {sp, t0: 5.1 + i * .42, done: false};
      });
    }
    if (F.letters) {
      const P0 = F.p, fixed = F.letters.filter(q => q.done).length;
      F.letters.forEach((q, i) => {
        const a = i / 7 * Math.PI * 2 + t * 1.6, orbit = tmpV.set(P0.x + Math.cos(a) * 1.1, 1.4 + i * .12 + Math.sin(t * 3 + i) * .08, P0.z + Math.sin(a) * 1.1);
        const appear = ease(clamp01((t - 4.4 - i * .06) / .5)), fly = clamp01((t - q.t0) / .75);
        if (fly <= 0) { q.sp.position.copy(orbit); q.sp.scale.setScalar(.6 * appear); return; }
        if (fly < 1) { const from = q.from ??= orbit.clone(), to = W.core.position, mid = from.clone().lerp(to, .5).add(new THREE.Vector3(0, 4, 0)), e = ease(fly);
          q.sp.position.copy(from).multiplyScalar((1 - e) * (1 - e)).addScaledVector(mid, 2 * e * (1 - e)).addScaledVector(to, e * e); q.sp.scale.setScalar(.6 - .3 * e); return; }
        if (!q.done) { q.done = true; q.sp.visible = false; this.spark(W.core.position.x, W.core.position.y, W.core.position.z + 5, 12, this.fx, 1.2); this.shake = .15; }
      });
      // 修好一個字母，核心就綠一點、平靜一點
      const heal = fixed / 7; W.inner.material.color.setRGB(.7 - .3 * heal + .3 * (1 - heal) * (.5 + .5 * Math.sin(t * 4)), .42 + .55 * heal, .94 - .3 * heal);
      W.rings.forEach((r, i) => r.children[0].material.color.lerp(tmpC.set(i < Math.ceil(heal * 3) ? 0x7dffb0 : 0xd2a0ff), Math.min(1, dt * 3)));
      this.introHud = t > 4.8 && t < 8.6 ? {kind: 'subtitle', label: '工程師藏在路上的舊版本 AI（M L P O W E R）……把它修好！'} : this.introHud?.label?.startsWith('工程師') ? null : this.introHud;
    }
    // 4) 七個都進去了：核心整個亮起來、炸開，再重新組成一顆平靜的綠色核心
    if (t > 8.8 && !F.boom) {
      F.boom = true; out.flash = true; this.shake = .8; W.core.visible = false; W.shards.visible = true;
      F.sh = Array.from({length: 520}, () => ({p: NEAR.clone(), v: new THREE.Vector3().randomDirection().multiplyScalar(5 + Math.random() * 9), s: .3 + Math.random() * .6, home: new THREE.Vector3().randomDirection().multiplyScalar(8).add(NEAR)}));
      for (let i = 0; i < 5; i++) this.explode(NEAR.x + (Math.random() - .5) * 8, NEAR.y + (Math.random() - .5) * 8, NEAR.z + (Math.random() - .5) * 8, 10, true);
    }
    if (F.sh) {
      const k = clamp01((t - 12.3) / 3.2), green = clamp01((t - 9.8) / 3);
      F.sh.forEach((s, i) => {
        if (t < 12.3) { s.p.addScaledVector(s.v, dt); s.v.multiplyScalar(1 - dt * 1.2); s.mid = s.p.clone(); }
        else s.p.lerpVectors(s.mid, s.home, ease(k));   // 重新組成一顆平靜的綠色核心
        const sc = s.s * (1 - .4 * k); W.shards.setMatrixAt(i, tmpM.compose(s.p, tmpQ.setFromEuler(new THREE.Euler(t * (i % 5), t * (i % 3), 0)), tmpS.setScalar(sc)));
        W.shards.setColorAt(i, tmpC.set(i % 3 ? 0xff5cf0 : 0x5ff2ff).lerp(new THREE.Color(i % 4 ? 0x7dffb0 : 0xfff2c8), green));
      });
      W.shards.instanceMatrix.needsUpdate = true; W.shards.instanceColor.needsUpdate = true;
    }
    // 5) 重新開始：天空從紫黑變成清晨的藍綠和金色，主角慢慢降回跑道
    const dawn = clamp01((t - 9.2) / 4);
    const sc = this.scene; if (sc?.fog) { sc.fog.color.set('#070b1a').lerp(this.coreDawn ??= new THREE.Color('#2b5560'), dawn); if (sc.background?.isColor) sc.background.copy(sc.fog.color); }
    this.lightScale = 1 + dawn * .8;
    // 遠方升起的晨光（一大片暖金色的光暈，跟著天色一起亮起來）
    if (dawn > 0 && !F.sun) {
      const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d'), gr = g.createRadialGradient(128, 128, 0, 128, 128, 128);
      gr.addColorStop(0, 'rgba(255,246,220,1)'); gr.addColorStop(.18, 'rgba(255,214,140,.85)'); gr.addColorStop(.5, 'rgba(255,170,110,.25)'); gr.addColorStop(1, 'rgba(255,150,100,0)'); g.fillStyle = gr; g.fillRect(0, 0, 256, 256);
      F.sun = new THREE.Sprite(new THREE.SpriteMaterial({map: new THREE.CanvasTexture(c), fog: false, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0}));
      F.sun.position.set(CORE.x, CORE.y - 4, CORE.z - 150); F.sun.scale.setScalar(150); F.sun.renderOrder = -1; W.group.add(F.sun);
    }
    if (F.sun) F.sun.material.opacity = dawn * .9;
    if (t > 11.8 && t < 15.3) this.introHud = {kind: 'subtitle', label: 'FORGE-7 重新學過了：人不是「不正常的資料」。'};
    else if (t >= 15.3) this.introHud = null;
    if (t > 15.4 && !F.end) { F.end = true; out.banner = '全部完成！'; }
    if (t > CORE_FIN && !F.done) { F.done = true; this.introHud = null; this.mode = 'won'; out.finished = true; }
  };
}

export const CORE_HOOKS = {
  outroLead: 2, lampTop: 12,
  names: {c: 'data_block', S: 'data_pillar'},
  chaseFx() {},
  runTweak: {y: 1, z: 3, look: 2.1, fov: 6},
  tick(dt, out) { this.coreAnimate(dt, this.speed * dt); this.coreFx(dt); this.coreBossTick(dt, out); this.coreLayerTick(dt, out); },
  onAction(action) { return this.coreAction(action); },
  // 競技場的鏡頭：主角身後偏高，看得到整個平台和前面的核心；光束對決時從側面看兩道光束互推
  arenaCam(px, pos, look) {
    const B = this.boss, W = this.cw; if (!B || !W) return null;
    if (B.state === 'finisher' && this.mode === 'run') { const c = W.core.position; pos.set(px * .3 + 6.5, 3.6, PLAYER_Z + 10); look.set(px * .3 + (c.x - px * .3) * .4, 3.2, PLAYER_Z + (c.z - PLAYER_Z) * .42); return {pos, look, rate: 2.5, fov: 54}; }
    pos.set(px * .35, 5.4, PLAYER_Z + 10.5); look.set(px * .15, 2.8, PLAYER_Z - 12);
    const k = B.punch ?? 0; if (k > 0) { pos.lerp(new THREE.Vector3(px * .8, 2.6, PLAYER_Z + 4.5), k * .7); look.lerp(new THREE.Vector3(px, 1, PLAYER_Z - 3), k * .7); }   // 打中破綻：鏡頭往前推
    return {pos, look, rate: k > 0 ? 8 : 4, fov: 50 - 6 * k};
  },
  introLen: CORE_INTRO,
  stepIntro(dt, out) {
    const t = this.modeT, F = this.introFlags, S = this.coreStage(), W = this.coreWorld();
    this.animateAll(dt); this.updateFx(dt, 0, false); this.updateSparkOnly(dt); this.coreAnimate(dt, t > 10.5 ? 0 : 0); this.coreFx(dt);
    for (const g of this.built.values()) g.visible = false;   // 魔王關沒有跑道：一開始就藏起來
    // 1) 從光點組成主角
    if (t < 2.4) {
      this.introHud = {kind: 'upload', label: '正在把你傳進 FORGE-7 的腦袋裡……', pct: Math.min(100, Math.floor(t / 2.2 * 100)), alert: false};
      S.vox.visible = true;
      S.vlist.forEach((v, i) => { const k = ease(clamp01((t - v.d) / 1.5)); tmpV.lerpVectors(v.from, v.to, k).add(new THREE.Vector3(0, 0, PLAYER_Z)); const sc = .07 * (k < 1 ? 1 : Math.max(0, 1 - (t - 1.9) / .4)); S.vox.setMatrixAt(i, tmpM.compose(tmpV, tmpQ.identity(), tmpS.setScalar(sc))); });
      S.vox.instanceMatrix.needsUpdate = true;
    } else { S.vox.visible = false; if (this.introHud?.kind === 'upload') this.introHud = null; }
    if (t > 2.2 && !F.go) { F.go = true; out.anim = 'run'; }
    // 2) 穿過光的隧道、三層神經網路（穿過去時那一層亮起來：前向傳播）
    const s = this.stageS(t);
    for (const L of S.layers) { if (L.lit < 0 && s >= L.d) { L.lit = 0; out.flash = true; this.shake = .3; } if (L.lit >= 0) { L.lit += dt; const k = Math.max(0, 1 - L.lit / 1.2); L.pts.forEach((p, i) => L.im.setColorAt(i, tmpC.set(0x2a5aa8).lerp(new THREE.Color(i % 3 ? 0x9ff6ff : 0xff9cf5), k))); L.im.instanceColor.needsUpdate = true; } }
    S.group.rotation.z = Math.sin(t * .4) * .08;
    // 3) 出口：一道白光，來到 FORGE-7 的面前
    if (t > 10.5 && !F.arena) { F.arena = true; out.flash = true; S.group.visible = false; this.shake = .4; out.anim = 'idle'; this.arena ??= this.coreArena(); }   // 白光之後直接落在核心前面的平台上
    if (F.arena) {
      const k = clamp01((t - 11) / 2.5); W.awake = ease(k);
      this.introHud = t > 11.6 && t < 14.6 ? {kind: 'subtitle', label: '［FORGE-7］已載入你的 2,814 筆動作紀錄。開始預測。'} : null;
    } else W.awake = 0;
    if (t >= CORE_INTRO) { this.introHud = null; S.group.visible = false; this.mode = 'run'; this.modeT = 0; out.anim = 'idle'; }
  },
  introCam(px, runCam, pos, look) {
    const t = this.modeT, s = this.stageS(t), z = PLAYER_Z - s;
    if (t < 2.4) { const a = t * .5; pos.set(Math.sin(a) * 3.2, STAGE_Y + 1.6, PLAYER_Z - Math.cos(a) * 3.2); look.set(0, STAGE_Y + 1.1, PLAYER_Z); return {pos, look, rate: 30, fov: 48}; }
    if (t < 10.5) { const k = clamp01((t - 2.4) / 1.2); pos.set(Math.sin(t * .9) * .5, STAGE_Y + 1.5 + k * .3, z + 3 + k * 3); look.set(0, STAGE_Y + 1.0, z - 12); return {pos, look, rate: 30, fov: 50 + k * 18}; }
    // 在跑道上：先從腳邊往上看著遠方的核心，再升到跑步的鏡頭
    const k = ease(clamp01((t - 13.6) / 1.8));
    pos.set(START_X + 1.2, .7, PLAYER_Z + 4.5); look.set(0, 12, PLAYER_Z - 78);
    const rp = new THREE.Vector3(), rl = new THREE.Vector3(); runCam(START_X, 0); rp.copy(pos); rl.copy(look);
    pos.set(START_X + 1.2, .7, PLAYER_Z + 4.5).lerp(rp, k); look.set(0, 12, PLAYER_Z - 78).lerp(rl, k);
    return {pos, look, rate: t < 10.7 ? 30 : 4, fov: 52 - 18 * k};
  },
  introPose(root, model) {
    const t = this.modeT;
    if (t < 10.5) {
      root.rotation.set(0, Math.PI, 0); root.position.set(0, STAGE_Y + (t > 2.2 ? .5 + Math.sin(t * 3) * .1 : 0), PLAYER_Z - this.stageS(t));
      model.visible = t > 1.7; model.rotation.x = t > 2.2 ? .45 : 0; model.position.y = .08; return;
    }
    root.rotation.set(0, Math.PI, 0); root.position.set(START_X, 0, PLAYER_Z);
  },
  stepOutro(dt, out) { this.coreFinale(dt, out); },
  outroCam(px, runCam, pos, look) {
    const t = this.mode === 'won' ? Math.max(this.modeT, CORE_FIN) : this.modeT, P0 = this.finPos ?? new THREE.Vector3(this.outroX ?? 0, 0, PLAYER_Z), W = this.cw;
    const cp = W?.core.position ?? CORE;
    if (t < 2.4) { pos.set(P0.x + 3, 2.6, PLAYER_Z + 6); look.set(0, 8, PLAYER_Z - 78); return {pos, look, rate: 3, fov: 50}; }   // 看著核心當機
    if (t < 8.8) {   // 主角身後偏低的角度：核心降下來，字母一個個飛進去
      const k = ease(clamp01((t - 2.4) / 6));
      pos.set(P0.x + 2.4 - .8 * k, 1.5 + .4 * k, P0.z + 5.6 - 1.2 * k); look.set(P0.x * .4 + (cp.x - P0.x * .4) * .7, 1.6 + (cp.y - 1.6) * .75, P0.z + (cp.z - P0.z) * .7);
      return {pos, look, rate: 3, fov: 52};
    }
    // 修好之後：繞著主角慢慢轉，背後是重新組起來的綠色核心、清晨的天空
    const a = .45 - (t - 8.8) * .07, r = 6.5;
    pos.set(P0.x + Math.sin(a) * r, 2.1 + .6 * clamp01((t - 13) / 2), P0.z + Math.cos(a) * r); look.set(P0.x * .5, 3 + 2.2 * clamp01((t - 14) / 1.5), P0.z - 20);
    return {pos, look, rate: 2.5, fov: 52};
  },
  outroPose(root, model, px) {
    const t = this.mode === 'won' ? Math.max(this.modeT, CORE_FIN) : this.modeT, P0 = this.finPos ?? new THREE.Vector3(this.outroX ?? px, 0, PLAYER_Z);
    root.rotation.set(0, Math.PI, 0); root.position.copy(P0); model.position.y = .08; model.rotation.x = t > 4.4 && t < 8.8 ? -.12 : 0; model.visible = true;   // 站在跑道上抬頭看
  },
};
