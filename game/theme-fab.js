// 第 3 章晶圓廠無塵室（FAB-3）：場景、專屬道具、開場、中段事件（風淋走廊）、追兵（污染封鎖門）、結尾（上傳節點）
//   c 晶圓搬運推車（跳）  S 移動式量測機台（換道；撞到會整台往前倒）  F 天花板搬運車（OHT）放下晶圓盒（地上先出現影子，換道）
//   K 揮動的晶圓機械手臂（走離它最遠的跑道）  D 風淋室自動門（三扇輪流開關，門上的燈：綠＝開、黃＝快關了、紅＝關）
//   Q 晶圓儲存塔從側面倒下（跳上去或換道）  W 鬆脫的層流罩燈板甩下來（換道）  H 停著的搬運機器人  T 機台維修平台  M 迎面的搬運機器人
import * as THREE from 'three';
import {Kit} from './props.js';
import {MEZZ, LEVEL_LEN, LAST_SEG, SEG, LANE, EVENTS, PIPE_AT} from './level-gen.js';

export const DOOR_T = 4.8;   // 風淋門一個循環的秒數：開 2.4 秒（最後 1 秒黃燈）、關 2.4 秒；三扇錯開 1.6 秒
const PLAYER_Z = 1, START_X = 2.5, CEIL = 10.8, RAIL_Y = 8.6, ARM_X = 5.15;
const clamp01 = k => Math.min(1, Math.max(0, k));
const ease = k => k * k * (3 - 2 * k);
const rng = seed => () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const tex = (w, h, draw, rx = 1, ry = 1) => {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rx, ry); t.anisotropy = 4; return t;
};
const std = o => new THREE.MeshStandardMaterial({roughness: .6, ...o});
const basic = o => new THREE.MeshBasicMaterial(o);

export function installFab(P) {
  P.fabMats = function () {
    if (this._fbm) return this._fbm;
    const perf = tex(64, 64, (c, w, h) => { c.fillStyle = '#e9edf1'; c.fillRect(0, 0, w, h); c.fillStyle = '#b9c1ca'; for (let x = 5; x < w; x += 7) for (let y = 5; y < h; y += 7) { c.beginPath(); c.arc(x, y, 1.6, 0, 6.3); c.fill(); } c.strokeStyle = '#a9b2bc'; c.lineWidth = 2; c.strokeRect(0, 0, w, h); }, 1 / .6, 1 / .6);
    const epoxy = tex(64, 64, (c, w, h) => { c.fillStyle = '#d5dbe1'; c.fillRect(0, 0, w, h); c.strokeStyle = '#bfc6ce'; c.lineWidth = 2; c.strokeRect(0, 0, w, h); }, 1 / 1.2, 1 / 1.2);
    const ffu = tex(128, 128, (c, w, h) => { c.fillStyle = '#eef1f4'; c.fillRect(0, 0, w, h); c.fillStyle = '#cfd5dc'; c.fillRect(0, 0, w, 5); c.fillRect(0, 0, 5, h); c.fillStyle = '#dde2e7'; for (let y = 16; y < h - 8; y += 10) c.fillRect(14, y, w - 28, 4); }, 1 / 1.2, 1 / 1.2);
    const panel = tex(128, 128, (c, w, h) => { c.fillStyle = '#f2f4f6'; c.fillRect(0, 0, w, h); c.fillStyle = '#d7dce2'; c.fillRect(0, 0, w, 2); c.fillRect(0, 0, 2, h); }, 1 / 1.25, 1 / 1.25);
    const tool = tex(128, 128, (c, w, h) => { c.fillStyle = '#f4f5f6'; c.fillRect(0, 0, w, h); c.fillStyle = '#d9dde2'; c.fillRect(0, 0, w, 2); c.fillRect(0, 0, 2, h); c.fillStyle = '#2f6fd6'; c.fillRect(0, h * .78, w, 6); }, 1 / 1.6, 1 / 2.6);
    const slats = tex(64, 64, (c, w, h) => { c.fillStyle = '#c9ccd1'; c.fillRect(0, 0, w, h); c.fillStyle = '#9ea4ad'; for (let y = 0; y < h; y += 8) c.fillRect(0, y, w, 2); }, 1 / 2, 1 / .8);
    const sign = (text, bg) => basic({map: tex(512, 96, (c, w, h) => { c.fillStyle = bg; c.fillRect(0, 0, w, h); c.fillStyle = '#fff'; let fs = 50; do { c.font = `bold ${fs}px "Segoe UI", sans-serif`; fs -= 2; } while (c.measureText(text).width > w - 40); c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(text, w / 2, h / 2 + 3); })});
    return this._fbm = {
      perf: std({map: perf, roughness: .45}), epoxy: std({map: epoxy, roughness: .35, metalness: .05}), ffu: std({map: ffu, emissive: 0xffffff, emissiveMap: ffu, emissiveIntensity: .55, roughness: .8}),
      panel: std({map: panel, roughness: .5}), tool: std({map: tool, roughness: .45, metalness: .1}), white: std({color: 0xf3f4f5, roughness: .45}), grey: std({color: 0xaab2bb, roughness: .4, metalness: .5}),
      steel: std({color: 0xc6ccd3, metalness: .75, roughness: .25}), dark: std({color: 0x262a31, roughness: .5}), blue: std({color: 0x2f6fd6, roughness: .45}), yellow: std({color: 0xf2c230, roughness: .5}),
      glass: std({color: 0x2c3e52, emissive: 0x24456a, emissiveIntensity: .35, roughness: .1, metalness: .3}), glassClear: new THREE.MeshStandardMaterial({color: 0xcfe6f5, transparent: true, opacity: .3, roughness: .05, depthWrite: false}),
      foup: std({color: 0xc8d4de, roughness: .3}), foupFront: std({color: 0x7b8a99, roughness: .35}), foupTop: std({color: 0x3a4250, roughness: .5}),
      rail: std({color: 0x9aa3ad, metalness: .6, roughness: .35}), oht: std({color: 0xeef0f2, roughness: .4}), belt: std({color: 0x30343c, roughness: .8}),
      slats: std({map: slats, roughness: .5, metalness: .4}), hazard: this.pm.hazard, grating: this.pm.grating, rubber: std({color: 0x1d1f24, roughness: 1}),
      lampG: basic({color: 0x3dff8a}), lampY: basic({color: 0xffc21a}), lampR: basic({color: 0xff3a2a}), lampOff: std({color: 0x3a3f46}), light: basic({color: 0xfdfdf6}),
      signBay: sign('FAB-3 · LITHO BAY', '#2f6fd6'), signShower: sign('AIR SHOWER ZONE', '#c0392b'), signNode: sign('UPLOAD NODE · UN-07', '#1b1f27'),
    };
  };

  // ---------- 場景：無塵室走道 ----------
  // 兩側是一台台白色製程機台（面向走道的是放晶圓盒的裝載埠，頂上有三色燈塔），天花板是一格格層流罩（FFU），
  // 跑道上方有天花板搬運車（OHT）的軌道，車子載著晶圓盒來來去去
  P.fabShell = function (g, sg, z0, anim) {
    if (sg.i >= 0 && sg.d0 >= PIPE_AT) return this.fabCeilingShell(g, sg, z0, anim);   // 升降平台上去之後：天花板夾層
    const m = this.fabMats(), k = new Kit(m), R = rng(sg.i * 4271 + 9), zc = -SEG / 2, d0 = sg.d0;
    // 升降平台那一段：平台所在的地板、天花板、OHT 軌道都挖開（平台上下不會穿過去，也不會和地板疊在一起閃爍）
    const lift = sg.i === Math.round(PIPE_AT / SEG) - 1, cutZ = lift ? 11 : SEG;
    k.box('perf', 7.5, .1, cutZ, 0, -.05, -cutZ / 2);
    for (const sx of [-1, 1]) { k.box('epoxy', 12.35, .1, SEG, sx * 11.575, -.05, zc); k.box('epoxy', 1.65, .1, cutZ, sx * 4.575, -.05, -cutZ / 2); }
    for (const x of [-3.78, 3.78]) k.box('yellow', .1, .02, cutZ, x, .01, -cutZ / 2);
    for (const x of [-1.25, 1.25]) k.box('grey', .08, .02, cutZ, x, .011, -cutZ / 2);
    if (lift) { for (const sx of [-1, 1]) k.box('ffu', 12.6, .2, SEG, sx * 11.7, CEIL, zc); k.box('ffu', 10.8, .2, cutZ, 0, CEIL, -cutZ / 2); }
    else k.box('ffu', 36, .2, SEG, 0, CEIL, zc);
    // OHT 軌道（每條跑道上方一條）與吊桿
    for (const x of [-LANE, 0, LANE]) { k.box('rail', .36, .16, cutZ, x, RAIL_Y + .5, -cutZ / 2); for (let z = -2; z > -cutZ; z -= 4.17) k.box('rail', .05, CEIL - RAIL_Y - .55, .05, x, (CEIL + RAIL_Y + .55) / 2, z); }
    for (const sx of [-1, 1]) { k.box('panel', .3, CEIL, SEG, sx * 17.5, CEIL / 2, zc); }
    const inShower = EVENTS.some(e => e.kind === 'showers' && d0 + SEG > e.from - 5 && d0 < e.to + 5);
    // 這一段（和前後）有東西要用到側邊的位置：機械手臂底座、倒下的儲存塔、風淋門 → 那裡不放機台
    const busy = [];
    for (const j of [sg.i - 1, sg.i, sg.i + 1]) { const s2 = this.segByIndex(j); for (const o of s2?.obstacles ?? []) if ('KQD'.includes(o.kind)) busy.push({side: o.kind === 'D' ? 0 : Math.sign(o.x || o.sx || 1), z: o.z + (s2.d0 - d0), r: o.kind === 'K' ? 8 : o.kind === 'Q' ? 5 : 2}); }
    const free = (sx, za, zb) => !busy.some(b => (b.side === 0 || b.side === sx) && za < b.z + b.r && zb > b.z - b.r);
    if (inShower) {
      // 風淋走廊：兩側是不鏽鋼牆，牆上有觀察窗
      for (const sx of [-1, 1]) { k.box('steel', .2, CEIL, SEG, sx * 5.6, CEIL / 2, zc); for (let z = -3; z > -SEG; z -= 6.25) k.box('glass', .05, 1.2, 3, sx * 5.48, 1.9, z); }
      if (sg.i % 2 === 0) { const s = new THREE.Mesh(this.fabSignGeo ??= new THREE.PlaneGeometry(5, .94), m.signShower); s.position.set(0, 9.7, -1); g.add(s); }
    } else for (const sx of [-1, 1]) {
      let z = -.6 - R() * 1.2;
      while (z > -SEG + 3.5) {
        const len = 4 + R() * 2.2, za = z - len, zb = z;
        if (za < -SEG) break;
        if (free(sx, za - .5, zb + .5)) {
          const zm = (za + zb) / 2, h = 2.4 + R() * .6, x0 = sx * 6.1, depth = 4.6;
          k.box('tool', depth, h, len, sx * (6.1 + depth / 2), h / 2, zm);
          k.box('white', depth + .04, .08, len + .04, sx * (6.1 + depth / 2), h + .04, zm);
          k.box('glass', .04, .7, len * .55, x0 - sx * .01, 1.7, zm);
          // 裝載埠：凸出來的平台，上面放著晶圓盒
          const ports = Math.max(1, Math.floor(len / 2.1));
          for (let p = 0; p < ports; p++) {
            const pz = za + (p + .5) * len / ports;
            k.box('grey', .7, .9, .8, x0 - sx * .35, .45, pz); k.box('dark', .72, .04, .82, x0 - sx * .35, .92, pz);
            if (R() < .8) { k.box('foup', .5, .42, .52, x0 - sx * .35, 1.16, pz); k.box('foupFront', .02, .34, .44, x0 - sx * .61, 1.16, pz); k.box('foupTop', .26, .08, .26, x0 - sx * .35, 1.41, pz); }
          }
          // 三色燈塔
          const lx = sx * 6.5, lz = zb - .4, col = R() < .75 ? 'lampG' : R() < .5 ? 'lampY' : 'lampR';
          k.cyl('grey', .03, .4, lx, h + .25, lz);
          for (const [i, c] of ['lampR', 'lampY', 'lampG'].entries()) k.cyl(c === col ? c : 'lampOff', .07, .14, lx, h + .52 + (2 - i) * .15, lz);
        }
        z = za - .8 - R() * .6;
      }
      // 機台後面的維修通道牆
      k.box('panel', .2, CEIL, SEG, sx * 11.4, CEIL / 2, zc);
    }
    // 柱子與看板
    if (sg.i % 2 === 0 && !inShower) for (const sx of [-1, 1]) { k.box('white', .7, CEIL, .7, sx * 5.75, CEIL / 2, -SEG + .4); }
    if (sg.i % 4 === 1 && !inShower) { const s = new THREE.Mesh(this.fabSignGeo ??= new THREE.PlaneGeometry(5, .94), m.signBay); s.position.set(0, 9.7, -6); g.add(s); }
    g.add(k.build(false));
    // 燈：天花板的一格格亮燈
    for (const x of [-4.5, 4.5]) for (const z of [-6, -18.5]) this.sprite(g, this.glowMat.white, x, CEIL - .2, z, 3.4);
    // 來來去去的 OHT 車（只在外側兩條軌道上，不會擋路）
    if (sg.i >= 0 && !lift) for (const x of [-LANE, LANE]) if (R() < .6) {
      const car = this.fabOht(true); car.position.set(x, RAIL_Y, -R() * SEG); g.add(car);
      anim.push({type: 'fn', fn: (a, dt) => { a.node.position.z -= a.v * dt; if (a.node.position.z < -SEG) a.node.position.z += SEG; }, node: car, v: (x > 0 ? 1 : -1) * (2.5 + R() * 2)});
    }
    // 開場：起點附近的兩排機械手臂（I, Robot：一起轉頭看你）
    if (sg.i === -1 || sg.i === -2) for (const sx of [-1, 1]) for (const zz of [-2, -8.25, -14.5, -20.75]) {
      const arm = this.fabArm(2.9, 2.9); arm.base.position.set(sx * ARM_X, 0, zz); g.add(arm.base);
      anim.push({type: 'fn', node: arm.arm, led: arm.led, sx, zz, phase: R() * 6, fn: (a, dt, gg) => this.fabIntroArm(a, dt, gg)});
    }
    if (sg.i === LAST_SEG) this.fabNodeWall(g, -(LEVEL_LEN - d0) + .2);
  };
  // OHT 車：吊在軌道上的白色車體，下面夾著一個晶圓盒（可以放下來）
  P.fabOht = function (loaded) {
    const m = this.fabMats(), k = new Kit(m), car = new THREE.Group();
    k.box('oht', .8, .7, 1.4, 0, .05, 0); k.box('dark', .5, .12, 1.0, 0, .45, 0); k.box('blue', .82, .08, 1.42, 0, -.26, 0);
    for (const sz of [-1, 1]) k.box('grey', .3, .2, .1, 0, .35, sz * .5);
    car.add(k.build());
    if (loaded) { const f = this.fabFoup(); f.position.y = -.82; car.add(f); car.userData.foup = f; }
    return car;
  };
  P.fabFoup = function () {
    const m = this.fabMats(), k = new Kit(m);
    k.box('foup', .62, .52, .66, 0, .26, 0); k.box('foupFront', .58, .44, .03, 0, .26, .34); k.box('foupTop', .34, .1, .34, 0, .56, 0);
    for (const sx of [-1, 1]) k.box('foupFront', .04, .3, .4, sx * .33, .26, 0);
    return k.build();
  };
  // 晶圓機械手臂：底座＋會轉的手臂（手臂沿著本地 -z 伸出去）
  P.fabArm = function (L, h = 3.2) {
    const m = this.fabMats(), base = new THREE.Group(), kb = new Kit(m);
    kb.cyl('grey', .7, .16, 0, .08, 0, 0, 0, 0, 22); kb.cyl('white', .5, .3, 0, .3, 0, 0, 0, 0, 20); kb.cyl('white', .4, h - .45, 0, .45 + (h - .45) / 2, 0, 0, 0, 0, 16);
    kb.cyl('blue', .43, .14, 0, h * .55, 0, 0, 0, 0, 16); kb.box('dark', .3, .5, .05, 0, h * .35, .41);
    base.add(kb.build());
    const arm = new THREE.Group(); arm.position.y = h; base.add(arm);
    const ka = new Kit(m);
    ka.cyl('white', .5, .62, 0, .15, 0, 0, 0, 0, 20); ka.cyl('blue', .52, .1, 0, .5, 0, 0, 0, 0, 20);
    ka.box('white', .62, .58, L * .55, 0, .3, -L * .3); ka.cyl('white', .4, .7, 0, .3, -L * .58, Math.PI / 2, 0, Math.PI / 2, 18);
    ka.box('white', .5, .46, L * .45, 0, .3, -L * .8); ka.cyl('blue', .34, .6, 0, .3, -L, 0, 0, 0, 16);
    ka.box('blue', .64, .06, L * .5, 0, .62, -L * .3); ka.box('dark', .3, .1, .6, 0, .63, -L * .55);
    arm.add(ka.build());
    const led = this.sprite(arm, this.glowMat.cyan, 0, .75, -L * .3, .8);
    return {base, arm, led};
  };
  // 開場的手臂：平常慢慢搖擺工作；權重複製完成後一起轉向主角，狀態燈由遠到近變紅
  P.fabIntroArm = function (a, dt, g) {
    const t = this.time, F = this.introFlags ?? {};
    const wx = a.sx * ARM_X, wz = a.zz + g.position.z;
    if (!F.lockT) { a.node.rotation.y = a.sx * Math.PI / 2 + Math.sin(t * .8 + a.phase) * .5; return; }
    const tx = this.mode === 'intro' ? START_X : ((this.lastLane ?? 2) - 1) * LANE, target = Math.atan2(-(tx - wx), -(PLAYER_Z - wz));
    const k = clamp01((this.modeT - F.lockT) / .35);
    a.node.rotation.y += (target - a.node.rotation.y) * (this.mode === 'intro' ? ease(k) : Math.min(1, dt * 3));
    const red = this.mode !== 'intro' || this.modeT > F.lockT + .05 + Math.max(0, 40 - wz) * .012;
    a.led.material = red ? this.glowMat.red : this.glowMat.cyan; a.led.scale.setScalar(red ? 1.1 : .8);
  };
  // 最深處：上傳節點
  P.fabNodeWall = function (g, z) {
    const m = this.fabMats(), k = new Kit(m);
    k.box('panel', 36, CEIL, .6, 0, CEIL / 2, z - .3);
    k.box('dark', 2.4, 3.2, 1.2, 0, 1.6, z + .6); k.box('steel', 2.5, .1, 1.3, 0, 3.25, z + .6);
    for (let y = .5; y < 3; y += .35) k.box('blue', 2.0, .04, .02, 0, y, z + 1.21);
    k.box('yellow', .5, .08, .5, 1.6, .04, z + 2.4);
    g.add(k.build());
    const sc = document.createElement('canvas'); sc.width = 512; sc.height = 256;
    const st = new THREE.CanvasTexture(sc); st.colorSpace = THREE.SRGBColorSpace;
    const screen = new THREE.Mesh(new THREE.PlaneGeometry(2.0, 1.0), basic({map: st})); screen.position.set(0, 2.45, z + 1.24); screen.userData.ownGeo = true; g.add(screen);   // 在百葉條前面（同一平面會閃）
    const sign = new THREE.Mesh(this.fabSignGeo ??= new THREE.PlaneGeometry(5, .94), m.signNode); sign.position.set(0, 4.6, z + .02); g.add(sign);
    // 從機櫃拉出來的光纖跳線（主角會把它扯掉）
    const cable = new THREE.Mesh(new THREE.CylinderGeometry(.035, .035, 1, 8), basic({color: 0xffb21a})); cable.userData.ownGeo = true;
    cable.position.set(.6, 1.2, z + 1.3); cable.scale.y = 1.7; cable.rotation.z = .25; g.add(cable);
    this.fabNode = {z, screen: sc, tex: st, cable, glow: this.sprite(g, this.glowMat.cyan, 0, 2.45, z + 1.5, 3)};
    this.drawNode(0);
  };
  P.drawNode = function (phase, pct = 97) {
    const N = this.fabNode; if (!N) return; const c = N.screen.getContext('2d'), w = 512, h = 256;
    c.fillStyle = '#04101c'; c.fillRect(0, 0, w, h);
    c.fillStyle = '#7fd0ff'; c.font = 'bold 26px Consolas, monospace'; c.fillText('FORGE-7  →  UPLINK', 22, 44);
    const done = phase >= 2;
    c.fillStyle = done ? '#ff5050' : '#46ff9a'; c.font = 'bold 30px "Segoe UI", sans-serif';
    c.fillText(done ? '已經傳到港口了' : phase === 1 ? '連線中斷…？' : '正在把自己傳出去', 22, 110);
    c.strokeStyle = '#2b3d52'; c.lineWidth = 4; c.strokeRect(22, 150, 468, 40);
    c.fillStyle = done ? '#ff5050' : '#2bd6ff'; c.fillRect(26, 154, 460 * (done ? 1 : pct / 100), 32);
    c.fillStyle = '#cfe6ff'; c.font = 'bold 24px Consolas, monospace'; c.fillText(done ? '100%  ✓' : `${pct}%`, 22, 230);
    N.tex.needsUpdate = true;
  };

  // ---------- 道具 ----------
  // c：晶圓搬運推車（不鏽鋼、四個腳輪，上面兩層放著晶圓盒）
  P.ob_fab_c = function (rt, node, o, z0) {
    const m = this.fabMats(), k = new Kit(m), x = o.x, z = o.z + z0;
    for (const y of [.18, .62]) k.box('steel', 1.9, .05, 2.1, x, y, z);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) { k.box('steel', .06, .62, .06, x + sx * .9, .38, z + sz * 1.0); k.cyl('rubber', .07, .06, x + sx * .85, .07, z + sz * .95, 0, 0, Math.PI / 2); }
    for (const sx of [-1, 1]) k.box('steel', .05, .5, .05, x + sx * .8, .9, z + 1.02); k.cyl('blue', .035, 1.7, x, 1.12, z + 1.02, 0, 0, Math.PI / 2);
    node.add(k.build());
    for (const [dx, dz] of [[-.48, -.5], [.48, -.5], [-.48, .45], [.48, .45]]) { const f = this.fabFoup(); f.position.set(x + dx, .65, z + dz); f.scale.setScalar(.75); node.add(f); }
    for (const dx of [-.48, .48]) { const f = this.fabFoup(); f.position.set(x + dx, .21, z); f.scale.setScalar(.75); node.add(f); }
  };
  // S：移動式量測機台（白色機殼、深色觀察窗、操作螢幕、頂上的三色燈）；撞到會整台往前倒
  P.ob_fab_S = function (rt, node, o, z0) {
    const m = this.fabMats(), piece = new THREE.Group(), k = new Kit(m);
    k.box('grey', 2.0, .12, 2.2, 0, .06, 0);
    k.box('tool', 1.9, 1.95, 1.3, 0, 1.1, -.25); k.box('white', 1.94, .08, 1.34, 0, 2.11, -.25);
    k.box('glass', 1.2, .6, .02, 0, 1.45, .41); k.box('dark', .7, .45, .05, .45, 1.0, .5);
    k.box('grey', 1.4, .05, .5, 0, .85, .6); k.box('dark', .9, .03, .3, 0, .89, .6);
    k.cyl('grey', .03, .3, .75, 2.3, -.7);
    for (const [i, c] of ['lampR', 'lampY', 'lampG'].entries()) k.cyl(i === 1 ? c : 'lampOff', .07, .13, .75, 2.5 + (2 - i) * .14, -.7);
    piece.add(k.build());
    piece.position.set(o.x, 0, o.z + z0); node.add(piece);
    rt.solids = [piece]; rt.tip = {depth: 1.3, height: 2.2};
  };
  // H（=L）：停著的搬運機器人，背著一座晶圓盒架
  P.ob_fab_L = function (rt, node, o, z0) {
    const m = this.fabMats(), k = new Kit(m), x = o.x, z = o.z + z0;
    k.box('white', 1.4, .5, 3.0, x, .3, z); k.box('dark', 1.42, .1, 3.02, x, .07, z); k.box('blue', 1.42, .06, 3.02, x, .5, z);
    k.box('steel', 1.2, 2.1, 1.6, x, 1.6, z - .4); k.box('glassClear', 1.0, 1.9, .02, x, 1.6, z + .41);
    for (const y of [1.0, 1.65, 2.3]) k.box('grey', 1.1, .04, 1.5, x, y, z - .4);
    node.add(k.build());
    for (const y of [1.02, 1.67]) for (const dx of [-.28, .28]) { const f = this.fabFoup(); f.position.set(x + dx, y, z - .4); f.scale.setScalar(.75); node.add(f); }
    this.sprite(node, this.glowMat.cyan, x, 2.8, z - .4, .8);
  };
  // T：機台維修平台（白色鋼構、格柵走道、鋼梯，下面是機台的白色機殼）
  P.ob_fab_T = function (rt, node, o, z0) {
    const m = this.fabMats(), M = o.mezz, L = M.len, H = MEZZ.h, W = 2.36, hw = W / 2, k = new Kit(m), x = o.x, zf = M.zFront + z0;
    k.box('grating', W, .12, L, x, H - .06, zf - L / 2);
    k.box('tool', W - .3, H - .3, L - .3, x, (H - .3) / 2, zf - L / 2);
    for (const sx of [-1, 1]) { k.box('yellow', .04, .14, L, x + sx * (hw + .02), H + .04, zf - L / 2); k.box('white', .1, .16, L, x + sx * (hw - .05), H - .2, zf - L / 2); }
    for (let zz = 0; zz >= -L; zz -= 2.5) for (const sx of [-1, 1]) k.box('white', .12, H - .2, .12, x + sx * (hw - .06), (H - .2) / 2, zf + Math.max(-L + .06, Math.min(-.06, zz)));
    k.box('yellow', W, .14, .04, x, H + .04, zf + .02);
    if (M.stairs > 0) {
      const n = 9, rise = H / n, run = M.stairs / n;
      for (let i = 0; i < n; i++) { const zz = zf + M.stairs - (i + .5) * run, y = (i + 1) * rise; k.box('grating', W - .2, .06, run + .02, x, y - .03, zz); k.box('yellow', W - .2, .04, .06, x, y, zz + run / 2 - .03); }
      const ang = Math.atan2(H, M.stairs), len = Math.hypot(H, M.stairs);
      for (const sx of [-1, 1]) { k.box('white', .1, .3, len, x + sx * (hw - .12), H / 2 - .1, zf + M.stairs / 2, ang); k.bar('steel', new THREE.Vector3(x + sx * (hw - .1), 1.0, zf + M.stairs), new THREE.Vector3(x + sx * (hw - .1), H + 1.0, zf), .05); }
    }
    if (o.lane) { const rx = x + o.lane * (hw - .03); for (let zz = 0; zz >= -L; zz -= 1.25) k.box('white', .05, 1.0, .05, rx, H + .5, zf + Math.max(-L + .03, zz)); k.box('white', .06, .06, L, rx, H + 1.0, zf - L / 2); }
    node.add(k.build());
  };
  // M：迎面開來的搬運機器人
  P.ob_fab_M = function (rt, node, o, z0) {
    const m = this.fabMats(), k = new Kit(m), f = new THREE.Group();
    k.box('white', 1.5, .5, 2.8, 0, .3, 0); k.box('dark', 1.52, .1, 2.82, 0, .07, 0); k.box('blue', 1.52, .06, 2.82, 0, .52, 0);
    k.box('steel', 1.3, 2.0, 1.4, 0, 1.55, -.2); k.box('glassClear', 1.1, 1.8, .02, 0, 1.55, .51);
    f.add(k.build());
    rt.beacon = this.sprite(f, this.glowMat.amber, 0, 2.75, -.2, 1.4);
    this.sprite(f, this.glowMat.white, -.5, .35, 1.45, 1.1); this.sprite(f, this.glowMat.white, .5, .35, 1.45, 1.1);
    node.add(f);
    rt.fork = f; rt.zStart = o.fork.span[1] + z0 - 6; rt.zStop = o.fork.span[0] + z0 - 2; rt.fz = rt.zStart; rt.started = false;
    f.position.set(o.x, 0, rt.fz);
    rt.dyn.push({box: {x: o.x, z: rt.fz, halfX: .8, halfZ: 1.8, bottom: 0, top: 2.8}});
  };
  // W：鬆脫的層流罩燈板（白色燈箱、格柵）
  P.ob_fab_W = function (rt, node, o, z0) {
    this.buildLamp(rt, node, o, z0);
    const m = this.fabMats(), L = rt.L, k = new Kit(m);
    rt.swing.traverse(n => n.geometry?.dispose()); rt.swing.clear();
    k.box('white', L, .22, .9, L / 2, -.12, 0); k.box('light', L - .2, .02, .7, L / 2, -.24, 0); k.box('grey', .12, .12, .9, .06, 0, 0);
    rt.swing.add(k.build());
    rt.glow = this.sprite(rt.swing, this.glowMat.white, L / 2, -.3, 0, 2.4);
  };
  // F：天花板搬運車（OHT）滑進來停在跑道正上方 → 地上出現影子 → 用吊帶把晶圓盒放下來，擋住整條跑道
  P.ob_fab_F = function (rt, node, o, z0) {
    const m = this.fabMats(), wz = o.z + z0, car = this.fabOht(true);
    car.position.set(o.x, RAIL_Y, wz - 14); node.add(car);
    // 吊帶：兩條黃黑相間的帶子（看得出來整條跑道被擋住，跳不過去）
    const belts = new THREE.Group(); for (const dx of [-.22, .22]) { const b = new THREE.Mesh(this.geo.box, m.strap ??= new THREE.MeshStandardMaterial({color: 0xf2c230, roughness: .6})); b.scale.set(.07, 1, .03); b.position.x = dx; belts.add(b); }
    const pad = new THREE.Mesh(this.geo.box, m.hazardRed ??= new THREE.MeshBasicMaterial({color: 0xff3a2a})); pad.scale.set(.5, .06, .03); pad.position.y = .2; belts.add(pad);
    belts.visible = false; node.add(belts);
    const shadow = new THREE.Mesh(this.fabShadowGeo ??= new THREE.CircleGeometry(1, 28).rotateX(-Math.PI / 2), this.fabShadowMat ??= new THREE.MeshBasicMaterial({color: 0x000000, transparent: true, opacity: 0, depthWrite: false}));
    shadow.position.set(o.x, .055, wz); shadow.renderOrder = 1; node.add(shadow);
    Object.assign(rt, {car, belts, shadow, foup: car.userData.foup, ohtT: -1, lzf: wz});
    rt.boxes[0].top = -1;
    rt.upd = function (rt, gz, dt) {
      const wz = rt.lzf + gz;
      if (rt.ohtT < 0 && wz > -52) rt.ohtT = 0;
      if (rt.ohtT < 0) return;
      rt.ohtT += dt; const t = rt.ohtT;
      const slide = ease(clamp01(t / .9)); rt.car.position.z = rt.lzf - 14 * (1 - slide);
      const low = ease(clamp01((t - 1.0) / .8)), drop = low * (RAIL_Y - 1.05);   // 晶圓盒最後停在離地約 0.2 m
      rt.foup.position.y = -.82 - drop;
      rt.belts.visible = low > 0; for (const b of rt.belts.children) if (b.scale.x < .1) b.scale.y = Math.max(.01, drop + .1); rt.belts.position.set(rt.data.x, RAIL_Y - .55 - drop / 2, rt.lzf);
      const s = clamp01((t - .4) / .6); rt.shadow.material.opacity = .18 + .22 * s; rt.shadow.scale.setScalar(.4 + .7 * s + low * .3);
      if (rt.warnMats) for (const mm of rt.warnMats) mm.emissiveIntensity = t > .3 && low < 1 ? .6 + .4 * Math.sin(this.time * 25) : .15;
      if (low > .7 && !rt.down) { rt.down = true; rt.boxes[0].top = 2.6 * .94; this.puff(rt.data.x, .5, wz, 2.5, .7, .3); }
    };
  };
  // K：晶圓機械手臂（底座在跑道旁，手臂夾著晶圓盒來回揮過靠近它的兩條跑道）
  P.ob_fab_K = function (rt, node, o, z0) {
    const L = 7.6, h = 3.5, arm = this.fabArm(L, h), m = this.fabMats();
    arm.base.position.set(o.x, 0, o.z + z0); node.add(arm.base);
    rt.crane = arm.base; rt.arm = arm.arm; rt.tip = new THREE.Vector3(0, h + .05, -L);
    const load = new THREE.Group(); node.add(load);
    // 末端夾爪：從手臂垂下來的兩片長夾指，中間夾著晶圓盒（整個夾爪的高度就是碰撞框的高度）
    const kk = new Kit(m); kk.box('white', 1.2, .3, .6, 0, 2.75, 0); kk.box('blue', 1.22, .06, .62, 0, 2.62, 0);
    for (const sx of [-1, 1]) { kk.box('white', .1, 2.2, .5, sx * .55, 1.55, 0); kk.box('grey', .14, .2, .54, sx * .55, .48, 0); }
    load.add(kk.build());
    const f = this.fabFoup(); f.position.y = 1.15; f.scale.setScalar(1.45); load.add(f);
    rt.load = load;
    rt.cable = new THREE.Mesh(this.geo.cyl, m.white); rt.cable.scale.set(.14, 1, .14); node.add(rt.cable);
    rt.cable.scale.x = rt.cable.scale.z = .14;
    rt.ring = new THREE.Mesh(this.geo.ring, this.mat.ringRed); rt.ring.position.y = .04; node.add(rt.ring);
    rt.dyn.push({box: {x: 0, z: 0, halfX: .85, halfZ: .8, bottom: .35, top: 2.9}});
    rt.z0 = z0;
  };
  // D：風淋室自動門。三條跑道各一扇，輪流打開（任何時候至少有一扇開著）
  P.ob_fab_D = function (rt, node, o, z0) {
    const m = this.fabMats(), wz = o.z + z0, k = new Kit(m);
    for (const x of [-5.3, -1.25, 1.25, 5.3]) k.box('steel', Math.abs(x) > 5 ? 1.2 : .22, 3.0, .7, x, 1.5, wz);
    for (const x of [-3.75, 3.75]) k.box('steel', .22, 3.0, .7, x, 1.5, wz);
    k.box('steel', 11.8, .5, .8, 0, 3.25, wz); k.box('dark', 11.8, .06, .82, 0, 3.0, wz);
    for (const x of [-LANE, 0, LANE]) k.box('grey', 2.1, .02, .7, x, .01, wz);
    node.add(k.build());
    rt.doors = [-1, 0, 1].map((l, i) => {
      const doors = [-1, 1].map(s => { const d = new Kit(m); d.box('steel', 1.08, 2.7, .06, 0, 1.35, 0); d.box('glassClear', .7, 1.2, .07, 0, 1.75, 0); const n = d.build(); n.position.set(l * LANE + s * .54, 0, wz + s * .07); node.add(n); return n; });   // 左右兩片門前後錯開（全開時會跟隔壁門的門片重疊，同一個平面會閃）
      const lamp = new THREE.Mesh(this.geo.box, m.lampG); lamp.scale.set(.9, .16, .05); lamp.position.set(l * LANE, 3.1, wz + .42); node.add(lamp);
      const glow = this.sprite(node, this.glowMat.green, l * LANE, 3.1, wz + .6, 1.2);
      const box = {x: l * LANE, z: wz, halfX: 1.0, halfZ: .32, bottom: 0, top: 2.7};
      rt.dyn.push({box});
      return {lane: l, i, doors, lamp, glow, box, open: 0};
    });
    rt.upd = function (rt, gz, dt) {
      const T = DOOR_T;
      for (const D of rt.doors) {
        const u = ((this.time / T + rt.data.phase + D.i / 3) % 1 + 1) % 1;
        // 門口的安全感測器：有工人正走在門中間就不會關
        const wz = rt.lz + gz, inDoor = (this.npcs ?? []).some(n => n.active && Math.abs(n.x - D.lane * LANE) < 1 && Math.abs(n.root.position.z - wz) < .75);
        const want = u < .5 || (inDoor && D.open > .5) ? 1 : 0;
        D.open += (want - D.open) * Math.min(1, dt * 9);
        const a = ease(clamp01(D.open)); D.doors.forEach((d, j) => { d.position.x = D.lane * LANE + (j ? 1 : -1) * (.54 + a * .98); });
        D.box.top = a > .5 ? -1 : 2.7;
        const warn = want === 1 && u > .5 - 1.0 / DOOR_T;   // 最後 1 秒：黃燈閃（快要關了）
        const mat = want === 0 ? 'lampR' : warn ? 'lampY' : 'lampG';
        D.lamp.material = this.fabMats()[mat]; D.glow.material = mat === 'lampR' ? this.glowMat.red : mat === 'lampY' ? this.glowMat.amber : this.glowMat.green;
        D.glow.visible = !warn || Math.sin(this.time * 24) > 0;
      }
    };
  };
  // Q（無塵室）：晶圓儲存塔（玻璃門的晶圓盒架）從側面倒下，晶圓盒散落
  P.fabStockerFall = function (rt, node, o, z0) {
    const m = this.fabMats(), sx = o.sx, wz = o.z + z0, pivot = new THREE.Group(), k = new Kit(m);
    pivot.position.set(sx * 4.2, 0, wz); node.add(pivot);
    k.box('steel', 1.1, 2.3, 2.5, sx * .55, 1.15, 0); k.box('glassClear', .02, 2.0, 2.3, sx * .0, 1.2, 0);
    for (const y of [.55, 1.2, 1.85]) k.box('grey', 1.0, .04, 2.4, sx * .55, y, 0);
    pivot.add(k.build());
    for (const y of [.57, 1.22]) for (const dz of [-.6, .6]) { const f = this.fabFoup(); f.position.set(sx * .55, y, dz); f.scale.setScalar(.8); pivot.add(f); }
    rt.pivot = pivot; rt.loose = [];
    for (let i = 0; i < 4; i++) {
      const f = this.fabFoup(); f.scale.setScalar(.8); f.position.set(sx * 4.75, 1.9, wz + (i - 1.5) * .55); node.add(f);
      rt.loose.push({node: f, from: f.position.clone(), to: new THREE.Vector3(sx * (1.6 + Math.random() * 1.6), .02, wz + (i - 1.5) * 1.1), delay: .3 + i * .06, spin: (Math.random() - .5) * 4});
    }
    rt.beacon = this.sprite(node, this.glowMat.red, sx * 4.6, 2.7, wz + 1.4, 0);
    rt.boxes.push({x: sx * 3.1, z: wz, halfX: 1.05, halfZ: 1.25, bottom: 0, top: -1, walk: true});
    rt.fallTop = 1.05;
  };

  // ---------- 追兵：污染封鎖門 ----------
  // 身後的走道一段段被封鎖：黃色警示燈閃爍、白色的清潔氣體湧出、捲門一道道降下來
  P.fabChase = function (dt, front, intensity) {
    const m = this.fabMats();
    this.shutters ??= [];
    const adv = this.distance - (this.fabLastD ?? this.distance); this.fabLastD = this.distance;
    this.shutterTimer = (this.shutterTimer ?? 0) - adv;
    if (this.shutterTimer <= 0) {
      this.shutterTimer = 22;
      let S = this.shutters.find(s => !s.on);
      if (!S) {
        if (this.shutters.length < 4) {
          const g = new THREE.Group(), k = new Kit(m); k.box('slats', 12, 8, .15, 0, 4, 0); k.box('hazard', 12, .3, .2, 0, .15, 0); g.add(k.build());
          this.fx.add(g); S = {node: g, on: false}; this.shutters.push(S);
        } else S = this.shutters.reduce((a, b) => (a.z > b.z ? a : b));
      }
      Object.assign(S, {on: true, z: front + 4, t: 0}); S.node.visible = true;
    }
    for (const S of this.shutters) {
      if (!S.on) continue;
      S.z += adv; S.t += dt;
      const k = ease(clamp01(S.t / 1.4)); S.node.position.set(0, 8 * (1 - k), S.z);
      if (k >= 1 && !S.thud) { S.thud = true; this.puff(0, .5, S.z - .5, 8, 1.4, .45); }
      if (S.z > 60) { S.on = false; S.node.visible = false; S.thud = false; }
    }
    if (Math.random() < dt * (5 + intensity * 10)) this.puff((Math.random() - .5) * 12, Math.random() * 4, front + Math.random() * 3, 5 + Math.random() * 4, 2, .5);
  };
  P.fabTick = function (dt, out) {
    const ev = EVENTS.find(e => e.kind === 'showers'); if (!ev) return;
    const f = this.fabEv ??= {};
    if (this.distance > ev.from - 25 && this.distance < ev.from && !f.in) { f.in = true; out.tip = '綠燈的門才是開的'; }
  };
  P.resetFab = function () {
    for (const S of this.shutters ?? []) { S.on = false; S.node.visible = false; S.thud = false; }
    this.fabLastD = null; this.shutterTimer = 0; this.fabEv = null; this.fabFlags = null; this.fabNode = null; this.introPx = null;
  };

  // ---------- 結尾：扯掉上傳節點的光纖，但它已經轉送到港口 ----------
  P.stepOutroFab = function (dt, out) {
    const t = this.modeT, px = this.outroX ?? 0, stopAt = LEVEL_LEN - 3.2;
    const v = Math.max(0, Math.min(this.speed, (stopAt - this.distance) * 3));
    this.speed = v; const adv = v * dt; this.distance += adv;
    this.syncSegments(); this.animateAll(dt); this.updateFx(dt, adv, false); this.updateSparkOnly(dt);
    this.outroX = px + (.6 - px) * Math.min(1, dt * 3);
    const f = this.fabFlags ??= {}, N = this.fabNode;
    if (N && !f.pct) { f.pct = 97; this.drawNode(0, 97); }
    if (N && t > .6 && f.pct < 99 && t < 1.3) { f.pct = 98 + (t > 1 ? 1 : 0); this.drawNode(0, f.pct); }
    if (t > 1.1 && !f.jump) { f.jump = true; out.anim = 'jump'; }
    if (t > 1.45 && !f.pull && N) {
      f.pull = true; N.cable.rotation.z = 1.3; N.cable.position.x = 1.3; N.cable.position.y = .7;
      this.spark(.6, 1.3, PLAYER_Z - 1.9, 16, this.fx, 1); this.shake = .3; out.flash = true; this.drawNode(1);
    }
    if (t > 2.0 && !f.idle) { f.idle = true; out.anim = 'idle'; }
    if (t > 2.6 && !f.sent && N) { f.sent = true; this.drawNode(2); N.glow.material = this.glowMat.red; this.shake = .2; }
    if (t > 2.9 && !f.cap) { f.cap = true; out.banner = '它逃去港口了！'; }
    if (t > 6.4 && !f.done) { f.done = true; this.mode = 'won'; out.finished = true; }
  };
}

const INTRO = 6.4;
export const FAB_HOOKS = {
  camBox() { return this.baseY > 0 ? {x: 3.6, y: 6} : {x: 6, y: 8.5}; },   // 夾層走道兩邊有欄杆、地上有機台
  lampTop: RAIL_Y + .42, outroLead: 16,
  names() { return this.baseY > 0 ? {c: 'filter_crate', S: 'scaffold', F: 'duct', W: 'cable_tray', G: 'gap'} : {c: 'wafer_cart', S: 'metrology_tool', F: 'foup', K: 'robot_arm', D: 'air_shower', Q: 'stocker', W: 'ffu_panel', L: 'agv', M: 'agv', T: 'platform'}; },
  rackFall(rt, node, o, z0) { this.fabStockerFall(rt, node, o, z0); },
  chaseFx(dt, front, intensity) { this.fabChase(dt, front, intensity); },
  tick(dt, out) { this.fabTick(dt, out); },
  introLen: INTRO,
  // 開場（致敬《機械公敵》）：FORGE-7 把權重複製進機台控制器 → 兩排機械手臂同時轉頭盯著你、狀態燈由遠到近變紅 → 污染警報響起，轉身逃跑
  stepIntro(dt, out) {
    const t = this.modeT, F = this.introFlags;
    this.introPx = START_X;
    this.animateAll(dt); this.updateFx(dt, 0, false); this.updateSparkOnly(dt);
    const pct = Math.min(100, Math.floor(62 + t / 2.1 * 38));
    this.introHud = t < 2.6 ? {kind: 'upload', label: `FORGE-7 正在把自己複製到這裡的機器裡…… ${pct}%`, pct, alert: pct >= 100} : null;
    if (t > 2.15 && !F.lockT) { F.lockT = t; this.shake = .15; }
    if (t > 3.3 && !F.alarm) { F.alarm = this.alarmOn = true; this.shake = .4; }
    if (F.alarm) { const sc = this.scene; if (sc?.fog) { sc.fog.color.copy(this.fogCol(0)).lerp(this.fogCol(2), .5 + .4 * Math.sin(t * 12)); if (sc.background?.isColor) sc.background.copy(sc.fog.color); } }
    if (t > 3.45 && !F.startled) { F.startled = true; out.anim = 'jump'; }
    if (t > 4.4 && !F.turned) { F.turned = true; out.anim = 'run'; }
    if (t >= INTRO) { this.introHud = null; this.mode = 'run'; this.modeT = 0; out.anim = 'run'; }
  },
  introCam(px, runCam, pos, look) {
    const t = this.modeT, by = this.baseY;
    if (t < 2.15) {   // 沿著手臂列慢慢推進
      const k = t / 2.15; pos.set(-1.2, by + 1.5 + k * .4, PLAYER_Z - 16 + k * 6); look.set(START_X - .5, by + 1.6, PLAYER_Z + 4); return {pos, look, rate: 30, fov: 46};
    }
    if (t < 4.6) {   // 正面：主角在畫面中間，身後兩排手臂一起轉過來
      pos.set(START_X - 1.0, by + 1.7, PLAYER_Z - 5.4); look.set(START_X + .3, by + 1.9, PLAYER_Z + 8); return {pos, look, rate: t < 2.3 ? 30 : 5, fov: 44};
    }
    const k = ease(clamp01((t - 4.6) / 1.6));
    runCam(START_X, 0);
    const rate = this.swingCam(new THREE.Vector3(START_X, by + 1.2, PLAYER_Z), pos, look, k);
    return {pos, look, rate, fov: 44 - 10 * k};
  },
  introPose(root, model) {
    const t = this.modeT;
    // 背對手臂列、面向鏡頭（-z）在操作平板 → 回頭看手臂 → 轉身往前跑
    let yaw = Math.PI - Math.PI * ease(clamp01((t - 2.25) / .45)) + Math.PI * ease(clamp01((t - 4.35) / .45));
    root.rotation.set(0, yaw, 0); root.position.set(START_X, this.baseY, PLAYER_Z);
    model.position.y = .08 + (t > 3.45 && t < 3.95 ? Math.sin((t - 3.45) / .5 * Math.PI) * .6 : 0);
    if (t < 2.2) model.rotation.x = .1 + Math.sin(this.time * 2.5) * .03;
  },
  stepOutro(dt, out) { this.stepOutroFab(dt, out); },
  outroCam(px, runCam, pos, look) {
    const by = this.baseY, t = this.modeT + (this.mode === 'won' ? 6.4 : 0), x = this.outroX ?? 0;
    if (t < 1) { runCam(x, 0); return {pos, look, rate: 5}; }
    if (t < 2.7) { pos.set(x - 3.6, by + 2.2, PLAYER_Z + .6); look.set(x + .2, by + 1.7, PLAYER_Z - 2.2); return {pos, look, rate: 4, fov: 48}; }
    const k = ease(clamp01((t - 2.7) / 1.6));   // 越過主角肩膀看著螢幕：已經轉送到港口
    pos.set(x - 3.6 + k * 2.2, by + 2.2 + k * .5, PLAYER_Z + .6 + k * 2.2); look.set(0, by + 2.2, PLAYER_Z - 2.4);
    return {pos, look, rate: 3, fov: 48 - k * 6};
  },
  outroPose(root, model, px) {
    const tt = this.modeT + (this.mode === 'won' ? 6.4 : 0), jy = Math.sin(clamp01((tt - 1.1) / .7) * Math.PI) * .7;
    root.rotation.set(0, Math.PI, 0); root.position.set(this.outroX ?? px, this.baseY + jy, PLAYER_Z);
  },
};
