# Studio UX 第一階段：QA 報告

日期：2026-12-08（Asia/Taipei）
分支：`qa/studio-ux-phase1`
基準：`main` `ea2cec115a8d7c92251f99f6a3e1d373a86be805`
提交：分支 HEAD（`feat(studio): phase 1 UX for stat allocation, gear swap, and buff library`）

## 結論

**可合併的第一階段，無阻擋問題。** 三個痛點都有可操作改版與實跑證據；建議先上 staging 或預覽站，再做一次真機 iPhone／Android 與正式資料的煙霧測試，即可安排正式發布。

## 變更摘要

### 1. 配點
- 步進鍵由 34×31px 放大到 42–44px，手機為 44px；數值輸入同步放大。
- 新增按住 `+10／+1／−1／−10` 連續調整（380ms 後每 95ms 一步），並保留單擊與鍵盤操作。
- 新增「已用／可用」進度條；超額時轉紅。
- 每個步進鍵補上 `aria-label`（例：`STR 增加 10 點`），輸入框支援 Enter 套用。
- 直接輸入超額數值仍會被夾到可負擔上限（0 轉／Base 1／48 點時輸入 99 → 20）。

### 2. 裝備更換
- 每個部位卡新增「更換 →／選擇裝備 →」CTA，讓可點擊範圍與目的更明確。
- 編輯器標題下方新增「目前：+精煉 裝備 · 卡片（自訂）」，換裝前後都看得到現況。
- 手機／平板（≤959px）改為底部彈出層：固定定位、背景遮罩、關閉鍵、Esc／遮罩關閉、鎖定背景捲動；桌機維持右側 sticky 編輯器。
- 切換分頁會自動關閉彈出層，避免遮罩殘留。

### 3. Buff 頁面
- 80 項連續清單改為 5 個可折疊分類：技能、屬性附加、藥水・料理、歌舞、聖音；每個分類顯示總數與已選數。
- 新增「已選 Buff」tray（數量、前 6 項名稱、全部取消）。
- 新增「只看已選」、展開全部／收合全部；手機預設只開第一個分類，桌面全開。
- 搜尋、來源、分類、只看已選會即時隱藏空分類並自動展開有結果的分類。
- 視覺分組不改變送入模擬引擎的 Buff 順序：每列保留原始 `buffOrder`，讀取時排序回原順序。

### 4. WebKit 相容修正
- 390px WebKit 出現 3px 頁面橫向溢出，來源是 topbar 品牌文字不縮；已限制品牌區寬度並允許 CJK 換行。
- 數值輸入隱藏 WebKit 上下箭頭，降低手機視覺噪音。

## 測試結果

| 執行 | 環境 | 結果 |
| --- | --- | --- |
| Chromium 自動化 | 1440 淺色／深色、1920 淺色、768 系統深色、390 淺色／深色 | **62／62 通過**，page error 0、console error 0 |
| Edge 自動化 | 同 Chromium 矩陣 | **62／62 通過**，page error 0、console error 0 |
| WebKit 自動化 | iPhone 13 390、桌面 1440 | **12／12 通過**，page error 0 |

明細：`qa/evidence/results.json`、`qa/evidence/results-edge.json`、`qa/evidence-webkit/results.json`。

### 關鍵證據截圖

| 畫面 | 檔案 |
| --- | --- |
| 桌機淺色 Buff 分類 | `qa/evidence/04-desktop-light-buffs.png` |
| 桌機深色配點 | `qa/evidence/06-desktop-dark-build.png` |
| 手機淺色配點 | `qa/evidence/09-mobile-light-build.png` |
| 手機裝備底部彈出層 | `qa/evidence/11-mobile-light-gear-editor.png` |
| 手機淺色 Buff | `qa/evidence/12-mobile-light-buffs.png` |
| 手機深色 Buff | `qa/evidence/13-mobile-dark-buffs.png` |
| 平板深色 | `qa/evidence/14-tablet-dark-build.png` |
| 平板裝備彈出層 | `qa/evidence/15-tablet-dark-gear-editor.png` |
| 1920 Buff 三欄 | `qa/evidence/17-desktop1920-light-buffs.png` |
| iPhone 13 WebKit 配點 | `qa/evidence-webkit/01-iphone13-build.png` |
| iPhone 13 WebKit Buff | `qa/evidence-webkit/02-iphone13-buffs.png` |
| iPhone 13 WebKit 深色 | `qa/evidence-webkit/03-iphone13-dark-buffs.png` |
| Safari 桌面 Buff | `qa/evidence-webkit/04-desktop-safari-buffs.png` |

## 基線缺陷與處理

| # | 基線現象 | 影響 | 處理 | 驗證 |
| --- | --- | --- | --- | --- |
| 1 | Buff 80 項是一張連續核取清單，只能靠搜尋與 pill 找 | 手機要滑很久、難以掃描 | 5 分類折疊＋計數＋已選 tray＋只看已選 | C1–C8 |
| 2 | 手機配點步進鍵 34×31px | 手指誤觸、連續配點慢 | 44px、長按連加、進度條 | A1–A8 |
| 3 | 手機裝備編輯器接在長列表下方 | 點完部位還要再找編輯器 | 底部彈出層＋遮罩＋關閉鍵 | B5–B7 |
| 4 | 部位卡只有「點擊選擇裝備」小字 | 不清楚可以更換 | 「更換 →」CTA＋目前裝備摘要 | B2–B4 |
| 5 | 390px WebKit 橫向溢出 3px | 手機可左右晃動 | topbar 品牌區收縮與換行 | D6 |

## 缺陷重現卡（基線，均已修復）

**BUG-01｜Buff 清單過長、難以掃描（Major）**
- 環境：`main` `ea2cec1`；Chromium 1440×900／390×844；淺色與深色。
- 前置：載入預設自訂騎士領主，進入「角色 Buff」。
- 重現：不輸入搜尋、不選 pill，向下瀏覽手動 Buff。
- 預期：可依類型快速掃描與定位。
- 實際：80 項排成單一連續核取清單，分類只存在於 pill，手機需長距離捲動。
- 證據：基線截圖與 `qa/evidence/04-desktop-light-buffs.png`（修復後對照）；狀態：已修復，C1–C8 通過。

**BUG-02｜手機配點步進鍵過小（Major）**
- 環境：`main` `ea2cec1`；Chromium 390×844（觸控模擬）。
- 前置：進入「角色配點」。
- 重現：量測 STR／AGI 等列的 `−10／−1／+1／+10` 與數值輸入。
- 預期：主要配點控制至少 44px 高。
- 實際：步進鍵 34×31px、輸入 31px 高，連續配點容易誤觸。
- 證據：基線量測；狀態：已修復，A1–A8 通過。

**BUG-03｜手機裝備編輯器距離點擊位置過遠（Major）**
- 環境：`main` `ea2cec1`；Chromium 390×844。
- 前置：進入「裝備／卡片」，畫面在部位卡區域。
- 重現：點擊上方部位卡。
- 預期：編輯器立即可見且可快速關閉。
- 實際：編輯器接在 10 部位卡與套裝面板之後，需再往下找。
- 證據：基線操作錄影紀錄；狀態：已修復，B5–B7 通過。

**BUG-04｜部位卡更換目的不明顯（Minor）**
- 環境：`main` `ea2cec1`；Chromium 1440／390。
- 前置：進入裝備分頁。
- 重現：觀察空部位卡。
- 預期：能一眼看出可更換裝備。
- 實際：只有「點擊選擇裝備」小字，沒有主要動作提示。
- 證據：基線截圖；狀態：已修復，B2–B4 通過。

**BUG-05｜WebKit 390px 橫向溢出（Minor）**
- 環境：`main` `ea2cec1`；WebKit／iPhone 13 模擬；390×844。
- 前置：載入 Studio 首頁。
- 重現：讀取 `documentElement.scrollWidth` 並觀察左右拖動。
- 預期：`scrollWidth <= clientWidth`。
- 實際：`scrollWidth 393 > clientWidth 390`，topbar 品牌文字不縮。
- 證據：`qa/evidence-webkit/` 前後對照；狀態：已修復，D6／WebKit 12 項通過。

## 回歸抽樣

- 技能：30 個節點渲染；加點後摘要由 9/127 更新為 10/127（實際數字依職業）。
- DPS：木樁 `999999` 立即試算成功，回傳非 0 DPS。
- 終結塔：分頁內容正常渲染，無 JS 錯誤。
- 主題：切換後 `data-theme=dark`；本文對比 15.54:1、muted 8.77:1。
- 草稿：重新載入後出現「還原暫存」，套用後 AGI 11 回復。
- Buff 保存：勾選後重新載入，勾選數與 tray 都還原。
- 裝備：實點第一件頭飾後，部位卡與「目前」摘要同步更新。

## 風險與未驗證

1. **真機 Safari／iOS 尚未實測**：WebKit 桌面引擎的 iPhone 13 模擬通過，但仍建議用一台真機確認安全區域（`env(safe-area-inset-bottom)`）與 100vh 行為。
2. **Android 實機未測**：Chromium 390 模擬通過，未測實機鍵盤、觸控長按與系統字體放大。
3. **Firefox 未測**：新樣式使用 `:has()`、`color-mix()`、container query；現代 Chromium／WebKit 通過，Firefox 需另跑。
4. **匯入／匯出、分享連結、大型角色資料**未在本次自動化涵蓋；僅確認既有 localStorage 與草稿流程。
5. **終結塔 IndexedDB 歷史**只做分頁 smoke；未跑完整 10 場歷史保存與比較。
6. **DPS 數值**會因亂數種子變動（實測 15–25），本次只驗證「有結果且非 0」，未做數值回歸基準。
7. 無障礙只驗證焦點樣式、aria-label、44px 觸控目標；未做螢幕閱讀器完整朗讀。

## 放行建議

- 合併 `qa/studio-ux-phase1` 到 staging／預覽分支。
- 在 staging 以真實角色資料跑一次：配點 → 換裝 → Buff → DPS → 終結塔。
- 通過後再合併 `main`；正式發布前補一台 iPhone Safari 與一台 Android Chrome 真機截圖。
- 若時程只能先上一個階段，本分支已涵蓋配點、換裝、Buff 三個痛點，可作為第一階段。
