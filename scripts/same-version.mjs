// 部署完確認每個網址都是 package.json 的版本，而且跑的是同一份程式。用法：node scripts/same-version.mjs 網址...
import { readFileSync } from 'node:fs';
const want = JSON.parse(readFileSync('package.json', 'utf8')).version, sites = process.argv.slice(2), read = async (u) => { const r = await fetch(`${u}?t=${Date.now()}`, { signal: AbortSignal.timeout(20000) }); if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.text(); };
const look = async (u) => { try { const version = (await read(`${u}guide.html`)).match(/<footer>v([\d.]+)/)?.[1], code = (await read(u)).match(/assets\/index-[\w-]+\.js/)?.[0]; return { version, code }; } catch (e) { return { why: e.message }; } };
let now; for (let i = 0; i < 24; i++) { now = await Promise.all(sites.map(look)); if (now.every((n) => n.version === want && n.code && n.code === now[0].code)) break; await new Promise((f) => setTimeout(f, 10000)); }
sites.forEach((u, i) => console.log(`${u}  ${now[i].why ?? `v${now[i].version}  ${now[i].code}`}`));
if (!now.every((n) => n.version === want && n.code && n.code === now[0].code)) { console.log(`::error::兩個網址不是同一個版本，應該都是 v${want}`); process.exit(1); }
console.log(`都是 v${want}`);
