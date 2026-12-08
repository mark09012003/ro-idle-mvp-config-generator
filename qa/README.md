# Studio UX QA

`studio-9k4m2x` 配點／換裝／Buff 改版的自動化回歸與跨裝置檢查。

- `TEST-PLAN.md`：風險導向測試計畫、案例、驗收與發布門檻。
- `REPORT.md`：本次執行結果、基線缺陷、風險與放行建議。
- `PHASE2-REPORT.md`：裝備紙娃娃、六圍拆分與第二階段驗證結果。
- `audit.mjs`：桌機、平板、手機與深淺色自動化檢查（第二階段 Chromium 執行 75 項）。
- `webkit-smoke.mjs`：WebKit / iPhone 13 12 項檢查。
- `evidence/`、`evidence-webkit/`、`evidence-phase2/`：結果 JSON 與關鍵截圖。

執行前先從 repo 根目錄啟動 `python -m http.server 4173 --bind 127.0.0.1`，再於本資料夾 `npm install` 後執行 `npm run audit` 或 `npm run audit:webkit`。
