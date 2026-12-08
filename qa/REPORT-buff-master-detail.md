# Buff master-detail 重做與回歸報告

日期：2026-12-08（Asia/Taipei）<br>
基底：`qa/studio-ux-phase2` (`087641f`)<br>
功能分支：`feat/studio-buff-master-detail`

## 結論

Buff 設定已從清單列內移出，改為固定的 master-detail 流程。桌機清單與檢視器並排；平板／手機以固定底部設定層編輯。選取或修改 Buff 不會插入參數列，也不改變清單列的高度。

## 互動與資料

- 桌機（≥960px）：固定雙欄，左側搜尋、來源／分類／已選篩選和分類清單，右側常駐設定檢視器。
- 平板／手機（≤959px）：設定以底部 sheet 呈現，包含遮罩、上一個／下一個、套用／停用與關閉；關閉後焦點回到原 Buff。
- 清單列與套用狀態分離；每列固定顯示分類、來源、已啟用狀態及參數摘要。
- 已選 tray 固定 44px 高度；切換項目或套用 Buff 不會插入此列。
- 參數輸入即時同步模擬與既有 `ro-idle-studio-dps-settings-v1` localStorage 格式。
- 保留原始 Buff ID、80 項資料、`buffOrder` 引擎順序、來源／分類篩選、DPS 與已選儲存行為。

## 版面與跳動檢查

- 1440px 桌機：選取前後清單列高度 `76.77px → 76.77px`、位置不變；清單高度 `585px → 585px`。
- 390px 手機：sheet 開啟前後清單列位置／高度不變；底部距離 `0px`。
- 768px 平板、1440px 桌機與 1920px 寬桌機皆有對應畫面截圖；深淺色均涵蓋於回歸矩陣。

## 測試結果

| 測試 | 結果 |
| --- | ---: |
| Buff 專項（80 項、雙欄／sheet、篩選、即時保存、重新載入、鍵盤／觸控焦點、無跳動） | 23／23 通過 |
| 原有 Studio UX 回歸（含 Buff、DPS、技能、塔、localStorage） | 63／63 通過 |
| 第二階段回歸（含六圍、裝備、DPS、手機／平板） | 50／50 通過 |
| WebKit iPhone／桌機 smoke | 16／16 通過 |
| Buff 專項 Chromium page／console errors | 0／0 |
| 第二階段 Chromium page／console errors | 0／0 |

## 截圖證據

- `qa/evidence-buff/buff-1440-light-master-detail.png`：1440px 淺色桌機主從雙欄。
- `qa/evidence-buff/buff-1920-dark-master-detail.png`：1920px 深色寬桌機雙欄。
- `qa/evidence-buff/buff-390-light-sheet.png`：390px 淺色手機底部設定層。
- `qa/evidence-buff/buff-768-dark-sheet.png`：768px 深色平板底部設定層。
- `qa/evidence-buff/results.json`：Buff 專項逐條結果。
- `qa/evidence-buff-webkit/`：iPhone WebKit 與桌面 WebKit 截圖及結果。

## 尚未驗證

- iOS／Android 真機操作；本次使用 Chromium 觸控與 WebKit iPhone 13 模擬。
- Firefox。未部署正式站。
