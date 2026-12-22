// 改裝的自動玩家：從工作桌開始，用真的手指事件把每一步做完。skill：0 亂做、1 普通、2 仔細
const { open, inPage: botInPage } = require('./bot.cjs');

async function openBench(size, opts = {}) {
  const g = await open(size, { car: 'hachi', home: true, ...opts });
  await g.page.evaluate(inPage);
  return g;
}
function inPage() {
  const s = __spray, b = s.bench, R = Math.random, gauss = () => (R() + R() + R() + R() - 2) * 0.9, W = innerWidth, V = () => s.camera.position.clone(), lift = bot.lift;
  const step = () => b.m.step, px = (p) => { const q = b.px(p); return [q.x, q.y]; };
  const dev = [22, 9, 3]; // 手抖幾 px
  const m = (window.mod = {
    t0: 0, step,
    begin() { if (!b.on) s.begin(); m.t0 = bot.t; m.calm(); },
    calm() { let n = 0; do bot.f(); while (!b.ready && n++ < 100); bot.f(8); },
    down(x, y) { bot.raw('pointerdown', x, y); bot.f(); }, to(x, y, n = 1) { bot.raw('pointermove', x, y); bot.f(n); }, up(x, y) { bot.raw('pointerup', x, y); bot.f(); },
    tap(text) { const k = [...document.querySelectorAll('.tray button')].find((q) => q.textContent.startsWith(text)); if (!k || k.disabled) return false; k.click(); bot.f(); return true; },
    labels() { return [...document.querySelectorAll('.tray button')].map((q) => q.textContent + (q.disabled ? '(停用)' : '')); },
    /** 轉螺絲。亂做的人常常對不準、圈越畫越大 */
    turn(k, only = 9) {
      const from = step(), dir = from === 'unscrew' ? -1 : 1; let n = 0;
      while (step() === from && n++ < 40 && only > 0) {
        m.calm(); const out = dir < 0, i = b.m.screws.findIndex((q) => (out ? q < 1 : q > 0)), h = b.world('chassis', [b.view.car.screws[i][0], b.view.screws[i].position.y, b.view.car.screws[i][2]]), [x, y] = px(h), was = b.m.screws[i];
        const cx = x + gauss() * dev[k], cy = y + lift + gauss() * dev[k], r = 34 + R() * 14; let a = -1.57, grow = 0;
        m.down(cx, cy); // 先對準，再開始畫圈
        for (let q = 0; q < 110 && step() === from && (out ? b.m.screws[i] < 1 : b.m.screws[i] > 0); q++) { a += dir * (0.5 + R() * 0.25); grow += k ? 0 : R() * 0.9; m.to(cx + Math.cos(a) * (r + grow), cy + r + Math.sin(a) * (r + grow)); if (q === 12 && b.m.screws[i] === was) break; }
        m.up(cx, cy); if (out ? b.m.screws[i] >= 1 : b.m.screws[i] <= 0) only--;
      }
    },
    swipe(x, y, dx, dy, n) { m.down(x, y); for (let i = 1; i <= n && true; i++) m.to(x + (dx * i) / n, y + (dy * i) / n); m.up(x + dx, y + dy); },
    lift() { m.calm(); const [x, y] = px(b.view.car.chassis.position.clone()); m.swipe(x, y, 0, -innerHeight * 0.26, 14); bot.f(10); },
    pull(count = 2) { for (let i = 0; i < 2 && count-- > 0; i++) { if (step() !== 'pull') return; m.calm(); const k = b.m.axles[0] ? 0 : 1, w = b.view.car.wheels, [x, y] = px(b.world('chassis', [k ? w.xr : w.xf, w.y, 0.2])); m.swipe(x, y, 0, -innerHeight * 0.22, 12); } bot.f(12); },
    fit(count = 2) { for (let i = 0; i < 6 && step() === 'fit' && count > 0; i++) { m.calm(); const k = b.m.axles[0] ? 1 : 0, w = b.view.car.wheels, x = k ? w.xr : w.xf, a = px(V().set(x, -0.38 + 0.145, 1.18)), c = px(b.world('chassis', [x, w.y, 0])), was = !!b.m.axles[k]; m.swipe(a[0], a[1], c[0] - a[0], c[1] - a[1], 16); if (!was && b.m.axles[k]) count--; } },
    shut() { m.calm(); const [x, y] = px(b.view.car.shell.position.clone()); m.swipe(x, y, 4, innerHeight * 0.45, 18); bot.f(8); },
    flick() {
      for (let i = 0; i < 6 && step() === 'flick' && !m.labels().includes('拆開'); i++) { m.calm(); const w = b.view.car.wheels, [x, y] = px(b.world('chassis', [i % 2 ? w.xr : w.xf, w.y, 0.35])); m.down(x - 40, y - 8); for (let q = 1; q < 6; q++) m.to(x - 40 + q * 24, y - 8); m.up(x + 90, y - 8); bot.f(30); }
      let n = 0; while (step() === 'flick' && !m.labels().includes('拆開') && n++ < 160) bot.f(); return m.labels();
    },
    sandArch() { for (let i = 0; i < 40 && step() === 'arch'; i++) { m.calm(); const w = b.view.car.wheels, bad = [0, 1].find((q) => b.m.axles[q] && s.rubs(b.view.car, b.m, q) === 'arch'), c = b.world('chassis', [bad ? w.xr : w.xf, w.y, 0.37]); const [x, y] = px(c.clone().setY(c.y + 0.17)); m.down(x - 40, y + lift); for (let q = 0; q < 30 && step() === 'arch'; q++) m.to(x + 45 * Math.sin(q * 0.9), y + lift); m.up(x, y + lift); } },
    /** 線鋸：speed 是每秒拉幾個螢幕寬 */
    saw(k, until = 1) {
      m.calm(); const ref = Math.min(W, 560), [cx, cy] = px(b.world('shell', [b.view.car.deck.x0 + 0.03, b.view.car.deck.at(b.view.car.deck.x0 + 0.03, 0.19)[1] + s.tuning.sawStub, 0])), y0 = cy + lift + gauss() * dev[k], speed = [4.6, 2.4, 1.8][k], amp = ref * 0.24; let ph = 0, drift = 0, n = 0;
      m.down(cx, y0);
      while (step() === 'saw' && b.m.cut < until && n++ < 600) { ph += (speed * ref) / 20 / amp; drift = drift * 0.93 + gauss() * [9, 2.6, 1][k]; const u = Math.abs((((ph / 2) % 2) + 2) % 2 - 1) * 2 - 1; m.to(cx + u * amp, y0 + drift); }
      m.up(cx, y0); bot.f(12);
    },
    /** 在兩個腳座的位置來回磨 secs 秒 */
    rub(tool, secs, k) { m.calm(); m.tap(tool); for (const z of [0.19, -0.19]) { const [x, y] = px(b.world('shell', b.view.car.deck.at(b.view.car.deck.mount[0], z))); m.down(x, y + lift); for (let q = 0; q < secs * 20; q++) m.to(x + Math.sin(q * 0.8) * 34 + gauss() * dev[k], y + lift + Math.sin(q * 0.23) * 14 + gauss() * dev[k] * 0.6); m.up(x, y + lift); } },
    /** 看到坑就補土、看到凸就磨，直到平 */
    repair(k) { for (let i = 0; i < 9; i++) { const f = b.view.deck.flaws(); if (f.bump > 0.05 || (f.pit <= 0.03 && (f.bump > 0.012 || f.haze > 0.02))) m.rub('砂紙', 2, k); else if (f.pit > 0.03) m.rub('補土', 0.8, k); else break; } return b.view.deck.flaws(); },
    glue(k, amount) { m.calm(); for (const i of [0, 1]) { const z = i ? -0.19 : 0.19, [x, y] = px(b.world('shell', b.view.car.deck.at(b.view.car.deck.mount[0], z))), want = amount ?? [2.3, 1.1, 0.85][k] * (1 + gauss() * [0.6, 0.35, 0.12][k]); m.down(x, y + lift); let n = 0; while (b.m.glue[i] < want && n++ < 90) bot.f(); m.up(x, y + lift); } m.tap('黏上去'); },
    /** 壓上去：手指拖到位再按住 */
    place(k) { m.calm(); const { mount } = b.view.car.deck, at = (x, z) => px(b.world('shell', b.view.car.deck.at(mount[0] + x, z))), a = at(0, 0.02), e = [gauss() * dev[k] * 0.7, gauss() * dev[k] * 0.7], c = at(0, 0); m.down(a[0], a[1] + lift); for (let q = 1; q <= 14; q++) m.to(a[0] + (at(0.05, -0.11)[0] - c[0] + e[0]) * (q / 14), a[1] + lift + (at(0.05, -0.11)[1] - c[1] + e[1]) * (q / 14)); let n = 0; while (step() === 'place' && n++ < 60) bot.f(); m.up(c[0], c[1]); bot.f(30); return step(); },
    wheels(id, k) { m.tap('換輪框'); m.turn(k); m.lift(); m.pull(); m.calm(); m.tap(id); m.fit(); m.shut(); m.turn(k); return m.flick(); },
    wing(id, k) { m.tap('換尾翼'); m.saw(k); if (k === 2) m.repair(k); else m.rub('砂紙', k ? 2.2 : 0.5, k); const flaws = b.view.deck.flaws(); m.calm(); m.tap('裝尾翼'); m.calm(); m.tap(id); for (let i = 0; i < 4 && !b.m.wing; i++) { m.glue(k); for (let q = 0; q < 5 && step() === 'place'; q++) m.place(k); } if (step() === 'tidy') { if (k) m.rub('砂紙', k * 1.6, k); m.tap('好了'); } bot.f(6); return flaws; },
    finish() { m.tap('完成'); let n = 0; while (s.state().phase !== 'result' && n++ < 200) bot.f(); const r = s.state().review; return r && { grade: r.grade, score: r.score, rows: r.rows, quip: r.quip, secs: Math.round(bot.t - m.t0) }; },
    look() { const q = b.m; return { step: q.step, axles: q.axles, wing: q.wing, screws: q.screws, parts: { ...s.save.parts }, pos: q.pos, slips: q.slips, did: q.did }; },
  });
}
/** 重新整理網頁，再把自動玩家裝回去 */
async function reload(g, how) {
  await (how ? how() : g.page.reload()); await g.page.waitForFunction('window.__spray && !window.bot', null, { timeout: 20000 });
  await g.page.evaluate(botInPage, [g.touch, g.seed, g.fast]); await g.page.evaluate(inPage); await g.run(() => mod.begin());
}
module.exports = { openBench, reload };
