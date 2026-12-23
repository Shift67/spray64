// 畫面上的中文只能寫在 src/text.ts（車名、零件名在 names.ts），改說法、加語言才不會漏。註解和調整面板不算
const fs = require('node:fs'), path = require('node:path'), root = path.join(__dirname, '../src'), FREE = new Set(['text.ts', 'names.ts', 'debugPanel.ts']);
module.exports = () => {
  const bad = []; (function walk(d) { for (const f of fs.readdirSync(d)) { const p = path.join(d, f); if (fs.statSync(p).isDirectory()) walk(p); else if (f.endsWith('.ts') && !FREE.has(f)) fs.readFileSync(p, 'utf8').replace(/\/\*[\s\S]*?\*\//g, (c) => c.replace(/[^\n]/g, '')).split('\n').forEach((l, i) => { const m = l.replace(/(^|[^:'"])\/\/.*$/, '$1').match(/[\u3400-\u9fff]+/); if (m) bad.push(`${path.relative(root, p)}:${i + 1} ${m[0]}`); }); } })(root); return bad;
};
