// 自動玩家：從首頁選車開始，用假時鐘把遊戲一格一格往前推，模擬不同技術的人。遊戲要用 ?debug=1 開（會掛上 __spray）。
const { chromium } = require('playwright');

const SIZES = { phone: [390, 844, true], safari: [393, 660, true], wide: [844, 390, true], desktop: [1366, 768, false], mac: [1440, 900, false] };
const CARS = ['r9', 'hachi', 'mochi', 'tofu', 'kuma', 'sanma'];
const URL = process.env.URL || 'http://localhost:4180/';

/** car：開哪台；home：停在首頁不要開始。fast：不跑 GPU 漆膜，只用 CPU 取樣點，給調數值用；正式測試一律跑真的 */
async function open(size = 'phone', { seed = 1, fast = false, dpr = 1, car = 'r9', home = false } = {}) {
  const [width, height, touch] = SIZES[size], errors = [];
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: dpr, hasTouch: touch, isMobile: touch });
  const page = await context.newPage();
  page.on('pageerror', (e) => errors.push(e.message)); page.on('console', (e) => e.type() === 'error' && errors.push(e.text()));
  await page.goto(URL + '?debug=1'); await page.waitForFunction('window.__spray');
  await page.evaluate(inPage, [touch, seed, fast]); await page.evaluate((i) => bot.pick(i), CARS.indexOf(car)); if (!home) await page.evaluate(() => bot.begin());
  return { page, errors, touch, seed, fast, close: () => browser.close(), run: (fn, arg) => page.evaluate(fn, arg), shot: async (path) => { await page.evaluate(() => bot.show()); await page.screenshot({ path }); } };
}

function inPage([touch, seed, fast]) {
  document.getElementById('dbg').style.display = 'none';
  let q = seed * 7919; Math.random = () => (q = (q * 48271) % 2147483647) / 2147483647;
  const s = __spray, d = s.drips, W = innerWidth, H = innerHeight, cv = document.getElementById('view'), lift = touch ? s.tuning.touchLift : 0, R = Math.random;
  s.renderer.setAnimationLoop(null); s.renderer.setAnimationLoop = () => {};
  // 平常不畫（慢），只有拍成品圖的那一格（畫布剛好 1080 寬）真的畫
  const draw = s.post.render.bind(s.post), skip = (...a) => { if (s.renderer.domElement.width === 1080) draw(...a); }; s.post.render = skip;
  let now = performance.now() + 1e4;
  const st = () => s.state();
  const bot = (window.bot = {
    t: 0, st, lift,
    /** 一格 = 1/20 秒 */
    f(n = 1) { for (; n > 0; n--) { bot.t += 0.05; s.frame((now += 50)); } },
    show() { s.post.render = draw; s.stage.refreshShadow(); bot.f(); s.post.render = skip; },
    /** 成品圖：尺寸、上面照片那一塊（1000px 高）的平均亮度、最亮的亮度 */
    async photo() {
      const m = await createImageBitmap(st().card), c = new OffscreenCanvas(m.width, m.height).getContext('2d'); c.drawImage(m, 0, 0); const px = c.getImageData(0, 0, m.width, 1000).data; let sum = 0, max = 0;
      for (let i = 0; i < px.length; i += 4) { const v = (px[i] + px[i + 1] + px[i + 2]) / 3; sum += v; if (v > max) max = v; } return { w: m.width, h: m.height, mean: Math.round((sum / (px.length / 4)) * 10) / 10, max: Math.round(max) };
    },
    ev(k, x, y) { cv.dispatchEvent(new PointerEvent(k, { pointerId: 5, pointerType: touch ? 'touch' : 'mouse', button: 0, clientX: x, clientY: y + lift, bubbles: true })); },
    /** 不加手指偏移的事件 */
    raw(k, x, y) { cv.dispatchEvent(new PointerEvent(k, { pointerId: 5, pointerType: touch ? 'touch' : 'mouse', button: 0, clientX: x, clientY: y, bubbles: true })); },
    /** 車身某點在螢幕上的位置 */
    at(i) { const v = s.camera.position.clone().fromArray(d.pos, i * 3).applyMatrix4(s.car().body.matrixWorld).project(s.camera); return [((v.x + 1) / 2) * W, ((1 - v.y) / 2) * H]; },
    /** 這一面在螢幕上的範圍 */
    box() { let a = 1e9, b = -1e9, c = 1e9, e = -1e9; for (const i of s.ids()) { const [x, y] = bot.at(i); a = Math.min(a, x); b = Math.max(b, x); c = Math.min(c, y); e = Math.max(e, y); } return { x0: a, x1: b, y0: c, y1: e }; },
    /** 噴幅半徑（1 sigma）幾 px */
    sigma() { const c = s.camera, k = H / 2 / Math.tan((c.fov * Math.PI) / 360) / c.position.distanceTo(s.car().body.position.clone().setY(0)); return k * s.tuning.coneSize * s.brush(); },
    /** 首頁換一台，等它轉完 */
    async pick(i) { await s.pick(i); let n = 0; do bot.f(); while (st().moving && n++ < 100); },
    /** 按開始，等到可以噴（準備資料看的是真的時間，不是假時鐘） */
    begin() { s.begin(); let n = 0; do bot.f(); while ((st().busy || st().moving) && n++ < 2000); },
    /** 不管現在在哪，重新噴一台 */
    again() { if (st().phase === 'play' || st().phase === 'peel') s.goHome(); bot.begin(); },
    arrive(sec) { let n = 0; while ((!st().arrived || st().sec !== sec) && n++ < 200) bot.f(); bot.f(3); },
    /** 沿著一串點等速移動，speed 是 px/秒；until 回傳 true 就提早停 */
    drag(path, speed, until = () => false) {
      let [x, y] = path[0]; bot.ev('pointerdown', x, y); bot.f();
      for (const [tx, ty] of path.slice(1)) for (let D; (D = Math.hypot(tx - x, ty - y)) > 0.5 && !until(); ) { const k = Math.min(1, speed / 20 / D); x += (tx - x) * k; y += (ty - y) * k; bot.ev('pointermove', x, y); bot.f(); }
      bot.ev('pointerup', x, y); bot.f();
    },
    /** 亂揮：在車身範圍內隨機亂跑 */
    wave(secs, speed, stopEarly) {
      const b = bot.box(), t0 = bot.t, p = [[(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2]]; for (let i = 0; i < 400; i++) p.push([b.x0 + (b.x1 - b.x0) * R(), b.y0 + (b.y1 - b.y0) * R()]);
      bot.drag(p, speed * Math.min(W, 700), () => bot.t - t0 > secs || (stopEarly && bot.ready()));
    },
    /**
     * 像人一樣來回平行掃：兩端會減速、手會慢慢飄、行距和速度忽大忽小。
     * gap：行距幾個 sigma；speed：平均每秒幾個 sigma；wobble：飄幾個 sigma；vary：行距與速度的亂度 0..1
     */
    rows({ gap = 1.8, speed = 8, wobble = 0.2, vary = 0.15, passes = 1, over = 0.7 } = {}) {
      for (let n = 0; n < passes; n++) {
        const b = bot.box(), g = bot.sigma(), tall = b.y1 - b.y0 > b.x1 - b.x0, [u0, u1, v0, v1] = tall ? [b.x0, b.x1, b.y0, b.y1] : [b.y0, b.y1, b.x0, b.x1];
        const put = (u, v) => (tall ? [u, v] : [v, u]), dots = [], rnd = (k) => 1 + (R() - 0.5) * 2 * k, a = R() * 6, c = R() * 6; let k = 0;
        for (let u = u0 + (n % 2) * gap * g * 0.5, up = false; u < u1 + gap * g * 0.45; u += gap * g * rnd(vary), up = !up) {
          const from = up ? v1 + over * g * rnd(vary) : v0 - over * g * rnd(vary), to = up ? v0 - over * g * rnd(vary) : v1 + over * g * rnd(vary), T = Math.max(3, Math.round((Math.abs(to - from) / (speed * rnd(vary) * g)) * 20));
          for (let i = 0; i <= T; i++, k++) dots.push(put(Math.min(u, u1) + g * wobble * (Math.sin(k * 0.21 + a) + Math.sin(k * 0.083 + c)), from + (to - from) * (0.5 - 0.5 * Math.cos((Math.PI * i) / T))));
        }
        bot.trace(dots);
      }
    },
    /** 一格走一個點 */
    trace(dots) { bot.ev('pointerdown', ...dots[0]); bot.f(); for (const p of dots.slice(1)) { bot.ev('pointermove', ...p); bot.f(); } bot.ev('pointerup', ...dots[dots.length - 1]); bot.f(); },
    /** 看哪裡還薄就補哪裡（人眼看得到透底的地方） */
    touchUp(times, thin = 0.6, secs = 0.35) {
      for (let n = 0; n < times; n++) {
        let worst = -1, low = thin; const ids = s.ids(), g = bot.sigma();
        for (let k = 0; k < 160; k++) { const i = ids[Math.floor(R() * ids.length)]; if (d.film[i] < low) { low = d.film[i]; worst = i; } }
        if (worst < 0) return; const [x, y] = bot.at(worst), a = R() * 6.28; bot.drag([[x - Math.cos(a) * g, y - Math.sin(a) * g], [x + Math.cos(a) * g, y + Math.sin(a) * g]], (2 * g) / secs);
      }
    },
    hold(spots, secs) { const b = bot.box(); for (let i = 0; i < spots; i++) { const x = b.x0 + (b.x1 - b.x0) * (0.25 + (0.5 * (i + 0.5)) / spots), y = (b.y0 + b.y1) / 2; bot.ev('pointerdown', x, y); bot.f(secs * 20); bot.ev('pointerup', x, y); bot.f(); } },
    ready() { return !document.querySelector('.next').hidden; },
    press() { document.querySelector('.next').click(); bot.f(); },
    /** 撕膠帶到成績出來 */
    peel() { let n = 0; while (st().phase === 'play' && n++ < 100) bot.f(); bot.f(30);
      for (let r = 0; r < 14 && st().phase === 'peel'; r++) { bot.ev('pointerdown', W * 0.4, H * 0.2); for (let i = 0; i < 14; i++) { bot.ev('pointermove', W * (0.4 + i * 0.01), H * (0.2 + i * 0.045)); bot.f(); } bot.ev('pointerup', 50, 300); bot.f(26); }
      n = 0; while (st().phase !== 'result' && n++ < 160) bot.f(); const r = st().review; return r && { grade: r.grade, score: r.score, cover: r.cover, even: r.even, clean: r.clean, drips: r.drips, quip: r.quip }; },
    /** 取樣點上，畫面（GPU）跟計分（CPU）對「有沒有漆」看法不同的有幾個 */
    mismatch() { const g = s.film.gather(); let a = 0, b = 0; for (let i = 0; i < d.n; i++) { const x = g[i * 4] >= 0.55, y = d.film[i] >= 0.55; if (x && !y) a++; if (y && !x) b++; } return { screenOnly: a, scoreOnly: b }; },
  });
  if (fast) {
    const film = s.film, no = () => {}; let region = [];
    for (const k of ['spray', 'dry', 'drawDrips', 'updateVisibility', 'save', 'undo', 'forget', 'clear', 'setLeft']) film[k] = no;
    film.setRegion = () => (region = s.ids()); film.fill = (level, paint) => { if (paint) for (const i of region) d.film[i] = Math.max(d.film[i], level); else for (let i = 0; i < d.n; i++) d.film[i] = Math.max(d.film[i], level); };
    film.gather = () => { const o = new Float32Array(d.n * 4); for (let i = 0; i < d.n; i++) { o[i * 4] = d.film[i]; o[i * 4 + 1] = d.wet[i]; o[i * 4 + 2] = d.peel[i]; } return o; };
  }
  bot.f();
}

module.exports = { open, inPage, SIZES, CARS };
