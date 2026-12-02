// 被追上的那一刻：每一章都有自己的演出（約 3 秒，之後才出現結算畫面）
//   第 1 章、無盡：崩塌的鋼樑和紙箱把你壓住          第 2 章：無人機俯衝下來，紅色雷射籠把你「隔離」
//   第 3 章：四面玻璃牆從天花板落下，把你封鎖在污染隔離艙裡（裡面噴出白色氣體）
//   第 4 章：身後的大浪撲上來，把你捲走                 第 5 章：你被分解成光點，被吸進 FORGE-7 的核心
//   後室：所有燈一盞盞熄滅，黑影站到你面前，畫面被雜訊吞掉
import * as THREE from 'three';
import {THEME, PIPE_AT} from './level-gen.js';

const PLAYER_Z = 1;
const clamp01 = k => Math.min(1, Math.max(0, k));
const ease = k => k * k * (3 - 2 * k);
const add = o => new THREE.MeshBasicMaterial({transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, ...o});
const label = (text, sub, color) => {
  const c = document.createElement('canvas'); c.width = 512; c.height = 160; const g = c.getContext('2d');
  g.fillStyle = 'rgba(10,4,8,.55)'; g.fillRect(0, 0, 512, 160); g.strokeStyle = color; g.lineWidth = 6; g.strokeRect(4, 4, 504, 152);
  g.fillStyle = color; g.font = 'bold 54px Consolas, monospace'; g.textAlign = 'center'; g.fillText(text, 256, 72);
  g.fillStyle = '#fff'; g.font = 'bold 40px "Segoe UI", sans-serif'; g.fillText(sub, 256, 128);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({map: t, transparent: true, depthWrite: false, fog: false})); s.scale.set(3.2, 1, 1); return s;
};

export function installCaught(P) {
  P.caughtClear = function () {
    const C = this.cg; if (!C) return;
    C.group?.parent?.remove(C.group); C.group?.traverse(o => { o.geometry?.dispose?.(); for (const m of [o.material].flat()) { m?.map?.dispose?.(); m?.dispose?.(); } });
    this.cg = null;
  };
  P.caughtStart = function (px) {
    this.caughtClear();
    const kind = THEME === 'factory' || THEME === 'track' ? 'factory' : THEME === 'dc' ? 'dc' : THEME;
    const group = new THREE.Group(); this.fx.add(group);
    const C = this.cg = {kind, x: px, y: this.body.y, group, t: 0};
    if (kind === 'factory') { for (let i = 0; i < 10; i++) this.spawnDebris(PLAYER_Z + (Math.random() * 5 - 2), 'rear', px + (Math.random() * 4 - 2)); this.shake = 1; }
    else if (kind === 'dc') {
      // 雷射籠：8 根直的紅色雷射＋上下兩圈，外面一個寫著 QUARANTINED 的全像方框
      C.bars = Array.from({length: 8}, (_, i) => { const a = i / 8 * Math.PI * 2, b = new THREE.Mesh(new THREE.CylinderGeometry(.035, .035, 1, 6).translate(0, .5, 0), add({color: 0xff3a4a, opacity: .95})); b.position.set(px + Math.cos(a) * 1.15, 0, PLAYER_Z + Math.sin(a) * 1.15); b.scale.y = .001; group.add(b); return b; });
      C.rings = [0, 2.75].map(y => { const r = new THREE.Mesh(new THREE.TorusGeometry(1.15, .04, 6, 40).rotateX(Math.PI / 2), add({color: 0xff5a6a, opacity: 0})); r.position.set(px, y, PLAYER_Z); group.add(r); return r; });
      C.scan = new THREE.Mesh(new THREE.TorusGeometry(.75, .03, 6, 40).rotateX(Math.PI / 2), add({color: 0xff8a9a, opacity: 0})); C.scan.position.set(px, 0, PLAYER_Z); group.add(C.scan);
      C.tag = label('QUARANTINED', '異常已隔離', '#ff4a5a'); C.tag.position.set(px, 3.3, PLAYER_Z); C.tag.visible = false; group.add(C.tag);
      C.drone = this.dcd && this.dcd.root.visible ? this.dcd : null;
    } else if (kind === 'fab') {
      // 四面玻璃牆從天花板落下
      const glass = new THREE.MeshStandardMaterial({color: 0xcfeaff, transparent: true, opacity: .28, roughness: .05, metalness: .1, depthWrite: false, side: THREE.DoubleSide}), frame = new THREE.MeshStandardMaterial({color: 0xeef2f6, roughness: .4, metalness: .3});
      C.box = new THREE.Group(); C.box.position.set(px, 9, PLAYER_Z); group.add(C.box);
      for (const [x, z, ry] of [[0, -1.3, 0], [0, 1.3, 0], [-1.3, 0, Math.PI / 2], [1.3, 0, Math.PI / 2]]) { const g = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 3.1), glass); g.position.set(x, 1.55, z); g.rotation.y = ry; C.box.add(g); }
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) { const f = new THREE.Mesh(new THREE.BoxGeometry(.1, 3.2, .1), frame); f.position.set(sx * 1.3, 1.6, sz * 1.3); C.box.add(f); }
      for (const y of [3.15, .04]) { const f = new THREE.Mesh(new THREE.BoxGeometry(2.7, .1, 2.7), frame); f.position.y = y; if (y < 1) f.scale.y = .4; C.box.add(f); }
      C.lamp = this.sprite(C.box, this.glowMat.red, 0, 3.35, 0, 1.4);
      C.tag = label('CONTAMINATION', '污染封鎖', '#ff6a4a'); C.tag.position.set(px, 4.1, PLAYER_Z); C.tag.visible = false; group.add(C.tag);
    } else if (kind === 'port') {
      // 一道很高的浪從身後撲過來
      const m = {water: new THREE.MeshStandardMaterial({color: 0x1c4a5c, roughness: .25, metalness: .2, emissive: 0x08202a, transparent: true, opacity: .78}), foam: new THREE.MeshStandardMaterial({color: 0xdcecf2, roughness: .6, emissive: 0x223038, transparent: true, opacity: .7})}; C.wave = new THREE.Group(); group.add(C.wave);
      const wall = new THREE.Mesh(new THREE.BoxGeometry(44, 6.5, 5), m?.water ?? new THREE.MeshStandardMaterial({color: 0x1c3b4a})); wall.position.y = 3.25; C.wave.add(wall);
      const curl = new THREE.Mesh(new THREE.CylinderGeometry(.85, .85, 44, 16, 1, false, 0, Math.PI * 1.3), m?.foam ?? new THREE.MeshStandardMaterial({color: 0xe8f2f6})); curl.rotation.z = Math.PI / 2; curl.position.set(0, 6.3, -2.4); C.wave.add(curl);
      C.wave.position.set(0, 0, PLAYER_Z + 16);
      if (this.surge) this.surge.g.visible = false;
    } else if (kind === 'core') {
      C.vox = new THREE.InstancedMesh(this.geo.box, add({color: 0x9ff6ff, opacity: .95}), 140); C.vox.frustumCulled = false; group.add(C.vox);
      C.list = Array.from({length: 140}, () => ({p: new THREE.Vector3(px + (Math.random() - .5) * .7, this.body.y + Math.random() * 2.1, PLAYER_Z + (Math.random() - .5) * .4), d: Math.random() * 1.4, s: .06 + Math.random() * .06}));
      C.core = this.cw?.core?.position?.clone() ?? new THREE.Vector3(0, 8, PLAYER_Z - 40);
    } else if (kind === 'back') {
      C.fig = this.backFigure(); C.eyes = [-1, 1].map(e => this.sprite(group, this.glowMat.white, px + e * .09, 2.9, PLAYER_Z - 3.2, .12));
    }
  };
  P.caughtStep = function (dt, out) {
    const C = this.cg; if (!C) return;
    C.t += dt; const t = C.t, x = C.x;
    if (C.kind === 'factory') { if (Math.random() < dt * 8) this.puff(x + (Math.random() - .5) * 3, .5, PLAYER_Z + (Math.random() - .5) * 3, 2, .8, .4); }
    else if (C.kind === 'dc') {
      if (C.drone) { const D = C.drone; D.pos.lerp(new THREE.Vector3(x, 3.4, PLAYER_Z - 2.6), Math.min(1, dt * 3)); D.drone.position.copy(D.pos); D.drone.rotation.set(.55, 0, Math.sin(t * 3) * .05); for (const p of D.props) p.rotation.y += dt * 45; }
      const s = clamp01((t - .3) / .7); C.scan.material.opacity = t < 1.1 ? .9 : 0; C.scan.position.y = 2.6 * (1 - Math.abs(Math.sin(s * Math.PI * 1.5)));
      const k = ease(clamp01((t - 1.0) / .45)); C.bars.forEach((b, i) => { b.scale.y = Math.max(.001, 2.75 * ease(clamp01((t - 1.0 - i * .03) / .4))); b.material.opacity = .7 + .3 * Math.sin(t * 20 + i); });
      C.rings.forEach(r => { r.material.opacity = .9 * k; r.rotation.y += dt * 2; });
      if (t > 1.0 && !C.lock) { C.lock = true; this.shake = .4; this.spark(x, 1.2, PLAYER_Z, 16, this.fx, 1.2); }
      C.tag.visible = t > 1.5; C.tag.material.opacity = t > 1.5 ? (Math.sin(t * 8) > -.6 ? 1 : .4) : 0;
    } else if (C.kind === 'fab') {
      const k = clamp01((t - .2) / .45); C.box.position.y = 9 * (1 - k * k);
      if (k >= 1 && !C.down) { C.down = true; this.shake = .5; this.puff(x, .3, PLAYER_Z, 3, .6, .5, 0xf0f4f8); }
      if (C.down && Math.random() < dt * 14) this.puff(x + (Math.random() - .5) * 1.8, .2 + Math.random() * .4, PLAYER_Z + (Math.random() - .5) * 1.8, .9, .8, .25, 0xf4f8fb);   // 隔離艙裡噴出白色的氣體
      C.lamp.scale.setScalar(Math.sin(t * 10) > 0 ? 1.6 : .4);
      C.tag.visible = t > 1.2;
    } else if (C.kind === 'port') {
      const z = PLAYER_Z + 16 - 15 * clamp01(t / .9) - 7 * Math.max(0, t - .9); C.wave.position.z = z; C.wz = z; C.wave.scale.y = 1 + .15 * Math.sin(t * 4);
      if (Math.random() < dt * 30) this.puff((Math.random() - .5) * 20, 3 + Math.random() * 4, z - 2 + Math.random() * 3, 4, 1.4, .5, 0xeaf4f8);
      if (z < PLAYER_Z + 2 && !C.hit) { C.hit = true; this.shake = .9; for (let i = 0; i < 10; i++) this.puff(x + (Math.random() - .5) * 4, 1 + Math.random() * 2, PLAYER_Z, 5, 1.6, .7, 0xffffff); }
    } else if (C.kind === 'core') {
      let n = 0; const tmp = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3();
      for (const v of C.list) {
        const k = clamp01((t - .4 - v.d) / 1.2), e = k * k, pos = v.p.clone().lerp(C.core, e); pos.y += Math.sin(k * Math.PI) * 3;
        C.vox.setMatrixAt(n++, tmp.compose(pos, q, sc.setScalar(k <= 0 || k >= 1 ? (k <= 0 ? v.s : 0) : v.s * (1 - .5 * k))));
      }
      C.vox.instanceMatrix.needsUpdate = true; C.vox.visible = t > .4;
      if (t > .4 && !C.sub) { C.sub = true; this.shake = .3; }
      this.introHud = t > .8 ? {kind: 'subtitle', label: '［FORGE-7］學習完成：已收集你所有的動作。'} : null;
    } else if (C.kind === 'back') {
      this.lightScale = Math.max(.03, 1 - t * .9);
      const f = C.fig; f.visible = t > .9; f.position.set(x, 0, PLAYER_Z - 3.2 + Math.min(1.4, Math.max(0, t - 1.4) * 1.2)); f.rotation.y = 0;
      C.eyes.forEach(e => { e.visible = t > 1.6; e.position.z = f.position.z + .2; });
      this.staticA = clamp01((t - 1.8) / .9);
    }
  };
  P.caughtCam = function (px, runCam, pos, look) {
    const C = this.cg, t = C.t, x = C.x;
    if (C.kind === 'dc') { const a = .6 + t * .35; pos.set(x + Math.sin(a) * 5.6, 2.2 + t * .15, PLAYER_Z + Math.cos(a) * 5.6); look.set(x, 1.9, PLAYER_Z); return {pos, look, rate: 3, fov: 44}; }
    if (C.kind === 'fab') { pos.set(x + 1.4, 1.9, PLAYER_Z - 5.2 + t * .3); look.set(x, 1.5, PLAYER_Z); return {pos, look, rate: 3, fov: 46}; }
    if (C.kind === 'port') { pos.set(x * .5 + 2, 10.5, PLAYER_Z - 9); look.set(x, 1.5, Math.min(PLAYER_Z + 2, (C.wz ?? 20) - 1)); pos.z = Math.min(PLAYER_Z - 9, look.z - 9); return {pos, look, rate: 2.5, fov: 56}; }   // 從前方高處回頭看：浪從主角身後撲上來，把他往前捲走
    if (C.kind === 'core') { pos.set(x + 3.2, 2.2, PLAYER_Z + 5.5); look.set(x * .5 + C.core.x * .5, 3 + t, PLAYER_Z - 8); return {pos, look, rate: 2, fov: 52}; }
    if (C.kind === 'back') { pos.set(x + .6, 2.2, PLAYER_Z + 3.4); look.set(x, 1.9, PLAYER_Z - 3); return {pos, look, rate: 2, fov: 44}; }
    const k = ease(clamp01(t / 1.6)); runCam(x, 0); pos.lerp(new THREE.Vector3(x + 2.5, 7.5, PLAYER_Z + 6), k); look.lerp(new THREE.Vector3(x, .5, PLAYER_Z), k);   // 第 1 章：往上拉，看著被壓住的主角
    return {pos, look, rate: 3, fov: 44};
  };
  P.caughtPose = function (root, model) {
    const C = this.cg, t = C?.t ?? 0, k = C?.kind;
    root.position.set(C?.x ?? 0, this.baseY, PLAYER_Z); root.rotation.set(0, Math.PI, 0); model.visible = true; model.rotation.set(0, 0, 0); model.position.y = .08;
    if (!C || k === 'factory') { model.rotation.x = 1.3; return; }
    if (k === 'dc') { model.position.y = .08 + .5 * ease(clamp01((t - 1.1) / .8)) + Math.sin(t * 2) * .03; model.rotation.x = -.1; root.rotation.y = Math.PI + t * .5; return; }   // 被雷射籠抬離地面、慢慢轉
    if (k === 'fab') { model.rotation.x = t > .8 ? -.18 + Math.sin(t * 7) * .04 : 0; return; }   // 轉身面對鏡頭，貼著玻璃
    if (k === 'port') { const u = clamp01((t - .9) / 1.8), z = Math.min(PLAYER_Z, (C.wz ?? PLAYER_Z + 9) - 1.5); root.position.set(C.x + u * 1.5, this.baseY + Math.sin(Math.min(1, u * 2) * Math.PI / 2) * 2.4, z); model.rotation.set(u * 9, 0, u * 3); return; }   // 被浪捲走（跟著浪頭往前翻滾）
    if (k === 'core') { model.visible = t < 1.4 && (t < .6 || Math.sin(t * 40) > 0); model.position.y = .08 + t * .3; return; }
    if (k === 'back') { model.rotation.x = -.05; root.rotation.y = Math.PI; return; }
  };
}
