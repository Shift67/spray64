# 1:64 噴漆工坊

3D 噴漆小遊戲原型。Three.js + Vite + TypeScript。

- 遊玩：https://shift67.github.io/spray64/ （加 `?debug=1` 開調整面板）
- 開發：`npm install`、`npm run dev`；推到 `main` 會自動部署
- 驗收測試：先 `npm run build`，再 `npm test`（自動玩家真的噴完整局，要有全域的 Playwright，約 4 分鐘；`npm test -- 1` 只跑第一組）
- 手感數值：`src/tuning.ts`
- 廠牌、車名、換成自己的 GLB / OBJ：`src/names.ts`
