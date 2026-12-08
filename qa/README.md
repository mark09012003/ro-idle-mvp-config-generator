# Studio UX QA

`studio-9k4m2x` 配點／換裝／Buff 改版的自動化回歸與跨裝置檢查。

- `TEST-PLAN.md`：風險導向測試計畫、案例、驗收與發布門檻。
- `REPORT.md`：本次執行結果、基線缺陷、風險與放行建議。
- `audit.mjs`：Chromium／Edge 第一階段 62 項檢查（桌機、平板、手機、深淺色）。
- `webkit-smoke.mjs`：WebKit / iPhone 13 12 項檢查。
- `phase2.mjs`：第二階段 50 項檢查（十部位圖示／缺圖退回、六圍三段拆分、130ms 換裝重算、390／768／1440、深淺色、鍵盤、觸控與 DPS／Buff／技能／塔回歸）。
- `studio-refine.mjs`：第三階段 88 項檢查（三組標籤 segmented 篩選、Buff 連續表單卡與底部 action bar、移除上一個／下一個、RO 式左右裝備欄＋中央摘要＋14 項能力表、部位內插卡／搜尋／更換／移除、390／768／1440／1920、深淺色、鍵盤、觸控、DPS 與資料契約）。
- `REPORT-phase2.md`：第二階段結果、缺陷、風險與放行建議。
- `REPORT-studio-refine.md`：第三階段結果、修正缺陷、風險與放行建議。
- `evidence/`、`evidence-webkit/`、`evidence-phase2/`、`evidence-gear-refine/`：結果 JSON 與關鍵截圖。

執行前先從 repo 根目錄啟動 `python -m http.server 4173 --bind 127.0.0.1`，再於本資料夾 `npm install` 後執行 `npm run audit`、`npm run audit:webkit`、`npm run audit:phase2` 或 `npm run audit:refine`。若 4173 被佔用，可用 `QA_BASE=http://127.0.0.1:<port>/studio-9k4m2x/` 指定。
