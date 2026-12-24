// 百分比不倒退、即時分數、撕膠帶的指引、馬上重新整理、噴點跟手、玩法說明
module.exports = ({ P, ok, info, arg, toBooth, face6, spray }) => ({
  /** 噴滿、換色、貼膠帶、撕掉，畫面上的百分比都不能往下掉；即時分數要跟成績一樣 */
  async steady(L) {
    await P.arm(L); await P.car(L, arg, 'zinc'); await toBooth(L); await L.ev(() => { const big = document.querySelector('.pct'), real = window.step; window.drops = []; window.tag = ''; let last = 0; window.step = (a, b, c) => { real(a, b, c); const v = parseInt(big.textContent); if (isNaN(v)) return; if (v < last) drops.push([tag, last, v]); last = v; }; });
    await L.ev(() => { tag = '先貼膠帶'; T.press('膠帶'); T.press('腰線'); T.press('雙線'); T.f(6); T.press('噴漆'); tag = '噴'; }); await spray(L, face6.slice(0, 5), 0.8, 330);
    await L.ev(() => { T.f(150); tag = '疊第二色'; [...document.querySelectorAll('#booth .can')].find((b) => b.getAttribute('aria-label').startsWith('深藍')).click(); }); await spray(L, [[0, 12]], 0.8, 330);
    const r = await L.ev(async () => { const s = __spray, pc = () => parseInt(document.querySelector('.pct').textContent); T.f(150); tag = '再貼一條'; T.press('膠帶'); T.press('中線'); T.f(8); const before = pc(); tag = '撕'; T.press('噴好了'); s.booth.closing = false; for (let i = 0; i < 20 && s.strips.list.length; i++) { s.booth.at = 0; s.booth.cut = 9; s.booth.auto = true; T.f(14); } T.f(12); const live = document.querySelector('.marks').textContent, left = s.strips.list.length, after = pc(); return { before, after, live, left, drops }; });
    const f = await L.ev(async () => { if (__spray.state().phase === 'booth') T.press('噴好了'); await calm(3); mod.shutNow(); mod.tap('完成'); let n = 0; while (__spray.state().phase !== 'result' && n++ < 300) T.f(); return __spray.state().review.rows.map((q) => q[1].split('　').pop()); });
    Object.assign(info, r, { f }); ok(r.left === 0, '膠帶沒撕完'); ok(!r.drops.length, `百分比倒退：${JSON.stringify(r.drops)}`); ok(r.after >= r.before && r.before > 80, `撕完變少：${r.before} → ${r.after}`);
    const live = r.live.match(/\d+\/\d+/g) ?? []; ok(live.length === 3 && live.every((v, i) => Math.abs(parseInt(v) - parseInt(f[i])) <= 1), `噴的時候寫 ${live}，成績是 ${f}`);
  },
  /** 只照畫面指的圓圈和箭頭做，每一條膠帶都撕得掉 */
  async peel(L) {
    await P.arm(L); await P.car(L, arg, 'zinc'); await toBooth(L); await L.ev(() => { T.press('膠帶'); T.press('腰線'); T.press('雙線'); T.press('車頭'); T.press('噴漆'); }); await spray(L, [[0, 12]], 1, 500);
    const r = await L.ev(async () => {
      const k = Math.min(T.W, 560) / 390, s = __spray, el = document.querySelector(".pull"), log = []; T.press('噴好了'); await calm(3); T.f(10); const all = s.strips.list.length; let tries = 0, blind = 0;
      while (s.strips.list.length && tries++ < 24) {
        let n = 0; while (el.hidden && n++ < 80) T.f(); if (el.hidden) { blind++; break; } await calm(3); T.f(4); const say = document.querySelector('#booth .tip').textContent, m = el.style.transform.match(/-?[\d.]+(e-?\d+)?/g).map(Number), [x, y, a] = m, was = s.strips.list.length; if (!/圓圈.*還剩 \d+ 條/.test(say)) log.push(say); if (x < 0 || y < 0 || x > T.W || y > T.H) log.push('圓圈在畫面外');
        T.raw('pointerdown', x, y); T.f(); for (let i = 1; i <= 24; i++) { T.raw('pointermove', x + Math.cos(a) * i * 14 * k, y + Math.sin(a) * i * 14 * k); T.f(); } T.raw('pointerup', x + Math.cos(a) * 336 * k, y + Math.sin(a) * 336 * k); T.f(30); if (s.strips.list.length === was) log.push(`第 ${tries} 次沒撕掉`);
      }
      return { all, tries, blind, log, left: s.strips.list.length };
    });
    info.r = r; ok(r.left === 0 && !r.blind, `照著圓圈撕不完：${JSON.stringify(r)}`); ok(r.tries <= r.all + 1, `撕了 ${r.tries} 次才撕完 ${r.all} 條`); ok(!r.log.some((q) => !q.startsWith('第')), `指引不對：${r.log}`);
  },
  /** 剛噴完、甚至還按著就重新整理：漆和選好的顏色都要在。參數：放手後幾毫秒，-1 是還按著 */
  async refreshNow(L) {
    await P.arm(L); await P.car(L, 'r9', 'zinc'); await toBooth(L); await L.ev(async () => { [...document.querySelectorAll('#booth .can')].find((b) => b.getAttribute('aria-label').startsWith('深藍')).click(); T.f(4); await __spray.flushFilm(); }); let yaw = 0;
    for (const g of arg.split(',').map(Number)) {
      const a = await L.ev(async ([g, yaw]) => { const s = __spray; T.face(yaw, 12); T.f(4); const was = s.drips.progress(), [x0, y0, x1, y1] = T.box(), y = (y0 + y1) / 2 + T.lift; T.raw('pointerdown', x0 + 30, y); for (let i = 0; i < 30; i++) { T.raw('pointermove', x0 + 30 + (x1 - x0 - 60) * Math.abs(((i / 10) % 2) - 1), y); T.f(); } if (g >= 0) { T.raw('pointerup', x0 + 60, y); T.f(); } const end = performance.now() + g; while (performance.now() < end) { step(0.016, 0.016, false); await new Promise((r) => setTimeout(r, 15)); } return [was, s.drips.progress()]; }, [g, yaw]);
      await L.p.reload(); await L.ready(); const b = await L.ev(async () => { await calm(); return [__spray.state().phase, __spray.drips.progress(), __spray.painter.can.id]; }); (info.r ??= []).push([g, a, b]); ok(a[1] > a[0] + 0.1, '沒噴到'); ok(b[0] === 'booth' && Math.abs(b[1] - a[1]) < 0.02, `放手 ${g} 毫秒後重新整理，漆從 ${a[1]} 變 ${b[1]}`); ok(b[2] === 'navy', `選的顏色變成 ${b[2]}`); await P.arm(L, false); yaw = 180;
    }
  },
  /** 按著噴的時候重新整理，連續很多次都不能掉漆（只試一兩次抓不到，以前大約四次掉一次） */
  async refreshMany(L) {
    await P.arm(L); await P.car(L, 'r9', 'zinc'); await toBooth(L); info.r = []; for (let i = 0; i < 9; i++) {
      const a = await L.ev((i) => { T.face(i * 70, 12); T.f(3); const was = __spray.drips.progress(), [x0, y0, x1, y1] = T.box(), y = y0 + (y1 - y0) * (0.3 + 0.1 * (i % 5)) + T.lift; T.raw('pointerdown', x0 + 40, y); for (let k = 0; k < 14; k++) { T.raw('pointermove', x0 + 40 + ((x1 - x0 - 80) * k) / 14, y); T.f(); } return [was, __spray.drips.progress()]; }, i);
      await L.p.reload(); await L.ready(); const b = await L.ev(async () => { await calm(); return __spray.drips.progress(); }); info.r.push([...a, b]); ok(Math.abs(b - a[1]) < 0.02, `第 ${i + 1} 次重新整理，漆從 ${a[1].toFixed(3)} 變 ${b.toFixed(3)}`); await P.arm(L, false);
    }
  },
  /** 噴漆圈每一格都跟著手指，鏡頭在動也一樣；左右沒有偏、固定在手指上方 */
  async follow(L) {
    await P.arm(L); await P.car(L, 'r9', 'zinc'); await toBooth(L); const r = await L.ev(() => { const s = __spray, ring = document.getElementById('ring'), at = () => { const m = ring.style.transform.match(/-?[\d.]+/g).map(Number); return [m[0], m[1]]; }, [x0, y0, x1, y1] = T.box(), y = Math.min(T.H * 0.6, (y0 + y1) / 2 + T.lift), xs = [], lo = Math.max(30, x0 + 30), hi = Math.min(T.W - 30, x1 - 30); let worst = 0, sprays = 0; T.raw('pointerdown', (lo + hi) / 2, y); T.f(); for (let i = 0; i < 60; i++) { const x = (lo + hi) / 2 + ((hi - lo) / 2) * Math.sin(i / 5); T.raw('pointermove', x, y); T.f(); if (s.painter.gun) sprays++; const q = at(); worst = Math.max(worst, Math.abs(q[0] - x), Math.abs(q[1] - (y - T.lift))); xs.push(q[0]); } T.raw('pointerup', x0, y); return { worst, sprays, lift: T.lift }; });
    info.r = r; ok(r.sprays === 60, `噴到一半斷掉：${r.sprays}/60`); ok(r.worst < 1.5, `噴點離手指該在的地方 ${r.worst}px`);
  },
  /** 玩法說明：首頁按得到、關得掉、夠長、不用左右滑；guide.html 不靠程式也看得到同一份 */
  async guide(L) {
    const { p, ev } = L; await P.arm(L); await P.audit(L); await ev(() => { step(0.05); audit('首頁', { car: 0.04 }); }); await p.locator('#guide-open').click(); const r = await ev(() => { const g = document.getElementById('guide'), b = g.querySelector('.shut').getBoundingClientRect(); return { open: g.open, wide: g.scrollWidth - g.clientWidth, len: g.innerText.replace(/\s/g, '').length, shut: [b.width, b.height], small: [...g.querySelectorAll('*')].filter((e) => parseFloat(getComputedStyle(e).fontSize) < 14).length, text: g.querySelector('.read').textContent.replace(/\s/g, '') }; });
    await p.locator('#guide .shut').click(); const shut = await ev(() => !document.getElementById('guide').open), url = (process.env.URL || 'http://localhost:4180/') + 'guide.html', c = await p.context().browser().newContext({ javaScriptEnabled: false, viewport: p.viewportSize() }), q = await c.newPage(); await q.goto(url); const flat = (await q.locator('main').textContent()).replace(/\s/g, ''), title = await q.title(); await c.close();
    Object.assign(info, { ...r, text: undefined, title }); ok(r.open && shut, '打不開或關不掉'); ok(r.wide <= 0 && r.small === 0 && Math.min(...r.shut) >= 44, `版面不對：${JSON.stringify(info)}`); ok(r.len > 1500, `太短：${r.len}`); ok(flat === r.text && title.startsWith('玩法說明'), 'guide.html 跟遊戲裡的不一樣');
  },
});
