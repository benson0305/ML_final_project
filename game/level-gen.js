// 關卡資料產生器：純資料、不依賴 Three.js，可在 Node 中測試。
// 座標：x 向右；y 向上；z 為「賽道座標」，z = -d（d 為前進距離，公尺）。
// 所有 Kenney 模型統一放大 S 倍，1 格 = S 公尺 = 1 條跑道寬。
import {SIZES} from './asset-sizes.js';

export const S = 2.5;
export const LANE = S;
export const ROW = S;
export const SEG_ROWS = 10;
export const SEG = SEG_ROWS * ROW;     // 25 m
// 依模式而定的關卡長度與結構（ES module 的 live binding：其他檔案 import 進去也會跟著變）
//   normal：1500 m，725 m 有落料口；endless：沒有落料口、一直延伸（12 km）；tutorial：950 m 的教學關
export let MODE = 'normal';
// 場景主題：factory＝工廠（第 1 章、無盡）、track＝訓練場賽道（教學）、dc＝資料中心（第 2 章）
export let THEME = 'factory';
export let LEVEL_LEN = 1500;           // 出口大門
export let LAST_SEG = LEVEL_LEN / SEG - 1;
export let PIPE_AT = 725;              // 上層樓板盡頭（落料口所在區段的末端）；沒有落料口時是 Infinity
export let PIPE_SEG = PIPE_AT / SEG;   // 這個區段起是下層樓
export let FUNNEL_D = PIPE_AT - ROW / 2; // 三個落料口的中心
export let YARDS = [[200, 350], [525, 675], [1100, 1275]];
// 無盡模式沒有終點：跑到 LOOP.at 時，整個世界無縫地「接回」LOOP.to（往回挪 5000 m，難度已經到頂、不會變簡單），
// 畫面上看得到的區段原封不動保留；接縫兩邊各留一小段不放人、不放倉儲區
export let LOOP = null;
// 每一章的難度（一章比一章難）：跑速、崩塌（追兵）速度、障礙間距（列數，越小越密）
//   Lv1 第 1 章：入門（障礙比較疏）   Lv2 第 2 章：進階   Lv3 第 3 章：困難（加上要抓時機的自動門）
export const DIFFICULTY = {
  normal: {lv: 1, label: '入門', acts: [
    {name: '警報響起', from: 0, run: 9, collapse: 7.5, spacing: [8, 10]},
    {name: '機器暴走', from: 500, run: 10.5, collapse: 9.8, spacing: [7, 9]},
    {name: '全面坍塌', from: 1050, run: 11.5, collapse: 11.4, spacing: [6, 8]}]},
  datacenter: {lv: 2, label: '進階', acts: [
    {name: '溫度上升', from: 0, run: 9.8, collapse: 8.4, spacing: [6.5, 8.5]},
    {name: '熱失控', from: 500, run: 11, collapse: 10.0, spacing: [6, 8]},
    {name: '連鎖過熱', from: 1050, run: 12, collapse: 11.5, spacing: [5, 7]}]},
  port: {lv: 4, label: '很難', acts: [
    {name: '暴風雨', from: 0, run: 10.5, collapse: 9.0, spacing: [5, 7]},
    {name: '吊車失控', from: 500, run: 12, collapse: 11.3, spacing: [4, 6]},
    {name: '大浪來襲', from: 1050, run: 13, collapse: 12.6, spacing: [4, 5]}]},
  core: {lv: 5, label: '魔王', acts: [
    {name: '', from: 0, run: 12, collapse: 11.2, spacing: [7, 9]},          // 第一條命（預測）的路上才有障礙；之後的路由魔王關自己清空
    {name: '', from: 220, run: 12.5, collapse: 11.7, spacing: [6, 8]},
    {name: '', from: 1e9, run: 12.5, collapse: 11.7, spacing: [6, 8]}]},
  // 彩蛋：後室（Backrooms）。藏起來的關卡，難度介於第 3、4 章之間
  backrooms: {lv: '?', label: '???', acts: [   // 四層：Level 0 黃色大廳 → Level 1 停車場 → Level 2 管道層 → Level 37 泳池房
    {name: '', from: 0, run: 10, collapse: 8.8, spacing: [6, 8]},
    {name: '', from: 400, run: 11, collapse: 10.2, spacing: [5.5, 7.5]},
    {name: '', from: 800, run: 12, collapse: 11.4, spacing: [5, 6.5]},
    {name: '', from: 1200, run: 12.8, collapse: 12.3, spacing: [4.5, 6]}]},
  fab: {lv: 3, label: '困難', acts: [
    {name: '權重複製', from: 0, run: 10, collapse: 8.5, spacing: [6, 8]},
    {name: '污染警報', from: 500, run: 11.5, collapse: 10.7, spacing: [5, 7]},
    {name: '全面封鎖', from: 1050, run: 12.5, collapse: 12.1, spacing: [5, 6]}]},
};
// 每一章中段的特別事件（區間內障礙比較疏，換成那一章自己的玩法）
export let EVENTS = [];
export const eventAt = d => EVENTS.find(e => d >= e.from && d < e.to) ?? null;
// 每一章中途換場景的方式（PIPE_AT 處）：
//   pipe 第 1 章：落料口 → 玻璃管下墜 → 下層樓        elevator 第 2 章：貨梯失控下墜（在車廂裡閃掉落物）→ 地下配電室
//   lift 第 3 章：設備升降平台上升 → 天花板夾層的格柵走道    hoist 第 4 章：站在貨櫃上被岸橋吊上船 → 貨輪甲板
export let TRANSIT = 'pipe', ZONE_Y = -107.3;
export function setMode(m) {
  MODE = m; THEME = m === 'tutorial' ? 'track' : m === 'datacenter' ? 'dc' : m === 'fab' ? 'fab' : m === 'port' ? 'port' : m === 'core' ? 'core' : m === 'backrooms' ? 'back' : 'factory';
  ACTS = (DIFFICULTY[m] ?? DIFFICULTY.endless).acts; EVENTS = []; TRANSIT = null; ZONE_Y = 0; LOOP = null;
  if (m === 'datacenter') { LEVEL_LEN = 1500; PIPE_AT = 750; TRANSIT = 'elevator'; ZONE_Y = -36; YARDS = [[250, 375]]; EVENTS = [{kind: 'blackout', from: 470, to: 620}]; }
  else if (m === 'fab') { LEVEL_LEN = 1500; PIPE_AT = 775; TRANSIT = 'lift'; ZONE_Y = 14; YARDS = [[250, 375]]; EVENTS = [{kind: 'showers', from: 520, to: 660}]; }
  else if (m === 'core') { LEVEL_LEN = 6000; PIPE_AT = Infinity; YARDS = []; }
  else if (m === 'backrooms') { LEVEL_LEN = 1600; PIPE_AT = Infinity; YARDS = []; }   // 彩蛋：後室（四層，每層 400 m）   // 第 5 章：打倒 FORGE-7 才結束（跑道夠長）
  else if (m === 'port') { LEVEL_LEN = 1500; PIPE_AT = 750; TRANSIT = 'hoist'; ZONE_Y = 16; YARDS = [[250, 375]]; EVENTS = []; }
  else if (m === 'endless') { LEVEL_LEN = 12000; PIPE_AT = Infinity; LOOP = {at: 11000, to: 6000}; YARDS = [[200, 350], [525, 675], [1100, 1275]]; for (let d = 1700; d < LEVEL_LEN - 300; d += R0(d)) YARDS.push([d, d + 150]); YARDS = YARDS.filter(([a, b]) => [LOOP.at, LOOP.to].every(x => b < x - 80 || a > x + 200)); }
  else if (m === 'tutorial') { LEVEL_LEN = 1150; PIPE_AT = Infinity; YARDS = []; }
  else { LEVEL_LEN = 1500; PIPE_AT = 725; TRANSIT = 'pipe'; ZONE_Y = -107.3; YARDS = [[200, 350], [525, 675], [1100, 1275]]; }
  LAST_SEG = LEVEL_LEN / SEG - 1; PIPE_SEG = PIPE_AT / SEG; FUNNEL_D = PIPE_AT - ROW / 2;
}
export const loopZone = (d, a = -70, b = 190) => !!LOOP && [LOOP.at, LOOP.to].some(x => d > x + a && d < x + b);   // 接縫附近
const R0 = d => 500 + (Math.floor(d / 7) % 4) * 75;   // 無盡模式倉儲區的間隔（固定、不依賴亂數）
export const LOWER_Y = -107.3;         // 下層樓地面高度（豎井五段玻璃管）
export const LANES = [-1, 0, 1];
export const BELT = 2.5;
export const JUMP = {speed: 10, gravity: 24};
export const PLAYER = {halfX: .3, halfZ: .28, height: 2.4};
export const GAP = {start: 9, max: 32, hit: 5};
export const LETTERS = ['M', 'L', 'P', 'O', 'W', 'E', 'R'];
export const MEZZ = {h: 2.6};   // 倉儲區的鋼構夾層平台：頂高 2.6 m（跳不上去，要走樓梯），下方是貨架
export const baseYOf = segIndex => (segIndex >= PIPE_SEG ? ZONE_Y : 0);
export const zoneOf = d => (d >= PIPE_AT ? 1 : 0);   // 0：前半段場景  1：換場景之後

// 無盡模式維持原本（v12 第 1 章）的密度；故事章節用 DIFFICULTY
DIFFICULTY.endless = {lv: 0, label: '', acts: [
  {name: '警報響起', from: 0, run: 9, collapse: 7.5, spacing: [7, 9]},
  {name: '機器暴走', from: 500, run: 10.5, collapse: 9.8, spacing: [6, 8]},
  {name: '全面坍塌', from: 1050, run: 11.5, collapse: 11.4, spacing: [5, 7]}]};
DIFFICULTY.tutorial = DIFFICULTY.endless;
export let ACTS = DIFFICULTY.normal.acts;
export const actAt = d => ACTS.reduce((a, act, i) => (d >= act.from ? i : a), 0);
// 無盡模式：第三幕之後每多跑 1000 m 就更快、障礙更密（4000 m 以後是 1.6 倍密度、跑速 +4）
export const endlessK = d => (MODE === 'endless' ? Math.min(1, Math.max(0, (d - 1050) / 4000)) : 0);
export function actParams(d) {
  const A = ACTS[actAt(d)], k = endlessK(d);
  if (!k) return A;
  return {...A, run: A.run + 4 * k, collapse: A.collapse + 3.9 * k, spacing: [Math.max(3, Math.round(A.spacing[0] - 2 * k)), Math.max(4, Math.round(A.spacing[1] - 2.4 * k))]};
}

// 倉儲區（跑道換成水泥地與走道標線，兩側是棧板貨架，中間有長長的鋼構夾層平台、堆高機）
const inYard = d => YARDS.some(([a, b]) => d >= a && d < b);

const ZONES = [
  [[1, 0, 0], [0, 0, 1], [0, 1, 0]],
  [[1, 0, -1], [-1, 0, 1], [0, 1, 0], [1, 0, 0], [0, 0, 1]],
  [[1, -1, 0], [0, -1, 1], [-1, 1, 0], [0, 1, -1], [1, 0, 1]],
];

export function rng(seed) {
  let a = seed >>> 0;
  const next = () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  next.int = (lo, hi) => lo + Math.floor(next() * (hi - lo + 1));
  next.pick = arr => arr[Math.floor(next() * arr.length)];
  return next;
}

// three.js 繞 Y 旋轉 k*90°：x' = x cos + z sin，z' = -x sin + z cos
export function aabb(p) {
  const [mn, mx] = SIZES[p.a];
  const s = p.s ?? S, sy = p.sy ?? s;
  let x0 = mn[0] * s, x1 = mx[0] * s, z0 = mn[2] * s, z1 = mx[2] * s;
  const k = ((p.r ?? 0) % 4 + 4) % 4;
  if (k === 1) [x0, x1, z0, z1] = [z0, z1, -x1, -x0];
  else if (k === 2) [x0, x1, z0, z1] = [-x1, -x0, -z1, -z0];
  else if (k === 3) [x0, x1, z0, z1] = [-z1, -z0, x0, x1];
  return {x0: p.x + x0, x1: p.x + x1, y0: (p.y ?? 0) + mn[1] * sy, y1: (p.y ?? 0) + mx[1] * sy, z0: p.z + z0, z1: p.z + z1};
}
export function overlap(a, b, eps = .02) {
  return a.x0 < b.x1 - eps && a.x1 > b.x0 + eps && a.y0 < b.y1 - eps && a.y1 > b.y0 + eps && a.z0 < b.z1 - eps && a.z1 > b.z0 + eps;
}

// ---- 障礙模板（每列左中右；同一時間只需要一個動作）----
// c 低貨箱  S 高貨堆  H 料斗  P 沖床  X 橫向輸送帶  Y 載貨輸送帶
// K 旋轉吊臂掃過的範圍（吊臂在 K 那一側）  F 天花板塌落（會在你接近時砸下來）
// W 鏈條斷掉、甩下來垂在跑道上的長吊燈（換道）
// V 跑道旁疊著的貨櫃，上層從側面翻倒、橫躺在最外側跑道（換道）；只用最邊的兩條跑道
// Q 跑道旁的貨架從側面倒進最外側跑道，貨物散落（跳上去或換道）
// 教學關：一次只教一種東西。每一課：快到之前暫停、鏡頭帶你看那個東西並說明 → 讓你自己試（接近時放慢，做對了才恢復）
//   rows：放在 d 公尺處的障礙；need：path＝要站在那一列空著的跑道、jump＝要跳、dodge＝要閃開工人；peek：說明時鏡頭看的位置
// 教學只教「怎麼應付」，不幫每種東西取名字（每一章的東西長得都不一樣，但應付的方法都一樣）
export const TUTORIAL = {
  end: 1090,
  lessons: [
    {id: 'lane', d: 70, rows: ['.S.'], need: 'path', title: '擋路就換跑道', desc: '前面有東西擋住你的跑道。往左或往右，換到沒有東西的跑道。', keys: ['←', '→']},
    {id: 'gear', d: 140, gears: true, title: '撿齒輪', desc: '金色齒輪撿起來會存起來，數量在左上角。', keys: []},
    {id: 'jump', d: 205, rows: ['ccc'], need: 'jump', title: '矮的跳過去', desc: '矮的東西整排擋住的時候，往上跳過去。', keys: ['↑']},
    {id: 'tall', d: 275, rows: ['S.S'], need: 'path', title: '高的跳不過', desc: '高的東西跳不過去。找沒有東西的那條跑道過去。', keys: ['←', '→']},
    {id: 'drop', d: 345, rows: ['F.F'], need: 'path', title: '小心上面', desc: '地上出現紅框（或影子），就是上面會有東西掉下來。趕快換到別的跑道。', keys: ['←', '→']},
    {id: 'stairs', d: 415, rows: ['.R.', '.R.', ...Array(12).fill('.T.')], title: '可以爬上去的平台', desc: '有階梯的高台可以走上去，在上面跑。高台的側面爬不上去。', keys: []},
    {id: 'lamp', d: 530, rows: ['W.W'], need: 'path', title: '會甩下來的東西', desc: '上面吊著的東西，一邊鬆掉就會甩下來擋住跑道。跳不過，要換道。', keys: ['←', '→']},
    {id: 'container', d: 605, rows: ['V.V', 'V.V', 'V.V'], need: 'path', title: '旁邊會倒下來', desc: '地上出現紅色斜線，就是旁邊的東西要倒到這條跑道上。快離開！', keys: ['←', '→']},
    {id: 'chase', d: 690, npc: 'chase', need: 'dodge', title: '後面有人衝過來', desc: '你的跑道發紅光、頭上出現「!」，就是有人從後面衝過來。換道讓他過去。', keys: ['←', '→']},
    {id: 'oncoming', d: 765, npc: 'oncoming', need: 'dodge', title: '前面有人跑過來', desc: '前面的跑道出現紅色「!」，就是有人正對著你跑過來。換道閃開。', keys: ['←', '→']},
    {id: 'tokens', d: 845, letters: [850, 862, 874, 886, 898, 910, 922], title: '收集字母', desc: '收齊 M L P O W E R 七個字母，畫面上會出現一串箭頭，照著做（左、右、跳）。', keys: []},
    {id: 'armor', armor: true, title: '穿上裝甲', desc: '做對了就會穿上裝甲：可以飛、不會受傷，撞到的東西會碎掉，附近的齒輪會自己飛過來。', keys: []},
    {id: 'smash', d: 1010, rows: ['S.S', '...', '...', '.S.', '...', '...', 'SS.'], title: null},
  ],
};
// 第 2 章資料中心的障礙：
//   c 裝新伺服器的紙箱（跳）  S 疊高的伺服器紙箱（換道）  Z 地面安全雷射（跳）  J 熱通道的出風口噴熱氣（換道）
//   Q 機櫃從側面倒進最外側跑道（跳上去或換道）  W 斷掉的 LED 燈條甩下來（換道）  F 天花板線槽掉下來（換道）  H 伺服器升降機（換道）
const PATTERNS_DC = [
  {act: 0, rows: ['c..']}, {act: 0, rows: ['.S.']}, {act: 0, rows: ['ZZZ']}, {act: 0, rows: ['S.c']}, {act: 0, rows: ['J..']},
  {act: 0, rows: ['SS.']}, {act: 0, rows: ['.J.']}, {act: 0, rows: ['G..']}, {act: 0, rows: ['.G.']}, {act: 0, rows: ['G.S']}, {act: 0, rows: ['cG.']},   // G：高架地板被掀開的維修孔（跳）
  {act: 0, w: 3, rows: ['U..']}, {act: 0, w: 2, rows: ['E..']}, {act: 0, w: 2, rows: ['U.E']}, {act: 1, w: 2, rows: ['UU.']}, {act: 1, w: 2, rows: ['U.U']}, {act: 1, rows: ['.E.', '...', '...', 'U..']},
  {act: 2, w: 2, rows: ['UUE']}, {act: 2, rows: ['U..', '...', '...', '..U']}, {act: 2, rows: ['EE.', '...', '...', '.UU']},   // 無人機投射的：U 全像防火牆（換道）  E EMP 地雷（跳）
 
  {act: 1, rows: ['Q..', 'Q..']}, {act: 1, rows: ['ZZZ', '...', '...', '.S.']}, {act: 1, rows: ['J.S']}, {act: 1, rows: ['W..']}, {act: 1, rows: ['F..']},
  {act: 1, rows: ['H..']}, {act: 1, rows: ['c.J']}, {act: 1, rows: ['.F.']}, {act: 1, rows: ['GG.']}, {act: 1, rows: ['J.G']},
  {act: 2, rows: ['JJ.']}, {act: 2, rows: ['Q.W', 'Q..']}, {act: 2, rows: ['ZZZ', '...', '...', 'S.S']}, {act: 2, rows: ['S.J']}, {act: 2, rows: ['F.c']},
  {act: 2, rows: ['.S.', '...', '...', 'J.J']}, {act: 2, rows: ['G.G', '...', '...', '.S.']},
];
// 第 3 章晶圓廠無塵室：
//   c 晶圓搬運推車（跳）  S 移動式量測機台（換道）  F 天花板搬運車放下晶圓盒（地上先出現影子，換道）
//   K 揮動的晶圓機械手臂（走離它最遠的跑道）  D 風淋室自動門（三條跑道各一扇，輪流開關：走開著的那扇）
//   Q 晶圓儲存塔從側面倒下（跳上去或換道）  W 鬆脫的層流罩燈板甩下來（換道）  H 停著的搬運機器人（換道）
const PATTERNS_FAB = [
  {act: 0, rows: ['c..']}, {act: 0, rows: ['.S.']}, {act: 0, rows: ['DDD']}, {act: 0, rows: ['S.c']}, {act: 0, rows: ['F..']},
  {act: 0, rows: ['.KK', '.KK', '.KK'], crane: 1}, {act: 0, rows: ['H..']},
  {act: 1, rows: ['KK.', 'KK.', 'KK.'], crane: -1}, {act: 1, rows: ['DDD', '...', '...', '...', '...', '.S.']}, {act: 1, rows: ['Q..', 'Q..']}, {act: 1, rows: ['W..']},
  {act: 1, rows: ['F.F']}, {act: 1, rows: ['c.S']}, {act: 1, rows: ['.F.', '...', '...', 'S..']},
  {act: 2, rows: ['DDD', '...', '...', '...', '...', '...', 'F.F']}, {act: 2, rows: ['Q.W', 'Q..']}, {act: 2, rows: ['S.S']}, {act: 2, rows: ['.FS']},
  {act: 2, rows: ['W.c']}, {act: 2, rows: ['DDD', '...', '...', '...', '...', '...', '...', 'DDD']},
];
// 特別事件區間裡用的模板（比較疏、只用那一章的招牌障礙）
const EVENT_PATTERNS = {
  blackout: [{rows: ['J..']}, {rows: ['.J.']}, {rows: ['ZZZ']}, {rows: ['J.J']}, {rows: ['c..']}],
  showers: [{rows: ['DDD']}, {rows: ['DDD']}, {rows: ['DDD', '...', '...', '...', '...', '...', '...', 'DDD']}],
};
// 第 2 章後半：地下配電室（B4）
//   c 電纜盤（跳）  S 配電盤（換道；撞到會往前倒）  J 地上的接線箱電弧閃絡（先冒藍色火花，換道）  Z 垂下來的電纜束（跳）
//   Q 倒下的電池櫃  W 甩下來的匯流排槽  F 掉下來的電纜架  H 電池搬運車
const PATTERNS_DCB = [
  {act: 0, rows: ['c..']}, {act: 0, rows: ['.S.']}, {act: 0, rows: ['ZZZ']}, {act: 0, rows: ['J..']}, {act: 0, rows: ['S.c']},
  {act: 1, rows: ['J.J']}, {act: 1, rows: ['Q..', 'Q..']}, {act: 1, rows: ['W..']}, {act: 1, rows: ['ZZZ', '...', '...', '.S.']}, {act: 1, rows: ['H..']}, {act: 1, rows: ['.F.']},
  {act: 2, rows: ['JS.']}, {act: 2, rows: ['Q.W', 'Q..']}, {act: 2, rows: ['S.S']}, {act: 2, rows: ['F.c']}, {act: 2, rows: ['.J.', '...', '...', 'S.J']},
];
// 第 3 章後半：天花板夾層（層流罩上方的格柵走道，往下看得到無塵室）
//   G 走道上缺了一段格柵（跳過去；三條一起缺就一定要跳）  c 新的濾網箱（跳）  S 移動式工作梯（換道；撞到會往前倒）
//   F 掉下來的風管  W 甩下來的電纜架
const PATTERNS_FABU = [
  {act: 0, rows: ['G..']}, {act: 0, rows: ['c..']}, {act: 0, rows: ['.S.']}, {act: 0, rows: ['GGG']}, {act: 0, rows: ['S.G']},
  {act: 1, rows: ['GGG', '...', '...', '.S.']}, {act: 1, rows: ['W..']}, {act: 1, rows: ['.F.']}, {act: 1, rows: ['G.G']}, {act: 1, rows: ['c.S']},
  {act: 2, rows: ['GGG', '...', '...', 'S.S']}, {act: 2, rows: ['F.F']}, {act: 2, rows: ['W.G']}, {act: 2, rows: ['GG.', '...', '...', '.GG']}, {act: 2, rows: ['S.c']},
];
// 第 4 章貨櫃碼頭（暴風雨夜，前半：貨櫃堆場與岸壁）
//   c 空的貨櫃拖板車（跳）  S 疊兩層的液體桶（IBC，換道）  F 岸橋放下的 10 呎貨櫃（地上先出現影子，換道）
//   Q 被風吹倒的照明燈塔  W 吊車上甩下來的燈架  H 停著的正面吊  Z 橫過路面的繫纜繩（跳）  J 地下水管爆開、人孔蓋噴水（先冒水，換道）
const PATTERNS_PORT = [
  {act: 0, rows: ['c..']}, {act: 0, rows: ['.S.']}, {act: 0, rows: ['F..']}, {act: 0, rows: ['ZZZ']}, {act: 0, rows: ['S.c']}, {act: 0, rows: ['H..']},
  {act: 1, rows: ['F.F']}, {act: 1, rows: ['Q..', 'Q..']}, {act: 1, rows: ['W..']}, {act: 1, rows: ['J..']}, {act: 1, rows: ['ZZZ', '...', '...', '.S.']}, {act: 1, rows: ['.F.', '...', '...', 'S..']},
  {act: 2, rows: ['J.J']}, {act: 2, rows: ['Q.W', 'Q..']}, {act: 2, rows: ['S.S']}, {act: 2, rows: ['FS.']}, {act: 2, rows: ['.J.', '...', '...', 'F.F']},
];
// 第 4 章後半：貨輪甲板（船會隨浪搖晃）
//   O 船身大幅傾斜（整排：地面上的人會被往低的一側滑一條跑道；跳起來就不會滑）  J 甲板上破掉的消防水管噴水  Z 綁貨櫃的鋼索（跳）
//   c 艙口蓋的低矮邊框（跳）  S 冷凍貨櫃的機組（換道）  F 從甲板貨櫃堆上掉下來的貨櫃
const PATTERNS_SHIP = [
  {act: 0, rows: ['c..']}, {act: 0, rows: ['OOO', '...', '...', '...']}, {act: 0, rows: ['.S.']}, {act: 0, rows: ['ZZZ']}, {act: 0, rows: ['J..']},
  {act: 1, rows: ['OOO', '...', '...', '...', '.S.']}, {act: 1, rows: ['J.J']}, {act: 1, rows: ['F..']}, {act: 1, rows: ['c.S']},
  {act: 2, rows: ['OOO', '...', '...', '...', 'S.S']}, {act: 2, rows: ['J.S']}, {act: 2, rows: ['F.F']}, {act: 2, rows: ['.J.', '...', '...', 'ZZZ']},
];
// 第 5 章：在 FORGE-7 腦袋裡的資料跑道上，障礙很少（主要是它的攻擊）：c 矮的資料方塊（跳）  S 高的資料柱（換道）
// 第 5 章魔王：c 資料方塊（跳）  S 資料柱（換道）  Z 權重雷射（橫跨三條，跳）  G 資料被丟掉的洞（dropout，跳）  J 梯度爆炸的光柱（先發亮再噴出，換道）
// 彩蛋：後室。c 紙箱和「小心地滑」牌（跳）  S 辦公室隔板／柱子（換道）  G 地毯破洞（跳）  Z 橫倒的水管（跳）  J 天花板塌下來（先閃再掉，換道）
const PATTERNS_BACK = [
  {act: 0, rows: ['c..']}, {act: 0, rows: ['.S.']}, {act: 0, rows: ['S.c']}, {act: 0, rows: ['G..']}, {act: 0, rows: ['..S']}, {act: 0, rows: ['ZZZ']},
  {act: 1, rows: ['S.G']}, {act: 1, rows: ['.J.']}, {act: 1, rows: ['J..']}, {act: 1, rows: ['SS.']}, {act: 1, rows: ['.SS']}, {act: 1, rows: ['G.G']}, {act: 1, rows: ['S..', '...', '...', '..S']},
  {act: 2, rows: ['SJ.']}, {act: 2, rows: ['.JS']}, {act: 2, rows: ['S.S']}, {act: 2, rows: ['cGc']}, {act: 2, rows: ['ZZZ', '...', '...', 'S.S']}, {act: 2, rows: ['J.J']},
  {act: 3, rows: ['GGG']}, {act: 3, rows: ['G.G', '...', '...', '.S.']}, {act: 3, rows: ['GS.']}, {act: 3, rows: ['.SG']}, {act: 3, rows: ['ZZZ', '...', '...', 'G.G']},
];
const PATTERNS_CORE = [
  {act: 0, rows: ['c..']}, {act: 0, rows: ['.S.']}, {act: 0, rows: ['S.c']}, {act: 0, rows: ['ccc']}, {act: 0, rows: ['..S']}, {act: 0, rows: ['ZZZ']},
  {act: 1, rows: ['G..']}, {act: 1, rows: ['.G.']}, {act: 1, rows: ['S.G']}, {act: 1, rows: ['J..']}, {act: 1, rows: ['..J']}, {act: 1, rows: ['.SS']}, {act: 1, rows: ['G.G']}, {act: 1, rows: ['S..', '...', '...', '..S']},
  {act: 2, rows: ['SJ.']}, {act: 2, rows: ['.JS']}, {act: 2, rows: ['GSG']}, {act: 2, rows: ['S.S']}, {act: 2, rows: ['ZZZ', '...', '...', 'S.S']}, {act: 2, rows: ['J.J']}, {act: 2, rows: ['cGc']}, {act: 2, rows: ['GGG']},
];
const POOLS = {back: [PATTERNS_BACK, PATTERNS_BACK], core: [PATTERNS_CORE, PATTERNS_CORE], factory: [null, null], dc: [PATTERNS_DC, PATTERNS_DCB], fab: [PATTERNS_FAB, PATTERNS_FABU], port: [PATTERNS_PORT, PATTERNS_SHIP]};
const PATTERNS = [
  {act: 0, rows: ['S..']},
  {act: 0, rows: ['c..']},
  {act: 0, rows: ['XXX']},
  {act: 0, rows: ['H..']},
  {act: 0, rows: ['SS.']},
  {act: 0, rows: ['.KK', '.KK', '.KK'], crane: 1},
  {act: 1, rows: ['S.c']},
  {act: 1, rows: ['P..']},
  {act: 1, rows: ['YYY']},
  {act: 1, rows: ['F..']},
  {act: 1, rows: ['S..', '...', '...', '..S']},
  {act: 1, rows: ['c.S', '...', '...', '.c.']},
  {act: 1, rows: ['KK.', 'KK.', 'KK.'], crane: -1},
  {act: 1, rows: ['W..']},
  {act: 1, rows: ['V..', 'V..', 'V..']},
  {act: 1, rows: ['Q..', 'Q..']},
  {act: 2, rows: ['W.c']},
  {act: 2, rows: ['V..', 'V..', 'V.S']},
  {act: 2, rows: ['Q.W', 'Q..']},
  {act: 2, rows: ['S.S']},
  {act: 2, rows: ['PS.']},
  {act: 2, rows: ['F.F']},
  {act: 2, rows: ['.FS']},
  {act: 2, rows: ['XXX', '...', '...', '...', '...', 'S.S']},
];

const WALL_X = 16.25;

export function buildLevel(seed = 1) {
  const R = rng(seed);
  const reserved = {L: new Set(), R: new Set(), G: new Set(), X: new Set(), XC: new Set(), NG: new Set()}; // X：橫向輸送帶所在列（走道上的工人要跳過）
  const segCount = LAST_SEG + 1;
  const segs = Array.from({length: segCount}, (_, i) => ({i, d0: i * SEG, baseY: baseYOf(i), belts: [0, 0, 0], yard: false, obstacles: [], decor: [], reserved}));
  const rowsTotal = segCount * SEG_ROWS;
  const rowOf = d => Math.floor(d / ROW);
  const reserveRows = (a, b, sides = ['L', 'R', 'G']) => { for (let k = a; k <= b; k++) for (const s of sides) reserved[s].add(k); };
  reserveRows(rowOf(LEVEL_LEN) - 3, rowOf(LEVEL_LEN) + 30);
  if (Number.isFinite(PIPE_AT)) {
    reserveRows(rowOf(PIPE_AT) - 2, rowOf(PIPE_AT) + 2);
    reserveRows(rowOf(PIPE_AT) - 6, rowOf(PIPE_AT) - 1, ['G']); // 落料口前後不放走道東西
  }
  reserveRows(-10, 5, ['R', 'G']); // 起點右側：工作站輸送線與主頁鏡頭的位置

  // 1) 傳送帶分區；調車場、落料口附近停止
  let seg = 0, last = null;
  while (seg < segCount) {
    const act = actAt(seg * SEG), len = seg === 0 ? 4 : R.int(3, 5);
    const belts = seg === 0 ? [0, 0, 0] : R.pick(ZONES[Math.min(act, 2)].filter(b => b.join() !== last));
    last = belts.join();
    for (let i = seg; i < Math.min(segCount, seg + len); i++) segs[i].belts = belts;
    seg += len;
  }
  for (const sg of segs) {
    sg.yard = inYard(sg.d0 + 1) && inYard(sg.d0 + SEG - 1);
    if (sg.yard || Math.abs(sg.d0 + SEG / 2 - PIPE_AT) < 40) sg.belts = [0, 0, 0];
  }
  if (LOOP) for (let k = -6; k < 12; k++) { const hi = segs[LOOP.at / SEG + k], lo = segs[LOOP.to / SEG + k]; if (hi && lo) lo.belts = hi.belts; }   // 接縫兩邊的傳送帶一樣
  const yardRows = new Set();
  for (const sg of segs) if (sg.yard) for (let k = 0; k < SEG_ROWS; k++) yardRows.add(sg.i * SEG_ROWS + k);

  // 2) 一般障礙
  const grid = Array.from({length: rowsTotal}, () => ['.', '.', '.']);
  const craneAt = new Map();
  let row = 8, prev = null;
  const stopRow = rowOf(LEVEL_LEN - 30);
  const QUIET = MODE === 'backrooms' ? [400, 800, 1200] : [];   // 後室換層的地方前後留空（那裡霧很濃、畫面被雜訊蓋住）
  const blockedZone = r => (r * ROW > PIPE_AT - 45 && r * ROW < PIPE_AT + 20) || QUIET.some(q => r * ROW > q - 30 && r * ROW < q + 14) || loopZone(r * ROW, 95, 165);   // 無盡模式：接縫（新舊區段相接的地方）前後不放障礙
  if (MODE === 'tutorial') { for (const L of TUTORIAL.lessons) (L.rows ?? []).forEach((r, k) => { grid[rowOf(L.d) + k] = r.split(''); }); row = stopRow; }
  while (row < stopRow) {
    if (blockedZone(row) || yardRows.has(row)) { row++; continue; }
    const act = actAt(row * ROW), ev = eventAt(row * ROW);
    const pool = (POOLS[THEME]?.[zoneOf(row * ROW)] ?? PATTERNS).filter(p => p.act <= act && p !== prev);
    const p = ev ? R.pick(EVENT_PATTERNS[ev.kind]) : R.pick(pool.flatMap(q => Array((q.act === act ? 2 : 1) * (q.w ?? 1)).fill(q)));
    const span = Array.from({length: p.rows.length + 4}, (_, k) => row + k);
    if (span.some(k => blockedZone(k) || yardRows.has(k))) { row++; continue; }
    if (p.crane && [-4, -3, -2, -1, 0, 1, 2, 3, 4, 5, 6].some(k => reserved[p.crane > 0 ? 'R' : 'L'].has(row + k))) { row++; continue; }
    prev = p;
    const cross = p.rows.some(r => /[XYK]/.test(r)), sideEv = p.rows.some(r => /[VQ]/.test(r));
    const flip = !cross && R() < .5, shift = cross || sideEv ? 0 : R.int(0, 2);
    for (let k = 0; k < p.rows.length; k++) {
      let cells = p.rows[k].split('');
      if (flip) cells.reverse();
      cells = cells.map((_, i) => cells[(i + shift) % 3]);
      grid[row + k] = cells;
    }
    if (p.crane) {
      craneAt.set(row + 1, p.crane);
      for (let k = row - 4; k <= row + 6; k++) { reserved[p.crane > 0 ? 'R' : 'L'].add(k); reserved.G.add(k); }
    }
    row += p.rows.length + Math.round(R.int(...actParams(row * ROW).spacing)) + (ev ? 3 : 0);   // 間距可能是小數（例如 6.5），列號一定要是整數
  }

  // 3) 調車場：長列車（走斜坡上車頂、在車頂間換道），有時旁邊有迎面而來的列車
  const trains = [];
  for (const [a, b] of YARDS) {
    let r = rowOf(a) + 3;
    const end = rowOf(b) - 4;
    const act = actAt(a);
    let moving = act >= 1 ? R.pick([0, 2]) : -1; // 迎面堆高機的走道：只用最邊的跑道，不會把倉儲區切成兩半
    if (moving >= 0) {
      for (let k = rowOf(a); k < rowOf(b); k++) grid[k][moving] = 'M';
      trains.push({moving: true, lane: moving - 1, from: rowOf(a), to: rowOf(b), rows: 20});
    }
    while (r < end - 12) {
      const lanes = [0, 1, 2].filter(l => l !== moving);
      const A = R.pick(lanes);
      const nA = R.int(2, 4);
      const rampA = 2;
      if (r + rampA + nA * 5 > end) break;
      for (let k = 0; k < rampA; k++) grid[r + k][A] = 'R';
      for (let k = 0; k < nA * 5; k++) grid[r + rampA + k][A] = 'T';
      // 旁邊一列較晚出現的列車，可從車頂跳過去
      const B = lanes.find(l => Math.abs(l - A) === 1 && l !== A);
      if (B !== undefined && R() < .75) {
        const start = r + rampA + 5 * R.int(1, nA - 1), nB = R.int(2, 3);
        if (start + nB * 5 <= end) {
          for (let k = 0; k < nB * 5; k++) grid[start + k][B] = 'T';
        }
      }
      // 地面空跑道偶爾放貨堆
      r += rampA + nA * 5 + R.int(5, 8);
    }
  }
  // 中後期：迎面衝來的工人。整段跑道標成 N（不能走），另一條跑道保證全程通暢
  repairGrid(grid);
  // 標上去之後整張圖仍要有解（例如不能把唯一的換道路線切斷），不行就取消這一次
  const tryMark = (i, a, n) => {
    const old = Array.from({length: n}, (_, q) => grid[a + q][i]);
    for (let q = 0; q < n; q++) grid[a + q][i] = 'N';
    if (solvable(grid) < 0) return true;
    old.forEach((c, q) => { grid[a + q][i] = c; }); return false;
  };
  // 中後期：從身後衝上來的工人（和我們同方向）。他追上我們的那一段跑道標成 N，另一條跑道保證通暢
  const chasers = [];
  let nextCh = MODE === 'tutorial' || MODE === 'core' || MODE === 'backrooms' ? Infinity : rowOf(430);
  for (let r = nextCh; r < rowOf(LEVEL_LEN - 70); r++) {
    if (r < nextCh || Array.from({length: 30}, (_, q) => r - 8 + q).some(q => yardRows.has(q) || blockedZone(q) || loopZone(q * ROW, -90, 200))) continue;
    const span = (k, a, n) => Array.from({length: n}, (_, q) => grid[r + a + q]?.[k]);
    const cand = [0, 1, 2].filter(i => span(i, -5, 19).every(c => c === '.') && span(i, -18, 40).every(c => c !== 'D') && [0, 1, 2].some(j => j !== i && span(j, -3, 19).every(c => !blocks(c) && c !== 'T' && c !== 'R')));
    if (!cand.length) continue;
    const i = R.pick(cand);
    if (!tryMark(i, r, 14)) continue;
    chasers.push({lane: i, from: r, catchRow: r + 7});
    nextCh = r + R.int(46, 72);
  }
  const oncoming = [];
  let nextOn = MODE === 'tutorial' || MODE === 'core' || MODE === 'backrooms' ? Infinity : rowOf(560);
  for (let r = nextOn; r < rowOf(LEVEL_LEN - 70); r++) {
    if (r < nextOn || Array.from({length: 24}, (_, q) => r - 3 + q).some(q => yardRows.has(q) || blockedZone(q) || loopZone(q * ROW, -90, 200))) continue;
    const span = k => Array.from({length: 18}, (_, q) => grid[r - 2 + q]?.[k]);
    const cand = [0, 1, 2].filter(i => span(i).every(c => c === '.') && [0, 1, 2].some(j => j !== i && span(j).every(c => !blocks(c) && c !== 'T' && c !== 'R')));
    if (!cand.length) continue;
    const i = R.pick(cand);
    if (!tryMark(i, r, 16)) continue;
    oncoming.push({lane: i, from: r, to: r + 16});
    nextOn = r + R.int(26, 44);
  }
  for (let r = 0; r < Math.min(grid.length, rowOf(70)); r++) grid[r] = grid[r].map(c => (c === 'U' ? 'S' : c === 'E' ? 'c' : c));   // 開場時無人機還沒到前面：最前面 70 m 換成一般的障礙
  repairGrid(grid);
  if (!globalThis.__noTrapFix) removeTraps(grid, craneAt);

  const segOfRow = r => segs[Math.floor(r / SEG_ROWS)];
  const zOfRow = r => -(r * ROW + ROW / 2);
  for (let r = 0; r < rowsTotal; r++) {
    const cells = grid[r];
    const sg = segOfRow(r), z = zOfRow(r);
    if (cells[0] === 'X' || cells[0] === 'Y') { addCrossbelt(sg, z, cells[0] === 'Y', R); continue; }
    if (cells.includes('P')) addGantry(sg, z, true);
    cells.forEach((c, li) => {
      if ('cSHPFJ'.includes(c)) addObstacle(sg, c, LANES[li], z, R, r);
      if (c === 'G') { const o = {kind: 'G', x: LANES[li] * LANE, z, lane: LANES[li], parts: [], boxes: [{x: LANES[li] * LANE, z, halfX: 1.0, halfZ: 1.0, bottom: -3, top: .05, hole: true}]}; sg.obstacles.push(o); }
      if (c === 'O' && li === 0) { const o = {kind: 'O', x: 0, z, lane: 0, dir: R() < .5 ? -1 : 1, parts: [], boxes: []}; sg.obstacles.push(o); }
      if (c === 'D' && li === 0) { const o = {kind: 'D', x: 0, z, parts: [], boxes: [], lane: 0, phase: (r * .29) % 1}; o.parts.push({gen: 'showerGate', proxy: true, x: 0, z, bb: [10.6, 3.4, .8]}); sg.obstacles.push(o); reserveSides(sg, z); }
      if (c === 'Z' && li === 0) { const o = {kind: 'Z', x: 0, z, parts: [], boxes: [box(0, z, 9, .85, .5)], lane: 0}; o.parts.push({gen: 'laserPosts', proxy: true, x: 0, z, bb: [9.4, 1.2, .5]}); sg.obstacles.push(o); }
      // 一整段（連續幾列）的 V／Q 只放一個
      if ((c === 'V' || c === 'Q') && grid[r - 1]?.[li] !== c) { let n = 0; while (grid[r + n]?.[li] === c) n++; addSideFall(sg, c, LANES[li], -(r * ROW + n * ROW / 2), n, R); }
      if (c === 'W') addLamp(sg, LANES[li], z, R);
      if (c === 'U') sg.obstacles.push({kind: 'U', x: LANES[li] * LANE, z, lane: LANES[li], parts: [], boxes: [{x: LANES[li] * LANE, z, halfX: 1.0, halfZ: .3, bottom: 0, top: 2.6}]});   // 第 2 章：無人機投射的全像防火牆（換道）
      if (c === 'E') sg.obstacles.push({kind: 'E', x: LANES[li] * LANE, z, lane: LANES[li], parts: [], boxes: [{x: LANES[li] * LANE, z, halfX: .85, halfZ: .85, bottom: 0, top: .95}]});   // EMP 地雷（跳）
    });
    if (craneAt.has(r)) addCrane(sg, z, craneAt.get(r), R);
  }
  // 列車依修正後的格子重建（修正可能把車頭改成斜坡）
  for (let li = 0; li < 3; li++) {
    let r = 0;
    while (r < rowsTotal) {
      if (grid[r][li] !== 'R' && grid[r][li] !== 'T') { r++; continue; }
      const start = r; let ramp = 0;
      while (r < rowsTotal && grid[r][li] === 'R') { ramp++; r++; }
      const t0 = r;
      while (r < rowsTotal && grid[r][li] === 'T') r++;
      if (r > t0) trains.push({lane: li - 1, from: start, ramp, rows: r - t0});
    }
  }
  for (const t of trains) addTrain(segOfRow(t.from), t);

  // 收集品（金色齒輪）：沿著空跑道排一排，或放在平台頂上
  for (const sg of segs) sg.gears = [], sg.npcs = [];
  let nextGear = 10;
  for (let r = 10; r < rowsTotal - 12; r++) {
    if (r < nextGear || (r * ROW > PIPE_AT - 45 && r * ROW < PIPE_AT + 25)) continue;
    const lanes = [0, 1, 2].filter(i => Array.from({length: 7}, (_, k) => grid[r + k][i]).every(c => c === '.' || c === 'T'));
    if (!lanes.length) continue;
    const i = R.pick(lanes);
    for (let k = 0; k < 7; k++) { const rr = r + k, c = grid[rr][i]; segOfRow(rr).gears.push({x: LANES[i] * LANE, y: (c === 'T' ? MEZZ.h : 0) + 1.1, z: zOfRow(rr)}); }
    nextGear = r + 7 + R.int(4, 12);
  }
  // 字母 M L P O W E R：每種都撿到一個就能啟動「神經同步」。依序洗牌放置（同一輪七個字母都會出現）
  for (const sg of segs) sg.letters = [];
  if (MODE === 'tutorial') {
    // 教學關只有指定的東西：一排教學用的齒輪、照順序的七個字母
    for (const sg of segs) sg.gears = [];
    for (let d = 145; d < 185; d += 2.5) for (const x of [-LANE, 0, LANE]) segOfRow(rowOf(d)).gears.push({x, y: 1.25, z: -d});
    TUTORIAL.lessons.find(L => L.letters).letters.forEach((d, k) => { segOfRow(rowOf(d)).letters.push({ch: LETTERS[k], fixed: true, x: 0, y: 1.45, z: zOfRow(rowOf(d))}); });
  }
  let bag = [], nextL = MODE === 'tutorial' || MODE === 'core' ? Infinity : rowOf(80);   // 魔王關沒有字母（不會中途變身）
  for (let r = nextL; r < rowOf(LEVEL_LEN - 60); r++) {
    if (r < nextL || (r * ROW > PIPE_AT - 50 && r * ROW < PIPE_AT + 30)) continue;
    const lanes = [0, 1, 2].filter(i => [-1, 0, 1].every(k => grid[r + k]?.[i] === '.' || (grid[r + k]?.[i] === 'T' && grid[r]?.[i] === 'T')));
    if (!lanes.length) continue;
    if (!bag.length) { bag = [...LETTERS]; for (let k = bag.length - 1; k > 0; k--) { const j = R.int(0, k); [bag[k], bag[j]] = [bag[j], bag[k]]; } }
    const i = R.pick(lanes), x = LANES[i] * LANE, z = zOfRow(r);
    segOfRow(r).letters.push({ch: bag.pop(), x, y: (grid[r][i] === 'T' ? MEZZ.h : 0) + 1.45, z});
    for (const sg of [segOfRow(r - 1), segOfRow(r), segOfRow(r + 1)]) if (sg) sg.gears = sg.gears.filter(q => q.x !== x || Math.abs(q.z - z) > 2.6);
    nextL = r + R.int(22, 32);
  }
  for (const o of oncoming) segOfRow(o.from).oncoming = [...(segOfRow(o.from).oncoming ?? []), {lane: LANES[o.lane], zNear: zOfRow(o.from), zFar: zOfRow(o.to)}];
  // 身後衝上來的工人：在玩家剛好跑到 catchD 時追上；觸發時他在身後畫面外
  for (const c of chasers) { const sg = segOfRow(c.from - 12); (sg.chasers ??= []).push({lane: LANES[c.lane], catchD: c.catchRow * ROW + ROW / 2}); }
  // 每段的障礙最遠延伸到哪裡（長平台、堆高機走道會跨好幾段；在那之前這一段不能卸載）
  for (const sg of segs) sg.reach = Math.max(sg.d0 + SEG, ...sg.obstacles.map(o => o.kind === 'M' ? -o.fork.span[1] + 8 : o.kind === 'T' ? -(o.mezz.zFront - o.mezz.len) : -o.z + 8));
  // 跑道上一起逃命的工人：在一條空的跑道上（且另一條跑道也完全通暢）往前跑，玩家會追上要閃過
  let nextNpc = rowOf(260);
  for (let r = nextNpc; r < rowOf(LEVEL_LEN - 80); r++) {
    if (r < nextNpc || yardRows.has(r) || loopZone(r * ROW, -90, 200) || (r * ROW > PIPE_AT - 60 && r * ROW < PIPE_AT + 30)) continue;
    const free = i => Array.from({length: 15}, (_, k) => grid[r + k]?.[i]).every(c => c === '.');
    const open = i => Array.from({length: 15}, (_, k) => grid[r + k]?.[i]).every(c => c === '.' || c === 'c' || c === 'X' || c === 'Y');
    const cand = [0, 1, 2].filter(i => free(i) && [0, 1, 2].some(j => j !== i && open(j)));
    if (!cand.length) continue;
    segOfRow(r).npcs.push({lane: LANES[R.pick(cand)], z: zOfRow(r)});
    nextNpc = r + R.int(36, 60);
  }
  // 兩側空間：有時是靠近的牆，有時是開放的隔壁廠區（柱列、更多貨架與設備），左右各自變化
  for (const side of ['L', 'R']) {
    let i = 0;
    while (i < segs.length) {
      const len = R.int(2, 4), type = i < 2 || R() < .45 ? 'wall' : 'open';
      for (let k = i; k < Math.min(segs.length, i + len); k++) (segs[k].bays ??= {})[side] = type;
      i += len;
    }
  }
  for (const sg of segs) if (Math.abs(sg.d0 + SEG / 2 - PIPE_AT) < 40 || sg.i >= LAST_SEG - 3) sg.bays = {L: 'wall', R: 'wall'};
  // 開放廠區裡放的是貨架或貨櫃堆（貨櫃在你經過時可能倒下）
  for (const sg of segs) sg.bayKind = {L: R() < .4 ? 'containers' : 'racks', R: R() < .4 ? 'containers' : 'racks'};

  // 4) 造景（工廠主題才有側邊的產線設備、吊橋；其他主題的場景由執行時的 shell 生成）
  if (THEME === 'factory') for (const sg of segs) {
    const gr = sg.i * SEG_ROWS + 3;
    if (sg.i % 3 === 1 && ![gr - 1, gr, gr + 1].some(k => reserved.G.has(k) || reserved.NG.has(k))) addGantry(sg, -(gr * ROW + ROW / 2), false);
    for (const side of ['L', 'R']) fillSide(sg, side, R);
  }
  if (TRANSIT === 'pipe') addPit(segs);
  // 第 4 章開場：FORGE-7 猜你會往中間跑，砸下來的那個貨櫃就留在中間跑道上（是真的擋路，不會消失）
  if (MODE === 'port') segs[0].obstacles.push({kind: 'B', x: 0, z: -5.6, lane: 0, parts: [{gen: 'introBox', proxy: true, x: 0, z: -5.6, bb: [2.44, 2.6, 6.06]}], boxes: [box(0, -5.6, 2.44, 2.62, 6.06)]});
  // 起點後方的廠房（主頁與開場鏡頭會看到），不放障礙
  const pre = {};
  reserveRows(-31, -27);
  for (const i of [-1, -2, -3]) {
    const sg = pre[i] = {i, d0: i * SEG, baseY: 0, belts: [0, 0, 0], obstacles: [], decor: [], reserved, gears: [], npcs: [], bays: {L: 'wall', R: i === -1 ? 'wall' : 'open'}};
    for (const side of ['L', 'R']) fillSide(sg, side, R);
  }
  if (THEME !== 'factory') for (const i of [-1, -2, -3]) pre[i].decor = [];
  else for (let x = -15; x <= 15; x += 2.5) pre[-3].decor.push({a: 'structure-wall', x, z: 3 * SEG - 3.75, r: 0});
  // 開場工作站：走道上的一條輸送帶（約到腰部），掃描門跨在輸送帶上；主角站在右側跑道面向它工作
  // 輸送帶兩端都收在機台的通道裡（有始有終）
  if (THEME === 'factory') pre[-1].decor.push({gen: 'conveyor', x: 5, z: 5.5, len: 28, axis: 'z', bb: [1.9, 1.2, 28], line: 'W', cargo: {from: 18.5, to: -7.5}, workstation: true});
  if (THEME === 'factory') pre[-1].decor.push({a: 'machine-window', x: 5, z: 19.5, r: 1, s: 2.2, straddle: true, line: 'W', machine: true, workstation: true});
  if (THEME === 'factory') pre[-1].decor.push({a: 'scanner-low', x: 5, z: 3.5, r: 1, s: 2.2, straddle: true, line: 'W', workstation: true});
  if (THEME === 'factory') segs[0].decor.push({a: 'machine', x: 5, z: -8.5, r: 1, s: 2.2, straddle: true, line: 'W', machine: true, workstation: true});
  if (MODE === 'tutorial' || MODE === 'core' || MODE === 'backrooms') for (const sg of segs) sg.npcs = [];
  if (THEME !== 'factory') for (const sg of [...segs, ...Object.values(pre)]) { sg.belts = [0, 0, 0]; sg.bays = {L: 'wall', R: 'wall'}; }
  return {seed, mode: MODE, segs, pre, grid, trains, lessons: MODE === 'tutorial' ? TUTORIAL.lessons : null};
}

// 每列至少一條路線；換道需要兩列（約 5 m）。T（車頂）只能從斜坡 R 或旁邊的車頂進入。
const blocks = c => c === 'U' || c === 'S' || c === 'H' || c === 'P' || c === 'K' || c === 'F' || c === 'M' || c === 'N' || c === 'W' || c === 'V' || c === 'J';  // H = 堆高機，N = 迎面衝來的工人
export function solvable(grid) {
  const cell = (r, i) => (grid[r] || ['.', '.', '.'])[i];
  let reach = [true, true, true];
  for (let r = 0; r < grid.length; r++) {
    const next = [0, 1, 2].map(i => {
      const c = cell(r, i);
      if (blocks(c)) return false;
      if (c === 'T') {
        if (reach[i] && 'RT'.includes(cell(r - 1, i))) return true;
        return [i - 1, i + 1].some(j => j >= 0 && j <= 2 && reach[j] && cell(r, j) === 'T' && cell(r - 1, j) === 'T');
      }
      if (reach[i]) return true;
      return [i - 1, i + 1].some(j => j >= 0 && j <= 2 && reach[j] && !blocks(cell(r - 1, i)) && !blocks(cell(r - 2, i)) && !blocks(cell(r - 1, j)) && cell(r - 1, i) !== 'T');
    });
    if (!next.some(Boolean)) return r;
    reach = next;
  }
  return -1;
}
function repairGrid(grid) {
  for (let guard = 0; guard < 1500; guard++) {
    const bad = solvable(grid);
    if (bad < 0) return;
    let fixed = false;
    for (let r = bad; r >= Math.max(0, bad - 2) && !fixed; r--) {
      const i = grid[r].findIndex(c => c === 'S' || c === 'H' || c === 'P' || c === 'F' || c === 'W' || c === 'V' || c === 'U');
      if (i >= 0 && (grid[r][i] === 'W' || grid[r][i] === 'U')) { grid[r][i] = '.'; fixed = true; }
      else if (i >= 0 && grid[r][i] === 'V') { for (const d of [1, -1]) for (let q = r + (d > 0 ? 0 : -1); grid[q]?.[i] === 'V'; q += d) grid[q][i] = '.'; fixed = true; }
      else if (i >= 0) { grid[r][i] = 'c'; fixed = true; }
    }
    if (!fixed) { // 車頂接不上：改成在車前加一段斜坡
      const i = grid[bad].findIndex(c => c === 'T');
      if (i >= 0) grid[bad][i] = 'R'; else grid[bad] = grid[bad].map(c => (c === 'K' ? '.' : c));
    }
  }
}

// 不能有「死路」：任何走得到的位置（例如從平台掉下來的那條跑道）都必須還有路可以繼續。
// 與 solvable 相同的移動規則：edge(r-1, j) → (r, i)
function edges(grid, r, i) {
  const cell = (rr, k) => (grid[rr] || ['.', '.', '.'])[k];
  const c = cell(r, i), from = [];
  if (blocks(c)) return from;
  if (c === 'T') {
    if ('RT'.includes(cell(r - 1, i))) from.push(i);
    for (const j of [i - 1, i + 1]) if (j >= 0 && j <= 2 && cell(r, j) === 'T' && cell(r - 1, j) === 'T') from.push(j);
    return from;
  }
  from.push(i);
  for (const j of [i - 1, i + 1]) if (j >= 0 && j <= 2 && !blocks(cell(r - 1, i)) && !blocks(cell(r - 2, i)) && !blocks(cell(r - 1, j)) && cell(r - 1, i) !== 'T') from.push(j);
  return from;
}
export function findTrap(grid) {
  const n = grid.length;
  const reach = Array.from({length: n}, () => [false, false, false]);
  reach[0] = grid[0].map(c => !blocks(c));
  for (let r = 1; r < n; r++) for (let i = 0; i < 3; i++) reach[r][i] = edges(grid, r, i).some(j => reach[r - 1][j]);
  const good = Array.from({length: n}, () => [false, false, false]);
  good[n - 1] = grid[n - 1].map(c => !blocks(c));
  for (let r = n - 1; r > 0; r--) for (let i = 0; i < 3; i++) if (good[r][i]) for (const j of edges(grid, r, i)) good[r - 1][j] = good[r - 1][j] || !blocks(grid[r - 1][j]);
  // 只檢查「站在平台上」的狀態：平台走到底被迫掉下去時，不能掉進必撞的死路
  for (let r = 0; r < n; r++) for (let i = 0; i < 3; i++) if (reach[r][i] && grid[r][i] === 'T' && !good[r][i]) return [r, i];
  return null;
}
function removeTraps(grid, craneAt) {
  for (let guard = 0; guard < 600; guard++) {
    const t = findTrap(grid); if (!t) return;
    const [r0, i] = t; let fixed = false;
    // 往前找這條跑道上擋路的東西：平台正面 → 前面加樓梯；障礙 → 降級
    for (let r = r0; r < Math.min(grid.length, r0 + 60) && !fixed; r++) for (const k of [i, i - 1, i + 1]) {
      if (k < 0 || k > 2 || fixed) continue;
      const c = grid[r][k], prev = (grid[r - 1] || [])[k];
      if (c === 'T' && prev !== 'T' && prev !== 'R') { for (const rr of [r - 2, r - 1]) if (grid[rr] && grid[rr][k] === '.') grid[rr][k] = 'R'; if (grid[r - 1][k] !== 'R') grid[r][k] = 'R'; fixed = true; }
      else if ('SHFP'.includes(c)) { grid[r][k] = 'c'; fixed = true; }
      else if (c === 'W') { grid[r][k] = '.'; fixed = true; }
      else if (c === 'V') { for (const d of [1, -1]) for (let q = r + (d > 0 ? 0 : -1); grid[q]?.[k] === 'V'; q += d) grid[q][k] = '.'; fixed = true; }
      else if (c === 'K') { // 拿掉整座吊臂
        for (const [row] of craneAt) if (Math.abs(row - r) <= 3) { craneAt.delete(row); for (let q = row - 2; q <= row + 2; q++) if (grid[q]) grid[q] = grid[q].map(x => (x === 'K' ? '.' : x)); }
        fixed = true;
      }
    }
    if (!fixed) grid[r0] = grid[r0].map(x => (x === 'M' || x === 'T' ? x : '.'));
  }
}

// ---- 放置 ----
const put = (list, p) => (list.push(p), p);
const box = (x, z, w, h, d, y = 0, extra = {}) => ({x, z, halfX: w / 2 * .86, halfZ: d / 2 * .86, bottom: y, top: y + h * .94, ...extra});

function addObstacle(sg, c, lx, z, R, rowIndex) {
  const x = lx * LANE, o = {kind: c, x, z, parts: [], boxes: [], lane: lx};
  const cs = 2.18;
  if (c === 'c') {
    put(o.parts, {a: 'box-large', x, z, r: 1, s: cs});
    o.boxes.push(box(x, z, 2.18, 1.2, 2.4, 0, {walk: true}));
  } else if (c === 'S') {
    put(o.parts, {a: 'box-large', x, z, r: 1, s: cs});
    put(o.parts, {a: R() < .5 ? 'box-large' : 'box-wide', x, y: 1.2, z, r: 1, s: cs});
    o.boxes.push(box(x, z, 2.18, 2.4, 2.4));
  } else if (c === 'H') {
    // 停著的堆高機（叉著棧板）
    o.kind = 'L'; o.dir = R() < .5 ? 1 : -1;
    o.boxes.push(box(x, z, 1.5, 2.8, 3.4));
  } else if (c === 'P') {
    o.phase = (rowIndex * .37 + (lx + 1) / 3) % 1;
    o.boxes.push(box(x, z, 2.2, 0, 2.2));
    put(o.parts, {a: 'indicator-special-cross', x, y: .03, z, s: 2.4, decal: true, warn: true});
  } else if (c === 'J') {
    // 熱通道的出風口：地上一格格柵，接近時先發紅、冒熱浪，接著噴出熱氣柱（啟動後才有碰撞）
    o.boxes.push({x, z, halfX: 1.05, halfZ: 1.05, bottom: 0, top: -1});
  } else if (c === 'F') {
    // 天花板塌落：玩家接近時才從上方砸下（地面先出現紅色警示）
    o.boxes.push(box(x, z, 2.3, 2.6, 2.3));
    put(o.parts, {a: 'indicator-special-area', x, y: .03, z, s: 2.4, decal: true, warn: true});
  }
  sg.obstacles.push(o);
}

// 鋼構夾層平台（像地鐵跑酷的火車：長、高、要走樓梯上去，可以在相鄰平台間換道）
// 迎面而來的是堆高機（只在倉儲區的一條走道上）
function addTrain(sg, t) {
  const x = t.lane * LANE, zNear = -(t.from * ROW), zCars = zNear - (t.ramp ?? 0) * ROW;
  const len = t.rows * ROW;
  if (t.moving) {
    const o = {kind: 'M', x, lane: t.lane, z: zNear, parts: [], boxes: [], fork: {span: [-(t.from * ROW), -(t.to * ROW)]}};
    sg.obstacles.push(o); return;
  }
  const o = {kind: 'T', x, lane: t.lane, z: zCars - len / 2, parts: [], boxes: [], mezz: {len, zFront: zCars, stairs: (t.ramp ?? 0) * ROW, zNear}};
  if (t.ramp) o.boxes.push({x, z: (zNear + zCars) / 2, halfX: LANE * .45, halfZ: (zNear - zCars) / 2, bottom: 0, top: MEZZ.h, ramp: {near: zNear, far: zCars}});
  o.boxes.push({x, z: zCars - len / 2, halfX: 1.15, halfZ: len / 2 - .05, bottom: 0, top: MEZZ.h, walk: true, train: true});
  sg.obstacles.push(o);
}

// 旋轉吊臂：底座在側邊，吊著貨箱來回掃過靠近它那一側的兩條跑道
function addCrane(sg, z, side, R) {
  const o = {kind: 'K', x: side * 8.6, z, side, parts: [], boxes: [], phase: R() * Math.PI * 2};
  sg.obstacles.push(o);
}

// 長吊燈：吊在 5.2 m 高、橫跨跑道；靠近時遠端鏈條斷掉，燈具以另一端為支點甩下來，垂在這條跑道上
function addLamp(sg, lx, z, R) {
  const dir = lx === 0 ? R.pick([-1, 1]) : -lx; // 燈具往跑道中央那一側伸出
  sg.obstacles.push({kind: 'W', x: lx * LANE, lane: lx, z, dir, parts: [], boxes: []});
  const r = rowAbs(z); for (let k = r - 2; k <= r + 2; k++) sg.reserved.NG.add(k);
}
// 跑道旁的貨櫃堆（兩層）或貨架：從側面往跑道倒下
function addSideFall(sg, c, lx, z, rows, R) {
  const sx = Math.sign(lx), o = {kind: c, x: lx * LANE, lane: lx, sx, z, rows, parts: [], boxes: []};
  if (c === 'V') o.parts.push({gen: 'containerStack', proxy: true, x: sx * 5.42, z, bb: [2.44, 5.24, 6.06]});
  else o.parts.push({gen: 'rackStand', proxy: true, x: sx * 5.15, z, bb: [1.3, 3.4, 5.4]});
  sg.obstacles.push(o);
  const r = rowAbs(z); for (let k = r - Math.ceil(rows / 2) - 2; k <= r + Math.ceil(rows / 2) + 2; k++) sg.reserved.G.add(k);
}

function addCrossbelt(sg, z, loaded, R) {
  // 橫跨三條跑道的輸送帶（腰部以下高度），兩端穿過機台的通道
  const o = {kind: loaded ? 'Y' : 'X', x: 0, z, parts: [], boxes: [box(0, z, 15, 1.0, 1.7, 0, {walk: true})], loaded};
  // 輸送方向：貨物從 machine-window 出來、送進 machine（輸送帶的履帶也朝同一個方向轉）
  o.dir = R() < .5 ? 1 : -1;
  const ms = loaded ? 3.2 : S; // 載貨的那種機台大一點，貨箱才穿得過通道
  put(o.parts, {gen: 'conveyor', x: 0, z, len: 18.4, axis: 'x', dir: o.dir, bb: [18.4, 1.2, 1.9], line: 'cross'}); // 兩端收進機台通道
  put(o.parts, {a: 'machine', x: o.dir * 9.2, z, r: o.dir > 0 ? 2 : 0, s: ms, straddle: true, line: 'cross'});
  put(o.parts, {a: 'machine-window', x: -o.dir * 9.2, z, r: o.dir > 0 ? 0 : 2, s: ms, straddle: true, line: 'cross'});
  for (let i = 0; i < 3; i++) put(o.parts, {a: 'indicator-special-lines', x: (i - 1) * LANE, y: .03, z: z + ROW * 1.1, s: 2.4, decal: true});
  sg.obstacles.push(o);
  reserveSides(sg, z);
  for (let k = -1; k <= 1; k++) sg.reserved.X.add(rowAbs(z) + k);
  sg.reserved.XC.add(rowAbs(z));
}

function addGantry(sg, z, press) {
  const H = 10, parts = [];
  for (const sx of [-1, 1]) { parts.push({a: 'structure-yellow-tall', x: sx * 5, z, r: 0}); parts.push({a: 'structure-yellow-tall', x: sx * 5, y: 5, z, r: 0}); }
  for (let i = -2; i <= 2; i++) parts.push({a: 'catwalk-straight', x: i * LANE, y: H + .37, z, r: 1, join: 'catwalk'});
  if (!press) for (const x of [-LANE, LANE]) parts.push({a: 'screen-hanging-wide', x, y: H - 1.72, z, r: 0});
  const id = `${sg.i}:${z}`;
  sg.decor.push(...parts.map(p => ({...p, group: press ? 'gantry-press' : 'gantry', gantry: id})));
  const r = rowAbs(z);
  for (let k = r - 1; k <= r + 1; k++) sg.reserved.G.add(k);
}

const rowAbs = z => Math.floor(-z / ROW);
function reserveSides(sg, z) {
  const r = rowAbs(z);
  for (let k = r - 1; k <= r + 1; k++) for (const s of ['L', 'R', 'G']) sg.reserved[s].add(k);
}

// ---- 兩側設備（右側定義，左側鏡像；x 3.75–6.25 是走道，保持淨空）----
const MODULES = {
  // 生產線：輸送帶沿 z，機台跨在輸送帶上（貨箱從機台的通道穿過），旁邊有機械手臂
  line: {len: 7, build() {
    return [
      {gen: 'conveyor', x: 9.5, d: 8.75, len: 13.75, axis: 'z', bb: [1.9, 1.2, 13.75], line: 'L', cargo: {from: 2.6, to: 14.9}},
      {a: 'machine', x: 9.5, d: 1.875, r: 1, straddle: true, line: 'L', machine: true},
      {a: 'scanner-low', x: 9.5, d: 8.75, r: 1, s: 2.2, straddle: true, line: 'L'},
      {a: 'machine-window', x: 9.5, d: 15.625, r: 1, straddle: true, line: 'L', machine: true},
      {a: 'robot-arm-a', x: 12.6, d: 11.5, r: 3, s: 1.6, arm: true},
    ];
  }},
  // 料斗：架在鋼架上，出料口下面接一小段輸送帶
  tanks: {len: 5, build() {
    return [
      {gen: 'hopperStand', x: 11, d: 3.5, h: 4.4, w: 2.0, bb: [2.6, 4.5, 2.2], line: 'T'},
      {a: 'hopper-high-square', x: 11, y: 2.2, d: 3.5, s: 2.2, onStand: true, line: 'T'},
      {gen: 'conveyor', x: 11, d: 6.25, len: 5.5, axis: 'z', bb: [1.6, 1.2, 5.5], small: true, line: 'T'},
      {gen: 'bin', x: 11, d: 10.1, bb: [2.2, .9, 2.2], line: 'T'},
      {a: 'warning-traffic', x: 7.6, d: 1, r: 0, s: 1.3, light: true},
    ];
  }},
  storage: {len: 6, build() {
    return [
      {gen: 'palletRack', x: 12.2, d: 7.5, len: 13.5, axis: 'z', bb: [1.5, 4.9, 13.8]},
      {gen: 'pallet', x: 8.3, d: 3, stack: 2, bb: [1.3, 1.6, 1.3]},
      {gen: 'pallet', x: 8.5, d: 6.5, stack: 1, bb: [1.3, 1.0, 1.3]},
      {gen: 'pallet', x: 8.2, d: 11, stack: 3, bb: [1.3, 2.2, 1.3]},
    ];
  }},
  crane: {len: 6, build() {
    return [
      {a: 'crane', x: 12.5, d: 10.5, r: 2, s: 2.2, crane: true, noOverlap: true},
      {gen: 'pallet', x: 8.6, d: 3, stack: 2, bb: [1.3, 1.6, 1.3]},
      {gen: 'pallet', x: 8.6, d: 5, stack: 1, bb: [1.3, 1.0, 1.3]},
    ];
  }},
};
const MODULE_NAMES = Object.keys(MODULES);

function fillSide(sg, side, R) {
  const sx = side === 'R' ? 1 : -1, res = sg.reserved[side];
  let d = 0, prev = null;
  while (d < SEG - 7.5) {
    const r0 = sg.i * SEG_ROWS + Math.floor(d / ROW);
    if (res.has(r0)) { d += ROW; continue; }
    const name = R.pick(MODULE_NAMES.filter(n => n !== prev)), m = MODULES[name];
    const len = m.len * ROW;
    if (d + len > SEG || Array.from({length: m.len}, (_, k) => r0 + k).some(k => res.has(k))) { d += ROW; continue; }
    prev = name;
    for (const it of m.build(R)) {
      const z = -(sg.d0 + d + it.d);
      const r = side === 'R' ? it.r ?? 0 : (4 - (it.r ?? 0)) % 4;
      const cargo = it.cargo && {from: -(sg.d0 + d + it.cargo.from), to: -(sg.d0 + d + it.cargo.to)};
      sg.decor.push({...it, x: sx * it.x, z, r, d: undefined, cargo, module: name, side, line: it.line && `${it.line}${sg.i}${side}${d}`});
    }
    d += len + ROW * R.int(0, 2);
  }
}

// 上層樓盡頭：三個嵌在地板裡的落料口（料斗），後面是盡頭牆
function addPit(segs) {
  const sg = segs[PIPE_SEG - 1], z = -FUNNEL_D;
  for (const x of [-LANE, 0, LANE]) sg.decor.push({a: 'hopper-square', x, y: -2.2, z, s: 2.2, funnel: true, noOverlap: true});
  for (let x = -18.75; x <= 18.75; x += 2.5) for (const y of [0, 7.5]) sg.decor.push({a: 'structure-wall', x, y, z: -PIPE_AT - 1.25, r: 2, endWall: true, noOverlap: true});
  sg.pit = {z};
}

// 自製模型用 bb（寬、高、深）描述外框；axis 'x' 表示長邊沿 x
function boxOf(p) {
  if (!p.gen) return aabb(p);
  const [w, h, d] = p.bb, y = p.y ?? 0;
  return {x0: p.x - w / 2, x1: p.x + w / 2, y0: y, y1: y + h, z0: p.z - d / 2, z1: p.z + d / 2};
}
export function solidsOf(sg) {
  const list = [];
  for (const p of sg.decor) if (!p.decal && !p.noOverlap) list.push({p, b: boxOf(p)});
  for (const o of sg.obstacles) for (const p of o.parts) if (!p.decal && !p.custom) list.push({p, b: boxOf(p)});
  return list;
}

// ---- 管道下墜 ----
// 三段玻璃管（y 範圍），斷開處可以左右移動；第 1、2 段的入口會有被堵住的。
// 斷口較長、下墜較慢（約 2 秒），只有在斷口的空中才能換道
export const FALL = {tubes: [[-2.2, -12], [-24.5, -34.5], [-47, -57], [-69.5, -79.5], [-92, -97.3]], tubeSpeed: 13, gapSpeed: 6, ceilingY: -95.8};
