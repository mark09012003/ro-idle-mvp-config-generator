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

  const EMPTY_NUM_SET = new Set();
  const numericIdSetCache = new WeakMap();

  function getCachedNumericIdSet(arr) {
    if (!Array.isArray(arr) || arr.length === 0) return EMPTY_NUM_SET;
    const len = arr.length;
    const first = arr[0];
    const last = arr[len - 1];
    const cached = numericIdSetCache.get(arr);
    if (cached && cached.len === len && cached.first === first && cached.last === last) {
      return cached.set;
    }
    const set = new Set();
    for (let i = 0; i < len; i += 1) {
      const n = Number(arr[i]);
      if (Number.isFinite(n)) set.add(n);
    }
    numericIdSetCache.set(arr, { len, first, last, set });
    return set;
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
    if (getCachedNumericIdSet(cfg.autoSell).has(id)) conflicts.push("回城賣出");
    if (getCachedNumericIdSet(cfg.autoDiscard).has(id)) conflicts.push("丟棄清單");
    if (getCachedNumericIdSet(cfg.autoStorage?.items).has(id)) conflicts.push("自動存倉");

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

  function classifyItemInfoButton(text) {
    const t = String(text || "").trim();
    if (!t) return "other";
    if (t === "使用") return "use";
    if (t === "裝備" || t === "裝進箭矢欄") return "equip";
    if (t === "裝備到左手") return "equipLeft";
    if (t === "卸下" || t === "卸下箭矢") return "unequip";
    if (/^修理/.test(t)) return "repair";
    if (/^[★☆]\s*(?:收藏|取消收藏)$/.test(t)) return "fav";
    if (/^(?:🔒|🔓)?\s*(?:上鎖|解鎖)$/u.test(t)) return "lock";
    if (/^(?:🔒|🔓)?\s*(?:上鎖這種道具|解除上鎖)$/u.test(t)) return "typeLock";
    if (t === "貼到聊天") return "paste";
    if (t === "丟棄") return "discard";
    if (/^賣給商店/.test(t)) return "sell";
    return "other";
  }

  function isBoilerplateHintText(text) {
    const t = String(text || "").trim();
    if (!t) return false;
    return /^(?:手動賣出只能在城鎮|通用商店在任何地點都能使用|保護中[（(]|上鎖後不會被賣掉|已上鎖：不能賣給商店)/.test(t);
  }

  const CATEGORY_LABEL_OF = {
    consumable: "消耗品",
    equipment: "裝備",
    ammo: "箭矢",
    card: "卡片",
    material: "材料",
    etc: "其他",
  };

  function findConfigFocusTargets(doc, { itemId = 0, itemName = "" } = {}) {
    if (!doc) return { tabBtn: null, expandBtn: null, listEl: null, bagViewRadio: null, searchInput: null, targetRow: null };
    const idStr = itemId ? String(itemId) : "";
    const cleanName = String(itemName || "").trim();

    // 1. UI2 SectionNav ("設定分類") or Classic OpenKore tablist ("OpenKore 設定檔")
    let tabBtn = null;
    const ui2NavBtns = [...doc.querySelectorAll('nav[aria-label="設定分類"] button')];
    for (const b of ui2NavBtns) {
      const t = (b.textContent || "").trim();
      if (/^(?:道具與補給|道具控制|道具設定)/.test(t)) {
        if (b.getAttribute("aria-current") !== "page") tabBtn = b;
        break;
      }
    }
    if (!tabBtn) {
      const koTabs = [...doc.querySelectorAll('[role="tablist"][aria-label="OpenKore 設定檔"] [role="tab"]')];
      for (const b of koTabs) {
        const t = (b.textContent || "").trim();
        if (/^(?:道具與補給|道具控制|道具設定)/.test(t)) {
          if (b.getAttribute("aria-selected") !== "true") tabBtn = b;
          break;
        }
      }
    }

    // 2. Collapsible Group legend toggle for 道具設定 / 道具控制
    let expandBtn = null;
    for (const b of doc.querySelectorAll('fieldset.xp-group > legend button[aria-expanded]')) {
      const t = (b.textContent || "").trim();
      if (/道具設定|道具控制/.test(t)) {
        if (b.getAttribute("aria-expanded") === "false") expandBtn = b;
        break;
      }
    }

    // 3. ItemSettingsTable list, view radio ("加上背包與本圖掉落"), search input, and target row
    const listEl = doc.querySelector('ul[aria-label="道具設定清單"]');
    let bagViewRadio = null;
    const rg = doc.querySelector('[role="radiogroup"][aria-label="道具設定顯示範圍"]');
    if (rg) {
      for (const lbl of rg.querySelectorAll("label")) {
        if ((lbl.textContent || "").includes("加上背包與本圖掉落")) {
          const r = lbl.querySelector('input[type="radio"]');
          if (r && !r.checked) bagViewRadio = r;
          break;
        }
      }
    }
    const searchInput = doc.querySelector('input[aria-label="搜尋道具設定"]');

    let targetRow = null;
    if (listEl) {
      if (idStr) {
        targetRow = listEl.querySelector(`[data-item="${idStr}"]`);
      }
      if (!targetRow && cleanName) {
        for (const li of listEl.querySelectorAll(":scope > li")) {
          const firstBold = li.querySelector("b, strong, button, span");
          const txt = (firstBold?.textContent || li.textContent || "").trim();
          if (txt === cleanName || txt.startsWith(`${cleanName} `) || txt.startsWith(`${cleanName}（`) || txt.startsWith(`${cleanName}(`)) {
            targetRow = li;
            break;
          }
        }
      }
    }

    return { tabBtn, expandBtn, listEl, bagViewRadio, searchInput, targetRow };
  }

  const exported = {
    USE_META,
    getSupplyPresets,
    resolveBagItemId,
    readItemBagConfigState,
    buildBagItemConfigPlan,
    extractCommandView,
    classifyItemInfoButton,
    isBoilerplateHintText,
    findConfigFocusTargets,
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
  let pendingConfigFocus = null;
  let focusRetryTimer = 0;

  function setNativeInputValue(input, value) {
    try {
      const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value")?.set;
      if (setter) setter.call(input, value);
      else input.value = value;
      input.dispatchEvent(new Event("input", { bubbles: true }));
    } catch {}
  }

  function startPendingConfigFocus(itemId, itemName) {
    pendingConfigFocus = {
      itemId: Number(itemId) || 0,
      itemName: String(itemName || "").trim(),
      startedAt: Date.now(),
      switchedToBagView: false,
      clearedSearch: false,
    };
    clearTimeout(focusRetryTimer);
    focusRetryTimer = window.setTimeout(() => drivePendingConfigFocus(), 40);
  }

  function drivePendingConfigFocus() {
    if (!pendingConfigFocus) return;
    if (Date.now() - pendingConfigFocus.startedAt > 6500) {
      pendingConfigFocus = null;
      return;
    }
    const t = findConfigFocusTargets(document, pendingConfigFocus);

    // 1. Switch to 道具與補給 tab (UI2 SectionNav or Classic OpenKore)
    if (t.tabBtn) {
      t.tabBtn.click();
      clearTimeout(focusRetryTimer);
      focusRetryTimer = window.setTimeout(() => drivePendingConfigFocus(), 60);
      return;
    }

    // 2. Auto-expand collapsed 道具設定 / 道具控制 section
    if (t.expandBtn) {
      t.expandBtn.click();
      clearTimeout(focusRetryTimer);
      focusRetryTimer = window.setTimeout(() => drivePendingConfigFocus(), 60);
      return;
    }

    // 3. Once list is mounted, ensure item is visible (clear search / switch to 加上背包與本圖掉落 if needed)
    if (t.listEl && !t.targetRow) {
      if (t.searchInput && t.searchInput.value && !pendingConfigFocus.clearedSearch) {
        pendingConfigFocus.clearedSearch = true;
        setNativeInputValue(t.searchInput, "");
        clearTimeout(focusRetryTimer);
        focusRetryTimer = window.setTimeout(() => drivePendingConfigFocus(), 60);
        return;
      }
      if (t.bagViewRadio && !pendingConfigFocus.switchedToBagView) {
        pendingConfigFocus.switchedToBagView = true;
        t.bagViewRadio.click();
        clearTimeout(focusRetryTimer);
        focusRetryTimer = window.setTimeout(() => drivePendingConfigFocus(), 80);
        return;
      }
    }

    // 4. Target item row found -> scroll into view, focus, and highlight!
    if (t.targetRow) {
      const row = t.targetRow;
      pendingConfigFocus = null;
      clearTimeout(focusRetryTimer);
      try {
        row.scrollIntoView({ behavior: "smooth", block: "center" });
      } catch {
        try { row.scrollIntoView(); } catch {}
      }
      try {
        const focusable = row.querySelector('select:not(:disabled), input:not(:disabled), button:not(:disabled)');
        if (focusable && typeof focusable.focus === "function") {
          focusable.focus({ preventScroll: true });
        } else {
          if (!row.hasAttribute("tabindex")) row.setAttribute("tabindex", "-1");
          row.focus({ preventScroll: true });
        }
      } catch {}
      row.classList.remove("pq-bag-focus-hit");
      void row.offsetWidth;
      row.classList.add("pq-bag-focus-hit");
      window.setTimeout(() => row.classList.remove("pq-bag-focus-hit"), 2600);
      return;
    }

    // Still transitioning from Inventory tab to AutoConfig tab -> keep retrying briefly
    clearTimeout(focusRetryTimer);
    focusRetryTimer = window.setTimeout(() => drivePendingConfigFocus(), 80);
  }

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
      if (charChanged) {
        liveSnapshot = msg.snapshot;
        formDraft = null;
        statusNotice = null;
      } else if (msg.snapshot.config && typeof msg.snapshot.config === "object") {
        liveSnapshot = msg.snapshot;
      } else if (liveSnapshot) {
        liveSnapshot = { ...liveSnapshot, ...msg.snapshot };
      } else {
        liveSnapshot = msg.snapshot;
      }
      if (nextId) liveCharId = nextId;
      if (findBagItemInfoPanel()) scheduleEnhance();
    }
  });

  try {
    window.postMessage({ source: "ro-vault-ctx-req", type: "sync" }, window.location.origin);
  } catch {}

  function findBagItemInfoPanel() {
    const closeBtn = document.querySelector('button[aria-label="關閉物品資訊"]');
    if (!closeBtn) return null;
    if (closeBtn.closest(".pq-inv-native-hidden")) return null;
    const panelCard = closeBtn.closest(".xp-group") || closeBtn.parentElement?.parentElement;
    if (!panelCard || panelCard.closest(".pq-inv-native-hidden")) return null;
    const contentGrid = panelCard.querySelector(":scope > .grid.gap-2") || panelCard.querySelector(":scope > .grid");
    const cfgSummary = panelCard.querySelector('div[aria-label$="的掛機設定"]');
    const itemName = cfgSummary
      ? String(cfgSummary.getAttribute("aria-label") || "").replace(/的掛機設定$/, "").trim()
      : "";
    const firstNativeTitle = contentGrid
      ? [...contentGrid.children].find((el) => !el.hasAttribute("data-pq-bag-cfg"))
      : null;
    const fallbackName = (firstNativeTitle?.textContent || "").trim();
    const resolvedName = itemName || fallbackName;
    if (!resolvedName) return null;
    const nativeImgs = [...panelCard.querySelectorAll("img[src]")].filter((img) => !img.closest("[data-pq-bag-cfg]"));
    const imgSrc = nativeImgs[0] ? String(nativeImgs[0].getAttribute("src") || "") : "";
    return { panelCard, contentGrid, cfgSummary, itemName: resolvedName, imgSrc };
  }

  function scanNativeItemInfoDom(panelCard, contentGrid, cfgSummary) {
    const res = {
      titleText: "",
      iconSrc: "",
      artSrc: "",
      descText: "",
      unidentified: false,
      specs: [],
      extraBlocks: [],
      primaryBtns: [],
      favBtn: null,
      favOn: false,
      lockBtn: null,
      lockOn: false,
      typeLockBtn: null,
      typeLockOn: false,
      protectLabel: "",
      guardErr: "",
      pasteBtn: null,
      town: null,
    };
    if (!panelCard) return res;
    panelCard.classList.add("pq-bi-panel");
    if (!contentGrid) return res;

    const nativeChildren = [...contentGrid.children].filter((el) => !el.hasAttribute("data-pq-bag-cfg"));
    const hideSet = new Set();
    const tradeSet = new Set();

    const PRIMARY_KINDS = new Set(["use", "equip", "equipLeft", "unequip", "repair"]);

    for (let idx = 0; idx < nativeChildren.length; idx += 1) {
      const el = nativeChildren[idx];
      const tag = el.tagName;
      const txt = (el.textContent || "").trim();

      // 1. Title row (first child with icon + item stack label)
      if (idx === 0 && tag === "DIV" && !el.querySelector("button, input, select, table")) {
        res.titleText = txt;
        const ico = el.querySelector("img[src]");
        if (ico) res.iconSrc = String(ico.getAttribute("src") || "");
        hideSet.add(el);
        continue;
      }

      // 2. ItemDetail block (contains table + desc + optional art/cards/combos)
      if (tag === "DIV" && el.querySelector("table") && !el.querySelector("input, select")) {
        const artImg = el.querySelector("img[src]");
        if (artImg) res.artSrc = String(artImg.getAttribute("src") || "");
        const descP = el.querySelector("p.xp-sunken");
        if (descP) res.descText = (descP.textContent || "").trim();
        for (const tr of el.querySelectorAll("table tbody tr")) {
          const tds = tr.querySelectorAll("td");
          if (tds.length >= 2) {
            const k = (tds[0].textContent || "").trim();
            const v = (tds[1].textContent || "").trim();
            if (k && v) res.specs.push([k, v]);
          }
        }
        for (const sub of el.children) {
          if (sub.tagName !== "DIV") continue;
          const st = (sub.textContent || "").trim();
          if (st.startsWith("已鑲嵌") || st.startsWith("所屬套裝")) {
            const headLine = (sub.firstElementChild?.textContent || "").trim();
            const lines = [...sub.children].slice(1).map((c) => (c.textContent || "").trim()).filter(Boolean);
            if (lines.length) res.extraBlocks.push({ title: headLine, lines });
          }
        }
        hideSet.add(el);
        continue;
      }

      // 2b. Unidentified item notice
      if (tag === "P" && txt.startsWith("未鑑定的裝備")) {
        res.unidentified = true;
        res.descText = txt;
        hideSet.add(el);
        continue;
      }

      // 3. ItemConfigSummary (回城處理 + 到掛機設定修改 + 丟棄清單)
      if (el === cfgSummary || (el.getAttribute("aria-label") || "").endsWith("的掛機設定")) {
        const rg = el.querySelector('[role="radiogroup"]');
        const radios = {};
        if (rg) {
          for (const inp of rg.querySelectorAll('input[type="radio"]')) {
            const aria = String(inp.getAttribute("aria-label") || "");
            const lblEl = inp.closest("label");
            const lblText = (lblEl?.textContent || "").trim();
            const key = aria.endsWith("不處理") ? "none" : aria.endsWith("回城賣") ? "sell" : aria.endsWith("存倉") ? "store" : "";
            if (!key) continue;
            radios[key] = {
              el: inp,
              checked: Boolean(inp.checked),
              disabled: Boolean(inp.disabled),
              label: lblText,
              title: String(lblEl?.getAttribute("title") || ""),
            };
          }
        }
        const keepMatch = (rg?.textContent || "").match(/身上留\s*(\d+)\s*個/);
        const storeKeepText = keepMatch ? `留 ${keepMatch[1]} 個` : "";
        const btns = [...el.querySelectorAll("button")];
        const goConfigBtn = btns.find((b) => (b.textContent || "").trim() === "到掛機設定修改") || null;
        const discardListBtn = btns.find((b) => /^(?:加入|移出)丟棄清單$/.test((b.textContent || "").trim())) || null;
        const inDiscardList = Boolean(discardListBtn && (discardListBtn.textContent || "").trim() === "移出丟棄清單");
        res.town = {
          radios,
          storeKeepText,
          goConfigBtn,
          discardListBtn,
          inDiscardList,
          discardDisabled: Boolean(discardListBtn?.disabled),
        };
        hideSet.add(el);
        continue;
      }

      // 4. Static boilerplate paragraphs (keep actual warnings/errors visible!)
      if (tag === "P" && isBoilerplateHintText(txt)) {
        hideSet.add(el);
        continue;
      }

      // Keep regions (販售確認), select widgets (插卡), or interactive input bars (精煉/開箱/做箭筒/廣播/賣/丟棄)
      if (el.getAttribute("role") === "region") continue;
      if (el.querySelector("select")) continue;

      const btns = [...el.querySelectorAll("button")];
      const hasInput = Boolean(el.querySelector("input"));

      // Trade rows (discard / sell) stay native so React NumberInput & dynamic Zeny total work natively!
      if (btns.some((b) => {
        const k = classifyItemInfoButton(b.textContent);
        return k === "sell" || k === "discard";
      })) {
        tradeSet.add(el);
        continue;
      }

      if (hasInput || btns.length === 0) continue;

      const kinds = btns.map((b) => classifyItemInfoButton(b.textContent));

      // 5. Primary action bar (使用 / 裝備 / 卸下 / 裝備到左手 / 裝進箭矢欄 / 修理)
      if (kinds.every((k) => PRIMARY_KINDS.has(k))) {
        for (let i = 0; i < btns.length; i += 1) {
          res.primaryBtns.push({
            kind: kinds[i],
            label: (btns[i].textContent || "").trim(),
            disabled: Boolean(btns[i].disabled),
            title: String(btns[i].getAttribute("title") || ""),
            el: btns[i],
          });
        }
        hideSet.add(el);
        continue;
      }

      // 6. Individual lock row (🔒 上鎖 / 🔓 解鎖)
      if (kinds.length === 1 && kinds[0] === "lock") {
        const b = btns[0];
        res.lockBtn = b;
        res.lockOn = b.getAttribute("aria-pressed") === "true" || /解鎖/.test(b.textContent || "");
        hideSet.add(el);
        continue;
      }

      // 7. GuardItemActions (☆ 收藏 / ★ 取消收藏 + 🔒 上鎖這種道具)
      if (kinds.includes("fav")) {
        for (let i = 0; i < btns.length; i += 1) {
          const b = btns[i];
          if (kinds[i] === "fav") {
            res.favBtn = b;
            res.favOn = b.getAttribute("aria-pressed") === "true" || /取消收藏/.test(b.textContent || "");
          } else if (kinds[i] === "typeLock") {
            res.typeLockBtn = b;
            res.typeLockOn = b.getAttribute("aria-pressed") === "true" || /解除上鎖/.test(b.textContent || "");
          }
        }
        for (const p of el.querySelectorAll("p")) {
          const pt = (p.textContent || "").trim();
          const pm = pt.match(/^保護中[（(]([^）)]+)[）)]/);
          if (pm) res.protectLabel = pm[1].trim();
          else if (pt) res.guardErr = pt;
        }
        hideSet.add(el);
        continue;
      }

      // 8. Paste to chat row
      if (kinds.length === 1 && kinds[0] === "paste") {
        res.pasteBtn = btns[0];
        hideSet.add(el);
        continue;
      }
    }

    for (const el of nativeChildren) {
      const shouldHide = hideSet.has(el);
      if (el.classList.contains("pq-bi-native-hidden") !== shouldHide) {
        el.classList.toggle("pq-bi-native-hidden", shouldHide);
      }
      const shouldTrade = !shouldHide && tradeSet.has(el);
      if (el.classList.contains("pq-bi-trade-row") !== shouldTrade) {
        el.classList.toggle("pq-bi-trade-row", shouldTrade);
      }
    }

    return res;
  }

  let zoomedArtKey = "";

  function renderHeroCard(contentGrid, scanned, itemId, itemMeta) {
    if (!contentGrid) return;
    let hero = contentGrid.querySelector(':scope > .pq-bi-hero[data-pq-bag-cfg="hero"]');
    if (!hero) {
      hero = document.createElement("div");
      hero.className = "pq-bi-hero";
      hero.dataset.pqBagCfg = "hero";
      contentGrid.prepend(hero);
    }

    hero.__pqLive = {
      primaryBtns: scanned.primaryBtns,
      favBtn: scanned.favBtn,
      lockBtn: scanned.lockBtn,
      typeLockBtn: scanned.typeLockBtn,
      pasteBtn: scanned.pasteBtn,
    };

    const bagQty = (liveSnapshot?.inventory && itemId)
      ? liveSnapshot.inventory
        .filter((st) => st && Number(st.itemId) === Number(itemId) && Number(st.qty) > 0)
        .reduce((sum, st) => sum + Math.floor(Number(st.qty) || 0), 0)
      : 0;

    const artKey = `${itemId || scanned.titleText}:${scanned.artSrc}`;
    const isZoomed = Boolean(scanned.artSrc && zoomedArtKey === artKey);

    const heroSig = JSON.stringify([
      itemId || 0,
      itemMeta?.c || "",
      bagQty,
      isZoomed,
      scanned.titleText,
      scanned.iconSrc,
      scanned.artSrc,
      scanned.descText,
      scanned.unidentified,
      scanned.specs,
      scanned.extraBlocks,
      scanned.primaryBtns.map((b) => [b.kind, b.label, b.disabled, b.title]),
      Boolean(scanned.favBtn), scanned.favOn,
      Boolean(scanned.lockBtn), scanned.lockOn,
      Boolean(scanned.typeLockBtn), scanned.typeLockOn,
      scanned.protectLabel,
      scanned.guardErr,
      Boolean(scanned.pasteBtn),
    ]);

    if (hero.dataset.pqHeroSig === heroSig && hero.firstElementChild) return;
    hero.dataset.pqHeroSig = heroSig;
    hero.replaceChildren();

    // 1. Top header: title + badges + quick meta; full-width artwork directly below when available
    const top = document.createElement("div");
    top.className = "pq-bi-top";

    const hasArt = Boolean(scanned.artSrc);
    const headInfo = document.createElement("div");
    headInfo.className = "pq-bi-head-info";
    const titleRow = document.createElement("div");
    titleRow.className = "pq-bi-title-row";
    if (scanned.iconSrc && scanned.iconSrc !== scanned.artSrc) {
      const sm = document.createElement("img");
      sm.className = "pq-bi-ico-sm";
      sm.src = scanned.iconSrc;
      sm.alt = "";
      titleRow.append(sm);
    }
    const nm = document.createElement("span");
    nm.className = "pq-bi-name";
    nm.textContent = scanned.titleText || itemMeta?.n || (itemId ? `#${itemId}` : "物品資訊");
    titleRow.append(nm);

    const addBadge = (text, tone = "", title = "") => {
      const b = document.createElement("span");
      b.className = `pq-bi-badge${tone ? ` is-${tone}` : ""}`;
      b.textContent = text;
      if (title) b.title = title;
      titleRow.append(b);
    };

    if (itemId) addBadge(`#${itemId}`);
    const cat = itemMeta?.c || (scanned.specs.some(([k]) => k === "鑲嵌位置") ? "card" : scanned.specs.some(([k]) => k === "位置") ? "equipment" : "");
    if (cat && CATEGORY_LABEL_OF[cat]) addBadge(CATEGORY_LABEL_OF[cat], cat === "card" ? "card" : "");
    if (scanned.unidentified) addBadge("未鑑定", "warn");
    if (scanned.primaryBtns.some((b) => b.kind === "unequip")) addBadge("已裝備", "ok");
    if (scanned.favOn) addBadge("★ 收藏", "warn", "收藏保護中：不能手動賣給商店或丟棄");
    if (scanned.lockOn) addBadge("已上鎖", "danger", "已上鎖：不能賣出、丟棄、交易、擺攤、寄送或精煉");
    if (scanned.typeLockOn) addBadge("鎖定此類", "danger", "同種道具全部保護中");
    if (scanned.protectLabel && !scanned.favOn && !scanned.lockOn && !scanned.typeLockOn) {
      addBadge(`保護：${scanned.protectLabel}`, "warn");
    }

    headInfo.append(titleRow);

    // Inline key meta (extract 重量 & 商店收購價 from table specs so simple items don't need a bulky table!)
    const metaParts = [];
    const detailSpecs = [];
    for (const [k, v] of scanned.specs) {
      if (k === "重量") metaParts.push(`重 ${v}`);
      else if (k === "商店收購價") {
        const cleanSell = v.replace(/\s*Zeny/, " z").replace(/（賣出不獲得金錢）/, "（0 元）");
        metaParts.push(`賣 ${cleanSell}`);
      } else {
        detailSpecs.push([k, v]);
      }
    }
    if (bagQty > 0) metaParts.push(`身上 ×${bagQty.toLocaleString()}`);
    if (metaParts.length) {
      const metaRow = document.createElement("div");
      metaRow.className = "pq-bi-meta-row";
      metaRow.textContent = metaParts.join(" · ");
      headInfo.append(metaRow);
    }

    top.append(headInfo);
    hero.append(top);

    if (hasArt) {
      const artBtn = document.createElement("button");
      artBtn.type = "button";
      artBtn.className = `pq-bi-art-btn${isZoomed ? " is-zoomed" : ""}`;
      artBtn.title = isZoomed ? "點擊縮小物品圖片" : "點擊放大物品圖片";
      const img = document.createElement("img");
      img.className = "pq-bi-art-img";
      img.src = scanned.artSrc;
      img.alt = scanned.titleText || "";
      artBtn.append(img);
      artBtn.addEventListener("click", () => {
        zoomedArtKey = zoomedArtKey === artKey ? "" : artKey;
        renderHeroCard(contentGrid, scanned, itemId, itemMeta);
      });
      hero.append(artBtn);
    }

    // 2. Description
    if (scanned.descText) {
      const desc = document.createElement("div");
      desc.className = "pq-bi-desc";
      desc.textContent = scanned.descText;
      hero.append(desc);
    }

    // 3. Compact 2-column specs (equipment / card / ammo / bound / expiry)
    if (detailSpecs.length) {
      const grid = document.createElement("div");
      grid.className = "pq-bi-specs";
      const compactSpecs = [];
      const wideSpecs = [];
      for (const [k, v] of detailSpecs) {
        const isWide = v.length > 14 || k === "可裝備職業" || k === "帳號綁定" || k === "到期";
        if (isWide) wideSpecs.push([k, v, true]);
        else compactSpecs.push([k, v, false]);
      }
      if (compactSpecs.length % 2 === 1) {
        compactSpecs[compactSpecs.length - 1][2] = true;
      }
      for (const [k, v, isWide] of [...compactSpecs, ...wideSpecs]) {
        const isMulti = isWide && (v.length > 14 || k === "可裝備職業");
        const cell = document.createElement("div");
        cell.className = `pq-bi-spec-cell${isWide ? " is-wide" : ""}${isMulti ? " is-multi" : ""}`;
        const ck = document.createElement("span");
        ck.className = "pq-bi-spec-k";
        ck.textContent = k;
        const cv = document.createElement("span");
        cv.className = "pq-bi-spec-v";
        cv.textContent = v;
        cell.append(ck, cv);
        grid.append(cell);
      }
      hero.append(grid);
    }

    // 4. Socketed cards / Set combos
    for (const blk of scanned.extraBlocks) {
      const box = document.createElement("div");
      box.className = "pq-bi-extra-box";
      if (blk.title) {
        const t = document.createElement("div");
        t.className = "pq-bi-extra-title";
        t.textContent = blk.title;
        box.append(t);
      }
      for (const ln of blk.lines) {
        const d = document.createElement("div");
        d.textContent = ln;
        box.append(d);
      }
      hero.append(box);
    }

    // 5. Unified Quick Action Bar
    const actBar = document.createElement("div");
    actBar.className = "pq-bi-act-bar";
    scanned.primaryBtns.forEach((pb, i) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = `pq-bi-btn${i === 0 ? " is-primary" : ""}`;
      b.disabled = pb.disabled;
      b.textContent = pb.label;
      if (pb.title) b.title = pb.title;
      b.addEventListener("click", () => {
        const live = hero.__pqLive?.primaryBtns?.[i]?.el;
        if (live?.isConnected && !live.disabled) live.click();
      });
      actBar.append(b);
    });

    if (scanned.favBtn) {
      const fb = document.createElement("button");
      fb.type = "button";
      fb.className = `pq-bi-btn${scanned.favOn ? " is-star-on" : ""}`;
      fb.textContent = scanned.favOn ? "★ 已收藏" : "☆ 收藏";
      fb.title = scanned.favOn
        ? "保護中（★ 收藏）：不能手動賣給商店或丟棄；擺攤、交易、寄出照常（點擊取消收藏）"
        : "加入 ★ 收藏：可篩選且避免誤賣／誤丟";
      fb.addEventListener("click", () => {
        const live = hero.__pqLive?.favBtn;
        if (live?.isConnected && !live.disabled) live.click();
      });
      actBar.append(fb);
    }

    if (scanned.lockBtn) {
      const lb = document.createElement("button");
      lb.type = "button";
      lb.className = `pq-bi-btn${scanned.lockOn ? " is-danger-on" : ""}`;
      lb.textContent = scanned.lockOn ? "已上鎖" : "上鎖";
      lb.title = scanned.lockOn
        ? "已上鎖：不能賣出、丟棄、交易、擺攤、寄出、精煉或插卡（點擊解鎖）"
        : "上鎖這一件裝備／卡片，防止誤賣、丟棄、交易或精煉";
      lb.addEventListener("click", () => {
        const live = hero.__pqLive?.lockBtn;
        if (live?.isConnected && !live.disabled) live.click();
      });
      actBar.append(lb);
    }

    if (scanned.typeLockBtn) {
      const tb = document.createElement("button");
      tb.type = "button";
      tb.className = `pq-bi-btn${scanned.typeLockOn ? " is-danger-on" : ""}`;
      tb.textContent = scanned.typeLockOn ? "已鎖此類" : "上鎖此類";
      tb.title = scanned.typeLockOn
        ? "已依道具種類上鎖：同種道具不可賣出、丟棄、交易、擺攤或寄出（點擊解除）"
        : "依道具種類上鎖：同種道具不可賣出、丟棄、交易、擺攤或寄出";
      tb.addEventListener("click", () => {
        const live = hero.__pqLive?.typeLockBtn;
        if (live?.isConnected && !live.disabled) live.click();
      });
      actBar.append(tb);
    }

    if (scanned.pasteBtn) {
      const pb = document.createElement("button");
      pb.type = "button";
      pb.className = "pq-bi-btn";
      pb.textContent = "貼到聊天";
      pb.addEventListener("click", () => {
        const live = hero.__pqLive?.pasteBtn;
        if (live?.isConnected && !live.disabled) live.click();
      });
      actBar.append(pb);
    }

    if (actBar.childNodes.length) hero.append(actBar);

    if (scanned.guardErr) {
      const errEl = document.createElement("div");
      errEl.className = "pq-bi-guard-err";
      errEl.textContent = scanned.guardErr;
      hero.append(errEl);
    }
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

  function renderBagConfigBox(panelInfo, itemId, itemMeta, scanned) {
    const { panelCard } = panelInfo;
    const hasSupplyCfg = Boolean(itemId && itemMeta && itemMeta.c !== "equipment");
    const hasTownCfg = Boolean(scanned?.town);
    let box = panelCard.querySelector(':scope > .pq-bag-cfg-box[data-pq-bag-cfg="panel"]');
    if (!hasSupplyCfg && !hasTownCfg) {
      if (box) box.remove();
      return;
    }
    if (!box) {
      box = document.createElement("div");
      box.className = "pq-bag-cfg-box";
      box.dataset.pqBagCfg = "panel";
      panelCard.append(box);
    }

    box.__pqTownLive = scanned?.town || null;

    const townSig = scanned?.town
      ? [
        ["none", "sell", "store"].map((k) => {
          const r = scanned.town.radios[k];
          return r ? [r.checked, r.disabled, r.label] : null;
        }),
        scanned.town.storeKeepText,
        Boolean(scanned.town.goConfigBtn),
        Boolean(scanned.town.discardListBtn),
        scanned.town.inDiscardList,
        scanned.town.discardDisabled,
      ]
      : null;

    const state = (hasSupplyCfg && liveSnapshot?.config)
      ? readItemBagConfigState(liveSnapshot, itemId, itemMeta)
      : null;
    const draftKey = `${liveCharId || ""}:${itemId || ""}`;
    if (state && (!formDraft || formDraft.key !== draftKey)) {
      formDraft = makeDraftFromState(draftKey, state);
      statusNotice = statusNotice && statusNotice.itemId === itemId ? statusNotice : null;
    }

    const sig = JSON.stringify([
      draftKey,
      hasSupplyCfg,
      Boolean(liveSnapshot?.config),
      townSig,
      state,
      hasSupplyCfg ? formDraft : null,
      saving,
      statusNotice,
    ]);
    if (box.dataset.pqBagSig === sig && box.firstElementChild) return;
    box.dataset.pqBagSig = sig;
    box.replaceChildren();

    const titleRow = document.createElement("div");
    titleRow.className = "pq-bag-head";
    const title = document.createElement("strong");
    title.textContent = hasSupplyCfg ? "掛機與補給設定" : "掛機與回城設定";
    const headR = document.createElement("div");
    headR.className = "pq-bag-head-r";
    if (itemId) {
      const idTag = document.createElement("span");
      idTag.className = "pq-bag-id";
      idTag.textContent = `#${itemId}`;
      headR.append(idTag);
    }
    if (scanned?.town?.goConfigBtn) {
      const advBtn = document.createElement("button");
      advBtn.type = "button";
      advBtn.className = "pq-bag-pill";
      advBtn.textContent = "進階設定";
      advBtn.title = "前往掛機設定檢視與修改此道具完整規則";
      advBtn.addEventListener("click", () => {
        const live = box.__pqTownLive?.goConfigBtn;
        startPendingConfigFocus(itemId, panelInfo.itemName || itemMeta?.n || "");
        if (live?.isConnected && !live.disabled) live.click();
      });
      headR.append(advBtn);
    }
    titleRow.append(title, headR);
    box.append(titleRow);

    // ── Section 0: 回城處理 + 丟棄清單（整合原生 ItemConfigSummary） ─────────
    if (scanned?.town) {
      const tSec = document.createElement("div");
      tSec.className = "pq-bag-sec";
      const tRow = document.createElement("div");
      tRow.className = "pq-bag-town-row";
      const tLbl = document.createElement("span");
      tLbl.className = "pq-bag-lbl";
      tLbl.textContent = "回城：";
      tRow.append(tLbl);

      const tPills = document.createElement("div");
      tPills.className = "pq-bag-pills";
      const TOWN_OPTS = [
        ["none", "不處理"],
        ["sell", "賣"],
        ["store", "存倉"],
      ];
      for (const [k, fallbackLbl] of TOWN_OPTS) {
        const info = scanned.town.radios[k];
        if (!info) continue;
        const b = document.createElement("button");
        b.type = "button";
        b.className = `pq-bag-pill${info.checked ? " is-active" : ""}`;
        b.disabled = info.disabled;
        b.textContent = k === "sell" && info.label.includes("不可販售")
          ? "賣（不可售）"
          : k === "sell" && info.label.includes("有設補給")
            ? "賣（有補給）"
            : fallbackLbl;
        if (info.title) b.title = info.title;
        b.addEventListener("click", () => {
          const liveRadio = box.__pqTownLive?.radios?.[k]?.el;
          if (liveRadio?.isConnected && !liveRadio.disabled && !liveRadio.checked) liveRadio.click();
        });
        tPills.append(b);
      }
      tRow.append(tPills);

      if (scanned.town.storeKeepText) {
        const kp = document.createElement("span");
        kp.className = "pq-bi-badge";
        kp.textContent = scanned.town.storeKeepText;
        kp.title = "回城存倉時身上保留數量（可點右上角「進階設定」調整）";
        tRow.append(kp);
      }

      if (scanned.town.discardListBtn) {
        const db = document.createElement("button");
        db.type = "button";
        db.className = `pq-bag-pill${scanned.town.inDiscardList ? " is-danger-on" : ""}`;
        db.disabled = scanned.town.discardDisabled;
        db.textContent = scanned.town.inDiscardList ? "移出丟棄清單" : "加入丟棄清單";
        db.title = scanned.town.inDiscardList
          ? "目前在丟棄清單中：掛機撿到會直接丟掉（點擊移出）"
          : "掛機中偷到、撿到這個道具時直接丟掉，不進背包";
        db.addEventListener("click", () => {
          const live = box.__pqTownLive?.discardListBtn;
          if (live?.isConnected && !live.disabled) live.click();
        });
        tRow.append(db);
      }

      tSec.append(tRow);
      box.append(tSec);
    }

    if (!hasSupplyCfg) return;

    if (!state) {
      const p = document.createElement("div");
      p.className = "pq-bag-muted";
      p.textContent = "讀取角色掛機設定中…";
      box.append(p);
      return;
    }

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
      warn.textContent = `目前在「${relevantConflicts.join("、")}」清單，儲存時將自動移出以免衝突。`;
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

  let observer = null;

  function applyBagEnhanceSync(freshPanel, force = false) {
    if (!freshPanel) return;
    enhancing = true;
    try {
      const scanned = scanNativeItemInfoDom(freshPanel.panelCard, freshPanel.contentGrid, freshPanel.cfgSummary);
      const itemId = resolveBagItemId({
        itemName: freshPanel.itemName,
        imgSrc: scanned.artSrc || scanned.iconSrc || freshPanel.imgSrc,
        snapshot: liveSnapshot,
        itemSupplyMeta: itemSupplyMetaCache,
        itemLabels: itemLabelsCache,
      });
      const itemMeta = (itemId && itemSupplyMetaCache) ? itemSupplyMetaCache[String(itemId)] || null : null;
      renderHeroCard(freshPanel.contentGrid, scanned, itemId, itemMeta);
      const draftKey = `${liveCharId || ""}:${itemId || ""}`;
      if (!force && formDraft?.dirty && formDraft.key === draftKey) {
        const existing = freshPanel.panelCard.querySelector(':scope > .pq-bag-cfg-box[data-pq-bag-cfg="panel"]');
        if (existing) {
          existing.__pqTownLive = scanned.town || null;
          return;
        }
      }
      renderBagConfigBox(freshPanel, itemId, itemMeta, scanned);
    } finally {
      if (observer) observer.takeRecords();
      enhancing = false;
    }
  }

  function enhanceBagPanel(force = false, initialPanel = null) {
    if (enhancing) return;
    const panelInfo = initialPanel || findBagItemInfoPanel();
    if (!panelInfo) return;

    if (!liveSnapshot?.config || !liveCharId) void ensureFallbackSnapshot();

    // Render synchronously before paint so native item-info DOM never flashes!
    applyBagEnhanceSync(panelInfo, force);

    // If item catalog wasn't loaded yet on first visit, refresh seamlessly once ready.
    if (!itemSupplyMetaCache || Object.keys(itemSupplyMetaCache).length === 0) {
      void ensureCatalog().then((ok) => {
        if (!ok || enhancing || saving) return;
        const freshPanel = findBagItemInfoPanel();
        if (freshPanel) applyBagEnhanceSync(freshPanel, force);
      });
    }
  }

  function scheduleEnhance(immediate = false) {
    if (enhancing || saving) return;
    if (immediate) {
      if (scheduleTimer) {
        window.clearTimeout(scheduleTimer);
        scheduleTimer = 0;
      }
      enhanceBagPanel(false);
      return;
    }
    if (scheduleTimer) return;
    scheduleTimer = window.setTimeout(() => {
      scheduleTimer = 0;
      enhanceBagPanel(false);
    }, 16);
  }

  // MutationObserver runs in the microtask queue right after React commits DOM mutations
  // and BEFORE browser paint — applying synchronously prevents native panel flicker!
  observer = new MutationObserver((mutations) => {
    if (pendingConfigFocus) drivePendingConfigFocus();
    if (enhancing || saving) return;
    if (document.querySelector('[data-pq-inv-shell]:not(.is-native-mode)')) return;
    const panelInfo = findBagItemInfoPanel();
    if (!panelInfo) return;
    const existing = panelInfo.panelCard.querySelector(':scope > .pq-bag-cfg-box[data-pq-bag-cfg="panel"]');
    const hero = panelInfo.contentGrid?.querySelector(':scope > .pq-bi-hero[data-pq-bag-cfg="hero"]');
    if (!existing || !hero) {
      enhanceBagPanel(false, panelInfo);
      return;
    }
    for (const m of mutations) {
      const t = m.target?.nodeType === 1 ? m.target : m.target?.parentElement;
      if (!t) continue;
      if (t.closest?.('[data-pq-bag-cfg], [data-pq-pet], [data-pq-sk], #pq-ctx-menu, #pq-ctx-toast')) continue;
      if (m.type === "childList") {
        const nodes = [...m.addedNodes, ...m.removedNodes];
        if (nodes.length > 0 && nodes.every((n) => n.nodeType === 1 && n.hasAttribute?.("data-pq-bag-cfg"))) continue;
      }
      if (panelInfo.panelCard.contains(t)) {
        enhanceBagPanel(false, panelInfo);
        return;
      }
    }
  });

  observer.observe(document.body || document.documentElement, {
    childList: true,
    subtree: true,
    characterData: true,
    attributes: true,
    attributeFilter: ["aria-pressed", "disabled", "checked", "aria-label"],
  });

  // Preload item catalogs eagerly at page startup so clicking any bag item is 100% synchronous & zero-flash.
  void ensureCatalog();
  if (findBagItemInfoPanel()) {
    enhanceBagPanel(false);
  }
})(typeof globalThis !== "undefined" ? globalThis : this);
