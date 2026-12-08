# Buff master-detail 重做 — QA 報告

- 分支：`qa/studio-ux-buff-master-detail`（HEAD `63b2e13`，基底 `qa/studio-ux-phase2` @ `087641f`）
- PR 入口：https://github.com/mark09012003/ro-idle-mvp-config-generator/compare/qa/studio-ux-phase2...qa/studio-ux-buff-master-detail?expand=1
- 範圍：`studio-9k4m2x/index.html`、`popup.css`、`popup.js` 的「角色 Buff」頁；未動引擎、資料與其他頁面
- 狀態：**可審查，未發布正式站**；無阻擋問題
- 日期：2026-12-08

## 1. 為什麼重做

客戶回饋「變動都小小的、角色 Buff 還是很難用；點了之後忽然跳一整列輸入，有割裂感」。原本的行為是：

| 情境 | 改版前 | 改版後 |
| --- | --- | --- |
| 勾選／點選 Buff | 直接在清單列內插入 `fieldset`（等級、秒數、施法者、歌舞素質），列高從 46px 變成 150–220px | 清單列固定 46px；參數移到右側常駐檢視器（手機為底部面板） |
| 清單寬度 | 勾選列被 `:has(:checked)` 拉成整列寬，2～3 欄排版被打斷 | 選取只加 1px 外框與底色，欄位與列高不變 |
| 已選 tray | 空的時候 `hidden`，第一次選取時突然出現 52px，把清單往下推 | tray 常駐保留 52px，只更新文字與底色 |
| 參數 | 只有已勾選才看得到，且散落在清單中 | 選取即可先調參數；「套用此 Buff／停用此 Buff」明確認可 |
| 快速切換 | 要回清單找下一列 | 「上一個／下一個」、方向鍵移動焦點、Enter 選取 |
| 手機 | 每列展開造成長頁與斷裂感 | 底部 sheet，關閉後焦點回到原列 |

## 2. 實作摘要

- **桌機 ≥960px**：`.buff-workspace` 固定雙欄（左：搜尋／來源／分類／清單；右：`position: sticky` 的 Buff 設定檢視器），未選取時顯示常駐空狀態，避免第一次點選才長出右欄。
- **手機 <960px**：同一份檢視器改成 `position: fixed` 底部 sheet（`max-height: 84vh`、backdrop、`env(safe-area-inset-bottom)`）；`Escape`、關閉鈕、點 backdrop 都能關閉，關閉後 `focus()` 回到觸發的 Buff 列。
- **清單列**：`div.effect-row.buff-row` 內含「選取按鈕（名稱＋參數摘要）」與獨立「啟用開關」。參數 `fieldset` 不再放進列內，而是由 JS 保存在列上、選取時掛載到檢視器；因此列表 DOM 高度與欄位數固定。
- **狀態**：`已啟用`（綠色 pill）、`來源：自放／隊友放`、分類、參數摘要（`Lv 5 · 常駐 · DEX 90`）、群組已選數量、tab badge、tray。
- **契約不變**：
  - localStorage key 仍為 `ro-idle-studio-dps-settings-v1`，`extraBuffs` 仍是 `[{id, params:{level,seconds,casterCount,...}}]`（值為字串）。
  - 80 項 Buff、5 分類、`data-effect`、`data-buff-order`、`readEffects()` 依原始順序排序皆保留。
  - DPS 參數讀取、篩選 ID、`data-buff-src`／`data-buff-cat`／`data-buff-view` 行為不變。
- **鍵盤**：列為 `<button>`，`ArrowUp/Down` 在可見列間移動焦點，`Enter/Space` 選取；手機 sheet 支援 `Escape` 並返還焦點。
- **深淺色**：沿用既有 CSS 變數；sheet、backdrop、pill、summary 都以 `color-mix()` 與主題變數計算。

## 3. 自動化結果（Chromium 1440／768／390／1920、WebKit iPhone 13）

| 套件 | 結果 | 內容 |
| --- | --- | --- |
| `buff-redesign.mjs` | **54/54 PASS** | 0 layout shift、master-detail 幾何、參數即時保存、localStorage 契約、上一個／下一個、方向鍵＋Enter、篩選、歌舞素質、分類收合、狀態列回歸、390／768／1440／1920、深淺色、WebKit 底部 sheet 與焦點返還 |
| `audit.mjs`（全流程回歸） | **71/71 PASS** | 配點、技能、裝備、Buff、DPS、塔、持久化、平板／手機／1920、深淺色；頁面與 console error 皆 0 |
| `phase2.mjs`（第二階段回歸） | **50/50 PASS** | 十部位圖示、六圍三段、換裝 130ms、390／768 深淺色、鍵盤／觸控、DPS／Buff／技能／塔 |
| `webkit-smoke.mjs` | **17/17 PASS** | iPhone 13 WebKit：sheet 開啟／關閉、焦點返還、深色、桌面 Safari 無 overflow／error |

### Layout shift 量測（1440×900，80 項全開）

| 動作 | `#extra-buffs` 高度 | 前 10 列 top/height | 文件 scrollY | tray 高度 |
| --- | --- | --- | --- | --- |
| 基準 | 2354.3px | 736/786/834…，46–47px | 0 | 52px |
| 選取第 4 項 | 2354.3px | 完全相同 | 0 | 52px |
| 啟用該 Buff | 2354.3px | 完全相同 | 0 | 52px |
| 切換到下一個 | 2354.3px | 完全相同 | 0 | 52px |

測試同時斷言 `#extra-buffs fieldset` 數量為 0，確認不再於清單插入參數列。

### 保存契約實測

```json
// ro-idle-studio-dps-settings-v1
{"extraBuffs":[{"id":"LK_TENSIONRELAX","params":{"level":"1","seconds":"45"}}]}
```

重新載入後：勾選數 1、`is-enabled` 樣式還原、tray 計數 1、檢視器秒數仍為 45、列摘要顯示「45 秒」。

## 4. 截圖證據

- `evidence-buff-redesign/01-1440-light-buff-master-detail.png`：1440 淺色雙欄＋已啟用 Buff
- `evidence-buff-redesign/02-1440-dark-buff-master-detail.png`：1440 深色
- `evidence-buff-redesign/03-768-sheet.png`：768 底部 sheet（已套用）
- `evidence-buff-redesign/04-390-sheet.png`：390 底部 sheet（含歌舞／下一項操作）
- `evidence-buff-redesign/05-390-list.png`：390 清單、常駐 tray、固定列高
- `evidence-buff-redesign/06-1920-light-buff-master-detail.png`：1920 三欄清單＋512px 檢視器
- `evidence-buff-webkit/02-iphone13-buffs.png`、`03-iphone13-dark-buffs.png`：iPhone 13 WebKit
- 其餘回歸截圖與 `results.json`：`evidence-buff-regression/`、`evidence-buff-phase2/`、`evidence-buff-webkit/`

## 5. 已知風險與未驗證

1. **DPS 數值等價**：本輪確認 Buff 可送入引擎且 DPS 非 0（實測 22.56），第二階段 DPS 回歸也通過；但沒有用同一份角色存檔比對「改版前後」的每一位小數，建議 staging 以真實角色跑一次數字對照。
2. **真實裝置**：只跑 Chromium 與 Playwright WebKit（iPhone 13 模擬）；未跑實機 iOS／Android 與 Firefox。`env(safe-area-inset-bottom)` 在模擬器為 0，實機瀏海／手勢列需目視一次。
3. **焦點陷阱**：手機 sheet 支援 Escape、關閉後返還焦點，但没有完整 Tab 焦點圈選（focus trap）；背景仍可用 Tab 抵達。列為 Minor，可下一輪補。
4. **寬度下限**：完整套件實測 390／768／1440／1920；另以 320、959、960、1024 做 overflow／sheet 邊界煙測（皆無水平溢出、無 page error），320px 未跑完整互動。
5. **參數即時保存**：沿用既有 debounce；輸入後約 0.5–0.8 秒寫入 localStorage。若在輸入後立刻關閉瀏覽器，最後一筆可能未落地（既有行為，非本輪回歸）。

## 6. 放行建議

- 以 QA 分支送審，**不發布正式站**。
- 無阻擋（Blocker／Critical）問題；Major 無。
- 建議合併前：在 staging 用真實角色存檔跑一次 DPS 數字對照，並在實機 iPhone 檢查 sheet 底部安全區。
- 回滾：本輪只動 `studio-9k4m2x` 三個前端檔與 QA 檔，revert 該 merge commit 即可回到 `qa/studio-ux-phase2` 行為。
