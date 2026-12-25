# PQ小助手（RO-idle-account-vault）開發守則

## playpq.com API 與權限
- 所有送往 `https://playpq.com` 的 `POST` 請求必須包含 Header：`"x-ro-client": "1"`。
- API 錯誤格式為 `{ error: { code, message } }`；顯示錯誤訊息或 toast 前必須先拆封 `data?.error?.message`，避免出現 `[object Object]`。
- `sidepanel.html` 與 `tools/tools.html` 的 CSP 必須保留 `connect-src 'self' https://playpq.com;`，避免從其他分頁操作時發生 `Failed to fetch`。

## Sidepanel 與注入腳本規範
- `sidepanel.js` 的 `el()` 會對屬性呼叫 `setAttribute(key, value)`；設定布林屬性（如 `disabled`）時**禁止**傳入 `disabled: false`，請改用 `...(cond ? { disabled: "" } : {})`。
- 傳給 `chrome.scripting.executeScript({ func })` 的函式會被序列化至目標分頁執行，**禁止**引用外層作用域變數或 helper（所有 helper 需內嵌於該函式內）。
- 偵測目前角色與切換角色時，必須同時相容：
  - 選角畫面：`ul[aria-label="角色列表"]`（偵測到時使用中角色回傳 `""`）
  - 經典 XP 介面：`.xp-title .caption`
  - 新版 UI2 桌面版：`.ui2-avatar [aria-label]`
  - 新版 UI2 窄版：`.ui2-mstatus button[aria-label="打開完整狀態"] b`（只取 direct text nodes 排除轉生徽章）與 `button[aria-label="說明"]` → `回到角色選擇`

## UI/UX 偏好（360px 側邊欄）
- 以 `360x780` 窄版為主，必須維持水平溢出 `overflowX = 0px`。
- 優先使用緊湊單行／精簡區塊，避免單一區塊佔據過大高度，也避免大量 chip 堆疊難以閱讀。
- 掛機技能選擇器預設篩選為「已學主動」，避免預設列出全部技能造成混淆；怪物控制與掉落物管理支援單一地圖覆寫（`mapOverrides`）。
