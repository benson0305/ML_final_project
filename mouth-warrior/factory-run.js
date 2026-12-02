// 工廠大逃脫：場景、障礙、崩塌追逐與所有過場（主頁、開場、落料口下墜、落地、逃出工廠）。
// 模式：home → intro → run → enterPit → fall → land → run → outro → won；任何時候崩塌追上 → caught
import * as THREE from 'three';
import {MODE, THEME, TUTORIAL, actParams, TRANSIT, ZONE_Y, zoneOf, S, LANE, ROW, SEG, SEG_ROWS, LEVEL_LEN, LAST_SEG, LOOP, PIPE_AT, PIPE_SEG, FUNNEL_D, LOWER_Y, BELT, JUMP, PLAYER, GAP, ACTS, MEZZ, FALL, LETTERS, actAt, buildLevel, baseYOf, solidsOf} from './level-gen.js';
import {installThemes, THEME_LOOK} from './themes.js';
import {sfx} from './sound.js';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
const THEME_LOOK_BASE = t => THEME_LOOK[t];
import {makeMaterials as propMaterials, Kit, conveyor, mezzanine, forklift, hopperStand, palletRack, pallet, hallWall, roofTruss, voronoiRect, chunk, bin} from './props.js';

export const PLAYER_Z = 1;
const AHEAD = 115, BEHIND = 28;
const REAR_DEBRIS = ['box-large', 'box-wide', 'structure-medium', 'pipe-large', 'conveyor-bars', 'catwalk-straight', 'structure-wall', 'pipe-large-bump', 'screen-hanging-wide'];
const SIDE_DEBRIS = ['box-small', 'cog-b', 'structure-short', 'pipe-large-bump', 'conveyor-bars', 'catwalk-straight'];
const EXTRA = ['conveyor', 'conveyor-long-sides', 'floor', 'top', 'indicator-special-arrow', 'indicator-special-cross', 'indicator-special-area', 'box-small', 'box-large', 'piston-square', 'piston-thin-square',
  'pipe-glass-large-long', 'hopper-square', 'cog-a', 'structure-wall', 'structure-window-wide', 'structure-yellow-tall', 'structure-medium', 'warning-traffic', 'warning-orange', 'cone', 'crane', 'crane-magnet',
  'machine-window', 'machine', 'scanner-low', 'robot-arm-a', 'hopper-high-square', 'screen-hanging-wide', ...REAR_DEBRIS, ...SIDE_DEBRIS];
const BELT_TINT = {1: new THREE.Color(0xc4f5e4), 0: new THREE.Color(0xffffff), '-1': new THREE.Color(0xf5c9c4)};
const ARROW_TINT = {1: new THREE.Color(0x3fe0a0), '-1': new THREE.Color(0xff5a46)};
const FOG = [new THREE.Color('#171a29'), new THREE.Color('#241827'), new THREE.Color('#33181a')];
const DUSK = new THREE.Color('#6b4a5e');
const INTRO_LEN = 5.4, START_LANE = 1;
export const HOME_SEED = 20240611;   // 主頁一律用同一張地圖（旁邊的貨架、機台每次都長一樣）

const tmpM = new THREE.Matrix4(), tmpQ = new THREE.Quaternion(), tmpV = new THREE.Vector3(), tmpS = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
function placeMatrix(p, zOffset = 0, out = new THREE.Matrix4()) {
  const s = p.s ?? S;
  tmpQ.setFromAxisAngle(UP, (p.r ?? 0) * Math.PI / 2);
  return out.compose(tmpV.set(p.x, p.y ?? 0, p.z + zOffset), tmpQ, tmpS.set(s, p.sy ?? s, s));
}
function canvasTexture(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
const ease = k => k * k * (3 - 2 * k);
const clamp01 = k => Math.min(1, Math.max(0, k));
const rand = (a, b) => a + Math.random() * (b - a);

export class FactoryRun {
  // 畫面突然震一下＝有東西砸下來／撞上：順便放「碰」的聲音（受傷、爆炸自己有聲音，不重複）
  get shake() { return this._shake ?? 0; }
  set shake(v) {
    const d = v - (this._shake ?? 0); this._shake = v;
    if (d > .14 && this.mode !== 'home' && this.time - (this._quietT ?? -9) > .2) sfx('crash', {vol: Math.min(.9, .25 + d * 1.3), gap: .18});
  }
  constructor(world, loader) {
    this.world = world; this.loader = loader; this.assets = new Map(); this.parts = new Map();
    this.built = new Map(); this.body = {y: 0, vy: 0, grounded: true};
    this.health = {invincible: 0, recovery: 0, kind: 'wall'};
    this.time = 0; this.distance = 0; this._shake = 0; this.gap = GAP.start; this.mode = 'home'; this.baseY = 0;
    this.startLane = START_LANE;
  }
  get state() { return this.mode === 'caught' || this.mode === 'won' ? this.mode : 'run'; }
  get scene() { return this.world.parent; }

  async init() {
    const names = new Set(EXTRA);
    for (const seed of [1, 2, 3]) {
      const L = buildLevel(seed);
      for (const sg of [...L.segs, ...Object.values(L.pre)]) {
        for (const p of sg.decor) if (p.a) names.add(p.a);
        for (const o of sg.obstacles) for (const p of o.parts) if (p.a) names.add(p.a);
      }
    }
    await Promise.all([...names].map(async name => {
      const {scene} = await this.loader.loadAsync(`assets/factory/${name}.glb`);
      scene.updateMatrixWorld(true);
      const parts = [];
      scene.traverse(o => {
        if (!o.isMesh) return;
        o.castShadow = true; o.receiveShadow = true;
        for (const m of [o.material].flat()) if (m.name.includes('glass')) { m.transparent = true; m.opacity = .32; m.depthWrite = false; }
        parts.push({geometry: o.geometry, material: o.material, matrix: o.matrixWorld.clone()});
      });
      this.assets.set(name, scene); this.parts.set(name, parts);
    }));
    this.makeMaterials();
    this.runRoot = new THREE.Group(); this.world.add(this.runRoot);
    this.makeFx();
    this.reset(HOME_SEED, 'home');
  }

  makeMaterials() {
    const arrowMat = [this.parts.get('indicator-special-arrow')[0].material].flat()[0];
    this.arrowMat = {};
    for (const k of ['1', '-1']) {
      const m = this.arrowMat[k] = arrowMat.clone();
      Object.assign(m, {transparent: true, opacity: .6, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2});
      m.color.copy(ARROW_TINT[k]); m.emissive = ARROW_TINT[k].clone(); m.emissiveIntensity = .25;
    }
    const std = (color, extra = {}) => new THREE.MeshStandardMaterial({color, roughness: .75, ...extra});
    this.mat = {
      steel: std(0x5a5f80, {metalness: .2}), dark: std(0x262a3d), stripe: std(0xffb443), concrete: std(0x77737f, {roughness: .95}),
      rail: std(0x9aa0b5, {metalness: .6, roughness: .4}), sleeper: std(0x3b3434), gravel: std(0x2c2a33, {roughness: 1}),
      asphalt: std(0x34333d, {roughness: 1}), line: std(0xe8e2cf), cable: std(0x1a1c26),
      train: [std(0xd8743a), std(0x3f8f8a), std(0x7b6fb0), std(0xb9523d)], trainDark: std(0x2b2f45), trainRoof: std(0xb8b7c9),
      ringRed: new THREE.MeshBasicMaterial({color: 0xff3a22, transparent: true, opacity: .55, depthWrite: false, side: THREE.DoubleSide}),
      window: new THREE.MeshStandardMaterial({color: 0x332a2a, emissive: 0xffb45a, emissiveIntensity: .8}),
      chimneyRed: std(0xb8432f), chimneyWhite: std(0xe8e0d6),
    };
    this.glow = canvasTexture(64, 64, (g) => {
      const r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
      r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(.25, 'rgba(255,255,255,.55)'); r.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = r; g.fillRect(0, 0, 64, 64);
    });
    const sprite = (color, extra = {}) => new THREE.SpriteMaterial({map: this.glow, color, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, ...extra});
    this.glowMat = {amber: sprite(0xffa640), red: sprite(0xff3020), green: sprite(0x40ff9a), white: sprite(0xfff1d0), spark: sprite(0xffd27a), fire: sprite(0xff7a2a), cyan: sprite(0x3ee6ff, {fog: false}), magenta: sprite(0xff5cf0, {fog: false}),
      dust: new THREE.SpriteMaterial({map: this.glow, color: 0x8a8196, depthWrite: false, transparent: true, opacity: .4})};
    this.geo = {box: new THREE.BoxGeometry(1, 1, 1), cyl: new THREE.CylinderGeometry(1, 1, 1, 14), ring: new THREE.RingGeometry(.75, 1.05, 32).rotateX(-Math.PI / 2), plane: new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2)};
    // 地上的紅色斜紋警示區（東西要倒下來的地方）
    const hz = canvasTexture(64, 64, (c) => { c.fillStyle = 'rgba(40,0,0,0.25)'; c.fillRect(0, 0, 64, 64); c.strokeStyle = '#ff3a22'; c.lineWidth = 14; for (let k = -64; k < 128; k += 32) { c.beginPath(); c.moveTo(k, 64); c.lineTo(k + 64, 0); c.stroke(); } });
    hz.wrapS = hz.wrapT = THREE.RepeatWrapping; hz.repeat.set(2, 4);
    this.mat.hazardFloor = new THREE.MeshBasicMaterial({map: hz, transparent: true, opacity: .7, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4});
    this.pm = propMaterials();
    // 重複使用的大型模型做成範本，各區段只複製網格（共用幾何）
    this.tpl = {wallL: hallWall(this.pm, SEG, -1), wallR: hallWall(this.pm, SEG, 1), truss: roofTruss(this.pm, 33, 13)};
    const rk = new Kit(this.pm); rk.box('roof', 34, .3, SEG, 0, 15.4, -SEG / 2);
    for (let z = -5; z > -SEG; z -= 10) rk.box('glass', 3, .32, 6, 0, 15.4, z);
    for (const sx of [-1, 1]) for (const zz of [0, 1]) { const z = -5 - zz * 10; rk.cyl('frameDark', .04, 1.5, sx * 6.5, 12.2, z); rk.cyl('frameDark', .45, .35, sx * 6.5, 11.35, z); rk.cyl('lamp', .38, .05, sx * 6.5, 11.15, z); }
    this.tpl.roof = rk.build(false);
    const fk = new Kit(this.pm); for (const x of [-6.25, -3.85, 3.85, 6.25]) fk.box('accent', .12, .02, SEG, x, .015, -SEG / 2);
    this.tpl.lines = fk.build(false);
    const yk = new Kit(this.pm); yk.box('concrete', 7.5, .12, SEG, 0, -.06, -SEG / 2); for (const x of [-1.25, 1.25]) for (let z = -1; z > -SEG; z -= 3) yk.box('accent', .1, .02, 1.8, x, .01, z);
    this.tpl.yard = yk.build(false);
    // 地坪：近牆（到 16.25）或開放廠區（到 34），左右各自
    for (const [name, x1] of [['floorNear', 16.25], ['floorWide', 34]]) for (const side of [-1, 1]) {
      const k = new Kit(this.pm);
      k.box('walkway', 2.5, .1, SEG, side * 5, -.05, -SEG / 2);
      k.box('floor', x1 - 6.25, .1, SEG, side * (6.25 + x1) / 2, -.05, -SEG / 2);
      this.tpl[name + (side < 0 ? 'L' : 'R')] = k.build(false);
    }
    // 開放廠區：柱列、較低的屋頂、遠處的牆、成排貨架與吊燈
    for (const side of [-1, 1]) {
      const k = new Kit(this.pm);
      for (let z = -2.5; z > -SEG; z -= 5) { k.box('frame', .5, 12.8, .12, side * 16.45, 6.4, z - .2); k.box('frame', .5, 12.8, .12, side * 16.45, 6.4, z + .2); k.box('frame', .12, 12.8, .4, side * 16.45, 6.4, z); k.box('frame', 17.5, .5, .3, side * 25.2, 12.3, z); }
      k.box('roof', 17.8, .3, SEG, side * 25.2, 12.75, -SEG / 2);
      k.box('frame', .34, .5, SEG, side * 16.45, 12.6, -SEG / 2);   // 比屋頂邊緣寬一點（側面不會跟屋頂側面在同一平面上閃）
      this.tpl['bay' + (side < 0 ? 'L' : 'R')] = k.build(false);
      for (const v of [0, 1]) { const r = palletRack(this.pm, 22.5, 3, 5 + v * 7 + (side > 0 ? 2 : 0)); r.rotation.y = Math.PI / 2; const g = new THREE.Group(); g.add(r); this.tpl['rack' + v + (side < 0 ? 'L' : 'R')] = g; }
    }
    // 收集品：金色齒輪
    this.goldMat = new THREE.MeshStandardMaterial({color: 0xffc23d, metalness: .85, roughness: .28, emissive: 0x6a3a00, emissiveIntensity: .6});
  }

  // ---------- 建構工具 ----------
  clone(name, p, zOffset = 0) {
    const g = new THREE.Group();
    g.add(this.assets.get(name).clone(true));
    placeMatrix(p, zOffset, g.matrix); g.matrix.decompose(g.position, g.quaternion, g.scale);
    return g;
  }
  instanced(parent, list, zOffset, {shadow = true, colors = null} = {}) {
    const byAsset = new Map();
    list.forEach((p, i) => { if (!byAsset.has(p.a)) byAsset.set(p.a, []); byAsset.get(p.a).push(i); });
    for (const [name, idx] of byAsset) for (const part of this.parts.get(name)) {
      const mesh = new THREE.InstancedMesh(part.geometry, part.material, idx.length);
      idx.forEach((i, k) => { mesh.setMatrixAt(k, placeMatrix(list[i], zOffset, tmpM).multiply(part.matrix)); if (colors) mesh.setColorAt(k, colors[i]); });
      mesh.castShadow = shadow; mesh.receiveShadow = true; mesh.computeBoundingSphere();
      parent.add(mesh);
    }
  }
  // 自製方塊（共用幾何，用縮放決定大小）
  block(parent, mat, w, h, d, x, y, z, shadow = true) {
    const m = new THREE.Mesh(this.geo.box, mat); m.scale.set(w, h, d); m.position.set(x, y, z);
    m.castShadow = shadow; m.receiveShadow = true; parent.add(m); return m;
  }
  cylinder(parent, mat, r, h, x, y, z) {
    const m = new THREE.Mesh(this.geo.cyl, mat); m.scale.set(r, h, r); m.position.set(x, y, z); m.castShadow = true; parent.add(m); return m;
  }
  // 把好幾個範本（牆、屋架、屋頂、地坪）合併成一個：同材質的方塊合成一個網格，減少每一幀的繪圖次數（draw call）
  //   list: [[範本名稱, x, z], ...]；結果會快取起來，之後每一段都直接複製
  tplMerged(key, list) {
    this.tplM ??= new Map();
    if (!this.tplM.has(key)) {
      const groups = new Map(), root = new THREE.Group();
      for (const [name, x = 0, z = 0] of list) { const g = this.tpl[name].clone(); g.position.set(x, 0, z); root.add(g); }
      root.updateMatrixWorld(true);
      root.traverse(o => {
        if (!o.isMesh || o.isInstancedMesh) return;
        const k = o.material.uuid + (o.castShadow ? 'S' : '') + (o.receiveShadow ? 'R' : '');
        if (!groups.has(k)) groups.set(k, {mat: o.material, cast: o.castShadow, recv: o.receiveShadow, geos: []});
        const geo = o.geometry.clone().applyMatrix4(o.matrixWorld); for (const a of Object.keys(geo.attributes)) if (!['position', 'normal', 'uv'].includes(a)) geo.deleteAttribute(a);
        groups.get(k).geos.push(geo.index ? geo : geo);
      });
      const out = new THREE.Group();
      for (const G of groups.values()) {
        const idx = G.geos.some(g => g.index), geos = G.geos.map(g => (idx && !g.index ? g.setIndex([...Array(g.attributes.position.count).keys()]) : (!idx && g.index ? g.toNonIndexed() : g)));
        const merged = mergeGeometries(geos); geos.forEach(g => g.dispose()); if (!merged) continue;
        const m = new THREE.Mesh(merged, G.mat); m.castShadow = G.cast; m.receiveShadow = G.recv; m.userData.ownGeo = true; out.add(m);
      }
      this.tplM.set(key, out);
    }
    const g = this.tplM.get(key).clone(); g.traverse(o => { o.userData.shared = true; }); return g;
  }
  tplClone(name) { const g = this.tpl[name].clone(); g.traverse(o => { o.userData.shared = true; }); return g; }
  // 自製模型（decor / obstacle 裡的 gen 項目）
  gen(p, zOffset) {
    let g;
    if (p.gen === 'conveyor') g = conveyor(this.pm, p.len, {motor: !p.small});
    else if (p.gen === 'hopperStand') g = hopperStand(this.pm, p.h, p.w);
    else if (p.gen === 'palletRack') g = palletRack(this.pm, p.len, 3, Math.floor(Math.abs(p.z * 13)) + 1);
    else if (p.gen === 'pallet') g = pallet(this.pm, p.stack, Math.floor(Math.abs(p.z * 7)) + 1);
    else if (p.gen === 'bin') g = bin(this.pm);
    g.position.set(p.x, p.y ?? 0, p.z + zOffset);
    // 履帶貼圖一律往輸送帶的本地 +x 方向捲；往 -x 送的輸送帶整台轉 180°
    if (p.axis === 'z') g.rotation.y = Math.PI / 2;
    else if (p.dir < 0) g.rotation.y = Math.PI;
    return g;
  }
  sprite(parent, mat, x, y, z, s) { const sp = new THREE.Sprite(mat); sp.position.set(x, y, z); sp.scale.setScalar(s); parent.add(sp); return sp; }
  ramp(p, zOffset) {
    const g = new THREE.Group(), len = p.z0 - p.z1, w = p.w, h = p.h;
    const shape = new THREE.Shape([new THREE.Vector2(0, 0), new THREE.Vector2(len, 0), new THREE.Vector2(len, h)]);
    const geo = new THREE.ExtrudeGeometry(shape, {depth: w, bevelEnabled: false});
    geo.rotateY(Math.PI / 2); geo.translate(-w / 2, 0, 0);
    const mesh = new THREE.Mesh(geo, this.mat.steel); mesh.castShadow = mesh.receiveShadow = true; mesh.userData.ownGeo = true; g.add(mesh);
    const slope = Math.atan2(h, len);
    for (let k = 1; k < 7; k++) { const s = this.block(g, this.mat.stripe, w * .9, .05, .16, 0, h * k / 7 + .03, -len * k / 7); s.rotation.x = slope; }
    // 斜坡兩側的支撐
    for (const sx of [-1, 1]) this.block(g, this.mat.dark, .08, h * .5, len * .6, sx * w / 2, h * .25, -len * .65);
    g.position.set(p.x, 0, p.z0 + zOffset);
    return g;
  }

  // ---------- 一般區段 ----------
  buildSegment(sg) {
    const g = new THREE.Group(), z0 = sg.d0, anim = [];
    g.userData = {sg, anim, obstacles: [], machines: []};
    const bays = sg.bays ?? {L: 'wall', R: 'wall'};
    if (THEME !== 'factory') this.buildShell(g, sg, z0, anim);
    else {
      // 廠房外殼（地坪、開放廠區、牆、屋架、屋頂）：同一種組合只合併一次，每一段複製（每段從 ~30 個網格變成 ~10 個）
      const keepWalls = sg.i < LAST_SEG - 2 || MODE === 'tutorial';   // 教學關沒有出口廠房，牆一路到底
      const shell = [], hall = THEME === 'factory' && sg.i < LAST_SEG - 2;
      for (const [side, sx] of [['L', -1], ['R', 1]]) {
        const open = bays[side] === 'open' && keepWalls;
        shell.push([(open ? 'floorWide' : 'floorNear') + side]);
        if (open) {
          shell.push(['bay' + side]);
          if (sg.bayKind?.[side] === 'containers') this.containerYard(g, sx, sg);
          else for (const [x, v] of [[21, 0], [27.5, 1]]) shell.push(['rack' + v + side, sx * x, -SEG / 2]);
          if (keepWalls) shell.push([sx < 0 ? 'wallL' : 'wallR', sx * 34]);
          for (const z of [-6, -18]) this.sprite(g, this.glowMat.white, sx * 24, 11.3, z, 3);
        }
        g.userData['open' + side] = open;
        if (hall && !open) shell.push([sx < 0 ? 'wallL' : 'wallR', sx * 16.25]);
      }
      // 廠房：有厚度的牆、屋架、屋頂與吊燈（出口廠房那幾段由出口模型負責）
      if (hall) {
        for (let z = -2.5; z > -SEG; z -= 5) shell.push(['truss', 0, z]);
        shell.push(['roof']);
        for (const sx of [-1, 1]) for (const z of [-5, -15]) this.sprite(g, this.glowMat.white, sx * 6.5, 10.9, z, 3.2);
      }
      g.add(this.tplMerged(shell.map(q => q.join(',')).join('|'), shell));
    }
    if (THEME !== 'factory') { /* 地面由主題負責 */ }
    else if (sg.yard) { g.add(this.tplClone('lines')); g.add(this.tplClone('yard')); }
    else {
      g.add(this.tplClone('lines'));
      const lanes = [], tints = [];
      for (let r = 0; r < SEG_ROWS; r++) for (let l = 0; l < 3; l++) {
        const z = -(z0 + r * ROW + ROW / 2);
        if (sg.pit && Math.abs(z - sg.pit.z) < 1) continue; // 落料口那一列沒有跑道
        lanes.push({a: 'conveyor', x: (l - 1) * LANE, y: -1, z, r: 1}); tints.push(BELT_TINT[sg.belts[l]]);
      }
      this.instanced(g, lanes, z0, {shadow: false, colors: tints});
      const arrows = [];
      sg.belts.forEach((b, l) => {
        if (!b) return;
        for (const part of this.parts.get('indicator-special-arrow')) {
          const mesh = new THREE.InstancedMesh(part.geometry, this.arrowMat[b], 4);
          mesh.frustumCulled = false; mesh.renderOrder = 1; g.add(mesh); arrows.push({mesh, part, lane: l, dir: b});
        }
      });
      anim.push({type: 'arrows', arrows});
    }
    const statics = [], gantries = new Map();
    const act = actAt(sg.d0);
    for (const p of sg.decor) {
      // 第二幕後的頭頂吊橋改成可動的，接近時會斷裂下垂
      if (p.gantry && p.group === 'gantry' && act >= 1) { if (!gantries.has(p.gantry)) gantries.set(p.gantry, []); gantries.get(p.gantry).push(p); continue; }
      if (p.arm || p.crane || p.cog) {
        const o = this.clone(p.a, p, z0); g.add(o);
        if (p.cog) { o.rotation.order = 'ZYX'; o.rotation.z = Math.PI / 2; }
        // 底座／柱身不動，只轉上面的關節（機械手臂第一節、吊車吊臂）
        const joint = p.arm ? o.getObjectByName('element-a') : p.crane ? o.getObjectByName('arm') : null;
        anim.push({type: p.arm ? 'arm' : p.crane ? 'crane' : 'cog', node: joint ?? o, phase: Math.random() * 6, base: (joint ?? o).rotation.y});
      } else if (!p.gen) statics.push(p);
      if (p.machine) g.userData.machines.push({x: p.x, y: 2, z: p.z + z0});
      if (p.cargo) this.addBeltCargo(g, p, z0, anim);
      if (p.gen) { g.add(this.gen(p, z0)); continue; }
      if (p.light) anim.push({type: 'glow', node: this.sprite(g, this.glowMat.amber, p.x, 1.45 * (p.s ?? S), p.z + z0, 1.1), phase: Math.random()});
    }
    for (const parts of gantries.values()) this.breakableGantry(g, parts, z0, anim);
    this.instanced(g, statics.filter(p => !p.decal), z0);
    this.instanced(g, statics.filter(p => p.decal), z0, {shadow: false});
    this.curZone = THEME !== 'factory' && sg.i >= 0 && zoneOf(sg.d0) ? 1 : 0;
    for (const o of sg.obstacles) g.userData.obstacles.push(this.buildObstacle(g, o, z0));
    this.curZone = 0;
    for (const L of sg.lamps ?? []) this.swingLamp(g, L, z0, anim);
    if (sg.gears?.length) {
      const part = this.parts.get('cog-a')[0];
      const mesh = new THREE.InstancedMesh(part.geometry, this.goldMat, sg.gears.length); mesh.frustumCulled = false; g.add(mesh);
      g.userData.gears = {mesh, list: sg.gears.map(q => ({...q, z: q.z + z0, got: this.gotGears?.has(`${sg.i}:${q.z}`), key: `${sg.i}:${q.z}`}))};
    }
    if (sg.letters?.length) g.userData.letters = sg.letters.map(q => {
      const key = `${sg.i}:${q.z}`, got = this.gotLetters?.has(key), ch = this.pickLetter(key, q.fixed && q.ch), node = this.makeLetter(ch);
      node.position.set(q.x, q.y, q.z + z0); node.visible = !got; g.add(node);
      return {...q, ch, z: q.z + z0, node, key, got};
    });
    if (sg.pit) for (const x of [-LANE, 0, LANE]) anim.push({type: 'glow', node: this.sprite(g, this.glowMat.green, x, .4, sg.pit.z + z0, 2.6), phase: x * .1, keep: true});
    g.position.y = sg.baseY;
    this.runRoot.add(g);
    return g;
  }
  buildRails(g, z0) {
    // 調車場：碎石地 + 每條跑道兩條鐵軌與枕木
    this.block(g, this.mat.gravel, 7.5, .3, SEG, 0, -.15, -z0 - SEG / 2 + z0, false);
    const rail = new THREE.InstancedMesh(this.geo.box, this.mat.rail, 6), sleeper = new THREE.InstancedMesh(this.geo.box, this.mat.sleeper, 3 * 31);
    let k = 0, n = 0;
    for (let l = -1; l <= 1; l++) {
      for (const sx of [-.72, .72]) rail.setMatrixAt(k++, tmpM.compose(tmpV.set(l * LANE + sx, .08, -SEG / 2), tmpQ.identity(), tmpS.set(.1, .16, SEG)));
      for (let z = .4; z < SEG; z += .8) sleeper.setMatrixAt(n++, tmpM.compose(tmpV.set(l * LANE, .02, -z), tmpQ.identity(), tmpS.set(2.1, .08, .32)));
    }
    rail.count = k; sleeper.count = n; rail.receiveShadow = sleeper.receiveShadow = true;
    rail.computeBoundingSphere(); sleeper.computeBoundingSphere();
    g.add(rail, sleeper);
  }
  breakableGantry(g, parts, z0, anim) {
    const node = new THREE.Group(); g.add(node);
    const pieces = [];
    for (const p of parts) {
      const o = this.clone(p.a, p, z0); node.add(o);
      if (p.a !== 'structure-yellow-tall') pieces.push({node: o, y0: o.position.y, x: o.position.x, tilt: rand(-.45, .45), drop: rand(1.2, 2.2)});
    }
    anim.push({type: 'gantry', pieces, z: parts[0].z + z0, broken: 0});
  }
  addBeltCargo(g, p, z0, anim) {
    // 貨箱大小剛好穿得過機台與掃描門的通道；速度和履帶一樣（1.2 m/s）；只有在機台裡面才看不到
    const boxes = [], len = Math.abs(p.cargo.to - p.cargo.from);
    for (let i = 0; i < 3; i++) { const b = this.clone('box-small', {x: p.x, y: 1.0, z: p.cargo.from, s: 1.2}, z0); g.add(b); boxes.push(b); }
    anim.push({type: 'cargo', boxes, from: p.cargo.from + z0, to: p.cargo.to + z0, len, phase: Math.random()});
  }

  // 貨櫃堆（開放廠區）：兩排、兩層；外側上層有一個會在你經過時往外倒
  containerYard(g, sx, sg) {
    const colors = [0xb8432f, 0x2f6fb8, 0x3c8c52, 0xc98a1b, 0x6d4fa0];
    let seed = sg.i * 7 + (sx > 0 ? 3 : 0);
    const pick = () => colors[(seed = (seed * 31 + 7) % 97) % colors.length];
    for (const [x, layers] of [[21.5, 2], [28.5, 2]]) for (const zc of [-4, -11, -18]) for (let l = 0; l < layers; l++) {
      const c = this.container(pick());
      c.position.set(sx * x, l * 2.62, zc); g.add(c);
      // 靠走道那一排、上層中間那個沒綁好：整個往走道側翻倒、橫躺在走道上（不會壓到跑道）
      if (x === 21.5 && l === 1 && zc === -11) g.userData.anim.push({type: 'container', node: c, dir: -sx, x0: sx * x, z: zc, t: -1});
    }
  }
  container(color) {
    this.containerMats ??= new Map();
    if (!this.containerMats.has(color)) { const m = this.pm.wall.clone(); m.color = new THREE.Color(color); this.containerMats.set(color, m); }
    const mats = {...this.pm, body: this.containerMats.get(color)};
    const k = new Kit(mats);
    k.box('body', 2.44, 2.6, 6.06, 0, 1.3, 0);
    for (const sz of [-1, 1]) { k.box('frameDark', 2.5, .14, .14, 0, .07, sz * 3); k.box('frameDark', 2.5, .14, .14, 0, 2.545, sz * 3); for (const sx of [-1, 1]) k.box('frameDark', .14, 2.63, .14, sx * 1.18, 1.315, sz * 3); }   // 框比箱體高 1.5 cm（頂面同高會閃）
    for (const sx of [-.4, .4]) k.box('steel', .05, 2.3, .05, sx, 1.3, 3.04);
    return k.build();
  }
  // 吊燈：一邊的鏈條斷掉後像鐘擺一樣甩動（一直在頭頂高處，不會打到人）
  swingLamp(g, L, z0, anim) {
    const pivot = new THREE.Group(); pivot.position.set(L.x + 1.5, 11.2, L.z + z0); g.add(pivot);
    const k = new Kit(this.pm);
    k.box('frameDark', 3.2, .16, .42, -1.5, -.08, 0); k.box('lamp', 2.9, .05, .2, -1.5, -.18, 0);
    k.cyl('steel', .03, 1.8, -3.05, .9, 0);   // 斷掉那一邊的鏈條（跟著燈具一起甩）
    const fix = k.build(false); pivot.add(fix);
    const chain = new THREE.Mesh(this.geo.cyl, this.pm.steel); chain.scale.set(.03, 1.8, .03); chain.position.set(L.x + 1.5, 12.1, L.z + z0); g.add(chain);
    const glow = this.sprite(pivot, this.glowMat.white, -1.5, -.4, 0, 2.6);
    anim.push({type: 'lamp', pivot, glow, z: L.z + z0, x: L.x, t: -1});
  }

  // 每個字母位置出哪個字，等那段場景載入時才決定：一半機率出你還缺的字母，一半完全隨機（重建時沿用同一個）
  pickLetter(key, fixed) {
    if (fixed) return fixed;   // 教學關：固定照順序出現
    this.letterPick ??= new Map();
    if (!this.letterPick.has(key)) {
      const missing = LETTERS.filter(c => !this.letters?.has(c));
      this.letterPick.set(key, missing.length && Math.random() < .5 ? missing[Math.floor(Math.random() * missing.length)] : LETTERS[Math.floor(Math.random() * LETTERS.length)]);
    }
    return this.letterPick.get(key);
  }
  // 字母晶片：六角形的發光晶片，上面是字母（M L P O W E R）
  makeLetter(ch) {
    this.letterMats ??= {};
    if (!this.letterMats[ch]) {
      const t = canvasTexture(128, 128, (c, w, h) => {
        const hex = r => { c.beginPath(); for (let k = 0; k < 6; k++) { const a = Math.PI / 6 + k * Math.PI / 3; c.lineTo(64 + Math.cos(a) * r, 64 + Math.sin(a) * r); } c.closePath(); };
        hex(60); const gr = c.createLinearGradient(0, 0, 128, 128); gr.addColorStop(0, '#0e2c5a'); gr.addColorStop(1, '#3a1260'); c.fillStyle = gr; c.fill();
        c.lineWidth = 6; c.strokeStyle = '#5ff2ff'; c.shadowColor = '#3ee6ff'; c.shadowBlur = 14; hex(57); c.stroke();
        c.lineWidth = 2; c.strokeStyle = '#ff7cf3'; hex(46); c.stroke();
        c.shadowBlur = 18; c.fillStyle = '#ffffff'; c.font = 'bold 66px "Segoe UI", Arial, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(ch, 64, 68);
      });
      this.letterMats[ch] = new THREE.MeshBasicMaterial({map: t, transparent: true, alphaTest: .2, side: THREE.DoubleSide, fog: false});
      this.letterGeo ??= new THREE.PlaneGeometry(1.3, 1.3);
    }
    const g = new THREE.Group(), face = new THREE.Mesh(this.letterGeo, this.letterMats[ch]); g.add(face);
    this.sprite(g, this.glowMat.cyan, 0, 0, -.05, 2.8);
    return g;
  }

  // ---------- 障礙 ----------
  buildObstacle(g, o, z0) {
    const node = new THREE.Group(); g.add(node);
    const rt = {data: o, node, spent: false, boxes: o.boxes.map(b => ({...b, z: b.z + z0, ramp: b.ramp && {near: b.ramp.near + z0, far: b.ramp.far + z0}})), dyn: [], lz: o.z + z0};
    // 教學與其他章節：同一種障礙換成符合那個場景的道具（碰撞外框不變）；地上的警示標記照用
    const themed = THEME !== 'factory' ? (this.curZone ? this['ob_' + THEME + '2_' + o.kind] : null) ?? this['ob_' + THEME + '_' + o.kind] : null;   // 換場景之後（地下室、夾層、甲板）用另一套道具
    for (const p of o.parts) {
      if (p.proxy) continue; // 只用來做離線穿模檢查的外框
      if (themed && !p.decal) continue;
      if (p.custom === 'ramp') { node.add(this.ramp(p, z0)); continue; }
      if (p.gen) { node.add(this.gen(p, z0)); continue; }
      const c = this.clone(p.a, p, z0); node.add(c);
      if (!p.decal && o.kind === 'S') (rt.solids ??= []).push(c);
      if (p.warn) {
        const mats = [];
        c.traverse(m => { if (m.isMesh) { m.material = [m.material].flat()[0].clone(); m.material.emissive = new THREE.Color(0xff2a10); m.material.emissiveIntensity = 0; mats.push(m.material); m.castShadow = false; } });
        rt.warnMats = mats; rt.warnNode = c;
      }
    }
    if (themed) { themed.call(this, rt, node, o, z0); return rt; }
    const x = o.x;
    if (o.kind === 'P') {
      const housing = this.clone('piston-square', {x, y: 7.7, z: o.z, s: 2.3}, z0);
      const rod = this.clone('piston-thin-square', {x, y: 0, z: o.z, s: 1.2}, z0);
      const head = this.clone('piston-square', {x, y: 0, z: o.z, s: 2.25}, z0);
      node.add(housing, rod, head);
      Object.assign(rt, {head, rod, phase: o.phase, pistonY: 5.4});
    }
    if (o.kind === 'Y') for (let i = 0; i < 2; i++) {
      const b = this.clone('box-small', {x: 0, y: 1.0, z: o.z, s: 1.5, r: 1}, z0); node.add(b);
      rt.dyn.push({node: b, box: {x: 0, z: o.z + z0, halfX: .5, halfZ: .45, bottom: 1.0, top: 1.95}, offset: i * .5});
    }
    if (o.kind === 'F') {
      // 塌落的天花板：混凝土板 + 斷掉的鋼樑，平常藏在高處
      const chunk = new THREE.Group(); node.add(chunk);
      if (THEME === 'dc') {
        // 資料中心：斷掉的天花板線槽（黃色光纖槽＋電纜＋天花板板材）
        const k = new Kit(this.themeMats());
        k.box('tray', 2.3, .08, .7, 0, .9, 0, .25, 0, .12); k.box('cableBlue', 2.1, .14, .5, 0, 1.0, 0, .25, 0, .12);
        k.box('cable', 2.2, .5, .9, .1, .3, .3, -.15, .3, 0); k.box('ceil', 1.2, .06, 1.2, -.4, 1.5, -.2, .5, .2, .3); k.box('ceil', 1.2, .06, 1.2, .5, .1, .4, -.3, .6, .1);
        chunk.add(k.build());
      } else {
      this.block(chunk, this.mat.concrete, 2.3, 1.1, 2.3, 0, .55, 0);
      this.block(chunk, this.mat.concrete, 1.5, .7, 1.4, .2, 1.4, -.2).rotation.set(.2, .5, .15);
      const beam = this.clone('structure-medium', {x: -.6, y: .8, z: .3, s: 2.2}); beam.rotation.set(.3, .4, 1.1); chunk.add(beam);
      for (let k = 0; k < 4; k++) this.block(chunk, this.mat.rail, .06, 1.2, .06, rand(-.9, .9), 1.2, rand(-.9, .9)).rotation.set(rand(-.6, .6), 0, rand(-.6, .6));
      }
      chunk.position.set(x, 30, o.z + z0); chunk.visible = false;
      Object.assign(rt, {chunk, fallT: -1});
      rt.boxes[0].top = -1; // 落地前沒有碰撞
    }
    if (o.kind === 'K') this.buildCrane(rt, node, o, z0);
    if (o.kind === 'W') this.buildLamp(rt, node, o, z0);
    if (o.kind === 'V' || o.kind === 'Q') this.buildSideFall(rt, node, o, z0);
    if (o.kind === 'J') this.buildVent(rt, node, o, z0);
    if (o.kind === 'Z') this.buildLaser(rt, node, o, z0);
    if (o.kind === 'L') { const f = forklift(this.pm); f.position.set(x, 0, o.z + z0); f.rotation.y = o.dir > 0 ? 0 : Math.PI; node.add(f); }
    if (o.kind === 'T') {
      const m = o.mezz, g = mezzanine(this.pm, m.len, {H: MEZZ.h, stairs: m.stairs, railSide: o.lane || 0, seed: Math.floor(Math.abs(o.z)) + 1});
      g.position.set(x, 0, m.zFront + z0); node.add(g);
    }
    if (o.kind === 'M') {
      // 迎面而來的堆高機：在倉儲區走道的另一端出發，開到入口停下
      const f = forklift(this.pm); node.add(f);
      rt.beacon = this.sprite(f, this.glowMat.amber, 0, 2.95, -.6, 1.4);
      this.sprite(f, this.glowMat.white, -.45, 1.3, .85, 1.1); this.sprite(f, this.glowMat.white, .45, 1.3, .85, 1.1);
      rt.fork = f; rt.zStart = o.fork.span[1] + z0 - 6; rt.zStop = o.fork.span[0] + z0 - 2; rt.fz = rt.zStart; rt.started = false;
      f.position.set(x, 0, rt.fz);
      rt.dyn.push({box: {x, z: rt.fz, halfX: .8, halfZ: 1.8, bottom: 0, top: 2.8}});
    }
    return rt;
  }
  buildCrane(rt, node, o, z0) {
    // 先在沒有父物件時量出吊臂末端（模型座標），再放進場景
    const crane = this.clone('crane', {x: 0, z: 0, s: 3});
    crane.updateMatrixWorld(true);
    const arm = crane.getObjectByName('arm'), box = new THREE.Box3().setFromObject(arm ?? crane);
    crane.position.set(o.x, 0, o.z + z0); node.add(crane);
    rt.tip = new THREE.Vector3((box.min.x + box.max.x) / 2, box.min.y + .2, box.min.z + .5);
    rt.crane = crane; rt.arm = crane.getObjectByName('arm');
    const load = new THREE.Group(); node.add(load);
    const magnet = this.clone('crane-magnet', {x: 0, y: 1.15, z: 0, s: 2}); load.add(magnet);
    const cargo = this.clone('box-large', {x: 0, y: .3, z: 0, s: 1.5}); load.add(cargo);
    rt.load = load;
    rt.cable = this.cylinder(node, this.mat.cable, .05, 1, 0, 0, 0);
    rt.ring = new THREE.Mesh(this.geo.ring, this.mat.ringRed); rt.ring.position.y = .04; node.add(rt.ring);
    rt.dyn.push({box: {x: 0, z: 0, halfX: .85, halfZ: .8, bottom: .35, top: 2.9}});
    rt.z0 = z0;
  }
  // 長吊燈：兩條鏈條吊在 5.2 m 高；遠端鏈條斷掉後以近端為支點甩下來，垂在跑道上
  buildLamp(rt, node, o, z0) {
    const L = 3.6, hy = 5.2, hx = o.x, wz = o.z + z0, top = this.th?.lampTop ?? 12.8;
    const base = new THREE.Group(); base.position.set(hx, hy, wz); base.rotation.y = o.dir > 0 ? 0 : Math.PI; node.add(base);
    const swing = new THREE.Group(); base.add(swing);
    const k = new Kit(this.pm);
    k.box('frameDark', L, .34, .5, L / 2, -.17, 0); k.box('steel', L - .1, .08, .62, L / 2, -.36, 0); k.box('lamp', L - .3, .06, .3, L / 2, -.42, 0);
    for (const e of [.12, L - .12]) k.box('steel', .1, .12, .5, e, .02, 0);
    k.cyl('steel', .025, .7, L - .12, .4, 0); // 跟著燈具甩的一截斷鏈
    swing.add(k.build());
    rt.glow = this.sprite(swing, this.glowMat.white, L / 2, -.45, 0, 2.6);
    this.cylinder(node, this.mat.cable, .028, top - hy, hx, (top + hy) / 2, wz);
    const fx = hx + o.dir * (L - .12);
    rt.farCable = this.cylinder(node, this.mat.cable, .028, top - hy, fx, (top + hy) / 2, wz); rt.farX = fx; rt.cableTop = top;
    this.mat.ringLamp ??= this.mat.ringRed.clone(); rt.ring = new THREE.Mesh(this.geo.ring, this.mat.ringLamp); rt.ring.position.set(hx, .04, wz); rt.ring.scale.setScalar(1.15); rt.ring.visible = false; node.add(rt.ring);
    Object.assign(rt, {swing, L, hx, hy, dir: o.dir, lampT: -1});
    rt.dyn.push({box: {x: hx + o.dir * L / 2, z: wz, halfX: L / 2, halfZ: .3, bottom: hy - .3, top: hy + .1}});
  }
  updateLamp(rt, gz, dt) {
    const wz = rt.lz + gz;
    if (rt.lampT < 0 && wz > -48) { rt.lampT = 0; this.spark(rt.farX, rt.hy + .2, wz, 8); }
    if (rt.lampT < 0) return;
    rt.lampT += dt; const t = rt.lampT, L = rt.L;
    let phi;
    if (t < .6) { phi = Math.abs(Math.sin(t * 34)) * .05 * (t / .6); rt.glow.visible = Math.random() > .45; if (Math.random() < dt * 12) this.spark(rt.farX, rt.cableTop - 1, wz, 3); }
    else {
      const u = t - .6;
      phi = Math.PI / 2 * (1 - Math.cos(2.2 * u) * Math.exp(-.9 * u));
      if (!rt.snapped) {
        rt.snapped = true; this.spark(rt.farX, rt.hy, wz, 14); this.shake = Math.max(this.shake, .14);
        const stub = 1.6; rt.farCable.scale.y = stub; rt.farCable.position.y = rt.cableTop - stub / 2; rt.ring.visible = true;
      }
      rt.glow.visible = Math.random() > .12;
      rt.ring.material.opacity = .4 + .25 * Math.sin(this.time * 10);
    }
    rt.swing.rotation.z = -phi;
    const ex = rt.hx + rt.dir * L * Math.cos(phi), ey = rt.hy - L * Math.sin(phi), b = rt.dyn[0].box;
    b.x = (rt.hx + ex) / 2; b.halfX = Math.abs(ex - rt.hx) / 2 + .2; b.bottom = Math.min(rt.hy, ey) - .25; b.top = Math.max(rt.hy, ey) + .1;
    rt.ring.position.x = rt.hx + (ex - rt.hx) * .5;
  }
  // 跑道旁的貨櫃堆／貨架：先搖晃（地上出現紅色斜紋警示），再從側面倒進最外側跑道
  buildSideFall(rt, node, o, z0) {
    const sx = o.sx, wz = o.z + z0, len = o.rows * ROW;
    const warn = new THREE.Mesh(this.geo.plane, this.mat.hazardFloor);
    warn.scale.set(2.5, 1, len + .4); warn.position.set(sx * 2.85, .03, wz); warn.visible = false; warn.renderOrder = 1; node.add(warn);
    Object.assign(rt, {sx, warn, fallT: -1, lzc: wz});
    const colors = [0xb8432f, 0x2f6fb8, 0x3c8c52, 0xc98a1b, 0x6d4fa0], h = Math.floor(Math.abs(o.z) * 3);
    if (o.kind === 'V') {
      const mod = i => (this.th?.stackModule ? this.th.stackModule.call(this, i) : this.container(colors[i % 5]));   // 教學：器材櫃
      const lower = mod(h); lower.position.set(sx * 5.42, 0, wz); node.add(lower);
      const top = mod(h + 2); top.position.set(sx * 5.42, 2.62, wz); node.add(top);
      rt.top = top;
      rt.beacon = this.sprite(node, this.glowMat.red, sx * 4.4, 5.6, wz + 2.6, 0);
      rt.boxes.push({x: sx * 2.9, z: wz, halfX: 1.22, halfZ: 2.95, bottom: 0, top: -1});
    } else if (this.th?.rackFall) {
      this.th.rackFall.call(this, rt, node, o, z0);   // 資料中心：機櫃／無塵室：晶圓儲存塔
    } else {
      const pivot = new THREE.Group(); pivot.position.set(sx * 4.5, 0, wz); node.add(pivot);
      const rack = palletRack(this.pm, 5.4, 2, h % 50 + 3); rack.rotation.y = Math.PI / 2; rack.position.x = sx * .65; pivot.add(rack);
      rt.pivot = pivot;
      rt.loose = [];
      for (let i = 0; i < 4; i++) {
        const b = this.clone(i % 2 ? 'box-small' : 'box-large', {x: sx * (5.15 + rand(-.2, .2)), y: 3.45, z: wz + (i - 1.5) * 1.25, s: i % 2 ? 1.5 : 1.25}); b.rotation.y = rand(-.3, .3); node.add(b);
        rt.loose.push({node: b, from: b.position.clone(), to: new THREE.Vector3(sx * rand(1.5, 3.3), 0, wz + (i - 1.5) * 1.3 + rand(-.3, .3)), delay: .35 + i * .07 + rand(0, .1), spin: rand(-2, 2)});
      }
      rt.beacon = this.sprite(node, this.glowMat.red, sx * 4.4, 3.8, wz + 2.4, 0);
      rt.boxes.push({x: sx * 2.6, z: wz, halfX: 1.15, halfZ: 2.6, bottom: 0, top: -1, walk: true});
    }
  }
  updateSideFall(rt, gz, dt) {
    const wz = rt.lzc + gz, sx = rt.sx, o = rt.data;
    if (rt.fallT < 0 && wz > -40) { rt.fallT = 0; rt.warn.visible = true; this.spark(sx * 4.3, o.kind === 'V' ? 5.2 : 3.4, wz, 8); }
    if (rt.fallT < 0) return;
    rt.fallT += dt; const t = rt.fallT, W = .9;
    rt.warn.material.opacity = .45 + .3 * Math.sin(this.time * 12);
    rt.beacon.scale.setScalar(!rt.down && ((this.time * 4) % 1) < .5 ? 2.2 : .01);
    if (rt.down && t > rt.down + 1.5) rt.warn.visible = false;
    if (rt.down && t > rt.down + 1.2) return;
    let ang, drop = 0, landed = false;
    if (t < W) { ang = Math.abs(Math.sin(t * 20)) * .06 * (t / W); if (Math.random() < dt * 6) this.puff(sx * 4.6, o.kind === 'V' ? 2.7 : .3, wz + rand(-2, 2), 1.4, .5, .3); }
    else {
      const k1 = clamp01((t - W) / (o.kind === 'V' ? .8 : .7)); ang = Math.PI / 2 * k1 * k1;
      if (o.kind === 'Q') landed = k1 >= 1;
      else if (k1 >= 1) { const k2 = clamp01((t - W - .8) / .4); drop = 2.62 * k2 * k2; landed = k2 >= 1; }
    }
    if (o.kind === 'V') {
      rt.top.rotation.z = sx * ang;
      rt.top.position.set(sx * 4.2 + sx * 1.22 * Math.cos(ang), 2.62 + 1.22 * Math.sin(ang) - drop, rt.lzc);
    } else {
      rt.pivot.rotation.z = sx * ang;
      for (const b of rt.loose) {
        const k = clamp01((t - W - b.delay) / .55);
        if (k <= 0) { // 還在貨架上：跟著貨架傾斜
          const c = Math.cos(ang), s = Math.sin(ang), lx = b.from.x - sx * 4.5, ly = b.from.y;
          b.node.position.set(sx * 4.5 + lx * c - sx * ly * s, Math.max(0, lx * sx * s + ly * c), b.from.z); b.mid = b.node.position.clone(); continue;
        }
        const st = b.mid ?? b.from;
        b.node.position.lerpVectors(st, b.to, k); b.node.position.y = THREE.MathUtils.lerp(st.y, 0, k * k) + Math.sin(k * Math.PI) * .7;
        b.node.rotation.set(b.spin * k, b.node.rotation.y, sx * k * Math.PI / 2);
      }
    }
    if (landed && !rt.down) {
      rt.down = t; rt.boxes[0].top = rt.fallTop ?? (o.kind === 'V' ? 2.44 : 1.3) * .94;
      this.puff(sx * 2.9, 1, wz, 9, 1.6, .55); this.puff(sx * 2.9, .6, wz + 2, 6, 1.4, .45); this.puff(sx * 2.9, .6, wz - 2, 6, 1.4, .45);
      this.spark(sx * 2.9, .4, wz, 14); if (wz > -45) this.shake = Math.max(this.shake, .32);
    }
  }
  fogCol(act) { const L = this.lookOf(); if (!L) return FOG[Math.max(0, act)]; return (this._fogC ??= {})[THEME + (L === THEME_LOOK_BASE(THEME) ? '' : 'z') + act] ??= new THREE.Color(L.fog[Math.max(0, act)]); }
  // 障礙的所有碰撞框（靜態＋會動的），快取起來避免每一幀配置新陣列（減少 GC 造成的卡頓）
  boxesOf(rt) {
    if (rt._src !== rt.boxes || rt._nb !== rt.boxes.length || rt._nd !== rt.dyn.length) { rt._all = rt.boxes.concat(rt.dyn.map(d => d.box)); rt._src = rt.boxes; rt._nb = rt.boxes.length; rt._nd = rt.dyn.length; }
    return rt._all;
  }
  disposeGroup(g) {
    g.traverse(o => { if (o.isInstancedMesh) o.dispose(); if (o.userData.ownGeo && !o.userData.shared) o.geometry.dispose(); });
    for (const rt of g.userData.obstacles || []) for (const m of rt.warnMats || []) m.dispose();
    g.parent?.remove(g);
  }

  // ---------- 特效 ----------
  makeFx() {
    this.fx = new THREE.Group(); this.runRoot.add(this.fx);
    this.debris = [];
    const make = (names, scale, mode, copies) => names.forEach(name => {
      for (let k = 0; k < copies; k++) {
        const node = this.clone(name, {x: 0, z: 0, s: S * scale * (.85 + k * .2)}); node.visible = false; this.fx.add(node);
        this.debris.push({node, mode, active: false, v: new THREE.Vector3(), spin: new THREE.Vector3()});
      }
    });
    make(REAR_DEBRIS, .85, 'rear', 4); make(SIDE_DEBRIS, .5, 'side', 4);
    this.dust = [];
    for (let i = 0; i < 70; i++) { const s = new THREE.Sprite(this.glowMat.dust.clone()); s.visible = false; this.fx.add(s); this.dust.push({node: s, life: 0, max: 1}); }
    this.sparks = [];
    for (let i = 0; i < 70; i++) { const s = new THREE.Sprite(this.glowMat.spark); s.visible = false; s.scale.setScalar(.35); this.fx.add(s); this.sparks.push({node: s, life: 0, v: new THREE.Vector3()}); }
    this.flashes = [];
    for (let i = 0; i < 8; i++) { const s = new THREE.Sprite(this.glowMat.fire.clone()); s.visible = false; this.fx.add(s); this.flashes.push({node: s, life: 0}); }
    this.alarm = new THREE.PointLight(0xff3a1a, 0, 45, 1.3); this.world.add(this.alarm);
  }
  // rear：身後的崩塌前緣，落地後留在原地；side：前方兩側走道（保持淨空），落地後也留著
  spawnDebris(zWorld, mode = 'rear', xFixed) {
    const d = this.debris.find(x => !x.active && x.mode === mode); if (!d) return;
    let x = xFixed;
    if (x === undefined) {
      if (mode === 'side') {
        x = (Math.random() < .5 ? -1 : 1) * rand(4.2, 5.0); // 走道內側（外側留給逃跑的工人）
        const row = Math.floor((this.distance + PLAYER_Z - zWorld) / ROW);
        if (this.level.segs[0].reserved.G.has(row) || row < 0 || (row * ROW > PIPE_AT - 30 && row * ROW < PIPE_AT + 5)) return;
      } else x = rand(-9, 9);
    }
    d.active = true; d.node.visible = true; d.landed = false;
    d.node.position.set(x, rand(14, 22), zWorld);
    d.node.rotation.set(rand(0, 6), rand(0, 6), rand(0, 6));
    d.v.set(0, rand(-6, -2), 0);
    d.spin.set(rand(-4, 4), rand(-4, 4), rand(-4, 4));
  }
  puff(x, y, z, size = 3, life = 1.2, opacity = .4, color = 0x8a8196) {
    const p = this.dust.find(d => d.life <= 0); if (!p) return;
    p.node.material.color.setHex(color);   // 預設是灰色的煙塵；水花是白藍色
    p.life = p.max = life * rand(.7, 1.3); p.size = size; p.node.visible = true; p.op = opacity;
    p.node.position.set(x, y, z); p.node.material.opacity = opacity;
  }
  spark(x, y, z, n = 8, parent = this.fx, power = 1) {
    for (let i = 0; i < n; i++) {
      const s = this.sparks.find(q => q.life <= 0); if (!s) return;
      if (s.node.parent !== parent) parent.add(s.node);
      s.life = rand(.4, .8); s.node.visible = true; s.node.position.set(x, y, z);
      s.v.set(rand(-4, 4) * power, rand(3, 8) * power, rand(-4, 4) * power);
    }
  }
  explode(x, y, z, size = 6, quiet = false) {
    const f = this.flashes.find(q => q.life <= 0); if (!f) return;
    const dz = Math.abs(z - PLAYER_Z); this._quietT = this.time;
    if (this.mode !== 'home') sfx('boom', {vol: (quiet ? .2 : .8) * Math.max(.15, 1 - dz / 40), rate: .9 + Math.random() * .2, pan: Math.max(-.8, Math.min(.8, x / 8)), gap: quiet ? 1.3 : .12});
    f.life = f.max = .55; f.size = size; f.node.visible = true; f.node.position.set(x, y, z);
    this.spark(x, y, z, 16, this.fx, 1.4); this.puff(x, y + 1, z, size * .9, 2, .5);
    if (!quiet && Math.abs(z - PLAYER_Z) < 30) this.shake = Math.max(this.shake, .22);
  }
  updateFx(dt, advance, spawn) {
    const front = PLAYER_Z + this.gap;
    const intensity = clamp01(1 - (this.gap - 4) / 22);
    if (spawn && this.th?.chaseFx) this.th.chaseFx.call(this, dt, front, intensity);   // 每一章追在身後的東西不一樣
    else if (spawn) {
      this.debrisTimer = (this.debrisTimer ?? 0) - dt;
      if (this.debrisTimer <= 0) { this.spawnDebris(front + rand(-1, 3)); this.debrisTimer = .45 - intensity * .3; }
      if (Math.random() < dt * (3 + intensity * 10)) this.puff(rand(-10, 10), rand(0, 5), front + rand(0, 4), rand(5, 9), 2);
      const sideRate = [.5, 1, 1.8][Math.min(2, Math.max(0, this.act))] + intensity;
      if (Math.random() < dt * sideRate) this.spawnDebris(-rand(10, 45), 'side');
      // 第二幕起：兩側機台爆炸
      this.boomTimer = (this.boomTimer ?? 2) - dt;
      if (this.act >= 1 && this.boomTimer <= 0) {
        this.boomTimer = this.act >= 2 ? rand(.8, 1.6) : rand(1.8, 3.2);
        const list = [];
        for (const g of this.built.values()) for (const m of g.userData.machines) { const wz = m.z + g.position.z; if (wz < -12 && wz > -60) list.push([m.x, m.y, wz]); }
        if (list.length) this.explode(...list[Math.floor(Math.random() * list.length)]);
      }
    }
    for (const d of this.debris) {
      if (!d.active) continue;
      const n = d.node; n.position.z += advance;
      if (!d.landed) {
        d.v.y -= 30 * dt; n.position.addScaledVector(d.v, dt);
        n.rotation.x += d.spin.x * dt; n.rotation.y += d.spin.y * dt; n.rotation.z += d.spin.z * dt;
        if (n.position.y <= .35) {
          n.position.y = .35; this.puff(n.position.x, .6, n.position.z, 3.5, 1); this.spark(n.position.x, .4, n.position.z, 5);
          if (Math.abs(n.position.z - PLAYER_Z) < 16) this.shake = Math.max(this.shake, .14);
          d.landed = true; n.rotation.x = Math.round(n.rotation.x / (Math.PI / 2)) * Math.PI / 2; n.rotation.z = Math.round(n.rotation.z / (Math.PI / 2)) * Math.PI / 2;
        }
      }
      if (n.position.z > 32) { d.active = false; n.visible = false; }
    }
    for (const p of this.dust) {
      if (p.life <= 0) continue;
      p.life -= dt; const k = 1 - p.life / p.max;
      p.node.position.z += advance; p.node.position.y += dt * .9;
      p.node.scale.setScalar(p.size * (.6 + k * 1.4)); p.node.material.opacity = p.op * (1 - k);
      if (p.life <= 0) p.node.visible = false;
    }
    for (const s of this.sparks) {
      if (s.life <= 0) continue;
      s.life -= dt; s.v.y -= 18 * dt; s.node.position.addScaledVector(s.v, dt);
      if (s.node.parent === this.fx) s.node.position.z += advance;
      if (s.life <= 0) s.node.visible = false;
    }
    for (const f of this.flashes) {
      if (f.life <= 0) continue;
      f.life -= dt; const k = 1 - f.life / f.max;
      f.node.position.z += advance; f.node.scale.setScalar(f.size * (.4 + Math.sin(k * Math.PI) * 1.2)); f.node.material.opacity = 1 - k;
      if (f.life <= 0) f.node.visible = false;
    }
    this.fx.position.y = this.baseY;
    const inRun = ['run', 'intro', 'caught', 'enterPit'].includes(this.mode);
    this.alarm.position.set(0, this.baseY + 7, Math.min(front, 14));
    this.alarm.intensity = !inRun || !this.alarmOn ? 0 : intensity * (16 + Math.sin(this.time * 9) * 7) + (this.act >= 1 ? 3 + Math.sin(this.time * 6) * 2 : 0) + (this.mode === 'intro' ? 14 * (1 + Math.sin(this.time * 10)) : 0);
    // 霧色隨幕數變紅
    const sc = this.scene;
    if (sc?.fog && inRun) { sc.fog.color.lerp(this.fogCol(this.act), Math.min(1, dt)); if (sc.background?.isColor) sc.background.copy(sc.fog.color); }
  }

  // ---------- 流程 ----------
  reset(seed = Math.floor(Math.random() * 1e9), startMode = 'intro') {
    this.noBlink = false;
    for (const g of this.built.values()) this.disposeGroup(g);
    this.built.clear();
    for (const k of ['shaft', 'outro', 'rig']) if (this[k]) { this.disposeGroup(this[k].group); this[k] = null; }
    this.ride = null; this.camRoll = 0; this._push = 0;
    this.level = buildLevel(seed); this.seed = seed; this.solidCache = new Map();
    this.time = 0; this.distance = 0; this.distOff = 0; this.gap = GAP.start; this.shake = 0; this.act = -1; this.baseY = 0;
    this.body = {y: 0, vy: 0, grounded: true}; this.jumpBuffer = 0; this.coyote = 0;
    this.health = {invincible: 0, recovery: 0, kind: 'wall'};
    this.speed = ACTS[0].run; this.lastLane = START_LANE + 1; this.camY = 0; this.fall = null; this.land = null;
    for (const sp of this.introFlags?.sprites ?? []) sp.parent?.remove(sp);
    this.holdSpeed = false; this.arena = null; this.hover = 0; this.laneMax = 1; this.idleRun = false; this.bossCard = false;
    this.endlessLv = 0; this.mode = startMode; this.modeT = 0; this.alarmOn = startMode === 'run'; this.introFlags = {}; this.introHud = null; this.dcEv = null;
    this.tut = {i: 0, phase: 'approach'}; this.hitCount = 0; this.timeScale = 1; this.abilitySeen = new Set(); this.gears = 0; this.gotGears = new Set(); this.gotLetters = new Set(); this.letterPick = new Map(); this.letters = new Set(); this.power = null; this.flung = []; this.attn = []; this.dropLabels = [];
    // 裝甲、變身、同步留下的所有特效都清掉（換模式時不會殘留）
    for (const D of this.dropPool ?? []) { D.on = false; D.mesh.visible = false; }
    for (const m of this.beams ?? []) m.visible = false;
    for (const p of this.trail ?? []) { p.life = 0; p.node.visible = false; }
    if (this.chaseWarn) this.chaseWarn.visible = this.chaseMark.visible = false;
    this.tLift = 0; this.pendingAbility = null;
    for (const a of this.armorSets?.values() ?? []) a.show(false);
    if (this.tfx) this.tfx.group.visible = false; this.usedNpc = new Set(); this.npcTimer = 2; this.tripBoxes ??= [];
    for (const b of this.tripBoxes) b.node.parent?.remove(b.node); this.tripBoxes = [];
    for (const n of this.npcs ?? []) this.releaseNpc(n);
    for (const d of this.debris) { d.active = false; d.node.visible = false; }
    for (const p of [...this.dust, ...this.sparks, ...this.flashes]) { p.life = 0; p.node.visible = false; }
    const look = this.lookOf(); this.resetDcLights(); this.resetFab(); this.resetPort(); this.resetCore(); this.resetBack(); this.resetDcDrone?.(); this.caughtClear?.(); this.dcFlags = null;
    this.alarm?.color.setHex(look?.alarm ?? 0xff3a1a);
    this.lightScale = 1; if (this.scene?.fog) { this.scene.fog.near = look?.near ?? 30; this.scene.fog.far = look?.far ?? 110; }
    if (this.scene?.fog) { this.scene.fog.color.copy(this.fogCol(0)); if (this.scene.background?.isColor) this.scene.background.copy(this.scene.fog.color); }
    this.runRoot.visible = true;
    this.syncSegments();
    this.updateHud(true);
  }
  beginIntro() { if (this.mode === 'home') { this.mode = 'intro'; this.modeT = 0; } }
  skipIntro() { const L = this.th?.introLen ?? INTRO_LEN; if (this.mode === 'intro' && this.modeT < L - .7) { this.modeT = L - .7; this.alarmOn = true; } }
  requestJump() { this.jumpBuffer = .18; }
  canSteer() { return this.mode === 'run' || (this.mode === 'fall' && this.fall && !this.fall.inTube) || (this.mode === 'ride' && !!this.ride?.steer); }
  // 管子裡不能換道（會穿過管壁），只有在斷口的空中才可以
  canQueueSteer() { return this.canSteer(); }
  laneOf(x) { return THREE.MathUtils.clamp(Math.round(x / LANE) + 1, 0, 2); }
  segAt(d) { return this.level.segs[Math.min(LAST_SEG, Math.floor(Math.max(0, d) / SEG))]; }
  segByIndex(i) { return i < 0 ? this.level.pre[i] : this.level.segs[i]; }

  // 無盡模式：跑到 LOOP.at 就把整個世界往回挪 5000 m（看得到的區段、工人、跌倒的紙箱都原封不動，只是換了編號），
  // 之後就從 LOOP.to 那裡的地圖繼續產生。畫面上的公尺數用 distance + distOff，所以一直往上加、沒有終點
  loopBack() {
    const P = LOOP.at - LOOP.to, K = P / SEG;
    this.distance -= P; this.distOff = (this.distOff ?? 0) + P;
    this.built = new Map([...this.built].map(([i, g]) => [i - K, g]));
    for (const n of this.npcs ?? []) if (n.active) { n.tz += P; if (n.catchD != null) n.catchD -= P; if (n.d0 != null) n.d0 -= P; }
    for (const tb of this.tripBoxes ?? []) if (tb.tz != null) tb.tz += P;
    this.usedNpc = new Set(); this.gotGears = new Set(); this.gotLetters = new Set();   // 舊區段身上已經記著撿過了；新產生的區段要重新有齒輪
  }
  get totalDistance() { return this.distance + (this.distOff ?? 0); }
  syncSegments() {
    if (LOOP && this.distance >= LOOP.at) this.loopBack();
    const behind = ['home', 'intro', 'outro', 'won'].includes(this.mode) ? 75 : BEHIND;
    const first = Math.max(-3, Math.floor((this.distance - behind) / SEG)), last = Math.min(LAST_SEG, Math.floor((this.distance + AHEAD) / SEG));
    // 長平台、堆高機走道會跨好幾段：這些障礙還沒完全跑過之前，起點那一段不卸載（之前平台會突然消失）
    for (const [i, g] of this.built) if (i > last || (i < first && (this.segByIndex(i).reach ?? -1e9) < this.distance - behind)) { this.disposeGroup(g); this.built.delete(i); }
    for (let i = first; i <= last; i++) if (!this.built.has(i)) this.built.set(i, this.buildSegment(this.segByIndex(i)));
    for (const [i, g] of this.built) g.position.z = PLAYER_Z + this.distance - this.segByIndex(i).d0;
    // 落料口豎井與地下落地室
    const nearPit = TRANSIT === 'pipe' && this.distance > PIPE_AT - 120 && this.distance < PIPE_AT + 45;
    if (nearPit && !this.shaft) this.buildShaft();
    if (!nearPit && this.shaft) { this.disposeGroup(this.shaft.group); this.shaft = null; }
    if (this.shaft) this.shaft.group.position.z = PLAYER_Z + this.distance - PIPE_AT;
    // 其他章節換場景的裝置（貨梯、升降平台、岸橋）
    if (TRANSIT && TRANSIT !== 'pipe' && this.th?.buildRig) {
      const near = this.distance > PIPE_AT - 140 && this.distance < PIPE_AT + 40;
      if (near && !this.rig) this.rig = this.th.buildRig.call(this);
      if (!near && this.rig) { this.disposeGroup(this.rig.group); this.rig = null; }
      if (this.rig) this.rig.group.position.z = PLAYER_Z + this.distance - PIPE_AT;
    }
    // 出口外的世界
    const nearExit = this.distance > LEVEL_LEN - 130 && THEME === 'factory';
    if (nearExit && !this.outro) this.buildOutro();
    if (this.outro) this.outro.group.position.z = PLAYER_Z + this.distance - LEVEL_LEN;
  }

  step(dt, input) {
    const out = {hit: null, landed: false, jumped: false, push: 0, setLane: null, dead: false, finished: false, anim: null, banner: null};
    dt *= this.timeScale ?? 1;   // 教學關接近障礙時放慢
    this.time += dt; this.modeT += dt;
    const h = this.health; h.invincible = Math.max(0, h.invincible - dt); h.recovery = Math.max(0, h.recovery - dt);
    const m = this.mode;
    if (m === 'home') { this.animateAll(dt); this.updateFx(dt, 0, false); }
    else if (m === 'intro') this.stepIntro(dt, out);
    else if (m === 'run') this.stepRun(dt, input.x, out);
    else if (m === 'enterPit') this.stepEnterPit(dt, input.x, out);
    else if (m === 'ride') this.th.stepRide.call(this, dt, input.x, out);
    else if (m === 'fall') this.stepFall(dt, input.x, out);
    else if (m === 'land') this.stepLand(dt, out);
    else if (m === 'outro') (this.th?.stepOutro ? this.th.stepOutro.call(this, dt, out) : this.stepOutro(dt, out));
    else if (m === 'sync' || m === 'card' || m === 'tutorialDone') { /* 神經同步／教學說明卡／教學結束：世界暫停，由介面處理 */ }
    else if (m === 'transform') this.stepTransform(dt, out);
    else { this.animateAll(dt); this.updateFx(dt, 0, m === 'caught' && THEME === 'factory'); this.updateSparkOnly(dt); this.updateNpcs(dt, 99, out); if (m === 'caught') this.caughtStep(dt, out); }
    this.shake = Math.max(0, this.shake - dt);
    const near = m === 'run' ? clamp01(1 - this.gap / 10) * .22 : 0;
    this.shakeAmount = Math.max(this.shake, near);
    this.updateHud();
    return out;
  }
  updateSparkOnly(dt) {
    for (const s of this.sparks) { if (s.life <= 0) continue; s.life -= dt; s.v.y -= 18 * dt; s.node.position.addScaledVector(s.v, dt); if (s.life <= 0) s.node.visible = false; }
  }

  // 開場：主角在流水線前工作 → 警報、身後天花板與設備大規模坍塌、爆炸 → 嚇一跳回頭 → 轉身逃跑
  stepIntro(dt, out) {
    if (this.th?.stepIntro) return this.th.stepIntro.call(this, dt, out);   // 每一章自己的開場
    const t = this.modeT, F = this.introFlags;
    this.animateAll(dt);
    if (t > 1.5 && !F.alarm) { F.alarm = this.alarmOn = true; this.shake = .6; }
    if (this.alarmOn) {
      F.deb = (F.deb ?? 0) - dt;
      if (F.deb <= 0) { this.spawnDebris(PLAYER_Z + rand(4, 26)); if (Math.random() < .6) this.spawnDebris(PLAYER_Z + rand(6, 30)); F.deb = .12; }
      if (Math.random() < dt * 10) this.puff(rand(-14, 14), rand(0, 6), PLAYER_Z + rand(5, 28), rand(6, 11), 2.2, .5);
      if (Math.random() < dt * 3.5) this.explode(rand(-14, 14) * (Math.random() < .5 ? 1 : -1), rand(1, 6), PLAYER_Z + rand(8, 30), rand(6, 10));
      this.shake = Math.max(this.shake, .18);
      // 燈光閃爍
      const sc = this.scene; if (sc?.fog) { const red = .5 + .5 * Math.sin(t * 14); sc.fog.color.copy(this.fogCol(0)).lerp(this.fogCol(2), red * .7); if (sc.background?.isColor) sc.background.copy(sc.fog.color); }
    }
    if (t > 1.9 && !F.npc) { F.npc = true; for (const [x, z] of [[-5.2, -6], [-8, -14], [9.6, 6]]) this.spawnNpc({kind: 'bg', x, tz: z, speed: rand(5, 6.5), y: 0}); }
    if (this.alarmOn) this.updateNpcs(dt, 99, out);
    if (t > 2.3 && !F.startled) { F.startled = true; out.anim = 'jump'; }
    if (t > 3.45 && !F.turned) { F.turned = true; out.anim = 'run'; }
    this.updateFx(dt, 0, false);
    if (t >= INTRO_LEN) { this.mode = 'run'; this.modeT = 0; out.anim = 'run'; }
  }

  stepRun(dt, px, out) {
    this.px = px;
    const h = this.health;
    if (this.resumeAnim) { out.anim = 'run'; this.resumeAnim = false; }
    const act = actAt(this.distance);
    if (act !== this.act) this.act = act;   // 幕數只改變節奏和顏色，不另外跳字
    if (MODE === 'endless') { const D = this.totalDistance, lv = Math.max(0, Math.floor((D - 1050) / 1000) + 1); if (lv > (this.endlessLv ?? 0)) { this.endlessLv = lv; if (D > 1100) out.banner = lv <= 5 ? `${Math.round(D / 1000)} km　速度提升` : `${Math.round(D / 1000)} km！`; } }
    const A = actParams(this.distance), sg = this.segAt(this.distance), lane = this.laneOf(px);
    const belt = this.onTrain ? 0 : sg.belts[lane];
    let target = this.body.grounded ? A.run + belt * BELT : Math.max(A.run, this.takeoffSpeed ?? A.run);
    if (h.recovery > 0) target *= .5;
    if (this.holdSpeed) target = 0;   // 魔王關的競技場：站在原地
    const P = this.power;
    if (P) target = (A.run + 1) * (1 + .5 * this.lrAt(P.t) / 3e-4);   // 速度跟著學習率排程（warmup + cosine）
    this.speed += (target - this.speed) * Math.min(1, dt * (this.body.grounded ? 4 : 10));
    const advance = this.speed * dt;
    this.distance += advance;
    if (!this.holdSpeed) this.gap = Math.min(GAP.max, this.gap + (this.speed - A.collapse) * dt);
    this.syncSegments();

    let floor = 0, standOn = null, onTrain = false;
    const pz = PLAYER_Z, py = this.body.y;
    const groups = [...this.built.values()]; if (this.shaft && this.baseY === LOWER_Y) groups.push(this.shaft.group);
    for (const g of groups) {
      const gz = g.position.z;
      for (const rt of g.userData.obstacles) {
        const o = rt.data;
        if (rt.smashed) continue;
        if (rt.upd) rt.upd.call(this, rt, gz, dt);   // 主題道具自己的動畫／機制
        else if (o.kind === 'P') this.updatePress(rt, gz);
        else if (o.kind === 'Y') this.updateCargoBelt(rt);
        else if (o.kind === 'K') this.updateCrane(rt, gz);
        else if (o.kind === 'F') this.updateFalling(rt, gz, dt);
        else if (o.kind === 'M') this.updateMovingTrain(rt, gz, dt);
        else if (o.kind === 'W') this.updateLamp(rt, gz, dt);
        else if (o.kind === 'J') this.updateVent(rt, gz, dt);
        else if (o.kind === 'Z') this.updateLaser(rt);
        else if (o.kind === 'V' || o.kind === 'Q') this.updateSideFall(rt, gz, dt);
        if (rt.toppling && !rt.toppled) { this.curGz = gz; this.updateTopple(rt, dt); }
        for (const b of this.boxesOf(rt)) {
          const wz = b.z + gz;
          if (P) {
            // 飛行中：平台、低貨箱、橫向輸送帶 → 提前抬高從上面飛過；其他擋路的東西直接撞飛
            if (b.hole || Math.abs(px - b.x) >= PLAYER.halfX + b.halfX) continue;
            if ((b.walk || b.ramp) && pz - wz < b.halfZ + 5 && wz - pz < b.halfZ + PLAYER.halfZ) { floor = Math.max(floor, b.top); if (b.train) onTrain = true; continue; }
            if (b.top > b.bottom && Math.abs(pz - wz) < PLAYER.halfZ + b.halfZ + .4 && py < b.top && py + PLAYER.height > b.bottom && o.kind !== 'T') this.smash(rt, gz, px);
            continue;
          }
          if (b.top <= b.bottom || Math.abs(px - b.x) >= PLAYER.halfX + b.halfX || Math.abs(pz - wz) >= PLAYER.halfZ + b.halfZ) continue;
          // 走道缺了一段：沒跳起來就會一腳踩空、絆一下（扣崩塌距離），再從洞裡撐上來
          if (b.hole) { if (this.body.grounded && py < .1 && !rt.spent && h.invincible <= 0 && this.hurt(out, 'trip', rt)) { this.body.vy = 5; this.body.grounded = false; this.puff(px, -.3, pz, 1.6, .6, .35); } continue; }
          if (b.ramp) {
            const k = clamp01((b.ramp.near + gz - pz) / (b.ramp.near - b.ramp.far));
            if (k * b.top > floor) { floor = k * b.top; onTrain = k > .5; }
            continue;
          }
          if (b.walk && py >= b.top - .5) { if (b.top > floor) { floor = b.top; standOn = rt; onTrain = !!b.train; } continue; }
          // 從側面靠上平台：上不去就退回原跑道，不扣血
          if (b.train && Math.abs(pz - wz) < b.halfZ - .45) { out.setLane = this.lastLane - 1; continue; }
          // 沒有樓梯的平台：跳起來撞到正面就攀上去（不扣血）；在地上直接撞才算撞到
          if (b.train && b.walk && !this.body.grounded && py > b.top - 1.95) { this.body.y = b.top; this.body.vy = 0; this.body.grounded = true; floor = Math.max(floor, b.top); onTrain = true; out.landed = true; this.mantled = true; continue; }
          // 撞過一次的平台正面：不再扣血，但也不能穿過去（擠到旁邊或爬上去）
          if (b.train && (rt.spent || h.invincible > 0)) { const l = this.bounceLane(lane, wz); if (l != null) out.setLane = l; else { this.body.y = b.top; floor = Math.max(floor, b.top); onTrain = true; } continue; }
          if (py < b.top && py + PLAYER.height > b.bottom && h.invincible <= 0 && !rt.spent) {
            this.hurt(out, b.walk && !b.train ? 'trip' : 'wall', rt);
            if (b.walk && !b.train) { this.body.y = b.top; this.body.vy = 0; this.body.grounded = true; floor = Math.max(floor, b.top); standOn = rt; }
            else if (o.kind === 'S') this.topple(rt);   // 紙箱堆被撞倒
            else { const l = this.bounceLane(lane, wz); if (l != null) out.setLane = l; else if (b.train) { this.body.y = b.top; floor = Math.max(floor, b.top); } }
          }
        }
      }
    }
    this.onTrain = onTrain;
    // 收集金色齒輪
    for (const g of this.built.values()) {
      const G = g.userData.gears; if (!G) continue;
      for (const q of G.list) {
        if (q.got) continue;
        const wz = q.z + g.position.z;
        if (Math.abs(px - q.x) < 1.05 && Math.abs(pz - wz) < 1.1 && Math.abs(this.body.y + 1.1 - q.y) < 1.7 && g.position.y === this.baseY) {
          q.got = true; this.gotGears.add(q.key); this.gears++; out.gear = true;
          this.spark(q.x, q.y, wz, 6);
        }
      }
    }
    // 收集字母
    for (const g of this.built.values()) for (const q of g.userData.letters ?? []) {
      if (q.got || g.position.y !== this.baseY) continue;
      const wz = q.z + g.position.z;
      if (Math.abs(px - q.x) < 1.1 && Math.abs(pz - wz) < 1.2 && Math.abs(this.body.y + 1.1 - q.y) < 1.9) {
        q.got = true; q.node.visible = false; this.gotLetters.add(q.key); this.letters.add(q.ch); out.letter = q.ch;
        this.spark(q.x, q.y, wz, 12); this.puff(q.x, q.y, wz, 2.4, .5, .35);
      }
    }
    this.updateNpcs(dt, px, out);
    if (P) {
      // 飛行：離地約 1.1 m 滑行，跟著地形（平台、斜坡）升降；不能跳、不會受傷
      this.jumpBuffer = 0; this.body.vy = 0; this.body.grounded = true;
      this.body.y += (floor + 1.1 - this.body.y) * Math.min(1, dt * 7);
      this.onTrain = onTrain;
      this.updatePower(dt, px, advance, out);
      this.animateAll(dt); this.updateFx(dt, advance, true); this.th?.tick?.call(this, dt, out);
      if (this.baseY === 0 && this.atTransit()) { this.endPower(); this.startTransit(out, lane, px, this.body.y); }
      if (this.distance >= LEVEL_LEN - (this.th?.outroLead ?? 1)) { this.endPower(); this.mode = 'outro'; this.modeT = 0; this.outroX = px; }
      this.lastLane = lane; this.updateFlung(dt, advance); this.tutorialTick(out, dt);
      return;
    }
    this.jumpBuffer = Math.max(0, this.jumpBuffer - dt);
    this.coyote = this.body.grounded ? .1 : Math.max(0, this.coyote - dt);
    if (this.jumpBuffer > 0 && (this.body.grounded || this.coyote > 0) && h.recovery <= 0) {
      this.body.vy = JUMP.speed; this.body.grounded = false; this.jumpBuffer = 0; this.coyote = 0; out.jumped = true; this.takeoffSpeed = this.speed;
    }
    const wasAir = !this.body.grounded;
    if (this.body.grounded && floor < this.body.y - .05) { this.body.grounded = false; this.takeoffSpeed = this.speed; }
    if (!this.body.grounded) {
      this.body.vy -= JUMP.gravity * dt; this.body.y += this.body.vy * dt;
      if (this.body.vy <= 0 && this.body.y <= floor) { this.body.y = floor; this.body.vy = 0; this.body.grounded = true; }
    } else this.body.y = floor;
    out.landed = (wasAir && this.body.grounded) || out.landed;
    if (out.landed && standOn && (standOn.data.kind === 'X' || standOn.data.kind === 'Y')) out.push = standOn.data.dir;
    if (out.landed) this.puff(px, this.body.y + .2, pz + .3, 1.4, .5);

    this.animateAll(dt);
    this.updateFx(dt, advance, true);
    this.th?.tick?.call(this, dt, out);   // 章節自己的事件（例如主照明被切斷）
    if (this.murmurQ && !out.murmur) { out.murmur = this.murmurQ; this.murmurQ = null; }
    if (this.gap <= 0) { this.mode = 'caught'; this.modeT = 0; out.dead = true; this.endPower?.(); this.caughtStart(px); }   // 每一章被追上的演出不一樣（theme-caught.js）
    // 落料口：上層樓最後一列
    if (this.baseY === 0 && this.atTransit()) this.startTransit(out, lane, px, 0);
    if (this._push) { out.push = this._push; this._push = 0; }   // 船身傾斜：往低的一側滑一條跑道
    if (this.distance >= LEVEL_LEN - (this.th?.outroLead ?? 1)) { this.mode = 'outro'; this.modeT = 0; this.outroX = px; }
    this.lastLane = lane; this.updateFlung(dt, advance);
    this.tutorialTick(out, dt);
    // 七個字母都到手：在安全的路段啟動神經同步
    if (this.mode === 'run' && this.letters.size >= LETTERS.length && this.body.grounded && this.syncAllowed()) { this.mode = 'sync'; this.modeT = 0; out.sync = true; }
  }
  // 換場景：第 1 章是落料口（玻璃管下墜），其他章節交給各章的「搭乘」段落（貨梯、升降平台、岸橋）
  atTransit() { return TRANSIT && this.distance >= (TRANSIT === 'pipe' ? FUNNEL_D - .6 : this.th?.rideAt?.() ?? Infinity); }
  startTransit(out, lane, px, y) {
    for (const n of this.npcs ?? []) this.releaseNpc(n);
    if (TRANSIT === 'pipe') { this.mode = 'enterPit'; this.modeT = 0; this.pit = {lane, y, vy: 0, x: px}; out.anim = 'fall'; return; }
    this.mode = 'ride'; this.modeT = 0; this.ride = {x: px, flags: {}}; sfx('whoosh', {vol: .8}); this.body = {y: 0, vy: 0, grounded: true}; this.th.startRide.call(this, out);
  }
  endRide(out) {   // 搭乘結束：回到跑步（在新的場景），身後的追兵被甩開一段
    this.baseY = ZONE_Y; this.mode = 'run'; this.modeT = 0; this.ride = null; this.body = {y: 0, vy: 0, grounded: true};
    this.gap = Math.max(this.gap, 18); out.anim = 'run'; this.syncSegments();
  }
  // 裝甲的偵測頭：畫面上每個東西的框、類別與信心值（主程式負責投影到螢幕上畫）
  detections() {
    const out = [], NAME = (typeof this.th?.names === 'function' ? this.th.names.call(this) : this.th?.names) ?? {c: 'crate', S: 'crate_stack', L: 'forklift', M: 'forklift', P: 'press', F: 'debris', K: 'crane_load', X: 'conveyor', Y: 'conveyor', W: 'lamp', V: 'container', Q: 'rack', T: 'platform'};
    const conf = (key, base = .8) => { let h = 0; for (const ch of String(key)) h = (h * 31 + ch.charCodeAt(0)) % 997; return Math.min(.995, base + (h % 100) / 100 * (.99 - base) + Math.sin(this.time * 7 + h) * .006); };
    for (const g of this.built.values()) {
      if (g.position.y !== this.baseY) continue;
      for (const rt of g.userData.obstacles) {
        if (rt.smashed || !NAME[rt.data.kind]) continue;
        const bs = this.boxesOf(rt).filter(b => b.top > b.bottom); if (!bs.length) continue;
        const mn = new THREE.Vector3(1e9, 1e9, 1e9), mx = new THREE.Vector3(-1e9, -1e9, -1e9);
        for (const b of bs) { mn.min(tmpV.set(b.x - b.halfX, b.bottom, b.z + g.position.z - b.halfZ)); mx.max(tmpV.set(b.x + b.halfX, b.top, b.z + g.position.z + b.halfZ)); }
        if (mx.z < PLAYER_Z - 45 || mn.z > PLAYER_Z - 1) continue;
        mn.y += this.baseY; mx.y += this.baseY;
        out.push({min: mn, max: mx, label: NAME[rt.data.kind], conf: conf(rt.lz + rt.data.kind)});
      }
    }
    for (const n of this.npcs ?? []) {
      if (!n.active) continue; const p = n.root.position;
      if (p.z < PLAYER_Z - 75 || p.z > PLAYER_Z - 1) continue;
      out.push({min: new THREE.Vector3(p.x - .5, p.y, p.z - .4), max: new THREE.Vector3(p.x + .5, p.y + 2.75, p.z + .4), label: 'person', conf: conf(n.tz, .86)});
    }
    for (const c of this.attn ?? []) { const wz = c.q.z + c.g.position.z, y = c.q.y + this.baseY; out.push({min: new THREE.Vector3(c.q.x - .55, y - .55, wz - .2), max: new THREE.Vector3(c.q.x + .55, y + .55, wz + .2), label: 'gear', alpha: c.a}); }
    for (const g of this.built.values()) for (const q of g.userData.letters ?? []) { if (q.got) continue; const wz = q.z + g.position.z; if (wz < PLAYER_Z - 60 || wz > PLAYER_Z - 1) continue; const y = q.node.position.y + g.position.y; out.push({min: new THREE.Vector3(q.x - .7, y - .7, wz - .1), max: new THREE.Vector3(q.x + .7, y + .7, wz + .1), label: `token "${q.ch}"`, conf: conf(q.key, .9)}); }
    for (const L of this.dropLabels ?? []) out.push({text: 'Dropout(p=0.5)', pos: L.pos.clone(), t: L.t});
    return out;
  }
  // ---------- 教學關 ----------
  // 每一課：approach（還沒到）→ card（暫停、鏡頭帶你看那個東西、說明）→ try（自己試；接近時放慢，做對了才恢復）→ 下一課
  get lesson() { return this.level.lessons?.[this.tut.i]; }
  tutorialTick(out, dt = 0) {
    if (MODE !== 'tutorial') return;
    this.gap = Math.max(this.gap, 7);
    const T = this.tut, L = this.lesson;
    if (!L) { if (this.distance >= TUTORIAL.end && this.mode === 'run') { this.mode = 'tutorialDone'; this.timeScale = 1; out.tutorialDone = true; } return; }
    if (T.rewind != null) { T.rewind -= dt / Math.max(.05, this.timeScale); if (T.rewind <= 0) this.rewindTo(L.d - 38); return; }
    if (T.phase === 'approach') {
      const start = L.armor ? this.power != null : L.npc ? this.distance >= L.d - 10 : this.distance >= L.d - 40;
      if (start && !L.title) T.phase = 'try';
      else if (start) { T.phase = 'card'; this.mode = 'card'; this.modeT = 0; this.timeScale = 1; out.card = L; out.prompt = ''; this.tutorialNpc(L); }
      return;
    }
    if (T.phase !== 'try') return;
    // 這一課要你做的事做到了沒
    const lane = this.lastLane - 1, row = Math.floor(L.d / ROW);
    let dist = (L.d ?? this.distance) - this.distance, ok = true;
    if (L.need === 'path') ok = (this.level.grid[row]?.[lane + 1] ?? '.') === '.';
    if (L.need === 'jump') ok = !this.body.grounded && this.body.y > .4;
    if (L.need === 'dodge') {
      const n = T.npc;
      // dist：工人離你多遠（身後的工人：在你後面幾公尺；迎面的：在你前面幾公尺）
      if (n?.active && n.state === 'run') { ok = Math.abs(n.x - lane * LANE) > 1; dist = L.npc === 'chase' ? this.distance + n.tz : -(this.distance + n.tz); }
      else dist = -99;
    }
    const slowAt = L.need === 'jump' ? 6.5 : 13;
    const slow = L.need && !ok && dist > 0 && dist < slowAt;
    this.timeScale += ((slow ? .22 : 1) - this.timeScale) * Math.min(1, dt / Math.max(.05, this.timeScale) * 8);
    const prompt = slow ? L.keys.join('  ') : '';
    if (prompt !== T.prompt) { T.prompt = prompt; out.prompt = prompt; }
    if (L.need && ok && dist > 0 && dist < slowAt && !T.praised) { T.praised = true; out.prompt = '✓'; T.prompt = '✓'; }
    if (out.hit) { T.rewind = .9; out.prompt = '再試一次'; T.prompt = '再試一次'; return; }
    // 字母：沒收齊就跑過頭 → 倒帶重來
    if (L.letters && this.letters.size < LETTERS.length && this.distance > L.letters.at(-1) + 12) { this.gotLetters.clear(); this.letters = new Set(); T.rewind = .4; out.prompt = '再試一次：字母都在中間跑道'; T.prompt = out.prompt; return; }
    const done = L.need === 'dodge' ? (dist === -99 || dist < -4) : L.armor ? true : L.letters ? this.mode !== 'run' || this.letters.size >= LETTERS.length : this.distance > (L.d + (L.rows?.length ?? 1) * ROW + 4);
    if (done) { T.i++; T.phase = 'approach'; T.praised = false; T.npc = null; this.timeScale = 1; out.prompt = ''; T.prompt = ''; }
  }
  // 說明卡關掉：開始練習（需要的話把工人放出來，就放在你現在的跑道上）
  closeCard() {
    if (this.mode !== 'card') return;
    if (this.bossCard) { this.bossCard = false; this.mode = 'run'; this.modeT = 0; return; }   // 魔王關每一條命開始前的說明卡
    const L = this.lesson; this.mode = 'run'; this.modeT = 0; this.tut.phase = 'try';
    const lane = this.lastLane - 1, by = this.baseY;
    const n = this.tut.npc;   // 說明卡出現時就已經放好（鏡頭轉過去看得到人）；現在才開始跑
    if (n && L.npc === 'chase') Object.assign(n, {x: lane * LANE, tx: lane * LANE, catchD: this.distance + 34, d0: this.distance, back: 9});
    if (n && L.npc === 'oncoming') Object.assign(n, {x: lane * LANE, tx: lane * LANE});
  }
  // 教學的工人：說明卡一出現就站在鏡頭看得到的地方（身後 9 m／前方 42 m，在你的跑道上）
  tutorialNpc(L) {
    if (!L.npc) return;
    const lane = this.lastLane - 1, by = this.baseY;
    const n = L.npc === 'chase' ? this.spawnNpc({kind: 'chase', x: lane * LANE, tx: lane * LANE, catchD: this.distance + 34, d0: this.distance, back: 9, tz: -(this.distance - 9), speed: 15, y: by})
      : this.spawnNpc({kind: 'oncoming', x: lane * LANE, tx: lane * LANE, tz: -(this.distance + 42), speed: 6.5, y: by});
    if (!n) return;
    this.tut.npc = n;
    n.root.position.set(n.x, by, PLAYER_Z + this.distance + n.tz); n.root.rotation.set(0, L.npc === 'chase' ? Math.PI : 0, 0);
    n.mixer.update(.3);
    if (n.warn) { n.warn.visible = L.npc === 'oncoming'; n.mark.visible = n.warn.visible; n.mark.position.set(n.x, by + .06, n.root.position.z - 1.4); }
  }
  // 撞到了：倒帶回這一課開頭，所有障礙重新擺好
  rewindTo(d) {
    this.tut.rewind = null; this.tut.praised = false; this.tut.prompt = '';
    for (const g of this.built.values()) this.disposeGroup(g);
    this.built.clear();
    for (const n of this.npcs ?? []) this.releaseNpc(n);
    this.distance = d; this.body = {y: 0, vy: 0, grounded: true}; this.health.invincible = .8; this.health.recovery = 0; this.speed = ACTS[0].run;
    this.timeScale = 1; this.syncSegments();
    const L = this.lesson;
    if (L?.npc) { this.tutorialNpc(L); this.mode = 'card'; this.closeCard(); }
  }
  // 只避開落料口前 70 m 與出口前 60 m（裝甲期間掉進落料口會自動解除），其他地方收齊就馬上開始
  syncAllowed() { const d = this.distance; return (d < FUNNEL_D - 70 || d > PIPE_AT + 15) && d < LEVEL_LEN - 60; }
  // 神經同步結束：成功 → 變身過場；失敗 → 回到跑步（短暫無敵），字母要重新收集
  finishSync(ok) {
    this.letters = new Set();
    if (ok) { this.mode = 'transform'; this.modeT = 0; this.tflags = {}; this.tFront = null; this.buildTransformFx(); sfx('armor_on'); }
    else if (MODE === 'tutorial') { this.letters = new Set(LETTERS); this.mode = 'run'; this.modeT = 0; }   // 教學關：失敗就馬上再同步一次
    else { this.mode = 'run'; this.modeT = 0; this.health.invincible = 2; this.resumeAnim = true; }
  }
  // ---------- 神經網路裝甲 ----------
  // Dropout(p = 0.5)：撞到的障礙拆成一格一格的「神經元」，每一輪每顆各自以 p = 0.5 的機率被丟掉；
  // 留下來的乘上 1/(1−p) —— 這裡讓體積變 2 倍（邊長 ×∛2），所以整體的期望體積不變（inverted dropout）
  smash(rt, gz, px) {
    rt.smashed = true; this._quietT = this.time; sfx('smash', {vol: .75, rate: .9 + Math.random() * .2, gap: .06});
    const o = rt.data, node = o.kind === 'K' ? rt.load : o.kind === 'F' ? (rt.chunk ?? rt.node) : o.kind === 'V' ? rt.top : rt.node;
    if (o.kind === 'K') { rt.cable.visible = false; rt.ring.visible = false; }
    if (rt.warn) rt.warn.visible = false;
    node.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(node); node.visible = false;
    if (box.isEmpty()) return;
    const size = box.getSize(new THREE.Vector3()), n = [size.x, size.y, size.z].map(v => THREE.MathUtils.clamp(Math.round(v / .5), 2, 6));
    const cell = new THREE.Vector3(size.x / n[0], size.y / n[1], size.z / n[2]), side = Math.min(cell.x, cell.y, cell.z) * .82;
    const D = this.dropPool?.find(d => !d.on) ?? this.newDrop();
    const vox = [];
    for (let i = 0; i < n[0]; i++) for (let j = 0; j < n[1]; j++) for (let k = 0; k < n[2]; k++)
      vox.push({p: new THREE.Vector3(box.min.x + (i + .5) * cell.x, box.min.y + (j + .5) * cell.y - this.fx.position.y, box.min.z + (k + .5) * cell.z), v: new THREE.Vector3(rand(-1, 1) + Math.sign((box.min.x + (i + .5) * cell.x) - px) * 1.5, rand(1, 3.5), rand(-3, -1)), s: side, alive: true});
    Object.assign(D, {on: true, vox, t: 0, round: 0, center: box.getCenter(new THREE.Vector3())});
    D.mesh.visible = true; D.mesh.material.opacity = 1;
    this.dropLabels ??= []; this.dropLabels.push({pos: D.center.clone(), t: 0, D});
    this.spark(px, this.body.y + 1.2, PLAYER_Z - 1, 10, this.fx, 1.2);
    this.shake = Math.max(this.shake, .22); this.smashes = (this.smashes ?? 0) + 1;
    if (!this.abilitySeen.has('Dropout')) { this.abilitySeen.add('Dropout'); this.pendingAbility = 'Dropout'; }
  }
  newDrop() {
    this.dropPool ??= [];
    const mesh = new THREE.InstancedMesh(this.geo.box, new THREE.MeshStandardMaterial({color: 0xffffff, emissive: 0x2a9fd6, emissiveIntensity: .9, roughness: .4, transparent: true}), 216);
    mesh.frustumCulled = false; mesh.visible = false; this.fx.add(mesh);
    for (let i = 0; i < 216; i++) mesh.setColorAt(i, new THREE.Color(i % 3 ? 0x5ff2ff : 0xff7cf3));
    const D = {mesh, on: false}; this.dropPool.push(D); return D;
  }
  // 載入完成後：把之後才會出現的特效（變身、裝甲、Dropout、字母、光束、尾跡）先編譯一次，第一次出現時就不會卡頓
  prewarm(renderer, camera, ch) {
    try {
      this.buildTransformFx(); this.tfx.group.visible = true;
      const D = this.dropPool?.[0] ?? this.newDrop(); D.mesh.visible = true; D.mesh.count = 1;
      const tmp = LETTERS.map(c => { const n = this.makeLetter(c); this.fx.add(n); return n; });
      const A = ch ? this.armorFor(ch) : null; A?.show(true);
      this.beams ??= Array.from({length: 6}, () => { const m = new THREE.Mesh(this.geo.cyl, new THREE.MeshBasicMaterial({color: 0x7ff4ff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false})); this.fx.add(m); return m; });
      this.beams.forEach(m => { m.visible = true; });
      const hz = new THREE.Mesh(this.geo.plane, this.mat.hazardFloor); this.fx.add(hz);
      renderer.compile(this.scene, camera);
      this.tfx.group.visible = false; D.mesh.visible = false; A?.show(false); this.beams.forEach(m => { m.visible = false; });
      for (const n of [...tmp, hz]) this.fx.remove(n);
    } catch (e) { console.warn('prewarm', e); }
  }
  updateFlung(dt, advance = 0) {
    for (const D of this.dropPool ?? []) {
      if (!D.on) continue;
      D.t += dt; D.center.z += advance;
      // 每 0.2 秒一輪 dropout，四輪後剩下的淡出
      while (D.round < 4 && D.t > .2 * (D.round + 1)) {
        D.round++;
        for (const q of D.vox) if (q.alive) { if (Math.random() < .5) q.alive = false; else q.s *= Math.cbrt(2); }
      }
      const fade = clamp01((D.t - .95) / .35); D.mesh.material.opacity = 1 - fade;
      let k = 0;
      for (const q of D.vox) {
        q.p.addScaledVector(q.v, dt); q.p.z += advance;
        const sc = q.alive ? q.s : 0;
        D.mesh.setMatrixAt(k++, tmpM.compose(q.p, tmpQ.setFromEuler(new THREE.Euler(D.t * 2 + k, D.t * 3, 0)), tmpS.set(sc, sc, sc)));
      }
      D.mesh.count = k; D.mesh.instanceMatrix.needsUpdate = true;
      if (fade >= 1) { D.on = false; D.mesh.visible = false; }
    }
    for (const L of this.dropLabels ?? []) { L.t += dt; L.pos.z += advance; }
    this.dropLabels = (this.dropLabels ?? []).filter(L => L.t < 1.2);
  }
  // 學習率排程（AdamW 常見的 warmup + cosine decay）：前 1 秒線性升到峰值，之後依餘弦降到 0；速度跟著學習率變化
  lrAt(t) { const P = this.power, W = 1, peak = 3e-4; return t < W ? peak * t / W : peak * .5 * (1 + Math.cos(Math.PI * Math.min(1, (t - W) / (P.dur - W)))); }
  updatePower(dt, px, advance, out) {
    const P = this.power; P.t += dt;
    if (this.pendingAbility) { out.ability = this.pendingAbility; this.pendingAbility = null; }
    this.health.invincible = Math.max(this.health.invincible, .1);
    // 身後的資料流尾跡
    this.trail ??= Array.from({length: 46}, () => { const s = new THREE.Sprite(Math.random() < .6 ? this.glowMat.cyan : this.glowMat.magenta); s.visible = false; this.fx.add(s); return {node: s, life: 0, v: new THREE.Vector3()}; });
    for (let k = 0; k < 2; k++) {
      const p = this.trail.find(q => q.life <= 0); if (!p) break;
      p.life = rand(.35, .6); p.node.visible = true; p.node.scale.setScalar(rand(.25, .55));
      p.node.position.set(px + rand(-.5, .5), this.body.y + rand(.4, 2.2), PLAYER_Z + .4); p.v.set(rand(-1, 1), rand(-.5, .5), rand(2, 5));
    }
    for (const p of this.trail) { if (p.life <= 0) continue; p.life -= dt; p.node.position.addScaledVector(p.v, dt); p.node.position.z += advance; if (p.life <= 0) p.node.visible = false; }
    // Attention：前方的齒輪當作 key，主角是 query。權重 α = softmax(−d/τ)（總和為 1），越近權重越大；
    // 每顆齒輪沿著光束被拉過來，速度和自己的權重成正比
    const Q = new THREE.Vector3(px, this.body.y + 1.3, PLAYER_Z), cand = [];
    for (const g of this.built.values()) {
      const G = g.userData.gears; if (!G || g.position.y !== this.baseY) continue;
      for (const q of G.list) { if (q.got) continue; const wz = q.z + g.position.z; if (wz < PLAYER_Z + .5 && wz > PLAYER_Z - 30) cand.push({q, g, d: Q.distanceTo(tmpV.set(q.x, q.y, wz))}); }
    }
    cand.sort((a, b) => a.d - b.d); const top = cand.slice(0, 6), tau = 4;
    const ex = top.map(c => Math.exp(-c.d / tau)), Z = ex.reduce((a, b) => a + b, 0);
    this.attn = top.map((c, i) => ({...c, a: ex[i] / Z}));
    this.beams ??= Array.from({length: 6}, () => { const m = new THREE.Mesh(this.geo.cyl, new THREE.MeshBasicMaterial({color: 0x7ff4ff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false})); m.visible = false; this.fx.add(m); return m; });
    this.beams.forEach((m, i) => {
      const c = this.attn[i]; m.visible = !!c; if (!c) return;
      const sp = (6 + 34 * c.a) * dt, lz = PLAYER_Z - c.g.position.z;   // 往主角拉（齒輪的座標是區段座標）
      tmpV.set(Q.x - c.q.x, Q.y - c.q.y, lz - c.q.z); const L = tmpV.length();
      if (L > .01) { const k = Math.min(1, sp / L); c.q.x += tmpV.x * k; c.q.y += tmpV.y * k; c.q.z += tmpV.z * k; }
      const G = new THREE.Vector3(c.q.x, c.q.y - this.fx.position.y + this.baseY, c.q.z + c.g.position.z), A = Q.clone(); A.y += this.baseY - this.fx.position.y;
      m.position.copy(A).add(G).multiplyScalar(.5); m.scale.set(.02 + c.a * .09, A.distanceTo(G), .02 + c.a * .09);
      m.quaternion.setFromUnitVectors(UP, G.clone().sub(A).normalize()); m.material.opacity = .25 + c.a * .75;
    });
    if (P.t > P.dur) { this.endPower(); out.banner = '裝甲時間到了'; out.caption = ''; out.anim = 'run'; }
    // 每種能力第一次發動時，左側跳出一個名字（一次只一個）
    if (this.attn.length && !this.abilitySeen.has('Attention')) { this.abilitySeen.add('Attention'); out.ability = 'Attention'; }
  }
  endPower() {
    if (!this.power) return;
    this.power = null; this.health.invincible = 1.6; sfx('armor_off', {vol: .7});
    for (let i = 0; i < 4; i++) this.spark((this.lastLane - 1) * LANE, this.body.y + 1, PLAYER_Z, 10, this.fx, 1);
    for (const p of this.trail ?? []) { p.life = 0; p.node.visible = false; }
    for (const m of this.beams ?? []) m.visible = false; this.attn = []; this.abilitySeen = new Set();
  }
  // 變身過場：世界暗下來，三層神經網路在主角身邊繞圈、收縮進身體 → 閃光 → 裝甲上線
  buildTransformFx() {
    if (!this.tfx) {
      const g = new THREE.Group(), add = (m) => { m.frustumCulled = false; g.add(m); return m; };
      const glow = (c, o = 1) => new THREE.MeshBasicMaterial({color: c, transparent: true, opacity: o, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, side: THREE.DoubleSide});
      const gridTex = canvasTexture(256, 256, (c, w, h) => {
        c.strokeStyle = '#3ee6ff'; c.lineWidth = 1.5;
        for (let k = 0; k <= 16; k++) { c.beginPath(); c.moveTo(k * 16, 0); c.lineTo(k * 16, 256); c.stroke(); c.beginPath(); c.moveTo(0, k * 16); c.lineTo(256, k * 16); c.stroke(); }
        const r = c.createRadialGradient(128, 128, 10, 128, 128, 128); r.addColorStop(0, 'rgba(0,0,0,0)'); r.addColorStop(1, 'rgba(0,0,0,1)');
        c.globalCompositeOperation = 'destination-out'; c.fillStyle = r; c.fillRect(0, 0, 256, 256);
      });
      const disc = add(new THREE.Mesh(new THREE.CircleGeometry(9, 48).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({map: gridTex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false})));
      const ring = add(new THREE.Mesh(new THREE.RingGeometry(1.45, 1.6, 64).rotateX(-Math.PI / 2), glow(0x3ee6ff)));
      const shock = add(new THREE.Mesh(new THREE.RingGeometry(.92, 1, 64).rotateX(-Math.PI / 2), glow(0xffffff)));
      const streams = add(new THREE.InstancedMesh(this.geo.box, glow(0x3ee6ff, .45), 90));
      const sdat = Array.from({length: 90}, (_, i) => ({a: rand(0, Math.PI * 2), r: rand(3.4, 7.5), y: rand(0, 10), v: rand(1.2, 2.4), len: rand(.5, 1.4), on: i < 34}));
      for (let i = 0; i < 90; i++) streams.setColorAt(i, new THREE.Color(i % 4 ? 0x3ee6ff : 0xff5cf0));
      const LN = [6, 9, 6], layers = LN.map((n, l) => ({n, nodes: add(new THREE.InstancedMesh(new THREE.IcosahedronGeometry(.07, 1), new THREE.MeshBasicMaterial({color: l === 1 ? 0xff7cf3 : 0x5ff2ff, fog: false}), n)), pos: Array.from({length: n}, () => new THREE.Vector3())}));
      const nE = LN[0] * LN[1] + LN[1] * LN[2], eGeo = new THREE.BufferGeometry(); eGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(nE * 6), 3));
      const edges = add(new THREE.LineSegments(eGeo, new THREE.LineBasicMaterial({color: 0x6ff0ff, transparent: true, opacity: .45, blending: THREE.AdditiveBlending, depthWrite: false, fog: false})));
      const cubes = add(new THREE.InstancedMesh(this.geo.box, new THREE.MeshBasicMaterial({color: 0xff7cf3, wireframe: true, fog: false, transparent: true, opacity: .9}), 26));
      const core = add(new THREE.Sprite(new THREE.SpriteMaterial({map: this.glow, color: 0xbff8ff, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, fog: false})));
      this.world.parent.add(g);
      this.tfx = {group: g, disc, ring, shock, streams, sdat, layers, edges, cubes, core};
    }
    this.tfx.group.visible = true;
    this.fogSave = {near: this.scene.fog.near, far: this.scene.fog.far};
  }
  updateTransformFx(t, px) {
    const F = this.tfx, by = this.baseY, lift = this.tLift ?? 0;
    F.group.position.set(px, by, PLAYER_Z);
    const appear = ease(clamp01(t / .6)), collapse = ease(clamp01((t - 2.35) / .45)), after = clamp01((t - 2.8) / 1.6);
    F.disc.material.opacity = appear * (1 - after * .7); F.disc.rotation.y = t * .15;
    F.ring.scale.setScalar(1 + Math.sin(t * 5) * .05); F.ring.material.opacity = appear * (1 - after);
    const sk = clamp01((t - 2.8) / 1.4); F.shock.visible = t > 2.8 && sk < 1; F.shock.scale.setScalar(1 + ease(sk) * 9); F.shock.position.y = .05 + lift; F.shock.material.opacity = .5 * (1 - sk);
    // 資料流：上下穿梭的光條
    F.sdat.forEach((d, i) => {
      d.y = (d.y + d.v * .016) % 10;   // 只往上飄、速度慢
      const a = d.a + t * .08, r = d.r * (1 - collapse * .25);
      tmpM.compose(tmpV.set(Math.cos(a) * r, d.y, Math.sin(a) * r), tmpQ.identity(), tmpS.set(.03, d.on ? d.len * appear * (1 - after) : 0, .03));
      F.streams.setMatrixAt(i, tmpM);
    });
    F.streams.instanceMatrix.needsUpdate = true;
    // 三層神經網路：各自反向旋轉，半徑從 4.6 m 收縮到身上
    const R0 = [3.1, 2.5, 3.1];
    F.layers.forEach((L, l) => {
      const rad = THREE.MathUtils.lerp(R0[l] * (.75 + .25 * appear), .25, collapse), h = THREE.MathUtils.lerp(.5 + l * 1.05, 1.3, collapse) + lift;
      const rot = t * (l % 2 ? -.55 : .45) * (1 + collapse * 1.5) + l;
      for (let j = 0; j < L.n; j++) {
        const a = rot + j / L.n * Math.PI * 2; L.pos[j].set(Math.cos(a) * rad, h + Math.sin(a * 3 + t * 4) * .12 * (1 - collapse), Math.sin(a) * rad);
        const sc = (t > 2.8 ? 0 : 1) * (1 + .1 * Math.sin(t * 2.2 + j));
        L.nodes.setMatrixAt(j, tmpM.compose(L.pos[j], tmpQ.identity(), tmpS.set(sc, sc, sc)));
      }
      L.nodes.instanceMatrix.needsUpdate = true;
    });
    const arr = F.edges.geometry.attributes.position.array; let q = 0;
    for (let l = 0; l < 2; l++) for (const a of F.layers[l].pos) for (const b of F.layers[l + 1].pos) { arr[q++] = a.x; arr[q++] = a.y; arr[q++] = a.z; arr[q++] = b.x; arr[q++] = b.y; arr[q++] = b.z; }
    F.edges.geometry.attributes.position.needsUpdate = true;
    F.edges.visible = t < 2.8; F.edges.material.opacity = .32 * appear * (.85 + .15 * Math.sin(t * 1.8));   // 緩慢呼吸，不閃爍
    // 張量小方塊：快速繞著身體轉
    for (let i = 0; i < 26; i++) {
      const a = t * (2 + i % 3) + i, r = THREE.MathUtils.lerp(2 + (i % 5) * .4, .2, collapse), sc = 0;   // 拿掉：太雜
      tmpQ.setFromEuler(new THREE.Euler(t * 3 + i, t * 2, i));
      F.cubes.setMatrixAt(i, tmpM.compose(tmpV.set(Math.cos(a) * r, 1.3 + lift + Math.sin(a * 2) * 1.2 * (1 - collapse), Math.sin(a) * r), tmpQ, tmpS.set(sc, sc, sc)));
    }
    F.cubes.instanceMatrix.needsUpdate = true;
    F.core.position.set(0, 1.3 + lift, 0); F.core.scale.setScalar(collapse * (t < 2.8 ? 2.4 : Math.max(0, 3.2 * (1 - (t - 2.8) / .8))));
    if (t > 4.6) F.group.visible = false;
  }
  stepTransform(dt, out) {
    const t = this.modeT, f = this.tflags, px = (this.lastLane - 1) * LANE, sc = this.scene;
    if (!f.start) { if (this.chaseWarn) this.chaseWarn.visible = this.chaseMark.visible = false; for (const n of this.npcs ?? []) if (n.warn) n.warn.visible = n.mark.visible = false; }
    if (!f.start) { f.start = true; out.anim = 'idle'; }
    if (t > .5 && !f.up) { f.up = true; out.anim = 'jump'; }
    if (t > 2.8 && !f.boom) { f.boom = true; out.flash = true; this.shake = .12; out.caption = 'NEURAL ARMOR · ONLINE'; }
    this.tLift = Math.sin(clamp01(t / 4.4) * Math.PI) * 1.4;
    // 世界暗下來，只剩潛在空間的光；結束時再亮回來
    const dark = clamp01(t / .5) * (1 - clamp01((t - 3.8) / .8));
    if (sc?.fog) {
      sc.fog.near = THREE.MathUtils.lerp(this.fogSave.near, 1.5, dark); sc.fog.far = THREE.MathUtils.lerp(this.fogSave.far, 13, dark); this.lightScale = 1 - dark * .7;
      sc.fog.color.copy(this.fogCol(this.act)).lerp(new THREE.Color('#03060f'), dark); if (sc.background?.isColor) sc.background.copy(sc.fog.color);
    }
    this.updateTransformFx(t, px);
    this.updateSparkOnly(dt);
    if (t >= 4.6) {
      if (sc?.fog) { sc.fog.near = this.fogSave.near; sc.fog.far = this.fogSave.far; } this.lightScale = 1;
      this.mode = 'run'; this.modeT = 0; this.power = {t: 0, dur: 14}; this.tLift = 0;
      this.body = {y: 1.1, vy: 0, grounded: true}; out.anim = 'run'; out.caption = '';
    }
  }
  hurt(out, kind, rt) {
    const h = this.health;
    if (this.power || h.invincible > 0 || rt?.spent) return false;
    if (rt) rt.spent = true; this._quietT = this.time;
    h.invincible = 1.4; h.recovery = .7; h.kind = kind; out.hit = kind; this.hitCount = (this.hitCount ?? 0) + 1;
    this.gap -= GAP.hit; this.shake = .35;
    const el = document.getElementById('hit-flash'); if (el) { el.classList.remove('active'); void el.offsetWidth; el.classList.add('active'); }
    return true;
  }
  bounceLane(lane, wz) {
    const blocked = l => {
      for (const g of this.built.values()) for (const rt of g.userData.obstacles) for (const b of this.boxesOf(rt))
        if (!b.ramp && Math.abs(b.x - (l - 1) * LANE) < 1 && Math.abs(b.z + g.position.z - wz) < b.halfZ + 1.5 && b.top > 1.6) return true;
      return false;
    };
    const opts = [lane - 1, lane + 1].filter(l => l >= 0 && l <= 2 && !blocked(l));
    return opts.length ? opts[Math.floor(Math.random() * opts.length)] - 1 : null;
  }

  updatePress(rt, gz) {
    const u = ((this.time / 2.8) + rt.phase) % 1;
    let y, warn = 0;
    if (u < .5) y = 5.4;
    else if (u < .74) { const k = (u - .5) / .24; y = 5.4 - k * .6; warn = k; }
    else if (u < .79) { const k = (u - .74) / .05; y = 4.8 * (1 - k * k); warn = 1; }
    else if (u < .9) { y = 0; warn = 1; }
    else y = 5.4 * ease((u - .9) / .1);
    if (rt.pistonY > .01 && y <= .01) {
      const wz = rt.lz + gz;
      if (wz > -40 && wz < 15) { this.puff(rt.data.x, .3, wz, 3.5, .7); this.spark(rt.data.x, .3, wz, 6); if (Math.abs(wz - PLAYER_Z) < 12) this.shake = Math.max(this.shake, .12); }
    }
    rt.pistonY = y; rt.head.position.y = y;
    const headTop = y + 2.25;
    rt.rod.position.y = headTop; rt.rod.scale.y = Math.max(.1, 7.7 - headTop);
    rt.boxes[0].bottom = y; rt.boxes[0].top = y + 2.1;
    if (rt.warnMats) for (const m of rt.warnMats) m.emissiveIntensity = warn * (.6 + .4 * Math.sin(this.time * 30));
  }
  updateCargoBelt(rt) {
    const o = rt.data, span = 17;
    for (const d of rt.dyn) {
      const k = ((this.time * 1.2 / span) + d.offset) % 1, x = o.dir * (-span / 2 + k * span);
      d.node.position.x = x; d.box.x = x; d.node.visible = Math.abs(x) < 8.6; d.box.top = d.node.visible ? 1.95 : 0;
    }
  }
  updateCrane(rt, gz) {
    const o = rt.data, phi = o.side * Math.PI / 2 + .8 * Math.sin(this.time * 1.5 + o.phase);
    (rt.arm ?? rt.crane).rotation.y = phi;   // 只轉吊臂，柱身不動
    const c = Math.cos(phi), s = Math.sin(phi), t = rt.tip;
    const tx = o.x + t.x * c + t.z * s, tz = rt.lz + (-t.x * s + t.z * c);
    rt.load.position.set(tx, 0, tz);
    rt.cable.position.set(tx, (t.y + 2.9) / 2, tz); rt.cable.scale.y = t.y - 2.9;
    rt.ring.position.set(tx, .04, tz);
    const b = rt.dyn[0].box; b.x = tx; b.z = tz;
  }
  updateFalling(rt, gz, dt) {
    const wz = rt.lz + gz;
    if (rt.fallT < 0 && wz > -42) { rt.fallT = 0; rt.chunk.visible = true; }
    if (rt.warnMats) for (const m of rt.warnMats) m.emissiveIntensity = rt.fallT >= 0 && rt.fallT < 1 ? .6 + .4 * Math.sin(this.time * 25) : rt.fallT >= 1 ? .15 : 0;
    if (rt.fallT >= 0 && rt.fallT < 1) {
      rt.fallT += dt / .9;
      const k = Math.min(1, rt.fallT);
      rt.chunk.position.y = 30 * (1 - k * k); rt.chunk.rotation.set(.3 * (1 - k), .5, .2 * (1 - k));
      if (k >= 1) { rt.fallT = 1; rt.boxes[0].top = 2.6 * .94; this.puff(rt.data.x, 1, wz, 6, 1.4, .55); this.spark(rt.data.x, .5, wz, 14); this.shake = Math.max(this.shake, .3); }
    }
  }
  updateMovingTrain(rt, gz, dt) {
    const wz = rt.zStart + gz;
    if (!rt.started && wz > -100) rt.started = true;
    if (rt.started) rt.fz = Math.min(rt.fz + 6 * dt, rt.zStop);
    rt.fork.position.z = rt.fz; rt.dyn[0].box.z = rt.fz;
    rt.beacon.scale.setScalar(((this.time * 3) % 1) < .5 ? 1.6 : .5);
  }
  // 撞倒紙箱堆：箱子往前翻落、壓扁在地上（之後踩過去即可），不會憑空消失
  topple(rt, dir = -1) {
    if (rt.tip) {   // 整座往前倒（機櫃、機台）：以前方底邊為支點翻倒，躺在地上
      const n = rt.solids[0], T = rt.tip; rt.toppling = [{n, from: n.position.clone(), tip: T, t: 0}];
      rt.boxes = [{x: n.position.x, z: n.position.z + dir * (T.depth / 2 + T.height / 2), halfX: 1, halfZ: T.height / 2, bottom: 0, top: T.depth * .92, walk: true, train: true}];
      return;
    }
    rt.toppling = (rt.solids || []).map((n, i) => ({n, from: n.position.clone(), to: new THREE.Vector3(n.position.x + rand(-.5, .5), 0, n.position.z + dir * (rand(1.6, 2.6) + i * 1.3)),
      s: n.scale.x, yaw: n.rotation.y + rand(-.6, .6), spin: rand(-1, 1), t: -i * .08}));
    rt.boxes = rt.toppling.map(f => ({x: f.to.x, z: f.to.z, halfX: 1, halfZ: 1.1, bottom: 0, top: .5, walk: true}));
  }
  updateTopple(rt, dt) {
    let done = true;
    for (const f of rt.toppling) {
      if (f.tip) {
        f.t += dt / .7; const k = clamp01(f.t), th = -Math.PI / 2 * k * k, d = f.tip.depth / 2; if (k < 1) done = false;
        f.n.rotation.x = th; f.n.position.set(f.from.x, f.from.y - d * Math.sin(th), f.from.z - d + d * Math.cos(th));
        if (k >= 1 && !f.dust) { f.dust = true; this.puff(f.from.x, .4, f.from.z - f.tip.height / 2 + (this.curGz ?? 0), 4, 1, .5); this.shake = Math.max(this.shake, .2); }
        continue;
      }
      f.t += dt / .55; const k = clamp01(f.t); if (k < 1) done = false;
      if (f.t < 0) continue;
      f.n.position.lerpVectors(f.from, f.to, k); f.n.position.y = THREE.MathUtils.lerp(f.from.y, 0, k * k) + Math.sin(k * Math.PI) * .8;
      f.n.rotation.set(-k * Math.PI / 2 * (1 - k) * 2, f.yaw, f.spin * Math.sin(k * Math.PI) * .5);
      f.n.scale.set(f.s, f.s * (1 - .62 * k * k), f.s);
      if (k >= 1 && !f.dust) { f.dust = true; this.puff(f.to.x, .4, f.to.z + (this.curGz ?? 0), 2.2, .7); }
    }
    if (done) rt.toppled = true;
  }
  animateAll(dt) {
    const t = this.time;
    this.pm.beltTex.offset.x = -(t * 1.2) % 1;
    const spin = tmpQ.setFromEuler(new THREE.Euler(Math.PI / 2, t * 3, 0, 'YXZ'));
    for (const g of this.built.values()) {
      const G = g.userData.gears; if (!G) continue;
      const part = this.parts.get('cog-a')[0];
      G.list.forEach((q, i) => {
        const sc = q.got ? 0 : .95;
        G.mesh.setMatrixAt(i, tmpM.compose(tmpV.set(q.x, q.y + Math.sin(t * 4 + i) * .12, q.z), spin, tmpS.set(sc, sc, sc)).multiply(part.matrix));
      });
      G.mesh.instanceMatrix.needsUpdate = true;
    }
    for (const g of this.built.values()) for (const q of g.userData.letters ?? []) {
      if (q.got) continue;
      q.node.position.y = q.y + Math.sin(t * 3 + q.z) * .14; q.node.rotation.y = Math.sin(t * 1.7 + q.z) * .45;
    }
    for (const g of this.built.values()) for (const a of g.userData.anim) {
      if (a.type === 'arrows') {
        for (const ar of a.arrows) {
          const off = ((t * BELT * 1.6 * ar.dir) % 6.25 + 6.25) % 6.25;
          for (let k = 0; k < 4; k++) { placeMatrix({x: (ar.lane - 1) * LANE, y: .03, z: -(k * 6.25 + off), s: 1.4, r: ar.dir > 0 ? 3 : 1}, 0, tmpM).multiply(ar.part.matrix); ar.mesh.setMatrixAt(k, tmpM); }
          ar.mesh.instanceMatrix.needsUpdate = true;
        }
      } else if (a.type === 'arm') a.node.rotation.y = a.base + Math.sin(t * (this.act >= 1 ? 2.4 : .9) + a.phase) * .8;
      else if (a.type === 'crane') a.node.rotation.y = a.base + Math.sin(t * .35 + a.phase) * .3;
      else if (a.type === 'cog') a.node.rotation.y += dt * (this.act >= 1 ? 4 : 1.2);
      else if (a.type === 'fn') a.fn(a, dt, g);   // 主題場景自己的小動畫
      else if (a.type === 'alarm') { const on = Math.max(0, Math.sin(t * 5 + a.phase)); a.node.scale.setScalar(.4 + on * (1.4 + Math.max(0, this.act) * .5)); }
      else if (a.type === 'glow') {
        const rate = a.keep ? 1.5 : this.act >= 2 ? 3 : 1.2, on = ((t * rate + a.phase) % 1) < .55;
        if (!a.keep) a.node.material = this.act >= 1 || this.alarmOn ? this.glowMat.red : this.glowMat.amber;
        a.node.scale.setScalar(a.keep ? (on ? 2.8 : 2.2) : on ? 1.3 : .4);
      } else if (a.type === 'cargo') {
        a.boxes.forEach((b, i) => { const k = ((t * 1.2 / a.len) + a.phase + i / 3) % 1; b.position.z = a.from + (a.to - a.from) * k; b.visible = Math.min(k, 1 - k) * a.len > .35; });
      } else if (a.type === 'lamp') {
        const wz = a.z + g.position.z;
        if (a.t < 0 && wz > -42 && wz < -8) { a.t = 0; this.spark(a.x - 1.5, 11 + g.position.y - this.baseY, wz, 10); }
        if (a.t >= 0) {
          a.t += dt;
          // 從水平甩下，阻尼擺動，最後垂下
          a.pivot.rotation.z = -Math.PI / 2 * (1 - Math.cos(a.t * 3.2) * Math.exp(-a.t * .45));
          a.glow.visible = Math.random() > .25;
        }
      } else if (a.type === 'container') {
        const wz = a.z + g.position.z;
        if (a.t < 0 && wz > -55 && wz < -15) { a.t = 0; this.shake = Math.max(this.shake, .15); }
        if (a.t >= 0 && a.t < 2) {
          a.t += dt; const n = a.node, sx = a.dir;
          // 以走道側的下緣為支點翻 90°，再整個落到地上（橫躺）
          const k1 = clamp01(a.t / .9), ang = (Math.PI / 2) * k1 * k1, th = -sx * ang;
          const px0 = a.x0 + sx * 1.22, py0 = 2.62, ox = -sx * 1.22 * Math.cos(th);
          n.rotation.z = th;
          let y = py0 + 1.22 * Math.sin(ang);
          if (k1 >= 1) { const k2 = clamp01((a.t - .9) / .45); y -= 2.62 * k2 * k2; if (k2 >= 1 && !a.landed) { a.landed = true; this.puff(px0 + sx * 1.3, 1, wz, 9, 1.8, .5); this.shake = Math.max(this.shake, .3); } }
          n.position.set(px0 + ox, y, a.z);
        }
      } else if (a.type === 'gantry') {
        const wz = a.z + g.position.z;
        if (!a.broken && wz > -45 && wz < -5) { a.broken = 1e-3; for (const p of a.pieces) this.spark(p.x, p.y0 + g.position.y - this.baseY, wz, 4); this.shake = Math.max(this.shake, .15); }
        if (a.broken && a.broken < 1) {
          a.broken = Math.min(1, a.broken + dt * 1.6);
          const k = 1 - (1 - a.broken) ** 3;
          for (const p of a.pieces) { p.node.position.y = p.y0 - p.drop * k; p.node.rotation.z = p.tilt * k; }
        }
      }
    }
  }

  // ---------- 落料口 → 豎井下墜 → 落地 ----------
  buildShaft() {
    const g = new THREE.Group(), sh = this.shaft = {group: g, caps: [], blocked: FALL.tubes.map((_, k) => (k === 0 ? [] : null)), gears: []};
    g.userData = {obstacles: [], anim: []};
    const fz = PIPE_AT - FUNNEL_D; // 落料口在 shaft 座標的 z（= +1.25）
    // 玻璃管：第 0 段三根都通，之後的入口由玩家當下所在的管子決定
    FALL.tubes.forEach(([top, bot], k) => {
      // 每段管子剛好從 top 到 bot（最後一節往上對齊，不會伸出斷口）
      const n = Math.ceil((top - bot) / 4.5 - .01);
      for (let l = 0; l < 3; l++) for (let q = 0; q < n; q++) {
        const yTop = Math.max(top - q * 4.5, bot + 4.5);
        const pipe = this.clone('pipe-glass-large-long', {x: 0, z: 0, s: S * .9});
        pipe.rotation.z = Math.PI / 2; pipe.position.set((l - 1) * LANE + S * .45, yTop - 2.25, fz); g.add(pipe);
      }
    });
    // 豎井牆：前方（-z）與左右，各 6 層
    const walls = [];
    // 豎井牆一路到地下室天花板（最下面一層依剩下的高度縮短，不會有一截牆板懸在半空）
    for (let k = 0; k < 30; k++) {
      const h = Math.min(7.5, -1.3 - 7.5 * k - FALL.ceilingY); if (h <= .05) break;
      const y = -1.3 - 7.5 * k - h, sy = S * h / 7.5;
      for (let x = -8.75; x <= 8.75; x += 2.5) walls.push({a: 'structure-wall', x, y, z: -6.25, r: 2, sy});
      for (let z = -3.75; z <= 13.75; z += 2.5) { walls.push({a: 'structure-wall', x: 13.75, y, z, r: 3, sy}); walls.push({a: 'structure-wall', x: -13.75, y, z, r: 1, sy}); }
    }
    this.instanced(g, walls, 0, {shadow: false});
    // 上層樓板下方的天花板（留出落料口與鏡頭下降的開口）
    const slabY = -1.3;
    this.block(g, this.mat.dark, 20, .6, 16, 0, slabY, 10.5, false);   // 落料口後方（z 2.5–18.5）
    this.block(g, this.mat.dark, 20, .6, 5, 0, slabY, -2.5, false);     // 落料口前方（z -5–0）
    for (const sx of [-1, 1]) this.block(g, this.mat.dark, 6.25, .6, 2.5, sx * 6.875, slabY, fz, false); // 落料口兩側
    // 每段斷口的警示燈
    FALL.tubes.forEach(([, bot]) => { for (const x of [-9, 9]) this.sprite(g, this.glowMat.amber, x, bot - 3, -4.6, 1.8); });
    // 管子裡的齒輪（在哪根管子就收哪根的）
    FALL.tubes.forEach(([top, bot], k) => { if (k === FALL.tubes.length - 1) return; for (let l = 0; l < 3; l++) for (const y of [top - 2.6, (top + bot) / 2 - 1, bot + 1]) this.addShaftGear((l - 1) * LANE, y); });
    // 地下落地室：地坪、跑道、牆（與下層樓同款，接得起來）、天花板、箱子堆
    const ly = LOWER_Y, lanes = [];
    for (let z = 1.25; z < 16; z += 2.5) for (let l = -1; l <= 1; l++) lanes.push({a: 'conveyor', x: l * LANE, y: ly - 1, z, r: 1});
    this.instanced(g, lanes, 0, {shadow: false});
    const fk = new Kit(this.pm);
    for (const sx of [-1, 1]) { fk.box('walkway', 2.5, .1, 16, sx * 5, ly - .05, 8); fk.box('floor', 10, .1, 16, sx * 11.25, ly - .05, 8); }
    g.add(fk.build(false));
    for (const sx of [-1, 1]) { const w = this.tplClone(sx < 0 ? 'wallL' : 'wallR'); w.position.set(sx * 16.25, ly, 25); g.add(w); }
    const back = hallWall(this.pm, 33, 1); back.rotation.y = -Math.PI / 2; back.position.set(16.5, ly, 16); g.add(back);
    for (const sx of [-1, 1]) this.block(g, this.mat.dark, 6.25, .6, 21, sx * 13.1, FALL.ceilingY, 5.5, false);
    // 箱子堆：凌亂地堆在三條跑道上（鏡頭那一側比人高，掉進去完全看不到人），前方（跑的方向）是空的
    sh.pile = [];
    for (let col = 0; col < 3; col++) for (const row of [0, 2.4]) {
      let y = 0;
      const layers = row > 0 ? 3 : 2 + (Math.random() < .5 ? 1 : 0);
      for (let l = 0; l < layers; l++) {
        const sc = rand(1.85, 2.3), big = Math.random() < .75;
        const b = this.clone(big ? 'box-large' : 'box-wide', {x: (col - 1) * 2.5 + rand(-.25, .25), y: ly + y, z: fz + row + rand(-.25, .25), r: 1, s: sc});
        b.rotation.y += rand(-.35, .35); if (l > 0) b.rotation.z = rand(-.12, .12);
        g.add(b); y += .55 * sc * (l > 0 ? .97 : 1);
        sh.pile.push({node: b, col, row, layer: l, from: b.position.clone(), rot: b.rotation.clone(), top: l === layers - 1});
      }
      if (Math.random() < .6) { const t = this.clone('box-small', {x: (col - 1) * 2.5 + rand(-.6, .6), y: ly + y, z: fz + row + rand(-.4, .4), s: rand(1.4, 2)}); t.rotation.set(0, rand(0, 3), rand(-.2, .2)); g.add(t); sh.pile.push({node: t, col, row, layer: 9, from: t.position.clone(), rot: t.rotation.clone(), top: true, small: true}); }
    }
    // 周圍散落的箱子（兩側與後方，不擋前進方向）
    for (const [x, dz, r] of [[-4.6, 4.6, 1.2], [4.9, 4.1, .8], [-1.6, 7.6, .2], [2.4, 8.3, -.6]]) { const b = this.clone('box-large', {x, y: ly, z: fz + dz, r: 1, s: rand(1.6, 2)}); b.rotation.y += r; g.add(b); }
    this.runRoot.add(g);
    g.traverse(o => { if (o.isMesh && o.parent !== g) o.castShadow = false; });
  }
  addShaftGear(x, y) {
    const part = this.parts.get('cog-a')[0], holder = new THREE.Group(), m = new THREE.Mesh(part.geometry, this.goldMat);
    m.applyMatrix4(part.matrix); holder.add(m); holder.scale.setScalar(.95);
    holder.position.set(x, y, PIPE_AT - FUNNEL_D); this.shaft.group.add(holder);
    this.shaft.gears.push({node: holder, x, y, got: false});
  }
  // 依玩家目前的管子決定下一段哪些入口被堵住，保證換一條道就進得去
  decideCaps(k, cur) {
    const sh = this.shaft; if (sh.blocked[k]) return;
    let blocked = [cur];
    if (k >= 2 && Math.random() < .5) { const keep = [cur - 1, cur + 1].filter(l => l >= 0 && l <= 2)[Math.floor(Math.random() * (cur === 1 ? 2 : 1))]; blocked = [0, 1, 2].filter(l => l !== keep); }
    sh.blocked[k] = blocked;
    const top = FALL.tubes[k][0], fz = PIPE_AT - FUNNEL_D;
    for (let l = 0; l < 3; l++) {
      const x = (l - 1) * LANE;
      if (blocked.includes(l)) { const cap = this.clone('box-large', {x, y: top - .2, z: fz, s: 1.9, r: 1}); sh.group.add(cap); this.sprite(sh.group, this.glowMat.red, x, top + 1.4, fz + .9, 2.2); }
      else { this.sprite(sh.group, this.glowMat.green, x, top + .2, fz + .7, 2.8); for (const dy of [2.4, 4.6, 6.8]) this.addShaftGear(x, top + dy); } // 齒輪排在通的入口上方，順便帶路
    }
  }
  stepEnterPit(dt, px, out) {
    // 跑進落料口：往前滑到漏斗中心，掉進去，同時轉身面向鏡頭
    const p = this.pit;
    const k = Math.min(1, this.modeT / .35);
    this.distance += (FUNNEL_D - this.distance) * Math.min(1, dt * 10);
    p.x += ((p.lane - 1) * LANE - p.x) * Math.min(1, dt * 10);
    p.vy -= 26 * dt; p.y += p.vy * dt;
    this.syncSegments(); this.animateAll(dt); this.updateFx(dt, 0, false);
    if (p.y < -2.2) {
      this.fall = {y: p.y, vy: p.vy, x: p.x, lane: p.lane, section: 0, inTube: true, hold: false};
      this.decideCaps(1, p.lane);
      this.mode = 'fall'; this.modeT = 0; out.setLane = p.lane - 1;
    }
  }
  stepFall(dt, px, out) {
    const f = this.fall, tubes = FALL.tubes, k = f.section, [, bot] = tubes[k], nextTop = tubes[k + 1]?.[0];
    const target = f.inTube ? -FALL.tubeSpeed : -FALL.gapSpeed;
    if (!f.hold) { f.vy += (target - f.vy) * Math.min(1, dt * 3); f.y += f.vy * dt; } else f.vy = 0;
    if (f.inTube) { f.x += ((f.lane - 1) * LANE - f.x) * Math.min(1, dt * 10); if (f.y < bot) f.inTube = false; }
    else {
      f.x += (px - f.x) * Math.min(1, dt * 12);
      if (nextTop !== undefined && f.y <= nextTop + 1.2) {
        const l = this.laneOf(f.x), blocked = this.shaft.blocked[k + 1];
        if (blocked.includes(l)) {
          if (!f.hold) {
            this.hurt(out, 'wall'); this.health.invincible = 0;
            const open = [0, 1, 2].filter(x => !blocked.includes(x)).sort((a, b) => Math.abs(a - l) - Math.abs(b - l));
            out.setLane = open[0] - 1; f.hold = true; this.spark(f.x, f.y - .5, PLAYER_Z + .5, 10, this.shaft.group);
          }
          f.y = nextTop + 1.2;
        } else if (Math.abs(f.x - (l - 1) * LANE) < .45) {
          f.hold = false; f.inTube = true; f.lane = l; f.section = k + 1; out.setLane = l - 1;
          if (k + 2 < tubes.length) this.decideCaps(k + 2, l);
        } else f.y = Math.max(f.y, nextTop + 1.2);
      }
      // 最後一段：落到箱子堆上
      if (nextTop === undefined && f.y <= LOWER_Y + 3.6) this.startLand(out);
    }
    // 收集管子裡與斷口的齒輪
    for (const q of this.shaft.gears) {
      if (q.got) continue;
      q.node.rotation.set(Math.PI / 2, this.time * 3, 0, 'YXZ');
      if (Math.abs(f.x - q.x) < 1.1 && Math.abs(f.y + 1 - q.y) < 1.3) { q.got = true; q.node.visible = false; this.gears++; out.gear = true; this.spark(q.x, q.y, PIPE_AT - FUNNEL_D, 6, this.shaft.group); }
    }
    this.updateSparkOnly(dt);
  }
  startLand(out) {
    const f = this.fall;
    this.land = {x: f.x, y: LOWER_Y + 3.6, col: this.laneOf(f.x)};
    this.mode = 'land'; this.modeT = 0; this.shake = .6; out.anim = 'fall';
    this.baseY = LOWER_Y; this.fx.position.y = LOWER_Y;
    for (const d of this.debris) { d.active = false; d.node.visible = false; }
    for (let i = 0; i < 6; i++) this.puff(f.x + rand(-3, 3), rand(2, 4), PLAYER_Z + rand(-1, 3), rand(4, 7), 1.6, .45);
  }
  // 落地：掉進箱子堆（完全看不到人）→ 箱堆晃動 → 主角撥開壓在身上的箱子、從箱堆裡鑽出來 → 往前跑
  stepLand(dt, out) {
    const t = this.modeT, L = this.land, sh = this.shaft, fz = PIPE_AT - FUNNEL_D;
    L.y = Math.max(LOWER_Y, LOWER_Y + 3.6 - t * 16);
    if (!L.setup) {
      L.setup = true;
      // 旁邊兩欄的箱子變成擋住側面的障礙（往旁邊換道會被擋回來，不扣血）
      sh.group.userData.obstacles = [0, 1, 2].filter(c => c !== L.col).map(c => ({data: {kind: 'pile'}, spent: false, dyn: [], boxes: [{x: (c - 1) * LANE, z: fz, halfX: 1.15, halfZ: 1.3, bottom: 0, top: 3, train: true}]}));
      // 被他撥開的箱子：落點那一欄被壓扁；旁邊一欄最上層、鏡頭那一側最上層的箱子會被推下去
      for (const p of sh.pile) {
        if (p.col === L.col && p.row === 0) p.crush = true;
        else if (p.top && (p.row > 0 ? p.col === L.col : Math.abs(p.col - L.col) === 1)) {
          // 外側欄的箱子推到走道，中間欄與鏡頭側的推到後面地上（都不會壓到別的箱子）
          const toBack = p.row > 0 || p.col === 1;
          const out = toBack ? new THREE.Vector3((p.col - 1) * 2.5 + rand(-.3, .3), LOWER_Y, fz + 4.4 + rand(0, .5)) : new THREE.Vector3((p.col - 1) * 4.9, LOWER_Y, p.from.z + rand(-.3, .3));
          p.push = {to: out, delay: rand(0, .15) + (p.row > 0 ? .05 : 0), spin: rand(-1, 1)};
        }
      }
    }
    for (const p of sh.pile) {
      if (p.crush) { const k = clamp01(t / .25); p.node.scale.y = p.node.scale.x * (1 - .75 * k); p.node.position.y = THREE.MathUtils.lerp(p.from.y, LOWER_Y + p.layer * .15, k); }
      else if (t > .3 && t < 1.15) p.node.rotation.z = p.rot.z + Math.sin(t * 38 + p.col * 2 + p.layer) * .04 * (2 - Math.abs(p.col - L.col)) * (1 - t / 1.15);
      if (p.push && t > 1.15 + p.push.delay) { // 被撥開：翻落到地上，停在那裡
        const k = clamp01((t - 1.15 - p.push.delay) / .55);
        p.node.position.lerpVectors(p.from, p.push.to, ease(k)); p.node.position.y = THREE.MathUtils.lerp(p.from.y, p.push.to.y, k * k) + Math.sin(k * Math.PI) * .6;
        p.node.rotation.set(p.rot.x + p.push.spin * k * .8, p.rot.y, p.rot.z + Math.sign(p.push.to.x - p.from.x || 1) * -k * Math.PI / 2 * .9);
      }
    }
    if (t > 1.1 && !L.burst) { L.burst = true; out.anim = 'jump'; this.shake = .3; this.puff(L.x, 2.5, PLAYER_Z, 3, 1, .4); }
    if (L.burst) { const jk = clamp01((t - 1.15) / .55); L.y = LOWER_Y + Math.sin(jk * Math.PI) * 1.2; }
    if (t > 1.7 && !L.run) { L.run = true; out.anim = 'run'; }
    if (t > 1.35) { this.distance += 7 * clamp01((t - 1.35) / .5) * dt; this.syncSegments(); } // 鑽出來往前跑
    this.updateFx(dt, 0, false); this.updateSparkOnly(dt);
    if (t >= 2.2) {
      this.mode = 'run'; this.modeT = 0; this.body = {y: 0, vy: 0, grounded: true};
      this.gap = Math.max(this.gap, 18);
    }
  }

  // ---------- 出口與逃出工廠 ----------
  buildOutro() {
    const g = new THREE.Group(), o = this.outro = {group: g, pieces: [], t: 0};
    g.userData = {obstacles: [], anim: []};
    g.position.y = LOWER_Y;
    const W = 17.25, H = 15, D = 75, T = 1, pm = this.pm;   // D：出口廠房的深度，剛好接上最後一段有牆的區段（中間不留縫）
    // 一塊碎片：多邊形在自己的平面上擠出厚度，plane 決定擺放方向
    const piece = (poly, plane, mat, side = 0) => {
      const {mesh, center: c} = chunk(mat, poly, plane === 'roof' ? .6 : T);
      if (plane === 'front') mesh.position.set(c.x, c.y, -T / 2);
      else if (plane === 'side') { mesh.rotation.y = -Math.PI / 2; mesh.position.set(side * (16.25 + T / 2), c.y, c.x); }
      else { mesh.rotation.x = Math.PI / 2; mesh.position.set(c.x, H + .3, c.y); }
      g.add(mesh);
      const cy = plane === 'roof' ? H : c.y;
      const p = {mesh, plane, cy, v: new THREE.Vector3(), w: new THREE.Vector3(rand(-1.6, 1.6), rand(-.8, .8), rand(-1.6, 1.6)), rest: rand(.25, 1.6)};
      if (plane === 'roof') { p.delay = .25 + Math.hypot(c.x, c.y - 25) * .028 + rand(0, .35); p.w.multiplyScalar(.5); p.rest = rand(.4, 2.4); }
      else {
        p.stay = c.y < 2.2 || (c.y < 4.5 && Math.random() < .45);   // 底部留下參差不齊的殘牆
        p.delay = 1.0 + (H - c.y) * .07 + Math.abs(plane === 'front' ? c.x : c.x - 30) * .015 + rand(0, .7);
        p.v.set(plane === 'side' ? side * rand(-1.5, 2.5) : rand(-1, 1), rand(0, 1.5), plane === 'front' ? rand(-3, 1.5) : rand(-1, 1));
      }
      o.pieces.push(p); return p;
    };
    const inPoly = (poly, x, y) => poly.every((a, i) => { const b = poly[(i + 1) % poly.length]; return (b.x - a.x) * (y - a.y) - (b.y - a.y) * (x - a.x) >= 0; });
    // 正面：磚牆＋混凝土牆基，中間大門，上方招牌與一排高窗
    const front = [];
    for (const [x0, x1, y0, y1, n] of [[-W, -3.9, 0, H, 42], [3.9, W, 0, H, 42], [-3.9, 3.9, 6.8, H, 12]])
      for (const poly of voronoiRect(x0, x1, y0, y1, n)) { const c = poly.reduce((a, q) => a + q.y, 0) / poly.length; front.push({poly, p: piece(poly, 'front', pm.brick)}); void c; }
    const attach = (list, mesh, x, y) => { const hit = list.find(f => inPoly(f.poly, x, y)) ?? list[0]; mesh.position.sub(hit.p.mesh.position); hit.p.mesh.add(mesh); };
    for (let x = -15; x <= 15; x += 3) { if (Math.abs(x) < 5) continue; const w = new THREE.Mesh(this.geo.box, pm.glassWarm); w.scale.set(2.2, 1.7, .2); w.position.set(x, 10.2, -T - .05); attach(front, w, x, 10.2); }
    const sign = new THREE.Mesh(this.geo.box, new THREE.MeshStandardMaterial({map: canvasTexture(512, 96, (c, w, h) => { c.fillStyle = '#1d2030'; c.fillRect(0, 0, w, h); c.fillStyle = '#ffb443'; c.font = 'bold 46px sans-serif'; c.textAlign = 'center'; c.fillText('第七組裝廠 · PLANT 07', w / 2, 64); }), emissive: 0x332211}));
    sign.scale.set(10, 1.9, .25); sign.position.set(0, 8.6, -T - .15); attach(front, sign, 0, 8.6);
    for (const sx of [-1, 1]) { const f = new THREE.Mesh(this.geo.box, pm.accent); f.scale.set(.35, 6.8, 1.15); f.position.set(sx * 3.95, 3.4, -T / 2); attach(front, f, sx * 4.4, 3.4); }
    const lintel = new THREE.Mesh(this.geo.box, pm.accent); lintel.scale.set(8.2, .35, 1.19);   /* 比門柱厚一點，前後面不會跟門柱同一平面 */ lintel.position.set(0, 6.8, -T / 2); attach(front, lintel, 0, 7.2);
    // 側牆、屋頂（也預先切成碎塊）
    for (const side of [-1, 1]) for (const poly of voronoiRect(0, D, 0, H, 42)) { const c = poly.reduce((a, q) => a + q.y, 0) / poly.length; piece(poly, 'side', c < 1.6 ? pm.concrete : pm.wall, side); }
    for (const poly of voronoiRect(-W - 1, W + 1, -T, D, 44)) piece(poly, 'roof', pm.roof);
    // 煙囪（分段，倒下時會斷開）
    const chimney = new THREE.Group(); chimney.position.set(11, H, 30); g.add(chimney);
    o.chimneyParts = [];
    for (let k = 0; k < 5; k++) {
      const seg = new THREE.Group(); seg.position.y = k * 4; chimney.add(seg);
      const m = new THREE.Mesh(new THREE.CylinderGeometry(1.6 - k * .12, 1.7 - k * .12, 4, 16), k % 2 ? this.mat.chimneyWhite : this.mat.chimneyRed);
      m.position.y = 2; m.castShadow = true; m.userData.ownGeo = true; seg.add(m); o.chimneyParts.push(seg);
    }
    o.chimney = chimney;
    // 戶外：柏油地、白線、三角錐、路燈、黃昏天空
    // 柏油地從門口（z = 0）往外鋪，不和廠房地坪重疊（重疊會閃爍）
    this.block(g, this.mat.asphalt, 720, .2, 380, 0, -.1, -190, false);
    // 廠房兩側也鋪到很遠（鏡頭繞到高處時看不到地面的邊）
    for (const sx of [-1, 1]) this.block(g, this.mat.asphalt, 340, .2, 260, sx * (17.6 + 170), -.1, 130, false);
    for (let z = -6; z > -170; z -= 6) for (const x of [-3.75, 3.75]) this.block(g, this.mat.line, .18, .02, 3, x, .01, z, false);
    for (const [x, z] of [[-6, -12], [-6.8, -14], [6.4, -18], [7, -20], [-9, -30], [9.5, -34]]) g.add(this.clone('cone', {x, z, s: 2.5}));
    for (const [x, z] of [[-11, -16], [11, -16], [-11, -46], [11, -46]]) { const k = new Kit(pm); k.box('frameDark', .25, 7, .25, 0, 3.5, 0); k.box('frameDark', 1.6, .15, .3, .7 * Math.sign(-x), 7, 0); const l = k.build(); l.position.set(x, 0, z); g.add(l); this.sprite(g, this.glowMat.amber, x - Math.sign(x) * 1.3, 6.8, z, 2.6); }
    for (const [x, z, n] of [[-14, -8, 3], [15, -10, 2], [-18, -22, 2]]) { const p = pallet(pm, n, x * z); p.position.set(x, 0, z); g.add(p); }
    const skyTex = canvasTexture(16, 256, (c, w, h) => { const gr = c.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#22213f'); gr.addColorStop(.55, '#a8586a'); gr.addColorStop(.8, '#ffb46a'); gr.addColorStop(1, '#6b4a5e'); c.fillStyle = gr; c.fillRect(0, 0, w, h); });
    const domeTex = canvasTexture(16, 512, (c, w, h) => { const gr = c.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#15142c'); gr.addColorStop(.3, '#3a2c55'); gr.addColorStop(.42, '#a8586a'); gr.addColorStop(.49, '#ffb46a'); gr.addColorStop(.52, '#8a5a66'); gr.addColorStop(1, '#4a3848'); c.fillStyle = gr; c.fillRect(0, 0, w, h); });
    { const sky = new THREE.Mesh(new THREE.SphereGeometry(340, 48, 24), new THREE.MeshBasicMaterial({fog: false, map: domeTex, side: THREE.BackSide, depthWrite: false})); sky.position.set(0, 0, 0); sky.userData.ownGeo = true; g.add(sky); }   // 一圈完整的天空（任何角度都看不到天空的邊）
    this.sprite(g, new THREE.SpriteMaterial({map: this.glow, color: 0xffc27a, fog: false, transparent: true, blending: THREE.AdditiveBlending}), 40, 20, -270, 80);
    // 小碎石（倒塌時噴出）
    o.gravel = [];
    for (let i = 0; i < 50; i++) { const m = this.block(g, i % 3 ? this.pm.brick : this.pm.concrete, rand(.25, .6), rand(.2, .45), rand(.25, .6), 0, -5, 0); m.visible = false; o.gravel.push({m, v: new THREE.Vector3(), w: rand(-6, 6), on: false}); }
    this.runRoot.add(g);
  }
  stepOutro(dt, out) {
    const t = this.modeT, o = this.outro;
    // 0–2 s 全速衝出大門；2–3.6 s 減速停下（鏡頭這時才升高成俯視，避免穿過牆）
    const v = t < 2 ? 11 : Math.max(0, 11 * (1 - (t - 2) / 1.6));
    this.distance += v * dt;
    this.syncSegments();
    this.outroX += (0 - this.outroX) * Math.min(1, dt * 2);
    if (t > 3.4 && !o.turned) { o.turned = true; out.anim = 'idle'; }
    const sc = this.scene, k = clamp01((t - 1) / 2);
    if (sc?.fog) { sc.fog.color.copy(this.fogCol(this.act)).lerp(DUSK, k); sc.fog.far = 110 + k * 180; if (sc.background?.isColor) sc.background.copy(sc.fog.color); }
    const ct = t - 5.6, gz = o.group.position.z;
    if (ct > 0 && !o.boom) { o.boom = true; out.anim = 'jump'; this.shake = 1; for (let i = 0; i < 5; i++) this.explode(rand(-14, 14), rand(4, 14), gz + rand(2, 30), rand(12, 18)); }
    if (ct > 0) {
      if (Math.random() < dt * 8) this.puff(rand(-20, 20), rand(0, 14), gz + rand(-2, 40), rand(14, 24), 3.4, .5);
      if (Math.random() < dt * 3) this.explode(rand(-15, 15), rand(2, 14), gz + rand(0, 40), rand(9, 15));
      this.shake = Math.max(this.shake, .4 * clamp01(1 - ct / 7));
      for (const p of o.pieces) {
        if (p.stay || p.done || ct < p.delay) continue;
        const m = p.mesh;
        if (!p.moving) { // 開始脫落時噴出碎石
          p.moving = true;
          if (Math.random() < .5) { const gr = o.gravel.find(x => !x.on); if (gr) { gr.on = true; gr.m.visible = true; gr.m.position.copy(m.position); gr.v.set(rand(-5, 5), rand(2, 7), rand(-6, 3)); } }
        }
        p.v.y -= 22 * dt; m.position.addScaledVector(p.v, dt);
        m.rotation.x += p.w.x * dt; m.rotation.y += p.w.y * dt; m.rotation.z += p.w.z * dt;
        if (m.position.y <= p.rest) {
          m.position.y = p.rest;
          if (p.v.y < -6) { p.v.multiplyScalar(.35); p.v.y *= -.5; p.w.multiplyScalar(.4); this.puff(m.position.x, 1.5, gz + m.position.z, rand(6, 11), 2.6, .5); }
          else p.done = true;
        }
      }
      for (const gr of o.gravel) if (gr.on && gr.m.position.y > .1) { gr.v.y -= 22 * dt; gr.m.position.addScaledVector(gr.v, dt); gr.m.rotation.x += gr.w * dt; if (gr.m.position.y < .1) gr.m.position.y = .1; }
      // 煙囪：先傾斜，再在中段斷開
      const fk = clamp01((ct - 1.4) / 2.4);
      o.chimney.rotation.z = -ease(fk) * 1.35;
      o.chimneyParts.forEach((sg, i) => { sg.rotation.z = -ease(clamp01((ct - 2.2 - i * .1) / 1.6)) * (i >= 2 ? .5 : 0) * (i - 1); });
      o.chimney.position.y = 15 - ease(fk) * 13;
    }
    this.updateFx(dt, v * dt, false); this.updateNpcs(dt, 99, out);
    if (t > 12.8) { this.mode = 'won'; out.finished = true; }
  }

  // ---------- 一起逃命的工人（NPC）----------
  setNpcPool(pool) {
    const tex = canvasTexture(64, 64, (c) => { c.fillStyle = '#ff2a1a'; c.beginPath(); c.arc(32, 32, 30, 0, Math.PI * 2); c.fill(); c.fillStyle = '#fff'; c.font = 'bold 48px sans-serif'; c.textAlign = 'center'; c.fillText('!', 32, 49); });
    const warnMat = new THREE.SpriteMaterial({map: tex, depthTest: false, transparent: true});
    this.npcs = pool.map(n => {
      const warn = new THREE.Sprite(warnMat); warn.position.y = 3.4; warn.visible = false; warn.renderOrder = 10; n.root.add(warn);
      const mark = new THREE.Sprite(this.glowMat.red); mark.scale.set(2.6, 2.6, 1); mark.visible = false; this.world.parent.add(mark);
      return {...n, active: false, warn, mark};
    });
    // 身後有人衝上來：驚嘆號出現在那條跑道、玩家所在位置的正上方（同一條跑道就在頭頂），身後的跑道亮紅光
    this.chaseWarn = new THREE.Sprite(warnMat); this.chaseWarn.renderOrder = 10; this.chaseWarn.visible = false; this.world.parent.add(this.chaseWarn);
    this.chaseMark = new THREE.Mesh(this.geo.plane, new THREE.MeshBasicMaterial({map: this.glow, color: 0xff2a10, transparent: true, opacity: .8, depthWrite: false, blending: THREE.AdditiveBlending}));
    this.chaseMark.visible = false; this.world.parent.add(this.chaseMark);
  }
  spawnNpc(o) {
    const n = (this.npcs ?? []).find(q => !q.active); if (!n) return null;
    Object.assign(n, {active: true, state: 'run', t: 0, trip: null, ...o});
    n.root.visible = true; n.model.rotation.set(0, 0, 0);
    for (const a of Object.values(n.act)) a.stop();
    n.act.run.reset().play(); n.act.run.timeScale = (n.speed ?? 6) / 7;
    return n;
  }
  releaseNpc(n) { n.active = false; n.root.visible = false; if (n.warn) { n.warn.visible = false; n.mark.visible = false; } }
  // 走道上「不能走」的列：吊橋柱、吊臂、落料口等（橫向輸送帶 X 除外，工人會跳過去）
  gutterBlocked(row) { const R = this.level.segs[0].reserved; return R.G.has(row) && !R.X.has(row); }
  // 從旁邊廠區斜跑進走道的路徑上不能有任何設備
  sideEntryClear(sx, tz) {
    // 沿著斜線路徑取樣，人（半徑約 0.5 m）不能碰到任何設備
    const zA = tz - 13, zB = tz + 1, boxes = [];
    for (let i = Math.floor(-zB / SEG); i <= Math.floor(-zA / SEG); i++) {
      const sg = this.level.segs[i]; if (!sg) return false;
      if (sg.bays?.[sx < 0 ? 'L' : 'R'] === 'open' && sg.bayKind?.[sx < 0 ? 'L' : 'R'] === 'containers') return false;
      if (!this.solidCache.has(sg)) this.solidCache.set(sg, solidsOf(sg).map(q => q.b).filter(b => b.y0 < 2.2));
      boxes.push(...this.solidCache.get(sg));
    }
    for (let s = 0; s <= 1.001; s += .04) {
      const x = sx * (14.2 - 8.25 * s), z = tz - 11 * s;
      if (boxes.some(b => x > b.x0 - .5 && x < b.x1 + .5 && z > b.z0 - .5 && z < b.z1 + .5)) return false;
    }
    return true;
  }
  npcTrip(n, stuck = false) {
    n.state = 'fall'; n.t = 0; n.fallBack = stuck; n.stuck = stuck; n.jump = null;
    n.act.run.fadeOut(.12); n.act.idle?.fadeOut(.12);
  }
  // 工人前方 range 公尺內最近的障礙外框（區段座標換成世界座標比對）
  npcBlock(n, dir, range = 1.6) {
    const wz = PLAYER_Z + this.distance + n.tz; let best = null;
    for (const g of this.built.values()) {
      if (Math.abs(g.position.y - n.y) > .1) continue;
      for (const rt of g.userData.obstacles) {
        if (rt.smashed) continue;
        for (const b of this.boxesOf(rt)) {
          // 輸送帶上的貨會橫著移過來：左右多留 1.2 m，人會先停在輸送帶前面等它過去
          if (b.top <= b.bottom || b.bottom > 2.3 || Math.abs(n.x - b.x) >= .35 + b.halfX + (rt.data.kind === 'Y' ? 1.2 : 0)) continue;
          const bz = b.z + g.position.z, gap = dir < 0 ? (wz - .3) - (bz + b.halfZ) : (bz - b.halfZ) - (wz + .3);
          if (gap < -b.halfZ * 2 - .6 || gap > range) continue;
          if (!best || gap < best.gap) best = {b, rt, gap};
        }
      }
    }
    return best;
  }
  laneCell(row, x) { return this.level.grid[row]?.[THREE.MathUtils.clamp(Math.round(x / LANE) + 1, 0, 2)] ?? '.'; }
  updateNpcs(dt, px, out) {
    if (!this.npcs) return;
    const by = this.baseY, running = this.mode === 'run' || this.mode === 'intro';
    if (running) for (const g of this.built.values()) {
      const sg = g.userData.sg; if (!sg || g.position.y !== by) continue;
      // 跑道上一起逃的工人
      for (const q of sg.npcs ?? []) { const key = `n${sg.i}:${q.z}`, wz = q.z + sg.d0 + g.position.z; if (!this.usedNpc.has(key) && wz > -60 && wz < -14) { this.usedNpc.add(key); this.spawnNpc({kind: 'track', x: q.lane * LANE, tx: q.lane * LANE, tz: q.z, speed: 6.8, y: by}); } }
      // 中後期：迎面衝過來的工人（頭上有紅色驚嘆號、地上有紅光）
      for (const q of sg.chasers ?? []) {
        const key = `c${sg.i}:${q.catchD}`;
        if (this.mode === 'run' && !this.usedNpc.has(key) && this.distance >= q.catchD - 30 && this.distance < q.catchD - 12) {
          this.usedNpc.add(key);
          const n = this.spawnNpc({kind: 'chase', x: q.lane * LANE, tx: q.lane * LANE, catchD: q.catchD, d0: this.distance, back: 13, tz: -(this.distance - 13), speed: 15, y: by});
          if (n) n.act.run.timeScale = 2;
        }
      }
      for (const q of sg.oncoming ?? []) { const key = `o${sg.i}:${q.zFar}`, wz = q.zFar + sg.d0 + g.position.z; if (!this.usedNpc.has(key) && wz > -64) { this.usedNpc.add(key); const n = this.spawnNpc({kind: 'oncoming', x: q.lane * LANE, tx: q.lane * LANE, tz: q.zFar, speed: 7.5, y: by}); if (n) { n.warn.visible = true; n.mark.visible = true; } } }
    }
    // 背景裡逃跑的工人：只在接下來一段路都沒有障礙的走道／開放廠區通道出現，有些會被紙箱絆倒
    if (running) {
      this.npcTimer -= dt;
      if (this.npcTimer <= 0 && MODE !== 'tutorial' && MODE !== 'core' && MODE !== 'backrooms' && !(this.baseY > 0)) {   // 夾層、甲板上沒有旁邊的走道
        this.npcTimer = rand(1.2, 2.8);
        for (let tries = 0; tries < 16; tries++) {
          const spd = rand(4.5, 6.5), tz = -(this.distance + rand(24, 48)), row0 = Math.floor(-tz / ROW), seg = this.built.get(Math.floor(-tz / SEG));
          if (!seg || seg.position.y !== by) continue;
          // 旁邊走道的位置：每一章兩側的東西不一樣（配電室每 12.5 m 有一根水泥柱、無塵室的機台離跑道很近），選一條真的空著的線
          const sideX = ({dc: [5.95, 4.55], fab: [4.45, 4.45], port: [5.25, 5.25]})[THEME]?.[zoneOf(this.distance)] ?? 5.95;
          const side = Math.random() < .5 ? 'L' : 'R', sx = side === 'L' ? -1 : 1;
          const segsAhead = [0, 1, 2, 3].map(k => this.level.segs[Math.floor(-tz / SEG) + k]);
          let x = null;
          if (segsAhead.every(q => q?.bays?.[side] === 'open' && q.bayKind?.[side] === 'racks')) x = sx * (Math.random() < .5 ? 18.4 : 24.2);
          else {
            // 玩家追過他之前，他會跑過的那段走道都要通（不會跑進吊橋柱、倒下的貨櫃）
            const ahead = -tz - this.distance, rows = Math.ceil((ahead * spd / Math.max(1, this.speed - spd) + 8) / ROW);
            if (!Array.from({length: Math.min(60, rows)}, (_, k) => row0 + k).some(r => this.gutterBlocked(r) || r * ROW > PIPE_AT - 30 && r * ROW < PIPE_AT + 5 || r * ROW > LEVEL_LEN - 15)) x = sx * sideX;
          }
          if (x === null) continue;
          // 有時從旁邊的廠區斜斜跑進走道（路徑上沒有任何設備才這樣跑）
          let x0 = x, lat = 0;
          if (THEME === 'factory' && Math.abs(x) < 7 && Math.random() < .5 && this.sideEntryClear(sx, tz)) { x0 = sx * 14.2; lat = 8.25 / (11 / spd); }
          const n = this.spawnNpc({kind: 'bg', x: x0, tx: x, lat, tz, speed: spd, y: by});
          if (n && Math.random() < .5) { // 前方放一個紙箱讓他絆倒（不放在橫向輸送帶那幾列）
            const bz = tz - rand(8, 16), br = Math.floor(-bz / ROW);
            if (![-1, 0, 1].some(k => this.level.segs[0].reserved.X.has(br + k))) {
              const box = this.clone('box-small', {x, y: 0, z: 0, s: 1.4}); box.rotation.y = rand(0, 3);
              this.fx.add(box); const tb = {node: box, tz: bz}; this.tripBoxes.push(tb); n.trip = tb;
            }
          }
          break;
        }
      }
    }
    const doorZ = PLAYER_Z + this.distance - LEVEL_LEN;
    for (const n of this.npcs) {
      if (!n.active) continue;
      n.t += dt;
      let hop = 0;
      let vx = 0;
      if (n.kind === 'chase' && n.state === 'run') {
        // 從身後畫面外衝上來，剛好在 catchD 追上玩家，之後繼續往前跑
        const off = n.back * (n.catchD - this.distance) / (n.catchD - n.d0);
        n.tz = -(this.distance - off);
        if (off < -9) { n.kind = 'track'; n.fast = true; n.speed = this.speed + 2.5; n.act.run.timeScale = n.speed / 7; }
      }
      if (n.state === 'run' || n.state === 'wait') {
        const dir = n.kind === 'oncoming' ? 1 : -1;
        const row = Math.floor(-n.tz / ROW), ahead = row - dir;
        if (n.kind === 'track') {
          // 跑道上的工人：低障礙跳過；高障礙往旁邊空的跑道閃；都不行就停下來
          const c = this.laneCell(ahead, n.tx);
          if (c !== '.' && !'cXYQZDEu'.includes(c) && !(n.fast && c === 'N')) {
            const k = [n.tx - LANE, n.tx + LANE].find(x => Math.abs(x) <= LANE && [0, 1, 2, 3].every(q => this.laneCell(ahead + q, x) === '.' && this.laneCell(row, x) === '.'));
            if (k !== undefined) n.tx = k; else if (n.state === 'run') { n.state = 'wait'; n.act.run.fadeOut(.2); n.act.idle?.reset().fadeIn(.2).play(); }
          }
        }
        // 實際碰撞：照障礙物真正的外框檢查，不會穿過去。低的跳過去；紙箱堆會被撞倒；其他的閃開，閃不開就撞上跌倒，爬起來後停在前面
        const spd = n.kind === 'chase' ? this.speed * 1.4 : n.speed, blk = this.npcBlock(n, dir, Math.max(1.6, spd * .25));
        if (blk) {
          const {b, rt, gap} = blk;
          blk.cargo = rt.data.kind === 'Y' && rt.dyn.some(d => d.box.top > 0 && Math.abs(d.box.x - n.x) < .35 + d.box.halfX + 1.2);
          if (b.top <= 1.4 && !n.jump && !blk.cargo) { if (gap < .2 + spd * .17) n.jump = {t: gap < .6 ? Math.min(.2, (.6 - gap) * .3) : 0, h: b.top + .6}; }   // 太晚發現（剛換道進來）就跳得急一點
          else if (rt.data.kind === 'D' && n.kind === 'chase' && gap < .25 && gap > -.1) this.npcTrip(n, true);   // 從身後衝上來的人撞上關著的風淋門
          else if (['Y', 'K', 'P', 'D'].includes(rt.data.kind)) { /* 會動的東西（輸送帶上的貨、吊臂、沖床、堆高機）：停下來等它過去 */ }
          else if (n.jump && b.top > 1.4 && gap < .25) { n.jump = null; this.npcTrip(n, true); }   // 跳到一半前面是高的東西：撞上坐倒，不會穿過去
          else if (!n.jump && gap < 1.2 && n.state === 'run') {
            const k = [n.tx - LANE, n.tx + LANE].find(x => Math.abs(x) <= LANE + .1 && Math.abs(n.x) <= LANE + .1 && !this.npcBlock({...n, x}, dir, 4) && [0, 1, 2].every(q => this.laneCell(row - dir * q, x) === '.'));
            if (k !== undefined && n.kind !== 'chase') n.tx = k;
            else if (gap < .25) { this.npcTrip(n, true); }
          }
          if (!n.jump && gap < .02 && b.top > 1.4 && rt.data.kind !== 'Y' && rt.data.kind !== 'D') n.tz -= dir * (.02 - gap);   // 不准陷進去
        }
        if (n.jump) { const over = blk && blk.gap < .7 && blk.gap > -2 * blk.b.halfZ - .6 && blk.b.top <= 1.4; n.jump.t = over && n.jump.t >= .31 ? Math.max(.31, n.jump.t - dt) : n.jump.t + dt; if (n.jump.t > .62) n.jump = null; }   // 還在箱子上方（或下一個箱子緊接著來）就回到最高點
        const hold = blk && !n.jump && (blk.rt.data.kind === 'Y' ? blk.cargo && blk.gap < 1 && blk.gap > -.1 : blk.rt.data.kind === 'D' ? blk.gap < .4 && blk.gap > -.05 : blk.gap < .02 && blk.b.top > 1.4);   // 風淋門關著：在門前等
        if (n.state === 'run' && n.kind !== 'chase' && !hold) n.tz += dir * n.speed * dt;
        if (n.lat) { const d = n.tx - n.x; vx = Math.sign(d) * n.lat; n.x += Math.sign(d) * Math.min(Math.abs(d), n.lat * dt); if (Math.abs(d) < .02) n.lat = 0; }
        else n.x += (n.tx - n.x) * Math.min(1, dt * 4);
        // 跳過低障礙／橫向輸送帶（走道上的工人也會跳過輸送帶）
        const zc = -(Math.floor(-n.tz / ROW) * ROW + ROW / 2), cr = Math.floor(-n.tz / ROW);
        const low = Math.abs(n.x) > 4 ? Math.abs(n.x) < 8 && this.level.segs[0].reserved.XC.has(cr) : 'cXYQZ'.includes(this.laneCell(cr, n.x));
        if (low) hop = Math.max(0, 1 - ((n.tz - zc) / 1.4) ** 2) * 1.5;
        if (n.jump) hop = Math.max(hop, Math.sin(Math.PI * clamp01(n.jump.t / .62)) * n.jump.h);
        if (n.trip && n.tz <= n.trip.tz + .3) { n.state = 'fall'; n.t = 0; n.act.run.fadeOut(.15); }
        // 出口附近：走道上的工人往大門靠，從門口跑出去（不會穿過牆）
        if (this.mode === 'outro' || this.distance > LEVEL_LEN - 40) { const wzN = PLAYER_Z + this.distance + n.tz; if (wzN - doorZ < 14 && Math.abs(n.x) > 3) n.tx = Math.sign(n.x) * 2.2; }
      } else if (n.state === 'fall') { // 撲倒（撞到東西是往後坐倒）→ 趴一下 → 爬起來；前面擋死的就站著等
        const ang = n.fallBack ? -1.2 : 1.45, k = clamp01(n.t / .35); n.model.rotation.x = ang * ease(k);
        if (n.t > 1.3) { const u = clamp01((n.t - 1.3) / .5); n.model.rotation.x = ang * (1 - ease(u)); if (u >= 1) {
          n.trip = null; n.model.rotation.x = 0;
          if (n.stuck) { n.state = 'wait'; n.act.idle?.reset().fadeIn(.2).play(); }
          else { n.state = 'run'; n.speed *= .9; n.act.run.reset().fadeIn(.2).play(); }
          n.fallBack = false;
        } }
      }
      const wz = PLAYER_Z + this.distance + n.tz;
      n.root.position.set(n.x, n.y + hop, wz); n.root.rotation.set(0, n.kind === 'oncoming' ? 0 : vx ? Math.atan2(vx, -n.speed) : Math.PI, 0);
      if (n.warn) { n.warn.visible = n.kind === 'oncoming' && n.state === 'run' && wz < PLAYER_Z - 1; n.mark.visible = n.warn.visible; n.warn.scale.setScalar(.9 + Math.sin(this.time * 12) * .15); n.mark.position.set(n.x, n.y + .06, wz - 1.4); }
      n.mixer.update(dt);
      if ((n.kind === 'track' || n.kind === 'oncoming' || n.kind === 'chase') && !n.harmless && (n.state === 'run' || n.state === 'wait') && Math.abs(px - n.x) < .75 && Math.abs(PLAYER_Z - wz) < .7 && this.body.y < 1.8 && this.mode === 'run') {
        if (this.power) { n.state = 'fall'; n.t = 0; n.harmless = true; n.act.run.fadeOut(.1); n.act.idle?.fadeOut(.1); n.tx = n.x + (n.x >= px ? 1.6 : -1.6); this.spark(n.x, n.y - this.fx.position.y + 1.2, wz, 10, this.fx, 1.2); }
        else if (this.hurt(out, 'wall')) { n.state = 'fall'; n.t = 0; n.harmless = true; if (n.kind === 'chase') { n.kind = 'track'; n.speed = 6.8; } n.act.run.fadeOut(.1); n.act.idle?.fadeOut(.1); }
      }
      if (wz > 24 || wz < -150) this.releaseNpc(n);
    }
    for (const b of this.tripBoxes) b.node.position.z = PLAYER_Z + this.distance + b.tz;
    this.tripBoxes = this.tripBoxes.filter(b => { if (PLAYER_Z + this.distance + b.tz > 25) { b.node.parent?.remove(b.node); return false; } return true; });
    // 跑道提示：有迎面工人的那條跑道閃紅
    this.dangerLane = null;
    for (const n of this.npcs) if (n.active && n.kind === 'oncoming' && n.state === 'run') { const wz = PLAYER_Z + this.distance + n.tz; if (wz < PLAYER_Z && wz > -70) this.dangerLane = Math.round(n.x / LANE) + 1; }
    const ch = this.npcs.find(n => n.active && n.kind === 'chase' && n.state === 'run' && PLAYER_Z + this.distance + n.tz > PLAYER_Z - .5);
    if (this.chaseWarn) {
      this.chaseWarn.visible = this.chaseMark.visible = !!ch && this.mode === 'run';
      if (ch) {
        const pulse = 1.25 + Math.sin(this.time * 14) * .18;
        this.chaseWarn.position.set(ch.x, by + 3.85, PLAYER_Z - .2); this.chaseWarn.scale.setScalar(pulse);
        this.chaseMark.position.set(ch.x, by + .05, PLAYER_Z + 2); this.chaseMark.scale.set(2.3, 1, 9);
        this.chaseMark.material.opacity = .55 + .3 * Math.sin(this.time * 14);
        this.dangerLane = Math.round(ch.x / LANE) + 1;
      }
    }
  }

  // ---------- 鏡頭 ----------
  // 開場最後一個鏡頭：從正前方直接切到主角肩膀後面，再往後拉成跑步鏡頭。
  // （用剪接而不是繞一圈：繞圈的鏡頭會從主角頭上擦過、或撞進兩旁的機台和牆裡）
  swingCam(C, pos, look, k) {
    const e = ease(k), rp = pos.clone(), rl = look.clone();
    pos.set(C.x + .5, C.y + 1.1, C.z + 3.4).lerp(rp, e); look.set(C.x - .2, C.y + .3, C.z - 8).lerp(rl, e);
    return k < .05 ? 400 : 6;
  }
  camera(px) {
    const pos = new THREE.Vector3(), look = new THREE.Vector3(), by = this.baseY, lx = (START_LANE) * LANE;
    const homePos = new THREE.Vector3(8.6, 2.9, -5.2), homeLook = new THREE.Vector3(2.6, 1.9, 2.6);
    // 站上平台時鏡頭只抬高一點（不會升到頭頂的燈條、軌道、看板那個高度，視線不會被長時間擋住）
    const runCam = (x, y) => { pos.set(x * .4, by + 6.6 + y * .45, 12.5); look.set(x * .25, by + 1.2 + y * .6, -10); };
    if (this.mode === 'home') { pos.copy(homePos); look.copy(homeLook); pos.z += Math.sin(this.time * .25) * .5; pos.y += Math.sin(this.time * .17) * .15; return {pos, look, rate: 3, fov: 40}; }
    if (this.mode === 'caught' && this.cg) return this.caughtCam(px, runCam, pos, look);
    if (this.arena && (this.mode === 'run' || this.mode === 'card' || this.mode === 'caught') && this.th?.arenaCam) { const r = this.th.arenaCam.call(this, px, pos, look); if (r) return r; }
    if (this.mode === 'intro' && this.th?.introCam) return this.th.introCam.call(this, px, runCam, pos, look);
    if (this.mode === 'ride') return this.th.rideCam.call(this, px, runCam, pos, look);
    if (this.mode === 'intro') {
      const k = ease(clamp01((this.modeT - 3.5) / 1.7));
      runCam(lx, 0);
      // 從前側方繞到身後：走弧線往上、往外，不穿過角色
      const arcPos = homePos.clone().lerp(pos, k); arcPos.y += Math.sin(k * Math.PI) * 4.5; arcPos.x += Math.sin(k * Math.PI) * 4;
      return {pos: arcPos, look: homeLook.clone().lerp(look, k), rate: 7, fov: 40 - 6 * k};
    }
    if (this.mode === 'enterPit' || this.mode === 'fall') {
      const y = this.mode === 'fall' ? this.fall.y : this.pit.y, x = this.mode === 'fall' ? this.fall.x : this.pit.x;
      pos.set(x * .3, y + 1.4, 12); look.set(x * .2, y - 1.6, 0);
      return {pos, look, rate: this.mode === 'enterPit' ? 4 : 14, fov: 56};
    }
    if (this.mode === 'land') {
      const L = this.land, k = ease(clamp01((this.modeT - 1.3) / .9));
      const a = new THREE.Vector3(L.x * .3, LOWER_Y + 4.6, 12), al = new THREE.Vector3(L.x * .2, LOWER_Y + 1.6, 0);
      runCam(L.x, 0);
      return {pos: a.lerp(pos, k), look: al.lerp(look, k), rate: 6, fov: 56 - 22 * k};
    }
    if ((this.mode === 'outro' || this.mode === 'won') && this.th?.outroCam) return this.th.outroCam.call(this, px, runCam, pos, look);
    if (this.mode === 'outro' || (this.mode === 'won' && this.outro)) {
      // 一個連續的鏡頭：從身後跟跑 → 往上繞到高處俯視他衝出大門 → 繼續繞到他前方、降到肩膀高度，越過他的肩膀看著工廠倒塌
      // （用繞著主角的球座標內插，方位角、仰角、距離都平滑變化，不會突然翻轉）
      const t = this.modeT + (this.mode === 'won' ? 12.8 : 0), x = this.outroX ?? 0;
      const k = ease(clamp01((t - 1.6) / 4));
      const az = Math.PI * k;                                           // 0：在身後（+z）→ π：在前方（-z）
      const elD = THREE.MathUtils.lerp(23, 12, k) + 44 * Math.sin(Math.PI * k), el = THREE.MathUtils.degToRad(elD);
      const r = THREE.MathUtils.lerp(13, 7.2, k) + 12 * Math.sin(Math.PI * k);
      const P = new THREE.Vector3(x, by, PLAYER_Z);
      pos.set(P.x + r * Math.cos(el) * Math.sin(az) * .9 + 1.5 * k, P.y + 1.2 + r * Math.sin(el), P.z + r * Math.cos(el) * Math.cos(az));
      // 視線方向也用角度內插：水平方向一直對著主角（繞圈時主角留在畫面中央），俯仰角從看著他慢慢抬到看著工廠
      const heading = az + Math.PI, w = ease(clamp01((k - .3) / .7));
      const pitch = THREE.MathUtils.degToRad(-(elD - 3) * (1 - w) + 7 * w);
      look.set(pos.x + Math.sin(heading) * Math.cos(pitch) * 30, pos.y + Math.sin(pitch) * 30, pos.z + Math.cos(heading) * Math.cos(pitch) * 30);
      if (t > 5.6) { const d = clamp01((t - 5.6) / 7); pos.z -= d * 1.5; look.z -= d * 1.5; pos.y += d * .4; }   // 倒塌時慢慢往後退一點
      return {pos, look, rate: 9, fov: THREE.MathUtils.lerp(34, 50, ease(clamp01((t - 3.2) / 2.6)))};
    }
    if (this.mode === 'card' && this.lesson) {
      // 教學說明卡：鏡頭飛過去看這一課要介紹的東西
      const L = this.lesson;
      if (L.armor) { pos.set(px + 2.6, by + 2.4 + this.body.y, PLAYER_Z - 5.2); look.set(px, by + 1.5 + this.body.y, PLAYER_Z); return {pos, look, rate: 4, fov: 42}; }
      if (L.npc === 'chase') { pos.set(px + 2.2, by + 3, PLAYER_Z - 6.5); look.set(px, by + 1.3, PLAYER_Z + 8); return {pos, look, rate: 4, fov: 46}; }
      const d = L.letters ? L.letters[1] : L.gears ? 158 : L.npc === 'oncoming' ? L.d + 30 : L.d + ((L.rows?.length ?? 1) - 1) * ROW / 2;
      const wz = PLAYER_Z - (d - this.distance), up = L.id === 'lamp' ? 2.4 : L.id === 'stairs' ? 1.2 : L.id === 'container' ? 1.6 : 0;
      if (L.id === 'container') { pos.set(1.5, by + 8, wz + 14); look.set(1.8, by + 1, wz); return {pos, look, rate: 3.2, fov: 46}; }
      pos.set(7.5, by + 4.4 + up, wz + 10.5); look.set(3.4, by + 1.2 + up, wz);   // 往右偏一點看：東西在畫面左半邊，右邊放說明卡
      return {pos, look, rate: 3.2, fov: 42};
    }
    if (this.mode === 'transform') {
      // 鏡頭只在主角自己這條跑道上移動（旁邊的跑道可能有貨架、平台、機櫃，繞過去會穿進去）：
      //   前面 9 m 是空的 → 從正前方低角度，越過頭頂繞到身後；前面有東西 → 從身後低角度慢慢升高
      const t = this.modeT, lift = this.tLift ?? 0, P = new THREE.Vector3(px, by + 1.25 + lift, PLAYER_Z);
      if (this.tFront == null) {
        this.tFront = true;
        for (const g of this.built.values()) for (const rt of g.userData.obstacles) for (const b of this.boxesOf(rt)) { const wz = b.z + g.position.z; if (Math.abs(b.x - px) < b.halfX + 1.2 && wz > PLAYER_Z - 9.5 && wz < PLAYER_Z && b.top > .2) this.tFront = false; }
      }
      const B = this.th?.camBox?.call ? this.th.camBox.call(this) : this.th?.camBox ?? {x: 13, y: 10};
      const k = ease(clamp01(t / 4.2));
      // 前面是空的：先從正前方慢慢推近（看臉），2.3 秒時「剪接」到身後；不從頭頂繞過去，天花板低的章節才不會貼到頭
      const front = this.tFront && t < 2.3;
      if (front) { const f = ease(clamp01(t / 2.3)); pos.set(px + Math.sin(t * .9) * .8, P.y - .15 + .5 * f, P.z - 5.6 + 1.4 * f); }
      else { const kb = this.tFront ? ease(clamp01((t - 2.3) / 1.9)) : k; pos.set(px + Math.sin(t * .8) * .7, P.y - .2 + Math.min(2.2, B.y - 1.6 - lift) * kb, P.z + 3.4 + 1.6 * kb); }
      look.copy(P);
      const w = ease(clamp01((t - 3.9) / .7));
      if (w > 0) { const op = pos.clone(); runCam(px, 1.1); const tw = this.th?.runTweak; const rp = pos.clone(), rl = look.clone(); if (tw) { rp.y += tw.y; rp.z += tw.z; rl.y += tw.look; } pos.copy(op).lerp(rp, w); look.copy(P).lerp(rl, w); }   // 最後接回這一章的跑步鏡頭
      pos.x = THREE.MathUtils.clamp(pos.x, -B.x, B.x); pos.y = THREE.MathUtils.clamp(pos.y, by + .5, by + B.y);
      return {pos, look, rate: 10, fov: THREE.MathUtils.lerp(48, 40, w)};
    }
    this.camY += ((this.body.grounded ? this.body.y : Math.min(this.body.y, this.camY + .5)) - this.camY) * .08;
    runCam(px, this.camY); const tw = this.th?.runTweak;   // 魔王關：鏡頭往後、往上一點，視線抬高，看得到前方的核心
    if (tw) { pos.y += tw.y; pos.z += tw.z; look.y += tw.look; }
    return {pos, look, rate: 5, fov: (this.power ? 42 : 34) + (tw?.fov ?? 0)};
  }

  // ---------- 角色 ----------
  pose(character, dt, px) {
    this.poseBody(character, dt, px);
    // 神經網路裝甲（變身閃光之後才出現；快結束時閃爍）。翅膀、光環掛在跟著身體走的骨架上（上平台、前傾都一起）
    const armed = !!this.power || (this.mode === 'transform' && this.modeT > 2.8);
    if (armed || this.armorSets?.has(character)) {
      const A = this.armorFor(character), left = this.power ? this.power.dur - this.power.t : 9;
      A.show(armed && (left > 1.5 || Math.sin(this.time * 34) > 0)); if (armed) A.update(this.time, character.model);
    }
  }
  poseBody(character, dt, px) {
    const {root, model} = character, h = this.health, t = this.modeT;
    model.visible = this.power || h.invincible <= 0 || this.noBlink || Math.floor(this.time * 14) % 2 === 0 || this.mode !== 'run';
    root.quaternion.identity(); model.rotation.set(0, 0, 0); model.position.y = .08;
    if ((this.mode === 'outro' || this.mode === 'won') && this.th?.outroPose) return this.th.outroPose.call(this, root, model, px);
    if (this.mode === 'intro' && this.th?.introPose) return this.th.introPose.call(this, root, model, px);
    if (this.mode === 'ride') return this.th.ridePose.call(this, root, model, px);
    if (this.mode === 'transform') {
      root.rotation.set(0, Math.PI, 0); root.position.set(px, this.baseY + (this.tLift ?? 0), PLAYER_Z);
      model.rotation.x = -.12 * Math.sin(clamp01(t / 2.8) * Math.PI); return;
    }
    if (this.power && this.mode === 'run') {
      root.rotation.set(0, Math.PI, 0); root.position.set(px, this.baseY, PLAYER_Z);
      model.position.y = this.body.y + .08 + Math.sin(this.time * 5) * .08; model.rotation.x = .42; model.rotation.z = Math.sin(this.time * 2.3) * .06;
      return;
    }
    const lx = START_LANE * LANE;
    if (this.mode === 'home') {
      // 面向工作站（右側走道上的輸送線）工作
      root.rotation.set(0, Math.PI / 2, 0); root.position.set(lx, 0, PLAYER_Z); root.scale.setScalar(1);
      model.visible = true; model.position.set(0, .08, 0); model.rotation.set(.12 + Math.sin(this.time * 3) * .05, 0, 0);   // 上一關留下的高度、傾斜、隱藏全部歸零
      return;
    }
    if (this.mode === 'intro') {
      // 面向工作站 → 嚇一跳轉頭看身後 → 轉向前方開跑
      let yaw = Math.PI / 2;
      yaw += (Math.PI / 2) * ease(clamp01((t - 2.35) / .4)) * -1;   // 轉向 +z（看崩塌）→ yaw 0
      yaw += Math.PI * ease(clamp01((t - 3.4) / .45));             // 轉向 -z（前方）
      root.rotation.set(0, yaw, 0); root.position.set(lx, 0, PLAYER_Z);
      model.position.y = .08 + (t > 2.3 && t < 2.8 ? Math.sin((t - 2.3) / .5 * Math.PI) * .7 : 0);
      if (t < 1.5) model.rotation.x = .12 + Math.sin(this.time * 3) * .05;
      return;
    }
    if (this.mode === 'enterPit') {
      const k = ease(clamp01(t / .45));
      root.rotation.set(0, Math.PI * (1 - k), 0); root.position.set(this.pit.x, this.pit.y, PLAYER_Z);
      model.rotation.x = .4 * k; return;
    }
    if (this.mode === 'fall') {
      root.rotation.set(0, 0, 0); root.position.set(this.fall.x, this.fall.y, PLAYER_Z);
      model.rotation.z = Math.sin(this.time * 6) * .08; model.rotation.x = .15; return;
    }
    if (this.mode === 'land') {
      const L = this.land;
      const yaw = Math.PI * ease(clamp01((t - 1.1) / .4));   // 轉身朝前方（沒有箱子的那一側）鑽出去
      root.rotation.set(0, yaw, 0); root.position.set(L.x, L.y, PLAYER_Z);
      model.visible = t > 1.1; // 埋在箱子堆裡時完全看不到
      return;
    }
    if (this.mode === 'outro' || (this.mode === 'won' && this.outro)) {
      const tt = this.modeT + (this.mode === 'won' ? 12.8 : 0);
      const yaw = Math.PI * (1 - ease(clamp01((tt - 3.4) / .5)));
      root.rotation.set(0, yaw, 0); root.position.set(this.outroX, this.baseY, PLAYER_Z);
      return;
    }
    root.rotation.set(0, Math.PI, 0); root.position.set(px, this.baseY, PLAYER_Z);
    model.position.y = this.body.y + .08 + (this.hover ?? 0);
    if (h.recovery > 0) {
      const p = 1 - h.recovery / .7, wave = Math.sin(p * Math.PI);
      model.rotation.x = (h.kind === 'trip' ? .6 : -.35) * wave; model.rotation.z = Math.sin(p * Math.PI * 3) * .12 * wave;
    }
    if (this.mode === 'caught') this.caughtPose(root, model);
  }
  // 裝甲：身體套上一層發光的線框網格（和角色共用骨架，跟著動作走）＋背後兩片「神經網路」翅膀＋頭上的注意力光環
  armorFor(ch) {
    this.armorSets ??= new Map();
    if (this.armorSets.has(ch)) return this.armorSets.get(ch);
    const wire = new THREE.MeshBasicMaterial({color: 0x5ff2ff, wireframe: true, transparent: true, opacity: .5, blending: THREE.AdditiveBlending, depthWrite: false});
    const overlays = [], src = [];
    ch.model.traverse(o => { if (o.isSkinnedMesh) src.push(o); });
    for (const o of src) { const m = new THREE.SkinnedMesh(o.geometry, wire); m.bind(o.skeleton, o.bindMatrix); m.position.copy(o.position); m.quaternion.copy(o.quaternion); m.scale.copy(o.scale); m.frustumCulled = false; m.renderOrder = 2; o.parent.add(m); overlays.push(m); }
    const nodeMat = new THREE.MeshBasicMaterial({color: 0xbff8ff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false});
    const lineMat = new THREE.LineBasicMaterial({color: 0x46e8ff, transparent: true, opacity: .85, blending: THREE.AdditiveBlending, depthWrite: false});
    const pinkMat = new THREE.MeshBasicMaterial({color: 0xff7cf3, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false});
    // 翅膀和光環每一幀都對齊到骨架上的胸口、頭（不論跑、跳、飛、上平台，都黏在身上）
    let spine = null, head = null;
    ch.model.traverse(o => { if (!o.isBone) return; if (!head && /head$/i.test(o.name)) head = o; if (/spine2$/i.test(o.name) || (!spine && /spine1?$/i.test(o.name))) spine = o; });
    const rig = new THREE.Group(); ch.root.add(rig);
    const wings = new THREE.Group(); wings.position.set(0, 1.54, -.32); rig.add(wings);
    const sides = [];
    for (const sx of [-1, 1]) {
      const w = new THREE.Group(); wings.add(w); sides.push({w, sx});
      const layers = [[.38, 3], [1.0, 4], [1.62, 5], [2.15, 3]].map(([x, n], l) => Array.from({length: n}, (_, j) => new THREE.Vector3(sx * x, (j - (n - 1) / 2) * (.34 + l * .05) - l * .06, -l * .16)));
      const pts = [];
      layers.forEach((L, l) => { for (const p of L) { const m = new THREE.Mesh(this.wingNode ??= new THREE.IcosahedronGeometry(.07, 1), l === 2 ? pinkMat : nodeMat); m.position.copy(p); w.add(m); } if (l < layers.length - 1) for (const a of L) for (const b of layers[l + 1]) pts.push(a, b); });
      const lg = new THREE.BufferGeometry().setFromPoints(pts); w.add(new THREE.LineSegments(lg, lineMat));
    }
    const halo = new THREE.Mesh(new THREE.TorusGeometry(.5, .025, 8, 40).rotateX(Math.PI / 2), pinkMat); halo.position.y = 2.97; rig.add(halo);
    const core = this.sprite(rig, this.glowMat.cyan, 0, 1.37, -.1, 1.6);
    const A = {
      show: v => { for (const m of overlays) m.visible = v; wings.visible = halo.visible = core.visible = v; },
      update: (t, model) => {
        rig.position.copy(model.position); rig.rotation.copy(model.rotation);
        if (spine) {
          ch.root.updateMatrixWorld(true);
          const sp = spine.getWorldPosition(new THREE.Vector3()), hp = (head ?? spine).getWorldPosition(new THREE.Vector3());
          rig.worldToLocal(sp); rig.worldToLocal(hp);
          const sh = sp.clone().lerp(hp, .55);   // 肩胛骨的高度：胸椎和頭之間
          wings.position.set(sh.x, sh.y, sh.z - .32); core.position.set(sh.x, sh.y - .1, sh.z - .1); halo.position.set(hp.x, hp.y + .62, hp.z);
        }
        wire.opacity = .32 + .18 * Math.sin(t * 7); lineMat.opacity = .6 + .3 * Math.sin(t * 11);
        for (const {w, sx} of sides) { w.rotation.y = -sx * .38; w.rotation.z = sx * (.12 + Math.sin(t * 5.5) * .12); }
        halo.rotation.y = t * 2; core.scale.setScalar(1.4 + Math.sin(t * 9) * .3);
      },
    };
    A.show(false); this.armorSets.set(ch, A); return A;
  }
  clearPose(character) { character.model.visible = true; character.model.rotation.set(0, 0, 0); character.model.position.set(0, .08, 0); character.root.quaternion.identity(); character.root.scale.setScalar(1); }

  // ---------- 選角舞台：角色由輸送帶送出 ----------
  buildSelectStage(origin) {
    // 選角：角色站在輸送帶上，從右邊機台的通道被送出來、送進左邊機台
    const g = new THREE.Group(); g.position.copy(origin); this.world.parent.add(g);
    const floor = [];
    for (let x = -22.5; x <= 22.5; x += 2.5) for (let z = -12.5; z <= 12.5; z += 2.5) floor.push({a: 'floor', x, z});
    this.instanced(g, floor, 0, {shadow: false});
    const back = hallWall(this.pm, 50, -1); back.rotation.y = -Math.PI / 2; back.position.set(-25, 0, -9); g.add(back);
    const belt = conveyor(this.pm, 27.2, {W: 1.6, motor: false}); g.add(belt); // 兩端收在機台通道裡
    for (const [x, r] of [[-13.6, 0], [13.6, 2]]) g.add(this.clone(r ? 'machine-window' : 'machine', {x, z: 0, r, s: 3}));
    const rack = palletRack(this.pm, 13.5, 3, 7); rack.position.set(-11, 0, -6.5); g.add(rack);
    const rack2 = palletRack(this.pm, 13.5, 3, 11); rack2.position.set(11, 0, -6.5); g.add(rack2);
    for (const x of [-7, 7]) { const lamp = this.sprite(g, this.glowMat.white, x, 9.5, -2, 3.5); void lamp; }
    const t = this.tplClone('truss'); t.position.set(0, -3, -2); g.add(t);
    this.select = {group: g};
    return g;
  }
  // 角色往 -x 移動（從右邊機台出來、送進左邊），履帶貼圖跟著同方向、同速度捲
  updateSelectStage(offset) { if (this.pm) this.pm.beltTex.offset.x = offset * 4.4; }

  // ---------- HUD（只留必要資訊）----------
  updateHud(force) {
    if (!force && this.time - (this.hudAt ?? -1) < .08) return;
    this.hudAt = this.time;
    const $ = id => document.getElementById(id);
    if (!$('score')) return;
    $('game')?.setAttribute('data-mode', this.mode);
    $('score').textContent = Math.floor(this.totalDistance);
    $('gears') && ($('gears').textContent = this.gears ?? 0);
    const gap = Math.max(0, this.gap);
    const bar = $('gap-fill'); if (bar) { bar.style.width = gap / GAP.max * 100 + '%'; bar.parentElement.classList.toggle('danger', gap < 8 && this.mode === 'run'); }
    $('progress-fill') && ($('progress-fill').style.width = (Math.min(this.distance, LEVEL_LEN) / LEVEL_LEN * 100) + '%');
    if ($('pipe-mark')) { $('pipe-mark').hidden = !Number.isFinite(PIPE_AT); $('pipe-mark').style.left = (PIPE_AT / LEVEL_LEN * 100) + '%'; }
    if ($('progress-fill')) $('progress-fill').parentElement.style.visibility = MODE === 'endless' ? 'hidden' : '';
    $('game')?.classList.toggle('collapse-near', gap < 8 && this.mode === 'run');
    const L = $('letters');
    if (L) {
      [...L.children].forEach(el => { const on = this.letters?.has(el.textContent); if (on && !el.classList.contains('on')) { el.classList.add('on', 'pop'); setTimeout(() => el.classList.remove('pop'), 500); } else if (!on) el.classList.remove('on'); });
      L.classList.toggle('full', (this.letters?.size ?? 0) >= LETTERS.length);
    }
    const pb = $('power-bar');
    if (pb) {
      pb.hidden = !this.power || this.power.finale; if (this.power && !this.power.finale) pb.classList.toggle('ending', this.power.dur - this.power.t < 2.5);
      if (this.power && !this.power.finale) {
        const c = $('lr-plot'), g2 = c.getContext('2d'), W = c.width, H = c.height, P = this.power, peak = 3e-4;
        g2.clearRect(0, 0, W, H); g2.strokeStyle = '#ffffff30'; g2.beginPath(); g2.moveTo(0, H - 1); g2.lineTo(W, H - 1); g2.stroke();
        g2.strokeStyle = '#5ff2ff'; g2.lineWidth = 2; g2.beginPath();
        for (let i = 0; i <= 60; i++) { const tt = i / 60 * P.dur, x = i / 60 * W, y = H - 3 - this.lrAt(tt) / peak * (H - 8); i ? g2.lineTo(x, y) : g2.moveTo(x, y); }
        g2.stroke();
        const lr = this.lrAt(Math.min(P.t, P.dur)), x = Math.min(1, P.t / P.dur) * W, y = H - 3 - lr / peak * (H - 8);
        g2.fillStyle = '#ff7cf3'; g2.beginPath(); g2.arc(x, y, 4, 0, 6.3); g2.fill();
      }
    }
    const sg = this.segAt(this.distance), lanes = $('lane-hud');
    if (lanes && sg) {
      [...lanes.children].forEach((el, i) => { el.dataset.belt = this.onTrain && i === this.lastLane ? 0 : sg.belts[i]; el.classList.toggle('current', i === this.lastLane); el.classList.toggle('danger', i === this.dangerLane); });
      lanes.classList.toggle('yard', !!sg.yard);
    }
  }
}

installThemes(FactoryRun.prototype);
