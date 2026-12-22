// 一次跑一個案例：node tests/cases.cjs <案例> [尺寸] [種子]。用真的 GPU 漆膜，最後印一行 JSON。
const { open, CARS } = require('./bot.cjs');

/** 不同技術的玩家，怎麼噴一面 */
const PLAYERS = {
  /** 快速亂揮，按鈕一出現就按 */
  rush: () => bot.wave(40, 2.2, true),
  /** 亂揮很久，不管太厚 */
  wild: () => bot.wave(8, 1.6, false),
  /** 普通人：大致平行掃，看到透底才補 */
  steady: () => { bot.rows({ gap: 2, speed: 9, wobble: 0.35, vary: 0.25 }); bot.touchUp(8, 0.45); },
  /** 仔細：行距穩，停手看哪裡在閃，補到不閃 */
  careful: () => { bot.rows({ gap: 1.7, speed: 8, wobble: 0.15, vary: 0.1 }); bot.touchUp(14, 0.66); },
  /** 每一面先在兩個點各停 4 秒，再照普通人噴 */
  hold: () => { bot.hold(2, 4); bot.rows({ gap: 2, speed: 9, wobble: 0.35, vary: 0.25 }); bot.touchUp(8, 0.45); },
};

/** 整局：五面、撕膠帶、成績 */
async function game(player, size, seed, car) {
  const g = await open(size, { seed, car }), out = { start: [], seconds: [], points: [], drift: [], after: [] };
  for (let sec = 0; sec < 5; sec++) {
    const r = await g.run(([sec, spray]) => {
      bot.arrive(sec);
      const t = bot.t, start = document.querySelector('.prog').getAttribute('aria-valuenow'), share = bot.st().share;
      eval(`(${spray})`)();
      for (let n = 0; !bot.ready() && n < 40; n++) bot.touchUp(1, 0.9);
      const seconds = bot.t - t, drift = bot.mismatch(); bot.f(3); const ready = bot.ready(); bot.press();
      let n = 0; while (bot.st().sealing && n++ < 60) bot.f();
      return { start: [+start, share], seconds: +seconds.toFixed(1), points: __spray.ids().length, drift, after: bot.mismatch(), ready };
    }, [sec, PLAYERS[player].toString()]);
    if (!r.ready) throw new Error(`第 ${sec + 1} 面噴不到按鈕出現`);
    for (const k of Object.keys(out)) out[k].push(r[k]);
  }
  Object.assign(out, await g.run(() => {
    const m = __spray.mine(), n = m.length / 4, c = [0, 0, 0, 0, 0];
    for (let i = 0; i < n; i++) { const t = m[i * 4]; c[t < 0.1 ? 0 : t < 0.7 ? 1 : t <= 1.4 ? 2 : t <= 1.8 ? 3 : 4]++; }
    return { scored: n, thickness: c.map((v) => Math.round((v / n) * 100)).join('/') };
  }));
  out.review = await g.run(() => bot.peel());
  // 成績畫面轉得到的車殼，畫面上還有沒有露底的
  out.bare = await g.run(() => { const s = __spray.film.gather(); let n = 0; for (let i = 0; i < __spray.drips.n; i++) if (s[i * 4] < 0.55) n++; return [n, __spray.drips.n]; });
  out.errors = [...new Set(g.errors)].slice(0, 5); await g.close(); return out;
}

/** 橘皮：同一面，(1) 近距離噴 (2) 遠距離噴 (3) 遠距離噴完、按下前拉近 (4) 近距離噴完、按下前拉遠 */
async function peel(size, seed) {
  const g = await open(size, { seed });
  const r = await g.run(() => {
    const roll = (dir, n) => { for (; n > 0; n--) document.getElementById('view').dispatchEvent(new WheelEvent('wheel', { deltaY: dir * 100, bubbles: true })); };
    const wheel = (to) => { roll(-1, 60); roll(1, to === 25 ? 60 : 11); }; // 先滾到最近（5 公分）再往外
    const one = (during, atEnd) => {
      bot.again(); bot.arrive(0); wheel(during);
      bot.rows({ gap: 1.4, speed: 8 }); for (let n = 0; !bot.ready() && n < 60; n++) bot.touchUp(1, 0.9);
      wheel(atEnd); bot.f(2); bot.press(); const m = __spray.mine(); let p = 0, n = 0; for (let i = 0; i < m.length; i += 4) if (m[i] >= 0.1) { n++; p += m[i + 2]; }
      return +(p / n).toFixed(3);
    };
    return { near: one(13, 13), far: one(25, 25), farThenNear: one(25, 13), nearThenFar: one(13, 25) };
  });
  r.errors = [...new Set(g.errors)].slice(0, 5); await g.close(); return r;
}

/** 噴到一半自動降畫質（假時鐘只有 20fps，一定會觸發）：鏡頭、進度、範圍都不能跳，按鈕也不能失靈 */
async function quality(size, seed) {
  const g = await open(size, { seed });
  const r = await g.run(() => {
    bot.arrive(0); const b = bot.box(), cam = __spray.camera.position, was = cam.clone(), levels = []; let jump = 0, lost = 0, back = 0, share = bot.st().share, level = bot.st().level, ids = __spray.ids().length, changed = 0;
    bot.ev('pointerdown', b.x0, b.y0);
    for (let i = 0; i < 300; i++) {
      const t = (i % 40) / 40, k = t < 0.5 ? t * 2 : 2 - t * 2; bot.ev('pointermove', b.x0 + (b.x1 - b.x0) * k, b.y0 + ((b.y1 - b.y0) * i) / 300); bot.f();
      const s = bot.st(); jump = Math.max(jump, cam.distanceTo(was)); was.copy(cam); if (!s.arrived) lost++; if (s.share < share - 1e-6) back++; share = s.share; if (__spray.ids().length !== ids) changed++;
      if (s.level !== level) { level = s.level; levels.push(i); }
    }
    bot.ev('pointerup', b.x0, b.y0); return { downgradedAt: levels, cameraJump: +jump.toFixed(4), framesLost: lost, progressBack: back, regionChanged: changed };
  });
  r.errors = [...new Set(g.errors)].slice(0, 5); await g.close(); return r;
}

/** 每台車：UV 不重疊、島距夠、只有車殼能上漆；連續換車後資料都換成新的那台 */
async function cars(size) {
  const g = await open(size, { home: true, fast: true }), r = { cars: {} };
  for (const [i, id] of CARS.entries()) {
    r.cars[id] = await g.run(async (i) => {
      await bot.pick(i); let n = 0; while (bot.st().busy && n++ < 3000) bot.f();
      const s = __spray, u = s.uvOf(), parts = new Set(), P = ['body', 'glass', 'lights', 'wheels', 'trim']; s.car().root.traverse((o) => { if (!o.isMesh || o.name === 'socket') return; while (o && !P.includes(o.name)) o = o.parent; parts.add(o ? o.name : '沒有名字'); }); let far = 0; const b = s.car().body.geometry; b.computeBoundingBox();
      if (!s.car().mod) for (let k = 0; k < s.drips.n * 3; k++) { const v = s.drips.pos[k], a = 'xyz'[k % 3]; if (v < b.boundingBox.min[a] - 1e-3 || v > b.boundingBox.max[a] + 1e-3) far++; }
      return { car: bot.st().car, name: document.querySelector('.name b').textContent, overlap: u.overlapPx, gap: u.minGapPx, outside: u.outside, points: s.drips.n, far, parts: [...parts].sort().join() };
    }, i);
  }
  r.errors = [...new Set(g.errors)].slice(0, 5); await g.close(); return r;
}

/** 直接餵假的漆膜給評分：四個等級都要給得出來 */
async function marks(size) {
  const g = await open(size, { fast: true });
  const r = await g.run(() => {
    const make = (n, f) => { const a = new Float32Array(n * 4); for (let i = 0; i < n; i++) a.set(f(i / n), i * 4); return a; };
    const of = (f, drips) => { const n = 1000, r = __spray.judge(make(n, f), Array.from({ length: n }, (_, i) => i * 4), drips); return [r.grade, r.score, r.flaw]; };
    return {
      perfect: of(() => [1, 0, 0, 0], 0), perfectOneDrip: of(() => [1, 0, 0, 0], 1), covered: of(() => [0.6, 0, 0, 0], 0),
      thickPeelRuns: of((k) => (k < 0.9 ? [2.2, 0, 1, 0] : [1, 0, 1, 0]), 50), half: of((k) => (k < 0.5 ? [1, 0, 0, 0] : [0, 0, 0, 0]), 0), empty: of(() => [0, 0, 0, 0], 0),
    };
  });
  r.errors = [...new Set(g.errors)].slice(0, 5); await g.close(); return r;
}

const [, , name, size = 'phone', seed = '1', car = 'r9'] = process.argv;
({ peel, quality, marks, cars }[name]?.(size, +seed) ?? game(name, size, +seed, car)).then((r) => console.log(JSON.stringify({ name, size, seed: +seed, car, ...r })), (e) => { console.log(JSON.stringify({ name, size, seed: +seed, crash: e.message.slice(0, 400) })); process.exit(1); });
