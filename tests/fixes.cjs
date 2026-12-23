// 第五版修過的 bug。每一條都先在舊版上確認會失敗，再確認新版會過
module.exports = ({ P, ok, info, arg, toBooth, spray, touchUp, face6 }) => {
  const use = (L, n) => L.ev((n) => [...document.querySelectorAll('#booth .can')].find((b) => b.getAttribute('aria-label').startsWith(n + '（')).click(), n), wait = (L, secs) => L.ev((n) => T.f(n), Math.round(secs * 20)), tip = (L) => L.ev(() => document.querySelector('#booth .tip').textContent);
  /** 同一個地方現在畫出來的顏色（平均 sRGB）：看得到的車身取一塊格子 */
  const patch = (L) => L.ev(() => { step(0.05); const s = __spray, c = document.createElement('canvas'), cv = document.getElementById('view'), W = (c.width = 390), H = (c.height = Math.round((390 * innerHeight) / innerWidth)), g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(cv, 0, 0, W, H); const d = g.getImageData(0, 0, W, H).data, out = {}; for (let y = 0.3; y < 0.62; y += 0.02) for (let x = 0.1; x < 0.9; x += 0.04) { const h = s.painter.touch(x * innerWidth, y * innerHeight); if (!h || !h.on) continue; const i = (Math.round(y * H) * W + Math.round(x * W)) * 4; out[`${x.toFixed(2)},${y.toFixed(2)}`] = [d[i], d[i + 1], d[i + 2]]; } return out; });
  return {
    /** 金油蓋在乾掉的色漆上：正常掃一遍不會流，停在同一點才會。色漆疊色漆也一樣 */
    async clear(L) {
      await P.arm(L); await P.car(L, arg || 'r9', 'zinc'); await toBooth(L); const n = () => L.ev(() => __spray.drips.count), film = () => L.ev(() => { const d = __spray.drips, a = [...d.film].filter((v) => v > 0.3).sort((p, q) => p - q); return a[a.length >> 1]; });
      await use(L, '正紅'); for (let i = 0; i < 3; i++) { await spray(L, [[0, 14]], 0.8, 330); await wait(L, 7); } info.red = [await film(), await n()]; ok(info.red[0] > 1.15, `底下的色漆要夠厚才測得準：${info.red[0]}`); const base = await n();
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
    /** 工作桌第一罐是照旁邊車漆調的，整片蓋過去也看不出來。參數：車,塗裝,先上的金油 */
    async tint(L) {
      const [car, tint, coat] = arg.split(','), booth = () => L.ev(async () => { mod.tap('噴漆'); await calm(); T.face(0, 20); }); await P.arm(L); await P.car(L, car, tint); await L.ev(async () => { const m = __spray.item().mod; if (!m.wing) m.wing = 'gt'; __spray.begin(); await calm(3); mod.film(); mod.calm(); });
      if (coat) { await booth(); await use(L, coat); for (let i = 0; i < 2; i++) await spray(L, [[0, 14], [0, 58], [90, 40]], 0.8, 330); await wait(L, 7); await L.ev(async () => { await __spray.flushFilm(); __spray.booth.x.done(); await calm(); mod.film(); mod.calm(); }); }
      await L.ev(async () => { mod.tap('鋸尾翼'); mod.calm(); mod.saw(2); mod.repair(2); mod.calm(); mod.tap('補漆'); mod.film(); mod.calm(); }); info.first = await L.ev(() => mod.labels()[0]); ok(/^調好的原色/.test(info.first), `第一罐應該是調好的原色：${info.first}`);
      const near = await L.ev(() => { const s = __spray, c = (window.mix_ = s.painter.can); return { ...c, free: s.painter.use(c, 1) }; }); info.near = near; ok(near.id === 'mix' && near.free === 1, `原色要能一直噴：${JSON.stringify(near)}`);
      if (process.env.SHOT) { await L.ev(() => { mod.touch(2); T.f(130); step(0.05); }); await L.shot(process.env.SHOT + '-t.png'); }
      await L.ev(() => { mod.tap('好了'); mod.calm(); mod.tap('不裝尾翼'); mod.calm(); }); await booth(); const a = await patch(L); if (process.env.SHOT) await L.shot(process.env.SHOT + '-a.png');
      await L.ev(() => { const s = __spray; s.save.parts.mix = 9; s.painter.can = window.mix_; T.fill(0, 1, 0.8, 330); T.f(130); T.fill(0, 1, 0.8, 330); T.f(130); delete s.save.parts.mix; });
      const b = await patch(L); if (process.env.SHOT) await L.shot(process.env.SHOT + '-b.png'); const keys = Object.keys(a).filter((k) => b[k]), d = keys.map((i) => Math.max(...[0, 1, 2].map((k) => Math.abs(a[i][k] - b[i][k])))).sort((p, q) => p - q), n = d.length; info.diff = { n, half: d[n >> 1], p80: d[Math.floor(n * 0.8)], top: d[n - 1] };
      if (coat) ok(near.sheen < 0.75 && near.clear > 0.5, `旁邊上過消光金油，調出來也要是消光的：${JSON.stringify(near)}`); else ok(n > 15 && d[n >> 1] <= 3 && d[Math.floor(n * 0.8)] <= 8, `補上去看得出來：${JSON.stringify(info.diff)}`);
    },
  };
};
