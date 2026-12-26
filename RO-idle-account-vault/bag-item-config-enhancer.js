(function (root) {
  const M = root.QuickConfigModel;
  const RETRYABLE_CODES = new Set(["BUSY_CATCHING_UP", "SERVER_BUSY", "RATE_LIMITED", "REVISION_CONFLICT"]);
  const IMG_ID_RE = /\/(?:item|card|collection)\/(\d+)\.(?:png|webp|jpg|gif)(?:[?#]|$)/i;
  const MAX_POTION_LIST = 20;

  const RULE_OF = {
    hp: "hpPotion",
    sp: "spPotion",
    buff: "buffPotion",
  };

  const USE_META = {
    none: { label: "不自動用", short: "不用" },
    hp: { label: "HP 藥水", short: "HP藥水" },
    sp: { label: "SP 藥水", short: "SP藥水" },
    buff: { label: "增益藥水", short: "增益藥水" },
  };

  const PRESETS_BY_KIND = {
    buff: [
      { label: "1→3", below: 1, qty: 3 },
      { label: "2→5", below: 2, qty: 5 },
      { label: "5→10", below: 5, qty: 10 },
    ],
    potion: [
      { label: "20→100", below: 20, qty: 100 },
      { label: "50→200", below: 50, qty: 200 },
      { label: "100→300", below: 100, qty: 300 },
    ],
    ammo: [
      { label: "200→1000", below: 200, qty: 1000 },
      { label: "500→2000", below: 500, qty: 2000 },
      { label: "1000→3000", below: 1000, qty: 3000 },
    ],
    consumable: [
      { label: "5→30", below: 5, qty: 30 },
      { label: "10→60", below: 10, qty: 60 },
      { label: "20→100", below: 20, qty: 100 },
    ],
  };

  function getSupplyPresets(meta) {
    if (!meta) return PRESETS_BY_KIND.consumable;
    if (meta.c === "ammo") return PRESETS_BY_KIND.ammo;
    const uses = Array.isArray(meta.u) ? meta.u : [];
    if (uses.includes("hp") || uses.includes("sp")) return PRESETS_BY_KIND.potion;
    if (uses.includes("buff")) return PRESETS_BY_KIND.buff;
    return PRESETS_BY_KIND.consumable;
  }

  function resolveBagItemId({ itemName, imgSrc, snapshot, itemSupplyMeta, itemLabels } = {}) {
    if (typeof imgSrc === "string" && imgSrc) {
      const m = imgSrc.match(IMG_ID_RE);
      if (m) {
        const id = Number(m[1]);
        if (Number.isInteger(id) && id > 0) return id;
      }
    }
    const cleanName = String(itemName || "").trim();
    if (!cleanName) return null;

    const meta = itemSupplyMeta && typeof itemSupplyMeta === "object" ? itemSupplyMeta : {};
    const labelById = new Map();
    const idsByName = new Map();
    if (Array.isArray(itemLabels)) {
      for (const row of itemLabels) {
        if (!Array.isArray(row) || row.length < 2) continue;
        const id = Number(row[0]);
        const name = String(row[1] || "").trim();
        if (!Number.isInteger(id) || id <= 0 || !name) continue;
        labelById.set(id, name);
        let arr = idsByName.get(name);
        if (!arr) {
          arr = [];
          idsByName.set(name, arr);
        }
        arr.push(id);
      }
    }
    for (const [idStr, info] of Object.entries(meta)) {
      const id = Number(idStr);
      const name = String(info?.n || "").trim();
      if (!Number.isInteger(id) || id <= 0 || !name) continue;
      if (!labelById.has(id)) labelById.set(id, name);
      let arr = idsByName.get(name);
      if (!arr) {
        arr = [];
        idsByName.set(name, arr);
      }
      if (!arr.includes(id)) arr.push(id);
    }

    // 1. Prefer items currently in character's backpack (unambiguous for bag panel)
    const inv = Array.isArray(snapshot?.inventory) ? snapshot.inventory : [];
    const bagMatches = [];
    for (const st of inv) {
      if (!st || !st.itemId || !(Number(st.qty) > 0)) continue;
      const id = Number(st.itemId);
      const n = meta[String(id)]?.n || labelById.get(id) || "";
      if (n === cleanName && !bagMatches.includes(id)) bagMatches.push(id);
    }
    if (bagMatches.length === 1) return bagMatches[0];
    if (bagMatches.length > 1) {
      // Prefer non-equipment item if name collision ever occurs
      const nonEquip = bagMatches.find((id) => Boolean(meta[String(id)]));
      return nonEquip ?? bagMatches[0];
    }

    // 2. Fallback to catalog name map
    const candidates = idsByName.get(cleanName) || [];
    if (candidates.length === 1) return candidates[0];
    if (candidates.length > 1) {
      const nonEquip = candidates.find((id) => Boolean(meta[String(id)]));
      return nonEquip ?? candidates[0];
    }
    return null;
  }

  function readItemBagConfigState(snapshot, itemId, itemMeta) {
    const id = Number(itemId);
    const cfg = snapshot?.config && typeof snapshot.config === "object" ? snapshot.config : {};
    const meta = itemMeta && typeof itemMeta === "object" ? itemMeta : null;
    const allowedUses = Array.isArray(meta?.u) ? meta.u.filter((u) => u === "hp" || u === "sp" || u === "buff") : [];

    const hpItems = Array.isArray(cfg.hpPotion?.items) ? cfg.hpPotion.items.map(Number) : [];
    const spItems = Array.isArray(cfg.spPotion?.items) ? cfg.spPotion.items.map(Number) : [];
    const buffItems = Array.isArray(cfg.buffPotion?.items) ? cfg.buffPotion.items.map(Number) : [];

    let use = "none";
    if (hpItems.includes(id)) use = "hp";
    else if (spItems.includes(id)) use = "sp";
    else if (buffItems.includes(id)) use = "buff";

    const listsByUse = {
      hp: { items: hpItems, enabled: Boolean(cfg.hpPotion?.enabled), belowPercent: Number(cfg.hpPotion?.belowPercent) || 50 },
      sp: { items: spItems, enabled: Boolean(cfg.spPotion?.enabled), belowPercent: Number(cfg.spPotion?.belowPercent) || 25 },
      buff: { items: buffItems, enabled: Boolean(cfg.buffPotion?.enabled), belowPercent: 0 },
    };

    const activeListInfo = use !== "none" ? listsByUse[use] : null;
    const priorityIndex = activeListInfo ? activeListInfo.items.indexOf(id) : -1;
    const priorityRank = priorityIndex >= 0 ? priorityIndex + 1 : 0;

    const restockRule = (Array.isArray(cfg.restock) ? cfg.restock : []).find((r) => r && Number(r.itemId) === id) || null;
    const townBuyRule = (Array.isArray(cfg.townBuy) ? cfg.townBuy : []).find((r) => r && Number(r.itemId) === id) || null;
    const activeRule = townBuyRule || restockRule;
    const presets = getSupplyPresets(meta);
    const defPreset = presets[0] || { below: 5, qty: 30 };

    const inv = Array.isArray(snapshot?.inventory) ? snapshot.inventory : [];
    const bagQty = inv
      .filter((st) => st && Number(st.itemId) === id && !st.locked && Number(st.qty) > 0)
      .reduce((sum, st) => sum + Math.floor(Number(st.qty) || 0), 0);

    const hasQuiver = Boolean(M?.hasArrowQuiver?.(id));
    const autoBuy = cfg.autoBuy && typeof cfg.autoBuy === "object" ? cfg.autoBuy : {};
    const isAmmo = meta?.c === "ammo";
    const isGem = [715, 716, 717].includes(id);
    const isWing = id === 601 || id === 602;
    const isGlass = id === 611;
    const shopBuyable = Boolean(meta?.s);
    const canInstantPotion = (allowedUses.includes("hp") || allowedUses.includes("sp")) && shopBuyable;
    const gemRule = isGem
      ? (Array.isArray(autoBuy.gems) ? autoBuy.gems : []).find((g) => g && Number(g.itemId) === id) || null
      : null;

    const conflicts = [];
    if (Array.isArray(cfg.autoSell) && cfg.autoSell.some((v) => Number(v) === id)) conflicts.push("回城賣出");
    if (Array.isArray(cfg.autoDiscard) && cfg.autoDiscard.some((v) => Number(v) === id)) conflicts.push("丟棄清單");
    if (Array.isArray(cfg.autoStorage?.items) && cfg.autoStorage.items.some((v) => Number(v) === id)) conflicts.push("自動存倉");

    return {
      itemId: id,
      name: meta?.n || `#${id}`,
      category: meta?.c || "etc",
      canSupply: meta?.c !== "equipment",
      shopBuyable,
      shopPrice: meta?.p != null ? Number(meta.p) : null,
      bagQty,
      allowedUses,
      use,
      priorityIndex,
      priorityRank,
      listsByUse,
      useRestock: Boolean(restockRule),
      useTownBuy: Boolean(townBuyRule),
      below: Number.isFinite(Number(activeRule?.below)) && Number(activeRule?.below) > 0
        ? Math.floor(Number(activeRule.below))
        : defPreset.below,
      qty: Number.isFinite(Number(activeRule?.qty)) && Number(activeRule?.qty) > 0
        ? Math.floor(Number(activeRule.qty))
        : defPreset.qty,
      isAmmo,
      hasQuiver,
      packQuiver: Boolean(hasQuiver && townBuyRule && townBuyRule.pack !== undefined),
      packKeep: townBuyRule && Number.isFinite(Number(townBuyRule.pack))
        ? Math.max(0, Math.floor(Number(townBuyRule.pack)))
        : 0,
      autoOpenQuiver: Boolean(hasQuiver && Array.isArray(autoBuy.quivers) && autoBuy.quivers.some((v) => Number(v) === id)),
      quiverBelow: Number.isFinite(Number(autoBuy.quiverBelow)) && Number(autoBuy.quiverBelow) >= 0
        ? Math.floor(Number(autoBuy.quiverBelow))
        : 0,
      autoBuyArrow: Boolean(isAmmo && autoBuy.arrows?.enabled && Number(autoBuy.arrows?.itemId) === id),
      autoBuyArrowQty: Number.isFinite(Number(autoBuy.arrows?.qty)) && Number(autoBuy.arrows?.qty) > 0
        ? Math.floor(Number(autoBuy.arrows.qty))
        : 500,
      canInstantPotion,
      instantPotion: Boolean(Array.isArray(autoBuy.potions) && autoBuy.potions.some((v) => Number(v) === id)),
      isGem,
      instantGem: Boolean(gemRule),
      gemBelow: Number.isFinite(Number(gemRule?.below)) && Number(gemRule?.below) > 0 ? Math.floor(Number(gemRule.below)) : 20,
      gemUpTo: Number.isFinite(Number(gemRule?.upTo)) && Number(gemRule?.upTo) > 0 ? Math.floor(Number(gemRule.upTo)) : 100,
      isWing,
      instantWing: Boolean(isWing && autoBuy.wings),
      isGlass,
      instantGlass: Boolean(isGlass && autoBuy.glass),
      conflicts,
    };
  }

  function buildBagItemConfigPlan(model, snapshot, itemId, itemMeta, input = {}) {
    const id = Number(itemId);
    if (!model || !snapshot || typeof snapshot !== "object" || !snapshot.config || !Number.isInteger(id) || id <= 0) {
      return { ok: false, changed: false, commands: [], syncedProfiles: [], cleanedConflicts: [], note: "缺少角色設定或無效道具 ID" };
    }
    const meta = itemMeta && typeof itemMeta === "object" ? itemMeta : { c: "etc", u: [], s: 0 };
    if (meta.c === "equipment") {
      return { ok: false, changed: false, commands: [], syncedProfiles: [], cleanedConflicts: [], note: "裝備不支援藥水／補給設定" };
    }

    const allowedUses = Array.isArray(meta.u) ? meta.u.filter((u) => u === "hp" || u === "sp" || u === "buff") : [];
    const wantUse = input.use === "hp" || input.use === "sp" || input.use === "buff" ? input.use : "none";
    if (wantUse !== "none" && !allowedUses.includes(wantUse)) {
      return { ok: false, changed: false, commands: [], syncedProfiles: [], cleanedConflicts: [], note: `此道具無法設為${USE_META[wantUse]?.label || wantUse}` };
    }

    const shopBuyable = Boolean(meta.s);
    const wantRestock = Boolean(input.useRestock);
    const wantTownBuy = Boolean(input.useTownBuy) && shopBuyable;
    const cleanBelow = Math.max(1, Math.min(30000, Math.floor(Number(input.below) || 0)));
    const cleanQty = Math.max(1, Math.min(30000, Math.floor(Number(input.qty) || 0)));

    if ((wantRestock || wantTownBuy) && cleanQty < cleanBelow) {
      return { ok: false, changed: false, commands: [], syncedProfiles: [], cleanedConflicts: [], note: "補貨目標數量不可小於觸發門檻" };
    }

    const baseConfig = model.ensureDraftShape(snapshot.config);
    const draft = model.clone(baseConfig);

    // 1. Update potion role + exact priority rank (1-based)
    for (const [u, key] of Object.entries(RULE_OF)) {
      const rule = draft[key];
      const others = (Array.isArray(rule.items) ? rule.items : []).map(Number).filter((x) => x > 0 && x !== id);
      if (u === wantUse) {
        if (others.length >= MAX_POTION_LIST) {
          return { ok: false, changed: false, commands: [], syncedProfiles: [], cleanedConflicts: [], note: `${USE_META[u].label}清單已達上限（${MAX_POTION_LIST} 種）` };
        }
        const rawRank = Number(input.priorityRank);
        const targetIdx = Number.isFinite(rawRank) && rawRank >= 1
          ? Math.max(0, Math.min(others.length, Math.floor(rawRank) - 1))
          : others.length;
        const nextItems = others.slice();
        nextItems.splice(targetIdx, 0, id);
        rule.items = nextItems;
        if (input.listEnabled !== undefined) {
          rule.enabled = Boolean(input.listEnabled);
        }
        if ((u === "hp" || u === "sp") && input.belowPercent !== undefined) {
          const pct = Math.floor(Number(input.belowPercent));
          if (Number.isFinite(pct) && pct >= 1 && pct <= 99) {
            rule.belowPercent = pct;
          }
        }
      } else {
        rule.items = others;
      }
    }

    // Remove from autoBuy.potions if no longer an HP/SP potion (official invariant)
    if (wantUse !== "hp" && wantUse !== "sp") {
      draft.autoBuy.potions = (draft.autoBuy.potions || []).filter((x) => Number(x) !== id);
    } else if (shopBuyable && input.instantPotion !== undefined) {
      const cur = (draft.autoBuy.potions || []).map(Number).filter((x) => x > 0 && x !== id);
      draft.autoBuy.potions = input.instantPotion ? [...cur, id] : cur;
    }

    // 2. Update restock & townBuy (synchronized below / qty, preserving existing cond)
    const prevRestock = (draft.restock || []).find((r) => r && Number(r.itemId) === id);
    const prevTownBuy = (draft.townBuy || []).find((r) => r && Number(r.itemId) === id);
    const existingCond = prevTownBuy?.cond || prevRestock?.cond || null;
    const baseExtra = existingCond ? { cond: existingCond } : null;

    if (wantRestock) {
      draft.restock = model.upsertRestockRule(draft.restock, id, cleanBelow, cleanQty, baseExtra);
    } else {
      draft.restock = model.removeRestockRule(draft.restock, id);
    }

    const hasQuiver = Boolean(model.hasArrowQuiver?.(id));
    if (wantTownBuy) {
      const tbExtra = { ...(baseExtra || {}) };
      if (hasQuiver) {
        if (input.packQuiver) {
          tbExtra.pack = Math.max(0, Math.min(30000, Math.floor(Number(input.packKeep) || 0)));
        } else {
          tbExtra.pack = null;
        }
      }
      draft.townBuy = model.upsertRestockRule(draft.townBuy, id, cleanBelow, cleanQty, tbExtra);
    } else {
      draft.townBuy = model.removeRestockRule(draft.townBuy, id);
    }

    // 3. Arrow quiver auto-open & instant arrow auto-buy
    if (hasQuiver && input.autoOpenQuiver !== undefined) {
      const curQ = (draft.autoBuy.quivers || []).map(Number).filter((x) => x > 0 && x !== id);
      draft.autoBuy.quivers = input.autoOpenQuiver ? [...curQ, id] : curQ;
      if (input.autoOpenQuiver && input.quiverBelow !== undefined) {
        draft.autoBuy.quiverBelow = Math.max(0, Math.min(30000, Math.floor(Number(input.quiverBelow) || 0)));
      }
    }
    if (meta.c === "ammo" && input.autoBuyArrow !== undefined) {
      const curArrowId = Number(draft.autoBuy.arrows?.itemId || 0);
      if (input.autoBuyArrow) {
        const aQty = Math.max(1, Math.min(30000, Math.floor(Number(input.autoBuyArrowQty) || 500)));
        draft.autoBuy.arrows = { ...draft.autoBuy.arrows, enabled: true, itemId: id, qty: aQty };
      } else if (curArrowId === id) {
        draft.autoBuy.arrows = { ...draft.autoBuy.arrows, enabled: false };
      }
    }

    // 4. Special consumable instant auto-buy (gems / wings / magnifier)
    if ([715, 716, 717].includes(id) && input.instantGem !== undefined) {
      if (input.instantGem) {
        const gBelow = Math.max(1, Math.min(30000, Math.floor(Number(input.gemBelow) || 20)));
        const gUpTo = Math.max(1, Math.min(30000, Math.floor(Number(input.gemUpTo) || 100)));
        if (gUpTo < gBelow) {
          return { ok: false, changed: false, commands: [], syncedProfiles: [], cleanedConflicts: [], note: "魔力礦石補至數量不可小於觸發門檻" };
        }
        draft.autoBuy.gems = model.upsertGemRule(draft.autoBuy.gems, id, gBelow, gUpTo);
      } else {
        draft.autoBuy.gems = (draft.autoBuy.gems || []).filter((g) => g && Number(g.itemId) !== id);
      }
    }
    if ((id === 601 || id === 602) && input.instantWing !== undefined) {
      draft.autoBuy.wings = Boolean(input.instantWing);
    }
    if (id === 611 && input.instantGlass !== undefined) {
      draft.autoBuy.glass = Boolean(input.instantGlass);
    }

    // 5. Auto-clean conflicting autoSell / autoDiscard / autoStorage rules
    const cleanedConflicts = [];
    const hasActiveUseOrSupply = wantUse !== "none"
      || wantRestock
      || wantTownBuy
      || Boolean(input.instantPotion && (wantUse === "hp" || wantUse === "sp"))
      || Boolean(input.autoBuyArrow && meta.c === "ammo")
      || Boolean(input.instantGem && [715, 716, 717].includes(id));

    if (hasActiveUseOrSupply) {
      if (Array.isArray(draft.autoSell) && draft.autoSell.some((v) => Number(v) === id)) {
        draft.autoSell = draft.autoSell.filter((v) => Number(v) !== id);
        cleanedConflicts.push("回城賣出");
      }
      if (Array.isArray(draft.autoDiscard) && draft.autoDiscard.some((v) => Number(v) === id)) {
        draft.autoDiscard = draft.autoDiscard.filter((v) => Number(v) !== id);
        cleanedConflicts.push("丟棄清單");
      }
    }
    if (wantRestock && Array.isArray(draft.autoStorage?.items) && draft.autoStorage.items.some((v) => Number(v) === id)) {
      draft.autoStorage.items = draft.autoStorage.items.filter((v) => Number(v) !== id);
      if (draft.autoStorage.keep && Object.prototype.hasOwnProperty.call(draft.autoStorage.keep, id)) {
        delete draft.autoStorage.keep[id];
      }
      if (draft.autoStorage.items.length === 0) {
        draft.autoStorage.enabled = false;
      }
      cleanedConflicts.push("自動存倉");
    }

    const syncMode = model.recommendSyncMode(snapshot);
    const savePlan = model.buildSaveCommands(snapshot, baseConfig, draft, { syncMode });
    return {
      ok: true,
      changed: savePlan.commands.length > 0,
      commands: savePlan.commands,
      syncedProfiles: savePlan.syncedProfiles || [],
      cleanedConflicts,
      note: "",
    };
  }

  function extractCommandView(body) {
    const view = body?.view && typeof body.view === "object" ? body.view : null;
    const snapshot = (view?.snapshot && typeof view.snapshot === "object")
      ? view.snapshot
      : (body?.snapshot && typeof body.snapshot === "object" ? body.snapshot : null);
    return { view, snapshot };
  }

  const exported = {
    USE_META,
    getSupplyPresets,
    resolveBagItemId,
    readItemBagConfigState,
    buildBagItemConfigPlan,
    extractCommandView,
  };

  root.PQBagItemConfigEnhancer = exported;
  if (typeof module === "object" && module.exports) {
    module.exports = exported;
  }

  if (typeof document === "undefined" || typeof window === "undefined" || !root.chrome?.runtime?.getURL) {
    return;
  }
  if (!/^https:\/\/playpq\.com$/i.test(window.location.origin)) {
    return;
  }

  let itemSupplyMetaCache = null;
  let itemLabelsCache = null;
  let itemNameById = new Map();
  let catalogLoading = null;
  let catalogForceTried = false;
  let liveSnapshot = null;
  let liveCharId = null;
  const charIdByName = new Map();
  let snapshotFetchInflight = null;
  let enhancing = false;
  let saving = false;
  let scheduleTimer = 0;
  let formDraft = null;
  let statusNotice = null;

  function rebuildItemNameMap() {
    itemNameById = new Map();
    if (Array.isArray(itemLabelsCache)) {
      for (const row of itemLabelsCache) {
        if (Array.isArray(row) && row.length >= 2) itemNameById.set(Number(row[0]), String(row[1]));
      }
    }
    if (itemSupplyMetaCache && typeof itemSupplyMetaCache === "object") {
      for (const [idStr, info] of Object.entries(itemSupplyMetaCache)) {
        if (info?.n) itemNameById.set(Number(idStr), String(info.n));
      }
    }
  }

  async function ensureCatalog() {
    if (itemSupplyMetaCache && Object.keys(itemSupplyMetaCache).length > 0) return true;
    if (catalogLoading) return catalogLoading;
    catalogLoading = (async () => {
      try {
        let res = await chrome.runtime.sendMessage({
          type: "ro-vault:get-catalogs",
          keys: ["itemSupplyMeta", "itemLabels"],
        });
        let meta = res?.ok && res.catalogs?.itemSupplyMeta && typeof res.catalogs.itemSupplyMeta === "object"
          ? res.catalogs.itemSupplyMeta
          : null;
        let labels = res?.ok && Array.isArray(res.catalogs?.itemLabels) ? res.catalogs.itemLabels : null;
        if ((!meta || Object.keys(meta).length === 0) && !catalogForceTried) {
          catalogForceTried = true;
          res = await chrome.runtime.sendMessage({
            type: "ro-vault:get-catalogs",
            keys: ["itemSupplyMeta", "itemLabels"],
            forceRefresh: true,
          });
          meta = res?.ok && res.catalogs?.itemSupplyMeta && typeof res.catalogs.itemSupplyMeta === "object"
            ? res.catalogs.itemSupplyMeta
            : meta;
          labels = res?.ok && Array.isArray(res.catalogs?.itemLabels) ? res.catalogs.itemLabels : labels;
        }
        if (meta && Object.keys(meta).length > 0) itemSupplyMetaCache = meta;
        if (labels) itemLabelsCache = labels;
        rebuildItemNameMap();
      } catch {}
      return Boolean(itemSupplyMetaCache && Object.keys(itemSupplyMetaCache).length > 0);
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
    if (!res.ok) throw new Error(`無法讀取角色設定（HTTP ${res.status}）`);
    const data = await res.json();
    const { snapshot } = extractCommandView(data);
    if (!snapshot?.config) throw new Error("伺服器未回傳完整角色設定");
    liveSnapshot = snapshot;
    liveCharId = String(charId);
    return snapshot;
  }

  async function ensureFallbackSnapshot() {
    if ((liveSnapshot?.config && liveCharId) || snapshotFetchInflight) return;
    snapshotFetchInflight = (async () => {
      try {
        const cid = await resolveActiveCharId();
        if (!cid) return;
        await fetchFreshSnapshot(cid);
        scheduleEnhance();
      } catch {}
    })().finally(() => {
      snapshotFetchInflight = null;
    });
  }

  async function sendCharacterCommand(charId, command) {
    for (let attempt = 0; attempt < 4; attempt += 1) {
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
          const { view, snapshot } = extractCommandView(body);
          if (snapshot?.config) {
            liveSnapshot = snapshot;
            liveCharId = String(charId);
          }
          if (view?.snapshot || snapshot) {
            try {
              window.postMessage({
                source: "ro-vault-cmd-view",
                characterId: String(charId),
                view: view?.snapshot ? view : { snapshot },
              }, window.location.origin);
            } catch {}
          }
          return { ok: true, snapshot, view };
        }
        const code = body?.error?.code || `HTTP_${res.status}`;
        const message = body?.error?.message || `HTTP ${res.status}`;
        if (attempt + 1 < 4 && (RETRYABLE_CODES.has(code) || [429, 502, 503, 504].includes(res.status))) {
          await new Promise((r) => setTimeout(r, 600 * (attempt + 1)));
          continue;
        }
        return { ok: false, error: message };
      } catch (err) {
        if (attempt + 1 < 4) {
          await new Promise((r) => setTimeout(r, 600 * (attempt + 1)));
          continue;
        }
        return { ok: false, error: err?.message || String(err) };
      }
    }
    return { ok: false, error: "伺服器忙碌，重試後仍未成功" };
  }

  if (typeof chrome !== "undefined" && chrome.storage?.onChanged) {
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area === "local" && changes.pq_cat_meta_v1) {
        itemSupplyMetaCache = null;
        itemLabelsCache = null;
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
      if (msg.snapshot.config && typeof msg.snapshot.config === "object") {
        liveSnapshot = msg.snapshot;
      } else if (liveSnapshot) {
        liveSnapshot = { ...liveSnapshot, ...msg.snapshot };
      } else {
        liveSnapshot = msg.snapshot;
      }
      if (nextId) liveCharId = nextId;
      if (charChanged) {
        formDraft = null;
        statusNotice = null;
      }
      if (findBagItemInfoPanel()) scheduleEnhance();
    }
  });

  try {
    window.postMessage({ source: "ro-vault-ctx-req", type: "sync" }, window.location.origin);
  } catch {}

  function findBagItemInfoPanel() {
    const closeBtn = document.querySelector('button[aria-label="關閉物品資訊"]');
    if (!closeBtn) return null;
    const panelCard = closeBtn.closest(".xp-group") || closeBtn.parentElement?.parentElement;
    if (!panelCard) return null;
    const cfgSummary = panelCard.querySelector('div[aria-label$="的掛機設定"]');
    if (!cfgSummary) return null;
    const itemName = String(cfgSummary.getAttribute("aria-label") || "").replace(/的掛機設定$/, "").trim();
    if (!itemName) return null;
    const imgEl = panelCard.querySelector("img[src]");
    const imgSrc = imgEl ? String(imgEl.getAttribute("src") || "") : "";
    return { panelCard, cfgSummary, itemName, imgSrc };
  }

  function makeDraftFromState(draftKey, state) {
    const activeUse = state.use;
    const activeList = activeUse !== "none" ? state.listsByUse[activeUse] : null;
    return {
      key: draftKey,
      use: activeUse,
      priorityRank: state.priorityRank > 0 ? state.priorityRank : 1,
      listEnabled: activeList ? activeList.enabled : true,
      belowPercent: activeList ? activeList.belowPercent : (activeUse === "sp" ? 25 : 50),
      useRestock: state.useRestock,
      useTownBuy: state.useTownBuy,
      below: state.below,
      qty: state.qty,
      packQuiver: state.packQuiver,
      packKeep: state.packKeep,
      autoOpenQuiver: state.autoOpenQuiver,
      quiverBelow: state.quiverBelow,
      autoBuyArrow: state.autoBuyArrow,
      autoBuyArrowQty: state.autoBuyArrowQty,
      instantPotion: state.instantPotion,
      instantGem: state.instantGem,
      gemBelow: state.gemBelow,
      gemUpTo: state.gemUpTo,
      instantWing: state.instantWing,
      instantGlass: state.instantGlass,
      dirty: false,
    };
  }

  function getPreviewListForDraft(state, draft, itemId) {
    if (draft.use === "none") return [];
    const listInfo = state.listsByUse[draft.use];
    const others = (listInfo?.items || []).filter((x) => Number(x) !== Number(itemId));
    const idx = Math.max(0, Math.min(others.length, Math.floor(Number(draft.priorityRank) || 1) - 1));
    const next = others.slice();
    next.splice(idx, 0, Number(itemId));
    return next;
  }

  async function runSaveBagItemConfig(itemId, itemMeta, override = null) {
    if (saving || !M || !itemId) return;
    saving = true;
    statusNotice = { tone: "busy", itemId, text: "儲存掛機設定中…" };
    await enhanceBagPanel(true);

    try {
      const charId = await resolveActiveCharId();
      if (!charId) throw new Error("無法確認目前角色 ID，請稍後再試");
      const freshSnap = await fetchFreshSnapshot(charId);

      const payload = override || {
        use: formDraft?.use ?? "none",
        priorityRank: formDraft?.priorityRank ?? 1,
        listEnabled: formDraft?.listEnabled,
        belowPercent: formDraft?.belowPercent,
        useRestock: Boolean(formDraft?.useRestock),
        useTownBuy: Boolean(formDraft?.useTownBuy),
        below: formDraft?.below,
        qty: formDraft?.qty,
        packQuiver: Boolean(formDraft?.packQuiver),
        packKeep: formDraft?.packKeep,
        autoOpenQuiver: Boolean(formDraft?.autoOpenQuiver),
        quiverBelow: formDraft?.quiverBelow,
        autoBuyArrow: Boolean(formDraft?.autoBuyArrow),
        autoBuyArrowQty: formDraft?.autoBuyArrowQty,
        instantPotion: Boolean(formDraft?.instantPotion),
        instantGem: Boolean(formDraft?.instantGem),
        gemBelow: formDraft?.gemBelow,
        gemUpTo: formDraft?.gemUpTo,
        instantWing: Boolean(formDraft?.instantWing),
        instantGlass: Boolean(formDraft?.instantGlass),
      };

      const plan = buildBagItemConfigPlan(M, freshSnap, itemId, itemMeta, payload);
      if (!plan.ok) throw new Error(plan.note || "設定無效");

      if (!plan.changed) {
        formDraft = null;
        statusNotice = { tone: "ok", itemId, text: "設定未變更（已是最新狀態）" };
        return;
      }

      let lastSnap = null;
      for (let i = 0; i < plan.commands.length; i += 1) {
        const r = await sendCharacterCommand(charId, plan.commands[i]);
        if (!r.ok) throw new Error(r.error || "儲存失敗");
        if (r.snapshot?.config) lastSnap = r.snapshot;
        if (i < plan.commands.length - 1) await new Promise((res) => setTimeout(res, 70));
      }
      if (!lastSnap?.config) {
        try { await fetchFreshSnapshot(charId); } catch {}
      }

      formDraft = null;
      const syncNote = plan.syncedProfiles.length ? `（已同步 ${plan.syncedProfiles.join("、")}）` : "";
      const cleanNote = plan.cleanedConflicts.length ? `；已移出「${plan.cleanedConflicts.join("、")}」` : "";
      const cleared = payload.use === "none"
        && !payload.useRestock
        && !payload.useTownBuy
        && !payload.autoOpenQuiver
        && !payload.autoBuyArrow
        && !payload.instantPotion
        && !payload.instantGem
        && !payload.instantWing
        && !payload.instantGlass;
      statusNotice = {
        tone: "ok",
        itemId,
        text: cleared
          ? `✓ 已清除「${itemMeta.n || `#${itemId}`}」用途與補給${syncNote}`
          : `✓ 已儲存「${itemMeta.n || `#${itemId}`}」設定${syncNote}${cleanNote}`,
      };
    } catch (err) {
      statusNotice = { tone: "error", itemId, text: `儲存失敗：${err?.message || String(err)}` };
    } finally {
      saving = false;
      await enhanceBagPanel(true);
    }
  }

  function renderBagConfigBox(panelInfo, itemId, itemMeta) {
    const { panelCard } = panelInfo;
    let box = panelCard.querySelector(':scope > .pq-bag-cfg-box[data-pq-bag-cfg="panel"]');
    if (!itemId || !itemMeta || itemMeta.c === "equipment") {
      if (box) box.remove();
      return;
    }
    if (!box) {
      box = document.createElement("div");
      box.className = "xp-sunken pq-bag-cfg-box";
      box.dataset.pqBagCfg = "panel";
      panelCard.append(box);
    }

    if (!liveSnapshot?.config) {
      const waitSig = `loading:${itemId}`;
      if (box.dataset.pqBagSig === waitSig) return;
      box.dataset.pqBagSig = waitSig;
      box.replaceChildren();
      const p = document.createElement("div");
      p.className = "pq-bag-muted";
      p.textContent = "讀取角色掛機設定中…";
      box.append(p);
      return;
    }

    const state = readItemBagConfigState(liveSnapshot, itemId, itemMeta);
    const draftKey = `${liveCharId || ""}:${itemId}`;
    if (!formDraft || formDraft.key !== draftKey) {
      formDraft = makeDraftFromState(draftKey, state);
      statusNotice = statusNotice && statusNotice.itemId === itemId ? statusNotice : null;
    }

    const sig = JSON.stringify([draftKey, state, formDraft, saving, statusNotice]);
    if (box.dataset.pqBagSig === sig && box.firstElementChild) return;
    box.dataset.pqBagSig = sig;
    box.replaceChildren();

    const titleRow = document.createElement("div");
    titleRow.className = "pq-bag-head";
    const title = document.createElement("strong");
    title.textContent = "快速設定（用途・順位・補給）";
    const idTag = document.createElement("span");
    idTag.className = "pq-bag-id";
    idTag.textContent = `#${itemId}`;
    titleRow.append(title, idTag);
    box.append(titleRow);

    // ── Section 1: Potion Role & Priority (HP / SP / Buff) ─────────────────
    if (state.allowedUses.length > 0) {
      const sec = document.createElement("div");
      sec.className = "pq-bag-sec";

      const roleRow = document.createElement("div");
      roleRow.className = "pq-bag-role-row";
      const roleLbl = document.createElement("span");
      roleLbl.className = "pq-bag-lbl";
      roleLbl.textContent = "用途：";
      roleRow.append(roleLbl);

      const roleChoices = ["none", ...state.allowedUses];
      const pillGroup = document.createElement("div");
      pillGroup.className = "pq-bag-pills";
      for (const u of roleChoices) {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = `xp-btn small pq-bag-pill${formDraft.use === u ? " is-active" : ""}`;
        btn.disabled = saving;
        btn.textContent = USE_META[u].short;
        btn.addEventListener("click", () => {
          if (formDraft.use === u) return;
          const nextList = u !== "none" ? state.listsByUse[u] : null;
          const existingIdx = nextList ? nextList.items.indexOf(itemId) : -1;
          const nextRank = existingIdx >= 0 ? existingIdx + 1 : ((nextList?.items.length || 0) + 1);
          formDraft = {
            ...formDraft,
            use: u,
            priorityRank: nextRank,
            listEnabled: nextList ? (nextList.enabled || true) : formDraft.listEnabled,
            belowPercent: nextList && (u === "hp" || u === "sp") ? nextList.belowPercent : formDraft.belowPercent,
            instantPotion: (u === "hp" || u === "sp") ? formDraft.instantPotion : false,
            dirty: true,
          };
          statusNotice = null;
          void enhanceBagPanel(true);
        });
        pillGroup.append(btn);
      }
      roleRow.append(pillGroup);
      sec.append(roleRow);

      if (formDraft.use !== "none") {
        const previewList = getPreviewListForDraft(state, formDraft, itemId);
        const total = previewList.length;
        const curRank = Math.max(1, Math.min(total, previewList.indexOf(itemId) + 1));

        // Priority rank controls: 置頂 / ▲ / ▼ / 第 N 位 select
        const prioRow = document.createElement("div");
        prioRow.className = "pq-bag-prio-row";
        const prioLbl = document.createElement("span");
        prioLbl.className = "pq-bag-lbl";
        prioLbl.textContent = "順位：";

        const rankSel = document.createElement("select");
        rankSel.className = "xp-input pq-bag-rank-sel";
        rankSel.disabled = saving || total <= 1;
        rankSel.setAttribute("aria-label", "設定藥水使用順位");
        for (let r = 1; r <= total; r += 1) {
          const opt = document.createElement("option");
          opt.value = String(r);
          opt.textContent = `第 ${r} / ${total} 位`;
          if (r === curRank) opt.selected = true;
          rankSel.append(opt);
        }
        rankSel.addEventListener("change", () => {
          formDraft = { ...formDraft, priorityRank: Number(rankSel.value) || 1, dirty: true };
          statusNotice = null;
          void enhanceBagPanel(true);
        });

        const setRank = (nextR) => {
          const clamped = Math.max(1, Math.min(total, nextR));
          if (clamped === curRank) return;
          formDraft = { ...formDraft, priorityRank: clamped, dirty: true };
          statusNotice = null;
          void enhanceBagPanel(true);
        };

        const topBtn = document.createElement("button");
        topBtn.type = "button";
        topBtn.className = "xp-btn small pq-bag-step-btn";
        topBtn.textContent = "置頂";
        topBtn.disabled = saving || curRank <= 1;
        topBtn.addEventListener("click", () => setRank(1));

        const upBtn = document.createElement("button");
        upBtn.type = "button";
        upBtn.className = "xp-btn small pq-bag-step-btn";
        upBtn.textContent = "▲";
        upBtn.title = "順位往前";
        upBtn.disabled = saving || curRank <= 1;
        upBtn.addEventListener("click", () => setRank(curRank - 1));

        const downBtn = document.createElement("button");
        downBtn.type = "button";
        downBtn.className = "xp-btn small pq-bag-step-btn";
        downBtn.textContent = "▼";
        downBtn.title = "順位往後";
        downBtn.disabled = saving || curRank >= total;
        downBtn.addEventListener("click", () => setRank(curRank + 1));

        prioRow.append(prioLbl, rankSel, topBtn, upBtn, downBtn);
        sec.append(prioRow);

        // Compact queue preview showing neighbors
        const queuePreview = document.createElement("div");
        queuePreview.className = "pq-bag-queue";
        previewList.forEach((pid, idx) => {
          if (idx > 0) queuePreview.append(document.createTextNode(" → "));
          const tag = document.createElement("span");
          tag.className = `pq-bag-q-item${pid === itemId ? " is-self" : ""}`;
          tag.textContent = `${idx + 1}.${itemNameById.get(pid) || `#${pid}`}`;
          queuePreview.append(tag);
        });
        sec.append(queuePreview);

        // Enable toggle + HP/SP threshold %
        const optRow = document.createElement("div");
        optRow.className = "pq-bag-opt-row";
        const enLbl = document.createElement("label");
        enLbl.className = "pq-bag-check";
        const enCb = document.createElement("input");
        enCb.type = "checkbox";
        enCb.checked = Boolean(formDraft.listEnabled);
        enCb.disabled = saving;
        enCb.addEventListener("change", () => {
          formDraft = { ...formDraft, listEnabled: enCb.checked, dirty: true };
          void enhanceBagPanel(true);
        });
        enLbl.append(enCb, document.createTextNode(`啟用自動喝${USE_META[formDraft.use].short}`));
        optRow.append(enLbl);

        if (formDraft.use === "hp" || formDraft.use === "sp") {
          const pctWrap = document.createElement("span");
          pctWrap.className = "pq-bag-inline-num";
          const pctInput = document.createElement("input");
          pctInput.type = "number";
          pctInput.min = "1";
          pctInput.max = "99";
          pctInput.className = "xp-input pq-bag-num-sm";
          pctInput.value = String(formDraft.belowPercent);
          pctInput.disabled = saving;
          pctInput.setAttribute("aria-label", `${USE_META[formDraft.use].label}觸發百分比`);
          pctInput.addEventListener("input", () => {
            formDraft = { ...formDraft, belowPercent: Number(pctInput.value) || 0, dirty: true };
          });
          pctWrap.append(document.createTextNode("低於 "), pctInput, document.createTextNode("%"));
          optRow.append(pctWrap);
        }
        sec.append(optRow);
      }

      box.append(sec);
    }

    // ── Section 2: Supply (Potions / Arrows / Consumables) ─────────────────
    const supSec = document.createElement("div");
    supSec.className = "pq-bag-sec";

    const supHead = document.createElement("div");
    supHead.className = "pq-bag-sup-head";
    const supLbl = document.createElement("span");
    supLbl.className = "pq-bag-lbl";
    supLbl.textContent = state.isAmmo ? "箭矢補給：" : (state.allowedUses.length ? "藥水補給：" : "道具補給：");
    supHead.append(supLbl);

    const presets = getSupplyPresets(itemMeta);
    for (const p of presets) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = `xp-btn small pq-bag-preset${(formDraft.useRestock || formDraft.useTownBuy) && formDraft.below === p.below && formDraft.qty === p.qty ? " is-active" : ""}`;
      btn.disabled = saving;
      btn.textContent = p.label;
      btn.addEventListener("click", () => {
        const autoSrc = !formDraft.useRestock && !formDraft.useTownBuy;
        formDraft = {
          ...formDraft,
          useRestock: autoSrc ? !state.shopBuyable : formDraft.useRestock,
          useTownBuy: autoSrc ? state.shopBuyable : formDraft.useTownBuy,
          below: p.below,
          qty: p.qty,
          dirty: true,
        };
        statusNotice = null;
        void enhanceBagPanel(true);
      });
      supHead.append(btn);
    }
    supSec.append(supHead);

    const srcRow = document.createElement("div");
    srcRow.className = "pq-bag-checks";
    const mkCheck = (checked, disabled, text, onChange) => {
      const lbl = document.createElement("label");
      lbl.className = `pq-bag-check${disabled ? " is-disabled" : ""}`;
      const cb = document.createElement("input");
      cb.type = "checkbox";
      cb.checked = checked;
      cb.disabled = disabled || saving;
      cb.addEventListener("change", () => onChange(cb.checked));
      lbl.append(cb, document.createTextNode(text));
      return lbl;
    };

    srcRow.append(
      mkCheck(formDraft.useRestock, false, "倉庫補給", (v) => {
        formDraft = { ...formDraft, useRestock: v, dirty: true };
        statusNotice = null;
        void enhanceBagPanel(true);
      }),
      mkCheck(
        state.shopBuyable ? formDraft.useTownBuy : false,
        !state.shopBuyable,
        state.shopBuyable
          ? `回城購買${state.shopPrice != null ? `（${state.shopPrice.toLocaleString()} Z）` : ""}`
          : "回城購買（商店無售）",
        (v) => {
          formDraft = { ...formDraft, useTownBuy: v, dirty: true };
          statusNotice = null;
          void enhanceBagPanel(true);
        }
      )
    );
    supSec.append(srcRow);

    if (formDraft.useRestock || formDraft.useTownBuy) {
      const qtyRow = document.createElement("div");
      qtyRow.className = "pq-bag-qty-row";
      const belowIn = document.createElement("input");
      belowIn.type = "number";
      belowIn.min = "1";
      belowIn.max = "30000";
      belowIn.className = "xp-input pq-bag-num";
      belowIn.value = String(formDraft.below);
      belowIn.disabled = saving;
      belowIn.setAttribute("aria-label", "補給觸發下限");
      belowIn.addEventListener("input", () => {
        formDraft = { ...formDraft, below: Number(belowIn.value) || 0, dirty: true };
      });

      const qtyIn = document.createElement("input");
      qtyIn.type = "number";
      qtyIn.min = "1";
      qtyIn.max = "30000";
      qtyIn.className = "xp-input pq-bag-num";
      qtyIn.value = String(formDraft.qty);
      qtyIn.disabled = saving;
      qtyIn.setAttribute("aria-label", "補給目標數量");
      qtyIn.addEventListener("input", () => {
        formDraft = { ...formDraft, qty: Number(qtyIn.value) || 0, dirty: true };
      });

      qtyRow.append(
        document.createTextNode("少於 "),
        belowIn,
        document.createTextNode(" 補到 "),
        qtyIn,
        document.createTextNode(state.isAmmo ? " 支" : " 個")
      );
      supSec.append(qtyRow);
    }

    // Arrow extras: quiver packing + auto-open quiver + instant auto-buy arrow
    if (state.isAmmo) {
      const arrowExtras = document.createElement("div");
      arrowExtras.className = "pq-bag-extras";

      if (state.hasQuiver && formDraft.useTownBuy) {
        const packRow = document.createElement("div");
        packRow.className = "pq-bag-opt-row";
        packRow.append(mkCheck(formDraft.packQuiver, false, "買完打包箭筒", (v) => {
          formDraft = { ...formDraft, packQuiver: v, autoOpenQuiver: v ? true : formDraft.autoOpenQuiver, dirty: true };
          void enhanceBagPanel(true);
        }));
        if (formDraft.packQuiver) {
          const keepIn = document.createElement("input");
          keepIn.type = "number";
          keepIn.min = "0";
          keepIn.max = "30000";
          keepIn.className = "xp-input pq-bag-num-sm";
          keepIn.value = String(formDraft.packKeep);
          keepIn.disabled = saving;
          keepIn.setAttribute("aria-label", "打包箭筒散裝保留支數");
          keepIn.addEventListener("input", () => {
            formDraft = { ...formDraft, packKeep: Number(keepIn.value) || 0, dirty: true };
          });
          packRow.append(document.createTextNode("散裝留 "), keepIn);
        }
        arrowExtras.append(packRow);
      }

      if (state.hasQuiver) {
        const openRow = document.createElement("div");
        openRow.className = "pq-bag-opt-row";
        openRow.append(mkCheck(formDraft.autoOpenQuiver, false, "用完自動開箭筒", (v) => {
          formDraft = { ...formDraft, autoOpenQuiver: v, dirty: true };
          void enhanceBagPanel(true);
        }));
        if (formDraft.autoOpenQuiver) {
          const qbIn = document.createElement("input");
          qbIn.type = "number";
          qbIn.min = "0";
          qbIn.max = "30000";
          qbIn.className = "xp-input pq-bag-num-sm";
          qbIn.value = String(formDraft.quiverBelow);
          qbIn.disabled = saving;
          qbIn.setAttribute("aria-label", "開箭筒觸發門檻");
          qbIn.addEventListener("input", () => {
            formDraft = { ...formDraft, quiverBelow: Number(qbIn.value) || 0, dirty: true };
          });
          openRow.append(document.createTextNode("< "), qbIn, document.createTextNode(" 開"));
        }
        arrowExtras.append(openRow);
      }

      if (state.shopBuyable) {
        const abRow = document.createElement("div");
        abRow.className = "pq-bag-opt-row";
        abRow.append(mkCheck(formDraft.autoBuyArrow, false, "原地自動買箭", (v) => {
          formDraft = { ...formDraft, autoBuyArrow: v, dirty: true };
          void enhanceBagPanel(true);
        }));
        if (formDraft.autoBuyArrow) {
          const aqIn = document.createElement("input");
          aqIn.type = "number";
          aqIn.min = "1";
          aqIn.max = "30000";
          aqIn.className = "xp-input pq-bag-num-sm";
          aqIn.value = String(formDraft.autoBuyArrowQty);
          aqIn.disabled = saving;
          aqIn.setAttribute("aria-label", "原地自動買箭每次支數");
          aqIn.addEventListener("input", () => {
            formDraft = { ...formDraft, autoBuyArrowQty: Number(aqIn.value) || 500, dirty: true };
          });
          abRow.append(document.createTextNode("每次 "), aqIn, document.createTextNode(" 支"));
        }
        arrowExtras.append(abRow);
      }

      if (arrowExtras.childNodes.length) supSec.append(arrowExtras);
    }

    // Special instant-buy toggles for potions / gems / wings / magnifier
    if (state.canInstantPotion && (formDraft.use === "hp" || formDraft.use === "sp")) {
      const pRow = document.createElement("div");
      pRow.className = "pq-bag-opt-row";
      pRow.append(mkCheck(formDraft.instantPotion, false, "原地不夠即買即喝", (v) => {
        formDraft = { ...formDraft, instantPotion: v, dirty: true };
        void enhanceBagPanel(true);
      }));
      supSec.append(pRow);
    }
    if (state.isGem) {
      const gRow = document.createElement("div");
      gRow.className = "pq-bag-opt-row";
      gRow.append(mkCheck(formDraft.instantGem, false, "原地自動買礦石", (v) => {
        formDraft = { ...formDraft, instantGem: v, dirty: true };
        void enhanceBagPanel(true);
      }));
      if (formDraft.instantGem) {
        const gbIn = document.createElement("input");
        gbIn.type = "number";
        gbIn.min = "1";
        gbIn.max = "30000";
        gbIn.className = "xp-input pq-bag-num-sm";
        gbIn.value = String(formDraft.gemBelow);
        gbIn.disabled = saving;
        gbIn.addEventListener("input", () => { formDraft = { ...formDraft, gemBelow: Number(gbIn.value) || 0, dirty: true }; });
        const guIn = document.createElement("input");
        guIn.type = "number";
        guIn.min = "1";
        guIn.max = "30000";
        guIn.className = "xp-input pq-bag-num-sm";
        guIn.value = String(formDraft.gemUpTo);
        guIn.disabled = saving;
        guIn.addEventListener("input", () => { formDraft = { ...formDraft, gemUpTo: Number(guIn.value) || 0, dirty: true }; });
        gRow.append(document.createTextNode("< "), gbIn, document.createTextNode("→"), guIn);
      }
      supSec.append(gRow);
    }
    if (state.isWing) {
      const wRow = document.createElement("div");
      wRow.className = "pq-bag-opt-row";
      wRow.append(mkCheck(formDraft.instantWing, false, "原地自動買翅膀（蒼蠅／蝴蝶）", (v) => {
        formDraft = { ...formDraft, instantWing: v, dirty: true };
        void enhanceBagPanel(true);
      }));
      supSec.append(wRow);
    }
    if (state.isGlass) {
      const glRow = document.createElement("div");
      glRow.className = "pq-bag-opt-row";
      glRow.append(mkCheck(formDraft.instantGlass, false, "原地自動買放大鏡", (v) => {
        formDraft = { ...formDraft, instantGlass: v, dirty: true };
        void enhanceBagPanel(true);
      }));
      supSec.append(glRow);
    }

    box.append(supSec);

    // Conflict notice
    const willActivate = formDraft.use !== "none" || formDraft.useRestock || formDraft.useTownBuy;
    const relevantConflicts = state.conflicts.filter((c) => c !== "自動存倉" || formDraft.useRestock);
    if (willActivate && relevantConflicts.length > 0) {
      const warn = document.createElement("div");
      warn.className = "pq-bag-warn";
      warn.textContent = `⚠ 目前在「${relevantConflicts.join("、")}」清單，儲存時將自動移出以免衝突。`;
      box.append(warn);
    }

    // Actions row
    const actions = document.createElement("div");
    actions.className = "pq-bag-actions";

    const saveBtn = document.createElement("button");
    saveBtn.type = "button";
    saveBtn.className = `xp-btn small pq-bag-save-btn${formDraft.dirty ? " is-dirty" : ""}`;
    saveBtn.disabled = saving;
    saveBtn.textContent = saving ? "儲存中…" : "儲存設定";
    saveBtn.addEventListener("click", () => {
      void runSaveBagItemConfig(itemId, itemMeta);
    });
    actions.append(saveBtn);

    const hasAnyConfigured = state.use !== "none"
      || state.useRestock
      || state.useTownBuy
      || state.autoOpenQuiver
      || state.autoBuyArrow
      || state.instantPotion
      || state.instantGem;
    if (hasAnyConfigured) {
      const clearBtn = document.createElement("button");
      clearBtn.type = "button";
      clearBtn.className = "xp-btn small pq-bag-clear-btn";
      clearBtn.disabled = saving;
      clearBtn.textContent = "清除用途與補給";
      clearBtn.addEventListener("click", () => {
        void runSaveBagItemConfig(itemId, itemMeta, {
          use: "none",
          useRestock: false,
          useTownBuy: false,
          packQuiver: false,
          autoOpenQuiver: false,
          autoBuyArrow: false,
          instantPotion: false,
          instantGem: false,
          instantWing: false,
          instantGlass: false,
        });
      });
      actions.append(clearBtn);
    }
    box.append(actions);

    if (statusNotice?.text) {
      const note = document.createElement("div");
      note.className = `pq-bag-notice is-${statusNotice.tone || "ok"}`;
      note.textContent = statusNotice.text;
      box.append(note);
    }
  }

  async function enhanceBagPanel(force = false) {
    if (enhancing) return;
    const panelInfo = findBagItemInfoPanel();
    if (!panelInfo) return;

    const ok = await ensureCatalog();
    if (!ok || !itemSupplyMetaCache) return;
    if (!liveSnapshot?.config || !liveCharId) void ensureFallbackSnapshot();

    const freshPanel = findBagItemInfoPanel();
    if (!freshPanel) return;

    enhancing = true;
    try {
      const itemId = resolveBagItemId({
        itemName: freshPanel.itemName,
        imgSrc: freshPanel.imgSrc,
        snapshot: liveSnapshot,
        itemSupplyMeta: itemSupplyMetaCache,
        itemLabels: itemLabelsCache,
      });
      const itemMeta = itemId ? itemSupplyMetaCache[String(itemId)] || null : null;
      const draftKey = `${liveCharId || ""}:${itemId || ""}`;
      if (!force && formDraft?.dirty && formDraft.key === draftKey) {
        const existing = freshPanel.panelCard.querySelector(':scope > .pq-bag-cfg-box[data-pq-bag-cfg="panel"]');
        if (existing) return;
      }
      renderBagConfigBox(freshPanel, itemId, itemMeta);
    } finally {
      enhancing = false;
    }
  }

  function scheduleEnhance() {
    if (enhancing || saving) return;
    if (scheduleTimer) return;
    scheduleTimer = window.setTimeout(() => {
      scheduleTimer = 0;
      void enhanceBagPanel(false);
    }, 35);
  }

  const observer = new MutationObserver((mutations) => {
    if (enhancing || saving) return;
    const panelInfo = findBagItemInfoPanel();
    if (!panelInfo) return;
    const existing = panelInfo.panelCard.querySelector(':scope > .pq-bag-cfg-box[data-pq-bag-cfg="panel"]');
    if (!existing) {
      scheduleEnhance();
      return;
    }
    for (const m of mutations) {
      const t = m.target;
      if (!t || t.nodeType !== 1) continue;
      if (t.closest?.('[data-pq-bag-cfg], [data-pq-pet], [data-pq-sk], #pq-ctx-menu, #pq-ctx-toast')) continue;
      if (panelInfo.panelCard.contains(t)) {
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

  if (findBagItemInfoPanel()) {
    scheduleEnhance();
  }
})(typeof globalThis !== "undefined" ? globalThis : this);
