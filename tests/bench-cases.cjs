// 改裝的驗收：node tests/bench-cases.cjs <案例> [尺寸] [種子]。最後印一行 JSON。
const { openBench, reload } = require('./bench.cjs');
const [, , name, size = 'phone', seed = '1'] = process.argv, bad = [], ok = (v, why) => { if (!v) bad.push(why); };

/** 每種零件總共幾份：零件盒裡、車上、手上的加起來，一份都不能少 */
const COUNT = () => { const m = __spray.bench.m, n = { ...__spray.save.parts }, add = (id) => { if (id) n[id] = (n[id] ?? 0) + 1; }; add(m.rims ?? m.axles[0] ?? m.axles[1]); add(m.wing); add(m.pick); return Object.keys(n).sort().map((k) => `${k}${n[k]}`).join(' '); };
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

const CASES = {
  /** 完整改一台：輪框 + 尾翼。seed = 技術,種子 */
  async 'bench-play'() {
    const [skill, s] = seed.split(',').map(Number), out = { reviews: [], lost: [], secs: [], errors: [] };
    await Promise.all([['細網', 'GT', s], ['八爪', '鴨尾', s + 7]].map(async ([rim, wing, sd]) => {
      const g = await openBench(size, { seed: sd });
      const r = await g.run(([k, rim, wing, count]) => { const c = eval(`(${count})`); mod.begin(); const a = c(); mod.wheels(rim, k); if (mod.step() !== 'hub') throw new Error('卡在 ' + mod.step()); mod.wing(wing, k); if (mod.step() !== 'hub') throw new Error('卡在 ' + mod.step()); const b = c(); return { review: mod.finish(), lost: a === b ? [] : [a, b] }; }, [skill, rim, wing, COUNT.toString()]);
      out.reviews.push(r.review ?? { grade: '沒有成績' }); out.lost.push(...r.lost); out.errors.push(...g.errors); await g.close();
    })); return out;
  },
  /** 每一步都重新整理：要回到同一步、進度一樣、零件不能少。seed = wheels 或 wing，拆兩半跑 */
  async 'bench-refresh'() {
    const g = await openBench(size, { seed: 5 }), snap = () => g.run((c) => { const { bench: b } = __spray, d = b.view.deck; return { m: JSON.parse(JSON.stringify(b.m)), parts: eval(`(${c})`)(), flaws: Object.values(d.flaws()).map((v) => +v.toFixed(2)) }; }, COUNT.toString());
    await g.run(() => mod.begin()); const total = (await snap()).parts, seen = [];
    const check = async (want) => { const a = await snap(); await reload(g); const b = await snap(); seen.push(b.m.step); ok(a.m.step === want, `應該在 ${want}，卻在 ${a.m.step}`); a.m.field = b.m.field = ''; ok(same(a.m, b.m), `${want}：重新整理後不一樣 ${JSON.stringify(a.m)} → ${JSON.stringify(b.m)}`); ok(a.flaws.every((v, i) => Math.abs(v - b.flaws[i]) < 0.06), `${want}：切口不一樣 ${a.flaws} → ${b.flaws}`); ok(b.parts === total, `${want}：零件從 ${total} 變成 ${b.parts}`); };
    const go = (f) => g.run(`(${f})()`);
    if (seed === 'wheels') {
    await check('hub'); await go(() => { mod.tap('換輪框'); mod.turn(2, 1); }); await check('unscrew'); await go(() => mod.turn(2)); await check('lift'); await go(() => { mod.lift(); mod.pull(1); }); await check('pull'); await go(() => mod.pull()); await check('wheels');
    await go(() => { mod.calm(); mod.tap('大腳'); mod.fit(1); }); await check('fit'); await go(() => mod.fit()); await check('shut'); await go(() => { mod.shut(); mod.turn(2, 1); }); await check('screw'); await go(() => mod.turn(2)); await check('flick'); await go(() => { mod.flick(); mod.tap('磨輪拱'); mod.calm(); }); await check('arch');
    ok(await go(() => { mod.sandArch(); mod.flick(); return mod.step() === 'hub'; }), '每步都重新整理後輪子修不好');
    } else {
    await go(() => { mod.tap('換尾翼'); mod.saw(1, 0.5); }); await check('saw'); await go(() => mod.saw(0)); await check('smooth'); await go(() => { mod.repair(2); mod.tap('裝尾翼'); }); await check('wing');
    await go(() => { mod.calm(); mod.tap('GT'); const b = __spray.bench, q = b.px(b.world('shell', b.view.car.deck.at(b.view.car.deck.mount[0], 0.19))); mod.calm(); mod.down(q.x, q.y + bot.lift); bot.f(12); mod.up(0, 0); }); await check('glue'); await go(() => { mod.glue(2, 2.4); mod.calm(); }); await check('place'); await go(() => { for (let i = 0; i < 5 && mod.step() === 'place'; i++) mod.place(2); }); await check('tidy');
    const r = await g.run(() => { mod.rub('砂紙', 3, 2); mod.tap('好了'); return mod.finish(); }); ok(r && 'SA'.includes(r.grade), `每步都重新整理後做完：${JSON.stringify(r)}`);
    }
    await g.close(); return { bad, seen, errors: g.errors };
  },
  /** 輪胎太大磨輪拱、輪距太窄磨底盤：會磨到、修得好 */
  async 'bench-rub'() {
    const g = await openBench(size, { seed: +seed });
    const r = await g.run(() => {
      mod.begin(); const out = {}, look = () => [mod.step(), mod.labels().join()];
      mod.wheels('大腳', 1); out.big = look(); mod.tap('磨輪拱'); mod.sandArch(); mod.flick(); out.bigFixed = look();
      mod.wheels('五星', 1); out.star = look(); mod.tap('拆開'); mod.turn(1); mod.lift(); mod.pull(); mod.calm(); mod.tap('五星'); mod.tap('墊片'); mod.fit(); mod.shut(); mod.turn(1); mod.flick(); out.starFixed = look();
      out.review = mod.finish(); return out;
    });
    ok(r.big[1] === '磨輪拱,拆開', `大腳應該磨到輪拱：${r.big}`); ok(r.bigFixed[0] === 'hub', `磨過輪拱應該會順：${r.bigFixed}`); ok(r.star[1] === '拆開', `五星應該磨到底盤：${r.star}`); ok(r.starFixed[0] === 'hub', `加墊片應該會順：${r.starFixed}`); ok(r.review && r.review.rows[0][1] === '原廠', `只換輪框時切口應該是原廠：${JSON.stringify(r.review)}`);
    await g.close(); return { bad, ...r, errors: g.errors };
  },
  /** 膠太少會掉、太多會起白霧而且磨得掉；鋸歪補得回來 */
  async 'bench-glue'() {
    const g = await openBench(size, { seed: +seed });
    const r = await g.run(() => {
      mod.begin(); mod.tap('換尾翼'); mod.saw(0); const f = () => __spray.bench.view.deck.flaws(), out = { cut: f() }, mark = (m = 0) => __spray.bench.m; out.fixed = mod.repair(2); mod.tap('裝尾翼'); mod.calm(); mod.tap('GT');
      mod.glue(2, 0.15); mod.place(2); out.few = [mod.step(), mark().wing, mark().pick]; mod.glue(2, 2.6); for (let i = 0; i < 5 && mod.step() === 'place'; i++) mod.place(2); out.much = [mod.step(), f().haze]; mod.rub('砂紙', 4, 2); out.wiped = f().haze; mod.tap('好了'); out.review = mod.finish(); return out;
    });
    ok(r.cut.bump + r.cut.pit > 0.2, `鋸歪應該看得出來：${JSON.stringify(r.cut)}`); ok(r.fixed.bump + r.fixed.pit < 0.05, `應該補得回來：${JSON.stringify(r.fixed)}`); ok(r.few[0] === 'glue' && !r.few[1] && r.few[2] === 'gt', `膠太少應該掉下來：${r.few}`); ok(r.much[0] === 'tidy' && r.much[1] > 0.5, `膠太多應該起白霧：${r.much}`); ok(r.wiped < r.much[1] * 0.15, `白霧應該磨得掉：${r.much[1]} → ${r.wiped}`);
    await g.close(); return { bad, ...r, errors: g.errors };
  },
  /** 存檔：壞一格、舊版搬家、備份還原、顯示核心重置、存不了 */
  async 'bench-save'() {
    const g = await openBench(size, { seed: +seed }), { page: p } = g, state = () => g.run(() => ({ rev: __spray.save.rev, parts: { ...__spray.save.parts }, step: __spray.bench.m.step, car: __spray.save.car, best: __spray.save.best }));
    await g.run(() => { mod.begin(); mod.tap('換輪框'); mod.turn(2); mod.lift(); }); const a = await state();
    // 最新那一格寫壞：退回前一格，不會全部不見
    await p.evaluate(() => { const k = 'spray64-save-' + 'ab'[__spray.save.rev % 2]; addEventListener('pagehide', () => localStorage.setItem(k, localStorage.getItem(k).slice(0, 200))); }); await reload(g);
    const b = await state(); ok(a.rev - b.rev <= 2 && same(a.parts, b.parts), `壞一格後救不回來：${JSON.stringify(a)} → ${JSON.stringify(b)}`);
    // 顯示核心重置：自己重新載入，回到同一步
    await g.run(() => { mod.lift(); mod.calm(); }); const c = await state(); await reload(g, async () => { await p.evaluate(() => { delete window.bot; window.old = 1; document.getElementById('view').getContext('webgl2').getExtension('WEBGL_lose_context').loseContext(); }); await p.waitForFunction(() => !window.old && window.__spray, null, { timeout: 20000 }); });
    const d = await state(); ok(d.step === c.step && same(c.parts, d.parts), `顯示核心重置後不在同一步：${c.step} → ${d.step}`);
    // 備份 → 弄亂 → 讀回來
    await g.run(() => { document.querySelector('.back').click(); bot.f(40); }); ok(await p.locator('#keep-open').isVisible(), '首頁沒有存檔按鈕'); await p.locator('#keep-open').click(); const dl = p.waitForEvent('download'); await p.locator('#keep .down').click(); const file = await (await dl).path(), text = require('node:fs').readFileSync(file, 'utf8');
    const e = await state(); await p.evaluate(() => { __spray.save.parts.mesh = 0; __spray.commit(); }); await p.locator('#keep input').setInputFiles({ name: 'bad.txt', mimeType: 'text/plain', buffer: Buffer.from(text.slice(0, -5)) }); await p.waitForFunction(() => document.querySelector('#keep .msg').textContent.includes('壞了'), null, { timeout: 5000 }).catch(() => bad.push('壞掉的備份沒有擋下來'));
    await p.locator('#keep input').setInputFiles({ name: 'ok.txt', mimeType: 'text/plain', buffer: Buffer.from(text) }); await p.locator('#keep .yes').click(); await p.waitForFunction(() => window.__spray && !window.bot, null, { timeout: 20000 }); const f = await p.evaluate(() => __spray.save.parts); ok(same(f, e.parts), `備份沒有還原：${JSON.stringify(e.parts)} → ${JSON.stringify(f)}`);
    // 舊版的成績搬過來
    await p.evaluate(() => { addEventListener('pagehide', () => { localStorage.clear(); localStorage.setItem('spray64-best', '{"tofu":{"grade":"A","score":85}}'); localStorage.setItem('spray64-car', '"tofu"'); }); }); await p.reload(); await p.waitForFunction('window.__spray'); const h = await p.evaluate(() => ({ car: __spray.save.car, best: __spray.save.best.tofu?.score })); ok(h.car === 'tofu' && h.best === 85, `舊紀錄沒有搬過來：${JSON.stringify(h)}`);
    // 存不了要講
    await p.evaluate(() => { Storage.prototype.setItem = () => { throw new Error('full'); }; __spray.commit(); }); ok((await p.locator('#keep-open').textContent()) === '存不了檔', '存不了沒有提示');
    await g.close(); return { bad, errors: g.errors.filter((e) => !/CONTEXT_LOST|Context Lost/i.test(e)) };
  },
  /** 起子沒對準就轉：打滑、螺絲不動、評分扣分 */
  async 'bench-slip'() {
    const g = await openBench(size, { seed: +seed });
    const r = await g.run(() => { mod.begin(); mod.tap('換輪框'); mod.calm(); const b = __spray.bench, i = 0, s = b.view.car.screws[i], q = b.px(b.world('chassis', [s[0], b.view.screws[i].position.y, s[2]])), x = q.x - 62, y = q.y + bot.lift + 20; mod.down(x, y); for (let k = 0; k < 40; k++) mod.to(x - 16 + 16 * Math.cos(k * 0.7), y + 16 * Math.sin(k * 0.7)); mod.up(x, y); return { slips: b.m.slips, screws: b.m.screws }; });
    ok(r.slips > 0 && r.screws[0] === 0, `沒對準應該打滑：${JSON.stringify(r)}`); await g.close(); return { bad, ...r, errors: g.errors };
  },
  /** 真的手指（瀏覽器的觸控事件，不是直接呼叫）：轉螺絲、拆底盤，轉完手指不放也不會出錯 */
  async 'bench-touch'() {
    const g = await openBench(size, { seed: +seed }), { page: p } = g, cdp = await p.context().newCDPSession(p), f = (n = 1) => g.run((n) => bot.f(n), n), at = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
    await p.locator('.go').tap(); await f(4); await g.run(() => mod.calm()); ok(await p.locator('.tray button').first().isVisible(), '按開始改裝沒有進工作桌'); await p.locator('.tray button', { hasText: '換輪框' }).tap(); await g.run(() => mod.calm());
    for (let k = 0; k < 2; k++) {
      await g.run(() => mod.calm()); const [x, y] = await g.run(() => { const b = __spray.bench, i = b.m.screws.findIndex((q) => q < 1), s = b.view.car.screws[i], q = b.px(b.world('chassis', [s[0], b.view.screws[i].position.y, s[2]])); return [q.x, q.y + bot.lift]; });
      await at('touchStart', x, y); await f(); for (let i = 1; i < 60; i++) { const a = -i * 0.65; await at('touchMove', x + 36 * Math.sin(a), y + 36 - 36 * Math.cos(a)); await f(); } await at('touchEnd'); await f();
    }
    const s = await g.run(() => mod.look()); ok(s.step === 'lift' && s.screws.every((v) => v === 1), `真的手指轉不開螺絲：${JSON.stringify(s)}`);
    // 起子沒對準就轉：打滑，螺絲不會動
    const off = await g.run(() => { const b = __spray.bench; b.m.step; return b.m.slips; }); ok(off === 0, `對準了不該打滑：${off}`);
    await g.run(() => mod.calm()); const [cx, cy] = await g.run(() => { const q = __spray.bench.px(__spray.bench.view.car.chassis.position.clone()); return [q.x, q.y]; }); await at('touchStart', cx, cy); await f(); for (let i = 1; i <= 14; i++) { await at('touchMove', cx, cy - i * 16); await f(); } await at('touchEnd'); await f(10); ok((await g.run(() => mod.step())) === 'pull', '真的手指拆不開底盤');
    ok(await p.locator('.mute').isVisible(), '工作桌沒有靜音鍵'); await p.locator('.back').tap(); await f(40); ok((await p.locator('.go').textContent()) === '繼續改裝', `回首頁按鈕應為「繼續改裝」：${await p.locator('.go').textContent()}`);
    await g.close(); return { bad, errors: g.errors };
  },
};
CASES[name]().then((r) => console.log(JSON.stringify({ name, size, seed, ...r, errors: [...new Set(r.errors)].slice(0, 5) })), (e) => { console.log(JSON.stringify({ name, size, seed, crash: e.message.slice(0, 500), bad })); process.exit(1); });
