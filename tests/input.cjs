// 真的觸控／滑鼠／鍵盤事件（不是直接呼叫函式），時間用假時鐘推進：node tests/input.cjs <phone|desktop>
const { open } = require('./bot.cjs'); const size = process.argv[2] || 'phone', touch = size !== 'desktop', bad = [], ok = (v, why) => v || bad.push(why);
(async () => {
  const g = await open(size, { seed: 5 }), { page: p } = g, cdp = await p.context().newCDPSession(p), f = (n = 1) => g.run((n) => bot.f(n), n), st = () => g.run(() => ({ ...bot.st(), review: !!bot.st().review, card: !!bot.st().card }));
  const at = (t, x, y) => (touch ? cdp.send('Input.dispatchTouchEvent', { type: { d: 'touchStart', m: 'touchMove', u: 'touchEnd' }[t], touchPoints: t === 'u' ? [] : [{ x, y }] }) : t === 'm' ? p.mouse.move(x, y) : t === 'd' ? p.mouse.move(x, y).then(() => p.mouse.down()) : p.mouse.up());
  const press = async (sel) => { const b = await p.locator(sel).boundingBox(), x = b.x + b.width / 2, y = b.y + b.height / 2; await (touch ? p.touchscreen.tap(x, y) : p.mouse.click(x, y)); await f(); };
  const shown = (sel) => p.locator(sel).isVisible(), value = () => p.locator('.prog').getAttribute('aria-valuenow').then(Number);
  const drag = async (path) => { await at('d', ...path[0]); await f(); for (const q of path.slice(1)) { await at('m', ...q); await f(); } await at('u', ...path[path.length - 1]); await f(); };
  const lift = touch ? 40 : 0;

  await g.run(() => bot.arrive(0)); ok(!(await shown('.next')), '開局不該有「這面好了」'); ok((await value()) === 0, '開局不是 0%');
  // 用真的手指掃兩筆：有漆、進度增加
  const b = await g.run(() => bot.box()), row = (k) => Array.from({ length: 12 }, (_, i) => [b.x0 + (b.x1 - b.x0) * k, b.y0 + ((b.y1 - b.y0) * i) / 11 + lift]);
  await drag(row(0.2)); const one = await value(); await drag(row(0.5)); await f(3); const two = await value(); ok(one > 0 && two > one, `真的掃過去進度沒增加：${one} ${two}`);
  await press('.undo'); await f(3); const back = await value(); ok(Math.abs(back - one) <= 1, `復原後進度沒退回去：${two} → ${back}，原本 ${one}`);
  await press('.colors button:nth-child(2)'); ok((await p.locator('.colors button:nth-child(2)').getAttribute('aria-checked')) === 'true', '點藍色沒反應'); await press('.colors button:nth-child(1)');
  await g.run(() => { bot.rows({ gap: 1.8, speed: 9 }); bot.touchUp(8, 0.5); bot.f(3); }); ok(await shown('.next'), '噴滿了按鈕沒出現');
  // 按鈕出現後還可以繼續噴，不會自己結束
  await drag(row(0.8)); await f(20); let s = await st(); ok(s.sec === 0 && !s.sealing, '沒按按鈕卻自己換面了');
  await press('.next'); s = await st(); ok(s.sealing > 0, `${touch ? '點' : '按'}「這面好了」沒反應`); ok(!(await shown('.next')), '按下後按鈕還在');
  for (let sec = 1; sec < 5; sec++) { await g.run((s) => { bot.arrive(s); bot.rows({ gap: 1.8, speed: 9 }); bot.touchUp(8, 0.5); bot.f(3); }, sec); if (touch) await press('.next'); else { await p.keyboard.press('Enter'); await f(); } s = await st(); ok(s.sealing > 0, `第 ${sec + 1} 面按鈕／Enter 沒反應`); }
  await g.run(() => { let n = 0; while (bot.st().phase === 'play' && n++ < 100) bot.f(); bot.f(30); }); ok(await shown('.mute'), '撕膠帶時靜音鍵不見了');
  const W = p.viewportSize().width, H = p.viewportSize().height;
  for (let k = 0; k < 14 && (await st()).phase === 'peel'; k++) { await drag(Array.from({ length: 12 }, (_, i) => [W * (0.4 + i * 0.01), H * (0.2 + i * 0.05)])); await f(24); }
  await g.run(() => { let n = 0; while (bot.st().phase !== 'result' && n++ < 160) bot.f(); }); await p.waitForFunction(() => bot.st().card, null, { timeout: 20000 }).catch(() => bad.push('成品圖沒做出來'));
  ok(await shown('#result'), '成績沒出來'); const dl = p.waitForEvent('download', { timeout: 8000 }).then((d) => d.suggestedFilename(), () => ''); await press('.acts .accent'); const file = await dl; ok(file.endsWith('.png') || file.endsWith('.jpg'), `存成品圖沒有下載：${file}`);
  await press('.acts .line'); await g.run(() => bot.arrive(0)); s = await st(); ok(s.phase === 'play' && s.sec === 0 && (await value()) === 0 && !(await shown('.runs')), '再噴一台沒有歸零');
  ok(!g.errors.length, `console 錯誤：${g.errors.slice(0, 3)}`);
  console.log(JSON.stringify({ size, bad })); await g.close(); process.exit(bad.length ? 1 : 0);
})().catch((e) => { console.log(JSON.stringify({ size, crash: e.message.slice(0, 400), bad })); process.exit(1); });
