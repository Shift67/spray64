# 1:64 模型車改裝工坊

接委託、拆紙箱、改模型車的 3D 網頁小遊戲。Three.js + Vite + TypeScript。

- 遊玩：https://shift67.github.io/spray64/ （加 `?debug=1` 開調整面板）
- 開發：`npm install`、`npm run dev`；推到 `main` 會自動部署
- 推到 `main` 會同時更新 GitHub Pages 和 https://spray64.pages.dev/ 。只有 pages.dev 才有的東西（廣告碼、`ev.js`、隱私頁、`ads.txt`、4388 徽章）放在 `pages-dev/`，要改就改這裡，不要直接改線上。部署前 `scripts/check-pages.mjs` 會檢查線上有的新版都有，少一樣就停
- 玩法說明：只改 `src/guide-page.html`，遊戲裡的視窗和 `guide.html` 會一起更新
- 驗收測試：先 `npm run build`，再 `npm test`（自動玩家真的噴完整局，要有全域的 Playwright，全部約 25 分鐘；`npm test -- 1` 只跑第一組）
- 手感數值：`src/tuning.ts`
- 畫面上所有的字：`src/text.ts`（車名、廠牌、零件名：`src/names.ts`；價錢：`src/economy.ts`）

## 改裝工作桌

`src/mod/`。`bench.ts` 是流程（一個步驟一個 `Act`），`parts.ts` 是輪框和尾翼的尺寸，`deck.ts` 是車尾的切口、補土、膠，`judge.ts` 是評分。

## 存檔

`src/save.ts`。整份進度是一個 `Save` 物件，改完呼叫 `commit()`。輪流寫兩格 localStorage、各帶檢查碼，壞一格會用另一格。加新欄位時，在 `Save` 和 `fresh()` 各加一行，舊存檔讀進來會自動補上。

## 車

首頁的車單、廠牌、車名都在 `src/names.ts`，一行一台，照順序排。

**換成或加上自己的模型：** 把 GLB 或 OBJ 放進 `public/`，在 `src/names.ts` 那一行填 `file: 'my-car.glb'`。

- 部件名稱要含 `body`、`glass`、`lights`、`wheels`、`trim`，只有 `body` 會上漆，認不出來的當 `trim`
- `body` 要有 UV，不能重疊，島與島間距至少 8px（以 1024 貼圖計算），`?debug=1` 的面板會顯示檢查結果
- 車頭朝 +X 或 +Z，大小不拘，會自動縮放到車長 2

**用程式生成新車：** 在 `src/cars/` 加一個檔案，再登記到 `src/cars/index.ts`。

- 要能拆開改裝的車，另外回傳 `mod`（見 `src/mod/car.ts` 和範例 `src/cars/hachi.ts`）
- 膠帶圖案和首頁展示配色：`src/tape.ts` 的 `CARDS`，沒寫的車會用通用圖案
- 五個噴漆角度的取景：`src/views.ts` 的 `FRAMES`，沒寫的車會依車高自動算
- 首頁小圖：`src/cars/icons.ts`，沒有的車直接顯示車名
