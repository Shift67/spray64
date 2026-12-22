// 真的觸控／滑鼠／鍵盤事件（不是直接呼叫函式），時間用假時鐘推進：從首頁選車、噴完整局、存圖、再噴一台、放棄、換車。node tests/input.cjs <phone|desktop>
const { open } = require('./bot.cjs'); const size = process.argv[2] || 'phone', touch = size !== 'desktop', bad = [], ok = (v, why) => v || bad.push(why);
(async () => {
  const g = await open(size, { seed: 5, home: true }), { page: p } = g, cdp = await p.context().newCDPSession(p), f = (n = 1) => g.run((n) => bot.f(n), n), st = () => g.run(() => ({ ...bot.st(), review: !!bot.st().review, card: !!bot.st().card }));
  const at = (t, x, y) => (touch ? cdp.send('Input.dispatchTouchEvent', { type: { d: 'touchStart', m: 'touchMove', u: 'touchEnd' }[t], touchPoints: t === 'u' ? [] : [{ x, y }] }) : t === 'm' ? p.mouse.move(x, y) : t === 'd' ? p.mouse.move(x, y).then(() => p.mouse.down()) : p.mouse.up());
  const press = async (sel) => { const b = await p.locator(sel).boundingBox(), x = b.x + b.width / 2, y = b.y + b.height / 2; await (touch ? p.touchscreen.tap(x, y) : p.mouse.click(x, y)); await f(); };
  const shown = (sel) => p.locator(sel).isVisible(), value = () => p.locator('.prog').getAttribute('aria-valuenow').then(Number);
  const drag = async (path) => { await at('d', ...path[0]); await f(); for (const q of path.slice(1)) { await at('m', ...q); await f(); } await at('u', ...path[path.length - 1]); await f(); };
  const lift = touch ? 40 : 0, text = (sel) => p.locator(sel).textContent(), ready = () => g.run(() => { let n = 0; while ((bot.st().busy || bot.st().moving) && n++ < 2000) bot.f(); });
  /** 換車要等瀏覽器先畫一次車單，再把轉盤的假時間推完 */
  const swap = async () => { await p.waitForFunction(() => bot.st().moving, null, { timeout: 8000 }).catch(() => bad.push('點了車沒有轉')); await f(20); };

  // 首頁：點第四台、拖曳轉車、開始
  let s = await st(); ok(s.phase === 'home' && s.show && !(await shown('.back')) && !(await shown('#ui')), '一開始不是首頁'); ok(await shown('.mute'), '首頁沒有靜音鍵');
  await press('.cars button:nth-child(4)'); await swap(); s = await st(); ok(s.car === 'tofu' && (await text('.name b')) === 'KUROSE TOFU' && (await p.locator('.cars button:nth-child(4)').getAttribute('aria-checked')) === 'true', `點第四台沒換車：${s.car}`);
  const yaw = () => g.run(() => __spray.control.angles.yaw), y0 = await yaw(), V = p.viewportSize(); await drag(Array.from({ length: 8 }, (_, i) => [V.width * 0.6 + i * 12, V.height * 0.45])); ok((await yaw()) - y0 > 15, `首頁拖曳沒有轉車：${(await yaw()) - y0}`);
  if (!touch) { await p.keyboard.press('ArrowRight'); await swap(); ok((await st()).car === 'kuma', '方向鍵沒換車'); }
  // 點了車馬上按開始：換好自動開始
  await press('.cars button:nth-child(1)'); if (touch) await press('.go'); else { await p.keyboard.press('Enter'); await f(); }
  await p.waitForFunction(() => bot.st().phase === 'play', null, { timeout: 8000 }).catch(() => bad.push('按開始沒反應')); await ready(); s = await st(); ok(s.car === 'r9' && !s.show && (await shown('.back')), `開始後不對：${JSON.stringify(s)}`);
  ok(await p.evaluate(() => document.getElementById('home').inert && document.getElementById('home').classList.contains('off')), '首頁沒收起來');

  await g.run(() => bot.arrive(0)); ok(!(await shown('.next')), '開局不該有「這面好了」'); ok((await value()) === 0, '開局不是 0%');
  // 用真的手指掃兩筆：有漆、進度增加
  const b = await g.run(() => bot.box()), row = (k) => Array.from({ length: 12 }, (_, i) => [b.x0 + (b.x1 - b.x0) * k, b.y0 + ((b.y1 - b.y0) * i) / 11 + lift]);
  await drag(row(0.2)); const one = await value(); await drag(row(0.5)); await f(3); const two = await value(); ok(one > 0 && two > one, `真的掃過去進度沒增加：${one} ${two}`);
  await press('.undo'); await f(3); const back = await value(); ok(Math.abs(back - one) <= 1, `復原後進度沒退回去：${two} → ${back}，原本 ${one}`);
  await press('.colors button:nth-child(2)'); ok((await p.locator('.colors button:nth-child(2)').getAttribute('aria-checked')) === 'true', '點藍色沒反應'); await press('.colors button:nth-child(1)');
  await g.run(() => { bot.rows({ gap: 1.8, speed: 9 }); bot.touchUp(8, 0.5); bot.f(3); }); ok(await shown('.next'), '噴滿了按鈕沒出現');
  // 按鈕出現後還可以繼續噴，不會自己結束
  await drag(row(0.8)); await f(20); s = await st(); ok(s.sec === 0 && !s.sealing, '沒按按鈕卻自己換面了');
  await press('.next'); s = await st(); ok(s.sealing > 0, `${touch ? '點' : '按'}「這面好了」沒反應`); ok(!(await shown('.next')), '按下後按鈕還在');
  for (let sec = 1; sec < 5; sec++) { await g.run((s) => { bot.arrive(s); bot.rows({ gap: 1.8, speed: 9 }); bot.touchUp(8, 0.5); bot.f(3); }, sec); if (touch) await press('.next'); else { await p.keyboard.press('Enter'); await f(); } s = await st(); ok(s.sealing > 0, `第 ${sec + 1} 面按鈕／Enter 沒反應`); }
  await g.run(() => { let n = 0; while (bot.st().phase === 'play' && n++ < 100) bot.f(); bot.f(30); }); ok(await shown('.mute'), '撕膠帶時靜音鍵不見了');
  const W = p.viewportSize().width, H = p.viewportSize().height;
  for (let k = 0; k < 14 && (await st()).phase === 'peel'; k++) { await drag(Array.from({ length: 12 }, (_, i) => [W * (0.4 + i * 0.01), H * (0.2 + i * 0.05)])); await f(24); }
  await g.run(() => { let n = 0; while (bot.st().phase !== 'result' && n++ < 160) bot.f(); }); await p.waitForFunction(() => bot.st().card, null, { timeout: 20000 }).catch(() => bad.push('成品圖沒做出來'));
  const photo = await g.run(() => bot.photo()).catch((e) => ({ why: e.message })); ok(photo.w === 1080 && photo.h === 1350 && photo.mean > 14 && photo.max > 150, `成品圖尺寸不對或沒拍到車：${JSON.stringify(photo)}`);
  ok(await shown('#result'), '成績沒出來'); const dl = p.waitForEvent('download', { timeout: 8000 }).then((d) => d.suggestedFilename(), () => ''); await press('#result .acts .accent'); const file = await dl; ok(/r9/i.test(file) && /\.(png|jpg)$/.test(file), `存成品圖沒有下載或檔名不對：${file}`);
  const kept = await g.run(() => { const t = ['a', 'b'].map((k) => localStorage.getItem('spray64-save-' + k)).filter(Boolean).map((t) => JSON.parse(t.slice(t.indexOf('|') + 1))); return t.sort((a, b) => b.rev - a.rev)[0]?.best; }); ok(kept?.r9?.score >= 0, '成績沒有記下來');
  await press('#result .acts button:nth-child(2)'); await ready(); await g.run(() => bot.arrive(0)); s = await st(); ok(s.phase === 'play' && s.sec === 0 && (await value()) === 0 && !(await shown('.runs')), '再噴一台沒有歸零');
  // 還沒噴就回首頁不用問；噴了要先問
  await press('.back'); s = await st(); ok(s.phase === 'home', '沒噴漆時按返回應該直接回首頁'); await f(30); ok((await text('.name em')) === kept.r9.grade, '首頁沒顯示最佳成績');
  await press('.go'); await ready(); await g.run(() => bot.arrive(0)); await drag(row(0.4));
  await press('.back'); ok((await shown('.sure')) && (await st()).phase === 'play', '噴了漆按返回應該先問'); await press('.sure .line'); ok(!(await shown('.sure')) && (await st()).phase === 'play', '按「繼續噴」應該留下');
  await press('.back'); await drag(row(0.6)); ok(!(await shown('.sure')) && (await shown('.back')), '直接繼續噴，問句應該收起來');
  await press('.back'); await press('.sure .accent'); await f(30); s = await st(); ok(s.phase === 'home' && s.show, `按「放棄」應該回首頁換回展示配色：${JSON.stringify(s)}`);
  ok(!g.errors.length, `console 錯誤：${g.errors.slice(0, 3)}`);
  console.log(JSON.stringify({ size, bad })); await g.close(); process.exit(bad.length ? 1 : 0);
})().catch((e) => { console.log(JSON.stringify({ size, crash: e.message.slice(0, 400), bad })); process.exit(1); });
