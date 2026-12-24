import { readFileSync, readdirSync } from 'node:fs';
import { defineConfig, type Plugin } from 'vite';
import pkg from './package.json' with { type: 'json' };

/** 網站的網址，用在分享圖和標準網址。部署到別的地方：SITE_URL=https://spray64.pages.dev/ npm run build */
const HOME = 'https://shift67.github.io/spray64/', SITE = (process.env.SITE_URL || HOME).replace(/\/*$/, '/');
const read = (f: string) => readFileSync(new URL(f, import.meta.url), 'utf8');
/** 玩法說明只有一份（src/guide-page.html）：放進首頁的視窗，也另外出一頁不用載入遊戲就能看的 guide.html */
const guide = (): Plugin => ({
  name: 'guide',
  transformIndexHtml: { order: 'pre', handler: (html) => html.replaceAll(HOME, SITE).replace('<!--guide-->', () => read('./src/guide-page.html')).replace('/*guide-css*/', () => read('./src/guide-page.css')) },
  generateBundle() {
    this.emitFile({ type: 'asset', fileName: 'guide.html', source: `<!doctype html>
<html lang="zh-Hant"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>玩法說明｜1:64 模型車改裝工坊</title>
<meta name="description" content="1:64 模型車改裝工坊的玩法：接委託、開箱、換輪框、鋸尾翼、噴漆、貼膠帶、水貼到交件，還有怎麼拿 S。">
<link rel="canonical" href="${SITE}guide.html"><link rel="icon" href="icon-192.png">
<style>
body { max-width: 44rem; margin: 0 auto; background: #0b0908; color: #fff; font-family: system-ui, "PingFang TC", "Microsoft JhengHei", sans-serif; }
header { padding: 1.5rem 1.25rem 1rem; border-bottom: 3px solid #E5381B; } h1 { margin: 0 0 1rem; font-size: 1.625rem; line-height: 1.3; } .play { display: inline-block; padding: .75rem 1.5rem; background: #E5381B; color: #fff; font-weight: 700; text-decoration: none; }
footer { padding: 1rem 1.25rem 2rem; border-top: 1px solid #333; font-size: .875rem; color: #b5afa8; }
${read('./src/guide-page.css')}</style></head>
<body><header><h1>1:64 模型車改裝工坊　玩法說明</h1><a class="play" href="./">開始玩</a></header>
<main class="read">
${read('./src/guide-page.html')}</main>
<footer>v${pkg.version}　by 大鼻子哥布林</footer></body></html>
` });
  },
});

/** 只有 pages.dev 那版才有的東西：廣告碼、計數、隱私頁、ads.txt、4388 徽章。都放在 pages-dev/，GitHub Pages 那版不會有 */
const pagesDev = (): Plugin => ({
  name: 'pages-dev',
  enforce: 'post',
  generateBundle: { order: 'post', handler(_, bundle) {
    if (new URL(SITE).hostname !== 'spray64.pages.dev') return;
    const head = read('./pages-dev/head.html'), body = read('./pages-dev/body.html');
    for (const [name, where, add] of [['index.html', '</head>', head], ['index.html', '</body>', body], ['guide.html', '</head>', head]] as const) {
      const f = bundle[name]; if (f?.type !== 'asset') throw new Error(`沒有 ${name}`); const t = String(f.source), i = t.lastIndexOf(where); if (i < 0) throw new Error(`${name} 沒有 ${where}`); f.source = t.slice(0, i) + add + t.slice(i);
    }
    for (const name of readdirSync(new URL('./pages-dev/files', import.meta.url))) this.emitFile({ type: 'asset', fileName: name, source: readFileSync(new URL(`./pages-dev/files/${name}`, import.meta.url)) });
  } },
});

export default defineConfig({
  base: './',
  plugins: [guide(), pagesDev()],
  // 首頁的版本號：改 package.json 的 version 就好
  define: { __VERSION__: JSON.stringify(pkg.version) },
  build: { target: 'es2022', chunkSizeWarningLimit: 1500 },
});
