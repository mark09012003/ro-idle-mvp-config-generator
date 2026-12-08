# Studio UX QA

`studio-9k4m2x` 配點／換裝／Buff 改版的自動化回歸與跨裝置檢查。

- `TEST-PLAN.md`：風險導向測試計畫、案例、驗收與發布門檻。
- `REPORT.md`：第一階段執行結果、基線缺陷、風險與放行建議。
- `REPORT-phase2.md`：第二階段結果、缺陷、風險與放行建議。
- `REPORT-buff-redesign.md`：Buff master-detail 重做前後差異、量測、截圖與放行建議。
- `audit.mjs`：Chromium 全流程回歸（桌機、平板、手機、深淺色、鍵盤／觸控、DPS／塔／持久化）。
- `phase2.mjs`：第二階段十部位圖示、六圍三段、換裝效能與跨裝置回歸。
- `buff-redesign.mjs`：本輪 Buff master-detail／底部 sheet 專項 54 項檢查（0 layout shift、參數保存、鍵盤／觸控、390／768／1440／1920、深淺色）。
- `webkit-smoke.mjs`：WebKit / iPhone 13 與桌面 Safari 檢查。
- `evidence/`、`evidence-webkit/`、`evidence-phase2/`：第一、二階段結果 JSON 與截圖。
- `evidence-buff-redesign/`、`evidence-buff-regression/`、`evidence-buff-phase2/`、`evidence-buff-webkit/`：本輪 Buff 重做與回歸證據。

執行前先從 repo 根目錄啟動 `python -m http.server 4173 --bind 127.0.0.1`，再於本資料夾 `npm install` 後執行 `npm run audit`、`npm run audit:phase2`、`npm run audit:buff` 或 `npm run audit:webkit`。若 4173 被佔用，可用 `QA_BASE=http://127.0.0.1:<port>/studio-9k4m2x/` 指定；`QA_OUT` 可指定證據輸出目錄，避免覆寫既有截圖。
