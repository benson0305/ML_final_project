// 第 2 章資料中心：專屬道具、開場（監視器視角的異常偵測）、中段事件（主照明被切斷）、結尾（緊急斷電）
//   c 伺服器推車（跳）  S 還包著防塵膜、放在棧板上的新機櫃（換道；撞到會整座往前倒，之後可以踩過去）
//   H 伺服器升降機（換道）  T 機櫃列頂上的維修走道（從鋼梯走上去）  M 迎面開來、載著整座機櫃的搬運機器人
//   W 斷掉的 LED 燈條  F 天花板線槽  Q 倒下的機櫃  J 熱通道出風口  Z 地面安全雷射（後四種在 themes.js）
import * as THREE from 'three';
import {Kit} from './props.js';
import {MEZZ, LEVEL_LEN, eventAt, EVENTS, THEME, PIPE_AT, LANE, ROW} from './level-gen.js';
import {audio, now, chime, zap} from './audio.js';

const PLAYER_Z = 1, START_X = 2.5;
const THEME_IS = () => THEME;
const clamp01 = k => Math.min(1, Math.max(0, k));
const ease = k => k * k * (3 - 2 * k);
const std = o => new THREE.MeshStandardMaterial({roughness: .7, ...o});

export function installDC(P) {
  P.dcDroneM = function () {
    return this._dciM ??= {
      body: std({color: 0x22262e, metalness: .5, roughness: .4}), arm: std({color: 0x3a404a, metalness: .4, roughness: .5}),
      prop: new THREE.MeshBasicMaterial({color: 0xaab4c0, transparent: true, opacity: .35, depthWrite: false}),
      eye: new THREE.MeshBasicMaterial({color: 0x39e6ff}), tip: new THREE.MeshBasicMaterial({color: 0xff4040}),
      ring: new THREE.MeshBasicMaterial({color: 0x39e6ff, transparent: true, opacity: .85, blending: THREE.AdditiveBlending, depthWrite: false}),
      beam: new THREE.MeshBasicMaterial({color: 0x39e6ff, transparent: true, opacity: .12, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide}),
      line: new THREE.LineBasicMaterial({color: 0xff3a3a}),
      slat: std({color: 0xd5dbe2, emissive: 0x3a3f46, metalness: .3, roughness: .5}), housing: std({color: 0x7a828c, metalness: .4, roughness: .45}), hazard: std({color: 0xf2c230, roughness: .6}),
    };
  };
  // ---------- 第 2 章開場：巡檢無人機 + 掃描光環 + 偵測框 + 防火捲門 ----------
  P.dcIntroRig = function () {
    const g0 = this.built.get(0) ?? this.built.values().next().value, oz = g0.position.z, by = this.baseY;
    const M = this.dcDroneM();
    if (!M.slat.map) {   // 捲門的橫條紋
      const c = document.createElement('canvas'); c.width = 8; c.height = 64; const x = c.getContext('2d');
      x.fillStyle = '#b5bdc6'; x.fillRect(0, 0, 8, 64); x.fillStyle = '#6b737d'; x.fillRect(0, 0, 8, 6); x.fillStyle = '#d6dde4'; x.fillRect(0, 6, 8, 3);
      M.slat.map = new THREE.CanvasTexture(c); M.slat.map.colorSpace = THREE.SRGBColorSpace; M.slat.map.wrapS = M.slat.map.wrapT = THREE.RepeatWrapping; M.slat.needsUpdate = true;
    }
    const root = new THREE.Group(); root.position.set(0, by, -oz); g0.add(root);   // 掛在第一段上（跟著世界一起往後移）
    // 無人機：機身、四支臂、四個旋翼、下方的鏡頭（眼睛）
    const drone = new THREE.Group(), k = new Kit({body: M.body, arm: M.arm, tip: M.tip});
    k.box('body', .46, .12, .46, 0, 0, 0); k.box('body', .26, .1, .3, 0, .1, 0);
    for (const a of [Math.PI / 4, -Math.PI / 4]) k.box('arm', 1.0, .05, .06, 0, .02, 0, 0, a, 0);
    for (const [x, z] of [[.36, .36], [-.36, .36], [.36, -.36], [-.36, -.36]]) { k.cyl('arm', .05, .1, x, .07, z, 0, 0, 0, 8); k.box('tip', .05, .03, .05, x, -.03, z); }
    drone.add(k.build());
    for (const [x, z] of [[.36, .36], [-.36, .36], [.36, -.36], [-.36, -.36]]) { const p = new THREE.Mesh(new THREE.CylinderGeometry(.24, .24, .012, 20), M.prop); p.position.set(x, .135, z); p.userData.ownGeo = true; drone.add(p); }
    const eye = new THREE.Mesh(new THREE.SphereGeometry(.1, 14, 10), M.eye); eye.position.y = -.12; eye.userData.ownGeo = true; drone.add(eye);
    drone.position.set(START_X - .9, 7.5, PLAYER_Z - 2.3); root.add(drone);
    // 掃描光環和光錐（從鏡頭往下照到光環）
    const ring = new THREE.Mesh(new THREE.TorusGeometry(.62, .025, 8, 48).rotateX(Math.PI / 2), M.ring); ring.userData.ownGeo = true; ring.visible = false; root.add(ring);
    const beam = new THREE.Mesh(new THREE.ConeGeometry(1, 1, 32, 1, true).translate(0, -.5, 0).rotateX(-Math.PI / 2), M.beam); beam.userData.ownGeo = true; beam.visible = false; root.add(beam);
    // 偵測框：紅色的 3D 外框（就像物件偵測畫出來的框）
    const box = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(1.15, 2.05, .9)), M.line); box.position.set(START_X, 1.02, PLAYER_Z); box.userData.ownGeo = true; box.visible = false; root.add(box);
    // 防火捲門：在主角身後 9.5 m，橫過整條主走道
    const sz = PLAYER_Z + 9.5, hk = new Kit({housing: M.housing, hazard: M.hazard});
    hk.box('housing', 15.6, .7, .7, 0, 4.65, sz); for (const sx of [-1, 1]) hk.box('housing', .3, 4.3, .4, sx * 7.75, 2.15, sz);
    root.add(hk.build());
    const door = new THREE.Mesh(new THREE.BoxGeometry(15.2, 1, .08), M.slat); door.userData.ownGeo = true; door.position.set(0, 4.3, sz); door.scale.y = .001; root.add(door);
    const bar = new THREE.Mesh(new THREE.BoxGeometry(15.24, .12, .14), M.hazard); bar.userData.ownGeo = true; bar.position.set(0, 4.24, sz); root.add(bar);
    const beacon = this.sprite(root, this.glowMat.red, 0, 5.15, sz - .4, .1);
    return {root, drone, eye, ring, beam, box, door, bar, beacon, sz, M};
  };
  P.dcIntroDrone = function (D, t, dt) {
    const {drone, eye, ring, beam, box, M} = D, px = START_X, pz = PLAYER_Z;
    // 2.4–3.2 從天花板降下；之後在主角面前輕輕上下浮動；警報響了之後往前方飛走（帶路去追）
    const down = ease(clamp01((t - 2.4) / .8)), away = ease(clamp01((t - T_WAVE - .6) / 1.6));
    drone.position.set(px - .9 + away * 1.5, 7.5 - 5.25 * down + Math.sin(t * 3.1) * .05 + away * 2.4, pz - 2.3 - away * 26);
    drone.rotation.set(-.25 * away + Math.sin(t * 2.3) * .03, .45 * (1 - away), Math.sin(t * 1.7) * .04 + (t > 4.55 && t < T_WAVE + .6 ? Math.sin(t * 30) * .03 : 0));
    drone.visible = t > 2.3;
    for (const p of drone.children) if (p.material === M.prop) p.rotation.y += dt * 40;
    // 3.3–4.4 掃描：光環從頭頂掃到腳再回到胸口
    const u = clamp01((t - 3.3) / 1.1), scanning = t > 3.3 && t < 4.6;
    const ry = u < .75 ? 2.05 - 2.0 * ease(u / .75) : .05 + 1.0 * ease((u - .75) / .25);
    ring.visible = beam.visible = scanning; ring.position.set(px, ry, pz); ring.scale.setScalar(1 + .06 * Math.sin(t * 20));
    const alert = t > 4.45, col = alert ? 0xff3a3a : 0x39e6ff;
    M.eye.color.setHex(col); M.ring.color.setHex(col); M.beam.color.setHex(col);
    if (scanning) {
      const ep = new THREE.Vector3(); eye.getWorldPosition(ep); D.root.worldToLocal(ep);
      const tgt = new THREE.Vector3(px, ry, pz), dist = ep.distanceTo(tgt);
      beam.position.copy(ep); beam.lookAt(D.root.localToWorld(tgt.clone())); beam.scale.set(.62, .62, dist);
    }
    // 4.45 判定為異常：紅框閃兩下後一直亮著，直到主角跑走
    box.visible = alert && t < T_WAVE + 1.4 && (t > 4.85 || Math.sin(t * 40) > 0);
    box.scale.setScalar(1 + .25 * (1 - ease(clamp01((t - 4.45) / .25))));
    if (alert && !D.beeped) { D.beeped = true; this.shake = .1; this.spark(px - .9, 2.5, pz - 2.3, 6); }
  };
  P.dcIntroShutter = function (D, t) {
    // 警報後 0.15 秒開始往下，1 秒內碰到地面（有一點回彈），落地時一陣灰塵
    const k = clamp01((t - T_WAVE - .15) / 1.0), h = 4.3 * (k < .85 ? (k / .85) ** 2 : 1 - .03 * Math.sin((k - .85) / .15 * Math.PI));
    D.door.scale.y = Math.max(.001, h); D.door.position.y = 4.3 - h / 2; D.bar.position.y = 4.3 - h - .06 + (h > 4.2 ? .06 : 0);
    D.M.slat.map.repeat.set(1, Math.max(.01, h / .16));
    D.beacon.scale.setScalar(t > T_WAVE && t < INTRO ? ((t * 2.5) % 1 < .5 ? 1.4 : .25) : .1);
    if (k >= .85 && !D.slam) { D.slam = true; this.shake = .35; for (const x of [-5, -1.5, 2, 5.5]) this.puff(x, .4, D.sz, 2.2, 1.4, .5); }
  };
  P.dcMats = function () {
    if (this._dcm) return this._dcm;
    const t = this.themeMats();
    return this._dcm = {
      ...t, steel: std({color: 0xb7bdc6, metalness: .7, roughness: .3}), dark: std({color: 0x1b1e24, metalness: .3, roughness: .5}),
      caster: std({color: 0x2a2c31, roughness: .9}), server: t.rackFront, serverTop: std({color: 0x2c3038, metalness: .5, roughness: .35}),
      film: new THREE.MeshStandardMaterial({color: 0xdfe8f2, transparent: true, opacity: .42, roughness: .12, metalness: .1, depthWrite: false}),
      pallet: std({color: 0x9c7446, roughness: .9}), yellow: std({color: 0xf2b21b, roughness: .5}), hazard: this.pm.hazard,
      grating: this.pm.grating, agv: std({color: 0xe9ecef, roughness: .4, metalness: .2}), agvDark: std({color: 0x30343c, roughness: .6}),
      lampCyan: new THREE.MeshBasicMaterial({color: 0x9ff0ff}), redLed: new THREE.MeshBasicMaterial({color: 0xff3a2a}), greenLed: new THREE.MeshBasicMaterial({color: 0x3dff8a}),
    };
  };
  // c：伺服器推車（不鏽鋼推車、四個腳輪、推把，上面放著兩台伺服器和一箱硬碟）
  // G：高架地板被掀開的維修孔：底下是一捆捆電纜，掀起來的地板斜靠在洞邊，旁邊兩個小三角錐（跳過去）
  P.ob_dc_G = function (rt, node, o, z0) {
    const m = this.themeMats(), x = o.x, z = o.z + z0;
    const k = new Kit({dark: this._dcHoleM ??= new THREE.MeshBasicMaterial({color: 0x07090c}), lane: m.dcLane, edge: m.rackEnd, blue: m.cableBlue, cable: m.cable, tray: m.tray,
      cone: this._dcConeM ??= std({color: 0xff6a1a, roughness: .6}), white: this._dcConeW ??= std({color: 0xf2f2ee})});
    k.box('dark', 2.2, .02, 1.84, x, .004, z);
    for (const e of [-1, 1]) { k.box('edge', 2.3, .06, .06, x, .02, z + e * .95); k.box('edge', .06, .06, 1.96, x + e * 1.13, .02, z); }
    k.box('blue', 1.6, .05, .12, x - .1, .03, z - .3, 0, .2, 0); k.box('cable', 1.4, .05, .12, x + .1, .03, z + .25, 0, -.15, 0);   // 從洞裡拉出來的線（貼在洞口上）
    k.box('lane', .6, .04, .6, x - .55, .32, z + 1.05, 1.0, 0, 0);   // 掀起來的那塊地板斜靠在洞邊
    for (const e of [-1, 1]) { k.add('cone', this._dcConeG ??= new THREE.ConeGeometry(.15, .42, 10), x + e * 1.0, .23, z - 1.08); k.cyl('white', .09, .07, x + e * 1.0, .26, z - 1.08, 0, 0, 0, 10); k.box('cone', .26, .03, .26, x + e * 1.0, .015, z - 1.08); }
    node.add(k.build());
  };
  // ---------- 第 2 章前半段：一直飛在你前方的巡檢無人機 ----------
  // 開場那台無人機飛走之後並沒有離開：它一直停在你前方 14 m、4 m 高的地方，紅色的眼睛盯著你。
  // 前方的路上它會「投射」兩種東西（都是地圖上固定的格子，保證有路可走）：
  //   U 全像防火牆：一面紅色的六角格光牆（高，換道）     E 電磁脈衝（EMP）地雷：地上一圈藍色電弧（矮，跳過去）
  // 它在東西前方 40 多公尺時就開火投射，所以你一定先看到東西才會碰到。到了貨梯前面它就往上飛走。
  P.dcDroneRig = function () {
    if (this.dcd) return this.dcd;
    const M = this.dcDroneM(), root = new THREE.Group(); this.runRoot.add(root);
    const drone = new THREE.Group(), k = new Kit({body: M.body, arm: M.arm, tip: M.tip}), A = .62; root.add(drone);
    k.box('body', .8, .2, .8, 0, 0, 0); k.box('body', .46, .16, .52, 0, .17, 0); k.box('arm', .5, .08, .14, 0, -.14, .38);
    for (const a of [Math.PI / 4, -Math.PI / 4]) k.box('arm', 1.75, .07, .1, 0, .04, 0, 0, a, 0);
    for (const [px, pz] of [[A, A], [-A, A], [A, -A], [-A, -A]]) { k.cyl('arm', .08, .16, px, .12, pz, 0, 0, 0, 8); k.box('tip', .08, .05, .08, px, -.03, pz); }
    for (const sx of [-1, 1]) k.box('arm', .06, .34, .06, sx * .3, -.25, 0);
    drone.add(k.build()); drone.scale.setScalar(1.6);
    const propG = new THREE.CylinderGeometry(.42, .42, .012, 20), props = [[A, A], [-A, A], [A, -A], [-A, -A]].map(([px, pz]) => { const p = new THREE.Mesh(propG, M.prop); p.position.set(px, .22, pz); drone.add(p); return p; });
    const eye = new THREE.Mesh(new THREE.SphereGeometry(.16, 14, 10), new THREE.MeshBasicMaterial({color: 0xff3a3a})); eye.position.set(0, -.14, .48); drone.add(eye);
    const glow = this.sprite(drone, this.glowMat.red, 0, -.14, .56, .9);
    // 探照燈：往前下方照的光錐（燈熄的時候特別明顯）
    const lamp = new THREE.Mesh(new THREE.ConeGeometry(2.4, 9, 32, 1, true).translate(0, -4.5, 0), new THREE.MeshBasicMaterial({color: 0xff6a6a, transparent: true, opacity: .05, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide}));
    root.add(lamp);
    // 投射光束（同時最多 3 道）
    const beamM = new THREE.MeshBasicMaterial({color: 0xff4a6a, transparent: true, opacity: .9, blending: THREE.AdditiveBlending, depthWrite: false});
    const beams = Array.from({length: 4}, () => { const b = new THREE.Mesh(new THREE.CylinderGeometry(.1, .1, 1, 10, 1, true).translate(0, .5, 0), beamM.clone()); b.visible = false; root.add(b); return {b, t: 9}; });
    const box = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(1.4, 2.5, 1.1)), new THREE.LineBasicMaterial({color: 0xff3a3a})); box.visible = false; root.add(box);   // 鎖定框
    const reticle = new THREE.Mesh(new THREE.RingGeometry(.9, 1.1, 4, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({color: 0xff3a3a, transparent: true, opacity: .8, blending: THREE.AdditiveBlending, depthWrite: false})); reticle.visible = false; root.add(reticle);
    return this.dcd = {root, drone, props, eye, glow, lamp, beams, box, reticle, pos: new THREE.Vector3(START_X + .6, 4.65, PLAYER_Z - 28), x: 0, on: false, gone: 0, seen: {}};
  };
  P.resetDcDrone = function () { if (this.dcd) { this.dcd.root.parent?.remove(this.dcd.root); this.dcd.root.traverse(o => { o.geometry?.dispose?.(); }); this.dcd = null; } };
  // 每一幀：無人機有三種狀態
  //   hover：停在你前方 12 m 的半空中，探照燈在地上掃
  //   dash ：要在前面放東西時，衝到那一格的上方、往下打出投射光束（防火牆、EMP 地雷就是它放的），再飛回來
  //   lock ：鎖定你：飛到你那條跑道的正前方，紅色鎖定框框住你、嗶嗶嗶三聲，接著往那條跑道開火（要換道）
  P.dcDroneTick = function (dt, out) {
    if (THEME_IS() !== 'dc') return;
    const D = this.dcd; if (!D) return;
    const d = this.distance, t = this.time, leave = clamp01((d - (PIPE_AT - 50)) / 25);
    D.root.visible = leave < 1;
    const floor = this.onTrain ? 2.6 : 0; D.floor = (D.floor ?? floor) + (floor - (D.floor ?? floor)) * Math.min(1, dt * 2);
    const lane = this.lastLane, px = (lane - 1) * LANE;
    D.mode ??= 'hover'; D.cd = (D.cd ?? 6) - dt;
    let target, rate = 2.2, tilt = .18;
    if (D.mode === 'dash') {
      D.dashT += dt; const q = D.q[0], wz = PLAYER_Z - (q.dAbs - d);
      if (D.dashT < .45) { target = new THREE.Vector3(q.x, 3.4 + D.floor, wz + 2.6); rate = 9; tilt = .7; }
      else { target = D.pos.clone(); tilt = .55; if (!D.fired) { D.fired = true; for (const it of D.q) this.dcDroneBeam(it.x, PLAYER_Z - (it.dAbs - d), it.col, true); } }
      if (D.dashT > .8) { D.mode = 'hover'; D.q = []; D.fired = false; }
    } else if (D.mode === 'lock') {
      D.lockT += dt; const lx = (D.lockLane - 1) * LANE, T = D.lockT;
      target = new THREE.Vector3(lx, 3.5 + D.floor, PLAYER_Z - 6.5); rate = 4; tilt = .45;
      D.box.visible = T < 1.7 && (T > 1.2 ? Math.sin(T * 40) > 0 : true); D.box.position.set(lx, 1.25 + D.floor, PLAYER_Z); D.box.scale.setScalar(1 + .3 * (1 - clamp01(T / .3)));
      D.reticle.visible = T < 1.75; D.reticle.position.set(lx, .06 + D.floor, PLAYER_Z); D.reticle.rotation.z = T * 3; D.reticle.material.opacity = .5 + .4 * Math.sin(T * 20);
      for (const b of [0, .55, 1.1]) if (T >= b && D.beeps <= b) { D.beeps = b + .01; const A = audio(); if (A) chime(now(), 1480, .45); }
      if (T >= 1.7 && !D.fired) {
        D.fired = true; this.dcDroneBeam(lx, PLAYER_Z, 0xff2a3a, false); this.shake = Math.max(this.shake, .3); this.explode(lx, .6 + D.floor, PLAYER_Z, 4, true);
        const A = audio(); if (A) zap(now(), .8);
        if (this.lastLane === D.lockLane && this.hurt(out, 'wall')) this.puff(px, 1, PLAYER_Z, 2, .6, .4);
      }
      if (T > 2.15) { D.mode = 'hover'; D.fired = false; D.box.visible = D.reticle.visible = false; D.cd = 10 + Math.random() * 4; }
    } else {
      target = new THREE.Vector3(D.x + Math.sin(t * .9) * .5, 3.9 + D.floor + Math.sin(t * 1.7) * .15 + leave * 9, PLAYER_Z - 12.5 - leave * 20);
      D.x += (px * .55 - D.x) * Math.min(1, dt * 1.6);
      // 鎖定攻擊：前面幾秒內旁邊至少有一條跑道是通的才會開火（一定躲得掉）
      if (D.cd <= 0 && this.mode === 'run' && d > 80 && leave <= 0 && !this.onTrain) {
        const G = this.level.grid, r0 = Math.floor(d / ROW), n = Math.ceil(this.speed * 2.1 / ROW) + 2, bad = c => 'SHPKFMJUWVQNTRD'.includes(c ?? '.') && c !== '.';
        const free = j => j >= 0 && j <= 2 && Array.from({length: n}, (_, k) => G[r0 + k]?.[j]).every(c => !bad(c));
        if (free(lane - 1) || free(lane + 1)) { D.mode = 'lock'; D.lockT = 0; D.lockLane = lane; D.beeps = -1; D.fired = false; if (!D.seen.lock) { D.seen.lock = true; this.murmurQ = '無人機鎖定我了！快換條跑道！'; } }
        else D.cd = .7;
      }
    }
    D.pos.lerp(target, Math.min(1, dt * rate));
    D.drone.position.copy(D.pos);
    const toP = Math.atan2(px - D.pos.x, PLAYER_Z - D.pos.z);
    D.drone.rotation.set(tilt, D.mode === 'dash' ? Math.PI : toP, Math.sin(t * 2.1) * .05 + (D.pos.x - target.x) * .06);
    for (const p of D.props) p.rotation.y += dt * 45;
    D.glow.scale.setScalar(D.mode === 'lock' ? 1.4 + .6 * Math.sin(t * 20) : .8 + .3 * Math.sin(t * 6));
    const sweep = D.mode === 'lock' ? (D.lockLane - 1) * LANE : Math.sin(t * .8) * 2.6, lp = new THREE.Vector3(sweep, 0, D.mode === 'lock' ? PLAYER_Z : D.pos.z - 9), dir = lp.clone().sub(D.pos), len = dir.length();
    D.lamp.position.copy(D.pos); D.lamp.scale.set(1, len / 9, 1); D.lamp.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), dir.normalize());
    D.lamp.material.opacity = D.mode === 'lock' ? .14 : this.dcEv?.dark ? .12 : .045;
    for (const B of D.beams) { if (!B.b.visible) continue; B.t += dt; B.b.material.opacity = Math.max(0, .95 * (1 - B.t / .5)); B.b.scale.x = B.b.scale.z = 1 + 1.5 * (1 - B.t / .5); if (B.t > .5) B.b.visible = false; }
  };
  P.dcDroneBeam = function (x, wz, col, place) {
    const D = this.dcd, B = D.beams.find(q => !q.b.visible) ?? D.beams[0], from = new THREE.Vector3(); D.eye.getWorldPosition(from); D.root.worldToLocal(from);
    const to = new THREE.Vector3(x, (place ? .6 : 0) + (D.floor ?? 0), wz), dir = to.clone().sub(from), len = dir.length();
    B.b.visible = true; B.t = 0; B.b.position.copy(from); B.b.scale.set(1, len, 1); B.b.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize()); B.b.material.color.setHex(col);
    this.spark(x, .5, wz, 12, this.fx, 1.2); this.puff(x, .4, wz, 1.6, .5, .3, col);
    const A = audio(); if (A && place) chime(now(), 990, .3);
  };
  // 前面的東西要出現時（obstacle 的 upd 呼叫）：無人機衝過去放。回傳「幾秒後才會出現」；它不在就回傳 false（直接出現）
  P.dcDroneShoot = function (x, wz, col) {
    const D = this.dcd; if (!D || !D.root.visible) return false;
    const dAbs = this.distance + (PLAYER_Z - wz);
    if (D.mode === 'dash' && Math.abs(dAbs - D.q[0].dAbs) < 4 && !D.fired) { D.q.push({x, dAbs, col}); return Math.max(.05, .45 - D.dashT); }
    if (D.mode !== 'hover') { this.dcDroneBeam(x, wz, col, true); return .1; }   // 正在忙：直接從原地打一道光過去
    D.mode = 'dash'; D.dashT = 0; D.fired = false; D.q = [{x, dAbs, col}];
    return .45;
  };
  // U：全像防火牆（換道）
  P.ob_dc_U = function (rt, node, o, z0) {
    const R = this._dcHoloM ??= (() => {
      const c = document.createElement('canvas'); c.width = 128; c.height = 160; const g = c.getContext('2d');
      g.strokeStyle = 'rgba(255,90,120,.9)'; g.lineWidth = 2.5;
      for (let y = 0; y < 7; y++) for (let x = 0; x < 5; x++) { const cx = x * 28 + (y % 2) * 14 + 8, cy = y * 24 + 10; g.beginPath(); for (let k = 0; k < 6; k++) { const a = k / 6 * Math.PI * 2 + Math.PI / 6; g.lineTo(cx + Math.cos(a) * 13, cy + Math.sin(a) * 13); } g.closePath(); g.stroke(); }
      g.fillStyle = 'rgba(255,255,255,.95)'; g.font = 'bold 15px Consolas, monospace'; g.textAlign = 'center'; g.fillText('FIREWALL', 64, 86);
      const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
      return {wall: new THREE.MeshBasicMaterial({map: t, color: 0xff6a8a, transparent: true, opacity: .85, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide}),
        fill: new THREE.MeshBasicMaterial({color: 0xff2a5a, transparent: true, opacity: .26, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide}),
        emit: new THREE.MeshStandardMaterial({color: 0x22262e, emissive: 0xff2a5a, emissiveIntensity: .8, metalness: .5, roughness: .4}),
        scan: new THREE.MeshBasicMaterial({color: 0xffd0dc, transparent: true, opacity: .9, blending: THREE.AdditiveBlending, depthWrite: false}),
        wallG: new THREE.PlaneGeometry(2.2, 2.8), scanG: new THREE.BoxGeometry(2.2, .04, .04)};
    })();
    const x = o.x, z = o.z + z0, g = new THREE.Group(); g.position.set(x, 0, z); node.add(g); g.visible = false;
    const wall = new THREE.Mesh(R.wallG, R.wall), fill = new THREE.Mesh(R.wallG, R.fill); wall.position.y = fill.position.y = 1.45; g.add(fill, wall);
    const k = new Kit({emit: R.emit}); k.box('emit', 2.4, .16, .3, 0, .08, 0); for (const sx of [-1, 1]) k.box('emit', .14, .4, .3, sx * 1.15, .2, 0); g.add(k.build());
    const scan = new THREE.Mesh(R.scanG, R.scan); g.add(scan);
    rt.boxes[0].top = -1;
    rt.upd = (rt, gz, dt) => {
      const wz = rt.lz + gz;
      if (rt.dep == null && wz > -47) { rt.dep = 0; const dl = wz < -10 ? this.dcDroneShoot(x, wz, 0xff4a6a) : false; rt.dep = dl === false ? .5 : -dl; if (!this.dcd?.seen.U && wz < -10) { this.dcd && (this.dcd.seen.U = true); this.murmurQ = '那架無人機在前面投射紅色的牆！換條路！'; } }
      if (rt.dep == null) return;
      rt.dep += dt; const a = ease(clamp01(rt.dep / .45));
      g.visible = rt.dep > 0; g.scale.set(1, Math.max(.01, a), 1);
      if (a > .3) rt.boxes[0].top = 2.6;
      const f = .75 + .25 * Math.sin(this.time * 11 + x) * (Math.random() < .04 ? 0 : 1);
      R.wall.opacity = f; scan.position.y = .15 + ((this.time * .9 + x * .1) % 1) * 2.7;
    };
  };
  // E：EMP 地雷（跳過去）
  P.ob_dc_E = function (rt, node, o, z0) {
    const R = this._dcEmpM ??= {
      base: new THREE.MeshStandardMaterial({color: 0x1a1f28, emissive: 0x2a8cff, emissiveIntensity: .6, metalness: .6, roughness: .35}),
      dome: new THREE.MeshBasicMaterial({color: 0x5ab8ff, transparent: true, opacity: .22, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide}),
      arc: new THREE.LineBasicMaterial({color: 0xbfe6ff, transparent: true, opacity: .9, blending: THREE.AdditiveBlending}),
      ring: new THREE.MeshBasicMaterial({color: 0x5ab8ff, transparent: true, opacity: .7, blending: THREE.AdditiveBlending, depthWrite: false}),
      domeG: new THREE.SphereGeometry(1, 24, 10, 0, Math.PI * 2, 0, Math.PI / 2), ringG: new THREE.RingGeometry(.86, 1.0, 40).rotateX(-Math.PI / 2)};
    const x = o.x, z = o.z + z0, g = new THREE.Group(); g.position.set(x, 0, z); node.add(g); g.visible = false;
    const k = new Kit({base: R.base}); k.cyl('base', .42, .14, 0, .07, 0, 0, 0, 0, 16); k.cyl('base', .16, .22, 0, .2, 0, 0, 0, 0, 12); g.add(k.build());
    const dome = new THREE.Mesh(R.domeG, R.dome); dome.scale.set(1, .85, 1); g.add(dome);
    const ring = new THREE.Mesh(R.ringG, R.ring); ring.position.y = .03; g.add(ring);
    const arcG = new THREE.BufferGeometry(), arcP = new Float32Array(6 * 8 * 3); arcG.setAttribute('position', new THREE.BufferAttribute(arcP, 3));
    const arcs = new THREE.LineSegments(arcG, R.arc); arcs.frustumCulled = false; g.add(arcs);
    this.sprite(g, this.glowMat.cyan, 0, .35, 0, 1.6);
    rt.boxes[0].top = -1;
    rt.upd = (rt, gz, dt) => {
      const wz = rt.lz + gz;
      if (rt.dep == null && wz > -47) { rt.dep = 0; const dl = wz < -10 ? this.dcDroneShoot(x, wz, 0x5ab8ff) : false; rt.dep = dl === false ? .5 : -dl; if (!this.dcd?.seen.E && wz < -10) { this.dcd && (this.dcd.seen.E = true); this.murmurQ = '地上那圈藍色的電……是地雷！跳過去！'; } }
      if (rt.dep == null) return;
      rt.dep += dt; const a = ease(clamp01(rt.dep / .35));
      g.visible = rt.dep > 0; g.scale.setScalar(Math.max(.01, a));
      if (a > .3) rt.boxes[0].top = .95;
      const p = (this.time * 1.4 + x) % 1; ring.scale.setScalar(.6 + p * .9); R.ring.opacity = .8 * (1 - p);
      dome.scale.y = .85 + .06 * Math.sin(this.time * 9);
      if (g.visible && Math.abs(wz) < 70) {   // 電弧：每一幀隨機的折線（從中心跳到外圈）
        let n = 0;
        for (let q = 0; q < 6; q++) { const a0 = Math.random() * Math.PI * 2; let px = 0, py = .3, pz = 0; for (let s = 1; s <= 4; s++) { const r = s / 4 * .95, nx = Math.cos(a0 + (Math.random() - .5) * .6) * r, nz = Math.sin(a0 + (Math.random() - .5) * .6) * r, ny = .3 + Math.sin(s / 4 * Math.PI) * .35 * Math.random(); arcP.set([px, py, pz, nx, ny, nz], n); n += 6; px = nx; py = ny; pz = nz; } }
        arcG.attributes.position.needsUpdate = true;
      }
    };
  };
  P.ob_dc_c = function (rt, node, o, z0) {
    const m = this.dcMats(), k = new Kit(m), x = o.x, z = o.z + z0;
    k.box('steel', 1.9, .06, 2.1, x, .55, z); k.box('steel', 1.9, .05, 2.1, x, .16, z);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) { k.box('steel', .06, .5, .06, x + sx * .9, .38, z + sz * 1.0); k.cyl('caster', .07, .06, x + sx * .85, .07, z + sz * .95, 0, 0, Math.PI / 2); }
    // 推把（朝玩家那一側）
    for (const sx of [-1, 1]) k.box('steel', .05, .5, .05, x + sx * .8, .82, z + 1.02); k.cyl('dark', .035, 1.7, x, 1.06, z + 1.02, 0, 0, Math.PI / 2);
    k.box('server', 1.7, .2, .9, x, .68, z - .45); k.box('serverTop', 1.7, .02, .9, x, .79, z - .45);
    k.box('server', 1.7, .2, .9, x, .88, z - .45); k.box('serverTop', 1.7, .02, .9, x, .99, z - .45);
    k.box('agvDark', 1.2, .4, .8, x, .78, z + .5); k.box('yellow', 1.22, .04, .82, x, .99, z + .5);
    node.add(k.build());
    this.sprite(node, this.glowMat.amber, x + .7, 1.04, z + .02, .45);   // 狀態燈：主照明被切斷時也看得到
  };
  // S：放在棧板上、還包著防塵膜的兩座新機櫃（撞到會整座往前倒下，躺在地上可以踩過去）
  P.ob_dc_S = function (rt, node, o, z0) {
    const m = this.dcMats(), x = o.x, z = o.z + z0, piece = new THREE.Group();
    const k = new Kit(m);
    k.box('pallet', 2.0, .14, 2.2, 0, .07, 0);
    for (const sx of [-1, 1]) { k.box('server', .9, 1.98, 1.1, sx * .47, 1.13, 0); k.box('serverTop', .9, .05, 1.1, sx * .47, 2.14, 0); k.box('rackEnd', .9, 1.98, .04, sx * .47, 1.13, .57); }
    k.box('yellow', 1.9, .06, .04, 0, 1.0, .6);
    piece.add(k.build());
    const film = new THREE.Mesh(this.geo.box, m.film); film.scale.set(1.98, 2.06, 1.2); film.position.y = 1.17; film.renderOrder = 2; piece.add(film);
    piece.position.set(x, 0, z); node.add(piece);
    rt.solids = [piece]; rt.tip = {depth: 1.2, height: 2.2};
  };
  // H（=L）：伺服器升降機（鋁合金桅桿、外伸腳、平台上舉著一台伺服器）
  P.ob_dc_L = function (rt, node, o, z0) {
    const m = this.dcMats(), k = new Kit(m), x = o.x, z = o.z + z0, d = o.dir;
    k.box('yellow', 1.0, .22, 1.5, x, .25, z - d * .7);
    for (const sx of [-1, 1]) { k.box('steel', .08, .08, 3.0, x + sx * .62, .08, z); k.cyl('caster', .08, .06, x + sx * .62, .08, z + 1.45, 0, 0, Math.PI / 2); k.cyl('caster', .08, .06, x + sx * .62, .08, z - 1.45, 0, 0, Math.PI / 2); }
    k.box('steel', .26, 2.5, .2, x, 1.5, z - d * 1.1); k.box('steel', .14, 2.4, .1, x, 1.55, z - d * .98);
    for (const sx of [-1, 1]) k.box('dark', .04, 1.0, .04, x + sx * .3, 1.0, z - d * 1.35);
    k.cyl('dark', .03, .7, x, 1.5, z - d * 1.35, 0, 0, Math.PI / 2);
    k.box('steel', 1.1, .06, 1.1, x, 1.45, z - d * .3); k.box('server', 1.0, .36, .95, x, 1.66, z - d * .3); k.box('serverTop', 1.0, .02, .95, x, 1.85, z - d * .3);
    k.box('hazard', 1.02, .1, .06, x, .3, z + d * .06);
    node.add(k.build());
    this.sprite(node, this.glowMat.amber, x, 2.85, z - d * 1.1, .8);
  };
  // T：機櫃列頂上的維修走道（下面是一整排半高的機櫃，上面是格柵走道，鋼梯上去）
  P.ob_dc_T = function (rt, node, o, z0) {
    const m = this.dcMats(), M = o.mezz, L = M.len, H = MEZZ.h, W = 2.36, hw = W / 2, k = new Kit(m), x = o.x, zf = M.zFront + z0;
    k.box('grating', W, .12, L, x, H - .06, zf - L / 2);
    k.box('server', W - .3, H - .3, L - .3, x, (H - .3) / 2, zf - L / 2);
    k.box('serverTop', W - .2, .1, L - .2, x, H - .2, zf - L / 2);
    for (const sx of [-1, 1]) { k.box('yellow', .04, .14, L, x + sx * (hw + .02), H + .04, zf - L / 2); k.box('dark', .1, .14, L, x + sx * (hw - .05), H - .19, zf - L / 2); }
    for (let zz = 0; zz >= -L; zz -= 3.125) for (const sx of [-1, 1]) k.box('dark', .12, H - .2, .12, x + sx * (hw - .06), (H - .2) / 2, zf + Math.max(-L + .06, Math.min(-.06, zz)));
    k.box('yellow', W, .14, .04, x, H + .04, zf + .02);
    if (M.stairs > 0) {
      const n = 9, rise = H / n, run = M.stairs / n;
      for (let i = 0; i < n; i++) { const zz = zf + M.stairs - (i + .5) * run, y = (i + 1) * rise; k.box('grating', W - .2, .06, run + .02, x, y - .03, zz); k.box('yellow', W - .2, .04, .06, x, y, zz + run / 2 - .03); }
      const ang = Math.atan2(H, M.stairs), len = Math.hypot(H, M.stairs);
      for (const sx of [-1, 1]) { k.box('dark', .1, .3, len, x + sx * (hw - .12), H / 2 - .1, zf + M.stairs / 2, ang); k.bar('steel', new THREE.Vector3(x + sx * (hw - .1), 1.0, zf + M.stairs), new THREE.Vector3(x + sx * (hw - .1), H + 1.0, zf), .05); }
    }
    if (o.lane) { const rx = x + o.lane * (hw - .03); for (let zz = 0; zz >= -L; zz -= 1.25) k.box('steel', .05, 1.0, .05, rx, H + .5, zf + Math.max(-L + .03, zz)); k.box('yellow', .06, .06, L, rx, H + 1.0, zf - L / 2); }
    node.add(k.build());
  };
  // M：迎面開來的搬運機器人（AGV），背著一整座機櫃
  P.ob_dc_M = function (rt, node, o, z0) {
    const m = this.dcMats(), k = new Kit(m), f = new THREE.Group();
    k.box('agv', 1.5, .42, 2.7, 0, .27, 0); k.box('agvDark', 1.52, .08, 2.72, 0, .08, 0);
    k.box('ledCyan', 1.3, .04, .02, 0, .36, 1.36);
    k.box('server', 1.2, 2.1, 1.15, 0, 1.53, -.1); k.box('serverTop', 1.2, .05, 1.15, 0, 2.6, -.1); k.box('rackEnd', 1.22, 2.1, .04, 0, 1.53, .49);
    f.add(k.build());
    rt.beacon = this.sprite(f, this.glowMat.amber, 0, 2.8, -.1, 1.4);
    this.sprite(f, this.glowMat.white, -.5, .32, 1.4, 1.1); this.sprite(f, this.glowMat.white, .5, .32, 1.4, 1.1);
    node.add(f);
    rt.fork = f; rt.zStart = o.fork.span[1] + z0 - 6; rt.zStop = o.fork.span[0] + z0 - 2; rt.fz = rt.zStart; rt.started = false;
    f.position.set(o.x, 0, rt.fz);
    rt.dyn.push({box: {x: o.x, z: rt.fz, halfX: .8, halfZ: 1.8, bottom: 0, top: 2.8}});
  };
  // W：斷掉的 LED 燈條（黑色鋁擠型、冷白光）
  P.ob_dc_W = function (rt, node, o, z0) {
    this.buildLamp(rt, node, o, z0);
    const m = this.dcMats(), L = rt.L, k = new Kit(m);
    rt.swing.traverse(n => n.geometry?.dispose()); rt.swing.clear();
    k.box('dark', L, .12, .32, L / 2, -.08, 0); k.box('led', L - .2, .03, .2, L / 2, -.15, 0); k.box('steel', .1, .1, .32, .05, 0, 0);
    rt.swing.add(k.build());
    rt.glow = this.sprite(rt.swing, this.glowMat.cyan, L / 2, -.2, 0, 2.2);
  };

  // ---------- 中段事件：主照明被切斷 ----------
  // FORGE-7 關掉機房的主照明，只剩地上的緊急指示燈、機櫃的狀態燈和熱氣的紅光。這一段的障礙比較疏、而且都會發光
  P.dcTick = function (dt, out) {
    if (this.mode === 'run' && this.distance < PIPE_AT) { if (!this.dcd) this.dcDroneRig(); this.dcDroneTick(dt, out); }
    const m0 = this.themeMats(); if (this.mode === 'run' && m0.rackFront.emissive.g < .999) m0.rackFront.emissive.lerp(this.dcWhite ??= new THREE.Color(1, 1, 1), Math.min(1, dt * .4));   // 開場變紅的狀態燈慢慢恢復
    const ev = EVENTS.find(e => e.kind === 'blackout'); if (!ev) return;
    const d = this.distance, k = clamp01((d - ev.from + 15) / 25) * clamp01((ev.to - d) / 25);
    const f = this.dcEv ??= {}; f.dark = k > .3;
    if (k > 0 && !f.in) { f.in = true; out.tip = '燈熄了！地上的綠燈旁邊就是路'; this.shake = Math.max(this.shake, .25); }
    if (this.mode !== 'run' || (k <= 0 && !f.dim)) return;
    f.dim = k > 0;
    const m = this.themeMats();
    this.lightScale = 1 - .78 * k;
    m.rackFront.emissiveIntensity = .9 * (1 - .6 * k); m.led.color.setScalar(1 - .92 * k); m.ledCyan.color.setRGB(.17 * (1 - k), .84 * (1 - k), 1 - k * .9);
    this.glowMat.white.opacity = 1 - .9 * k;
    const sc = this.scene; if (sc?.fog) { sc.fog.color.copy(this.fogCol(this.act)).lerp(this.dcDark ??= new THREE.Color('#12040a'), k); if (sc.background?.isColor) sc.background.copy(sc.fog.color); }
    // 螢光漆只有在暗的時候才看得到；經過前主角會小聲嘀咕一句
    if (this._dcGrafM) this._dcGrafM.opacity = .75 * k * k;
    if (this.dcGraffitiD && k > .6 && !f.mur && d > this.dcGraffitiD - 17) { f.mur = true; out.murmur = '嗯？地上……好像有人用螢光漆寫了什麼？'; }
  };
  // 開場與事件用的地面緊急指示燈（每段都有，平常幾乎看不出來；主照明被切斷時是唯一的光）
  P.dcEmergencyStrip = function (g, sg) {
    const ev = EVENTS.find(e => e.kind === 'blackout');
    if (!ev || sg.d0 + 25 < ev.from - 20 || sg.d0 > ev.to + 10) return;
    const m = this.dcMats(), k = new Kit(m);
    for (let z = -1.25; z > -25; z -= 2.5) for (const x of [-3.9, 3.9]) k.box('greenLed', .12, .03, .5, x, .03, z);
    for (let z = -6.25; z > -25; z -= 12.5) for (const sx of [-1, 1]) { k.box('greenLed', .6, .3, .04, sx * 7.55, 2.45, z); }
    g.add(k.build(false));
    // 彩蛋：跑道右邊的地上，有人用螢光漆塗了東西（燈亮的時候看不到，燈熄了才會發光）
    const gd = ev.from + 78;
    if (gd >= sg.d0 && gd < sg.d0 + 25) {
      const mat = this._dcGrafM ??= new THREE.MeshBasicMaterial({map: (() => {
        const c = document.createElement('canvas'); c.width = 512; c.height = 512; const x = c.getContext('2d');
        x.translate(256, 256); x.rotate(-.06); x.scale(1, 1.7); x.translate(-256, -256);   // 字拉長一點（地上的字從遠處看會被壓扁，跟馬路上的字一樣）
        x.shadowColor = '#7dffb0'; x.shadowBlur = 18; x.fillStyle = '#b8ffd6'; x.font = 'bold 108px "Comic Sans MS", "Segoe Print", "Bradley Hand", cursive';
        x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('IL0V3ML', 256, 200);
        x.lineWidth = 7; x.strokeStyle = '#b8ffd6'; x.beginPath(); x.moveTo(70, 252); x.quadraticCurveTo(256, 270, 440, 246); x.stroke();   // 底線
        x.strokeRect(380, 268, 44, 62); x.beginPath(); x.arc(416, 300, 3, 0, 7); x.fill();   // 角落畫了一扇小門
        x.beginPath(); x.moveTo(300, 300); x.lineTo(366, 300); x.moveTo(352, 288); x.lineTo(366, 300); x.lineTo(352, 312); x.stroke();   // 和一個箭頭指著門
        const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
      })(), transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, polygonOffset: true, polygonOffsetFactor: -3});
      const plane = new THREE.Mesh(this._dcGrafGeo ??= new THREE.PlaneGeometry(3.2, 3.2).rotateX(-Math.PI / 2), mat);
      plane.position.set(5.75, .04, -(gd - sg.d0)); plane.rotation.y = .05; g.add(plane); this.dcGraffitiD = gd;
    }
  };
}

// 開場：機房監視器（FORGE-7 的眼睛）把你偵測成「離群值」→ 身後的機櫃一排排過熱變紅 → 轉身就跑
const T_WAVE = 5.3, INTRO = 9.0;   // T_WAVE：身後的機櫃開始變紅（警報）
export const DC_HOOKS = {
  camBox() { return this.baseY < 0 ? {x: 5.2, y: 5} : {x: 4.6, y: 3.9}; },   // 兩旁是機櫃列／配電盤，頭頂 4.6 m 有線槽
  get lampTop() { return 9.2; }, outroLead: 16,
  names() { return this.baseY < 0 ? {c: 'cable_drum', S: 'switchboard', L: 'battery_cart', J: 'arc_flash', Z: 'cable_bundle', Q: 'battery_rack', W: 'bus_duct', F: 'cable_tray'} : {c: 'server_cart', S: 'rack_on_pallet', L: 'server_lift', M: 'agv', J: 'hot_vent', Z: 'laser', Q: 'rack', W: 'led_bar', F: 'cable_tray', T: 'rack_row'}; },
  rackFall(rt, node, o, z0) { if (this.curZone) this.dcBatteryFall(rt, node, o, z0); else this.buildRackFall(rt, node, o, z0); },
  tick(dt, out) { this.dcTick(dt, out); },
  // 追在身後的是過熱起火的機櫃：身後的機櫃列冒出火光、濃煙和火花（不會有工廠的鋼樑、紙箱掉下來）
  chaseFx(dt, front, intensity) {
    this.boomTimer = (this.boomTimer ?? 1) - dt;
    if (this.boomTimer <= 0) { this.boomTimer = .5 - intensity * .3; const sx = Math.random() < .5 ? -1 : 1; this.explode(sx * (6 + Math.random() * 4), 1 + Math.random() * 1.5, front + 1 + Math.random() * 5, 4 + Math.random() * 3, true); }
    if (Math.random() < dt * (4 + intensity * 10)) this.puff((Math.random() - .5) * 18, 1 + Math.random() * 6, front + Math.random() * 4, 5 + Math.random() * 4, 2, .5);
    if (Math.random() < dt * 6) this.spark((Math.random() - .5) * 16, 2.4, front + Math.random() * 3, 4);
  },
  introLen: INTRO,
  stepIntro(dt, out) {
    const t = this.modeT, F = this.introFlags, m = this.themeMats();
    this.animateAll(dt); this.updateFx(dt, 0, false); this.updateSparkOnly(dt);
    // 1) 監視器畫面：先是一般的人物偵測，接著被重新分類成「異常」
    this.introHud = t < 2.4 ? {kind: 'cctv', label: t < 1.15 ? '人　98%' : '異常　97%', alert: t >= 1.15, note: t >= 1.7 ? 'FORGE-7：把你當成「不正常」，要清除' : ''} : null;
    if (t > 1.15 && !F.flag) { F.flag = true; this.shake = .12; }
    // 2) 巡檢無人機從天花板降下來，用掃描光環從頭掃到腳，最後框住主角（紅色的偵測框）
    const D = F.drone ??= this.dcIntroRig();
    this.dcIntroDrone(D, t, dt);
    // 3) 身後的機櫃從遠到近一排排變紅、冒出熱氣；防火捲門砰一聲關上（退路沒了）
    if (t > T_WAVE) {
      F.wave ??= 0; const n = Math.floor((t - T_WAVE) / .09);
      while (F.wave < Math.min(n, 14)) {
        const zz = PLAYER_Z + 48 - F.wave * 3.1; F.wave++;
        for (const sx of [-1, 1]) { const sp = this.sprite(this.fx, this.glowMat.red, sx * 7.7, 2.5, zz, 2.4); (F.sprites ??= []).push(sp); this.puff(sx * 7.5, 2.4, zz, 2.6, 1.1, .35); }
      }
      const r = clamp01((t - T_WAVE) / 1.3); m.rackFront.emissive.setRGB(1, 1 - .7 * r, 1 - .75 * r);
      this.alarmOn = true;
      const sc = this.scene; if (sc?.fog) { sc.fog.color.copy(this.fogCol(0)).lerp(this.fogCol(2), .4 + .3 * Math.sin(t * 8)); if (sc.background?.isColor) sc.background.copy(sc.fog.color); }
      for (const s of F.sprites ?? []) s.scale.setScalar(1.6 + Math.max(0, Math.sin(t * 9 + s.position.z)) * 1.6);
    }
    this.dcIntroShutter(D, t);
    if (t > T_WAVE + .25 && !F.startled) { F.startled = true; out.anim = 'jump'; this.shake = .3; }
    if (t > T_WAVE + 1.4 && !F.turned) { F.turned = true; out.anim = 'run'; }
    if (t >= INTRO) {
      for (const s of F.sprites ?? []) s.parent?.remove(s);
      D.drone.visible = D.box.visible = D.ring.visible = D.beam.visible = false;
      this.dcDroneRig().root.visible = true;   // 開場那台無人機：之後一直飛在你前方
      this.introHud = null; this.mode = 'run'; this.modeT = 0; out.anim = 'run';
    }
  },
  introCam(px, runCam, pos, look) {
    const t = this.modeT, by = this.baseY;
    if (t < 2.4) { pos.set(START_X + .7, by + 6.9, PLAYER_Z - 6.5); look.set(START_X, by + .9, PLAYER_Z); return {pos, look, rate: 40, fov: 62}; }   // 天花板上的監视器（避開線槽的吊桿）
    if (t < T_WAVE) {   // 斜前方：看得到無人機降下來、掃描光環從頭掃到腳
      const k = ease(clamp01((t - 2.4) / (T_WAVE - 2.4)));
      pos.set(START_X - 2.6 + .6 * k, by + 1.9 - .2 * k, PLAYER_Z - 5.4 + 1.2 * k); look.set(START_X - .3, by + 1.65 + .2 * (1 - k), PLAYER_Z - .8);
      return {pos, look, rate: t < 2.5 ? 40 : 5, fov: 48};
    }
    const k = ease(clamp01((t - T_WAVE - 1.8) / 1.7));
    const a = new THREE.Vector3(START_X + 1.7, by + 1.5, PLAYER_Z - 4.8), al = new THREE.Vector3(START_X - .9, by + 1.7, PLAYER_Z + 14);
    if (t < T_WAVE + 1.8) { pos.copy(a); look.copy(al); return {pos, look, rate: t < T_WAVE + .1 ? 40 : 6, fov: 44}; }   // 正面：身後的機櫃變紅、捲門關上，主角轉頭
    runCam(START_X, 0);
    const rate = this.swingCam(new THREE.Vector3(START_X, by + 1.2, PLAYER_Z), pos, look, k);
    return {pos, look, rate, fov: 44 - 10 * k};
  },
  introPose(root, model) {
    const t = this.modeT;
    // 面向右側的機櫃查看溫度 → 轉頭看降下來的無人機 → 聽到警報轉頭看身後 → 轉回前方開跑
    const yaw = Math.PI / 2 + (Math.PI / 2) * ease(clamp01((t - 2.6) / .45)) + Math.PI * ease(clamp01((t - T_WAVE - .05) / .4)) - Math.PI * ease(clamp01((t - T_WAVE - 1.35) / .45));
    root.rotation.set(0, yaw, 0); root.position.set(START_X, this.baseY, PLAYER_Z);
    model.position.y = .08 + (t > T_WAVE + .25 && t < T_WAVE + .75 ? Math.sin((t - T_WAVE - .25) / .5 * Math.PI) * .6 : 0);
    if (t < 2.4) model.rotation.x = .08 + Math.sin(this.time * 2) * .03;
    else if (t < T_WAVE) model.rotation.x = -.12 * ease(clamp01((t - 2.7) / .5));   // 抬頭看無人機
    else model.rotation.x = 0;
  },
  stepOutro(dt, out) { this.stepOutroDC(dt, out); },
  outroCam(px, runCam, pos, look) {
    // 跟著跑到開關前 → 側面特寫拍下開關 → 拉高往回看，整個機房暗下來
    const by = this.baseY, t = this.modeT + (this.mode === 'won' ? 6.2 : 0), x = this.outroX ?? 0;
    if (t < 1) { runCam(x, 0); return {pos, look, rate: 5}; }
    if (t < 2.6) { pos.set(x + 2.6, by + 2.1, PLAYER_Z - .6); look.set(x * .5, by + 1.9, PLAYER_Z - 2.6); return {pos, look, rate: 4, fov: 44}; }
    const k = ease(clamp01((t - 2.6) / 2.5));
    pos.set(x + 2.6 + k * 1.4, by + 2.1 + k * 5.4, PLAYER_Z - .6 - k * 1.2); look.set(0, by + 1.2, PLAYER_Z + 6 + k * 30);
    return {pos, look, rate: 3, fov: 44 + k * 8};
  },
  outroPose(root, model, px) {
    const tt = this.modeT + (this.mode === 'won' ? 6.2 : 0), jy = Math.sin(clamp01((tt - 1) / .7) * Math.PI) * .9;
    root.rotation.set(0, Math.PI, 0); root.position.set(this.outroX ?? px, this.baseY + jy, PLAYER_Z);
  },
};
