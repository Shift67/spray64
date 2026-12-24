// 第五版修過的 bug。每一條都先在舊版上確認會失敗，再確認新版會過
module.exports = ({ P, ok, info, arg, toBooth, spray, touchUp, face6 }) => {
  const use = (L, n) => L.ev((n) => [...document.querySelectorAll('#booth .can')].find((b) => b.getAttribute('aria-label').startsWith(n + '（')).click(), n), wait = (L, secs) => L.ev((n) => T.f(n), Math.round(secs * 20)), tip = (L) => L.ev(() => document.querySelector('#booth .tip').textContent);
  /** 同一個地方現在畫出來的顏色（平均 sRGB）：看得到的車身取一塊格子 */
  const patch = (L) => L.ev(() => { step(0.05); const s = __spray, c = document.createElement('canvas'), cv = document.getElementById('view'), W = (c.width = 390), H = (c.height = Math.round((390 * innerHeight) / innerWidth)), g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(cv, 0, 0, W, H); const d = g.getImageData(0, 0, W, H).data, out = {}; for (let y = 0.3; y < 0.62; y += 0.02) for (let x = 0.1; x < 0.9; x += 0.04) { const h = s.painter.touch(x * innerWidth, y * innerHeight); if (!h || !h.on) continue; const i = (Math.round(y * H) * W + Math.round(x * W)) * 4; out[`${x.toFixed(2)},${y.toFixed(2)}`] = [d[i], d[i + 1], d[i + 2]]; } return out; });
  return {
    /** 舊版存檔：噴到一半、改到一半的車都接得回來，漆和零件都在 */
    async older(L) {
      await P.arm(L); await P.car(L, 'hachi', 'zinc'); await toBooth(L); await L.ev(() => { T.face(0, 14); T.fill(0, 1, 0.8, 500); T.f(130); }); const strip = () => L.ev(async () => { await __spray.flushFilm(); for (const it of Object.values(__spray.save.items)) { if (it.mod) for (const k of ['pop', 'goal', 'test']) delete it.mod[k]; delete it.prints; } if (__spray.bench.on || __spray.state().phase === 'bench') { __spray.item().mod.open = false; __spray.item().mod.screws = [0, 0]; __spray.item().mod.step = 'hub'; } __spray.commit(); }), look = () => L.ev(() => ({ ph: __spray.state().phase, p: +__spray.drips.progress().toFixed(2), money: __spray.save.money, shelf: __spray.save.shelf.length, parts: JSON.stringify(__spray.save.parts) }));
      const a = await look(); await L.ev(() => { const m = __spray.item().mod; m.open = false; m.screws = [0, 0]; m.step = 'hub'; }); await strip(); await L.p.reload(); await L.ready(); await P.arm(L, false); await L.ev(() => calm(3)); const b = await look(); ok(a.ph === 'booth' && JSON.stringify(a) === JSON.stringify(b), `噴到一半的舊存檔接不回來：${JSON.stringify(a)} → ${JSON.stringify(b)}`);
      const end = await L.ev(() => { T.press('噴好了'); T.f(6); return mod.close(2); }); ok(end === 'hub', `舊存檔裝不回去：${end}`); info.r = [a, b, end];
    },
    /** 噴漆前的拆裝：自己拆一次，每一步重新整理都接得回來；之後快拆快裝 2 秒；沒乾就裝會留指紋；換輪框和噴漆只拆一次 */
    async flow(L) {
      const car = arg || 'kagami'; await P.arm(L); await P.car(L, car); const snap = () => L.ev(() => { const s = __spray, m = s.item().mod; return JSON.stringify({ ph: s.state().phase, st: m.step, pop: [...m.pop].sort(), open: m.open, wheels: [m.axles[0], m.axles[1]], wing: m.wing, painted: s.drips.progress() > 0.1 }); });
      const again = async () => { await L.ev(() => __spray.flushFilm()); await L.p.waitForTimeout(120); const a = await snap(); await L.p.reload(); await L.ready(); await P.arm(L, false); await L.ev(async () => { mod.film(); if (__spray.bench.on) mod.calm(); else await calm(3); }); const b = await snap(); ok(a === b, `重新整理後不一樣：${a} → ${b}`); };
      await L.ev(() => { mod.begin(); mod.film(); mod.calm(); mod.tap('噴漆'); mod.calm(); }); ok(!(await L.ev(() => mod.labels())).includes('快拆'), '第一次應該自己拆'); await L.ev(() => { mod.turn(2); mod.lift(); mod.pop(2); }); await again();
      info.apart = await L.ev(() => { mod.pop(); let n = 0; while (__spray.state().phase === 'bench' && n++ < 100) bot.f(); return __spray.state().phase; }); ok(info.apart === 'booth', `拆完沒有到噴漆間：${info.apart}`); await L.ev(async () => { await calm(3); T.face(0, 14); T.fill(0, 1, 0.8, 500); }); await again();
      await L.ev(() => { T.press('噴好了'); mod.refit(false, 2); }); await again(); info.end = await L.ev(() => mod.close(2)); ok(info.end === 'hub', `裝回去之後應該回工作桌：${info.end}`); ok(!(await L.ev(() => __spray.item().prints)), '等乾了才裝，不該有指紋');
      // 第二次：快拆、快裝
      info.fast = await L.ev(() => { mod.calm(); mod.tap('噴漆'); mod.calm(); let t = bot.t; if (!mod.tap('快拆')) return ['沒有快拆']; let n = 0; while (__spray.state().phase === 'bench' && n++ < 200) bot.f(); const a = bot.t - t; T.f(20); T.face(0, 14); T.fill(0, 1, 0.8, 500); T.press('噴好了'); T.f(4); const wet = !mod.tap('快裝'); mod.refit(true, 1); const prints = __spray.item().prints; n = 0; while (__spray.drips.left > 0 && n++ < 200) bot.f(); bot.f(2); t = bot.t; const tapped = mod.tap('快裝'); n = 0; while (!['hub', 'flick'].includes(mod.step()) && n++ < 200) bot.f(); return [a, bot.t - t, wet, prints, tapped, mod.step()]; });
      ok(info.fast[0] <= 2.3 && info.fast[1] <= 2.3, `快拆快裝太慢：${info.fast}`); ok(info.fast[2] && info.fast[3] === 1 && info.fast[4], `沒乾的時候不該能快裝，硬裝要留指紋：${info.fast}`);
      // 換輪框順便噴漆：只拆一次
      info.once = await L.ev(() => { mod.calm(); mod.tap('輪框'); let opens = 0; mod.turn(2); mod.lift(); opens++; mod.pull(); mod.calm(); mod.tap('細網'); mod.fit(); const lab = mod.labels(); mod.tap('接著噴漆'); mod.calm(); mod.pop(); let n = 0; while (__spray.state().phase === 'bench' && n++ < 100) bot.f(); const at = __spray.state().phase; T.f(10); T.press('噴好了'); T.f(4); const end = mod.close(2); return { opens, lab, at, end, wheels: __spray.bench.m.axles }; }); ok(info.once.at === 'booth' && info.once.end === 'flick' && info.once.wheels[0] === 'mesh', `換輪框接著噴漆，應該只拆一次、裝好後試轉：${JSON.stringify(info.once)}`);
    },
    /** 玻璃、車燈的洞：每一段開口的邊，不是落在切割線上，就是板件原本的邊。落在別的地方就是鋸齒 */
    async holes(L) {
      await P.arm(L); info.r = {};
      for (const id of (arg || 'r9,hachi,mochi,tofu,kuma,sanma,mikan,kagami,cuneo').split(',')) {
        await P.car(L, id); const r = (info.r[id] = await L.ev(() => {
          const { Vector3, Line3 } = __spray.THREE, m = __spray.car().mod, [whole, made] = m.soft, at = (g, i) => new Vector3().fromBufferAttribute(g.attributes.position, i);
          const edges = (g) => { const p = g.attributes.position.array, I = g.index.array, key = (i) => [0, 1, 2].map((c) => Math.round(p[i * 3 + c] * 2e4)).join(), all = new Map(); for (let t = 0; t < I.length; t += 3) for (let k = 0; k < 3; k++) { const a = I[t + k], b = I[t + ((k + 1) % 3)], A = key(a), B = key(b); if (A === B) continue; const e = A < B ? A + '|' + B : B + '|' + A, l = all.get(e); l ? l.push(t / 3) : all.set(e, [a, b, t / 3]); } return [...all.values()]; };
          const panel = (f) => whole.userData.panels.findIndex((q) => f >= q.from && f < q.to), line = new Line3(), near = new Vector3();
          const seams = edges(whole).filter((e) => e.length === 3 || new Set(e.slice(2).map(panel)).size > 1).map(([a, b]) => [at(whole, a), at(whole, b)]), old = (v) => seams.some(([a, b]) => Math.abs(v.x - a.x) < 0.12 && line.set(a, b).closestPointToPoint(v, true, near).distanceTo(v) < 6e-5);
          const cut = (a, b) => m.holes.some((q) => { const A = q.flat(a), B = q.flat(b); return q.planes.some(([x, y, d]) => Math.abs(x * A[0] + y * A[1] - d) < 4e-5 && Math.abs(x * B[0] + y * B[1] - d) < 4e-5); });
          let n = 0, len = 0, sum = 0; for (const e of edges(made)) { if (e.length > 3) continue; const a = at(made, e[0]), b = at(made, e[1]), l = a.distanceTo(b); sum++; if (l < 1e-4 || cut(a, b) || (old(a) && old(b))) continue; n++; len += l; }
          return { teeth: n, long: +len.toFixed(3), edges: sum, holes: m.holes.length };
        })); ok(r.edges > 100 && r.holes > 5, `${id} 沒有量到洞口：${JSON.stringify(r)}`); ok(r.teeth === 0, `${id} 洞口有鋸齒：${r.teeth} 段，共長 ${r.long}`);
      }
    },
    /** 金油蓋在乾掉的色漆上：正常掃一遍不會流，停在同一點才會。色漆疊色漆也一樣 */
    async clear(L) {
      await P.arm(L); await P.car(L, arg || 'r9', 'zinc'); await toBooth(L); const n = () => L.ev(() => __spray.drips.count), film = () => L.ev(() => { const d = __spray.drips, a = [...d.film].filter((v) => v > 0.3).sort((p, q) => p - q); return a[a.length >> 1]; });
      await use(L, '正紅'); for (let i = 0; i < 9 && (!i || (await film()) < 1.55); i++) { await spray(L, [[0, 14]], 0.8, 330); await wait(L, 8); } info.red = [await film(), await n()]; ok(info.red[0] > 1.5, `底下的色漆要夠厚才測得準：${info.red[0]}`); const base = await n();
      await use(L, '亮光金油'); await spray(L, [[0, 14]], 0.8, 330); await wait(L, 8); info.gloss = await n(); ok(info.gloss === base, `色漆乾了再噴一層金油，流了 ${info.gloss - base} 道`);
      await use(L, '深藍'); await spray(L, [[0, 14]], 0.8, 330); await wait(L, 8); info.navy = await n(); ok(info.navy === info.gloss, `乾了再噴另一個顏色，流了 ${info.navy - info.gloss} 道`);
      await use(L, '亮光金油'); await wait(L, 6); info.hold = await L.ev(() => { const [x0, y0, x1, y1] = T.box(), x = (x0 + x1) / 2, y = (y0 + y1) / 2 + 10; T.raw('pointerdown', x, y + T.lift); let hot = 0, k = 0; const was = __spray.drips.count; for (; k < 160 && __spray.drips.count === was; k++) { T.f(); if (!hot && document.getElementById('ring').classList.contains('hot')) hot = k / 20; } T.raw('pointerup', x, y + T.lift); T.f(40); return { hot, runs: k / 20, n: __spray.drips.count - was }; });
      ok(info.hold.n > 0 && info.hold.runs < 7, `停在同一點噴 8 秒應該要流：${JSON.stringify(info.hold)}`); ok(info.hold.hot && info.hold.hot < info.hold.runs, `流之前圈要先變紅：${JSON.stringify(info.hold)}`);
    },
    /** 還濕、快乾了、乾了：秒數要是真的。還濕就拿金油、膠帶、水貼會說再等幾秒 */
    async dry(L) {
      await P.arm(L); await P.car(L, 'r9', 'zinc'); await toBooth(L); await use(L, '正紅'); const word = () => L.ev(() => { const e = document.querySelector('#booth .dry'); return !e || e.style.visibility === 'hidden' ? '' : e.textContent; }); ok((await word()) === '', '還沒噴就不用說乾了沒');
      const r = await L.ev(() => { T.face(0, 14); T.fill(0.2, 0.8); const d = __spray.drips, w = () => document.querySelector('#booth .dry')?.textContent, seen = [w()], left = d.left; let t = 0; while (Math.max(...d.wet) > 0 && t < 40) { T.f(); t += 0.05; if (w() !== seen[seen.length - 1]) seen.push(w()); } T.f(2); if (w() !== seen[seen.length - 1]) seen.push(w()); return { seen, left, t }; });
      info.r = r; ok(JSON.stringify(r.seen) === '["還濕","快乾了","乾了"]', `乾燥的字不對：${r.seen}`); ok(Math.abs(r.left - r.t) < 0.4, `秒數不準：說 ${r.left}，其實 ${r.t}`);
      for (const [act, word2] of [['亮光金油', '上金油'], ['膠帶', '貼膠帶'], ['水貼', '貼水貼']]) { await L.ev(() => { T.press('噴漆'); }); await use(L, '正紅'); await L.ev(() => { T.fill(0.2, 0.8, 1.2); T.f(12); }); if (act === '亮光金油') await use(L, act); else await L.ev((t) => T.press(t), act); await wait(L, 0.3); const s = await tip(L), n = await L.ev(() => Math.ceil(__spray.drips.left)); ok(s === `底下還濕，再等 ${n} 秒` || s === `底下還濕，再等 ${n + 1} 秒`, `${act}：沒說要等幾秒：${s}`); await wait(L, n + 0.4); const e = await tip(L); ok(e === `乾了，可以${word2}了`, `${act}：乾了沒說：${e}`); }
    },
    /** 前後螺絲：原廠和每一種套件，在轉螺絲的鏡頭下都要整顆看得到。參數：車,車 */
    async screws(L) {
      await P.arm(L); for (const id of arg.split(',')) {
        await P.car(L, id); const r = await L.ev(async () => {
          const s = __spray, T3 = s.THREE, b = s.bench, out = {}; s.begin(); await calm(3); mod.film(); const v = b.view, look = (i) => {
            for (let n = 0; n < 60; n++) step(0.05, 0.05, false); s.stage.scene.updateMatrixWorld(true); const g = v.screws[i], at = (x, y, z) => new T3.Vector3(x, y, z).applyMatrix4(g.matrixWorld); let hid = 0;
            for (let a = 0; a < 7; a++) { const p = at(a ? Math.cos(a * 1.047) * 0.029 : 0, -0.0075, a ? Math.sin(a * 1.047) * 0.029 : 0), d = p.clone().sub(s.camera.position), l = d.length(), rc = new T3.Raycaster(s.camera.position, d.normalize(), 0, l - 0.008); if (rc.intersectObjects([v.car.shell, v.car.chassis], true).some((h) => { for (let o = h.object; o; o = o.parent) if (!o.visible || o === g) return false; return true; })) hid++; }
            const q = at(0, -0.0075, 0).project(s.camera); return [Math.round((hid / 7) * 100), Math.abs(q.x) < 0.9 && Math.abs(q.y) < 0.9]; };
          for (const [f, r] of [[null, null], ['frontS', 'rearS'], ['frontR', 'rearR']]) { Object.assign(b.m.kits, { front: f, rear: r, skirt: f && f.replace('front', 'skirt') }); b.m.screws = [0, 0]; b.go('unscrew'); const a = look(0); b.m.screws = [1, 0]; b.go('unscrew'); out[f ?? 'stock'] = [a, look(1)]; } b.m.screws = [0, 0]; b.go('hub'); return out; });
        info[id] = r; for (const k in r) ok(r[k].every(([hid, on]) => !hid && on), `${id} ${k}：螺絲被擋住 ${r[k].map((q) => q[0] + '%').join('、')}`); await L.ev(async () => { __spray.bench.leave(); await __spray.goHome(); await calm(2); });
      }
    },
    /** 噴漆時顯示的太薄、太厚，要跟成績用的漆膜一樣。參數：車 */
    async same(L) {
      await P.arm(L); await P.car(L, arg || 'mikan', 'zinc'); await L.ev(() => { const s = __spray, m = s.item().mod; m.kits = { front: 'frontS', rear: 'rearS', skirt: 'skirtS' }; s.view().sync(m); }); await toBooth(L);
      await L.ev(() => { for (const [y, q] of [[-32, 12], [32, 12], [148, 12], [212, 12], [0, 70], [-90, 8], [90, 8], [0, 8], [180, 8]]) { T.face(y, q); T.fill(0, 1, 0.8, 500 * (Math.min(T.W, 560) / 390)); T.f(30); } T.f(20); });
      const r = await L.ev(() => { const s = __spray, a = s.drips.spread(), d = s.film.gather(), G = d.length / s.drips.n; let n = 0, thin = 0, thick = 0; for (let i = 0; i < s.drips.n; i++) if (!s.drips.mask[i]) { n++; if (d[i * G] < s.tuning.tooThin) thin++; else if (d[i * G] > s.tuning.tooThick) thick++; } return { show: [a.thin, a.thick], real: [thin / n, thick / n] }; }); info.r = r; ok(Math.abs(r.show[0] - r.real[0]) < 0.01 && Math.abs(r.show[1] - r.real[1]) < 0.01, `顯示的跟成績不一樣：${JSON.stringify(r)}`);
    },
    /** 套件合不合身：不能蓋住車燈和尾管，車身下緣不能從前下巴底下露出來。參數：車 */
    async kits(L) {
      await P.arm(L); for (const id of arg.split(',')) {
        await P.car(L, id); const r = await L.ev(() => {
          const s = __spray, T3 = s.THREE, car = s.car(), mod = car.mod, view = s.view(), m = s.item().mod, out = {}, w = mod.wheels, up = (o) => { for (; o; o = o.parent) if (!o.visible) return false; return true; };
          const wear = (f) => { m.kits = f ? { front: 'front' + f, rear: 'rear' + f, skirt: 'skirt' + f } : { front: null, rear: null, skirt: null }; view.sync(m); mod.shell.updateWorldMatrix(true, true); mod.chassis.updateWorldMatrix(true, true); };
          const see = (x, y, z, d) => { const M = car.body.matrixWorld, rc = new T3.Raycaster(new T3.Vector3(x, y, z).applyMatrix4(M), new T3.Vector3(d, 0, 0).transformDirection(M)); return rc.intersectObjects([mod.shell, mod.chassis], true).find((h) => h.object.isMesh && !h.object.userData.ghost && up(h.object))?.object; }, kit = (o) => !!o && o !== car.body && !!o.userData.coat;
          wear(null); const lamps = [], under = (o) => { for (; o; o = o.parent) if (o === mod.inserts.head?.group) return true; return false; }; mod.inserts.head?.group.traverse((o) => { const p = o.geometry?.attributes.position; for (let i = 0; p && i < p.count; i += 5) { const v = [p.getX(i), p.getY(i), p.getZ(i)]; if (v[0] > w.xf + w.arch && under(see(2, v[1], v[2] * 0.995, -1))) lamps.push(v); } });
          const edge = []; for (let z = -0.3; z <= 0.301; z += 0.05) { let y = mod.sill + 0.09; while (y > mod.sill - 0.08 && (mod.ray([2, y - 0.002, z], [-1, 0, 0])?.[0] ?? -9) > w.xf + w.arch) y -= 0.002; edge.push([y + 0.003, z]); }
          for (const f of ['S', 'R']) { wear(f); out[f] = { lamp: Math.round((100 * lamps.filter((v) => kit(see(2, v[1], v[2] * 0.995, -1))).length) / Math.max(1, lamps.length)), edge: edge.filter(([y, z]) => see(2, y, z, -1) === car.body).length, tips: mod.tips.map(({ at: [, y, z], r }) => [[0, 0], [0.85, 0], [-0.85, 0], [0, 0.85], [0, -0.85]].filter(([a, b]) => !kit(see(-2, y - 0.3 + a * r, z + b * r, 1))).length) }; }
          wear(null); return out; });
        info[id] = r; for (const k in r) { ok(r[k].lamp <= 5, `${id} ${k}：前下巴蓋住車燈 ${r[k].lamp}%`); ok(!r[k].edge, `${id} ${k}：車身下緣從前下巴底下露出來 ${r[k].edge} 處`); ok(r[k].tips.every((n) => n === 5), `${id} ${k}：後下巴蓋住尾管 ${r[k].tips}`); }
      }
    },
    /** 車上每一個看得到的漆面位置，手貼膠帶、放水貼都要按得到。參數：車 */
    async stick(L) {
      await P.arm(L); await P.car(L, arg || 'r9'); await toBooth(L); const r = await L.ev(() => { const s = __spray; let on = 0, n = 0; const body = s.car().body, T3 = s.THREE; for (let i = 0; i < s.drips.n; i += 7) { const p = new T3.Vector3().fromArray(s.drips.pos, i * 3), d = new T3.Vector3().fromArray(s.drips.nrm, i * 3), o = p.clone().addScaledVector(d, 0.02).applyMatrix4(body.matrixWorld); const h = s.drips.touch(new T3.Ray(o, d.clone().negate().transformDirection(body.matrixWorld))); n++; if (h?.on) on++; } return Math.round((on / n) * 100); });
      info.on = r; ok(r >= 99, `漆面有 ${100 - r}% 的位置按了沒反應`);
    },
    /** 觸控筆：噴在筆尖、懸停先顯示圈、手掌不算、手指照樣往上移 */
    async pen(L) {
      await P.arm(L); await P.car(L, arg || 'r9', 'zinc'); await toBooth(L); const r = await L.ev(async () => {
        const s = __spray, T3 = s.THREE, el = s.renderer.domElement, out = {}, ring = document.querySelector('#ring'); mod.film(); s.painter.can = s.can('red');
        const c = new T3.Vector3(0, 0, 0).applyMatrix4(s.car().body.matrixWorld).project(s.camera), X = Math.round(((c.x + 1) / 2) * innerWidth), Y = Math.round(((1 - c.y) / 2) * innerHeight); let clock = performance.now();
        const info = (out.info = []), send = (type, kind, id, x, y, o = {}) => { const e = new PointerEvent(type, { pointerId: id, pointerType: kind, clientX: x, clientY: y, button: type === 'pointermove' ? -1 : 0, buttons: type === 'pointerup' ? 0 : 1, bubbles: true, cancelable: true, isPrimary: true, ...o }); Object.defineProperty(e, 'timeStamp', { value: (clock += 16) }); el.dispatchEvent(e); };
        const lift = () => (s.painter.gun ? s.painter.gun.lift : null), centre = () => { ring.style.transition = 'none'; const b = ring.getBoundingClientRect(), c = getComputedStyle(ring); info.push([Math.round(b.x), Math.round(b.y), Math.round(b.width), c.opacity, c.visibility, ring.hidden]); return ring.hidden || !b.width || c.opacity === '0' ? null : [Math.round(b.x + b.width / 2 - X), Math.round(b.y + b.height / 2 - Y)]; };
        send('pointermove', 'pen', 7, X, Y, { buttons: 0 }); step(0.05); out.hover = centre();
        send('pointerdown', 'touch', 2, X + 60, Y + 90, { width: 90, height: 80 }); step(0.05); out.palmFirst = !!s.painter.gun;
        send('pointerdown', 'pen', 7, X, Y); step(0.1); out.pen = lift(); out.ring = centre(); send('pointerdown', 'touch', 3, X + 80, Y + 120, { width: 90, height: 80 }); step(0.05); out.still = !!s.painter.gun; send('pointermove', 'pen', 7, X + 30, Y); step(0.1); out.after = s.painter.gun ? s.painter.gun.x - X : null; send('pointerup', 'pen', 7, X + 30, Y); send('pointerup', 'touch', 3, X, Y); send('pointerup', 'touch', 2, X, Y);
        const yaw = s.control.angles.yaw; clock += 3000; send('pointerdown', 'touch', 4, X, Y, { width: 20, height: 20 }); for (let i = 1; i < 9; i++) { send('pointermove', 'touch', 4, X + i * 9, Y); step(0.03); } out.fingerSprays = !!s.painter.gun; send('pointerup', 'touch', 4, X + 72, Y); out.fingerTurns = Math.abs(s.control.angles.yaw - yaw) > 2;
        step(2); clock += 30000; send('pointerdown', 'touch', 5, X, Y, { width: 20, height: 20 }); step(0.05); out.finger = lift(); send('pointerup', 'touch', 5, X, Y); step(0.1);
        s.booth.use('tape'); clock += 30000; send('pointerdown', 'pen', 7, X, Y); out.tape = s.booth.lift; send('pointerup', 'pen', 7, X, Y); return out; });
      Object.assign(info, r); ok(r.hover && Math.hypot(...r.hover) < 3, `筆懸停時沒有顯示噴漆圈（${r.hover}）`); ok(r.pen === 0 && r.ring && Math.hypot(...r.ring) < 3, `筆的噴點偏了 ${r.pen}px`); ok(!r.palmFirst && r.still && r.after === 30, '手掌碰到就中斷了筆'); ok(!r.fingerSprays && r.fingerTurns, '用筆的時候，手指應該是轉車'); ok(r.finger > 20, `收起筆之後，手指的噴點要在上方（${r.finger}）`); ok(r.tape === 0, `膠帶也要貼在筆尖（偏 ${r.tape}）`);
    },
    /** 快速圖樣：直線從前保桿貼到後保桿，腰線左右在車頭車尾接起來，中間不能斷。參數：車,車 */
    async tapes(L) {
      await P.arm(L); for (const id of arg.split(',')) {
        await P.car(L, id); const r = await L.ev(async () => {
          const s = __spray, T3 = s.THREE, S = s.strips, D = s.drips, V = (x, y, z) => new T3.Vector3(x, y, z); s.begin(); await calm(3); mod.film(); const body = s.car().body, box = body.geometry.boundingBox ?? (body.geometry.computeBoundingBox(), body.geometry.boundingBox), { min, max } = box, out = {};
          const BVH = D.solid, count = D.skin.attributes.position.count, bodyN = body.geometry.attributes.position.count, skin = (o, d) => { const q = BVH.raycast(new T3.Ray(o, d), T3.DoubleSide).filter((h) => h.face.normal.dot(d) < -0.05 && !D.free?.some(([i, j]) => h.face.a >= i && h.face.a < j)).sort((a, b) => a.distance - b.distance)[0]; return q && q.face.a < bodyN ? q : null; }; // 看得到的漆面：前面沒有黑下巴、牌照架擋著
          /** 這條線上，車頭（或車尾）那一面漆最低到哪裡 */
          const low = (z, e) => { let y = 9; for (let h = min.y + 0.01; h < max.y; h += 0.006) { const q = skin(V(e * 2, h, z), V(-e, 0, 0)); if (q && q.point.x * e > 0.72 && q.face.normal.y > -0.35) { y = q.point.y; break; } } return y; };
          const ends = (t) => { const n = t.p.length; return [t.p.slice(0, 3), t.p.slice(n - 3)]; }, roof = s.booth.x.roof();
          /** 沿著膠帶每 2 公分的一小步，底下要嘛是漆面，要嘛有另外畫的那一片 */
          const holes = (t) => { let bad = 0, n = 0, l = 0; const all = S.constructor.length(t), g = S.made?.get(t)?.mesh?.geometry, P = g?.attributes.position, tri = []; if (g) for (let i = 0; i < g.index.count; i += 3) tri.push([0, 1, 2].map((k) => new T3.Vector3().fromBufferAttribute(P, g.index.getX(i + k)))); for (let d = 0.01; d < all; d += 0.02) { const f = S.at(t, d), h = BVH.raycast(new T3.Ray(f.p.clone().addScaledVector(f.n, 0.05), f.n.clone().negate()), T3.DoubleSide, 0, 0.09).filter((q) => q.face.normal.dot(f.n) > 0).sort((a, b) => a.distance - b.distance)[0]; n++; if (h && h.face.a < count) continue; const c = V(0, 0, 0); if (!tri.some((q) => new T3.Triangle(...q).closestPointToPoint(f.p, c).distanceTo(f.p) < 0.03)) bad++; } return Math.round((bad / n) * 100); };
          for (const id of ['twin', 'centre', 'offset']) { S.set([]); for (const t of S.pattern(id, roof)) S.add(t); const lines = {}; for (const t of S.list) { const z = Math.round((t.p.reduce((a, v, i) => a + (i % 3 === 2 ? v : 0), 0) / (t.p.length / 3)) * 50) / 50; (lines[z] ??= []).push(t); }
            out[id] = Object.entries(lines).map(([z, l]) => { const e = l.flatMap(ends), f = e.reduce((a, b) => (b[0] > a[0] ? b : a)), r = e.reduce((a, b) => (b[0] < a[0] ? b : a)); return { front: +(f[1] - low(f[2], 1)).toFixed(3), rear: +(r[1] - low(r[2], -1)).toFixed(3), hole: Math.max(...l.map(holes)) }; }); }
          for (const id of ['belt', 'pin']) { S.set([]); for (const t of S.pattern(id, roof)) S.add(t); const L = S.list.filter((t) => t.p[Math.floor(t.p.length / 6) * 3 + 2] > 0), R = S.list.filter((t) => !L.includes(t)); out[id] = L.map((a, i) => { const b = R[i], gap = (k) => Math.min(...ends(b).map((q) => Math.hypot(q[0] - ends(a)[k][0], q[1] - ends(a)[k][1], q[2] - ends(a)[k][2]))); return { front: +gap(0).toFixed(3), rear: +gap(1).toFixed(3), hole: Math.max(holes(a), holes(b)) }; }); }
          S.set([]); return out; });
        info[id] = r; for (const k in r) r[k].forEach((q) => ok(q.front < 0.045 && q.rear < 0.045 && q.hole <= 5, `${id} ${k}：車頭差 ${q.front}、車尾差 ${q.rear}、斷掉 ${q.hole}%`)); await L.ev(async () => { __spray.bench.leave(); await __spray.goHome(); await calm(2); });
      }
    },
    /** 用掉多少漆跟每秒幾格無關：平板一秒 120 格也要會用完 */
    async fuel(L) {
      await P.arm(L); await P.car(L, 'r9', 'zinc'); await toBooth(L);
      info.use = await L.ev(() => { const s = __spray, out = {}; T.face(0, 12); const [x0, y0, x1, y1] = T.box(), y = (y0 + y1) / 2, w = x1 - x0 - 40; for (const hz of [20, 60, 120]) { const c = s.save.cans.red; T.raw('pointerdown', x0 + 20, y + T.lift); for (let i = 1; i <= 3 * hz; i++) { const u = (i / hz) % 2; T.raw('pointermove', x0 + 20 + w * (u < 1 ? u : 2 - u), y + T.lift); step(1 / hz, 1 / hz, false); } T.raw('pointerup', x0 + 20, y); T.f(4); out[hz] = +(c - s.save.cans.red).toFixed(4); } return out; });
      const v = Object.values(info.use); ok(Math.min(...v) > 0.01 && Math.max(...v) / Math.min(...v) < 1.15, `每秒幾格會影響用漆量：${JSON.stringify(info.use)}`);
    },
    /** 噴漆的鏡頭：一進去車就夠大、噴到邊緣會跟著走、整面噴得滿、看整台、兩指移動、滾輪、鍵盤 */
    async camera(L) {
      await P.arm(L); await P.car(L, arg || 'cuneo', 'zinc'); await toBooth(L); await L.ev(() => T.f(20));
      const seen = () => L.ev(() => { const s = __spray, r = s.booth.room(), m = s.car().body.matrixWorld, P = s.car().body.geometry.attributes.position, v = new s.THREE.Vector3(); let l = 1e9, ri = -1e9, t = 1e9, b = -1e9; for (let i = 0; i < P.count; i += 3) { v.fromBufferAttribute(P, i).applyMatrix4(m).project(s.camera); const x = ((v.x + 1) / 2) * innerWidth, y = ((1 - v.y) / 2) * innerHeight; l = Math.min(l, x); ri = Math.max(ri, x); t = Math.min(t, y); b = Math.max(b, y); } const n = (q) => +q.toFixed(2); return { tall: n((b - t) / r.h), wide: n((ri - l) / r.w), l: n((l - r.x) / r.w), r: n((ri - r.x) / r.w), t: n((t - r.y) / r.h), b: n((b - r.y) / r.h) }; });
      const a = (info.enter = await seen()); ok(a.tall >= 0.5 || a.wide >= 0.88, `一進去車太小：${JSON.stringify(a)}`); ok(a.t > -0.02 && a.b < 1.03, `車被介面蓋到：${JSON.stringify(a)}`);
      // 側面拉近，左右來回噴一遍：每個地方都要噴得到，鏡頭每格不能跳
      info.run = await L.ev(() => { const s = __spray, d = s.drips, lens = [], real = s.frame; T.near(0, 12, 0.75, 330); T.near(0, 12, 0.75, 330); let n = 0, miss = 0; for (let i = 0; i < d.coat.length; i++) if (d.nrm[i * 3 + 2] > 0.75 && !d.mask[i]) { n++; if (d.film[i] < 0.6) miss++; } return { n, miss: +(miss / n).toFixed(3), runs: d.count, close: s.cam.close }; }); const near = (info.near = await seen());
      ok(near.tall >= 0.5 || near.wide >= 0.88, `側面不夠大：${JSON.stringify(near)}`); ok(info.run.miss < 0.03 && !info.run.runs, `靠著鏡頭跟著走，側面噴不滿或流漆了：${JSON.stringify(info.run)}`);
      const wide = near.wide > 1.05; if (wide) { ok(await L.ev(() => T.press('看整台')), '拉近後沒有「看整台」'); await L.ev(() => T.f(20)); const w = (info.whole = await seen()); ok(w.l > -0.01 && w.r < 1.01 && w.t > -0.02 && w.b < 1.02, `看整台沒有看到整台：${JSON.stringify(w)}`); ok(await L.ev(() => T.press('拉近')), '看整台之後沒有「拉近」'); await L.ev(() => T.f(20)); ok((await seen()).tall >= 0.5, '拉近沒有回來'); }
      // 拉近時用手貼膠帶：按在邊緣，鏡頭一路帶到車尾，膠帶不能斷
      if (wide) { info.tape = await L.ev(() => { const s = __spray; T.press('膠帶'); s.cam.whole = false; s.cam.zoom = 1; s.cam.spot.set(0, 0, 0); s.control.pose(0, 12); T.f(16); const r = s.booth.room(), [, y0, , y1] = T.box(), y = y0 + (y1 - y0) * 0.42, cx = r.x + r.w / 2; T.raw('pointerdown', cx, y + T.lift); T.f(); for (let i = 1; i <= 14; i++) { T.raw('pointermove', cx + (r.w * 0.46 * i) / 14, y + T.lift); T.f(); } T.f(50); T.raw('pointerup', cx + r.w * 0.46, y + T.lift); T.f(4); const q = s.strips.list[0], xs = q ? q.p.filter((_, i) => i % 3 === 0) : [0]; let gap = 0; /* 平的地方中間的點會省掉，所以不能看點距，要看兩點中間離車身多遠 */ if (q) for (let i = 3; i < q.p.length; i += 3) for (const k of [0.25, 0.5, 0.75]) { const m = new s.THREE.Vector3().fromArray(q.p, i - 3).lerp(new s.THREE.Vector3().fromArray(q.p, i), k); gap = Math.max(gap, s.drips.solid.closestPointToPoint(m).distance); } const o = { n: s.strips.list.length, len: +(Math.max(...xs) - Math.min(...xs)).toFixed(2), gap: +gap.toFixed(3) }; s.strips.set([]); T.press('噴漆'); T.f(10); return o; }); ok(info.tape.n === 1 && info.tape.len > 0.55 && info.tape.gap < 0.05, `拉近時膠帶沒有跟著鏡頭貼過去：${JSON.stringify(info.tape)}`); }
      // 兩指（或滾輪）：移動、縮放
      info.move = await L.ev((touch) => { const s = __spray, cv = document.getElementById('view'), r = s.booth.room(), cx = r.x + r.w / 2, cy = r.y + r.h / 2, pt = (k, id, x, y) => cv.dispatchEvent(new PointerEvent(k, { pointerId: id, pointerType: 'touch', clientX: x, clientY: y, bubbles: true })), out = {}; const yaw = () => s.control.angles.yaw;
        if (touch) { const x0 = s.cam.x0, y0 = yaw(); pt('pointerdown', 21, cx - 50, cy); pt('pointerdown', 22, cx + 50, cy); T.f(); for (let i = 1; i <= 10; i++) { pt('pointermove', 21, cx - 50 + i * 6, cy); pt('pointermove', 22, cx + 50 + i * 6, cy); T.f(); } out.pan = +(s.cam.x0 - x0).toFixed(3); out.turn = +(yaw() - y0).toFixed(1); const t0 = s.cam.times; for (let i = 1; i <= 10; i++) { pt('pointermove', 21, cx + 10 - i * 5, cy); pt('pointermove', 22, cx + 110 + i * 5, cy); T.f(); } out.zoom = +(s.cam.times / t0).toFixed(2); pt('pointerup', 21, cx, cy); pt('pointerup', 22, cx, cy); }
        else { const t0 = s.cam.times; for (let i = 0; i < 6; i++) { cv.dispatchEvent(new WheelEvent('wheel', { deltaY: -100, clientX: cx + r.w * 0.3, clientY: cy, bubbles: true })); T.f(); } out.zoom = +(s.cam.times / t0).toFixed(2); out.pan = +s.cam.x0.toFixed(3); }
        const lab = () => T.labels().find((t) => t.startsWith('距離')), a = lab(); dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp' })); T.f(2); out.reach = [a, lab()]; dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown' })); T.f(2); return out; }, !['mac', 'note', 'full', 'small'].includes(L.size));
      ok(info.move.zoom > 1.3, `不能縮放：${JSON.stringify(info.move)}`); ok(Math.abs(info.move.pan) > 0.05 || Math.abs(info.move.turn ?? 0) > 5, `不能移動：${JSON.stringify(info.move)}`); ok(info.move.reach[0] !== info.move.reach[1], `鍵盤換不了距離：${info.move.reach}`);
    },
    /** 工作桌第一罐是照旁邊車漆調的，整片蓋過去也看不出來。參數：車,塗裝,先上的金油 */
    async tint(L) {
      const [car, tint, coat] = arg.split(','), booth = () => L.ev(async () => { mod.bare(); await calm(); T.face(0, 20); for (let i = 0; i < 60 && !__spray.state().settled; i++) T.f(4); T.f(12); }); /* 鏡頭停穩了再量，差一個像素就會量到旁邊的亮邊 */ await P.arm(L); await P.car(L, car, tint); await L.ev(async () => { const m = __spray.item().mod; if (!m.wing) m.wing = 'gt'; __spray.begin(); await calm(3); mod.film(); mod.calm(); });
      if (coat) { await booth(); await use(L, coat); for (let i = 0; i < 2; i++) await spray(L, [[0, 14], [0, 58], [90, 40]], 0.8, 330); await wait(L, 7); await L.ev(async () => { await __spray.flushFilm(); T.press('噴好了'); mod.shutNow(); await calm(); mod.film(); mod.calm(); }); }
      await L.ev(async () => { mod.tap('鋸尾翼'); mod.calm(); mod.saw(2); mod.repair(2); mod.calm(); mod.tap('補漆'); mod.film(); mod.calm(); }); info.first = await L.ev(() => mod.labels()[0]); ok(/^調好的原色/.test(info.first), `第一罐應該是調好的原色：${info.first}`);
      const near = await L.ev(() => { const s = __spray, c = (window.mix_ = s.painter.can); return { ...c, free: s.painter.use(c, 1) }; }); info.near = near; ok(near.id === 'mix' && near.free === 1, `原色要能一直噴：${JSON.stringify(near)}`);
      if (process.env.SHOT) { await L.ev(() => { mod.touch(2); T.f(130); step(0.05); }); await L.shot(process.env.SHOT + '-t.png'); }
      await L.ev(() => { mod.tap('好了'); mod.calm(); mod.tap('不裝尾翼'); mod.calm(); }); await booth(); const a = await patch(L); if (process.env.SHOT) await L.shot(process.env.SHOT + '-a.png');
      await L.ev(() => { const s = __spray; s.save.parts.mix = 9; s.painter.can = window.mix_; T.fill(0, 1, 0.8, 330); T.f(130); T.fill(0, 1, 0.8, 330); T.f(130); delete s.save.parts.mix; });
      const b = await patch(L); if (process.env.SHOT) await L.shot(process.env.SHOT + '-b.png'); const keys = Object.keys(a).filter((k) => b[k] && (tint !== 'panda' || a[k][0] > 90)) /* 雙色車只比白色那半，切口在白色上 */, d = keys.map((i) => Math.max(...[0, 1, 2].map((k) => Math.abs(a[i][k] - b[i][k])))).sort((p, q) => p - q), n = d.length; info.diff = { n, half: d[n >> 1], p80: d[Math.floor(n * 0.8)], top: d[n - 1] };
      if (coat) ok(near.sheen < 0.75 && near.clear > 0.5, `旁邊上過消光金油，調出來也要是消光的：${JSON.stringify(near)}`); else ok(n > 15 && d[n >> 1] <= 3 && d[Math.floor(n * 0.8)] <= 8, `補上去看得出來：${JSON.stringify(info.diff)}`);
    },
  };
};
