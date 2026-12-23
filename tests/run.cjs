// 自動驗收：npm test，或只跑一組 npm test -- 2。需要全域的 Playwright，網站先用 npm run preview -- --port 4180 開好。一次平行跑四個
const { spawn } = require('node:child_process'), path = require('node:path');
const GROUPS = [
  [['paint', 'phone', 'sanma,near'], ['paint', 'phone', 'r9,sloppy'], ['honest', 'phone'], ['tape', 'phone'], ['clear', 'phone', 'r9'], ['dry', 'phone']],
  [['paint', 'phone', 'r9,careful'], ['decal', 'phone'], ['flush', 'phone'], ['resume', 'phone'], ['resume', 'wide', 'gl'], ['pen', 'phone'], ['stick', 'phone', 'kagami']],
  [['wing', 'phone', 'hachi,0'], ['wing', 'wide', 'r9,2'], ['wing', 'phone', 'kagami,1'], ['rub', 'phone', 'hachi'], ['rub', 'wide', 'kuma'], ['fault', 'phone', 'fluff'], ['fault', 'phone', 'bent'], ['kit', 'phone', 'r9'], ['kit', 'wide', 'cuneo'], ['economy', 'small'], ['shop', 'phone'], ['save', 'phone']],
  [['refresh', 'phone', 'wheels'], ['refresh', 'phone', 'wing'], ['order', 'phone', 'repaint,bubble,box'], ['order', 'wide', 'rims,news,blister']],
  [['order', 'mac', 'rims,mag,box'], ['wing', 'mac', 'sanma,2'], ['tape', 'wide'], ['touch', 'phone'], ['mix', 'phone'], ['fast', 'phone'], ['fast', 'phone', 'tap']],
  [['flow', 'phone', 'kagami'], ['older', 'phone'], ['flow', 'mac', 'mikan'], ['tint', 'phone', 'r9,blue'], ['tint', 'phone', 'cuneo,yellow'], ['tint', 'phone', 'sanma,black'], ['tint', 'phone', 'kagami,red,消光金油']],
  [['camera', 'phone'], ['camera', 'pad', 'r9'], ['camera', 'mac'], ['camera', 'mini', 'mikan'], ['camera', 'wide', 'hachi'], ['fuel', 'phone'], ['paint', 'phone', 'hachi,near'], ['paint', 'pad', 'cuneo,near']],
  [['screws', 'phone', 'r9,hachi,mochi'], ['screws', 'phone', 'tofu,kuma,sanma'], ['screws', 'phone', 'mikan,kagami,cuneo'], ['tapes', 'phone', 'r9,hachi,mochi'], ['tapes', 'phone', 'tofu,kuma,sanma'], ['tapes', 'phone', 'mikan,kagami,cuneo']],
];
const one = ([name, size, arg = '']) => new Promise((done) => { const t = Date.now(), c = spawn(process.execPath, [path.join(__dirname, 'cases.cjs'), name, size, arg]); let out = ''; c.stdout.on('data', (d) => (out += d)); c.stderr.on('data', (d) => (out += d)); const kill = setTimeout(() => c.kill(), 200000);
  c.on('close', () => { clearTimeout(kill); let r; try { r = JSON.parse(out.trim().split('\n').pop()); } catch { r = { crash: out.slice(0, 400) || '超過時間' }; } const why = r.crash ? [r.crash] : [...r.bad, ...r.errors], ok = !why.length; console.log(`${ok ? '過' : '沒過'}  ${name} ${size} ${arg}  ${Math.round((Date.now() - t) / 1000)}s${ok ? '' : '\n    ' + why.join('\n    ')}`); done(ok); }); });
(async () => { const pick = process.argv[2], list = (pick ? [GROUPS[pick - 1]] : GROUPS).flat(), all = list.length; let good = 0; await Promise.all(Array.from({ length: 4 }, async () => { while (list.length) if (await one(list.shift())) good++; })); console.log(`${good}/${all}`); process.exit(good === all ? 0 : 1); })();
