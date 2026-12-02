// 第 2 章後半：貨梯失控下墜 → 地下配電室（B4）
// 貨梯：機房走道盡頭是一台貫通式的大貨梯（後門進、前門出）。跑進去後後門關上，FORGE-7 切斷煞車，車廂往下掉。
//   下墜的 8 秒裡，車廂頂的維修蓋板、電纜、零件會從上面砸下來：地上先出現紅圈，左右閃開（只能換道）。
//   快到底時緊急煞車在井壁上擦出火花，停住後前門往上打開，衝進地下配電室。
// 地下配電室：兩側是一整排配電盤、電池櫃、關在鐵籠裡的變壓器，天花板是匯流排槽和電纜架，光線是鈉燈的橘色。
import * as THREE from 'three';
import {Kit} from './props.js';
import {SEG, LANE, LEVEL_LEN, LAST_SEG, PIPE_AT, ZONE_Y} from './level-gen.js';

const PLAYER_Z = 1;
const clamp01 = k => Math.min(1, Math.max(0, k));
const ease = k => k * k * (3 - 2 * k);
const rng = seed => () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const tex = (w, h, draw, rx = 1, ry = 1) => {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rx, ry); t.anisotropy = 4; return t;
};
const std = o => new THREE.MeshStandardMaterial({roughness: .7, ...o});
const basic = o => new THREE.MeshBasicMaterial(o);
const CAB = {w: 9.4, z0: .5, z1: 13.5, h: 4.3};   // 車廂（rig 座標：z = 0 是貨梯前門，往 +z 是後門）
// 下墜途中砸下來的東西：[時間, 跑道（0 左 1 中 2 右）]，同一時間最多兩條，至少留一條
const DROPS = [[2.5, [1]], [3.5, [0]], [4.5, [1, 2]], [5.5, [0]], [6.4, [0, 1]], [7.3, [2]], [8.0, [1, 2]]];
const RIDE = {close: .9, fall0: 1.5, fall1: 8.7, open: 9.3, go: 9.9};

export function installDC2(P) {
  P.dc2Mats = function () {
    if (this._d2m) return this._d2m;
    const concrete = tex(128, 128, (c, w, h) => { c.fillStyle = '#6d6a66'; c.fillRect(0, 0, w, h); for (let i = 0; i < 1600; i++) { const v = 90 + Math.random() * 40; c.fillStyle = `rgba(${v},${v},${v - 4},.4)`; c.fillRect(Math.random() * w, Math.random() * h, 2, 2); } }, 1 / 3, 1 / 3);
    const epoxy = tex(64, 64, (c, w, h) => { c.fillStyle = '#3f464d'; c.fillRect(0, 0, w, h); for (let i = 0; i < 300; i++) { c.fillStyle = 'rgba(255,255,255,.04)'; c.fillRect(Math.random() * w, Math.random() * h, 2, 2); } }, 1 / 2, 1 / 2);
    const plate = tex(64, 64, (c, w, h) => { c.fillStyle = '#8b9097'; c.fillRect(0, 0, w, h); c.fillStyle = '#a7acb3'; for (let x = 0; x < w; x += 16) for (let y = (x / 16 % 2) * 8; y < h; y += 16) c.fillRect(x + 4, y + 2, 8, 3); }, 1 / .8, 1 / .8);
    const gear = tex(128, 256, (c, w, h) => {
      c.fillStyle = '#b9bec4'; c.fillRect(0, 0, w, h); c.fillStyle = '#9aa0a8'; c.fillRect(0, 0, 2, h); c.fillRect(w / 2, 0, 2, h);
      for (const x of [10, 74]) { c.fillStyle = '#1d2228'; c.fillRect(x, 40, 44, 26); c.fillStyle = Math.random() < .7 ? '#3dff8a' : '#ff4040'; c.fillRect(x + 4, 76, 8, 8); c.fillStyle = '#ffb21a'; c.fillRect(x + 18, 76, 8, 8); }
      c.fillStyle = '#f2c230'; c.beginPath(); c.moveTo(64, 120); c.lineTo(86, 160); c.lineTo(42, 160); c.fill(); c.fillStyle = '#111'; c.font = 'bold 30px sans-serif'; c.fillText('⚡', 52, 156);
    }, 1 / 1.2, 1 / 2.3);
    const battery = tex(64, 64, (c, w, h) => { c.fillStyle = '#1b1d21'; c.fillRect(0, 0, w, h); for (let y = 4; y < h; y += 16) { c.fillStyle = '#2a2d33'; c.fillRect(3, y, w - 6, 12); c.fillStyle = '#e0702a'; c.fillRect(6, y + 3, 10, 3); } }, 1 / .6, 1 / .6);
    const shaft = tex(128, 128, (c, w, h) => { c.fillStyle = '#5c5a57'; c.fillRect(0, 0, w, h); c.fillStyle = '#4a4846'; c.fillRect(0, 0, w, 6); c.fillStyle = '#f2c230'; c.fillRect(0, 6, w, 4); }, 1 / 4.5, 1 / 4.5);
    const floorSign = n => basic({map: tex(256, 128, (c, w, h) => { c.fillStyle = '#f2c230'; c.fillRect(0, 0, w, h); c.fillStyle = '#111'; c.font = 'bold 84px "Segoe UI", sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(n, w / 2, h / 2 + 4); })});
    return this._d2m = {
      concrete: std({map: concrete, roughness: .95}), epoxy: std({map: epoxy, roughness: .45, metalness: .1}), plate: std({map: plate, metalness: .6, roughness: .45}),
      gear: std({map: gear, roughness: .5, metalness: .3}), battery: std({map: battery, roughness: .6}), shaft: std({map: shaft, roughness: .9}),
      steel: std({color: 0xa9afb7, metalness: .7, roughness: .35}), dark: std({color: 0x22252b, roughness: .5}), yellow: std({color: 0xf2c230, roughness: .5}),
      copper: std({color: 0x9c6a3c, metalness: .7, roughness: .35}), bus: std({color: 0x8e9399, metalness: .5, roughness: .4}), cable: std({color: 0x15171a, roughness: .8}),
      wood: std({color: 0x9c7446, roughness: .9}), cage: std({color: 0x585e66, metalness: .5, roughness: .5}), hazard: this.pm.hazard, transformer: std({color: 0x5d7f6a, roughness: .55, metalness: .3}),
      lamp: basic({color: 0xffc070}), red: basic({color: 0xff3a2a}), green: basic({color: 0x3dff8a}), cyan: basic({color: 0x7fe8ff}),
      floors: ['B1', 'B2', 'B3', 'B4'].map(floorSign),
      arc: new THREE.MeshBasicMaterial({color: 0x9fe0ff, transparent: true, opacity: .35, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide}),
    };
  };

  // ---------- 地下配電室的場景 ----------
  P.dcBasementShell = function (g, sg, z0, anim) {
    const m = this.dc2Mats(), k = new Kit(m), R = rng(sg.i * 6113 + 5), zc = -SEG / 2, H = 8.8;
    k.box('epoxy', 7.5, .1, SEG, 0, -.05, zc);
    for (const sx of [-1, 1]) k.box('concrete', 16, .1, SEG, sx * 11.75, -.05, zc);
    for (const x of [-3.78, 3.78]) k.box('yellow', .14, .02, SEG, x, .01, zc);
    for (const x of [-1.25, 1.25]) k.box('steel', .09, .02, SEG, x, .011, zc);   // 太細會一閃一閃
    k.box('concrete', 40, .3, SEG, 0, H + .15, zc);
    for (const sx of [-1, 1]) k.box('concrete', .5, H, SEG, sx * 15.5, H / 2, zc);
    // 柱子與樑
    for (const z of [-6.25, -18.75]) { for (const sx of [-1, 1]) k.box('concrete', .8, H, .8, sx * 5.6, H / 2, z); k.box('concrete', 30, .7, .6, 0, H - .35, z); }
    // 兩側設備：配電盤列、電池櫃、鐵籠裡的變壓器（每一段隨機排）
    for (const sx of [-1, 1]) {
      let z = -.4;
      while (z > -SEG + 2) {
        const kind = R(), len = kind < .45 ? 4.8 : kind < .75 ? 4.2 : 5.5, za = z - len;
        if (za < -SEG + .3) break;
        const zm = (z + za) / 2, xf = sx * 6.4;
        if (kind < .45) {   // 配電盤列
          k.box('gear', 1.1, 2.3, len, sx * 6.95, 1.15, zm); k.box('dark', 1.14, .1, len + .02, sx * 6.95, 2.32, zm);
          for (let q = 0; q < Math.floor(len / 1.2); q++) k.box(R() < .8 ? 'green' : 'red', .02, .08, .08, xf - sx * .01, 1.75, za + .6 + q * 1.2);
        } else if (kind < .75) {   // 電池櫃
          for (const dx of [0, 1.3]) k.box('battery', 1.0, 2.0, len, sx * (6.9 + dx), 1.0, zm);
        } else {   // 鐵籠裡的變壓器
          k.box('transformer', 2.2, 2.4, 2.6, sx * 7.8, 1.2, zm); for (let f = -1; f <= 1.01; f += .4) k.box('transformer', .3, 1.8, .06, sx * 6.55, 1.1, zm + f * 1.1);   // 散熱片：一片片沿著 z 排開（原本 6 片疊在同一個位置）
          for (let q = 0; q <= 6; q++) k.box('cage', .04, 2.8, .04, xf - sx * .2, 1.4, za + q * len / 6); k.box('cage', .04, .04, len, xf - sx * .2, 2.8, zm); k.box('cage', .04, .04, len, xf - sx * .2, 1.4, zm);
          k.box('yellow', .02, .3, .5, xf - sx * .22, 1.9, zm);
        }
        z = za - .5 - R() * .8;
      }
      // 頭頂：匯流排槽、電纜架
      k.box('bus', .6, .5, SEG, sx * 5.0, 7.3, zc); k.box('copper', .62, .06, SEG, sx * 5.0, 7.0, zc);
      k.box('steel', .8, .08, SEG, sx * 7.4, 5.6, zc); k.box('cable', .7, .2, SEG, sx * 7.4, 5.72, zc);
      for (let z = -3; z > -SEG; z -= 6.25) { k.box('steel', .05, H - 7.55, .05, sx * 5.0, (H + 7.55) / 2, z); k.box('steel', .05, H - 5.6, .05, sx * 7.4, (H + 5.6) / 2, z); }
    }
    g.add(k.build(false));
    // 鈉燈（橘色）
    for (const z of [-3, -15.5]) for (const x of [-3, 3]) { const sp = this.sprite(g, this.glowMat.amber, x, H - .6, z, 3.6); }
    // 變壓器的嗡嗡聲：偶爾閃一下藍光
    if (R() < .5) { const sx = R() < .5 ? -1 : 1; anim.push({type: 'fn', node: this.sprite(g, this.glowMat.cyan, sx * 6.6, 1.8, -12, 0), phase: R() * 9, fn: (a) => { const on = Math.sin(this.time * 2.3 + a.phase) > .97; a.node.scale.setScalar(on ? 2 + Math.random() : 0); }}); }
    if (sg.i === LAST_SEG) this.epoWall(g, -(LEVEL_LEN - sg.d0) + 0.2);
  };

  // ---------- 地下配電室的道具 ----------
  // c：電纜盤（兩個木製線盤，前後排）
  P.ob_dc2_c = function (rt, node, o, z0) {
    const m = this.dc2Mats(), k = new Kit(m), x = o.x, z = o.z + z0;
    for (const dz of [-.52, .52]) {
      for (const sx of [-1, 1]) k.cyl('wood', .55, .1, x + sx * .82, .55, z + dz, 0, 0, Math.PI / 2, 18);
      k.cyl('cable', .42, 1.54, x, .55, z + dz, 0, 0, Math.PI / 2, 16); k.cyl('wood', .16, 1.8, x, .55, z + dz, 0, 0, Math.PI / 2, 10);
    }
    node.add(k.build());
  };
  // S：配電盤（灰色機殼、指示燈、閃電警示），撞到會整座往前倒
  P.ob_dc2_S = function (rt, node, o, z0) {
    const m = this.dc2Mats(), piece = new THREE.Group(), k = new Kit(m);
    k.box('dark', 2.0, .12, 2.2, 0, .06, 0);
    k.box('gear', 1.9, 2.1, 1.1, 0, 1.17, 0); k.box('dark', 1.94, .1, 1.14, 0, 2.27, 0);
    for (const dx of [-.6, 0, .6]) k.box(Math.random() < .7 ? 'green' : 'red', .1, .1, .02, dx, 1.8, .56);
    piece.add(k.build()); piece.position.set(o.x, 0, o.z + z0); node.add(piece);
    rt.solids = [piece]; rt.tip = {depth: 1.1, height: 2.2};
  };
  // L（H）：電池搬運車（一疊電池模組＋升降桅桿）
  P.ob_dc2_L = function (rt, node, o, z0) {
    const m = this.dc2Mats(), k = new Kit(m), x = o.x, z = o.z + z0;
    k.box('yellow', 1.3, .35, 3.0, x, .3, z); k.box('dark', 1.32, .1, 3.02, x, .08, z);
    for (let i = 0; i < 4; i++) k.box('battery', 1.1, .45, 1.4, x, .72 + i * .47, z + .5);
    k.box('steel', .2, 2.6, .2, x - .5, 1.6, z - 1.1); k.box('steel', .2, 2.6, .2, x + .5, 1.6, z - 1.1); k.box('steel', 1.2, .12, .2, x, 2.85, z - 1.1);
    k.box('hazard', 1.32, .12, .06, x, .4, z + 1.5);
    node.add(k.build());
    this.sprite(node, this.glowMat.amber, x, 3.0, z - 1.1, .8);
  };
  // Z：從兩側電纜架垂下來的一大束電纜（離地約 0.6–0.9 m，跳過）
  P.ob_dc2_Z = function (rt, node, o, z0) {
    const m = this.dc2Mats(), k = new Kit(m), wz = o.z + z0;
    for (const sx of [-1, 1]) { k.box('steel', .2, 1.3, .3, sx * 4.4, .65, wz); k.box('yellow', .24, .1, .34, sx * 4.4, 1.2, wz); }
    for (const [dy, dz] of [[0, 0], [.1, .14], [-.08, -.12]]) {
      const pts = []; for (let i = 0; i <= 10; i++) { const t = i / 10, x = -4.4 + 8.8 * t; pts.push(new THREE.Vector3(x, .82 - Math.sin(t * Math.PI) * .2 + dy, wz + dz)); }
      const tube = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 20, .08, 8), m.cable); tube.userData.ownGeo = true; tube.castShadow = true; node.add(tube);
    }
    node.add(k.build());
    this.sprite(node, this.glowMat.amber, -4.4, 1.3, wz, .7); this.sprite(node, this.glowMat.amber, 4.4, 1.3, wz, .7);
    rt.upd = () => {};   // 靜止的電纜，不需要更新
  };
  // J：地上的接線箱電弧閃絡（先冒藍色火花約 1 秒，接著一道藍白色電弧柱，跳不過）
  P.ob_dc2_J = function (rt, node, o, z0) {
    this.buildVent(rt, node, o, z0);
    const m = this.dc2Mats(), k = new Kit(m), wz = o.z + z0;
    k.box('hazard', 1.6, .12, 1.6, o.x, .06, wz); k.box('dark', 1.0, .3, 1.0, o.x, .2, wz);
    node.add(k.build());
    rt.plume.material = m.arc; rt.plume.children[0].material = m.arc; rt.glow.material = this.glowMat.cyan;
    rt.upd = function (rt, gz, dt) {
      this.updateVent(rt, gz, dt);
      if (rt.ventT > 0 && rt.ventT < 1 && Math.random() < dt * 10) this.spark(rt.data.x, .4, rt.lzv + gz, 3);
      if (rt.ventT >= 1) { rt.plume.material.opacity = .2 + Math.random() * .3; if (Math.random() < dt * 8) this.spark(rt.data.x, 1 + Math.random() * 2.5, rt.lzv + gz, 4); }
    };
  };
  // W：甩下來的匯流排槽
  P.ob_dc2_W = function (rt, node, o, z0) {
    this.buildLamp(rt, node, o, z0);
    const m = this.dc2Mats(), L = rt.L, k = new Kit(m);
    rt.swing.traverse(n => n.geometry?.dispose()); rt.swing.clear();
    k.box('bus', L, .4, .5, L / 2, -.2, 0); k.box('copper', L - .1, .06, .52, L / 2, -.42, 0); k.box('steel', .14, .14, .52, .07, 0, 0);
    rt.swing.add(k.build());
    rt.glow = this.sprite(rt.swing, this.glowMat.cyan, L - .1, -.3, 0, .9);
  };
  // Q（地下）：倒下的電池櫃（電池模組散落）
  P.dcBatteryFall = function (rt, node, o, z0) {
    const m = this.dc2Mats(), sx = o.sx, wz = o.z + z0, pivot = new THREE.Group(), k = new Kit(m);
    pivot.position.set(sx * 4.2, 0, wz); node.add(pivot);
    k.box('battery', 1.1, 2.2, 2.5, sx * .55, 1.1, 0); k.box('dark', 1.12, .06, 2.52, sx * .55, 2.22, 0);
    pivot.add(k.build());
    rt.pivot = pivot; rt.loose = [];
    for (let i = 0; i < 4; i++) {
      const b = new THREE.Mesh(this.geo.box, m.battery); b.scale.set(.5, .3, .4); b.position.set(sx * 4.75, 1.2 + i * .25, wz + (i - 1.5) * .55); node.add(b);
      rt.loose.push({node: b, from: b.position.clone(), to: new THREE.Vector3(sx * (1.6 + Math.random() * 1.6), .15, wz + (i - 1.5) * 1.1), delay: .3 + i * .06, spin: (Math.random() - .5) * 4});
    }
    rt.beacon = this.sprite(node, this.glowMat.red, sx * 4.6, 2.6, wz + 1.4, 0);
    rt.boxes.push({x: sx * 3.1, z: wz, halfX: 1.05, halfZ: 1.25, bottom: 0, top: -1, walk: true});
    rt.fallTop = 1.05;
  };

  // ---------- 貨梯 ----------
  P.dcElevatorRig = function () {
    const m = this.dc2Mats(), t = this.themeMats(), group = new THREE.Group(), Y = ZONE_Y;
    this.runRoot.add(group);
    // 機房那一層：走道盡頭的牆，中間是貨梯口（x ±4.9、高 4.4）
    const k2 = new Kit({...m, dcWall: t.dcWall});
    for (const sx of [-1, 1]) k2.box('dcWall', 20, 9.3, .6, sx * 14.9, 4.65, -.3);
    k2.box('dcWall', 9.8, 4.9, .6, 0, 6.85, -.3); k2.box('hazard', 10.2, .3, .64, 0, 4.55, -.3);
    for (const sx of [-1, 1]) k2.box('hazard', .3, 4.4, .64, sx * 5.05, 2.2, -.3);
    // 井道：從機房地板往下到地下室（井壁上每 9 m 一個樓層門和樓層編號，下墜時看得到它們往上飛過去）
    const top = -.03, bot = Y - 1.2, hgt = top - bot;   // 井壁頂面略低於地板（同高會閃）
    for (const sx of [-1, 1]) k2.box('shaft', .6, hgt, 14.6, sx * 5.5, (top + bot) / 2, 7);
    k2.box('shaft', 11.6, -(Y + 4.4) - .03, .6, 0, (Y + 4.4) / 2 - .015, -.3);   // 頂面比機房地板低 3 cm（同高會跟地板打架閃爍）
    for (let y = -6; y > Y + 3; y -= 9) for (const sx of [-1, 1]) { k2.box('steel', .1, .2, 14, sx * 5.18, y, 7); k2.box('dark', .1, 3.6, 3, sx * 5.18, y - 2.2, 7); }
    // 地下室那一層：貨梯出口（前門外就是配電室）
    for (const sx of [-1, 1]) k2.box('concrete', 20, 8.8, .6, sx * 14.9, Y + 4.4, -.3);
    k2.box('concrete', 9.8, 4.4, .6, 0, Y + 6.6, -.3); k2.box('hazard', 10.2, .3, .64, 0, Y + 4.55, -.3);
    group.add(k2.build(false));
    const kbw = new Kit(m); kbw.box('shaft', 11.6, hgt, .6, 0, (top + bot) / 2, 14.3); const backWall = kbw.build(false); group.add(backWall);
    for (let y = -6, i = 0; y > Y + 3; y -= 9, i++) for (const sx of [-1, 1]) { const sgn = new THREE.Mesh(this.d2SignGeo ??= new THREE.PlaneGeometry(1.4, .7), m.floors[Math.min(3, i)]); sgn.position.set(sx * 5.14, y - 1, 3); sgn.rotation.y = -sx * Math.PI / 2; group.add(sgn); this.sprite(group, this.glowMat.amber, sx * 5.0, y - .5, 11, 1.6); }
    // 車廂（會往下掉）：花紋鋼板地板、四根角柱、鐵網側牆、車廂頂、前門（關著）、後門（跑進去後關上）
    const cab = new THREE.Group(); group.add(cab);
    const kc = new Kit(m), zc = (CAB.z0 + CAB.z1) / 2, L = CAB.z1 - CAB.z0, hw = CAB.w / 2;
    kc.box('plate', CAB.w, .25, L, 0, -.125, zc);
    for (const sx of [-1, 1]) for (const z of [CAB.z0, CAB.z1]) kc.box('yellow', .25, CAB.h, .25, sx * hw, CAB.h / 2, z);
    for (const sx of [-1, 1]) { for (let z = CAB.z0 + .5; z < CAB.z1; z += .5) kc.box('cage', .04, CAB.h, .04, sx * hw, CAB.h / 2, z); for (const y of [1.1, 2.2, 3.3]) kc.box('cage', .05, .05, L, sx * hw, y, zc); kc.box('yellow', .1, .12, L, sx * hw, .9, zc); }
    cab.add(kc.build());
    const kr = new Kit(m); kr.box('steel', CAB.w, .15, L, 0, CAB.h + .08, zc); for (const x of [-2.5, 2.5]) kr.box('lamp', .3, .04, L * .8, x, CAB.h - .02, zc); const roof = kr.build(); cab.add(roof);
    const door = d => { const kd = new Kit(m); kd.box('steel', CAB.w - .4, CAB.h, .12, 0, CAB.h / 2, 0); kd.box('hazard', CAB.w - .4, .3, .14, 0, .2, 0); for (let x = -4; x <= 4; x += 1) kd.box('dark', .05, CAB.h - .6, .14, x, CAB.h / 2 + .1, 0); const n = kd.build(); n.position.z = d; cab.add(n); return n; };
    const front = door(CAB.z0), back = door(CAB.z1); back.position.y = CAB.h;   // 後門一開始收在上面
    const lightA = this.sprite(cab, this.glowMat.white, -2.5, CAB.h - .3, zc, 3), lightB = this.sprite(cab, this.glowMat.white, 2.5, CAB.h - .3, zc, 3);
    const lamp = new THREE.PointLight(0xfff0d8, 30, 18, 1.4); lamp.position.set(0, CAB.h - .5, 6); cab.add(lamp);   // 車廂裡的燈（井道裡沒有外面的光）
    // 掉下來的東西：車廂頂的維修蓋板、電纜捲、零件箱（落地後彈到車廂邊）
    const drops = DROPS.flatMap(([t, lanes]) => lanes.map(l => {
      const kd = new Kit(m); kd.box('steel', 1.6, .1, 1.4, 0, .05, 0); kd.box('cable', .5, .5, .5, .3, .35, .2); kd.box('yellow', .8, .3, .6, -.4, .25, -.2);
      const node = kd.build(); node.visible = false; cab.add(node);
      const ring = new THREE.Mesh(this.geo.ring, this.mat.ringRed); ring.position.set((l - 1) * LANE, .03, 7); ring.visible = false; cab.add(ring);
      return {t, lane: l, node, ring, side: l === 0 ? -1 : l === 2 ? 1 : (Math.random() < .5 ? -1 : 1)};
    }));
    return {group, cab, front, back, lights: [lightA, lightB], lamp, drops, hideOnArrive: [back, roof, backWall]};
  };
}

export const DC2_HOOKS = {
  rideAt() { return PIPE_AT - 7; },
  buildRig() { return this.dcElevatorRig(); },
  startRide(out) { out.anim = 'run'; this.ride.speed0 = this.speed; },
  stepRide(dt, px, out) {
    const R = this.ride, t = this.modeT, F = R.flags, rig = this.rig; if (!rig) return;
    const Y = ZONE_Y;
    // 1) 減速停在車廂中間，後門關上
    this.speed = Math.max(0, R.speed0 * (1 - t / .7)); const adv = this.speed * dt;
    if (t < .7) { this.distance = Math.min(PIPE_AT - 7, this.distance + adv); }
    if (t > .6 && !F.idle) { F.idle = true; out.anim = 'idle'; }
    rig.back.position.y = CAB_H() * (1 - ease(clamp01((t - .2) / (RIDE.close - .2))));
    if (t > RIDE.close && !F.shut) { F.shut = true; this.shake = .3; this.puff(0, .3, PLAYER_Z + 6.5, 4, 1, .4); }
    // 2) 煞車被切斷：車廂往下掉（先頓一下，再一路加速，最後緊急煞車）
    if (t > 1.1 && !F.cut) { F.cut = true; this.shake = .5; out.tip = '電梯往下掉了！閃開地上的紅圈'; }
    const k = clamp01((t - RIDE.fall0) / (RIDE.fall1 - RIDE.fall0));
    const y = Y * (k < .8 ? .86 * (k / .8) ** 1.7 : .86 + .14 * Math.sin((k - .8) / .2 * Math.PI / 2));
    rig.cab.position.y = y; this.baseY = y;
    R.steer = t > 1.4 && t < RIDE.fall1 + .2;
    if (k > 0 && k < 1) { this.shake = Math.max(this.shake, .08 + (k > .8 ? .25 : 0)); rig.lights.forEach(l => { l.visible = Math.random() > .08; }); rig.lamp.intensity = rig.lights[0].visible ? 30 : 6; }
    if (k > .8 && k < 1 && Math.random() < dt * 30) { const sx = Math.random() < .5 ? -1 : 1; this.spark(sx * 4.9, .2, PLAYER_Z + (Math.random() - .5) * 12, 3, this.fx, 1.3); }
    if (k >= 1 && !F.stop) { F.stop = true; for (const n of rig.hideOnArrive) n.visible = false;   // 停住後把身後的井壁、車廂頂、後門收起來（跑出去時鏡頭在後面，不會被擋住）
      this.shake = .7; out.flash = true; this.puff(0, .5, PLAYER_Z, 8, 1.4, .5); rig.lights.forEach(l => { l.visible = true; }); }
    // 3) 掉下來的東西：落地前 1.1 秒地上出現紅圈
    const lane = this.laneOf(px);
    for (const D of rig.drops) {
      const dt0 = t - D.t;
      D.ring.visible = dt0 > -1.1 && dt0 < 0; if (D.ring.visible) D.ring.material.opacity = .5 + .4 * Math.sin(this.time * 18);
      if (dt0 > -.4) {
        D.node.visible = true;
        const lx = (D.lane - 1) * LANE;
        if (dt0 < 0) { const u = 1 + dt0 / .4; D.node.position.set(lx, CAB_H() - (CAB_H() - .05) * u * u, 7); }
        else { const u = clamp01(dt0 / (D.lane === lane ? .25 : .5)); D.node.position.set(lx + (D.side * 3.9 - lx) * ease(u), .02 + Math.sin(u * Math.PI) * .5, 7 + D.side * 1.5 * u); D.node.rotation.y = u * 1.5 * D.side; }   // 落地後彈到車廂邊，不擋路
      }
      if (dt0 >= 0 && !D.hit) {
        D.hit = true; this.spark((D.lane - 1) * LANE, .3, PLAYER_Z, 8, this.fx, 1); this.shake = Math.max(this.shake, .25);
        if (lane === D.lane) this.hurt(out, 'wall');
      }
    }
    // 4) 停住 → 前門往上打開 → 衝出去
    if (t > RIDE.open) rig.front.position.y = CAB_H() * ease(clamp01((t - RIDE.open) / .6));
    if (t > RIDE.go - .3 && !F.go) { F.go = true; out.anim = 'run'; }
    this.animateAll(dt); this.updateFx(dt, 0, false); this.updateSparkOnly(dt);
    if (t > RIDE.go) this.endRide(out);
  },
  rideCam(px, runCam, pos, look) {
    // 在車廂裡，從主角身後往前看（看得到地上的紅圈、兩側鐵網外往上飛過去的井壁）
    const by = this.baseY, t = this.modeT;
    if (t > RIDE.go - .5) { runCam(px, 0); return {pos, look, rate: 4}; }
    pos.set(px * .3, by + 3.5, PLAYER_Z + 5.6); look.set(px * .25, by + .4, PLAYER_Z - 4.5);
    return {pos, look, rate: 40, fov: 54};   // 一進貨梯就直接切到車廂裡（鏡頭不會慢慢穿過車廂頂和後門）
  },
  ridePose(root, model, px) {
    root.rotation.set(0, Math.PI, 0); root.position.set(px, this.baseY, PLAYER_Z);
    const h = this.health; if (h.recovery > 0) model.rotation.x = -.35 * Math.sin((1 - h.recovery / .7) * Math.PI);
    model.visible = h.invincible <= 0 || Math.floor(this.time * 14) % 2 === 0;
  },
};
const CAB_H = () => CAB.h;
