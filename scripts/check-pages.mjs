// 部署到 pages.dev 之前的檢查：線上有的，新版都要有。少一樣就停（離開碼 1）。
// 用法：node scripts/check-pages.mjs dist https://spray64.pages.dev
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const [dir, base] = process.argv.slice(2), site = new URL(base), bad = [], good = [];
const need = (ok, what) => (ok ? good : bad).push(what);
const get = async (path) => { let why; for (let i = 0; i < 3; i++) { try { const r = await fetch(new URL(path, site), { signal: AbortSignal.timeout(20000), headers: { 'cache-control': 'no-cache' } }); if (r.ok || r.status === 404) return { ok: r.ok, type: r.headers.get('content-type') ?? '', text: await r.text() }; why = `HTTP ${r.status}`; } catch (e) { why = e.message; } await new Promise((f) => setTimeout(f, 2000)); } throw new Error(`讀不到線上的 ${path}：${why}`); };
/** 新版裡對應這個網址的檔案。Cloudflare 會把 /guide 對到 guide.html */
const fileOf = (url) => { const p = decodeURIComponent(new URL(url, site).pathname).replace(/^\/+/, ''); return (p === '' ? ['index.html'] : p.endsWith('/') ? [`${p}index.html`, `${p.slice(0, -1)}.html`] : [p, `${p}.html`, `${p}/index.html`]).map((f) => join(dir, f)).find((f) => existsSync(f) && statSync(f).isFile()); };
/** 這個網站找不到檔案時會回首頁（狀態一樣是 200），所以要跟首頁比才知道檔案在不在 */
const home = await get('/'); if (!home.ok) throw new Error('線上首頁打不開'); const missing = (r) => !r.ok || r.text === home.text;

// 1. 一定要有的檔案
for (const f of ['ev.js', 'privacy', 'ads.txt']) need(fileOf(`/${f}`), `檔案 /${f}`);

// 2. 線上 sitemap 列的每一頁（sitemap 自己也要在）
const pages = new Set(['/']), maps = ['/sitemap.xml'], robots = await get('/robots.txt');
if (!missing(robots)) { need(fileOf('/robots.txt'), '檔案 /robots.txt'); for (const m of robots.text.matchAll(/^\s*sitemap:\s*(\S+)/gim)) maps.push(new URL(m[1], site).pathname); }
for (const path of new Set(maps)) { const seen = [path]; for (const p of seen) { const r = await get(p); if (missing(r) || !/<(urlset|sitemapindex)/.test(r.text)) { console.log(`線上沒有 ${p}`); continue; } need(fileOf(p), `檔案 ${p}`); for (const m of r.text.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/g)) { const u = new URL(m[1].replaceAll('&amp;', '&')); if (/<sitemapindex/.test(r.text)) { if (!seen.includes(u.pathname)) seen.push(u.pathname); } else { pages.add(u.pathname); need(fileOf(u), `sitemap 列的 ${u.pathname}`); } } } }

// 3. 從線上首頁一路點得到的頁，和每一頁裡的廣告碼、計數、驗證碼、對外連結
pages.add('/guide'); pages.add('/privacy');
for (const p of pages) {
  const r = p === '/' ? home : await get(p); if (p !== '/' && missing(r)) continue; if (!/html/.test(r.type)) continue; const file = fileOf(p); need(file, `頁面 ${p}`); if (!file) continue; const now = readFileSync(file, 'utf8');
  for (const [tag] of r.text.matchAll(/<(?:script|link|img|a|meta)\b[^>]*>/gi)) {
    const at = tag.match(/\b(?:src|href)=["']([^"']+)["']/i)?.[1], hash = /(?:^|\/)assets\//.test(at ?? '');
    if (/^<meta/i.test(tag)) { if (/verification|adsense/i.test(tag)) need(now.includes(tag), `${p} 的 ${tag}`); continue; }
    if (!at || hash || /^(#|mailto:|data:)/.test(at)) continue;
    need(now.includes(at), `${p} 裡的 ${at}`); const u = new URL(at, new URL(p, site)); if (u.origin === site.origin && /^<(a|script|img)/i.test(tag)) { need(fileOf(u), `${p} 連到的 ${u.pathname}`); if (/^<a/i.test(tag)) pages.add(u.pathname); }
  }
  if (/__ev\("start"\)/.test(r.text)) need(/__ev\("start"\)/.test(now), `${p} 的開始計數`);
}

// 4. 有人直接改了線上的檔案，repo 還沒跟上：停下來，不要蓋掉
for (const f of ['ev.js', 'ads.txt', 'privacy.html']) {
  const r = await get(`/${f.replace(/\.html$/, '')}`); if (missing(r)) continue; const path = `pages-dev/files/${f}`, git = (...a) => execFileSync('git', a, { encoding: 'utf8', maxBuffer: 1e8 }), same = (t) => t.trim() === r.text.trim();
  need(same(readFileSync(path, 'utf8')) || git('log', '--format=%H', '--', path).split('\n').filter(Boolean).some((c) => { try { return same(git('show', `${c}:${path}`)); } catch { return false; } }), `線上的 /${f} 是 repo 有過的版本（沒有人直接改線上）`);
}

const uniq = [...new Set(bad)]; console.log(`檢查了 ${new Set(good).size + uniq.length} 項`); for (const g of new Set(good)) console.log(`有    ${g}`); for (const b of uniq) console.log(`缺少  ${b}`);
if (uniq.length) { console.log(`::error::新版比線上少 ${uniq.length} 樣，沒有部署到 pages.dev：${uniq.join('、')}`); process.exit(1); }
