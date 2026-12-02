// 第 4 章後半：岸橋吊上船 → 貨輪甲板 → 衛星天線（結尾）
// 岸橋：碼頭盡頭停著一個 40 呎貨櫃，前方就是貨輪高高的船身。主角跳上貨櫃，吊具降下來扣住，
//   把貨櫃連人吊到 20 多公尺高，沿著吊臂往前送到船上，再放到甲板上；主角從貨櫃前端跳下去，繼續跑。
// 甲板：艙口蓋是跑道，兩側是一層層的甲板貨櫃，再過去是欄杆和海。船隨著浪一直輕輕搖，
//   地上畫著大箭頭的地方船身會大幅傾斜：站在地上會被往低的一側滑一條跑道（跳起來就不會滑）。
// 結尾：船橋上的衛星通訊終端，FORGE-7 正在把權重往外傳；主角把備份模型的線接上去，進入它的潛在空間。
import * as THREE from 'three';
import {Kit} from './props.js';
import {SEG, LANE, LEVEL_LEN, LAST_SEG, PIPE_AT, ZONE_Y} from './level-gen.js';

const PLAYER_Z = 1;
const clamp01 = k => Math.min(1, Math.max(0, k));
const ease = k => k * k * (3 - 2 * k);
const rng = seed => () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const std = o => new THREE.MeshStandardMaterial({roughness: .7, ...o});
const basic = o => new THREE.MeshBasicMaterial(o);
// 吊上船的時間表（秒）
const HO = {land: .9, down0: 1.2, down1: 2.2, lock: 2.4, up0: 2.7, up1: 5.0, go0: 5.0, go1: 7.2, low0: 7.3, low1: 8.5, jump: 8.8, end: 9.5};
const BOX_Z = 23, LAND_Z = 7, HIGH = 22.5, CRANE_Y = 34;

export function installPort2(P) {
  P.shipMats = function () {
    if (this._shm) return this._shm;
    const m = this.portMats();
    const hatch = (() => { const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d'); g.fillStyle = '#3e4a45'; g.fillRect(0, 0, 128, 128); g.fillStyle = '#2f3935'; g.fillRect(0, 0, 128, 4); g.fillRect(0, 0, 4, 128); g.fillStyle = '#4a5752'; for (let x = 12; x < 128; x += 24) g.fillRect(x, 8, 3, 112); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(1 / 2.5, 1 / 2.5); return t; })();
    return this._shm = {
      ...m, hatch: std({map: hatch, roughness: .5, metalness: .35}), deck: std({color: 0x7a2f28, roughness: .7}), rail: std({color: 0xe8ebee, roughness: .5}),
      bridgeWhite: std({color: 0xe9ecef, roughness: .5}), window: std({color: 0x203040, emissive: 0x9fd6ff, emissiveIntensity: .6, roughness: .2}),
      dome: std({color: 0xf4f6f8, roughness: .35}), arrow: basic({color: 0xff6a2a, transparent: true, opacity: .75}),
    };
  };
  P.shipKit = function () { const m = this.shipMats(); const mats = {...m}; m.box.forEach((b, i) => { mats['c' + i] = b; }); return new Kit(mats); };
  // ---------- 甲板 ----------
  P.shipShell = function (g, sg, z0, anim) {
    const m = this.shipMats(), k = this.shipKit(), R = rng(sg.i * 3313 + 1), zc = -SEG / 2;
    k.box('hatch', 7.6, .3, SEG, 0, -.15, zc);
    for (const sx of [-1, 1]) { k.box('deck', 2.6, .2, SEG, sx * 5.1, -.1, zc); k.box('yellow', .14, .02, SEG, sx * 3.85, .01, zc); }
    // 甲板貨櫃（一層層疊上去，有的位置空著，看得到外面的海）、綁貨櫃的走橋
    const boxes = [];
    for (const sx of [-1, 1]) for (let z = -3.125; z > -SEG; z -= 6.25) {   // 每段 4 個、不超出這一段
      if (R() < .15) continue;
      for (let r = 0; r < 3; r++) { const n = 2 + Math.floor(R() * 4) - r; for (let y = 0; y < n; y++) boxes.push({c: Math.floor(R() * 6), x: sx * (7.8 + r * 2.5), y: y * 2.62, z}); }
    }
    this.portBoxes(k, boxes);
    for (const sx of [-1, 1]) for (let z = -6.3; z > -SEG; z -= 12.6) { k.box('yellow', .2, 7.5, .2, sx * 6.4, 3.75, z); k.box('yellow', 2, .15, 1, sx * 7.2, 7.5, z); k.box('steel', .1, 7, .1, sx * 6.4, 3.5, z - .9); }
    for (const sx of [-1, 1]) { k.box('rail', .08, 1.1, SEG, sx * 16.5, .55, zc); k.box('deck', 1.2, 1.5, SEG, sx * 17.1, -.6, zc); }
    // 海（遠遠在下面）
    k.box('water', 120, .1, SEG, 0, -ZONE_Y - 2, zc);
    g.add(k.build(false));
    for (const sx of [-1, 1]) this.sprite(g, this.glowMat.white, sx * 6.4, 7.8, -6.3, 5);
    // 船邊打上來的浪花
    anim.push({type: 'fn', fn: a => { if (Math.random() < .02 && this.mode === 'run') { const sx = Math.random() < .5 ? -1 : 1; this.puff(sx * (15 + Math.random() * 3), 1 + Math.random() * 3, g.position.z - Math.random() * SEG, 6, 1.2, .45); } }});
    if (sg.i === LAST_SEG) this.shipBridge(g, -(LEVEL_LEN - sg.d0) + .2);
  };
  // 最深處：船橋（白色上層建築、整排窗戶）、雷達桅杆、衛星天線罩、通訊終端
  P.shipBridge = function (g, z) {
    const m = this.shipMats(), k = new Kit(m);
    k.box('bridgeWhite', 36, 16, 8, 0, 8, z - 4); for (let x = -16; x <= 16; x += 2) k.box('window', 1.6, 1.2, .05, x, 12, z + .02);
    k.box('steel', .5, 14, .5, 4, 23, z - 3); k.box('steel', 6, .2, .2, 4, 27, z - 3);
    k.box('dark', 2.2, 3.0, 1.0, 0, 1.5, z + .5); k.box('steel', 2.3, .1, 1.1, 0, 3.05, z + .5);
    g.add(k.build());
    const dome = new THREE.Mesh(new THREE.SphereGeometry(2.2, 20, 14), m.dome); dome.position.set(-5, 18.5, z - 3); dome.userData.ownGeo = true; g.add(dome);
    const sc = document.createElement('canvas'); sc.width = 512; sc.height = 256; const st = new THREE.CanvasTexture(sc); st.colorSpace = THREE.SRGBColorSpace;
    const screen = new THREE.Mesh(new THREE.PlaneGeometry(1.8, .9), basic({map: st})); screen.position.set(0, 2.2, z + 1.02); screen.userData.ownGeo = true; g.add(screen);
    const port = new THREE.Mesh(this.geo.box, basic({color: 0x2bd6ff})); port.scale.set(.3, .15, .05); port.position.set(.6, 1.2, z + 1.03); g.add(port);
    this.uplink = {z, sc, st, glow: this.sprite(g, this.glowMat.cyan, 0, 2.2, z + 1.4, 2.6), domeGlow: this.sprite(g, this.glowMat.red, -5, 18.5, z - .6, 3)};
    this.drawUplink(0, 96);
  };
  P.drawUplink = function (phase, pct) {
    const U = this.uplink; if (!U) return; const c = U.sc.getContext('2d'), w = 512, h = 256;
    c.fillStyle = phase >= 2 ? '#e8fbff' : '#04101c'; c.fillRect(0, 0, w, h);
    c.fillStyle = phase >= 2 ? '#0b3550' : '#7fd0ff'; c.font = 'bold 26px Consolas, monospace'; c.fillText('SATCOM · FORGE-7 UPLINK', 22, 44);
    c.font = 'bold 30px "Segoe UI", sans-serif'; c.fillStyle = phase >= 2 ? '#0b3550' : phase === 1 ? '#ffd24a' : '#ff5050';
    c.fillText(phase >= 2 ? '接上了！' : phase === 1 ? '接上備份的 AI…' : '正在把自己傳出去', 22, 110);
    c.strokeStyle = '#2b3d52'; c.lineWidth = 4; c.strokeRect(22, 150, 468, 40);
    c.fillStyle = phase >= 2 ? '#2bd6ff' : '#ff5050'; c.fillRect(26, 154, 460 * pct / 100, 32);
    c.fillStyle = phase >= 2 ? '#0b3550' : '#cfe6ff'; c.font = 'bold 24px Consolas, monospace'; c.fillText(phase >= 2 ? 'LINK  ✓' : `${pct}%`, 22, 230);
    U.st.needsUpdate = true;
  };

  // ---------- 甲板的道具 ----------
  // c：艙口蓋之間的低矮邊框（黃色鋼板）
  P.ob_port2_c = function (rt, node, o, z0) {
    const m = this.shipMats(), k = new Kit(m), x = o.x, z = o.z + z0;
    k.box('hatch', 2.1, 1.0, 2.0, x, .5, z); k.box('yellow', 2.12, .14, 2.02, x, 1.02, z); for (const dz of [-.7, 0, .7]) k.box('dark', .2, .1, .2, x - .6, 1.1, z + dz);
    node.add(k.build());
  };
  // S：甲板上兩個疊起來的小儲物櫃（撞倒會往前散）
  P.ob_port2_S = function (rt, node, o, z0) {
    const m = this.shipMats(); rt.solids = [];
    for (let i = 0; i < 2; i++) { const k = new Kit(m); k.box(i ? 'rail' : 'yellow', 2.0, 1.12, 2.2, 0, .56, 0); k.box('dark', 2.02, .08, 2.22, 0, 1.095, 0); k.box('dark', .5, .5, .03, .4, .6, 1.11); const p = k.build(); p.position.set(o.x, i * 1.14, o.z + z0); node.add(p); rt.solids.push(p); }
  };
  // Z：綁貨櫃的鋼索（從兩側的固定座拉過艙口蓋）
  P.ob_port2_Z = function (rt, node, o, z0) {
    const m = this.shipMats(), k = new Kit(m), wz = o.z + z0;
    for (const sx of [-1, 1]) k.box('yellow', .4, .9, .4, sx * 4.3, .45, wz);
    node.add(k.build());
    for (const dz of [-.08, .08]) { const tube = new THREE.Mesh(new THREE.CylinderGeometry(.04, .04, 8.6, 6), m.steel); tube.rotation.z = Math.PI / 2; tube.position.set(0, .72 + dz, wz + dz); tube.userData.ownGeo = true; node.add(tube); }
    this.sprite(node, this.glowMat.amber, -4.3, 1.0, wz, .6); this.sprite(node, this.glowMat.amber, 4.3, 1.0, wz, .6);
    rt.upd = () => {};
  };
  // O：船身大幅傾斜。地上畫著往低處的大箭頭；靠近時整艘船開始往那邊倒（畫面跟著斜）
  P.ob_port2_O = function (rt, node, o, z0) {
    const m = this.shipMats(), wz = o.z + z0;
    const ag = this.shipArrowGeo ??= (() => { const s = new THREE.Shape([new THREE.Vector2(-1, -.4), new THREE.Vector2(.2, -.4), new THREE.Vector2(.2, -.9), new THREE.Vector2(1.2, 0), new THREE.Vector2(.2, .9), new THREE.Vector2(.2, .4), new THREE.Vector2(-1, .4)]); const g = new THREE.ShapeGeometry(s); g.rotateX(-Math.PI / 2); return g; })();
    for (const x of [-2.5, 0, 2.5]) for (const dz of [-1.6, 1.6]) { const a = new THREE.Mesh(ag, m.arrow); a.position.set(x, .03, wz + dz); a.scale.x = o.dir; node.add(a); }
    rt.lzo = wz;
    rt.upd = function (rt, gz) {
      const wz = rt.lzo + gz;
      if (wz > -34 && !rt.rolling) { rt.rolling = true; this.portRoll = {dir: rt.data.dir, t: 0}; }
      if (!rt.done && wz > PLAYER_Z - .5) {
        rt.done = true; this.shake = Math.max(this.shake, .25);
        const lane = this.lastLane - 1;
        if (this.body.grounded && this.body.y < .3 && Math.abs(lane + rt.data.dir) <= 1) { this._push = rt.data.dir; this.puff(lane * LANE, .4, PLAYER_Z, 2, .6, .4); }
      }
    };
  };
  // 船一直隨浪輕輕搖；O 那一段大幅傾斜（約 2.6 秒）
  P.shipTick = function (dt) {
    if (this.baseY < 1 || this.mode !== 'run') { this.camRoll = 0; return; }
    let r = Math.sin(this.time * .9) * .025;
    const R = this.portRoll;
    if (R) { R.t += dt; const k = R.t < 1.6 ? ease(clamp01(R.t / 1.6)) : 1 - ease(clamp01((R.t - 2.0) / .8)); r += R.dir * -.14 * k; if (R.t > 2.8) this.portRoll = null; }
    this.camRoll = r;
  };

  // ---------- 岸橋：碼頭盡頭 → 吊上船 ----------
  P.portHoistRig = function () {
    const m = this.shipMats(), group = new THREE.Group(), Y = ZONE_Y; this.runRoot.add(group);
    const k = this.shipKit();
    // 碼頭邊、海、貨輪的船尾（船身一路升到甲板）
    k.box('concrete', 40, 1.6, 1.2, 0, -.8, 16.6); k.box('yellow', 40, .2, .3, 0, .1, 16.2);
    for (let x = -12; x <= 12; x += 6) k.box('rubber', 1.4, 1.6, .6, x, -.9, 15.9);
    k.box('water', 80, .1, 4, 0, -2.2, 15.2);
    k.box('hull', 34, Y + 2.0, 14.5, 0, (Y - 2.2) / 2 - .1, 7.25); k.box('deck', 34, .2, 14.5, 0, Y - .1, 7.25);   // 船身頂面比甲板低一點（不會兩個面疊在一起閃爍）
    k.box('rail', 34, 1.1, .08, 0, Y + .55, 14.45);
    // 岸橋：兩隻腳跨在碼頭上，大樑、往船上伸的吊臂
    for (const x of [-11, 11]) { k.box('crane', 1, CRANE_Y, 1, x, CRANE_Y / 2, 26); k.box('crane', 1, CRANE_Y, 1, x, CRANE_Y / 2, 34); }
    k.box('crane', 24, 2, 2, 0, CRANE_Y + 1, 30); k.box('crane', 2.4, 2, 50, -2.6, CRANE_Y + 1, 10); k.box('crane', 2.4, 2, 50, 2.6, CRANE_Y + 1, 10);
    k.box('craneRed', 5, 4, 5, 0, CRANE_Y + 4, 30);
    group.add(k.build(false));
    for (const z of [0, 20]) this.sprite(group, this.glowMat.white, 0, CRANE_Y - .5, z, 6);
    // 要搭的那個 40 呎貨櫃、吊具、小車與鋼索
    const box = new THREE.Group(), kb = this.portKit(); this.portBoxes(kb, [{c: 2, x: 0, y: 0, z: 0, len: 12.2}]); box.add(kb.build()); box.position.set(0, 0, BOX_Z); group.add(box);
    const spreader = new THREE.Group(), ks = new Kit(m); for (const sx of [-1, 1]) ks.box('yellow', .25, .4, 12.4, sx * 1.15, .2, 0); for (const dz of [-6, 6]) ks.box('yellow', 2.6, .5, .5, 0, .25, dz); ks.box('dark', 1.4, .8, 1.6, 0, .8, 5.2); ks.box('yellow', 2.6, .3, .4, 0, .2, 5.2); spreader.add(ks.build());   // 中間空著（主角站在貨櫃頂上）
    const trolley = new THREE.Group(), kt = new Kit(m); kt.box('craneRed', 6, 1.4, 4, 0, 0, 0); trolley.add(kt.build());
    group.add(spreader, trolley);
    const cables = [-1, 1].map(sx => { const c = new THREE.Mesh(this.geo.cyl, m.dark); c.scale.set(.05, 1, .05); c.position.x = sx * .8; group.add(c); return c; });
    const lockGlow = this.sprite(spreader, this.glowMat.red, 1.4, .6, 5.8, 0);
    return {group, box, spreader, trolley, cables, lockGlow};
  };
  P.portHoistPose = function (boxY, boxZ, sprY) {
    const R = this.rig; R.box.position.set(0, boxY, boxZ); R.spreader.position.set(0, sprY, boxZ); R.trolley.position.set(0, CRANE_Y - .4, boxZ);
    for (const c of R.cables) { const len = CRANE_Y - .4 - (sprY + .9); c.scale.y = Math.max(.1, len); c.position.set(c.position.x, sprY + .9 + len / 2, boxZ); }
  };

  // ---------- 結尾：接上衛星通訊終端 ----------
  P.stepOutroPort = function (dt, out) {
    const t = this.modeT, px = this.outroX ?? 0, stopAt = LEVEL_LEN - 3.2;
    const v = Math.max(0, Math.min(this.speed, (stopAt - this.distance) * 3));
    this.speed = v; const adv = v * dt; this.distance += adv;
    this.syncSegments(); this.animateAll(dt); this.updateFx(dt, adv, false); this.updateSparkOnly(dt); this.portWeather(dt, out);
    this.outroX = px + (.6 - px) * Math.min(1, dt * 3);
    const f = this.portFlags ??= {}, U = this.uplink;
    if (U && !f.p) { f.p = 96; this.drawUplink(0, 96); }
    if (U && t > .7 && f.p < 99) { f.p = Math.min(99, 96 + Math.floor((t - .7) * 4)); this.drawUplink(0, f.p); }
    if (t > 1.1 && !f.jump) { f.jump = true; out.anim = 'jump'; }
    if (t > 1.45 && !f.plug && U) { f.plug = true; this.spark(.6, 1.2, PLAYER_Z - 1.9, 16, this.fx, 1); this.shake = .3; this.drawUplink(1, 99); U.glow.material = this.glowMat.amber; }
    if (t > 2.0 && !f.idle) { f.idle = true; out.anim = 'idle'; }
    if (t > 2.9 && !f.link && U) { f.link = true; this.drawUplink(2, 100); U.glow.material = this.glowMat.cyan; U.domeGlow.material = this.glowMat.cyan; out.flash = true; this.shake = .4; }
    if (t > 3.2 && !f.cap) { f.cap = true; out.banner = '連進 FORGE-7 了！'; }
    if (t > 3.4) this.lightScale = 1 + clamp01((t - 3.4) / 2.4) * 3;   // 畫面慢慢變白
    if (t > 6.2 && !f.done) { f.done = true; this.mode = 'won'; out.finished = true; }
  };
}

export const PORT2_HOOKS = {
  rideAt() { return PIPE_AT - BOX_Z - 7; },
  buildRig() { return this.portHoistRig(); },
  startRide(out) { out.anim = 'jump'; this.ride.speed0 = this.speed; out.setLane = 0; this.ride.x0 = this.ride.x; },
  stepRide(dt, px, out) {
    const R = this.ride, t = this.modeT, F = R.flags, rig = this.rig; if (!rig) return;
    this.portWeather(dt, out);
    // 1) 跳上貨櫃、跑到中間停下
    const toMid = PIPE_AT - BOX_Z - this.distance;
    if (t < HO.land) { this.speed = Math.max(2, R.speed0 * (1 - t / HO.land)); this.distance += Math.min(this.speed * dt, Math.max(0, toMid)); }
    const jumpK = clamp01(t / .45), standY = 2.62;
    let boxY = 0, sprY = CRANE_Y - 6;
    if (t > HO.land && !F.idle) { F.idle = true; out.anim = 'idle'; }
    // 2) 吊具降下來扣住
    sprY = CRANE_Y - 6 - (CRANE_Y - 6 - 2.62) * ease(clamp01((t - HO.down0) / (HO.down1 - HO.down0)));
    if (t > HO.lock && !F.lock) { F.lock = true; this.shake = .3; this.spark(0, 2.8, PLAYER_Z - 5, 10, this.fx, 1); this.spark(0, 2.8, PLAYER_Z + 5, 10, this.fx, 1); rig.lockGlow.scale.setScalar(1.2); rig.lockGlow.material = this.glowMat.green; }
    // 3) 往上吊、沿著吊臂往前送、放到甲板上
    const up = ease(clamp01((t - HO.up0) / (HO.up1 - HO.up0))), go = ease(clamp01((t - HO.go0) / (HO.go1 - HO.go0))), low = ease(clamp01((t - HO.low0) / (HO.low1 - HO.low0)));
    boxY = HIGH * up - (HIGH - ZONE_Y) * low;
    const fwd = (BOX_Z - LAND_Z) * go;
    if (t > HO.go0) this.distance = PIPE_AT - BOX_Z + fwd;   // 貨櫃往前送：世界往後退，主角留在畫面中間
    if (t > HO.up0) sprY = boxY + 2.62;
    const boxZ2 = t < HO.go0 ? BOX_Z : t < HO.go1 ? PIPE_AT - this.distance : LAND_Z;   // 貨櫃一直在主角腳下（rig 座標）
    this.syncSegments(); this.portHoistPose(boxY, boxZ2, sprY);
    if (up > 0 && up < 1) this.shake = Math.max(this.shake, .05);
    if (low >= 1 && !F.down) { F.down = true; this.shake = .45; this.puff(0, ZONE_Y + .3, PLAYER_Z, 6, 1.2, .5); }
    // 主角站在貨櫃頂上；最後從貨櫃前端跳下甲板
    const onTop = boxY + standY * clamp01(jumpK * 1.2);
    let y = t < .45 ? standY * Math.sin(jumpK * Math.PI / 2) + boxY : onTop;
    if (t > HO.jump) {
      if (!F.hop) { F.hop = true; out.anim = 'jump'; R.hopD = this.distance; }
      const k = clamp01((t - HO.jump) / .6); y = THREE.MathUtils.lerp(ZONE_Y + standY, ZONE_Y, k) + Math.sin(k * Math.PI) * 1.2; this.distance = R.hopD + 7.5 * k;
    }
    this.baseY = y;
    if (t > HO.end - .3 && !F.go) { F.go = true; out.anim = 'run'; out.tip = '看到地上的箭頭就跳，不然會滑走'; }
    this.animateAll(dt); this.updateFx(dt, 0, false); this.updateSparkOnly(dt);
    if (t > HO.end) { this.speed = 8; this.endRide(out); }
  },
  rideCam(px, runCam, pos, look) {
    const by = this.baseY, t = this.modeT;
    if (t < 1.3 || t > HO.end - .4) { runCam(px * 0, 0); return {pos, look, rate: 4}; }
    if (t < HO.go0) { const k = clamp01((t - 1.3) / (HO.go0 - 1.3)); pos.set(-8.5, by + 2.5 + k * 3, PLAYER_Z + 9 - k * 3); look.set(0, by + 1.5, PLAYER_Z - 2); return {pos, look, rate: 3, fov: 50}; }   // 側面：看著貨櫃被吊起來，船身就在前面
    if (t < HO.low1) { const k = clamp01((t - HO.go0) / (HO.low1 - HO.go0)); pos.set(-8.5 + k * 4, by + 6 - k * 2, PLAYER_Z + 8 - k * 2); look.set(0, by - 2, PLAYER_Z - 10); return {pos, look, rate: 3, fov: 52}; }   // 高處：暴風雨裡的貨輪甲板
    pos.set(-4, by + 4, PLAYER_Z + 8); look.set(0, by + 1, PLAYER_Z - 6); return {pos, look, rate: 4, fov: 48};
  },
  ridePose(root, model) {
    root.rotation.set(0, Math.PI, 0); root.position.set(this.modeT < 1 ? THREE.MathUtils.lerp(this.ride?.x0 ?? 0, 0, clamp01(this.modeT / .6)) : 0, this.baseY, PLAYER_Z);
  },
  tick(dt, out) { this.portWeather(dt, out); this.shipTick(dt); },
  stepOutro(dt, out) { this.stepOutroPort(dt, out); },
  outroCam(px, runCam, pos, look) {
    const by = this.baseY, t = this.modeT + (this.mode === 'won' ? 6.2 : 0), x = this.outroX ?? 0;
    if (t < 1) { runCam(x, 0); return {pos, look, rate: 5}; }
    if (t < 3.0) { pos.set(x - 3.6, by + 2.2, PLAYER_Z + .6); look.set(x + .2, by + 1.7, PLAYER_Z - 2.2); return {pos, look, rate: 4, fov: 48}; }
    const k = ease(clamp01((t - 3.0) / 2.5));   // 往上看：衛星天線罩亮起來，畫面變白
    pos.set(x - 3.6 + k * 2, by + 2.2 + k * 1.5, PLAYER_Z + .6 + k * 3); look.set(-3 * k, by + 1.8 + k * 14, PLAYER_Z - 3 - k * 2);
    return {pos, look, rate: 3, fov: 48 + k * 6};
  },
  outroPose(root, model, px) {
    const tt = this.modeT + (this.mode === 'won' ? 6.2 : 0), jy = Math.sin(clamp01((tt - 1.1) / .7) * Math.PI) * .7;
    root.rotation.set(0, Math.PI, 0); root.position.set(this.outroX ?? px, this.baseY + jy, PLAYER_Z);
  },
};
