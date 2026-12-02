// 自製的寫實工廠模型（素材包裡沒有、或比例不對的東西）：
// 輸送帶、鋼構夾層貨架平台、堆高機、料斗支架、廠房牆與屋架、出口廠房（可碎裂）。
// 每個模型用 Kit 把同材質的零件合併成一個網格，減少繪製次數。
import * as THREE from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';

// ---------- 程式產生的貼圖 ----------
function tex(w, h, draw, repeat = true) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 4; return t;
}
const noise = (g, w, h, a, base) => { for (let i = 0; i < w * h / 10; i++) { const v = base + (Math.random() - .5) * a; g.fillStyle = `rgba(${v},${v},${v + 4},.5)`; g.fillRect(Math.random() * w, Math.random() * h, 2, 2); } };
export function makeMaterials() {
  const std = (o) => new THREE.MeshStandardMaterial({roughness: .8, ...o});
  // 每張貼圖代表「1 公尺 × 1 公尺」（UV 以公尺計）
  const corrugated = tex(64, 64, (g, w, h) => { for (let x = 0; x < w; x++) { const v = 108 + Math.sin(x / w * Math.PI * 8) * 26; g.fillStyle = `rgb(${v - 8},${v},${v + 26})`; g.fillRect(x, 0, 1, h); } });
  const concrete = tex(128, 128, (g, w, h) => { g.fillStyle = '#7d7a86'; g.fillRect(0, 0, w, h); noise(g, w, h, 40, 125); g.fillStyle = '#00000022'; g.fillRect(0, h - 3, w, 3); });
  const belt = tex(64, 64, (g, w, h) => { g.fillStyle = '#1f2029'; g.fillRect(0, 0, w, h); g.fillStyle = '#34363f'; for (let x = 0; x < w; x += 16) g.fillRect(x, 0, 5, h); });
  const grating = tex(64, 64, (g, w, h) => { g.fillStyle = '#2b2e3a'; g.fillRect(0, 0, w, h); g.strokeStyle = '#4b5064'; g.lineWidth = 3; for (let i = 0; i <= w; i += 16) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i, h); g.stroke(); g.beginPath(); g.moveTo(0, i); g.lineTo(w, i); g.stroke(); } });
  const hazard = tex(64, 64, (g, w, h) => { g.fillStyle = '#1b1b1f'; g.fillRect(0, 0, w, h); g.fillStyle = '#ffb21f'; for (let i = -w; i < w * 2; i += 32) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i + 16, 0); g.lineTo(i + 16 - h, h); g.lineTo(i - h, h); g.fill(); } });
  const cardboard = tex(64, 64, (g, w, h) => { g.fillStyle = '#c98d55'; g.fillRect(0, 0, w, h); for (let y = 0; y < h; y += 4) { g.fillStyle = y % 8 ? '#c4884f' : '#cb915a'; g.fillRect(0, y, w, 2); } g.fillStyle = '#e6cf9c'; g.fillRect(w * .44, 0, w * .12, h); });
  const wood = tex(64, 64, (g, w, h) => { g.fillStyle = '#a47a4a'; g.fillRect(0, 0, w, h); g.fillStyle = '#7b5733'; for (let y = 0; y < h; y += 16) g.fillRect(0, y, w, 3); });
  const brick = tex(128, 128, (g, w, h) => { g.fillStyle = '#5d3c38'; g.fillRect(0, 0, w, h); for (let y = 0; y < h; y += 16) for (let x = (y / 16) % 2 ? -16 : 0; x < w; x += 32) { const v = 120 + Math.random() * 30; g.fillStyle = `rgb(${v},${v * .55},${v * .45})`; g.fillRect(x + 1, y + 1, 30, 14); } });
  // 工廠地坪：灰色水泥、每 5 m 一道伸縮縫、淡淡的輪胎痕（一張貼圖代表 5 m × 5 m）
  const floor = tex(256, 256, (g, w, h) => {
    g.fillStyle = '#7f808c'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 2600; i++) { const v = 115 + Math.random() * 40; g.fillStyle = `rgba(${v},${v},${v + 6},.35)`; g.fillRect(Math.random() * w, Math.random() * h, 3, 3); }
    g.strokeStyle = '#00000018'; g.lineWidth = 10; for (let k = 0; k < 3; k++) { g.beginPath(); g.moveTo(Math.random() * w, 0); g.bezierCurveTo(Math.random() * w, h / 3, Math.random() * w, h * 2 / 3, Math.random() * w, h); g.stroke(); }
    g.fillStyle = '#5a5b66'; g.fillRect(0, 0, w, 3); g.fillRect(0, 0, 3, h);
  });
  floor.repeat.set(.2, .2);
  const walkway = tex(64, 64, (g, w, h) => { g.fillStyle = '#4f6a63'; g.fillRect(0, 0, w, h); noise(g, w, h, 30, 90); });
  return {
    floor: std({map: floor, roughness: .7, metalness: .05}), walkway: std({map: walkway, roughness: .6}),
    frame: std({color: 0x56619a, metalness: .3, roughness: .55}), frameDark: std({color: 0x30344a, metalness: .3}),
    accent: std({color: 0xffb443, roughness: .55}), steel: std({color: 0x8a90a8, metalness: .6, roughness: .4}),
    rack: std({color: 0x3f6fc2, metalness: .3, roughness: .5}), beam: std({color: 0xf08a2a, roughness: .5}),
    belt: std({map: belt, roughness: .9}), grating: std({map: grating, metalness: .4, roughness: .6}),
    hazard: std({map: hazard, roughness: .6}), cardboard: std({map: cardboard}), wood: std({map: wood}),
    wall: std({map: corrugated, roughness: .65, metalness: .2}), concrete: std({map: concrete, roughness: .95}), brick: std({map: brick, roughness: .9}),
    glass: new THREE.MeshStandardMaterial({color: 0x24304a, emissive: 0x6d8ecf, emissiveIntensity: .35, roughness: .2}),
    glassWarm: new THREE.MeshStandardMaterial({color: 0x3a2a20, emissive: 0xffb45a, emissiveIntensity: .7, roughness: .2}),
    lamp: new THREE.MeshStandardMaterial({color: 0x222, emissive: 0xfff0c8, emissiveIntensity: 2}),
    rubber: std({color: 0x1a1a1f, roughness: 1}), forklift: std({color: 0xf2b21b, roughness: .5}), roof: std({color: 0x2a2c3a, roughness: 1}),
    beltTex: belt,
  };
}

// 以「公尺」為單位設定方塊 UV，讓貼圖在不同大小的方塊上密度一致
const boxCache = new Map();
function uvBox(w, h, d) {
  const k = `${w.toFixed(3)}|${h.toFixed(3)}|${d.toFixed(3)}`;
  if (boxCache.has(k)) return boxCache.get(k);
  const g = new THREE.BoxGeometry(w, h, d), uv = g.attributes.uv;
  const size = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
  for (let i = 0; i < uv.count; i++) { const [a, b] = size[Math.floor(i / 4)]; uv.setXY(i, uv.getX(i) * a, uv.getY(i) * b); }
  boxCache.set(k, g); return g;
}
const tmpE = new THREE.Euler(), tmpQ = new THREE.Quaternion(), tmpM = new THREE.Matrix4(), one = new THREE.Vector3(1, 1, 1);

export class Kit {
  constructor(mats) { this.mats = mats; this.parts = new Map(); }
  add(matKey, geo, x, y, z, rx = 0, ry = 0, rz = 0) {
    const g = geo.clone(); g.applyMatrix4(tmpM.compose(new THREE.Vector3(x, y, z), tmpQ.setFromEuler(tmpE.set(rx, ry, rz)), one));
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
    if (!this.parts.has(matKey)) this.parts.set(matKey, []);
    this.parts.get(matKey).push(g); return this;
  }
  box(m, w, h, d, x, y, z, rx, ry, rz) { return this.add(m, uvBox(w, h, d), x, y, z, rx, ry, rz); }
  cyl(m, r, h, x, y, z, rx = 0, ry = 0, rz = 0, seg = 12) { return this.add(m, new THREE.CylinderGeometry(r, r, h, seg), x, y, z, rx, ry, rz); }
  // 兩點之間的方管
  bar(m, a, b, t = .08) {
    const dir = new THREE.Vector3().subVectors(b, a), len = dir.length(), mid = a.clone().add(b).multiplyScalar(.5);
    const geo = uvBox(t, len, t).clone();
    geo.applyMatrix4(tmpM.compose(mid, tmpQ.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize()), one));
    if (!this.parts.has(m)) this.parts.set(m, []); this.parts.get(m).push(geo); return this;
  }
  build(shadow = true) {
    const g = new THREE.Group();
    for (const [m, list] of this.parts) {
      const mesh = new THREE.Mesh(mergeGeometries(list), this.mats[m]);
      mesh.castShadow = shadow; mesh.receiveShadow = true; mesh.userData.ownGeo = true; mesh.name = String(m); g.add(mesh);
      list.forEach(x => x.dispose());
    }
    return g;
  }
}

// ---------- 輸送帶（沿 x 方向，長 L；帶面高 H，約到人的腰部以下）----------
export function conveyor(mats, L, {W = 1.5, H = 1.0, legs = true, motor = true} = {}) {
  const k = new Kit(mats);
  k.box('belt', L, .06, W - .1, 0, H - .03, 0);
  for (const s of [-1, 1]) {
    k.box('frame', L, .26, .1, 0, H - .1, s * W / 2);                    // 側框
    k.box('accent', L, .05, .05, 0, H + .12, s * (W / 2 + .02));          // 護欄
    for (let x = -L / 2 + .6; x <= L / 2 - .5; x += 2) k.box('frameDark', .05, .16, .05, x, H + .04, s * (W / 2 + .02));
  }
  for (const s of [-1, 1]) k.cyl('steel', .12, W - .05, s * (L / 2 - .05), H - .1, 0, Math.PI / 2);   // 兩端滾筒
  if (legs) for (let x = -L / 2 + .4; x <= L / 2 - .3; x += Math.max(1.6, (L - .8) / Math.max(1, Math.round((L - .8) / 2.2)))) {
    for (const s of [-1, 1]) { k.box('frameDark', .1, H - .2, .1, x, (H - .2) / 2, s * (W / 2 - .08)); k.box('frameDark', .3, .04, .2, x, .02, s * (W / 2 - .08)); }
    k.box('frameDark', .06, .06, W - .2, x, .35, 0);
  }
  if (motor) { k.box('frame', .5, .4, .45, -L / 2 + .6, H - .45, W / 2 + .3); k.cyl('frameDark', .16, .4, -L / 2 + .6, H - .45, W / 2 + .3, 0, 0, Math.PI / 2); }
  return k.build();
}

// ---------- 鋼構夾層平台：下層是貨架（棧板與紙箱），上層是格柵走道，前端可接樓梯 ----------
// 沿 -z 延伸：z 從 0 到 -L；寬 Wd；高 H。stairs 為樓梯長度（樓梯在 z 0 到 +stairs）。
export function mezzanine(mats, L, {H = 2.6, Wd = 2.36, stairs = 0, railSide = 0, seed = 1} = {}) {
  const k = new Kit(mats);
  let r = seed; const rnd = () => (r = (r * 9301 + 49297) % 233280) / 233280;
  const hw = Wd / 2;
  k.box('grating', Wd, .16, L, 0, H - .08, -L / 2);
  k.box('beam', Wd, .2, .12, 0, H - .2, -.06); k.box('beam', Wd, .2, .12, 0, H - .2, -L + .06);
  for (const s of [-1, 1]) {
    k.box('beam', .12, .2, L, s * (hw - .06), H - .2, -L / 2);           // 主樑
    k.box('hazard', .03, .14, L, s * (hw + .015), H + .02, -L / 2);       // 側邊踢腳板
    for (const y of [.12, 1.3]) k.box('beam', .08, .12, L, s * (hw - .06), y, -L / 2); // 貨架橫樑
  }
  k.box('hazard', Wd, .14, .03, 0, H + .02, .01);
  for (let z = 0; z >= -L; z -= 2.5) for (const s of [-1, 1]) k.box('rack', .14, H - .2, .14, s * (hw - .07), (H - .2) / 2, Math.max(-L + .07, Math.min(-.07, z)));
  // 貨架上的棧板與紙箱
  for (let z = -1.25; z > -L; z -= 2.5) for (const y of [.18, 1.36]) {
    if (rnd() < .15) continue;
    k.box('wood', 1.9, .12, 1.0, 0, y + .06, z);
    const n = 1 + Math.floor(rnd() * 2);
    for (let i = 0; i < n; i++) { const w = .7 + rnd() * .25, h = .55 + rnd() * .35; k.box('cardboard', w, h, .8, (i - (n - 1) / 2) * .95, y + .12 + h / 2, z + (rnd() - .5) * .1); }
  }
  if (railSide) { // 外側欄杆（朝牆那一側）
    const x = railSide * (hw - .03);
    for (let z = 0; z >= -L; z -= 1.25) k.box('accent', .05, 1.05, .05, x, H + .52, Math.max(-L + .03, z));
    k.box('accent', .06, .06, L, x, H + 1.05, -L / 2); k.box('accent', .04, .04, L, x, H + .55, -L / 2);
  }
  if (stairs > 0) {
    const n = 9, rise = H / n, run = stairs / n;
    for (let i = 0; i < n; i++) {
      const z = stairs - (i + .5) * run, y = (i + 1) * rise;
      k.box('grating', Wd - .2, .06, run + .02, 0, y - .03, z); k.box('accent', Wd - .2, .04, .06, 0, y, z + run / 2 - .03);
    }
    const ang = Math.atan2(H, stairs);
    for (const s of [-1, 1]) {
      const len = Math.hypot(H, stairs);
      k.box('frame', .1, .3, len, s * (hw - .12), H / 2 - .1, stairs / 2, ang);  // 樓梯側板
      k.bar('accent', new THREE.Vector3(s * (hw - .1), 1.0, stairs), new THREE.Vector3(s * (hw - .1), H + 1.0, 0), .05); // 扶手
      k.box('accent', .05, 1.0, .05, s * (hw - .1), .5, stairs - .05);
    }
  }
  return k.build();
}

// ---------- 堆高機（叉子朝 +z）----------
export function forklift(mats, {load = true} = {}) {
  const k = new Kit(mats);
  k.box('forklift', 1.3, .9, 2.0, 0, .75, -.4);              // 車身
  k.box('frameDark', 1.32, .55, .5, 0, .85, -1.45);          // 配重
  k.box('rubber', .5, .5, .5, 0, 1.45, -.6);                  // 座椅
  for (const [x, z] of [[-.55, .1], [.55, .1], [-.55, -1.2], [.55, -1.2]]) k.box('frameDark', .07, 1.5, .07, x, 1.95, z); // 護頂架
  k.box('frameDark', 1.2, .06, 1.4, 0, 2.7, -.55);
  for (const s of [-1, 1]) k.box('steel', .1, 2.6, .12, s * .45, 1.3, .7);                     // 門架
  k.box('steel', 1.0, .1, .12, 0, 2.5, .7); k.box('steel', 1.0, .5, .08, 0, .6, .78);
  for (const s of [-1, 1]) k.box('steel', .12, .06, 1.2, s * .3, .12, 1.4);                    // 貨叉
  for (const [x, z, r] of [[-.62, .25, .34], [.62, .25, .34], [-.62, -1.25, .28], [.62, -1.25, .28]]) k.cyl('rubber', r, .26, x, r, z, 0, 0, Math.PI / 2);
  if (load) { k.box('wood', 1.1, .12, 1.1, 0, .21, 1.4); k.box('cardboard', 1.0, .8, 1.0, 0, .67, 1.4); k.box('cardboard', .9, .5, .9, 0, 1.32, 1.4); }
  return k.build();
}

// ---------- 料斗支架（讓料斗架高，下方接輸送帶或料箱）----------
export function hopperStand(mats, h = 3.2, w = 2.6) {
  const k = new Kit(mats), hw = w / 2;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.box('frame', .16, h, .16, sx * hw, h / 2, sz * hw);
  for (const y of [h - .1, 1.2]) { for (const s of [-1, 1]) { k.box('frameDark', w + .16, .12, .12, 0, y, s * hw); k.box('frameDark', .12, .12, w + .16, s * hw, y, 0); } }
  for (let y = .4; y < h; y += .4) k.box('accent', .45, .04, .04, hw + .12, y, 0);   // 爬梯
  for (const s of [-1, 1]) k.box('accent', .04, h, .04, hw + .12, h / 2, s * .22);
  return k.build();
}

// ---------- 棧板貨架（倉儲區兩側）----------
export function palletRack(mats, L, levels = 3, seed = 3) {
  const k = new Kit(mats); let r = seed; const rnd = () => (r = (r * 9301 + 49297) % 233280) / 233280;
  const D = 1.3, lh = 1.5;
  for (let x = -L / 2; x <= L / 2 + .01; x += 2.7) for (const z of [-D / 2, D / 2]) k.box('rack', .1, levels * lh + .4, .1, x, (levels * lh + .4) / 2, z);
  for (let lv = 0; lv < levels; lv++) {
    const y = .15 + lv * lh;
    for (const z of [-D / 2, D / 2]) k.box('beam', L, .12, .08, 0, y, z);
    for (let x = -L / 2 + 1.35; x < L / 2; x += 2.7) {
      if (rnd() < .2) continue;
      k.box('wood', 1.1, .12, 1.1, x, y + .12, 0);
      const h = .5 + rnd() * .5; k.box('cardboard', 1.0, h, 1.0, x, y + .18 + h / 2, 0);
      if (rnd() < .5) k.box('cardboard', .7, .4, .7, x + (rnd() - .5) * .2, y + .18 + h + .2, 0);
    }
  }
  return k.build();
}
export function pallet(mats, stack = 2, seed = 5) {
  const k = new Kit(mats); let r = seed; const rnd = () => (r = (r * 9301 + 49297) % 233280) / 233280;
  k.box('wood', 1.2, .14, 1.2, 0, .07, 0);
  let y = .14;
  for (let i = 0; i < stack; i++) { const h = .45 + rnd() * .3; k.box('cardboard', 1.1 - i * .1, h, 1.1 - i * .1, (rnd() - .5) * .1, y + h / 2, (rnd() - .5) * .1, 0, (rnd() - .5) * .2); y += h; }
  return k.build();
}

// ---------- 廠房牆（有厚度）：下段混凝土、上段浪板、鋼柱、高窗 ----------
// 沿 z 長 L（從 0 到 -L），內牆面在 x = 0，往 +side 方向有厚度
export function hallWall(mats, L, side) {
  const k = new Kit(mats), T = .7, H = 12, cx = side * T / 2;
  k.box('concrete', T, 1.6, L, cx, .8, -L / 2);
  k.box('wall', T * .8, 4.4, L, cx + side * .07, 3.8, -L / 2);
  k.box('wall', T * .8, 3.1, L, cx + side * .07, 10.45, -L / 2);
  k.box('frameDark', T * .9, .3, L, cx, 6.15, -L / 2); k.box('frameDark', T * .9, .3, L, cx, 8.75, -L / 2);
  for (let z = -2.5; z > -L; z -= 5) { // 窗戶（嵌在牆裡，有窗框）
    k.box('glass', .1, 2.3, 3.6, side * .2, 7.45, z);
    k.box('frameDark', .3, .12, 3.9, side * .15, 7.45, z);
    k.box('frameDark', .3, 2.4, .12, side * .15, 7.45, z);
  }
  for (let z = 0; z >= -L; z -= 5) { // 鋼柱（H 型鋼）
    const zz = Math.max(-L + .25, Math.min(-.25, z));
    k.box('frame', .5, H, .12, side * -.2, H / 2, zz - .2); k.box('frame', .5, H, .12, side * -.2, H / 2, zz + .2); k.box('frame', .12, H, .4, side * -.2, H / 2, zz);
  }
  return k.build();
}
// 屋架：沿 x 的三角桁架；roofY 為下弦高度
export function roofTruss(mats, span = 34, roofY = 13) {
  const k = new Kit(mats), hs = span / 2, rise = 2.2;
  k.box('frame', span, .25, .25, 0, roofY, 0);
  const top = x => roofY + rise * (1 - Math.abs(x) / hs);
  for (const s of [-1, 1]) k.bar('frame', new THREE.Vector3(s * hs, roofY, 0), new THREE.Vector3(0, roofY + rise, 0), .25);
  for (let x = -hs + 2; x < hs - 1; x += 2) { k.bar('frameDark', new THREE.Vector3(x, roofY, 0), new THREE.Vector3(x, top(x), 0), .1); k.bar('frameDark', new THREE.Vector3(x, roofY, 0), new THREE.Vector3(x + 2 * Math.sign(-x || 1), top(x + 2 * Math.sign(-x || 1)), 0), .1); }
  return k.build(false);
}

// ---------- 出口廠房：外牆有厚度，並預先切成不規則碎塊（Voronoi），倒塌時一塊塊脫落 ----------
function clipPoly(poly, a, b, c) { // 保留 a*x + b*y <= c 的部分
  const out = [];
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i], q = poly[(i + 1) % poly.length], fp = a * p.x + b * p.y - c, fq = a * q.x + b * q.y - c;
    if (fp <= 0) out.push(p);
    if (fp * fq < 0) { const t = fp / (fp - fq); out.push(new THREE.Vector2(p.x + (q.x - p.x) * t, p.y + (q.y - p.y) * t)); }
  }
  return out;
}
// 在矩形 [x0,x1]×[y0,y1] 內產生 n 個不規則凸多邊形
export function voronoiRect(x0, x1, y0, y1, n, rnd = Math.random) {
  const seeds = Array.from({length: n}, () => new THREE.Vector2(x0 + rnd() * (x1 - x0), y0 + rnd() * (y1 - y0)));
  return seeds.map((s, i) => {
    let poly = [new THREE.Vector2(x0, y0), new THREE.Vector2(x1, y0), new THREE.Vector2(x1, y1), new THREE.Vector2(x0, y1)];
    for (let j = 0; j < n && poly.length; j++) {
      if (i === j) continue;
      const o = seeds[j], m = s.clone().add(o).multiplyScalar(.5), a = o.x - s.x, b = o.y - s.y;
      poly = clipPoly(poly, a, b, a * m.x + b * m.y);
    }
    return poly;
  }).filter(p => p.length >= 3);
}
// 把一個多邊形擠出成有厚度的碎塊；回傳以碎塊中心為原點的網格
export function chunk(material, poly, depth) {
  const c = poly.reduce((a, p) => a.add(p), new THREE.Vector2()).multiplyScalar(1 / poly.length);
  const shape = new THREE.Shape(poly.map(p => p.clone().sub(c)));
  const geo = new THREE.ExtrudeGeometry(shape, {depth, bevelEnabled: true, bevelSize: .04, bevelThickness: .04, bevelSegments: 1});
  geo.translate(0, 0, -depth / 2);
  // UV 以公尺計（加上碎塊位置，貼圖在碎塊之間是連續的）
  const uv = geo.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) + c.x, uv.getY(i) + c.y);
  const mesh = new THREE.Mesh(geo, material); mesh.castShadow = mesh.receiveShadow = true; mesh.userData.ownGeo = true;
  return {mesh, center: c};
}

// 開口料箱（輸送帶末端的承接箱）
export function bin(mats, w = 2.2, h = .9, d = 2.2) {
  const k = new Kit(mats), t = .08;
  k.box('frame', w, t, d, 0, t / 2, 0);
  for (const s of [-1, 1]) { k.box('frame', t, h, d, s * (w - t) / 2, h / 2, 0); k.box('frame', w, h, t, 0, h / 2, s * (d - t) / 2); }
  k.box('accent', w + .02, .08, t + .02, 0, h - .04, (d - t) / 2); k.box('accent', w + .02, .08, t + .02, 0, h - .04, -(d - t) / 2);
  k.box('cardboard', w - .3, h * .55, d - .3, 0, h * .35, 0);
  return k.build();
}
