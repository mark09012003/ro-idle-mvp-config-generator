# Studio 第三階段：篩選、Buff 詳情與裝備插卡重構

- 測試分支：`qa/studio-ux-phase2`（最終 `e5ebc77`，已推送）
- 測試基準：`1d9281d`（`fix(studio): sync buff detail and dark contrast`）；已合併遠端 `b773343` 的 Buff 篩選／導覽提交
- 測試時間：2026-12-08 23:30–2026-12-09 00:40（Asia/Taipei）
- 測試者：守門員（遊戲網站 QA 與相容性工程師）
- 環境：Windows 11、Google Chrome 158.0.8127.108、Playwright 1.65.2、Node.js 24.14.0、Chromium headless、WebKit smoke

## 結論

**本輪 88／88 新檢查通過，既有回歸 63／63、50／50、13／13 全部通過，0 個 JS／page error；建議在 staging 驗收後放行，尚未發布正式站。**

遠端既有的 `b773343` Buff 篩選／導覽實作已合併；最終保留較緊湊、符合規格的三組短標籤版本，並吸收其「停用後即時保存」行為。

## 本輪變更

1. **篩選區重構**：三排大小不一的膠囊改為三組有標籤的緊湊 segmented controls（來源：全部／自放／隊友；類型：全部／技能／屬性／藥水／歌舞／聖音；顯示：全部／已選）。桌機最寬兩列、手機每組一列並維持 44px 觸控高度，選中狀態使用 `accent-soft`＋`text`＋內描邊，深淺色對比皆 ≥ 4.5:1。
2. **Buff 詳情卡**：參數集中在單一連續表單卡，兩個欄位間距 10px；套用、停用、關閉集中於卡片底部 sticky action bar。移除啟用勾選框與「上一個 Buff／下一個 Buff」按鈕及位置提示，使用者只從左側清單選 Buff；手機關閉 sheet 後回到清單並還原焦點。
3. **裝備頁重構**：左右部位欄環繞中央原創剪影與角色摘要（不使用未授權素材），下方集中顯示 STR／AGI／VIT／INT／DEX／LUK 與 ATK／MATK／HIT／CRIT／DEF／MDEF／FLEE／ASPD。每列保留小圖、名稱、更換，並新增直接「卸下」。手機為中央摘要 → 左側部位 → 右側部位 → 能力表的單欄順序。
4. **部位內插卡**：每個插槽清楚顯示「空插槽／已插卡」，點「插入卡片／更換卡片」在該插槽內展開相容卡片清單，附搜尋、效果摘要、一鍵移除；選卡後留在同一部位並即時更新能力與 DPS，不再使用下拉選單或長清單。
5. **連帶修正**：對多部位頭飾變更插卡時，舊邏輯會誤卸下其他頭部裝備；已改為只在實際更換裝備本體時執行部位衝突清理。

## 驗證結果

| 項目 | 結果 |
| --- | --- |
| `studio-refine.mjs`（本輪 88 項） | **88／88 通過**，0 JS／page error |
| `audit.mjs`（既有 63 項） | **63／63 通過** |
| `phase2.mjs`（既有 50 項） | **50／50 通過** |
| `webkit-smoke.mjs`（既有 13 項） | **13／13 通過** |
| 390 手機 淺／深 | 無橫向溢出；篩選每組 44px；sheet 全寬、關閉回清單 |
| 768 平板 | 中央摘要 + 左右兩欄部位；能力表 14 項；底部編輯 sheet |
| 1440 桌機 淺／深 | 三欄裝備、segmented 對比 13.63:1／11.57:1；表單卡與 action bar 正常 |
| 1920 寬螢幕 | 左欄 → 中央 → 右欄同列，無溢出 |
| 鍵盤／觸控 | Buff 列可聚焦並以 Enter 選取；手機 tap 開關 sheet；裝備列 Enter／Space 開編輯 |
| 插卡 | 50 張相容卡片、搜尋 ATK 縮至 3 張；插入／更換／移除皆留在同部位；preview 164ms 內更新 |
| 資料契約 | `extraBuffs[].id/params.seconds` 與 reload 後 45 秒保留；`equipOverrides[slot].cards` 寫入正確 |
| DPS | Buff 啟用與插卡後皆回傳非 0 數值 |

## 本輪發現與修正

| ID | 嚴重度 | 問題 | 處置 |
| --- | --- | --- | --- |
| R1 | Major | 對多部位頭飾插卡時，`setSlotOverride` 會重跑頭部衝突清理，誤將其他頭部裝備卸下 | 已修正：只在裝備本體變更時清理衝突；回歸檢查確認插卡後其他頭部裝備不動 |
| R2 | Minor | 裝備列名稱過長時可能換行造成列高位移 | 已改為單行省略並保留完整 title；插卡前後 10 列幾何一致 |

## 仍待確認／不阻擋

- 尚未以真實 iPhone Safari／Android Chrome 實機手動測試；目前為 Playwright WebKit 與 Chromium 模擬。
- 尚未執行 NVDA／VoiceOver 螢幕閱讀器；僅驗證鍵盤焦點、aria-pressed、aria-label 與 sheet 焦點還原。
- Firefox 未納入本輪矩陣。
- 裝備變更的跨重載保存仍沿用既有草稿／儲存配點流程，本輪未改變其契約；插卡後若直接重載且不還原草稿，不會自動回到該插卡狀態。

## 證據位置

`qa/evidence-gear-refine/studio/`

- `01-1440-light-buff-detail.png`、`02-1440-light-buff-filters.png`、`03-1440-dark-buff-detail.png`
- `04-390-light-buff-sheet.png`、`06-390-dark-buff-sheet.png`
- `05-390-light-gear.png`、`07-390-dark-gear.png`
- `08-768-gear.png`、`09-1920-gear.png`
- `10-1440-card-inline.png`
- `results.json`：88 項逐項結果

既有回歸證據：`qa/evidence/`、`qa/evidence-phase2/`、`qa/evidence-webkit/`（已用本輪版本重新產生）。

## 放行建議

1. 先部署到 staging，依序驗收：篩選三組 → Buff 詳情表單卡／底部 action bar → 裝備左右欄與能力表 → 部位內插卡 → DPS／Buff 回歸。
2. 正式發布前補一輪真實 iPhone Safari 與 Android Chrome 手動點擊，以及一次螢幕閱讀器抽查。
3. 本分支已推送遠端但未發布正式站；待客戶確認視覺後再合併至 `main`。
