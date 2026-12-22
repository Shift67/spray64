# 1:64 噴漆工坊

3D 噴漆小遊戲原型。Three.js + Vite + TypeScript。

- 遊玩：https://shift67.github.io/spray64/ （加 `?debug=1` 開調整面板）
- 開發：`npm install`、`npm run dev`；推到 `main` 會自動部署
- 驗收測試：先 `npm run build`，再 `npm test`（自動玩家真的噴完整局，要有全域的 Playwright，約 6 分鐘；`npm test -- 1` 只跑第一組）
- 手感數值：`src/tuning.ts`

## 車

首頁的車單、廠牌、車名都在 `src/names.ts`，一行一台，照順序排。

**換成或加上自己的模型：** 把 GLB 或 OBJ 放進 `public/`，在 `src/names.ts` 那一行填 `file: 'my-car.glb'`。

- 部件名稱要含 `body`、`glass`、`lights`、`wheels`、`trim`，只有 `body` 會上漆，認不出來的當 `trim`
- `body` 要有 UV，不能重疊，島與島間距至少 8px（以 1024 貼圖計算），`?debug=1` 的面板會顯示檢查結果
- 車頭朝 +X 或 +Z，大小不拘，會自動縮放到車長 2

**用程式生成新車：** 在 `src/cars/` 加一個檔案，再登記到 `src/cars/index.ts`。

- 膠帶圖案和首頁展示配色：`src/tape.ts` 的 `CARDS`，沒寫的車會用通用圖案
- 五個噴漆角度的取景：`src/views.ts` 的 `FRAMES`，沒寫的車會依車高自動算
- 首頁小圖：`src/cars/icons.ts`，沒有的車直接顯示車名
