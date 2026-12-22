// 自動驗收：npm test，或只跑一組 npm test -- 2。需要全域的 Playwright。一次平行跑四個，一組約一分鐘（共 9 組）。
const { spawn } = require('node:child_process');
const path = require('node:path');
const URL = process.env.URL || 'http://localhost:4180/';

/** 每一局都要成立的事 */
const always = (r) => [
  [r.start.every(([shown, share], i) => shown === i * 20 && share === 0), `每一面都從 0 開始：${JSON.stringify(r.start)}`],
  [r.drift.every((d) => d.screenOnly + d.scoreOnly < 180), `噴漆途中，畫面跟計分不同的點不到 5%：${r.drift.map((d) => d.screenOnly + d.scoreOnly)}`],
  [r.after.every((d) => d.screenOnly + d.scoreOnly < 5), '補滿之後，畫面跟計分一致'],
  [r.bare[0] === 0, `成績畫面轉得到的車殼沒有露底：${r.bare[0]}`],
];
const grade = (r, ok) => [ok.includes(r.review.grade), `等級 ${r.review.grade}（${r.review.score} 分，垂流 ${r.review.drips}），應為 ${ok}`];
const wild = (r) => [...always(r), grade(r, 'BC')];
const careful = (r) => [...always(r), grade(r, 'SA'), [r.review.drips === 0, '沒有流漆']];
const smooth = (r) => [[r.downgradedAt.length === 3, `有降畫質 ${r.downgradedAt.length} 次`], [r.cameraJump < 0.02 && !r.framesLost && !r.progressBack && !r.regionChanged, `鏡頭、進度、範圍都沒跳：${JSON.stringify(r)}`]];

const GROUPS = [
  [
    ['rush', 'phone', 1, wild],
    ['careful', 'phone', 1, (r) => [...careful(r), grade(r, 'S')]],
    ['hold', 'phone', 1, (r) => [...always(r), grade(r, 'C'), [r.review.drips >= 5, `停著噴會流漆：${r.review.drips} 道`]]],
    ['peel', 'phone', 1, (r) => [[r.near < 0.05 && r.nearThenFar < 0.05, `近噴不扣橘皮，最後拉遠也不扣：${r.near} ${r.nearThenFar}`], [r.far > 0.8 && r.farThenNear > 0.8, `遠噴要扣橘皮，最後拉近也要扣：${r.far} ${r.farThenNear}`]]],
  ],
  [['rush', 'desktop', 2, wild], ['careful', 'desktop', 2, careful], ['wild', 'wide', 3, wild], ['careful', 'wide', 3, careful]],
  [
    ['wild', 'phone', 4, wild], ['quality', 'phone', 1, smooth], ['quality', 'desktop', 2, smooth],
    ['marks', 'phone', 1, (r) => [
      [r.perfect[0] === 'S', `完美是 S：${r.perfect}`], [r.perfectOneDrip[0] === 'A', `完美但流一道是 A：${r.perfectOneDrip}`], [r.covered[0] === 'B', `薄薄蓋滿是 B：${r.covered}`],
      [r.thickPeelRuns[0] === 'C', `過厚、橘皮、流漆是 C：${r.thickPeelRuns}`], [r.half[0] === 'C' && r.half[2] === 'bare', `只噴一半是 C：${r.half}`], [r.empty[0] === 'C' && r.empty[1] === 0, `沒噴是 0 分：${r.empty}`],
    ]],
  ],
  // 真的觸控、滑鼠、鍵盤事件走完整局
  [
    ['input', 'phone', 0, (r) => r.bad.map((why) => [false, why])], ['input', 'desktop', 0, (r) => r.bad.map((why) => [false, why])],
    ['cars', 'phone', 1, (r) => Object.entries(r.cars).flatMap(([id, c]) => [[c.car === id && !c.far, `${id} 換上去後資料是對的：${JSON.stringify(c)}`], [!c.overlap && !c.outside && c.gap >= 8, `${id} 的 UV：重疊 ${c.overlap}、島距 ${c.gap}`], [c.parts === 'body,glass,lights,trim,wheels', `${id} 的部件：${c.parts}`]])],
  ],
  // 改裝：亂做、普通、仔細三種人；每一步重新整理；磨到、膠太多太少；存檔
  [
    ['bench-play', 'phone', '0,1', (r) => [[r.reviews.every((v) => v.grade === 'C' || v.grade === 'B'), `亂做應為 B、C：${JSON.stringify(r.reviews)}`], [r.lost.length === 0, `零件數量不對：${r.lost}`]]],
    ['bench-play', 'wide', '1,2', (r) => [[r.reviews.every((v) => 'SAB'.includes(v.grade)), `普通應為 S、A、B：${JSON.stringify(r.reviews)}`], [r.lost.length === 0, `零件數量不對：${r.lost}`]]],
    ['bench-play', 'desktop', '2,3', (r) => [[r.reviews.every((v) => v.grade === 'S'), `仔細應為 S：${JSON.stringify(r.reviews)}`], [r.lost.length === 0, `零件數量不對：${r.lost}`]]],
  ],
  [['bench-refresh', 'phone', 'wheels', (r) => r.bad.map((why) => [false, why])], ['bench-refresh', 'phone', 'wing', (r) => r.bad.map((why) => [false, why])], ['bench-slip', 'phone', 1, (r) => r.bad.map((why) => [false, why])]],
  [['bench-rub', 'phone', 3, (r) => r.bad.map((why) => [false, why])], ['bench-glue', 'phone', 4, (r) => r.bad.map((why) => [false, why])], ['bench-save', 'phone', 1, (r) => r.bad.map((why) => [false, why])], ['bench-touch', 'phone', 1, (r) => r.bad.map((why) => [false, why])]],
  // 其他四台車各玩兩局：仔細噴拿得到 S 或 A，亂揮只有 B 或 C
  [['careful', 'phone', 5, careful, 'mochi'], ['careful', 'safari', 6, careful, 'tofu'], ['careful', 'desktop', 7, careful, 'kuma'], ['careful', 'wide', 8, careful, 'sanma']],
  [['rush', 'wide', 5, wild, 'mochi'], ['rush', 'phone', 6, wild, 'tofu'], ['rush', 'safari', 7, wild, 'kuma'], ['rush', 'phone', 8, wild, 'sanma']],
];

const run = ([name, size, seed, check, car = 'r9']) => new Promise((done) => {
  const p = spawn(process.execPath, name === 'input' ? [path.join(__dirname, 'input.cjs'), size] : name.startsWith('bench') ? [path.join(__dirname, 'bench-cases.cjs'), name, size, seed] : [path.join(__dirname, 'cases.cjs'), name, size, seed, car], { env: { ...process.env, URL }, timeout: 150000 }); let out = '';
  p.stdout.on('data', (d) => (out += d)); p.stderr.on('data', (d) => (out += d));
  p.on('close', () => {
    let r, fails; try { r = JSON.parse(out.trim().split('\n').pop()); } catch { r = { crash: out.slice(-300) || '逾時' }; }
    if (r.crash) fails = [r.crash]; else fails = [...check(r), [!r.errors?.length, `console 錯誤：${r.errors}`]].filter(([ok]) => !ok).map(([, why]) => why);
    const s = r.review && !name.startsWith('bench') ? `${r.review.grade} ${r.review.score}（${r.review.cover}/${r.review.even}/${r.review.clean}）垂流 ${r.review.drips}` : '';
    console.log(`${fails.length ? '✗' : '✓'} ${name} ${name.startsWith('bench') ? 'hachi' : car} ${size} ${seed} ${s}${(r.reviews ?? []).map((v) => `${v.grade} ${v.score}`).join('、')}`); for (const f of fails) console.log(`    ${f}`);
    done(!fails.length);
  });
});

(async () => {
  let server; const up = () => fetch(URL).then((r) => r.ok, () => false);
  if (!(await up())) { server = spawn('npx', ['vite', 'preview', '--port', '4180', '--strictPort'], { cwd: path.join(__dirname, '..'), stdio: 'ignore', detached: true }); for (let i = 0; i < 40 && !(await up()); i++) await new Promise((r) => setTimeout(r, 250)); }
  const only = process.argv[2], results = [];
  for (const g of only ? [GROUPS[only - 1]] : GROUPS) results.push(...(await Promise.all(g.map(run))));
  if (server) process.kill(-server.pid);
  console.log(`${results.filter(Boolean).length} / ${results.length} 通過`); process.exit(results.every(Boolean) ? 0 : 1);
})();
