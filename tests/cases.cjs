// 一個案例：node tests/cases.cjs <案例> [尺寸] [參數]。最後印一行 JSON，bad 是空的就是過了
const P = require('./play.cjs');
const [, , name, size = 'phone', arg = ''] = process.argv, bad = [], info = {}, ok = (v, why) => { if (!v) bad.push(why); }, same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
/** 每種零件總共幾份：零件盒裡、車上、手上的加起來，一份都不能少 */
const COUNT = `(() => { const S = __spray, m = S.bench.m, n = { ...S.save.parts }, add = (id) => { if (id && id !== 'stock') n[id] = (n[id] ?? 0) + 1; }; add(m.rims ?? m.axles[0] ?? m.axles[1]); add(m.wing); add(m.pick); if (m.kit && m.kit.id) add(m.kit.id); for (const q of ['front', 'rear', 'skirt']) add(m.kits[q]); return Object.keys(n).sort().map((k) => k + n[k]).join(' '); })()`;
const toBooth = (L) => L.ev(async () => { __spray.begin(); await calm(3); mod.bare(); await calm(); });
const face6 = [[0, 12], [180, 12], [-90, 14], [90, 14], [0, 58], [180, 58]];
/** 找漏噴、補到滿 */
const touchUp = (L, n) => L.ev(async (n) => { const s = __spray, { W, H } = T; for (let i = 0; i < n; i++) { const m = s.drips.findMiss(); if (!m || m.left < 0.004) break; T.press('找漏噴'); await calm(3); const q = m.at.clone().applyMatrix4(s.car().body.matrixWorld).project(s.camera), x = ((q.x + 1) / 2) * W, y = ((1 - q.y) / 2) * H, R = s.painter.radius; if (!s.painter.over(x, y)) continue; T.drag([[x, y], [x - R, y - R * 0.5], [x + R, y - R * 0.5], [x + R, y + R * 0.2], [x - R, y + R * 0.2], [x - R * 0.6, y + R * 0.7], [x + R * 0.6, y + R * 0.7]], 300); } T.press('看整台'); await calm(3); }, n);
const spray = async (L, views, gap, v) => { for (const [y, q] of views) await L.ev(([y, q, gap, v]) => { T.face(y, q); T.fill(0, 1, gap, v * (Math.min(T.W, 560) / 390)); }, [y, q, gap, v]); };
const finish = (L, dry = true) => L.ev(async (dry) => { T.press('噴好了'); await calm(3); let k = 0; while (dry && __spray.drips.left > 0 && k++ < 400) T.f(); mod.shutNow(); mod.tap('完成'); let n = 0; while (__spray.state().phase !== 'result' && n++ < 300) T.f(); const r = __spray.state().review; return { grade: r.grade, score: r.score, rows: r.rows.map((q) => q.join(' ')) }; }, dry);

const CASES = {
  /** 噴一台：sloppy 亂噴、careful 看著整台仔細噴、near 拉近了仔細噴 */
  async paint(L) {
    const [car, style] = arg.split(','); await P.arm(L); await P.car(L, car, 'zinc'); await toBooth(L); if (style === 'sloppy') await spray(L, [[-36, 20], [144, 20]], 1.6, 700); else { const views = /kagami|cuneo/.test(car) ? face6.slice(0, 5) : face6; /* 扁車六面都掃，車尾會疊太厚 */ if (style === 'near') for (const [y, q] of views) await L.ev(([y, q]) => T.near(y, q, 0.8, 330), [y, q]); else await spray(L, views, 0.8, 330); await touchUp(L, 8); }
    const cover = await L.ev(() => __spray.drips.progress()), r = await finish(L, style !== 'sloppy'); Object.assign(info, { cover, r }); if (style === 'sloppy') ok(r.grade === 'C', `亂噴應該是 C：${JSON.stringify(r)}`); else { ok(cover > 0.96, `每個地方都要噴得到：${cover}`); ok(r.rows[0].endsWith('45/45') && r.rows[1].endsWith('35/35'), `面積、厚度應該拿得到滿分：${r.rows}`); ok(r.grade === 'S' || (r.grade === 'A' && /流漆 [12] 道/.test(r.rows[2])), `仔細噴應該是 S，流一兩道是 A：${JSON.stringify(r)}`); }
  },
  /** 沒噴到就不能滿分：只噴一面 */
  async honest(L) { await P.arm(L); await P.car(L, 'sanma', 'zinc'); await toBooth(L); await spray(L, [[0, 14]], 0.8, 330); const r = await finish(L); info.r = r; ok(/ 0\/45|[ 　]0\/45/.test(r.rows[0]), `只噴一面，面積應該 0 分：${r.rows[0]}`); ok(r.grade === 'C', `應該是 C：${r.grade}`); },
  /** 膠帶：手貼、圖樣、噴、撕，貼住的地方沒漆、不算漏噴 */
  async tape(L) {
    await P.arm(L); await P.car(L, 'hachi', 'zinc'); await toBooth(L);
    const n = await L.ev(() => { T.press('膠帶'); T.face(0, 20); const [x0, y0, x1, y1] = T.box(), y = (y0 + y1) / 2; T.drag([[x0 + 40, y - 6], [x1 - 40, y - 10]]); const hand = __spray.strips.list.length; T.press('雙線'); return [hand, __spray.strips.list.length]; }); ok(n[0] === 1 && n[1] > 1, `膠帶貼不上去：${n}`);
    await spray(L, [[-20, 40]], 0.8, 330); const left = await L.ev(() => { const s = __spray; T.press('噴好了'); T.f(30); for (let i = 0; i < 12 && s.strips.list.length; i++) { const q = s.strips.list[0], k = Math.floor(q.p.length / 6) * 3, m = q.n.slice(k, k + 3), side = Math.abs(m[2]) > 0.6; s.control.pose(side ? (m[2] > 0 ? 0 : 180) : -36, side ? 12 : 50); T.f(14); const vis = []; for (let j = 0; j < q.p.length / 3; j++) { const c = T.px(q.p.slice(j * 3, j * 3 + 3)), h = s.painter.touch(...c); if (h && h.on && s.strips.under(h.p, h.n) === 0) vis.push(c); } if (vis.length) T.drag([vis[0], vis[vis.length - 1], [vis[vis.length - 1][0], vis[vis.length - 1][1] - 60]], 420, 0); T.f(12); } return s.strips.list.length; });
    ok(left === 0, `膠帶撕不完，剩 ${left}`); await L.p.waitForTimeout(1100); const r = await L.ev(async () => { await calm(3); return { phase: __spray.state().phase, keep: __spray.item().keep.length }; }); ok(r.phase === 'bench' && r.keep > 0, `撕完沒有回工作桌：${JSON.stringify(r)}`);
  },
  /** 水貼：泡水、放、壓氣泡、上金油 */
  async decal(L) {
    await P.arm(L); await P.car(L, 'r9'); await toBooth(L); const r = await L.ev(async () => { const s = __spray, had = s.save.parts.hand; T.press('水貼'); T.face(0, 12); document.querySelector('#booth .sheet').click(); T.f(2); const [x0, y0, x1, y1] = T.box(), x = (x0 + x1) / 2, y = (y0 + y1) / 2 + 8; T.drag([[x - 30, y], [x, y]], 200); T.press('貼上'); await calm(3); const d = s.decals[0], c = T.px(d.s.p), was = d.left; for (let k = -3; k <= 3 && s.booth.decal; k++) T.drag([[c[0] - 80, c[1] + k * 14], [c[0] + 80, c[1] + k * 14]], 300, 0); await calm(3); return { was, left: d.left, used: had - (s.save.parts.hand ?? 0) }; });
    ok(r.was > 0.9 && r.left < 0.2 && r.used === 1, `水貼沒貼好：${JSON.stringify(r)}`); await L.ev(() => { T.press('噴漆'); [...document.querySelectorAll('#booth .can')].find((b) => b.getAttribute('aria-label').startsWith('亮光金油')).click(); }); await spray(L, [[0, 14]], 0.8, 330); ok((await L.ev(() => __spray.decals[0].s.coat)) === 1, '金油沒有蓋住水貼');
  },
  /** 復原、重新整理、顯示核心重置：漆、膠帶、漆罐都還在 */
  async resume(L) {
    await P.arm(L); await P.car(L, 'kagami', 'zinc'); await toBooth(L); const r = await L.ev(() => { const o = {}, u = () => !T.tab('復原').disabled; T.raw('pointerdown', 6, 120); T.f(2); T.raw('pointerup', 6, 120); T.f(6); o.miss = u(); T.face(0, 14); T.fill(); T.f(6); o.p1 = __spray.drips.progress(); T.f(160); T.press('復原'); T.f(6); o.p0 = __spray.drips.progress(); T.fill(); T.f(140); o.p = __spray.drips.progress(); T.press('膠帶'); T.press('腰線'); o.strips = __spray.strips.list.length; o.red = __spray.save.cans.red; return o; });
    ok(!r.miss, '點空白處不該佔掉復原'); ok(r.p1 > 0.3 && r.p0 === 0, `復原不對：${r.p1} → ${r.p0}`); await L.ev(() => __spray.flushFilm()); await L.p.waitForTimeout(400);
    if (arg === 'gl') { await L.ev(() => { window.old = 1; document.getElementById('view').getContext('webgl2').getExtension('WEBGL_lose_context').loseContext(); }); await L.p.waitForFunction(() => !window.old && window.__spray, null, { timeout: 30000 }); L.errs.length = 0; } else await L.p.reload();
    await L.ready(); const b = await L.ev(async () => { await calm(); return { phase: __spray.state().phase, p: __spray.drips.progress(), strips: __spray.strips.list.length, red: __spray.save.cans.red }; }); info.r = [r, b]; ok(b.phase === 'booth' && Math.abs(b.p - r.p) < 0.06 && b.strips === r.strips && b.red === r.red, `重新整理後不一樣：${JSON.stringify([r, b])}`);
  },
  /** 連存兩次漆，第一份故意拖慢：留下來的一定要是新的那份 */
  async flush(L) {
    await P.arm(L); await P.car(L, 'r9', 'zinc'); await toBooth(L); const p = await L.ev(async () => {
      const s = __spray, real = s.film.export.bind(s.film); let slow = true, late = false, go; const hold = new Promise((r) => (go = r)); s.film.export = async () => { const w = slow; slow = false; const d = await real(); if (w) await hold; else late = true; return d; };
      T.face(0, 14); slow = false; T.fill(); T.f(140); await s.flushFilm(); slow = true; T.press('復原'); T.f(6); const first = s.drips.progress() === 0; late = false; void s.flushFilm(); await new Promise((r) => setTimeout(r, 300)); T.fill(); T.f(6); void s.flushFilm(); if (!first || slow) return -1; for (let i = 0; i < 80 && !late; i++) await new Promise((r) => setTimeout(r, 100)); await new Promise((r) => setTimeout(r, 1000)); go(); await new Promise((r) => setTimeout(r, 1500)); await s.flushFilm(); return s.drips.progress(); });
    ok(p > 0.2, `沒噴到：${p}`); await L.p.reload({ timeout: 30000 }); await L.ready(); const b = await L.ev(async () => { await calm(); return __spray.drips.progress(); }); info.r = [p, b]; ok(Math.abs(b - p) < 0.06, `存到舊的那份：${p} → ${b}`);
  },
  /** 鋸尾翼到黏新的：0 亂做 C、2 仔細 S，不會鋸到漆，零件不會少 */
  async wing(L) {
    const [car, k] = arg.split(','); await P.arm(L); await P.car(L, car); const r = await L.ev(async ([k, C]) => { mod.begin(); mod.film(); mod.calm(); const a = eval(C), w = await mod.wing('GT', k); const b = eval(C); mod.tap('完成'); let n = 0; while (__spray.state().phase !== 'result' && n++ < 300) bot.f(); const v = __spray.state().review; return { w, same: a === b || [a, b], g: v.grade, s: v.score, rows: v.rows }; }, [+k, COUNT]);
    info.r = r; ok(r.same === true, `零件不見了：${r.same}`); ok(r.w.end === 'hub', `卡在 ${r.w.end}`); ok(r.w.saw.pit < 0.05, `鋸到漆了：${r.w.saw.pit}`); ok(+k ? 'SA'.includes(r.g) : 'BC'.includes(r.g), `等級 ${r.g} ${r.s}`);
  },
  /** 大腳磨輪拱、五星磨底盤：卡片先提醒、撥輪子講原因、修得好 */
  async rub(L) {
    await P.arm(L); await P.car(L, arg || 'hachi'); const r = await L.ev((C) => { mod.begin(); mod.film(); mod.calm(); const a = eval(C), o = {}, look = () => [mod.step(), mod.labels().join(), document.getElementById('say').textContent]; mod.tap('輪框'); mod.turn(1); mod.lift(); mod.pull(); mod.calm(); o.cards = mod.labels(); mod.tap('大腳'); mod.fit(); mod.shut(); mod.turn(1); mod.flick(); o.big = look(); mod.tap('磨輪拱'); mod.sandArch(); mod.flick(); o.big2 = mod.step(); mod.wheels('五星', 1); o.star = look(); mod.tap('拆開'); mod.turn(1); mod.lift(); mod.pull(); mod.calm(); mod.tap('五星'); mod.calm(); mod.tap('墊片'); mod.fit(); mod.shut(); mod.turn(1); mod.flick(); o.star2 = mod.step(); o.same = a === eval(C); return o; }, COUNT);
    info.r = r; ok(r.cards.some((c) => /^大腳.*磨輪拱/.test(c)) && r.cards.some((c) => /^五星.*磨底盤/.test(c)), '輪框卡片沒有先提醒'); ok(r.big[1].includes('磨輪拱') && /輪拱/.test(r.big[2]), `大腳沒講原因：${r.big}`); ok(r.big2 === 'hub', '磨過輪拱還是不順'); ok(/底盤/.test(r.star[2]), `五星沒講原因：${r.star}`); ok(r.star2 === 'hub', '加墊片還是不順'); ok(r.same, '零件不見了');
  },
  /** 客人寄來輪子壞掉的車：毛屑、彎軸 */
  async fault(L) {
    await P.arm(L); await P.car(L, 'mikan'); const r = await L.ev((why) => { const S = __spray, b = S.bench, o = {}; S.item().mod.fault = why; mod.begin(); mod.film(); mod.calm(); mod.tap('撥輪子'); mod.calm(); mod.flick(); o.say = document.getElementById('say').textContent; mod.tap('拆開'); mod.turn(1); mod.lift(); mod.calm(); if (why === 'fluff') { const q = b.px(b.view.fluff.getWorldPosition(new S.THREE.Vector3())); mod.swipe(q.x, q.y, 0, -innerHeight * 0.22, 12); bot.f(10); mod.tap('蓋回去'); } else { mod.pull(); mod.calm(); mod.tap('細網'); mod.fit(); } mod.shut(); mod.turn(1); mod.flick(); o.end = mod.step(); return o; }, arg);
    info.r = r; ok((arg === 'fluff' ? /卡了/ : /彎/).test(r.say), `沒講原因：${r.say}`); ok(r.end === 'hub', `修不好：${r.end}`);
  },
  /** 套件：拔舊的、黏土、貼上去、再拆掉 */
  async kit(L) {
    await P.arm(L); await P.car(L, arg || 'r9'); const r = await L.ev((C) => { const b = __spray.bench, W = innerWidth, H = innerHeight; mod.begin(); mod.film(); mod.calm(); const a = eval(C), old = b.x.ring; let ring = [0, 0]; b.x.ring = (x, y, r, w) => { if (r > 0 && b.m.step === 'clay') ring = [x, y]; old(x, y, r, w); };
      for (const id of ['賽道前下巴', '賽道側裙', '賽道後分流']) { mod.tap('套件'); mod.calm(); mod.tap(id); mod.calm(); if (b.m.step === 'kitoff') { mod.swipe(W / 2, H * 0.45, 0, H * 0.2, 10); mod.calm(); } for (let i = 0; i < 12 && b.m.step === 'clay'; i++) { bot.f(12); const [x, y] = ring; mod.down(x, y); bot.f(9); mod.up(x, y); } mod.calm(); mod.down(W / 2, H * 0.75); for (let q = 1; q <= 14; q++) mod.to(W / 2, H * 0.75 - H * 0.2 * (q / 14)); bot.f(50); mod.up(W / 2, H * 0.5); bot.f(20); }
      const on = { ...b.m.kits }; mod.tap('套件'); mod.calm(); mod.tap('拆賽道側裙'); mod.calm(); mod.swipe(W / 2, H * 0.45, 0, H * 0.2, 10); mod.calm(); return { on, off: b.m.kits.skirt, same: a === eval(C) }; }, COUNT);
    info.r = r; ok(same(r.on, { front: 'frontR', rear: 'rearR', skirt: 'skirtR' }), `套件沒裝上：${JSON.stringify(r.on)}`); ok(!r.off && r.same, '拆套件後零件不對');
  },
  /** 工作桌每一步都重新整理：回到同一步、進度一樣、零件不少 */
  async refresh(L) {
    await P.arm(L); await P.car(L, 'hachi'); const seen = []; await L.ev(() => { mod.begin(); mod.film(); mod.calm(); });
    const snap = () => L.ev((C) => { const m = JSON.parse(JSON.stringify(__spray.bench.m)), f = Object.values(__spray.bench.view.deck.flaws()).map((v) => +v.toFixed(2)); m.field = ''; return { m, f, n: eval(C) }; }, COUNT), total = (await snap()).n;
    const check = async (want) => { await L.ev(() => __spray.flushFilm()); const a = await snap(); await L.p.reload(); await L.ready(); await P.arm(L, false); await L.ev(() => { mod.film(); mod.calm(); }); const b = await snap(); seen.push(b.m.step); ok(a.m.step === want, `應該在 ${want}，卻在 ${a.m.step}`); ok(same(a.m, b.m), `${want}：重新整理後不一樣 ${JSON.stringify(a.m)} → ${JSON.stringify(b.m)}`); ok(a.f.every((v, i) => Math.abs(v - b.f[i]) < 0.06), `${want}：切口不一樣 ${a.f} → ${b.f}`); ok(b.n === total, `${want}：零件 ${total} → ${b.n}`); }, go = (f) => L.ev(f);
    if (arg === 'wheels') {
      await check('hub'); await go(() => { mod.tap('輪框'); mod.turn(2, 1); }); await check('unscrew'); await go(() => mod.turn(2)); await check('lift'); await go(() => { mod.lift(); mod.pull(1); }); await check('pull'); await go(() => mod.pull()); await check('wheels'); await go(() => { mod.calm(); mod.tap('大腳'); mod.fit(1); }); await check('fit'); await go(() => mod.fit()); await check('shut'); await go(() => { mod.shut(); mod.turn(2, 1); }); await check('screw'); await go(() => mod.turn(2)); await check('flick'); await go(() => { mod.flick(); mod.tap('磨輪拱'); mod.calm(); }); await check('arch');
    } else {
      await go(() => { mod.tap('鋸尾翼'); mod.saw(1, 0.5); }); await check('saw'); await go(() => mod.saw(1)); await check('smooth'); await go(() => { mod.repair(2); mod.tap('補漆'); mod.film(); }); await check('touch'); await go(() => { mod.touch(2); mod.tap('好了'); }); await check('wing'); await go(() => { mod.calm(); mod.tap('GT'); mod.calm(); }); await check('glue'); await go(() => { mod.glue(2); mod.calm(); }); await check('place'); await go(() => { for (let i = 0; i < 5 && mod.step() === 'place'; i++) mod.place(2); mod.calm(); if (mod.step() === 'tidy') { mod.rub('砂紙', 3, 2); mod.tap('好了'); } }); await check('hub');
    } info.seen = seen;
  },
  /** 一張委託從信箱做到收錢。參數：樣板,包材,盒子 */
  async order(L) {
    const [tpl, pack, card] = arg.split(','), { p, ev } = L; await P.arm(L); await ev(([tpl, pack, card]) => { const s = __spray, o = s.orders.makeOrder(true, tpl); o.models = o.models.map(() => 'hachi'); o.pack = pack; o.card = o.card.map(() => card); s.save.orders = [o]; s.save.done = 6; }, [tpl, pack, card]);
    const money = await ev(() => __spray.save.money), ph = () => ev(() => __spray.unbox.phase), until = (w) => p.waitForFunction((w) => __spray.unbox.phase === w, w, { timeout: 60000 }), edge = () => ev(() => { const s = __spray, v = (x) => { const q = new s.THREE.Vector3(x, s.MAT_Y + 0.95, 0).project(s.camera); return [((q.x + 1) / 2) * innerWidth, ((1 - q.y) / 2) * innerHeight]; }; return [v(-1.1), v(1.1)]; }), drag = (pts, v = 300) => ev(([pts, v]) => T.drag(pts, v, 0), [pts, v]);
    await p.locator('.mail').click(); await p.locator('.letter .accent').click(); await until('cut'); await ev(() => T.f(30)); let [a, b] = await edge(); const mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; await drag([a, b]); await ev(() => T.f(20)); ok((await ph()) === 'open', `膠帶割不開：${await ph()}`); const nick = await ev(() => __spray.save.orders[0].nick); ok(!nick, '慢慢割不該刮到盒子'); await drag([mid, [mid[0], mid[1] - innerH(size) * 0.2]]); await ev(() => T.f(24)); for (let i = 0; i < 6 && (await ph()) === 'pack'; i++) { await drag([mid, [mid[0] + 40, mid[1] - innerH(size) * 0.28]], 500); await ev(() => T.f(12)); }
    ok((await ph()) === 'note', `包材拿不開：${await ph()}`); await ev(() => T.f(20)); await p.mouse.click(...mid); await p.locator('#note .accent').click(); await ev(() => T.f(32)); await p.mouse.click(...mid); await ev(() => T.f(40)); await p.waitForFunction(() => __spray.state().phase === 'bench', null, { timeout: 40000 });
    const cars = await ev(() => __spray.save.orders.find((o) => o.state === 'work').cars.length); info.tasks = await ev(() => __spray.save.orders[0].tasks);
    for (let i = 0; i < cars; i++) {
      if (i) { await p.locator('#pin').click(); await p.locator('#note button', { hasText: '改第' }).click(); await p.waitForFunction((i) => __spray.state().cur === __spray.save.orders[0].cars[i], i, { timeout: 40000 }); } await ev(() => { mod.film(); mod.calm(); });
      if (info.tasks.some((k) => k.kind === 'wheels')) { const n = await ev(() => __spray.save.orders[0].tasks.find((k) => k.kind === 'wheels').id); await ev((n) => mod.wheels(n, 2), { mesh: '細網', eight: '八爪', ten: '十輻槍灰', snow: '雪花金', tri: '三葉', steel: '鐵圈', split: '兩片式金' }[n]); }
      if (info.tasks.some((k) => k.kind === 'paint')) { await ev(async () => { mod.apart(2); await calm(); const id = __spray.save.orders[0].tasks.find((k) => k.kind === 'paint').id, n = Object.keys(__spray.save.cans).filter((c) => __spray.save.cans[c] > 0); window.can_ = id; const want = __spray.can(id).name; [...document.querySelectorAll('#booth .can')].find((b) => b.getAttribute('aria-label').startsWith(want + '（')).click(); }); await spray(L, face6, 0.8, 330); await touchUp(L, 5); await ev(async () => { T.press('噴好了'); await calm(3); mod.close(2); if (mod.step() === 'flick') mod.flick(); }); }
    }
    ok(await p.locator('#pin').isVisible(), '紙條沒有釘在桌上'); const pin = await p.locator('#pin').textContent(); ok(pin === `紙條 ${info.tasks.length}/${info.tasks.length}`, `紙條沒有劃掉：${pin}`); await ev(() => mod.tap('交件')); await p.locator('#note .accent').click(); await until('tape'); await ev(() => T.f(30)); [a, b] = await edge(); await drag([a, [b[0] + 8, b[1]]]); await ev(() => T.f(60)); await p.waitForFunction(() => { step(0.05, 0.05, false); return !!__spray.state().card; }, null, { timeout: 30000 });
    const r = await ev(() => ({ phase: __spray.state().phase, r: __spray.state().review, money: __spray.save.money, mail: __spray.save.orders.length, items: Object.keys(__spray.save.items).length, shelf: __spray.save.shelf.length })); info.r = r; ok(r.phase === 'result' && 'SA'.includes(r.r.grade), `結帳：${JSON.stringify(r.r)}`); ok(r.money > money + 100, `錢沒進來：${money} → ${r.money}`); ok(r.items === r.shelf, '客人的車沒還回去'); ok(r.mail > 0, '信箱空了');
    if (process.env.SHOT) { await ev(() => step(0.1)); await L.shot(process.env.SHOT); }
  },
  /** 真的手指（瀏覽器的觸控事件）：點罐子、噴、兩指縮放，縮放不會留下漆 */
  async touch(L) {
    const { p, ev } = L; await P.arm(L); await P.car(L, 'r9', 'zinc'); await toBooth(L); const cdp = await p.context().newCDPSession(p), f = (n) => ev((n) => T.f(n), n), at = (type, ...pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y], id) => ({ x, y, id })) });
    await p.locator('#booth .can').nth(1).tap(); ok((await ev(() => __spray.painter.can.id)) === 'navy', '點罐子沒換色'); const c = await ev(() => { T.face(0, 14); const [x0, y0, x1, y1] = T.box(); return [(x0 + x1) / 2, (y0 + y1) / 2 + 14]; });
    await at('touchStart', [c[0] - 40, c[1]]); await f(1); await at('touchStart', [c[0] - 40, c[1]], [c[0] + 40, c[1]]); await f(1); for (let i = 1; i <= 10; i++) { await at('touchMove', [c[0] - 40 - i * 6, c[1]], [c[0] + 40 + i * 6, c[1]]); await f(1); } await at('touchEnd'); await f(20);
    const z = await ev(() => [__spray.state().zoom, __spray.drips.progress()]); ok(z[0] > 1.8, `兩指沒有放大：${z[0]}`); ok(z[1] < 0.004, `縮放時留下漆：${z[1]}`); await ev(() => T.press('看整台')); await f(20); await at('touchStart', [c[0] - 60, c[1] + 40]); await f(2); for (let i = 1; i <= 16; i++) { await at('touchMove', [c[0] - 60 + i * 7, c[1] + 40]); await f(1); } await at('touchEnd'); await f(10); const q = await ev(() => __spray.drips.progress()); ok(q > 0.01, `手指噴不出漆：${q}`); ok(await p.locator('.mute').isVisible(), '沒有靜音鍵');
  },
  /** 紅漆上薄薄掃白：混色要扣分；噴厚：白的要蓋過去 */
  async mix(L) {
    await P.arm(L); await P.car(L, 'r9', 'zinc'); await toBooth(L); const use = (n) => L.ev((n) => [...document.querySelectorAll('#booth .can')].find((b) => b.getAttribute('aria-label').startsWith(n + '（')).click(), n), wait = () => L.ev(() => T.f(420));
    await use('正紅'); await spray(L, [[0, 14]], 0.8, 330); await wait(); const film = () => L.ev(() => { const d = __spray.drips; let n = 0, mud = 0; for (let i = 0; i < d.n; i++) if (d.film[i] > 0.25) { n++; if (d.share[i] < 0.75) mud++; } return { n, mud: mud / n }; });
    const red = await film(); await use('白'); await spray(L, [[0, 14]], 1.5, 700); await wait(); const thin = await film(); for (let i = 0; i < 2; i++) { await spray(L, [[0, 14]], 0.8, 330); await wait(); } const thick = await film(); Object.assign(info, { red, thin, thick });
    ok(red.mud < 0.02, `單色不該算混色：${red.mud}`); ok(thin.mud > 0.15, `薄薄蓋一層應該算混色：${thin.mud}`); ok(thick.mud < thin.mud * 0.4, `噴厚了應該蓋得過去：${thin.mud} → ${thick.mud}`);
  },
  /** 第二次開箱：快轉鈕和點兩下，三下就拿到車 */
  async fast(L) {
    const { p, ev } = L; await P.arm(L); await ev(() => { const s = __spray, o = s.orders.makeOrder(true, 'repaint'); s.save.orders = [o]; s.save.done = 3; s.save.seen.unbox = 1; }); await p.locator('.mail').click(); await p.locator('.letter .accent').click(); await p.waitForFunction(() => __spray.unbox.phase === 'cut', null, { timeout: 60000 }); await ev(() => T.f(20));
    if (arg === 'tap') await p.mouse.dblclick(195, 420); else await p.locator('.tray button', { hasText: '快轉' }).click(); await ev(() => T.f(20)); const a = await ev(() => __spray.unbox.phase); ok(a === 'note', `快轉後應該看到紙條：${a}`); if (await p.locator('#note .accent').isHidden()) await p.mouse.click(195, 420); await p.locator('#note .accent').click(); await ev(() => T.f(30)); const b = await ev(() => __spray.unbox.phase); ok(b === 'boxes', `收起紙條後：${b}`);
    if (arg === 'tap') await p.mouse.dblclick(195, 420); else await p.locator('.tray button', { hasText: '快轉' }).click(); await ev(() => T.f(60)); await p.waitForFunction(() => __spray.state().phase === 'bench', null, { timeout: 40000 }).catch(() => bad.push('沒有到工作桌'));
  },
  /** 商店買漆、買車，倉庫賣零件；重新整理後錢和東西都在 */
  async shop(L) {
    const { p, ev } = L; await P.arm(L, false); await ev(() => { __spray.save.money = 1000; }); await p.locator('.shop').click(); const st = () => ev(() => ({ money: __spray.save.money, cans: { ...__spray.save.cans }, parts: { ...__spray.save.parts }, shelf: __spray.save.shelf.length })), a = await st(); await p.locator('.item .accent').first().click(); const b = await st(); ok(b.money === a.money - 60 && b.cans.red === (a.cans.red ?? 0) + 1, `買漆不對：${JSON.stringify([a.money, b.money])}`);
    await p.locator('nav button', { hasText: '輪框' }).click(); await p.locator('nav button', { hasText: '車' }).click(); await p.locator('.item', { hasText: 'MIKAN' }).locator('.accent').click(); const c = await st(); ok(c.shelf === b.shelf + 1 && c.money === b.money - 450, `買車不對：${c.money}`); ok(await p.locator('.item', { hasText: 'CUNEO' }).locator('.accent').isDisabled(), '錢不夠還能買');
    await p.locator('.switch button', { hasText: '倉庫' }).click(); await p.locator('.thing button').first().click(); const d = await st(); ok(d.money > c.money, '賣不掉'); await p.reload(); await L.ready(); const e = await st(); ok(same(d, e), `重新整理後不一樣：${JSON.stringify([d, e])}`);
  },
  /** 存檔壞一格、備份還原、舊版搬家、存不了要講 */
  async save(L) {
    const { p, ev } = L; await P.arm(L, false); const st = () => ev(() => ({ rev: __spray.save.rev, money: __spray.save.money, parts: { ...__spray.save.parts }, shelf: [...__spray.save.shelf] })); await ev(() => { __spray.save.money = 777; __spray.commit(); __spray.commit(); }); const a = await st();
    await ev(() => { const k = 'spray64-save-' + 'ab'[__spray.save.rev % 2]; addEventListener('pagehide', () => localStorage.setItem(k, localStorage.getItem(k).slice(0, 200))); }); await p.reload(); await L.ready(); const b = await st(); ok(b.money === 777 && same(a.parts, b.parts) && same(a.shelf, b.shelf), `壞一格後救不回來：${JSON.stringify([a, b])}`);
    await L.hideDbg(); await p.locator('#keep-open').click(); const dl = p.waitForEvent('download', { timeout: 20000 }); await p.locator('#keep .down').click(); const text = require('node:fs').readFileSync(await (await dl).path(), 'utf8'); await ev(() => { __spray.save.money = 1; __spray.commit(); }); await p.locator('#keep input').setInputFiles({ name: 'bad.txt', mimeType: 'text/plain', buffer: Buffer.from(text.slice(0, -5)) }); await p.waitForFunction(() => document.querySelector('#keep .msg').textContent.includes('壞了'), null, { timeout: 5000 }).catch(() => bad.push('壞掉的備份沒有擋下來'));
    await p.locator('#keep input').setInputFiles({ name: 'ok.txt', mimeType: 'text/plain', buffer: Buffer.from(text) }); await ev(() => { window.old = 1; }); await p.locator('#keep .yes').click(); await p.waitForFunction(() => window.__spray && !window.old, null, { timeout: 30000 }); await L.ready(); ok((await st()).money === 777, '備份沒有還原');
    await ev(() => { addEventListener('pagehide', () => { localStorage.clear(); localStorage.setItem('spray64-best', '{"tofu":{"grade":"A","score":85}}'); localStorage.setItem('spray64-car', '"tofu"'); Storage.prototype.setItem = () => {}; }); }); await p.reload(); await L.ready(); const h = await ev(() => ({ car: __spray.save.car, n: __spray.save.shelf.length, best: Object.values(__spray.save.items).find((i) => i.model === 'tofu')?.best?.score })); ok(h.car === 'tofu' && h.best === 85 && h.n === 6, `舊紀錄沒有搬過來：${JSON.stringify(h)}`);
    await ev(() => { Storage.prototype.setItem = () => { throw new Error('full'); }; __spray.commit(); }); ok((await p.locator('#keep-open').textContent()).includes('存不了'), '存不了沒有提示');
  },
};
const innerH = (s) => ({ phone: 844, wide: 390, mac: 900, small: 420 })[s];
/** 連做 40 張委託：不會破產、不會卡死、做得好賺得多 */
CASES.economy = require('./economy.cjs')(ok, info);
Object.assign(CASES, require('./fixes.cjs')({ P, ok, info, arg, toBooth, spray, touchUp, face6 }));
P.open(size).then(async (L) => { try { await CASES[name](L); } finally { console.log(JSON.stringify({ name, size, arg, bad, errors: [...new Set(L.errs)].slice(0, 4), ...(process.env.INFO ? info : {}) })); await L.b.close(); } }).catch((e) => { console.log(JSON.stringify({ name, size, arg, crash: String(e.message).slice(0, 700) })); process.exit(1); });
