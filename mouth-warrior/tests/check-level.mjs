// 離線檢查：穿模（外框重疊）與每段障礙是否有解。執行：node tests/check-level.mjs
import {buildLevel, solidsOf, overlap, solvable, SEG, setMode} from '../level-gen.js';
let problems = 0, pairs = 0, levels = 0;
const report = new Map();
for (const mode of ['normal', 'datacenter', 'fab', 'port', 'endless', 'tutorial', 'core', 'backrooms']) for (let seed = 1; seed <= (mode === 'normal' ? 60 : mode === 'endless' || mode === 'tutorial' ? 3 : mode === 'core' || mode === 'backrooms' ? 12 : 30); seed++) {
  setMode(mode);
  const L = buildLevel(seed); levels++;
  if (solvable(L.grid) >= 0) { console.log('UNSOLVABLE', mode, 'seed', seed); problems++; }
  const all = [L.pre[-3], L.pre[-2], L.pre[-1], ...L.segs];
  for (const [k, sg] of all.entries()) {
    // 加入相鄰區段的物件，跨區段邊界也要檢查
    const next = all[k + 1];
    const list = [...solidsOf(sg), ...(next ? solidsOf(next) : [])];
    for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
      const A = list[i], B = list[j];
      if (A.p.join && A.p.join === B.p.join) continue;
      if (A.p.line && A.p.line === B.p.line && (A.p.straddle || B.p.straddle || A.p.onStand || B.p.onStand || A.p.line.startsWith('T'))) continue; // 機台跨在輸送帶上、料斗架在支架上
      if (A.p === B.p) continue;
      pairs++;
      if (overlap(A.b, B.b)) {
        const key = `${A.p.a}(${A.p.module||A.p.group||A.p.kind||''}) × ${B.p.a}(${B.p.module||B.p.group||B.p.kind||''})`;
        if (!report.has(key)) report.set(key, {n: 0, ex: [seed, sg.i, A.b, B.b]});
        report.get(key).n++; problems++;
      }
    }
  }
}
for (const [k, v] of report) console.log(v.n.toString().padStart(5), k, JSON.stringify(v.ex.map(e => typeof e === 'object' ? Object.fromEntries(Object.entries(e).map(([a, b]) => [a, +b.toFixed(2)])) : e)));
console.log(`levels=${levels} pairs=${pairs} overlaps=${problems}`);
process.exit(problems ? 1 : 0);
