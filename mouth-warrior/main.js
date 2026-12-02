import * as THREE from 'three';
import {FBXLoader} from 'three/addons/loaders/FBXLoader.js';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {clone} from 'three/addons/utils/SkeletonUtils.js';
import {LANE, LEVEL_LEN, MODE, THEME, setMode, DIFFICULTY} from './level-gen.js';
import {CHAPTERS} from './story.js';
import {FactoryRun, HOME_SEED} from './factory-run.js';
import {audio, now, kick, bass, chime, zap, buzz} from './audio.js';
import {music, stopMusic, sfx, duck, ambience, setVolume, soundDebug} from './sound.js';

// 角色資料：改名字、貼圖都從這裡開始（角色只有外觀不同）
//   rare：1 普通、2 稀有、3 傳說（抽到的機率 6 : 3 : 1）。一開始只有第一個角色，其他要用齒輪抽
const roster = [
  {name: '赤焰滑手', trait: '衝勁', skin: 'skaterMaleA', pack: 'characters', rare: 1},
  {name: '霓虹滑手', trait: '節奏', skin: 'skaterFemaleA', pack: 'characters', rare: 1},
  {name: '機械先鋒', trait: '精準', skin: 'cyborgFemaleA', pack: 'characters', rare: 2},
  {name: '白衣特務', trait: '冷靜', skin: 'criminalMaleA', pack: 'characters', rare: 2},
  {name: '荒野旅人', trait: '冒險', skin: 'survivorFemaleA', pack: 'survivors', rare: 1},
  {name: '生存專家', trait: '韌性', skin: 'survivorMaleB', pack: 'survivors', rare: 1},
  {name: '迷路殭屍', trait: '搞笑', skin: 'zombieA', pack: 'survivors', rare: 3},
  {name: '午夜怪客', trait: '神秘', skin: 'zombieC', pack: 'survivors', rare: 3},
];
const DRAW_COST = 100, RARE = {1: {name: '普通', color: '#7dd8ff', w: 6}, 2: {name: '稀有', color: '#c86cff', w: 3}, 3: {name: '傳說', color: '#ffbe5c', w: 1}};
const $ = id => document.getElementById(id);
const storage = {get(k, f) { try { return JSON.parse(localStorage.getItem(k)) ?? f; } catch { return f; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} }};
let selected = storage.get('mw-character', 0); if (!Number.isInteger(selected) || selected < 0 || selected >= roster.length) selected = 0;
// 已經抽到的角色（舊存檔：目前選的角色也算已經有了）
const owned = new Set(storage.get('mw-owned', null) ?? [0, selected]); owned.add(0);
if (!owned.has(selected)) selected = 0;
const saveOwned = () => storage.set('mw-owned', [...owned]);
let candidate = selected, view = 'home', wheel = selected, targetWheel = selected, loaded = false;
const secret = {steps: 0, on: false, t: 0, blip: 0, door: null};   // 彩蛋（選角畫面一直往右轉）
const settings = Object.assign({shadows: true, quality: 'auto', music: .6, sfx: .8}, storage.get('mw-settings', {}));
setVolume('music', settings.music); setVolume('sfx', settings.sfx);
// 畫質：auto＝依實際 FPS 自動調整解析度；較弱的裝置（核心少）一開始就用較低的設定
const weak = (navigator.hardwareConcurrency ?? 8) <= 4 || /Mobi|Android/i.test(navigator.userAgent);
const prMax = () => (settings.quality === 'low' ? .85 : settings.quality === 'high' ? Math.min(devicePixelRatio, 2) : Math.min(devicePixelRatio, weak ? 1 : 1.5));

// ---------- 3D 基礎 ----------
const scene = new THREE.Scene();
scene.fog = new THREE.Fog('#171a29', 30, 110); scene.background = new THREE.Color('#171a29');
let renderer;
try { renderer = new THREE.WebGLRenderer({antialias: !weak && settings.quality !== 'low', powerPreference: 'high-performance'}); }
catch (e) { $('loading-text').textContent = '瀏覽器無法啟用 3D（WebGL）。請用 Chrome／Edge 並開啟硬體加速。'; throw e; }
const perf = {pr: prMax(), ema: 1 / 60, t: 0};
renderer.setPixelRatio(perf.pr);
renderer.shadowMap.enabled = settings.shadows; renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace; renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
$('scene').append(renderer.domElement);
const camera = new THREE.PerspectiveCamera(34, 1, .25, 400);   // near 從 .1 調到 .25：深度精度約好 2.5 倍，遠處貼在一起的面比較不會閃
const hemi = new THREE.HemisphereLight(0xc3e6ff, 0x5c5c76, 1.6); scene.add(hemi);
const key = new THREE.DirectionalLight(0xffefd1, 3.4); key.castShadow = true; key.shadow.mapSize.setScalar(weak || settings.quality === 'low' ? 1024 : 2048);
Object.assign(key.shadow.camera, {left: -16, right: 16, top: 16, bottom: -16, far: 60}); key.shadow.bias = -.0005;
scene.add(key, key.target);
const rim = new THREE.DirectionalLight(0xffa95c, 1.2); rim.position.set(8, 3, -6); scene.add(rim);
const gameWorld = new THREE.Group(); scene.add(gameWorld);
const warm = new THREE.PointLight(0xffb36b, 0, 14, 1.6); warm.position.set(5.5, 3.4, -.5); scene.add(warm); // 主頁時打在主角身上的暖光
const STAGE = new THREE.Vector3(600, 0, 0); // 選角舞台（離遊戲場景很遠，互不可見）

const fbx = new FBXLoader(), gltf = new GLTFLoader(), textures = new THREE.TextureLoader();
const characters = [], mixers = [], actions = [];
const runner = new FactoryRun(gameWorld, gltf);

async function load() {
  try {
    const base = await fbx.loadAsync('assets/characters/Model/characterMedium.fbx');
    const [idle, run, jump] = await Promise.all(['idle', 'run', 'jump'].map(n => fbx.loadAsync(`assets/characters/Animations/${n}.fbx`)));
    const clipOf = (src, k) => src.animations.find(a => a.name.toLowerCase().endsWith('|' + k));
    const rawHeight = new THREE.Box3().setFromObject(base).getSize(new THREE.Vector3()).y;
    for (let i = 0; i < roster.length; i++) {
      const r = roster[i], root = new THREE.Group(), model = clone(base);
      const tex = await textures.loadAsync(`assets/${r.pack}/Skins/${r.skin}.png`); tex.colorSpace = THREE.SRGBColorSpace; tex.magFilter = THREE.NearestFilter;
      model.traverse(n => { if (n.isMesh) { n.material = new THREE.MeshStandardMaterial({map: tex, roughness: .88}); n.castShadow = true; n.receiveShadow = true; } });
      model.scale.setScalar(2.65 / rawHeight);
      root.add(model); scene.add(root); root.visible = false; characters.push({root, model});
      const mixer = new THREE.AnimationMixer(model); mixers.push(mixer); const states = {};
      for (const [k, src] of [['idle', idle], ['run', run], ['jump', jump]]) {
        const clip = src.animations.find(a => a.name.toLowerCase().endsWith('|' + k));
        if (clip) { states[k] = mixer.clipAction(clip); if (k === 'jump') { states[k].setLoop(THREE.LoopOnce); states[k].clampWhenFinished = true; } }
      }
      states.idle?.play(); actions.push(states);
      $('loading-text').textContent = `正在準備角色 ${i + 1} / ${roster.length}…`;
    }
    $('loading-text').textContent = '正在搭建工廠…';
    await runner.init();
    runner.buildSelectStage(STAGE);
    // 一起逃命的工人：用其他角色的外觀，戴上黃色安全帽
    const hatMat = new THREE.MeshStandardMaterial({color: 0xffc21a, roughness: .45});
    const pool = [];
    for (let i = 0; i < 9; i++) {
      const model = clone(characters[(i * 3 + 1) % roster.length].model), root = new THREE.Group();
      root.add(model); scene.add(root); root.visible = false;
      model.traverse(o => { if (o.isMesh) o.castShadow = true; });
      let head = null; model.traverse(o => { if (!head && o.isBone && /head/i.test(o.name)) head = o; });
      if (head) {
        // 依頭部實際高度擺放（Q 版大頭，頭骨在脖子附近）
        root.updateMatrixWorld(true); let top = 0;
        model.traverse(o => { if (o.isSkinnedMesh) { o.computeBoundingBox(); top = Math.max(top, o.boundingBox.clone().applyMatrix4(o.matrixWorld).max.y); } });
        const dome = new THREE.Mesh(new THREE.SphereGeometry(.53, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2), hatMat);
        dome.scale.y = .8;
        const brim = new THREE.Mesh(new THREE.CylinderGeometry(.6, .62, .035, 24), hatMat); brim.position.set(0, .01, .07);
        const ridge = new THREE.Mesh(new THREE.BoxGeometry(.1, .05, .78), hatMat); ridge.position.y = .41;
        const hat = new THREE.Group(); hat.add(dome, brim, ridge);
        for (const m of [dome, brim, ridge]) m.castShadow = true;
        head.add(hat);
        const hp = new THREE.Vector3(), ws = new THREE.Vector3(); head.getWorldPosition(hp); head.getWorldScale(ws);
        hat.scale.setScalar(1 / ws.x);
        hat.position.set(0, (top - .4 - hp.y) / ws.y, .02 / ws.z);
      }
      const mixer = new THREE.AnimationMixer(model), act = {};
      for (const [k, src] of [['run', run], ['idle', idle], ['jump', jump]]) { const c = clipOf(src, k); if (c) act[k] = mixer.clipAction(c); }
      pool.push({root, model, mixer, act});
    }
    runner.setNpcPool(pool);
    loaded = true; updateLabels(); setView('home');
    runner.prewarm(renderer, camera, characters[selected]);   // 先把之後才會出現的特效編譯好，避免第一次出現時卡一下
    $('loading').style.opacity = 0; setTimeout(() => $('loading').hidden = true, 500);
  } catch (e) {
    console.error(e);
    $('loading-text').textContent = '素材載入失敗。請透過本機伺服器開啟，並確認 assets 與 vendor 資料夾完整。';
  }
}

// ---------- 畫面 ----------
// 模式：教學 / 一般 / 無盡（各自的最佳紀錄分開存）
let gameMode = storage.get('mw-mode', 'normal');
const bestKey = m => (m === 'normal' ? 'mw-best' : `mw-best-${m}`);
function applyMode(m, rebuild = true) {
  gameMode = m; storage.set('mw-mode', m); setMode(m);
  if (rebuild && loaded && runner.mode === 'home') runner.reset(undefined, 'home');
  showBest();
}
function showBest() {
  const b = storage.get(bestKey(gameMode), {distance: 0, wins: 0});
  const w = storage.get('mw-gears', {total: 0, history: []});
  const e = storage.get(bestKey('endless'), {distance: 0}), st = storage.get('mw-story', {});
  const stars = Object.values(st).reduce((a, c) => a + (c.stars ?? []).filter(Boolean).length, 0);
  $('best').innerHTML = [stars ? `★ <b>${stars}</b>` : '', e.distance ? `無盡 <b>${e.distance}</b> m` : ''].filter(Boolean).join(' · ');
  $('wallet').innerHTML = `<i></i><b>${w.total}</b><small>齒輪</small>`;
  { const nx = CHAPTERS.find(c => c.ready && !st[c.id]?.cleared); $('story-next').textContent = nx ? `下一章：第 ${nx.id} 章 · ${nx.place}` : '全部章節完成！'; }
  const badge = $('to-gacha').querySelector('.badge'), can = owned.size < roster.length && w.total >= DRAW_COST;   // 主頁的「選擇角色」：齒輪夠抽了就提醒一下
  if (can && !badge) $('to-gacha').insertAdjacentHTML('beforeend', '<span class="badge">可以抽了！</span>'); else if (!can) badge?.remove();
}
function updateLabels() {
  showBest();
  $('home-name').textContent = roster[selected].name;
  const r = roster[candidate], have = owned.has(candidate), w = storage.get('mw-gears', {total: 0}).total, left = roster.length - owned.size;
  $('character-name').textContent = have ? r.name : '？？？'; $('character-trait').innerHTML = have ? `${r.trait}<span class="locked-tag" style="color:${RARE[r.rare].color}">${RARE[r.rare].name}</span>` : '還沒抽到：用齒輪抽角色就有機會得到';
  $('character-index').textContent = `${String(candidate + 1).padStart(2, '0')} / 08 · 已有 ${owned.size}`;
  $('confirm').disabled = !have; $('confirm').textContent = have ? '就決定是你了' : '還沒抽到';
  $('sel-wallet').innerHTML = `<i></i><b>${w}</b><small>齒輪</small>`;
  $('sel-gacha').classList.toggle('ready', left > 0 && w >= DRAW_COST);
  $('sel-gacha').firstChild.textContent = left ? '抽角色' : '全部抽到了';
  for (let i = 0; i < characters.length; i++) lockLook(i);
}
// 畫面上的提示文字（橫幅、章節標題、提示）：離開遊戲畫面或開始新的一局時清掉。
// 不清的話，畫面重新顯示時 CSS 動畫會重播，上一章的文字就會出現在別的章節。
function clearHudText() {
  for (const id of ['banner', 'chapter-title', 'tip', 'power-cap', 'murmur']) { const e = $(id); if (!e) continue; e.classList.remove('show', 'go'); e.textContent = ''; }
}
// ---------- 背景音樂：每一幀依照現在的畫面決定要放哪一首 ----------
const BGM = {normal: 'factory', endless: 'factory', tutorial: 'tutorial', datacenter: 'datacenter', fab: 'fab', port: 'port', core: 'boss', backrooms: 'backrooms'};
let musicLock = false, musicKey = null, duckOn = false, heartT = 0, gearCombo = 0, gearLast = -9;
function musicDirector(dt) {
  if (view !== 'game' || (!dead && playing)) musicLock = false;
  if (musicLock) { musicKey = 'lock'; ambience(null); return; }   // 過關／被追上的音樂正在放
  let m = null, rate = 1;
  if (view === 'gacha') m = 'gacha';
  else if (view !== 'game') m = 'home';
  else {
    m = BGM[gameMode] ?? 'factory';
    if (gameMode === 'core') {   // 魔王：每少一條命音樂快一點；最後的光束對決改用節拍器音樂（和判定同步）
      const B = runner.boss;
      if (B?.state === 'finisher' || runner.mode === 'outro' || runner.mode === 'won') m = null; else rate = [1, 1.03, 1.06][B?.life ?? 0] ?? 1;
    }
  }
  const key = m && m + '@' + rate;
  if (key !== musicKey) { musicKey = key; if (m) music(m, {rate}); else stopMusic(1.2); }
  ambience(view === 'game' && gameMode === 'port' && !dead ? 'rain' : null, .35);
  const d = view === 'game' && (paused || SYNC.active || !$('lesson').hidden);
  if (d !== duckOn) { duckOn = d; duck(d); }
  // 追兵快追上了：心跳聲越來越快
  if (view === 'game' && playing && runner.mode === 'run' && runner.gap < 7 && !['core', 'tutorial'].includes(gameMode)) {
    heartT -= dt; if (heartT <= 0) { sfx('heart', {vol: Math.min(1, 1 - runner.gap * .09), gap: 0}); heartT = .42 + Math.max(0, runner.gap) * .07; }
  } else heartT = 0;
}
// 按鈕的聲音
document.addEventListener('click', e => { const b = e.target.closest('button'); if (!b || b.disabled) return; sfx(b.classList.contains('back') || /back|home|no|cancel/.test(b.id) ? 'back' : 'click', {vol: .5, gap: .03}); }, true);
function setView(next) {
  if (next !== view) { clearHudText(); resetSecret(); }
  const prev = view; view = next; document.body.dataset.view = next;
  if (next === 'gacha') { if (prev !== 'gacha') gacha.from = prev; gacha.show = gacha.anim?.pick ?? candidate; gachaStage(); }
  ['home', 'selection', 'game', 'chapters', 'gacha'].forEach(n => $(n).hidden = n !== next);
  if (next === 'gacha') { $('gacha-result').hidden = !gacha.anim?.done; $('gacha-train').hidden = true; $('gacha-use').hidden = !gacha.anim?.done; gachaUi(); }
  if (next === 'chapters') renderChapters();
  if (next === 'selection') { candidate = selected; wheel = targetWheel = selected; updateLabels(); }
  if (next === 'home') { playing = false; dead = false; if (loaded) hideSync(); if (MODE !== 'normal' || runner.mode !== 'home' || runner.seed !== HOME_SEED || runner.time > 600) { setMode('normal'); runner.reset(HOME_SEED, 'home'); } lane = runner.startLane; px = lane * LANE; runner.camRoll = 0; camRoll = 0; window.mouthWarrior.debug.cam = null; document.body.dataset.chapter = ''; playAnim('idle'); snapCamera(); }   // 主頁一定回到工廠起點的鏡頭（不會留在上一關的場景裡）
  characters.forEach(c => { c.root.scale.setScalar(1); runner.clearPose(c); });
  resize();
}
function rotate(step) {
  if (view !== 'selection' || secret.on) return;
  targetWheel += step; candidate = ((Math.round(targetWheel) % 8) + 8) % 8; updateLabels(); sfx('select', {vol: .5, gap: .03});
  // 彩蛋：一直往右轉，轉了兩圈畫面會閃一下雜訊，轉滿三圈……
  secret.steps = Math.max(0, secret.steps + step);
  if (secret.steps === 16) secret.blip = .18;
  if (secret.steps >= 24) triggerSecret();
}
$('choose').onclick = () => setView('selection');
$('selection-back').onclick = () => setView('home');
$('prev').onclick = () => rotate(-1); $('next').onclick = () => rotate(1);
$('confirm').onclick = () => { if (!owned.has(candidate)) return; selected = candidate; storage.set('mw-character', selected); setView('home'); };
const holoMat = new THREE.MeshBasicMaterial({color: 0x5ff2ff, transparent: true, opacity: .5, blending: THREE.AdditiveBlending, depthWrite: false});
function holoLook(c, on) {
  if (!c || !!c.holo === on) return; c.holo = on;
  c.model.traverse(n => { if (n.isMesh) { if (on) { n.userData.holoPrev = n.material; n.material = holoMat; } else if (n.userData.holoPrev) { n.material = n.userData.holoPrev; n.userData.holoPrev = null; } } });
}
// 還沒抽到的角色在選角畫面是一個黑色剪影
const lockMat = new THREE.MeshStandardMaterial({color: 0x07080f, roughness: 1, emissive: 0x141a30, emissiveIntensity: .6});
function lockLook(i) {
  const c = characters[i]; if (!c) return; const have = owned.has(i) && !c.forceLock;
  if (c.locked === !have) return; c.locked = !have;
  c.model.traverse(n => { if (n.isMesh) { n.userData.mat ??= n.material; n.material = have ? n.userData.mat : lockMat; } });
}
// ---------- 抽卡機 ----------
// 100 個齒輪抽一次，一定是還沒有的角色（普通 : 稀有 : 傳說 = 6 : 3 : 1）。結果一開始就決定了，畫面上用「敲蛋」慢慢揭曉：
//   資料蛋要敲三下（點畫面／空白鍵／任何嘴型動作）。第 2 下如果是稀有以上就變紫，第 3 下如果是傳說就變金；
//   沒有更稀有的時候，有時候也會閃一下下一個顏色再暗回去（讓每一下都值得期待）。
const GACHA = new THREE.Vector3(900, 0, 0), TIER = [0x7dd8ff, 0xc86cff, 0xffbe5c], TIER_CSS = ['#7dd8ff', '#c86cff', '#ffbe5c'];
const gacha = {show: 0, anim: null, stage: null, newest: -1, camShake: 0, camZoom: 0};
$('sel-gacha').onclick = () => setView('gacha');
$('to-gacha').onclick = () => setView('gacha');
$('gacha-back').onclick = () => { if (gacha.anim && !gacha.anim.done) return; setView(gacha.from === 'selection' ? 'selection' : 'home'); };
function gachaLeft() { return roster.map((_, i) => i).filter(i => !owned.has(i)); }
function gachaUi() {
  const w = storage.get('mw-gears', {total: 0}).total, busy = gacha.anim && !gacha.anim.done, left = roster.map((_, i) => i).filter(i => !owned.has(i) || (busy && i === gacha.anim.pick));
  $('gacha-wallet').innerHTML = `<i></i><b>${w}</b><small>齒輪</small>`;
  $('gacha-col').innerHTML = roster.map((r, i) => { const have = owned.has(i) && !(busy && i === gacha.anim.pick);; return `<div class="${have ? 'have' : 'no'}${i === gacha.newest ? ' newest' : ''}" style="--rc:${RARE[r.rare].color}">${have ? r.name : '？？？'}<small style="color:${have ? RARE[r.rare].color : ''}">${have ? '★'.repeat(r.rare) + ' ' + RARE[r.rare].name : '還沒抽到'}</small></div>`; }).join('');
  const tw = left.reduce((a, i) => a + RARE[roster[i].rare].w, 0), pr = k => tw ? Math.round(left.filter(i => roster[i].rare === k).reduce((a, i) => a + RARE[k].w, 0) / tw * 100) : 0;
  $('gacha-odds').innerHTML = left.length ? `已收集 <b>${owned.size}</b> / 8　·　這一抽的機率<br><b style="color:${RARE[1].color}">普通 ${pr(1)}%</b>　<b style="color:${RARE[2].color}">稀有 ${pr(2)}%</b>　<b style="color:${RARE[3].color}">傳說 ${pr(3)}%</b>` : '八個角色全部收集完成！';
  $('gacha-draw').disabled = busy || !left.length; $('gacha-draw').firstChild.textContent = left.length ? (gacha.anim?.done ? '再抽一次' : '抽一次') : '全部抽到了';
  $('gacha-draw').hidden = busy; $('gacha-skip').hidden = !busy; $('gacha-back').style.opacity = busy ? .3 : 1;
}
function gachaStage() {
  if (gacha.stage) return gacha.stage;
  const g = new THREE.Group(); g.position.copy(GACHA); scene.add(g);
  const add = o => new THREE.MeshBasicMaterial({transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, ...o});
  const bg = (() => { const c = document.createElement('canvas'); c.width = 64; c.height = 256; const x = c.getContext('2d'), gr = x.createLinearGradient(0, 0, 0, 256); gr.addColorStop(0, '#05060f'); gr.addColorStop(.7, '#121634'); gr.addColorStop(1, '#1c1440'); x.fillStyle = gr; x.fillRect(0, 0, 64, 256); x.strokeStyle = 'rgba(120,140,255,.18)'; for (let y = 0; y < 256; y += 16) { x.beginPath(); x.moveTo(0, y); x.lineTo(64, y); x.stroke(); } x.beginPath(); x.moveTo(0, 0); x.lineTo(0, 256); x.stroke(); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = THREE.RepeatWrapping; t.repeat.set(24, 1); return t; })();
  const room = new THREE.Mesh(new THREE.CylinderGeometry(16, 16, 14, 48, 1, true), new THREE.MeshBasicMaterial({map: bg, side: THREE.BackSide, fog: false})); room.position.y = 6; g.add(room);
  const floor = new THREE.Mesh(new THREE.CircleGeometry(16, 64).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({color: 0x0c0f22, roughness: .35, metalness: .6})); g.add(floor);
  const rings = [2.2, 3.4, 4.8, 6.6].map((r, i) => { const m = new THREE.Mesh(new THREE.RingGeometry(r - .05, r, 72).rotateX(-Math.PI / 2), add({color: TIER[0], opacity: .5 - i * .08})); m.position.y = .02 + i * .002; g.add(m); return m; });
  const ped = new THREE.Mesh(new THREE.CylinderGeometry(1.35, 1.5, .4, 40), new THREE.MeshStandardMaterial({color: 0x2a2f48, roughness: .3, metalness: .8})); ped.position.y = .2; g.add(ped);
  const pedRing = new THREE.Mesh(new THREE.TorusGeometry(1.36, .05, 8, 60).rotateX(Math.PI / 2), add({color: TIER[0], opacity: .9})); pedRing.position.y = .4; g.add(pedRing);
  const pod = new THREE.Group(); g.add(pod);
  const glass = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.1, 3.0, 40, 1, true), new THREE.MeshStandardMaterial({color: 0xcfe0ff, transparent: true, opacity: .16, roughness: .05, metalness: .2, side: THREE.DoubleSide, depthWrite: false})); glass.position.y = 1.9; pod.add(glass);
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 1.2, .3, 40), new THREE.MeshStandardMaterial({color: 0x2a2f48, roughness: .3, metalness: .8})); cap.position.y = 3.5; pod.add(cap);
  for (let i = 0; i < 4; i++) { const a = i / 4 * Math.PI * 2 + Math.PI / 4, b = new THREE.Mesh(new THREE.BoxGeometry(.08, 3.1, .08), new THREE.MeshStandardMaterial({color: 0x9aa4c8, metalness: .8, roughness: .3})); b.position.set(Math.cos(a) * 1.12, 1.9, Math.sin(a) * 1.12); pod.add(b); }
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(.95, 1.05, 14, 32, 1, true), add({color: TIER[0], opacity: .08, side: THREE.DoubleSide})); beam.position.y = 7; g.add(beam);
  const N = 220, pp = new Float32Array(N * 3), parts = Array.from({length: N}, () => ({a: Math.random() * 6.28, r: 1.4 + Math.random() * 3.2, y: Math.random() * 6, v: .4 + Math.random()}));
  const pg = new THREE.BufferGeometry(); pg.setAttribute('position', new THREE.BufferAttribute(pp, 3));
  const pts = new THREE.Points(pg, new THREE.PointsMaterial({color: TIER[0], size: .09, transparent: true, opacity: .85, blending: THREE.AdditiveBlending, depthWrite: false})); g.add(pts);
  const light = new THREE.PointLight(TIER[0], 6, 12, 1.6); light.position.set(0, 2.6, 1.8); g.add(light);
  // 資料蛋（要敲三下）：發光的多面體，敲一下多一層裂痕；裂開時噴出碎片
  const eggM = new THREE.MeshStandardMaterial({color: 0x10142a, emissive: TIER[0], emissiveIntensity: .6, roughness: .2, metalness: .5, flatShading: true});
  const egg = new THREE.Group(); egg.visible = false; g.add(egg);
  const eggCore = new THREE.Mesh(new THREE.IcosahedronGeometry(.85, 1), eggM); eggCore.scale.set(1, 1.28, 1); egg.add(eggCore);
  const cracks = [0, 1, 2].map(i => { const l = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.IcosahedronGeometry(.87 + i * .01, 1 + (i > 1 ? 1 : 0))), new THREE.LineBasicMaterial({color: 0xffffff, transparent: true, opacity: 0})); l.scale.set(1, 1.28, 1); l.rotation.set(i, i * 2, 0); egg.add(l); return l; });
  const eggGlow = new THREE.Sprite(new THREE.SpriteMaterial({map: gachaGlowTex(), color: TIER[0], transparent: true, blending: THREE.AdditiveBlending, depthWrite: false})); eggGlow.scale.setScalar(4); egg.add(eggGlow);
  const shardG = new THREE.TetrahedronGeometry(.18), shards = Array.from({length: 46}, () => { const m = new THREE.Mesh(shardG, eggM); m.visible = false; g.add(m); return {m, v: new THREE.Vector3(), r: new THREE.Vector3()}; });
  // 背後的放射光（升級時變大、變色）
  const rayTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 256; const x = c.getContext('2d'); x.translate(128, 128); for (let i = 0; i < 18; i++) { x.rotate(Math.PI * 2 / 18); const gr = x.createLinearGradient(0, 0, 0, -128); gr.addColorStop(0, 'rgba(255,255,255,.9)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = gr; x.beginPath(); x.moveTo(-6, 0); x.lineTo(6, 0); x.lineTo(16, -128); x.lineTo(-16, -128); x.fill(); } return new THREE.CanvasTexture(c); })();
  const rays = new THREE.Mesh(new THREE.PlaneGeometry(16, 16), new THREE.MeshBasicMaterial({map: rayTex, color: TIER[0], transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, fog: false})); rays.position.set(0, 2.2, -2.5); g.add(rays);
  // 傳說：金色紙片從天上掉下來
  const CN = 160, cp = new Float32Array(CN * 3), cg = new THREE.BufferGeometry(); cg.setAttribute('position', new THREE.BufferAttribute(cp, 3));
  const confetti = new THREE.Points(cg, new THREE.PointsMaterial({color: 0xffd27a, size: .14, transparent: true, opacity: .95, depthWrite: false})); confetti.visible = false; g.add(confetti);
  const cl = Array.from({length: CN}, () => ({p: new THREE.Vector3(), v: 0}));
  return gacha.stage = {g, rings, pedRing, pod, glass, beam, parts, pp, pg, pts, light, tier: 0, glow: 0, egg, eggCore, eggM, cracks, eggGlow, shards, rays, confetti, cp, cg, cl, shake: 0, zoom: 0};
}
function gachaGlowTex() { if (gacha.gt) return gacha.gt; const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'), gr = x.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(.35, 'rgba(255,255,255,.45)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = gr; x.fillRect(0, 0, 64, 64); return gacha.gt = new THREE.CanvasTexture(c); }
function gachaSetTier(k) {
  const S = gachaStage(); S.tier = k; const c = TIER[k];
  for (const r of S.rings) r.material.color.setHex(c); S.pedRing.material.color.setHex(c); S.beam.material.color.setHex(c); S.pts.material.color.setHex(c); S.light.color.setHex(c); S.eggM.emissive.setHex(c); S.eggGlow.material.color.setHex(c); S.rays.material.color.setHex(c);
  document.getElementById('gacha').style.setProperty('--tc', TIER_CSS[k]);
  $('gacha-train').style.setProperty('--tc', TIER_CSS[k]); $('gacha-result').style.setProperty('--rc', TIER_CSS[k]);
}
function gachaStart() {
  const w = storage.get('mw-gears', {total: 0, history: []}), left = gachaLeft();
  if (!left.length) return toast('八個角色全部抽到了！');
  if (w.total < DRAW_COST) return toast(`齒輪不夠：還差 ${DRAW_COST - w.total} 個（跑關卡撿齒輪）`);
  let x = Math.random() * left.reduce((a, i) => a + RARE[roster[i].rare].w, 0), pick = left[0];
  for (const i of left) { x -= RARE[roster[i].rare].w; if (x <= 0) { pick = i; break; } }
  const force = window.mouthWarrior?.debug?.gachaForce; if (force) pick = left.find(i => roster[i].rare === force) ?? pick;   // 測試用
  w.total -= DRAW_COST; storage.set('mw-gears', w); owned.add(pick); saveOwned();
  const rare = roster[pick].rare;
  // 敲三下：第 2 下決定會不會變「稀有」、第 3 下決定會不會變「傳說」。不會升級時有時候也會閃一下（假動作）
  const fake2 = rare === 1 && Math.random() < .45, fake3 = rare === 2 && Math.random() < .45;
  characters[pick].forceLock = true; lockLook(pick); gacha.show = -1; gacha.newest = -1;
  gacha.anim = {t: 0, pick, rare, fake2, fake3, taps: 0, tapT: -9, idle: 0, phase: 'drop', done: false, tier: 0};
  const S = gachaStage(); gachaSetTier(0); S.egg.visible = true; S.egg.position.set(0, 9, 0); S.cracks.forEach(c => { c.material.opacity = 0; }); S.rays.material.opacity = 0; S.confetti.visible = false; S.zoom = 0;
  $('gacha-result').hidden = true; $('gacha-use').hidden = true; $('gacha-train').hidden = false; gachaTapUi(); gachaUi();
  const A = audio(); if (A) { kick(now()); bass(now(), 55, .8); }
}
function gachaTapUi() {
  const G = gacha.anim; if (!G) return;
  $('gt-label').textContent = G.phase === 'drop' ? '……' : G.phase === 'tap' ? ['敲開它！', '再敲一下！', '最後一下！'][G.taps] ?? '' : '';
  $('gt-dots').innerHTML = [0, 1, 2].map(i => `<i class="${i < G.taps ? 'on' : ''}"></i>`).join('');
}
function gachaSlam(text, k) {
  const el = $('gacha-slam'); el.textContent = text; el.style.setProperty('--sc', TIER_CSS[k]); el.classList.remove('on'); void el.offsetWidth; el.classList.add('on');
  const f = $('gacha-flash'); f.style.background = k ? TIER_CSS[k] : '#fff'; f.classList.remove('on'); void f.offsetWidth; f.classList.add('on');
  $('gacha').classList.remove('shake'); void $('gacha').offsetWidth; $('gacha').classList.add('shake');
}
// 敲一下（點畫面、空白鍵、或嘴型的任何動作都可以）
function gachaTap() {
  const G = gacha.anim, S = gachaStage(); if (!G || G.done || G.phase !== 'tap' || G.t - G.tapT < .45) return;
  G.taps++; G.tapT = G.t; G.idle = 0; S.shake = .5 + .25 * G.taps; S.zoom = G.taps / 3; S.glow = .8;
  S.cracks[G.taps - 1].material.opacity = .95;
  const A = audio(), p = S.egg.position.clone().add(GACHA);
  if (A) { kick(now(), .8 + G.taps * .3); chime(now(), [392, 523, 659][G.taps - 1], .8); }
  if (G.taps === 2) {
    if (G.rare >= 2) { G.tier = 1; gachaSetTier(1); gachaSlam('稀有！', 1); S.glow = 1.6; if (A) { zap(now(), 1); [523, 659, 784].forEach((f, k) => chime(now() + .05 + k * .07, f, 1)); } }
    else if (G.fake2) { G.flicker = {k: 1, t: 0}; if (A) zap(now(), .4); }
  }
  if (G.taps === 3) {
    if (G.rare >= 3) { G.tier = 2; gachaSetTier(2); gachaSlam('傳說！！', 2); S.glow = 2.4; S.shake = 1.4; S.confetti.visible = true; S.cl.forEach(c => { c.p.set((Math.random() - .5) * 12, 6 + Math.random() * 8, (Math.random() - .5) * 6); c.v = 1 + Math.random() * 2; }); if (A) { kick(now(), 1.6); kick(now() + .18, 1.4); zap(now(), 1.4); [523, 659, 784, 1047, 1319].forEach((f, k) => chime(now() + .1 + k * .08, f, 1)); } }
    else if (G.fake3) { G.flicker = {k: 2, t: 0}; if (A) zap(now(), .5); }
    G.phase = 'break'; G.breakT = G.t + (G.rare >= 3 ? 1.4 : G.rare === 2 ? .9 : .6);
  }
  gachaTapUi();
}
$('gacha-draw').onclick = gachaStart;
$('gacha-skip').onclick = () => { const G = gacha.anim; if (!G || G.done) return; if (G.phase === 'drop') { G.phase = 'tap'; } while (G.phase === 'tap') { G.tapT = -9; gachaTap(); } G.breakT = Math.min(G.breakT, G.t + .3); };
addEventListener('pointerdown', e => { if (view !== 'gacha' || e.target.closest('button') || !gacha.anim || gacha.anim.done) return; gachaTap(); });
addEventListener('keydown', e => { if (view === 'gacha' && gacha.anim && !gacha.anim.done && (e.code === 'Space' || e.code === 'Enter' || e.code.startsWith('Arrow'))) { e.preventDefault(); gachaTap(); } });
$('gacha-use').onclick = () => { const G = gacha.anim; if (!G) return; selected = candidate = G.pick; storage.set('mw-character', selected); setView('home'); };
const ease01 = k => { k = Math.min(1, Math.max(0, k)); return k * k * (3 - 2 * k); }, clamp01 = k => Math.min(1, Math.max(0, k));
function gachaTick(dt) {
  const S = gachaStage(), G = gacha.anim, t0 = runner.time ?? 0;
  S.rings.forEach((r, i) => { r.rotation.y += dt * (i % 2 ? -.3 : .4) * (1 + (G && !G.done ? 3 + S.tier * 2 : 0)); });
  const busy = G && !G.done, speed = busy ? 2.2 + S.tier * 2 : .6;
  for (let i = 0; i < S.parts.length; i++) { const p = S.parts[i]; p.a += dt * p.v * speed * .6; p.y += dt * p.v * speed; if (p.y > 7) { p.y = 0; p.r = (busy ? 1.2 : 1.6) + Math.random() * 3; } const r = busy ? p.r * (1 - .25 * Math.sin(p.y)) : p.r; S.pp.set([Math.cos(p.a) * r, p.y, Math.sin(p.a) * r], i * 3); }
  S.pg.attributes.position.needsUpdate = true;
  S.glow = Math.max(0, S.glow - dt * 1.5); S.shake = Math.max(0, S.shake - dt * 1.8);
  S.beam.material.opacity = .06 + (busy ? .1 + .1 * S.tier : 0) + S.glow * .3; S.light.intensity = 5 + (busy ? 6 + S.tier * 8 : 0) + S.glow * 25;
  S.glass.material.opacity = G?.revealed ? Math.max(0, S.glass.material.opacity - dt * .6) : .16;
  S.rays.rotation.z += dt * (.2 + S.tier * .4); S.rays.material.opacity += (((busy || G?.revealed) && S.tier > 0 ? .25 + .2 * S.tier : busy ? .08 : 0) + S.glow * .15 - S.rays.material.opacity) * Math.min(1, dt * 4); S.rays.scale.setScalar(1 + S.tier * .35 + S.glow * .2);
  // 碎片、紙片
  for (const sh of S.shards) if (sh.m.visible) { sh.v.y -= dt * 9; sh.m.position.addScaledVector(sh.v, dt); sh.m.rotation.x += sh.r.x * dt; sh.m.rotation.y += sh.r.y * dt; if (sh.m.position.y < .1) sh.m.visible = false; }
  if (S.confetti.visible) { S.cl.forEach((c, i) => { c.p.y -= dt * c.v; c.p.x += Math.sin(t0 * 3 + i) * dt * .6; if (c.p.y < 0) c.p.y = 12; S.cp.set([c.p.x, c.p.y, c.p.z], i * 3); }); S.cg.attributes.position.needsUpdate = true; }
  gacha.camShake = S.shake; gacha.camZoom = S.zoom;
  if (!busy) return;
  G.t += dt; const A = audio(), E = S.egg;
  if (G.phase === 'drop') { const k = ease01(G.t / .9); E.position.y = 9 - (9 - 1.9) * k; if (G.t > .9) { G.phase = 'tap'; S.shake = .4; if (A) kick(now(), 1); gachaTapUi(); } }
  if (G.phase === 'tap' || G.phase === 'break') {
    const k = G.taps, wob = Math.sin(G.t * (10 + k * 8)) * (.04 + k * .03);
    E.position.set(wob * 2, 1.9 + Math.sin(G.t * 2) * .06, 0); E.rotation.set(wob, G.t * (.6 + k * .8), wob * .7); E.scale.setScalar(1 + .06 * Math.sin(G.t * 9) + (G.t - G.tapT < .15 ? .12 : 0));
    S.eggGlow.scale.setScalar(3.4 + k * .8 + S.glow * 2);
    if (G.phase === 'tap') { G.idle += dt; if (G.idle > 3) { G.idle = 0; G.tapT = -9; gachaTap(); } }   // 一直不敲：3 秒後自己敲一下
  }
  // 假動作：閃成下一個顏色，又暗回來
  if (G.flicker) { G.flicker.t += dt; const on = G.flicker.t < .5 && Math.sin(G.flicker.t * 40) > 0; S.eggM.emissive.setHex(on ? TIER[G.flicker.k] : TIER[G.tier]); if (G.flicker.t > .5) { G.flicker = null; gachaSetTier(G.tier); $('gt-label').textContent = '……差一點點！'; } }
  if (G.phase === 'break' && G.t >= G.breakT && !G.done) {
    G.done = true; G.revealed = true; S.glow = 2; S.shake = 1;
    E.visible = false; S.shards.forEach(sh => { sh.m.visible = true; sh.m.position.set(0, 1.9, 0).add(new THREE.Vector3((Math.random() - .5) * .8, (Math.random() - .5) * 1, (Math.random() - .5) * .8)); sh.v.set((Math.random() - .5) * 9, 2 + Math.random() * 7, (Math.random() - .3) * 8); sh.r.set(Math.random() * 12, Math.random() * 12, 0); });
    gacha.show = G.pick; characters[G.pick].forceLock = false; lockLook(G.pick); characters[G.pick].flash = 1; gacha.newest = G.pick; candidate = G.pick;
    const r = roster[G.pick]; gachaSetTier(r.rare - 1);
    $('gacha-flash').style.background = '#fff'; $('gacha-flash').classList.remove('on'); void $('gacha-flash').offsetWidth; $('gacha-flash').classList.add('on');
    $('gr-stars').innerHTML = Array.from({length: r.rare}, (_, k) => `<span style="animation-delay:${.35 + k * .28}s">★</span>`).join('');
    $('gr-name').textContent = r.name; $('gr-rar').textContent = `${RARE[r.rare].name} · ${r.trait}`;
    $('gacha-result').hidden = false; $('gacha-train').hidden = true; $('gacha-use').hidden = false;
    if (A) { kick(now(), 1.4); zap(now(), .8); [392, 523, 659, 784].forEach((f, k) => chime(now() + .1 + k * .1, f * (r.rare === 3 ? 1.5 : 1), 1)); for (let k = 0; k < r.rare; k++) chime(now() + .35 + k * .28, 1046 + k * 200, .9); }
    gachaUi();
  }
}

let toastTimer;
function toast(msg) { $('toast').textContent = msg; $('toast').classList.add('show'); clearTimeout(toastTimer); toastTimer = setTimeout(() => $('toast').classList.remove('show'), 1800); }
function murmur(text) { const m = $('murmur'); m.textContent = text; m.classList.add('show'); clearTimeout(m._h); m._h = setTimeout(() => m.classList.remove('show'), 3400); }
function banner(text) { const b = $('banner'); b.textContent = text; b.classList.remove('show'); void b.offsetWidth; b.classList.add('show'); }

function showHelp() {
  if (view === 'game' && playing) pause();
  $('dialog-content').innerHTML = `<h2>怎麼玩</h2><div class="controls"><div><b>←</b>嘴往左</div><div><b>○</b>張嘴跳</div><div><b>→</b>嘴往右</div></div>
  <p><b>教學</b>：一步步教你每一種障礙，不會輸。<b>故事</b>：第 1～4 章每章約 1500 公尺，身後一直有東西追你（崩塌、起火的機櫃、封鎖門、大浪），右上角的長條空了就輸；第 5 章是魔王戰。<b>無盡</b>：沒有終點、越跑越難，看你能跑多遠。</p>
  <p><b>看懂危險</b>：高的東西換道、矮的跳過去。地上出現紅框或影子＝上面會掉東西；紅色斜線＝旁邊的東西要倒下來；頭上出現紅色「！」＝有人衝過來。第 1 章的傳送帶：綠色加速、紅色減速；中途掉進落料口時，對準亮綠燈的管子。</p>
  <p>收集發光的字母 token <b>M L P O W E R</b>（每種一個）就會進入「神經同步」預訓練：在時間內照順序做完一串動作（有 3 次失誤機會）。收斂後穿上<b>神經網路裝甲</b>微調：飛行無敵；撞到的障礙被 <b>Dropout</b>；用 <b>Attention</b> 把前方的齒輪拉過來；速度跟著 <b>AdamW 的 warmup + cosine</b> 學習率排程變化；偵測頭會框出畫面上的物件。</p>
  <p>鍵盤：← → / A D 換道，Space / ↑ / W 跳躍，Esc 暫停。</p>`;
  $('dialog').showModal();
}
$('help').onclick = showHelp;
const MODE_NAME = {normal: '第 1 章', datacenter: '第 2 章', fab: '第 3 章', port: '第 4 章', core: '第 5 章', endless: '無盡', tutorial: '教學', backrooms: '後室'};
$('wallet').onclick = () => {
  const w = storage.get('mw-gears', {total: 0, history: []});
  $('dialog-content').innerHTML = `<h2>齒輪紀錄</h2><p>目前共有 <b style="color:var(--orange);font-size:20px">${w.total}</b> 個齒輪。到主頁的「抽角色」，用 ${DRAW_COST} 個齒輪抽一個新角色。</p>` +
    (w.history.length ? `<table class="log">${w.history.map(h => `<tr><td>${h.date.replace('T', ' ')}</td><td>${MODE_NAME[h.mode] ?? ''}</td><td>${h.mode === 'endless' ? '' : h.result === 'won' ? '過關' : '沒過關'}</td><td>${h.mode === 'core' ? '' : h.distance + ' m'}</td><td>+${h.got}</td></tr>`).join('')}</table>` : '<p>還沒有紀錄，跑一趟吧！</p>');
  $('dialog').showModal();
};
// 設定：畫面、遊玩紀錄（可以隨時清空重來）、開發者工具（網址加 ?dev 才會出現）
const DEV = new URLSearchParams(location.search).has('dev');
function recordSummary() {
  const st = storage.get('mw-story', {}), w = storage.get('mw-gears', {total: 0}), e = storage.get(bestKey('endless'), {distance: 0});
  const cleared = Object.values(st).filter(c => c.cleared).length, stars = Object.values(st).reduce((a, c) => a + (c.stars ?? []).filter(Boolean).length, 0);
  return `<div class="rec"><div><b>${cleared}</b><small>章完成 / 5</small></div><div><b>${stars}</b><small>星星 / 15</small></div><div><b>${w.total}</b><small>齒輪</small></div><div><b>${owned.size}</b><small>角色 / 8</small></div><div><b>${e.distance}</b><small>無盡最佳 m</small></div></div>`;
}
function wipe(keys) {   // keys：要清掉的存檔；null＝全部（畫面設定保留）
  const all = []; for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k?.startsWith('mw-') && k !== 'mw-settings') all.push(k); }
  for (const k of keys ?? all) localStorage.removeItem(k);
  location.reload();
}
$('settings').onclick = () => {
  $('dialog-content').innerHTML = `<h2>設定</h2>
    <h3 class="set-h">畫面</h3><label>陰影<input type="checkbox" id="shadows" ${settings.shadows ? 'checked' : ''}></label><label>畫質<select id="quality"><option value="auto">自動（依流暢度調整）</option><option value="high">高畫質</option><option value="low">流暢優先</option></select></label>
    <h3 class="set-h">聲音</h3><label>音樂<input type="range" id="vol-music" min="0" max="1" step=".05" value="${settings.music}"></label><label>音效<input type="range" id="vol-sfx" min="0" max="1" step=".05" value="${settings.sfx}"></label>
    <h3 class="set-h">遊玩紀錄</h3>${recordSummary()}
    <div class="set-row"><button class="btn danger" id="wipe-all">清空所有紀錄，重新開始</button></div>
    <div class="set-confirm" id="wipe-confirm" hidden><p>確定要清空嗎？章節進度、星星、齒輪、抽到的角色、最佳紀錄都會刪掉，回到第一次玩的狀態（畫面設定會保留）。</p><button class="btn danger" id="wipe-yes">確定清空</button><button class="btn" id="wipe-no">取消</button></div>
    ${DEV ? `<h3 class="set-h">開發者工具 <small>（網址有 ?dev 才會出現）</small></h3><div class="set-row dev"><button class="btn" id="dev-gears">＋500 齒輪</button><button class="btn" id="dev-unlock">解鎖全部章節</button><button class="btn" id="dev-chars">重設角色收集</button><button class="btn" id="dev-all-chars">抽到全部角色</button></div>` : ''}`;
  $('quality').value = settings.quality;
  $('shadows').onchange = () => { settings.shadows = $('shadows').checked; renderer.shadowMap.enabled = settings.shadows; scene.traverse(o => { if (o.material) o.material.needsUpdate = true; }); storage.set('mw-settings', settings); };
  $('quality').onchange = () => { settings.quality = $('quality').value; perf.pr = prMax(); renderer.setPixelRatio(perf.pr); resize(); storage.set('mw-settings', settings); };
  $('vol-music').oninput = () => { settings.music = +$('vol-music').value; setVolume('music', settings.music); storage.set('mw-settings', settings); };
  $('vol-sfx').oninput = () => { settings.sfx = +$('vol-sfx').value; setVolume('sfx', settings.sfx); storage.set('mw-settings', settings); sfx('gear', {vol: .6, gap: .15}); };
  $('wipe-all').onclick = () => { $('wipe-confirm').hidden = false; $('wipe-all').hidden = true; };
  $('wipe-no').onclick = () => { $('wipe-confirm').hidden = true; $('wipe-all').hidden = false; };
  $('wipe-yes').onclick = () => wipe(null);
  if (DEV) {
    $('dev-gears').onclick = () => { const w = storage.get('mw-gears', {total: 0, history: []}); w.total += 500; storage.set('mw-gears', w); showBest(); updateLabels(); $('settings').click(); toast('＋500 齒輪'); };
    $('dev-unlock').onclick = () => { const st = storage.get('mw-story', {}); for (const c of CHAPTERS) st[c.id] = {cleared: true, stars: st[c.id]?.stars ?? [true, false, false]}; storage.set('mw-story', st); showBest(); $('settings').click(); toast('全部章節已解鎖'); };
    $('dev-chars').onclick = () => wipe(['mw-owned', 'mw-character']);
    $('dev-all-chars').onclick = () => { storage.set('mw-owned', roster.map((_, i) => i)); location.reload(); };
  }
  $('dialog').showModal();
};
document.querySelector('.dialog-close').onclick = () => $('dialog').close();

// ---------- 遊戲流程 ----------
let playing = false, dead = false, paused = false, lane = 0, px = 0, pendingOverlay = null;
function playAnim(name) {
  const a = actions[selected]; if (!a) return;
  const map = {run: 'run', jump: 'jump', fall: 'jump', idle: 'idle'}, k = map[name] || 'run';
  for (const [n, act] of Object.entries(a)) if (n !== k) act.fadeOut(.15);
  a[k]?.reset().fadeIn(.15).play();
}
function beginRun(fromHome) {
  if (!loaded) return;
  setMode(gameMode);
  // 教學直接開跑；每一章都有自己的開場動畫
  const direct = THEME === 'track';
  if (direct) runner.reset(undefined, 'run');
  else if (!fromHome || runner.mode !== 'home' || runner.level.mode !== gameMode) runner.reset(undefined, 'home');
  clearHudText();
  lane = runner.startLane; px = lane * LANE; dead = false; paused = false; playing = true; pendingOverlay = null; hideSync();
  setView('game'); if (direct) { playAnim('run'); snapCamera(); } else { runner.beginIntro(); playAnim('idle'); }
  if (!direct && (gameMode === 'normal' || gameMode === 'endless')) sfx('alarm', {vol: .4, delay: .3});   // 第 1 章開場：警報響起
  $('game-overlay').hidden = true;
  showChapterTitle();
}
// 故事章節開始時，畫面中央短暫顯示章節名稱
function showChapterTitle() {
  const c = storyChapter && CHAPTERS.find(q => q.id === storyChapter), el = $('chapter-title');
  if (!c) { el.classList.remove('show'); return; }
  el.innerHTML = `<small>CHAPTER ${c.id} · ${c.en}</small><b>${c.title}</b><span>${c.place}</span>`;
  el.classList.remove('show'); void el.offsetWidth; el.classList.add('show');
}
function startGame(seed, skipIntro = false, mode) { // 給外部（嘴型辨識、實驗）使用
  if (!loaded) return;
  if (mode) applyMode(mode, false); else setMode(gameMode);
  runner.reset(Number.isInteger(seed) ? seed : undefined, skipIntro ? 'run' : 'home'); clearHudText();
  lane = runner.startLane; px = lane * LANE; dead = false; paused = false; playing = true; pendingOverlay = null; hideSync();
  document.body.dataset.chapter = MODE; setView('game'); if (!skipIntro) runner.beginIntro(); playAnim(skipIntro ? 'run' : 'idle'); $('game-overlay').hidden = true; snapCamera();
}
function endGame(kind) {
  playing = false; dead = true; hideSync();
  const best = storage.get(bestKey(gameMode), {distance: 0, wins: 0});
  best.distance = Math.max(best.distance, Math.floor(gameMode === 'endless' ? runner.totalDistance : Math.min(runner.distance, LEVEL_LEN))); if (kind === 'won') best.wins++;
  storage.set(bestKey(gameMode), best);
  let starLine = '';
  if (storyChapter && kind === 'won') {   // 章節的三顆星：逃出、齒輪 ≥ 60、受傷 ≤ 2 次（取歷來最好）
    const st = storage.get('mw-story', {}), now = [true, runner.gears >= 60, (runner.hitCount ?? 0) <= 2], old = st[storyChapter]?.stars ?? [];
    st[storyChapter] = {cleared: true, stars: now.map((v, k) => v || !!old[k])}; storage.set('mw-story', st);
    starLine = '　' + now.map(v => (v ? '★' : '☆')).join('');
  }
  // 齒輪存起來（之後可以拿來買東西）
  const wallet = storage.get('mw-gears', {total: 0, history: []});
  wallet.total += runner.gears; wallet.history = [{date: (d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`)(new Date()), got: runner.gears, distance: Math.floor(gameMode === 'endless' ? runner.totalDistance : Math.min(runner.distance, LEVEL_LEN)), result: kind, mode: gameMode}, ...wallet.history].slice(0, 20);
  storage.set('mw-gears', wallet); showBest();
  const show = () => {
    $('game-overlay').hidden = false; $('resume').hidden = true;
    // 過關了而且還有下一章：顯示「下一關」（主要按鈕），「再跑一次」變成次要按鈕
    const nx = kind === 'won' && storyChapter ? CHAPTERS.find(c => c.id === storyChapter + 1 && c.ready) : null;
    $('next-chap').hidden = !nx; $('next-chap').dataset.id = nx?.id ?? ''; $('restart').classList.toggle('primary', !nx);
    const W = {backrooms: '你逃出後室了……嗎？', tutorial: '教學完成！', datacenter: '電源關掉了！', fab: '它逃去港口了，追上去！', port: '連進 FORGE-7 了！', core: '你打敗 FORGE-7 了！'}, Lz = {backrooms: '被黑暗吞掉了', datacenter: '被無人機隔離了', fab: '被封鎖在隔離艙裡了', port: '被大浪捲走了', core: '被 FORGE-7 學走了'}, C = {backrooms: '黑暗', datacenter: '起火的機櫃', fab: '封鎖門', port: '大浪'};   // 每一章追在身後的東西
    $('game-message').textContent = kind === 'won' ? (W[gameMode] ?? '成功逃出工廠！') : (Lz[gameMode] ?? '被崩塌追上了');
    const run = gameMode === 'core' ? (kind === 'won' ? `它一共打中你 ${runner.boss?.hits ?? 0} 次` : `FORGE-7 還剩 ${3 - (runner.boss?.life ?? 0)} 條命`) : gameMode === 'endless' ? `跑了 ${Math.floor(runner.totalDistance)} 公尺（最佳 ${best.distance}）` : kind === 'won' ? `身後的${C[gameMode] ?? '崩塌'}只差你 ${Math.max(0, runner.gap).toFixed(1)} 公尺` : `跑了 ${Math.floor(runner.distance)} / ${LEVEL_LEN} 公尺`;
    $('game-result').textContent = run + `　·　齒輪 +${runner.gears}（共 ${storage.get('mw-gears', {total: 0}).total}）` + starLine;
  };
  if (kind === 'won') { setTimeout(show, 300); music('win', {once: true, fade: .4, fadeIn: .02}); }
  else { pendingOverlay = show; stopMusic(.6); sfx('caught'); setTimeout(() => { if (dead) music('lose', {once: true, fadeIn: .02}); }, 1400); }
  musicLock = true;   // 被追上：先看完這一章被追上的演出（演完才出現結算）
}
$('next-chap').onclick = () => { const c = CHAPTERS.find(q => q.id === +$('next-chap').dataset.id); if (!c) return; $('next-chap').hidden = true; storyChapter = c.id; applyMode(c.mode, false); beginRun(false); };
function pause() {
  if (view !== 'game' || dead) return;
  paused = !paused; playing = !paused; duck(paused);
  $('game-overlay').hidden = !paused; $('resume').hidden = false; $('next-chap').hidden = true; $('restart').classList.add('primary');
  $('game-message').textContent = '暫停'; $('game-result').textContent = '';
}
// ---------- 故事模式：章節選擇 ----------
let chapSel = 0;
const story = () => storage.get('mw-story', {});
// 網址加上 ?unlock 可以直接玩所有已完成的章節（展示、測試用）
const UNLOCK_ALL = new URLSearchParams(location.search).has('unlock');
const chapUnlocked = i => UNLOCK_ALL || i === 0 || !!story()[CHAPTERS[i - 1].id]?.cleared;
function renderChapters() {
  const st = story();
  $('chap-route').innerHTML = CHAPTERS.map((c, i) => {
    const s = st[c.id]?.stars ?? [], n = s.filter(Boolean).length;
    return `<button class="chap-node ${i === chapSel ? 'on' : ''} ${chapUnlocked(i) && c.ready ? '' : 'locked'}" data-i="${i}" role="option"><i>${c.id}</i><span><b>${c.place}</b><small>${c.en}</small><span class="st">${'★'.repeat(n)}${'☆'.repeat(3 - n)}</span></span><em class="lv">Lv.${DIFFICULTY[c.mode]?.lv ?? c.id}</em></button>`;
  }).join('');
  document.querySelectorAll('.chap-node').forEach(b => { b.onclick = () => { chapSel = +b.dataset.i; renderChapters(); }; });
  const c = CHAPTERS[chapSel], s = st[c.id]?.stars ?? [];
  $('chap-num').textContent = `CHAPTER ${c.id}`; $('chap-title').textContent = c.title; $('chap-place').textContent = `${c.place} · ${c.en}`;
  $('chap-story').textContent = c.story; $('chap-goal').textContent = c.goal;
  const D = DIFFICULTY[c.mode], lv = D?.lv ?? c.id;   // 難度：一章比一章難
  $('chap-level').innerHTML = `<span class="dots">${'●'.repeat(lv)}${'○'.repeat(5 - lv)}</span>Lv.${lv}${D?.label ? ' ' + D.label : ''}`;
  $('chap-hazards').innerHTML = c.hazards.map(h => `<li>${h}</li>`).join('');
  $('chap-stars').innerHTML = ['過關', '齒輪 ≥ 60', '受傷 ≤ 2 次'].map((t, k) => `<span class="${s[k] ? 'got' : ''}">${s[k] ? '★' : '☆'} ${t}</span>`).join('');
  const ok = c.ready && chapUnlocked(chapSel), btn = $('chap-start');
  btn.disabled = !ok; btn.textContent = !c.ready ? '製作中' : ok ? '開始這一章' : `先完成第 ${c.id - 1} 章`;
}
$('start').onclick = () => setView('chapters');
$('chapters-back').onclick = () => setView('home');
$('chap-start').onclick = () => { const c = CHAPTERS[chapSel]; if (!c.ready || !chapUnlocked(chapSel)) return; storyChapter = c.id; applyMode(c.mode, false); beginRun(true); };
$('endless').onclick = () => { storyChapter = null; applyMode('endless', false); beginRun(true); };
$('tutorial').onclick = () => { storyChapter = null; applyMode('tutorial', false); beginRun(true); };
let storyChapter = null;
applyMode(gameMode, false);
$('restart').onclick = () => beginRun(false);
$('resume').onclick = pause;
$('pause-btn').onclick = pause;
$('to-home').onclick = () => { $('game-overlay').hidden = true; setView('home'); };   // setView 會把場景換回固定的主頁地圖

// ---------- 神經同步：七個字母收齊後，在時間內照順序做完一串動作（3 次失誤機會）----------
const GLYPH = {left: '←', right: '→', jump: '↑'};
let SYNC = {active: false};
function startSync() {
  const tut = runner.level?.mode === 'tutorial', n = tut ? 5 : 8 + Math.max(0, runner.act), seq = [];
  while (seq.length < n) { const a = ['left', 'right', 'jump'][Math.floor(Math.random() * 3)]; if (seq.length >= 2 && seq.at(-1) === a && seq.at(-2) === a) continue; seq.push(a); }
  SYNC = {active: true, done: false, seq, i: 0, miss: 0, t: 0, dur: 2.5 + n * (tut ? 1.8 : 1.25), pulse: 0, glitch: 0};
  $('sync-hint').textContent = tut ? '照順序做出發亮的動作：← 往左、→ 往右、↑ 跳。時間條用完前做完就成功' : '';
  const box = $('sync'); box.hidden = false; box.classList.remove('out', 'done');
  $('sync-seq').innerHTML = seq.map((a, i) => `<b class="${i ? '' : 'cur'}">${GLYPH[a]}</b>`).join('');
  $('sync-hearts').innerHTML = '<i></i><i></i><i></i>';
  $('sync-msg').className = 'sync-msg'; $('sync-msg').textContent = '';
  $('sync-time').parentElement.classList.remove('low');
  $('sync-step').textContent = `0 / ${n}`;
}
function syncInput(a) {
  if (SYNC.done) return;
  const tokens = $('sync-seq').children, el = tokens[SYNC.i];
  if (a === SYNC.seq[SYNC.i]) {
    el.classList.remove('cur', 'bad'); el.classList.add('ok'); SYNC.i++; SYNC.pulse = 1; sfx('sync_ok', {rate: 1 + SYNC.i * .04, gap: 0});
    if (SYNC.i >= SYNC.seq.length) endSync(true); else tokens[SYNC.i].classList.add('cur');
  } else {
    SYNC.miss++; SYNC.glitch = .35; sfx('sync_miss', {gap: 0}); el.classList.remove('bad'); void el.offsetWidth; el.classList.add('bad');
    [...$('sync-hearts').children].forEach((h, i) => h.classList.toggle('off', i < SYNC.miss));
    if (SYNC.miss >= 3) endSync(false);
  }
  $('sync-step').textContent = `${SYNC.i} / ${SYNC.seq.length}`;
}
function endSync(ok, timeout = false) {
  SYNC.done = true; $('sync').classList.add('done'); sfx(ok ? 'sync_done' : 'sync_fail');
  const m = $('sync-msg'); m.textContent = ok ? '收斂完成' : timeout ? '時間到' : '訓練失敗'; m.className = 'sync-msg ' + (ok ? 'win' : 'lose');
  setTimeout(() => {
    $('sync').classList.add('out');
    setTimeout(() => { $('sync').hidden = true; SYNC.active = false; runner.finishSync(ok); if (!ok) { banner('同步失敗'); playAnim('run'); } }, 650);
  }, 1150);
}
const syncBg = {pts: [], nodes: []};
function drawSyncBg(dt) {
  const c = $('sync-bg'), w = c.clientWidth, h = c.clientHeight;
  if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
  const g = c.getContext('2d'), cx = w / 2, cy = h * .46, t = performance.now() / 1000;
  SYNC.pulse = Math.max(0, SYNC.pulse - dt * 2.5); SYNC.glitch = Math.max(0, SYNC.glitch - dt);
  const bg = g.createRadialGradient(cx, cy, 10, cx, cy, Math.max(w, h) * .75);
  bg.addColorStop(0, `rgb(${40 + SYNC.pulse * 60},${20 + SYNC.pulse * 60},${80 + SYNC.pulse * 90})`); bg.addColorStop(.5, '#0a0a2a'); bg.addColorStop(1, '#02030a');
  g.fillStyle = bg; g.fillRect(0, 0, w, h);
  // 透視格線地板，往鏡頭流動（心流的速度感）
  g.strokeStyle = 'rgba(62,230,255,.28)'; g.lineWidth = 1;
  for (let k = -14; k <= 14; k++) { g.beginPath(); g.moveTo(cx, cy + 20); g.lineTo(cx + k * w * .16, h); g.stroke(); }
  for (let k = 0; k < 14; k++) { const u = ((k + t * 1.6) % 14) / 14, y = cy + 20 + (h - cy) * u * u; g.globalAlpha = u; g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); }
  g.globalAlpha = 1;
  // 從中心噴出的資料粒子（答對時加速）
  while (syncBg.pts.length < 120) syncBg.pts.push({a: Math.random() * 6.283, r: Math.random() * 40, v: 40 + Math.random() * 120, c: Math.random() < .7 ? '#5ff2ff' : '#ff6cf0'});
  for (const p of syncBg.pts) {
    p.r += p.v * dt * (1 + SYNC.pulse * 1.5) * (.3 + p.r / 400);
    if (p.r > Math.max(w, h)) { p.r = Math.random() * 20; p.a = Math.random() * 6.283; }
    const x = cx + Math.cos(p.a) * p.r, y = cy + Math.sin(p.a) * p.r * .62, l = 2 + p.r * .03 * (1 + SYNC.pulse * 3);
    g.strokeStyle = p.c; g.globalAlpha = Math.min(.6, p.r / 300); g.lineWidth = 1 + p.r / 600;
    g.beginPath(); g.moveTo(x, y); g.lineTo(x - Math.cos(p.a) * l, y - Math.sin(p.a) * l * .62); g.stroke();
  }
  g.globalAlpha = 1;
  // 漂浮的神經元與連線
  while (syncBg.nodes.length < 26) syncBg.nodes.push({x: Math.random(), y: Math.random() * .8, p: Math.random() * 6});
  g.lineWidth = 1;
  for (const a of syncBg.nodes) for (const b of syncBg.nodes) { const d = Math.hypot((a.x - b.x) * w, (a.y - b.y) * h); if (a !== b && d < 170) { g.strokeStyle = `rgba(164,107,255,${(1 - d / 170) * .35})`; g.beginPath(); g.moveTo(a.x * w, a.y * h); g.lineTo(b.x * w, b.y * h); g.stroke(); } }
  for (const a of syncBg.nodes) { a.y += Math.sin(t + a.p) * .0004; g.fillStyle = '#bff8ff'; g.beginPath(); g.arc(a.x * w, a.y * h, 2.2 + Math.sin(t * 3 + a.p), 0, 6.283); g.fill(); }
  // 答錯：畫面四周泛紅一下（柔和的暈影，不閃爍）
  if (SYNC.glitch > 0) {
    const vg = g.createRadialGradient(cx, cy, Math.min(w, h) * .3, cx, cy, Math.max(w, h) * .7);
    vg.addColorStop(0, 'rgba(255,60,90,0)'); vg.addColorStop(1, `rgba(255,60,90,${SYNC.glitch * .7})`); g.fillStyle = vg; g.fillRect(0, 0, w, h);
  }
}
function syncTick(dt) {
  if (!SYNC.active) return;
  drawSyncBg(dt);
  if (SYNC.done || !playing) return;
  SYNC.t += dt;
  const left = 1 - SYNC.t / SYNC.dur;
  $('sync-time').style.width = Math.max(0, left) * 100 + '%';
  $('sync-time').parentElement.classList.toggle('low', left < .25);
  if (left <= 0) endSync(false, true);
}
// 裝甲的偵測頭：把 3D 外框投影成螢幕上的框，標上類別與信心值（齒輪標的是 attention 權重 α）
const DET_COLOR = {person: '#ff5cf0', gear: '#ffd24a', platform: '#45ffb4', conveyor: '#45ffb4'};
let detOn = false;
// 開場的監視器畫面（FORGE-7 的視角）：掃描線、錄影資訊，框住主角並標上它給的類別
// 雜訊畫面（低解析度的隨機灰點放大，加上幾條橫向撕裂）
const staticBuf = document.createElement('canvas'); staticBuf.width = 160; staticBuf.height = 90;
function drawStatic(g, w, h, a) {
  const sg = staticBuf.getContext('2d'), img = sg.createImageData(160, 90), d = img.data;
  for (let i = 0; i < d.length; i += 4) { const v = Math.random() * 255 | 0; d[i] = d[i + 1] = d[i + 2] = v; d[i + 3] = 255; }
  sg.putImageData(img, 0, 0);
  g.save(); g.globalAlpha = a; g.imageSmoothingEnabled = false; g.drawImage(staticBuf, 0, 0, w, h);
  g.fillStyle = 'rgba(0,0,0,.5)'; for (let i = 0; i < 3; i++) { const y = Math.random() * h; g.fillRect(0, y, w, 4 + Math.random() * 18); }
  g.restore();
}
function drawIntroHud(c) {
  const H = runner.introHud, w = c.clientWidth, h = c.clientHeight; if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
  const g = c.getContext('2d'); g.clearRect(0, 0, w, h);
  if (H.kind === 'static') { drawStatic(g, w, h, H.a ?? 1); return; }
  if (H.kind === 'cctv') {
    g.fillStyle = 'rgba(10,40,30,.28)'; g.fillRect(0, 0, w, h);
    g.fillStyle = 'rgba(0,0,0,.18)'; for (let y = 0; y < h; y += 4) g.fillRect(0, y, w, 1);
    const vg = g.createRadialGradient(w / 2, h / 2, h * .3, w / 2, h / 2, h * .85); vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,.55)'); g.fillStyle = vg; g.fillRect(0, 0, w, h);
    g.font = '600 14px Consolas, monospace'; g.fillStyle = '#c8ffe0';
    g.fillText('FORGE-7 的監視器畫面', 24, 34);
    if (Math.floor(runner.time * 2) % 2) { g.fillStyle = '#ff4040'; g.beginPath(); g.arc(w - 70, 29, 6, 0, 7); g.fill(); g.fillText('REC', w - 58, 34); }
  }
  if (H.kind === 'subtitle') {   // 字幕（畫面下方）
    g.font = '700 22px "Segoe UI", sans-serif'; const tw = g.measureText(H.label).width;
    g.fillStyle = 'rgba(4,6,16,.62)'; g.fillRect((w - tw) / 2 - 22, h - 118, tw + 44, 44);
    g.fillStyle = '#ffe9fb'; g.textAlign = 'center'; g.fillText(H.label, w / 2, h - 88); g.textAlign = 'left';
    return;
  }
  if (H.kind === 'predict') {   // FORGE-7 對三條跑道的預測機率（長條畫在每條跑道上）
    g.font = '700 15px "Segoe UI", sans-serif'; g.fillStyle = H.alert ? '#ff6060' : '#9fe6ff'; g.textAlign = 'center'; g.fillText(H.label, w / 2, 40); g.textAlign = 'left';
    // 三條長條固定畫在畫面下方（不跟著 3D 位置跑，鏡頭怎麼轉都不會飛出畫面或疊在一起）
    const bw = 46, gap = 34, x0 = w / 2 - (bw * 3 + gap * 2) / 2, yb = h - 70, mx = Math.max(...H.probs);
    g.fillStyle = 'rgba(6,14,26,.62)'; g.fillRect(x0 - 16, yb - 150, bw * 3 + gap * 2 + 32, 176);
    H.probs.forEach((p, i) => {
      const x = x0 + i * (bw + gap), bh = 118 * p, top = p === mx && H.alert;
      g.fillStyle = 'rgba(255,255,255,.08)'; g.fillRect(x, yb - 120, bw, 120);
      g.fillStyle = top ? '#ff5050' : '#2bd6ff'; g.fillRect(x, yb - bh, bw, bh);
      g.fillStyle = '#fff'; g.font = '700 14px Consolas, monospace'; g.textAlign = 'center'; g.fillText(Math.round(p * 100) + '%', x + bw / 2, yb - bh - 8);
      g.font = '700 14px "Segoe UI", sans-serif'; g.fillText(['左', '中', '右'][i], x + bw / 2, yb + 18); g.textAlign = 'left';
    });
    return;
  }
  if (H.kind === 'upload') {   // 權重複製進度（畫面上方）
    const bw = Math.min(560, w * .6), x = (w - bw) / 2, y = 26;
    g.fillStyle = 'rgba(6,14,26,.78)'; g.fillRect(x - 14, y - 8, bw + 28, 62);
    g.fillStyle = H.alert ? '#ff6060' : '#9fe6ff'; g.font = '700 15px "Segoe UI", sans-serif'; g.fillText(H.label, x, y + 14);
    g.strokeStyle = '#2b3d52'; g.lineWidth = 2; g.strokeRect(x, y + 26, bw, 14);
    g.fillStyle = H.alert ? '#ff5050' : '#2bd6ff'; g.fillRect(x + 2, y + 28, (bw - 4) * H.pct / 100, 10);
    return;
  }
  // 主角的外框
  const ch = characters[selected]; if (!ch) return;
  const v = new THREE.Vector3(), p = ch.root.position; let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
  for (let k = 0; k < 8; k++) { v.set(p.x + (k & 1 ? .45 : -.45), p.y + (k & 2 ? 2.1 : 0), p.z + (k & 4 ? .35 : -.35)).project(camera); const x = (v.x + 1) / 2 * w, y = (1 - v.y) / 2 * h; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  const col = H.alert ? '#ff4a4a' : '#5ff2a0'; g.strokeStyle = col; g.lineWidth = 2; g.strokeRect(x0, y0, x1 - x0, y1 - y0);
  g.font = '700 14px Consolas, monospace'; const tw = g.measureText(H.label).width + 10; g.fillStyle = col; g.fillRect(x0, y0 - 20, tw, 19); g.fillStyle = '#05070f'; g.fillText(H.label, x0 + 5, y0 - 5);
  if (H.note) { g.fillStyle = col; g.font = '700 16px "Segoe UI", sans-serif'; g.fillText(H.note, x0, y1 + 24); }
}
let introHudOn = false, camRoll = 0;
// 第 5 章：魔王的 HUD：上方中間是 FORGE-7 的大血條（三段＝三條命），打中它時閃白、跳出傷害數字；
// 右上角是你的能量；第三條命時下方有節奏提示列
function drawBossHud(c) {
  const B = runner.boss, w = c.clientWidth, h = c.clientHeight; if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
  const g = c.getContext('2d'); g.clearRect(0, 0, w, h);
  const bw = Math.min(620, w * .56), bx = (w - bw) / 2, by = 64, seg = (bw - 16) / 3, names = ['第一條命', '第二條命', '第三條命'];
  g.fillStyle = 'rgba(6,6,18,.72)'; g.fillRect(bx - 14, by - 30, bw + 28, 74);
  g.textAlign = 'left'; g.font = '900 17px "Segoe UI", sans-serif'; g.fillStyle = '#ffb3f2'; g.fillText('FORGE-7', bx, by - 9);
  g.textAlign = 'right'; g.font = '700 13px "Segoe UI", sans-serif'; g.fillStyle = '#e8d9f2'; g.fillText(B.state === 'won' ? '' : B.state === 'finisher' ? '最後一擊！' : `破綻 ${'●'.repeat(B.crits ?? 0)}${'○'.repeat(Math.max(0, 3 - (B.crits ?? 0)))}`, bx + bw, by - 9); g.textAlign = 'left';
  const shake = B.flash > 0 ? (Math.random() - .5) * 6 * B.flash : 0;
  for (let i = 0; i < 3; i++) {
    const x = bx + i * (seg + 8) + shake, hp = B.hp[i] / 100, cur = i === B.life;
    g.fillStyle = 'rgba(255,255,255,.1)'; g.fillRect(x, by, seg, 18);
    g.fillStyle = hp <= 0 ? 'rgba(255,255,255,.08)' : cur ? (B.flash > .3 ? '#ffffff' : '#ff5a9a') : '#9a5cff'; g.fillRect(x, by, seg * hp, 18);
    if (cur && hp > 0) { g.fillStyle = 'rgba(255,255,255,.35)'; g.fillRect(x, by, seg * hp, 5); }
    g.strokeStyle = cur ? '#fff' : 'rgba(255,255,255,.35)'; g.lineWidth = cur ? 2 : 1; g.strokeRect(x, by, seg, 18);
    g.font = '700 11px "Segoe UI", sans-serif'; g.fillStyle = hp <= 0 ? 'rgba(255,255,255,.35)' : '#fff'; g.fillText(hp <= 0 ? `✕ ${names[i]}` : names[i], x + 6, by + 33);
  }
  // 你的能量（就是右上角的長條）
  g.textAlign = 'right'; g.font = '700 12px "Segoe UI", sans-serif'; g.fillStyle = '#ffe9a0'; g.fillText('你的能量', w - 30, 58); g.textAlign = 'left';
  // 傷害數字：從核心上跳出來、往上飄
  const v = new THREE.Vector3();
  for (const d of B.dmg ?? []) {
    v.copy(d.p); v.y += d.t * 2.2; v.project(camera); if (v.z > 1) continue;
    const sx = (v.x * .5 + .5) * w, sy = (-v.y * .5 + .5) * h, a = Math.min(1, 2 - d.t * 1.4), big = d.n >= 20;
    if (d.crit) { g.textAlign = 'center'; g.font = '900 22px "Segoe UI", sans-serif'; g.lineWidth = 5; g.strokeStyle = `rgba(40,0,30,${a})`; g.strokeText('CRITICAL!', sx, sy - 48); g.fillStyle = `rgba(125,255,176,${a})`; g.fillText('CRITICAL!', sx, sy - 48); }
    g.textAlign = 'center'; g.font = `900 ${big ? 46 : 32}px "Segoe UI", sans-serif`; g.lineWidth = 6; g.strokeStyle = `rgba(40,0,30,${a})`; g.strokeText(`-${d.n}`, sx, sy); g.fillStyle = `rgba(255,${big ? 230 : 250},${big ? 120 : 200},${a})`; g.fillText(`-${d.n}`, sx, sy); g.textAlign = 'left';
  }
  // 第三條命：節奏提示列（提示往左滑進圓圈，在碰到圓圈的那一拍做動作）
  const C = B.clash;
  if (C && B.state === 'finisher') {
    const ty = h - 92, x0 = w * .26, x1 = w * .8, hx = x0 + 46, sp = (x1 - hx) / (4 * (B.mus?.spb ?? .6) * 1.2), t = runner.time;
    g.fillStyle = 'rgba(6,8,20,.7)'; g.beginPath(); g.roundRect(x0, ty - 30, x1 - x0, 60, 30); g.fill(); g.strokeStyle = 'rgba(255,255,255,.25)'; g.lineWidth = 1.5; g.stroke();
    const pulse = B.mus?.pulse ?? 0; g.strokeStyle = '#fff'; g.lineWidth = 3 + 3 * pulse; g.beginPath(); g.arc(hx, ty, 24 + 3 * pulse, 0, Math.PI * 2); g.stroke();
    for (const q of C.prompts) {
      const x = hx + (q.t - t) * sp; if (x > x1 - 10 || x < x0 - 30) continue;
      const a = q.state === 'live' ? 1 : Math.max(0, 1 - (t - q.t) * 2), col = q.state === 'hit' ? '255,242,160' : q.state === 'miss' ? '255,90,106' : '159,246,255';
      g.fillStyle = `rgba(${col},${a * .25})`; g.beginPath(); g.arc(x, ty, 21, 0, Math.PI * 2); g.fill();
      g.fillStyle = `rgba(${col},${a})`; g.font = '900 28px "Segoe UI", sans-serif'; g.textAlign = 'center'; g.fillText({L: '←', R: '→', J: '↑'}[q.a], x, ty + 10); g.textAlign = 'left';
    }
    const J = C.judge; if (J && t - J.t < .5) { const a = 1 - (t - J.t) / .5; g.textAlign = 'center'; g.font = '900 30px "Segoe UI", sans-serif'; g.fillStyle = J.lv === 2 ? `rgba(255,242,160,${a})` : J.lv ? `rgba(125,255,216,${a})` : `rgba(255,90,106,${a})`; g.fillText(['錯過', '不錯！', '完美！'][J.lv], hx, ty - 44); g.textAlign = 'left'; }
    if ((C.combo ?? 0) >= 3) { g.font = '800 15px "Segoe UI", sans-serif'; g.fillStyle = '#fff2a0'; g.fillText(`連擊 ${C.combo}`, x1 + 12, ty + 5); }
    // 拔河的位置：誰比較強
    const mx = w / 2, mw = Math.min(360, w * .36), my = h - 150, p = C.shown ?? C.p;
    g.fillStyle = '#5ff2ff'; g.fillRect(mx - mw / 2, my, mw * p, 10); g.fillStyle = '#ff7ce6'; g.fillRect(mx - mw / 2 + mw * p, my, mw * (1 - p), 10);
    g.fillStyle = '#fff'; g.beginPath(); g.arc(mx - mw / 2 + mw * p, my + 5, 9, 0, Math.PI * 2); g.fill();
    g.font = '700 12px "Segoe UI", sans-serif'; g.fillStyle = '#9ff6ff'; g.fillText('你', mx - mw / 2 - 22, my + 10); g.fillStyle = '#ffb3f2'; g.fillText('FORGE-7', mx + mw / 2 + 8, my + 10);
  }
  // 示範：上面一個「示範」標籤、中間偏下一句短字幕、右邊是現在按的鍵（按下去時跳一下）
  if (B.state === 'demo') {
    g.textAlign = 'center';
    if (B.demoCap) { g.font = '800 24px "Segoe UI", sans-serif'; g.fillStyle = '#fff'; g.fillText(B.demoCap, w / 2, h - Math.max(48, h * .11) + 8); }   // 字幕放在下面的黑邊裡（像電影字幕）
    const K = B.demoKey; if (K) { const age = runner.time - K.t, pop = age < .25 ? 1 + (1 - age / .25) * .5 : 1, a = Math.max(.35, 1 - Math.max(0, age - 1.2)); const kx = w * .82, ky = h * .5, r = 46 * pop; g.fillStyle = `rgba(255,190,92,${.25 * a})`; g.beginPath(); g.arc(kx, ky, r + 10, 0, Math.PI * 2); g.fill(); g.fillStyle = `rgba(20,14,6,${.85 * a})`; g.beginPath(); g.arc(kx, ky, r, 0, Math.PI * 2); g.fill(); g.lineWidth = 4; g.strokeStyle = `rgba(255,190,92,${a})`; g.stroke(); g.fillStyle = `rgba(255,255,255,${a})`; g.font = `900 ${Math.round(48 * pop)}px "Segoe UI", sans-serif`; g.fillText(K.k, kx, ky + 17 * pop); g.font = '700 13px "Segoe UI", sans-serif'; g.fillText({'←': '嘴往左', '→': '嘴往右', '↑': '張嘴'}[K.k] ?? '', kx, ky + r + 26); }
    g.textAlign = 'left';
  }
  if (B.state === 'ready') { g.textAlign = 'center'; g.font = '900 64px "Segoe UI", sans-serif'; g.lineWidth = 8; g.strokeStyle = 'rgba(20,10,30,.8)'; g.strokeText('換你了！', w / 2, h * .45); g.fillStyle = '#fff2a0'; g.fillText('換你了！', w / 2, h * .45); g.textAlign = 'left'; }
  const cnt = B.mus?.count; if (false && cnt) { g.textAlign = 'center'; g.font = '900 72px "Segoe UI", sans-serif'; g.fillStyle = 'rgba(232,255,248,.9)'; g.fillText(String(cnt), w / 2, h * .45); g.font = '700 18px "Segoe UI", sans-serif'; g.fillText('跟著拍子……', w / 2, h * .45 + 34); g.textAlign = 'left'; }
}
function drawDetections() {
  const c = $('det');
  if (view === 'game' && runner.introHud && (runner.mode === 'intro' || runner.mode === 'outro')) { introHudOn = true; drawIntroHud(c); return; }
  if (view === 'game' && runner.boss && runner.mode === 'run' && !runner.power) { introHudOn = true; drawBossHud(c); return; }
  if (view === 'game' && (runner.staticA ?? 0) > .01 && runner.mode === 'run') { introHudOn = true; const w = c.clientWidth, h = c.clientHeight; if (c.width !== w || c.height !== h) { c.width = w; c.height = h; } const g = c.getContext('2d'); g.clearRect(0, 0, w, h); drawStatic(g, w, h, Math.min(1, runner.staticA)); return; }   // 後室換層時的雜訊
  if (introHudOn) { introHudOn = false; c.getContext('2d').clearRect(0, 0, c.width, c.height); }
  const on = view === 'game' && runner.power && runner.mode === 'run';
  if (!on) { if (detOn) { c.getContext('2d').clearRect(0, 0, c.width, c.height); detOn = false; } return; }
  detOn = true;
  const w = c.clientWidth, h = c.clientHeight; if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
  const g = c.getContext('2d'); g.clearRect(0, 0, w, h); g.font = '600 11px Consolas, monospace'; g.lineWidth = 1.6;
  const v = new THREE.Vector3();
  // 只框前方的東西；文字只標最近的兩個（類別名稱），其他只有框，畫面不會太花
  const list = runner.detections().filter(d => d.text || d.label !== 'gear').sort((a, b) => (b.max?.z ?? 0) - (a.max?.z ?? 0));
  let labeled = 0;
  for (const d of list) {
    if (d.text) { // Dropout 標籤
      v.copy(d.pos).project(camera); if (v.z > 1) continue;
      const x = (v.x + 1) / 2 * w, y = (1 - v.y) / 2 * h - 30 - d.t * 30;
      g.globalAlpha = 1 - Math.max(0, d.t - .7) / .5; g.fillStyle = '#ff9cf5'; g.font = '800 13px Consolas, monospace'; g.fillText('Dropout', x - 30, y); g.font = '600 11px Consolas, monospace'; g.globalAlpha = 1;
      continue;
    }
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9, behind = false;
    for (let k = 0; k < 8; k++) {
      v.set(k & 1 ? d.max.x : d.min.x, k & 2 ? d.max.y : d.min.y, k & 4 ? d.max.z : d.min.z).project(camera);
      if (v.z > 1) { behind = true; break; }
      const x = (v.x + 1) / 2 * w, y = (1 - v.y) / 2 * h; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
    }
    if (behind || x1 < 0 || x0 > w || y1 < 0 || y0 > h || x1 - x0 < 6) continue;
    const col = DET_COLOR[d.label] ?? (d.label.startsWith('token') ? '#ffffff' : '#5ff2ff'), L = Math.min(12, (x1 - x0) / 3, (y1 - y0) / 3);
    g.strokeStyle = col; g.globalAlpha = .9; g.beginPath();
    for (const [cx, cy, sx, sy] of [[x0, y0, 1, 1], [x1, y0, -1, 1], [x0, y1, 1, -1], [x1, y1, -1, -1]]) { g.moveTo(cx + sx * L, cy); g.lineTo(cx, cy); g.lineTo(cx, cy + sy * L); }
    g.stroke(); g.globalAlpha = .25; g.strokeRect(x0, y0, x1 - x0, y1 - y0); g.globalAlpha = 1;
    if (labeled < 2 && !d.label.startsWith('token')) { labeled++; const text = d.label, tw = g.measureText(text).width + 8; g.fillStyle = col; g.fillRect(x0, y0 - 15, tw, 14); g.fillStyle = '#05070f'; g.fillText(text, x0 + 4, y0 - 4); }
  }
}
// ---------- 教學 ----------
const ABILITY_SUB = {Dropout: '撞到的障礙被拆掉', Attention: '前方的齒輪被吸過來'};
function showAbility(name) { const a = $('ability'); a.innerHTML = `${name}<small>${ABILITY_SUB[name] ?? ''}</small>`; a.classList.add('show'); clearTimeout(a._h); a._h = setTimeout(() => a.classList.remove('show'), 1800); }
function showPrompt(t) { const p = $('prompt'); p.className = 'prompt' + (t ? ' show' : '') + (t === '✓' ? ' good' : t.startsWith('再試') ? ' retry' : ''); if (t) p.textContent = t; if (t === '✓') { clearTimeout(p._h); p._h = setTimeout(() => p.classList.remove('show'), 700); } }
function showLesson(L) {
  if (L.boss) { $('lesson-step').textContent = L.step; $('lesson-title').textContent = L.title; $('lesson-desc').innerHTML = L.html; $('lesson-keys').innerHTML = L.keys.map(k => `<span>${k}</span>`).join(''); $('lesson-go').textContent = '準備好了！'; $('lesson').hidden = false; $('lesson').classList.add('boss'); showPrompt(''); return; }
  $('lesson').classList.remove('boss'); $('lesson-go').textContent = '知道了，試試看';
  const all = runner.level.lessons.filter(q => q.title), k = all.indexOf(L) + 1;
  $('lesson-step').textContent = `第 ${k} / ${all.length} 課`;
  $('lesson-title').textContent = L.title; $('lesson-desc').textContent = L.desc;
  $('lesson-keys').innerHTML = L.keys.map(k => `<span>${k}</span>`).join('');
  $('lesson').hidden = false; showPrompt('');
}
function hideLesson() { $('lesson').hidden = true; }
$('lesson-go').onclick = () => { hideLesson(); runner.closeCard(); };
function showTutorialEnd() {
  playing = false; dead = true;
  const best = storage.get(bestKey('tutorial'), {distance: 0, wins: 0}); best.wins++; storage.set(bestKey('tutorial'), best);
  $('tut-list').innerHTML = runner.level.lessons.filter(q => q.title).map(q => `<li>${q.title}</li>`).join('');
  $('tut-end').hidden = false; showPrompt(''); hideLesson();
}
$('tut-play').onclick = () => { $('tut-end').hidden = true; storyChapter = 1; applyMode('normal', false); beginRun(false); };
$('tut-again').onclick = () => { $('tut-end').hidden = true; beginRun(false); };
$('tut-home').onclick = () => { $('tut-end').hidden = true; setView('home'); };
function hideSync() { SYNC = {active: false}; $('sync').hidden = true; $('power-cap').classList.remove('show'); hideLesson(); $('tut-end').hidden = true; showPrompt(''); }

// 嘴型辨識之後只要呼叫 window.mouthWarrior.action('left'|'right'|'jump')
window.mouthWarrior = {
  action(action) {
    if (view === 'gacha') { if (gacha.anim && !gacha.anim.done) { gachaTap(); return true; } return false; }   // 抽卡：張嘴＝敲蛋
    if (view !== 'game' || !playing) return false;
    if (SYNC.active) { syncInput(action); return true; }
    if (runner.mode === 'card') { hideLesson(); runner.closeCard(); return true; }
    if (runner.th?.onAction?.call(runner, action)) return true;   // 魔王關：跳＝發射、光束對決的節奏輸入
    if (runner.mode === 'tutorialDone') return false;
    if (runner.mode === 'transform') return false;
    if (runner.mode === 'intro') { runner.skipIntro(); return true; }
    if (action === 'left' || action === 'right') {
      if (!runner.canQueueSteer()) return false;
      const lm = runner.laneMax ?? 1, nl = Math.max(-lm, Math.min(lm, lane + (action === 'left' ? -1 : 1))); if (nl !== lane) sfx('lane', {vol: .35, pan: action === 'left' ? -.5 : .5, gap: .04}); lane = nl; return true;
    }
    if (action === 'jump' && runner.mode === 'run') { runner.requestJump(); return true; }
    return false;
  },
  start: startGame,
  getState: () => ({view, playing, seed: runner.seed, mode: runner.mode, letters: [...(runner.letters ?? [])], power: runner.power ? +(runner.power.dur - runner.power.t).toFixed(2) : 0, sync: SYNC.active ? {step: SYNC.i, of: SYNC.seq.length, next: SYNC.seq[SYNC.i], misses: SYNC.miss} : null, distance: Math.floor(runner.distance), levelLength: LEVEL_LEN, gap: +runner.gap.toFixed(2), act: runner.act, lane, speed: +(runner.speed ?? 0).toFixed(2), height: runner.body.y, grounded: runner.body.grounded, state: runner.state}),
  debug: {get runner() { return runner; }, get player() { return characters[selected]; }, get camera() { return camera; }, get renderer() { return renderer; }, cam: null, THREE, get sound() { return soundDebug(); }, end: k => { if (view === 'game' && playing) endGame(k); }},   // end('won'|'caught')：測試結算畫面用
};
window.addEventListener('keydown', e => {
  if ($('dialog').open || !$('pw').hidden) return;
  if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'Space'].includes(e.code)) e.preventDefault();
  if (e.repeat) return;
  if (view === 'home' && e.code === 'Enter') setView('chapters');
  if (view === 'chapters') {
    if (e.code === 'Escape') setView('home');
    if (e.code === 'Enter') $('chap-start').click();
    if (e.code === 'ArrowUp' || e.code === 'ArrowLeft') { chapSel = Math.max(0, chapSel - 1); renderChapters(); }
    if (e.code === 'ArrowDown' || e.code === 'ArrowRight') { chapSel = Math.min(CHAPTERS.length - 1, chapSel + 1); renderChapters(); }
  }
  else if (view === 'gacha') {
    if (e.code === 'Escape') $('gacha-back').click();
    if ((e.code === 'Enter' || e.code === 'Space') && !(gacha.anim && !gacha.anim.done) && !$('gacha-draw').disabled) gachaStart();   // 敲蛋中的空白鍵＝敲一下（另一個監聽器處理）
  }
  else if (view === 'selection') {
    if (e.code === 'ArrowLeft' || e.code === 'KeyA') rotate(-1);
    if (e.code === 'ArrowRight' || e.code === 'KeyD') rotate(1);
    if (e.code === 'Enter') $('confirm').click();
    if (e.code === 'Escape') setView('home');
  } else if (view === 'game') {
    if (e.code === 'Escape') return pause();
    if (runner.mode === 'intro') return void runner.skipIntro();
    if (e.code === 'ArrowLeft' || e.code === 'KeyA') window.mouthWarrior.action('left');
    if (e.code === 'ArrowRight' || e.code === 'KeyD') window.mouthWarrior.action('right');
    if (e.code === 'Space' || e.code === 'ArrowUp' || e.code === 'KeyW') window.mouthWarrior.action('jump');
  }
});
document.addEventListener('visibilitychange', () => { if (document.hidden && view === 'game' && playing) pause(); });
let pointer = null;
$('scene').addEventListener('pointerdown', e => { if (view === 'selection') pointer = e.clientX; });
$('scene').addEventListener('pointerup', e => {
  if (pointer !== null && Math.abs(e.clientX - pointer) > 35) rotate(e.clientX < pointer ? 1 : -1);
  else if (pointer !== null && secret.on && overDoor(e)) openPw();
  pointer = null;
});
$('scene').addEventListener('pointermove', e => document.body.classList.toggle('secret-hover', view === 'selection' && secret.on && overDoor(e)));

// ---------- 彩蛋：選角畫面後面出現的門 → 輸入密碼 → 後室 ----------
function buildSecretDoor() {
  const g = new THREE.Group(); g.position.set(STAGE.x + 2.5, STAGE.y, STAGE.z - 8.55); g.visible = false; scene.add(g);
  const tex = (w, h, f) => { const c = document.createElement('canvas'); c.width = w; c.height = h; f(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; };
  const paper = tex(128, 160, (c, w, h) => { c.fillStyle = '#d3c376'; c.fillRect(0, 0, w, h); for (let x = 0; x < w; x += 16) { c.fillStyle = 'rgba(240,226,150,.55)'; c.fillRect(x, 0, 5, h); } c.fillStyle = 'rgba(110,90,40,.25)'; c.fillRect(0, h - 20, w, 20); });
  const std = o => new THREE.MeshStandardMaterial({roughness: .8, ...o});
  const patch = new THREE.Mesh(new THREE.BoxGeometry(2.8, 3.6, .06), std({map: paper})); patch.position.set(0, 1.8, -.12); g.add(patch);   // 工廠牆上突然出現一塊黃色壁紙
  const frameM = std({color: 0xc4b26a});
  for (const e of [-1, 1]) { const f = new THREE.Mesh(new THREE.BoxGeometry(.1, 2.3, .12), frameM); f.position.set(e * .62, 1.15, 0); g.add(f); }
  const top = new THREE.Mesh(new THREE.BoxGeometry(1.34, .1, .12), frameM); top.position.set(0, 2.3, 0); g.add(top);
  const gapLight = new THREE.Mesh(new THREE.PlaneGeometry(1.14, 2.22), new THREE.MeshBasicMaterial({color: 0xffe9a0, fog: false})); gapLight.position.set(0, 1.12, -.07); g.add(gapLight);   // 門縫裡透出來的黃光
  const hinge = new THREE.Group(); hinge.position.set(-.57, 0, -.02); g.add(hinge);
  const leaf = new THREE.Mesh(new THREE.BoxGeometry(1.14, 2.22, .06), std({color: 0xb6a676})); leaf.position.set(.57, 1.11, 0); hinge.add(leaf);
  const knob = new THREE.Mesh(new THREE.SphereGeometry(.045, 10, 8), std({color: 0xc9c2a8, metalness: .7, roughness: .3})); knob.position.set(1.0, 1.0, .06); hinge.add(knob);
  hinge.rotation.y = .32;   // 開著一條縫
  const lamp = new THREE.PointLight(0xffd98a, 0, 7, 1.4); lamp.position.set(0, 1.6, .8); g.add(lamp);
  return {group: g, hinge, lamp, pick: [patch, leaf, gapLight, top]};
}
const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
function overDoor(e) {
  if (!secret.door?.group.visible) return false;
  const r = renderer.domElement.getBoundingClientRect(); ndc.set((e.clientX - r.left) / r.width * 2 - 1, -(e.clientY - r.top) / r.height * 2 + 1);
  ray.setFromCamera(ndc, camera); return ray.intersectObjects(secret.door.pick, false).length > 0;
}
function triggerSecret() {
  if (secret.on) return;
  secret.on = true; secret.t = 0; secret.door ??= buildSecretDoor();
}
function resetSecret() {
  secret.steps = 0; secret.on = false; secret.t = 0; secret.blip = 0; $('pw').hidden = true; document.body.classList.remove('secret-hover');
  if (secret.door) { secret.door.group.visible = false; secret.door.lamp.intensity = 0; }
  $('static').style.opacity = 0;
}
// 每一幀：雜訊、燈光閃爍、角色全部轉過去盯著那扇門
function secretTick(dt) {
  const st = $('static');
  if (secret.blip > 0) { secret.blip -= dt; staticFrame(st, .55); if (secret.blip <= 0) st.style.opacity = 0; }
  if (!secret.on) return 1;
  secret.t += dt; const t = secret.t;
  const a = t < 1.6 ? 1 - Math.max(0, t - 1.1) / .5 * .7 : (Math.sin(t * 7.3) > .97 ? .6 : 0);
  if (a > .02) staticFrame(st, a); else st.style.opacity = 0;
  const D = secret.door; D.group.visible = t > .7; D.lamp.intensity = t > .7 ? 2.2 + Math.sin(t * 31) * .4 + (Math.sin(t * 5.3) > .9 ? -1.8 : 0) : 0;
  return t < 1.6 ? .25 + Math.random() * .4 : (Math.sin(t * 4.1) > .96 ? .3 : .55);   // 場景的燈：先亂閃，之後一直偏暗
}
function staticFrame(st, a) {
  if (st.width !== 320) { st.width = 320; st.height = 180; }
  drawStatic(st.getContext('2d'), 320, 180, 1); st.style.opacity = a;
}
const PW_WRONG = ['……門沒有動。', '鍵盤發出很小的「嗶」一聲。不是這個。', '好像在哪裡看過……是在很暗的地方嗎？'];
function openPw() { $('pw').hidden = false; $('pw-in').value = ''; $('pw-msg').textContent = '門把冰冰的。門邊有一個很舊、字都快磨掉的鍵盤。'; setTimeout(() => $('pw-in').focus(), 30); secret.wrong = 0; }
function tryPw() {
  const v = $('pw-in').value.trim().toUpperCase();
  if (v === 'IL0V3ML') {
    $('pw-msg').textContent = '「喀」一聲，門開了。'; secret.door.hinge.rotation.y = 1.4;
    setTimeout(() => { $('pw').hidden = true; startBackrooms(); }, 700);
    return;
  }
  $('pw-msg').textContent = PW_WRONG[Math.min(PW_WRONG.length - 1, secret.wrong++)];
  const b = document.querySelector('.pw-box'); b.classList.remove('shake'); void b.offsetWidth; b.classList.add('shake'); $('pw-in').select();
}
$('pw-ok').onclick = tryPw; $('pw-no').onclick = () => { $('pw').hidden = true; };
$('pw-in').addEventListener('keydown', e => { if (e.code === 'Enter' || e.key === 'Enter') tryPw(); if (e.code === 'Escape') $('pw').hidden = true; e.stopPropagation(); });
function startBackrooms() {
  storyChapter = null; gameMode = 'backrooms'; setMode('backrooms');   // 不存進「上次的模式」：回到主頁就回到原本的世界
  beginRun(false);
}

function resize() { const w = innerWidth, h = innerHeight; renderer.setSize(w, h); camera.aspect = w / h; camera.updateProjectionMatrix(); }
addEventListener('resize', resize);

// ---------- 主迴圈 ----------
const clock = new THREE.Clock(), camTarget = new THREE.Vector3(), lookTarget = new THREE.Vector3(), camLook = new THREE.Vector3();
let camRate = 5;
function snapCamera() { if (!loaded) return; const rig = runner.camera(px); camera.position.copy(rig.pos); camLook.copy(rig.look); camera.fov = rig.fov ?? 34; camera.updateProjectionMatrix(); }
// 自動畫質：平均一幀超過 1/45 秒就降解析度（最低 0.6），持續很順再慢慢升回去
function adaptQuality(raw) {
  perf.ema += (Math.min(raw, .1) - perf.ema) * .05; perf.t += raw;
  if (settings.quality !== 'auto' || document.hidden) return;
  if (perf.t > 1.5 && perf.ema > 1 / 45 && perf.pr > .6) { perf.pr = Math.max(.6, perf.pr - .15); renderer.setPixelRatio(perf.pr); resize(); perf.t = 0; }
  // 解析度已經降到最低還是很卡：自動關掉陰影（最花效能的部分），設定裡的「陰影」也會跟著變成關
  else if (perf.t > 3 && perf.ema > 1 / 40 && perf.pr <= .6 && renderer.shadowMap.enabled && view === 'game') { renderer.shadowMap.enabled = false; settings.shadows = false; scene.traverse(o => { if (o.material) o.material.needsUpdate = true; }); perf.t = 0; toast('畫面有點卡，已自動關閉陰影'); }
  else if (perf.t > 5 && perf.ema < 1 / 57 && perf.pr < prMax()) { perf.pr = Math.min(prMax(), perf.pr + .1); renderer.setPixelRatio(perf.pr); resize(); perf.t = 0; }
}
function frame() {
  requestAnimationFrame(frame);
  const raw = clock.getDelta(), dt = Math.min(raw, .04);
  if (loaded) adaptQuality(raw);
  if (!loaded) { renderer.render(scene, camera); return; }
  wheel += (targetWheel - wheel) * Math.min(1, dt * 6);
  if (pendingOverlay && (runner.mode !== 'caught' || runner.modeT > 2.9)) { const f = pendingOverlay; pendingOverlay = null; if (dead && view === 'game') f(); }
  // 角色：主頁／遊戲只顯示選中的角色；選角時所有角色站在輸送帶上
  characters.forEach((c, i) => {
    if (view === 'selection') {
      let off = ((i - wheel) % 8 + 8) % 8; if (off > 4) off -= 8;
      const x = off * 4.4;
      c.root.visible = Math.abs(x) < 11.7; // 走進兩端機台的通道就看不到
      c.root.position.set(STAGE.x + x, STAGE.y + 1.0, STAGE.z);
      c.root.rotation.set(0, secret.on && secret.t > .9 ? Math.PI + Math.atan2(2.5 - x, 8.55) * .6 : (targetWheel - wheel) * -.6, 0);   // 彩蛋：全部轉過去盯著那扇門
      c.root.scale.setScalar(Math.abs(off) < .5 ? 1.08 : .92);
      c.model.position.y = .08; c.model.rotation.set(0, 0, 0);
      if (c.flash > 0) { c.flash = Math.max(0, c.flash - dt * .8); c.model.traverse(n => { if (n.isMesh && n.material.emissive) { n.material.emissive.setScalar(c.flash * .9); } }); c.root.scale.multiplyScalar(1 + .25 * Math.sin(c.flash * Math.PI) * c.flash); }   // 剛抽到：亮一下、跳一下
      if (!(secret.on && secret.t > .9)) mixers[i].update(dt);
    } else if (view === 'gacha') {   // 抽卡機：只有艙裡那一個角色，慢慢轉
      c.root.visible = i === gacha.show; if (!c.root.visible) return;
      c.root.position.set(GACHA.x, GACHA.y + .4, GACHA.z); c.root.rotation.set(0, Math.sin((runner.time ?? 0) * .5) * .5, 0); c.root.scale.setScalar(1);
      c.model.position.y = .08; c.model.rotation.set(0, 0, 0);
      if (c.flash > 0) { c.flash = Math.max(0, c.flash - dt * .7); c.model.traverse(n => { if (n.isMesh && n.material.emissive && n.material !== lockMat) n.material.emissive.setScalar(c.flash * .9); }); c.root.scale.setScalar(1 + .2 * Math.sin(c.flash * Math.PI) * c.flash); }
      mixers[i].update(dt);
    } else c.root.visible = i === selected;
  });
  // 魔王關的示範影片：主角變成藍色全像投影＋上下黑邊（看得出「現在不是你在操控」）
  const film = view === 'game' && runner.boss?.state === 'demo';
  document.body.classList.toggle('demo-film', film);
  holoLook(characters[selected], film);
  musicDirector(dt);
  if (view === 'gacha') {
    gachaTick(dt);
    { const z = gacha.camZoom ?? 0, sh = gacha.camShake ?? 0; camTarget.set(GACHA.x + 2.2 - 1.2 * z + (Math.random() - .5) * sh * .5, GACHA.y + 2.9 - .5 * z + (Math.random() - .5) * sh * .4, GACHA.z + 10.5 - 3.5 * z); lookTarget.set(GACHA.x + 2.2 - 1.6 * z, GACHA.y + 2.1, GACHA.z); } camRate = 4 + (gacha.camShake ?? 0) * 20;
    if (camera.position.distanceTo(camTarget) > 100) { camera.position.copy(camTarget); camLook.copy(lookTarget); }
    if (Math.abs(camera.fov - 34) > .1) { camera.fov = 34; camera.updateProjectionMatrix(); }
  } else if (view === 'selection') {
    runner.updateSelectStage(wheel);
    camTarget.set(STAGE.x, STAGE.y + 4.2, STAGE.z + 14); lookTarget.set(STAGE.x, STAGE.y + 2.2, STAGE.z); camRate = 4;
    if (camera.position.distanceTo(camTarget) > 100) { camera.position.copy(camTarget); camLook.copy(lookTarget); }
    if (Math.abs(camera.fov - 34) > .1) { camera.fov = 34; camera.updateProjectionMatrix(); }
  } else {
    const c = characters[selected];
    mixers[selected].update(dt * (runner.timeScale ?? 1));
    if (view === 'home' || view === 'chapters' || playing || dead) {
      if (playing || view === 'home') px += (lane * LANE - px) * Math.min(1, dt * 14);
      const r = runner.step(dt, {x: px});
      if (playing) {
        if (r.anim) playAnim(r.anim);
        if (r.jumped) { playAnim('jump'); sfx('jump', {vol: .45, gap: .1}); }
        if (r.landed && runner.mode === 'run') { playAnim(runner.idleRun ? 'idle' : 'run'); sfx('land', {vol: .3, gap: .15}); }
        if (r.gear) { const t = runner.time; gearCombo = t - gearLast < .7 ? Math.min(gearCombo + 1, 8) : 0; gearLast = t; sfx('gear', {vol: .45, rate: 2 ** (gearCombo / 12), gap: .03}); }
        if (r.letter) sfx('letter', {vol: .8});
        if (r.hit) sfx('hurt', {vol: .9, gap: .3});
        if (r.sync) sfx('sync_start', {vol: .7});
        if (r.setLane != null) lane = r.setLane;
        if (r.push) lane = Math.max(-(runner.laneMax ?? 1), Math.min(runner.laneMax ?? 1, lane + r.push));
        if (r.hit && runner.mode === 'run') playAnim('run');
        if (r.banner) banner(r.banner);
        if (r.murmur) murmur(r.murmur);
        if (r.tip) { const t = $('tip'); t.textContent = r.tip; t.classList.add('show'); clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove('show'), 3800); }
        if (r.sync) startSync();
        if (r.card) showLesson(r.card);
        if (r.prompt != null) showPrompt(r.prompt);
        if (r.ability) showAbility(r.ability);
        if (r.tutorialDone) showTutorialEnd();
        if (r.flash) { const f = $('flash'); f.classList.remove('go'); void f.offsetWidth; f.classList.add('go'); }
        if (r.caption != null) { const c = $('power-cap'); if (r.caption) { c.textContent = r.caption; c.classList.add('show'); } else c.classList.remove('show'); }
        if (r.dead) { endGame('caught'); if (THEME !== 'factory') playAnim('idle'); } else if (r.finished) endGame('won');
      }
      if (view === 'home' || view === 'chapters') { lane = runner.startLane; px = lane * LANE; }
    }
    if (playing && runner.mode === 'sync' && !SYNC.active) startSync();   // 保險：任何情況進入同步都會開介面
    syncTick(dt);
    runner.pose(c, dt, px);
    const rig = runner.camera(px);
    camTarget.copy(rig.pos); lookTarget.copy(rig.look); camRate = rig.rate;
    const fov = rig.fov ?? 34; if (Math.abs(camera.fov - fov) > .05) { camera.fov += (fov - camera.fov) * Math.min(1, dt * 4); camera.updateProjectionMatrix(); }
    const shake = runner.shakeAmount || 0;
    if (shake > 0 && view === 'game') { camTarget.x += Math.sin(runner.time * 55) * shake * .35; camTarget.y += Math.sin(runner.time * 41) * shake * .25; lookTarget.y += Math.sin(runner.time * 45) * shake * .18; }
  }
  const dc = window.mouthWarrior.debug.cam;
  if (dc) { camera.position.set(...dc.pos); camera.lookAt(...dc.look); }
  else { const k = Math.min(1, dt * camRate); camera.position.lerp(camTarget, k); camLook.lerp(lookTarget, k); camera.lookAt(camLook); }
  camRoll += ((view === 'game' ? runner.camRoll ?? 0 : 0) - camRoll) * Math.min(1, dt * 4); if (camRoll) camera.rotateZ(camRoll);   // 船身搖晃
  // 燈光依場景主題（工廠／訓練場／資料中心）
  const sk = view === 'selection' ? secretTick(dt) : 1;
  const ls = (view === 'selection' ? sk : runner.lightScale ?? 1), look = view === 'game' || dead ? runner.lookOf() : null;
  hemi.intensity = (look?.hemi ?? 1.6) * ls; key.intensity = (look?.key ?? 3.4) * ls; rim.intensity = (look?.rim ?? 1.2) * ls; key.color.setHex(look?.keyColor ?? 0xffefd1);
  warm.intensity += ((view === 'home' || (runner.mode === 'intro' && THEME === 'factory') ? 26 : 0) - warm.intensity) * Math.min(1, dt * 3);
  // 陰影跟著鏡頭注視的地方
  key.target.position.copy(camLook); key.position.copy(camLook).add(new THREE.Vector3(-6, 14, 9));
  renderer.render(scene, camera);
  if (loaded) drawDetections();
}
resize(); frame(); load();
