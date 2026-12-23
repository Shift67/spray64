// 自動玩家：用假時鐘把遊戲一格一格往前推，用真的指標事件操作。遊戲要用 ?debug=1 開（會掛上 __spray）。
const { chromium } = require('playwright'); const SIZES = { phone: [390, 844], wide: [844, 390], mac: [1440, 900], small: [660, 420], pad: [1032, 1376], padw: [1376, 1032], mini: [360, 640], safari: [390, 664], note: [1366, 768], full: [1920, 1080] };
/** 用滑鼠玩的尺寸：電腦 */
const MOUSE = ['mac', 'small', 'note', 'full']; exports.SIZES = SIZES;
exports.open = async (size = 'phone', o = {}) => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] }), [width, height] = SIZES[size];
  const c = await b.newContext({ viewport: { width, height }, deviceScaleFactor: o.dpr ?? 1, hasTouch: !MOUSE.includes(size), isMobile: !MOUSE.includes(size) }), p = await c.newPage(), errs = [];
  p.on('pageerror', (e) => errs.push('PE ' + e.message + (e.stack || '').split('\n').slice(1, 4).join('|'))); p.on('console', (m) => { if (m.type() === 'error' || (m.type() === 'warning' && !/GPU stall|GL Driver/.test(m.text()))) errs.push(m.text().slice(0, 400)); });
  p.setDefaultTimeout(8000); if (!MOUSE.includes(size)) { const proto = Object.getPrototypeOf(p.locator('body')); proto.click = proto.tap; } // 手機、平板用手指點，不是滑鼠
  exports.errs = errs; if (o.save) await p.addInitScript(o.save);
  const ready = async () => { await p.waitForFunction('window.__spray', null, { timeout: 90000 }); await p.evaluate(() => { const s = window.__spray; s.renderer.setAnimationLoop(null); let t = performance.now(); const post = s.post, real = post.render, none = () => {}; window.step = (sec, h = 0.05, draw = true) => { const n = Math.max(1, Math.round(sec / h)); for (let i = 0; i < n; i++) { post.render = draw && i === n - 1 ? real : none; s.frame((t += h * 1000)); } post.render = real; }; window.calm = async (max = 30) => { for (let i = 0; i < max * 20; i++) { step(0.05, 0.05, false); const q = s.state(); if (!q.busy && !q.moving && q.settled !== false) break; if (i % 10 === 9) await new Promise((r) => setTimeout(r)); } step(0.05); }; }); };
  await p.goto((process.env.URL || 'http://localhost:4180/') + '?debug=1'); await ready();
  return { b, p, errs, ready, size, ev: (f, a) => p.evaluate(f, a), shot: (path) => p.screenshot({ path, timeout: 90000 }), hideDbg: () => p.addStyleTag({ content: '#dbg{display:none!important}' }) };
};

// ---------- 工作桌（頁面裡的 mod）。skill：0 亂做、1 普通、2 仔細 ----------
function inPage() {
  const s = __spray, b = s.bench, cv = document.getElementById('view'), touch = !!navigator.maxTouchPoints, bot = (window.bot = { t: 0, lift: touch ? s.tuning.touchLift : 0, f(n = 1) { for (; n > 0; n--) { bot.t += 0.05; step(0.05, 0.05, false); } }, raw(k, x, y) { cv.dispatchEvent(new PointerEvent(k, { pointerId: 5, pointerType: touch ? 'touch' : 'mouse', button: 0, clientX: x, clientY: y, bubbles: true })); } }), R = Math.random, gauss = () => (R() + R() + R() + R() - 2) * 0.9, W = innerWidth, V = () => s.camera.position.clone(), lift = bot.lift;
  const now_ = () => b.m.step, px = (p) => { const q = b.px(p); return [q.x, q.y]; };
  const dev = [22, 9, 3]; // 手抖幾 px
  const m = (window.mod = {
    t0: 0, step: now_,
    begin() { if (!b.on) s.begin(); m.t0 = bot.t; m.calm(); },
    calm() { let n = 0; do bot.f(); while (!b.ready && n++ < 100); bot.f(8); },
    down(x, y) { bot.raw('pointerdown', x, y); bot.f(); }, to(x, y, n = 1) { bot.raw('pointermove', x, y); bot.f(n); }, up(x, y) { bot.raw('pointerup', x, y); bot.f(); },
    tap(text) { const k = [...document.querySelectorAll('.tray button')].find((q) => q.textContent.startsWith(text)); if (!k || k.disabled) return false; k.click(); bot.f(); return true; },
    labels() { return [...document.querySelectorAll('.tray button')].map((q) => q.textContent + (q.disabled ? '(停用)' : '')); },
    /** 轉螺絲。亂做的人常常對不準、圈越畫越大 */
    turn(k, only = 9) {
      const from = now_(), dir = from === 'unscrew' ? -1 : 1; let n = 0;
      while (now_() === from && n++ < 40 && only > 0) {
        m.calm(); const out = dir < 0, i = b.m.screws.findIndex((q) => (out ? q < 1 : q > 0)); if (i < 0) { bot.f(); continue; } const h = b.world('chassis', [b.view.car.screws[i][0], b.view.screws[i].position.y, b.view.car.screws[i][2]]), [x, y] = px(h), was = b.m.screws[i];
        const cx = x + gauss() * dev[k], cy = y + lift + gauss() * dev[k], r = 34 + R() * 14; let a = -1.57, grow = 0;
        m.down(cx, cy); // 先對準，再開始畫圈
        for (let q = 0; q < 110 && now_() === from && (out ? b.m.screws[i] < 1 : b.m.screws[i] > 0); q++) { a += dir * (0.5 + R() * 0.25); grow += k ? 0 : R() * 0.9; m.to(cx + Math.cos(a) * (r + grow), cy + r + Math.sin(a) * (r + grow)); if (q === 12 && b.m.screws[i] === was) break; }
        m.up(cx, cy); if (out ? b.m.screws[i] >= 1 : b.m.screws[i] <= 0) only--;
      }
    },
    swipe(x, y, dx, dy, n) { m.down(x, y); for (let i = 1; i <= n && true; i++) m.to(x + (dx * i) / n, y + (dy * i) / n); m.up(x + dx, y + dy); },
    lift() { m.calm(); const [x, y] = px(b.view.car.chassis.position.clone()); m.swipe(x, y, 0, -innerHeight * 0.26, 14); bot.f(10); },
    pull(count = 2) { for (let i = 0; i < 2 && count-- > 0; i++) { if (now_() !== 'pull') return; m.calm(); const k = b.m.axles[0] ? 0 : 1, w = b.view.car.wheels, [x, y] = px(b.world('chassis', [k ? w.xr : w.xf, w.y, 0.2])); m.swipe(x, y, 0, -innerHeight * 0.22, 12); } bot.f(12); },
    fit(count = 2) { for (let i = 0; i < 6 && now_() === 'fit' && count > 0; i++) { m.calm(); const k = b.m.axles[0] ? 1 : 0, w = b.view.car.wheels, x = k ? w.xr : w.xf, a = px(V().set(x, -0.38 + 0.145, 1.18)), c = px(b.world('chassis', [x, w.y, 0])), was = !!b.m.axles[k]; m.swipe(a[0], a[1], c[0] - a[0], c[1] - a[1], 16); if (!was && b.m.axles[k]) count--; } },
    shut() { m.calm(); const [x, y] = px(b.view.car.shell.position.clone()); m.swipe(x, y, 4, innerHeight * 0.45, 18); bot.f(8); },
    /** 按住玻璃、車燈，一片一片推出來 */
    pop(count = 9) { for (let i = 0; i < 14 && now_() === 'glass' && count > 0; i++) { m.calm(); const id = b.plugs.find((q) => !b.m.pop.includes(q)); if (!id) { bot.f(4); continue; } const [x, y] = px(b.plugAt(id)); m.down(x, y); let n = 0; while (now_() === 'glass' && !b.m.pop.includes(id) && n++ < 40) bot.f(); m.up(x, y); if (b.m.pop.includes(id)) count--; } let n = 0; while (b.on && b.tweens.length && n++ < 60) bot.f(); },
    /** 噴漆前全部拆開，走到噴漆間 */
    apart(k) { m.tap('噴漆'); m.turn(k); m.lift(); m.pop(); let n = 0; while (s.state().phase === 'bench' && n++ < 100) bot.f(); return s.state().phase; },
    /** 點桌上的零件，一個一個裝回去。hasty：不等漆乾 */
    refit(hasty = false, count = 9) { let n = 0; while (!hasty && s.drips.left > 0 && n++ < 400) bot.f(); for (let i = 0; i < 14 && now_() === 'refit' && count > 0; i++) { m.calm(); const id = b.plugs.find((q) => b.m.pop.includes(q)); if (!id) { bot.f(4); continue; } const [x, y] = px(b.plugAt(id)); m.down(x, y); m.up(x, y); if (!b.m.pop.includes(id)) count--; bot.f(9); } },
    close(k) { m.refit(); m.shut(); m.turn(k); bot.f(6); return now_(); },
    /** 測試別的東西時跳過拆裝：直接當作拆好了 */
    bare() { Object.assign(b.m, { open: true, screws: [1, 1], pop: [...b.plugs], goal: 'paint', step: 'refit' }); b.x.paint(); },
    shutNow() { b.quickClose(); let n = 0; while (b.on && now_() !== 'hub' && now_() !== 'flick' && n++ < 300) bot.f(); return now_(); },
    flick() {
      for (let i = 0; i < 6 && now_() === 'flick' && !m.labels().includes('拆開'); i++) { m.calm(); const w = b.view.car.wheels, [x, y] = px(b.world('chassis', [i % 2 ? w.xr : w.xf, w.y, 0.35])); m.down(x - 40, y - 8); for (let q = 1; q < 6; q++) m.to(x - 40 + q * 24, y - 8); m.up(x + 90, y - 8); bot.f(30); }
      let n = 0; while (now_() === 'flick' && !m.labels().includes('拆開') && n++ < 160) bot.f(); return m.labels();
    },
    sandArch() { for (let i = 0; i < 40 && now_() === 'arch'; i++) { m.calm(); const w = b.view.car.wheels, bad = [0, 1].find((q) => b.m.axles[q] && s.rubs(b.view.car, b.m, q) === 'arch'), c = b.world('chassis', [bad ? w.xr : w.xf, w.y, 0.37]); const [x, y] = px(c.clone().setY(c.y + 0.17)); m.down(x - 40, y + lift); for (let q = 0; q < 30 && now_() === 'arch'; q++) m.to(x + 45 * Math.sin(q * 0.9), y + lift); m.up(x, y + lift); } },
    /** 線鋸：speed 是每秒拉幾個螢幕寬 */
    saw(k, until = 1) {
      m.calm(); const ref = Math.min(W, 560), [cx, cy] = px(b.world('shell', [b.view.car.deck.x0 + 0.03, b.view.car.deck.at(b.view.car.deck.x0 + 0.03, 0.19)[1] + s.tuning.sawStub, 0])), y0 = cy + lift + gauss() * dev[k], speed = [4.6, 2.4, 1.8][k], amp = ref * 0.24; let ph = 0, drift = 0, n = 0;
      m.down(cx, y0);
      while (now_() === 'saw' && b.m.cut < until && n++ < 600) { ph += (speed * ref) / 20 / amp; drift = drift * 0.93 + gauss() * [9, 2.6, 1][k]; const u = Math.abs((((ph / 2) % 2) + 2) % 2 - 1) * 2 - 1; m.to(cx + u * amp, y0 + drift); }
      m.up(cx, y0); bot.f(12);
    },
    /** 在兩個腳座的位置來回磨 secs 秒 */
    rub(tool, secs, k) { m.calm(); m.tap(tool); for (const z of [0.19, -0.19]) { const [x, y] = px(b.world('shell', b.view.car.deck.at(b.view.car.deck.mount[0], z))); m.down(x, y + lift); for (let q = 0; q < secs * 20; q++) m.to(x + Math.sin(q * 0.8) * 34 + gauss() * dev[k], y + lift + Math.sin(q * 0.23) * 14 + gauss() * dev[k] * 0.6); m.up(x, y + lift); } },
    /** 看到坑就補土、看到凸就磨，直到平 */
    repair(k) { for (let i = 0; i < 9; i++) { const f = b.view.deck.flaws(); if (f.bump > 0.05 || (f.pit <= 0.03 && (f.bump > 0.012 || f.haze > 0.02))) m.rub('砂紙', 2, k); else if (f.pit > 0.03) m.rub('補土', 0.8, k); else break; } return b.view.deck.flaws(); },
    glue(k, amount) { m.calm(); for (const i of [0, 1]) { const z = i ? -0.19 : 0.19, [x, y] = px(b.world('shell', b.view.car.deck.at(b.view.car.deck.mount[0], z))), want = amount ?? [2.3, 1.1, 0.85][k] * (1 + gauss() * [0.6, 0.35, 0.12][k]); m.down(x, y + lift); let n = 0; while (b.m.glue[i] < want && n++ < 90) bot.f(); m.up(x, y + lift); } m.tap('黏上去'); },
    /** 壓上去：手指拖到位再按住 */
    place(k) { m.calm(); const { mount } = b.view.car.deck, at = (x, z) => px(b.world('shell', b.view.car.deck.at(mount[0] + x, z))), a = at(0, 0.02), e = [gauss() * dev[k] * 0.7, gauss() * dev[k] * 0.7], c = at(0, 0), g = b.temp.find((o) => o.type === 'Group' && o.children.length), to = at(g ? mount[0] - g.position.x : 0.05, g ? -g.position.z : -0.11); /* 看著尾翼現在在哪再拖，上次沒對準就修正 */ m.down(a[0], a[1] + lift); for (let q = 1; q <= 14; q++) m.to(a[0] + (to[0] - c[0] + e[0]) * (q / 14), a[1] + lift + (to[1] - c[1] + e[1]) * (q / 14)); let n = 0; while (now_() === 'place' && n++ < 60) bot.f(); m.up(c[0], c[1]); bot.f(30); return now_(); },
    wheels(id, k) { m.tap('輪框'); m.turn(k); m.lift(); m.pull(); m.calm(); m.tap(id); m.fit(); m.shut(); m.turn(k); return m.flick(); },
    wing(id, k) { m.tap('鋸尾翼'); m.saw(k); if (k === 2) m.repair(k); else m.rub('砂紙', k ? 2.2 : 0.5, k); const flaws = b.view.deck.flaws(); m.calm(); m.tap('裝尾翼'); m.calm(); m.tap(id); for (let i = 0; i < 4 && !b.m.wing; i++) { m.glue(k); for (let q = 0; q < 5 && now_() === 'place'; q++) m.place(k); } if (now_() === 'tidy') { if (k) m.rub('砂紙', k * 1.6, k); m.tap('好了'); } bot.f(6); return flaws; },
    finish() { m.tap('完成'); let n = 0; while (s.state().phase !== 'result' && n++ < 200) bot.f(); const r = s.state().review; return r && { grade: r.grade, score: r.score, rows: r.rows, quip: r.quip, secs: Math.round(bot.t - m.t0) }; },
    look() { const q = b.m; return { step: q.step, axles: q.axles, wing: q.wing, screws: q.screws, parts: { ...s.save.parts }, pos: q.pos, slips: q.slips, did: q.did }; },
  });
}
function inPage2() {
  const s = __spray, b = s.bench, m = mod, px = (p) => { const q = b.px(p); return [q.x, q.y]; };
  const deckAt = (x, z) => px(b.world('shell', b.view.car.deck.at(x, z)));
  m.film = () => { let n = 0; do bot.f(); while (s.state().busy && n++ < 3000); };
  /** 補漆：看圈圈在哪就噴哪 */
  m.touch = (k) => { m.film(); m.calm(); const d = b.view.deck; let n = 0; for (; n < [4, 14, 40][k]; n++) { const w = d.worstBare(); if (!w) break; const [x, y] = deckAt(w.x, w.z), l = bot.lift; m.down(x - 14, y + l); for (let q = 1; q <= 12; q++) m.to(x - 14 + 28 * (q / 12), y + l + Math.sin(q) * 5); m.up(x, y + l); } return { n, left: !!d.worstBare() }; };
  m.wing = async (id, k, shot = async () => {}) => {
    m.tap('鋸尾翼'); m.calm(); await shot('saw'); m.saw(k, 0.5); await shot('saw2'); m.saw(k); const out = { saw: b.view.deck.flaws() }; m.calm(); await shot('smooth');
    if (k === 2) out.fix = m.repair(k); else m.rub('砂紙', k ? 2.2 : 0.5, k); await shot('smooth2'); out.fix = b.view.deck.flaws(); m.calm(); m.tap('補漆'); m.film(); m.calm(); await shot('touch'); out.touch = m.touch(k); await shot('touch2'); m.tap('好了'); m.calm(); await shot('wing');
    m.tap(id); for (let i = 0; i < 5 && !b.m.wing; i++) { m.glue(k); if (i === 0) await shot('place'); for (let q = 0; q < 5 && m.step() === 'place'; q++) m.place(k); } out.after = m.step(); if (m.step() === 'tidy') { await shot('tidy'); if (k) m.rub('砂紙', k * 1.6, k); m.tap('好了'); } bot.f(6); out.end = m.step(); return out;
  };
  m.kit = (id) => { m.tap('套件'); m.calm(); if (!m.tap(id)) return 'no ' + id + m.labels(); const H = innerHeight, W = innerWidth; if (m.step() === 'kitoff') { m.calm(); m.swipe(W / 2, H * 0.45, 0, H * 0.2, 10); }
    m.calm(); for (let i = 0; i < 40 && m.step() === 'clay'; i++) { const r = document.querySelector('#ring, .ring'); const i0 = b.m.kit.clay, p = m.kitPt(i0); m.down(...p); bot.f(9); m.up(...p); m.calm(); }
    if (m.step() === 'kiton') { m.down(W / 2, H * 0.7); for (let q = 1; q <= 14; q++) m.to(W / 2, H * 0.7 - H * 0.16 * (q / 14)); bot.f(50); m.up(W / 2, H * 0.5); } bot.f(20); return m.step(); };
}


// ---------- 噴漆間（頁面裡的 T） ----------
function booth() { const s = __spray, W = innerWidth, H = innerHeight, cv = document.getElementById('view'), touch = !!navigator.maxTouchPoints, lift = touch ? s.tuning.touchLift : 0;
    const raw = (k, x, y) => cv.dispatchEvent(new PointerEvent(k, { pointerId: 5, pointerType: touch ? 'touch' : 'mouse', button: 0, clientX: x, clientY: y, bubbles: true })), f = (n = 1) => { for (; n > 0; n--) step(0.05, 0.05, false); };
    const T = (window.T = { raw, f, lift, W, H, tab: (t) => [...document.querySelectorAll('#booth button')].find((b) => b.textContent.startsWith(t) && !b.closest('[hidden]') && !b.hidden),
      press: (t) => { const b = T.tab(t); if (!b || b.disabled) return false; b.click(); f(2); return true; }, labels: () => [...document.querySelectorAll('#booth button')].filter((b) => !b.hidden && b.getClientRects().length).map((b) => b.textContent + (b.disabled ? '(x)' : '')),
      drag: (pts, v = 330, up = lift) => { raw('pointerdown', pts[0][0], pts[0][1] + up); f(); for (let i = 1; i < pts.length; i++) { const [a, b] = pts[i - 1], [c, d] = pts[i], n = Math.max(1, Math.round(Math.hypot(c - a, d - b) / (v * 0.05))); for (let k = 1; k <= n; k++) { raw('pointermove', a + ((c - a) * k) / n, b + ((d - b) * k) / n + up); f(); } } const e = pts[pts.length - 1]; raw('pointerup', e[0], e[1] + up); f(2); },
      box: () => { let a = [W, H, 0, 0]; for (let y = 60; y < H - 60; y += 8) for (let x = 4; x < W; x += 8) if (s.painter.over(x, y)) a = [Math.min(a[0], x), Math.min(a[1], y), Math.max(a[2], x), Math.max(a[3], y)]; return a; },
      fill: (u0 = 0, u1 = 1, k = 0.8, vv = 330) => { const [x0, y0, x1, y1] = T.box(), R = s.painter.radius, a = x0 + (x1 - x0) * u0, b = x0 + (x1 - x0) * u1, pts = []; let d = 0; for (let q = y0 + R * 0.3; q <= y1 + 2; q += R * k) { pts.push(d ? [b, q] : [a, q], d ? [a, q] : [b, q]); d ^= 1; } const s0 = pts.find((q) => s.painter.over(...q)) ?? [(a + b) / 2, (y0 + y1) / 2]; T.drag([s0, ...pts], vv); },
      face: (y, q) => { if (s.cam) { s.cam.whole = true; s.cam.zoom = 1; s.cam.wish = 0; s.cam.spot.set(0, 0, 0); } s.control.pose(y, q); f(14); }, whole: () => T.press('看整台') && f(16),
      /** 像真人一樣拉近噴：左右來回，靠到邊緣等鏡頭跟過去，一直到車頭車尾再換下一排 */
      near: (y, q, gap = 0.8, v = 330) => { s.cam.whole = false; s.cam.zoom = 1; s.cam.wish = 0; s.control.pose(y, q); f(16); const r = s.booth.room(), cx = r.x + r.w / 2, hw = r.w / 2, sp = v * Math.max(1, Math.min(T.W, 560) / 390) * 0.05, [, y0, , y1] = T.box(), R = s.painter.radius; let x = cx, w = y0 + R * 0.3, d = -1; const go = (tx, ty) => { for (let n = 0; n < 400; n++) { const a = tx - x, b = ty - w, l = Math.hypot(a, b); if (l < 1) break; const k = Math.min(1, sp / l); x += a * k; w += b * k; raw('pointermove', x, w + lift); f(); } }, seen = () => s.cam.x0; const top = w; while (!s.painter.over(x, w) && w < y1) w += 4; raw('pointerdown', x, w + lift); f(); go(x, top);
        const rest = () => { for (let n = 0, was = 9; n < 120 && Math.abs(seen() - was) > 0.002; n++) { was = seen(); raw('pointermove', x, w + lift); f(); } }; go(cx - hw * 0.92, w); rest(); d = 1; const rows = Math.max(1, Math.ceil((y1 - y0 - R * 0.45) / (R * gap))), dy = (y1 - y0 - R * 0.45) / rows; for (let i = 0; i <= rows; i++, d = -d) { go(cx + d * hw * 0.92, w); rest(); if (i < rows) go(x, w + dy); }
        raw('pointerup', x, w + lift); f(2); }, px: (v) => { const q = new s.THREE.Vector3(...v).applyMatrix4(s.car().body.matrixWorld).project(s.camera); return [((q.x + 1) / 2) * W, ((1 - q.y) / 2) * H]; } }); }
/** 開箱：像真人一樣拖。until：做到哪一步就停（phase 或 tug 的名字），不給就一路到工作桌 */
exports.unbox = (L, until = '', wait = 0.45) => L.ev(async ([until, wait]) => {
  const s = __spray, u = s.unbox, cv = document.getElementById('view'), W = innerWidth, touch = !!navigator.maxTouchPoints, ref = Math.min(W, 560), raw = (k, x, y) => cv.dispatchEvent(new PointerEvent(k, { pointerId: 5, pointerType: touch ? 'touch' : 'mouse', button: 0, clientX: x, clientY: y, bubbles: true })), f = (n = 1) => { for (; n > 0; n--) step(0.025, 0.025, false); };
  const drag = (x0, y0, x1, y1, secs) => { const n = Math.max(2, Math.round(secs / 0.025)); raw('pointerdown', x0, y0); f(); for (let i = 1; i <= n; i++) { raw('pointermove', x0 + ((x1 - x0) * i) / n, y0 + ((y1 - y0) * i) / n); f(); } raw('pointerup', x1, y1); f(); };
  const now = () => (u.phase === 'hand' ? u.hands.tug : u.phase), MOVE = { flap: [0.31, 0, 0.45], slide: [0.62, 0, 0.7], lid: [0, -0.3, 0.4], peel: [0, -0.36, 0.6], take: [0, -0.16, 0.2] }, log = []; let secs = 0; const t0 = () => (secs = 0);
  for (let n = 0; n < 400 && u.on; n++) {
    const p = now(); if (p === until) break; if (log[log.length - 1] !== p) log.push(p); const L = u.edge(-1.1), R = u.edge(1.1), M = u.edge(0); f(Math.round(wait / 0.025));
    if (p === 'cut') drag(L.x, L.y, R.x + 4, R.y, 1.6); else if (p === 'open') drag(M.x, M.y, M.x, M.y - innerHeight * 0.16, 0.4); else if (p === 'pack') drag(M.x, M.y, M.x + 30, M.y - innerHeight * 0.26, 0.5); else if (p === 'note') { drag(M.x, M.y, M.x + 1, M.y, 0.05); await new Promise((r) => setTimeout(r, 50)); document.querySelector('#note .accent').click(); } else if (p === 'pick') { t0(); drag(M.x, M.y, M.x, M.y - 60, 0.2); } else if (p === 'grab') { f(30); drag(M.x, M.y, M.x, M.y - innerHeight * 0.16, 0.4); }
    else if (MOVE[p] && !u.hands.busy && !u.hands.from) { const g = u.px(u.hands.grip()), [x, y, t] = MOVE[p]; drag(g.x, g.y, g.x + x * ref, g.y + y * ref, t); } if (n % 8 === 7) await new Promise((r) => setTimeout(r));
  }
  return { log, on: u.on, now: u.on ? now() : 'bench' };
}, [until, wait]);
exports.bench = inPage; exports.bench2 = inPage2; exports.booth = booth;
/** 裝上自動玩家，補滿零件和漆 */
exports.arm = async (L, stock = true) => { await L.hideDbg(); await L.ev(() => calm()); if (stock) await L.ev(() => { const S = __spray.save; for (const k of 'mesh eight big star ten tenB snow snowW fan fanG split splitB tri steel lock meshS sevenW gt duck swan low twin ducktail frontS frontR rearS rearR skirtS skirtR'.split(' ')) S.parts[k] = 2; for (const c of 'red navy yellow white black silver pgrey pwhite pblack gloss semi flat purple'.split(' ')) S.cans[c] = 9; }); await L.ev(inPage); await L.ev(inPage2); await L.ev(booth); };
/** 給一台新車、換上去 */
exports.car = (L, id, tint) => L.ev(async ([id, tint]) => { const s = __spray, k = 'T' + id; s.save.items[k] = s.newItem(id); if (tint) s.save.items[k].tint = tint; s.save.shelf.push(k); await s.pick(k); await calm(); }, [id, tint]);
/** 檢查畫面：按鈕太小、疊在一起、跑出螢幕、字太小、車被擋住。頁面裡的 audit(哪個畫面)，結果收在 seenBad */
exports.audit = (L) => L.ev(() => {
  const s = __spray, HOLD = '#dbg'; window.seenBad = []; window.seenAt = {};
  const clip = (e) => { let r = e.getBoundingClientRect(), a = [r.left, r.top, r.right, r.bottom], cut = false; for (let p = e.parentElement; p && p !== document.body; p = p.parentElement) { const c = getComputedStyle(p); if (c.overflowX === 'visible' && c.overflowY === 'visible') continue; const q = p.getBoundingClientRect(), b = [Math.max(a[0], q.left), Math.max(a[1], q.top), Math.min(a[2], q.right), Math.min(a[3], q.bottom)]; if (b.some((v, i) => Math.abs(v - a[i]) > 1)) cut = true; a = b; } return { a, cut }; };
  const shown = (e) => { if (e.closest(HOLD + ', [hidden], [inert]')) return false; for (let p = e; p; p = p.parentElement) { const c = getComputedStyle(p); if (c.display === 'none' || c.visibility === 'hidden' || +c.opacity < 0.05) return false; } return true; }, area = (a) => Math.max(0, a[2] - a[0]) * Math.max(0, a[3] - a[1]), meet = (a, b) => area([Math.max(a[0], b[0]), Math.max(a[1], b[1]), Math.min(a[2], b[2]), Math.min(a[3], b[3])]);
  window.audit = (where, { car = 0.04, big = 0 } = {}) => {
    const W = innerWidth, H = innerHeight, say = (t) => { const q = `${where}：${t}`; if (!seenBad.includes(q)) seenBad.push(q); }, root = [...document.querySelectorAll('dialog[open]')].pop() ?? document.querySelector('.page:not([hidden])') ?? document.body;
    const items = []; for (const e of root.querySelectorAll('button, input, select, a[href]')) { if (!shown(e) || e.type === 'file') continue; const { a, cut } = clip(e); if (area(a) < 4) continue; items.push({ e, a, cut, name: (e.getAttribute('aria-label') || e.textContent || e.className).trim().slice(0, 14) }); }
    for (const q of items) { const [x0, y0, x1, y1] = q.a; if (x0 < -1 || y0 < -1 || x1 > W + 1 || y1 > H + 1) say(`「${q.name}」跑出螢幕 ${q.a.map(Math.round)}`); if (!q.cut && (x1 - x0 < 43.5 || y1 - y0 < 43.5) && !q.e.classList.contains('url')) say(`「${q.name}」太小 ${Math.round(x1 - x0)}x${Math.round(y1 - y0)}`); }
    for (let i = 0; i < items.length; i++) for (let j = i + 1; j < items.length; j++) if (!items[i].e.contains(items[j].e) && meet(items[i].a, items[j].a) > 6) say(`「${items[i].name}」和「${items[j].name}」疊在一起`);
    for (const e of root.querySelectorAll('h1 svg')) if (shown(e)) { const { a } = clip(e); for (const q of items) if (meet(a, q.a) > 12) say(`標誌和按鈕「${q.name}」疊在一起`); }
    const texts = [], walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT); for (let n = walk.nextNode(); n; n = walk.nextNode()) {
      const t = n.textContent.trim(), e = n.parentElement; if (!t || !e || !shown(e) || e.closest('script, style, .page:not([hidden])') && root === document.body && e.closest('script, style')) continue; const g = document.createRange(); g.selectNodeContents(n); const r = g.getBoundingClientRect(); if (r.width < 1) continue; let px = parseFloat(getComputedStyle(e).fontSize); const svg = e.ownerSVGElement; if (svg) px *= e.getScreenCTM().a;
      if (px < 11.9) say(`字太小 ${px.toFixed(1)}px「${t.slice(0, 10)}」`); const c = clip(e); const a = [Math.max(r.left, c.cut ? c.a[0] : -1e4), Math.max(r.top, c.cut ? c.a[1] : -1e4), Math.min(r.right, c.cut ? c.a[2] : 1e4), Math.min(r.bottom, c.cut ? c.a[3] : 1e4)]; if (area(a) < 4) continue; if (!c.cut && (a[0] < -1 || a[2] > W + 1 || a[1] < -1 || a[3] > H + 1)) say(`字跑出螢幕「${t.slice(0, 10)}」${a.map(Math.round)}`); const mid = (a[1] + a[3]) / 2; if (r.height < px * 2.2) { a[1] = Math.max(a[1], mid - px * 0.45); a[3] = Math.min(a[3], mid + px * 0.45); } texts.push({ e, a, t }); // 只看字本身，不算行距
    }
    for (const t of texts) for (const q of items) if (!q.e.contains(t.e) && meet(t.a, q.a) > 12) say(`字「${t.t.slice(0, 10)}」和按鈕「${q.name}」疊在一起`);
    for (let i = 0; i < texts.length; i++) for (let j = i + 1; j < texts.length; j++) if (texts[i].e !== texts[j].e && !texts[i].e.contains(texts[j].e) && !texts[j].e.contains(texts[i].e) && meet(texts[i].a, texts[j].a) > 12) say(`字「${texts[i].t.slice(0, 10)}」和「${texts[j].t.slice(0, 10)}」疊在一起`);
    if (root === document.body && car && s.car()?.root.parent) { // 車有多少被介面蓋住
      const ray = new s.THREE.Raycaster(), v = new s.THREE.Vector2(), list = []; s.car().root.updateWorldMatrix(true, true); const bx = new s.THREE.Box3().setFromObject(s.car().root), pts = []; for (let i = 0; i < 8; i++) { const p = new s.THREE.Vector3(i & 1 ? bx.max.x : bx.min.x, i & 2 ? bx.max.y : bx.min.y, i & 4 ? bx.max.z : bx.min.z).project(s.camera); pts.push([((p.x + 1) / 2) * W, ((1 - p.y) / 2) * H]); }
      const x0 = Math.max(0, Math.min(...pts.map((p) => p[0]))), x1 = Math.min(W, Math.max(...pts.map((p) => p[0]))), y0 = Math.max(0, Math.min(...pts.map((p) => p[1]))), y1 = Math.min(H, Math.max(...pts.map((p) => p[1]))); let on = 0, hid = 0; const N = 22, rects = [...items.map((q) => q.a), ...texts.map((q) => q.a)];
      if (x1 > x0 && y1 > y0) for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) { const x = x0 + ((i + 0.5) / N) * (x1 - x0), y = y0 + ((j + 0.5) / N) * (y1 - y0); ray.setFromCamera(v.set((x / W) * 2 - 1, 1 - (y / H) * 2), s.camera); if (!ray.intersectObject(s.car().root, true).some((h) => h.object.visible)) continue; on++; if (rects.some((r) => x > r[0] && x < r[2] && y > r[1] && y < r[3])) hid++; }
      const share = on ? hid / on : 0; seenAt[where] = [+(share * 100).toFixed(1), Math.round(x1 - x0), Math.round(y1 - y0)]; if (!on) say('看不到車'); if (share > car) say(`車被介面擋住 ${Math.round(share * 100)}%`); if (big && Math.max((x1 - x0) / W, (y1 - y0) / H) < big) say(`車太小 ${Math.round(x1 - x0)}x${Math.round(y1 - y0)}`);
    } else seenAt[where] = 1;
  };
  if (window.mod) { const real = mod.calm; mod.calm = () => { real(); const k = mod.step(); if (s.bench.on && s.bench.ready && !seenAt['工作桌 ' + k]) audit('工作桌 ' + k, { car: k === 'hub' ? 0.04 : 0 }); }; }
});
