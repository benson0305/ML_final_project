// 教學訓練場的道具：外形換成田徑／體能訓練場會有的東西，碰撞外框和工廠版完全一樣（玩法不變）
//   c 木製跳箱（跳）  S 疊起來的大軟墊塊（換道，撞到會被壓扁成軟墊）  X 橫跨跑道的跑步帶（跳，站上去會被帶走）
//   T 訓練跳台（從橡膠階梯走上去）  W 擺錘橫桿（吊在桁架上，一端鬆脫後甩下來）  V 疊兩層的器材櫃（上層從側面倒進跑道）
import * as THREE from 'three';
import {Kit, conveyor} from './props.js';
import {MEZZ} from './level-gen.js';

const tex = (w, h, draw) => {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; return t;
};
const std = o => new THREE.MeshStandardMaterial({roughness: .8, ...o});

export function installTrack(P) {
  P.trackMats = function () {
    if (this._trm) return this._trm;
    const wood = tex(64, 64, (c, w, h) => { c.fillStyle = '#c99a5e'; c.fillRect(0, 0, w, h); for (let y = 0; y < h; y += 3) { c.fillStyle = `rgba(120,80,40,${.08 + Math.random() * .12})`; c.fillRect(0, y, w, 1); } });
    const foamStripe = (base, band) => tex(64, 64, (c, w, h) => { c.fillStyle = base; c.fillRect(0, 0, w, h); c.fillStyle = band; c.fillRect(0, h * .42, w, h * .16); });
    const rubber = tex(64, 64, (c, w, h) => { c.fillStyle = '#2b2d33'; c.fillRect(0, 0, w, h); c.fillStyle = '#383b43'; for (let x = 0; x < w; x += 8) c.fillRect(x, 0, 3, h); });
    const locker = tex(128, 128, (c, w, h) => {
      c.fillStyle = '#2d63b8'; c.fillRect(0, 0, w, h);
      for (let x = 0; x < w; x += 32) { c.fillStyle = '#244f94'; c.fillRect(x, 0, 2, h); for (let y = 14; y < 44; y += 6) { c.fillStyle = '#1a3a6e'; c.fillRect(x + 8, y, 16, 3); } c.fillStyle = '#d9dde3'; c.fillRect(x + 24, 64, 3, 12); }
    });
    const shutter = tex(64, 64, (c, w, h) => { c.fillStyle = '#c9ced6'; c.fillRect(0, 0, w, h); c.fillStyle = '#9ba2ad'; for (let y = 0; y < h; y += 6) c.fillRect(0, y, w, 2); });
    return this._trm = {
      wood: std({map: wood, roughness: .7}), leather: std({color: 0x9a3b2c, roughness: .55}), handle: std({color: 0x3b2716}),
      foamBlue: std({map: foamStripe('#2f6fd6', '#f2f2ee'), roughness: .9}), foamRed: std({map: foamStripe('#d8453a', '#f2f2ee'), roughness: .9}), foamYellow: std({map: foamStripe('#f0c23c', '#2f6fd6'), roughness: .9}),
      white: std({color: 0xf0f1ee, roughness: .5, metalness: .2}), steel: std({color: 0xb9bec6, metalness: .6, roughness: .35}), dark: std({color: 0x24282f}),
      rubber: std({map: rubber, roughness: 1}), nosing: std({color: 0xf0c23c, roughness: .6}), pad: std({color: 0x2a6fd6, roughness: .85}),
      locker: std({map: locker, roughness: .55, metalness: .25}), shutter: std({map: shutter, roughness: .5, metalness: .3}), roof: std({color: 0xe8eaec, roughness: .6}),
      belt: this.pm.belt, accent: std({color: 0xf0c23c, roughness: .55}), frame: std({color: 0xf0f1ee, roughness: .5, metalness: .2}), frameDark: std({color: 0x2a2e36}),
    };
  };

  // c：木製跳箱（一層一層往上略窄，頂上是皮革墊，側面有握把孔）
  P.ob_track_c = function (rt, node, o, z0) {
    const k = new Kit(this.trackMats()), x = o.x, z = o.z + z0;
    for (let i = 0; i < 4; i++) {
      const w = 2.0 - i * .06, d = 2.2 - i * .06, y = i * .245;
      k.box('wood', w, .23, d, x, y + .115, z);
      if (i === 2) for (const sx of [-1, 1]) k.box('handle', .02, .07, .5, x + sx * w / 2, y + .12, z);
    }
    k.box('leather', 1.78, .14, 2.0, x, 1.05, z); k.box('white', 1.8, .02, 2.02, x, .985, z);
    node.add(k.build());
  };
  // S：兩塊疊起來的大軟墊（撞倒時軟墊往前倒、壓扁在地上）
  P.ob_track_S = function (rt, node, o, z0) {
    const m = this.trackMats(), x = o.x, z = o.z + z0, hash = Math.abs(Math.floor(o.z * 7));
    const cols = ['foamBlue', 'foamRed', 'foamYellow'];
    rt.solids = [];
    for (let i = 0; i < 2; i++) {
      const k = new Kit(m), piece = k.box(cols[(hash + i) % 3], 2.08, 1.16, 2.28, 0, .58, 0).build(); // 原點在底面中心（倒下時壓扁）
      piece.position.set(x + (i ? (hash % 3 - 1) * .06 : 0), i * 1.17, z); piece.rotation.y = i ? ((hash % 5) - 2) * .03 : 0;
      node.add(piece); rt.solids.push(piece);
    }
  };
  // X：橫跨三條跑道的跑步帶（帶面會轉、方向和推人的方向一致），兩端是馬達箱
  P.ob_track_X = function (rt, node, o, z0) {
    const m = this.trackMats(), z = o.z + z0;
    const belt = conveyor(m, 11.2, {W: 1.6, H: 1.0, motor: false}); belt.position.set(0, 0, z); if (o.dir < 0) belt.rotation.y = Math.PI; node.add(belt);
    const k = new Kit(m);
    for (const sx of [-1, 1]) {
      k.box('pad', 1.0, 1.3, 2.0, sx * 6.15, .65, z); k.box('white', 1.04, .1, 2.04, sx * 6.15, 1.35, z);
      k.box('dark', .5, .3, .04, sx * 6.15, .95, z + 1.02);
    }
    node.add(k.build());
    // 帶面上的方向箭頭（跟著帶子一起動）
    rt.arrows = [];
    const am = this.trackArrowMat ??= new THREE.MeshBasicMaterial({color: 0xf0c23c, transparent: true, opacity: .85});
    const ag = this.trackArrowGeo ??= (() => { const s = new THREE.Shape([new THREE.Vector2(-.3, -.22), new THREE.Vector2(.05, -.22), new THREE.Vector2(.05, -.4), new THREE.Vector2(.4, 0), new THREE.Vector2(.05, .4), new THREE.Vector2(.05, .22), new THREE.Vector2(-.3, .22)]); const g = new THREE.ShapeGeometry(s); g.rotateX(-Math.PI / 2); return g; })();
    for (let i = 0; i < 6; i++) { const a = new THREE.Mesh(ag, am); a.position.set(0, 1.012, z); a.scale.x = o.dir; node.add(a); rt.arrows.push(a); }
    rt.upd = function (rt) { const off = (this.time * 1.2) % 1.8; rt.arrows.forEach((a, i) => { a.position.x = o.dir * (-5 + ((i * 1.8 + off) % 10.8)); }); };
  };
  // F：從上面掉下來的大軟墊（先出現紅框，接著從天上掉下來擋住整條跑道）
  P.ob_track_F = function (rt, node, o, z0) {
    const m = this.trackMats(), chunk = new THREE.Group(), k = new Kit(m);
    k.box('foamRed', 2.2, 2.4, 2.2, 0, 1.2, 0); k.box('white', 2.24, .08, 2.24, 0, 2.42, 0);
    chunk.add(k.build()); node.add(chunk);
    chunk.position.set(o.x, 30, o.z + z0); chunk.visible = false;
    Object.assign(rt, {chunk, fallT: -1}); rt.boxes[0].top = -1;
  };
  // T：訓練跳台（白色鋼架、藍色軟墊台面、橡膠階梯）
  P.ob_track_T = function (rt, node, o, z0) {
    const m = this.trackMats(), M = o.mezz, L = M.len, H = MEZZ.h, W = 2.36, hw = W / 2, k = new Kit(m), x = o.x, zf = M.zFront + z0;
    k.box('pad', W, .22, L, x, H - .11, zf - L / 2);
    k.box('white', W + .04, .1, L, x, H - .27, zf - L / 2);
    for (const sx of [-1, 1]) { k.box('nosing', .04, .1, L, x + sx * (hw + .02), H - .1, zf - L / 2); k.box('steel', .1, .1, L, x + sx * (hw - .05), .35, zf - L / 2); }
    for (let zz = 0; zz >= -L; zz -= 2.5) for (const sx of [-1, 1]) k.box('white', .16, H - .3, .16, x + sx * (hw - .08), (H - .3) / 2, zf + Math.max(-L + .08, Math.min(-.08, zz)));
    // 側面的隔板（藍白相間）：讓人一看就知道這裡不能從側面爬
    for (let zz = -1.25; zz > -L; zz -= 2.5) for (const sx of [-1, 1]) k.box(((zz / 2.5) | 0) % 2 ? 'foamBlue' : 'white', .04, 1.3, 2.3, x + sx * (hw - .02), 1.35, zf + zz);
    k.box('nosing', W, .1, .04, x, H - .1, zf + .02);
    if (M.stairs > 0) {
      const n = 9, rise = H / n, run = M.stairs / n;
      for (let i = 0; i < n; i++) { const zz = zf + M.stairs - (i + .5) * run, y = (i + 1) * rise; k.box('rubber', W - .2, y, run + .02, x, y / 2, zz); k.box('nosing', W - .2, .04, .08, x, y + .01, zz + run / 2 - .04); }
      for (const sx of [-1, 1]) k.bar('steel', new THREE.Vector3(x + sx * (hw - .1), 1.0, zf + M.stairs), new THREE.Vector3(x + sx * (hw - .1), H + 1.0, zf), .05);
    }
    if (o.lane) { const rx = x + o.lane * (hw - .03); for (let zz = 0; zz >= -L; zz -= 1.25) k.box('steel', .05, 1.0, .05, rx, H + .5, zf + Math.max(-L + .03, zz)); k.box('steel', .06, .06, L, rx, H + 1.0, zf - L / 2); }
    node.add(k.build());
  };
  // W：擺錘橫桿。跑道上方一座桁架，吊著一根軟墊橫桿；一端的吊索鬆脫後甩下來，垂在那條跑道上
  P.ob_track_W = function (rt, node, o, z0) {
    this.buildLamp(rt, node, o, z0);
    const m = this.trackMats(), wz = o.z + z0, L = rt.L;
    rt.swing.traverse(n => n.geometry?.dispose()); rt.swing.clear();
    const k = new Kit(m);
    k.box('foamYellow', L, .46, .46, L / 2, -.25, 0); for (const e of [.05, L - .05]) k.box('dark', .12, .5, .5, e, -.25, 0);
    k.box('steel', .1, .14, .14, .06, .02, 0); k.box('steel', .1, .14, .14, L - .06, .02, 0);
    rt.swing.add(k.build());
    rt.glow = this.sprite(rt.swing, this.glowMat.red, L - .05, -.25, .3, .9);
    const t = new Kit(m), top = this.th.lampTop;
    for (const sx of [-1, 1]) { t.box('white', .3, top + .4, .3, sx * 5.4, (top + .4) / 2, wz); t.box('dark', .8, .1, .8, sx * 5.4, .05, wz); }
    t.box('white', 11.1, .3, .3, 0, top + .25, wz - .3); t.box('white', 11.1, .3, .3, 0, top + .25, wz + .3);
    for (let xx = -5; xx <= 5; xx += 1) t.bar('steel', new THREE.Vector3(xx, top + .25, wz - .3), new THREE.Vector3(xx + .5, top + .25, wz + .3), .05);
    node.add(t.build());
  };
  // V（教學）：疊兩層的器材櫃（藍色烤漆、百葉通風口、跑道側是捲門）
  P.trackLocker = function (i) {
    const m = this.trackMats(), k = new Kit(m);
    k.box('locker', 2.44, 2.5, 6.0, 0, 1.25, 0); k.box('roof', 2.5, .1, 6.06, 0, 2.55, 0);
    for (const sx of [-1, 1]) k.box('shutter', .03, 2.0, 2.4, sx * 1.23, 1.15, (i % 2 ? -1 : 1) * 1.2);
    for (const sz of [-1, 1]) k.box('white', 2.46, .08, .08, 0, .04, sz * 3);
    k.box('accent', .03, .25, 5.8, 1.235, 2.25, 0); k.box('accent', .03, .25, 5.8, -1.235, 2.25, 0);
    return k.build();
  };
}

export const TRACK_HOOKS = {
  lampTop: 7.4,
  chaseFx() {},   // 教學沒有追兵
  stackModule(i) { return this.trackLocker(i); },
  names: {c: 'low', S: 'tall', F: 'drop', W: 'swing', V: 'fall', T: 'platform'},
};
