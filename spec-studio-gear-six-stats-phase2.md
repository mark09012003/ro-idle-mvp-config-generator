# Studio 裝備紙娃娃／欄位與六圍版面設計規格（第 2 階段）

## 0. 摘要

- **整合基底**：`qa/studio-ux-phase1` (commit `77ccef8`)，為唯一整合基底；**不合併先前互斥分支**，不正式發布。
- **責任分工**：幻彩（視覺與內容設計）提出本規格；像素（前端與互動工程）實作裝備圖示資料管線與 UI；守門員（QA）依「第 7 節可驗收條件」驗收，並回歸 DPS、Buff、技能與塔模擬。
- **目標**：裝備欄具「經典 RO 辨識度」但**非逐像素仿製**；每個裝備部位有圖示或安全占位；六圍清楚分離「基礎配點／裝備加成／最終數值」；支援桌機／手機、深色／淺色、鍵盤／觸控、WCAG AA、繁體中文。
- **資產規則（嚴格）**：不使用來源或授權不明的經典 RO 圖片；優先使用 ro-idle.app 官方 pack.json 合法存取的裝備／物品圖示資料；缺圖或載入失敗一律使用本規格定義的**原創 RO 風格占位**，並列於 §3.4。不截圖、不複製 Gravity/RO 圖素。

## 1. 設計原則與約束

1. RO 辨識度，非逐像素仿製：以十部位、裝備圖示輪廓、釘選／換裝／精煉語彙傳達 RO 感覺；不複製經典 RO 截圖或素材。
2. 沿用既有設計系統：僅使用 `shared/tokens.css` 與 `popup.css` 的 CSS 變數（`--bg`, `--surface`, `--surface-2`, `--border`, `--border-strong`, `--text`, `--muted`, `--accent`, `--accent-hover`, `--accent-soft`, `--gold`, `--gold-soft`, `--gold-border`, `--radius`, `--radius-sm`, `--control-h`, `--control-h-touch`, `--shadow-1`, `--shadow-2`），不新增硬編碼顏色（避免 `#fff` / `#000` 背景）。
3. 深淺色皆須可用：`data-theme="light"` / `"dark"` 與 `prefers-color-scheme`；一般文字對比 ≥ 4.5:1，UI 元件 ≥ 3:1；切換主題後無閃爍或錯位。
4. 觸控目標最小 44px（`--control-h-touch`）；鍵盤可 Tab 焦點，可見焦點環（`outline: 2px solid var(--accent)`）；非原生控制補 `role` + `aria-label/aria-pressed`。
5. 不移除既有控制：匯入、全部勳選／全部取消、身上 Buff 續補開關、參數輸入、精煉、插卡、釘選、一鍵配滿裝備皆保留；本階段僅增補視覺與版面，**不改計算邏輯**，換裝後約 130ms 即時計算契約不變（由像素維持）。
6. 所有新增文案為繁體中文，語氣簡短、動詞開頭，避免簡體字與未註解的英文併置；必要英文皆有中文說明或替代文字。

## 2. 設計系統與新增 Token

| Token | 用途 | 深色／淺色參照 |
| --- | --- | --- |
| `--gear-slot-h` | 部位卡片定高（桌機／手機共用） | `56px` |
| `--gear-icon-box` | 圖示外框尺寸 | `40px × 40px` |
| `--gear-icon-radius` | 圖示外框圓角 | `var(--radius-sm)` |
| `--stat-value-fs` | 最終數值字級 | `20px` |
| `--stat-base-fs` | 基礎配點字級 | `16px` |
| `--stat-bonus-color` | 裝備加成前綴顏色 | `var(--accent)` |
| `--stat-bonus-none` | 無加成時顯示色 | `var(--muted)` |

所有顏色皆參照 `tokens.css` 淺色／深色值，不寫死 `#xxxxxx`；占位線條以 `currentColor` 或 `var(--text)` 描繪，隨主題變色。

## 3. 裝備欄與紙娃娃規格

### 3.1 十部位順序與名稱（與 `equipCatalog.slots` 一致）

| 順序 | slot id | 顯示名稱 | 圖示意象（原創線條，非 RO 截圖） |
| --- | --- | --- | --- |
| 1 | `weapon` | 武器 | 劍 |
| 2 | `shield` | 盾牌／左手 | 盾牌 |
| 3 | `armor` | 鎧甲 | 胸甲 |
| 4 | `garment` | 披肩 | 披風 |
| 5 | `shoes` | 鞋子 | 靴子 |
| 6 | `headTop` | 頭上 | 頭盔 |
| 7 | `headMid` | 頭中 | 頭飾 |
| 8 | `headLow` | 頭下 | 面罩／髮飾 |
| 9 | `accessory1` | 飾品 1 | 戒指 |
| 10 | `accessory2` | 飾品 2 | 戒指 |

順序固定為上表，不可隨頁面或職業交換；部位名稱顯示繁體中文。

### 3.2 部位卡片（slot card）結構契約

每張卡 `role="listitem"`、`tabIndex=0`，內含從上到下：

1. **圖示區**：`--gear-slot-h` 定高（56px），內含 `--gear-icon-box` 圖示（`img` 或 inline SVG，`role="img"`）；圖示下方不重複部位文字。
2. **部位名稱**：`font-weight: 700`，`13px`，`color: var(--text)`。
3. **狀態標籤**（右側或第二行）：`已改`（`--gold` 底、`--gold-text` 字）、`已釘選`（`--accent` 底、白字）、`封鎖`（`--danger` 淺底、白字）。
4. **裝備資訊**：裝備名稱 + 精煉（`+N`）+ 插槽（`[N]`）；空欄顯示「（無裝備）`；封鎖顯示原因（例：雙手武器佔用）。
5. **CTA**：`選擇裝備 →` / `更換 →`，`color: var(--accent)`，`font-weight: 800`。

行為：滑鼠點選或鍵盤 `Enter` / `Space` 開啟 `slot-editor`；行動端（≤959px）以覆疊層開啟（既有行為保留）；`Escape` 關閉編輯器。

### 3.3 響應式網格（390 / 768 / 1440）

| 寬度區間 | 裝備欄列數 | 六圍佈局 | 觸控目標 |
| --- | --- | --- | --- |
| ≥1440px 桌機 | `repeat(auto-fill, minmax(195px, 1fr))`，gap 8px | `stat-allocator` 2 欄 | ≥44px |
| 768–1439px 平板 | 同上；最小卡寬不低於 170px，保證 ≥2 欄 | `stat-allocator` 2 欄 | ≥44px |
| 390–767px 手機 | 2 欄，`minmax(160px, 1fr)` | `stat-allocator` ≤700px 已堆疊（既有保留） | 44px (`--touch-h`) |
| ≤389px | 1 欄 | `stat-allocator` 1 欄，欄位垂直堆疊 | 44px |

無橫向捲軸，卡片不重疊，內容不被截斷；`slot-editor` 在 ≤959px 改為覆疊層，`body.slot-editor-open` 維持 `overflow: hidden`。

### 3.4 圖示與占位規範（資產合規）

- **優先來源**：ro-idle.app 官方 `pack.json` 所公開的裝備／物品圖示 URL（合法存取；由像素的資料管線載入）。
- **安全占位（缺圖／載入失敗）**：使用本規格定義的原創 RO 風格線條圖（10 部位各一，inline SVG），圖示以 `currentColor` / `var(--text)` 描繪，背景 `var(--surface-2)`，邊框 `1px solid var(--border)`；**不含任何經典 RO 截圖、素材包圖或授權不明圖片**。
- `alt` 文字：有圖時 `alt="${裝備名稱}，${部位名稱}"`；占位時 `alt="${部位名稱} 圖示（預覽圖）"`。
- **載入失敗**：卡片加 `.is-load-error`，邊框改用 `var(--border-strong)`，圖示區顯示「！」佔位符，並顯示 tooltip「圖片載入失敗，點選重試」；不中斷換裝操作。
- **缺圖**（該裝備無官方圖示）：顯示同款安全占位，**不顯示破碎圖示（broken image icon）**。

### 3.5 部位卡片狀態（表格）

| 狀態 | 類別名稱 | 視覺表現 |
| --- | --- | --- |
| 空欄 | — | 顯示安全占位 +「（無裝備）」 |
| 已裝備 | — | 顯示裝備圖示、名稱、精煉、插槽 |
| 選中 | `.is-selected` | `border-color: var(--accent)`，`background: var(--accent-soft)` |
| 釘選 | `.is-pinned` | `border-color: color-mix(in srgb, var(--accent) 55%, var(--border))`，CTA 顯示「已釘選」 |
| 已修改 | `.is-modified` | `background: var(--gold-soft)`，`border-color: var(--gold-border)`，標籤「已改」 |
| 封鎖 | `.is-blocked` | `opacity: 0.6`，顯示封鎖原因 |
| 載入中 | `.is-loading` | 圖示區顯示載入指標（原生或 CSS 動畫） |
| 載入失敗 | `.is-load-error` | 邊框 `var(--border-strong)`，「！」佔位符 + 重試 tooltip |

## 4. 六圍版面規格

### 4.1 三層數值分離（每 stat 一行）

現狀：`99＋12 ＝ 111` 混在同一行、同一字級，基礎／裝備／最終難以區分。

改為每 stat 三段，視覺與 ARIA 分離，位置固定不跳動：

| 段 | 內容 | 樣式 | 範例 |
| --- | --- | --- | --- |
| 基礎配點 | 純素質配點 | 大字 `--stat-base-fs`，粗體，`var(--stat-color)` | `99` |
| 裝備加成 | 裝備帶來的加減 | 中小字，`--stat-bonus-color`，前綴 `＋` / `−` | `＋12` |
| 最終數值 | 含加成總值 | 最大字級 `--stat-value-fs`，粗體，`var(--text)`，前綴 `＝` | `＝ 111` |

- 無裝備加成時顯示 `＋0`（`--stat-bonus-none` 淺色），位置固定，避免版面跳動。
- 負加成顯示 `−12`，顏色 `var(--danger)`。
- 連接符 `＋`、`＝` 用 `var(--muted)`，不參與數值對齊。
- `aria-label` 完整讀出三段，例：「力量，基礎 99 點，裝備加成 +12，最終 111」。
- 步進器與輸入框保留；每個按鈕 `min-height: 44px`，`aria-label` 例如「力量 +1／−1」；保留鍵盤 `↑↓` 說明。

### 4.2 雷達圖（不變）

內圈：純配點（`--gold`，`swatch-base`）；外圈：含加成總值（`--accent`，`swatch-total`）；legend 文字與 `aria-label="六圍屬性雷達圖"` 保留。

### 4.3 剩餘點數 pill

保留 `.points-pill`；超過上限套用 `.is-over`（`--gold-soft` 背景、`--gold` 文字）；`#stat-points-summary` 以 `aria-live="polite"` 即時更新「剩餘素質點數：X」。

## 5. 深淺色與斷點摘要

- 全數使用 `tokens.css` 變數，不新增硬編碼顏色。
- `data-theme="light"` / `"dark"` 與 `prefers-color-scheme` 皆須可用；切換主題後元件無錯位或閃爍。
- 占位線條以 `currentColor` 描繪，深色／淺色自動變色。
- 390 / 768 / 1440 三斷點皆需檢查：無橫向捲軸、觸控目標 ≥44px、字級可讀。

## 6. 繁中文案表（新增與調整）

| 位置 | 建議文案（繁中） | 備註 |
| --- | --- | --- |
| 裝備頁標題 | 裝備／精煉／卡片 | 保留 |
| 空欄提示 | （無裝備） | 裝備欄空欄 |
| 選擇裝備 CTA | 選擇裝備 → | 未裝備時 |
| 更換裝備 CTA | 更換 → | 已裝備時 |
| 已修改標籤 | 已改 | `--gold` 底 |
| 釘選標籤 | 已釘選 / 釘選 | `aria-pressed` 隨狀態變更 |
| 封鎖提示 | （雙手武器「X」佔用） | 與 `blockedBy` 一致 |
| 載入失敗提示 | 圖片載入失敗，點選重試 | tooltip |
| 六圍三段 | 基礎配點 / 裝備加成 / 最終數值 | 僅用於設計說明與 `aria-label`，介面上以符號呈現 |
| 無加成 | ＋0 | 淺色，位置固定 |

## 7. 可驗收條件（Checklist；供 QA 與開發對照）

1. [ ] 十個裝備部位皆顯示部位名稱與對應圖示（官方圖示或安全占位），無破碎圖示。
2. [ ] 缺圖與載入失敗皆顯示一致安全占位，並有正確 `alt` / `aria-label` 與重試提示。
3. [ ] 六圍每個屬性分三段呈現基礎／裝備／最終數值，數值不混在同一行；螢幕閱讀器可完整讀出三段（`aria-label`）。
4. [ ] 桌機 1440px / 平板 768px / 手機 390px：無橫向捲軸，卡片不重疊，觸控目標 ≥ 44px。
5. [ ] 深色／淺色皆可用；無硬編碼 `#fff` / `#000` 背景；文字對比 ≥ 4.5:1，UI 元件 ≥ 3:1；切換主題後無閃爍。
6. [ ] 鍵盤 Tab 可逐一聚焦每張部位卡與步進器，`focus-visible` 環可見；`Enter`/`Space` 開啟編輯，`Escape` 關閉。
7. [ ] 換裝後約 130ms 內即時重算並更新六圍三段數值（保留既有計算契約）。
8. [ ] 核心功能回歸：DPS、Buff、技能、塔模擬頁面與既有行為一致；瀏覽器主控台無新增錯誤。
9. [ ] 繁體中文：無簡體字，必要英文皆有中文說明或替代文字。
10. [ ] 既有控制全部保留：匯入、全部勳選／全部取消、續補開關、參數輸入、精煉、插卡、釘選、一鍵配滿裝備。

## 8. 交付、分支與後續

- **交付物**：本規格文件（`spec-studio-gear-six-stats-phase2.md`），不修改既有 HTML/CSS，不發布。
- **分支**：提交於基於 `qa/studio-ux-phase1` (`77ccef8`) 的新整合分支並推送至遠端；可建立 PR 入口（供產品與發布審閱與合併），不合併先前互斥分支。
- **後續**：像素依 §3–§5 實作裝備圖示資料管線（pack.json 優先，缺圖用安全占位）與 UI；守門員依 §7 與 390／768／1440 × 深淺色 × 鍵盤／觸控驗收，並回歸 DPS、Buff、技能、塔模擬；任何視覺變更皆以本規格與 `tokens.css` 為準。
