(() => {
  "use strict";

  // The first match determines both the group and the order within it.
  const sections = [
    ["常用", [/^通用商店$/, /^城鎮商店/]],
    ["道具與補給", [/^道具商人/, /魔法道具/, /道具|藥水|卷軸|新手/]],
    ["彈藥與投擲", [/箭矢|彈藥/, /墓地商人|毒刃|投擲/]],
    ["武器", [/^武器商人/, /單手武器/, /雙手武器/, /武器|法杖|Axe Dealer|書商/i]],
    ["防具與飾品", [/防具/, /口罩|修女|金先生的商店/, /珠寶|飾品/]],
    ["精煉與製作", [/精煉|忽克連/, /頭飾製作/, /鍊金|煉金|鍛造/, /鐵匠|礦工|金屬|材料/]],
    ["食材與料理", [/牛奶/, /水果/, /蔬菜/, /肉販/, /果汁|料理/]],
    ["寵物與坐騎", [/寵物/, /飼養員|騎乘|獵鷹/]],
    ["角色服務", [/重置/, /健身房|教練/]],
    ["兌換與抽獎", [/換裝備|Kachua/i, /轉蛋|抽獎|（斐揚）/]],
    ["禮品與雜貨", [/花少女|花婦人/, /禮品|紀念品/, /娃娃|玩具/, /收購/]],
    ["其他商店", []],
    ["其他 NPC", []],
  ];

  const PORTAL_HINTS = {
    "通用商店": "藥水、翅膀與日常補給",
    "城鎮商店": "依分類瀏覽本城各店家",
    "NPC 服務": "精煉、製作、租借與角色服務",
  };

  const sortNames = new Intl.Collator("zh-Hant", { numeric: true, sensitivity: "base" });

  function isWideShopViewport(containerWidth, viewportHeight = 900) {
    return Number(containerWidth) >= 720 && Number(viewportHeight) > 560;
  }

  function shouldAutoEnterStore({ wide, browsing, original }) {
    if (original) return false;
    return Boolean(wide || !browsing);
  }

  function displayMerchantLabel(label) {
    return label === "通用商店" ? "通用商人" : String(label || "");
  }

  function filterMerchantEntries(entries, query) {
    const q = String(query || "").trim().toLowerCase();
    if (!q) return Array.isArray(entries) ? entries : [];
    return (Array.isArray(entries) ? entries : []).filter(entry => {
      const raw = String(entry?.label || "").toLowerCase();
      const disp = displayMerchantLabel(entry?.label).toLowerCase();
      const cat = String(entry?.category || "").toLowerCase();
      return raw.includes(q) || disp.includes(q) || cat.includes(q);
    });
  }

  function groupMerchants(entries) {
    const groups = new Map(sections.map(([label]) => [label, []]));
    for (const entry of entries) {
      let category = entry.category === "NPC 服務" ? "其他 NPC" : "其他商店";
      let rank = 0;
      for (const [label, rules] of sections) {
        const index = rules.findIndex(rule => rule.test(entry.label));
        if (index < 0) continue;
        category = label;
        rank = index;
        break;
      }
      groups.get(category).push({ entry, rank });
    }
    return [...groups].filter(([, rows]) => rows.length).map(([label, rows]) => [
      label, rows.sort((a, b) => a.rank - b.rank || sortNames.compare(a.entry.label, b.entry.label)).map(row => row.entry),
    ]);
  }

  function parseShopHeaderText(rawText) {
    const s = String(rawText || "");
    const zenyMatch = s.match(/持有\s*Zeny\s*[：:]\s*([\d,]+)/i);
    const discountMatch = s.match(/低價買進\s*[-−–]?\s*(\d+(?:\.\d+)?)\s*%/);
    const overchargeMatch = s.match(/高價賣出\s*\+?\s*(\d+(?:\.\d+)?)\s*%/);
    const weightMatch = s.match(/負重\s*[：:]\s*([\d,.]+)\s*\/\s*([\d,.]+)\s*[（(]\s*(\d+(?:\.\d+)?)\s*%\s*[）)]/);
    const zenyText = zenyMatch ? zenyMatch[1] : "";
    const zeny = zenyText ? Number(zenyText.replace(/,/g, "")) : null;
    const weightText = weightMatch ? weightMatch[1] : "";
    const weightMaxText = weightMatch ? weightMatch[2] : "";
    const weight = weightText ? Number(weightText.replace(/,/g, "")) : null;
    const weightMax = weightMaxText ? Number(weightMaxText.replace(/,/g, "")) : null;
    return {
      zenyText,
      zeny: Number.isFinite(zeny) ? zeny : null,
      discount: discountMatch ? Number(discountMatch[1]) : 0,
      overcharge: overchargeMatch ? Number(overchargeMatch[1]) : 0,
      weightText,
      weightMaxText,
      weight: Number.isFinite(weight) ? weight : null,
      weightMax: Number.isFinite(weightMax) ? weightMax : null,
      weightPercent: weightMatch ? Number(weightMatch[3]) : null,
    };
  }

  function parseMaxBuy50(rawText) {
    const m = String(rawText || "").match(/50%\s*內還能買\s*([\d,]+)\s*個/);
    if (!m) return null;
    const n = Number(m[1].replace(/,/g, ""));
    return Number.isFinite(n) ? Math.max(0, Math.floor(n)) : null;
  }

  function parseItemWeight(rawText) {
    const m = String(rawText || "").match(/每個重\s*([\d,.]+)/);
    if (!m) return null;
    const w = Number(m[1].replace(/,/g, ""));
    return Number.isFinite(w) && w >= 0 ? w : null;
  }

  function parseShopUnitPrice(rawText) {
    const s = String(rawText || "");
    const beforeZeny = s.match(/單價[\s\S]*?([\d,]+)\s*Zeny/i);
    if (beforeZeny) {
      const n = Number(beforeZeny[1].replace(/,/g, ""));
      if (Number.isFinite(n) && n > 0) return n;
    }
    const nums = s.match(/[\d,]+/g);
    if (!nums || !nums.length) return null;
    const last = Number(nums[nums.length - 1].replace(/,/g, ""));
    return Number.isFinite(last) && last > 0 ? last : null;
  }

  function computeMaxBuyByWeight({ weight, weightMax, eachWeight, zeny = null, unitPrice = null, maxQty = 30000, reserveZeny = 0 }) {
    if (!Number.isFinite(weight) || !Number.isFinite(weightMax) || !Number.isFinite(eachWeight) || eachWeight < 0) {
      return null;
    }
    const cap = Math.max(1, Math.floor(Number(maxQty) || 30000));
    const curUnits = Math.round(weight * 10);
    const maxUnits = Math.round(weightMax * 10);
    const eachUnits = Math.round(eachWeight * 10);
    const freeUnits = Math.max(0, maxUnits - curUnits);
    const byWeight = eachUnits > 0 ? Math.floor(freeUnits / eachUnits) : cap;
    const spendable = Number.isFinite(zeny) ? Math.max(0, Math.floor(zeny) - Math.max(0, Math.floor(reserveZeny || 0))) : null;
    const byZeny = (spendable !== null && Number.isFinite(unitPrice) && unitPrice > 0)
      ? Math.floor(spendable / unitPrice)
      : cap;
    const qty = Math.max(0, Math.min(cap, byWeight, byZeny));
    return { qty, byWeight, byZeny, freeUnits, eachUnits };
  }

  function diffAddedInventoryItems(beforeInv, afterInv, itemId, maxTotalQty = Infinity) {
    const targetId = Number(itemId);
    const beforeByUid = new Map();
    for (const st of (Array.isArray(beforeInv) ? beforeInv : [])) {
      if (!st || Number(st.itemId) !== targetId || st.uid == null) continue;
      beforeByUid.set(Number(st.uid), Math.floor(Number(st.qty) || 0));
    }
    const items = [];
    let totalQty = 0;
    const limit = Number.isFinite(maxTotalQty) ? Math.max(0, Math.floor(maxTotalQty)) : Infinity;
    for (const st of (Array.isArray(afterInv) ? afterInv : [])) {
      if (!st || Number(st.itemId) !== targetId || st.uid == null) continue;
      const uid = Number(st.uid);
      const afterQty = Math.floor(Number(st.qty) || 0);
      const prevQty = beforeByUid.get(uid) || 0;
      const delta = afterQty - prevQty;
      if (delta <= 0) continue;
      const take = Math.min(delta, limit - totalQty);
      if (take <= 0) break;
      items.push({ uid, qty: take });
      totalQty += take;
      if (totalQty >= limit) break;
    }
    return { items, totalQty };
  }

  function extractItemMetaFromText(nameText, idText) {
    const idMatch = String(idText || nameText || "").match(/#\s*(\d+)/);
    const itemId = idMatch ? Number(idMatch[1]) : null;
    let itemName = String(nameText || "")
      .replace(/#\s*\d+/g, "")
      .replace(/[（(][^）)]*(?:Lv|職業|等級)[^）)]*[）)]/g, "")
      .replace(/\s+/g, " ")
      .trim();
    return {
      itemId: Number.isFinite(itemId) && itemId > 0 ? itemId : null,
      itemName,
    };
  }

  const exported = {
    isWideShopViewport,
    shouldAutoEnterStore,
    displayMerchantLabel,
    filterMerchantEntries,
    groupMerchants,
    parseShopHeaderText,
    parseMaxBuy50,
    parseItemWeight,
    parseShopUnitPrice,
    computeMaxBuyByWeight,
    diffAddedInventoryItems,
    extractItemMetaFromText,
  };
  if (typeof module === "object" && module.exports) {
    module.exports = exported;
  }
  if (typeof document === "undefined" || typeof window === "undefined") return;

  // DOM marker is shared across the extension and Tampermonkey isolated worlds.
  const page = document.documentElement;
  if (page.hasAttribute("data-pq-shop-mounted")) return;
  page.setAttribute("data-pq-shop-mounted", "1");

  const mounts = new Map();
  let pendingEnterGeneralAt = 0;
  const text = node => (node?.textContent || "").trim();
  const title = node => text(node.querySelector(":scope > legend")).replace(/^[▶▼]\s*/, "");
  const groupSel = '[aria-label="選擇商店"]';
  const fields = root => [...root.querySelectorAll(":scope > fieldset.xp-group:not(.pq-store)")];
  const make = (tag, label, cls) => {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (label) node.textContent = label;
    return node;
  };
  function button(label, action, cls = "") {
    const node = make("button", label, cls);
    node.type = "button";
    node.addEventListener("click", action);
    return node;
  }

  // Only use the game's own store selectors. Never clone product or purchase controls.
  function describe(root, kind) {
    const panels = fields(root);
    const town = kind === "town" ? root : panels.find(p => /^城鎮商店(?:：|$)/.test(title(p)));
    const selector = town?.querySelector(groupSel);
    const stores = [...(selector?.querySelectorAll("button[aria-pressed]") || [])];
    const entries = [];
    const add = (category, label, panel, tab = null) => {
      if (label) entries.push({ category, label, panel, tab, key: category + ":" + label + ":" + entries.length });
    };
    if (kind === "square") {
      const nav = root.parentElement.previousElementSibling;
      for (const tab of nav.querySelectorAll("button")) {
        const name = text(tab);
        add("市集", name, root, name === "通用商店" ? null : tab);
      }
    } else if (kind !== "town") {
      for (const panel of panels) {
        const name = title(panel);
        if (panel === town || !name) continue;
        add(name === "通用商店" ? "日常補給" : "NPC 服務", name.replace(/^城鎮 NPC[：:]\s*/, ""), panel);
      }
    }
    if (town) {
      for (const tab of stores) add("城鎮商店", text(tab), town, tab);
      if (!stores.length) add("城鎮商店", title(town) || "城鎮商店", town);
    }
    return { entries, panels, town, selector };
  }

  function clearTownSearch(town) {
    const input = town?.querySelector('input[type="search"]');
    if (!input?.value) return;
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(input, "");
    input.dispatchEvent(new Event("input", { bubbles: true }));
  }

  const viewKey = "pq-shop-view";
  const autoStoreKey = "pq-shop-auto-store";
  let compact = true;
  let autoStore = false;
  try { compact = localStorage.getItem(viewKey) !== "cards"; } catch {}
  try { autoStore = sessionStorage.getItem(autoStoreKey) === "1"; } catch {}

  const RETRYABLE_CODES = new Set([
    "REVISION_CONFLICT",
    "RATE_LIMITED",
    "CONFLICT",
    "LOCK_TIMEOUT",
    "TRY_AGAIN",
    "BUSY",
  ]);
  const bypassAutoStore = new WeakSet();
  let busyAction = false;
  let cachedCharName = "";
  let cachedCharId = "";
  let cachedStorageFees = null;
  let statusText = "";
  let statusTone = "ok";
  let statusTimer = 0;

  function detectCurrentCharName() {
    const classicHeading = [...document.querySelectorAll("header b, nav b, .xp-title, [class*='char'] b")]
      .map(el => (el.textContent || "").trim())
      .find(s => s && s.length <= 24 && !/^(Zeny|商店|背包|倉庫|負重|等級|Lv)/i.test(s));
    const ui2 = document.querySelector(
      '.ui2-avatar + div > b:first-child, .ui2-mstatus button[aria-label="打開完整狀態"] > b:first-child, b[class*="text-[var(--ink-name"]'
    );
    const ui2Name = (ui2?.textContent || "").replace(/^[★☆✦✧✪✫✬✭✮✯]\s*/, "").trim();
    if (ui2Name) return ui2Name;
    const classicPanelName = [...document.querySelectorAll("fieldset.xp-group > legend")]
      .map(el => (el.textContent || "").replace(/^[▶▼]\s*/, "").trim())
      .map(s => {
        const m = s.match(/^(.+?)\s*[（(]Lv\.?\s*\d+/);
        return m ? m[1].trim() : "";
      })
      .find(Boolean);
    return classicPanelName || classicHeading || "";
  }

  async function resolveCharId() {
    const curName = detectCurrentCharName();
    if (cachedCharId && (!curName || curName === cachedCharName)) return cachedCharId;
    const res = await fetch("/api/characters", { credentials: "same-origin", signal: AbortSignal.timeout(8000) });
    if (!res.ok) throw new Error("無法取得角色清單（HTTP " + res.status + "）");
    const data = await res.json().catch(() => ({}));
    const list = Array.isArray(data?.characters) ? data.characters : [];
    const hit = (curName ? list.find(c => String(c?.name || "").trim() === curName) : null) || list[0];
    if (!hit || hit.id == null) throw new Error("找不到目前登入的角色");
    cachedCharId = String(hit.id);
    cachedCharName = String(hit.name || curName || "").trim();
    return cachedCharId;
  }

  async function fetchFreshSnapshot(cid) {
    const res = await fetch("/api/characters/" + encodeURIComponent(cid) + "?deferCatchup=1", {
      credentials: "same-origin",
      signal: AbortSignal.timeout(12000),
    });
    if (!res.ok) throw new Error("讀取角色狀態失敗（HTTP " + res.status + "）");
    const data = await res.json().catch(() => ({}));
    return data?.view?.snapshot || data?.snapshot || null;
  }

  async function ensureStorageFees() {
    if (cachedStorageFees) return cachedStorageFees;
    try {
      const res = await fetch("/api/storage", { credentials: "same-origin", signal: AbortSignal.timeout(10000) });
      if (!res.ok) return null;
      const data = await res.json().catch(() => ({}));
      const fees = data?.storage?.fees || data?.fees || null;
      if (fees && typeof fees === "object") {
        cachedStorageFees = fees;
        return cachedStorageFees;
      }
    } catch {}
    return null;
  }

  async function sendGameCommand(cid, command, { maxAttempts = 2 } = {}) {
    for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
      const commandId = globalThis.crypto?.randomUUID
        ? globalThis.crypto.randomUUID()
        : Date.now() + "-" + Math.random().toString(16).slice(2);
      const res = await fetch("/api/characters/" + encodeURIComponent(cid) + "/commands", {
        method: "POST",
        credentials: "same-origin",
        headers: {
          "content-type": "application/json",
          "x-ro-client": "1",
          "x-ro-config-level": "11",
        },
        body: JSON.stringify({ commandId, command }),
        signal: AbortSignal.timeout(20000),
      });
      const raw = await res.text();
      let body = {};
      try { body = raw ? JSON.parse(raw) : {}; } catch {}
      if (res.ok) {
        const view = body?.view && typeof body.view === "object" ? body.view : null;
        const snap = view?.snapshot || body?.snapshot || null;
        if (snap && typeof snap === "object") {
          try {
            window.postMessage({
              source: "ro-vault-cmd-view",
              characterId: cid,
              view: view?.snapshot ? view : { snapshot: snap },
            }, window.location.origin);
          } catch {}
        }
        return body;
      }
      const code = body?.error?.code || ("HTTP_" + res.status);
      const message = body?.error?.message || ("HTTP " + res.status);
      if (attempt + 1 < maxAttempts && (RETRYABLE_CODES.has(code) || [429, 502, 503, 504].includes(res.status))) {
        await new Promise(r => setTimeout(r, 450 * (attempt + 1)));
        continue;
      }
      throw new Error(message);
    }
    throw new Error("伺服器忙碌，請稍後再試");
  }

  function renderAllStatuses() {
    for (const st of mounts.values()) {
      const el = st.ui?.statusEl;
      if (!el) continue;
      if (!statusText) {
        el.hidden = true;
        el.textContent = "";
      } else {
        el.textContent = statusText;
        el.className = "pq-sh-status is-" + (statusTone || "ok");
        el.hidden = false;
      }
    }
  }

  function setStatus(msg, tone = "ok", ttlMs = 4500) {
    statusText = msg || "";
    statusTone = tone || "ok";
    clearTimeout(statusTimer);
    renderAllStatuses();
    if (msg && ttlMs > 0) {
      statusTimer = window.setTimeout(() => {
        statusText = "";
        renderAllStatuses();
      }, ttlMs);
    }
  }

  function refreshAllSteppers() {
    for (const pair of steppers.values()) pair.refresh();
  }

  function setAutoStoreMode(next) {
    autoStore = Boolean(next);
    try { sessionStorage.setItem(autoStoreKey, autoStore ? "1" : "0"); } catch {}
    if (autoStore) void ensureStorageFees();
    for (const st of mounts.values()) st.renderAutoStore?.();
    refreshAllSteppers();
  }

  async function executeBuyAndDeposit({ input, buyBtn, itemId, itemName, unitPrice }) {
    if (busyAction) {
      setStatus("正在執行上一筆買完送倉庫，請稍候…", "warn", 2500);
      return;
    }
    const qty = Number.isFinite(input.valueAsNumber) ? Math.floor(input.valueAsNumber) : 1;
    const min = Number(input.min || 1);
    const max = Number(input.max || 30000);
    if (!Number.isInteger(qty) || qty < min || qty > max) {
      setStatus("購買數量必須介於 " + min + " 與 " + max.toLocaleString() + " 之間", "danger", 4000);
      return;
    }
    if (!itemId) {
      setStatus("無法辨識商品編號，請先手動購買後至倉庫存入", "danger", 4500);
      return;
    }
    if (buyBtn.disabled) {
      setStatus("目前 Zeny 不足或無法購買此商品", "danger", 3500);
      return;
    }

    const label = itemName || ("#" + itemId);
    busyAction = true;
    refreshAllSteppers();
    try {
      setStatus("準備購買 " + label + " ×" + qty.toLocaleString() + " 並自動存倉…", "warn", 0);
      const cid = await resolveCharId();
      const [beforeSnap, fees] = await Promise.all([fetchFreshSnapshot(cid), ensureStorageFees()]);
      if (!beforeSnap || !Array.isArray(beforeSnap.inventory)) {
        throw new Error("無法讀取角色背包狀態");
      }
      if (beforeSnap.activity === "dead") {
        setStatus("死亡狀態無法使用倉庫，已取消購買", "danger", 4500);
        return;
      }
      const mapId = beforeSnap.mapId;
      if (fees && mapId && fees[mapId] == null) {
        setStatus("目前地圖沒有卡普拉倉庫服務，已取消買完送倉庫", "danger", 5000);
        return;
      }
      const fee = fees && mapId && Number.isFinite(Number(fees[mapId])) ? Number(fees[mapId]) : 0;
      const zeny = Number(beforeSnap.character?.zeny);
      if (Number.isFinite(zeny) && Number.isFinite(unitPrice) && unitPrice > 0) {
        const need = unitPrice * qty + fee;
        if (zeny < need) {
          setStatus("Zeny 不足支付商品與倉庫費（需 " + need.toLocaleString() + " z），已取消購買", "danger", 5000);
          return;
        }
      }

      const beforeInv = beforeSnap.inventory;
      setStatus("正在購買 " + label + " ×" + qty.toLocaleString() + "…", "warn", 0);
      bypassAutoStore.add(buyBtn);
      try {
        buyBtn.click();
      } finally {
        bypassAutoStore.delete(buyBtn);
      }

      // Wait for server buy command to commit and detect exact added stack(s)
      let diff = { items: [], totalQty: 0 };
      let prevQty = 0;
      for (const waitMs of [240, 340, 460, 650, 900]) {
        await new Promise(r => setTimeout(r, waitMs));
        const afterSnap = await fetchFreshSnapshot(cid);
        if (!afterSnap?.inventory) continue;
        diff = diffAddedInventoryItems(beforeInv, afterSnap.inventory, itemId, qty);
        if (diff.totalQty >= qty) break;
        if (diff.totalQty > 0 && diff.totalQty === prevQty) break;
        prevQty = diff.totalQty;
      }

      if (!diff.items.length || diff.totalQty <= 0) {
        setStatus("購買未完成（可能背包滿格、超重或 Zeny 不足），已略過存倉", "danger", 5500);
        return;
      }

      setStatus("已買到 " + label + " ×" + diff.totalQty.toLocaleString() + "，正在存入倉庫…", "warn", 0);
      try {
        await sendGameCommand(cid, { type: "storageDeposit", items: diff.items });
        setStatus("已購買 " + label + " ×" + diff.totalQty.toLocaleString() + " 並存入倉庫", "ok", 4500);
      } catch (depErr) {
        setStatus("已購買 " + label + " ×" + diff.totalQty.toLocaleString() + "，但存倉失敗：" + (depErr?.message || depErr), "danger", 6500);
      }
    } catch (err) {
      setStatus("買完送倉庫失敗：" + (err?.message || err), "danger", 5500);
    } finally {
      busyAction = false;
      refreshAllSteppers();
    }
  }

  function createHeaderUI(root, kind, state) {
    const header = make("header", "", "pq-sh-header");
    header.setAttribute("aria-label", "商店狀態列");

    const headL = make("div", "", "pq-sh-head-l");
    const titleEl = make("span", "商店與 NPC", "pq-sh-title");
    const zenyBadge = make("span", "", "pq-sh-zeny-badge");
    zenyBadge.hidden = true;
    const zenyLbl = make("span", "Zeny", "pq-sh-zeny-lbl");
    const zenyVal = make("b", "", "");
    const zenyUnit = make("span", "z", "pq-sh-zeny-unit");
    zenyBadge.append(zenyLbl, zenyVal, zenyUnit);

    const discountPill = make("span", "", "pq-sh-pill-badge is-ok");
    discountPill.hidden = true;
    const overchargePill = make("span", "", "pq-sh-pill-badge");
    overchargePill.hidden = true;
    headL.append(titleEl, zenyBadge, discountPill, overchargePill);

    const headR = make("div", "", "pq-sh-head-r");

    const meter = make("div", "", "pq-sh-meter");
    meter.hidden = true;
    const meterLbl = make("span", "", "pq-sh-meter-lbl");
    const bar = make("div", "", "pq-sh-bar");
    const barFill = make("div", "", "pq-sh-bar-fill");
    bar.append(barFill);
    meter.append(meterLbl, bar);

    const autoStoreBtn = button("買完送倉庫", () => {
      setAutoStoreMode(!autoStore);
    }, "pq-sh-btn is-toggle");
    autoStoreBtn.title = "開啟後，點擊「買」將於購買完成後自動存入卡普拉倉庫";

    const view = make("span", "", "pq-sh-seg");
    view.setAttribute("role", "group");
    view.setAttribute("aria-label", "商品顯示模式");
    view.hidden = true;
    const viewButtons = [];
    for (const [label, isList] of [["清單", true], ["卡片", false]]) {
      const opt = button(label, () => {
        compact = isList;
        try { localStorage.setItem(viewKey, isList ? "list" : "cards"); } catch {}
        for (const entry of mounts.values()) entry.renderView?.();
      }, "pq-sh-seg-btn");
      opt.title = isList ? "清單：每列一件商品" : "卡片：多欄商品卡片";
      view.append(opt);
      viewButtons.push(opt);
    }

    const origBtn = button("原版介面", () => {
      state.original = true;
      update(root, kind, true);
      syncHeaderState(root, state);
      syncQuantities();
    }, "pq-sh-btn");

    const statusEl = make("div", "", "pq-sh-status");
    statusEl.setAttribute("role", "status");
    statusEl.setAttribute("aria-live", "polite");
    statusEl.hidden = true;

    headR.append(meter, autoStoreBtn, view, origBtn);
    header.append(headL, headR, statusEl);

    const restoreBar = make("div", "", "pq-sh-restore-bar");
    restoreBar.hidden = true;
    const restoreNote = make("span", "目前顯示遊戲原版商店介面", "pq-sh-restore-note");
    const restoreBtn = button("切回強化商店", () => {
      state.original = false;
      update(root, kind, true);
      syncHeaderState(root, state);
      syncQuantities();
    }, "pq-sh-btn is-primary");
    restoreBar.append(restoreNote, restoreBtn);

    state.header = header;
    state.restoreBar = restoreBar;
    state.view = view;
    state.ui = { zenyBadge, zenyVal, discountPill, overchargePill, meter, meterLbl, barFill, viewButtons, autoStoreBtn, statusEl };
    state.renderAutoStore = () => {
      autoStoreBtn.setAttribute("aria-pressed", String(autoStore));
      autoStoreBtn.textContent = autoStore ? "✓ 買完送倉庫" : "買完送倉庫";
    };
    state.renderView = () => {
      root.classList.toggle("pq-shop-compact", compact && !state.original);
      viewButtons.forEach((opt, i) => {
        const active = compact === (i === 0);
        opt.setAttribute("aria-pressed", String(active));
      });
    };
    state.renderAutoStore();
    state.renderView();
    renderAllStatuses();
  }

  function syncHeaderFromBalance(state) {
    if (!state.ui) return;
    const raw = state.balance ? text(state.balance) : "";
    const info = parseShopHeaderText(raw);
    state.headerInfo = info;
    const { zenyBadge, zenyVal, discountPill, overchargePill, meter, meterLbl, barFill } = state.ui;

    if (info.zenyText) {
      zenyVal.textContent = info.zenyText;
      zenyBadge.hidden = false;
    } else {
      zenyBadge.hidden = true;
    }

    if (info.discount > 0) {
      discountPill.textContent = "低價買進 -" + info.discount + "%";
      discountPill.hidden = false;
    } else {
      discountPill.hidden = true;
    }

    if (info.overcharge > 0) {
      overchargePill.textContent = "高價賣出 +" + info.overcharge + "%";
      overchargePill.hidden = false;
    } else {
      overchargePill.hidden = true;
    }

    if (info.weightText && info.weightMaxText && info.weightPercent !== null) {
      const pct = Math.max(0, Math.floor(info.weightPercent));
      const tone = pct >= 90 ? "is-danger" : pct >= 50 ? "is-warn" : "";
      meterLbl.textContent = "負重 " + info.weightText + " / " + info.weightMaxText + " (" + pct + "%)";
      meterLbl.className = "pq-sh-meter-lbl" + (tone ? " " + tone : "");
      barFill.style.width = Math.min(100, pct) + "%";
      barFill.className = "pq-sh-bar-fill" + (tone ? " " + tone : "");
      meter.hidden = false;
    } else {
      meter.hidden = true;
    }
  }

  function mount(root, kind) {
    const menu = make("aside", "", "pq-store");
    menu.setAttribute("aria-label", "商店導覽");
    const nav = kind === "classic" ? null : root.parentElement.previousElementSibling;
    const container = nav?.parentElement || root;
    const wide = isWideShopViewport(container.clientWidth, window.innerHeight);
    // Only auto-enter 通用商店 on mobile if the user explicitly tapped 通用商人 from another section tab.
    const explicitGeneral = kind === "square" && Date.now() - pendingEnterGeneralAt < 1500;
    if (explicitGeneral) pendingEnterGeneralAt = 0;
    const state = {
      menu,
      kind,
      nav,
      container,
      wide,
      current: "",
      // On mobile (!wide), default to the store/NPC selection menu instead of auto-entering 通用商店.
      browsing: !wide && !explicitGeneral,
      original: false,
      filter: "",
      signature: "",
      hidden: new Set(),
      styledTownSearches: new Set(),
    };
    createHeaderUI(root, kind, state);
    state.checkViewport = () => {
      if (mounts.get(root) !== state) return;
      const nextWide = isWideShopViewport(container.clientWidth, window.innerHeight);
      if (nextWide === state.wide) return;
      state.wide = nextWide;
      if (!nextWide && !state.current) state.browsing = true;
      update(root, kind);
      syncHeaderState(root, state);
    };
    state.resize = new ResizeObserver(state.checkViewport);
    state.resize.observe(container);
    window.addEventListener("resize", state.checkViewport);
    mounts.set(root, state);
    root.prepend(menu);
    return state;
  }

  function reveal(state) {
    for (const node of state.hidden) node.removeAttribute("data-pq-store-hidden");
    state.hidden.clear();
    for (const lbl of state.styledTownSearches) lbl.classList.remove("pq-sh-town-search");
    state.styledTownSearches.clear();
  }

  function buildNavTabs(state, kind) {
    if (!state.nav) return null;
    const tabs = make("div", "", "pq-store-tabs");
    tabs.setAttribute("role", "tablist");
    tabs.setAttribute("aria-label", "商店分類");
    for (const tab of state.nav.querySelectorAll("button")) {
      const rawName = text(tab);
      const isCurrent = tab.getAttribute("aria-current") === "page";
      const link = button(displayMerchantLabel(rawName), () => {
        if (rawName === "通用商店" && kind !== "square") {
          pendingEnterGeneralAt = Date.now();
        }
        tab.click();
      }, "pq-store-tab");
      if (isCurrent) {
        link.setAttribute("aria-current", "page");
      }
      tabs.append(link);
    }
    return tabs;
  }

  function renderMerchantList(list, { entries, kind, current, state, enter }) {
    list.replaceChildren();
    state.links = new Map();

    // Mobile UI2 square portal: 3 clear entry cards (does not auto-enter 通用商店)
    if (kind === "square" && !state.wide) {
      const portalGrid = make("div", "", "pq-store-portal-grid");
      for (const entry of entries) {
        const card = document.createElement("button");
        card.type = "button";
        card.className = "pq-store-portal";
        const titleEl = make("span", displayMerchantLabel(entry.label), "pq-store-portal-name");
        const hintText = PORTAL_HINTS[entry.label] || "";
        card.append(titleEl);
        if (hintText) card.append(make("span", hintText, "pq-store-portal-hint"));
        card.addEventListener("click", () => enter(entry));
        state.links.set(entry.key, card);
        portalGrid.append(card);
      }
      list.append(portalGrid);
      return;
    }

    // Wide UI2 square: show the 3 section tabs cleanly as sidebar nav
    if (kind === "square") {
      const grid = make("div", "", "pq-store-grid");
      for (const entry of entries) {
        const merchant = button(displayMerchantLabel(entry.label), () => enter(entry), "pq-store-merchant");
        if (entry.key === current?.key) {
          merchant.setAttribute("aria-current", "page");
        }
        state.links.set(entry.key, merchant);
        grid.append(merchant);
      }
      list.append(grid);
      return;
    }

    const filtered = filterMerchantEntries(entries, state.filter);
    if (!filtered.length) {
      list.append(make("div", "找不到符合的店家或 NPC", "pq-store-empty"));
      return;
    }

    const groups = groupMerchants(filtered);
    for (const [category, matches] of groups) {
      const section = make("div", "", "pq-store-section");
      const heading = make("div", "", "pq-store-category");
      heading.append(
        make("span", category, "pq-store-category-name"),
        make("span", String(matches.length), "pq-store-count"),
      );
      const grid = make("div", "", "pq-store-grid");
      grid.setAttribute("role", "group");
      grid.setAttribute("aria-label", category);
      for (const entry of matches) {
        const merchant = button(displayMerchantLabel(entry.label), () => enter(entry), "pq-store-merchant");
        if (entry.key === current?.key) {
          merchant.setAttribute("aria-current", "page");
        }
        state.links.set(entry.key, merchant);
        grid.append(merchant);
      }
      section.append(heading, grid);
      list.append(section);
    }
  }

  function update(root, kind, focus = false) {
    const state = mounts.get(root) || mount(root, kind);
    const { menu } = state;
    if (state.restoreBar?.parentNode === root) {
      if (menu.previousElementSibling !== state.restoreBar) state.restoreBar.after(menu);
    } else if (menu.parentNode !== root) {
      root.prepend(menu);
    }
    const { entries, panels, town, selector } = describe(root, kind);
    const wide = state.wide && !state.original && entries.length > 0;
    let current = entries.find(e => e.key === state.current);
    if (!current && shouldAutoEnterStore({ wide, browsing: state.browsing, original: state.original })) {
      current = entries.find(e => e.label === "通用商店") ||
        entries.find(e => e.tab?.getAttribute("aria-pressed") === "true") || entries[0];
      current?.panel.querySelector(':scope > legend button[aria-expanded="false"]')?.click();
    }
    state.current = current?.key || "";
    const hideNativeNav = !state.original && entries.length > 0;
    root.classList.toggle("pq-store-wide", wide);
    root.classList.toggle("pq-store-multi-right", wide && (kind === "town" || kind === "square"));
    root.classList.toggle("pq-store-browsing", !wide && !state.original && !current && entries.length > 0);
    state.nav?.classList.toggle("pq-store-native-hidden", hideNativeNav);

    const hidden = new Set();
    if (!state.original && entries.length) {
      const targets = (kind === "square" || kind === "town")
        ? [...root.children].filter(n => n !== menu && n !== state.header && n !== state.restoreBar)
        : panels;
      for (const panel of targets) {
        if (!current || (kind !== "town" && kind !== "square" && current.panel !== panel)) hidden.add(panel);
      }
      if (kind === "town") {
        const townHeading = root.querySelector(":scope > p:first-of-type");
        if (townHeading) hidden.add(townHeading);
      }
      if (current?.tab && selector) {
        hidden.add(selector);
      }
      // Keep town-wide search bar visible and cleanly styled when inside 城鎮商店!
      const searchLabel = town?.querySelector('input[type="search"]')?.closest("label");
      if (searchLabel) {
        searchLabel.classList.add("pq-sh-town-search");
        state.styledTownSearches.add(searchLabel);
      }
    } else {
      for (const lbl of state.styledTownSearches) lbl.classList.remove("pq-sh-town-search");
      state.styledTownSearches.clear();
    }

    for (const node of state.hidden) if (!hidden.has(node)) node.removeAttribute("data-pq-store-hidden");
    for (const node of hidden) if (!node.hasAttribute("data-pq-store-hidden")) node.setAttribute("data-pq-store-hidden", "");
    state.hidden = hidden;

    const signature = JSON.stringify([
      entries.map(e => e.key),
      wide ? null : state.current,
      state.original,
      wide,
      town && kind === "classic" ? title(town) : "",
    ]);

    if (wide && state.current !== state.lastShop) {
      root.scrollTop = 0;
      if (current?.panel) current.panel.scrollTop = 0;
    }

    if (signature === state.signature) {
      if (wide && state.lastShop !== state.current) {
        const previous = state.links?.get(state.lastShop);
        previous?.removeAttribute("aria-current");
        const next = state.links?.get(state.current);
        next?.setAttribute("aria-current", "page");
        state.lastShop = state.current;
      }
      syncViewVisibility(root, state, wide, current);
      return;
    }
    state.signature = signature;
    state.links = new Map();
    state.lastShop = state.current;
    const previousScroll = menu.scrollTop;
    menu.replaceChildren();
    menu.hidden = state.original || !entries.length;
    if (state.original || !entries.length) {
      syncViewVisibility(root, state, wide, current);
      return;
    }

    const reset = () => {
      if (kind === "town" || state.original) clearTownSearch(describe(root, kind).town);
      state.current = "";
      state.browsing = true;
      state.original = false;
      state.filter = "";
      update(root, kind, true);
      syncHeaderState(root, state);
      syncQuantities();
    };

    const bar = make("div", "", "pq-store-bar");
    menu.append(bar);

    if (current && !wide) {
      bar.append(
        button("‹ 店家選單", reset, "pq-sh-btn pq-store-back"),
        make("strong", displayMerchantLabel(current.label), "pq-store-title"),
      );
    } else {
      const heading = kind === "npc" ? "NPC 服務導覽" : kind === "square" ? "商店分類" : "店家與 NPC";
      bar.append(make("strong", heading, "pq-store-title"));

      if (state.nav && kind !== "square") {
        const tabs = buildNavTabs(state, kind);
        if (tabs) menu.append(tabs);
      }

      const list = make("div", "", "pq-store-list");
      const enter = entry => {
        const live = describe(root, kind).entries.find(e => e.key === entry.key);
        if (!live) return reset();
        if (kind === "square" && live.tab) return live.tab.click();
        state.browsing = false;
        state.current = live.key;
        const expand = live.panel.querySelector(':scope > legend button[aria-expanded="false"]');
        if (expand) expand.click();
        if (live.tab) {
          clearTownSearch(live.panel);
          live.tab.click();
        }
        update(root, kind, true);
        syncHeaderState(root, state);
        syncQuantities();
      };

      if (kind !== "square" && entries.length >= 5) {
        const filterWrap = make("div", "", "pq-store-filter");
        const input = document.createElement("input");
        input.type = "search";
        input.className = "pq-store-filter-input";
        input.placeholder = "篩選店家或 NPC…";
        input.setAttribute("aria-label", "篩選店家或 NPC");
        input.value = state.filter;
        const clearBtn = button("×", () => {
          state.filter = "";
          input.value = "";
          clearBtn.hidden = true;
          renderMerchantList(list, { entries, kind, current, state, enter });
          input.focus({ preventScroll: true });
        }, "pq-sh-btn pq-store-filter-clear");
        clearBtn.setAttribute("aria-label", "清除篩選");
        clearBtn.hidden = !state.filter;

        let composing = false;
        const applyFilter = () => {
          state.filter = input.value;
          clearBtn.hidden = !state.filter;
          renderMerchantList(list, { entries, kind, current, state, enter });
        };
        input.addEventListener("compositionstart", () => { composing = true; });
        input.addEventListener("compositionend", () => { composing = false; applyFilter(); });
        input.addEventListener("input", () => { if (!composing) applyFilter(); });

        filterWrap.append(input, clearBtn);
        menu.append(filterWrap);
      }

      menu.append(list);
      renderMerchantList(list, { entries, kind, current, state, enter });
    }

    syncViewVisibility(root, state, wide, current);
    if (wide) menu.scrollTop = previousScroll;
    if (focus) {
      (menu.querySelector('[aria-current="page"]') || menu.querySelector("button"))?.focus({ preventScroll: true });
      menu.scrollIntoView({ block: "nearest" });
    }
  }

  function syncViewVisibility(root, state, wide, current) {
    if (state.view) {
      if (state.original || (!wide && !current)) {
        state.view.hidden = true;
      } else {
        const hasTable = Boolean(root.querySelector('table td:nth-child(4) > input[type="number"][aria-label$="購買數量"]'));
        state.view.hidden = !hasTable;
      }
    }
    if (state.ui?.autoStoreBtn) {
      const showAuto = !state.original && (wide || Boolean(current)) && (
        state.kind === "square" || state.kind === "town" || Boolean(root.querySelector(quantitySelector))
      );
      state.ui.autoStoreBtn.hidden = !showAuto;
    }
  }

  function syncHeaderState(root, state) {
    const area = state.nav ? state.nav.parentElement.parentElement : root;
    const balance = [...area.children].find(n => n.tagName === "P" && /持有\s*Zeny/i.test(text(n)));

    if (state.balance !== balance) {
      state.balance?.classList.remove("pq-sh-native-balance-hidden");
      state.balanceObserver?.disconnect();
      state.balance = balance;
      if (balance) {
        state.balanceObserver = new MutationObserver(() => {
          syncHeaderFromBalance(state);
          for (const pair of steppers.values()) {
            if (pair.root === root) pair.refresh();
          }
        });
        state.balanceObserver.observe(balance, { childList: true, subtree: true, characterData: true });
      }
    }

    // Keep unified header & restoreBar at the very top of `area` (both desktop & mobile)
    if (area.firstElementChild !== state.header || state.header.nextElementSibling !== state.restoreBar) {
      area.prepend(state.header, state.restoreBar);
    }
    if (state.restoreBar.parentNode === root && state.menu.previousElementSibling !== state.restoreBar) {
      state.restoreBar.after(state.menu);
    }

    const enhanced = !state.original;
    state.header.hidden = !enhanced;
    state.restoreBar.hidden = enhanced;
    if (balance) {
      balance.classList.toggle("pq-sh-native-balance-hidden", enhanced);
    }
    root.classList.toggle("pq-shop-layout", enhanced);
    state.renderView?.();
    syncHeaderFromBalance(state);

    if (!state.bounds) {
      state.fit = () => {
        let bottom = window.innerHeight;
        for (let el = root.parentElement; el && el !== document.body; el = el.parentElement) {
          if (/auto|scroll|hidden|clip/.test(getComputedStyle(el).overflowY)) {
            bottom = Math.min(bottom, el.getBoundingClientRect().top + el.clientHeight);
          }
        }
        const height = Math.max(240, Math.floor(bottom - root.getBoundingClientRect().top - 8));
        root.style.setProperty("--pq-height", height + "px");
      };
      state.bounds = new ResizeObserver(state.fit);
      state.bounds.observe(root.parentElement);
      window.addEventListener("resize", state.fit);
    }
    state.fit();
    syncViewVisibility(root, state, state.wide && !state.original, state.current);
  }

  function attachDescription(input) {
    const row = input.closest("tr");
    const desc = row ? row.cells[0]?.querySelector("div.whitespace-pre-line") :
      input.parentElement.parentElement?.querySelector(":scope > p.whitespace-pre-line");
    if (!desc || !text(desc)) return null;
    const name = row ? row.cells[0] : desc.previousElementSibling;
    if (!name || name.matches("button, a, input, select")) return null;
    const oldTab = name.getAttribute("tabindex");
    const oldExpanded = name.getAttribute("aria-expanded");
    const toggle = event => {
      if (desc.contains(event.target) || event.target.closest("a, button, input, select, textarea, [role=button]")) return;
      if (event.type === "keydown") {
        if (event.target !== name || event.repeat || !["Enter", " "].includes(event.key)) return;
        event.preventDefault();
      } else if (!window.getSelection()?.isCollapsed) return;
      const folded = desc.classList.toggle("pq-shop-folded");
      name.setAttribute("aria-expanded", String(!folded));
    };
    name.tabIndex = 0;
    name.classList.add("pq-shop-name");
    name.setAttribute("aria-expanded", "false");
    desc.classList.add("pq-shop-folded");
    name.addEventListener("click", toggle);
    name.addEventListener("keydown", toggle);
    return () => {
      name.removeEventListener("click", toggle);
      name.removeEventListener("keydown", toggle);
      name.classList.remove("pq-shop-name");
      desc.classList.remove("pq-shop-folded");
      for (const [attr, value] of [["tabindex", oldTab], ["aria-expanded", oldExpanded]]) {
        if (value === null) name.removeAttribute(attr);
        else name.setAttribute(attr, value);
      }
    };
  }

  const quantitySelector = 'input[type="number"][aria-label$="購買數量"]';
  const steppers = new Map();

  function setInputValue(input, next) {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(input, String(next));
    input.dispatchEvent(new Event("input", { bubbles: true }));
  }

  function cleanupStepper(input, pair) {
    for (const cell of pair.labels) delete cell.dataset.pqLabel;
    if (pair.ownedCell) pair.ownedCell.classList.remove("is-owned");
    if (pair.idSmall) pair.idSmall.classList.remove("pq-sh-item-id-hidden");
    if (pair.metaHost) {
      delete pair.metaHost.dataset.pqItemId;
      delete pair.metaHost.dataset.pqItemName;
    }
    if (pair.buyBtn) {
      pair.buyBtn.classList.remove("pq-buy-btn", "is-auto-store");
      if (pair.onBuyCapture) pair.buyBtn.removeEventListener("click", pair.onBuyCapture, true);
      if (pair.origBuyTitle === null) pair.buyBtn.removeAttribute("title");
      else pair.buyBtn.setAttribute("title", pair.origBuyTitle);
    }
    pair.detail?.();
    pair.minus.remove();
    pair.plus.remove();
    for (const btn of pair.presets) btn.remove();
    pair.buyStoreBtn?.remove();
    input.removeEventListener("input", pair.onInput || pair.refresh);
    input.classList.remove("pq-buy-count");
    steppers.delete(input);
  }

  function syncQuantities() {
    for (const [input, pair] of steppers) {
      const state = mounts.get(pair.root);
      if (input.isConnected && state && !state.original && input.matches(quantitySelector) &&
          input.previousElementSibling === pair.minus && input.nextElementSibling === pair.plus) {
        pair.refresh();
        continue;
      }
      cleanupStepper(input, pair);
    }

    for (const [root, state] of mounts) {
      if (state.original) continue;
      for (const input of root.querySelectorAll(quantitySelector)) {
        if (steppers.has(input)) continue;
        const min = () => Number(input.min || 1);
        const max = () => Number(input.max || 30000);
        const setQty = value => {
          if (input.disabled || input.readOnly || !input.isConnected) return;
          const next = Math.min(max(), Math.max(min(), Math.floor(value)));
          setInputValue(input, next);
          refresh();
          requestAnimationFrame(refresh);
        };
        const change = delta => {
          const currentVal = Number.isFinite(input.valueAsNumber) ? Math.floor(input.valueAsNumber) : min();
          setQty(currentVal + delta);
        };

        const buyBtn = input.nextElementSibling?.tagName === "BUTTON" ? input.nextElementSibling : null;
        const origBuyTitle = buyBtn ? buyBtn.getAttribute("title") : null;
        if (buyBtn) buyBtn.classList.add("pq-buy-btn");

        const row = input.closest("tr");
        const labels = row?.cells.length === 4 && row.cells[3] === input.parentElement
          ? [row.cells[1], row.cells[2]] : [];
        labels.forEach((cell, i) => {
          cell.dataset.pqLabel = text(row.closest("table").tHead?.rows[0]?.cells[i + 1]) || ["單價", "持有"][i];
        });
        const priceCell = labels[0] || null;
        const ownedCell = labels[1] || null;

        // Extract item ID & clean name for right-click context menu and buy-to-storage
        const metaHost = row || input.parentElement?.parentElement || null;
        const nameSource = row ? row.cells[0] : metaHost?.firstElementChild;
        const idSmall = nameSource?.querySelector("small") || null;
        if (idSmall && /^#\s*\d+$/.test(text(idSmall))) {
          idSmall.classList.add("pq-sh-item-id-hidden");
        }
        let itemMeta = { itemId: null, itemName: "" };
        if (metaHost && nameSource) {
          const clone = nameSource.cloneNode(true);
          clone.querySelectorAll(".whitespace-pre-line").forEach(n => n.remove());
          itemMeta = extractItemMetaFromText(text(clone), idSmall ? text(idSmall) : "");
          if (itemMeta.itemId) metaHost.dataset.pqItemId = String(itemMeta.itemId);
          if (itemMeta.itemName) metaHost.dataset.pqItemName = itemMeta.itemName;
        }

        const weightDiv = () => input.parentElement?.querySelector(":scope > div");
        const readUnitPrice = () => {
          if (priceCell) {
            const p = parseShopUnitPrice(text(priceCell));
            if (p) return p;
          }
          if (metaHost && !row) {
            const priceP = [...metaHost.children].find(el => el.tagName === "P" && /單價/.test(text(el)));
            if (priceP) {
              const p = parseShopUnitPrice(text(priceP));
              if (p) return p;
            }
          }
          if (buyBtn) {
            const m = text(buyBtn).match(/（\s*([\d,]+)\s*）/);
            const q = Math.max(1, Math.floor(input.valueAsNumber || 1));
            if (m) {
              const total = Number(m[1].replace(/,/g, ""));
              if (Number.isFinite(total) && total > 0) return Math.round(total / q);
            }
          }
          return null;
        };

        const computeMaxInfo = () => {
          const h = state.headerInfo || parseShopHeaderText(state.balance ? text(state.balance) : "");
          const eachWeight = parseItemWeight(text(weightDiv()));
          const unitPrice = readUnitPrice();
          return computeMaxBuyByWeight({
            weight: h.weight,
            weightMax: h.weightMax,
            eachWeight,
            zeny: h.zeny,
            unitPrice,
            maxQty: max(),
            reserveZeny: autoStore ? 100 : 0,
          });
        };

        const minus = button("−", () => change(-1), "pq-buy-step");
        const plus = button("+", () => change(1), "pq-buy-step");
        const p10 = button("10", () => setQty(10), "pq-buy-preset");
        p10.title = "數量設為 10";
        const p100 = button("100", () => setQty(100), "pq-buy-preset");
        p100.title = "數量設為 100";
        const p50 = button("50%", () => {
          const n = parseMaxBuy50(text(weightDiv()));
          if (n && n > 0) setQty(n);
        }, "pq-buy-preset is-half");
        p50.title = "設為 50% 負重內最多可買數量";
        const pMax = button("滿重", () => {
          const info = computeMaxInfo();
          if (info && info.qty > 0) setQty(info.qty);
        }, "pq-buy-preset is-max");
        pMax.title = "設為最大負重內最多可買數量";

        const triggerBuyStore = () => {
          if (!buyBtn) return;
          void executeBuyAndDeposit({
            input,
            buyBtn,
            itemId: itemMeta.itemId,
            itemName: itemMeta.itemName,
            unitPrice: readUnitPrice(),
          });
        };

        const buyStoreBtn = buyBtn ? button("買+存", triggerBuyStore, "pq-buy-store") : null;
        if (buyStoreBtn) buyStoreBtn.title = "購買後直接存入卡普拉倉庫";

        const onBuyCapture = buyBtn ? event => {
          if (!autoStore || bypassAutoStore.has(buyBtn)) return;
          event.preventDefault();
          event.stopPropagation();
          triggerBuyStore();
        } : null;
        if (buyBtn && onBuyCapture) {
          buyBtn.addEventListener("click", onBuyCapture, true);
        }

        const presets = [p10, p100, p50, pMax];

        function refresh() {
          const locked = input.disabled || input.readOnly || busyAction;
          const label = input.getAttribute("aria-label") || "";
          minus.setAttribute("aria-label", "減少" + label);
          plus.setAttribute("aria-label", "增加" + label);
          minus.disabled = locked || input.valueAsNumber <= min();
          plus.disabled = locked || input.valueAsNumber >= max();
          p10.disabled = locked;
          p100.disabled = locked;

          const max50 = parseMaxBuy50(text(weightDiv()));
          if (max50 === null) {
            p50.hidden = true;
          } else {
            p50.hidden = false;
            p50.disabled = locked || max50 <= 0;
            p50.title = max50 > 0 ? "50% 負重內最多可買 " + max50.toLocaleString() + " 個" : "目前負重已達 50% 以上";
          }

          const maxInfo = computeMaxInfo();
          if (!maxInfo) {
            pMax.hidden = true;
          } else {
            pMax.hidden = false;
            pMax.disabled = locked || maxInfo.qty <= 0;
            if (maxInfo.qty > 0) {
              pMax.title = "最大負重內最多可買 " + maxInfo.qty.toLocaleString() + " 個" +
                (maxInfo.eachUnits > 0 ? "（負重上限 " + maxInfo.byWeight.toLocaleString() + "）" : "（0 重量，依金額上限）");
            } else {
              pMax.title = maxInfo.byWeight <= 0 ? "剩餘負重不足以再買 1 個" : "目前 Zeny 不足以再買 1 個";
            }
          }

          if (buyBtn) {
            buyBtn.classList.toggle("is-auto-store", autoStore);
            if (autoStore) buyBtn.title = "買完送倉庫模式已開啟：點擊將購買並自動存倉";
            else if (origBuyTitle === null) buyBtn.removeAttribute("title");
            else buyBtn.setAttribute("title", origBuyTitle);
          }
          if (buyStoreBtn) {
            buyStoreBtn.hidden = autoStore;
            buyStoreBtn.disabled = locked || Boolean(buyBtn?.disabled) || !itemMeta.itemId;
          }

          if (ownedCell) {
            const ownedNum = Number(text(ownedCell).replace(/,/g, ""));
            ownedCell.classList.toggle("is-owned", Number.isFinite(ownedNum) && ownedNum > 0);
          }
        }

        input.classList.add("pq-buy-count");
        input.before(minus);
        input.after(plus, p10, p100, p50, pMax);
        if (buyBtn && buyStoreBtn) buyBtn.after(buyStoreBtn);
        const onInput = () => {
          refresh();
          requestAnimationFrame(refresh);
        };
        input.addEventListener("input", onInput);
        steppers.set(input, {
          root,
          labels,
          ownedCell,
          idSmall: idSmall && /^#\s*\d+$/.test(text(idSmall)) ? idSmall : null,
          metaHost,
          buyBtn,
          origBuyTitle,
          onBuyCapture,
          buyStoreBtn,
          minus,
          plus,
          presets,
          refresh,
          onInput,
          detail: attachDescription(input),
        });
        refresh();
      }
      syncViewVisibility(root, state, state.wide && !state.original, state.current);
    }
  }

  function scan() {
    const roots = new Map();
    for (const legend of document.querySelectorAll("fieldset.xp-group > legend")) {
      const panel = legend.parentElement;
      if (title(panel) !== "通用商店") continue;
      const root = panel.parentElement;
      if (fields(root).some(p => /^城鎮商店(?:：|$)/.test(title(p)))) roots.set(root, "classic");
    }
    for (const nav of document.querySelectorAll('nav[aria-label="設定分類"]')) {
      const tabs = [...nav.querySelectorAll("button")];
      if (!["通用商店", "城鎮商店", "NPC 服務"].every(name => tabs.some(b => text(b) === name))) continue;
      const active = text(nav.querySelector('[aria-current="page"]'));
      const root = nav.nextElementSibling?.firstElementChild;
      if (!root || root.tagName !== "DIV") continue;
      if (active === "通用商店") roots.set(root, "square");
      if (active === "NPC 服務" && fields(root).length) roots.set(root, "npc");
      if (active === "城鎮商店" && root.querySelector('input[type="search"][placeholder="品名或道具 ID"]')) roots.set(root, "town");
    }
    for (const [root, state] of mounts) {
      if (roots.get(root) === state.kind) continue;
      state.resize.disconnect();
      window.removeEventListener("resize", state.checkViewport);
      state.bounds?.disconnect();
      window.removeEventListener("resize", state.fit);
      state.balanceObserver?.disconnect();
      state.balance?.classList.remove("pq-sh-native-balance-hidden");
      state.header?.remove();
      state.restoreBar?.remove();
      root.style.removeProperty("--pq-height");
      root.classList.remove("pq-shop-layout", "pq-shop-compact", "pq-store-wide", "pq-store-multi-right", "pq-store-browsing");
      state.nav?.classList.remove("pq-store-native-hidden");
      reveal(state);
      state.menu.remove();
      mounts.delete(root);
    }
    for (const [root, kind] of roots) {
      update(root, kind);
      syncHeaderState(root, mounts.get(root));
    }
    syncQuantities();
  }

  // MutationObserver batches a render's edits before paint. A timer here
  // exposes the game's unstyled rows and expanded descriptions for several frames.
  const observer = new MutationObserver(records => {
    const relevant = records.some(r => {
      if (r.target.closest?.(".pq-store, .pq-sh-header, .pq-sh-restore-bar")) return false;
      if (r.type === "attributes" && r.target.classList?.contains("pq-shop-name")) return false;
      if (r.target.closest?.(".pq-shop-layout") || r.target.closest?.('nav[aria-label="設定分類"]')) return true;
      if (r.type !== "childList") return false;
      if (r.target.previousElementSibling?.matches?.('nav[aria-label="設定分類"]')) return true;
      if (mounts.size && [...mounts.keys()].some(root => !root.isConnected)) return true;
      return [...r.addedNodes].some(node => node.nodeType === 1 &&
        (node.matches("nav,fieldset,legend") || node.querySelector("nav,fieldset,legend")));
    });
    if (relevant) scan();
  });
  observer.observe(document.body, {
    subtree: true,
    childList: true,
    attributes: true,
    attributeFilter: ["aria-current", "aria-expanded"],
  });
  scan();
})();
