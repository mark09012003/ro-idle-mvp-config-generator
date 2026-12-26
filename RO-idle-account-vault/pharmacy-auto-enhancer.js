/* global chrome */
(function (root) {
  "use strict";

  const MEDICINE_BOWL_ID = 7134;
  const SHOP_MAX_QTY = 30000;
  const CRAFT_BATCH_MAX = 1000;
  const CRAFT_LOOP_MAX = 10000;
  const RETRYABLE_CODES = new Set([
    "BUSY_CATCHING_UP",
    "SERVER_BUSY",
    "RATE_LIMITED",
    "REVISION_CONFLICT",
  ]);

  // Exact Kafra storage fee table matching playpq.com gameplay.ts STORAGE_FEES
  const KAFRA_STORAGE_FEES = {
    alberta: 50,
    aldebaran: 20,
    amatsu: 50,
    ayothaya: 50,
    comodo: 80,
    einbech: 40,
    einbroch: 50,
    geffen: 30,
    gonryun: 50,
    hugel: 40,
    izlude: 40,
    lighthalzen: 40,
    louyang: 50,
    moc_ruins: 90,
    morocc: 60,
    niflheim: 150,
    pay_arche: 90,
    payon: 60,
    prontera: 40,
    umbala: 80,
    yuno: 40,
    rachel: 40,
  };

  function hasKafraStorage(mapId) {
    return Object.prototype.hasOwnProperty.call(KAFRA_STORAGE_FEES, String(mapId || ""));
  }

  function merchantRate(lv) {
    const n = Math.max(0, Math.floor(Number(lv) || 0));
    return n > 0 ? 5 + n * 2 - (n === 10 ? 1 : 0) : 0;
  }

  function computeBuyUnitPrice(character, basePrice, noDiscount = false, grantedSkills = null) {
    const base = Math.max(0, Number(basePrice) || 0);
    if (base <= 0) return 0;
    if (noDiscount) return Math.max(1, Math.floor(base));
    const skills = character?.skills || {};
    const discLv = Math.max(
      Math.floor(Number(skills.MC_DISCOUNT) || 0),
      Math.floor(Number(grantedSkills?.MC_DISCOUNT) || 0)
    );
    const compLv = Math.floor(Number(skills.RG_COMPULSION) || 0);
    const rate = Math.max(merchantRate(discLv), compLv > 0 ? 5 + 4 * compLv : 0);
    return Math.max(1, Math.floor((base * (100 - rate)) / 100));
  }

  function computePharmacyRateRaw(maker, itemId, roll) {
    const base = (maker.learningPotion || 0) * 50
      + (maker.skillLv || 0) * 300
      + (maker.jobLv || 0) * 20
      + Math.floor((maker.int || 0) / 2) * 10
      + (maker.dex || 0) * 10
      + (maker.luk || 0) * 10;
    if (itemId === 501 || itemId === 503 || itemId === 504) return base + roll * 10 + 2000;
    if (itemId === 970) return base + roll * 10 + 1000;
    if (itemId === 7135 || itemId === 7136 || itemId === 7137 || itemId === 7138) return base + roll * 10;
    if (itemId === 546) return base - Math.ceil(roll / 2) * 10;
    if (itemId === 547 || itemId === 7139) return base - roll * 10;
    return base;
  }

  function computePharmacyRateRange(snapshot, itemId) {
    const c = snapshot?.character;
    const d = snapshot?.derived;
    if (!c) return { min: 0, max: 0 };
    const total = d?.total || c.stats || {};
    const maker = {
      jobLv: Math.floor(Number(c.jobLv) || 1),
      int: Math.floor(Number(total.int) || 1),
      dex: Math.floor(Number(total.dex) || 1),
      luk: Math.floor(Number(total.luk) || 1),
      skillLv: Math.floor(Number(c.skills?.AM_PHARMACY) || 0),
      learningPotion: Math.floor(Number(c.skills?.AM_LEARNINGPOTION) || 0),
    };
    const r1 = computePharmacyRateRaw(maker, Number(itemId), 1);
    const r100 = computePharmacyRateRaw(maker, Number(itemId), 100);
    const clampPct = (v) => Math.max(0, Math.min(100, Math.floor(v / 100)));
    const a = clampPct(r1);
    const b = clampPct(r100);
    return { min: Math.min(a, b), max: Math.max(a, b) };
  }

  function extractCommandView(body) {
    const view = body?.view && typeof body.view === "object" ? body.view : null;
    const snapshot = (view?.snapshot && typeof view.snapshot === "object")
      ? view.snapshot
      : (body?.snapshot && typeof body.snapshot === "object" ? body.snapshot : null);
    const storage = body?.storage && typeof body.storage === "object" ? body.storage : null;
    return { view, snapshot, storage };
  }

  function getEquippedUidSet(snapshot) {
    const set = new Set();
    const eq = snapshot?.equipment;
    if (eq && typeof eq === "object") {
      for (const uid of Object.values(eq)) {
        if (uid != null) set.add(uid);
      }
    }
    return set;
  }

  function countBagUsable(snapshot, itemId) {
    const id = Number(itemId);
    const worn = getEquippedUidSet(snapshot);
    let total = 0;
    for (const st of Array.isArray(snapshot?.inventory) ? snapshot.inventory : []) {
      if (!st || Number(st.itemId) !== id || st.locked || worn.has(st.uid)) continue;
      total += Math.max(0, Math.floor(Number(st.qty) || 0));
    }
    return total;
  }

  function countStorageUsable(storage, itemId) {
    const id = Number(itemId);
    let total = 0;
    for (const st of Array.isArray(storage?.items) ? storage.items : []) {
      if (!st || Number(st.itemId) !== id || st.locked) continue;
      total += Math.max(0, Math.floor(Number(st.qty) || 0));
    }
    return total;
  }

  function estimateBagWeight(snapshot, allWeights = null) {
    const d = snapshot?.derived || {};
    const weightMax = Math.max(1, Number(d.weightMax) || 2000);
    if (allWeights && typeof allWeights === "object" && Array.isArray(snapshot?.inventory)) {
      let w = 0;
      let knownAny = false;
      for (const st of snapshot.inventory) {
        if (!st || !st.itemId || !(Number(st.qty) > 0)) continue;
        const iw = Number(allWeights[String(st.itemId)]);
        if (Number.isFinite(iw)) {
          knownAny = true;
          w += iw * Math.floor(Number(st.qty));
        }
      }
      if (knownAny || snapshot.inventory.length === 0) {
        return { bagWeight: w, weightMax, weightPct: (w / weightMax) * 100 };
      }
    }
    const pct = Math.max(0, Number(snapshot?.weightPercent) || 0);
    return { bagWeight: (weightMax * pct) / 100, weightMax, weightPct: pct };
  }

  function pickBestShopForItem(shopInfo, currentMapId, preferredTowns = null) {
    if (!shopInfo || typeof shopInfo !== "object") return null;
    if (shopInfo.general && shopInfo.generalPrice != null) {
      return {
        general: true,
        town: null,
        townName: "通用商店",
        shop: undefined,
        shopName: "通用商店",
        price: Number(shopInfo.generalPrice),
        noDiscount: false,
      };
    }
    const list = Array.isArray(shopInfo.townShops) ? shopInfo.townShops : [];
    if (!list.length) return null;
    const cur = String(currentMapId || "");
    const inCurrent = list.find((s) => s.town === cur);
    if (inCurrent) return { general: false, ...inCurrent, shopName: inCurrent.name };
    if (preferredTowns && preferredTowns.size > 0) {
      const inPref = list.find((s) => preferredTowns.has(s.town));
      if (inPref) return { general: false, ...inPref, shopName: inPref.name };
    }
    const priority = ["aldebaran", "geffen", "prontera", "alberta", "yuno"];
    for (const t of priority) {
      const hit = list.find((s) => s.town === t);
      if (hit) return { general: false, ...hit, shopName: hit.name };
    }
    const kafraHit = list.find((s) => hasKafraStorage(s.town));
    const chosen = kafraHit || list[0];
    return { general: false, ...chosen, shopName: chosen.name };
  }

  function analyzePharmacyRecipe(snapshot, storage, pharmacyCatalog, recipe, targetQty, options = {}) {
    const qty = Math.max(1, Math.min(CRAFT_LOOP_MAX, Math.floor(Number(targetQty) || 1)));
    const useStorage = options.useStorage !== false;
    const autoBuyShop = options.autoBuyShop !== false;
    const autoBuyManual = Boolean(options.autoBuyManual);
    const toolId = Number(pharmacyCatalog?.toolId) || MEDICINE_BOWL_ID;
    const itemMeta = pharmacyCatalog?.items || {};
    const shopMeta = pharmacyCatalog?.shops || {};
    const c = snapshot?.character || {};
    const granted = snapshot?.derived?.grantedSkills || null;
    const currentMapId = String(snapshot?.mapId || "");

    // First pass: collect towns that are strictly required (single-town items like 藥缽 in aldebaran or 空試管 in geffen)
    const preferredTowns = new Set();
    const rawMats = [
      ...(Array.isArray(recipe?.mats) ? recipe.mats : []).map((m) => ({
        itemId: Number(m.item),
        perUnit: Math.max(0, Math.floor(Number(m.qty) || 0)),
        isManual: Number(m.qty) === 0,
        isTool: false,
      })),
      { itemId: toolId, perUnit: 1, isManual: false, isTool: true },
    ];
    for (const m of rawMats) {
      const sh = shopMeta[String(m.itemId)];
      if (sh && !sh.general && Array.isArray(sh.townShops) && sh.townShops.length === 1) {
        preferredTowns.add(sh.townShops[0].town);
      }
    }

    const lines = [];
    let maxByFarmMats = null;
    let totalBuyZeny = 0;
    let totalBuyWeight = 0;
    let totalMaterialsWeight = 0;
    let missingManual = false;
    let missingFarmMats = [];
    let anyFromStorage = false;
    let manualInStorageOnly = false;
    const requiredTowns = new Set();

    for (const m of rawMats) {
      const key = String(m.itemId);
      const info = itemMeta[key] || { n: `#${m.itemId}`, w: 0, buy: 0 };
      const bag = countBagUsable(snapshot, m.itemId);
      const stored = storage ? countStorageUsable(storage, m.itemId) : 0;
      const haveTotal = useStorage ? (bag + stored) : bag;
      const needed = m.isManual ? 1 : m.perUnit * qty;
      const shopChoice = pickBestShopForItem(shopMeta[key], currentMapId, preferredTowns);
      const shopBuyable = Boolean(shopChoice);
      const unitPrice = shopChoice
        ? computeBuyUnitPrice(c, shopChoice.price, shopChoice.noDiscount, granted)
        : 0;

      if (!m.isManual && !shopBuyable && m.perUnit > 0) {
        const cap = Math.floor(haveTotal / m.perUnit);
        maxByFarmMats = maxByFarmMats === null ? cap : Math.min(maxByFarmMats, cap);
      }

      if (m.isManual && bag < 1 && stored >= 1) {
        manualInStorageOnly = true;
      }
      if (!m.isManual && useStorage && bag < needed && stored > 0) {
        anyFromStorage = true;
      }

      const shortfall = Math.max(0, needed - haveTotal);
      let willBuyQty = 0;
      if (shortfall > 0 && shopBuyable) {
        if (m.isManual) {
          if (autoBuyManual) willBuyQty = 1;
          else missingManual = true;
        } else if (autoBuyShop) {
          willBuyQty = shortfall;
        }
      } else if (shortfall > 0 && !shopBuyable) {
        if (m.isManual) missingManual = true;
        else missingFarmMats.push({ itemId: m.itemId, name: info.n, shortfall, haveTotal, perUnit: m.perUnit });
      }

      const subtotal = willBuyQty * unitPrice;
      const weight = Number(info.w) || 0;
      totalBuyZeny += subtotal;
      totalBuyWeight += willBuyQty * weight;
      if (!m.isManual) totalMaterialsWeight += needed * weight;
      if (willBuyQty > 0 && shopChoice && !shopChoice.general && shopChoice.town) {
        requiredTowns.add(shopChoice.town);
      }

      lines.push({
        itemId: m.itemId,
        name: info.n,
        weight,
        perUnit: m.perUnit,
        isManual: m.isManual,
        isTool: m.isTool,
        bag,
        stored,
        haveTotal,
        needed,
        shortfall,
        shopBuyable,
        shopChoice,
        unitPrice,
        willBuyQty,
        subtotal,
      });
    }

    const weightInfo = estimateBagWeight(snapshot, null);
    const productWeight = Number(recipe?.weight) || 0;
    const peakAddedWeight = Math.max(totalMaterialsWeight, productWeight * qty);
    const heavyForSingleBag = (weightInfo.bagWeight + totalBuyWeight) >= weightInfo.weightMax * 0.48
      || peakAddedWeight >= weightInfo.weightMax * 0.45
      || qty > CRAFT_BATCH_MAX;

    const rate = computePharmacyRateRange(snapshot, recipe?.item);
    const currentZeny = Math.max(0, Math.floor(Number(c.zeny) || 0));
    const zenyShortfall = Math.max(0, totalBuyZeny - currentZeny);

    return {
      recipe,
      qty,
      rate,
      lines,
      maxByFarmMats,
      missingManual,
      missingFarmMats,
      manualInStorageOnly,
      anyFromStorage,
      totalBuyZeny,
      currentZeny,
      zenyShortfall,
      totalBuyWeight,
      totalMaterialsWeight,
      heavyForSingleBag,
      requiredTowns: [...requiredTowns],
      hasAnyBuy: lines.some((l) => l.willBuyQty > 0),
      canCraftNow: !missingManual && missingFarmMats.length === 0 && zenyShortfall === 0
        && lines.every((l) => l.shortfall === 0 || l.willBuyQty >= l.shortfall),
    };
  }

  function planPharmacyShoppingRoute(analysis, currentMapId, townsMap = {}) {
    const buys = (analysis?.lines || []).filter((l) => l.willBuyQty > 0 && l.shopChoice);
    if (!buys.length) return [];

    const cur = String(currentMapId || "");
    const isCurTown = Boolean(townsMap[cur]) || hasKafraStorage(cur);
    const townBuckets = new Map();
    const generalItems = [];

    for (const line of buys) {
      const entry = {
        itemId: line.itemId,
        name: line.name,
        qty: line.willBuyQty,
        weight: line.weight,
        shop: line.shopChoice.general ? undefined : line.shopChoice.shop,
        shopName: line.shopChoice.shopName,
        unitPrice: line.unitPrice,
        subtotal: line.subtotal,
        isManual: line.isManual,
        general: Boolean(line.shopChoice.general),
      };
      if (line.shopChoice.general) {
        generalItems.push(entry);
      } else {
        const t = String(line.shopChoice.town);
        if (!townBuckets.has(t)) townBuckets.set(t, []);
        townBuckets.get(t).push(entry);
      }
    }

    const townOrder = [...townBuckets.keys()].sort((a, b) => {
      if (a === cur) return -1;
      if (b === cur) return 1;
      const pref = ["aldebaran", "geffen", "prontera", "alberta"];
      const ia = pref.indexOf(a);
      const ib = pref.indexOf(b);
      if (ia !== -1 || ib !== -1) return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
      return a.localeCompare(b);
    });

    const stops = [];
    if (generalItems.length) {
      if (isCurTown && townOrder[0] === cur) {
        stops.push({
          town: cur,
          townName: townsMap[cur] || cur,
          needWarp: false,
          items: [...generalItems, ...townBuckets.get(cur)],
        });
        townOrder.shift();
      } else if (isCurTown) {
        stops.push({
          town: cur,
          townName: townsMap[cur] || cur,
          needWarp: false,
          items: [...generalItems],
        });
      } else if (townOrder.length > 0) {
        const firstTown = townOrder.shift();
        stops.push({
          town: firstTown,
          townName: townsMap[firstTown] || firstTown,
          needWarp: firstTown !== cur,
          items: [...generalItems, ...townBuckets.get(firstTown)],
        });
      } else {
        // Character is on a field map and only needs universal-shop items: warp to Aldebaran (cheapest Kafra 20Z)
        const fallbackTown = townsMap.aldebaran ? "aldebaran" : "prontera";
        stops.push({
          town: fallbackTown,
          townName: townsMap[fallbackTown] || fallbackTown,
          needWarp: true,
          items: [...generalItems],
        });
      }
    }

    for (const t of townOrder) {
      stops.push({
        town: t,
        townName: townsMap[t] || t,
        needWarp: t !== cur,
        items: townBuckets.get(t),
      });
    }
    return stops;
  }

  function computeWeightSafeBuyChunk(itemWeight, remainingQty, currentWeight, weightMax, maxPct = 0.85) {
    const rem = Math.max(0, Math.floor(Number(remainingQty) || 0));
    if (rem <= 0) return 0;
    const w = Math.max(0, Number(itemWeight) || 0);
    if (w <= 0) return Math.min(rem, SHOP_MAX_QTY);
    const capWeight = Math.max(0, Number(weightMax) || 2000) * Math.max(0.1, Math.min(0.98, maxPct));
    const freeWeight = Math.max(0, capWeight - Math.max(0, Number(currentWeight) || 0));
    const maxByWeight = Math.floor(freeWeight / w);
    return Math.min(rem, SHOP_MAX_QTY, Math.max(0, maxByWeight));
  }

  const exported = {
    MEDICINE_BOWL_ID,
    SHOP_MAX_QTY,
    CRAFT_BATCH_MAX,
    CRAFT_LOOP_MAX,
    KAFRA_STORAGE_FEES,
    hasKafraStorage,
    computeBuyUnitPrice,
    computePharmacyRateRange,
    extractCommandView,
    countBagUsable,
    countStorageUsable,
    pickBestShopForItem,
    analyzePharmacyRecipe,
    planPharmacyShoppingRoute,
    computeWeightSafeBuyChunk,
  };

  root.PQPharmacyAutoEnhancer = exported;
  if (typeof module === "object" && module.exports) {
    module.exports = exported;
  }

  if (typeof document === "undefined" || typeof window === "undefined" || !root.chrome?.runtime?.getURL) {
    return;
  }
  if (!/^https:\/\/playpq\.com$/i.test(window.location.origin)) {
    return;
  }

  let pharmacyCatalogCache = null;
  let allWeightsCache = null;
  let catalogLoading = null;
  let catalogForceTried = false;
  let liveSnapshot = null;
  let liveCharId = null;
  let liveStorage = null;
  let storageLoading = false;
  let storageFetchedCharId = null;
  const charIdByName = new Map();
  let snapshotFetchInflight = null;
  let enhancing = false;
  let scheduleTimer = 0;

  let selectedRecipeId = null;
  let targetQty = 10;
  let optAutoBuyShop = true;
  let optAutoBuyManual = false;
  let optUseStorage = true;
  let optSelfBuffs = false;
  let optReturnOrigin = false;
  let showNativeList = false;

  let running = false;
  let abortRequested = false;
  let statusNotice = null;
  let runLog = [];

  async function ensureCatalog() {
    if (pharmacyCatalogCache?.recipes?.length) return true;
    if (catalogLoading) return catalogLoading;
    catalogLoading = (async () => {
      try {
        let res = await chrome.runtime.sendMessage({
          type: "ro-vault:get-catalogs",
          keys: ["pharmacyCatalog", "toolsCatalog"],
        });
        let pcat = res?.ok && res.catalogs?.pharmacyCatalog?.recipes ? res.catalogs.pharmacyCatalog : null;
        let weights = res?.ok && res.catalogs?.toolsCatalog?.weights ? res.catalogs.toolsCatalog.weights : null;
        if ((!pcat || !pcat.recipes.length) && !catalogForceTried) {
          catalogForceTried = true;
          res = await chrome.runtime.sendMessage({
            type: "ro-vault:get-catalogs",
            keys: ["pharmacyCatalog", "toolsCatalog"],
            forceRefresh: true,
          });
          pcat = res?.ok && res.catalogs?.pharmacyCatalog?.recipes ? res.catalogs.pharmacyCatalog : pcat;
          weights = res?.ok && res.catalogs?.toolsCatalog?.weights ? res.catalogs.toolsCatalog.weights : weights;
        }
        if (pcat && pcat.recipes.length) pharmacyCatalogCache = pcat;
        if (weights) allWeightsCache = weights;
      } catch {}
      return Boolean(pharmacyCatalogCache?.recipes?.length);
    })().finally(() => {
      catalogLoading = null;
    });
    return catalogLoading;
  }

  function detectCurrentCharName() {
    const classicName = [...document.querySelectorAll(".xp-title .caption")]
      .map((caption) => {
        const t = caption.textContent.trim();
        return t.match(/^.+? - \[([^\]]+)\]\s+.+?\s+Lv\.\d+\s*\/\s*Job\s+\d+$/)?.[1]
          || t.match(/^P文字冒險Q - \[([^\]]+)\]/)?.[1];
      })
      .find(Boolean);
    if (classicName) return classicName;
    const nameNode = document.querySelector(
      '.ui2-avatar + div > b:first-child, .ui2-mstatus button[aria-label="打開完整狀態"] > b:first-child, b[class*="text-[var(--ink-name"]'
    );
    if (nameNode) {
      const modern = [...nameNode.childNodes]
        .filter((node) => node.nodeType === 3)
        .map((node) => node.textContent)
        .join("")
        .trim();
      if (modern) return modern;
    }
    return document.querySelector(".cz-brand-sub")?.textContent?.trim() || "";
  }

  async function resolveActiveCharId() {
    const curName = detectCurrentCharName() || String(liveSnapshot?.character?.name || "").trim();
    if (liveCharId && (!curName || !liveSnapshot?.character?.name || liveSnapshot.character.name === curName)) {
      return String(liveCharId);
    }
    if (curName && charIdByName.has(curName)) {
      liveCharId = String(charIdByName.get(curName));
      return liveCharId;
    }
    const res = await fetch("/api/characters", { credentials: "same-origin", signal: AbortSignal.timeout(8000) });
    if (!res.ok) return liveCharId ? String(liveCharId) : null;
    const data = await res.json();
    const chars = Array.isArray(data?.characters) ? data.characters : [];
    for (const ch of chars) {
      if (ch && ch.id != null && ch.name) charIdByName.set(String(ch.name), String(ch.id));
    }
    const hit = (curName && chars.find((c) => c && c.name === curName)) || chars[0];
    if (hit && hit.id != null) {
      liveCharId = String(hit.id);
      return liveCharId;
    }
    return liveCharId ? String(liveCharId) : null;
  }

  async function fetchFreshSnapshot(charId) {
    const res = await fetch(`/api/characters/${encodeURIComponent(charId)}?deferCatchup=1`, {
      credentials: "same-origin",
      signal: AbortSignal.timeout(12000),
    });
    if (!res.ok) throw new Error(`無法讀取角色狀態（HTTP ${res.status}）`);
    const data = await res.json();
    const { snapshot } = extractCommandView(data);
    if (!snapshot?.character) throw new Error("伺服器未回傳角色快照");
    liveSnapshot = snapshot;
    liveCharId = String(charId);
    return snapshot;
  }

  async function fetchFreshStorage(silent = false) {
    if (storageLoading) return liveStorage;
    storageLoading = true;
    try {
      const res = await fetch("/api/storage", {
        credentials: "same-origin",
        signal: AbortSignal.timeout(12000),
      });
      if (!res.ok) {
        if (!silent) throw new Error(`無法讀取倉庫資料（HTTP ${res.status}）`);
        return liveStorage;
      }
      const data = await res.json();
      if (data?.storage && typeof data.storage === "object") {
        liveStorage = data.storage;
        storageFetchedCharId = liveCharId || "__loaded__";
      }
      return liveStorage;
    } finally {
      storageLoading = false;
    }
  }

  async function ensureFallbackData() {
    if (snapshotFetchInflight) return;
    const needSnap = !liveSnapshot?.character || !liveCharId;
    const needStor = !liveStorage && storageFetchedCharId !== (liveCharId || "__loaded__");
    if (!needSnap && !needStor) return;
    snapshotFetchInflight = (async () => {
      try {
        if (needSnap) {
          const cid = await resolveActiveCharId();
          if (cid) await fetchFreshSnapshot(cid);
        }
        if (!liveStorage && Number(liveSnapshot?.character?.skills?.AM_PHARMACY || 0) >= 1) {
          await fetchFreshStorage(true);
        }
        scheduleEnhance();
      } catch {}
    })().finally(() => {
      snapshotFetchInflight = null;
    });
  }

  async function sendCharacterCommand(charId, command) {
    const maxAttempts = ["buy", "storageDeposit", "storageWithdraw", "craftBatch"].includes(command.type) ? 2 : 4;
    for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
      try {
        const commandId = globalThis.crypto?.randomUUID
          ? globalThis.crypto.randomUUID()
          : `${Date.now()}-${Math.random().toString(16).slice(2)}`;
        const res = await fetch(`/api/characters/${encodeURIComponent(charId)}/commands`, {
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
        const text = await res.text();
        let body = {};
        try { body = text ? JSON.parse(text) : {}; } catch {}
        if (res.ok) {
          const { view, snapshot, storage } = extractCommandView(body);
          if (snapshot?.character) {
            liveSnapshot = snapshot;
            liveCharId = String(charId);
          }
          if (storage) liveStorage = storage;
          if (view?.snapshot || snapshot) {
            try {
              window.postMessage({
                source: "ro-vault-cmd-view",
                characterId: String(charId),
                view: view?.snapshot ? view : { snapshot },
              }, window.location.origin);
            } catch {}
          }
          return { ok: true, snapshot, view, storage };
        }
        const code = body?.error?.code || `HTTP_${res.status}`;
        const message = body?.error?.message || `HTTP ${res.status}`;
        if (attempt + 1 < maxAttempts && (RETRYABLE_CODES.has(code) || [429, 502, 503, 504].includes(res.status))) {
          await new Promise((r) => setTimeout(r, 600 * (attempt + 1)));
          continue;
        }
        return { ok: false, error: message };
      } catch (err) {
        if (attempt + 1 < maxAttempts) {
          await new Promise((r) => setTimeout(r, 600 * (attempt + 1)));
          continue;
        }
        return { ok: false, error: err?.message || String(err) };
      }
    }
    return { ok: false, error: "伺服器忙碌，重試後仍未成功" };
  }

  function pushRunLog(msg) {
    runLog = [...runLog.slice(-5), msg];
    void enhanceProducePanel(true);
  }

  async function depositBagItemToStorage(charId, itemId, maxQty = Infinity) {
    const worn = getEquippedUidSet(liveSnapshot);
    const items = [];
    let left = maxQty;
    for (const st of Array.isArray(liveSnapshot?.inventory) ? liveSnapshot.inventory : []) {
      if (!st || Number(st.itemId) !== Number(itemId) || st.locked || worn.has(st.uid) || !(st.qty > 0)) continue;
      const take = Math.min(Math.floor(Number(st.qty)), left);
      if (take > 0) {
        items.push({ uid: st.uid, qty: take });
        left -= take;
        if (left <= 0) break;
      }
    }
    if (!items.length) return { ok: true, deposited: 0 };
    const r = await sendCharacterCommand(charId, { type: "storageDeposit", items });
    if (!r.ok) return { ok: false, error: r.error };
    if (!r.snapshot?.character) await fetchFreshSnapshot(charId);
    const deposited = items.reduce((a, x) => a + x.qty, 0);
    return { ok: true, deposited };
  }

  async function offloadHeavyRecipeMatsToStorage(charId, recipe, excludeManualIds, targetWeightPct = 48) {
    if (!hasKafraStorage(liveSnapshot?.mapId)) return true;
    const matIds = new Set([
      ...(recipe?.mats || []).filter((m) => m.qty > 0).map((m) => Number(m.item)),
      Number(pharmacyCatalogCache?.toolId) || MEDICINE_BOWL_ID,
    ]);
    for (const id of excludeManualIds) matIds.delete(id);

    const worn = getEquippedUidSet(liveSnapshot);
    const toDeposit = [];
    let wInfo = estimateBagWeight(liveSnapshot, allWeightsCache);
    if (wInfo.weightPct < targetWeightPct) return true;

    const candidates = (Array.isArray(liveSnapshot?.inventory) ? liveSnapshot.inventory : [])
      .filter((st) => st && matIds.has(Number(st.itemId)) && !st.locked && !worn.has(st.uid) && st.qty > 0)
      .map((st) => ({
        uid: st.uid,
        itemId: Number(st.itemId),
        qty: Math.floor(Number(st.qty)),
        w: Number(allWeightsCache?.[String(st.itemId)] ?? pharmacyCatalogCache?.items?.[String(st.itemId)]?.w ?? 0),
      }))
      .sort((a, b) => (b.w * b.qty) - (a.w * a.qty));

    let curW = wInfo.bagWeight;
    const targetW = wInfo.weightMax * (targetWeightPct / 100);
    for (const c of candidates) {
      if (curW < targetW) break;
      if (c.w <= 0) continue;
      const needFree = curW - targetW;
      const depQty = Math.min(c.qty, Math.max(1, Math.ceil(needFree / c.w)));
      toDeposit.push({ uid: c.uid, qty: depQty });
      curW -= depQty * c.w;
    }
    if (!toDeposit.length) return estimateBagWeight(liveSnapshot, allWeightsCache).weightPct < targetWeightPct;

    pushRunLog("將超重材料先存入倉庫（維持負重 <50% 以回 SP）…");
    const r = await sendCharacterCommand(charId, { type: "storageDeposit", items: toDeposit });
    if (!r.ok) throw new Error(`存入倉庫失敗：${r.error}`);
    if (!r.snapshot?.character) await fetchFreshSnapshot(charId);
    return estimateBagWeight(liveSnapshot, allWeightsCache).weightPct < targetWeightPct;
  }

  async function runPharmacyAutomation(mode = "buy_and_brew") {
    if (running || !pharmacyCatalogCache?.recipes?.length) return;
    running = true;
    abortRequested = false;
    runLog = [];
    statusNotice = { tone: "busy", text: mode === "buy_only" ? "準備自動採買商店材料…" : "準備自動採買並開始藥水製作…" };
    await enhanceProducePanel(true);

    try {
      const charId = await resolveActiveCharId();
      if (!charId) throw new Error("無法確認目前角色 ID，請稍後再試");
      await fetchFreshSnapshot(charId);
      if (optUseStorage) {
        pushRunLog("讀取最新倉庫庫存…");
        await fetchFreshStorage(true);
      }

      const c = liveSnapshot?.character;
      if (!c) throw new Error("無法讀取角色資料");
      if (liveSnapshot.activity === "dead") throw new Error("角色處於死亡狀態，無法執行");
      if (mode === "buy_and_brew" && liveSnapshot.craftBatch) {
        throw new Error("目前已有進行中的批次製作，請先按「停止批次製作」");
      }

      const recipe = getLearnedRecipes().find((r) => r.item === selectedRecipeId) || getLearnedRecipes()[0];
      if (!recipe) throw new Error("尚未學會可用的藥水製作配方");

      const maxQty = optUseStorage ? CRAFT_LOOP_MAX : CRAFT_BATCH_MAX;
      const qty = Math.max(1, Math.min(maxQty, Math.floor(Number(targetQty) || 1)));
      const analysis = analyzePharmacyRecipe(liveSnapshot, liveStorage, pharmacyCatalogCache, recipe, qty, {
        useStorage: optUseStorage,
        autoBuyShop: optAutoBuyShop,
        autoBuyManual: optAutoBuyManual,
      });

      if (analysis.zenyShortfall > 0) {
        throw new Error(`Zeny 不足（採買需 ${analysis.totalBuyZeny.toLocaleString()} Z，尚差 ${analysis.zenyShortfall.toLocaleString()} Z）`);
      }
      if (mode === "buy_and_brew") {
        if (analysis.missingManual) {
          throw new Error("缺少製作說明書，請先購買或勾選「缺製作說明書時自動購買」");
        }
        if (analysis.missingFarmMats.length > 0) {
          const missTxt = analysis.missingFarmMats.map((m) => `${m.name}缺${m.shortfall}`).join("、");
          throw new Error(`非商店材料不足：${missTxt}`);
        }
        if (!analysis.canCraftNow) {
          throw new Error("仍有缺少的材料未勾選自動採買");
        }
      }

      const originMap = String(liveSnapshot.mapId || "");
      const townsMap = pharmacyCatalogCache.towns || {};
      const route = planPharmacyShoppingRoute(analysis, originMap, townsMap);

      // Stop hunting before warping / buying / brewing
      if (liveSnapshot.activity && liveSnapshot.activity !== "stopped") {
        pushRunLog("停止目前掛機…");
        const stopRes = await sendCharacterCommand(charId, { type: "stop" });
        if (!stopRes.ok) throw new Error(`停止掛機失敗：${stopRes.error}`);
        if (!stopRes.snapshot?.character) await fetchFreshSnapshot(charId);
      }

      let totalBoughtItems = 0;
      let totalSpentEstimate = 0;
      const needStorageDuringShop = Boolean(optUseStorage && (analysis.heavyForSingleBag || analysis.anyFromStorage));

      for (const stop of route) {
        if (abortRequested) throw new Error("已手動停止");
        if (stop.town && liveSnapshot.mapId !== stop.town) {
          pushRunLog(`傳送至 ${stop.townName}…`);
          const mv = await sendCharacterCommand(charId, { type: "selectMap", mapId: stop.town });
          if (!mv.ok) throw new Error(`傳送至 ${stop.townName} 失敗：${mv.error}`);
          if (!mv.snapshot?.character) await fetchFreshSnapshot(charId);
        }

        for (const item of stop.items) {
          if (abortRequested) throw new Error("已手動停止");
          let remaining = item.qty;
          const canDepositHere = optUseStorage && hasKafraStorage(liveSnapshot.mapId);
          while (remaining > 0) {
            if (abortRequested) throw new Error("已手動停止");
            let wInfo = estimateBagWeight(liveSnapshot, allWeightsCache);
            let chunk = computeWeightSafeBuyChunk(item.weight, remaining, wInfo.bagWeight, wInfo.weightMax, 0.85);
            if (chunk <= 0 && canDepositHere) {
              const freed = await offloadHeavyRecipeMatsToStorage(
                charId,
                recipe,
                new Set(recipe.mats.filter((m) => m.qty === 0).map((m) => m.item)),
                45
              );
              if (freed) {
                wInfo = estimateBagWeight(liveSnapshot, allWeightsCache);
                chunk = computeWeightSafeBuyChunk(item.weight, remaining, wInfo.bagWeight, wInfo.weightMax, 0.85);
              }
            }
            if (chunk <= 0) {
              throw new Error(
                canDepositHere
                  ? `購買「${item.name}」時背包負重不足，請先整理背包非製作物品`
                  : `購買「${item.name}」時背包負重不足，請勾選「使用倉庫」或減少製作數量`
              );
            }

            const cmd = { type: "buy", itemId: item.itemId, qty: chunk };
            if (item.shop) cmd.shop = item.shop;
            pushRunLog(`購買 ${item.name} ×${chunk.toLocaleString()}（${item.shopName}）…`);
            const buyRes = await sendCharacterCommand(charId, cmd);
            if (!buyRes.ok) throw new Error(`購買 ${item.name} 失敗：${buyRes.error}`);
            if (!buyRes.snapshot?.character) await fetchFreshSnapshot(charId);

            remaining -= chunk;
            totalBoughtItems += chunk;
            totalSpentEstimate += chunk * item.unitPrice;

            const postWeight = estimateBagWeight(liveSnapshot, allWeightsCache);
            if (!item.isManual && canDepositHere && (remaining > 0 || (needStorageDuringShop && postWeight.weightPct >= 45))) {
              pushRunLog(`將 ${item.name} 存入倉庫（目前負重 ${Math.round(postWeight.weightPct)}%）…`);
              const dep = await depositBagItemToStorage(charId, item.itemId, chunk);
              if (!dep.ok) throw new Error(`存入倉庫失敗：${dep.error}`);
            }
            if (remaining > 0) await new Promise((r) => setTimeout(r, 90));
          }
        }
      }

      if (abortRequested) throw new Error("已手動停止");

      if (optReturnOrigin && hasKafraStorage(originMap) && liveSnapshot.mapId !== originMap) {
        pushRunLog(`返回原城鎮 ${townsMap[originMap] || originMap}…`);
        const back = await sendCharacterCommand(charId, { type: "selectMap", mapId: originMap });
        if (!back.ok) throw new Error(`返回原城鎮失敗：${back.error}`);
        if (!back.snapshot?.character) await fetchFreshSnapshot(charId);
      }

      if (mode === "buy_only") {
        if (optUseStorage) await fetchFreshStorage(true);
        statusNotice = {
          tone: "ok",
          text: totalBoughtItems > 0
            ? `✓ 採買完成：共購入 ${totalBoughtItems.toLocaleString()} 件道具（約 ${totalSpentEstimate.toLocaleString()} Z）`
            : "✓ 商店材料皆已齊全，無需採買",
        };
        return;
      }

      // Ensure character is in a town (and Kafra town if storage loop enabled)
      const curMap = String(liveSnapshot.mapId || "");
      const inTown = Boolean(townsMap[curMap]) || hasKafraStorage(curMap);
      if (!inTown || (optUseStorage && !hasKafraStorage(curMap))) {
        const dest = hasKafraStorage(originMap) ? originMap : "aldebaran";
        pushRunLog(`前往有倉庫的城鎮 ${townsMap[dest] || dest} 準備製作…`);
        const mv = await sendCharacterCommand(charId, { type: "selectMap", mapId: dest });
        if (!mv.ok) throw new Error(`前往城鎮失敗：${mv.error}`);
        if (!mv.snapshot?.character) await fetchFreshSnapshot(charId);
      }

      // Ensure recipe manual (qty === 0) is present in bag (withdraw from storage if stored there)
      const manualMats = recipe.mats.filter((m) => m.qty === 0);
      for (const mm of manualMats) {
        if (countBagUsable(liveSnapshot, mm.item) < 1) {
          await fetchFreshStorage(true);
          const stack = (liveStorage?.items || []).find((st) => st && Number(st.itemId) === mm.item && !st.locked && st.qty > 0);
          if (!stack) throw new Error(`背包與倉庫都找不到「${pharmacyCatalogCache.items?.[String(mm.item)]?.n || `#${mm.item}`}」`);
          pushRunLog(`從倉庫取出製作說明書…`);
          const wd = await sendCharacterCommand(charId, { type: "storageWithdraw", items: [{ sid: stack.sid, qty: 1 }] });
          if (!wd.ok) throw new Error(`取出說明書失敗：${wd.error}`);
          if (!wd.snapshot?.character) await fetchFreshSnapshot(charId);
        }
      }

      // Ensure bag weight < 50% before sitting batch craft so SP can regenerate!
      const wBeforeCraft = estimateBagWeight(liveSnapshot, allWeightsCache);
      if (wBeforeCraft.weightPct >= 50) {
        if (optUseStorage && hasKafraStorage(liveSnapshot.mapId)) {
          const okLight = await offloadHeavyRecipeMatsToStorage(
            charId,
            recipe,
            new Set(manualMats.map((m) => m.item)),
            48
          );
          if (!okLight) {
            throw new Error(`目前負重 ${Math.round(estimateBagWeight(liveSnapshot, allWeightsCache).weightPct)}% ≥ 50%，無法自然回 SP；請先存倉其他物品`);
          }
        } else {
          throw new Error(`目前負重 ${Math.round(wBeforeCraft.weightPct)}% ≥ 50%，請先減輕負重或勾選「使用倉庫」`);
        }
      }

      const useLoop = Boolean(optUseStorage && hasKafraStorage(liveSnapshot.mapId));
      const craftCmd = {
        type: "craftBatch",
        itemId: recipe.item,
        qty,
        ...(useLoop ? { store: true, fetch: true } : {}),
        ...(optSelfBuffs ? { buffs: true } : {}),
      };
      pushRunLog(`啟動坐下批次製作「${recipe.name} ×${qty.toLocaleString()}」…`);
      const craftRes = await sendCharacterCommand(charId, craftCmd);
      if (!craftRes.ok) throw new Error(`啟動批次製作失敗：${craftRes.error}`);
      if (!craftRes.snapshot?.character) await fetchFreshSnapshot(charId);
      if (optUseStorage) await fetchFreshStorage(true);

      const buySummary = totalBoughtItems > 0
        ? `已採買 ${totalBoughtItems.toLocaleString()} 件（約 ${totalSpentEstimate.toLocaleString()} Z），`
        : "";
      statusNotice = {
        tone: "ok",
        text: `✓ ${buySummary}已啟動坐下批次製作「${recipe.name} ×${qty.toLocaleString()}」${useLoop ? "（含倉庫自動存／領）" : ""}`,
      };
    } catch (err) {
      statusNotice = { tone: "error", text: err?.message || String(err) };
    } finally {
      running = false;
      abortRequested = false;
      await enhanceProducePanel(true);
    }
  }

  function getLearnedRecipes() {
    const lv = Math.floor(Number(liveSnapshot?.character?.skills?.AM_PHARMACY) || 0);
    if (lv < 1 || !Array.isArray(pharmacyCatalogCache?.recipes)) return [];
    return pharmacyCatalogCache.recipes.filter((r) => lv >= (r.skillLv || 1));
  }

  function findProduceGroup() {
    for (const g of document.querySelectorAll(".xp-group")) {
      if (g.dataset.pqPharm) continue;
      const leg = g.querySelector(":scope > .legend");
      if (leg && leg.textContent.trim() === "製作") {
        return { group: g, legend: leg };
      }
    }
    return null;
  }

  function renderPharmacyAutoBox(panelInfo) {
    const { group, legend } = panelInfo;
    let box = group.querySelector(':scope > .pq-pharm-box[data-pq-pharm="panel"]');

    const learned = getLearnedRecipes();
    if (!liveSnapshot?.character || learned.length === 0) {
      group.classList.remove("pq-pharm-replace-native");
      if (box) box.remove();
      return;
    }

    const skills = liveSnapshot.character.skills || {};
    const hasOtherProduceSkill = [
      "ASC_CDP", "AL_HOLYWATER", "SA_CREATECON",
      "BS_IRON", "BS_STEEL", "BS_ENCHANTEDSTONE",
      "BS_DAGGER", "BS_SWORD", "BS_TWOHANDSWORD", "BS_AXE", "BS_MACE", "BS_KNUCKLE", "BS_SPEAR",
    ].some((sk) => Number(skills[sk] || 0) > 0);
    group.classList.toggle("pq-pharm-replace-native", !showNativeList && !hasOtherProduceSkill);

    if (!selectedRecipeId || !learned.some((r) => r.item === selectedRecipeId)) {
      selectedRecipeId = learned[0].item;
    }
    const recipe = learned.find((r) => r.item === selectedRecipeId) || learned[0];
    const maxQtyCap = optUseStorage ? CRAFT_LOOP_MAX : CRAFT_BATCH_MAX;
    if (targetQty > maxQtyCap) targetQty = maxQtyCap;
    if (targetQty < 1) targetQty = 1;

    const analysis = analyzePharmacyRecipe(liveSnapshot, liveStorage, pharmacyCatalogCache, recipe, targetQty, {
      useStorage: optUseStorage,
      autoBuyShop: optAutoBuyShop,
      autoBuyManual: optAutoBuyManual,
    });
    const route = planPharmacyShoppingRoute(analysis, liveSnapshot.mapId, pharmacyCatalogCache.towns || {});
    const activeBatch = liveSnapshot.craftBatch || null;
    const weightInfo = estimateBagWeight(liveSnapshot, allWeightsCache);

    if (!box) {
      box = document.createElement("div");
      box.className = "xp-sunken pq-pharm-box";
      box.dataset.pqPharm = "panel";
      legend.insertAdjacentElement("afterend", box);
    }

    const sig = JSON.stringify([
      liveCharId,
      recipe.item,
      targetQty,
      optAutoBuyShop,
      optAutoBuyManual,
      optUseStorage,
      optSelfBuffs,
      optReturnOrigin,
      showNativeList,
      hasOtherProduceSkill,
      running,
      storageLoading,
      Boolean(liveStorage),
      liveSnapshot.mapId,
      liveSnapshot.activity,
      liveSnapshot.character.zeny,
      Math.round(weightInfo.weightPct),
      activeBatch ? [activeBatch.itemId, activeBatch.remaining, activeBatch.made, activeBatch.failed] : null,
      analysis.lines.map((l) => [l.itemId, l.bag, l.stored, l.shortfall, l.willBuyQty, l.subtotal]),
      statusNotice,
      runLog,
    ]);
    if (box.dataset.pqPharmSig === sig && box.firstElementChild) return;
    box.dataset.pqPharmSig = sig;
    box.replaceChildren();

    // Header
    const head = document.createElement("div");
    head.className = "pq-pharm-head";
    const titleWrap = document.createElement("div");
    titleWrap.className = "pq-pharm-title-wrap";
    const title = document.createElement("strong");
    title.textContent = "藥水製作自動化";
    const badge = document.createElement("span");
    badge.className = `pq-pharm-badge${running ? " is-run" : activeBatch ? " is-batch" : ""}`;
    badge.textContent = running
      ? "採買執行中…"
      : activeBatch
        ? `批次製作中（剩 ${activeBatch.remaining}）`
        : "自動採買商店材料";
    titleWrap.append(title, badge);

    const headRight = document.createElement("div");
    headRight.className = "pq-pharm-head-btns";
    const reloadStorBtn = document.createElement("button");
    reloadStorBtn.type = "button";
    reloadStorBtn.className = "xp-btn small";
    reloadStorBtn.disabled = running || storageLoading;
    reloadStorBtn.textContent = storageLoading ? "讀取倉庫…" : (liveStorage ? "更新倉庫" : "讀取倉庫");
    reloadStorBtn.addEventListener("click", async () => {
      await fetchFreshStorage(true);
      void enhanceProducePanel(true);
    });

    if (!hasOtherProduceSkill) {
      const toggleBtn = document.createElement("button");
      toggleBtn.type = "button";
      toggleBtn.className = "xp-btn small";
      toggleBtn.textContent = showNativeList ? "隱藏原生" : "原生清單";
      toggleBtn.addEventListener("click", () => {
        showNativeList = !showNativeList;
        void enhanceProducePanel(true);
      });
      headRight.append(reloadStorBtn, toggleBtn);
    } else {
      headRight.append(reloadStorBtn);
    }
    head.append(titleWrap, headRight);
    box.append(head);

    // Row 1: Recipe selector + Target qty + Quick presets
    const ctrlRow = document.createElement("div");
    ctrlRow.className = "pq-pharm-ctrl-row";

    const sel = document.createElement("select");
    sel.className = "xp-input pq-pharm-select";
    sel.disabled = running;
    sel.setAttribute("aria-label", "選擇自動製作藥水配方");
    for (const r of learned) {
      const opt = document.createElement("option");
      opt.value = String(r.item);
      const rateR = computePharmacyRateRange(liveSnapshot, r.item);
      const rateTxt = rateR.min === rateR.max ? `${rateR.min}%` : `${rateR.min}-${rateR.max}%`;
      const probe = analyzePharmacyRecipe(liveSnapshot, liveStorage, pharmacyCatalogCache, r, 1, { useStorage: optUseStorage });
      const capTxt = probe.maxByFarmMats != null ? ` · 掉落材可做 ${probe.maxByFarmMats}` : " · 全商店材";
      opt.textContent = `${r.name}（${rateTxt}${capTxt}）`;
      if (r.item === recipe.item) opt.selected = true;
      sel.append(opt);
    }
    sel.addEventListener("change", () => {
      selectedRecipeId = Number(sel.value);
      statusNotice = null;
      void enhanceProducePanel(true);
    });

    const qtyWrap = document.createElement("div");
    qtyWrap.className = "pq-pharm-qty-wrap";
    const qtyLbl = document.createElement("span");
    qtyLbl.textContent = "數量";
    const qtyIn = document.createElement("input");
    qtyIn.type = "number";
    qtyIn.min = "1";
    qtyIn.max = String(maxQtyCap);
    qtyIn.className = "xp-input pq-pharm-qty-in";
    qtyIn.value = String(targetQty);
    qtyIn.disabled = running;
    qtyIn.setAttribute("aria-label", "自動製作目標數量");
    qtyIn.addEventListener("change", () => {
      targetQty = Math.max(1, Math.min(maxQtyCap, Math.floor(Number(qtyIn.value) || 1)));
      statusNotice = null;
      void enhanceProducePanel(true);
    });
    qtyWrap.append(qtyLbl, qtyIn);

    const presetsWrap = document.createElement("div");
    presetsWrap.className = "pq-pharm-presets";
    const presetList = [10, 50, 100, 500];
    for (const n of presetList) {
      const b = document.createElement("button");
      b.type = "button";
      b.className = `xp-btn small pq-pharm-preset${targetQty === n ? " is-active" : ""}`;
      b.disabled = running;
      b.textContent = String(n);
      b.addEventListener("click", () => {
        targetQty = Math.min(maxQtyCap, n);
        statusNotice = null;
        void enhanceProducePanel(true);
      });
      presetsWrap.append(b);
    }
    if (analysis.maxByFarmMats != null && analysis.maxByFarmMats > 0) {
      const maxBtn = document.createElement("button");
      maxBtn.type = "button";
      maxBtn.className = `xp-btn small pq-pharm-preset${targetQty === Math.min(maxQtyCap, analysis.maxByFarmMats) ? " is-active" : ""}`;
      maxBtn.disabled = running;
      maxBtn.textContent = `全做(${Math.min(maxQtyCap, analysis.maxByFarmMats)})`;
      maxBtn.addEventListener("click", () => {
        targetQty = Math.min(maxQtyCap, analysis.maxByFarmMats);
        statusNotice = null;
        void enhanceProducePanel(true);
      });
      presetsWrap.append(maxBtn);
    }

    ctrlRow.append(sel, qtyWrap, presetsWrap);
    box.append(ctrlRow);

    // Row 2: Material & shopping breakdown table
    const table = document.createElement("div");
    table.className = "pq-pharm-mat-list";
    for (const l of analysis.lines) {
      const row = document.createElement("div");
      row.className = `pq-pharm-mat-row${l.shortfall > 0 && !l.shopBuyable ? " is-missing" : ""}${l.willBuyQty > 0 ? " is-buy" : ""}`;

      const nameEl = document.createElement("span");
      nameEl.className = "pq-pharm-mat-name";
      nameEl.textContent = `${l.name}${l.isManual ? "（說明書）" : l.isTool ? "（工具）" : ""}`;

      const countEl = document.createElement("span");
      countEl.className = "pq-pharm-mat-cnt";
      countEl.textContent = optUseStorage && liveStorage
        ? `有 ${l.bag}+倉${l.stored} / 需 ${l.needed}`
        : `有 ${l.bag} / 需 ${l.needed}`;

      const srcEl = document.createElement("span");
      srcEl.className = "pq-pharm-mat-src";
      if (l.shortfall === 0) {
        srcEl.classList.add("is-ok");
        srcEl.textContent = l.isManual && l.bag < 1 && l.stored >= 1 ? "✓ 倉庫取出" : "✓ 齊全";
      } else if (l.willBuyQty > 0) {
        const place = l.shopChoice.general ? "通用商店" : (l.shopChoice.townName || l.shopChoice.town);
        srcEl.classList.add("is-shop");
        srcEl.textContent = `買 ${l.willBuyQty.toLocaleString()}（${place} · ${l.subtotal.toLocaleString()} Z）`;
      } else if (l.shopBuyable && l.isManual) {
        srcEl.classList.add("is-warn");
        srcEl.textContent = `缺說明書（${l.unitPrice.toLocaleString()} Z，未勾自動買）`;
      } else if (l.shopBuyable) {
        srcEl.classList.add("is-warn");
        srcEl.textContent = `缺 ${l.shortfall}（未勾自動採買）`;
      } else {
        srcEl.classList.add("is-danger");
        srcEl.textContent = `缺 ${l.shortfall}（非商店掉落物）`;
      }

      row.append(nameEl, countEl, srcEl);
      table.append(row);
    }
    box.append(table);

    // Summary line: total Zeny + towns route + rate
    const sumRow = document.createElement("div");
    sumRow.className = "pq-pharm-summary";
    const rateTxt = analysis.rate.min === analysis.rate.max ? `${analysis.rate.min}%` : `${analysis.rate.min}–${analysis.rate.max}%`;
    const routeTxt = route.length
      ? `採買路線：${route.map((s) => `${s.townName}(${s.items.length}項)`).join(" → ")}`
      : "商店材料皆齊全，免傳送採買";
    sumRow.textContent = `預估成功率 ${rateTxt} · 採買費 ${analysis.totalBuyZeny.toLocaleString()} Z（持有 ${analysis.currentZeny.toLocaleString()} Z） · ${routeTxt}`;
    box.append(sumRow);

    // Warnings (farm mat short / zeny short)
    if (analysis.missingFarmMats.length > 0) {
      const warn = document.createElement("div");
      warn.className = "pq-pharm-warn";
      const txt = document.createElement("span");
      txt.textContent = `⚠ 非商店材料不足：${analysis.missingFarmMats.map((m) => `${m.name}缺 ${m.shortfall}`).join("、")}`;
      warn.append(txt);
      if (analysis.maxByFarmMats != null && analysis.maxByFarmMats > 0) {
        const fixBtn = document.createElement("button");
        fixBtn.type = "button";
        fixBtn.className = "xp-btn small";
        fixBtn.disabled = running;
        fixBtn.textContent = `改為最多可做 ${analysis.maxByFarmMats} 個`;
        fixBtn.addEventListener("click", () => {
          targetQty = Math.min(maxQtyCap, analysis.maxByFarmMats);
          statusNotice = null;
          void enhanceProducePanel(true);
        });
        warn.append(fixBtn);
      }
      box.append(warn);
    } else if (analysis.zenyShortfall > 0) {
      const warn = document.createElement("div");
      warn.className = "pq-pharm-warn";
      warn.textContent = `⚠ Zeny 不足：還差 ${analysis.zenyShortfall.toLocaleString()} Z（不含傳送與倉庫費）`;
      box.append(warn);
    }

    // Options checkboxes
    const optGrid = document.createElement("div");
    optGrid.className = "pq-pharm-opts";
    const mkOpt = (checked, text, onChange) => {
      const lbl = document.createElement("label");
      lbl.className = "pq-pharm-check";
      const cb = document.createElement("input");
      cb.type = "checkbox";
      cb.checked = checked;
      cb.disabled = running;
      cb.addEventListener("change", () => {
        onChange(cb.checked);
        statusNotice = null;
        void enhanceProducePanel(true);
      });
      lbl.append(cb, document.createTextNode(text));
      return lbl;
    };
    optGrid.append(
      mkOpt(optAutoBuyShop, "自動採買商店材料（藥缽／空瓶／空試管／藥水等）", (v) => { optAutoBuyShop = v; }),
      mkOpt(optAutoBuyManual, "缺製作說明書時自動購買（10萬–24萬 Z）", (v) => { optAutoBuyManual = v; }),
      mkOpt(optUseStorage, "優先使用倉庫並搭配倉庫來回（超重自動分批買＋存倉）", (v) => { optUseStorage = v; }),
      mkOpt(optSelfBuffs, "坐下批次時自動補放對自己的輔助增益", (v) => { optSelfBuffs = v; }),
      mkOpt(optReturnOrigin, "採買完自動傳回原本城鎮", (v) => { optReturnOrigin = v; })
    );
    box.append(optGrid);

    // Action buttons
    const actions = document.createElement("div");
    actions.className = "pq-pharm-actions";

    const goBtn = document.createElement("button");
    goBtn.type = "button";
    goBtn.className = "xp-btn small pq-pharm-go-btn";
    goBtn.disabled = running || Boolean(activeBatch) || !analysis.canCraftNow;
    goBtn.textContent = running ? "執行中…" : "一鍵自動採買並開始製作";
    goBtn.addEventListener("click", () => { void runPharmacyAutomation("buy_and_brew"); });
    actions.append(goBtn);

    const buyOnlyBtn = document.createElement("button");
    buyOnlyBtn.type = "button";
    buyOnlyBtn.className = "xp-btn small";
    buyOnlyBtn.disabled = running || !analysis.hasAnyBuy || analysis.zenyShortfall > 0;
    buyOnlyBtn.textContent = "僅自動採買缺料";
    buyOnlyBtn.addEventListener("click", () => { void runPharmacyAutomation("buy_only"); });
    actions.append(buyOnlyBtn);

    if (running) {
      const stopBtn = document.createElement("button");
      stopBtn.type = "button";
      stopBtn.className = "xp-btn small pq-pharm-stop-btn";
      stopBtn.textContent = "停止自動化";
      stopBtn.addEventListener("click", () => {
        abortRequested = true;
        pushRunLog("正在中止…");
      });
      actions.append(stopBtn);
    }
    box.append(actions);

    if (runLog.length > 0 && running) {
      const logBox = document.createElement("div");
      logBox.className = "pq-pharm-log";
      logBox.textContent = runLog[runLog.length - 1];
      box.append(logBox);
    }
    if (statusNotice?.text) {
      const note = document.createElement("div");
      note.className = `pq-pharm-notice is-${statusNotice.tone || "ok"}`;
      note.textContent = statusNotice.text;
      box.append(note);
    }
  }

  async function enhanceProducePanel(force = false) {
    if (enhancing) return;
    const panelInfo = findProduceGroup();
    if (!panelInfo) return;

    const ok = await ensureCatalog();
    if (!ok) return;
    if (!liveSnapshot?.character || !liveCharId || !liveStorage) void ensureFallbackData();

    const freshInfo = findProduceGroup();
    if (!freshInfo) return;

    enhancing = true;
    try {
      renderPharmacyAutoBox(freshInfo);
    } finally {
      enhancing = false;
    }
  }

  function scheduleEnhance() {
    if (enhancing) return;
    if (scheduleTimer) return;
    scheduleTimer = window.setTimeout(() => {
      scheduleTimer = 0;
      void enhanceProducePanel(false);
    }, 45);
  }

  if (typeof chrome !== "undefined" && chrome.storage?.onChanged) {
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area === "local" && changes.pq_cat_meta_v1) {
        pharmacyCatalogCache = null;
        allWeightsCache = null;
        scheduleEnhance();
      }
    });
  }

  window.addEventListener("message", (event) => {
    if (event.source !== window || event.origin !== window.location.origin) return;
    const msg = event.data;
    if (!msg || msg.source !== "ro-vault-log-stream") return;
    if (msg.type === "characters" && Array.isArray(msg.characters)) {
      for (const ch of msg.characters) {
        if (ch && ch.id != null && ch.name) charIdByName.set(String(ch.name), String(ch.id));
      }
      return;
    }
    if (msg.type === "snapshot" && msg.snapshot && typeof msg.snapshot === "object") {
      const ch = msg.snapshot.character;
      const incomingId = msg.characterId ?? ch?.id ?? null;
      const nextId = incomingId != null ? String(incomingId) : liveCharId;
      if (nextId && ch?.name) charIdByName.set(String(ch.name), nextId);
      const charChanged = liveCharId && nextId && String(liveCharId) !== String(nextId);
      if (msg.snapshot.character && typeof msg.snapshot.character === "object") {
        liveSnapshot = msg.snapshot;
      } else if (liveSnapshot) {
        liveSnapshot = { ...liveSnapshot, ...msg.snapshot };
      }
      if (nextId) liveCharId = nextId;
      if (charChanged) {
        selectedRecipeId = null;
        statusNotice = null;
        runLog = [];
      }
      if (findProduceGroup()) scheduleEnhance();
    }
  });

  try {
    window.postMessage({ source: "ro-vault-ctx-req", type: "sync" }, window.location.origin);
  } catch {}

  const observer = new MutationObserver((mutations) => {
    if (enhancing) return;
    const info = findProduceGroup();
    if (!info) return;
    const existing = info.group.querySelector(':scope > .pq-pharm-box[data-pq-pharm="panel"]');
    if (!existing) {
      scheduleEnhance();
      return;
    }
    for (const m of mutations) {
      const t = m.target;
      if (!t || t.nodeType !== 1) continue;
      if (t.closest?.('[data-pq-pharm], [data-pq-sk], [data-pq-pet], [data-pq-bag-cfg], [data-pq-char], #pq-ctx-menu, #pq-ctx-toast')) continue;
      if (info.group.contains(t)) {
        scheduleEnhance();
        return;
      }
    }
  });

  observer.observe(document.body || document.documentElement, {
    childList: true,
    subtree: true,
    characterData: false,
  });

  if (findProduceGroup()) scheduleEnhance();
})(typeof globalThis !== "undefined" ? globalThis : this);
