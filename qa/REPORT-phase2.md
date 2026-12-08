# Studio UX 第二階段：經典 RO 裝備欄與六圍拆分 QA 報告

日期：2026-12-08（Asia/Taipei）
分支：`qa/studio-ux-phase2`
整合基底：`qa/studio-ux-phase1` `77ccef8`
變更範圍：`studio-9k4m2x/index.html`、`popup.css`、`popup.js`，以及 `qa/` 測試與證據

## 結論

**第二階段可進入預覽／staging 審查，目前沒有阻擋問題；不建議直接正式發布。**
十個裝備部位都有可辨識的原創圖示與空位安全占位，六圍已把「基礎配點／裝備加成／最終數值」拆成三個獨立欄位，換裝後即時重算與第一階段功能回歸都通過。

- 第二階段專用自動化：**50／50 通過**（Chromium，1440 淺／深、390 淺／深、768 淺／深）。
- 第一階段回歸：**62／62 通過**（Chromium）。
- WebKit／iPhone 13 與桌面 Safari 煙霧：**12／12 通過**。
- 自動化期間 page error 0、console error 0。

## 與設計規格的對照

- 已讀取 `origin/qa/studio-ux-phase1-gear-six-stats`（`75ac186`，幻彩的 `spec-studio-gear-six-stats-phase2.md`）。
- 依 §3.1 採用固定十部位順序：武器、副手、鎧甲、披肩、鞋子、頭上、頭中、頭下、飾品 1、飾品 2；測試會直接比對 DOM 順序。
- 依 §3.4 使用原創 inline SVG 安全占位，圖示有 `role="img"` 與 `aria-label`；因為沒有外部圖片請求，載入失敗狀態在目前資料管線不會發生（缺圖由 `unknown`／空位占位覆蓋）。
- 與規格不同的兩點，供幻彩與像素審查：
  1. 部位卡採「圖示在左、名稱與資訊在右」的橫式配置，較接近經典 RO 裝備欄，也避免 390 兩欄時直式卡過高；規格 §3.2 寫的是由上而下堆疊。
  2. 六圍用三個有標籤的數值格（基礎／裝備／最終），而不是 `99 ＋12 ＝ 111` 的單行符號；三段仍固定位置、不跳動，且 aria-label 完整讀出。
- 未合併該規格分支，僅以它作為驗收對照；整合基底仍是 `qa/studio-ux-phase1` `77ccef8`。

## 本階段變更

### 1. 經典 RO 風格裝備欄

- 十個部位固定為：頭上、頭中、頭下、武器、副手、鎧甲、披肩、鞋子、飾品 1、飾品 2。
- 每個部位卡加入 44px 圖示窗、金框與深淺色皆可讀的底色；空位使用虛線框與淡化圖示，不顯示破圖。
- 武器依 16 種 `weaponType` 對應劍、短劍、斧、矛、鎚、弓、杖、書、拳套、樂器、鞭、拳刃；防具依部位對應頭盔、面罩、鎧甲、披肩、鞋、飾品。
- 圖示全部是本專案原創的線稿 SVG，沒有載入任何外部圖片，因此不存在圖片載入失敗或授權來源不明的問題。

### 2. 圖示資料來源與授權邊界

- 實際檢查 `https://ro-idle.app/pack.json`：回傳 `200 text/html`，內容是 SPA 的 HTML fallback，不是 JSON。
- 官方實際載入的 `pack-*.js` 資料檔只有物品、卡片、套裝與掉落資料，**沒有 icon、icon URL、sprite 或 atlas 欄位**。
- 因此本階段沒有使用任何經典版 RO 圖片；缺圖與未知部位一律退回原創 `unknown` 圖示，並在裝備頁明確標示「圖示為原創線稿占位」。

### 3. 六圍三段拆分

- 每一列固定三格：`基礎`（角色配點）、`裝備`（裝備／套裝／被動合計）、`最終`（目前 Buff 後總值）。
- 最終值含 Buff 時以括號標示額外加減，例如 `16 (+3)`；滑鼠移入與 `aria-label` 都會說明三段來源。
- 原本的 +1／+10、長按連加、直接輸入、點數進度條與雷達圖都保留。
- 換裝後仍走原本 130ms debounce 的即時預覽；本次實測點選裝備到預覽更新為 **218–330ms**（含瀏覽器與引擎計算，符合等待窗口）。

### 4. 順帶修正

**BUG-06｜一鍵配滿沒有填入飾品 1／飾品 2（Major，已修復）**
- 環境：`qa/studio-ux-phase1` `77ccef8`；Chromium 1440×900。
- 前置：載入預設自訂騎士領主，進入「裝備／卡片」。
- 重現：按「一鍵配滿裝備」，等待結果。
- 預期：十個部位中所有合法部位都填入推薦裝備。
- 實際：只填 7 個部位；飾品 1／飾品 2 永遠空白。原因是自動配裝的 `slotOrder` 使用不存在的 `accLeft`／`accRight`，而實際部位 ID 是 `accessory1`／`accessory2`。
- 修正：改為正確部位 ID。
- 驗證：修復後為 **9 個部位填入 + 1 個副手因雙手武器合法阻擋**；飾品兩格都有裝備與圖示。副手顯示「雙手武器（狂暴颶風斧）佔用」，屬於正確規則，不是缺圖。

## 測試矩陣

| 範圍 | 環境 | 結果 |
| --- | --- | --- |
| 第二階段專用 | Chromium 1440 淺／深 | 全部通過；六圍三段、十部位、圖示、130ms 重算、鍵盤 |
| 第二階段專用 | Chromium 390 淺／深（觸控） | 全部通過；單欄六圍、兩欄裝備、底部彈出層、44px 觸控 |
| 第二階段專用 | Chromium 768 淺／深 | 全部通過；三欄裝備、無橫向溢出、底部彈出層 |
| 第一階段回歸 | Chromium 1440／1920／768／390 | 62／62 通過 |
| WebKit | iPhone 13 390、桌面 Safari | 12／12 通過 |
| 核心功能 | DPS、Buff、技能、終結塔 | DPS 回傳非 0（實測 138.82）、Buff 5 分類、技能樹 30 節點、塔頁正常 |

## 缺陷與已知限制

| # | 項目 | 嚴重度 | 狀態 |
| --- | --- | --- | --- |
| BUG-06 | 一鍵配滿漏掉飾品 1／2 | Major | 已修復並回歸 |
| RISK-01 | 官方 pack 沒有圖示 URL，圖示是部位／武器類型通用的原創占位，不是逐物品美術 | 已知限制 | 已在 UI 與報告揭露 |
| RISK-02 | 真機 iOS／Android 尚未實測；目前是 WebKit／Chromium 模擬 | 發布前風險 | 建議 staging 補真機 |
| RISK-03 | Firefox 尚未納入本階段矩陣 | 發布前風險 | 若要支援 Firefox 需另跑 |
| RISK-04 | 一鍵配滿選雙手武器時副手會合法阻擋，因此顯示 9/10 而非 10/10 | 設計行為 | 文案已可理解，非缺陷 |
| RISK-05 | 六圍「裝備」欄含套裝與被動技能，不只是單件裝備素質 | 定義限制 | 欄位提示與 aria-label 已寫明「裝備／套裝／被動」 |

## 證據

- `qa/evidence-phase2/results.json`：50 項第二階段結果。
- `qa/evidence-phase2/p2-01-desktop-light-stats.png`：桌機淺色六圍三段。
- `qa/evidence-phase2/p2-02-desktop-light-gear.png`：十部位空位與原創圖示。
- `qa/evidence-phase2/p2-04-desktop-light-gear-filled.png`：一鍵配滿、飾品修正、副手合法阻擋。
- `qa/evidence-phase2/p2-06-desktop-dark-gear.png`：桌機深色裝備欄。
- `qa/evidence-phase2/p2-08-mobile-light-gear.png`：390 兩欄裝備。
- `qa/evidence-phase2/p2-09-mobile-light-gear-sheet.png`：390 底部彈出層。
- `qa/evidence-phase2/p2-10-mobile-dark-gear.png`：390 深色。
- `qa/evidence-phase2/p2-11-tablet-light-gear.png`、`p2-12-tablet-dark-gear-sheet.png`：768 淺／深。
- `qa/evidence-phase2/regression-results.json`：第一階段 62 項回歸。
- `qa/evidence-phase2/webkit-results.json`：WebKit 12 項。

## 放行建議

1. 將 `qa/studio-ux-phase2` 推到遠端並建立 PR，目標先指向 `qa/studio-ux-phase1` 或 staging，不要直接合併 `main`。
2. 在預覽站用真實角色跑一次：全部位換裝 → 六圍基礎／裝備／最終比對 → 一鍵配滿 → DPS → Buff → 技能 → 終結塔。
3. 正式發布前補一台 iPhone Safari 與一台 Android Chrome 真機截圖，以及 Firefox 煙霧。
4. 若客戶要求逐物品經典圖示，需先取得可證明的授權與圖示來源；本分支不會自行抓取來源不明的經典 RO 圖片。

